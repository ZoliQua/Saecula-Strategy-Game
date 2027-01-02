# Changelog

**English** · [Magyar](CHANGELOG.hu.md)

All notable changes to Saecula are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project
uses [Semantic Versioning](https://semver.org/). Before 1.0, a new milestone
or larger feature set raises the minor version and a release with only fixes
raises the patch version.

## [Unreleased]

### Added

- **Visible loads and the fallen:** a villager who carries something now shows
  it: a log bundle on the shoulder for wood, a sack with a golden glint for
  gold, a basket of berries or grain for food (the grain basket after a farm,
  the berries otherwise), small up to half a load and bigger above. The load
  rides the walk with a slight bob and sway, follows the heading (mirrored
  shoulder), hides during the work animation (the tools are in the hands) and
  shows and hides together with the unit (fog, transport, town centre shelter);
  it is lit like the unit. A fishing boat with a catch carries a fish heap on
  deck. A fallen land unit (cavalry too) leaves its last death frame on the
  ground, a little darker and greyer, for a minute, then fades out; at most
  60 bodies stay solid (in a big battle the oldest fade sooner). A body shows
  the unit's own sheet frame and does not keep that sheet in memory (it
  vanishes with it), shows only on tiles you see right now, and clicks,
  hovering and selection pass through it. Ships (they sink), buildings and the
  king are as before; no blood. One small new texture strip (`load_items`,
  about 90 KB with its normal map). No new switch. Looks only: play, the AI
  and saves (schema 22) are unchanged. `perf:texmem` and `perf:frame` take
  `--battle`, `perf:frame` also `--no-carry-fx`; `perf:texmem` reports
  `loadMB` in every row.
- **Life of buildings:** the flags painted on buildings (town centres,
  military buildings, towers, docks, markets, landmarks, Wonders) now fly in
  the wind: the pole stays in the building texture, the cloth is a separate,
  team-tinted, animated strip on an anchor the painter records. It points
  downwind, flaps faster and stretches out in strong wind, droops in calm air;
  the wall banners and the hill standards fly in the same wind. A building
  under construction wears timber scaffolding that follows its own outline
  (poles, ledgers on both faces, braces and a ladder, stopping at the eaves),
  rises with the work and fades out when the building is done; the part
  not yet built shows as a faint plan of the finished building. Finished
  blacksmiths, foundries and mints throw a few sparks from their forge. Only
  what you can see moves (your own buildings always, others on visible
  tiles). No new switch, and “Weather effects” does not affect them. HUD
  pictures keep a still cloth; the placement ghost stays clothless. Looks
  only: play, the AI and saves (schema 22) are unchanged. `perf:texmem` and
  `perf:frame` take `--construction`, `perf:frame` also
  `--no-building-life`; `perf:texmem` reports `scaffoldMB` and `flagMB` in
  every row.
