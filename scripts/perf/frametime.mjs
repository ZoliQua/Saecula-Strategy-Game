// Frame CPU time (M10): main-thread ms from Phaser's pre-step to post-render, per frame. Usage:
//   node scripts/perf/frametime.mjs [--scenario medium4|inland4] [--size 1280x720] [--warmup 10] [--seconds 30]
//        [--timescale 4] [--url http://localhost:5173/] [--gpu] [--season summer|winter|…] [--weather storm|snow|…]
//        [--wildlife | --no-wildlife] [--tracks [--no-trail-fx]] [--forest] [--no-wind] [--construction] [--no-building-life] [--battle [--no-carry-fx]]
// --season fixes the setup season (M37; default: the scenario's, i.e. cycling); --weather forces the
// weather after the warm-up (window.__weather) and waits until it has faded in, before sampling.
// --wildlife (M38) brings a deer herd into sight after the warm-up (and the weather), waits until the
// deer sheet is fully baked, then samples with the herd in view; --no-wildlife turns the wildlife
// display setting off at the main menu, before the match starts (the fair baseline). Neither: the
// setting's default (on) and wherever the camera happens to be.
// --tracks (M39) brings movers into sight after the warm-up and the weather (bringTracks; with sea on the map,
// ships too), waits 10 s so prints, dust and wakes are live and logs window.__trails('stats') before and after
// sampling; --no-trail-fx (with --tracks) turns the system off right after (the fair baseline: the same movers).
// --forest (M40) looks at the densest group of leaf trees (bringForest) after the warm-up and the weather, so the
// sway and the falling leaves are at their worst; --no-wind turns the wind system off (window.__wind('off'): no
// leaves, and the foliage bend set to 0) right after, the fair baseline (the same view). window.__wind('stats') is logged before and after sampling.
// --construction (M41) puts six foundations with builders around the human's town centre (bringConstruction) after the
// warm-up and the weather, and waits 3 s (with two builders each, the houses finish in about 15 s and the barracks in
// about 30 s of game time, so the sample sees the scaffolds rise and fade out); --no-building-life turns the M41 effects off
// (window.__buildfx('off'): no scaffold, ghost or sparks, the flag cloths held still) right after the warm-up, the fair
// baseline. window.__buildfx('stats') is logged before, halfway through and after sampling.
// --battle (M42) brings a fight and loaded villagers into sight after the warm-up and the weather (bringBattle in
// libCarry.mjs: 10 swordsmen a side and 6 villagers with loads by the human's town centre), waits 20 s and logs
// window.__remains('stats') before and after sampling; --no-carry-fx (with --battle) turns the M42 system off
// (window.__remains('off')) right after bringBattle: the fair baseline (the same fight, no load, no corpse).
// --onset (with a winter season) frees every roof snow overlay and brings the snow back every 2 s
// while sampling, so the time-sliced overlay paints of winter's start fall inside the sample.
// The match first runs `warmup` game minutes faster (window.__timeScale) so armies exist, then is
// sampled at normal speed. Software GL (the default headless backend) inflates render time: compare
// runs made the same way, or pass --gpu on a machine with a GPU. Without a GPU the game renders a few
// frames a second, so a long warm-up takes very long there: use --warmup 0 (or a small value).
import { loadavg } from 'node:os';
import { bringForest } from './libWind.mjs';
import { bringConstruction } from './libBuildings.mjs';
import { bringBattle, stopBattle } from './libCarry.mjs';
import { bringTracks, stopTracks, waitTracksLive, hasSea, bringWildlife, devServer, loadPlaywright, openPage, parseArgs, SCENARIOS, setWildlife, startMatch, writeResult } from './lib.mjs';

const args = parseArgs();
const scenario = String(args.scenario ?? 'medium4');
const base = SCENARIOS[scenario];
if (!base) throw new Error(`unknown scenario ${scenario} (${Object.keys(SCENARIOS).join(', ')})`);
const [width, height] = String(args.size ?? '1280x720').split('x').map(Number);
const warmupMin = Number(args.warmup ?? 10);
const seconds = Number(args.seconds ?? 30);
const timeScale = Number(args.timescale ?? 4);
const season = args.season ? String(args.season) : null;
const weather = args.weather ? String(args.weather) : null;
const setup = season ? { ...base, season } : base;
const onset = !!args.onset;
const wildlifeOn = !!args.wildlife;
const wildlifeOff = !!args['no-wildlife'];
const tracksOn = !!args.tracks;
const trailFxOff = !!args['no-trail-fx'];
const forestOn = !!args.forest;
const windOff = !!args['no-wind'];
const constructionOn = !!args.construction;
const buildLifeOff = !!args['no-building-life'];
const battleOn = !!args.battle;
const carryFxOff = !!args['no-carry-fx'];
if (carryFxOff && !battleOn) throw new Error('--no-carry-fx needs --battle');
if (trailFxOff && !tracksOn) throw new Error('--no-trail-fx needs --tracks');
if (wildlifeOn && wildlifeOff) throw new Error('--wildlife and --no-wildlife exclude each other');

