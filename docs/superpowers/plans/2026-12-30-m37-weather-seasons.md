# M37 Weather and Seasons Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Purely visual seasons (spring → summer → autumn → winter) and weather (clear, rain, storm, snowfall, fog), with snow on roofs, a setup option, a display toggle and a HUD chip; gameplay, AI and sims stay bit-identical.

**Architecture:** Season and weather are pure functions of game time, map seed and `setup.season` (`src/game/seasons.ts`, `src/game/weather.ts`), so nothing new is saved except the setup field. A render-only `SeasonDirector` turns them into GPU uniforms for a season variant of the lit pipeline (terrain chunks and trees) and the `TerrainSurface` water shader, drives a building snow overlay (pattern of `damageTextures.ts`), and drives weather particles, fog veil, lightning and ambient dimming. Terrain is never repainted.

**Tech Stack:** Phaser 3 (WebGL pipelines, particle emitters), strict TypeScript, Vitest (no DOM), zod save schema.

**Spec:** `CLAUDE.md` §9 "M37 — Időjárás és évszakok" (commit 07faa43). Read it first; it is binding.

## Global Constraints

- Visual only: no change to movement, sight, gathering, combat, AI, headless matches; `headlessMatch` must not import any M37 render module. Existing sims and art pin hashes unchanged.
- Hungarian UI text only in `src/i18n/hu.ts`; M37 numbers (`SEASONS`, `WEATHER`, `SNOW_OVERLAY`, grade params) in `src/config/visual.ts`.
- `SEASONS.lengthMs` = 15 game minutes (900 000), `SEASONS.blendMs` = 60 000; order spring, summer, autumn, winter; cycling starts in spring.
- Setup `season`: `'cycle' | 'spring' | 'summer' | 'autumn' | 'winter'`; new-match default `'cycle'`; `MODE_DEFAULTS.season = 'summer'` (missions spread it, old match logs default to it); old saves migrate to `'summer'`.
- `schemaVersion` 22, migration `v21ToV22` with a real v21 fixture.
- Snow overlay: half resolution, per silhouette (team `@p<id>` stripped), LRU `SNOW_OVERLAY.max` (24), dropped when its source texture is freed.
- Weather particles: unlit, follow the camera view, depth above the world and below `FogLayer` (10000), capped by `WEATHER.maxDrops`.
- Settings: `weatherFx: boolean` (default `true`) in `isorts.settings.v1`; an old blob without it reads `true`. Off = no particles, flash, fog veil or dimming; season colours stay.
- Budgets: land ≤ 256 MB, sea ≤ 400 MB texture (`naval6 --ships --trade` was 396.5 MB); frame p95 +≤ 1 ms in snowfall/storm; bundle < 2 MB gzip.
- Commits: conventional, English, no attribution lines; dates set by the controller.

## Review Focus

1. Loading a save made in winter mid-blend: the colours, snow overlay and weather must match the saved game time on the first frame (no flash from summer). Test in Task 3 (`SeasonDirector` initial state from `gameElapsedMs`).
2. Game speed 2× and pause: season/weather follow game time, not real time; paused game = frozen weather timeline (particles may keep falling). Test in Task 1 (pure functions take game ms) and Task 3 (director update uses game delta / elapsed).
3. Canvas renderer (no WebGL): pipelines and postFX absent — the game must still run with summer colours and particles only. Guard + test of the "no pipeline" branch in Task 3.
4. A building texture released while its snow overlay is showing (building destroyed in winter): no dangling texture, overlay image hidden. Test in Task 4.
5. Fixed `'summer'` must render exactly like today: grade uniforms are identity and the season pipeline is not even swapped in (art pins and screenshots unchanged). Test in Task 2 (`seasonGrade('summer')` identity) and Task 3 (summer keeps `ISO_LIGHT_PIPELINE`).

---

### Task 1: Season and weather timelines (pure)