- **Wind in the foliage:** trees and bushes now bend in the wind instead of
  rocking rigidly: the top of the sprite leans and sways while the trunk
  stays put, each tree with its own phase and with gusts running across the
  forest like waves. The bend is computed on the GPU (a vertex shader in the
  lit pipelines), so no repaint and no new tree texture. The wind comes from the
  weather: weak in clear weather, fog and snow, medium in rain, strong in
  a storm; its direction is fixed per match, so the crowns and the falling
  leaves lean the same way (the rain's slant is unchanged and roughly agrees). In autumn, yellow, orange and brown
  leaves fall from the deciduous trees you can see and drift downwind
  (more in a storm, none in winter); they follow the “Weather effects”
  switch, the sway always runs. Looks only: play, the AI and saves (schema
  22) are unchanged. `perf:texmem` takes `--autumn` and reports `windMB`;
  `perf:frame` takes `--forest` and `--no-wind`.
- **Traces of movement and work:** moving ships leave a V-shaped foam wake and
  a bow splash (size by ship type, fainter when slow, colder in winter);
  mounted units and trade carts raise small dust puffs on dry
  ground (none in rain, storm or snow); in winter, units on land leave
  foot prints, carts and cannons wheel tracks, and deer hoof prints, which
  fade after about 14 seconds; workers throw wood chips, stone dust, gold
  sparks, leaves or chaff, and fishing boats a splash, in the rhythm of their
  work. Only on ground you see right now and inside the view, with capped,
  pooled particles. Looks only: play, the AI and saves (schema 22) are
  unchanged. `perf:texmem` and `perf:frame` take `--tracks` and
  `--no-trail-fx`; texmem also reports `trailMB`.
- **Living world:** deer herds (a stag with antlers and his does) graze, wander
  and rest at the forest edges, and bolt at a gallop when a unit comes close,
  then calm down and drift back; in winter their coats are greyer. Small
  flocks of crows take off from the woods when a unit steps to the forest edge
  and now and then cross the view; on maps with sea, gulls circle over the
  water; fish leap from the schools you see, with a splash ring and drops.
  The birds cast a faint shadow, are rarer in winter and stay away in storms
  and snowfall. Only what you see right now shows (not the explored but unseen
  ground). The display settings have a new "Élővilág" (wildlife) switch. Looks
  only: the animals are not units, cannot be selected or hunted, never block a
  path and are not saved; play, the AI and saves (schema 22) are unchanged.
  `perf:texmem` and `perf:frame` take `--wildlife`, `perf:frame` also
  `--no-wildlife` and a new `inland4` scenario (96×96 Inland Sea, 4 players).
- **Seasons and weather:** a new "Évszak" (Season) row on the setup screen:
  cycling (the default: spring, summer, autumn and winter, 15 game minutes
  each, starting in spring) or one fixed season. Spring brings fresher green
  and blossom, autumn gold, orange and rust trees, winter snow on the ground
  and on every roof, bare broadleaf trees and colder water. Rain,
  thunderstorms with lightning and thunder, snowfall (winter only) and fog
  follow a schedule set by the map seed, with rain and wind sound; rain and
  fog dim the light a little. A chip beside the clock shows the season and the
  weather ("Ősz · eső"), its tooltip the minutes left of the season. The
  display settings have a new "Időjárás-effektek" (weather effects) switch;
  off, there are no particles, lightning, dimming or weather sound, and the
  season colours stay. Looks only: movement, sight, gathering, combat and
  the AI are unchanged. Campaign missions and older saves play in summer and
  look as before. Saves move to schema 22. `perf:texmem` takes `--winter`.
- **Town bell:** select your own finished town centre and press "Harang":
  your villagers within 20 tiles drop their work and take shelter in the
  nearest town centre with room (10 each). While anyone is inside, the town
  centre shoots arrows that grow stronger with every two villagers inside.
  "Vége a riadónak" lets them out, back to the work they left. A town centre
  that falls lets its villagers out alive. Saves move to schema 21; older
  saves load as before.
- **Idle fighters and villagers' self-defence:** `Shift` with the idle villager
  key (`.` by default) selects your next idle fighter (ships too) and centres
  the camera on it. An idle villager now hits back at an enemy unit that comes
  close to it, chases it a few tiles at most and then walks back; a
  working villager keeps working.
- **Training from several buildings:** with several of your finished buildings
  of one type selected (for example every barracks, by double-click), each unit
  you train goes to the one with the shortest queue, and `Shift` spreads the
  batch of five over them. A building busy researching is skipped.
- **Controls overview:** a new **Irányítás** (Controls) card in the pause menu
  lists every key and mouse gesture in five groups (camera, selection, orders,
  building and training, panels), with your current bindings and command
  gesture.
- **Batch training:** `Shift` + click on a train button (or `Shift` + its
  hotkey) queues five units, as five clicks would; if the queue, stock or
  population runs out part-way, a notice says how many went in and why.
  `Shift` + click on a queue item cancels the whole queue with a full refund.
- **Match speed during play:** the `,` key (rebindable) or a click on the new
  speed chip beside the clock steps the match speed 1× → 1.5× → 2× → 1×, with
  a notice. A save keeps the current speed; the match log keeps the speed the
  match started at.
- **Select by type:** a double click on one of your units selects every unit
  of that type on screen; on one of your buildings, every building of that
  type. With `Shift` they are added to the current selection.
- **Build queue:** while placing a building, `Shift` + click lays the site and
  keeps the build tool, so you can lay several. A selected villager that is
  already building queues the new site and builds it next; an idle one starts
  on it straight away. Any other order clears the queue. Saves move to schema
  20; every older save still loads.
- **Map marks:** waypoint, attack-move, patrol and rally marks now each draw
  at their own tile's depth, so a far mark no longer shows in front of a
  nearer building.
- **Command panel hotkeys:** each build, train and research button shows a
  key in its corner (`E`, `R`, `F`, `G`, `C`, `B`, `U`, `I`, `O`, `J`, `K`, `L`,
  `N`, `M`, by position). Pressing it does exactly what a click does, with the
  same warnings. A key you bound to a command stays that command's.
- **Attack alerts:** when one of your units or buildings is hit away from the
  camera, a notice says so, the alert horn sounds and a red ring pulses on the
  minimap at the spot. Two fronts give two alerts; one fight does not repeat
  itself. Press `Z` (rebindable: "Ugrás a riasztásra") to centre the camera on
  the latest alert, and again for the earlier ones.
- **Combat stances:** the selection panel shows three stance buttons for your
  fighting units. *Aggressive* (the default) fights back and chases as
  before; *Defensive* answers only enemies that come very close and gives up
  a chase soon; *Stand ground* never moves and only attacks what is in its
  own range. A stance stays through new orders and is saved.
- **Patrol:** `P` (rebindable), then a click on the map, sends the selected
  fighters back and forth between where they stand and the clicked tile,
  fighting on the way like an attack-move. Any other order or `X` ends it;
  the selected units' patrol ends show as rings. Saves move to schema 19;
  every older save still loads.
- **Self-defence:** your idle soldiers now fight back. An idle fighting unit
  (not a villager) attacks the nearest enemy unit it can see within a few
  tiles, gives up a chase that drags it too far, and walks back to where it
  stood. It never starts on a building by itself.
- **Attack-move:** `Q` (rebindable), then a click on the map, sends the
  selected fighters there; on the way they fight the enemy units they meet
  (then buildings, but not walls) and march on. A right click or `Esc`
  cancels.
- **Waypoints:** `Shift` + right click (or the command gesture) on empty
  ground adds a waypoint to a walking unit's route; the selected units'
  waypoints show as small dots.
- **Stop:** `X` (rebindable) makes the selected units drop every order and
  stand. Saves move to schema 18; every older save still loads.
- **Control groups:** `Ctrl` + `1`…`9` saves the selected own units and
  buildings as a group, `Shift` + digit adds to it, the digit recalls it, and
  pressing it twice quickly centres the camera on the group. Fallen, converted
  and boarded members drop out. Groups are not saved with the match.
- **Rally points:** with a training building selected, a right click (or the
  command gesture) on the map sets its rally point, shown as a small flag in
  your colour; a click on the building itself clears it. Newly trained units
  walk there, and a villager or fishing boat sent onto a resource starts
  gathering it. Saves move to schema 17; every older save still loads.
- **Idle villager key:** `.` (rebindable) selects the next idle villager and
  centres the camera on it, with a notice when none is idle.
- **Campaign chapter 3:** three more missions after *The King's Head*,
  unlocked in order, with the two new nations: *The Salt Mine* (Polish:
  reach the Middle Ages, build the Wieliczka salt mine, gather 1500 gold),
  *The Janissaries* (Ottoman, from the Middle Ages: build the hamam, train 6
  janissaries, reach the Enlightenment) and *The Winged Hussars* (Polish, in
  the Enlightenment against two Hard Ottoman AIs: hold 20 minutes, field 8
  winged hussars). The campaign list has a third chapter, missions are
  numbered 1–9, and the campaign now ends after mission 9. Saves move to
  version 16; old saves and campaign progress load unchanged.
- **Two new nations, Polish and Ottoman** (ten in all). Each has its own
  architecture in all three ages, walls, unit gear, Wonder and landmark:
  - **Polish:** Biskupin row houses, Kraków brick Gothic with the uneven twin
    towers, Renaissance attic parapets; the Wawel; the *winged hussar*
    replaces the cavalry (age 3); villagers move 10 % faster; the Wieliczka
    salt mine produces gold.
  - **Ottoman:** banded Byzantine walls and saucer domes, Seljuk portals and
    kümbet cones, classical lead domes and pencil minarets; the Süleymaniye;
    the *janissary* replaces the crossbowman (age 2); barracks, archery range
    and stable train 10 % faster; the hamam heals nearby units.
- The mixed ("Vegyes") AI draw picks from all ten nations, so the same seed
  can give other AI nations than before (the map is unchanged). Campaign
  missions keep their old line-ups, and a loaded save keeps its own nations.
- Saves move to version 15.
- **Campaign chapter 2:** three more missions after *Age of Wonders*, unlocked
  in order: *New Shores* (Spanish, Archipelago: a dock, fishing boats, galleys
  and the Middle Ages), *The Hansa Roads* (German, with an ally and a
  20-minute treaty: a market, the Hanseatic Kontor, trade carts and 2000 gold)
  and *The King's Head* (French, Regicide against two Hard AIs).
- **Short scenarios:** three standalone missions, always available, ticked
  when won: *The Hill* (King of the Hill), *Race for the Wonder* and *The Last
  Bastion* (hold 15 minutes against two Hard AIs).
- The campaign list is split into the two chapters and the short scenarios;
  a "win the match" objective names the mission's ways to win, and a landmark
  objective names the nation's own landmark.
- Saves move to version 14.
- **Regicide:** a new victory mode on maps without sea: Meadow, Wilderness,
  Islands and Fortress (greyed out with the reason on the others: the king's
  mounted sheets together with the ship sheets would break the water-map
  texture budget). Every player starts with a king next to the town centre; a
  player is out when the king dies or the last town centre falls. Losing the
  king brings that player's town centres down with it. The king cannot be
  trained, does not fight or count toward population, cannot be converted and
  can be healed. It wears a crown over its head and on the minimap,
  and you are told when your king is under attack and when any king falls.
- **King of the Hill:** a new victory mode on Meadow, Wilderness and Fortress
  maps (greyed out with the reason on the others). A marked 7×7 hill near the
  map centre cannot be built on; while only one team's fighting units
  (not villagers) stand on it, that team's clock runs, and the first team to
  hold it for 8 minutes in total wins. A contested or empty hill, and the
  treaty, stop every clock. The hill's ring and standards take the holder's
  colour, and a HUD panel shows every team's clock. Conquest still wins in
  both new modes; Wonder and time victory are off.
- The AIs play both modes at every level, without cheating: they keep their
  king at home and out of seen danger, strike a visible enemy king first, and
  in King of the Hill march to the hill and hold it, setting out early when a
  rival's clock passes the halfway mark, even with a smaller army.
- Saves move to version 13.
- **Tutorial:** a step-by-step first mission at the top of the campaign list
  (gather wood, build a house, gather food, six villagers, barracks, three
  swordsmen, repair a damaged house, reach the Middle Ages), with a short hint
  under each step that names your command click. Always available; it does not
  unlock or lock campaign missions.
- **Building repair:** right-click (or your command click) your own or an
  ally's damaged, finished building with villagers to repair it. Repairing
  back to full health costs half the building's price, paid as it goes; it
  stops with a notice when you run out. A building that took damage in the
  last 5 seconds cannot be repaired (no repairing under fire). Farms keep the
  farming order.
- The Medium, Hard and Master AIs repair damaged buildings when no enemy is
  near.
- **Colour-blind friendly team colours:** a new "Display" settings tab with
  an Okabe–Ito palette, applied from the next match.
- Saves move to version 12.
- **Market:** a new age-2 building. Buy or sell 100 food or wood for gold;
  each trade moves that resource's price, and selling costs a fee. It trains
  trade carts.
- **Trade carts and trade ships:** send them between two of your own or an
  ally's markets (docks for ships) at least 20 tiles apart; each arrival pays
  gold by distance, more toward an ally. A trade ship looks like a transport.
- **Landmarks:** every nation can raise one landmark from age 2 with its own
  art and effect — Hungarian Végvár and Russian Osztrog shoot like strong
  towers, the English Royal Dockyard trains ships faster, the German Hanseatic
  Kontor raises trade gold, the French Academy speeds up research (not
  age-ups), the Spanish Mint makes gold, the Italian Bank improves market
  rates, and the Finnish Sauna heals nearby units.
- The Medium, Hard and Master AIs build a market and their landmark, sell
  surplus for gold, and trade with an ally's market.
- Saves move to version 11.

- **Teams:** choose up to `AI count − 1` allied AIs on the setup card. Allies
  never fight or convert each other, share their vision, and win or lose as a
  team (conquest, Wonder and time victory count the team). Allied AIs attack
  the enemy team; the score panel and the game-over card mark allies.
- **Treaty:** an optional 10- or 20-minute treaty. Until it ends, players of
  different teams cannot hurt or convert each other, the AIs launch no attack,
  and an attack order becomes a move. A countdown shows under the clock.
- **Starting resources:** normal (200 food, 200 wood, 100 gold), high or
  deathmatch.
- **Game speed:** 1×, 1.5× or 2× game time; camera scrolling stays at real
  speed.
- Saves move to version 10; older saves load with the new options at their
  defaults.

- **Lost graphics safeguard:** if the browser takes back the game's graphics
  memory (a lost WebGL context), the running match stops and is saved to
  the autosave slot, a card explains what happened, and "Reload and
  continue" picks the match up where it stopped.

### Changed

- **Free-for-all Regicide and King of the Hill:** with two or more AIs and no
  allies, every AI now attacks its nearest opponent (you or another AI)
  instead of all of them raiding you; in a six-player Regicide your king no
  longer falls in the first few minutes. Other modes, team matches and
  one-AI matches and the campaign play exactly as before.
- The "Mind" victory mode is now called "Hódítás, Csoda vagy idő" (conquest,
  Wonder or time), since it never included Regicide or King of the Hill.
- **Polish and Ottoman workshops and forts:** the barracks, archery ranges,
  stables and blacksmiths of both new nations are now drawn in their own style
  in every age (log-and-reed Biskupin halls, Kraków brick Gothic, Zamość attic
  parapets; banded Byzantine domes, Seljuk portals and kümbet cones, Osmanlı
  lead domes), instead of the shared Roman, medieval or baroque buildings. The
  age-3 forts got their own look (a white-stone attic crest for the Polish,
  domed kiosks with crescents for the Ottoman), and the Ottoman age-2 Rumeli
  towers a machicolated gallery.
- **Texture budget:** 256 MB on land maps as before, 400 MB on maps with sea,
  where every nation's ships may be on screen (owner's decision).

