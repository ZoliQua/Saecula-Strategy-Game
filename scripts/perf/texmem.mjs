// Texture memory per zoom (M10). Usage:
//   node scripts/perf/texmem.mjs [--scenario distinct6|twoCiv|medium4|naval6] [--size 1280x720]
//        [--zooms 1.2,1,0.8,0.65,0.5] [--settle 2500] [--url http://localhost:5173/] [--gpu] [--ships] [--trade] [--winter] [--tour] [--wildlife] [--tracks [--no-trail-fx]] [--autumn] [--construction] [--battle]
// At every zoom the camera visits four map points; the worst total is kept.
// --ships gives every player one ship of each type first (spawnShips; the naval worst case).
// --trade gives every player age 2, a finished market, its landmark and a trade cart first (M17).
// --winter starts the match in a fixed winter and forces snowfall (window.__weather('snow')), so the
// roof snow overlays (snow~*) and the weather particle textures (fx_weather_*) are counted (M37);
// every town centre is visited first (zoom 1 and 0.5) so the overlays fill their cache, and
// each view point then settles longer (--settle, default 6000 ms) so the time-sliced snow paints finish.
// Only the player's own (visible) buildings get snow in a town tour, so --winter then fills the cache
// to SNOW_OVERLAY.max from the largest painted building silhouettes (fillSnow): the worst case.
// --tour does the same town visits and settle without winter: the fair non-winter baseline.
// --wildlife (M38) brings a deer herd into sight after the town tour (or after the setup steps), waits
// until the deer sheet is fully baked and, on a map with sea, for a fish jump; the wildlife textures
// (wildlife_*) are then counted in every row (wildlifeMB) and the stats are logged.
// --tracks (M39) brings movers into sight after the town tour (bringTracks; with sea, ships too), waits
// 10 s so prints, dust and wakes are live; the trail textures (trail_*) are counted in every row (trailMB).
// --autumn (M40) starts the match in a fixed autumn, forces a storm (window.__weather('storm')) and, after the town
// tour, looks at the densest group of leaf trees (bringForest, fog lifted) so falling leaves are alive; the wind textures
// (wind_*) are counted in every row (windMB). Like --winter and --tour it visits the towns first (settle 6 s).
// --construction (M41) puts six foundations with builders around the human's town centre (bringConstruction) after
// the other setup steps and waits 20 s so the scaffold overlays (scaffold~*) are painted; the scaffold overlays and the
// flag cloth strip (flag_*) are counted in every row (scaffoldMB, flagMB), with or without --construction.
// --battle (M42) brings a fight and loaded villagers into sight after the town tour (bringBattle in libCarry.mjs:
// 10 swordsmen a side and 6 villagers with loads by the human's town centre), waits 20 s and logs window.__remains('stats')
// before and after the sweep; the load strip (load_*, its normal map included) is counted in every row (loadMB).
// The peak is checked against the budget: 256 MB on a land map, 400 MB on a map with sea (CLAUDE.md §10).
import { bringForest, windTally } from './libWind.mjs';
import { bringConstruction, buildingTally } from './libBuildings.mjs';
import { bringBattle, carryTally, stopBattle } from './libCarry.mjs';
import { aim, bringTracks, stopTracks, waitTracksLive, bringWildlife, devServer, fillSnow, hasSea, spawnTrade, loadPlaywright, openPage, parseArgs, SCENARIOS, spawnShips, startMatch, TEXTURE_BUDGET_MB, textureTally, writeResult } from './lib.mjs';