const pw = await loadPlaywright();
const server = await devServer(args.url);
const { browser, page, errors } = await openPage(pw, { width, height, gpu: !!args.gpu });
try {
  await startMatch(
    page,
    server.url,
    setup,
    wildlifeOff ? (p) => setWildlife(p, false) : null,
  );
  if (warmupMin > 0) {
    await page.evaluate((n) => window.__timeScale?.(n), timeScale);
    for (;;) {
      const min = await page.evaluate(() => window.__game.scene.getScene('GameScene').gameElapsedMs / 60_000);
      if (min >= warmupMin) break;
      console.log(`warming up: ${min.toFixed(1)} / ${warmupMin} game min`);
      await page.waitForTimeout(15_000);
    }
    await page.evaluate(() => window.__timeScale?.(1));
  }
  if (buildLifeOff) await page.evaluate(() => window.__buildfx?.('off'));
  if (weather) {
    await page.evaluate((w) => window.__weather?.(w), weather);
    // WEATHER.fadeMs of game time: run it at 16× so the weather is fully in before sampling.
    await page.evaluate(() => window.__timeScale?.(16));
    await page.waitForTimeout(15_000);
    await page.evaluate(() => window.__timeScale?.(1));
    await page.waitForTimeout(3000);
    const alive = await page.evaluate(() =>
      window.__game.scene
        .getScene('GameScene')
        .children.list.filter((o) => o.type === 'ParticleEmitter')
        .reduce((a, e) => a + e.getAliveParticleCount(), 0),
    );
    console.log(`weather forced: ${weather}, ${alive} particles alive`);
  }
  let windBefore = null;
  if (forestOn) await bringForest(page);
  if (windOff) await page.evaluate(() => window.__wind?.('off'));
  if (forestOn || windOff) {
    await page.waitForTimeout(10_000);
    windBefore = await page.evaluate(() => window.__wind?.('stats') ?? null);
    console.log(`wind before sampling${windOff ? ' (leaves off)' : ''}: ${JSON.stringify(windBefore)}`);
  }
  const wildlife = wildlifeOn ? await bringWildlife(page) : null;
  let trailsBefore = null;
  if (tracksOn) {
    trailsBefore = await bringTracks(page, { sea: await hasSea(page) });
    if (trailFxOff) await page.evaluate(() => window.__trails?.('off'));
    trailsBefore = await waitTracksLive(page, { maxMs: trailFxOff ? 10_000 : 60_000 });
    console.log(`trails before sampling${trailFxOff ? ' (system off)' : ''}: ${JSON.stringify(trailsBefore)}`);
  }
  let buildfxBefore = null;
  if (constructionOn) {
    await bringConstruction(page);
    await page.waitForTimeout(3000);
  }
  if (constructionOn || buildLifeOff) {
    buildfxBefore = await page.evaluate(() => window.__buildfx?.('stats') ?? null);
    console.log(`building life before sampling${buildLifeOff ? ' (off)' : ''}: ${JSON.stringify(buildfxBefore)}`);
  }
  let remainsBefore = null;
  if (battleOn) {
    await bringBattle(page);
    if (carryFxOff) await page.evaluate(() => window.__remains?.('off'));
    await page.waitForTimeout(20_000);
    remainsBefore = await page.evaluate(() => window.__remains?.('stats') ?? null);
    console.log(`remains before sampling${carryFxOff ? ' (system off)' : ''}: ${JSON.stringify(remainsBefore)}, load ${loadavg().map((x) => x.toFixed(1)).join(' ')}`);
  }
  await page.evaluate(() => {
    const g = window.__game;
    const samples = [];
    let start = 0;
    g.events.on('prestep', () => (start = performance.now()));
    g.events.on('postrender', () => start && samples.push(performance.now() - start));
    window.__frameSamples = samples;
  });
  if (onset) {
    await page.evaluate(() => {
      const runner = window.__game.scene.getScene('GameScene').runner;
      window.__onset = setInterval(() => {
        runner.setSnow(0);
        runner.setSnow(1);
      }, 2000);
    });
  }
  let buildfxMid = null;
  if (constructionOn) {
    await page.waitForTimeout((seconds * 1000) / 2);
    buildfxMid = await page.evaluate(() => window.__buildfx?.('stats') ?? null);
    console.log(`building life halfway: ${JSON.stringify(buildfxMid)}`);
    await page.waitForTimeout((seconds * 1000) / 2);
  } else await page.waitForTimeout(seconds * 1000);
  if (onset) await page.evaluate(() => clearInterval(window.__onset));
  const r = await page.evaluate(() => {
    const s = [...window.__frameSamples].sort((a, b) => a - b);
    const q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))] ?? 0;
    const sc = window.__game.scene.getScene('GameScene');
    return {
      frames: s.length,
      avg: s.reduce((a, b) => a + b, 0) / Math.max(1, s.length),
      p95: q(0.95),
      worst: s[s.length - 1] ?? 0,
      entities: sc.world.entities.length,
      gameMinutes: sc.gameElapsedMs / 60_000,
      wildlifeAfter: window.__wildlife?.('stats') ?? null,
      windAfter: window.__wind?.('stats') ?? null,
      trailsAfter: window.__trails?.('stats') ?? null,
      buildfxAfter: window.__buildfx?.('stats') ?? null,
      remainsAfter: window.__remains?.('stats') ?? null,
      // M38: whether the wildlife water scan found seen sea in the sampled view (gulls, fish jumps).
      seaInView: sc.runner?.wildlife ? sc.runner.wildlife.seaTile !== null : null,
    };
  });
  const round = (x) => Math.round(x * 100) / 100;
  console.log(`${r.frames} frames: avg ${round(r.avg)} ms, p95 ${round(r.p95)} ms, worst ${round(r.worst)} ms; ${r.entities} world entities (resources included) at ${round(r.gameMinutes)} game min`);
  if (tracksOn) await stopTracks(page);
  if (battleOn) {
    await stopBattle(page);
    console.log(`remains after sampling: ${JSON.stringify(r.remainsAfter)}`);
  }
  if (r.windAfter) console.log(`wind after sampling: ${JSON.stringify(r.windAfter)}, load ${loadavg().map((x) => x.toFixed(1)).join(' ')}`);
  if (constructionOn || buildLifeOff) console.log(`building life after sampling: ${JSON.stringify(r.buildfxAfter)}, load ${loadavg().map((x) => x.toFixed(1)).join(' ')}`);
  if (r.trailsAfter) console.log(`trails after sampling: ${JSON.stringify(r.trailsAfter)}`);
  if (r.wildlifeAfter) console.log(`wildlife after sampling: ${JSON.stringify(r.wildlifeAfter)}, sea in view: ${r.seaInView}`);
  const path = writeResult(`frametime-${scenario}${season ? '-' + season : ''}${weather ? '-' + weather : ''}${onset ? '-onset' : ''}${tracksOn ? (trailFxOff ? '-tracks-off' : '-tracks') : ''}${forestOn ? '-forest' : ''}${windOff ? '-nowind' : ''}${constructionOn ? '-construction' : ''}${buildLifeOff ? '-nobuildlife' : ''}${battleOn ? (carryFxOff ? '-battle-off' : '-battle') : ''}${wildlifeOn ? '-wildlife' : wildlifeOff ? '-nowildlife' : ''}-${width}x${height}`, { scenario, setup, season, weather, onset, wildlife: wildlifeOn ? 'on' : wildlifeOff ? 'off' : 'default', wildlifeStats: wildlife, forest: forestOn, wind: windOff ? 'off' : 'on', windBefore, loadavg: loadavg(), tracks: tracksOn ? (trailFxOff ? 'off' : 'on') : 'none', trailsBefore, construction: constructionOn, buildingLife: buildLifeOff ? 'off' : 'on', buildfxBefore, buildfxMid, battle: battleOn ? (carryFxOff ? 'off' : 'on') : 'none', remainsBefore, viewport: [width, height], warmupMin, seconds, gpu: !!args.gpu, ...r, errors });
  console.log(`written ${path}`);
  if (errors.length) console.log('page errors:', errors.slice(0, 5));
} finally {
  await browser.close();
  server.stop();
}