### Fixed

- **Shift build placement with every queue full:** when every selected
  villager is already building and its build queue is full, the site is no
  longer laid and paid for with nobody to build it; a notice says the queue
  is full.
- **Patrol from an edited save:** a patrol saved without its current leg now
  starts walking instead of leaving the unit frozen.
- A villager moving on to its next queued site starts its walk from a clean
  step.
- **Campaign list:** on a short window (1280×720) the list scrolls inside its
  card, so every mission and the back button stay reachable.
- **Game-over table:** in a team match the "Szövetséges" (ally) chip no longer
  squeezes the ally's nation name to a single letter; it wraps under the
  name, and the card scrolls in a short window instead of cutting off its
  button.
- **Medium, Hard and Master AIs on water maps** found their dock at 8
  villagers instead of 10. The opening raid's hold stopped villager training
  at about 9, so the dock came only after the raids, and water games were
  decided by who happened to have one.
- **Health bars under fog:** a damaged enemy's health bar no longer
  shows on explored ground that is out of sight.

### For developers

- A test loads, plays on and re-saves a real save of every save version
  (1–9).
- Perf scripts: the `naval6` scenario (128×128 Szigetvilág, six players),
  `--ships`, the per-map texture budget check and `contextlost.mjs`.

## [0.9.2] — 2026-11-08

