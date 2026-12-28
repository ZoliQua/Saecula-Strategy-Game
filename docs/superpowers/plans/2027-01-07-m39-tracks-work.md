# M39 Tracks of Movement and Work Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** View-only traces of what moves and works: a V-shaped foam wake and bow spray behind moving ships, dust (or snow powder in winter) behind moving riders and carts, foot, hoof and wheel prints in snow (deer too), and chips, stone dust, gold sparks, leaves, chaff and splashes in time with the gatherers' tool strikes. Shown only on tiles the human sees right now, inside the camera view. Gameplay, AI, sims, saves and art pins stay bit-identical.

**Architecture:** Two pure, Phaser-free decision modules: `src/game/tracks.ts` (which unit leaves what, ground cover from snow and weather, when the next mark falls along the drawn path, fade) and `src/game/workFx.ts` (which work gives which particles, the strike moments of the `work` animation, per-unit thinning). A render-only `TrailFxSystem` (`src/ecs/systems/`, helpers in `src/ecs/systems/trails/`) is built and ticked by `SystemRunner` (live match only), after `WildlifeSystem`. It reads unit positions as `RenderSystem` draws them (`renderScreenPos`), the gatherers' targets, the moving deer (one narrow `WildlifeSystem` method) and the human's `FogOfWarData`. It draws pooled decals (`TimedImages`, ground depth) and pooled particles (`RowEmitters`). Snow amount and weather come from the existing `SystemRunner.setSnow` / `setClimate` callbacks. Small textures come from `src/iso/art/trailArt.ts`.

**Tech Stack:** Phaser 3 (Light2D images, particle emitters), strict TypeScript, Vitest (no DOM).

**Spec:** `CLAUDE.md` §9 "M39 — A mozgás és a munka nyomai" (commit fac8b24). Read it first; it is binding. Model: the M38 plan `docs/superpowers/plans/2027-01-03-m38-living-world.md`.

## Global Constraints

- Visual only. No ECS component, no save change (`schemaVersion` stays 22), no RNG of the game touched. Movement, AI, headless matches, sims, the round robin and art pin hashes are unchanged. `headlessMatch`, the AI and the gameplay modules must not import any M39 render module (`m37RenderSurface.test.ts` `RENDER_ONLY`).
- `src/game/tracks.ts` and `src/game/workFx.ts` import no Phaser (not even `import type`) and use no `Math.random`.
- Everything shows only where `fogData.isVisible(tx, ty)` is true (currently seen, not explored) and inside the camera view (`liveView` + `TRACKS.viewMarginPx`).
- No new setting toggle; always on, like the combat and building effects. Hungarian text: none expected; if any, only in `src/i18n/hu.ts`.
- Numbers: `TRACKS` and `WORK_FX` in a new `src/config/visualTracks.ts`, re-exported by `src/config/visual.ts` (`export * from './visualTracks';`).
- Budgets: new textures together ≤ 1 MB; headless frame p95 grows by ≤ 0.5 ms (96×96, 4 players, the M38 protocol); bundle < 2 MB gzip; land ≤ 256 MB, sea ≤ 400 MB.
- Not in scope: prints in mud or sand, building work animations, flags, new sounds, splash on cannon shots, minimap marks, the headless match.
- No new dependency; files under ~500 lines (`GameScene.ts` is at 502: change one existing line, add none); conventional English commits, no attribution lines. The controller sets commit dates. Dev server port 5196, never 5173.

## Review Focus

