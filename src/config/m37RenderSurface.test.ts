import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * M37–M42 render surface: the seasons' look, the weather effects, the
 * wildlife, the trails, the wind, the life of buildings and the carried loads are visual only. The headless match, the AI and the gameplay modules must
 * not load them, or a sim would pull Phaser-side code (and could change
 * with the art). This test walks the runtime import graph (type-only
 * imports aside) from those entry points and fails when it reaches one of
 * the M37–M42 render modules.
 */

const SRC = join(process.cwd(), 'src');

/** M37–M42 render, audio and art modules (relative to src/). */
const RENDER_ONLY = [
  'scenes/game/SeasonDirector.ts',
  'scenes/game/MatchWeather.ts',
  'ecs/systems/WeatherFxSystem.ts',
  'ecs/systems/buildingFx/BuildingSnow.ts',
  'iso/snowTextures.ts',
  'iso/art/snowOverlayArt.ts',
  'iso/art/weatherArt.ts',
  'iso/art/lighting/seasonShader.ts',
  'iso/art/lighting/seasonGate.ts',
  'audio/WeatherAudio.ts',
  'ecs/systems/WildlifeSystem.ts',
  'ecs/systems/wildlife/BirdLayer.ts',
  'ecs/systems/wildlife/FishJumpLayer.ts',
  'ecs/systems/wildlife/wildlifeView.ts',
  'iso/art/units/DeerArt.ts',
  'iso/art/wildlifeArt.ts',
  'ecs/systems/TrailFxSystem.ts',
  'ecs/systems/trails/PrintLayer.ts',
  'ecs/systems/trails/WakeLayer.ts',
  'ecs/systems/trails/WorkLayer.ts',
  'ecs/systems/trails/trailView.ts',
  'iso/art/trailArt.ts',
  'iso/art/flagArt.ts',
  'game/flagWave.ts',
  'iso/flagOverlay.ts',
  'ecs/systems/buildingFx/BuildingFlags.ts',
  'iso/art/lighting/isoLightVert.ts',
  'iso/art/lighting/swayQuad.ts',
  'map/forestSway.ts',
  'map/SwayBush.ts',
  'ecs/systems/WindFxSystem.ts',
  'ecs/systems/wind/LeafLayer.ts',
  'ecs/systems/wind/leafPlan.ts',
  'iso/art/leafArt.ts',
  'iso/art/scaffoldArt.ts',
  'iso/scaffoldTextures.ts',
  'ecs/systems/buildingFx/BuildingScaffold.ts',
  'ecs/systems/buildingFx/ForgeSparks.ts',
  'ecs/systems/buildingFx/forgeAnchors.ts',
  'ecs/systems/CarryFxSystem.ts',
  'ecs/systems/carry/LoadLayer.ts',
  'ecs/systems/carry/carryView.ts',
  'ecs/systems/carry/RemainsLayer.ts',
  'iso/art/loadArt.ts',
];

const isSource = (f: string) => f.endsWith('.ts') && !/\.(test|testkit|sim\.test)\.ts$/.test(f) && !f.endsWith('.d.ts');

function filesIn(dir: string): string[] {
  return readdirSync(dir)
    .map((n) => join(dir, n))
    .flatMap((p) => (statSync(p).isDirectory() ? filesIn(p) : isSource(p) ? [p] : []));
}

/** Runtime imports of a file: `import type` and `export type` lines are skipped. */
function runtimeImports(file: string): string[] {
  const text = readFileSync(file, 'utf8');
  const out: string[] = [];
  for (const m of text.matchAll(/^\s*(import|export)\s+(type\s+)?[^'";]*?from\s+['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)|^\s*import\s+['"]([^'"]+)['"]/gm)) {
    if (m[2]) continue;
    const spec = m[3] ?? m[4] ?? m[5] ?? '';
    if (!spec.startsWith('.')) continue;
    const base = resolve(dirname(file), spec);
    const hit = [`${base}.ts`, join(base, 'index.ts'), base].find((p) => existsSync(p) && statSync(p).isFile());
    if (hit) out.push(hit);
  }
  return out;
}

/** Every module reachable from `entries`, with the chain that first reached it. */
function reachable(entries: string[]): Map<string, string[]> {
  const seen = new Map<string, string[]>();
  const queue = entries.map((e) => [e] as string[]);
  while (queue.length) {
    const chain = queue.shift()!;
    const f = chain[chain.length - 1]!;
    if (seen.has(f)) continue;
    seen.set(f, chain);
    for (const dep of runtimeImports(f)) if (!seen.has(dep)) queue.push([...chain, dep]);
  }
  return seen;
}

const rel = (p: string) => relative(SRC, p).split(sep).join('/');

describe('M37–M42 render modules stay out of headless and gameplay code', () => {
  // A pure render decision may live in src/game (game/flagWave.ts): it is not an entry itself.
  const entries = [
    ...filesIn(join(SRC, 'ai')),
    ...filesIn(join(SRC, 'game')),
    join(SRC, 'ai/testing/headlessMatch.ts'),
    join(SRC, 'ecs/testing/miniSim.ts'),
  ].filter((f) => !RENDER_ONLY.includes(rel(f)));

  it('the listed render modules exist', () => {
    for (const f of RENDER_ONLY) expect(existsSync(join(SRC, f)), f).toBe(true);
  });

  it('no runtime import chain from src/ai, src/game or the headless runners reaches them', () => {
    const graph = reachable(entries);
    const leaks = RENDER_ONLY.filter((f) => graph.has(join(SRC, f))).map((f) => graph.get(join(SRC, f))!.map(rel).join(' → '));
    expect(leaks).toEqual([]);
    // The walk really covers the sim: the runner reaches the systems it steps.
    expect(graph.size).toBeGreaterThan(100);
  });
});