Small fixes.

### Fixed

- **Szigetvilág** (archipelago) on a small map with six players no longer
  fails to generate on some seeds (e.g. 273): every start's gold lodes now
  find room on its island, and dock sites keep clear of the town centre.
  Islands still never join. The same seed now gives a different map than
  in 0.9.1 for six-player Szigetvilág on 64×64, some six-player Beltenger
  maps on 64×64 and, rarely, a six-player Véletlen (random) map on 64×64.
  All other templates, and every template's 64×64 two- and three-player,
  96×96 four- and six-player and 128×128 six-player maps, are unchanged.
  Saves are not affected (they store the terrain).
- The **Medium AI** gets its two monks in time with every nation: it trains
  them ahead of its army (still only from gold its cannon savings leave).
  Hard and Master AIs are unchanged.
- The transport ship's description takes its capacity from the game's
  settings instead of a typed-in number.

### Added

- For developers: an opt-in round-robin of Hard AIs on a water map
  (`BALANCE=water`, 96×96 Beltenger) that reports each nation's win rate.

## [0.9.1] — 2026-11-08

Balance check of the unique units and nations after M11–M14.

### Changed

- The **Cossack** (Russian) has 50 HP instead of 60 and attack 5 instead
  of 6: at equal cost it no longer beats the swordsman, the scout's
  counter, and Russian AIs no longer win three games in four. It stays a
  fast raider.
