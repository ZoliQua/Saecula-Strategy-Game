# M38 Living World Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** View-only wildlife: herds of deer that graze, wander and flee from units, crows and gulls, and fish jumping over fish schools. They show only on tiles the human currently sees, and a "Élővilág" display toggle turns them off. Gameplay, AI, sims, saves and art pins stay bit-identical.

**Architecture:** Pure modules decide everything: herd placement from the map seed (`src/game/wildlife.ts`), the herd state machine (`src/game/herd.ts`), bird flights and fish jumps (`src/game/birds.ts`, `src/game/fishJump.ts`). Each uses its own seeded RNG, and none of it is an ECS entity or saved. A render-only `WildlifeSystem` is built and ticked by `SystemRunner` (live match only). It reads unit positions, the map and the human's `FogOfWarData`, and draws pooled Phaser sprites on the lit pipeline. The deer sheet is derived from the horse rig (`units/deer.ts`, `units/deerSheet.ts`) and baked lazily on the first sighting. Bird and fish frames are small drawn strips (`iso/art/wildlifeArt.ts`). Season and weather come from M37's `MatchWeather` through one new callback.

**Tech Stack:** Phaser 3 (Light2D sprites), strict TypeScript, Vitest (no DOM), zustand settings store with zod.

**Spec:** `CLAUDE.md` §9 "M38 — Élő világ: vadak, madarak, halak" (commit 7907a05). Read it first; it is binding. Model: M37 plan `docs/superpowers/plans/2026-12-30-m37-weather-seasons.md`.

## Global Constraints

- Visual only. Wildlife is not an ECS entity: it cannot be selected or hunted and blocks nothing. The save is unchanged (`schemaVersion` stays 22). Movement, AI, headless matches, sims, the round robin and art pin hashes are unchanged. `headlessMatch`, the AI and the gameplay modules must not import any M38 render module.
- Wildlife RNG: `createRng(wildlifeSeed(seed))` from `src/map/random.ts`. It must never touch the game's RNGs, and it must not use `Math.random` in the pure modules.
- Herd homes are a pure function of (seed, map, keep-away points). Deer move tile to tile, only onto `mapData.isPassable` tiles (passable terrain, no building or wall). They use no pathfinding.
- Wildlife is shown only where `fogData.isVisible(tx, ty)` is true (currently seen, not merely explored) and inside the camera view.
- Deer sheet: 5 painted headings plus 3 mirrored, the existing `PAINTED_HEADINGS` / `headingSlot` convention. Animations: `graze` 2, `walk` 6, `run` 6 frames. One texture holds both the stag and the doe frames. No civ, no team mask. Baked lazily on the first sighting, within `WILDLIFE.paintBudgetMs` per frame.
- Numbers: `WILDLIFE`, `BIRDS`, `FISH_JUMP` live in `src/config/visualWildlife.ts`, re-exported by `src/config/visual.ts` (`export * from './visualWildlife'`). `visual.ts` is already 519 lines. Hungarian text goes only in `src/i18n/hu.ts`.
- Setting `wildlife: boolean` in `isorts.settings.v1`, default `true`. An old blob without it reads `true`. It appears on the Megjelenítés tab. When off, nothing updates and nothing is placed or baked.
- Budgets: wildlife textures ≤ 2 MB in total. Headless frame p95 grows by ≤ 0.5 ms (96×96, 4 players). Bundle < 2 MB gzip. Land ≤ 256 MB, sea ≤ 400 MB.
- No new dependency; files under ~500 lines; conventional English commits, no attribution lines. The controller sets commit dates. Dev server port 5196, never 5173.

## Review Focus

