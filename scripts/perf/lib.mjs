// Shared helpers of the perf scripts (M10): dev server, browser, match start, texture tally.
// Runs against the Vite dev server (window.__game is exposed in dev only).
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const RESULTS = join(ROOT, 'scripts', 'perf', 'results');

/** Match setups the scripts measure (GameSetupConfig fields; see src/game/GameSetupConfig.ts). */
export const SCENARIOS = {
  /** The texture budget's worst case: 128×128 Islands, 6 players, a mixed draw of civs. */
  distinct6: { template: 'islands', mapSize: 'large', aiCount: 5, civ: 'hungarian', aiCivs: 'mixed', seed: 4242, difficulty: 'easy', victory: 'all' },
  /** The M4 two-civ case. */
  twoCiv: { template: 'meadow', mapSize: 'medium', aiCount: 3, civ: 'hungarian', aiCivs: 'english', seed: 4242, difficulty: 'easy', victory: 'conquest_wonder' },
  /** The frame-rate target (CLAUDE.md §10): 96×96, 4 players. */
  medium4: { template: 'meadow', mapSize: 'medium', aiCount: 3, civ: 'hungarian', aiCivs: 'mixed', seed: 4242, difficulty: 'hard', victory: 'conquest_wonder' },
  /** The frame-rate target on a map with sea (M38: the wildlife water scan): 96×96 Inland Sea, 4 players. */
  inland4: { template: 'inland_sea', mapSize: 'medium', aiCount: 3, civ: 'hungarian', aiCivs: 'mixed', seed: 4242, difficulty: 'hard', victory: 'conquest_wonder' },
  /** The naval worst case (M14): 128×128 Archipelago, 6 Hard players; texmem --ships gives every civ its ship sheets, frametime --warmup 20 reaches the entity peak. */
  naval6: { template: 'archipelago', mapSize: 'large', aiCount: 5, civ: 'hungarian', aiCivs: 'mixed', seed: 4242, difficulty: 'hard', victory: 'all' },
};

/** `--name value` / `--flag` arguments. */
export function parseArgs(argv = process.argv.slice(2)) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) out[a.slice(2)] = true;
    else out[a.slice(2)] = (i++, next);
  }
  return out;
}

/** Playwright from the project, or a global install on NODE_PATH (CommonJS resolution). */
export async function loadPlaywright() {
  try {
    return await import('playwright');
  } catch {
    /* not a project dependency: try NODE_PATH */
  }
  try {
    return createRequire(import.meta.url)('playwright');
  } catch {
    console.error('Playwright is not installed. Install it for this run:\n  npm i --no-save playwright && npx playwright install chromium');
    process.exit(2);
  }
}