- The **Spanish** gold-gathering bonus is +25 % instead of +15 %; Spain
  was the weakest nation in AI-against-AI games.
- Saves from 0.9.0 load as before: a Cossack saved at 60 HP keeps its
  60 HP (a test now guards this); newly trained Cossacks have 50.

### Added

- Balance checks for developers: an equal-cost duel test (in CI) that
  keeps every unique unit near the unit it replaces and beaten by that
  unit's counters, and an opt-in round-robin of AI matches between all
  eight nations (`BALANCE=1`) that reports each nation's win rate.
- `npm run smoke:input`: a dependency-free headless-Chrome check of
  drag-select, click-select, right-click and Ctrl+click commands against
  a running dev server (`scripts/smoke/`).

### Fixed

- A unit ordered again onto the same transport walks to it anew instead of
  standing still.
- A transport unloading beside both banks of a strait, or near its target
  but beside only the far bank, puts its units on the land the target is
  on (it sails on to that bank first).
- A ship no longer drops an attack the moment its target steps briefly out
  of reach from the water (a villager walking inland and back); it gives up
  only after the target has stayed out of reach for a while.
- Ships find the water they can sail to without re-scanning the whole sea
  each time, which removes frame spikes on large water maps with many idle
  ships.
- The map generator's dock sites follow the same shore minimum as dock
  placement.

## [0.9.0] — 2026-11-01

Ships and water maps (M14 milestone).

### Added

- Four ships, trained at the new **dock** (built on the shore, one side
  along open water): the **fishing boat** fishes fish schools and brings
  the food to the dock; the **transport** carries up to five land units;
  the **galley** shoots ships and the shore; the **frigate** (Enlightenment)
  batters ships and buildings. Every nation paints its hulls in its own
  colours; the sails show the owner's colour.
