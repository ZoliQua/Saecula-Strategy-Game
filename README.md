<div align="center">

# ⬢ Saecula

**An isometric historical real-time strategy game that runs in your browser.**
Three ages · ten nations · AI rivals — from Rome to the Enlightenment.

[![Version](https://img.shields.io/badge/version-0.9.2-f5a857)](CHANGELOG.md)
[![CI](https://github.com/ZoliQua/Saecula-Strategy-Game/actions/workflows/ci.yml/badge.svg)](https://github.com/ZoliQua/Saecula-Strategy-Game/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6)
![Phaser](https://img.shields.io/badge/Phaser-3.80-8e44ad)

**English** · [Magyar](README.hu.md)

![Saecula main menu](docs/images/main-menu.jpg)

</div>

---

## About

*Saecula* (Latin: “ages, centuries”) is a single-player skirmish RTS in the
spirit of *Age of Empires II*, with a deliberately smaller scope. Pick a
nation, gather food, wood and gold, raise a town, train an army and lead your
people through three historical ages — while up to five AI rivals try to do
the same.

Everything you see and hear is **generated in code**: terrain, buildings,
units, lighting, sound effects and the adaptive music. There are no external
image or audio files.

The game's interface is in **Hungarian**; the code and the documentation are
in English and Hungarian.

## Features

- 🏛️ **Three ages** — Roman era, Middle Ages, Enlightenment. Each age brings
  new buildings and units, and every town visibly changes as it ages up.
- 🛡️ **Ten nations** — Hungarian, English, German, French, Spanish, Italian,
  Russian, Finnish, Polish and Ottoman. Each nation has its own architecture
  in each age, its own walls, unit gear and its own Wonder (Speyer, Versailles,
  the Alhambra, Florence, St Basil's, Petäjävesi, Wawel, the Süleymaniye…).
- ⚔️ **Fifteen unit types** — villagers, scouts, swordsmen, archers, knights,
  pikemen, crossbowmen, musketeers, cannons, cavalry and monks, and four
  ships: fishing boats, transports, galleys and frigates.
- 🎖️ **Unique units and bonuses** — every nation replaces one base unit with
  its own (hussar, longbowman, landsknecht, mousquetaire, conquistador,
  legionary, cossack, sissi, winged hussar, janissary) and has a permanent
  bonus.
- 🤖 **AI rivals** — four difficulty levels (Easy to Master) and three
  personalities (rusher, economist, defender), with no cheating.
- 🗺️ **Seven map types** — Meadow, Wilderness, Islands, Fortress, Random and
  two water maps, Inland Sea and Archipelago, in three sizes (64², 96², 128²)
  for 2–6 players.
- ⛵ **Navies** — build a dock on the shore, fish, fight at sea, and ferry an
  army across the water by transport (the AI does it too).
- 🏆 **Three victory conditions** — Conquest, holding a Wonder for ten minutes,
  or the best score when the 60-minute time limit runs out.
- 👑 **Two game modes** — Regicide (guard your king; lose it and you are out;
  on maps without sea) and King of the Hill (hold the marked hill at the map centre for eight
  minutes), both played by the AI too.
- 🤝 **Teams and match options** — fight with allied AIs against an enemy
  team (shared vision, team victory), add a 10- or 20-minute treaty, start
  with normal, high or deathmatch resources, and play at 1×, 1.5× or 2× speed.
- 💰 **Trade and landmarks** — build a market to exchange food and wood for
  gold at shifting prices, send trade carts and trade ships between friendly
  markets and docks, and raise your nation's own landmark (a frontier castle,
  a royal dockyard, a Hanseatic kontor, an academy, a mint, a bank palazzo, a
  log fortress, a lakeside sauna, a salt mine or a hamam), each with its own
  effect.
- 🌗 **Living world** — dynamic 2D lighting with normal maps, a day–night cycle,
  cast shadows, fog of war, construction and collapse animations.
- ❄️ **Seasons and weather** — spring, summer, autumn and winter follow each
  other every 15 game minutes (or pick one fixed season): autumn colours the
  trees, winter lays snow on the ground and on every roof. Rain, thunderstorms
  with lightning, snowfall and fog come and go with their own sound; the
  weather effects can be switched off in the display settings.
- 🦌 **Wildlife** — deer herds graze at the forest edges and bolt from passing
  units, crows take off from the woods and cross the view, gulls circle over
  the sea and fish leap from their schools. Only what you can see right now
  shows; it is scenery only (no hunting, no effect on play) and can be
  switched off in the display settings.
- 🎵 **Procedural audio** — positional sound effects and generative music per
  age that grows more intense with the action on screen.
- 💾 **Save and load** — five slots plus an autosave every five game minutes,
  all stored locally (IndexedDB).
- 📊 **Scores and statistics** — a live scoreboard, a villager overview, a
  tech tree, and a match log with win rates, per-nation and per-difficulty
  breakdowns, and JSON export.
- ⌨️ **Configurable controls** — rebindable keys, trackpad support (two-finger
  pan, pinch zoom) and contextual cursors.

## Screenshots

| | |
|---|---|
| ![A Spanish town in the Enlightenment](docs/images/spanish-town.jpg) | ![The in-game HUD with the live scoreboard](docs/images/hud.jpg) |
| A Spanish town in the Enlightenment | The HUD with the live scoreboard |

![The four construction stages of a Wonder](docs/images/wonder-stages.jpg)
<p align="center"><em>A Wonder rising through its construction stages</em></p>

## Quick start

You need [Node.js](https://nodejs.org/) 20 or newer.

```bash
git clone https://github.com/ZoliQua/Saecula-Strategy-Game.git
cd Saecula-Strategy-Game
npm install
npm run dev        # → http://localhost:5173
```

| Command | What it does |
|---|---|
| `npm run dev` | Development server with hot reload |
| `npm run build` | Type-check and production build into `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm test` | Run the unit and simulation tests (Vitest) |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript, strict mode |

## How to play

| Action | Default control |
|---|---|
| Select | Left click, or drag a box |
| Command (move, gather, build, attack) | Right click, or Ctrl + left click |
| Move the camera | `W` `A` `S` `D`, arrow keys, screen edge, two-finger drag |
| Zoom | Mouse wheel, pinch, or the `+` / `−` buttons on the map |
| Jump to your town centre | `H`, or the “Haza” (Home) button |
| Scoreboard / villager panel | `Tab` / `V` |
| Tech tree | `T`, or the pause menu |
| Delete the selected building | `Delete` or `Backspace` |
| Next idle villager | `.` |
| Rally point (with a training building selected) | Right click on the map; on the building itself to clear |
| Control groups | `Ctrl` + `1`…`9` save, `Shift` + digit add, digit recall, twice to centre |
| Attack-move | `Q`, then click on the map |
| Waypoint | `Shift` + right click on empty ground |
| Stop | `X` |
| Patrol | `P`, then click on the far end |
| Combat stance | Buttons on the selection panel |
| Select all of a type on screen | Double click an own unit or building (`Shift`: add) |
| Queue buildings | `Shift` + click while placing; the build tool stays |
| Jump to the latest attack alert | `Z` (again: the earlier ones) |
| Next match speed (1× → 1.5× → 2×) | `,` or click the speed chip by the clock |
| Train 5 at once | `Shift` + click a train button (or `Shift` + its key) |
| Cancel the whole training queue | `Shift` + click a queue item |
| Command panel button (build, train, research) | `E` `R` `F` `G` `C` `B` `U` `I` `O` `J` `K` `L` `N` `M` (by position) |
| Pause menu | `Esc` |

All of these except `Esc`, the arrow keys, the group digits and `Shift` for waypoints can be changed under
**Beállítások → Irányítás** (Settings → Controls). During a match, the pause menu's
**Irányítás** (Controls) card lists every key and mouse gesture with your current bindings.

## Tech stack

| | |
|---|---|
| Engine | [Phaser 3](https://phaser.io/) (WebGL, Light2D) |
| Language | TypeScript (`strict`, `noUncheckedIndexedAccess`) |
| Build | Vite |
| Game state | [Miniplex](https://github.com/hmans/miniplex) ECS |
| UI state | Zustand (vanilla), DOM overlay UI |
| Pathfinding | `pathfinding` (A\*) |
| Storage and validation | localforage (IndexedDB), zod |
| Tests | Vitest |

The ECS world is the single source of truth for the game; Phaser objects only
render it. The full architecture, scope and conventions live in
[`CLAUDE.md`](CLAUDE.md) (in Hungarian).

## Project status and roadmap

Saecula is at version **0.9.2**. See the [changelog](CHANGELOG.md) for what
each version contains.

| Milestone | Content | Status |
|---|---|---|
| M0–M3 | Engine, economy, combat, AI, three ages | ✅ 0.1.0 |
| M4–M5 | Eight nations with their own architecture | ✅ 0.2.0 |
| M6 | Save/load, audio, Wonder victory, Master AI | ✅ 0.2.0 |
| M7 | Playtest fixes, controls, scores, statistics | ✅ 0.2.0 |
| M8 | Unique units and nation bonuses | ✅ 0.3.0 |
| M9 | Time victory, lighter terrain when zoomed out | ✅ 0.4.0 |
| M10 | Shareable saves (JSON), perf scripts | ✅ 0.5.0 |
| M11 | Monks and monasteries: healing and conversion | ✅ 0.6.0 |
| M12 | Ten new technologies | ✅ 0.7.0 |
| M13 | A three-mission campaign | ✅ 0.8.0 |
| M14 | Ships, docks, fishing and two water maps | ✅ 0.9.0 |
| M18 | Tutorial, building repair, colour-blind team colours | 🔧 unreleased |
| M19 | Regicide and King of the Hill game modes | 🔧 unreleased |
| M20 | Campaign chapter 2 and three short scenarios | 🔧 unreleased |
| M21 | Two new nations: Polish and Ottoman | 🔧 unreleased |
| M24 | Campaign chapter 3 with the Polish and the Ottomans | 🔧 unreleased |
| M25 | Control groups, rally points, idle villager key | 🔧 unreleased |
| M26 | Self-defence, attack-move, waypoints, stop | 🔧 unreleased |
| M27 | Combat stances, patrol | 🔧 unreleased |
| M28 | Select by type, build queue | 🔧 unreleased |
| M29 | Attack alerts, minimap ring, jump to alert | 🔧 unreleased |
| M30 | Command panel hotkeys | 🔧 unreleased |
| M31 | Match speed during play | 🔧 unreleased |
| M32 | Batch training, clear the queue | 🔧 unreleased |
| M33 | Controls overview in the pause menu | 🔧 unreleased |
| M34 | Training spread over selected buildings | 🔧 unreleased |
| M35 | Idle fighters key, villagers' self-defence | 🔧 unreleased |
| M36 | Town bell: villagers shelter in the town centre | 🔧 unreleased |
| M37 | Seasons and weather | 🔧 unreleased |
| M38 | Living world: deer, birds, fish | 🔧 unreleased |
| M39 | Traces of movement and work: wakes, dust, prints | 🔧 unreleased |
| M40 | Wind in the foliage: bending trees and bushes, falling autumn leaves | 🔧 unreleased |
| M41 | Life of buildings: flags in the wind, scaffolding, forge sparks | 🔧 unreleased |
| M42 | Visible loads and the fallen: carried loads, battlefield remains | 🔧 unreleased |
| Next | Shaped by playtesting | 🔜 |

Out of scope by design: multiplayer, mobile touch controls, a long story campaign.

## Documentation

- [`CHANGELOG.md`](CHANGELOG.md) — version history
- [`CONTRIBUTING.md`](CONTRIBUTING.md) — how to contribute
- [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) — community guidelines
- [`CONTRIBUTORS.md`](CONTRIBUTORS.md) — the people behind the game
- [`CLAUDE.md`](CLAUDE.md) — scope and architecture (Hungarian)
- [`PROGRAM_TERV.md`](PROGRAM_TERV.md) — the detailed development plan (Hungarian)

## Contributing

Bug reports, ideas and pull requests are welcome. Please read
[`CONTRIBUTING.md`](CONTRIBUTING.md) first, and follow the
[Code of Conduct](CODE_OF_CONDUCT.md).

## License

Saecula is released under the [MIT License](LICENSE) © 2026 Zoltán Dul.

The game loads the [Inter](https://rsms.me/inter/) and
[Cinzel](https://fonts.google.com/specimen/Cinzel) fonts from Google Fonts;
both are licensed under the SIL Open Font License 1.1.