1. **A building placed on a herd's home or on a deer's tile.** The deer must not stay inside the building's footprint, and the home moves. Test in Task 1: `stepHerd` with the current tile and the home blocked.
2. **A restored save.** On the same map with the same town centres, the homes are identical to the new-match homes. A loaded game must not crash when no valid home exists (for example on a tiny forestless map). Test in Task 1: placement determinism, and an empty result on an all-water map.
3. **Visibility edge.** A deer that walks from a visible tile into an explored-but-unseen tile disappears that frame. Birds over unseen ground are hidden too. Test in Task 3 (`visibleAt` helper) and Task 5 (the system hides the sprite).
4. **Game speed and pause.** Behaviour follows game delta: 2× speed doubles it, and the paused scene freezes it. Real-time-only code is limited to sprite interpolation. Test in Task 1: `stepHerd` with dt = 0 is a no-op, and two half steps ≈ one full step.
5. **Toggle off mid-match, then on again.** No sprites stay visible, no work runs while off, and turning it back on resumes without a re-bake. Test in Task 5 with a fake settings source on the system's enable path.

---

### Task 1: Herd placement and state machine (pure)

**Files:**
- Create: `src/config/visualWildlife.ts`, `src/game/wildlife.ts`, `src/game/wildlife.test.ts`, `src/game/herd.ts`, `src/game/herd.test.ts`
- Modify: `src/config/visual.ts` (one `export * from './visualWildlife';` line)

**Interfaces:**
- Produces, in `visualWildlife.ts` (`as const`):
  `WILDLIFE = { salt: 0x0d33f00d, herds: { small: 3, medium: 5, large: 7 }, herdSize: [3, 5], startClearTiles: 14, herdSpacingTiles: 12, forestEdgeTiles: 2, placeTries: 400, homeRadius: 5, relocateRadius: 8, fleeTiles: 5, calmTiles: 9, fleeMinMs: 2500, calmMs: 4000, walkTilesPerSec: 0.55, runTilesPerSec: 2.8, grazeMs: [3000, 9000], idleMs: [1500, 4000], scanMs: 250, grazeFrameMs: 700, walkCycleTiles: 1.1, runCycleTiles: 2.2, winterTint: 0xb4b0aa, scale: 0.82, paintBudgetMs: 2 }`.
  Also `BIRDS` and `FISH_JUMP` (filled in Task 3).
- Produces, in `wildlife.ts`:
  - `interface WildlifeMap { readonly width: number; readonly height: number; getTile(tx: number, ty: number): TerrainId; isPassable(tx: number, ty: number): boolean }`. `MapData` satisfies it.
  - `wildlifeSeed(seed: number): number`, defined as `(seed ^ WILDLIFE.salt) >>> 0`.
  - `herdCountFor(width: number): number`. Width ≤ 64 → `herds.small`, ≤ 96 → `medium`, otherwise `large`.
  - `interface HerdHome { readonly tx: number; readonly ty: number }`
  - `interface HerdPlan { readonly index: number; readonly home: HerdHome; readonly members: readonly { readonly stag: boolean; readonly tx: number; readonly ty: number }[] }`
  - `placeHerds(map: WildlifeMap, seed: number, keepAway: readonly TileCoord[]): HerdPlan[]`
  - `relocateHome(map: WildlifeMap, home: HerdHome, keepAway: readonly TileCoord[]): HerdHome | null`
- Placement rule (`placeHerds`):
  - Draw up to `placeTries` random tiles.
  - Accept a tile when all of these hold:
    - its terrain is `TERRAIN.grass` and `isPassable` is true;
    - a forest tile lies within `forestEdgeTiles` (Chebyshev distance);
    - it is ≥ `startClearTiles` (Euclidean) from every keep-away point;
    - it is ≥ `herdSpacingTiles` from the homes already chosen;
    - at least `herdSize[1]` passable tiles lie within 2 tiles.
  - The herd has `herdSize[0] + floor(rng × (herdSize[1] − herdSize[0] + 1))` members. Member 0 is the stag. The members stand on the nearest passable tiles around the home (ring scan, row order).
  - Stop at `herdCountFor(width)` herds, or return fewer when tries run out. It never throws.