- **Transports**: right-click an own transport with land units selected to
  board it (it comes to meet them); right-click land with a loaded
  transport to put the units ashore there, or press **Kirakodás**. A sunk
  transport takes its cargo down with it.
- Ships move on water only. Melee units cannot attack a ship and monks
  cannot convert one; archers, towers and other ships can.
- **Fish schools** on the water, and two new map types: **Beltenger**
  (inland sea: a lake in the middle, walkable all round) and
  **Szigetvilág** (archipelago: every player on an island of their own;
  armies cross only by transport). Every start gets a dock site and fish.
- The AI builds a dock where it has water, fishes, keeps a fleet of galleys
  (and frigates) and, on islands, lands its army from transports.
- Cursors for boarding and unloading, and ship sounds.
- Saves are schema version 9 (older saves load as before).

### Fixed

- **Szigetvilág**: on a small map with five or six players, neighbouring
  islands no longer join into one land; a large map with two or three
  players is no longer all forest and generates again.
- A transport unloading in a narrow strait puts its units only on the shore
  it sailed for, never on the far bank.
- The unload cursor shows over any land a loaded transport would unload on,
  also where a unit or a resource stands.
- AI ships no longer chase targets on water they cannot reach (a lake behind
  the land), and a ship gives up an attack on a target out of its reach.
- Hard and Master AI raids no longer set out for villagers across the sea.

## [0.8.1] — 2026-11-01

Fixes from the code review of 0.4.0–0.8.0.

### Fixed

- A unit converted by your monk no longer stays under the AI's control;
  the AI used to keep ordering it and overrode your commands.
- A monk sent toward a target it cannot reach (for example across water)
  now gives up at once and stays put, instead of re-planning its route
  every frame, which wasted the shared path-finding budget. An AI monk
  leaves such a target alone for a minute.
- An AI attack wave, flank or raid now drops units converted away from it.
- A unit caught under a new foundation finds its way by whichever side
  leads to its goal; a monk there no longer gives up a target it could
  reach from the other side.
- A saved game keeps which targets an AI monk has given up on. Saves are
  now schema version 8; 0.8.0 cannot open them, older saves load as before.
- Right-clicking an enemy with a recharging monk now walks the monk there,
  as the cursor shows, instead of losing the order.
- The Enlightenment-age mission loads the art of the age it starts in,
  instead of age-1 art that is never shown and the real art on demand in
  the first seconds.
- Winning an imported save of a still-locked mission no longer completes
  it out of order.
- A mission's map that cannot be generated no longer turns the skirmish
  setup card into a hidden mission.
- The campaign objectives panel no longer redraws the whole HUD every
  second.

## [0.8.0] — 2026-11-01

A three-mission campaign (milestone M13).

### Added

- **Campaign** in the main menu. Three missions on fixed maps and
  line-ups, unlocked in order; completed missions can be replayed.
  1. *Az első kolostor* (Hungarians, one easy opponent): reach the Middle
     Ages, build a monastery and train two monks.
  2. *A határ őrei* (English, Fortress map, two medium opponents, starting
     in the Middle Ages): hold out for 20 minutes and build four towers.
  3. *Csodák kora* (Italians, Islands, two hard opponents, starting in the
     Enlightenment with a full treasury): win the match by conquest or a
     Wonder.
- Each mission opens with a Hungarian briefing that lists its objectives.
- During play, an objectives panel on the HUD ticks each objective off and
  a notice appears for each one met.
- A mission is won when all its objectives are met, or by conquest. It is
  lost when your town centre falls. The game-over card shows the mission's
  closing text.
- Progress is kept in the browser.

### Changed

- Save `schemaVersion` is now 7: a mission in progress keeps its
  objectives. Older saves load through an automatic migration.

## [0.7.0] — 2026-11-01

A larger tech tree (milestone M12).

### Added

- **Ten new technologies:**
  - Town centre: wheelbarrow (villagers +10% speed) and treadmill crane
    (building 20% faster).
  - Stable: husbandry (cavalry +10% speed) and cavalry armour (cavalry +15%
    HP).
  - Barracks: forced march (infantry another +10% speed) and conscription
    (barracks, archery range and stable train 25% faster).
  - Blacksmith: chemistry (+1 ranged attack for musketeers and cannons).
  - Monastery: sanctity (monks +50% HP), fervor (monks +15% speed) and
    illumination (half the wait after a conversion).
- The command panels and the tech tree show them, and the monastery becomes
  a research building.
- The Medium, Hard and Master AIs research them once nothing from their main
  list can start, and only from gold their army is not saving.

### Changed

- Save `schemaVersion` is now 6. Older saves load through an automatic
  migration.

## [0.6.0] — 2026-11-01