1. **A unit that jumps** (unloaded from a transport, converted, a loaded save, a deer relocated off a fresh building). It must not leave a straight line of prints or wake between the old and the new spot. Test in Task 1: `advanceTrail` with a step longer than `TRACKS.jumpTiles` resets the cursor and returns no marks.
2. **Fog after the mark.** A print left on a tile that later goes out of sight (the unit moved on, its sight left) hides; an enemy rider in an explored-only tile leaves nothing. Test in Task 4: `markShown` (fog, view) and the layer hides a mark whose tile turned unseen on the next fog re-check.
3. **Pause and game speed.** Marks age on game time: paused (delta 0) nothing fades and nothing new falls; 2× speed fades twice as fast. Test in Task 1 (`trackAlpha` and a zero-distance `advanceTrail`) and Task 4 (`update(0)` keeps every mark's age).
4. **A big army in view** (150 riders in snow, a fleet). The print cap `TRACKS.max` holds (the oldest goes first), the wake cap holds, and dust and work bursts per frame stay within `TRACKS.dust.maxPerFrame` / `WORK_FX.maxPerFrame`. Test in Task 4 (a `TimedImages` cap test with fake images) and Task 2 (`WorkGate` per-frame cap).
5. **The season edge.** Snow weight crossing `TRACKS.snowMin` mid-match: new prints start or stop at once; prints already on the ground keep fading out rather than vanish. Dust turns to snow powder at the same edge. Test in Task 1: `groundCover` exactly at, just under and over `snowMin`, with every weather.

---

### Task 1: Track decisions (pure)

**Files:**
- Create: `src/config/visualTracks.ts`, `src/game/tracks.ts`, `src/game/tracks.test.ts`
- Modify: `src/config/visual.ts` (one `export * from './visualTracks';` line after the wildlife one)

**Interfaces:**
- Produces, in `visualTracks.ts` (`as const`, documented per field; Plan decision on every value):
  `TRACKS = { snowMin: 0.35, lifeMs: 14000, fadeFrom: 0.55, max: 220, jumpTiles: 1.5, viewMarginPx: 64, fogRecheckMs: 250, alpha: 0.5, spacing: { foot: 0.32, hoof: 0.42, wheel: 0.26, deer: 0.36 }, sidePx: { foot: 2.2, hoof: 3, wheel: 4.5, deer: 2 }, wake: { lifeMs: 2600, max: 140, spacingTiles: 0.22, spreadPxPerSec: 7, refSpeed: 1.2, minAlpha: 0.45, tint: 0xf2f7fa, coldTint: 0xc9d6e0, sprayEveryTiles: 0.3, size: { fishing_boat: 0.55, transport: 0.85, trade_ship: 0.85, galley: 0.95, frigate: 1.25 }, sternPx: 10, bowPx: 12 }, dust: { everyTiles: 0.45, maxPerFrame: 12, tint: 0xd6be8c, snowTint: 0xf3f7fb } }`.
  `WORK_FX` is added in Task 2.
- Produces, in `tracks.ts`:
  - `type PrintKind = 'foot' | 'hoof' | 'wheel' | 'deer'`
  - `type TrailKind = 'wake' | PrintKind`
  - `trailKindOf(type: UnitType): Exclude<TrailKind, 'deer'>`: `isNavalType` → `'wake'`; `trade_cart`, `cannon` → `'wheel'`; `CAVALRY_CLASS` and `king` → `'hoof'`; else `'foot'`.
  - `raisesDust(type: UnitType): boolean`: `CAVALRY_CLASS`, `king`, `trade_cart`. The cannon and foot units do not.
  - `wakeScale(type: UnitType): number`: `TRACKS.wake.size[type]`; a naval type missing from the table → the transport's.
  - `type GroundCover = 'snow' | 'wet' | 'dry'`
  - `dominantWeather(w: WeatherState): Weather` (`fade ≥ 0.5 ? current : previous`, the `birdFactor` rule)
  - `groundCover(snow: number, w: WeatherState): GroundCover`: `snow ≥ TRACKS.snowMin` → `'snow'`; else dominant `rain` / `storm` / `snow` → `'wet'`; else `'dry'` (fog and clear are dry).
  - `printsOn(cover: GroundCover): boolean` (only `'snow'`), `dustLook(cover: GroundCover): 'dust' | 'snow' | null` (`dry` → dust, `snow` → snow powder, `wet` → none).
  - `interface TrailCursor { lastTx: number; lastTy: number; carry: number; side: 1 | -1; started: boolean }`, `newCursor(): TrailCursor`
  - `interface Mark { readonly tx: number; readonly ty: number; readonly side: 1 | -1 }` (fractional tile point on the drawn path)
  - `advanceTrail(c: TrailCursor, tx: number, ty: number, spacingTiles: number, out: Mark[]): void`: appends a mark every `spacingTiles` of distance walked since the last call, interpolated along the segment, alternating `side`. First call only seeds the cursor. A step longer than `TRACKS.jumpTiles` reseeds it with no marks. No movement → no marks.
  - `trackAlpha(ageMs: number, lifeMs: number, start: number): number`: `start` until `fadeFrom × lifeMs`, then linear to 0 at `lifeMs`; 0 after.
  - `wakeAlpha(speedTilesPerSec: number): number`: `clamp(speed / refSpeed, minAlpha, 1)` (density follows speed: the spacing is per tile, so faster ships mark more often per second and brighter).
  - `screenDir(dtx: number, dty: number): { x: number; y: number }`: the unit-length screen vector of a tile delta (`(dtx − dty) × 32, (dtx + dty) × 16`); `{0, 1}` for a zero delta.
  - `sideOffset(dir: { x: number; y: number }, px: number, side: 1 | -1): { x: number; y: number }`: perpendicular offset flattened onto the iso ground (y halved).

- [ ] **Step 1: Write failing tests** in `tracks.test.ts`:
  - `trailKindOf`: galley, frigate, fishing_boat, trade_ship → wake; trade_cart, cannon → wheel; knight, hussar, winged_hussar, king → hoof; villager, monk, swordsman → foot.
  - `raisesDust`: knight, scout, king, trade_cart true; cannon, swordsman, villager, galley false.
  - `wakeScale('fishing_boat') < wakeScale('galley') < wakeScale('frigate')`.
  - `groundCover`: snow 0.35 with clear → snow; 0.34 with clear → dry; 0.34 with rain, storm or snowfall (dominant) → wet; rain fading into clear at fade 0.6 → dry; fog → dry; snow 1 with storm → snow.
  - `dustLook`: dry → dust, wet → null, snow → snow; `printsOn` only for snow.
  - `advanceTrail`: first call no marks; walking 1 tile in 10 steps with spacing 0.25 → 4 marks, sides alternate, every mark lies on the segment; 0-length step → none; a 3-tile step → none and the next 1-tile walk measures from the new spot.
  - `trackAlpha`: `start` at 0 and at `fadeFrom × life`, half way down at the middle of the fade, 0 at and after `lifeMs`; a paused age (same ms twice) gives the same value.
  - `wakeAlpha`: speed 0 → `minAlpha`, `refSpeed` and above → 1.
  - `screenDir(1, 0)` points right-down with length 1; `sideOffset` is perpendicular to it.
  - Source check: `tracks.ts` text contains no `phaser` and no `Math.random`.
- [ ] **Step 2: Run** `npx vitest run src/game/tracks.test.ts`. Expect FAIL (module missing).
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same command and `npx tsc --noEmit`. Expect PASS.
- [ ] **Step 5: Commit** `feat: track and wake decisions (M39)`.

### Task 2: Work rhythm (pure)

**Files:**
- Create: `src/game/workFx.ts`, `src/game/workFx.test.ts`
- Modify: `src/config/visualTracks.ts` (`WORK_FX`), `src/ecs/systems/unitAnim.ts` (export the existing `WORK_FRAME_MS` and the per-entity phase as `animPhase(id: number | undefined): number`, used by `unitAnimState`, with no behaviour change; `unitAnim.test.ts` must pass unchanged)

**Interfaces:**
- `WORK_FX = { everyMs: 1200, maxPerFrame: 6, nodeScanMs: 500, strikeFrame: 2, counts: { wood: 3, stone: 3, leaf: 2, chaff: 2, splash: 3 }, goldSparks: 1, liftPx: { wood: 7, stone: 2, leaf: 3, chaff: 2, splash: 0 }, reachPx: 9 }` (Plan decision: frame 2 of `workPose` is the tool's down-stroke).
- `type WorkLook = 'wood' | 'stone' | 'leaf' | 'chaff' | 'splash'`
- `interface WorkNode { readonly type: ResourceType; readonly sea?: boolean; readonly farm?: boolean }`
- `workLookOf(unitType: UnitType, node: WorkNode): WorkLook | null`:
  - villager + wood → `wood`; villager + gold → `stone` (the system adds `goldSparks` FX sparks per burst); villager + food on a farm → `chaff`; villager + food, not farm, not sea → `leaf` (berries);
  - `fishing_boat` + sea food → `splash`;
  - anything else (a villager on a fish school, a boat on land food, any other unit type) → null.
- `strikesBetween(prevMs: number, nowMs: number, phaseMs: number): number`: how many strike moments `(t + phaseMs) mod cycle === strikeFrame × WORK_FRAME_MS` with `cycle = WORK_FRAME_MS × ANIM_FRAMES.work` fall in `(prevMs, nowMs]`; 0 when `nowMs ≤ prevMs`. `t` is `scene.time.now`, the clock `RenderSystem` animates with, so the particles meet the drawn swing.
- `class WorkGate { constructor(everyMs: number, maxPerFrame: number); beginFrame(): void; allow(key: object, nowMs: number): boolean; forget(key: object): void }`: true at most once per `everyMs` per key and at most `maxPerFrame` times between `beginFrame` calls. A refused key keeps its old time (it may fire on its next strike).

- [ ] **Step 1: Write failing tests** in `workFx.test.ts`:
  - `workLookOf`: the five looks above; villager on a sea node → null; fishing_boat on berries → null; swordsman on wood → null.
  - `strikesBetween`: over 6 000 ms → exactly 10 strikes for any phase; a window just covering one strike → 1, the window right after it → 0; reversed window → 0; the strike moment equals the start of frame 2 of `unitAnimState`'s work frames for the same phase (compare with `unitAnimState` on a fake working villager at that `now`).
  - `WorkGate`: the same key twice within `everyMs` → second false, after `everyMs` → true; seven keys in one frame with `maxPerFrame` 6 → six true; after `beginFrame` the seventh is allowed; `forget` lets a key fire at once.
  - Source check: no `phaser`, no `Math.random` in `workFx.ts`.
  - `npx vitest run src/ecs/systems/unitAnim.test.ts` still passes.
- [ ] **Step 2: Run** `npx vitest run src/game/workFx.test.ts`. Expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run src/game/workFx.test.ts src/ecs/systems/unitAnim.test.ts` and `npx tsc --noEmit`. Expect PASS.
- [ ] **Step 5: Commit** `feat: work strike rhythm and particle looks (M39)`.

### Task 3: Trail art

**Files:**
- Create: `src/iso/art/trailArt.ts`, `src/iso/art/trailArt.test.ts`

**Interfaces:**
- Consumes: `ART_SCALE`, `registerCanvas`, `registerStrip` (`iso/art/canvas.ts`), `toCanvas` and `Pixels` (`iso/art/weatherArt.ts`), as `wildlifeArt.ts` does.
- Produces:
  - `TRAIL_KEYS = { prints: 'trail_prints', foam: 'trail_foam', spray: 'trail_spray', bits: 'trail_bits' } as const` (the `trail_` prefix is what the perf tally counts).
  - `TRAIL_WORLD` world sizes (px at zoom 1; painted at `ART_SCALE`, shown at `1 / ART_SCALE`; Plan decision): prints frame 8×4, foam 22×9, spray 6×6, bits frame 4×4.
  - `PRINT_FRAME: Record<PrintKind, number>` = `{ foot: 0, hoof: 1, wheel: 2, deer: 3 }`; `paintPrints(): Pixels`, a 4-frame strip of soft blue-grey hollows (pressed snow, darker centre, lighter rim; the wheel frame is a short straight rut, the deer frame a small split hoof).
  - `paintFoam(): Pixels`, a soft white streak with a broken edge; `paintSpray(): Pixels`, a soft round droplet.
  - `BIT_FRAME: Record<Exclude<WorkLook, 'splash'> | 'drop', number>` = `{ wood: 0, stone: 1, leaf: 2, chaff: 3, drop: 4 }`; `paintBits(): Pixels`, a 5-frame strip: a pale wood chip, a grey stone fleck, a green leaf, a straw-gold chaff fleck, a water drop.
  - `trailArtBytes(): number` (sum of width × height × 4 over the four textures).
  - `generateTrailArt(scene: Phaser.Scene): void`, registering once, strips with their frames. The textures stay for the next match, like the weather and bird frames.

- [ ] **Step 1: Write failing tests** in `trailArt.test.ts`:
  - each painter is byte-identical on two calls, sized `TRAIL_WORLD × ART_SCALE` (strip width × frame count), non-empty, and leaves the outer 1 px ring of every frame transparent;
  - the strip frames differ from each other;
  - the print frames are darker than the snow they sit on (mean RGB of opaque pixels < 0xe0) and the foam is light (mean > 0xd8);
  - `trailArtBytes() < 64 * 1024` (far under the 1 MB budget, leaving room for any later growth);
  - `npx vitest run src/iso/art` still passes with every pin unchanged.
- [ ] **Step 2: Run** `npx vitest run src/iso/art/trailArt.test.ts`. Expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run src/iso/art` and `npx tsc --noEmit`. Expect PASS, pins unchanged.
- [ ] **Step 5: Commit** `feat: trail and work particle art (M39)`.

### Task 4: TrailFxSystem in the live match

**Files:**
- Create: `src/ecs/systems/TrailFxSystem.ts` (orchestration, per-entity cursors, stats), `src/ecs/systems/trails/PrintLayer.ts` (snow prints, deer included), `src/ecs/systems/trails/WakeLayer.ts` (foam arms and bow spray), `src/ecs/systems/trails/WorkLayer.ts` (work bursts), `src/ecs/systems/trails/trailView.ts` (+ `trailView.test.ts`: the pure per-frame decisions), `src/ecs/systems/combatFx/TimedImages.test.ts` (the cap with fake images)
- Modify:
  - `src/ecs/systems/WildlifeSystem.ts`: `forEachMovingDeer(fn: (key: object, tx: number, ty: number, running: boolean) => void): void` (`key` is the deer object), the poses of deer whose `deerPose(...).anim` is `walk` or `run` (nothing before the herds are placed or while the toggle is off). Read only; no change to the deer.
  - `src/scenes/game/SystemRunner.ts`: `readonly trails: TrailFxSystem`, built after `this.wildlife` as `new TrailFxSystem(scene, world, mapData, this.fogData, this.wildlife)`; `this.trails.update(delta)` right after `this.wildlife.update(...)`; `setSnow` also calls `this.trails.setSnow(amount)`; `setClimate` also calls `this.trails.setClimate(w)`; destroyed after `wildlife`. Add `devFx(): DevFx` returning `{ wildlife: this.wildlife, trails: this.trails }`.
  - `src/scenes/game/devTools.ts`: the last parameter becomes `fx: () => DevFx | null`; `__wildlife` reads `fx()?.wildlife`; new `window.__trails(cmd)`: `'stats'` → `TrailStats`, `'off'` / `'on'` → the dev-only `setDevEnabled(false | true)` (for the perf baseline; not a setting, not saved). Removed on teardown.
  - `src/scenes/GameScene.ts`: only the existing `() => this.runner.wildlife` argument becomes `() => this.runner.devFx()` (same line).
  - `src/config/m37RenderSurface.test.ts`: add `ecs/systems/TrailFxSystem.ts`, `ecs/systems/trails/PrintLayer.ts`, `WakeLayer.ts`, `WorkLayer.ts`, `trailView.ts` and `iso/art/trailArt.ts` to `RENDER_ONLY`; the comment says "M37–M39".

**Interfaces:**
- Consumes: Tasks 1–3; `renderScreenPos` (`renderPlacement.ts`, the drawn, interpolated position) and `unitAnimState` (`unitAnim.ts`); `TimedImages` (`combatFx/TimedImages.ts`); `RowEmitters` (`combatFx/RowEmitters.ts`); `GROUND_FX_DEPTH`, `STANDING_FX_DEPTH` (`combatFx/fxDepths.ts`); `FX_KEYS.dust`, `FX_KEYS.spark` (`iso/textures.ts`); `lit()`; `liveView`; `lerpColor`, `inView` (`wildlife/wildlifeView.ts`).
- `trailView.ts`, pure:
  - `markShown(fog: { isVisible(tx: number, ty: number): boolean }, tx: number, ty: number, view: ViewRect, sx: number, sy: number): boolean` (floors the tile; `inView` with `TRACKS.viewMarginPx`).
  - `movingNow(e: { movable?: { path: readonly unknown[] } }): boolean` (a non-empty path).
  - `drawnTile(e: { position: TileCoord; movable?: { path: readonly TileCoord[]; progress: number } }): TileCoord`: the fractional tile point `renderScreenPos` draws (the current tile lerped toward `path[0]` by the clamped `progress`), so marks fall under the sprite.
  - `wakeTint(snow: number): number` = `lerpColor(TRACKS.wake.tint, TRACKS.wake.coldTint, snow)` (Plan decision: in `SEASON_GRADE` the snow and `waterCold` weights are the same, so the `setSnow` amount follows the colder winter water).
  - `workPoint(unit: { sx: number; sy: number }, node: TileCoord, unitTile: TileCoord, look: WorkLook): { x: number; y: number }`: `WORK_FX.reachPx` toward the node along `screenDir`, lifted by `liftPx[look]`.
  - `interface TrailStats { prints: number; wakes: number; dust: number; bursts: number; cover: GroundCover; bytes: number; on: boolean }` (`dust` and `bursts` count emissions in the last second).
- `TrailFxSystem`:
  - `constructor(scene: Phaser.Scene, world: EcsWorld, map: { getTile(tx: number, ty: number): TerrainId; readonly width: number; readonly height: number }, fog: FogLike, deer: { forEachMovingDeer(fn: (key: object, tx: number, ty: number, running: boolean) => void): void })`
  - `update(gameDeltaMs: number): void`, `setSnow(amount: number): void`, `setClimate(w: WeatherState): void`, `setDevEnabled(on: boolean): void`, `stats(): TrailStats`, `destroy(): void`
- Behaviour:
  - Built lazily on the first update: `generateTrailArt`, the layers and their pools. Mark ages run on a game-time clock (`this.gameMs += gameDeltaMs`), passed as `now` to `TimedImages.update`; so pause freezes the fade and speed scales it. Particles are Phaser emitters (they freeze with the paused scene).
  - Movers: each frame, every entity with `unit`, `position`, `movable` and not `dying`. Skip unless `movingNow`, its tile is visible and its drawn point (`renderScreenPos`) is in view. Its cursor (a `Map<Entity, TrailCursor>`, dropped on `world.with('unit').onEntityRemoved`) advances with `drawnTile(e)`. A ship keeps a second cursor for the bow spray.
    - `wake`: marks every `wake.spacingTiles`; each mark spawns two foam images at the stern (`sternPx × wakeScale` behind along `screenDir`), one per arm, drifting outward at `spreadPxPerSec` and fading over `wake.lifeMs` from `wakeAlpha(movable.speed)`, scaled by `wakeScale`, tinted `wakeTint(snow)`, depth `GROUND_FX_DEPTH`; cap `wake.max`. Bow spray: one `trail_spray` particle at the bow every `sprayEveryTiles` (RowEmitters). A ship whose path is empty leaves nothing.
    - Land prints only when `printsOn(cover)` and the unit's tile is land: marks every `spacing[kind]`, a lit `trail_prints` image (frame `PRINT_FRAME[kind]`) offset by `sideOffset(sidePx[kind])` (a wheel mark spawns both ruts, one per side), alpha `trackAlpha(age, lifeMs, TRACKS.alpha)`, depth `GROUND_FX_DEPTH`. One `TimedImages` of cap `TRACKS.max` holds every print (the oldest is recycled first).
    - Dust: `raisesDust` units, every `dust.everyTiles`, one `FX_KEYS.dust` particle at the hooves or wheels on a RowEmitters pool tinted `dust.tint` (`dustLook` `'dust'`) or a second pool tinted `dust.snowTint` (`'snow'`); none when `'wet'`; at most `dust.maxPerFrame` per frame.
  - Deer: `forEachMovingDeer` feeds the same print path with kind `deer`; the cursor lives in a `WeakMap<object, TrailCursor>` keyed by the deer object the callback passes.
  - Work: every `WORK_FX.nodeScanMs` of game time a `Map<number, WorkNode & { position: TileCoord }>` of `resourceNode` entities (farm = `building.type === 'farm'`). Each frame, `gate.beginFrame()`; for each visible, in-view `gatherer` whose `unitAnimState(e, now).anim === 'work'` and whose `targetNodeId` resolves to a node with a non-null `workLookOf`: if `strikesBetween(lastNow, now, animPhase(e.id)) > 0` and `gate.allow(e, now)`, burst `counts[look]` bits (`trail_bits` frame, RowEmitters, short arc under gravity, `STANDING_FX_DEPTH` row) at `workPoint`, plus `goldSparks` `FX_KEYS.spark` particles for `stone`; a `splash` burst uses the drop frame and a small upward fan. `now` is `scene.time.now` (the render clock). Builders and repairers get nothing (not in the spec).
  - Fog re-check every `TRACKS.fogRecheckMs` of game time: a live print or foam image whose tile is not visible is hidden (`setVisible(false)`, it keeps ageing); it shows again if the tile is seen before it expires.
  - `setDevEnabled(false)` hides everything and skips all work until turned on.
- `TimedImages` gets no change (Task 4 only adds its test).

- [ ] **Step 1: Write failing tests.**
  - `TimedImages.test.ts` (fake `make()` objects with the `setActive/setVisible/setAlpha` chain): spawning `cap + 3` keeps `count === cap` and recycles the three oldest (their ticks stop being called); a tick returning false releases its image; `update` with the same `now` twice changes no age.
  - `trailView.test.ts`: `markShown` true for a visible tile in view, false for an explored-only tile and for a point outside the view margin; `movingNow` true for a path, false for an empty one or no `movable`; `drawnTile` at progress 0, 0.5 and 1 matches `screenToTile(renderScreenPos(e))` (± 1e-6); `wakeTint(0) === wake.tint`, `wakeTint(1) === wake.coldTint`; `workPoint` lies `reachPx` toward the node (± 0.01) and `liftPx` up.
  - `TrailFxSystem.test.ts`, only if a seam is cheap (follow `WildlifeSystem.test.ts`): with a fake scene that throws on any `add.*`, `update` while `setDevEnabled(false)` creates nothing; otherwise these behaviours are covered by the browser check.
  - `m37RenderSurface.test.ts` passes with the new modules listed.
- [ ] **Step 2: Run** `npx vitest run src/ecs/systems/trails src/ecs/systems/combatFx/TimedImages.test.ts src/config/m37RenderSurface.test.ts`. Expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the full suite `npx vitest run`, then `npx tsc --noEmit` and `npx eslint src`. Expect PASS; the sims and art pins unchanged; the count is the old count plus the new tests only.
- [ ] **Step 5: Browser check** on the dev server at 5196 (headless Chrome, the CDP recipe in memory `screenshot-recipe.md`), screenshots to the scratchpad, at zoom 1.0 and 0.5:
  - a medium Meadow match in fixed winter: villagers walking leave foot prints, a spawned knight hoof prints and snow powder, a trade cart and a cannon ruts; prints fade within ~14 s;
  - the same in summer: dust behind the knight and the cart, none behind swordsmen; `__weather('rain')` → no dust;
  - woodcutters, miners (sparks), berry pickers and a farmer: bits on the strike;
  - a Beltenger match: a moving galley and fishing boat leave V-shaped foam and bow spray (bigger behind a frigate), none when they stop; a fishing boat splashes while fishing; in winter the foam is greyer;
  - `__wildlife('herd')` in winter, a unit sent at the herd → deer prints;
  - an enemy rider in the fog leaves nothing; no console errors; `npm run smoke:input` 5/5.
- [ ] **Step 6: Commit** `feat: wakes, dust, snow prints and work particles in the live match (M39)`.

### Task 5: Perf options, measurements, docs

**Files:**
- Modify: `scripts/perf/lib.mjs` (texture tally: `trailMB` over keys starting with `trail_`; `bringTracks(page, { sea })`), `scripts/perf/texmem.mjs`, `scripts/perf/frametime.mjs`, `scripts/perf/README.md` and `README.hu.md`, `CLAUDE.md` (the M39 "Állapot" paragraph with the files, Claude's and the plan's decisions and the measured numbers, as M38 did), `README.md`, `README.hu.md`, `CHANGELOG.md`, `CHANGELOG.hu.md` (`[Unreleased]` → Added)
- `bringTracks(page, { sea })` (Plan decision; it changes the match, like `spawnShips` and `spawnTrade`): spawns for the human, on passable tiles the human sees near the view centre, 4 knights, 1 trade cart, 1 cannon and 4 swordsmen (`createUnit`), and on a sea map, on the sea nearest the view, 1 fishing boat, 1 galley and 1 frigate; then installs a page-side `setInterval` (real 3 s) that flips each mover's `moveIntent` between two tiles about 8 apart; returns `__trails('stats')`. `stopTracks(page)` clears the interval.
- Options:
  - `--tracks` (both scripts): after the town tour (texmem) or the warm-up and weather (frametime), call `bringTracks` and wait 10 s (prints, wake and dust live); log `__trails('stats')` before and after sampling.
  - `--no-trail-fx` (frametime): `__trails('off')` right after `bringTracks`. `--tracks --no-trail-fx` is the fair baseline (the same movers, the system off).
  - Winter prints: the existing `--season winter` (frametime) and `--winter` (texmem).

- [ ] **Step 1:** Run `npm run build` and record the gzip JS size (must be < 2 MB).
- [ ] **Step 2:** Run `npm run perf:texmem -- distinct6 --winter --tracks` and `naval6 --ships --trade --tracks`. Record `trailMB` (must be ≤ 1 MB) and the peaks against 256 / 400 MB, with the same runs without `--tracks` in the same session.
- [ ] **Step 3:** Run `npm run perf:frame -- --scenario medium4 --gpu --season winter --tracks` and the same with `--no-trail-fx`, at least 3 repeats each; then `--scenario inland4 --gpu --tracks` against `--no-trail-fx` for the wakes. Record the p95 values and the median delta (target ≤ +0.5 ms). If over: first lower `TRACKS.max`, `wake.max` and `dust.maxPerFrame`, then report.
- [ ] **Step 4:** Run the full suite, tsc, eslint and `smoke:input` 5/5. Write down the test count.
- [ ] **Step 5:** Update the docs in EN and HU and the CLAUDE.md state paragraph. Commit `docs: M39 state, README, CHANGELOG`.