- `relocateHome`: a deterministic ring scan out to `relocateRadius`, using the same acceptance rule except spacing.
- Produces, in `herd.ts`:
  - `type DeerState = 'graze' | 'idle' | 'wander' | 'flee' | 'calm'`
  - `type DeerAnim = 'graze' | 'walk' | 'run'`
  - `interface Deer { readonly stag: boolean; tx: number; ty: number; fromTx: number; fromTy: number; progress: number; facing: Direction; state: DeerState; timerMs: number; goal: HerdHome | null; animMs: number }`. `(tx, ty)` is the tile it stands on or moves to. `progress` runs 0..1 from `from`; 1 means it has arrived.
  - `interface Herd { readonly index: number; home: HerdHome; readonly deer: Deer[]; alarm: TileCoord | null; alarmMs: number; readonly rng: () => number }`
  - `createHerd(plan: HerdPlan, seed: number): Herd`. Its RNG is `createRng(wildlifeSeed(seed) + 7919 * (plan.index + 1))`.
  - `stepHerd(herd: Herd, map: WildlifeMap, threats: readonly TileCoord[], dtMs: number, keepAway: readonly TileCoord[]): void`
  - `deerPose(d: Deer): { tx: number; ty: number; anim: DeerAnim; frame: number; facing: Direction }`. It gives the fractional position. Frames: graze alternates 0 (head up) and 1 (head down) every `grazeFrameMs` while grazing; idle and calm hold frame 0. Walk and run frames come from the distance covered ÷ `walkCycleTiles` / `runCycleTiles` × 6.
- Rules for `stepHerd`:
  1. If `dt ≤ 0`, return.
  2. If any threat lies within `fleeTiles` of any deer, every deer goes to `flee`, `alarm` is set to the nearest threat, and `alarmMs` is set to 0.
  3. Flee: at `runTilesPerSec`, step to the 8-neighbour that maximises the distance from `alarm`. A diagonal step needs both of its orthogonal neighbours passable. A deer with no step that increases the distance stays put.
  4. Once `alarmMs ≥ fleeMinMs` and no threat is within `calmTiles`, the deer goes `calm` for `calmMs` (frame 0), then `idle`.
  5. Normal states: when `timerMs` runs out, draw the next state. Graze 0.55, idle 0.2 and wander 0.25 are local weights in `herd.ts`, documented. Graze and idle timers come from `grazeMs` / `idleMs`. Wander picks a passable goal within `homeRadius` of the home and walks greedily toward it at `walkTilesPerSec`. A deer outside `homeRadius` always chooses wander (it drifts back home).
  6. Only step onto `map.isPassable` tiles inside the map. A deer whose current tile became impassable jumps to the nearest passable tile at once (ring scan).
  7. If `!map.isPassable(home)`, set the home to `relocateHome(...) ?? home`.
  8. Facing comes from `directionFromDelta` (`src/types/index.ts`).

- [ ] **Step 1: Write failing tests.**
  - `wildlife.test.ts`:
    - the same (map, seed, keepAway) gives deep-equal plans;
    - another seed gives a different plan;
    - calling `Math.random` in between changes nothing;
    - every home is grass with forest within 2 tiles and ≥ 14 from every keep-away point;
    - the counts are 3 / 5 / 7 for 64 / 96 / 128 maps built from a real `generateMap` meadow;
    - member 0 is a stag and the rest are not;
    - the size is 3–5;
    - an all-water map gives `[]`;
    - a restored map with the same tiles and the same town centres gives the same homes.
  - `herd.test.ts`:
    - a unit at distance 3 makes every deer `flee`, and the deer's distance from it grows over 2 s;
    - after the threat leaves (> `calmTiles`) and `fleeMinMs + calmMs` passes, no deer is fleeing;
    - over 5 minutes with no threat, every deer stays within `homeRadius + 1` of the home;
    - with a blocked ring around the herd, no deer ever stands on a blocked tile;
    - a blocked current tile → the deer moves next step;
    - a blocked home → the home changes to a passable tile;
    - `dt = 0` changes nothing;
    - 2 × 500 ms ≈ 1 × 1000 ms in distance (±0.05 tile);
    - `deerPose` walk frames cycle 0..5.
- [ ] **Step 2: Run** `npx vitest run src/game/wildlife.test.ts src/game/herd.test.ts`. Expect FAIL (modules missing).
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same command and `npx tsc --noEmit`. Expect PASS.
- [ ] **Step 5: Commit** `feat: deterministic deer herds and their behaviour (M38)`.