/** Starts `vite` on `port` unless `url` is given; returns the URL and a stop function. */
export async function devServer(url, port = 5199) {
  if (url) return { url, stop: () => undefined };
  const child = spawn('npx', ['vite', '--port', String(port), '--strictPort'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  const target = `http://localhost:${port}/`;
  const deadline = Date.now() + 60_000;
  for (;;) {
    try {
      if ((await fetch(target)).ok) break;
    } catch {
      /* not up yet */
    }
    if (Date.now() > deadline) throw new Error(`vite did not start on ${target}`);
    await new Promise((r) => setTimeout(r, 500));
  }
  return { url: target, stop: () => child.kill() };
}

/**
 * A headless Chromium page at `width`×`height`; `gpu` keeps the default GL backend instead of SwiftShader.
 * PERF_CHROMIUM (env) names a browser binary when Playwright's own revision is not installed.
 */
export async function openPage(pw, { width, height, gpu = false }) {
  const args = gpu ? [] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
  const browser = await pw.chromium.launch({ args, executablePath: process.env.PERF_CHROMIUM || undefined });
  const page = await browser.newPage({ viewport: { width, height } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  return { browser, page, errors };
}

/**
 * Opens the game, waits for the main menu, then starts GameScene on `setup` and waits until the match runs.
 * `beforeStart(page)`, if given, runs at the main menu (for example to change a display setting).
 */
export async function startMatch(page, url, setup, beforeStart = null) {
  await page.goto(url);
  await page.waitForFunction(() => !!window.__game && window.__game.scene.isActive('MainMenuScene'), null, { timeout: 120_000 });
  await page.waitForTimeout(1000);
  if (beforeStart) await beforeStart(page);
  const t0 = Date.now();
  await page.evaluate((s) => {
    const g = window.__game;
    for (const scene of g.scene.getScenes(true)) scene.scene.stop();
    g.scene.start('GameScene', s);
  }, setup);
  await page.waitForFunction(
    () => {
      const s = window.__game.scene.getScene('GameScene');
      return !!s && s.sys.isActive() && s.bake === null && !!s.tileMap;
    },
    null,
    { timeout: 300_000 },
  );
  return Date.now() - t0;
}

/**
 * Gives every player one ship of each naval type on the sea nearest its town
 * centre, so every civ's ship sheets are painted and stay resident (an AI
 * civ's ships are painted on demand, M14). Returns the civs in the match.
 */
export async function spawnShips(page) {
  return page.evaluate(async () => {
    const { createUnit } = await import('/src/ecs/archetypes/createUnit.ts');
    const { isSea } = await import('/src/map/TerrainTypes.ts');
    const sc = window.__game.scene.getScene('GameScene');
    const map = sc.mapData;
    const taken = new Set();
    const civs = [];
    for (const p of sc.players.all()) {
      civs.push(p.civ);
      const tc = sc.world.entities.find((e) => e.building?.type === 'town_center' && e.owner?.playerId === p.id);
      if (!tc) continue;
      let placed = 0;
      for (let r = 1; r < 40 && placed < 4; r++) {
        for (let dy = -r; dy <= r && placed < 4; dy++) {
          for (let dx = -r; dx <= r && placed < 4; dx++) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
            const tx = tc.position.tx + dx;
            const ty = tc.position.ty + dy;
            if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height || taken.has(`${tx},${ty}`) || !isSea(map.getTile(tx, ty))) continue;
            taken.add(`${tx},${ty}`);
            createUnit(sc.world, { type: ['fishing_boat', 'transport', 'galley', 'frigate'][placed], tile: { tx, ty }, playerId: p.id });
            placed++;
          }
        }
      }
    }
    return civs;
  });
}

/**
 * M17 worst case: every player reaches age 2 and gets a finished market, its
 * nation's landmark and a trade cart next to its town centre, so every civ's
 * market, landmark and cart art is painted and stays resident. Returns the
 * civs in the match.
 */
export async function spawnTrade(page) {
  return page.evaluate(async () => {
    const { createBuilding, BUILDING_SPECS } = await import('/src/ecs/archetypes/building.ts');
    const { createUnit } = await import('/src/ecs/archetypes/createUnit.ts');
    const { gameEvents } = await import('/src/game/events.ts');
    const sc = window.__game.scene.getScene('GameScene');
    const map = sc.mapData;
    const civs = [];
    const free = (tx, ty, w, h) => {
      for (let dy = -1; dy <= h; dy++) for (let dx = -1; dx <= w; dx++) if (!map.isBuildable(tx + dx, ty + dy)) return false;
      return true;
    };
    for (const p of sc.players.all()) {
      civs.push(p.civ);
      if (p.age < 2) {
        p.age = 2;
        gameEvents.emit('ageChanged', { playerId: p.id, age: 2 });
      }
      const tc = sc.world.entities.find((e) => e.building?.type === 'town_center' && e.owner?.playerId === p.id);
      if (!tc) continue;
      for (const type of ['market', 'landmark']) {
        const spec = BUILDING_SPECS[type];
        let placed = false;
        for (let r = 4; r < 30 && !placed; r++) {
          for (let dy = -r; dy <= r && !placed; dy++) {
            for (let dx = -r; dx <= r && !placed; dx++) {
              if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
              const tx = tc.position.tx + dx;
              const ty = tc.position.ty + dy;
              if (!free(tx, ty, spec.width, spec.height)) continue;
              createBuilding(sc.world, { type, origin: { tx, ty }, playerId: p.id, mapData: map });
              placed = true;
            }
          }
        }
      }
      for (let r = 2; r < 10; r++) {
        const tx = tc.position.tx - r;
        const ty = tc.position.ty;
        if (map.isWalkable?.(tx, ty) ?? map.isBuildable(tx, ty)) {
          createUnit(sc.world, { type: 'trade_cart', tile: { tx, ty }, playerId: p.id });
          break;
        }
      }
    }
    return civs;
  });
}

/**
 * M37 worst case: paints the roof snow overlay of the largest painted
 * building silhouettes (by base texture area, team variants excluded) until
 * the overlay cache holds SNOW_OVERLAY.max, with no frame budget. In play the
 * cache fills from the buildings in view; this fills it from the biggest
 * ones. Returns how many silhouettes were tried.
 */
export async function fillSnow(page) {
  return page.evaluate(async () => {
    const { snowOverlayTexture, snowOverlayCount } = await import('/src/iso/snowTextures.ts');
    const { BUILDING_LIGHT } = await import('/src/iso/buildingTextures.ts');
    const { SNOW_OVERLAY } = await import('/src/config/visual.ts');
    const sc = window.__game.scene.getScene('GameScene');
    const area = (k) => {
      const s = sc.textures.get(k).source[0];
      return (s?.width ?? 0) * (s?.height ?? 0);
    };
    const keys = [...BUILDING_LIGHT.keys()]
      .filter((k) => !/@p\d+$/.test(k) && sc.textures.exists(k) && (BUILDING_LIGHT.get(k)?.roofs?.length ?? 0) > 0)
      .sort((a, b) => area(b) - area(a));
    const held = new Set();
    let tried = 0;
    for (const k of keys) {
      if (snowOverlayCount() >= SNOW_OVERLAY.max) break;
      tried++;
      const key = snowOverlayTexture(sc, k, BUILDING_LIGHT.get(k).roofs, held, () => true);
      if (key) held.add(key);
    }
    return tried;
  });
}

/**
 * The texture budget (CLAUDE.md §10, MB; textures only): 256 on a land map,
 * 400 on a map with sea, where ships can be built (1.0 decision, 2026-11-13).
 */
export const TEXTURE_BUDGET_MB = { land: 256, water: 400 };

/** Whether the running match's map has sea (any water or fish tile): its texture budget is the water one. */
export async function hasSea(page) {
  return page.evaluate(async () => {
    const { isSea } = await import('/src/map/TerrainTypes.ts');
    const map = window.__game.scene.getScene('GameScene').mapData;
    for (let ty = 0; ty < map.height; ty++) for (let tx = 0; tx < map.width; tx++) if (isSea(map.getTile(tx, ty))) return true;
    return false;
  });
}

/** Centres the camera on a map fraction (fx, fy) at `zoom`. */
export async function aim(page, zoom, fx, fy) {
  await page.evaluate(
    ([z, x, y]) => {
      const sc = window.__game.scene.getScene('GameScene');
      const cam = sc.cameras.main;
      const tx = sc.mapData.width * x;
      const ty = sc.mapData.height * y;
      cam.setZoom(z);
      cam.centerOn((tx - ty) * 32, (tx + ty) * 16);
    },
    [zoom, fx, fy],
  );
}

/**
 * Texture memory as the texture manager holds it: width × height × 4 of
 * every source and data source (normal maps), in MB; terrain chunks of
 * the running map separately, the M37 roof snow overlays (snow~*, own
 * albedo only), weather particle textures (fx_weather_*) and the M38
 * wildlife textures (wildlife_*, normal maps and the deer shadow included), the M39 trail textures (trail_*, trailMB), and stream
 * counts per resolution level.
 */
export async function textureTally(page) {
  return page.evaluate(() => {
    const g = window.__game;
    const sc = g.scene.getScene('GameScene');
    const chunks = sc.tileMap.chunks;
    const mine = chunks.slots[0]?.keys.full.replace(/_\d+$/, '_') ?? 'terrain_chunk_';
    let all = 0;
    let terrain = 0;
    let snow = 0;
    let snowCount = 0;
    let weather = 0;
    let wildlife = 0;
    let wildlifeTally = 0;
    let trail = 0;
    const groups = {};
    for (const key of g.textures.getTextureKeys()) {
      const t = g.textures.get(key);
      let bytes = 0;
      // A snow overlay borrows its base's normal map (the same source): count only its own albedo.
      const sources = key.startsWith('snow~') ? t.source : [...t.source, ...(t.dataSource ?? [])];
      for (const s of sources) bytes += (s.width || 0) * (s.height || 0) * 4;
      if (key.startsWith('terrain_chunk_') && !key.startsWith(mine)) continue;
      all += bytes;
      const group = key.startsWith('snow~') ? 'snow' : key.split(/[~@]/)[0].split('_').slice(0, 2).join('_');
      groups[group] = (groups[group] ?? 0) + bytes;
      if (key.startsWith(mine)) terrain += bytes;
      if (key.startsWith('snow~')) {
        snow += bytes;
        snowCount++;
      }
      if (key.startsWith('fx_weather_')) weather += bytes;
      if (key.startsWith('trail_')) trail += bytes;
      // M38: the deer sheet (albedo, its normal map data source and wildlife_deer#shadow) and the bird and fish frames.
      // Phaser gives a data source the albedo's size (setDataSource), so the total above counts the deer's
      // half-size normal map at full size, as it does every unit sheet's; wildlifeMB counts what is uploaded:
      // each source canvas at its own size (wildlifeTallyMB keeps the total's convention).
      if (key.startsWith('wildlife_')) {
        wildlifeTally += bytes;
        for (const s of sources) wildlife += (s.source?.width ?? s.width ?? 0) * (s.source?.height ?? s.height ?? 0) * 4;
      }
    }
    const st = chunks.stats();
    const mb = (b) => Math.round((b / 1048576) * 10) / 10;
    const top = Object.entries(groups)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 25)
      .map(([k, v]) => [k, mb(v)]);
    return { totalMB: mb(all), terrainMB: mb(terrain), snowMB: mb(snow), snowCount, weatherMB: mb(weather), trailMB: Math.round((trail / 1048576) * 100) / 100, wildlifeMB: Math.round((wildlife / 1048576) * 100) / 100, wildlifeTallyMB: Math.round((wildlifeTally / 1048576) * 100) / 100, groups: Object.fromEntries(top), chunks: { full: st.full, mid: st.mid ?? 0, half: st.half } };
  });
}

/**
 * M38 wildlife worst case: brings the nearest deer herd into sight
 * (window.__wildlife('herd')), keeps the camera on it until the deer sheet is
 * fully baked (140 frames, painted in time slices only while a deer shows),
 * and on a map with sea centres the camera on a seen fish school until a fish
 * jumps. Returns window.__wildlife('stats').
 */
export async function bringWildlife(page, { sea = false, timeoutMs = 90_000 } = {}) {
  const deadline = Date.now() + timeoutMs;
  // Herd placement and the art are lazy (first enabled update): let a few frames pass first.
  await page.waitForFunction(() => !!window.__wildlife?.('stats'), null, { timeout: 30_000 });
  const brought = await page.evaluate(() => window.__wildlife('herd'));
  if (!brought) console.log('wildlife: no seen spot for a herd near the view centre');
  for (;;) {
    const st = await page.evaluate(() => window.__wildlife('stats'));
    if (st.deerFramesPainted >= 140) break;
    if (Date.now() > deadline) {
      console.log(`wildlife: deer bake incomplete (${st.deerFramesPainted} / 140 frames)`);
      break;
    }
    // A herd that fled out of sight stops the bake: bring it back.
    if (st.shownDeer === 0) await page.evaluate(() => window.__wildlife('herd'));
    await page.waitForTimeout(500);
  }
  if (sea) {
    const school = await page.evaluate(async () => {
      const { TERRAIN } = await import('/src/map/TerrainTypes.ts');
      const sc = window.__game.scene.getScene('GameScene');
      const fog = sc.runner.fogData;
      const map = sc.mapData;
      for (let ty = 0; ty < map.height; ty++) {
        for (let tx = 0; tx < map.width; tx++) {
          if (map.getTile(tx, ty) !== TERRAIN.fish || !fog.isVisible(tx, ty)) continue;
          const cam = sc.cameras.main;
          cam.setZoom(1);
          cam.centerOn((tx - ty) * 32, (tx + ty) * 16 + 16);
          return [tx, ty];
        }
      }
      return null;
    });
    if (!school) console.log('wildlife: no seen fish school');
    else {
      const until = Date.now() + 30_000;
      let seen = false;
      while (Date.now() < until && !seen) {
        seen = (await page.evaluate(() => window.__wildlife('stats').jumps)) > 0;
        if (!seen) await page.waitForTimeout(250);
      }
      console.log(seen ? `wildlife: a fish jumped at ${school.join(',')}` : `wildlife: no fish jump in 30 s at ${school.join(',')}`);
    }
  }
  const stats = await page.evaluate(() => window.__wildlife('stats'));
  console.log(`wildlife: ${JSON.stringify(stats)}`);
  return stats;
}

/** Sets the M38 wildlife display setting (settingsStore, persisted like the settings screen does). */
export async function setWildlife(page, on) {
  await page.evaluate(async (v) => {
    const { settingsStore } = await import('/src/ui/settings.ts');
    settingsStore.getState().setWildlife(v);
  }, on);
}

/**
 * M39 trails worst case: spawns for the human, near the view centre, on
 * passable tiles it sees (the sea tiles need not be seen: a ship reveals them), 4 knights, 1 trade cart, 1 cannon and 4 swordsmen;
 * with `sea`, on the nearest seen sea also 1 fishing boat, 1 galley and
 * 1 frigate. A page-side interval (real 3 s) sends every mover to the other of
 * two tiles about 8 apart, so prints, dust and wakes keep being made.
 * Returns window.__trails('stats'). It changes the match, like spawnShips.
 */
export async function bringTracks(page, { sea = false } = {}) {
  const placed = await page.evaluate(
    async ([withSea]) => {
      const { createUnit } = await import('/src/ecs/archetypes/createUnit.ts');
      const { isSea } = await import('/src/map/TerrainTypes.ts');
      const sc = window.__game.scene.getScene('GameScene');
      const map = sc.mapData;
      const fog = sc.runner.fogData;
      const human = sc.players.all().find((p) => p.isHuman)?.id ?? 1;
      const cam = sc.cameras.main;
      // Look at the human's town first: after a town tour the camera may stand at an AI town, where nothing is seen.
      const home = sc.world.entities.find((e) => e.building?.type === 'town_center' && e.owner?.playerId === human);
      if (home) {
        cam.setZoom(1);
        cam.centerOn((home.position.tx - home.position.ty) * 32, (home.position.tx + home.position.ty) * 16);
      }
      const sx = cam.midPoint.x;
      const sy = cam.midPoint.y;
      const cx = Math.round(sx / 64 + sy / 32);
      const cy = Math.round(sy / 32 - sx / 64);
      const inMap = (x, y) => x >= 0 && y >= 0 && x < map.width && y < map.height;
      const ok = (x, y, water) => inMap(x, y) && (water || fog.isVisible(x, y)) && (water ? isSea(map.getTile(x, y)) : map.isPassable(x, y) && !isSea(map.getTile(x, y)));
      const taken = new Set();
      const find = (water, near) => {
        for (let r = 0; r < 60; r++)
          for (let dy = -r; dy <= r; dy++)
            for (let dx = -r; dx <= r; dx++) {
              if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
              const x = near.tx + dx;
              const y = near.ty + dy;
              if (taken.has(`${x},${y}`) || !ok(x, y, water)) continue;
              taken.add(`${x},${y}`);
              return { tx: x, ty: y };
            }
        return null;
      };
      const movers = [];
      const spawn = (type, water) => {
        const a = find(water, { tx: cx, ty: cy });
        if (!a) return;
        const e = createUnit(sc.world, { type, tile: a, playerId: human });
        let b = null;
        for (const [dx, dy] of [[8, 0], [0, 8], [-8, 0], [0, -8], [6, 6], [-6, -6], [6, -6], [-6, 6], [4, 0], [0, 4], [-4, 0], [0, -4]])
          if (ok(a.tx + dx, a.ty + dy, water)) {
            b = { tx: a.tx + dx, ty: a.ty + dy };
            break;
          }
        movers.push({ e, a, b });
      };
      for (const t of ['knight', 'knight', 'knight', 'knight', 'trade_cart', 'cannon', 'swordsman', 'swordsman', 'swordsman', 'swordsman']) spawn(t, false);
      if (withSea) for (const t of ['fishing_boat', 'galley', 'frigate']) spawn(t, true);
      // A ship reveals the water around it: when the nearest sea is not in view, look at the ships.
      const boat = movers.find((m) => isSea(map.getTile(m.a.tx, m.a.ty)));
      if (boat && Math.hypot(boat.a.tx - cx, boat.a.ty - cy) > 10) {
        cam.centerOn((boat.a.tx - boat.a.ty) * 32, (boat.a.tx + boat.a.ty) * 16);
        console.log('moved the camera to the ships');
      }
      let flip = false;
      window.__tracksTimer = setInterval(() => {
        flip = !flip;
        for (const m of movers) {
          const to = flip ? m.b : m.a;
          if (!to || !(m.e.health?.current > 0)) continue;
          // Through the world, so the queries see the component (as OrderIssuer does); replace any unconsumed one.
          if (m.e.moveIntent) sc.world.removeComponent(m.e, 'moveIntent');
          sc.world.addComponent(m.e, 'moveIntent', { target: to });
        }
      }, 3000);
      return movers.length;
    },
    [sea],
  );
  console.log(`tracks: ${placed} movers spawned${sea ? ' (sea included)' : ''}`);
  return page.evaluate(() => window.__trails?.('stats') ?? null);
}

/**
 * Waits `minMs`, then (up to `maxMs` in all) until some trace is live
 * (prints, wakes or dust in window.__trails('stats')): in a slow software-GL
 * run a few game seconds pass in 10 real seconds. Returns the stats.
 */
export async function waitTracksLive(page, { minMs = 10_000, maxMs = 90_000 } = {}) {
  const t0 = Date.now();
  await page.waitForTimeout(minMs);
  for (;;) {
    const st = await page.evaluate(() => window.__trails?.('stats') ?? null);
    if (!st || st.prints + st.wakes + st.dust > 0 || Date.now() - t0 > maxMs) return st;
    await page.waitForTimeout(1000);
  }
}

/** Stops the mover interval of bringTracks. */
export async function stopTracks(page) {
  await page.evaluate(() => clearInterval(window.__tracksTimer));
}

/** Writes `data` as JSON under scripts/perf/results/ and returns the path. */
export function writeResult(name, data) {
  mkdirSync(RESULTS, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const path = join(RESULTS, `${name}-${stamp}.json`);
  writeFileSync(path, JSON.stringify(data, null, 2));
  return path;
}