Monks and monasteries (milestone M11).

### Added

- **Monk** for every nation, from the Middle Ages, trained at the new
  **Monastery** (3×3) for gold. A monk does not fight:
  - While it stands, it heals the most wounded own unit nearby.
  - Right-clicking an enemy unit with it starts a **conversion**. The monk
    walks into range and prays for six seconds, and the unit then joins
    you. It keeps its own nation's look, and its old orders are dropped.
    Afterwards the monk needs 20 seconds before it can convert again.
  - Monks and buildings cannot be converted.
  - A conversion scores like a kill.
- Each nation's monastery is drawn in its own architecture: palette, roof
  and, for onion-domed styles, an onion. It has a nave, a bell tower, a
  cloister and a dormitory.
- A convert cursor, a soft bell sound, and notices when one of your units
  is converted or an enemy unit joins you.
- Medium, Hard and Master AIs build a monastery in the Middle Ages and keep
  two monks. The monks follow the army, heal it, and convert enemy units
  that come close.

### Changed

- Save `schemaVersion` is now 5. Older saves load through an automatic
  migration.

## [0.5.0] — 2026-11-01

Shareable saves and measurement scripts (milestone M10).

### Added

- **Save sharing**: in the load list (main menu and pause) every usable save
  has an export button that downloads it as a JSON file. An “Import from
  file” button loads such a file at once. The file is checked exactly like a
  stored save (an older one is migrated). A file that is too large (over
  16 MB), damaged, not a save, or written by a newer version gives a
  Hungarian message, and nothing is loaded.
- **Perf scripts** in `scripts/perf/`: `npm run perf:texmem` measures
  texture memory per zoom, `npm run perf:frame` measures frame time
  (Playwright on the dev server; see `scripts/perf/README.md`).

## [0.4.0] — 2026-11-01

Time victory and lighter terrain textures when zoomed out (milestone M9).

### Added

- **Time victory**: after 60 minutes of game time, the standing player with
  the highest score wins. Ties go to the player who destroyed more enemy
  value, then to the lower player number. Conquest and the Wonder can still
  win before the time limit.
- The victory setting has four options: Conquest, Conquest or Wonder (the
  default, as before), Conquest or time, and All.
- In a timed match, the HUD shows the time left and the current leader. In
  the last five minutes the clock is highlighted and a notice appears. The
  game-over screen and the match log show the new cause, “Time”.
- In the last five minutes, an AI that leads on score launches no new
  attack wave.

### Changed

- When zoomed out between 0.65 and 0.97, the terrain near the view uses a
  three-quarter resolution texture instead of the full one. It looks as
  sharp on screen as half resolution already does at 0.65. Measured on a
  128×128 Islands map with six players, the terrain uses 49 → 33 MB at
  1280×720 and 75 → 45 MB at 1728×963 in that zoom range.
- Save `schemaVersion` is now 4. Older saves load through an automatic
  migration and keep their victory setting.

## [0.3.0] — 2026-10-30

Every nation now fields a unique unit and carries a permanent bonus
(milestone M8).

### Added

- **Unique units**: each nation replaces one of its base units with its own
  version, trained in the same building and age: Hungarian hussar (replaces
  the knight), English longbowman (crossbowman), German landsknecht
  (pikeman), French mousquetaire (musketeer), Spanish conquistador
  (cavalry), Italian legionary (swordsman), Russian cossack (scout) and
  Finnish sissi (archer). Each has its own stats and a distinctive
  silhouette. A nation cannot train the unit it replaced, so the texture
  budget does not grow. The AI trains its nation's own unit.
- **Nation bonuses**: Hungarian mounted units +10% speed, English farms +15%
  food, German buildings +15% HP, French stable-trained units +15% HP,
  Spanish gold gathering +15%, Italian construction 15% faster, Russian wood
  gathering +15%, Finnish infantry +10% speed.
- The nation picker, the tech tree (with a “unique” badge) and the training
  buttons show each nation's unique unit; the picker also shows the bonus.

### Changed

- Save `schemaVersion` is now 3. Older saves load through an automatic
  migration, and their units are kept even if their nation now trains
  something else.

## [0.2.0] — 2026-10-29

The first release under the name **Saecula**: eight nations, saving, sound,
and the fixes from the first full playtest.

### Added

- **Eight nations** (milestones M4–M5): English, German, French, Spanish,
  Italian, Russian and Finnish join the Hungarians. Each nation has its own
  architecture in each of the three ages, its own walls, unit gear, coat of
  arms and Wonder. Nations differ visually only.
- Nation picker for the player and the AI (“Mixed” by default).
- **Save and load** (M6): five slots and an autosave every five game minutes
  in IndexedDB; versioned, validated save files with migrations; clear
  messages for damaged or newer saves.
