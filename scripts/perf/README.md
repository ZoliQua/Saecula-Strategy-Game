# Perf scripts

**English** · [Magyar](README.hu.md)

Reproducible measurements for the performance budget (CLAUDE.md §10). The
scripts drive the game in headless Chromium through Playwright against the
Vite dev server (`window.__game` exists in dev only). They are not part of
the build or the test suite.

Playwright is not a project dependency. If it is missing, install it for the
run:

```sh
npm i --no-save playwright && npx playwright install chromium
```

If Playwright is installed but its own browser revision is not, point
`PERF_CHROMIUM` at a Chromium binary (for example an older Playwright
headless shell).

## Texture memory

```sh
npm run perf:texmem -- --scenario distinct6 --size 1280x720
```

The script starts a match, then visits four map points at every zoom
(`--zooms 1.2,1,0.9,0.8,0.7,0.65,0.5`) and keeps the worst total. Each
texture counts as width × height × 4 bytes for its image and its normal map.
Terrain chunks are also listed separately, with how many are resident at
full, mid and half resolution, as are the roof snow overlays (`snow~*`, own
image only: they borrow their building's normal map) and the weather particle
textures (`fx_weather_*`), and the wildlife textures (`wildlife_*`: the deer
sheet with its normal map and shadow, the bird and fish frames, M38). Phaser
reports a normal map at its image's size, so the total counts a half-size
normal map (unit sheets, the deer) at full size; `wildlifeMB` counts each
wildlife canvas at its own, uploaded size, `wildlifeTallyMB` in the total's
convention; `trailMB` counts the M39 trail textures (`trail_*`); `windMB` (with `--autumn`) the M40 leaf sheet (`wind_*`); `scaffoldMB` (with `scaffoldCount`) the M41 scaffold overlays (`scaffold~*`, no normal map) and `flagMB` the M41 flag cloth strip (`flag_*`, its normal map included), in every row (`buildingTally` in `libBuildings.mjs`); `loadMB` the M42 load strip (`load_*`, its normal map included; `carryTally` in `libCarry.mjs`), in every row. The JSON also groups the total by texture key prefix.

The peak is checked against the texture budget: 256 MB on a land map and
400 MB on a map with sea, where ships can be built (CLAUDE.md §10). The
script prints `WITHIN` or `OVER` and exits with code 1 when over. For the
naval worst case, `--ships` first gives every player one ship of each type,
so every civ's ship sheets are painted:

```sh
npm run perf:texmem -- --scenario naval6 --ships
```

## Frame time

```sh
npm run perf:frame -- --scenario medium4 --warmup 10 --seconds 30 --gpu
```

The script measures main-thread time from Phaser's pre-step to post-render
for each frame and reports the average, p95 and worst value. It first runs
`--warmup` game minutes at `--timescale` speed, so that armies exist.

Without `--gpu`, Chromium renders with SwiftShader (software GL). That makes
rendering slow and frames rare, so only compare such runs with each other,
and use `--warmup 0` or a small value.

## Lost WebGL context

```sh
node scripts/perf/contextlost.mjs [--shot card.png]
```

Checks the 1.0 safeguard: it starts a small match, forces a WebGL context
loss (`WEBGL_lose_context`), and checks that the card appears, the match is
stopped and saved, and "Reload and continue" loads the same match. It prints
`PASS` / `FAIL` per check and exits with code 1 on a failure.

## Options

| Option | Meaning |
|---|---|
| `--scenario` | `distinct6` (128×128 Islands, 6 players), `twoCiv` (96×96, Hungarian + English), `medium4` (96×96, 4 players), `inland4` (96×96 Inland Sea, 4 players, M38), `naval6` (128×128 Archipelago, 6 Hard players) |
| `--size` | Viewport, for example `1728x963` |
| `--url` | Use an already running dev server instead of starting one on port 5199 |
| `--gpu` | Keep Chromium's default GL backend |
| `--ships` | texmem only: one ship of each type per player before measuring |
| `--trade` | texmem only: every player at age 2 with a finished market, its landmark and a trade cart (M17) |
| `--winter` | texmem only: a fixed winter with forced snowfall; visits every town centre, then fills the roof snow cache (`SNOW_OVERLAY.max`) from the largest building silhouettes — the snow worst case (M37). Settles 6 s per view point |
| `--tour` | texmem only: the same town visits and settle time without winter, the fair baseline for `--winter` |
| `--season` | frametime only: fixed setup season (`cycle`, `spring`, `summer`, `autumn`, `winter`) |
| `--weather` | frametime only: forced weather after the warm-up (`clear`, `rain`, `storm`, `snow`, `fog`), faded in at 16× before sampling |
| `--onset` | frametime only (winter): frees and repaints every roof snow overlay every 2 s while sampling |
| `--wildlife` | both: brings a deer herd into sight (`window.__wildlife('herd')`) and waits until the deer sheet is fully baked (140 frames); texmem then, on a map with sea, waits for a fish jump on a seen school; the wildlife stats are logged (M38). texmem does this after the town tour, frametime after the warm-up and the weather, and samples with the herd in view |
| `--tracks` | both: brings movers into sight (`bringTracks`: 4 knights, a trade cart, a cannon and 4 swordsmen for the human, and on a map with sea a fishing boat, a galley and a frigate; a page-side timer sends them between two tiles about 8 apart every 3 s) and waits at least 10 s (up to 90 s in texmem, 60 s in frametime) until prints, dust or wakes are live; `window.__trails('stats')` is logged before and after sampling (M39). texmem does this after the town tour, frametime after the warm-up and the weather. It changes the match, like `--ships`. Foot prints need winter (`--winter` for texmem, `--season winter` for frametime); on sea the camera moves to the ships if the nearest sea is more than 10 tiles from the view |
| `--no-trail-fx` | with `--tracks`: `window.__trails('off')` right after the movers are brought — the fair baseline (the same movers, the system off). It then waits a fixed 10 s, while the run with the trails on waits until a trace is live (up to 60 s in `frametime.mjs`, 90 s in `texmem.mjs`), so on a slow machine the two runs of a pair can differ in elapsed game time |
| `--autumn` | texmem only: a fixed autumn with a forced storm (`window.__weather('storm')`); visits every town centre (settle 6 s), then looks at the densest group of deciduous trees (`bringForest` in `libWind.mjs`, fog lifted so the trees are seen, two swordsmen beside it) so falling leaves are alive; `windMB` is counted in every row (M40) |
| `--forest` | frametime only: the same `bringForest` view after the warm-up and the weather, waits 10 s and logs `window.__wind('stats')` before and after sampling (M40) |
| `--no-wind` | frametime only: `window.__wind('off')` right after (bend 0, no leaves; the sway branch in the shader still runs) — the fair baseline for the wind (M40). A run of the M39 commit (`2bebe84`) shows the old CPU rotation |
| `--construction` | both: the camera on the human's town centre (zoom 1) and six foundations for the human around it (2 barracks, 2 houses, a lumber camp, a mining camp; `bringConstruction` in `libBuildings.mjs`), each with two new villagers ordered to build; texmem waits 20 s (so the overlays are painted, and tallies the town view right then: the sweep moves the camera off the sites, whose scaffolds may then be released), frametime 3 s (with two builders a house rises in about 15 s and a barracks in about 30 s of game time, so the sample sees them rise and fade). `window.__buildfx('stats')` is logged (frametime: before, halfway through and after sampling; M41). texmem does this after the other setup steps, frametime after the warm-up and the weather. It changes the match, like `--ships` |
| `--no-building-life` | frametime only: `window.__buildfx('off')` right after the warm-up (no scaffold, ghost or sparks; the flag cloths held still) — the fair baseline for the M41 effects; `window.__buildfx('stats')` is logged before and after sampling |
| `--battle` | both: the camera on the human's town centre (zoom 1); 10 swordsmen for the human and 10 for the first AI on passable, visible tiles about 5 tiles apart, each ordered to attack one of the other side, and 6 villagers for the human with loads (2 wood, 2 gold, 2 food; half and nearly full: 0.9 of the capacity, so none walks off to deposit); a page-side timer (`window.__carryTimer`) walks the villagers between two tiles about 8 apart every 3 s (refilling their load) and sends idle living swordsmen at the nearest enemy one (`bringBattle` in `libCarry.mjs`). Waits 20 s, so about ten bodies lie; `window.__remains('stats')` is logged before and after sampling (texmem: after 20 s, with a tally of the town view, and after the sweep; M42). texmem does this after the other setup steps, frametime after the warm-up and the weather. It changes the match, like `--ships` |
| `--no-carry-fx` | frametime only, with `--battle`: `window.__remains('off')` right after the fight is brought (no load, no body) — the fair baseline (the same fight, the system off) |
| `--no-wildlife` | frametime only: turns the wildlife display setting off at the main menu, before the match starts — the fair baseline for `--wildlife` |

Results are written as JSON to `scripts/perf/results/` (git-ignored).