**Files:**
- Create: `src/game/seasons.ts`, `src/game/seasons.test.ts`, `src/game/weather.ts`, `src/game/weather.test.ts`
- Modify: `src/config/visual.ts` (add `SEASONS`, `WEATHER`)

**Interfaces:**
- Produces:
  - `type Season = 'spring' | 'summer' | 'autumn' | 'winter'`; `SEASON_ORDER: readonly Season[]`; `type SeasonSetting = 'cycle' | Season`; `SEASON_SETTINGS: readonly SeasonSetting[]` (in that order: cycle, spring, summer, autumn, winter).
  - `interface SeasonState { current: Season; next: Season; blend: number /* 0..1 toward next */; remainingMs: number /* until current ends; Infinity when fixed */ }`
  - `seasonAt(gameMs: number, setting: SeasonSetting): SeasonState`
  - `type Weather = 'clear' | 'rain' | 'storm' | 'snow' | 'fog'`
  - `interface WeatherState { current: Weather; previous: Weather; fade: number /* 0..1 into current */ }`
  - `weatherAt(gameMs: number, seed: number, setting: SeasonSetting): WeatherState`
- `SEASONS = { lengthMs: 900_000, blendMs: 60_000 }`; `WEATHER = { spellMs: 180_000, fadeMs: 20_000, maxDrops: 600, odds: Record<Season, Record<Weather, number>> }` with `snow` > 0 only in winter, `rain`/`storm` 0 in winter, `storm` highest in summer, `fog` highest in autumn; odds per season sum to 1.

- [ ] **Step 1: Write failing tests** — `seasonAt`: 0 ms cycle → spring, blend 0; 900 000 → summer; 3 600 000 → spring again; at `lengthMs - blendMs/2` blend = 0.5 toward next; fixed `'winter'` at any ms → winter/winter, blend 0, remainingMs Infinity; negative ms clamps to 0. `weatherAt`: same args → same result (determinism); spell boundaries change only every `spellMs`; with `'winter'` 2 000 spells never rain/storm; with `'summer'` never snow; over 4 000 spells per season the share of each weather is within ±0.04 of `WEATHER.odds`; `fade` goes 0 → 1 over `fadeMs` after a spell start; in cycle mode, spell season = the season at the spell start (snow never appears in a spring spell).
- [ ] **Step 2: Run** `npx vitest run src/game/seasons.test.ts src/game/weather.test.ts` — expect FAIL (modules missing).
- [ ] **Step 3: Implement.** `weatherAt` hashes `(seed, spellIndex)` with the project's seeded RNG helpers in `src/map/random.ts` (no `Math.random`, no global state); blend uses smoothstep.
- [ ] **Step 4: Run** the same command — PASS.
- [ ] **Step 5: Commit** `feat: season and weather timelines (M37)`.

### Task 2: Setup option, save schema 22, grade parameters