- **Pause menu** with save, load, settings and quit.
- **Procedural audio**: positional sound effects, a voice limit, and
  generative music per age with calm, battle, victory and defeat moods.
- **Settings**: master, music, effects and notification volume, mute, and
  rebindable camera keys.
- **Wonder victory**: hold a finished Wonder for ten minutes. The AI builds
  Wonders and attacks enemy ones first.
- **Master AI** difficulty and three AI personalities (rusher, economist,
  defender).
- **Contextual cursors** for move, gather (axe, pick, basket), build, attack
  and forbidden targets (M7).
- **Trackpad support**: two-finger pan and pinch zoom, with a scroll-mode
  setting (auto, zoom, pan).
- **Controls tab** in the settings: command gesture (Ctrl, Cmd, Alt or none
  next to right click) and rebindable keys for Home, scoreboard, villager
  panel, tech tree and delete.
- **Delete buildings** with confirmation; a site up to 50 % built refunds
  `round((1 − progress) × 80)` % of its cost, and queued units and research
  are refunded too.
- **Tech tree** showing what each age unlocks.
- **Side panel** with a live scoreboard for every player and a villager
  overview; clicking a row selects those villagers.
- **Camera buttons**: Home (cycles through your town centres) and map zoom.
- **Match log and statistics** screen: every finished match is stored
  locally, with win rate, average length, per-nation and per-difficulty
  breakdowns and JSON export.
- The game version is shown in the main menu.
- Project documents in English and Hungarian: README, changelog,
  contributing guide, code of conduct, contributors list; MIT license;
  continuous integration and issue and pull request templates.

### Changed

- The game is now called **Saecula** (previously the working title IsoRTS).
  Internal storage keys keep the old name so existing saves, settings and
  match logs survive.
- Music is more dynamic: a rhythm layer, density and volume that follow the
  intensity of play, more varied phrases and tempo.
- The save format is `schemaVersion` 2 (it now carries match statistics);
  version 1 saves are migrated automatically.

### Fixed

- Villagers no longer get stuck when a building foundation is placed on
  them, or when they stand next to each other; a builder can always reach
  the site.
- Several villagers can work on one construction site, and an unfinished
  building can be joined later.
- Hidden enemies under the fog of war no longer change the cursor or accept
  orders.
- A pinch over the interface no longer zooms the whole browser page.

## [0.1.0] — 2026-10-27

The playable MVP (milestones M0–M3) with the visual overhaul.

### Added

- Isometric map renderer, camera (keys, screen edge, zoom) and tile
  coordinate system.
- Economy: food, wood and gold; villagers gather, build and farm.
- Buildings: town centre, house, farm, lumber camp, mining camp, barracks,
  archery range, stable, blacksmith, tower, wall, foundry and Wonder.
- Units across three ages: villager, scout, swordsman, archer, knight,
  pikeman, crossbowman, musketeer, cannon and cavalry.
- A\* pathfinding, combat with health bars and death animations, fog of war.
- AI opponents with three difficulty levels that build, age up and attack.
- Age advancement through the Roman era, the Middle Ages and the
  Enlightenment, with blacksmith upgrades.
- Conquest victory; game setup for nation, map type, map size, opponents and
  difficulty; game-over screen with statistics.
- Map templates: Meadow, Wilderness, Islands, Fortress, Random.
- Visual overhaul: procedurally generated terrain, buildings and units, 2D
  lighting with normal maps, a day–night cycle, cast shadows, and a warm
  glass-panel interface.

[Unreleased]: https://github.com/ZoliQua/Saecula-Strategy-Game/compare/v0.9.2...HEAD
[0.9.2]: https://github.com/ZoliQua/Saecula-Strategy-Game/compare/v0.9.1...v0.9.2
[0.9.1]: https://github.com/ZoliQua/Saecula-Strategy-Game/compare/v0.9.0...v0.9.1
[0.9.0]: https://github.com/ZoliQua/Saecula-Strategy-Game/compare/v0.8.1...v0.9.0
[0.8.1]: https://github.com/ZoliQua/Saecula-Strategy-Game/compare/v0.8.0...v0.8.1
[0.8.0]: https://github.com/ZoliQua/Saecula-Strategy-Game/compare/v0.7.0...v0.8.0
[0.7.0]: https://github.com/ZoliQua/Saecula-Strategy-Game/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/ZoliQua/Saecula-Strategy-Game/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/ZoliQua/Saecula-Strategy-Game/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/ZoliQua/Saecula-Strategy-Game/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/ZoliQua/Saecula-Strategy-Game/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/ZoliQua/Saecula-Strategy-Game/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/ZoliQua/Saecula-Strategy-Game/releases/tag/v0.1.0