const args = parseArgs();
const scenario = String(args.scenario ?? 'distinct6');
const base = SCENARIOS[scenario];
if (!base) throw new Error(`unknown scenario ${scenario} (${Object.keys(SCENARIOS).join(', ')})`);
const [width, height] = String(args.size ?? '1280x720').split('x').map(Number);
const zooms = String(args.zooms ?? '1.2,1,0.9,0.8,0.7,0.65,0.5').split(',').map(Number);
const winter = !!args.winter;
const autumn = !!args.autumn;
if (autumn && winter) throw new Error('--autumn and --winter exclude each other');
const tour = winter || autumn || !!args.tour;
const setup = winter ? { ...base, season: 'winter' } : autumn ? { ...base, season: 'autumn' } : base;
const settle = Number(args.settle ?? (tour ? 6000 : 2500));
const POINTS = [[0.5, 0.5], [0.3, 0.6], [0.7, 0.4], [0.5, 0.75]];

const pw = await loadPlaywright();
const server = await devServer(args.url);
const { browser, page, errors } = await openPage(pw, { width, height, gpu: !!args.gpu });
try {
  const loadMs = await startMatch(page, server.url, setup);
  await page.waitForTimeout(3000);
  const sea = await hasSea(page);
  const budgetMB = sea ? TEXTURE_BUDGET_MB.water : TEXTURE_BUDGET_MB.land;
  const civs = args.ships ? await spawnShips(page) : null;
  if (civs) {
    console.log(`ships for ${civs.join(', ')}`);
    await page.waitForTimeout(5000);
  }
  const tradeCivs = args.trade ? await spawnTrade(page) : null;
  if (tradeCivs) {
    console.log(`markets, landmarks and carts for ${tradeCivs.join(', ')}`);
    await page.waitForTimeout(8000);
  }
  if (winter) {
    await page.evaluate(() => window.__weather?.('snow'));
    console.log('winter: snowfall forced');
    await page.waitForTimeout(8000);
  } else if (autumn) {
    await page.evaluate(() => window.__weather?.('storm'));
    console.log('autumn: storm forced');
    await page.waitForTimeout(8000);
  } else if (tour) {
    await page.waitForTimeout(8000);
  }
  if (tour) {
    // Every town in view once, so the roof snow overlays fill their cache (SNOW_OVERLAY.max) before the sweep.
    const towns = await page.evaluate(() => {
      const sc = window.__game.scene.getScene('GameScene');
      return sc.world.entities.filter((e) => e.building?.type === 'town_center').map((e) => [e.position.tx, e.position.ty]);
    });
    for (const [tx, ty] of towns) {
      for (const zoom of [1, 0.5]) {
        await page.evaluate(
          ([x, y, z]) => {
            const cam = window.__game.scene.getScene('GameScene').cameras.main;
            cam.setZoom(z);
            cam.centerOn((x - y) * 32, (x + y) * 16);
          },
          [tx + 1, ty + 1, zoom],
        );
        await page.waitForTimeout(settle);
      }
    }
    if (winter) {
      const filled = await fillSnow(page);
      console.log(`winter: snow cache filled from the ${filled} largest building textures (worst case)`);
    }
    const t = await textureTally(page);
    console.log(`tour: ${t.snowCount} snow overlays (${t.snowMB} MB) after visiting ${towns.length} towns`);
  }
  const forest = autumn ? await bringForest(page) : null;
  if (forest) {
    await page.waitForTimeout(10_000);
    console.log(`wind after the forest view: ${JSON.stringify(await page.evaluate(() => window.__wind?.('stats') ?? null))}`);
  }
  const wildlife = args.wildlife ? await bringWildlife(page, { sea }) : null;
  let tracks = null;
  if (args.tracks) {
    const before = await bringTracks(page, { sea });
    console.log(`trails before: ${JSON.stringify(before)}`);
    const fxOff = !!args['no-trail-fx'];
    if (fxOff) await page.evaluate(() => window.__trails?.('off'));
    tracks = { before, fxOff, after: await waitTracksLive(page, { maxMs: fxOff ? 10_000 : 90_000 }) };
    console.log(fxOff
      ? `trails after a fixed 10 s (fx off): ${JSON.stringify(tracks.after)}`
      : `trails once live (up to 90 s): ${JSON.stringify(tracks.after)}`);
  }
  let construction = null;
  if (args.construction) {
    const sites = await bringConstruction(page);
    await page.waitForTimeout(20_000);
    construction = { sites, stats: await page.evaluate(() => window.__buildfx?.('stats') ?? null), atTown: { ...(await textureTally(page)), ...(await buildingTally(page)) } };
    // The sweep below moves the camera off the sites, so their scaffolds may be released: this row is the scaffold worst case.
    console.log(`building life after 20 s: ${JSON.stringify(construction.stats)}; at the town: total ${construction.atTown.totalMB} MB, scaffold ${construction.atTown.scaffoldMB} MB (${construction.atTown.scaffoldCount}), flag ${construction.atTown.flagMB} MB`);
  }
  let battle = null;
  if (args.battle) {
    const before = await bringBattle(page);
    await page.waitForTimeout(20_000);
    battle = { before, after20s: await page.evaluate(() => window.__remains?.('stats') ?? null), atTown: { ...(await textureTally(page)), ...(await carryTally(page)) } };
    console.log(`remains before: ${JSON.stringify(before)}; after 20 s: ${JSON.stringify(battle.after20s)}; at the town: total ${battle.atTown.totalMB} MB, load ${battle.atTown.loadMB} MB`);
  }
  const rows = [];
  for (const zoom of zooms) {
    let worst = null;
    for (const [fx, fy] of POINTS) {
      await aim(page, zoom, fx, fy);
      await page.waitForTimeout(settle);
      const t = { ...(await textureTally(page)), windMB: await windTally(page), ...(await buildingTally(page)), ...(await carryTally(page)) };
      if (!worst || t.totalMB > worst.totalMB) worst = t;
    }
    rows.push({ zoom, ...worst });
    console.log(`zoom ${zoom.toFixed(2)}  total ${worst.totalMB.toFixed(1)} MB  terrain ${worst.terrainMB.toFixed(1)} MB  snow ${worst.snowMB} MB (${worst.snowCount})  weather ${worst.weatherMB} MB  wildlife ${worst.wildlifeMB} MB (tally ${worst.wildlifeTallyMB})  trail ${worst.trailMB} MB  wind ${worst.windMB} MB  scaffold ${worst.scaffoldMB} MB (${worst.scaffoldCount})  flag ${worst.flagMB} MB  load ${worst.loadMB} MB  chunks ${JSON.stringify(worst.chunks)}`);
  }
  if (args.tracks) await stopTracks(page);
  if (battle) {
    battle.afterSweep = await page.evaluate(() => window.__remains?.('stats') ?? null);
    console.log(`remains after the sweep: ${JSON.stringify(battle.afterSweep)}`);
    await stopBattle(page);
  }
  const peak = rows.reduce((a, b) => (b.totalMB > a.totalMB ? b : a));
  const withinBudget = peak.totalMB <= budgetMB;
  console.log(`peak ${peak.totalMB} MB at zoom ${peak.zoom}; match start ${(loadMs / 1000).toFixed(1)} s`);
  console.log(`${withinBudget ? 'WITHIN' : 'OVER'} the ${sea ? 'water' : 'land'} map budget of ${budgetMB} MB`);
  if (!withinBudget) process.exitCode = 1;
  const path = writeResult(`texmem-${scenario}${winter ? '-winter' : autumn ? '-autumn' : tour ? '-tour' : ''}${wildlife ? '-wildlife' : ''}${tracks ? (tracks.fxOff ? '-tracks-off' : '-tracks') : ''}${construction ? '-construction' : ''}${battle ? '-battle' : ''}-${width}x${height}`, { scenario, setup, ships: !!args.ships, trade: !!args.trade, winter, autumn, forest, tour, wildlife, tracks, construction, battle, civs: civs ?? tradeCivs, sea, budgetMB, withinBudget, viewport: [width, height], loadMs, rows, peak, errors });
  console.log(`written ${path}`);
  if (errors.length) console.log('page errors:', errors.slice(0, 5));
} finally {
  await browser.close();
  server.stop();
}