**Files:**
- Modify: `src/game/GameSetupConfig.ts` (field `season: SeasonSetting`, default `'cycle'` in `defaultSetupConfig`, sanitise like `speed`), `src/game/matchModes.ts` (`MODE_DEFAULTS.season = 'summer'`), `src/save/schema.ts` (`SCHEMA_VERSION = 22`, `season: enumOf(SEASON_SETTINGS)`, `StoredSetupSchema` default `'summer'`), `src/save/migrations/index.ts`, `src/ui/screens/GameSetup.ts` (new "Évszak" row after "Sebesség"), `src/i18n/hu.ts` (row label, five option names, HUD chip words for 4 seasons and 5 weathers, tooltip "Még {perc} perc", settings toggle label/tip)
- Create: `src/save/migrations/v21ToV22.ts` (+ test), `src/save/migrations/fixtures/v21-m36.json` (a real v21 save produced by the current serializer), `src/game/seasonGrade.ts` (+ test)
- Modify tests that assert the schema version / step chain (`index.test.ts`, the previous migration test's version assert, `allVersions.test.ts` adds v21), and any setup literal that `tsc` flags.

**Interfaces:**
- Consumes: Task 1 types.
- Produces:
  - `interface SeasonGrade { greenToAutumn: number; greenBoost: number; snow: number; bare: number; waterCold: number }` (all 0..1).
  - `seasonGrade(s: SeasonState): SeasonGrade` — mixes the per-season targets in `SEASON_GRADE` (`visual.ts`) by `blend`; `summer` = all zeros; winter has `snow` 1, `bare` 0.7, `waterCold` 1; autumn `greenToAutumn` 1, `bare` 0.25; spring `greenBoost` 1.
  - `isIdentityGrade(g: SeasonGrade): boolean`.
- Migration: adds `setup.season = 'summer'`, bumps version; nothing else.

- [ ] **Step 1: Failing tests** — `seasonGrade` summer identity and `isIdentityGrade` true; winter values above; halfway autumn→winter is the average; continuity (|Δ| < 0.02 between ms steps of 600 inside a blend). Migration: v21 fixture loads, gets `season 'summer'`, version 22; round trip of a setup with `season 'winter'`; malformed `season` rejected. Match-log record without `season` reads `'summer'`. `defaultSetupConfig().season === 'cycle'`; every mission setup has `'summer'`.
- [ ] **Step 2: Run** `npx vitest run src/game src/save src/campaign` — FAIL.
- [ ] **Step 3: Implement** (setup row uses the existing row helper the "Sebesség" row uses).
- [ ] **Step 4: Run** the full suite `npx vitest run` and `npx tsc --noEmit` — PASS.
- [ ] **Step 5: Commit** `feat: season setup option and save schema 22 (M37)`.

### Task 3: Season shader for terrain, trees and water + SeasonDirector

**Files:**
- Modify: `src/iso/art/lighting/IsoLightPipeline.ts` (factor the fragment into `buildIsoLightFrag(season: boolean)`; export `SeasonLightPipeline extends IsoLightPipeline`, key `SEASON_LIGHT_PIPELINE = 'IsoLightSeason'`, uniforms `uSeason` vec4 = (greenToAutumn, greenBoost, snow, bare) and `uScroll` vec2 for world-space noise; `setSceneSeason(scene, grade)` like `setSceneSun`), the game config pipeline registration (wherever `IsoLightPipeline` is registered), `src/map/TerrainSurface.ts` (uniform `uWaterCold`), `src/map/TerrainBake.ts` and `src/map/ForestLayer.ts` (accept a pipeline key to apply after `lit()`)
- Create: `src/scenes/game/SeasonDirector.ts` (+ test with a fake scene/pipeline adapter)
- Modify: `src/scenes/GameScene.ts` (construct after lighting; `update` with game delta and `gameElapsedMs`; first apply in `create` / after restore), `src/config/visual.ts` (`SEASON_GRADE` targets, autumn palette, snow colour, noise scale)

**Interfaces:**
- Consumes: `seasonAt`, `weatherAt`, `seasonGrade`, `isIdentityGrade`.
- Produces: `class SeasonDirector { constructor(port: SeasonPort, setup: GameSetupConfig); apply(gameMs: number): void; get season(): SeasonState; get weather(): WeatherState }`, where `interface SeasonPort { setGrade(g: SeasonGrade): void; usePipeline(season: boolean): void; onWeather?(w: WeatherState, s: SeasonState): void }`. Tasks 4–5 subscribe through `onWeather`-style hooks you add to the port; keep the director free of Phaser imports so it is unit-testable.
- Shader rules (GLSL, after the albedo sample, before lighting): greenness `w = clamp((g - max(r, b)) * 4.0, 0, 1)`; autumn mixes green pixels toward the autumn palette chosen by world-space noise; spring raises saturation of green; `bare` darkens/greys green toward bark brown (trees only matter, ground ok); snow mixes toward the snow colour by `snow * smoothstep(edge noise)` on all non-water ground and on tree tops (normal.y > 0.3). With `uSeason == vec4(0)` the output must equal the plain pipeline bit for bit (branch out early).

- [ ] **Step 1: Failing tests** for `SeasonDirector`: `setup.season 'summer'` → `usePipeline(false)` and never a non-identity grade; cycle at 2 750 000 ms (winter) → `usePipeline(true)`, `snow` 1, applied on the very first `apply` (restore case); grade updates only when it changes by > 0.002 (avoid per-frame uniform churn); weather callback fires on change only; `apply` with the same ms twice is a no-op.
- [ ] **Step 2: Run** `npx vitest run src/scenes/game/SeasonDirector.test.ts` — FAIL.
- [ ] **Step 3: Implement**; the Phaser adapter checks `renderer.type === Phaser.WEBGL` and that the pipeline exists, otherwise it is a no-op (canvas fallback). Menu, showcase and setup preview scenes never get a director (summer).
- [ ] **Step 4: Run** full suite, `npx tsc --noEmit`, `npx eslint src` — PASS; art pin tests unchanged.
- [ ] **Step 5: Browser check** (dev server on 5196, never 5173): start a skirmish with `season 'winter'`, then `'autumn'`, then `'spring'`; screenshot each at zoom 1.0 and 0.5 into the scratchpad; no console errors. Controller reviews the screenshots.
- [ ] **Step 6: Commit** `feat: seasonal colour grade for terrain, trees and water (M37)`.

### Task 4: Snow on roofs

**Files:**
- Create: `src/iso/art/snowOverlayArt.ts` (+ test), `src/iso/snowTextures.ts` (+ test), `src/ecs/systems/buildingFx/BuildingSnow.ts`
- Modify: `src/iso/art/isoPainter.ts` / `src/iso/art/lighting/normalLayer.ts` only as needed to expose the recorded roof polygons for a painted texture (keep existing draw logs and pins unchanged), the building-FX system that owns `BuildingFires` (register `BuildingSnow`), `src/config/visual.ts` (`SNOW_OVERLAY = { max: 24, scale: 0.5, ... }`)

**Interfaces:**
- Consumes: `SeasonDirector` snow amount (port hook added in Task 3, e.g. `onSnow(amount: number)`).
- Produces: `paintSnowOverlay(src: CanvasImageSource-like alpha + roofs: RoofPolygon[], scale: number): Canvas`; `snowOverlayTexture(scene, textureKey): string | null` (key `snow~<silhouette>`); `releaseSnowFor(textureKey)` hooked into the existing building-texture release path; `BuildingSnow.sync(amount)` sets alpha = amount on pooled Images matched to each visible building sprite (copy `BuildingFires.syncOverlay` geometry, depth +0.0005 so fire stays above snow).
- Walls, Wonder stages and landmarks included; units and ships not. When `amount` is 0 the pool is hidden and no overlay is painted.

- [ ] **Step 1: Failing tests** — painter: only pixels inside the source alpha AND inside a roof polygon become non-transparent; output size = ceil(src × 0.5); deterministic (two paints equal); a building without roofs gives null. Cache: team variants `…@p1`/`…@p2` share one key; 25th distinct silhouette evicts the least recently used; releasing the source drops the overlay (Review Focus 4); amount 0 paints nothing.
- [ ] **Step 2: Run** `npx vitest run src/iso` — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** full suite + tsc + eslint — PASS, pins unchanged.
- [ ] **Step 5: Browser check** winter skirmish with each age's town centre, houses, a wall and a Wonder in view (spawn via dev hooks); screenshots; no console errors.
- [ ] **Step 6: Commit** `feat: snow on roofs in winter (M37)`.

### Task 5: Weather effects, sound, toggle, HUD chip

**Files:**
- Create: `src/ecs/systems/WeatherFxSystem.ts` (Phaser side), `src/game/weatherFx.ts` (+ test: pure parameters per weather/fade — emit rate, drop speed/angle, fog alpha, ambient scale, lightning schedule), `src/iso/art/weatherArt.ts` (+ test: raindrop streak, snowflake, fog puff textures, tiny)
- Modify: `src/iso/art/lighting/LightManager.ts` (`setAmbientScale(k: number)` multiplying ambient and sun; default 1; menu unaffected), `src/audio/sfx/catalogue.ts` (procedural `weather_rain` loop, `weather_wind` loop, `thunder`), the audio watcher that starts ambient loops, `src/ui/settings.ts` (`weatherFx`), `src/ui/screens/SettingsDisplayTab.ts` (toggle), the HUD clock component + `src/ui/store.ts` (`seasonChip: { season, weather, remainingMs } | null`), `src/i18n/hu.ts`, `src/config/visual.ts` (`WEATHER_FX` numbers)

**Interfaces:**
- Consumes: `SeasonDirector` weather hook; `WEATHER.maxDrops`.
- Produces: `weatherFxParams(w: WeatherState, s: SeasonState): { rate: number; kind: 'rain' | 'snow' | null; fogAlpha: number; ambientScale: number; lightningEveryMs: number | null }`; `WeatherFxSystem` with `setEnabled(on: boolean)` reacting to `settingsStore`.
- Depths: particles 9000, fog veil 9500 (below `FogLayer` 10000, above `AmbientFxSystem` 8500). Lightning = `lighting.flash`-style full-view white flash ≤ 150 ms + thunder 0.6–2.5 s later (seeded, not `Math.random`, so a replay looks the same). Ambient scale: rain 0.88, storm 0.78, fog 0.9, snow 0.95, clear 1, faded by `fade`.

- [ ] **Step 1: Failing tests** — `weatherFxParams`: clear → rate 0, ambient 1; storm full fade → ambient 0.78 and lightning interval set; half fade from rain to clear → half rate and ambient 0.94; `rate ≤ WEATHER.maxDrops`; snow kind only for `snow`. Settings: old blob without `weatherFx` loads `true`; round trip false. Store chip text model (season + weather words, remaining minutes rounded up; fixed season → no remaining line). Weather art painters deterministic and within canvas.
- [ ] **Step 2: Run** targeted vitest — FAIL.
- [ ] **Step 3: Implement**; toggle off destroys/hides emitters, clears veil, sets ambient scale 1; HUD chip keeps showing.
- [ ] **Step 4: Run** full suite + tsc + eslint — PASS.
- [ ] **Step 5: Browser check** with `__timeScale` to step through a cycle: rain, storm (flash), snow, fog visible; toggle off in settings removes them; no console errors; `smoke:input` 5/5.
- [ ] **Step 6: Commit** `feat: weather effects, sound, display toggle and HUD chip (M37)`.

### Task 6: Measurements, docs, state

**Files:**
- Modify: `scripts/perf/texmem.mjs` (option `--winter`: start with `season 'winter'` and force snowfall via a dev hook, so overlays and particle textures are counted), `CLAUDE.md` (M37 "Állapot" paragraph with measurements and Claude's decisions), `README.md`, `README.hu.md`, `CHANGELOG.md`, `CHANGELOG.hu.md` ([Unreleased])

- [ ] **Step 1:** `npm run build` — record gzip JS size (< 2 MB).
- [ ] **Step 2:** `npm run perf:texmem -- distinct6 --winter` and `naval6 --ships --trade --winter`; record peaks vs 256 / 400 MB, and the same scenarios without `--winter` in the same session. If sea goes over 400 MB, reduce `SNOW_OVERLAY.max`/scale and re-measure; report.
- [ ] **Step 3:** frame time `npm run perf:frame` (96×96, 4 players) summer vs winter storm; record p95 delta.
- [ ] **Step 4:** full suite, tsc, eslint, `smoke:input` 5/5.
- [ ] **Step 5:** docs EN + HU; commit `docs: M37 state, README, CHANGELOG`.