### Task 2: Deer rig and lazily baked sheet

**Files:**
- Create: `src/iso/art/units/deer.ts`, `src/iso/art/units/deerSheet.ts` (+ `deerSheet.test.ts`), `src/iso/art/units/DeerArt.ts`
- Modify: `src/iso/art/units/horse.ts` (export the existing `gallopLeg`, `LegState` and `STAND` with no behaviour change), `src/iso/art/units/sheet.ts` (export the existing `shelfPack` with no behaviour change), `src/iso/art/units/materials.ts` (add `M.deer = { coat, belly, spots, antler, hoof, nose }`, appended so existing indices do not change)

**Interfaces:**
- Consumes: `Figure`, `FrameRaster`, `headingBasis`, `PAINTED_HEADINGS`, `headingSlot`, `halveNormals`, `shelfPack`, `spendPaintBudget`, `lit()`, and `shareNormalMap`-style `setDataSource`, as `UnitArt.register` does.
- Produces:
  - `drawDeer(fig: Figure, stag: boolean, anim: DeerAnim, i: number): void`. It is derived from `drawHorse`: the same leg model through `gallopLeg`, scaled by `WILDLIFE.scale`. The barrel is slimmer (about 0.75 of the horse's radii). The neck is longer and more upright. The head is small and tapered, with large ears. There is a white rump patch and a short tail. Light spots on the summer coat are `M.deer.spots` dots on the flanks. Only the stag has antlers: two branched capsule tines. There is no tack. Poses:
    - graze 0: head up;
    - graze 1: head down to the ground (neck pitched to about −60°);
    - walk: `gallopLeg` with a lateral-walk phase offset `[0, 0.5, 0.25, 0.75]` and a small bob;
    - run: the horse walk/gallop phases `[0.5, 0.62, 0, 0.1]`, more pitch, legs extended.
  - `DEER_ANIMS = ['graze', 'walk', 'run'] as const` and `DEER_FRAMES = { graze: 2, walk: 6, run: 6 }`.
  - `deerFrameIndex(stag: boolean, slot: number, anim: DeerAnim, i: number): number`. The layout is `variant × 5 × 14 + slot × 14 + offset(anim) + i` (variant 0 = stag).
  - `deerGeometry(): SheetGeometry-like { frames: FrameRect[]; blocks; width; height; frameCount: 140 }`. It is cached, with `PAD` / `RECT_PAD` matching `sheet.ts`.
  - `rasterizeDeerFrame(k: number): FramePixels` (no DOM).
  - `DEER_KEY = 'wildlife_deer'`
  - `deerArt(scene): DeerArtHandle | null` (returns null on the canvas renderer)
  - `pumpDeerArt(scene, budgetMs)`
  - `readyDeerFrame(k): number`. It falls back to graze 0 of the same variant and heading while unpainted.
  - `releaseDeerArt(scene)`
- Baking:
  - The first call allocates the albedo canvas, the half-size normal canvas and the shadow canvas, sized from the geometry.
  - It paints graze 0 of every heading and both variants synchronously (10 frames).
  - The rest is painted in `pumpDeerArt` through `spendPaintBudget`, uploading the dirty rectangles as `UnitArt.refresh` does.
  - There is no team mask.
  - The contact shadow is baked in the frames, so no cast shadow is registered.
  - The texture is removed when the match ends (`releaseDeerArt` from `WildlifeSystem.destroy`).

- [ ] **Step 1: Write failing tests** in `deerSheet.test.ts`:
  - every one of the 140 frames rasterizes with at least one opaque pixel;
  - no opaque pixel touches the packed rectangle's outer 1 px ring (within the canvas);
  - two rasterizations of the same frame are byte-identical (determinism);
  - stag graze 0 has opaque pixels above the doe's highest row for the same heading (antlers);
  - graze 1's highest opaque row is lower than graze 0's (head down);
  - `deerFrameIndex` is a bijection onto 0..139;
  - the albedo + normal (half) + shadow byte estimate is `< 1.6 MB`, which leaves room for birds and fish under 2 MB;
  - the existing unit pin tests (`npx vitest run src/iso/art`) still pass. Horse, sheet and materials exports must not change any hash.
- [ ] **Step 2: Run** `npx vitest run src/iso/art/units/deerSheet.test.ts`. Expect FAIL.
- [ ] **Step 3: Implement.** If the byte estimate is over budget, lower `WILDLIFE.scale` before anything else.
- [ ] **Step 4: Run** `npx vitest run src/iso/art` and `npx tsc --noEmit`. Expect PASS with pins unchanged.
- [ ] **Step 5: Commit** `feat: deer sheet from the horse rig, baked on first sighting (M38)`.

### Task 3: Birds and fish jumps (pure) and their frames

**Files:**
- Create: `src/game/birds.ts` (+ test), `src/game/fishJump.ts` (+ test), `src/iso/art/wildlifeArt.ts` (+ test)
- Modify: `src/config/visualWildlife.ts` (`BIRDS`, `FISH_JUMP`)

**Interfaces:**
- `BIRDS = { flock: [5, 9], passEveryMs: [25000, 60000], winterFactor: 0.4, startleCooldownMs: 30000, startleZoneTiles: 6, flySpeedPx: 70, altitude: [60, 110], gullCircleMs: 14000, gullRadiusPx: [40, 90], flapFrameMs: 90, shadowAlpha: 0.18, maxFlocks: 3 }`
- `FISH_JUMP = { everyMs: [3500, 9000], durationMs: 900, arcPx: 18, ringMs: 1100, drops: 4 }`
- `birds.ts`:
  - `birdFactor(w: WeatherState, s: SeasonState): number`. It is 0 when the dominant weather (`fade ≥ 0.5 ? current : previous`) is `storm` or `snow`; otherwise `s.current === 'winter' ? winterFactor : 1`.
  - `type BirdKind = 'crow' | 'gull'`
  - `interface Flight { kind: BirdKind; birds: { ox: number; oy: number; phase: number }[]; path: 'cross' | 'circle'; x0: number; y0: number; x1: number; y1: number; cx: number; cy: number; r: number; altitude: number; ageMs: number; lifeMs: number }` (world px)
  - `class BirdPlanner { constructor(seed: number); update(dtMs: number, input: BirdInput): Flight[] }`. It returns the newly spawned flights. Its RNG is `createRng(wildlifeSeed(seed) ^ 0xb1d5)`.
  - `interface BirdInput { view: ViewRect; factor: number; startles: readonly TileCoord[]; seaInView: TileCoord | null; forestInView: TileCoord | null; active: number }`
  - Rules:
    - a startle tile spawns a crow flock that rises from it and flies out of the view, unless its `startleZoneTiles` bucket fired within `startleCooldownMs`;
    - a pass timer drawn from `passEveryMs` and divided by `factor` (with factor 0, no new flights) spawns a gull circle when `seaInView` exists, otherwise a crow crossing from a view edge to the opposite edge;
    - nothing spawns when `active ≥ maxFlocks`;
    - the flock size is drawn from `flock`.
  - `flightPoint(f: Flight, bird: number): { x: number; y: number; groundX: number; groundY: number; frame: number; flip: boolean }`. The ground point is directly below, at `+altitude` screen y. Frames cycle 0..3 every `flapFrameMs`.
  - `startleTiles(units, map)`, a pure helper: the unit tiles that are passable and have forest 8-adjacent.
- `fishJump.ts`:
  - `class FishJumpPlanner { constructor(seed: number); update(dtMs: number, candidates: readonly TileCoord[]): TileCoord | null }`. The timer is drawn from `everyMs`; it returns null when there are no candidates.
  - `jumpPose(ageMs: number): { lift: number; tilt: number; ringScale: number; ringAlpha: number; dropT: number } | null`. It is null once past `max(durationMs, ringMs)`.
- `visibleAt(fog: { isVisible(tx: number, ty: number): boolean }, tx: number, ty: number): boolean`, in `birds.ts`, is the single helper for visibility. It floors its arguments and returns false outside the map.
- `wildlifeArt.ts` (the `weatherArt.ts` `Pixels` pattern):
  - `WILDLIFE_KEYS = { crow: 'wildlife_crow', gull: 'wildlife_gull', fish: 'wildlife_fish', ring: 'wildlife_ring', drop: 'wildlife_drop', shadow: 'wildlife_shadow' }`;
  - `paintBirdStrip(kind): Pixels`, 4 flap frames side by side, about 14×10 art px each;
  - `paintFish(): Pixels`, `paintRing(): Pixels`, `paintDrop(): Pixels`, `paintBirdShadow(): Pixels`;
  - `generateWildlifeArt(scene)` registers them, the bird strips as 4 frames.

- [ ] **Step 1: Write failing tests.**
  - `birdFactor`: storm → 0; snow → 0; summer clear → 1; winter clear → 0.4; rain fading into clear at fade 0.6 → 1.
  - `BirdPlanner` with a fixed seed:
    - factor 0 spawns nothing over 10 min;
    - factor 1 with no sea spawns only crows, about `10 min / mean(passEveryMs)` ± 50 %;
    - with `seaInView` it spawns gulls;
    - a startle at the same tile twice within 30 s gives one flock, and after 31 s a second;
    - `active = maxFlocks` spawns nothing;
    - the flock size stays within [5, 9].
  - `flightPoint`: the circle stays within radius; a cross flight ends outside the view.
  - `visibleAt`: a fake fog with one visible tile → only that tile is true, and an explored-only tile is false.
  - `FishJumpPlanner`: no candidates → always null; with candidates the jump count over 10 min is within ± 50 % of the mean rate; the result is always a candidate.
  - `jumpPose`: null after the end; `lift` is 0 at the ends and peaks at the middle.
  - Art: each painter is deterministic, within its size, non-empty; the strip has 4 frames that differ from each other.
- [ ] **Step 2: Run** `npx vitest run src/game/birds.test.ts src/game/fishJump.test.ts src/iso/art/wildlifeArt.test.ts`. Expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same command and `npx tsc --noEmit`. Expect PASS.
- [ ] **Step 5: Commit** `feat: crow and gull flights, fish jumps and their frames (M38)`.

### Task 4: "Élővilág" display toggle

**Files:**
- Modify: `src/ui/settings.ts` (`wildlife: boolean`, default `true`, `z.boolean().catch(true)`, saved field, `setWildlife(on)`), `src/ui/settings.test.ts`, `src/ui/screens/SettingsDisplayTab.ts` (a third section with its own small SVG icon and a `Segmented<'on' | 'off'>` id `wildlife`, synced in `sync`), `src/i18n/hu.ts`
- `hu.settings` copy: `wildlife: 'Élővilág'`, `wildlifeLabel: 'Vadak és madarak'`, `wildlifeOn: 'Be'`, `wildlifeOff: 'Ki'`, `wildlifeTip: 'Szarvasok, madarak és ugró halak. Csak díszítés: a játékmenetre nincs hatásuk.'`

**Interfaces:**
- Produces: `settingsStore.getState().wildlife` and `setWildlife(on: boolean)`. A same-value set neither writes nor notifies (the `setWeatherFx` pattern). `resetDefaults` restores `true`.

- [ ] **Step 1: Failing tests** in `settings.test.ts`:
  - an old blob without `wildlife` loads `true` and keeps its other fields;
  - `setWildlife(false)` round-trips through storage;
  - a garbage value (`"yes"`) reads `true`;
  - a same-value set does not call `setItem`.
- [ ] **Step 2: Run** `npx vitest run src/ui/settings.test.ts`. Expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run src/ui` and `npx tsc --noEmit`. Expect PASS.
- [ ] **Step 5: Commit** `feat: wildlife display toggle (M38)`.

### Task 5: WildlifeSystem in the live match

**Files:**
- Create: `src/ecs/systems/WildlifeSystem.ts` (deer, orchestration, toggle), `src/ecs/systems/wildlife/BirdLayer.ts`, `src/ecs/systems/wildlife/FishJumpLayer.ts`, `src/ecs/systems/wildlife/wildlifeView.ts` (+ test: the pure per-frame decisions)
- Modify:
  - `src/scenes/game/SystemRunner.ts`: construct `this.wildlife = new WildlifeSystem(scene, world, mapData, this.fogData, options.seed, townCentres(world))`. Tick it after `ambientFx.update` with the game `delta` and `realDelta`. `setSnow` also calls `wildlife.setWinter(amount)`. A new `setClimate(w, s)` forwards to `wildlife.setClimate`. Destroy it in `destroy`.
  - `src/scenes/game/MatchWeather.ts`: an optional constructor arg `onClimate?: (w: WeatherState, s: SeasonState) => void`, called inside the existing `onWeather` hook.
  - `src/scenes/GameScene.ts`: change only the existing `new MatchWeather(...)` line to pass `(w, s) => this.runner.setClimate(w, s)`. The file is at 502 lines; add none.
  - `src/scenes/game/devTools.ts`: `window.__wildlife(cmd)`. `'herd'` moves the nearest herd's home and members onto passable tiles around the most central tile the human currently sees, so a perf run can force deer into view. `'stats'` returns `{ herds, deer, shownDeer, flights, jumps, deerFramesPainted, bytes }`. Remove it on teardown like `__weather`.
  - `src/config/m37RenderSurface.test.ts`: add the M38 render modules (`WildlifeSystem.ts`, `wildlife/*.ts`, `iso/art/units/DeerArt.ts`, `iso/art/wildlifeArt.ts`) to `RENDER_ONLY`. Rename the comment to say "M37/M38".

**Interfaces:**
- Consumes: everything from Tasks 1–4, `liveView`, `lit()`, `tileToScreen`, `renderDepth`'s unit rule (depth = fractional `tx + ty + 0.3`), `settingsStore`.
- `townCentres(world): TileCoord[]` (in `wildlifeView.ts`): the origin + 1 of each standing `town_center`. These are the keep-away points (a new match's starts, or a restored save's standing towns).
- `wildlifeView.ts`, pure:
  - `deerVisible(fog, pose, view): boolean`
  - `threatsNear(units: Iterable<{ position: TileCoord; dying?: unknown }>, herds: readonly Herd[], radius: number): TileCoord[][]`, a per-herd bounding-box prefilter;
  - `fishCandidates(map, fog, view): TileCoord[]`, the `TERRAIN.fish` tiles that are visible and in view;
  - `seaTileInView(...)` and `forestTileInView(...)`, both deterministic (the first in row order from the view centre).
- `WildlifeSystem`:
  - `constructor(scene, world, map: WildlifeMap, fog: FogOfWarData, seed: number, keepAway: TileCoord[], enabled: () => boolean = () => settingsStore.getState().wildlife)`
  - `update(gameDeltaMs: number, realDeltaMs: number)`, `setClimate(w, s)`, `setWinter(amount: number)`, `destroy()`
- Behaviour:
  - Herds are placed lazily on the first enabled update. With the toggle off the update returns at once, and on a disable it hides every pooled object.
  - Every `WILDLIFE.scanMs` of game time it collects threats (all units with a position and not dying, any owner) and calls `stepHerd` for each herd with the accumulated game delta.
  - Each frame it poses each deer and shows a pooled `lit()` sprite only when `deerVisible`. Showing a deer calls `deerArt(scene)` the first time, then `pumpDeerArt(scene, WILDLIFE.paintBudgetMs)` every frame while frames are left. The frame is `readyDeerFrame(deerFrameIndex(...))`, flipped by `headingSlot`.
  - The sprite tint is `lerpColor(0xffffff, WILDLIFE.winterTint, winter)`.
  - Birds: `BirdLayer` spawns from the planner. Bird images use depth 8 600, above the ambient motes and below the weather (9 000). The ground shadow is a `wildlife_shadow` image at the bird's ground point, alpha `BIRDS.shadowAlpha`, depth = ground tile depth + 0.2. Birds are unlit. Their visibility is `visibleAt(fog, screenToTile(ground))`.
  - Fish: `FishJumpLayer` shows the fish arc, the ring and the drops at the jump tile, depth = tile depth + 0.25. Fish and birds advance on game delta, so a paused or slowed game freezes or slows them.
  - Pools are capped by the flock maximum × `maxFlocks` and a small fish pool. Nothing is created per frame.

- [ ] **Step 1: Failing tests** in `wildlifeView.test.ts` and `WildlifeSystem.test.ts`. The system test uses a fake scene adapter, or tests only the pure part; follow `SeasonDirector.test.ts`'s port style if the system needs a seam.
  - A deer on a visible tile in view is shown; the same deer on an explored-only tile or out of view is not.
  - `threatsNear` keeps a unit 4 tiles from a herd and drops one 40 tiles away.
  - `fishCandidates` returns only visible fish tiles in view.
  - Disabled: `update` does no placement (`herds.length === 0` via a `debugState()` getter).
  - Enabled → disabled → enabled: nothing is shown while disabled, and the herds keep their positions.
  - `townCentres` lists only standing town centres.
  - The render-surface test passes with the new modules listed.
- [ ] **Step 2: Run** `npx vitest run src/ecs/systems/wildlife src/ecs/systems/WildlifeSystem.test.ts src/config/m37RenderSurface.test.ts`. Expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the full suite `npx vitest run`, then `npx tsc --noEmit` and `npx eslint src`. Expect PASS. The sims and art pins must be unchanged, and the full-suite count must be the old count plus the new tests only.
- [ ] **Step 5: Browser check** on the dev server at 5196 (headless Chrome, the CDP recipe in memory `screenshot-recipe.md`), saving screenshots to the scratchpad:
  - a medium Meadow match; `__wildlife('herd')` puts a herd in view; screenshots at zoom 1.0 and 0.5;
  - a unit ordered next to the herd → the deer run away;
  - a Beltenger match: gulls over the water and a fish jump on a visible school;
  - a fixed-winter match: greyer coats and fewer birds; `__weather('storm')` → no new flocks;
  - the toggle off in the settings → everything gone;
  - no console errors; `npm run smoke:input` 5/5.
- [ ] **Step 6: Commit** `feat: wildlife in the live match: deer, birds and fish (M38)`.

### Task 6: Perf options, measurements, docs

**Files:**
- Modify: `scripts/perf/lib.mjs` (texture totals: a `wildlifeMB` sum over keys starting with `wildlife_`, including their `dataSource` normal maps and `#shadow`), `scripts/perf/texmem.mjs`, `scripts/perf/frametime.mjs`, `scripts/perf/README.md` and `README.hu.md`, `CLAUDE.md` (the M38 "Állapot" paragraph with measurements and Claude's decisions), `README.md`, `README.hu.md`, `CHANGELOG.md`, `CHANGELOG.hu.md` ([Unreleased] → Added)
- Option `--wildlife`, in both scripts:
  - after the match starts (texmem: after the town tour; frametime: after the warm-up), call `window.__wildlife('herd')`;
  - wait until the deer sheet is fully painted (`__wildlife('stats').deerFramesPainted === 140`);
  - force one fish jump or wait for one on `naval6`;
  - log `__wildlife('stats')`.
- Option `--no-wildlife` (frametime): set the setting off before the match starts. This gives the fair baseline.

- [ ] **Step 1:** Run `npm run build` and record the gzip JS size (must be < 2 MB).
- [ ] **Step 2:** Run `npm run perf:texmem -- distinct6 --wildlife` and `naval6 --ships --trade --wildlife`. Record `wildlifeMB` (must be ≤ 2 MB) and the peaks against 256 / 400 MB, with the same runs without `--wildlife` in the same session.
- [ ] **Step 3:** Run `npm run perf:frame -- --scenario medium4 --gpu --wildlife` and the same with `--no-wildlife`, at least 3 repeats each. Record the p95 values and the median delta (target ≤ +0.5 ms). If it goes over, first lower the bird `maxFlocks` and `WILDLIFE.scanMs`, then report.
- [ ] **Step 4:** Run the full suite, tsc, eslint and `smoke:input` 5/5. Write down the test count.
- [ ] **Step 5:** Update the docs in EN and HU, and the CLAUDE.md state paragraph (the files and the measured numbers, as M37 did). Commit `docs: M38 state, README, CHANGELOG`.
