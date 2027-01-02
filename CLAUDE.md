# CLAUDE.md — Saecula, izometrikus történelmi stratégiai játék

> Ez a dokumentum Claude Code számára készült útmutató. A projekt minden
> technikai és tartalmi döntésének itt van a forrása. Ha ellentmondás van
> ezen dokumentum és egy ad-hoc kérés között, **kérdezz rá**, ne döntsd el
> magad. A scope szigorú — ha egy feature nincs itt leírva, nincs benne.

**Név:** **Saecula** (latin: „korszakok, évszázadok”; korábbi munkacím: `IsoRTS`)
**Játékverzió:** 0.9.2 (lásd 7.6 és `CHANGELOG.md`)
**Nyelv:** felhasználói felület magyar, kód és commit üzenetek angol

---

## 1. Projekt áttekintés

Böngészőben futó, egyjátékos, valós idejű történelmi stratégiai játék
(RTS), izometrikus (2.5D) nézettel. A játékos egy népet választ, és a
térképen a többi AI vezérelte népet kell legyőznie katonai és gazdasági
eszközökkel. Inspirációs forrás: Age of Empires 2, de lényegesen
egyszerűbb scope-pal.

### 1.1 Cél (mit akarunk elérni)

- Egyjátékos mód AI ellenfelekkel (max 6 játékos: 1 ember + 5 AI).
- 3 történelmi kor, amelyek között a játékos fejlődhet.
- 10 nép (az M21-ig 8), mindegyik vizuálisan megkülönböztethető építészettel.
- Alapvető RTS hurok: nyersanyaggyűjtés → építés → egységek képzése →
  harc → győzelem.
- Böngészőben, telepítés nélkül játszható.

### 1.2 Nem-cél (mit explicit NEM csinálunk)

- **Multiplayer.** Nincs netkód, nincs szerver, nincs state sync.
- **Mobil touch interfész.** Desktop böngésző + egér + billentyűzet.
  (Reszponzív layout nem prioritás.)
- **Kampány / küldetések / sztori.** ~~Csak skirmish (szabad játék).~~
  Az M13-tól egy rövid, egyjátékos kampány (három küldetés, lásd 9. szekció,
  M13) a skirmish motorjára épül; hosszú sztori, átvezető videó, szerkesztő
  továbbra sincs.
- **Haladó hadviselés.** Nincs formáció, nincs morale rendszer, nincs
  terep-alapú harci bónusz (kezdetben).
- **Moddolhatóság / custom content.** A játékos nem tölt be külső
  erőforrásokat.
- **Online mentés, cloud save.** Csak IndexedDB helyben.

### 1.3 Nem-cél, de jövőbeli bővítés opciók

Ha a MVP stabil, ezek kerülhetnek be később (külön feature branch-ben):
- Kampány mód (M13: három küldetés)
- Tech fa (kutatási fejlesztések)
- Vallási egységek / konverzió
- Tengeri egységek és vízi térképek (M14)
- Mentett játék megosztása linkkel (JSON export/import)

---

## 2. Tech stack

### 2.1 Alaplib / keretrendszer

| Technológia | Verzió | Miért |
|---|---|---|
| **Phaser 3** | `^3.80.0` | 2D játékmotor, izometrikus plugin, kiforrott |
| **TypeScript** | `^5.3` | Szigorú típusos fejlesztés (`strict: true`) |
| **Vite** | `^5.0` | Gyors fejlesztői szerver, kicsi build |
| **Miniplex** | `^2.0` | ECS könyvtár, TS-barát, 3kb |
| **Zustand** | `^4.5` | UI state (HUD, menük) — NEM játékállapot |
| **pathfinding** | `^0.4.18` | A* implementáció kezdéshez |
| **localforage** | `^1.10` | IndexedDB wrapper mentésekhez |
| **zod** | `^3.23` | Mentés és beállítások futásidejű validációja (7.2) |

### 2.2 Dev stack

- **Vitest** — unit testek
- **ESLint** + **Prettier** — kódminőség
- **TypeScript strict mode** — `strict: true`, `noUncheckedIndexedAccess: true`

### 2.3 Kiegészítő döntések

- **NINCS Redux.** A játékállapotot az ECS világ tárolja, a UI állapotot
  Zustand.
- **NINCS backend.** Minden kliensoldalon fut.
- **Asset formátum:** PNG sprite-ok, JSON atlaszok (TexturePacker formátum).
  Audio: OGG.

  ### 2.4 Github és követés

  - Minden nagyobb lépésnél commit és push gitbem majd githubra.
  - Remote repo: https://github.com/ZoliQua/Saecula-Strategy-Game

---

## 3. Izometrikus (2.5D) nézet alapjai

A játék **2D, Phaser 3-mal renderelve, izometrikus vetítéssel**. Ez nem
valódi 3D — minden sprite 2D kép, a "3D illúziót" a vetítés és a
rajzolási sorrend adja.

### 3.1 Koordinátarendszerek

Két koordinátarendszert használunk következetesen:

- **Tile koordináta** `(tx, ty)`: rácscella pozíció, egész számok. Minden
  játéklogika (pathfinding, ütközés, mezőkijelölés) ebben számol.
- **Képernyő koordináta** `(sx, sy)`: pixel pozíció a vászonban. Ebben
  történik a renderelés.

### 3.2 Csempe méret és transzformáció

```
TILE_WIDTH = 64   // rombusz teljes szélessége (pixel)
TILE_HEIGHT = 32  // rombusz teljes magassága (pixel)
```

Konverziós képletek (a `src/iso/coordinates.ts`-ben legyenek
implementálva egyszer, és MINDEN hívó oldal ezt használja):

```typescript
// tile → screen
screenX = (tx - ty) * (TILE_WIDTH / 2)
screenY = (tx + ty) * (TILE_HEIGHT / 2)

// screen → tile (inverz)
tx = (screenX / (TILE_WIDTH / 2) + screenY / (TILE_HEIGHT / 2)) / 2
ty = (screenY / (TILE_HEIGHT / 2) - screenX / (TILE_WIDTH / 2)) / 2
```

Az egér-kattintásból tile pozíciót a fenti inverz képlettel számolunk,
majd `Math.floor`-ral rácshoz illesztjük.

### 3.3 Depth sorting (rajzolási sorrend)

Izometrikus nézetben a "hátrébb" lévő objektumokat előbb kell rajzolni.
Alapszabály: **depth = (tx + ty)**. Nagyobb érték = előrébb van.

Többmezős épületeknél (pl. 3×3-as városháza) a depth-et a legelőrébb
lévő csempe alapján számoljuk, vagy az épületet külön rétegként
kezeljük. A részleteket a `src/iso/depth.ts` kapszulázza.

### 3.4 Sprite-irányok

Minden mozgó egységnek **8 irányú** sprite-ja van: É, ÉK, K, DK, D, DNY,
NY, ÉNY. Az egység pillanatnyi irányát a mozgási vektor alapján
számoljuk, és a megfelelő sprite frame-et választjuk.

Animáció per irány: idle (1-4 frame), walk (6-8 frame), attack (4-6
frame), death (4-8 frame).

### 3.5 Térkép magasság

**MVP-ben minden lapos.** Dombok, lépcsős terep NEM része a kezdeti
scope-nak. Ha később kell, külön milestone-ban.

---

## 4. Tartalmi scope

### 4.1 Történelmi korok

| Kor | Név (magyar) | Időszak (kb.) |
|---|---|---|
| 1 | Római kor | Kr.e. 500 – Kr.u. 500 |
| 2 | Középkor | 500 – 1500 |
| 3 | Felvilágosodás | 1500 – 1800 |

A játékos egy adott korba lép fel a városháza fejlesztésével, ami
nyersanyagba és időbe kerül. Minden korban új egységek és épületek
válnak elérhetővé.

### 4.2 Népek (nations)

Tíz nép (az M21-ig nyolc), mindegyiknek **saját építészeti stílusa**:

| Nép | Angol név | Építészeti karakter |
|---|---|---|
| Magyar | Hungarian | Kárpát-medencei, fa és kő, félköríves |
| Angol | English | Tudor, szürke kő, meredek tetők |
| Német | German | Fachwerk, vörös téglás, csúcsos tornyok |
| Francia | French | Gótikus, világos kő, karcsú tornyok |
| Spanyol | Spanish | Mediterrán, fehér vakolat, cserép tető |
| Olasz | Italian | Reneszánsz, árkádok, terrakotta |
| Orosz | Russian | Hagymakupolás, gerenda-ház, fenyő |
| Finn | Finnish | Északi fa, tőzeges tető, zord |
| Lengyel | Polish | Téglagótika, attikás reneszánsz (M21) |
| Oszmán | Ottoman | Sávos fal, ólomkupolák, minaretek (M21) |

**Minden nép minden kort megél** — azaz a magyar római kora és a magyar
középkora különböző megjelenésű. Összesen tehát: **10 nép × 3 kor = 30
egyedi architekturális készlet** (az M21-ig 8 × 3 = 24).

⚠️ **Art budget figyelmeztetés:** ez egyedül az épületekre ~240+ sprite.
A MVP fázisban (lásd 9. szekció) csak 2 néppel és 1 korral indulunk.

### 4.3 Népek közötti különbségek

Kezdeti fázisban **csak vizuális** a különbség. Később (stretch goal)
hozzáadhatunk:
- 1-2 egyedi egység / nép (pl. magyar huszár, angol longbowman, finn
  sissi)
- 1 egyedi bónusz / nép (pl. olasz: +10% építési sebesség)
- 1 egyedi épület / nép

A MVP-ben ezek nincsenek, minden nép statisztikailag azonos. Az M8-tól
minden népnek van 1 egyedi egysége és 1 népbónusza (lásd 9. szekció, M8);
egyedi épület továbbra sincs.

### 4.4 Egységek

**Megosztott (minden nép használja) egységek kor szerint:**

Római kor:
- `villager` — Falusi. Gyűjt minden nyersanyagot, épít.
- `scout` — Felderítő. Gyors, gyenge.
- `swordsman` — Kardforgató. Alap közelharci egység.
- `archer` — Íjász. Alap távolsági egység.

Középkor:
- `knight` — Lovag. Erős, gyors közelharci.
- `pikeman` — Lándzsás. Lovasság-ellenes.
- `crossbowman` — Számszeríjász. Erősebb távolsági.
- `monk` — Szerzetes. Nem harcol: gyógyít és ellenséges egységet térít (M11).

Felvilágosodás:
- `musketeer` — Muskétás. Távolsági, új erősségi osztály.
- `cannon` — Ágyú. Épület-romboló, lassú.
- `cavalry` — Lovasság. Gyors mozgó közelharci.

Hajók (M14, a kikötő képzi, csak vízen járnak):
- `fishing_boat` — Halászhajó. Halrajból gyűjt ételt.
- `transport` — Szállítóhajó. Legfeljebb 5 szárazföldi egységet visz.
- `galley` — Gálya. Távolsági hadihajó.
- `frigate` — Fregatt (3. kortól). Ágyús, épület- és hajóromboló.

Játékmódhoz kötött (M19):
- `king` — Király. Csak Királygyilkos módban, játékosonként egy; nem képezhető,
  nem harcol.

**Egyedi (nép-specifikus) egységek:** MVP-ben nincsenek. Az M8-ban
népenként egy, amely a nép egyik alap egységét váltja le (lásd M8).

### 4.5 Épületek

**Megosztott épületek:**

- `town_center` — Városháza. Falusikat képez, ide rakjuk a nyersanyagot.
  (3×3 tile)
- `house` — Ház. Emeli a népesség-limitet. (2×2)
- `farm` — Farm. Étel-termelés. (2×2)
- `lumber_camp` — Faraktár. Fa-gyűjtés közelében. (2×2)
- `mining_camp` — Bányászkunyhó. Arany közelében. (2×2)
- `barracks` — Laktanya. Gyalogos egységek képzése. (3×3)
- `archery_range` — Lőtér. Távolsági egységek. (3×3, 2. kortól)
- `stable` — Istálló. Lovas egységek. (3×3, 2. kortól)
- `blacksmith` — Kovácsműhely. Egység-fejlesztések. (2×2, 2. kortól)
- `tower` — Őrtorony. Defenzív. (1×1)
- `wall` — Fal. Defenzív, 1-tile szegmensek.
- `monastery` — Kolostor. `monk` képzése. (3×3, 2. kortól, M11)
- `foundry` — Ágyúöntöde. `cannon` képzése. (3×3, 3. kortól)
- `dock` — Kikötő. Hajókat képez, a halat fogadja. (3×3, a parton, M14)
- `wonder` — Csoda. Győzelmi feltétel (3. kortól, csak 1 építhető). (4×4)

### 4.6 Nyersanyagok

Három nyersanyag (AoE2 vs. mi: nincs külön kő, az arany helyettesíti):

- `food` — Étel. Farmokról, bogyókról, vadról.
- `wood` — Fa. Erdőből.
- `gold` — Arany. Bányából.

### 4.7 Térképméretek

| Méret | Tile-ok | Javasolt játékosszám |
|---|---|---|
| Kicsi | 64 × 64 | 2-3 |
| Közepes | 96 × 96 | 4 |
| Nagy | 128 × 128 | 5-6 |

⚠️ 128×128 felett a performance már kritikus. Ne lépjük túl!

### 4.8 Győzelmi feltételek

Három lehetőség (kezdetben csak az első):

1. **Conquest** (hódítás): minden ellenfél városháza elpusztítva.
2. **Wonder** (csoda): a játékos felépít egy Csodát és megvédi 10 percig.
3. **Time** (idő): 60 perc után a legnagyobb pontszám nyer.

MVP-ben csak a Conquest élvez prioritást.

Az M19-től két további, önállóan választható mód: **Királygyilkos** és
**A domb ura** (lásd 9. szekció, M19).

---

## 5. Architektúra

### 5.1 ECS (Entity Component System)

**Miniplex**-et használunk. Az ECS pattern kulcsfontosságú, mert RTS-ben
sok entitás van és gyakran változó viselkedések.

**Alapelv:** az ECS világ a *játékállapot egyedüli forrása*. Phaser
GameObject-ek csak renderelési proxy-k, logikát NEM tartalmaznak.

#### 5.1.1 Komponensek (alapkészlet)

Minden komponens egy tiszta TS interfész, data-only (no methods):

```typescript
interface Position { tx: number; ty: number }       // tile koord
interface Renderable { textureKey: string; frame: number; depth: number }
interface Sprite { gameObject: Phaser.GameObjects.Sprite }  // Phaser ref
interface Health { current: number; max: number }
interface Owner { playerId: number }                // 0 = Gaia, 1-6 = játékos
interface Unit { type: UnitType; civ: CivId }
interface Building { type: BuildingType; civ: CivId; constructionProgress: number }
interface Movable { speed: number; path: Tile[] | null; facing: Direction }
interface Attacker { damage: number; range: number; cooldownMs: number; lastAttackAt: number }
interface Gatherer { resourceType: ResourceType | null; carrying: number; capacity: number }
interface Selectable { isSelected: boolean }
interface AIControlled { strategy: StrategyId }
interface FogEmitter { sightRange: number }
```

#### 5.1.2 Rendszerek (systems)

Minden rendszer egy tiszta függvény: `(world, deltaMs) => void`.
Futtatási sorrend (ez fontos, determinisztikus legyen):

1. `InputSystem` — egér/billentyű events → intent komponensek
2. `AISystem` — AI játékosok döntései → intent komponensek
3. `PathfindingSystem` — új path-okat számol, ha kell
4. `MovementSystem` — entitásokat mozgat a path mentén
5. `CombatSystem` — támadások, sebzés
6. `GatheringSystem` — nyersanyaggyűjtés logika
7. `ConstructionSystem` — épületek építési progressz
8. `ResourceSystem` — nyersanyag mennyiségek, limit check
9. `FogOfWarSystem` — látótér frissítés
10. `SelectionSystem` — kijelölés állapot
11. `RenderSystem` — ECS → Phaser sprite sync, depth sort
12. `AnimationSystem` — sprite frame váltás
13. `HUDSystem` — HUD adat frissítés a Zustand store-ban

#### 5.1.3 Archetípusok

Entitás-létrehozáshoz használjunk factory függvényeket
(`src/ecs/archetypes/`):

```typescript
createVillager(world, { tx, ty, playerId, civ })
createBuilding(world, { type, tx, ty, playerId, civ })
createResource(world, { type, tx, ty, amount })
```

### 5.2 Phaser jelenet (scene) struktúra

```
BootScene        → minimális, betölti a PreloadScene-hez kellő minimumot
PreloadScene     → asset loading, loading bar
MainMenuScene    → főmenü (új játék, betöltés, beállítások)
GameSetupScene   → játékbeállítások (nép, térkép, AI nehézség)
GameScene        → a tényleges játék (ECS + pálya renderelés)
HUDScene         → overlay a GameScene fölött (HUD, minimap, panels)
PauseScene       → pause menü (az overlay halványítja a GameScene-t)
GameOverScene    → vége képernyő
```

A `GameScene` és `HUDScene` **párhuzamosan futnak** (Phaser scene system
támogatja). A HUDScene olvassa a Zustand store-t; a GameScene frissíti.

### 5.3 State management

Két különálló állapotréteg, tiszta szeparációval:

- **ECS világ** (Miniplex): játékállapot — egységek, épületek,
  térkép-entitások. A rendszerek módosítják.
- **Zustand store** (`src/ui/store.ts`): UI állapot — aktív HUD panel,
  kiválasztott egység adatai a HUD-on, menük. **NEM TARTAL­MAZ**
  hiteles játékállapotot, csak renderelési-UI-állapotot.

Szinkron: minden tick végén a `HUDSystem` kiolvassa az ECS-ből a HUD-hoz
kellő adatokat, és frissíti a Zustand store-t. A HUDScene reagál a
store változásra.

### 5.4 Save/Load formátum

Cél: egy JSON, ami teljesen visszaállítja a játékot. Séma versionelt.

```json
{
  "schemaVersion": 1,
  "createdAt": "2026-04-21T14:30:00Z",
  "gameTimeMs": 1842300,
  "map": {
    "width": 96,
    "height": 96,
    "seed": 42,
    "terrain": "base64-encoded-uint8array"
  },
  "players": [
    {
      "id": 1,
      "isHuman": true,
      "civ": "hungarian",
      "color": "#E24B4A",
      "age": 2,
      "resources": { "food": 342, "wood": 200, "gold": 50 },
      "population": { "current": 23, "cap": 30 },
      "defeated": false
    }
    // ... további játékosok
  ],
  "entities": [
    {
      "id": 12,
      "components": {
        "Position": { "tx": 34, "ty": 21 },
        "Unit": { "type": "villager", "civ": "hungarian" },
        "Owner": { "playerId": 1 },
        "Health": { "current": 25, "max": 25 }
        // ... további komponensek
      }
    }
    // ... további entitások
  ],
  "fogOfWar": {
    "1": "base64-encoded-bitmap"
  },
  "camera": { "tx": 30, "ty": 30, "zoom": 1.0 }
}
```

**Szabályok:**
- `schemaVersion` minden játékmenet-releváns változásnál növekedik.
- Régi verziók betöltése migráló függvényeken keresztül
  (`src/save/migrations/`).
- Mentés `localforage`-be kerül, kulcs: `save:<slotId>`. Max 5 slot.
- Autosave: 5 percenként `save:auto`-ba.

---

## 6. Projekt struktúra

```
Saecula-Strategy-Game/
├── CLAUDE.md                    ← ez a fájl
├── README.md / README.hu.md     ← angol és magyar leírás (tartalmuk egyezik)
├── CHANGELOG.md / CHANGELOG.hu.md
├── CONTRIBUTING.md / CONTRIBUTING.hu.md
├── CODE_OF_CONDUCT.md / CODE_OF_CONDUCT.hu.md
├── CONTRIBUTORS.md
├── LICENSE                      ← MIT
├── .github/                     ← CI (lint, típus, teszt, build), issue- és PR-sablonok
├── package.json
├── tsconfig.json                ← strict: true
├── vite.config.ts
├── index.html
├── public/
│   └── assets/
│       ├── sprites/
│       │   ├── units/{civ}/{unit_type}/{direction}_{anim}.png
│       │   ├── buildings/{civ}/{age}/{building_type}.png
│       │   ├── terrain/
│       │   └── ui/
│       ├── audio/
│       └── data/
│           ├── civs.json        ← nép-specifikus beállítások
│           ├── units.json       ← egység statisztikák
│           ├── buildings.json   ← épület statisztikák
│           └── ages.json        ← kor-specifikus beállítások
└── src/
    ├── main.ts                  ← Phaser inicializáció
    ├── config/
    │   ├── game.ts              ← Phaser config
    │   ├── constants.ts         ← TILE_WIDTH, MAX_PLAYERS, stb.
    │   ├── balance.ts           ← stat konstansok (egyetlen forrás)
    │   ├── civs.ts              ← nép-regiszter (CIV_DEFS: elérhetőség, kor-stílusok, címer)
    │   ├── aiMaster.ts          ← Mesteri AI hangolása
    │   ├── aiPersonality.ts     ← AI-személyiségek
    │   ├── audio.ts             ← hang- és zene-konstansok
    │   └── visual.ts            ← világítás, napszak, árnyék (csak megjelenés)
    ├── scenes/
    │   ├── BootScene.ts
    │   ├── PreloadScene.ts
    │   ├── MainMenuScene.ts
    │   ├── GameSetupScene.ts
    │   ├── GameScene.ts         ← életciklus, bekötés, rendszersorrend
    │   ├── HUDScene.ts
    │   ├── PauseScene.ts
    │   └── game/                ← GameScene segédmodulok (input, építés, bootstrap, rendszerek)
    ├── ecs/
    │   ├── world.ts             ← Miniplex world létrehozás
    │   ├── components/          ← komponens interfészek
    │   ├── systems/             ← rendszer függvények
    │   └── archetypes/          ← entitás factory-k
    ├── game/                    ← Player, PlayerManager, VictoryChecker, technológiák
    ├── iso/
    │   ├── art/                 ← procedurális grafika (terep, épület, egység, dekor)
    │   │   ├── architecture/    ← épület-festők koronként (ArchStyle, stíluscsaládok)
    │   │   │   ├── kits/        ← népek közös díszítő-készletei (favázas rács, lépcsős oromzat, hagymakupola…)
    │   │   │   ├── families/    ← több nép által használt festőcsaládok (tudor, georgian) és közös kellékeik
    │   │   │   ├── hungarian/   ← magyar egyedi épület (Végvár; a magyar korstílusok a hungarianStyles.ts-ben)
    │   │   │   ├── english/     ← angol építészet (romano-brit, Tudor/normann, georgiánus, gótikus katedrális)
    │   │   │   ├── german/      ← német (limes, Fachwerk, Backstein, speyeri császári dóm)
    │   │   │   ├── french/      ← francia (gallo-római, loire-i gótika, klasszicizmus, versailles-i palota)
    │   │   │   ├── spanish/     ← spanyol (hispániai udvarház, mudéjar, gyarmati barokk, Alhambra)
    │   │   │   ├── italian/     ← olasz (etruszk-római insula, komuna-tornyok, reneszánsz, firenzei dóm)
    │   │   │   ├── russian/     ← orosz (izba, moszkvai sátortető, péteri barokk, Szent Vazul)
    │   │   │   └── finnish/     ← finn (tőzegtetős faház, gránit, gusztávi, petäjävesi fatemplom)
    │   │   ├── units/           ← egység-rig és -festés; népenkénti megjelenés (alap + felülírás)
    │   │   │   ├── english/     ← angol egységviselet (Szent György-kereszt, sallet, hosszúíj)
    │   │   │   └── <nép>/       ← a többi nép viselete (german, french, spanish, italian, russian, finnish)
    │   │   ├── walls/           ← falstílusok koronként
    │   │   │   ├── kits/        ← népek közös fal-készletei (sáncos cölöpfal, csillagerőd, alapformák)
    │   │   │   ├── english/     ← angol falak (cölöpsánc, normann kőfal, tégla csillagerőd)
    │   │   │   └── <nép>/       ← a többi nép falai (german, french, spanish, italian, russian, finnish)
    │   │   └── lighting/        ← világítási szerződés (normal map-ek, fény, árnyék)
    │   ├── coordinates.ts       ← tile ↔ screen konverzió
    │   ├── depth.ts             ← rajzolási sorrend
    │   └── picking.ts           ← egérrel tile választás
    ├── map/
    │   ├── TileMap.ts
    │   ├── generator.ts         ← véletlen térkép generátor
    │   ├── generators/          ← térképsablonok (template-enként egy generátor)
    │   └── pathfinding.ts       ← A* wrapper
    ├── ai/
    │   ├── AIPlayer.ts
    │   ├── perception.ts        ← az AI látószöge (amit a játékos is látna)
    │   ├── economy.ts           ← AI gazdasági számítások
    │   ├── strategies/          ← AI stratégia modulok
    │   └── decisions/           ← döntési függvények
    ├── ui/
    │   ├── store.ts             ← Zustand UI store
    │   ├── HUD.ts
    │   ├── Minimap.ts
    │   ├── panels/
    │   └── screens/             ← főmenü, játék vége (DOM overlay)
    ├── campaign/                ← küldetések, célok, kampány-előrehaladás (M13)
    ├── save/
    │   ├── schema.ts            ← TS típusok a save-hez
    │   ├── serializer.ts        ← ECS → JSON
    │   ├── deserializer.ts      ← JSON → ECS
    │   ├── storage.ts           ← localforage wrapper
    │   └── migrations/          ← verzió-migrációk
    ├── stats/                   ← pontszám, meccs-statisztika, játéknapló (IndexedDB)
    ├── audio/
    │   ├── AudioManager.ts      ← hangkezelő: zene, SFX, hangerő-csatornák, pozicionális hang
    │   ├── sfx/                 ← procedurális hangeffektek (szintézis, katalógus, hangkorlát)
    │   └── music/               ← generatív, koronkénti zene (zeneszerző, sorrendező, rendező)
    ├── i18n/
    │   └── hu.ts                ← magyar szövegek
    └── types/
        └── index.ts             ← globális típusok (CivId, UnitType, stb.)

docs/                            ← tervek és specifikációk (plans/specs)
scripts/perf/                    ← mérőszkriptek (textúra-memória, képkockaidő; Playwright, M10)
scripts/smoke/                   ← böngészős smoke-szkriptek (fej nélküli Chrome, CDP; függőség nélkül, 0.9.1)
```

---

## 7. Kódolási konvenciók

### 7.1 Nyelv

- **Kód, fájlnevek, azonosítók, commit üzenetek:** angolul.
- **UI szövegek, játékbeli feliratok, hibaüzenetek a játékosnak:**
  magyarul, a `src/i18n/hu.ts`-ben centralizálva. **Sose** hardcode-olj
  magyar szöveget JSX-be / komponensbe.

### 7.2 TypeScript

- `strict: true` kötelező.
- `any` használata tilos, kivétel: 3rd party lib interop, kommentelve.
- Runtime validáció külső adatra (save fájl, JSON): használjunk `zod`-ot.
- Preferált: `type` az unionokra, `interface` a komponensekre /
  objektum-alakra.

### 7.3 Fájlnevek

- Komponensek, osztályok: `PascalCase.ts` (`TileMap.ts`, `GameScene.ts`).
- Függvény-modulok, utilok: `camelCase.ts` (`coordinates.ts`, `pathfinding.ts`).
- Egy default export = fájlnév egyezik a névvel.

### 7.4 Kommentelés

- Publikus függvényeknek JSDoc, ha nem triviális.
- Magyarázó kommentek angolul. Magyar kommentek csak magyar szövegekre
  vonatkozólag.

### 7.5 Git

- Branch: `main` (alapértelmezett, mindent tartalmaz) + feature branchek
  (`feat/pathfinding`, `fix/depth-sort`), mindig a `main`-ből indítva.
- Commit: conventional commits (`feat:`, `fix:`, `refactor:`, `docs:`).
- Minden feature branch PR-ban megy main-be (még ha szólómunka is).

### 7.6 Verziózás és a név

- **Név:** a játék neve **Saecula**; a felhasználónak látható minden helyen
  (cím, főmenü, HUD, export-fájlnév, dokumentumok) ez szerepel, a `hu.title`
  az egyetlen forrás a UI-ban.
- **Belső tároló-kulcsok maradnak** (`isorts` IndexedDB, `isorts.settings.v1`
  localStorage): átnevezésük elveszítené a játékosok mentéseit, beállításait
  és meccsnaplóját. Nem láthatók, ezért nem nevezzük át őket.
- **SemVer** (`MAJOR.MINOR.PATCH`), 1.0 előtt: új milestone vagy nagyobb
  funkciócsomag → MINOR, csak javítás → PATCH. A jelenlegi verzió **0.9.2**.
- A verzió egyetlen forrása a `package.json` `version` mezője; a játék a
  `src/config/version.ts` `APP_VERSION`-jén át mutatja (főmenü lábléc).
- Kiadáskor: `CHANGELOG.md` és `CHANGELOG.hu.md` frissítése (Keep a Changelog
  formátum), `package.json` verzió, `chore(release): vX.Y.Z` commit a
  `main`-en, `vX.Y.Z` git tag és GitHub release a changelog szakaszával.
- A dokumentumok angolul és magyarul is megvannak (`*.md` és `*.hu.md`);
  változáskor mindkettőt frissíteni kell.

---

## 8. Asset pipeline

### 8.1 Sprite előállítás

**MVP-ben placeholder art.** Kraftpix, Itch.io, OpenGameArt ingyenes
sprite packek. A végleges art külön milestone.

**Vizuális átdolgozás (feat/visual-overhaul):** ingyenes (CC0) asset
packok és AI által generált grafika (csempék, épületek, egységek) is
használható. Jelenleg minden grafika procedurálisan, kódból generált
(`src/iso/art/`), külső bináris asset nincs. Ha külső asset kerül be,
a licence a `public/assets/CREDITS.md`-ben rögzítendő. A UI irány:
sötét, meleg tónusú üveg panelek (DOM overlay a canvas fölött),
borostyán kiemelőszín, Inter + Cinzel betűk, dinamikus (animált)
megjelenés.

**Világítás:** a világ grafikája Phaser Light2D-vel van megvilágítva,
procedurálisan generált normal map-ekkel. Lassú napszak-ciklus és vetett
árnyékok adnak mélységet a képnek.

### 8.2 TexturePacker atlaszok

Minden sprite csoport egy atlaszba:
- `units_{civ}.png` + `units_{civ}.json`
- `buildings_{civ}_{age}.png` + JSON
- `terrain.png` + JSON
- `ui.png` + JSON

A preload-ban Phaser `load.atlas()` tölti be.

### 8.3 Sprite-ok mérete (irányelvek)

- Csempe: 64×32
- Egység: ~48×64 (magasabb mint széles, mert az egység "áll" a csempén)
- Épület: változó, de a csempe-rács többszöröse. Pl. 3×3-as épület →
  192×192 vagy magasabb, mert a tető "benyúlik" a csempéken túl.

### 8.4 Civ-variáció stratégia (fontos!)

240+ épület-sprite kézi rajzolása reálisan nem fér bele. Három opció:

1. **Palette swap:** egy alap sprite + szín-változat per nép. Olcsó,
   de gyenge vizuális megkülönböztetés.
2. **Decoration overlay:** alap sprite + nép-specifikus dekoráció
   overlay (zászló, címer, tető-cserép variáns). Közepes költség.
3. **Full custom per civ per age:** teljes egyedi art. Legszebb, de
   gigantikus munka.

**Javaslat:** MVP-ben (1) palette swap + (2) egyszerű overlay. A (3)
stretch goal.

**M4 döntés:** a nép-regiszter TypeScriptben van (`src/config/civs.ts`,
`CIV_DEFS`), nem `civs.json`-ban (típusos, nincs loader / zod felület). Az
angol nép a palette swap + overlay fölött saját sziluetteket is kap, ahol
olcsó (lásd 9. szekció, M4).

---

## 9. Fejlesztési fázisok (milestones)

Ez a projekt **túl nagy** ahhoz, hogy egyben elkészüljön. Fázisokra
bontjuk, minden fázis végén játszható (vagy legalább futó) build.

### M0 — Foundation (engine hello world)
- Vite + TS + Phaser 3 + Miniplex setup
- Üres izometrikus térkép renderelése (64×64 csempe, grass only)
- Kamera scroll (WASD + szélső egér)
- Koordináta konverzió tesztekkel
- Egy "villager" sprite pathfinding nélküli mozgatása kattintásra

### M1 — Single civ, single age vertical slice
- **1 nép** (magyar), **1 kor** (Római)
- Nyersanyagok: fa, arany, étel — lerakható a térképre
- Villager tud fát vágni, bányászni, farmot építeni
- Városháza + 3 alap épület (ház, laktanya, farm)
- Alapegységek: villager, swordsman, archer
- A* pathfinding
- Minimális HUD: nyersanyag count, selection panel
- 1 játékos (ember), nincs AI még

### M2 — Combat és második játékos (dummy AI)
- Támadási rendszer (CombatSystem)
- Health bar, halál animáció
- 1 AI ellenfél, primitív "random build + attack" stratégiával
- Fog of war alapverzió
- Conquest győzelem-feltétel

### M3 — Teljes 1 nép, 3 kor
- Továbbra is csak magyar nép, de mind a 3 kor
- Age-up logika (városháza → upgrade)
- Középkor és felvilágosodás épületek, egységek
- Továbbfejlesztett AI (age-up-ot is csinál)

### M4 — Multi-civ support (2 nép)
- Második nép (angol), palette swap + overlay
- Civ választó a GameSetupScene-ben
- Architektúra-rendszer: a nép-regiszter (`src/config/civs.ts`, `CIV_DEFS`)
  adja meg népenként és koronként az építészeti stílust, a fal-stílust és az
  egység-kinézetet (nem `civs.json`).
- Tervezési döntések (részletek: `docs/superpowers/plans/2026-10-27-m4-multi-civ.md`):
  - Palette swap + overlay fölött saját sziluettek (tetőhajlás, oromzat,
    kémény, favázas szerkezet, tornyok); a magyar kinézet pixelre azonos marad.
  - Angol korok: római kori brit (szürke kő, meredek nád/pala), Tudor/normann
    (favázas emelet, meredek cseréptető, téglakémények), georgiánus (vörös
    tégla, fehér ablakok, palatető); csoda: gótikus katedrális; falak: cölöpsánc
    → szürke kőfal → tégla bástya.
  - Egységek: azonos váz és felszerelés; a nép a színpalettát, a címert és
    néhány sisak/pajzs változatot határozza meg. A csapatszín-maszk marad a
    tulajdonos jelölése.
  - Ki melyik nép: az ember a beállításban választ (Magyar / Angol); az AI
    népe „Vegyes” (alapértelmezés, mag alapján keverve) / Magyar / Angol,
    a `GameSetupConfig`-ban tárolva.
  - Textúra-keret: csak a meccsen szereplő népek grafikája készül el, és
    csak az marad memóriában; a nép-függő textúra-kulcsok `~c<nép>` szegmenst
    kapnak. A ≤ 256 MB GPU keret továbbra is köt.

### M5 — Skálázás teljes 8 népre
- A maradék hat nép, ebben a sorrendben: német, francia, spanyol, olasz,
  orosz, finn. **Csak vizuális különbség** (4.3): egyedi egységek és
  népbónuszok NEM részei az M5-nek (a PROGRAM_TERV.md erről szóló M5 sorai
  későbbi stretch goal-ok).
- Népenként: 3 kor építészeti stílusa (a 4.2 karakter római kori,
  középkori és felvilágosodás kori értelmezése), saját Csoda, koronként
  saját falstílus (olcsó esetben meglévő fal-készlet a nép anyagaival),
  saját egység-kinézet (paletta, címer, koronként legalább egy erős
  sziluett-jel: fejfedő, pajzs vagy fegyver-változat). Minden nép
  **sziluettben** is felismerhető legyen játék-zoomon (~1,0), ne csak
  színben.
- Csodák: német — román stílusú császári dóm két toronypárral (Speyer);
  francia — barokk palota (Versailles); spanyol — mór palota árkádos
  udvarral és toronnyal (Alhambra); olasz — reneszánsz kupolás dóm
  kampanilével (Firenze); orosz — hagymakupolás székesegyház (Szent
  Vazul); finn — fa kereszt-alaprajzú templom zsindelyes sátortetővel
  (Petäjävesi).
- Egyszerűsített art pipeline: népenként és koronként döntünk — meglévő
  festőcsalád `ArchStyle` paraméterekkel és díszítő-készletekkel (olcsó),
  vagy saját család, ahol a sziluett megköveteli (orosz hagymakupola, finn
  tőzeg- és zsindelytető, spanyol lapos tető és udvar, olasz árkád és
  kupola). Az olcsó utat a német nép bizonyítja először. A legalább két
  nép által használt festő a `src/iso/art/architecture/kits/` mappába
  kerül.
- Belépő feladatok az új népek előtt: (1) N-nép textúra-keret — a csak AI
  népek egységlapjai koronként készülnek (a későbbi korok lapjai a
  háttérsorban, a tulajdonos korváltásakor), láthatatlan alap-albedó nincs,
  az egységlapok képkockánként tömörítve, a falak csak a használt korokban
  maradnak; (2) bővítési felület — sisak/pajzs/fegyver és címer-töltet
  regiszterben (a közös `gear.ts` nem importál népet), a nép-előnézetből
  csak a data URL marad, és egy teszt őrzi, hogy népazonosító csak a
  megengedett fájlokban szerepel.
- Új nép felvételének ellenőrzőlistája (megosztott festőt csak opcionális
  kapcsolóval érint: egy közös család új, alapból kikapcsolt `StyleKits`
  mezőt kaphat, ha a magyar, az angol és a korábbi népek rögzítései
  változatlanok maradnak):
  1. `src/types/index.ts`: a `CivId` unió; `src/config/civs.ts`: az
     id-uniók (`ArchStyleId`, `WallStyleId`, `UnitLookId`) és a nép
     `CIV_DEFS` sora (`available: true` csak akkor, ha a nép teljesen kész).
  2. `src/iso/art/architecture/<nép>/`: stílusok (`dropHiddenGlows: true`),
     festők, Csoda, címer-töltet; egy-egy sor a `registry.ts`-ben és a
     `charges.ts`-ben; saját festőcsaládnál egy `ArchFamily` tag és a család
     készlet-interfésze (pl. `CourtyardKits`) a `style.ts`-ben. A legalább
     két nép által használt festő a `architecture/kits/` mappába kerül.
  3. `src/iso/art/walls/<nép>/`: falstílusok; egy sor a `wallStyles.ts`-ben.
  4. `src/iso/art/units/<nép>/`: kinézet, felszerelés, anyagok; egy-egy sor
     a `looks.ts`-ben és a `gearRegistry.ts`-ben, és a nép felszerelés- és
     töltet-táblái a `src/iso/art/registryIds.test.ts` forráslistáiban.
  5. `src/i18n/hu.ts`: a nép neve és egysoros leírása.
  6. Rögzítő tesztek (draw-log hash) a nép mappáiban épületre, falra és
     egységre (`pinBuildings` / `pinWalls` / `pinUnits`,
     `src/iso/art/testing/pinnedArt.testkit.ts`); a magyar, az angol és a
     korábbi népek rögzítései változatlanok maradnak. A
     `src/config/civSurface.test.ts` őrzi, hogy népazonosító csak a fenti
     fájlokban szerepel, az `allCivsGlows.test.ts`, hogy nincs takart
     ablakfény.
- Ágak: a belépő feladatok a `feat/M5-eight-civs` ágon; népenként külön ág
  (`feat/M5-<nép>`), mindig az előző nép ágának végéről (egymásra épülő
  ágak); a zárófeladat a `feat/M5-eight-civs` ágon fut, a finn ágra
  előretekerve.
- Keret (10.): ≤ 256 MB textúra-memória (csak textúrák, WebGL framebufferek
  nélkül) a legrosszabb elérhető esetben: 128×128 Szigetek, 6 játékos,
  6 különböző nép; minden további nép legfeljebb ~1 s betöltési többletet
  okoz.
- **Állapot: kész (2026-10-28).** Mind a 8 nép játszható (`available: true`).
  Mérve: 6 különböző nép 242,3 MB, a hat legnehezebb nép 247,5 MB, az M4
  két népes eset 160,6 MB; képkocka-CPU p95 7,4 ms (96×96, 4 játékos,
  4 nép); népenként +0,3–0,5 s betöltés; bundle 0,64 MB gzip. Őrzi a
  `src/ai/strategies/eightCivs.sim.test.ts` és a `src/iso/art/allCivsArt.test.ts`.

### M6 — Polish és jövőbeli bővítések
- Mentés/betöltés (5.4): `src/save/` (séma, szerializáló, visszatöltő,
  tároló, migrációk), `schemaVersion` 1, zod-validáció; 5 kézi hely
  (`save:1`…`save:5`) és automatikus mentés 5 játékpercenként
  (`save:auto`). A mentés az ECS-en kívüli állapotot is tartalmazza
  (játékosok, köd, kamera, óra, napszak, az AI-k belső állapota és
  véletlengenerátora); textúrát soha. Sérült vagy újabb verziójú mentés
  magyar hibaüzenetet ad, sosem omlik össze.
- Szünet menü (Esc, `PauseScene`): folytatás, mentés, betöltés,
  beállítások, kilépés a főmenübe; a játékidő áll.
- Audio, procedurálisan, külső fájl nélkül (`src/audio/`): `AudioManager`
  (PROGRAM_TERV 12.4), SFX-katalógus (12.3), pozicionális hang (10 tile-on
  túl és ködben néma), egyidejű hangok korlátja, generatív koronkénti zene
  (menü, két nyugodt hangulat 3 s áttűnéssel, harci zene a kamera közelében
  zajló harcra, 10 s után vissza, győzelmi és vereség-zárás). Hang csak az
  első felhasználói mozdulat után. A hangkulcsok fájlnév-szerűek: később
  CC0 OGG cserélheti őket a hívók módosítása nélkül.
- Beállítások (főmenüből és a szünetből): fő-, zene-, SFX- és
  értesítés-hangerő 0–100 %, némítás, a kamera-billentyűk átállítása (az
  Esc és a nyilak fixek), alapértelmezés visszaállítása; `localStorage`.
- Csoda-győzelem (4.8 #2): a kész Csodát 10 percig megtartó játékos nyer.
  Beállítás: „Hódítás” / „Hódítás vagy Csoda” (alapértelmezett). A HUD
  minden álló Csoda visszaszámlálóját mutatja; az AI (Közepestől) épít
  Csodát, és az ellenséges Csodát elsőként támadja.
- AI: új „Mesteri” szint a Nehéz fölött (jobb gazdasági időzítés, korábbi
  korváltás, vegyes sereg, többirányú támadás, csalás nélkül) és
  AI-személyiségek (rohamozó / gazdálkodó / védekező), a magból
  választva; a játék végi statisztika mutatja őket.
- Nem része: időgyőzelem, oktató mód, további nyelvek, kampány,
  multiplayer, egyedi egységek és népbónuszok.
- Keret (10.): ≤ 256 MB textúra-memória (distinct6, heavy6), ≤ 226 MB a
  twoCivM4 esetben, 60 FPS 96×96-on 4 játékossal, < 2 MB gzip csomag. A 256 MB-ot
  1280×720-as nézetben, 1,2-es és 0,5-ös nagyításon mérjük (az M4–M5 protokoll);
  a 0,65–1,0 nagyítási sávban a terep-gyorsítótár kb. 13 MB-tal többet tart
  (mérve 6 néppel 256,9–264,2 MB), nagy, nagy felbontású (hi-DPI) ablakon még
  többet — egy köztes terep-felbontási szint későbbi feladat.
- **Állapot (2026-10-29):** kész — mentés és betöltés (automatikus mentéssel),
  szünet menü, beállítások, procedurális hang és zene, Csoda-győzelem, Mesteri
  AI és személyiségek. Mérve — textúra-memória (1280×720-as nézet): 6 különböző
  nép 245,9 MB, a hat legnehezebb nép 243,5 MB, az M4 két népes eset 158,5 MB, a
  betöltött 6 népes mentés (1,2,3,1,2,3. kor) csúcsa 250,8 MB; a teljes
  böngészőablakban (1728×963): képkocka-CPU p95 6,5 ms hanggal (96×96, 4 játékos),
  egy 128×128-as, 6 játékosos mentés betöltése ~8 s; nézetmérettől függetlenül:
  legfeljebb 292 entitás (6 játékos), bundle 0,71 MB gzip, a fenti mentés 0,44 MB
  JSON, mentése ~6–11 ms.

### M7 — Playtest-javítások és kezelhetőség
Az első teljes játék (2026-10-29) hibalistája és kérései. Ág: `feat/M7-playtest`.
- **Beragadó egységek (hiba):** egység sosem kerülhet tartósan járhatatlan
  mezőre. Épületalap lerakásakor a területén álló egységek a legközelebbi
  szabad mezőre lépnek; a mozgó egység, amelynek következő lépése közben
  járhatatlanná vált, újratervez; a járhatatlan mezőről induló útkeresés
  előbb kilép a legközelebbi szabad mezőre. A két egymás melletti falusi
  beragadását reprodukálni kell, és meg kell keresni a valódi okát. Egy hosszú
  AI-szimuláció őrzi, hogy egyetlen egység sem ragad be.
- **Segítség az építésben:** a kijelölt falusi jobb klikkje (vagy a beállított
  parancs-gesztusa) a saját félkész épületre építésre küldi.
- **Környezetfüggő kurzor:** a kurzor jelzi, mit tesz a kijelölt egység,
  ha a mezőre küldöd: mozgás, fa (fejsze), arany (csákány), étel (kosár),
  építés (kalapács), támadás (kard), tiltott hely. Saját SVG kurzorok, külső
  fájl nélkül.
- **Érintőpad és egér:** két ujjas húzás a térképet mozgatja, csippentés
  (pinch, a böngészőben `ctrlKey` görgetés) nagyít; az egérgörgő nagyít.
  A beállításban: „Görgetés”: automatikus / nagyítás / mozgatás.
- **Irányítás a beállításokban:** a beállítás két lapra oszlik: „Hang” és
  „Irányítás”. Az Irányításban: a parancs gesztusa (a jobb klikk mindig él,
  mellé választható: Ctrl+klikk, alapértelmezett / Cmd+klikk / Alt+klikk /
  nincs), a görgetés módja és az átállítható billentyűk (a kamera mellett: haza,
  pontszám-panel, falusi-panel, fejlődési fa, épület törlése).
- **Épület törlése:** a kijelölt saját épület törölhető (gomb a kijelölés
  panelen, `Delete` billentyű, megerősítéssel). Félkész épületnél, legfeljebb 50 %
  készültségig a költség egy része visszajár: `round((1 − p) × 80)` százalék, ahol
  `p` a készültség (0 % → 80 %, 49 % → 41 %, 50 % → 40 %), erőforrásonként
  kerekítve. 50 % fölött és kész épületnél nincs visszatérítés.
- **Fejlődési fa:** a szünet menü „Fejlődési fa” pontja korok szerint mutatja,
  mi mikor válik elérhetővé (épületek, egységek és melyik épület képzi őket,
  fejlesztések, a korváltás ára); a játékos jelenlegi kora kiemelve.
- **Jobb oldali panel (váltható):** „Pontszám” nézet — minden játékos
  pontszáma, élőben (AoE-szokás: az ellenfelek pontszáma is látszik);
  „Falusiak” nézet — hány falusi gyűjt ételt, fát, aranyat, hány épít, hány
  tétlen; egy sorra kattintva azok a falusiak kijelölődnek. A felső sáv
  népesség-számlálójára kattintva a panel a Falusiak nézetre vált.
  Pontszám = összegyűjtött nyersanyag / 10 + elpusztított ellenséges egységek
  és épületek ára / 10 + álló, kész saját épületek ára / 10 + korbónusz
  (középkor 300, felvilágosodás 800). A mentés a statisztikát is tartalmazza
  (`schemaVersion` 2, migrációval).
- **Kamera-gombok:** „Haza” gomb (és billentyű): a nézetet a saját
  városházára igazítja, ismételt nyomásra a következő városházára lép. A
  térkép-panelen nagyító és kicsinyítő gomb.
- **Játéknapló és statisztika:** minden befejezett (győzelem, vereség vagy
  kilépés) meccs összefoglalója a helyi IndexedDB-be kerül (`isorts` /
  `matches`, legfeljebb 200, a legrégebbi esik ki): beállítás, időtartam,
  eredmény, játékosonkénti végső pontszám és bontása, percenkénti
  idővonal. Főmenü „Statisztika” képernyő: korábbi meccsek, összesítések
  (győzelmi arány, átlagos hossz, nép és nehézség szerint), JSON export.
  Csak helyben, szerver nincs.
- **Zene:** dinamikusabb — ritmikus réteg, a hangerő és a sűrűség a játék
  intenzitásával nő, változatosabb frázisok és tempó.
- Nem része: épületjavítás, egyedi egységek, multiplayer, online statisztika.
- Keret (10.): az M6 keretei változatlanok.
- **Állapot (2026-10-29):** kész — beragadó egységek javítása, segítség az
  építésben, környezetfüggő kurzor, érintőpad és irányítás-beállítások,
  épülettörlés visszatérítéssel, fejlődési fa, jobb oldali panel (pontszám,
  falusiak), kamera-gombok, játéknapló és statisztika, dinamikusabb zene.
  Mérve — textúra-memória (1280×720-as nézet): 6 különböző nép 245,9 MB, a hat
  legnehezebb nép 243,5 MB, az M4 két népes eset 158,5 MB, a betöltött 6 népes
  mentés csúcsa 250,8 MB (mind azonos az M6-tal); a teljes böngészőablakban
  (1728×963): képkocka-CPU p95 7,1–8,0 ms hanggal (96×96, 4 játékos; ugyanabban
  a terhelt munkamenetben az M6 kódja 7,4–7,9 ms, tehát nincs visszaesés), egy
  128×128-as, 6 játékosos mentés betöltése ~8 s; nézetmérettől függetlenül:
  legfeljebb 329 entitás (6 játékos), bundle 0,73 MB gzip, a fenti mentés
  0,44 MB JSON (`schemaVersion` 2), mentése ~6–15 ms; a hosszú AI-szimulációk
  (`src/ai/strategies`) 25 s alatt futnak le.

### M8 — Egyedi egységek és népbónuszok
A 4.3 első két pontja. Ág: `feat/M8-unique-units`. Változat: 0.3.0.
- **Leváltás, nem bővítés:** minden nép egyedi egysége a nép egyik alap
  egységét váltja le — ugyanabban az épületben, ugyanabban a korban képzik,
  és az a nép az alap egységet nem képezheti. Népenként így 10 egységlap
  marad, a textúra-keret (10.) nem nő. Az AI a hadsereg-keverékben az alap
  egység helyett a nép saját változatát képzi.
- **Egyedi egységek** (új `UnitType`, saját statisztika a `balance.ts`-ben,
  saját kinézet a nép `units/<nép>/` mappájában, legalább egy erős sziluett-jel):

  | Nép | Egység (`UnitType`) | Leváltja | Kor | Szerep |
  |---|---|---|---|---|
  | Magyar | Huszár (`hussar`) | `knight` | 2 | gyorsabb, olcsóbb, könnyebb páncél; portyázó |
  | Angol | Hosszúíjász (`longbowman`) | `crossbowman` | 2 | +2 lőtáv, kicsit lassabb képzés |
  | Német | Landsknecht (`landsknecht`) | `pikeman` | 2 | kétkezes kard, több HP és támadás, lovasság elleni bónusz marad, aranyba kerül |
  | Francia | Királyi muskétás (`mousquetaire`) | `musketeer` | 3 | erősebb lövés, gyorsabb |
  | Spanyol | Konkvisztádor (`conquistador`) | `cavalry` | 3 | morion sisak, nagy páncél |
  | Olasz | Légiós (`legionary`) | `swordsman` | 1 | scutum, nagy védelem nyíl ellen |
  | Orosz | Kozák (`cossack`) | `scout` | 1 | papaha, saska; erősebb, végig hasznos portyázó |
  | Finn | Sissi (`sissi`) | `archer` | 1 | gyorsabb, nagyobb látótáv, kicsit kisebb lőtáv |

  Az egyedi egység az alap egység osztályaiba tartozik (lovas, gyalogos,
  nyíl-egység), így a fejlesztések és a bónuszsebzések rá is hatnak. Új
  képesség (roham, rejtőzés stb.) nincs.
- **Népbónuszok** (állandó, a meglévő fejlesztés-hatásokkal egy úton
  számolva, `src/game/modifiers.ts`):
  magyar — lovas egységek +10 % sebesség; angol — farm +15 % étel;
  német — épületek +15 % HP; francia — istállóban képzett egységek +15 % HP;
  spanyol — aranygyűjtés +25 % (0.9.1-től; előtte +15 %); olasz — építés +15 % gyorsabb;
  orosz — fagyűjtés +15 %; finn — gyalogság +10 % sebesség.
- **UI:** a nép-választó, a fejlődési fa és a képző gombok a nép egyedi
  egységét mutatják; a nép-választó egy sorban a bónuszt is. Minden szöveg
  a `hu.ts`-ben.
- **Mentés:** `schemaVersion` 3, migrációval (a régi mentés egységei
  megmaradnak, akkor is, ha a népük azóta mást képez).
- **Tesztek:** rögzítő tesztek (draw-log hash) az új egységkinézetekre;
  a régi kinézetek rögzítései változatlanok; egy hosszú AI-szimuláció őrzi,
  hogy mind a 8 nép AI-ja képzi a saját egységét és az alapot nem.
- Nem része: egyedi épületek, új egység-képességek, népenként második
  egyedi egység.
- Keret (10.): az M7 keretei változatlanok.
- **Állapot (2026-10-30):** kész — nyolc egyedi egység (a leváltott alap egység
  helyett), nyolc népbónusz, az AI saját egységet képez, nép-választó, fejlődési
  fa és képző gombok az egyedi egységgel, `schemaVersion` 3 migrációval. Mérve —
  textúra-memória (a teljes 1728×963-as böngészőablakban, 1,2-es és 0,5-ös
  nagyítás; népenként a saját lista): 6 különböző nép 248,7 MB, a hat legnehezebb
  nép 246,6 MB, az M4 két népes eset 161,4 MB (M7: 245,9 / 243,5 / 158,5 MB; a
  különbség jórészt a nagyobb nézet terep-gyorsítótára: 25,7–25,9 MB a 23,1 MB
  helyett), az egységlapok száma változatlan (60); képkocka-CPU p95 7,9–8,1 ms
  hanggal (96×96, 4 játékos; M7: 7,1–8,0 ms); bundle 0,74 MB gzip (M7: 0,73 MB).
  Böngésző-smoke: magyar huszár az istállóban, olasz légiós a laktanyában
  képezhető és harcol, a fejlődési fa „egyedi” jelvényt mutat, a v2 (M7) mentés
  hibátlanul betöltődik.

### M9 — Időgyőzelem és köztes terep-felbontás
A 4.8 harmadik pontja és az M6-ban nyitva hagyott terep-memória. Ág:
`feat/M9-time-victory-terrain`. Változat: 0.4.0.
- **Időgyőzelem (4.8 #3):** 60 játékperc (`TIME_VICTORY.limitMs` a
  `balance.ts`-ben) után a legnagyobb pontszámú, még talpon lévő játékos nyer
  (pontszám: M7). Holtversenynél a több elpusztított ellenséges érték
  (`killValue`), majd a kisebb játékos-azonosító dönt. A hódítás és a Csoda
  az időkorlát előtt továbbra is nyerhet; ha ugyanabban a pillanatban több
  feltétel teljesül, a hódítás, majd a Csoda, majd az idő a sorrend.
- **Beállítás:** a győzelmi mód négy értékű: „Hódítás” / „Hódítás vagy
  Csoda” (alapértelmezett, változatlan) / „Hódítás vagy idő” / „Mind”
  (hódítás, Csoda vagy idő). A `VictoryMode` unió bővül; a meglévő értékek
  jelentése nem változik.
- **HUD:** időkorlátos meccsen a felső óra alatt egy üveg sáv mutatja a hátralévő
  időt és az éllovas színét; az utolsó 5 percben kiemelve. A játék vége képernyő
  saját okot („Idő”) és szöveget kap, a játéknapló is „time” okot tárol.
- **AI:** az AI pontszám-adatot csak abból kap, amit a játékos is lát (a
  pontszám-panel nyilvános, M7). Időkorlátos meccsen az utolsó 5 percben
  (`TIME_VICTORY.holdLeadMs`) a pontszámban vezető AI nem indít új támadó
  hullámot (megtartja a seregét, nem veszít pontot); a többi AI változatlan.
- **Mentés:** `schemaVersion` 4, migrációval (a `VictoryMode` enum bővül, a régi
  mentés változatlanul betöltődik).
- **Köztes terep-felbontás:** a terep-darabok (`ChunkStreamer`) a teljes és a fél
  felbontás között egy háromnegyedes (`mid`) szintet is kapnak. A
  `TERRAIN_STREAM.lodZoom` (0,65) és `midZoom` (0,97) közötti nagyításon a nézetben
  lévő darabok a háromnegyedes textúrát kapják a teljes helyett (ugyanaz a
  texel/képpont arány, amit a fél felbontás 0,65-ön már elfogad). A terep sosem
  üres: a cserék sorrendje továbbra is „előbb az új, utána a régi elengedése”.
- **Tesztek:** `VictoryChecker` (időkorlát, holtverseny, sorrend, legyőzött
  játékos kizárva), `chunkWants` (három szint, hiszterézis), `ChunkStreamer`
  (szintváltás lyuk nélkül), v3 → v4 migráció valódi v3 mentéssel, AI-döntés
  (vezető AI nem indít hullámot az utolsó percekben).
- Nem része: választható időkorlát, döntetlen eredmény, csapatok.
- Keret (10.): az M8 keretei; a 0,65–1,0 nagyítási sáv terep-többlete
  (M6: ~13 MB) legalább a felére csökken, mérve ugyanazzal a szkripttel a `main`
  és az ág között.
- **Állapot (2026-11-01):** kész — időgyőzelem (beállítás, HUD-óra, játék vége,
  játéknapló, vezető AI visszafogása), `schemaVersion` 4 migrációval, háromnegyedes
  terep-szint. Mérve (új szkript, Playwright + swiftshader, 128×128 Szigetek,
  6 játékos, a nézet négy pontján a legrosszabb érték; a textúra-kezelő összege,
  ezért a régi M5–M8-as számokkal nem, csak egymással összevethető): a terep a
  0,65–0,9-es sávban 1280×720-on 49,2 → 33,0 MB (a sáv többlete a 1,2-es és 0,5-ös
  nagyításhoz képest ~22 → ~9 MB), 1728×963-on 75,0 → 44,6 MB (~44 → ~14 MB);
  1,0-s nagyításon (a sáv fölött) változatlan. JS-bundle 0,69 MB gzip. A teljes
  tesztcsomag zöld, kivéve 40 rögzítő (art-hash) tesztet, amely a `main`-en is
  ugyanígy bukik Node 22-n (a CI Node 26-on fut).

### M10 — Mentés megosztása és mérőszkriptek
Az 1.3 „Mentett játék megosztása (JSON export/import)” pontja, és a mérések
reprodukálhatósága. Ág: `feat/M10-save-share-perf`. Változat: 0.5.0.
- **Export:** a betöltési lista (főmenü és szünet) minden használható mentése
  mellett egy „Exportálás” gomb: a mentés JSON-fájlként letöltődik
  (`saecula-mentes-<hely>-<dátum>.json`), az aktuális `schemaVersion`-nel
  (régebbi mentés migrálva). Szerver, link-rövidítő nincs: a fájlt a játékos
  maga küldi tovább.
- **Import:** a betöltési lista „Importálás fájlból” gombja egy JSON-fájlt
  olvas be, ugyanazzal az ellenőrzéssel, mint a tárolt mentést (migráció, zod,
  konzisztencia), és azonnal betölti a meccset. Nem ír mentési helyre (a
  játékos utána elmentheti). Legfeljebb `SAVE_SHARE.maxBytes` (16 MB) méretű
  fájlt fogad el. Hibás, túl nagy, újabb verziójú vagy olvashatatlan fájlnál
  magyar hibaüzenet, sosem omlik össze.
- **Mérőszkriptek:** új top-level `scripts/perf/` mappa (Node + Playwright, a
  fejlesztői szerverrel, a `window.__game` hookon át): `texmem.mjs` (textúra-
  memória forgatókönyvenként és nagyításonként, a nézet több pontján a
  legrosszabb érték; a terep külön), `frametime.mjs` (képkocka-CPU átlag / p95 /
  legrosszabb). `npm run perf:texmem` / `npm run perf:frame`; az eredmény JSON a
  `scripts/perf/results/` alá (gitignore). A szkriptek nem részei a buildnek és a
  teszteknek.
- **Tesztek:** az export–import oda-vissza azonossága, a méretkorlát, a sérült és
  újabb verziójú fájl, a fájlnév; a letöltés-segéd közös a statisztika
  exportjával.
- Nem része: online megosztás, mentés URL-ben, felhőmentés (1.2).
- Keret (10.): az M9 keretei változatlanok.
- **Állapot (2026-11-01):** kész — export (soronkénti gomb, a fájl az aktuális
  `schemaVersion`-nel), import (fájlválasztó, 16 MB-os korlát, magyar hibaüzenetek,
  azonnali betöltés), közös letöltés-segéd, `scripts/perf/` (`texmem.mjs`,
  `frametime.mjs`, `npm run perf:texmem` / `perf:frame`). A Playwright nem lett
  függőség: a szkriptek dinamikusan töltik be, hiányában telepítési útmutatót írnak.
  Böngésző-smoke: mentés → export (98 KB-os fájl) → hibás fájl importja magyar
  üzenettel → a jó fájl importja betölti a meccset, konzolhiba nélkül.

### M11 — Vallási egységek
Az 1.3 „Vallási egységek / konverzió” pontja. Ág: `feat/M11-religious-units`
(az M10 ágára épül). Változat: 0.6.0.
- **Szerzetes (`monk`, Szerzetes):** új alap egység minden népnek (a
  `BaseUnitType` bővül; népenként 11 egységlap). 2. kortól, a Kolostorban
  képzik, aranyba kerül, nem harcol (nincs `attacker`), egyik osztályba sem
  tartozik (lovas, gyalogos, nyíl), így fejlesztések és népbónuszok nem hatnak rá.
- **Kolostor (`monastery`, Kolostor):** új épület, 3×3, 2. kortól, csak
  szerzetest képez. Minden nép a saját építészeti stílusának palettájával
  kapja (egy közös, palettavezérelt festő a `architecture/` alatt, a
  `foundryArt` mintájára: templomhajó harangtoronnyal és kerengővel); egy
  család később saját festőt kaphat.
- **Gyógyítás:** a nem mozgó, nem térítő szerzetes automatikusan gyógyítja a
  `MONK.healRange` sugarú körben a legsérültebb saját egységet
  (`MONK.healPerSec`). Épületet nem gyógyít.
- **Térítés:** a kijelölt szerzetes jobb klikkje (vagy parancs-gesztusa) egy
  ellenséges egységre térítést indít: a szerzetes `MONK.convertRange`
  távolságra megy, majd `MONK.convertTimeMs` ideig térít; ha a cél kilép a
  távolságból, a szerzetes követi. Siker esetén az egység a szerzetes
  tulajdonosáé lesz (parancsai törlődnek, a népe szerinti kinézete marad), a
  szerzetes pedig `MONK.rechargeMs` ideig nem téríthet újra. Szerzetest és
  épületet nem lehet téríteni. A térítés pontszámban úgy számít, mint egy
  elpusztított egység (a térítőnek `killValue`, az áldozatnak elveszett egység).
- **UI:** térítés-kurzor, a szerzetes térítés és gyógyítás közben „munka”
  animációt játszik, a kijelölés-panel a szerzetes szerepét mutatja; a
  fejlődési fa a Kolostort és a Szerzetest automatikusan mutatja. Hang:
  egy procedurális térítés-hang. Minden szöveg a `hu.ts`-ben.
- **AI (Közepestől):** a 2. korban Kolostort épít és néhány
  (`armyByAge`-nél külön, kis számú) szerzetest képez; a szerzetesek a
  sereggel mozognak, gyógyítanak, és a közelükbe érő ellenséges egységet
  térítik. A könnyű AI nem képez szerzetest.
- **Mentés:** `schemaVersion` 5, migrációval; új komponensek: `convertIntent`,
  `converter` (feltöltődés), `originCiv` (a térített egység eredeti népe a
  kinézethez).
- **Tesztek:** gyógyítás, térítés (távolság, követés, megszakadás, feltöltődés,
  tiltott célok, tulajdonosváltás, pontszám), AI-szimuláció (a Közepes AI képez
  szerzetest és térít), mentés oda-vissza az új komponensekkel, v4 → v5 migráció
  valódi v4 mentéssel, minden nép és kor kolostora és szerzetese megfesthető,
  determinisztikus és nincs takart ablakfénye. A régi népek rögzítő hash-ei
  változatlanok; az új grafikához hash-rögzítés nem készül, mert a hash a
  Node-verziótól függ (a CI Node 26-on fut, a felhős munkamenet Node 22-n).
- Nem része: épület-térítés, szerzetes-fejlesztések (kutatás), ereklyék,
  templom, vallási győzelem, népenkénti szerzetes-kinézet.
- Keret (10.): az M9 keretei; a népenkénti 11. egységlap a textúra-memóriát a
  `scripts/perf/texmem.mjs` mérése szerint legfeljebb néhány MB-tal növeli.
- **Állapot (2026-11-01):** kész — szerzetes és kolostor mind a 8 népnek (közös,
  palettavezérelt kolostor-festő, csuklyás szerzetes pásztorbottal), gyógyítás,
  térítés (parancs, kurzor, értesítés, harangszó, pontszám), AI `MonkPlay`
  (Közepestől; a kolostor a kor katonai épületei után, a szerzetes csak az
  ágyú-takarékosság fölötti aranyból), `schemaVersion` 5 migrációval. Mérve
  (`scripts/perf/texmem.mjs`, distinct6, 1280×720, az M10 ágához képest): a nem
  terep-textúrák +1,0 MB (117,6 → 118,6 MB), csúcs 143,6 MB (M10: 142,0 MB; a terep
  ugyanazzal a szkripttel ±3 MB-ot ingadozik). A vegyes népes három-kori
  szimuláció emberi helye a Közepes 2-es magra került (a söprés a teszt
  megjegyzésében). Böngésző-smoke: a betöltött mentésben a szerzetes gyógyít
  (11 → 31 HP) és áttérít egy francia lovagot, konzolhiba nélkül.

### M12 — Bővített fejlődési fa
Az 1.3 „Tech fa (kutatási fejlesztések)” pontja. Ág: `feat/M12-tech-tree` (az M11
ágára épül). Változat: 0.7.0.
- **Tíz új technológia** (a `TECH_BALANCE`-ben, a meglévő `TechEffect` úton;
  egyedi épület vagy egység nincs):

  | Technológia (`TechId`) | Magyar név | Épület | Kor | Előfeltétel | Hatás |
  |---|---|---|---|---|---|
  | `wheelbarrow` | Talicska | városháza | 2 | — | falusiak +10 % sebesség |
  | `treadmill_crane` | Taposókerekes daru | városháza | 2 | — | építés +20 % gyorsabb |
  | `husbandry` | Lótenyésztés | istálló | 2 | — | lovasság +10 % sebesség |
  | `cavalry_armor` | Lovas vértezet | istálló | 3 | `cavalry_training` | lovasság +15 % életerő |
  | `forced_march` | Erőltetett menet | laktanya | 3 | `infantry_march` | gyalogság +10 % sebesség |
  | `conscription` | Sorozás | laktanya | 3 | — | laktanya, lőtér, istálló +25 % gyorsabb képzés |
  | `chemistry` | Kémia | kovácsműhely | 3 | — | lőfegyveres egységek (muskétás, ágyú és egyedi változataik) +1 távolsági támadás |
  | `sanctity` | Szentség | kolostor | 2 | — | szerzetesek +50 % életerő |
  | `fervor` | Buzgóság | kolostor | 2 | — | szerzetesek +15 % sebesség |
  | `illumination` | Megvilágosodás | kolostor | 3 | — | a térítés utáni feltöltődés fele annyi ideig tart |

- **Új hatás-fajták** (`src/game/modifiers.ts`): `villagerSpeed`, `monkSpeed`,
  `monkHp`, `gunpowderAttack`, `trainSpeed`, `convertRecharge`; a többi a meglévő
  (`buildSpeed`, `cavalrySpeed`, `cavalryHp`, `infantrySpeed`). Az életerő-bónusz a
  meglévő egységekre a kutatáskor egyszer, az újakra képzéskor hat (mint eddig).
- **UI:** a képző épületek kutatás-gombjai és a fejlődési fa az új
  technológiákat automatikusan mutatják; a kolostor is kutatóhely lesz. Minden
  szöveg a `hu.ts`-ben.
- **AI:** a Közepes, Nehéz és Mesteri AI kutatási sorrendje a végén kibővül az új
  technológiákkal (a szerzetes-fejlesztések csak kolostorral).
- **Mentés:** `schemaVersion` 6, migrációval (a `TechId` enum bővül).
- **Tesztek:** minden új hatás (módosító-függvények), a kutatáskori életerő-skálázás,
  a gyorsabb képzés és feltöltődés, mentés oda-vissza, v5 → v6 migráció valódi v5
  mentéssel, az AI-szimulációk.
- Nem része: új épület, új egység, egyedi (népenkénti) technológia, tech-fa
  szerkesztő.
- Keret (10.): az M11 keretei változatlanok (nincs új textúra).
- **Állapot (2026-11-01):** kész — tíz új technológia hat új hatás-fajtával, a
  kolostor kutatóhely, a fejlődési fa és a parancspanelek mutatják őket,
  `schemaVersion` 6 migrációval. Az AI a régi kutatási sorrendjét és
  tartalékát változatlanul tartja; az új technológiákat külön listából
  (`extraTechPriority`), csak a sereg ágyú-takarékossága fölötti aranyból
  kutatja. A vegyes népes három-kori szimuláció emberi helye a Közepes 5-ös
  magra került (a söprés a teszt megjegyzésében). Böngésző-smoke: a fejlődési fa
  és a kolostor kutatás-gombjai az új technológiákkal, konzolhiba nélkül.

### M13 — Kampány (három küldetés)
Az 1.3 „Kampány mód” pontja; az 1.2 nem-célja ennyiben módosul. Ág:
`feat/M13-campaign` (az M12 ágára épül). Változat: 0.8.0. A scope-ot a
tulajdonos 2026-11-01-én jóváhagyta (a teljesített küldetés újrajátszható).
- **Mit jelent itt a kampány:** a skirmish motorján futó, előre beállított
  küldetések (rögzített térképsablon, méret, mag, népek, AI-nehézség, győzelmi
  mód, kezdő nyersanyag és kor), mindegyik **célokkal** (pl. „Lépj a
  középkorba”, „Építs kolostort”, „Tarts ki 20 percig”), magyar
  **eligazítással** a küldetés előtt és **zárószöveggel** utána. Új térkép-
  vagy egységtípus, szkriptelt átvezető, párbeszéd-rendszer nincs.
- **Három küldetés**, sorban feloldva:
  1. *Az első kolostor* — magyar, kicsi Mezőség, 1 Könnyű AI. Célok: lépj a
     középkorba; építs kolostort; képezz 2 szerzetest.
  2. *A határ őrei* — angol, közepes Erődítmény, 2 Közepes AI. Célok: tarts ki
     20 percig (a városháza álljon); építs 4 őrtornyot.
  3. *Csodák kora* — olasz, közepes Szigetek, 2 Nehéz AI, a felvilágosodásból
     indulva. Cél: nyerd meg a meccset (hódítás vagy Csoda).
  A győzelem: minden elsődleges cél teljesült; a vereség: a városháza(k)
  elvesztése (és a 2. küldetésben a 20 perc előtti bukás).
- **Felépítés:** új top-level mappa `src/campaign/` (küldetés-definíciók,
  tiszta cél-kiértékelők, előrehaladás-tároló), a `GameSetupConfig` opcionális
  `mission` mezővel; a `VictoryChecker` új oka: `mission`. A célok állapota a
  mentésbe kerül (`schemaVersion` 7, migrációval).
- **UI:** főmenü „Kampány” gomb → küldetéslista (zárt / elérhető / teljesített)
  → eligazítás → játék; a HUD-on célpanel (pipálva); a játék vége képernyő a
  küldetés zárószövegét mutatja. Az előrehaladás `localStorage`-ban
  (`isorts.campaign.v1`), sérült adatnál alapállapot.
- **Tesztek:** a cél-kiértékelők, az előrehaladás-tároló, a küldetések
  beállításai (érvényes `GameSetupConfig`, játszható térkép), mentés
  oda-vissza küldetéssel, v6 → v7 migráció, és küldetésenként egy fej nélküli
  szimuláció, hogy a célok elérhetők (AI vezérelte emberi hellyel).
- Nem része: küldetés-szerkesztő, egyedi térképek, szkriptelt események,
  szinkronhang, nehézségi szint választása küldetésenként.
- Keret (10.): az M12 keretei változatlanok.
- **Állapot (2026-11-01):** kész — `src/campaign/` (három küldetés, tiszta
  cél-kiértékelők, rögzülő `ObjectiveTracker`, `localStorage`-előrehaladás),
  főmenü „Kampány” → küldetéslista → eligazítás → játék, HUD-célpanel
  értesítéssel, `mission` győzelmi ok, zárószöveg a játék vége képernyőn,
  `schemaVersion` 7 migrációval. A küldetés hódítással is megnyerhető (az is
  győzelem). Az új küldetés kezdőállapota (kor, korváltó technológiák, többlet-
  nyersanyag) a UI store-ba is átkerül, mert az ember nyersanyaga játék közben ott
  él. Szimulációk: mind a három küldetés magja játszható térképet ad; az 1.
  küldetés céljait egy Közepes AI 30 percen belül teljesíti; a 2. küldetésben egy
  Nehéz AI kitart 20 percig két Közepes ellen (a tornyokat a teszt helyezi el,
  mert az AI nem épít tornyot); a 3. küldetésben mindenki a felvilágosodásban
  indul. A 3. küldetés megnyerhetőségét szimuláció nem ellenőrzi. Böngésző-smoke:
  kampánylista (teljesített / elérhető / zárolt), eligazítás, indítás, célpanel,
  konzolhiba nélkül.

### M14 — Tengeri egységek és vízi térképek
Az 1.3 „Tengeri egységek és vízi térképek” pontja. Ág: `feat/M14-naval` (a
`main`-ből, a 0.8.1 után). Változat: 0.9.0. A scope-ot a tulajdonos
2026-11-01-én jóváhagyta (szállítóhajó is legyen; a hajók: halászhajó,
gálya, fregatt).
- **Vízi mozgás:** a hajók csak vízen járnak (`TERRAIN.water`), a szárazföldi
  egységek csak szárazon. Az útkeresés réteget kap (`land` / `water`): a
  `findPath` és társai a mozgás rétegének járhatóságát használják, a közös
  útkeresési keret (10.) mindkettőre vonatkozik. Épület vízre nem kerül.
- **Kikötő (`dock`, Kikötő):** új épület, 3×3, 1. kortól; szárazföldön áll,
  legalább egy oldala vízzel határos. Hajókat képez, a halászhajó ide viszi a
  halat. Minden nép a saját stílusának palettájával kapja (egy közös,
  palettavezérelt festő, a kolostor mintájára).
- **Hal (`fish`):** új nyersanyag-lelőhely vízi mezőn (étel); a térképgenerátor
  a víz széléhez és nyílt vízre helyezi.
- **Hajók** (új `BaseUnitType`-ok, statisztika a `balance.ts`-ben, új osztály:
  `naval`; minden népnek azonosak, a nép a hajótest és a díszítés színét adja,
  a vitorla csapatszínű):

  | Hajó (`UnitType`) | Magyar név | Kor | Szerep |
  |---|---|---|---|
  | `fishing_boat` | Halászhajó | 1 | halból ételt gyűjt, a kikötőbe viszi |
  | `transport` | Szállítóhajó | 1 | legfeljebb 5 szárazföldi egységet visz; nem harcol |
  | `galley` | Gálya | 1 | távolsági (nyíl), hajó és part menti egység ellen |
  | `frigate` | Fregatt | 3 | ágyús, épület- és hajórombolás, lassú |

- **Szállítás:** a kijelölt szárazföldi egységek jobb klikkje (vagy
  parancs-gesztusa) egy saját szállítóhajóra beszállást indít: az egységek a
  hajóhoz legközelebbi parti mezőre mennek, ott eltűnnek a hajóban (`cargo`
  komponens a hajón; a rakomány nem látszik, nem harcol, nem gyógyul). A
  kijelölt szállítóhajó jobb klikkje egy parti mezőre kiszállítást indít: a hajó
  a parthoz megy, a rakomány a legközelebbi szabad szárazföldi mezőkre lép. A
  kijelölés-panel mutatja a rakományt és egy „Kirakodás” gombot. Elsüllyedt
  hajóval a rakomány is elvész (pontszámban elvesztett egységek). A népesség a
  rakományt is számolja.
- **Harc:** a hajók egymást és a partközeli szárazföldi egységeket,
  épületeket a lőtávjukon belül támadják; a szárazföldi távolsági egységek és a
  tornyok a hajókat. Közelharci egység hajót nem támadhat. A szerzetes hajót nem
  téríthet.
- **Térképek:** két új sablon: „Beltenger” (közepes, középen nagy tó, körbe
  szárazon is járható) és „Szigetvilág” (minden játékos saját szigeten, a
  szigetek között csak víz: szállítás nélkül nem lehet szárazföldön támadni). A
  meglévő „Szigetek” (szirtek és hidak) változatlan.
- **AI (Közepestől):** ha a bázisa közelében elég víz van, kikötőt épít,
  halászhajókat képez, a korához illő hajóhadat tart (gálya, a 3. kortól
  fregatt), a látott ellenséges hajókat és a part menti célokat támadja.
  „Szigetvilágon” szállítóhajóval partra teszi a támadó hullámot (berakodás a
  saját parton, kirakodás az ellenfél szigetének legközelebbi szabad partján).
  A könnyű AI csak halászik.
- **UI:** hajó-kurzorok (beszállás, kirakodás, halászat), a fejlődési fa a
  kikötőt és a hajókat automatikusan mutatja, a minimap a hajókat. Hang:
  procedurális vitorla-, evező- és ágyúhang. Minden szöveg a `hu.ts`-ben.
- **Mentés:** `schemaVersion` 9, migrációval; új komponens: `cargo` (a hajóban
  lévő egységek teljes állapota).
- **Tesztek:** rétegzett útkeresés (hajó nem megy szárazra, egység nem megy
  vízre), kikötő-elhelyezés, halászat, beszállás / kirakodás / elsüllyedés,
  hajóharc (ki kit támadhat), népesség a rakománnyal, mentés oda-vissza
  rakománnyal, v8 → v9 migráció valódi v8 mentéssel, a két új sablon játszható
  (minden játékosnak van kikötőhelye és hala), AI-szimuláció: a Közepes AI
  „Szigetvilágon” partra szállít és megtámadja az ellenfelet; „Beltengeren”
  halászik és hajóhadat épít.
- Nem része: kereskedelmi hajó, tűzhajó, sekély gázló, vízi fal, tengeri
  technológiák, népenkénti hajókinézet, hajó-formáció.
- Keret (10.): az M13 keretei; a négy hajó népenként négy új egységlapot jelent,
  ezt a `scripts/perf/texmem.mjs`-szel mérjük (6 különböző nép), a ≤ 256 MB
  textúra-keret köt; ha nem fér bele, a hajólapok koronként vagy csak vízi
  térképen készülnek.
- **Állapot (2026-11-01):** kész — vízi réteg (`map/navGrid`, `ecs/navLayer`), négy
  hajó és a kikötő (népenkénti hajótest-paletta, közös, palettavezérelt
  kikötő-festő), halrajok (`TERRAIN.fish`), halászat, tengeri harc, szállítás
  (`TransportSystem`: beszállás, kirakodás, elsüllyedés, népesség), kurzorok,
  „Kirakodás” gomb, hajóhangok, Beltenger és Szigetvilág sablon (kikötőhely és
  hal minden kezdőhelynek, a validálás ellenőrzi), AI `NavalPlay` és
  `LandingControl` (Közepestől; a Könnyű csak halászik), `schemaVersion` 9
  migrációval. Az AI népek hajólapjai igény szerint készülnek. Mérve
  (`scripts/perf/texmem.mjs`, distinct6, 1280×720, ugyanazzal a szkripttel a
  `main`-en és az ágon): csúcs 148,2 → 150,0 MB, a nem terep-textúrák +5,3 MB.
  Szimulációk: Beltengeren a Közepes AI kikötőt épít, halászik és gályákat tart;
  Szigetvilágon ~21 perc alatt partra száll a másik szigeten. Böngésző-smoke:
  kikötő az építési menüben, hajóképzés, halászat, beszállás, átkelés és
  kirakodás, konzolhiba nélkül.

### 0.9.1 — Egyensúly-ellenőrzés (javító kiadás)
Ág: `fix/0.9.1-balance` (a `main`-ből, a 0.9.0 után). Változat: 0.9.1. A régi
`feat/M9-playtest` ág (v0.3.0-ra épült, sosem került a `main`-be) mérőeszközeinek
átvétele a mai kódra, és az egyensúly újramérése az M11–M14 után.
- **Mérőeszközök:** (1) egyenlő költségű párviadal (`src/ai/testing/unitDuel.ts`,
  1500 nyersanyag oldalanként, népbónusz és fejlesztés nélkül, CI-ben fut):
  (a) minden egyedi egység a leváltott alap egység közelében marad
  (|eredmény| ≤ a keret fele), (b) és kikap az alap egység minden szárazföldi
  ellenegységétől (falusi, ágyú, szerzetes és hajó nélkül); (2) körmérkőzés-
  szimuláció (`src/ai/strategies/civBalance.sim.test.ts`), csak `BALANCE=1`
  mellett: 64×64-es rét, 1v1, minden rendezett népár magonként; népenkénti
  győzelmi arányt ír ki.
- **Cél:** Nehéz szinten minden nép 40–60 % (magok 3, 7, 11, 19; népenként
  56 meccs), Mesteri szinten 35–65 % (magok 3, 7; népenként 28 meccs), egy meccs
  tűréssel: `[alsó × meccs − 1, felső × meccs + 1]`.
- **Hangolás:** csak a `balance.ts` számai, és csak annyi, amennyit a mérés
  megkövetel; kiindulópont a régi ág értékei (kozák, légiós, landsknecht,
  spanyol aranygyűjtés). A változott számokat idéző szövegek (M8) is frissülnek.
- **Böngészős bemenet-smoke:** `npm run smoke:input` (`scripts/smoke/`) — fej
  nélküli Chrome-ban, valódi (CDP) egéreseményekkel ellenőrzi a húzással
  kijelölést, a jobb klikkes parancsot, a kattintásos kijelölést, a Ctrl+klikkes
  parancsot és a kijelölés törlését. Futó fejlesztői szervert kér (alapból az
  5196-os port), a CI-ben nem fut. Új függőség nincs (Node beépített
  `WebSocket`/`fetch`; a `scripts/perf/` Playwrightját nem használja).
- Nem része: új egység vagy képesség, a hosszúíjász hangolása, a mentési séma
  változása (`schemaVersion` 9 marad), a régi ág köztes terep-szintje (a `main`
  M9-e már tartalmazza), új AI-viselkedés.
- Keret (10.): az M14 keretei változatlanok.
- **Állapot (2026-11-08):** kész — párviadal-teszt, körmérkőzés-szimuláció,
  bemenet-smoke (`npm run smoke:input` 5/5 PASS a mai felületen), mentési teszt a
  mai maximum fölötti életerővel mentett egységre. A párviadal népbónusz nélkül
  fut, és mindkét oldalról számol (`fairDuel`: a két sorrend átlaga, mert az aréna
  kezdőállása nem szimmetrikus). Kiinduló mérés (0.9.0): a kozák veri a
  kardforgatót (+90, a felderítő −528), a landsknecht–lándzsás +698 (a keret fele
  750, belefér); Nehéz szinten orosz 42/56 (75 %), spanyol
  20/56 (36 %), magyar 33/56, a többi 25–28/56; Mesteri szinten 10–15,5/28 (mind
  sávon belül). Hangolás: kozák életerő 60 → 50, támadás 6 → 5; spanyol aranygyűjtés +15 % → **+25 %** (csak a kozákkal a
  spanyol 21/56 marad, sávon kívül). A régi ág légiós-vágása (45 → 40) nem kell:
  a Nehéz eredményt nem mozdítja, a légiós a párviadal-szabályokon belül van. A régi
  ág landsknecht-vágása (70 → 68) sem kell: egyetlen meccset sem változtat, és a
  70 életerős landsknecht a kétoldali párviadalban belefér.
  Végeredmény — Nehéz: magyar 34/56 (61 %, egy meccs tűrésen belül), angol 24,5,
  német 25,5, francia 25,5, spanyol 26, olasz 30, orosz 32, finn 26,5; Mesteri:
  magyar 10,5/28, angol 14,5, német 15,5, francia 15,5, spanyol 15, olasz 10,5,
  orosz 15, finn 15,5. Párviadal: kozák–kardforgató −575, kozák–felderítő +152,
  landsknecht–lándzsás +698. A körmérkőzés kb. 8–9 (Nehéz) és 6 (Mesteri) perc. A szerzetes-szimuláció
  (`monks.sim.test.ts`) népe rögzített (magyar): a 3-as mag kevert sorsolása spanyol
  AI-t adott, amelynek két szerzetese a +25 % arannyal 40 perc fölé csúszott.

### 0.9.2 — Apró javítások
Ág: `fix/0.9.2-small-fixes` (a `main`-ből, a 0.9.1 után). Változat: 0.9.2.
- **Szigetvilág-generálás:** a 64×64-es, 6 játékosos „Szigetvilág” a 273-as
  magon `MapGenerationError`-t dob (800 magból 1). Javítás után minden kezdőhely
  a saját szigetén áll, a szigetek továbbra sem érnek össze; a több magos
  generátorteszt ezt a magot is lefedi.
- **Szállítóhajó-leírás:** a `hu.unitRoles.transport` szövegében a befogadóképesség
  (5) nem beírt szám, hanem a `NAVAL` konstansból származik.
- **Közepes AI szerzetesei:** a 3-as magon a spanyol, a német és a francia
  Közepes AI nem képez két szerzetest 40 percen belül (a sereg előbb elkölti az
  aranyat). A gyökérok megkeresése, minimális AI-változtatás (hangolás az AI
  konfigurációjában), és a `monks.sim.test.ts` ismét több népet fed le (legalább
  magyar, spanyol, német, francia).
- **Vízi körmérkőzés:** a `civBalance.sim.test.ts` kap egy kérésre futó vízi
  mérést (`BALANCE=water`: Beltenger, Nehéz, kevesebb mag, kb. 11 perc), amely
  népenkénti győzelmi arányt ír ki. A `balance.ts` nem változik; ha egy nép
  messze a 35–65 % sávon kívül esik, azt jelentjük, a tulajdonos dönt.
- Nem része: új funkció, a rajzrögzítő tesztek Linux-javítása, a mentési séma
  változása (`schemaVersion` 9 marad).
- Keret (10.): az M14 keretei változatlanok.
- **Állapot (2026-11-08):** kész. Szigetvilág: a 64×64-es, 6 játékosos térkép
  első próbálkozásra 800 magból 304 helyett 4-szer érvénytelen, és egyik mag sem
  fogy ki az újrapróbálkozásokból (előtte 273, 451, 573, 775). Okok: a kezdő
  aranyér véletlen próbái egy kis sziget rossz oldalára mutattak (most, ha mind
  elhibázza, a teljes gyűrűt végigpásztázza, véletlen húzás nélkül), a parthoz
  simuló aranyér egyik mezőjét víz zárta körül (a Szigetvilágon a kezdő aranyér
  nem érinti a vizet), az erdős kis szigeten nem jutott hely a külső aranyérnek
  (a sziget peremének fái kivágódnak, és újra próbálja), és a kikötőhely-készítő
  csak a 3×3-as hely sarkát tartotta távol a városházától (most az egészet).
  **Ugyanaz a mag más térképet ad, mint a 0.9.1-ben** a 64×64-es, 6 játékosos
  Szigetvilágon és néhány 64×64-es, 6 játékosos Beltengeren (a part menti
  aranyér-szabály, a külső aranyér újrapróbálása és az egész 3×3-as kikötőhely
  szabálya miatt), ritkán egy 64×64-es, 6 játékosos Véletlen térképen is (a
  gyűrű-pásztázás miatt; az 1–100-as magok között egy sem). Minden más sablon, és
  minden sablon 64×64/2, 64×64/3, 96×96/4, 96×96/6 és 128×128/6 térképe bitre
  azonos (mérve: az 1–100. mag, 128×128-on az 1–40. mag terep-hash-e a 0.9.1 és az ág
  kódjával). A mentéseket
  nem érinti: a mentés a terepet tárolja. Szállítóhajó-szöveg a
  `NAVAL.transportCapacity`-ből. Szerzetes: a gyökérok, hogy a szerzetes csak az
  ágyú-takarékosság fölötti aranyból és a sereg *után* képezhetett, a muskétások
  pedig minden többletet elköltöttek; a 64×64-es rét aranya 32 perc körül elfogy.
  `AI_MEDIUM.monks.beforeArmy` (igaz): a szerzetes a sereg előtt képződik,
  továbbra is csak a takarékosság fölötti aranyból; a Nehéz és a Mesteri
  változatlan (`beforeArmy: false`), így a 0.9.1-es körmérkőzés érvényes. A 3, 5
  és 11-es magon mind a 8 nép két szerzetese 19–25 perc alatt kész; a
  `monks.sim.test.ts` a magyar, spanyol, német és francia népet futtatja. A
  `threeAges.sim.test.ts` emberi helyének Közepes RNG-je 12 → 7 (a söprés a teszt
  megjegyzésében). A kódáttekintő megfigyelése: ugyanebben a söprésben a Közepes
  emberi hely ágyút képző aránya 5/10-ről 3/10-re esett a szerzetes-előrehozás
  után (kis minta).
  Vízi körmérkőzés (`BALANCE=water`: Nehéz, 96×96 Beltenger, magok 3 és 7,
  népenként 28 meccs, kb. 11 perc) és ellenőrző mérés ugyanígy 96×96-os réten
  (kb. 10 perc; nem a tárolóban, egyszeri futás):

  | Nép | Beltenger 96×96 | Rét 96×96 |
  |---|---|---|
  | magyar | 11/28 (39 %) | 18/28 (64 %) |
  | angol | 16 (57 %) | 12,5 (45 %) |
  | német | 18 (64 %) | 14,5 (52 %) |
  | francia | 16 (57 %) | 14,5 (52 %) |
  | spanyol | 14 (50 %) | 13,5 (48 %) |
  | olasz | **2 (7 %)** | 15 (54 %) |
  | orosz | **19 (68 %)** | 9,5 (34 %) |
  | finn | 16 (57 %) | 14,5 (52 %) |

  Döntetlen: 6, illetve 5. Az olasz a 96×96-os réten sávon belül van, tehát nem
  a térképméret és valószínűleg nem a statisztikái okozzák a Beltengeren mért
  2/28-at: a gyanú az AI vízi térképes játéka (hajók, nyitás). A réten erős a
  helyhatás (az olasz AI-helyről 13/14, emberi helyről 2/14), a Beltengeren
  mindkét helyről kikap. Az orosz 68 % / 34 % kilengése két maggal térkép- és
  mintazaj. A `balance.ts` nem változott.
  **Az olasz 2/28 kivizsgálása (2026-11-09):** zaj, korrelált mintákkal, nem olasz
  hiba. Egy nép egy magon és helyen szinte ugyanazt a meccset játssza mind a hét
  ellenfele ellen, így a 28 meccs csak kb. 4 független minta. Négy új magon
  (11, 19, 23, 29; népenként 56 meccs) az olasz 21/56 (38 %), és az angol lóg ki
  (42,5/56, 76 %). Páros mérés (olasz és francia ugyanabban a helyzetben, német és
  spanyol ellenféllel, 31–70. mag, mindkét hely, népenként 160 meccs): olasz
  81,5/160 (51 %), francia 73/160 (46 %). A valódi ok a Nehéz AI vízi nyitása: a
  két nyitó portya mindkét gazdaságot letarolja, és az nyer, akinek addigra van
  kikötője. A kikötő 10 falusit vár (`navy.minVillagers`), a portya előtti
  visszatartás (`holdsVillagers`) viszont 9-nél megállítja a falusi-képzést; az
  olasz +15 % építés csak az időzítést tolja el ezen a késélen. A nyitás az M15-be
  kerül.

### 1.0 előkészítés — teljesítmény, mentések, biztosíték
Ág: `chore/1.0-prep` (a `main`-ből, a 0.9.2 után). Változat: nem változik (a
kiadásról a tulajdonos dönt). A 0.9.2 utáni terv 1.0-s pontja: teljesítmény
újramérése hajókkal, mentés-kompatibilitás az 1–9. sémára, kiadási feltételek.
- **Újramérés:** a `scripts/perf/` új forgatókönyve a `naval6` (128×128
  Szigetvilág, 6 Nehéz játékos, vegyes népek); a `texmem.mjs --ships` mérés
  előtt minden játékosnak egy-egy hajót ad minden típusból, így minden nép
  hajólapjai elkészülnek (a vízi legrosszabb eset, amit az M14 nem mért).
- **Mérés (2026-11-09):** `naval6 --ships` csúcs **351,5 MB** (hajók nélkül
  155,7 MB; egy nép négy hajólapja kb. 36 MB); legfeljebb **566 entitás**
  (6 játékos, Szigetvilág, 21. perc; Beltengeren 354, réten 292–329).
- **Tulajdonosi döntés (2026-11-13):** a textúra-keret szárazföldi térképen
  marad **256 MB**, tengeres térképen (Beltenger, Szigetvilág, tengeres
  Véletlen: ahol hajó építhető) **400 MB** (10.). A hajólapok változatlanok
  (képkocka- és felbontás-vágás nem kell). A `texmem.mjs` a térkép szerinti
  kerethez méri a csúcsot (`WITHIN` / `OVER`, túllépésnél 1-es kilépési kód).
- **Biztosíték (elvesztett WebGL-kontextus):** ha a böngésző visszaveszi a
  grafikus memóriát (`webglcontextlost`), a játék nem fagy le némán: a futó,
  el nem dőlt meccs megáll és az automatikus mentés helyére (`save:auto`)
  mentődik (a játékállapot az ECS-ben van, nem a GPU-n), egy magyar kártya
  elmondja, mi történt, és az „Újratöltés és folytatás” gomb újratölti az
  oldalt; a főmenü egyszer (`sessionStorage`, `isorts.resume.v1`) betölti az
  automatikus mentést. Sikertelen mentésnél a régebbi automatikus mentést
  kínálja; meccsen kívül csak újratöltést. Kód: `src/scenes/game/contextGuard.ts`,
  `src/save/resumeRequest.ts`, `src/ui/screens/ContextLost.ts`; böngészős
  ellenőrzés: `scripts/perf/contextlost.mjs`.
- **Mentés-kompatibilitás:** a `src/save/migrations/allVersions.test.ts` minden
  séma (1–8. rögzített mentés és egy friss 9-es) mentését betölti, két
  játékpercet futtatja, és újra elmenti.
- **Nyitott tulajdonosi döntés:** az entitás-keret (500) 6 játékos
  Szigetvilágon túllépve (566); a népesség-korlát játékosonként 200.
- Nem része: új funkció, a mentési séma változása (`schemaVersion` 9 marad),
  az entitás-keret javítása (döntésre vár), a kiadási feltételek (külön
  javaslat a tulajdonosnak).
- **Állapot (2026-11-16):** kész. Mérve (1280×720, swiftshader):
  `naval6 --ships` csúcs 351,5 MB a 0,65-ös nagyításon — a vízi kereten
  (400 MB) belül; `distinct6` (Szigetek, szárazföldi) 179,4 MB — a 256 MB-on
  belül. Képkocka-CPU (`medium4`, fej nélküli Chrome GPU-val): p95 6,6 ms,
  átlag 2,5 ms, de csak 46 képkocka 1 játékperc után — a fej nélküli böngésző
  kb. 5 képkockát rajzol másodpercenként, így a 10 perces bemelegítés órákig
  tartana; a 60 FPS-es mérés valódi böngészőablakban az 1.0 kiadási feltételei
  között van. JS-bundle 0,75 MB gzip. A teljes tesztcsomag zöld (3065 teszt).
  Böngészős ellenőrzés (`contextlost.mjs`, 9/9 PASS): nyitott szünet menü
  mellett elvesztett kontextus, a kártya alatt az Esc nem indítja újra a
  meccset, a betöltés közbeni második elvesztés után is ugyanaz a meccs
  folytatódik. A független kódáttekintés két hibát talált (a szünet menü
  billentyűi a kártya alatt; a betöltés közbeni elvesztés elejtette a
  folytatást), és egy apróságot a javítás után; mind javítva.

### M15 — Playtest-javítások és az 1.0 kiadási feltételei
Ág: `feat/M15-playtest` (a `chore/1.0-prep` ágra épül, a PR #14 olasz-
feljegyzésével). Változat: a kiadáskor **1.0.0**, ha a kiadási feltételek
teljesülnek (a kiadásról a tulajdonos dönt). A tulajdonos 2026-11-13-án
kérte, hogy az M15, M16 és M17 egymás után, Claude saját döntéseivel
készüljön; a döntések itt „Claude döntése” jelöléssel szerepelnek.
- **Nehéz vízi nyitás (hiba):** a Közepes AI kikötője 10 falusit várt
  (`navy.minVillagers`), a Közepes és a Nehéz portya előtti visszatartása
  (`holdsVillagers`) viszont kb. 9-nél megállította a falusi-képzést, így a
  kikötő csak a portyák után épült (a Nehéz és a Mesteri örökli). Javítás:
  `AI_MEDIUM.navy.minVillagers` 10 → 8. Csak ott hat, ahol a bázis közelében
  kikötőhely van, ezért a 0.9.1-es szárazföldi körmérkőzés érvényes marad. Teszt:
  `src/ai/strategies/waterOpening.sim.test.ts` (96×96 Beltenger, Nehéz–Nehéz,
  3., 7. és 19. mag: mindkét játékos kikötője legkésőbb 6 percnél).
- **Entitás-keret (Claude döntése):** a 6 játékos Szigetvilágon a csúcs 566
  (az 1.0 előkészítés mérése), egy 30 perces 6 játékosos Szigetvilág-szimulációban
  607. A szimuláció CPU-ideje 16 ms-os lépésenként (Node, rajzolás nélkül) 300
  entitásnál 1,3–1,5 ms, 500 fölött 2,3–4,1 ms, 600 körül 3,0–3,4 ms: a képkocka
  negyede. A rajzolást a nézet szerinti szűrés (viewport culling) a látható
  részre korlátozza. A népesség-korlát marad 200 játékosonként (a játékmenet
  nem változik); az entitás-keret 96×96-ig 500 marad, a 128×128-as, 5–6
  játékosos térképen **650** (10.). A 60 FPS-es követelményt továbbra is a
  96×96-os, 4 játékosos eset méri.
- **Playtest-lista:** a tulajdonos listája az M15 írásakor még nem érkezett meg.
  Claude döntése: az M15 csak az ismert hibákat javítja; a lista tételei az
  1.0.x javító kiadásokba kerülnek.
- **Az 1.0.0 kiadási feltételei** (Claude döntése, a tulajdonos felülírhatja):
  1. Minden keret (10.) teljesül, a `scripts/perf/` szkriptjeivel mérve:
     textúra-memória (szárazföldön ≤ 256 MB, tengeres térképen ≤ 400 MB),
     entitás-keret, JS-bundle < 2 MB gzip.
  2. 60 FPS: a képkocka-CPU p95-e ≤ 16,7 ms valódi Chrome-ablakban (96×96,
     4 játékos, legalább 10 játékperc után), a tulajdonos gépén mérve.
  3. A teljes tesztcsomag zöld a CI-n; `npm run smoke:input` 5/5 és
     `scripts/perf/contextlost.mjs` hibátlan.
  4. Minden régi mentés (1. sémától) betölthető (`allVersions.test.ts`).
  5. Egyensúly: a 0.9.1-es szárazföldi körmérkőzés sávjai érvényesek (Nehéz
     40–60 %, Mesteri 35–65 %, egy meccs tűréssel); a vízi körmérkőzésen
     (`BALANCE=water`) egy nép sem esik 25 % alá vagy 75 % fölé (a kevés mag
     zaja miatt tágabb sáv).
  6. Legalább egy 30 perces emberi játék Chrome-ban és egy rövid Safariban,
     blokkoló hiba nélkül (a tulajdonos).
  7. Dokumentáció: README, CHANGELOG (angolul és magyarul) és a CLAUDE.md
     állapota naprakész; ismert, nyitott összeomlás vagy blokkoló hiba nincs.
- Nem része: új funkció, a mentési séma változása (`schemaVersion` 9 marad).
- Keret (10.): az 1.0 előkészítés keretei, az entitás-keret a fenti szerint.
- **Állapot (2026-11-17):** kész. Vízi körmérkőzés a javítás után
  (`BALANCE=water`, Nehéz, 96×96 Beltenger, magok 3 és 7, népenként 28 meccs):
  magyar 16, angol 18,5 (66 %), német 13,5, francia 13, spanyol 13, olasz 9,5
  (34 %), orosz 15, finn 13,5 — mind a 25–75 %-os sávon belül (a 0.9.2-ben
  olasz 2, orosz 19). A kikötők ideje (francia–német, 12 perc): a javítás előtt a
  3. magon egyik játékosnak sem volt kikötője, a 7. és a 19. magon csak egynek;
  utána mindegyik 5,1 percen belül kész (a 11. magon a második játékos egyik
  változatban sem talál kikötőhelyet).

### M16 — Csapatok és játékmódok
Ág: `feat/M16-modes-teams` (az M15 ágára épül). Változat: 1.1.0 (az 1.0.0
után). A scope Claude döntése (a tulajdonos 2026-11-13-i kérése szerint: „1, 2,
majd 3, automatikus döntésekkel”); a tulajdonos felülírhatja. Az M9 „Nem része:
csapatok” pontja ennyiben módosul; a 1.2 nem-céljai (multiplayer, diplomácia
tárgyalással) érvényesek.
- **Csapatok (rögzített szövetség):** a beállítás új „Szövetségesek” sora:
  0 (alapértelmezett, a mai játék: mindenki ellenség, az AI-k az embert
  támadják) … `aiCount − 1`. Az ember csapata az 1. játékos és a 2…(1 +
  szövetségesek) AI; a többi AI az ellenséges csapat (legalább egy). A
  szövetség a meccs alatt nem változik; tárgyalás, adó (tribute), közös
  nyersanyag nincs.
- **Ellenség-szabály egy helyen:** új `src/game/diplomacy.ts`: `areEnemies(a, b)`
  (különböző csapat és egyik sem Gaia) és `areAllies(a, b)`. Minden
  „ellenség”-jelentésű ellenőrzés ezt használja: harc (`CombatSystem`,
  `TowerCombatSystem`, `ProjectileSystem`, `breach`), térítés (`convert`), a
  játékos parancsa és kurzora (`OrderIssuer.findEnemyAt`), az AI látása
  (`perception`), a pontszám (szövetséges megölése nem ad `killValue`-t), a
  kijelölés-gyűrű, a minimap és a kijelölés-panel színezése. A „saját”-
  jelentésű ellenőrzések (gyűjtés, lerakás, építés, beszállás, falak, kutatás,
  népesség, parancsok) változatlanok: szövetséges épületébe nem lehet lerakni,
  szövetséges hajójára nem lehet beszállni.
- **Közös látás:** a szövetségesek látótere közös (`FogOfWarSystem` minden
  szövetséges látóforrást beleszámol); a minimap és a térkép a szövetségesek
  egységeit és épületeit csapatszínnel mutatja.
- **AI csapatban:** a szövetséges AI az ellenséges csapatot támadja (a
  városházájához legközelebbi, még talpon lévő ellenséges játékost, aki elesése
  után a következőt), az ellenséges AI-k továbbra is az embert. Az AI
  `enemyPlayerId`-je így játékosonként, futás közben dől el (`SystemRunner`).
  Szövetségest az AI nem támad és nem térít.
- **Győzelem csapatban:** a csapat nyer, ha minden ellenséges játékos elesett;
  az ember veszít, ha az ő városházái elestek (a szövetségesei sorsától
  függetlenül). Csoda: a szövetséges Csodája a csapat győzelme. Idő: a csapatok
  pontszám-összege dönt. A játék vége képernyő és a pontszám-panel jelöli a
  szövetségeseket.
- **Fegyverszünet:** a beállítás új „Fegyverszünet” sora: nincs
  (alapértelmezett) / 10 / 20 perc (`TREATY` a `balance.ts`-ben). Alatta
  különböző csapatok között nincs harc (a támadási szándék elvész, a tornyok
  nem lőnek, a lövedék nem sebez, nincs térítés), az AI nem indít hullámot,
  portyát és partraszállást, a játékos támadó parancsa mozgásra vált egy magyar
  értesítéssel. A HUD az óra alatt visszaszámlálót mutat; a végén értesítés.
  A Csoda 10 perces visszaszámlálója csak a fegyverszünet után indul.
- **Kezdő nyersanyag:** a beállítás új „Kezdő nyersanyag” sora: normál
  (200 étel / 200 fa / 100 arany, a mai) / magas / halálmeccs (`START_RESOURCES`
  a `balance.ts`-ben; a ma kétszer beírt érték innen jön). Minden játékos
  ugyanannyival indul.
- **Játéksebesség:** a beállítás új „Sebesség” sora: 1× (alapértelmezett) /
  1,5× / 2×. A játékidő ennyivel gyorsabb (minden rendszer, AI, napszak,
  automatikus mentés a játékidőn); a kamera-görgetés valós időben marad. A
  fejlesztői `__timeScale` a választott sebességre szorzódik.
- **Mentés:** `schemaVersion` 10, migrációval; a `GameSetupConfig` új mezői:
  `allies`, `treatyMin`, `startResources`, `speed` (régi mentés: 0, 0,
  `normal`, 1). A csapat a beállításból számolódik, külön nem mentjük.
- **Kampány:** változatlan (a küldetések szövetséges nélkül, fegyverszünet
  nélkül, normál nyersanyaggal és 1× sebességgel futnak).
- **Tesztek:** `areEnemies` és a harc-, torony-, lövedék-, térítés-szabályok
  szövetségesre; közös látás; csapat-győzelem (hódítás, Csoda, idő);
  fegyverszünet (harc, torony, AI-hullám, parancs); kezdő nyersanyag; sebesség;
  mentés oda-vissza és v9 → v10 migráció; AI-szimuláció: 2v2 (ember helyén AI)
  közepes térképen, a szövetséges AI az ellenséges AI-t támadja és egy csapat
  nyer; fegyverszünet alatt egyetlen sebzés sincs csapatok között.
- Nem része: szövetség-váltás, tárgyalás, adó, közös nyersanyag, csapat-
  kampány, királygyilkos és „domb ura” mód (új grafika kellene; az M19 meglévő
  egységlappal pótolja), sebesség
  váltása meccs közben.
- Keret (10.): az M15 keretei (új textúra nincs).
- **Állapot (2026-11-22):** kész. `src/game/diplomacy.ts` (`areAllies`,
  `areEnemies`, `isFriendly`; a csapat a beállításból: 1…1+szövetségesek = 1.
  csapat, a többi 2.; 0 szövetségesnél mindenki a saját csapata, így a mai játék
  változatlan), közös látás (emberé és minden AI-é), szövetséges-jelölés
  (kijelölő gyűrű, „Szövetséges” címke, minimap, pontszám-panel, játék vége),
  `src/ai/targetPlayer.ts` (a szövetséges AI a legközelebbi talpon lévő
  ellenséget támadja; csapatmeccsen a hullám bármely útjába eső ellenséges
  egységgel megküzd, épületet csak a választott ellenségét bontja),
  csapatgyőzelem (a vereségben szövetséges sosem „győztes”; csapat-szövegek a
  játék vége kártyán és az időkorlát-órán; az M9-es „vezető visszafogja magát”
  szabály a csapatot nézi), `src/game/treaty.ts` (a játékidőből számolt
  fegyverszünet, nincs mentett állapota; alatta az AI nem lát fenyegetést, így nem
  dermed meg egy bázisán álló ellenséges egységtől), kezdő nyersanyag
  (`START_RESOURCES`), játéksebesség (`src/scenes/game/gameClock.ts`; a kamera
  valós időben), `schemaVersion` 10 (valódi v9-mentéssel; a régi játéknapló-
  rekordok alapértékekkel olvasódnak). A szövetséges épületéből nem lehet gyűjteni
  (az átnézés találta: a szövetséges farmját az ember falusija learatta volna).
  Szimulációk: 2v2 Közepes (96×96 rét, 3. mag) — szövetségesek között egyetlen
  találat sincs, a szövetséges AI ellenséges épületeket rombol, az 1. csapat
  27,4 percnél nyer (3., 7., 11., 19. mag átmegy; 5. és 23.: az ellenséges csapat
  hamarabb nyer, mint hogy a szövetséges hulláma épületet érne); fegyverszünet
  (64×64 rét, Nehéz–Nehéz, 10 perc): 10:00 előtt nincs sebzés és támadás, az első
  hullám 10:00–10:02, az első találat 10:01–10:09 (hat mag). Mérve: textúra
  (`distinct6`) 171,3 MB (új textúra nincs), JS-bundle 0,75 MB gzip, a teljes
  tesztcsomag 3166 teszt. Böngésző-smoke (5196): a négy új beállítás-sor, egy 2v2
  meccs 10 perces fegyverszünettel, magas nyersanyaggal és 2× sebességgel —
  visszaszámláló, „Szövetséges” jelölés, a szövetséges városa a minimapen,
  oldalhiba nélkül; 2× sebességnél a játékidő 1,9-szer gyorsabb, a kamera
  változatlan sebességű. A záró, teljes ágat néző átnézés egy hibát talált: a
  Csoda 10 perces visszaszámlálója a fegyverszünet alatt is futott (magas vagy
  halálmeccs nyersanyaggal egy Csoda megnyerhette volna a meccset, mielőtt bárki
  megtámadhatta); javítva, és a szövetséges Csodáját a HUD barátként jelzi.

### M17 — Kereskedelem és népenkénti egyedi épület
Ág: `feat/M17-trade-landmarks` (az M16 ágára épül). Változat: 1.2.0. A scope
Claude döntése (a tulajdonos 2026-11-13-i kérése: „1, 2, majd 3, automatikus
döntésekkel”); a tulajdonos felülírhatja. A 4.3 harmadik pontja („1 egyedi
épület / nép”) és az M14 „Nem része: kereskedelmi hajó” pontja ennyiben
módosul.
- **Piac (`market`, Piac):** új épület, 3×3, 2. kortól, minden népnek a saját
  stílusának palettájával (közös, palettavezérelt festő, a kolostor és a kikötő
  mintájára). Két feladata: (1) **csere** — 100 étel vagy fa eladása aranyért,
  illetve vétele aranyért; az ár játékosonként változik (minden vétel drágítja,
  minden eladás olcsóbbítja az adott nyersanyagot, `MARKET` a `balance.ts`-ben,
  alsó és felső határral), az eladásnál díj vonódik le; (2) **kereskedőkocsi**
  képzése.
- **Kereskedőkocsi (`trade_cart`, Kereskedőkocsi):** új szárazföldi egység, 2.
  kortól, a piac képzi. A kijelölt kocsi jobb klikkje egy másik saját vagy
  szövetséges piacra útvonalat indít: a kocsi a két piac között ingázik, és minden
  megérkezéskor a tulajdonosa a két piac távolságával arányos aranyat kap
  (`TRADE` a `balance.ts`-ben; szövetséges piac felé többet, legalább
  `TRADE.minDistance` mezőnyi távolság kell). Nem harcol, megölhető. Saját
  grafika: lóvontatta, ponyvás kocsi, a ponyva csapatszínű, a fa és a vasalás a
  nép palettájából.
- **Kereskedőhajó (`trade_ship`, Kereskedőhajó):** új hajó, 2. kortól, a kikötő
  képzi, ugyanígy ingázik két saját vagy szövetséges kikötő között. Claude
  döntése: a szállítóhajó grafikáját használja (a tengeres térkép 400 MB-os
  textúra-keretébe így belefér); a kijelölés-panel és a név különbözteti meg.
- **Egyedi épület (`landmark`):** egyetlen új épülettípus, amelynek nevét,
  grafikáját és hatását a nép adja (`config/civs.ts`, `CivDef.landmark`); 3×3,
  2. kortól, játékosonként egy (mint a Csoda), a hatás csak amíg kész állapotban
  áll. Grafika népenként saját festővel (`architecture/<nép>/`), a nép
  koronkénti palettájával. A nyolc épület:

  | Nép | Épület | Hatás |
  |---|---|---|
  | Magyar | Végvár | erőd: távolról lő (mint a torony, erősebben, több életerővel) |
  | Angol | Királyi hajógyár | a kikötő 33 %-kal gyorsabban képez |
  | Német | Hanza-kontor | a kereskedelem 25 %-kal több aranyat hoz |
  | Francia | Akadémia | a kutatás 25 %-kal gyorsabb |
  | Spanyol | Pénzverde | percenként aranyat termel |
  | Olasz | Bankház | jobb piaci árak (kisebb eladási díj, lassabban romló ár) |
  | Orosz | Osztrog | erőd: távolról lő (gerenda-erőd) |
  | Finn | Szauna | a közelében álló saját egységeket gyógyítja |

  Számok a `balance.ts`-ben (`LANDMARK`). Új hatás-fajták: `tradeGold`,
  `researchSpeed`, `marketRate`, `dockTrainSpeed`.
- **AI (Közepestől):** a 2. korban piacot és egyedi épületet épít (a kor katonai
  épületei után); a piacon elad, ha egy nyersanyagból nagy a feleslege és
  aranyból hiány van; kereskedőkocsit csak szövetséges piac felé indít
  (csapatmeccsen), legfeljebb néhányat. A Könnyű AI egyiket sem csinálja.
- **UI:** a piac kijelölés-paneljén vétel / eladás gombok az aktuális árral; a
  kocsi és a hajó útvonala a kijelölés-panelen; kereskedelmi kurzor; a fejlődési
  fa a piacot, a kocsit, a hajót és csak a saját nép egyedi épületét mutatja.
  Minden szöveg a `hu.ts`-ben.
- **Mentés:** `schemaVersion` 11, migrációval; új: a játékosonkénti piaci árak,
  a kocsi és a hajó útvonala (`tradeRoute`), az aranytermelés maradéka.
- **Tesztek:** árváltozás és határok, díj, Bankház-kedvezmény; útvonal (ingázás,
  arany a távolsággal, szövetséges bónusz, túl közeli piac elutasítva, a cél piac
  lerombolása után a kocsi megáll); kereskedőhajó; az egyedi épület egy
  játékosonként, a négy hatás-fajta és az erőd és a szauna működése; minden nép
  egyedi épülete és a piac minden korban megfesthető, determinisztikus, nincs
  takart ablakfénye; mentés oda-vissza és v10 → v11 migráció valódi v10
  mentéssel; AI-szimuláció: a Közepes AI piacot és egyedi épületet épít.
- Nem része: népenként több egyedi épület, kereskedelmi technológiák, piaci
  adó szövetségesnek (tribute), a kocsi saját védelme, új nyersanyag.
- Keret (10.): szárazföldön ≤ 256 MB, tengeres térképen ≤ 400 MB textúra (a
  kocsi és az egyedi épület lapjai igény szerint készülnek), mérve a
  `scripts/perf/texmem.mjs`-szel.
- **Állapot (2026-11-26):** kész. Piac (`src/game/market.ts`, közös
  palettavezérelt festő, `MARKET`: 100-as tétel, 3 %-os árlépés, 30 % eladási díj,
  20–300 közötti ár; vétel–eladás körrel nem lehet nyerni), kereskedőkocsi és
  -hajó (`src/ecs/systems/TradeSystem.ts`, `src/game/trade.ts`; `TRADE`: 0,25
  arany/mező, +25 % szövetséges felé, legalább 20 mező; egy 60 mezős úton kb. 0,7
  arany/s kocsinként; egy út csak akkor fizet, ha a túlsó végről indult; elérhetetlen
  célt a parancs elutasít; a kocsi saját grafika, a hajó a szállítóhajóé),
  egyedi épület (`landmark`, népenkénti festő `architecture/<nép>/`,
  `LandmarkSystem`; erőd: 8 szúró, 7 lőtáv a középponttól; Pénzverde 30
  arany/perc; Szauna 2 életerő/s 4 mezőn belül; az Akadémia a korváltást nem
  gyorsítja — Claude döntése az egyensúlyért), AI `TradePlay` (Közepestől: piac és
  egyedi épület a 2. kor katonai épületei után, a takarékosság fölötti
  nyersanyagból; eladás legfeljebb 20 mp-enként, vétel nincs; kocsi csak
  szövetséges piac felé, legfeljebb 3; kereskedőhajó nincs; a látott erődöt a
  portya úgy kerüli, mint a tornyot), `schemaVersion` 11 (valódi v10-mentéssel).
  Mérve: textúra `distinct6 --trade` (minden nép 2. korban piaccal, egyedi
  épülettel, kocsival) 205,1 MB ≤ 256 MB; `naval6 --ships --trade` **392,6 MB** ≤
  400 MB — a vízi keret szélén (7 MB tartalék); körmérkőzés: szárazföldön (Nehéz,
  Mesteri) meccsre azonos a 0.9.1-gyel, vízen (Nehéz) minden nép 32–66 %
  (olasz 9/28, angol 18,5/28). Szimulációk: a Közepes AI felépíti a piacot és az
  egyedi épületét (96×96 rét, 1. mag); 2v2-ben a szövetséges AI kocsijai 40 perc
  alatt 960 aranyat hoznak (11. mag; a 3. magon a második fizetett út csak 39,4
  percnél jönne); a `threeAges` és a `mixedCivs` emberi helyének RNG-je 7 → 5,
  illetve 5 → 11 (a söprés a tesztek megjegyzésében). Böngésző-smoke (5196): piac,
  Végvár és egy útvonalon járó kereskedőkocsi, aranyat hoz, oldalhiba nélkül.
  Minden feladatot független átnézés követett; a talált hibák (rövid oda-vissza
  utakért járó teljes fizetés, elérhetetlen célpiac felé végtelen próbálkozás,
  az Akadémia és a korváltás) javítva.

### M18 — Kezelhetőség: oktató mód, épületjavítás, színtévesztő-barát színek
Ág: `feat/M18-tutorial-repair` (a `main`-ből, az 1.0.0 kiadási ág mellett).
Változat: 1.1.0 (az 1.0.0 után). A tulajdonos 2026-11-16-án kérte: „még nincs
kiadás, fejlesszünk tovább”; a scope Claude döntése a korábbi ötletlista 5. és 3.
pontjából, a tulajdonos felülírhatja. Az M6 „Nem része: oktató mód” és az M7
„Nem része: épületjavítás” pontja ennyiben módosul.
- **Oktató mód** (Claude döntése): a kampány-motorra épülő, lépésenkénti
  küldetés (`tutorial`). A kampánylista első sora, mindig elérhető, nem zár és
  nem old fel semmit; a teljesítése pipát kap. Beállítás: magyar, kicsi Mezőség,
  1 Könnyű AI, 20 perc fegyverszünet, rögzített mag. A célok **sorban** jönnek
  (`MissionDef.sequential`): a célpanel a már teljesítetteket és az aktuálisat
  mutatja, alatta egy rövid magyar tippel (mit és hol kell kattintani, a
  billentyűvel együtt, a beállított gesztusból). Lépések: 1. gyűjts 100 fát;
  2. építs házat; 3. gyűjts 100 ételt; 4. legyen 6 falusid; 5. építs laktanyát;
  6. képezz 3 kardforgatót; 7. javítsd meg a sérült házat (a küldetés egy
  félig sérült házzal indul); 8. lépj a középkorba. Új célfajták: `gathered`
  (erőforrás, mennyiség; a `MatchStats` gyűjtött összegéből) és `repaired`
  (befejezett javítások száma). Az utolsó cél után a küldetés győzelemmel zárul.
- **Épületjavítás** (Claude döntése): a kijelölt falusi jobb klikkje (vagy
  parancs-gesztusa) egy saját vagy szövetséges, kész, sérült épületre javítást
  indít (kalapács-kurzor). Sebesség: falusinként `maxHp / buildTime × REPAIR.speed`
  életerő másodpercenként, az építési sebesség módosítóival (olasz bónusz,
  taposókerekes daru). Ár: a teljes életerő visszaállítása az épület árának
  `REPAIR.costFraction` (0,5) része, erőforrásonként, folyamatosan levonva; ha
  elfogy, a javítás megáll magyar értesítéssel. Tűz alatt nincs javítás: az
  épület `REPAIR.underFireDelayMs` (5 s) ideig nem javul, miután sebzést kapott
  (Claude döntése a záró átnézés után: a fal és a városháza különben ostrom
  alatt is sérthetetlen lett volna); `REPAIR.speed` 0,5. Félkész épület (az építés),
  Gaia, ellenséges épület és hajó nem javítható. A javítás pontszámot nem ad.
  Mentés: új `repairIntent` komponens.
- **AI javít** (Közepestől; Claude döntése): ha egy kész épülete
  `AI_MEDIUM.repair.belowHpFraction` alá sérül, és `repair.safeRadius` mezőn belül
  nincs látott ellenség, legfeljebb `repair.maxVillagers` falusit küld javítani
  (a városháza az első). A Könnyű AI nem javít. A szárazföldi körmérkőzés
  sávjai (0.9.1) érvényesek maradnak; ha egy szimuláció magja elmozdul, söprés a
  ház szokása szerint.
- **Színtévesztő-barát csapatszínek** (Claude döntése): a beállítások új
  „Megjelenítés” lapján „Csapatszínek: alapértelmezett / színtévesztő-barát”
  (Okabe–Ito paletta: narancs, égszínkék, kékeszöld, sárga, kék, cinóber). A
  szín egyetlen forrása egy `playerColor(id)` függvény az aktív palettából; a
  meccs indulásakor és mentés betöltésekor érvényesül (a mentett szín csak
  megjelenés), a futó meccsen a következő indításig nem változik.
- **Mentés:** `schemaVersion` 12, migrációval (`repairIntent`, az épület utolsó
  sérülésének ideje, a `tutorial` küldetés-azonosító, a `MatchStats` új mezői:
  `repairsDone`, `gatheredBy`, `builtBy`), valódi v11 mentéssel.
- **Tesztek:** a javítás (sebesség, ár, elfogyó nyersanyag, tiltott célok,
  szövetséges épület, több falusi), a parancs és a kurzor, az új célfajták és a
  sorrendi célpanel, az oktató küldetés beállítása (érvényes, játszható) és egy
  fej nélküli szimuláció, hogy a lépései egy Közepes AI-val elérhetők (a javítási
  lépést a teszt végzi el), a paletta (6 különböző szín, a beállítás mentése), az
  AI javítás (egységteszt és szimuláció), mentés oda-vissza, v11 → v12 migráció.
- Nem része: hajójavítás, falusi-automatikus javítás, angol felület, hangalámondás,
  az oktató mód harci lépése (a fegyverszünet miatt), játék közbeni palettaváltás.
- Keret (10.): az 1.0.0 keretei változatlanok (új textúra nincs, a kalapács-kurzor
  SVG).
- **Állapot (2026-11-28):** kész. Paletta: `playerColor(id)` és
  `setTeamPalette` (`src/game/Player.ts`); palettaváltáskor a csapatszínű
  épület-textúrák és a bélyegkép-gyorsítótárak a következő meccs előtt
  újrafestődnek. Javítás: `src/game/repair.ts`, `RepairSystem`; a falusi
  egész egységeket fizet előre, a maradék hitel leálláskor elvész (legfeljebb 1
  egység/nyersanyag túlfizetés — Claude döntése, így nem lehet ingyen javítani);
  a farmra a jobb klikk aratás marad. AI: `src/ai/RepairPlay.ts` (5 mp-enként,
  állapot nélkül, a `repairIntent`-ből). Oktató mód: `tutorial` a
  `SCENARIO_IDS`-ben (a kampánylánc változatlan), új célfajták `gathered`,
  `built` (újonnan felépített épületek, `MatchStats.builtBy`) és `repaired`;
  ha a javítási lépésnél nincs sérült saját épület, a lépés teljesül (Claude
  döntése, hogy ne ragadjon be). `schemaVersion` 12 valódi v11-mentéssel.
  Körmérkőzés (`BALANCE=1`): Nehéz magyar 34, angol 25, német 25,5, francia
  25,5, spanyol 26, olasz 30, orosz 31,5, finn 26,5 (/56; a 0.9.1-hez képest
  angol +0,5, orosz −0,5); Mesteri azonos a 0.9.1-gyel; egyik szimuláció magja
  sem mozdult; a záró átnézés utáni lassítás (`REPAIR.speed` 0,5, 5 s tűz alatti
  szünet) után újramérve meccsre ugyanez. Az oktató küldetés szimulációja: egy Közepes AI az emberi helyen
  kb. 14 perc alatt végigmegy a 8 lépésen (a kardforgatókat és a javítást a
  teszt rendeli el). Mérve: textúra `distinct6` 173,2 MB (≤ 256), JS-bundle
  0,78 MB gzip, a teljes tesztcsomag 3433 teszt. Böngésző-smoke (5196, valódi
  Chrome): kampánylista az oktató sorral, eligazítás, célpanel tippel, három
  falusi megjavítja a sérült házat (250 → 500 életerő, 9 fa), színtévesztő
  palettával indított meccs (narancs, égszínkék, kékeszöld), konzolhiba nélkül.
  Minden feladatot független átnézés követett; javítva: palettaváltáskor régi
  színű épület-textúrák, ingyenes javítás az egységmaradékkal, a farm jobb
  klikkje javításra váltott, az oktató módban hiányzó aranytipp és a törölt
  sérült házzal beragadó lépés; a záró átnézés után a túl gyors javítás (egy
  falusi gyorsabban javította a falat, mint ahogy egy ágyú rombolta).

### M19 — Királygyilkos és A domb ura
Ág: `feat/M19-game-modes` (az M18 ágára épül). Változat: kiadatlan (az 1.0.0
utáni MINOR kiadásba kerül). A sorrendet és az indítást a tulajdonos 2026-11-22-én
jóváhagyta (az M18 ágáról, kevés új grafikával); a részletek Claude döntései, a
tulajdonos felülírhatja.
- **Beállítás:** a `VictoryMode` két új értéke: `regicide` („Királygyilkos”) és
  `hill` („A domb ura”). A Hódítás mindkettőben él, a Csoda és az idő egyikben
  sem. A csapatok, a fegyverszünet, a kezdő nyersanyag és a sebesség (M16)
  mindkettővel működik. A régi módok menete bitre változatlan.
- **Királygyilkos:**
  - csak tenger nélküli sablonon: Rét, Vadon, Szigetek (szakadék és híd, víz
    nélkül) és Erődítmény; máshol a választó tiltott, magyarázattal, és
    sablonváltáskor a mód az alapértelmezettre áll vissza (mint A domb uránál).
    Oka a textúra-keret: a király lovag-lapja minden nép lapját az első perctől
    betölti (népenként kb. 7,4 MB); tengeres térképen a hajólapokkal együtt ez
    437 MB volna a 400 helyett (tulajdonosi döntés, 2026-11-23: a lovas,
    koronás király marad, a mód a tengeres térképekről kimarad);
  - minden játékos egy királlyal (`king`) indul a városházája mellett;
  - a játékos kiesik, ha nincs élő királya (a szállítóhajón utazó él) vagy
    nincs városházája (így elbújtatott királlyal nem húzható a végtelenségig);
  - ha valaki a királya elvesztésével esik ki, a városházái (az épülők is)
    ugyanabban a lépésben összedőlnek, így utána pontosan úgy viselkedik, mint
    egy Hódításban kiesett játékos: a serege és a többi épülete megmarad, külön
    tiltás nincs rá. Az összedőlés senkinek sem ad pontot (tulajdonosi döntés,
    2026-11-22);
  - a csapat akkor nyer, ha minden ellenfele kiesett; az ember a saját
    kiesésével veszít. Új győzelmi ok: `regicide`;
  - a király nem képezhető, nem harcol, nem téríthető, népességet nem foglal,
    gyógyítható és hajóra szállhat; számok a `balance.ts`-ben (`KING`);
  - értesítés, ha az ember királyát sebzés éri (ritkítva), és ha egy király elesik.
- **A domb ura:**
  - csak Rét, Vadon és Erődítmény sablonon; máshol a választó tiltott,
    magyarázattal, és sablonváltáskor a mód az alapértelmezettre áll vissza;
  - a domb a térkép közepéhez legközelebbi alkalmas 7×7-es terület (legalább 33
    járható mező, minden kezdőhelyről gyalog elérhető). A térképgenerálást nem
    változtatja: ugyanaz a mag ugyanazt a térképet adja. A terep lapos marad
    (3.5), a „domb” csak jelölés. Épület és fal nem rakható rá;
  - foglaló egység: élő, harcoló szárazföldi egység (falusi nem), ki nem esett
    játékosé. Ha csak egy csapatnak van rajta ilyen egysége, annak az órája
    halad; vitatott vagy üres dombon, és fegyverszünet alatt minden óra áll;
  - az idő összeadódik, nem nullázódik; aki előbb eléri a
    `HILL.holdMs`-t (8 perc), az a csapat nyer. Új győzelmi ok: `hill`;
  - a domb helye és az órák nyilvánosak (mint a Csodáé), a ködöt nem oszlatja.
- **AI (minden szinten, csalás nélkül):**
  - a királyát otthon tartja, és a látott fenyegetés elől félrehúzza;
  - a hullám a látótávjában lévő ellenséges királyt támadja elsőként;
  - A domb urában a hullám célja a domb, és ott marad védeni; ha egy ellenfél
    órája a felén túl jár, kisebb sereggel is elindul (hangolás az AI
    konfigurációjában).
- **Grafika (új egységlap nélkül):** a király a nép lovag-helyének lapját
  használja (a nép egyedi egységénél azét), fölötte és a minimapen koronával.
  A domb: talajgyűrű és zászlók a birtokos színében, jel a minimapen, óra-sáv
  a HUD-on. A fejlődési fa és a képző gombok a királyt nem mutatják.
- **Mentés:** `schemaVersion` 13, migrációval, valódi v12-es mentéssel; a domb
  egy tulajdonos nélküli entitás `hill` komponenssel (hely, csapatonkénti idő).
- **Tesztek:** kiesés, győzelem és okok csapattal és anélkül (rakományban lévő
  és vele elsüllyedő király is); a domb helye a három sablonon minden méretben,
  sok magon; órák (üres, vitatott, fegyverszünet, kiesett játékos); építési
  tilalom; AI-szimulációk: mindkét mód minden szinten elindul, Nehéz szinten 60
  percen belül eldől; mentés oda-vissza és migráció; a régi módok szimulációi
  és rajz-rögzítései változatlanok.
- Nem része: király képessége vagy saját grafikája, várkastély, több vagy
  mozgó domb, a domb a többi sablonon, Királygyilkos tengeres térképen, a módok kampányban, Csoda- vagy
  időgyőzelem a két új módban, népegyensúly a két új módban.
- Keret (10.): az M18 keretei. A domb ura a textúra-memóriát legfeljebb 1 MB-tal
  növeli. A Királygyilkos a lovag-lapok miatt többet (népenként egy lap), ezért
  csak szárazföldi sablonon játszható, és ott a 256 MB-on belül marad.
- **Alapmérés a pályaválasztáshoz (2026-11-22):** sablononként és
  méret–játékosszám páronként 60 mag. Réten, Vadonban és Erődítményben mindig
  van alkalmas hely a középtől legfeljebb 4 mezőre. Szigeteken, Véletlen és
  Beltenger térképen a legtávolabbi és a legközelebbi játékos gyalogtávjának
  aránya 3–6 játékossal mediánban 1,4–4,7, ezért maradnak ki. A Szigetvilágnak
  nincs közös szárazföldje.
- **Állapot (2026-12-06):** kész. Királygyilkos: `src/game/regicide.ts` (élő
  király, kezdőhely, a városházák összedőlése pont nélkül), a király a nép
  lovag-helyének lapjával (`src/iso/art/units/sheetType.ts`), korona a feje fölött
  és a minimapen, értesítések (`KingWatch`); csak Mezőség, Vadon, Szigetek és
  Erődítmény sablonon (`REGICIDE_TEMPLATES`; a többin a választó tiltott,
  indoklással, sablonváltáskor visszaáll). A domb ura: `src/game/hill.ts`,
  `HillSystem`, talajgyűrű és három zászló a zónán kívül (egységet nem takar),
  óra-sáv a HUD-on (2 perccel a vége előtt kiemelve), jel a minimapen, építési
  tilalom (`MapData.forbidBuilding`, nem mentett). AI: `KingPlay`, `HillPlay`,
  `config/aiModes.ts` (`AI_KING`, `AI_HILL`); a király otthon marad, a látott
  portya elől a városháza felé húzódik, és ha az otthoni sereg kevés, legfeljebb 6
  falusi védi (a javító falusikat nem veszi el). `schemaVersion` 13 valódi
  v12-mentéssel. Szimulációk (Nehéz–Nehéz, 64×64, 12 mag): A domb ura mindig
  eldől 60 percen belül, medián 14,4 (Mezőség), 14,4 (Vadon), 14,1 perc
  (Erődítmény); Királygyilkos medián 19,7 (Mezőség), 19,4 (Erődítmény), 15,7 perc
  (Szigetek, 12-ből 10 a király, 2 hódítás), egyik sem 10 perc előtt (a király
  védelme előtt a nyitó portya 6–6,5 percnél megölte). A régi módok meccsei
  bitre azonosak (54 meccs hash-e), a körmérkőzés (`BALANCE=1`) mind a 16
  eredménye azonos az M18-cal. Mérve: textúra `distinct6` 173,6 MB (M18 kódján
  ugyanazzal a módszerrel 173,4), A domb ura +0 MB; Királygyilkos `distinct6`
  (Szigetek) csúcs 210,2 MB, `--trade`-del 249,6 MB ≤ 256 MB; `naval6 --ships
  --trade` 392,8 MB ≤ 400 MB (tengeres térképen Királygyilkos nincs: a mérés ott
  437,0 MB-ot adott, ezért döntött úgy a tulajdonos, hogy a mód kimarad);
  JS-bundle 0,78 MB gzip; a teljes tesztcsomag 4023 teszt. Böngésző-smoke (5196,
  fej nélküli Chrome): mindkét mód beállítása (tiltott és visszaálló választó),
  indítás, mentés és betöltés, győzelmi és vereség-kártya, egy Nehéz AI elleni
  meccsen a király a 7., a domb a 13,6. percben veszett el, konzolhiba nélkül.
  Ismert korlátok (nem javítva): A domb urát 1v1-ben jellemzően a nyitó harc
  dönti el kb. 14 percnél; 6 játékos mindenki-mindenki ellen a domb 10-ből 8-szor
  dől el 60 percen belül, a Királygyilkos kb. 6 perc alatt (öt AI portyázik az
  emberre). Minden feladatot független átnézés követett; javítva: az ideiglenes
  „kiesett városháza” tiltás helyett a városházák összedőlése (tulajdonosi
  döntés), az egységeket takaró zászlók, a nyitó portyával eldőlő
  Királygyilkos, a király-őrök és a javító falusik egymástól elvett falusijai,
  és a lovag-lapok textúra-többlete tengeres térképen.

### M20 — Kampány II. fejezet és rövid küldetések
Ág: `feat/M20-campaign-2` (a `main`-ből, az M18, a ködjavítás és az M19
merge-e után). Változat: kiadatlan (az 1.0.0 utáni MINOR kiadásba kerül). Az
indítást a tulajdonos 2026-11-23-án jóváhagyta; a scope Claude döntése, a
tulajdonos felülírhatja. Új célfajta, új térkép és új grafika nincs: a
küldetések az M14–M19 meglévő funkcióit (hajók, kereskedelem, egyedi épület,
csapatok, fegyverszünet, Királygyilkos, A domb ura) mutatják be.
- **II. fejezet** (Claude döntése): a kampánylánc a 3. küldetés után három
  újjal folytatódik (4–6.), ugyanúgy sorban feloldva, újrajátszhatóan:
  4. *Új partok* (`new_shores`) — spanyol, közepes Szigetvilág, 1 Közepes AI
     (francia). Célok: építs kikötőt; képezz 3 halászhajót; képezz 2 gályát;
     lépj a középkorba.
  5. *A Hanza útjai* (`hansa_roads`) — német, közepes Mezőség, 3 AI: 1
     szövetséges és 2 ellenséges Közepes, 20 perc fegyverszünet, 2. korból
     indulva. Célok: építs piacot; építsd fel a Hanza-kontort (a nép egyedi
     épülete); képezz 3 kereskedőkocsit; gyűjts 2000 aranyat (a `gathered`
     cél: bányászat és kereskedelem együtt).
  6. *A király feje* (`kings_head`) — francia, közepes Vadon, Királygyilkos,
     2 Nehéz AI (vegyes népek), 2. korból, többlet-nyersanyaggal. Cél: nyerd
     meg a meccset (királygyilkosság vagy hódítás).
- **Rövid küldetések** (Claude döntése): egy új, a lánctól független
  szakasz a kampánylistán; mindegyik mindig elérhető, nem zár és nem old fel
  semmit, a teljesítése pipát kap (mint az oktató mód). Rövidek (10–20 perc):
  - *A domb* (`hill_rush`) — orosz, kicsi Erődítmény, A domb ura, 1 Közepes
    AI, 2. korból. Cél: nyerd meg a meccset.
  - *Versenyfutás a Csodáért* (`wonder_race`) — finn, kicsi Mezőség, 1
    Közepes AI, 3. korból, többlet-nyersanyaggal (a Csoda árának kb.
    kétharmada), fegyverszünet nélkül, „Hódítás vagy Csoda” móddal. Cél: építs fel egy Csodát
    (az ellenfél Csodája a szokásos Csoda-győzelemmel nyerhet).
  - *Az utolsó bástya* (`last_stand`) — magyar, kicsi Erődítmény, 2 Nehéz AI,
    2. korból, többlet-nyersanyaggal. Cél: tarts ki 15 percig.
- **Kampánylista:** három szakaszcím („I. fejezet”, „II. fejezet”, „Rövid
  küldetések”); a láncküldetések számozása 1–6 folytatólagos, a rövid
  küldetések jelvényt kapnak. A „Nyerd meg a meccset” cél szövege a küldetés
  győzelmi módját nevezi meg (hódítás vagy Csoda / királygyilkosság vagy
  hódítás / a domb vagy hódítás).
- **Előrehaladás:** a `isorts.campaign.v1` új, opcionális mezője a teljesített
  rövid küldetések listája (a régi adat változatlanul olvasható, sérült adatnál
  alapállapot, mint eddig).
- **Mentés:** `schemaVersion` 14 (a küldetés-azonosító enum bővül),
  migrációval, valódi v13-mentéssel. A játéknapló a régi rekordokat
  változatlanul olvassa.
- **Tesztek:** minden új küldetés beállítása érvényes (`victoryAllowed`, a
  szövetségesek száma, a fegyverszünet), a rögzített mag játszható térképet ad
  (Szigetvilágon kikötőhely és hal); az előrehaladás (lánc 1–6, rövid
  küldetések, régi adat); a lista szakaszai és számozása; a győzelmi módhoz
  igazodó célszöveg; mentés oda-vissza új küldetéssel és v13 → v14 migráció;
  fej nélküli szimulációk AI vezérelte emberi hellyel: a 4. és az 5. küldetés
  céljai elérhetők, *Az utolsó bástya* 15 percét egy Nehéz AI kitartja, a
  *Versenyfutás* Csodája felépíthető (ha az AI nem épít, a teszt rendeli el).
- Nem része: új célfajta, szkriptelt események, szinkronhang, küldetés-
  szerkesztő, egyedi térkép, III. fejezet, küldetésenkénti nehézségválasztás,
  csapat-kampány a 5. küldetésen túl.
- Keret (10.): az M19 keretei (új textúra nincs; a Királygyilkos csak
  szárazföldi térképen, a Szigetvilág a 400 MB-os vízi kereten belül).
- **Állapot (2026-12-08):** kész. `src/campaign/missions.ts` (`CHAPTERS`,
  `SHORT_IDS`, `isShort`, `isChainMission`), az előrehaladás `shortDone` mezője,
  a lista szakaszai és jelvényei (`campaignSections`, `scenarioBadge`,
  `scenarioKicker`), a győzelmi módot megnevező és a nép egyedi épületét néven
  hívó célszöveg, `schemaVersion` 14 valódi v13-mentéssel. Claude döntései a
  mérések után: az *Új partok* gálya-célja 2 (a Közepes AI hajóhada egyszerre
  2–3 gályát tart, és harcban veszít belőlük; 4-gyel 40 perc alatt sem
  teljesült); a *Versenyfutás* többlete 1000/1200/800 (a Csoda árának kb.
  kétharmada), és fegyverszünet nélkül fut (a záró átnézés szerint 10 perc
  fegyverszünet alatt a Csoda kockázat nélkül felépíthető volt). Az
  eligazítások nem írnak be szabályszámot (perc, arany): ezeket a célsorok a
  konfigurációból mutatják. Szimulációk (AI vezérelte emberi hellyel): *Új
  partok* (Közepes) kikötő 7,7, 3 halászhajó 11,7, középkor 12,5, 2 gálya kb.
  20 percnél; *A Hanza útjai* (Közepes, szövetségessel) mind a négy cél 27,8
  percre; *Az utolsó bástya* 15 percét egy Nehéz AI kitartja; a *Versenyfutás*
  10. percében az ember áll, a Csodát a teszt helyezi el (a Közepes AI a
  seregre költ); *A király feje* és *A domb* indulása (király mindenkinek,
  domb a térképen). A Nehéz AI az emberi helyen *A király fejét* (két Nehéz
  ellen, 31. perc) és *A dombot* (a Közepes ellen) elveszíti: a
  megnyerhetőséget, mint a 3. küldetésnél, szimuláció nem ellenőrzi, a
  tesztjáték dönt. Mentés oda-vissza menet közben (*A Hanza útjai* teljesült
  céllal, szövetséggel és fegyverszünettel; *A király feje* királyokkal). A
  teljes tesztcsomag 4054 teszt. Böngésző-smoke (5196, fej nélküli Chrome):
  a kampánylista három szakasszal és jelvényekkel (teljesített I. fejezet után
  a 4. elérhető, az 5–6. zárolt, egy rövid küldetés pipával), az *Új partok*
  eligazítása, *A domb* indítása középkorban, dombbal és célpanellel,
  konzolhiba nélkül. A záró átnézés blokkoló hibát nem talált.

### M21 — Két új nép: lengyel és oszmán
Ág: `feat/M21-new-civs` (a `main`-ből, az M20 merge-e után). Változat:
kiadatlan (az 1.0.0 utáni MINOR kiadásba kerül). Az indítást a tulajdonos
2026-11-24-én jóváhagyta („Folytasd. Jóváhagyom.”, az M20 utáni „új népek”
lépésre); a népek kiválasztása és minden részlet Claude döntése, a tulajdonos
felülírhatja. Az 1.1 („8 nép”) és a 4.2 ennyiben módosul: **10 nép**. A
meccsenkénti legfeljebb 6 nép (1.1) nem változik.
- **Miért ez a kettő** (Claude döntése): mindkettő a játék korszakaiban
  (4.1) meghatározó európai hatalom, a magyar néppel közös történelemmel, és
  sziluettben új építészetet hoz (a lengyel attikás reneszánsz, az oszmán
  ólomkupolák és minaretek), amely egyik meglévő néphez sem hasonlít.
- **Lengyel (`polish`, Lengyel):**
  - címer: fehér sas vörös mezőben (fehér, vörös, arany; töltet `white_eagle`);
  - építészet: 1. kor `biskupin` (a biskupini cölöpös erődtelep: sorházak
    nádtetővel, deszkautcák, faláda-sánc kapuval; jel: hosszú, sorolt nádtetős
    házsorok — a finn tőzegtetőtől és az orosz meredek deszkatetőtől eltérő);
    2. kor `krakow_gothic` (krakkói téglagótika fehér kő díszítéssel, meredek
    tetők, a városháza a Mária-templom két egyenlőtlen tornyával, az egyik
    koronás sisakkal; jel: egyenlőtlen ikertorony, lépcsős oromzat nélkül — a
    német `backstein`-től eltérő); 3. kor `polish_attic` (lengyel reneszánsz:
    a tetőt eltakaró, oromdíszes attika-pártázat, színes, árkádos zamośći
    házak; jel: lapos hatású, csipkés attika-tetővonal);
  - Csoda: **Wawel** (dombi vár árkádos reneszánsz udvarral, a székesegyház
    aranykupolás kápolnájával és óratoronnyal);
  - falak: `box_rampart` (földdel töltött faláda-sánc) / `barbican_curtain`
    (téglafal a krakkói barbakán sok kis tornyocskás kerek tornyaival) /
    `zamosc_bastion` (csillagerőd-készlet téglából, földhányással);
  - egységek: vörös–fehér–arany; jelek: 1. kor kerek szláv pajzs és
    kúpos sisak, 2. kor kapaláncsisak (kettle hat) a lándzsáson és a
    számszeríjászon, 3. kor szárnyas huszár szárnyai (hátsó tárgy) és
    karabély-sisak;
  - egyedi egység: **Szárnyas huszár (`winged_hussar`)**, a `cavalry`-t
    váltja le (3. kor, istálló): rohamozó lovas — nagyobb támadás és
    sebesség, kisebb páncél, mint a spanyol konkvisztádoré;
  - népbónusz: falusiak +10 % sebesség (`villagerSpeed`, a talicskával
    szorzódik);
  - egyedi épület: **Wieliczkai sóbánya** (aknatorony lóvontatta
    járgánnyal, sóhordók): percenként aranyat termel (`mint`, mint a
    spanyol Pénzverde).
- **Oszmán (`ottoman`, Oszmán):**
  - címer: fehér félhold és csillag vörös mezőben (vörös, fehér, zöld;
    töltet `crescent`);
  - építészet: 1. kor `byzantine` (kis-ázsiai római–bizánci: tégla- és
    kősávos falak (opus mixtum), alacsony kupolák a csarnokokon, lapos
    cseréptetők; jel: sávos fal és lapos kupola); 2. kor `seljuk` (szeldzsuk:
    faragott kő, magas, díszes kapuzat (pistak), kúpos tetejű sírtornyok
    (kümbet), karavánszeráj-udvar; jel: kúpos kümbet-tetők és kiugró
    kapuzat); 3. kor `osmanli` (klasszikus oszmán: lépcsőzetes ólomkupolák,
    a városházán ceruza-minaret, a házak kiugró emeletes (cumba), széles
    ereszű, alacsony kontytetős favázas házak; jel: széles eresz, ólomkupola,
    minaret);
  - Csoda: **Szulejmán-mecset** (lépcsőzetes kupolák, négy ceruza-minaret,
    árkádos előudvar);
  - falak: `opus_mixtum` (a theodosiusi falak mintájára: sávos fal szögletes
    tornyokkal) / `rumeli` (a Rumelihisarı mintájára: kőfal nagy kerek
    tornyokkal, ólom kúpsüveggel) / `ottoman_bastion` (csillagerőd-készlet
    faragott kőből);
  - egységek: vörös–zöld–fehér; jelek: 1. kor ovális pajzs és
    taréjos sisak, 2. kor turbánnal tekert csúcsos sisak (lovag,
    lándzsás), 3. kor janicsár-börk (magas fehér nemezsüveg) a muskétáson;
  - egyedi egység: **Janicsár (`janissary`)**, a `crossbowman`-t váltja le
    (2. kor, lőtér): elit íjász — több életerő és támadás, a hosszúíjásznál
    rövidebb lőtáv, aranyba kerül (a nyíl-egység osztályába tartozik);
  - népbónusz: a laktanya, a lőtér és az istálló 10 %-kal gyorsabban képez
    (a tervezett 15 % a körmérkőzésen túl erősnek bizonyult, lásd Állapot)
    (`trainSpeed`, a Sorozással szorzódik);
  - egyedi épület: **Hamam** (kupolás fürdő üvegszemes kupolákkal): a
    közelében álló saját egységeket gyógyítja (`sauna`, mint a finn Szauna).
- **Új mechanika nincs:** minden hatás-fajta (`villagerSpeed`, `trainSpeed`,
  `mint`, `sauna`) és minden épület- és egységtípus a meglévő; a két új
  egyedi egység az M8 leváltási szabálya szerint működik (egy alap egység lapját
  váltja, újat nem ad: a népenkénti egységlapok száma nem nő). A kikötő, a kolostor, a piac és a
  hajótest a nép stílusának palettájából jön (meglévő közös festők); a király
  a nép lovag-lapját használja (M19).
- **Új nép felvétele:** az M5 ellenőrzőlistája szerint (1–6. pont), a népek
  saját mappáiban (`architecture/<nép>/`, `walls/<nép>/`, `units/<nép>/`),
  rögzítő tesztekkel; a régi népek rögzítései változatlanok. Az egyedi épület
  festője a nép architecture-mappájában (mint a `sauna.ts`).
- **Vegyes népsorsolás** (Claude döntése): a skirmish „Vegyes” sorsolása mind
  a 10 népből húz, így **ugyanaz a mag más AI-népeket adhat, mint az M20-ban**
  (a térkép változatlan). A kampány küldetései a régi 8 népes készletből
  húznak (`CLASSIC_CIVS`), így minden küldetés bitre ugyanaz marad. A betöltött
  mentés népei a mentésből jönnek, nem a sorsolásból.
- **UI:** a nép-választó 10 kártyája és az „Ellenfelek népe” 11 lehetősége
  elfér 1280×720-on és 1400×900-on (a Start gomb látszik); a főmenü
  jellemző-sora „10 nép”; a nép neve és egysoros leírása, az egyedi egység és
  az egyedi épület neve és leírása a `hu.ts`-ben.
- **Mentés:** `schemaVersion` 15, migrációval (a `CivId` és a `UnitType` enum
  bővül; a régi mentés változatlanul betöltődik), valódi v14-es mentéssel.
- **Egyensúly:** csak a két új nép számai (`balance.ts`) hangolhatók. Cél: a
  0.9.1-es szárazföldi körmérkőzés (most 10 néppel: Nehéz magonként és
  helyenként 9 ellenfél, 4 mag, népenként 72 meccs; Mesteri 2 mag, 36 meccs)
  sávjai minden népre (Nehéz 40–60 %, Mesteri 35–65 %, egy meccs tűréssel); a
  vízi körmérkőzésen (`BALANCE=water`) egy nép sem esik 25 % alá vagy 75 %
  fölé. Az egyenlő költségű párviadal (`unitDuel`) szabályai a két új egyedi
  egységre is. Ha egy régi nép az új ellenfelek miatt esik ki a sávból, azt
  jelentjük, a tulajdonos dönt.
- **Tesztek:** rajz-tesztek (minden épület, kor, Csoda-szakasz, egyedi épület,
  fal, egység megfesthető, a vásznon belül, nincs takart ablakfény,
  csapatszín látszik), az egységjel-szabály és a csapatszín-olvashatóság
  (M5), rögzítő tesztek, a nép-felület tesztje (`civSurface.test.ts`), a
  modifier-tesztek az új bónuszokra, az egyedi épületek hatása, mentés
  oda-vissza és v14 → v15 migráció, a kampány küldetéseinek civ-sorsolása
  változatlan, AI-szimuláció: mindkét új nép AI-ja képzi a saját egyedi
  egységét és felépíti az egyedi épületét, eljut a 3. korba.
- Nem része: új mechanika vagy hatás-fajta, népenként második egyedi egység
  vagy épület, új kampány-küldetés az új népekkel, saját hajó- vagy
  királygrafika, a régi népek számainak hangolása.
- Keret (10.): szárazföldön ≤ 256 MB, tengeres térképen ≤ 400 MB textúra a
  legrosszabb 6 népes esetben (a két új néppel újraszámolt `heavy6` és a
  Királygyilkos `--trade` mérés is, amely az M19-ben 249,6 MB volt); népenként
  legfeljebb ~1 s betöltési többlet; JS-bundle < 2 MB gzip. Ha egy mérés
  túllép, előbb a nép grafikáján csökkentünk (rajzolási részletek, nem
  felbontás), és jelentjük.
- **Állapot (2026-12-12):** kész. Lengyel és oszmán nép (`available: true`)
  saját építészettel (`biskupin`, `krakow_gothic`, `polish_attic`; `byzantine`,
  `seljuk`, `osmanli`; közös készletek: `kits/leadDome.ts`, `kits/minaret.ts`),
  Csodával (Wawel, Szulejmán-mecset), falakkal, egységviselettel, egyedi
  egységgel (szárnyas huszár, janicsár) és egyedi épülettel (sóbánya, hamam);
  `schemaVersion` 15 valódi v14-mentéssel; a skirmish „Vegyes” sorsolása 10
  népből húz, a kampány a `CLASSIC_CIVS`-ből (a 10 küldetés sorsolása és a régi
  népek meccsei bitre azonosak, a záró átnézés ellenőrizte). Hangolás (Claude
  döntése a mérés után): janicsár életerő 45 → 42, szúróvédelem 1 → 0, ár
  30 étel / 45 arany → 30 / 50; az oszmán képzési bónusz 15 → **10 %** (15 %-kal
  az oszmán Nehéz szinten 47/72 volt); a szárnyas huszár és a lengyel bónusz
  változatlan. Párviadal (22/22): janicsár–számszeríjász +251, a kardforgatótól
  (−360) és a felderítőtől (−491) kikap; szárnyas huszár–könnyűlovas −28.
  Körmérkőzés (10 nép):

  | Nép | Nehéz /72 | Mesteri /36 | Beltenger /36 |
  |---|---|---|---|
  | magyar | 42 | 13,5 | 22 |
  | angol | 34 | 17,5 | 23 |
  | német | 32,5 | 20,5 | 18,5 |
  | francia | 33 | 20,5 | 17 |
  | spanyol | 34 | 20 | 17 |
  | olasz | 39 | 16,5 | 13,5 |
  | orosz | 40,5 | 18 | 20 |
  | finn | 34 | 20,5 | 17 |
  | lengyel | 37,5 | 17 | 10 (28 %) |
  | oszmán | 33,5 | 16 | 22 |

  Mind sávon belül (Nehéz 27,8–44,2, Mesteri 11,6–24,4, vízen 25–75 %);
  szélhez közel: a magyar Nehéz 42 és a lengyel vízi 28 %. Döntetlen 6 / 9 / 5;
  futásidő kb. 15, 10 és 21 perc. Szimuláció (`newCivs.sim.test.ts`): a lengyel
  AI (2. mag) 19,3 percnél 3. kor, 21,6 percnél sóbánya, 23,2 percnél első
  szárnyas huszár; az oszmán (5. mag) 12,2 percnél első janicsár, 18,7 percnél
  3. kor, 21,7 percnél hamam. A keverék-érzékeny szimulációk (Mesteri, Nehéz
  korverseny) a `classicCivs` segéddel a régi népeken futnak. Mérve (1280×720,
  swiftshader): `distinct6` 164,8–166,8 MB; Királygyilkos `distinct6 --trade`
  (Szigetek) a legnehezebb népsorral (magyar, angol, lengyel, francia, orosz,
  német) **258,0 MB** a 0,65-ös nagyításon, **2 MB-tal a 256 MB-os keret
  fölött**; ugyanez csak régi népekkel (a lengyel helyett spanyol) 255,5 MB, a
  népek grafikája a kettőben 220,7, illetve 220,2 MB — a túllépés a terep-
  gyorsítótár 0,65-ös ingadozása egy már az M21 előtt is a keret szélén álló
  esetben (az M19 egy könnyebb népsort mért: 249,6 MB). **Tulajdonosi döntés
  (2026-11-26): elfogadva**, ismert szélső esetként, a keret nem változik.
  `naval6 --ships --trade` 396,5 MB ≤ 400 MB (M19: 392,8); JS-bundle 0,82 MB gzip
  (M19: 0,78). Betöltés (kicsi Mezőség, magyar ember és egy AI, friss fej nélküli
  Chrome GPU-val, 3 futás mediánja): magyar AI-val 0,72 s, finn 0,97, lengyel
  0,95, oszmán 0,95 s — egy új nép +0,22–0,23 s, mint a régieké. Böngésző-smoke
  (5196, fej nélküli Chrome): a beállítóképernyő 10 népkártyája 1280×720-on és
  1400×900-on; lengyelként ház, 3. kor, szárnyas huszár az istállóban (könnyűlovas
  nem), sóbánya (29 arany/perc); oszmánként janicsár a lőtéren (számszeríjász
  nem), hamam gyógyít; egy régi mentés importja betölt; `smoke:input` 5/5;
  konzolhiba nélkül. Ismert grafikai gyengeségek: a lengyel és az oszmán 3. kori
  bástya főleg anyagában tér el a közös csillagerődtől, az oszmán 1–2. kori
  műhelyek átszínezett körvonalak, a Rumeli-tornyok a „kerek torony + kúp”
  családba tartoznak (ezüstös kúppal). A záró átnézés (Ready with fixes, 5 apró
  megjegyzés) javításai a `947f0ba`-ban; a Királygyilkos-szimuláció pontos
  egyezésre váró ellenőrzésének törékenysége M21 utánra maradt.

### M22 — Grafikai csiszolás: az új népek saját műhelyei és bástyái
Ág: `feat/M22-art-polish` (az M21 ágára épül, amíg a PR #24 nincs merge-elve).
Változat: kiadatlan. A tulajdonos 2026-11-26-án „Folytasd.”-dal a következő
lépést kérte; a scope Claude döntése (az M21 záró átnézésének ismert grafikai
gyengeségei, a grafikai minőség az első), a tulajdonos felülírhatja. Csak
grafika: játékmenet, számok, mentés és AI nem változik.
- **Saját műhelyek** (Claude döntése): az M21 a lengyel és az oszmán népnek
  koronként csak néhány saját festőt adott, a többi épületet a közös római,
  középkori vagy barokk festő rajzolja (az oszmán 1. kori lőtér és
  kovácsműhely így olasz–spanyolos cseréptetős doboz). A katonai és műhely-
  épületek (laktanya, lőtér, istálló, kovácsműhely) mindkét nép minden korában
  saját festőt kapnak, a nép kor-stílusának jeleivel:

  | Kor-stílus | Új festő |
  |---|---|
  | `byzantine` (oszmán 1.) | lőtér, kovácsműhely (sávos fal, alacsony kupola, árkád) |
  | `seljuk` (oszmán 2.) | lőtér, kovácsműhely (faragott kő, kiugró kapuzat, kümbet-kúp) |
  | `osmanli` (oszmán 3.) | lőtér, istálló, kovácsműhely (széles eresz, ólomkupola) |
  | `biskupin` (lengyel 1.) | laktanya, lőtér, istálló, kovácsműhely (cölöpös faház, nádtető, deszkautca) |
  | `krakow_gothic` (lengyel 2.) | kovácsműhely (téglagótika fehér kő díszítéssel) |
  | `polish_attic` (lengyel 3.) | laktanya, lőtér, istálló, kovácsműhely (attika-pártázat, árkád) |

  A méret (mezőszám) és a `maxHeight` keret a lecserélt festőé, így a
  textúra-memória nem nő számottevően.
- **Saját 3. kori bástya** (Claude döntése): a `zamosc_bastion` és az
  `ottoman_bastion` ma főleg anyagában tér el a közös csillagerődtől. A lengyel
  bástya fehér kő attika-pártázatot és oromdíszes kaput kap, az oszmán
  ólomkupolás saroktornyokat (köşk) és félhold-csúcsdíszt; a `rumeli` tornyai
  gyilokjárós (machikulás) koszorút és magasabb ólomsüveget, hogy ne a „kerek
  torony + kúp” család legyenek. A csillagerőd-készlet (`walls/kits/starFort.ts`)
  csak opcionális, alapból kikapcsolt kapcsolót kaphat.
- **Tesztek:** minden új festő megfesthető, a vásznon belül marad, nincs takart
  ablakfénye, a csapatszín látszik (a népek meglévő rajz-tesztjei); a lengyel és
  az oszmán rögzítő hash-ek az új grafikára frissülnek; **minden más nép
  rögzítése változatlan** (köztük a közös római, középkori, barokk és
  csillagerőd-festőé).
- Nem része: új épület- vagy egységtípus, egységviselet, a régi népek grafikája,
  a lakó- és gazdasági épületek (ház, farm, fa- és bányatábor, piac, kikötő,
  kolostor, öntöde), a Csodák.
- Keret (10.): az M21 keretei; a `distinct6` és a Királygyilkos `--trade`
  legnehezebb esete (M21: 258,0 MB, elfogadott szélső eset) legfeljebb 1 MB-tal
  nőhet.
- **Állapot (2026-12-14):** kész. 16 új festő: `ottoman/ottomanWorkshops.ts`
  (bizánci, szeldzsuk és oszmán lőtér és kovácsműhely, oszmán istálló),
  `polish/biskupinMil.ts`, `polish/zamoscMil.ts` és a krakkói kovácsműhely
  (`krakowMil.ts`); közös, népazonosító nélküli kellékek
  (`architecture/kits/workshopProps.ts`: üllő, íjtartó); saját 3. kori bástya
  (`zamoscBastion.ts`: fehér kő attika-pártázat vakárkádokkal és oromdíszes
  őrházzal; `ottomanBastion.ts`: sávos faragott kő, ólomkupolás köşk
  félholddal), gyilokjárós Rumeli-tornyok; a csillagerőd-készlet egy alapból
  kikapcsolt `scarpFace` kapcsolót kapott. Minden új festő mérete és
  `maxHeight`-je a lecseréltével egyezik, ezt a népek rajz-tesztje őrzi. Csak
  a kicserélt lengyel és oszmán helyek rögzítései változtak; minden más nép
  rögzítése bitre azonos. Mérve (1280×720, swiftshader, ugyanabban a
  munkamenetben): Királygyilkos `distinct6 --trade` a legnehezebb népsorral a
  nem terep-textúrák 220,6 MB (M21: 220,7), a csúcs 248,0 MB (M21 ugyanígy
  248,2; a korábbi 258,0 a 0,65-ös terep-ingadozás); a teljes tesztcsomag
  4560 teszt. Böngésző (5196, fej nélküli Chrome): oszmán és lengyel meccs
  indul, mind a 30 érintett épület–kor–nép festés konzolhiba nélkül. Minden
  feladatot független átnézés követett; javítva: a 3. kori oszmán istálló és
  lőtér sziluettje (a kupolák a tetővonal fölé kerültek), minaretnek látszó
  kovácskémény, a két nép közös kellékei a `kits/`-be, a gyenge biskupini
  kovácsműhely, a kupolába olvadó oszmán bástyazászló. Ismert korlát: az 1.
  kori oszmán műhelyeknél a lapos kupolák miatt a szín viszi a jelleg nagyobb
  részét.

### M23 — Nyitott kérdések lezárása: módnév, táblázat, portyacél, A domb
Ág: `feat/M23-known-limits` (az M22 ágára épül, amíg a PR #24 és #25 nincs
merge-elve). Változat: kiadatlan. A tulajdonos 2026-11-28-án „Folytasd.”-dal a
következő lépést kérte; az M19–M20 óta nyitott, kis kérdéseket Claude saját
döntéssel zárja le, a tulajdonos bármelyiket felülírhatja. Új funkció, új
grafika és mentési változás nincs (`schemaVersion` 15 marad).
- **„Mind” győzelmi mód neve** (Claude döntése): a beállításban a felirat
  „Hódítás, Csoda vagy idő” lesz, mert a hat mód mellett a „Mind” úgy
  olvasható, mintha a Királygyilkost és A domb urát is tartalmazná. Csak a
  `hu.ts` szövege változik; a `VictoryMode` értéke (`all`) és a mentések
  nem.
- **Játék vége táblázat** (hiba): csapatmeccsen a szövetséges sorában a
  „Szövetséges” jelvény mellett a népnév levágódik („Spanyol” helyett egy fél
  „S”). Javítás után a népnév és a jelvény is teljesen olvasható, 6 játékossal
  és a leghosszabb népnévvel is, 1280×720-as nézetben.
- **Portyacél mindenki-mindenki ellen** (Claude döntése): Királygyilkosban és
  A domb urában, szövetségesek nélkül, legalább 2 AI-val minden AI a hozzá
  legközelebbi, még talpon lévő ellenfelét támadja (az embert vagy egy másik
  AI-t; a távolság és a holtverseny szabálya a csapatmeccsé, M16), nem mindig
  az embert. Oka: 6 játékossal öt AI portyázott az emberre, és a Királygyilkos
  kb. 6 perc alatt eldőlt. A hullám ilyenkor, mint csapatmeccsen, bármely
  útjába eső ellenséges egységgel megküzd. A Hódítás, a Csoda, az idő és a
  csapatmeccsek célválasztása bitre változatlan; 1 AI-val a legközelebbi
  ellenfél úgyis az ember, így a meccs ugyanaz. A kampány küldetései (köztük
  *A király feje*, két Nehéz AI) a régi szabállyal futnak, mert azzal mértük
  őket (Claude döntése a záró átnézés után).
- **„Vitatott” domb** (Claude döntése): a HUD óra-sávja továbbra is kiírja,
  ha a domb vitatott (ez a játékosnak hasznos: ezért áll minden óra). A minimap
  dombjele ugyanabban a frissítésben vált vitatottra, mint a HUD (az M19 egyik
  képén késni látszott); ezt teszt őrzi.
- ***A domb* nehézsége** (Claude döntése): a rövid küldetésnek egy tapasztalt
  játékos számára megnyerhetőnek kell lennie. Mérés: Nehéz AI az emberi helyen
  a küldetés rögzített beállításával, több AI-maggal; ha a felénél kevesebbszer
  nyer, az emberi hely kezdő többlete (`start.bonus`) nő, amíg legalább a
  felében nyer. Az ellenfél (1 Közepes AI) és a térkép nem változik.
- **Teszt-törékenység:** a `src/ai/regicide.headless.test.ts` két futásának
  pontos egyezése csak a rögzített népsorsolás miatt teljesül (más sorsolással
  1 arany eltérés). A teszt ugyanazt ellenőrzi, de bejárási sorrendtől
  függetlenül.
- **Tesztek:** a módfelirat; a játék vége sor elrendezése (a népnév nem
  csonkul); a célválasztás (Királygyilkos és A domb ura mindenki-mindenki
  ellen: legközelebbi talpon lévő ellenfél, a kiesett kihagyva; a régi módok és
  a csapatmeccs változatlan); szimuláció: 6 játékos Királygyilkosban az AI-k
  egymást is támadják, és az emberi hely királya tovább él, mint a változás
  előtt; a minimap és a HUD vitatott-állapota egy lépésben; *A domb* mérése; a
  régi módok meccsei és a körmérkőzés bitre azonosak.
- Nem része: új győzelmi mód, a domb szabályainak változása, a Közepes vagy a
  Nehéz AI általános erősítése, a „Mind” értékének átnevezése a mentésben.
- Keret (10.): az M22 keretei változatlanok (új textúra nincs).
- **Állapot (2026-12-15):** kész. A „Mind” felirata „Hódítás, Csoda vagy idő”
  (`hu.ts`). Játék vége táblázat: a „Szövetséges” jelvény a népnév alá törik, és
  alacsony ablakban a kártya görgethető (`screens.css`); böngészőben (fej nélküli
  Chrome, 1280×720-as ablak) 6 játékossal, két szövetségessel egyik népnév sem
  csonkul, és a gomb görgetéssel elérhető. Portyacél: `freeForAllMode` és
  `freeForAllTargets` (`src/ai/targetPlayer.ts`), a `chooseEnemyPlayer` így
  mindenki-mindenki ellen a legközelebbi talpon lévő ellenfelet adja, a hullám
  az `AIContext.freeForAll` jelzéssel minden útjába eső ellenséggel megküzd; az
  élő játék (`SystemRunner`, `MatchStart`) és a fej nélküli meccs ugyanígy dönt.
  Szimuláció (`ffaTargets.sim.test.ts`, 64×64 Mezőség, 6 Nehéz játékos, 7. mag,
  20 perc, kb. 35 s): a régi szabállyal az emberi hely királya 5,5 percnél
  elesik, az újjal életben marad; az AI-k egymásra adott támadó parancsai
  534-ről 12 895 másodpercre nőnek. A régi módok, a csapatmeccsek, az 1 AI-s
  meccsek és a kampány szimulációi változatlanok. Vitatott domb: a HUD és a
  minimap ugyanabból a tárolt állapotból rajzol, a váltást egy lépésben teszt
  őrzi (`HudSync.test.ts`). *A domb*: a Nehéz AI az emberi helyen 16 AI-magból
  9-szer nyer (mind a dombbal, 20,8–29,0 perc), így a kezdő többlet marad; a
  `hillRush.sim.test.ts` hat győztes magot rögzít (kb. 23 s). A
  `regicide.headless.test.ts` sorrendtől független összevetése a 10 népes
  sorsolással is átmegy (a régi népsoron a pontos egyezés megmaradt jelzőnek).
  A teljes tesztcsomag 4574 teszt. Böngésző (5196, fej nélküli Chrome): egy 6
  játékos, 128×128-as Mezőség Királygyilkos (Nehéz, 7. mag, tétlen ember) a
  8–9,5. percben: az AI-k egymásra adott támadó parancsai 4–10 egység, az
  emberre 0, mind a hat király él, konzolhiba nélkül. A záró átnézés (Ready with fixes) két fontos
  megállapítása javítva: a hullám mindenki-mindenki ellen nem harcolt a harmadik
  játékos seregével, és *A király feje* küldetés is az új szabályt kapta volna.
  Nyitva hagyva (apróság): a hullám a már kiesett játékos megkezdett épületét
  még lebontja.

### M24 — Kampány III. fejezet: lengyel és oszmán
Ág: `feat/M24-campaign-3` (az M23 ágára épül, amíg a PR #24–#26 nincs
merge-elve). Változat: kiadatlan. A tulajdonos 2026-11-28-án „Csinálj meg egy
új Task-ot”-tal a következő lépést kérte; a scope Claude döntése, a tulajdonos
felülírhatja. Az M20 „Nem része: III. fejezet” és az M21 „Nem része: új
kampány-küldetés az új népekkel” pontja ennyiben módosul. Új célfajta, új
térkép, új grafika és új mechanika nincs: a küldetések az M21 két új népét
(lengyel, oszmán) és meglévő funkciókat mutatnak be.
- **III. fejezet** (Claude döntése): a kampánylánc a 6. küldetés után három
  újjal folytatódik (7–9.), ugyanúgy sorban feloldva, újrajátszhatóan:
  7. *A sóbánya* (`salt_mine`) — lengyel, közepes Mezőség, 1 Közepes AI
     (oszmán), 1. korból. Célok: lépj a középkorba; építsd fel a Wieliczkai
     sóbányát (a nép egyedi épülete); gyűjts 1500 aranyat (a `gathered` cél:
     a bányászat és a sóbánya termelése együtt).
  8. *A janicsárok* (`janissaries`) — oszmán, közepes Erődítmény, 2 Közepes AI
     (vegyes népek), 2. korból, többlet-nyersanyaggal. Célok: építsd fel a
     Hamamot; képezz 6 janicsárt; lépj a felvilágosodás korába.
  9. *A szárnyas huszárok* (`winged_hussars`) — lengyel, közepes Vadon, 2 Nehéz
     AI (oszmán), a felvilágosodásból indulva, többlet-nyersanyaggal. Célok:
     tarts ki 20 percig (a városháza álljon); képezz 8 szárnyas huszárt.
- **Népek:** a küldetés emberi és fix AI-népe lehet új nép; a „vegyes”
  sorsolás a kampányban továbbra is a régi 8 népből húz (`CLASSIC_CIVS`, M21),
  így az 1–6. küldetés és a rövid küldetések bitre változatlanok.
- **Kampánylista:** új szakaszcím („III. fejezet”); a láncküldetések számozása
  1–9 folytatólagos. A lista 1280×720-on görgethető, ha nem fér ki; a
  „Vissza” gomb elérhető marad.
- **Előrehaladás:** az `isorts.campaign.v1` teljesített listája az új
  azonosítókkal bővül; a régi adat változatlanul olvasható (a 6. küldetést
  teljesítő játékosnak a 7. elérhető lesz).
- **Mentés:** `schemaVersion` 16 (a küldetés-azonosító enum bővül),
  migrációval, valódi v15-mentéssel. A játéknapló a régi rekordokat
  változatlanul olvassa.
- **Tesztek:** minden új küldetés beállítása érvényes (`victoryAllowed`, a
  szövetségesek száma), a rögzített mag játszható térképet ad; az
  előrehaladás (lánc 1–9, régi adat); a lista szakaszai és számozása; a
  célszövegek (az egyedi épület a nép saját nevén); mentés oda-vissza új
  küldetéssel és v15 → v16 migráció; fej nélküli szimulációk AI vezérelte
  emberi hellyel: a 7. küldetés céljai egy Közepes AI-val elérhetők; a 8.
  küldetésben egy Közepes AI 40 percig talpon marad és eléri a 3. kort, a 9.
  küldetés 20 percét egy Nehéz AI kitartja; a kezdő készlet fedezi a Hamam és
  6 janicsár, illetve 8 szárnyas huszár árát (Claude döntése a mérés után: az
  AI az emberi helyen az első percben a teljes többletet a saját seregére
  költi, és a két ellenfél portyái elviszik a falusijait, így a Hamamig és 8
  egyszerre élő huszárig nem jut el; a célokat egy ember a kezdő készletből is
  teljesítheti, ezt a teszt őrzi); az 1–6. küldetés és a rövid küldetések
  beállítása változatlan.
- Nem része: új célfajta, szkriptelt események, szinkronhang, egyedi térkép,
  új grafika, küldetésenkénti nehézségválasztás, a régi küldetések változása,
  IV. fejezet.
- Keret (10.): az M23 keretei (új textúra nincs; mindhárom térkép
  szárazföldi, a 256 MB-os keret köt).
- **Állapot (2026-12-16):** kész. `src/campaign/missions.ts` (a `MISSION_IDS`
  és a `CHAPTERS` harmadik fejezete; magok 7117, 8118, 9119), a szövegek a
  `hu.ts`-ben (a „teljesítetted a kampányt” zárószöveg a 6. küldetésről a 9.-re
  került), `schemaVersion` 16 valódi v15-mentéssel. Claude döntése a mérés
  után: *A janicsárok* többlete 400/600/800 (a 300/400/400-as első változatból
  a Hamam és 6 janicsár ára nem futotta). Szimulációk (AI vezérelte emberi
  hellyel): *A sóbánya* (Közepes) középkor 12,3, 1500 arany 19,3, sóbánya 28,1
  percnél; *A janicsárok* (Közepes) 3. kor 18,4 percnél, 40 percig talpon;
  *A szárnyas huszárok* 20 percét egy Nehéz AI kitartja; a kezdő készlet a
  képző épülettel és a házakkal együtt fedezi a Hamamot és 6 janicsárt,
  illetve 8 huszárt; menet közbeni mentés és visszatöltés mindhárom
  küldetéssel. Böngésző (5196, fej nélküli Chrome, 1280×720-as ablak): a
  kampánylista négy szakasszal (a 6. teljesítése után a 7. elérhető, a 8–9.
  zárolt), a 7. küldetés eligazítása és indítása lengyel néppel, célpanellel,
  konzolhiba nélkül. Közben talált hiba, javítva: a lista alacsony ablakban
  nem görgetett, a kártya alja (a 4. küldetéstől lefelé és a „Vissza” gomb)
  levágódott; a `.campaign-body` rugalmas oszlop lett, így a lista és az
  eligazítás a kártyán belül görget. A független záró átnézés (Ready with
  fixes) három apró tesztrését (mentés oda-vissza, a képző épület és a házak
  ára, a Hamam- és janicsár-cél egységtesztje) pótoltuk. A teljes tesztcsomag
  4597 teszt.

### M25 — Kezelhetőség II: kontrollcsoportok, gyülekezőpont, tétlen falusi
Ág: `feat/M25-controls` (az M24 ágára épül, amíg a PR #24–#27 nincs
merge-elve). Változat: kiadatlan. A tulajdonos 2026-11-30-án „Folytasd.”-dal a
következő lépést kérte; a scope Claude döntése (a játékból hiányzó, minden
RTS-ben megszokott irányítási alapok), a tulajdonos felülírhatja. Az AI nem
használja őket, így az AI-meccsek, a szimulációk és a körmérkőzés bitre
változatlanok.
- **Kontrollcsoportok** (Claude döntése): `Ctrl`+`1`…`9` a kijelölt saját
  egységeket és épületeket az adott csoportba menti (felülírja), `Shift`+szám
  hozzáadja, a szám előhívja (a kijelölés lecserélődik), és ha ugyanazt a
  számot `CONTROL_GROUPS.doubleTapMs` időn belül kétszer nyomod, a kamera a
  csoportra ugrik. A csoport méretének nincs korlátja (a kijelölésnek sincs).
  A meghalt, áttérített, hajóba szállt (rakomány) vagy lebontott tag kiesik;
  az üres csoport előhívása nem csinál semmit. A számok nem átállíthatók; ha a
  játékos egy számot egy parancshoz kötött, az a parancsé marad (a csoport azt a
  számot nem kapja). A csoportok UI-állapotok: a mentés nem tárolja őket, és
  betöltéskor üresek (Claude döntése: a mentési séma ettől nem változna, a
  játékállapotot nem érintik). Csak a fő billentyűsor számai (`Digit1`…`Digit9`);
  a Mac `Cmd`+szám a böngészőé marad (ha a macOS „Váltás N. asztalra”
  gyorsbillentyűje be van kapcsolva, a `Ctrl`+szám a rendszeré lehet: a
  tesztjáték dönt).
- **Gyülekezőpont** (Claude döntése): a kijelölt saját, kész, egységet képző
  épület (amelynek képzési sora van: városháza, laktanya, lőtér, istálló,
  kolostor, öntöde, kikötő, piac) jobb klikkje (vagy parancs-gesztusa) a
  térképen gyülekezőpontot tesz. Az itt képzett új egység a képzés után a
  pontra megy; ha a pont egy nyersanyag-lelőhelyen van, és az egység gyűjtheti
  (falusi: fa, arany, bogyó, farm; halászhajó: hal), gyűjteni kezd. Az épületre
  magára kattintva a pont törlődik. A pont csak a kijelölt épületnél látszik
  (zászló a csapatszínben); ha a pont járhatatlan vagy az egység rétegén
  elérhetetlen, az egység a legközelebbi elérhető mezőig megy (a meglévő
  útkeresés szabálya). A kereskedőkocsi és -hajó a pontra csak elmegy, útvonalat
  nem kap. Hang: a meglévő parancs-visszajelzés. Új mentett komponens:
  `rallyPoint` (`schemaVersion` 17, migrációval, valódi v16-mentéssel).
- **Tétlen falusi** (Claude döntése): új, átállítható parancs-billentyű
  („Tétlen falusi”, alapból `.`): minden lenyomás a következő tétlen saját
  falusit jelöli ki (a Falusiak panel „tétlen” meghatározásával, körben,
  azonosító szerint) és a kamerát rá igazítja; ha nincs, magyar értesítés. A
  régi beállítás-blobok az új billentyűt az alapértelmezéssel kapják (a meglévő
  hiányzó-kulcs szabály).
- **UI:** a beállítások Irányítás lapja az új billentyűt mutatja, a fix
  billentyűk sora a számokat („1–9: csoportok”); az oktató mód és a célpanel
  változatlan. Minden szöveg a `hu.ts`-ben, a számok (`CONTROL_GROUPS`) a
  `constants.ts`-ben.
- **Tesztek:** csoport mentése, hozzáadás, előhívás, dupla nyomás (kamera),
  kieső tagok, a parancshoz kötött szám kihagyása, gépelés és modális kártya
  alatt nincs hatás; gyülekezőpont: beállítás, törlés, csak saját kész képző
  épület, az új egység odamegy, falusi és halászhajó gyűjt, kereskedő csak megy,
  mentés oda-vissza és v16 → v17 migráció; tétlen falusi: körbejárás, kamera,
  nincs tétlen; beállítás-blob az új billentyű nélkül; a szimulációk változatlanok.
- Nem része: parancssor (Shift-es útpontok), támadó mozgás (attack-move),
  őrjárat, formáció (1.2), csoportok mentése, kijelölés típus szerinti szűrése,
  az AI gyülekezőpontja.
- Keret (10.): az M24 keretei (új textúra nincs; a zászló egy kis rajzolt jel).
- **Állapot (2026-12-18):** kész. Gyülekezőpont: `src/game/rally.ts`
  (`setRallyPoints`, `sendToRally`, `onTrainerFootprint`), a `TrainingSystem`
  az új egységet a pontra küldi (gyűjtés a `canWorkNode` szabályával), a
  zászló a `SelectionSystem` egy rajzolt jele (`RALLY_FLAG` a `visual.ts`-ben),
  a kurzor a kijelölt képző épület fölött nem mozgás; `schemaVersion` 17
  valódi v16-mentéssel. Kontrollcsoportok: `src/scenes/game/ControlGroups.ts`
  (`CONTROL_GROUPS`: 9 csoport, 400 ms dupla nyomás; a világból kikerült tag
  végleg kiesik, így a kirakodott egység sem tér vissza magától). Tétlen
  falusi: `src/scenes/game/idleVillager.ts` (a `villagerActivity` tétlen
  listája). Claude döntései a záró átnézés után: több kijelölt képző épületnél
  az egyik épületre kattintás mindegyik pontját törli (nem a szomszédjába
  rakja); a dupla nyomás csak akkor viszi a kamerát, ha közben a kijelölés nem
  változott. Az AI-kód érintetlen, a szimulációk változatlanul zöldek. A
  teljes tesztcsomag 4629 teszt. Böngésző (5196, fej nélküli Chrome,
  1280×720): az oktató küldetésben a városháza jobb klikkel gyülekezőpontot
  kap, a képzett falusi odamegy; a `Ctrl`+`1` négy falusit ment, az `1`
  előhívja, a dupla `1` a kamerát rájuk viszi; a `.` egy tétlen falusit jelöl
  ki; konzolhiba nélkül.

### M26 — Kezelhetőség III: önvédelem, támadó mozgás, útpontok, megállás
Ág: `feat/M26-orders` (az M25 ágára épül, amíg a PR #24–#28 nincs
merge-elve). Változat: kiadatlan. A tulajdonos 2026-12-01-én „Folytasd.”-dal a
következő lépést kérte; a scope Claude döntése (az M25 „Nem része” pontjából a
parancssor és a támadó mozgás, és egy közben talált hiány), a tulajdonos
felülírhatja. Az AI nem használja őket, és az önvédelem csak az élő meccs emberi
játékosára hat, így az AI-meccsek, a szimulációk és a körmérkőzés bitre
változatlanok. Az M25 „Nem része: parancssor (Shift-es útpontok), támadó
mozgás” pontja ennyiben módosul.
- **Önvédelem (hiány):** ma az ember tétlen katonája nem harcol: ha ellenség
  lép mellé vagy megtámadja, áll, amíg a játékos parancsot nem ad (csak a
  tornyok lőnek maguktól). Claude döntése: az ember tétlen, harcoló egysége
  (van támadása; falusi, király, kereskedő és szállítóhajó nem) `AUTO_ENGAGE.scanMs`
  időnként keres egy ellenséges **egységet** `max(lőtáv, AUTO_ENGAGE.radius)`
  mezőn belül, amelyet az ember lát és az egység megtámadhat (szövetséges,
  fegyverszünet alatti és haldokló nem), és a legközelebbit megtámadja.
  Épületre magától nem indul (az ostrom a játékos döntése). Tétlen: nincs
  parancsa (támadás, mozgás, út, gyűjtés, építés, javítás, beszállás, térítés,
  kereskedelem, útpont, támadó mozgás). Póráz: ha az üldözés közben
  `AUTO_ENGAGE.leash` mezőnél messzebb kerül onnan, ahol a harcot kezdte,
  abbahagyja és visszamegy (`AUTO_ENGAGE.leashCooldownMs` ideig nem keres
  újra). A célpont halála után ott marad, ahol van. A játékos saját támadó
  parancsának nincs póráza.
- **Támadó mozgás** (Claude döntése): új, átállítható parancs-billentyű
  („Támadó mozgás”, alapból `Q`): lenyomása után a következő kijelölő
  kattintás a térképen a kijelölt saját harcoló egységeket a mezőre küldi
  úgy, hogy útközben az önvédelem szabályával harcolnak: előbb ellenséges
  egységet, ha nincs, ellenséges épületet (falat nem, hogy egy fal ne
  akassza meg a menetet) keresnek; a harc után (vagy a pórázzal) folytatják az
  utat. A billentyű után a kurzor kard; a parancs-kattintás vagy az Esc
  visszavonja, és ha nincs kijelölt harcoló egység, nem élesedik. Megérkezés
  után az egység tétlen (az önvédelem él).
- **Útpontok** (Claude döntése): `Shift` + parancs (jobb klikk vagy a
  gesztus) egy üres mezőre (ahol a sima parancs mozgás volna) a mozgó egység
  útja végére újabb pontot fűz (legfeljebb `WAYPOINTS.max`); az egység sorban
  végigjárja őket. Álló egységnél az első pont sima mozgás. Bármely más
  parancs (Shift nélkül, vagy célpontra: ellenség, nyersanyag, épület) a sort
  törli, és úgy működik, mint eddig. A kijelölt saját egységek pontjai kis
  jelekkel látszanak a csapatszínben.
- **Megállás** (Claude döntése): új, átállítható parancs-billentyű
  („Megállás”, alapból `X`): a kijelölt saját egységek minden parancsa
  (útpontok, támadó mozgás is) törlődik, és megállnak a mezőjükön.
- **Mentés:** `schemaVersion` 18, migrációval, valódi v17-mentéssel; új
  mentett komponensek: `attackMove` (cél mező), `waypoints` (mezők sora),
  `engage` (a harc kezdőpontja, a pórázhoz). A billentyű élesítése és a
  póráz utáni szünet UI-, illetve rövid életű állapot, nem mentjük.
- **UI:** a beállítások Irányítás lapja a két új billentyűt mutatja, a fix
  billentyűk sora a Shift-es útpontot; a régi beállítás-blobok az új
  billentyűket az alapértelmezéssel kapják. Minden szöveg a `hu.ts`-ben, a
  számok (`AUTO_ENGAGE`, `WAYPOINTS`) a `constants.ts`-ben.
- **Tesztek:** önvédelem (tétlen katona megtámadja a közeli látott ellenséges
  egységet; falusi, épület, ködben lévő, szövetséges, fegyverszünet alatti
  nem; parancs alatt nem; póráz és visszatérés; csak a megadott játékosra hat);
  támadó mozgás (út, harc útközben, folytatás, épület egység híján, fal nem,
  megérkezés, elérhetetlen cél nem ragad be); útpontok (hozzáfűzés, sorrend,
  korlát, más parancs törli); megállás; billentyűk (élesítés, visszavonás,
  gépelés és modális kártya alatt nincs hatás); mentés oda-vissza és v17 → v18
  migráció; régi beállítás-blob; a szimulációk változatlanok.
- Nem része: harci magatartás (agresszív / védekező / helyben álló), őrjárat,
  formáció (1.2), Shift-es sor más parancsokra (gyűjtés, építés, támadás),
  támadó mozgás útpontokkal, a falusiak önvédelme, az AI-egységek változása.
- Keret (10.): az M25 keretei (új textúra nincs; az útpont-jel rajzolt).
- **Állapot (2026-12-19):** kész. Önvédelem és támadó mozgás:
  `src/game/engage.ts` (`isFighter`, `isIdle`, `findEngageTarget`) és
  `src/ecs/systems/EngageSystem.ts` (útpontok, póráz, támadó mozgás,
  önvédelem; csak az élő meccs `SystemRunner`-e köti be az emberre, így a fej
  nélküli meccsek és az AI érintetlenek). `AUTO_ENGAGE`: 500 ms, 5 mező, 8 mezős
  póráz, 2 s szünet, 3 s elakadás. Útpontok: `OrderIssuer.issueOrders(tile,
  queue)`, legfeljebb 8; billentyűk: `src/scenes/game/orderKeys.ts`
  (`AttackMoveArm`, `stopUnits`); jelek: `WAYPOINT_MARK` (pötty az útponton,
  piros kereszt a támadó mozgás célján). `schemaVersion` 18 valódi
  v17-mentéssel. Claude döntései a záró átnézés után: a magától kezdett harc
  elmarad, ha a harci rendszer áttörésre (épületre) váltana, és ha az egység
  `AUTO_ENGAGE.stallMs` ideig sem lép, sem lőtávba nem ér (elérhetetlen cél,
  például a parttól messze álló gálya: különben örökre beragadna); a póráz
  utáni szünet a visszaérkezéskor indul (egy csalogató íjász nem húzhatja
  körbe); az élesített támadó mozgás kattintása harcos nélkül sima kijelölés.
  Nyitva hagyva (apróság): az útpont-jelek egy közös mélységen rajzolódnak, így
  egy távoli jel épület elé kerülhet. A teljes tesztcsomag 4656 teszt.
  Böngésző (5196, fej nélküli Chrome, 1280×720, *A domb* küldetés): a tétlen
  kardforgató megtámadja a két mezőre álló ellenséges kardforgatót; a `Q` után
  kard-kurzor és értesítés, a kattintás két kardforgatót támadó mozgásra küld,
  és elindulnak; a felderítő két `Shift`-es útpontot kap, a pöttyök látszanak;
  az `X` mindent töröl; az élesített `Q` utáni `Esc` nem nyitja meg a szünetet;
  konzolhiba nélkül.

### M27 — Kezelhetőség IV: harci magatartás és őrjárat
Ág: `feat/M27-stance-patrol` (a `main`-ből, az M21–M26 merge-e után).
Változat: kiadatlan. A tulajdonos 2026-12-02-án „Folytasd.”-dal a következő
lépést kérte; a scope Claude döntése (az M26 „Nem része” pontjából a harci
magatartás és az őrjárat), a tulajdonos felülírhatja. Az AI nem használja
őket, és csak az élő meccs emberi játékosára hatnak (az M26 `EngageSystem`-je
viszi őket), így az AI-meccsek, a szimulációk és a körmérkőzés bitre
változatlanok. Az M26 „Nem része: harci magatartás, őrjárat” pontja ennyiben
módosul.
- **Harci magatartás** (Claude döntése): minden saját harcoló egységnek
  (az M26 `isFighter` szabálya) három állása van, és ez csak az önvédelmet
  (a tétlen egység magától kezdett harcát) szabályozza:
  - *Agresszív* (alapértelmezett, a mai M26-os viselkedés): `max(lőtáv,
    AUTO_ENGAGE.radius)` mezőn belül keres, `AUTO_ENGAGE.leash` a póráz;
  - *Védekező*: `max(lőtáv, AUTO_ENGAGE.defensiveRadius)` mezőn belül keres,
    a póráz `AUTO_ENGAGE.defensiveLeash` (rövid üldözés, aztán vissza);
  - *Helyben álló*: csak a saját lőtávján belüli ellenséget támadja, és nem
    mozdul: ha a cél kilép a lőtávból, a harc elmarad (ha közben mégis
    elmozdult egy mezőt, visszalép).
  Az állás a parancsoktól független: a mozgás, a megállás és a mentés megtartja,
  az új egység agresszív. A játékos saját támadó parancsa, a támadó mozgás és
  az őrjárat az álláshoz nem igazodik (kifejezett harci parancsok, az agresszív
  szabállyal). UI: a kijelölés-panelen három gomb, ha a kijelölésben van saját
  harcoló egység; a kiemelt gomb az első ilyen egység állása, a kattintás minden
  kijelölt saját harcoló egységre beállítja. Billentyű nincs (Claude döntése: a
  szabad billentyűk fogynak; később felvehető).
- **Őrjárat** (Claude döntése): új, átállítható parancs-billentyű
  („Őrjárat”, alapból `P`): úgy élesedik, mint a támadó mozgás (csak kijelölt
  saját harcoló egységgel, kard-kurzor, saját értesítés; a parancs-kattintás és
  az Esc visszavonja), és a következő kijelölő kattintás a kijelölt saját
  harcoló egységeket a saját mezőjük és a kattintott mező között ingáztatja.
  Mindkét irányban támadó mozgással mennek (útközben harcolnak, M26). Ha egy
  szakaszon az egység el sem hagyta a kiindulómezőjét (elérhetetlen végpont),
  az őrjárat véget ér, hogy ne próbálkozzon a végtelenségig. Bármely más
  parancs és a megállás törli. A kijelölt egység őrjáratának két végpontja
  rajzolt jellel látszik.
- **Mentés:** `schemaVersion` 19, migrációval, valódi v18-mentéssel; új
  mentett komponensek: `stance` (`defensive` / `standGround`; hiánya:
  agresszív) és `patrol` (a két végpont). Az élesítés UI-állapot, nem mentjük.
- **UI:** a beállítások Irányítás lapja az új billentyűt mutatja; a régi
  beállítás-blobok az alapértelmezéssel kapják. Minden szöveg a `hu.ts`-ben, a
  számok (`AUTO_ENGAGE`) a `constants.ts`-ben.
- **Tesztek:** az állások (keresési sugár, póráz, helyben álló nem mozdul és a
  lőtávból kilépő célt elengedi, az állás túléli a parancsokat, csak saját
  harcoló egységre állítható); őrjárat (ingázás, harc útközben és folytatás,
  elérhetetlen végpont véget vet neki, más parancs és megállás törli); a
  billentyű (élesítés harcos nélkül nem, visszavonás); mentés oda-vissza és
  v18 → v19 migráció; régi beállítás-blob; a szimulációk változatlanok.
- Nem része: formáció (1.2), az AI-egységek állása, állás-billentyűk,
  többpontos őrjárat, Shift-es sor más parancsokra, a falusiak önvédelme, az
  útpont-jelek közös rajzmélysége (az M26 nyitott apró hibája).
- Keret (10.): az M26 keretei (új textúra nincs; a végpont-jel rajzolt).
- **Állapot (2026-12-21):** kész. Állások: `src/game/engage.ts` (`Stance`,
  `stanceOf`, `engageReach`, `engageLeash`, `setStance`, `selectionStance`), az
  `EngageSystem` az önvédelemben az állás sugarát és pórázát használja, a
  helyben álló harca a lőtávból kilépő célnál szünet nélkül elmarad;
  `AUTO_ENGAGE`: védekező 2 mezős keresés, 3 mezős póráz. UI: `StanceButtons`
  a kijelölés-panelen, a `SelectionSystem` a tárolóba írja a kijelölés állását,
  a `set-stance` parancsot a `GameScene` hajtja végre. Őrjárat:
  `OrderIssuer.issuePatrol`, a `P` az `AttackMoveArm` „patrol” módját élesíti;
  végpont-jel: gyűrű a két végen (`WAYPOINT_MARK.patrolRingHalf`).
  `schemaVersion` 19 valódi v18-mentéssel. Claude döntései a záró átnézés után:
  a támadó mozgásra és az őrjáratra küldött egység a régi útját is eldobja (nem
  fejezi be előbb a korábbi menetet); az először látott (frissen kiadott vagy
  betöltött) őrjárat első szakasza nem vet véget neki (a mentés épp a
  fordulómezőre eshet), egy elérhetetlen végpont így a második szakaszban
  zárja le; a térített egység állása agresszívra áll. A teljes tesztcsomag
  4675 teszt. Böngésző (5196, fej nélküli Chrome, 1280×720, *A domb*
  küldetés): a kijelölés-panel három gombja (Helyben álló kiemelve), a helyben
  álló kardforgató nem mozdul a két mezőre álló ellenségre, az „Agresszív”
  gombra rögtön támad; a `P` után kard-kurzor és értesítés, a kattintás
  őrjáratot ad, az egység 40 másodpercen át ingázik, útközben egy ellenséget
  üldöz és a pórázzal visszatér; az `X` törli; `smoke:input` 5/5; konzolhiba
  nélkül.

### M28 — Kezelhetőség V: típus szerinti kijelölés, építési sor, jelek mélysége
Ág: `feat/M28-selection-buildqueue` (az M27 ágára épül, amíg a PR #30 nincs
merge-elve). Változat: kiadatlan. A tulajdonos 2026-12-04-én „Folytasd akkor a
következő feladattal”-lal a következő lépést kérte; a scope Claude döntése (az
M25 „Nem része: kijelölés típus szerinti szűrése”, az M26–M27 „Nem része:
Shift-es sor más parancsokra” pontjából az építés, és az M26 nyitott apró
hibája), a tulajdonos felülírhatja. Az AI nem használja őket, így az
AI-meccsek, a szimulációk és a körmérkőzés bitre változatlanok.
- **Típus szerinti kijelölés** (Claude döntése): dupla kattintás
  (`SELECTION.doubleClickMs` időn belül két kijelölő kattintás ugyanarra az
  entitásra) egy saját egységre a képernyőn látható összes azonos típusú
  (`unitType`) saját egységet jelöli ki; saját épületre ugyanígy az azonos
  típusú saját épületeket. `Shift` + dupla kattintás a meglévő kijelöléshez
  adja őket. Ellenséges, szövetséges vagy Gaia entitásra a dupla kattintás
  sima kijelölés. A haldokló és a hajóban utazó egység kimarad.
- **Építési sor** (Claude döntése): építési módban a `Shift` + kattintás
  lerakja az alapot, és az építési mód aktív marad (újabb alap rakható; a
  `Shift` nélküli lerakás a mai módon kilép, az Esc és a parancs-kattintás
  visszavon). A kijelölt saját falusik közül, amelyik nem épít, azonnal az új
  alapra megy (mint ma); amelyik már épít, a sorába fűzi (legfeljebb
  `BUILD_QUEUE.max`). Ha a falusi alapja elkészül vagy eltűnik, a sorából a
  következő, még épülő saját alapra megy (a fal mai láncolása marad, a sor
  csak utána jön); üres sornál felszabadul, mint ma. Bármely más parancs és a
  megállás a sort törli. Minden alap ára a lerakáskor vonódik le, mint ma; ha
  nem futja, az alap nem kerül le, a mód aktív marad. A fal húzása nem kap
  sort.
- **Jelek mélysége** (hiba, az M26 nyitott apró hibája): az útpont-, a
  támadómozgás-cél-, az őrjárat- és a gyülekezőpont-jelek eddig egyetlen,
  közös mélységen rajzolódtak, így egy távoli jel egy közelebbi épület elé
  kerülhetett. Javítás után minden jel a saját mezőjének mélységén van.
- **Mentés:** `schemaVersion` 20, migrációval, valódi v19-mentéssel; új
  mentett komponens: `buildQueue` (a sorban álló alapok azonosítói). A
  dupla kattintás figyelése UI-állapot, nem mentjük.
- **UI:** minden szöveg a `hu.ts`-ben (a fix billentyűk sora a dupla
  kattintást és a `Shift`-es lerakást), a számok (`SELECTION`, `BUILD_QUEUE`)
  a `constants.ts`-ben.
- **Tesztek:** típus szerinti kijelölés (csak saját, csak azonos típus, csak a
  képernyőn, `Shift` hozzáad, idegen entitásra sima kijelölés, két különböző
  entitásra nem dupla); építési sor (a nem építő falusi azonnal indul, az
  építő sorba fűzi, a korlát, sorrend, elkészült és lerombolt alap után a
  következő, a fal láncolása előbb, más parancs és megállás törli, a mód
  `Shift`-tel aktív marad, nem futó nyersanyagnál sincs alap); jelek mélysége
  (két jel két mélységen); mentés oda-vissza és v19 → v20 migráció; a
  szimulációk változatlanok.
- Nem része: formáció (1.2), `Shift`-es sor gyűjtésre, támadásra és falra,
  kijelölés-szűrő gombok a panelen, épület-sor jelölése a térképen, az AI
  építési sora.
- Keret (10.): az M27 keretei (új textúra nincs).
- **Állapot (2026-12-22):** kész. Típus szerinti kijelölés:
  `src/game/selectByType.ts` (`sameTypeInView`, `DoubleClick`), a
  `SelectionSystem.selectSameTypeInView` és a `PointerInput` köti be;
  `SELECTION.doubleClickMs` 350 ms (valós idő, a játéksebességtől független).
  Építési sor: `BuildPlacement.tryPlaceBuilding(…, queue)` és `queueSite`, a
  `ConstructionSystem` a kész vagy eltűnt alap után a sor következő, még épülő
  saját alapjára küldi a falusit (`nextOrRelease`); `BUILD_QUEUE.max` 8. Jelek:
  `src/ecs/systems/MarkPool.ts`, jelenként egy grafikai objektum a mező
  mélységén. `schemaVersion` 20 valódi v19-mentéssel. Claude döntései a záró
  átnézés után: a fal húzása is új parancs, törli a sort; a gyors harmadik
  kattintás újra a típust jelöli ki (nem bontja vissza egy egységre); a
  haldokló falusi sora is törlődik; a jel-készlet egy nagy kijelölés után a
  fölösleges objektumokat visszaadja (legfeljebb 32-t tart meg). A teljes
  tesztcsomag 4698 teszt. Böngésző (5196, fej nélküli Chrome, 1280×720, *A
  domb* küldetés, valódi egéresemények): dupla kattintás egy kardforgatóra a
  képernyő három kardforgatóját jelöli ki (az íjászt és a képernyőn kívülit
  nem), lassú második kattintásra egy marad; két `Shift`-es lerakás után az
  építési mód aktív, mindkét falusi az első házat építi és a másodikat a
  sorában tartja, az Esc a módot zárja (szünet nélkül), mindkét ház elkészül, a
  falusik felszabadulnak; a jelek külön mélységeken; `smoke:input` 5/5; a
  build JS-csomagja 0,83 MB gzip; konzolhiba nélkül.

### M29 — Kezelhetőség VI: támadás-riasztás, jel a minimapen, ugrás a helyszínre
Ág: `feat/M29-attack-alerts` (az M28 ágára épül, amíg a PR #30 és #31 nincs
merge-elve). Változat: kiadatlan. A tulajdonos 2026-12-05-én „Folytasd akkor a
következő feladattal és lépéssel”-lel a következő lépést kérte; a scope Claude
döntése (egy közben talált hiány: a „támadás ér” jelzés ma csak egy kürtszó,
nem látszik, hol), a tulajdonos felülírhatja. Csak az élő meccs emberi
játékosának felületét érinti, így az AI-meccsek, a szimulációk és a
körmérkőzés bitre változatlanok, a mentési séma nem változik
(`schemaVersion` 20 marad).
- **Mi van ma:** ha az ember egysége vagy épülete életerőt veszít a kamera
  közepétől 10 mezőnél messzebb, a játék legfeljebb 20 másodpercenként egyszer
  megfújja a riasztó kürtöt (`AudioWatch`). Felirat, helyjelzés és odaugrás
  nincs, és egy második, távoli támadás 20 másodpercig néma marad.
- **Riasztás** (Claude döntése): egy új, tiszta modul (`src/game/attackAlerts.ts`)
  dönt, és a kürt ezentúl innen szól (az `AudioWatch` saját szabálya
  megszűnik, hogy egy helyen legyen). Riasztás jár, ha az ember egysége vagy
  épülete életerőt veszít, és a helye a kamera közepétől `ALERTS.distanceTiles`
  mezőnél messzebb van; de nem jár, ha `ALERTS.zoneTiles` mezőn belül
  `ALERTS.zoneCooldownMs` időn belül már volt riasztás, és két riasztás között
  legalább `ALERTS.minGapMs` telik el (így két külön front két riasztást ad, egy
  csata nem ad sokat). Az idő valós idő, mint eddig: szünet alatt riasztás
  nem keletkezik, de az óra halad (Claude döntése a záró átnézés után; így
  egy hosszú szünet után a gyűrű és az ugrólista kiürülhet). Nem riaszt a
  saját épület törlése, és a király sérülését továbbra is a királyos riasztás
  (M19) jelzi, nem ez.
- **Felirat:** magyar értesítés a HUD-on („Támadás éri az egységeidet!” /
  „Támadás éri egy épületedet!”), a beállított odaugró billentyűvel.
- **Jel a minimapen:** a riasztás helyén `ALERTS.pingMs` ideig lüktető,
  piros gyűrű (a köd fölött: a saját egység helye ismert). A rajz számai a
  `visual.ts`-ben.
- **Ugrás a helyszínre** (Claude döntése): új, átállítható parancs-billentyű
  („Ugrás a riasztásra”, alapból `Z`; a szóköz foglalt): a kamera a legutóbbi
  riasztás helyére ugrik; ismételt nyomásra a korábbiakra (legfeljebb
  `ALERTS.history`, a legújabbtól visszafelé, körben). A
  `ALERTS.keepMs`-nél régebbi riasztás kiesik; ha nincs friss riasztás, magyar
  értesítés. Új riasztás után a következő nyomás újra a legújabbat adja. A
  kijelölés nem változik. A régi beállítás-blobok az új billentyűt az
  alapértelmezéssel kapják (a meglévő hiányzó-kulcs szabály).
- **UI-állapot:** a riasztások listája a UI store-ban van, a mentés nem tárolja
  (betöltés után üres).
- **UI:** a beállítások Irányítás lapja az új billentyűt mutatja; minden szöveg
  a `hu.ts`-ben, a számok (`ALERTS`) a `constants.ts`-ben; a régi
  `ATTACK_NOTICE_*` hang-konstansok helyére lépnek.
- **Tesztek:** riasztás (közeli sebzésre nincs; távolira van; ugyanabban a
  zónában a várakozás alatt nincs, másik zónában a szünet után van; gyógyulás és
  idegen entitás sebzése nem riaszt; egység- és épület-szöveg); a kürt
  riasztásonként egyszer szól; ugrás (legújabb, visszafelé körben, elévülés, új
  riasztás után újra a legújabb, nincs riasztás → értesítés, gépelés és modális
  kártya alatt nincs hatás); a minimap-gyűrű csak `ALERTS.pingMs`-ig látszik;
  régi beállítás-blob az új billentyű nélkül; a szimulációk változatlanok.
- Nem része: riasztás a szövetséges támadására, hang- vagy szövegváltozat
  egységtípusonként, riasztás a térképen (nem a minimapen), a riasztások
  mentése, az AI viselkedése, a királyos riasztás (M19, változatlan).
- Keret (10.): az M28 keretei (új textúra nincs; a gyűrű a minimap vásznára
  rajzolt).
- **Állapot (2026-12-23):** kész. `src/game/attackAlerts.ts` (`AttackAlerts`:
  életerő-különbség képkockánként, zóna- és szünetszabály; `AlertCursor`: az
  ugrás sorrendje), `src/scenes/game/alertJump.ts` (a `Z` billentyű), a
  riasztások a UI store-ban (`alerts`, `pushAlert`), a gyűrű a minimap minden
  képkockájában (`alertPingRing`, `ALERT_PING` a `visual.ts`-ben); `ALERTS`:
  10 mező, 12 mezős zóna, 20 s zóna-várakozás, 3 s szünet, 4 s gyűrű, 5
  riasztás, 60 s. A kürt a riasztásé lett, az `AudioWatch` régi szabálya és az
  `ATTACK_NOTICE_*` konstansok megszűntek. A mentési séma nem változott (20).
  Claude döntései a független átnézés után: a saját épület törlése
  (`buildingDeleted`) nem riaszt (előtte a kürt is megszólalt rá); a királyt a
  királyos riasztás jelzi (nincs dupla értesítés); a zóna-várakozás minden
  20 s-nál fiatalabb riasztást figyel, nem csak az utolsó ötöt; egy óra
  (`performance.now()`) a riasztásnak, a gyűrűnek és az ugrásnak. Böngésző
  (5196, fej nélküli Chrome, 1280×720, *A domb* küldetés, valódi
  billentyűvel): riasztás nélkül a `Z` „Nincs friss riasztás” értesítést ad;
  egy 22 mezőre álló saját kardforgató sérülésére megjelenik a „Támadás éri az
  egységeidet! (Z: odaugrás)” felirat és a piros gyűrű a minimapen; egy
  második sebzés ugyanott nem ad új riasztást; a `Z` a kamerát a kardforgatóra
  viszi, a kijelölés változatlan; `smoke:input` 5/5; a build JS-csomagja
  0,84 MB gzip; konzolhiba nélkül. A teljes tesztcsomag 4715 teszt.

### M30 — Kezelhetőség VII: gyorsbillentyűk a parancspanelen
Ág: `feat/M30-command-hotkeys` (az M29 ágára épül, amíg a PR #30–#32 nincs
merge-elve). Változat: kiadatlan. A tulajdonos 2026-12-05-én „Folytasd akkor a
következő feladattal és lépéssel.”-lel a következő lépést kérte; a scope Claude
döntése (a parancspanel — építés, képzés, kutatás — ma csak egérrel érhető el,
minden RTS-ben megszokott a billentyűs elérése), a tulajdonos felülírhatja. Az
AI nem használja, így az AI-meccsek, a szimulációk és a körmérkőzés bitre
változatlanok. Mentési változás nincs (`schemaVersion` 20 marad).
- **Gyorsbillentyűk** (Claude döntése): a parancspanel gombjai sorrendben egy
  rögzített billentyűsort kapnak (`COMMAND_HOTKEYS` a `constants.ts`-ben:
  `E`, `R`, `F`, `G`, `C`, `B`, `U`, `I`, `O`, `J`, `K`, `L`, `N`, `M`; a
  mozgató `WASD`, a parancs-billentyűk és a `Y`/`Z` kimarad, mert QWERTZ és
  QWERTY billentyűzeten felcserélődik). A billentyű lenyomása pontosan azt
  teszi, mint a gomb kattintása (építés: lerakás indul; képzés: egy egység a
  sorba; kutatás: indul), ugyanazokkal a tiltásokkal és magyar
  értesítésekkel (kor, nyersanyag, népesség, foglalt épület). A falusi 16
  építési gombjából az utolsó kettő (öntöde, Csoda) billentyű nélkül marad.
- **Helyhez kötött** (Claude döntése): egy gomb billentyűje a helyéből jön,
  nem csúszik: ha a játékos egy sorbeli billentyűt egy parancshoz kötött (például
  `E`-t), az a parancsé marad, és az a gomb billentyű nélkül marad (a többi nem
  változik). A felirat a billentyű betűje (a választott betűk QWERTY és QWERTZ
  billentyűzeten azonosak).
- **Mikor él:** csak ha a panel parancsokat mutat (saját falusi vagy saját, kész
  képző/kutató épület a kijelölés), és ugyanúgy nem, mint a parancs-billentyűk:
  gépelés közben, `Ctrl`/`Cmd`/`Alt` mellett, modális kártya alatt, szünetben.
  A lenyomva tartott billentyű ismétlése nem számít (nem tölti tele a sort). A
  `Shift` nem változtat rajta. Lerakás közben egy másik építési billentyű az
  épületet cseréli (mint a kattintás).
- **UI:** minden gomb sarkában kis billentyű-jel, a gomb súgójában is; a
  beállítások Irányítás lapjának fix billentyű-sora megnevezi („E, R, F…:
  parancspanel”). Minden szöveg a `hu.ts`-ben.
- **Tesztek:** a billentyűsor kiosztása (sorrend, a parancshoz kötött betű
  kihagyása csúszás nélkül, 14-nél több gomb); a lenyomás a gomb parancsát
  futtatja, tiltásnál értesítés, üres panelnél és rossz billentyűnél semmi;
  gépelés, módosító, modális kártya, ismétlés és szünet alatt nincs hatás; a
  felirat a gombon; a szimulációk változatlanok.
- Nem része: egyenként átállítható panel-billentyűk, AoE-szerű rácskiosztás,
  `Shift`+billentyűs ötös képzés, billentyű a kijelölés-panel gombjaira (törlés,
  állás, kirakodás, piac), billentyűzet-kiosztás felismerése (a felirat a betű).
- Keret (10.): az M29 keretei (új textúra nincs).
- **Állapot (2026-12-24):** kész. `src/ui/commandHotkeys.ts`
  (`commandHotkeys`: helyhez kötött kiosztás, a parancshoz kötött betű helye
  üres marad; `hotkeyLabel`), `src/scenes/game/commandHotkeys.ts`
  (`wireCommandHotkeys`, a parancs-billentyűk közös őrén: `onKeyCodes` a
  `KeyActions.ts`-ben), a `CommandPanel.pressHotkey` ugyanazt a tiltás-utat
  futtatja, mint a kattintás; a billentyű-jel a gomb sarkában és a súgóban.
  Claude döntései a független átnézés után: lenyomott egérgomb mellett
  (húzott kijelölés, falhúzás) a billentyű nem hat, mert egy kattintás sem
  szakíthatná félbe; a semmit nem csináló billentyűt (üres panel, a 14. gomb
  után, ismétlés) a játék nem veszi el a böngészőtől; a parancshoz kötött
  sorbeli betű a parancsé (a panel figyelője nem nyúl hozzá). A
  `CommandPanel` DOM-része (a gomb és a jel) nem egységtesztelt (a
  tesztkörnyezetben nincs DOM), ezt a böngészős próba fedi. Az AI-kód
  érintetlen, a szimulációk változatlanul zöldek; a mentési séma 20 marad.
  Böngésző (5196, fej nélküli Chrome, 1280×720, *A domb* küldetés, valódi
  billentyűvel): kijelölt falusinál a 16 gombból 14 kap jelet (E…M); az `E`
  a ház, az `R` a farm lerakását indítja, a `Ctrl`+`F` nem hat, az `Esc` a
  lerakást bontja és nem nyitja meg a szünetet; a kijelölt városházán az `E`
  egy falusit tesz a sorba; a `Megállás` `E`-re kötése után a városháza első
  gombja jel nélkül marad, és az `E` nem képez; kijelölés nélkül az `E` nem
  hat; `smoke:input` 5/5; a build JS-csomagja 0,84 MB gzip; konzolhiba
  nélkül. A teljes tesztcsomag 4726 teszt.

### M27–M30 merge utáni átnézés (2026-12-12)
Ág: `fix/post-m30-review` (a `main`-ből, a PR #30–#33 merge-e után). A
tulajdonos kérte: merge, majd hiba- és biztonsági ellenőrzés, a talált hibák
javítása. A független, a négy milestone-t együtt néző átnézés blokkoló hibát
és biztonsági hibát nem talált; három apróság javítva (Claude döntései):
- **Építési sor tele:** ha a `Shift`-es lerakáskor minden kijelölt saját
  falusi épít, és mindegyik sora tele van (`BUILD_QUEUE.max`), a lerakás
  elmarad, nyersanyag nem fogy, és magyar értesítés szól („Az építési sor
  megtelt”). Eddig az alap felkerült és fizetett volt, de senki nem építette.
  Ha legalább egy falusinak van helye, a lerakás a régi szabály szerint megy.
- **Őrjárat folyamatban lévő szakasz nélkül:** egy (kézzel szerkesztett)
  mentésben `patrol` lehet `attackMove` nélkül; ilyenkor az egység eddig sem
  őrjáratozott, sem magát nem védte. Most a `b` vég felé indítja a szakaszt. A
  játék maga ilyen állapotot nem ír; a mentési séma 20 marad.
- **Lépés-maradék a következő építési helyre induláskor:** a falusi a
  következő sorbeli helyre tiszta lépéssel indul (`movable.progress` 0).
- Biztonság: minden `innerHTML`/`html:` hely állandó ikont ír be, mentésből
  vagy beállításból jövő szöveget nem; minden tárolt adat zod-dal és
  `try`/`catch`-csel olvasódik; az import 16 MB-os korlátja él. A függőség-
  ellenőrzés (`npm audit`) futásidejű tétele a `zod` (nagy, korlátos
  gyűjteményeknél memóriát fogyaszthat; javítva csak a 4.x főverzióban): a
  játékban csak a játékos által választott, legfeljebb 16 MB-os fájl jut el
  hozzá, a kockázat a saját lap összeomlása. A frissítés (zod 3 → 4) és a
  fejlesztői eszközök (vite, vitest, eslint) frissítése telepítést kér: a
  tulajdonos dönt.

### M31 — Kezelhetőség VIII: játéksebesség meccs közben
Ág: `feat/M31-match-speed` (a `main`-ből, az M27–M30 merge-e után). Változat:
kiadatlan. A tulajdonos 2026-12-12-én a merge és az átnézés után „haladjunk
tovább”-bal a következő lépést kérte; a scope Claude döntése (az M16 „Nem
része: sebesség váltása meccs közben” pontja), a tulajdonos felülírhatja. Az
AI nem használja, a fej nélküli meccsek a beállítás sebességével futnak, így az
AI-meccsek, a szimulációk és a körmérkőzés bitre változatlanok. Az M16 „Nem
része: sebesség váltása meccs közben” pontja ennyiben módosul.
- **Sebességváltás** (Claude döntése): új, átállítható parancs-billentyű
  („Sebesség”, alapból `,`): minden lenyomás a következő sebességre lép a
  beállítás sorrendjében (`GAME_SPEEDS`: 1× → 1,5× → 2× → 1×). Ugyanezt teszi a
  HUD órája mellé kerülő sebesség-jelvényre kattintás; a jelvény mindig a
  pillanatnyi sebességet mutatja. Minden váltás után magyar értesítés
  („Sebesség: 1,5×”). A lenyomva tartott billentyű ismétlése nem számít; a
  parancs-billentyűk közös őre érvényes (gépelés, módosító, modális kártya,
  szünet alatt nincs hatás).
- **Hatás:** a játékidő, mint az M16-ban (minden rendszer, AI, napszak,
  automatikus mentés); a kamera valós időben marad. A kampányban is működik
  (a küldetés 1×-ről indul, mint eddig).
- **Mentés** (Claude döntése): a mentés a pillanatnyi sebességet tárolja (a
  `GameSetupConfig` `speed` mezője, amely ma is mentett), így a betöltött meccs
  azon a sebességen folytatódik; a séma nem változik (`schemaVersion` 20
  marad). A játéknapló a meccs **induló** sebességét rögzíti (a beállítást,
  ahogy indult); betöltött mentésnél azt, amelyen a meccs betöltődött (az
  eredeti induló sebességet a mentés nem tárolja; a M32 utáni átnézés
  megállapítása, Claude döntése: a séma ezért nem változik).
- **UI:** a beállítások Irányítás lapja az új billentyűt mutatja; a régi
  beállítás-blobok az alapértelmezéssel kapják. Minden szöveg a `hu.ts`-ben.
- **Tesztek:** a következő sebesség (körbe, ismeretlen értékből 1×); a
  billentyű és a jelvény ugyanazt a parancsot adja; ismétlés és őr alatt nincs
  hatás; a mentés a váltott sebességet viszi; régi beállítás-blob; a
  szimulációk változatlanok.
- Nem része: szabadon állítható sebesség, lassítás 1× alá, szünet a
  sebességsoron, AI-sebesség, sebességváltás a beállítóképernyőn túl a
  főmenüben.
- Keret (10.): az M30 keretei (új textúra nincs).
- **Állapot (2026-12-25):** kész. `nextSpeed` (`src/scenes/game/gameClock.ts`),
  a `speed` billentyű (`src/scenes/game/speedKey.ts`, a parancs-billentyűk
  közös őrén) és a HUD sebesség-jelvénye ugyanazt a `cycle-speed` parancsot
  adja; a `GameScene` a beállítás másolatát cseréli (`setup.speed`), így a
  mentés és az automatikus mentés a pillanatnyi sebességet viszi, a
  játéknapló (`MatchRecorder`) az indulót tartja. A jelvény 1× fölött
  borostyán. Claude döntése a független átnézés után: a már eldőlt meccsen és
  elvesztett grafikus kontextusnál a váltás nem hat. A mentési séma 20 marad,
  az AI-kód érintetlen, a szimulációk változatlanul zöldek; a teljes
  tesztcsomag 4733 teszt. Böngésző (5196, fej nélküli Chrome, 1280×720, *A
  domb* küldetés, valódi billentyűvel): a `,` és a jelvény 1× → 1,5× → 2× → 1×
  léptet, értesítéssel; 1,5×-nél a játékidő 1,49-szer gyorsabb a valós
  időnél; a mentés (`captureMatch`) a váltott sebességet viszi; a lenyomva
  tartott billentyű és a `Ctrl`+`,` nem hat, a szünet menü alatt sem;
  `smoke:input` 5/5; a build JS-csomagja 0,84 MB gzip; konzolhiba nélkül.

### M32 — Kezelhetőség IX: ötös képzés és a sor visszavonása
Ág: `feat/M32-train-batch` (az M31 ágára épül, amíg a PR #34 és #35 nincs
merge-elve). Változat: kiadatlan. A tulajdonos 2026-12-12-én „A további
tervekkel… lényeg az, hogy a projekt menjen előre”-vel a következő lépést
kérte; a scope Claude döntése (az M30 „Nem része: `Shift`+billentyűs ötös
képzés” pontja, és a sor egyenkénti visszavonásának párja), a tulajdonos
felülírhatja. Az AI nem használja, így az AI-meccsek, a szimulációk és a
körmérkőzés bitre változatlanok. Mentési változás nincs (`schemaVersion` 20
marad).
- **Ötös képzés** (Claude döntése): a képző gomb `Shift` + kattintása, illetve
  `Shift` + a gomb gyorsbillentyűje (M30) egy helyett `TRAIN_BATCH.size` (5)
  egységet tesz a sorba, egyenként, ugyanazzal a szabállyal, mintha a játékos
  ötször kattintott volna: a sor megtelése, a nyersanyag vagy a népesség
  elfogyása az első hiányzónál megállítja, a már sorba tett egységek maradnak.
  Ha egy sem fér a sorba, a mai tiltó értesítés jön; ha kevesebb, mint
  amennyit kért, egy magyar értesítés mondja meg, hányat tett a sorba és miért
  állt meg. Az építés- és kutatógombokon a `Shift` nem változtat (az építési
  sor `Shift`-es lerakása, M28, változatlan).
- **A sor visszavonása** (Claude döntése): a kijelölés-panel képzési során egy
  elemre `Shift` + kattintás az egész sort visszavonja, a teljes árat
  visszaadva (a sima kattintás továbbra is egy elemet von vissza).
- **Súgó:** a képző gomb súgója és a sor címe megnevezi a `Shift`-es
  változatot; a beállítások fix billentyű-sora is. Minden szöveg a `hu.ts`-ben,
  a szám (`TRAIN_BATCH`) a `constants.ts`-ben.
- **Tesztek:** a többes sorba tétel (öt fér; a sor, a nyersanyag és a népesség
  megállítja, a már sorba tettek maradnak, az első hiány oka); csak a saját
  épületre hat; a sor teljes visszavonása (a teljes ár visszajár, idegen épület
  sora nem); a billentyű `Shift`-tel ötöt, anélkül egyet kér; a szimulációk
  változatlanok.
- Nem része: végtelen képzés, átállítható darabszám, `Shift` az építés- és
  kutatógombokon, `Ctrl`-os változat, az AI képzése.
- Keret (10.): az M31 keretei (új textúra nincs).
- **Állapot (2026-12-26):** kész. `queueUnits` és `cancelAllQueued`
  (`src/ecs/queueUnit.ts`), a `queue-unit` parancs `count` mezője és az új
  `cancel-queue-all` parancs (a `GameScene` csak a saját épületre hajtja
  végre), az értesítés szövege `src/scenes/game/trainBatch.ts`
  (`batchNotice`); a `CommandPanel` a `Shift`-et a kattintásból és a
  billentyűből (`wireCommandHotkeys` továbbadja) a képző gomb `batch`-ére
  irányítja, az építés- és kutatógombnak nincs ilyen. A népesség-ellenőrzés
  ugyanaz, mint öt gyors kattintásnál (a sorban álló egység nem számít bele,
  a képzés végén a meglévő szabály dönt). Az AI-kód érintetlen, a szimulációk
  változatlanul zöldek; a mentési séma 20 marad; a teljes tesztcsomag 4743
  teszt. Böngésző (5196, fej nélküli Chrome, 1280×720, *A domb* küldetés,
  valódi billentyű- és egéreseményekkel): a kijelölt városházán a `Shift`+`E`
  öt falusit tesz a sorba (5 × 50 étel), a súgó „Shift: 5 egység” sort mutat;
  a sor egy elemére sima kattintás egyet von vissza, `Shift`+kattintás az
  egészet, teljes visszatérítéssel; a sima `E` egyet képez; két egységnyi
  nyersanyaggal a `Shift`+kattintás kettőt tesz a sorba, és „2 egység került
  a sorba — nincs elég nyersanyag” értesítést ad; `smoke:input` 5/5; a build
  JS-csomagja 0,84 MB gzip; konzolhiba nélkül. A független átnézés fontos
  hibát nem talált.

### M33 — Kezelhetőség X: az irányítás áttekintése a szünet menüben
Ág: `feat/M33-key-guide` (a `main`-ből, a PR #34–#36 merge-e után).
Változat: kiadatlan. A tulajdonos 2026-12-15-én „Nézd meg és ellenőrizd le
nincs-e hiba az eddigiekben… Majd folytasd a következő lépéssel”-lel a
következő lépést kérte; a scope Claude döntése (az M25–M32 óta a billentyűk és
egérmozdulatok száma nagyot nőtt, a beállítások egyetlen hosszú „fix
billentyűk” sorban sorolja őket, és játék közben sehol sem nézhetők meg), a
tulajdonos felülírhatja. Csak felület: az AI, a szimulációk, a körmérkőzés és
a mentési séma (`schemaVersion` 20) változatlan.
- **Irányítás kártya** (Claude döntése): a szünet menü új gombja
  („Irányítás”, a „Fejlődési fa” és a „Beállítások” között) egy kártyát nyit,
  amely csoportokba rendezve mutat minden billentyűt és egérmozdulatot: *Kamera*
  (a mozgató billentyűk, a nyilak, a görgetés a beállított módja szerint, a
  csippentés, a haza- és a riasztásra ugró billentyű), *Kijelölés* (kattintás,
  húzás, dupla kattintás, `Shift`-es dupla kattintás, a kontrollcsoportok, a
  tétlen falusi), *Parancsok* (a jobb klikk és a beállított parancs-gesztus, a
  `Shift`-es útpont, a támadó mozgás, az őrjárat, a megállás, az épület
  törlése), *Építés és képzés* (a parancspanel billentyűi, a `Shift`-es ötös
  képzés, a `Shift`-es építési sor, a sor visszavonása), *Panelek és játék* (a
  pontszám- és a falusi-panel, a fejlődési fa, a játéksebesség, a szünet).
- **A mostani beállításból** (Claude döntése): a kártya a játékos aktuális
  billentyűit és parancs-gesztusát mutatja (átkötés után az újat; „Nincs”
  gesztusnál csak a jobb klikket); a parancspanel sora a parancshoz kötött
  betűt kihagyja (az M30 szabálya). Minden átállítható parancs pontosan egyszer
  szerepel. A tartalom egy tiszta modellből jön (`keyGuideModel.ts`), a kártya
  csak megjeleníti.
- **Kezelés:** a „Vissza” gomb és az Esc a szünet menübe visz (mint a
  fejlődési fánál); a kártya 1280×720-on görgethető, ha nem fér ki. Billentyűvel
  nem nyitható (Claude döntése: szabad betű nem maradt; az F1 a böngészőé).
- **UI:** minden szöveg a `hu.ts`-ben; a beállítások hosszú fix
  billentyű-sora változatlan marad.
- **Tesztek:** a modell (a csoportok sorrendje; minden átállítható parancs
  egyszer; átkötés után az új billentyű; a gesztus három értéke és a „Nincs”; a
  görgetési mód; a parancspanel sorából kimarad a parancshoz kötött betű; minden
  felirat nem üres); a szimulációk változatlanok. A kártya DOM-részét a
  böngészős próba fedi.
- Nem része: billentyű a kártyához, a kártya a főmenüből vagy a beállításokból,
  nyomtatható lap, billentyű-átkötés a kártyán, angol felület.
- Keret (10.): az M32 keretei (új textúra nincs).
- **Állapot (2026-12-27):** kész. `src/ui/screens/keyGuideModel.ts`
  (`keyGuide`: öt csoport, 34 sor; a parancspanel sora ugyanúgy hagyja ki a
  bármelyik művelethez kötött betűt, mint a `CommandPanel`; a csoportszámok a
  `CONTROL_GROUPS`-ból, az ötös képzés a `TRAIN_BATCH`-ből), a kártya
  `src/ui/screens/KeyGuide.ts` és `src/ui/keyguide.css` (a nyilak és a lapozó
  billentyűk görgetnek), a szünet menü „Irányítás” gombja és a `PauseScene`
  bekötése. Claude döntései a független átnézés után: a dupla kattintás sora az
  épületeket is megnevezi, a parancspanel sora „helyük szerint” (a máshoz kötött
  betű gombja jel nélkül marad), a csoportok sora megmondja, hogy a parancshoz
  kötött szám a parancsé, és a kártyára felkerült a képernyőszéli
  kamera-mozgatás, a kis térképre kattintás és a fal húzása. Az AI-kód és a
  mentési séma (20) érintetlen; a teljes tesztcsomag 4757 teszt. Böngésző
  (5196, fej nélküli Chrome, 1280×720, *A domb* küldetés): a szünet menüben az
  „Irányítás” gomb a „Fejlődési fa” után, a kártya öt csoporttal és 34 sorral, a
  `,` a sebesség, a parancs sora „Jobb klikk / Ctrl+klikk”; a kártya teste
  görget (PageDown), az Esc a szünet menübe visz; `smoke:input` 5/5; a build
  JS-csomagja 0,84 MB gzip; konzolhiba nélkül.

### M34 — Kezelhetőség XI: képzés több kijelölt épületből
Ág: `feat/M34-train-spread` (a `main`-ből, a PR #37–#38 merge-e után).
Változat: kiadatlan. A tulajdonos 2026-12-16-án „Merge. Majd folytasd a
fejlesztést.”-tel a következő lépést kérte; a scope Claude döntése (az M28 óta
dupla kattintással minden laktanya kijelölhető, de a képzés ma csak az első
kijelölt épületbe kerül, a többi tétlen marad), a tulajdonos felülírhatja. Az AI
nem használja, így az AI-meccsek, a szimulációk és a körmérkőzés bitre
változatlanok; a mentési séma (`schemaVersion` 20) nem változik.
- **Elosztás** (Claude döntése): ha a kijelölésben több saját, kész, azonos
  típusú épület van, mint az elsődleges (a panel ezét mutatja), a képző gomb (és
  billentyűje) minden egységet abba teszi, amelyiknek a legrövidebb a sora
  (egyenlőségnél az, amelyik a világban előbb jött létre). A kutató, a teli sorú és a
  bontás alatt álló épület kimarad. Egy épület kijelölésénél minden a mai.
- **Ötös képzés** (M32): a `Shift`-es képzés az öt egységet egyenként, mindig a
  legrövidebb sorba osztja; a nyersanyag vagy a népesség elfogyása megállítja,
  és az M32 értesítése mondja meg, hány került be. Csak akkor „teli a sor”, ha
  minden épület sora megtelt.
- **Tiltás:** a panel a kutatás miatti tiltást csak akkor mutatja, ha az összes
  ilyen kijelölt épület kutat; ha egyetlen kattintás sem fér be sehova (mind
  kutat, mind teli), a játék magyar értesítést ad.
- **Ami nem változik:** a kutatás gombja (az elsődleges épületé), a
  kijelölés-panel sora és visszavonása (az elsődleges épületé), a
  gyülekezőpontok (épületenként a sajátja).
- **Tesztek:** a tiszta elosztó (`spreadTraining`): legrövidebb sor, egyenlőség,
  kutató és teli épület kihagyása, nyersanyag és népesség megállítja, egy
  épületnél ugyanaz, mint a `queueUnits`; a panel tiltása több épületnél; a
  szimulációk változatlanok. A bekötést a böngészős próba fedi.
- Nem része: kutatás elosztása, közös sor-nézet a panelen, AI-elosztás, eltérő
  típusú épületek közös képzése.
- Keret (10.): az M33 keretei (új textúra nincs).
- **Állapot (2026-12-28):** kész. `src/ecs/queueUnit.ts` (`spreadTrainers`:
  a kijelölt saját, kész, nem bontás alatt álló, az elsődlegessel azonos típusú
  képzők, az elsődleges nélkül csak ő; `spreadTraining`: egységenként a
  legrövidebb sor, a teli, a kutató és a sor nélküli képző kiesik, a nyersanyag,
  a népesség, a kor és a nép tiltása megállítja), a `GameScene` a `queue-unit`
  parancsnál ezzel képez, a tároló új mezője a `freeTrainers` (a nem kutató
  ilyen képzők száma, a `SelectionSystem` írja, csak változáskor), a panel
  tiltása a `trainBusy`. Claude döntése: az egyetlen képzés, amely sehova nem
  fér be (teli vagy kutató képzők), értesítést ad (`trainNotice`); eddig egy
  teli sorú laktanyánál a kattintás némán semmit sem csinált. Az AI-kód és a
  mentési séma (20) érintetlen; a teljes tesztcsomag 4766 teszt. Böngésző
  (5196, fej nélküli Chrome, 1280×720, *A domb* küldetés, három laktanya
  kijelölve): az `E` 1-0-0, majd 1-1-1 sort ad, a `Shift`+`E` 3-3-2-t; kutató
  elsődleges épület mellett a gomb él, és az egység a legrövidebb sorba kerül;
  egy kijelölt laktanyánál minden a régi; `smoke:input` 5/5; a build JS-csomagja
  0,84 MB gzip; konzolhiba nélkül. A független átnézés fontos hibát nem talált.

### M35 — Kezelhetőség XII: tétlen katonák és a falusiak önvédelme
Ág: `feat/M35-idle-army-villager-defence` (az M34 ágára épült; a PR #39 azóta
merge-elve). Változat: kiadatlan. A tulajdonos 2026-12-17-én „#39 merge,
folytasd a fejlesztést.”-tel a következő lépést kérte; a scope Claude döntése
(az M26–M27 „Nem része: a falusiak önvédelme” pontja, és a tétlen falusi
billentyű katonai párja), a tulajdonos felülírhatja. Mindkettő csak az élő meccs
emberi játékosára hat (az M26 `EngageSystem`-je, illetve egy billentyű), így az
AI-meccsek, a szimulációk és a körmérkőzés bitre változatlanok. Mentési
változás nincs (`schemaVersion` 20 marad: az `engage` komponens már mentett). Az
M26 és az M27 „Nem része: a falusiak önvédelme” pontja ennyiben módosul.
- **Tétlen katonák** (Claude döntése): a „Tétlen falusi” billentyű (alapból `.`)
  `Shift`-tel a következő tétlen saját harcoló egységet (az M26 `isFighter` és
  `isIdle` szabálya: nincs parancsa, nem mozog; hajó is) jelöli ki, körben,
  azonosító szerint, és a kamerát rá igazítja; ha nincs, magyar értesítés
  („Nincs tétlen katona”). Új billentyű nincs (minden betű foglalt), így a
  beállítás-blob sem változik. A haldokló és a hajóban utazó egység kimarad.
- **A falusiak önvédelme** (Claude döntése): az ember tétlen falusija (az
  `isIdle` szabálya: nem gyűjt, nem épít, nem javít, nem mozog; üres kézzel)
  `AUTO_ENGAGE.scanMs` időnként keres egy ellenséges **egységet**
  `AUTO_ENGAGE.villagerRadius` mezőn belül (az M26 szabályai: látott, nem
  szövetséges, nem fegyverszünet alatti, nem haldokló, megtámadható), és a
  legközelebbit megtámadja; épületre nem indul. A póráz
  `AUTO_ENGAGE.villagerLeash` mező; utána visszamegy oda, ahol a harcot kezdte,
  és `AUTO_ENGAGE.leashCooldownMs` ideig nem keres újra (mint a katonáknál). A
  dolgozó falusi nem áll meg (a munkája a játékos döntése), és harci állása
  nincs (az állás-gombok továbbra is csak harcoló egységnél látszanak).
- **UI:** a beállítások Irányítás lapja és az irányítás-kártya (M33) a
  `Shift`-es változatot mutatja; minden szöveg a `hu.ts`-ben, a számok
  (`AUTO_ENGAGE`) a `constants.ts`-ben.
- **Tesztek:** tétlen katona (körbejárás, csak saját, csak tétlen harcoló, a
  falusi és a dolgozó katona nem, nincs tétlen → értesítés, a `Shift` nélküli
  lenyomás a falusit adja); falusi önvédelem (a mellé lépő ellenséges egységet
  megtámadja; épületet, ködben lévőt, szövetségest, fegyverszünet alattit és a
  sugáron kívülit nem; a dolgozó falusi nem; póráz és visszatérés; csak a
  megadott játékosra hat); a szimulációk változatlanok.
- Nem része: a falusiak menekülése, harang (garrison), a dolgozó falusi
  önvédelme, átállítható tétlen-katona billentyű, az AI falusijai.
- Keret (10.): az M34 keretei (új textúra nincs).
- **Állapot (2026-12-29):** kész. Tétlen katonák: `nextIdleFighter`
  (`src/scenes/game/idleVillager.ts`), a `Shift` a tétlen falusi billentyűn
  saját körben jár; az irányítás-kártya „Shift+.” sora a billentyű átkötését
  követi. Önvédelem: `isDefendingVillager` és `selfDefenceLeash`
  (`src/game/engage.ts`), az `EngageSystem` a tétlen falusit is vizsgálja;
  `AUTO_ENGAGE.villagerRadius` 2, `villagerLeash` 3. Claude döntése a független
  átnézés után: a nyersanyagot cipelő falusi nem védekezik (a gyűjtő rendszer a
  lerakóhely felé húzná el a harcból). Ismert, elfogadott viselkedés: egy a
  sugár szélén portyázó, majd elfutó ellenség ki-be csalogathatja a tétlen
  falusit (mint a katonákat). A mentési séma 20 marad, az AI-kód érintetlen. A
  teljes tesztcsomag 4774 teszt (a javítás után a két érintett fájl 37 teszt).
  Böngésző (5196, fej nélküli Chrome, 1280×720, *A domb* küldetés): a
  `Shift`+`.` a két tétlen katonát körben jelöli ki, a `.` továbbra is a
  falusit; egy mellé tett ellenséges felderítőt a tétlen falusi megüt (45 → 36
  életerő), 3 mezőnyi üldözés után visszafordul; `smoke:input` 5/5; a build
  JS-csomagja 0,84 MB gzip; konzolhiba nélkül.

### M36 — Városharang: a falusiak menedéke a városházán
Ág: `feat/M36-town-bell` (a `main`-ből, a PR #40 merge-e után). Változat:
kiadatlan. A tulajdonos 2026-12-20-án „Merge majd M36”-tal a következő lépést
kérte; a scope Claude döntése (az M35 „Nem része: a falusiak menekülése, harang
(garrison)” pontja), a tulajdonos felülírhatja. Csak az emberi játékos
parancsára indul (az AI nem húzza meg a harangot), így az AI-meccsek, a
szimulációk és a körmérkőzés bitre változatlanok. Az M35 „Nem része: a falusiak
menekülése, harang” pontja ennyiben módosul.
- **Harang** (Claude döntése): a kijelölt saját, kész városháza
  kijelölés-paneljén egy „Harang” gomb (billentyű nincs: a szabad betűk
  elfogytak). Lenyomására a városháza lábnyomától `BELL.radius` mezőn belüli
  minden saját falusi (a haldokló és a hajóban utazó nem) abbahagyja, amit
  csinál, és a hozzá legközelebbi saját, kész, nem haldokló városházába indul,
  amelyben még van hely (`BELL.capacity`, a már bent lévők és az odatartók
  együtt). Ha egyikben sincs hely, a falusi dolgozik tovább. Magyar értesítés:
  hány falusi indult menedékbe (vagy hogy nincs hely).
- **Menedék:** a városháza mellé (a lábnyom körüli gyűrűre) érő falusi eltűnik
  a városházában, egészen, mint a hajó rakománya (M14, a `cargo` komponens; a
  cipelt nyersanyag nála marad). Bent nem látszik, nem sebezhető, nem
  gyógyul, a népességbe beleszámít. Ha az odatartó falusi célja megtelik vagy
  elpusztul, a következő szabad városházát keresi; ha nincs, visszamegy
  dolgozni. A játékos bármely új parancsa az odatartó falusinak a menekülést
  törli.
- **A városháza lő** (Claude döntése): amíg legalább egy falusi bent van, a
  városháza lő, mint a torony és az erőd (M17, a lábnyom közepétől):
  szúrósebzése `BELL.pierceBase + floor(bent / BELL.pierceEvery)`, lőtávja
  `BELL.range`, a tornyok újratöltési idejével; a fegyverszünet alatt nem lő.
  Üresen nem lő (a mai városháza).
- **Vége a riadónak:** amíg a városházában vagy felé tartó falusi van, a gomb
  helyén „Vége a riadónak” áll; lenyomására a bent lévők a lábnyomhoz
  legközelebbi szabad mezőkre lépnek ki, az odatartók megállnak, és mindegyik
  folytatja, amit a harang előtt csinált (gyűjtés ugyanabból a lelőhelyből,
  építés ugyanazon az alapon, javítás ugyanazon az épületen), ha a cél még
  megvan; különben tétlen. A kijelölés-panel sora: „Menedékben: n / 10”.
- **Ha a városháza elesik** (lerombolják, a játékos törli, vagy a
  Királygyilkosban összedől): a bent lévők nem halnak meg, hanem kilépnek a
  szabad mezőkre (tétlenül). A pontszám ettől nem változik.
- **Mentés:** `schemaVersion` 21, migrációval, valódi v20-mentéssel; új mentett
  komponens: `shelter` (a cél városháza és a folytatandó munka; a bent lévőnél
  is megmarad). A városháza `cargo`-ja és a lövése a meglévő mentett mezőkből
  áll vissza.
- **UI:** minden szöveg a `hu.ts`-ben, a számok (`BELL`) a `balance.ts`-ben.
- **Tesztek:** a harang (csak a sugáron belüli saját falusik, a legközelebbi
  szabad városháza, a hely korlátja az odatartókkal, teli városházáknál dolgozik
  tovább, haldokló és hajóban lévő nem, csak saját kész városháza); a menedék
  (eltűnés, a cipelt nyersanyag megmarad, népesség, a cél elpusztulása vagy
  megtelése, új parancs törli); a lövés (bent lévők szerinti sebzés, üresen és
  fegyverszünet alatt nem); a vége a riadónak (kilépés szabad mezőre, a munka
  folytatása, eltűnt cél után tétlen); az elesett városháza kiengedi őket; a
  tétlen falusi és az önvédelem a menekülőt nem tekinti tétlennek; mentés
  oda-vissza menet közben és bent lévőkkel, v20 → v21 migráció; a szimulációk
  változatlanok.
- Nem része: harang az AI-nak, billentyű, menedék más épületben (torony,
  kolostor), katonák a városházában, harang az egész térképre, a falusiak
  menekülése harang nélkül, a Falusiak panel menedék-sora.
- Keret (10.): az M35 keretei (új textúra nincs; a nyíl a meglévő lövedék).
- **Állapot (2026-12-30):** kész. `src/game/bell.ts` (`ringBell`, `nearestShelter`,
  `workOf`, `resumeWork`, `releaseShelter`, `ejectShelter`, `shelterAttacker`) és
  `src/ecs/systems/BellSystem.ts` (az odatartók gyalogútja a lábnyom gyűrűjéig,
  beköltözés a `cargo`-ba, új cél a megtelt vagy elesett városháza helyett, a
  lövés és a látótáv a bent lévők szerint); a városháza lövő épület
  (`isShootingBuilding`), a lövést a meglévő `TowerCombatSystem` és
  `CombatSystem` adja. `BELL`: 20 mező, 10 hely, szúrás 2 + bent lévők / 2,
  lőtáv 6, 2 s újratöltés. Claude döntése a böngészős próba után: a bent lévő
  falusik nem látnak, a városháza saját látótávja (4, a sarkától) pedig kisebb a
  lőtávnál, így a városháza nem lőtt a ködben álló ellenségre; amíg van bent
  valaki, a látótáva `BELL.sight` (8, mint az erődé), üresen a régi. A
  `kill.ts` a rakományt csak egységgel (hajóval) veszti el; az elesett városháza
  bent lévőit a `BellSystem` engedi ki. `schemaVersion` 21 valódi v20-mentéssel.
  Az AI-kód érintetlen: a `BellSystem` csak a harang után nyúl entitáshoz (a
  független átnézés is ellenőrizte), a szimulációk változatlanul zöldek. A
  független átnézés után javítva: az elesett, bent lévőkkel teli városháza felé
  tartó falusik tétlenek maradtak (most a következő szabad városházába mennek),
  és ha az elesett városháza 20 gyűrűn belül nem talált szabad mezőt, a bent
  lévők vele együtt eltűntek volna (most a térkép bármely szabad mezőjére
  léphetnek ki). Ismert, elfogadott korlátok: a kilépő falusi a legközelebbi
  járható mezőre kerül, akkor is, ha az fallal elzárt (mint a hajó
  kirakodásánál); a harang előtti építési sorból csak az aktuális alap folytatódik.
  Böngésző (5196, fej nélküli Chrome, 1280×720, *A domb* küldetés): a
  városháza paneljén a „Harang” gomb, lenyomására „Megszólalt a harang: 3
  falusi menedékbe indul”, a három falusi bent, „Menedékben 3 / 10”, a népesség
  3/5 marad; egy 4 mezőre tett ellenséges kardforgatót a városháza lövi (40 → 34
  életerő 5 s alatt); a „Vége a riadónak” mindhármat kiengedi, a gomb újra
  „Harang”; `smoke:input` 5/5; a build JS-csomagja 0,84 MB gzip; konzolhiba
  nélkül. A teljes tesztcsomag 4797 teszt (3 kihagyott).

### M37 — Időjárás és évszakok
Ág: `feat/M37-weather-seasons` (a `main`-ből, a PR #41 merge-e után). Változat:
kiadatlan. A tulajdonos 2026-12-27-én a négy felkínált grafikai irányból az
„Időjárás és évszakok”-at választotta; a részletek Claude döntései, a
tulajdonos felülírhatja. **Csak megjelenés:** a játékmenet (mozgás, látótáv,
gyűjtés, harc), az AI, a szimulációk és a körmérkőzés bitre változatlanok. A
3.5 („minden lapos”) érvényes: a hó csak szín, nem domborzat.
- **Évszakok** (Claude döntése): tavasz → nyár → ősz → tél körben, egyenként
  `SEASONS.lengthMs` (15 játékperc) ideig, így egy 60 perces meccs mind a
  négyet mutatja; két évszak között `SEASONS.blendMs` (60 s) áttűnés. Az
  évszak a játékidőből és a kezdő évszakból számolódik (tiszta függvény,
  `src/game/seasons.ts`), külön állapota nincs. A napszak-ciklus (12 perc)
  ettől független.
- **Beállítás:** a beállítóképernyő új „Évszak” sora: *váltakozó*
  (alapértelmezett, tavasszal indul) / *tavasz* / *nyár* / *ősz* / *tél*
  (rögzített). A kampány küldetései és a régi mentések *nyár* rögzítéssel
  futnak, így pontosan úgy néznek ki, mint eddig (Claude döntése).
- **Terep és fák évszaka** (Claude döntése: GPU-n, újrafestés nélkül, mert a
  terep-darabok egyszer sülnek, és egy 128×128-as térképen ~95 MB-ot tesznek
  ki): a terep-darabok és a fák egy, a fényezett csővezetékből (`IsoLightPipeline`)
  származó évszak-csővezetékkel rajzolódnak, amely egy színátalakítást
  alkalmaz a „zöld” képpontokra: tavasszal élénkebb zöld és virágszín, nyáron
  változatlan (a mai kép), ősszel sárga–rozsda–barna (a fáknál foltokban,
  világtérbeli zajjal, hogy ne legyen egyszínű), télen fehér hótakaró a
  füvön zajos szegéllyel, a tűlevelűeken havas foltok, a lombhullatók
  kopaszabbak (sötétebb, szürkésbarna). A víz télen hidegebb, szürkéskék
  (jégpáncél és befagyás nincs: a hajózás nem változik). A gyorsítótárak és a
  textúrák nem duplázódnak.
- **Hó a tetőkön** (Claude döntése): télen az épületekre egy hó-réteg kerül,
  a meglévő sérülés-réteg (`damageTextures.ts`) mintájára: a festő a tető
  körvonalaiból (`recordRoof`) fehér, enyhén árnyalt havat fest, fél
  felbontásban, sziluettenként egyszer (a csapatszínek közösek), korlátos
  LRU-gyorsítótárban (`SNOW_OVERLAY.max`), és a forrás textúra
  felszabadulásakor eldobódik. Áttűnéskor az átlátszósága fokozatos. Falakra,
  a Csodákra és az egyedi épületekre is.
- **Időjárás** (Claude döntése): eső, zivatar (eső villámlással: rövid
  képernyő-felvillanás és távoli mennydörgés), havazás (csak télen, eső helyett),
  köd (gomolygó, félig átlátszó, képernyőn úszó fátyol) és derült. Az időjárás
  a meccs magjából és a játékidőből determinisztikus menetrend
  (`src/game/weather.ts`): `WEATHER.spellMs` hosszú szakaszok, évszakonként
  más valószínűséggel (nyáron több derült és zivatar, ősszel köd és eső, télen
  havazás), `WEATHER.fadeMs` áttűnéssel; mentést nem igényel. Esőben és ködben a
  környezeti fény kicsit tompább (a `LightManager` szorzója). A részecskék a
  kamera nézetét követik, a világ fölött és a köd-réteg (fog of war) alatt,
  fényezetlenül, korlátos számmal (`WEATHER.maxDrops`). Hang: procedurális eső-
  és szélzaj, mennydörgés (a meglévő `AudioManager` SFX-csatornáján).
- **HUD:** az óra mellett egy kis jel és felirat („Ősz · eső”); súgóban az
  évszak hátralévő ideje.
- **Kikapcsolható** (Claude döntése): a beállítások Megjelenítés lapján
  „Időjárás-effektek: be / ki” (`localStorage`, alapból be). Kikapcsolva nincs
  részecske, felvillanás és fénytompítás; az évszak színei maradnak.
- **Mentés:** `schemaVersion` 22, migrációval, valódi v21-mentéssel: a
  `GameSetupConfig` új mezője `season` (régi mentés: `summer`). Az évszak és
  az időjárás a játékidőből, a magból és ebből számolódik vissza.
- **UI:** minden szöveg a `hu.ts`-ben; a számok (`SEASONS`, `WEATHER`,
  `SNOW_OVERLAY`, a színátalakítás paraméterei) a `visual.ts`-ben, mert csak
  megjelenést szabályoznak.
- **Tesztek:** az évszak-függvény (sorrend, hossz, áttűnés, rögzített évszak,
  kezdő évszak); az időjárás-menetrend (determinisztikus, a havazás csak télen,
  évszakonkénti gyakoriság nagy mintán, áttűnés); a színátalakítás paraméterei
  (nyáron azonosság, a többi évszak folytonos); a hó-réteg festője (csak a tető
  képpontjain, a vásznon belül, determinisztikus, a csapatszín-változatok
  közösek, LRU-korlát, felszabadulás); a beállítás-blob régi formában; a
  beállítóképernyő modellje; mentés oda-vissza és v21 → v22 migráció; a
  kampány beállítása nyár; a szimulációk és a rajz-rögzítések változatlanok.
- Nem része: játékmenet-hatás (lassabb mozgás hóban, kisebb látótáv ködben),
  befagyó víz, domborzat, szél iránya a lövedékeken, évszakonként újrafestett
  terep vagy épület, éjszakai hóesés-világítás, a minimap évszak-színe.
- Keret (10.): szárazföldön ≤ 256 MB, tengeres térképen ≤ 400 MB textúra
  (az M21–M22 legrosszabb esetei: Királygyilkos `distinct6 --trade` ~248–258 MB
  elfogadott szélső eset, `naval6 --ships --trade` 396,5 MB): a hó-rétegek és a
  részecske-textúrák együtt legfeljebb `SNOW_OVERLAY.max` fél felbontású réteg +
  < 1 MB; mérve télen, havazásban a `scripts/perf/texmem.mjs`-szel. Képkocka-CPU:
  a 96×96, 4 játékosos eset p95-e havazásban és zivatarban legfeljebb 1 ms-mal
  nő; JS-bundle < 2 MB gzip.
- **Állapot (2027-01-02):** kész, egy keret-túllépéssel (lásd lent: képkocka-CPU).
  Évszak és időjárás: `src/game/seasons.ts` (`seasonAt`, áttűnés smoothstep-pel,
  a nem véges idő 0), `src/game/weather.ts` (`weatherAt`: szakaszonként a magból
  és a szakasz sorszámából húzott időjárás, a szakasz elejének évszakával;
  gyakoriság tavasszal / nyáron / ősszel / télen derült .45/.6/.3/.4, eső
  .35/.15/.3/0, zivatar .05/.2/.05/0, havazás csak télen .4, köd .15/.05/.35/.2),
  `src/game/seasonGrade.ts`, `src/game/weatherFx.ts` (tiszta paraméterek,
  determinisztikus villámlás 7 s-os játékidő-szeletekben). Színátalakítás:
  `src/iso/art/lighting/isoLightFrag.ts` és két évszak-csővezeték (`IsoLightSeason`
  a terepnek és a szirteknek, `IsoLightSeasonFoliage` a fáknak és bokroknak —
  Claude döntése: egy árnyaló nem tudja megkülönböztetni a terep és a lomb
  képpontjait); nyáron a régi csővezeték fut, a kép bitre a régi, és a tétlen
  évszak-csővezetékek nem dolgoznak (`seasonGate.ts`). `SeasonDirector` és
  `MatchWeather` (`src/scenes/game/`) köti be a meccsbe; a menü, a bemutatók, a fej
  nélküli meccs és az AI nem importálja. Hó a tetőkön: a festő a tető-lapokat
  naplózza (`lighting/roofFaces.ts`), `art/snowOverlayArt.ts` (fél felbontás, 2×2
  részminta, a később festett lap takar), `iso/snowTextures.ts` (`snow~<sziluett>`,
  a csapatszín-változatok közösek, LRU 24, a forrás normal map-jét kölcsönzi),
  `BuildingSnow`; a festés folytatható, képkockánként `SNOW_OVERLAY.paintBudgetMs`
  (1,5 ms) időkeretben (Claude döntése az átnézés után: egy teljes festés Node-ban
  akár 50 ms volt), és amikor a hó 0-ra fogy, minden réteg felszabadul (nyáron
  nincs `snow~` textúra). Időjárás: `iso/art/weatherArt.ts`, `WeatherFxSystem`
  (közös részecske-keret ≤ `WEATHER.maxDrops` 600, köd-fátyol, villámlás,
  fénytompítás a `LightManager.setAmbientScale`-lel), `audio/WeatherAudio.ts`
  (eső- és szélzaj hurokban, mennydörgés), „Időjárás-effektek” kapcsoló, HUD-jel
  (`ui/panels/SeasonChip.ts`), fejlesztői `window.__weather(fajta)`.
  `schemaVersion` 22 valódi v21-mentéssel; a hibás `season` beállítás
  „váltakozó” lesz, a kampány és a régi mentés „nyár”. Claude döntései: a
  kikapcsoló az időjárás hangját is elnémítja; az eső, a hó és a fátyol a
  térkép rombuszára vágva (nem rajzol a térképen kívüli ürességre); az eső és a
  hó a világhoz rögzített részecske a kamera nézetében; betöltéskor a már elmúlt
  villám nem ismétlődik; az időjárás a canvas-rajzolón is látszik, a szín és a
  hó ott nem. Mérve (`scripts/perf/`, 1280×720): JS-bundle **0,86 MB** gzip.
  Textúra (swiftshader; a `texmem.mjs --winter` télen, havazásban indul, a hat
  városházát meglátogatja, majd a hó-gyorsítótárat a 24 legnagyobb épület-sziluett
  rétegével tölti fel — a legrosszabb eset; az új `--tour` ugyanezt teszi tél
  nélkül, az egyenlő idejű összevetéshez): `distinct6` 195,4 → **199,6 MB**
  (a 24 hó-réteg 4,2 MB, a részecske-textúrák 0,3 MB minden évszakban);
  `naval6 --ships --trade --winter` **395,0 MB** ≤ 400 (hó 3,5 MB). Ugyanaz
  `--tour`-ral, tél nélkül, **403,8 MB** — a túllépés nem a hóé: a hosszabb
  (~5 perces) mérés alatt a Nehéz AI-k újabb egységlapjai (lándzsás 5,5, szerzetes
  3,3, számszeríjász 3,3 MB…) is betöltődtek; a régi, rövidebb protokollal ugyanebben
  a munkamenetben 391,6 MB (tél nélkül) és 387,6 MB (télen, a feltöltés nélkül 4
  réteggel). **A tengeres eredmény (395,0 ≤ 400) a keret szélén áll, és nincs
  egyenlő feltételű párral igazolva:** az egyetlen azonos protokollú pár (télen
  395,0, tél nélkül 403,8) a hosszabb futás AI-egységlapjai miatt nem vethető
  össze; a hó és az időjárás része a textúra-összesítő szerint ~4,5 MB (4,2 +
  0,3), a tengeres forgatókönyv futásonkénti szórása viszont nagyobb, mint a
  tartalék (M21: 396,5). A `SNOW_OVERLAY.max` nem változott. Képkocka-CPU (`frametime.mjs`, `medium4`, fej
  nélküli Chrome GPU-val, 1 játékperc bemelegítés 4×-en és 15 s 16×-on az
  áttűnéshez, majd 30 s mintavétel ~5,7 játékpercnél; az új `--season`,
  `--weather` és `--onset` kapcsolókkal; ismétlésenként a p95): nyár, derült 7,4 /
  8,5 / 8,5 / 7,8 / 6,9 / 6,9 ms (medián 7,6); tél, havazás 11,9 / 9,5 / 8,7 / 9,9
  (medián 9,7); tél, zivatar 11,3 / 9,8 / 10,1 / 9,9 (medián 10,0); bontás: tél
  derülttel (csak a színátalakítás és a hó) 8,6 / 8,4, nyár havazással (csak a
  részecskék) 8,2 / 8,6; a tél kezdete (`--onset`: 2 s-onként minden hó-réteg
  újrafestése) 8,3 / 8,1 — a festés-hullám nem látszik, ezért a
  `paintBudgetMs` 1,5 maradt. **A p95 a fej nélküli mérésben havazásban kb. +2,
  zivatarban kb. +2,4 ms-mal nő, a +1 ms-os keret fölött;** a színátalakítás és a
  részecskék kb. 0,8–0,9 ms-mal járulnak hozzá, a képkockák száma 30 s alatt
  ~470-ről ~330–400-ra esik (a GPU kitöltése: évszak-árnyaló, részecskék). A
  fej nélküli Chrome ~11–16 képkockát rajzol másodpercenként, és ugyanazon
  feltétel ismétlései között ±2 ms a szórás; a medián képkocka (p50) egy rövid
  próbában minden feltételben 0,8 ms, a rajzhívások száma télen nem nő (55 → 46).
  Valódi Chrome-ablakban mérendő (mint az 1.0 kiadási feltétele, 2. pont); ha ott
  is túllép, a `WEATHER.maxDrops` csökkentése vagy az évszak-árnyaló zajának
  egyszerűsítése a következő lépés (tulajdonosi döntés). **Claude döntése:** a grafika (évszak-
  színátalakítás, tetőhó, részecskék) változatlan marad, mert a grafikai minőség
  az első; a fej nélküli +2,1 / +2,4 ms a +1 ms-os célt nem teljesíti, de a
  legrosszabb p95 (10,0 ms) jóval a 60 FPS-hez tartozó 16,7 ms alatt van; a
  valódi Chrome-ablakos mérés dönt, és ha az is túllép, a `WEATHER.maxDrops`
  csökkentése vagy az évszak-árnyaló zajának egyszerűsítése a tulajdonos döntése. A teljes tesztcsomag
  4905 teszt (3 kihagyott), `smoke:input` 5/5, a szimulációk és a
  rajz-rögzítések változatlanok. Ismert, nyitva hagyott apróságok: a forrás
  visszaolvasása (`getImageData`) egy egységként fut (swiftshaderen 6–28 ms, GPU-n
  0,3–0,8 ms); ha egy nézetben 24-nél több különböző sziluett látszik, a használt
  rétegek a keret fölé is mehetnek (használtat az LRU nem dob el); a kopasz fák
  árnyéka és kijelölési alakja a nyári sprite-é; a canvas-rajzolón nincs hideg víz;
  havazásról esőre váltáskor a pelyhek néhány másodpercig a keret fölött élnek;
  derült időben halk szélzaj szól; újra bekapcsolt effekteknél egy elmúlt villám
  egyszer felvillanhat; a `GameScene.ts` 502 soros; a kinézetet csak fej
  nélküli képernyőképek ellenőrizték (tesztjáték kell).

### M38 — Élő világ: vadak, madarak, halak
Ág: `feat/M38-living-world` (a `main`-ből, a PR #42 merge-e után). Változat:
kiadatlan. A tulajdonos 2026-12-27-én („Merge majd folytassuk a következő
lépéssel.”) a következő lépést kérte; a scope Claude döntése (a felkínált
nehéz grafikai irányok közül a többi tulajdonosi döntést kér: a domborzat a 3.5
módosítását, a népenkénti hajó- és királygrafika a 400 MB-os vízi keret emelését,
a gazdagabb egység-animáció ugyanezt), a tulajdonos felülírhatja. **Csak
megjelenés:** a vadak, a madarak és a halak nem ECS-entitások, nem
kijelölhetők, nem vadászhatók, nem állják el az utat, és nem kerülnek a
mentésbe; a játékmenet, az AI, a szimulációk és a körmérkőzés bitre
változatlanok. A vadászat (4.6 „vadról”) későbbi, játékmenetet érintő lépés.
- **Szarvascsordák** (Claude döntése): a térkép magjából, a játék
  véletlengenerátorától független, saját generátorral
  (`src/game/wildlife.ts`, tiszta függvény) meccsenként `WILDLIFE.herds`
  méret szerint (kicsi / közepes / nagy) csorda, egyenként 3–5 szarvas (egy
  bika agancsos, a többi tehén), füves mezőn, erdő szélén, legalább
  `WILDLIFE.startClearTiles` mezőre minden kezdőhelytől, járható, épület
  nélküli mezőn. Viselkedés (tiszta állapotgép, valós képkocka-időtől
  független játékidőben, a játéksebességgel): legel (fej lent), áll, lassan
  kószál az otthona `WILDLIFE.homeRadius` sugarú körében; ha bármely játékos
  egysége `WILDLIFE.fleeTiles` mezőn belülre ér, a csorda elfut ellentétes
  irányba (vágta), majd megnyugszik, és később visszaszivárog. Csak a
  járható, épülettel nem foglalt mezőkre lép (a térkép járhatósága, útkeresés
  nélkül, mezőről mezőre); ha az otthonára épület kerül, új otthont keres a
  közelben.
- **Madarak** (Claude döntése): kis rajok (5–9 madár) a kamera nézetében:
  szárazföldön varjak, amelyek egy erdőfolt fölül felröppennek, ha egység lép
  az erdő szélére, és időnként átszállnak a képen; tengeres térképen a víz
  fölött sirályok körözve. A madár a világ fölött repül, a földön halvány
  árnyékkal; szárnycsapás-animáció. Télen ritkább, zivatarban és havazásban
  nincs (az M37 időjárásából).
- **Halak** (Claude döntése): a látható halrajok (`TERRAIN.fish`) fölött
  időnként egy hal kiugrik (ív, csobbanás-gyűrű, néhány csepp).
- **Grafika:** procedurális, a meglévő egység-rig eszközeivel: a szarvas a
  ló-rigből (`units/horse.ts`) származó, karcsúbb, hosszabb nyakú test,
  agancs a bikán, pettyezett nyári bunda (télen szürkésebb, az M37 évszakából);
  8 irány, legelés (2), lépés (6) és vágta (6) képkocka, egyetlen közös lap
  bikának és tehénnek (nép és csapatszín nélkül), igény szerint, az első látott
  szarvasnál sül. A madár és a hal kis rajzolt képkockasor. Fényezés a
  világéval egyező (Light2D), a köd (fog of war) alatt: csak a játékos által
  **éppen látott** mezőn látszik, a felderített, de nem látott mezőn nem.
- **Kikapcsolható** (Claude döntése): a beállítások Megjelenítés lapján
  „Élővilág: be / ki” (`localStorage`, alapból be). Kikapcsolva semmi nem
  fut és nem sül.
- **Mentés:** nincs változás (`schemaVersion` 22 marad). Betöltéskor a csordák
  otthonai a magból ugyanott vannak, a pillanatnyi helyük újraindul.
- **Hol fut:** csak az élő meccsben (`SystemRunner`); a menü, a bemutatók, a
  fej nélküli meccs és az AI nem importálja. Minden szöveg a `hu.ts`-ben, a
  számok (`WILDLIFE`, `BIRDS`, `FISH_JUMP`) a `visual.ts`-ben, mert csak
  megjelenést szabályoznak.
- **Tesztek:** a csorda-elhelyezés (determinisztikus, a magtól függ és a játék
  véletlenétől nem, járható füves mező, távol a kezdőhelyektől, méretenkénti
  szám); az állapotgép (legelés, kószálás a körön belül, menekülés a közeli
  egységtől és megnyugvás, foglalt mezőre nem lép, épület az otthonon →
  új otthon); a madár-rajok (időjárás és évszak szerinti gyakoriság, erdő
  melletti egységre felröppenés, sirály csak vízen); a halugrás (csak látott
  halrajon); a szarvaslap (minden képkocka megfesthető, a vásznon belül,
  determinisztikus); a beállítás-blob régi formában; a láthatóság (csak a
  látott mezőn); a szimulációk, a mentés és a rajz-rögzítések változatlanok.
- Nem része: vadászat, háziállatok (juh a farmon), ragadozók, a minimapen
  megjelenő vad, hang (madárfütty, szarvasbőgés), a vadak hatása az AI-ra vagy
  az útkeresésre, népenkénti állatfajták.
- Keret (10.): szárazföldön ≤ 256 MB, tengeres térképen ≤ 400 MB textúra (a
  vízi legrosszabb eset az M37-ben 395,0 MB): az élővilág textúrái együtt
  legfeljebb 2 MB, mérve a `scripts/perf/texmem.mjs`-szel. Képkocka-CPU: a
  96×96, 4 játékosos eset p95-e legfeljebb 0,5 ms-mal nő (fej nélküli
  mérés, a valódi Chrome-ablakos mérés a tulajdonosé, mint az M37-nél);
  JS-bundle < 2 MB gzip.
- **Állapot (2027-01-04):** kész, egy keret-kockázattal (lásd lent: a tengeres
  textúra-keret). Csordák: `src/game/wildlife.ts` (`placeHerds`: a térkép magja
  `WILDLIFE.salt`-tal, saját generátor, kicsi / közepes / nagy térképen 3 / 5 / 7
  csorda, 3–5 szarvas, füves mező az erdő szélén, 14 mezőre a kezdőhelyektől és
  12-re egymástól), `src/game/herd.ts` (`stepHerd`: legelés, állás, kószálás 5
  mezőn belül, menekülés 5 mezőnél közelebbi egység elől, megnyugvás 9 mező
  fölött, mezőről mezőre csak járható, épület nélküli mezőn; beépült otthonnál
  új otthon 8 mezőn belül, sikertelen keresés után `calmMs` szünettel). Madarak és
  halak: `src/game/birds.ts` (átszálló varjak, erdő széli egységre felröppenő
  raj, tengeren körző sirályok; télen 0,4-es szorzó, zivatarban és havazásban
  nincs; egyszerre legfeljebb `BIRDS.maxFlocks` 3), `src/game/fishJump.ts` (ív,
  a csobbanáskor induló gyűrű, cseppek). Grafika: `src/iso/art/units/deer.ts`
  (a ló-rig lábmodellje, karcsúbb test, hosszú nyak, nagy fül, fehér tükör fekete
  farokkal, pettyek, a bikán ágas agancs), `deerSheet.ts` (bika és tehén, 5
  irány tükrözéssel 8-ra, legelés 2 + lépés 6 + vágta 6, 140 képkocka; 460×624-es
  lap, fél méretű normal map, negyed méretű árnyék, 1 506 960 B), `DeerArt.ts`
  (az első látott szarvasnál sül), `sheetUpload.ts` (a `UnitArt`-tal közös
  feltöltő), `src/iso/art/wildlifeArt.ts` (madár- és halképkockák, ~49 KB).
  Bekötés: `src/ecs/systems/WildlifeSystem.ts`, `wildlife/BirdLayer.ts`,
  `wildlife/FishJumpLayer.ts`, `wildlife/wildlifeView.ts` (tiszta láthatóság és
  pásztázás); csak a `SystemRunner` hívja (a fej nélküli meccs, a menü és az AI
  nem importálja, ezt a `m37RenderSurface.test.ts` őrzi), „Élővilág” kapcsoló a
  Megjelenítés lapon (`settings.wildlife`, alapból be; kikapcsolva nincs
  elhelyezés, pásztázás, sütés és tervezés, a csordák állapota megáll),
  fejlesztői `window.__wildlife('herd' | 'stats')`. A mentési séma nem változott
  (22), a szimulációk és a rajz-rögzítések bitre azonosak. Claude döntései: a
  `WILDLIFE.scale` 0,82 → 0,8 (0,82-vel a lap 1,61 MB, a 1,6 MB-os célon túl);
  a szarvaslap sütése szét van osztva (az első látáskor ~8–15 képkocka, egy
  lépés legfeljebb ~3 ms, addig a szarvas rejtve; utána képkockánként
  `WILDLIFE.paintBudgetMs` 2 ms, csak amíg szarvas látszik); a szarvas a
  `LightManager.attachCaster`-rel vet árnyékot a nap irányába, mint az egységek
  (a 77 KB-os `wildlife_deer#shadow` ezért marad); a `stepHerd` minden képkockán
  lép (a 250 ms-os lépés vágtában ~0,7 mezős ugrást adna), a fenyegetések
  `WILDLIFE.scanMs`-enként (250 ms) pásztázódnak; a víz pásztázása a következő
  képkockára esik (egy képkockán legfeljebb egy pásztázás), a nézet mezőkeretére
  korlátos, és amíg a kamera ugyanazon a mezőkereten áll, az előző eredmény
  (halrajok, a sirályok tengere) megmarad, csak 8 pásztázásonként ellenőrzi újra; a madár és a hal `ART_SCALE`-en
  festett (varjú 20×14, sirály 24×14, hal 16×9 világpixel), a madár képernyőn
  nem lesz kisebb a világméret 0,7-szeresénél (`BIRDS.minScreenScale`), a sirály
  köre úgy tolódik, hogy a *rajzolt* madár legyen a víz fölött; a `forestInView`
  bemenet kimaradt (nem használta semmi); a téli szorzó által elutasított
  felröppenés is elhasználja a zóna 30 s-os várakozását (különben télen
  képkockánként újrasorsolódna); csak a játékos által látott, képernyőn lévő
  egység riaszt varjat (rejtett felderítő nem árulja el magát), és csak akkor,
  amikor új mezőre, az erdő szélére lép (az ott dolgozó favágó nem riaszt újra és
  újra); a meccs végén a szarvaslap a félbehagyott sütésnél is felszabadul. Mérve
  (`scripts/perf/`, 1280×720; az új `--wildlife` a csordát a képre hozza, megvárja
  a 140 képkockát és tengeren egy halugrást; a `--no-wildlife` a meccs előtt
  kikapcsolja a beállítást): JS-bundle **0,87 MB** gzip (M37: 0,86). Az
  élővilág textúrái a feltöltött méretükön **1,48 MB** (1 556 368 B, ≤ 2 MB); a
  `texmem` összeg szokása szerint, amely a fél méretű normal mapet is teljes
  méretben számolja (a Phaser `setDataSource` az albedó méretét adja, az
  egységlapoknál is), **2,31 MB**. Textúra (swiftshader, ugyanabban a
  munkamenetben): `distinct6` 164,9 → 171,6 MB (a többletből a szarvas 2,2, a
  hosszabb futás alatt épült falak 4,5 MB); `naval6 --ships --trade` élővilág
  nélkül **399,9 MB** (0,1 MB tartalék a 400-ból), élővilággal 393,9 MB, de ez a
  futás nem vethető össze: a 0,8-as nagyításnál 43 MB nem terep-textúra
  felszabadult (az okát nem vizsgáltuk); a 1,2-es nagyításon a nem terep-textúrák
  363,2 → 366,1 MB (szarvas 2,2, falak 0,5). **A tengeres legrosszabb eset a keret
  szélén áll:** az élővilág 1,5 MB-ja (az összesítő szerint 2,3) a 399,9 MB-os
  alaphoz adva ~401–402 MB volna; a forgatókönyv futásonkénti szórása (M37:
  391,6–403,8 MB) nagyobb ennél. Képkocka-CPU (`frametime.mjs`, `medium4`, fej
  nélküli Chrome GPU-val, 1 játékperc bemelegítés 4×-en, 30 s mintavétel, a
  csordával a képen, felváltva, ismétlésenként a p95): élővilággal 6,5 / 6,6 /
  7,1 / 7,1 ms (medián 6,85), nélküle 7,0 / 6,6 / 8,1 / 7,0 ms (medián 7,0) —
  **a különbség −0,15 ms, a +0,5 ms-os kereten belül**; átlag 2,47 / 2,51 ms
  (medián). A gép erősen terhelt volt (1 perces load 29–93), futásonként csak
  60–243 képkocka, ezért a szórás (±0,8 ms) nagyobb, mint a mért különbség; a
  `BIRDS.maxFlocks` és a `WILDLIFE.scanMs` nem változott. Tengeres térképen
  (`frametime.mjs --scenario inland4`: 96×96 Beltenger, 4 Nehéz játékos, Chrome
  for Testing GPU-val, 1 játékperc bemelegítés 4×-en, 30 s mintavétel, felváltva,
  1800 képkocka futásonként, 1 perces load 70–346): p95 élővilággal 1,3 / 1,3 /
  1,2 ms (medián 1,3), nélküle 1,2 / 1,3 / 1,1 ms (medián 1,2) — **+0,1 ms**;
  átlag 0,98 / 1,00 / 0,83, illetve 0,95 / 1,00 / 0,91 ms (medián 0,98 / 0,95).
  A mért nézetben (a csorda körül) nem volt látott tenger, így a víz
  pásztázása a 2 s-os újraellenőrzéssel futott, sirály és halugrás nem volt a
  képen. Ez a mérés más böngészővel készült, mint a fenti `medium4`, a kettő
  számai nem vethetők össze. A teljes tesztcsomag
  4990 teszt (3 kihagyott), `tsc` és `eslint` hibátlan, `smoke:input` 5/5 (az
  első két próba a terhelés miatt a 180 s-os időkorlátba futott). Nyitva hagyott
  apróságok: a tengeres textúra-keret (tulajdonosi döntés: elfogadja-e szélső
  esetként, mint az M21-ben, vagy a szarvaslap csökkenjen); a víz pásztázásának
  költségét látott tengerrel a nézetben (sirályokkal) frametime-mérés nem mérte; a beépült mezőről ugró szarvas egy
  képkockára eltűnik (nem úszik be); a madár-láthatósági szabályt csak a
  böngésző ellenőrizte; a kis élővilág-textúrák (~49 KB) a meccsek között
  megmaradnak; a sirályokat és a halugrásokat csak fej nélküli képernyőképek
  mutatták (tesztjáték kell).

### M39 — A mozgás és a munka nyomai
Ág: `feat/M39-tracks-work` (a `main`-ből, a PR #43 merge-e után). Változat:
kiadatlan. A tulajdonos 2026-12-28-án „Merge majd folytasd éjszaka, akár lehet
2 lépés is”-sel a következő lépést kérte; a scope Claude döntése, a tulajdonos
felülírhatja. A felkínált „csata és pusztulás látványa” nagy része már megvan
(`CombatFxSystem`: torkolattűz, füst, becsapódás, nyílvessző, perzselés;
`BuildingFxSystem`: füst, tűz, ledőlés, romhalmaz; `AmbientFxSystem`:
kéményfüst), ezért az M39 a valódi hiányokat pótolja. **Csak megjelenés:** a
játékmenet, az AI, a szimulációk, a körmérkőzés, a mentési séma (22) és a
rajz-rögzítések bitre változatlanok.
- **Hajók nyomvonala** (Claude döntése): a mozgó hajó mögött kétágú, V alakú
  habcsík, amely `TRACKS.wake.lifeMs` (1,25 s) alatt elhalványul, és orrhullám-fröccs; a
  méret a hajótípustól függ (halászhajó kicsi, fregatt nagy), a sűrűség a
  sebességtől. Álló hajónál nincs. A télen hidegebb víz színéhez igazodik
  (M37 évszak-áttűnés).
- **Por a mozgó lovasok és kocsik mögött** (Claude döntése): a mozgó lovas
  egység (az `isCavalry` osztály, a király és a kereskedőkocsi is) száraz
  szárazföldön kis porfelhőket hagy; esőben, zivatarban és havazásban nincs por
  (helyette télen hó-porzás). A gyalogos nem porzik.
- **Nyomok a hóban** (Claude döntése): télen (az évszak-áttűnés hó-súlya
  `TRACKS.snowMin` fölött) a szárazföldön mozgó egységek lábnyomot, a kocsik
  és az ágyú keréknyomot hagynak, amely `TRACKS.lifeMs` alatt elhalványul;
  egyszerre legfeljebb `TRACKS.max` nyom (a legrégebbi esik ki). A szarvasok
  (M38) is nyomot hagynak.
- **Munka közben** (Claude döntése): a fát vágó falusi mellől faforgács, a
  bányászó mellől kőpor és aranyszikra, a bogyót szedő és az arató mellől
  apró levél- vagy pelyvaszem pattan a munka ütemére; a halászhajó mellől
  csobbanás. Csak a nézetben, ritkítva (`WORK_FX.everyMs`), korlátos számmal.
- **Köd és láthatóság:** mindez csak az emberi játékos által éppen látott
  mezőkön jelenik meg (`fogData.isVisible`), és csak a kamera nézetében.
- **Kapcsoló** (Claude döntése): nincs új kapcsoló; a harci és az épület-effektek
  mintájára mindig él (olcsó, pooled részecskék és képek).
- **Felépítés:** egy új, csak a `SystemRunner` által hívott rendszer
  (`TrailFxSystem`) és tiszta, tesztelt döntési modulok (`src/game/tracks.ts`:
  mikor és hova kerül nyom vagy por; `src/game/workFx.ts`: a munka üteme); a
  számok egy új `src/config/visualTracks.ts`-ben (a `visual.ts`
  újraexportálja). A `m37RenderSurface.test.ts` `RENDER_ONLY` listája az új
  rendszert és rajzolóit is őrzi (a fej nélküli meccs, a menü és az AI nem
  importálja).
- **Tesztek:** a döntési modulok (hajó: mozgásban van, álló nincs, méret típus
  szerint; por: lovas és kocsi száraz időben, gyalogos nem, eső és hó alatt nem;
  hónyom: csak a hó-súly fölött, élettartam, a korlát a legrégebbit dobja;
  munka: ütem, csak a megfelelő munkán, ritkítás); ködben nincs semmi; a
  rajzolók textúrái determinisztikusak és a keretben maradnak; a szimulációk és a
  rajz-rögzítések változatlanok.
- Nem része: lábnyom sárban vagy homokban, épületek munka-animációja (forgó
  szélmalom, vízikerék), lengő zászló, új hang, hajó-fröccs ágyúlövéskor, nyom a
  minimapen, a fej nélküli meccs.
- Keret (10.): az új textúrák együtt ≤ 1 MB; a 96×96, 4 játékosos eset
  képkocka-CPU p95-e legfeljebb 0,5 ms-mal nő (fej nélküli mérés, ugyanazzal a
  protokollal mint az M38); JS-bundle < 2 MB gzip.
- **Állapot (2027-01-09):** kész. Rendszer: `src/ecs/systems/TrailFxSystem.ts`
  (csak a `SystemRunner` hívja), rajzolók `src/ecs/systems/trails/`
  (`PrintLayer`, `WakeLayer`, `WorkLayer`, `trailView`), döntések
  `src/game/tracks.ts` és `src/game/workFx.ts`, a textúrák
  `src/iso/art/trailArt.ts` (`trail_*` kulcsok), a számok
  `src/config/visualTracks.ts` (`TRACKS`, `WORK_FX`); fejlesztői kampó:
  `window.__trails('stats' | 'off' | 'on')`. A képernyőképek utáni hangolás
  (Claude döntése): nyom-alfa 0,75; teli készletnél a legrégebbi lábnyomok és hajónyom-ágak a keret 70 %-ától elhalványulnak (`pressureFrom`), így az újrahasznosított nyom sosem tűnik el teljes fénnyel; a hajónyom élettartama 1250 ms, két ága a
  tatnál `halfAngleDeg` 18°-ban nyílik (a Kelvin-hullám ~19,5°-át követve) és
  `widen` 2,4-szeresére szélesedik; orrfröccs legfeljebb 8 képkockánként
  (`sprayMaxPerFrame`); a `spreadPxPerSec` megszűnt (az ág oldalirányú sodródása
  a hajó saját képernyő-sebességéből és a szögből jön). Por csak a lovas
  egységeknél, a királynál és a kereskedőkocsinál van (az ágyú, amely csak
  keréknyomot hagy, nem porzik). Mérőeszköz (`scripts/perf/`, 1280×720): a
  `--tracks` (texmem és frametime) mozgó egységeket hoz a nézetbe
  (`bringTracks`: az embernek 4 lovag, egy kereskedőkocsi, egy ágyú, 4
  kardforgató, tengeres térképen egy halászhajó, egy gálya és egy fregatt is;
  egy oldalon futó időzítő 3 másodpercenként két, kb. 8 mezőre lévő mező között
  küldi őket; előbb a kamerát az ember városházára állítja), megvárja, amíg
  lábnyom, por vagy hajónyom él, és kiírja a `__trails('stats')` értékét; a
  `--no-trail-fx` ugyanazzal a meccsel, de kikapcsolt rendszerrel az
  egyenlő feltételű pár; a texmem a `trailMB`-t is kiírja. Lábnyomhoz tél kell
  (`--winter`, illetve `--season winter`). JS-bundle **0,86 MB** gzip (876 kB;
  M38: 0,87). A nyomtextúrák együtt **7072 B (0,01 MB)**, jóval az 1 MB-os
  keret alatt (a hajónyom, a por és a lábnyom egy kis közös vászon). Textúra
  (swiftshader, 1280×720, a gép terhelt volt, 1 perces load 14–30): `distinct6
  --winter` 199,7 MB → `--tracks` 216,5 MB, de a `--tracks --no-trail-fx` párja
  216,1 MB: a +16,4 MB a mérőeszköz behozott egységeié és a hosszabb futásé (a
  `distinct6`-ra nem bontottuk le), nem a nyomoké; a nyomok hozzájárulása a két
  futás közti különbség, **+0,4 MB** (zaj). `naval6 --ships --trade`: 391,5 MB → `--tracks`
  **403,0 MB** (`OVER` a 400 MB-ból), és a `--tracks --no-trail-fx` ugyanennyi,
  403,2 MB: a +11,5 MB a behozott lovag (7,2 MB) és ágyú (4,1 MB) egységlapja az
  embernek (a `--ships --trade` alapfutásban ezek a lapok nincsenek meg), a
  nyomtextúrák 0,01 MB-ja ebből nem látszik. Vagyis **a tengeres
  legrosszabb eset nyomokkal is 391,5 MB + 0,01 MB, a keretén belül**; a
  `--tracks` jelzés csak az 1,0-s nagyításon (403,0, illetve kikapcsolt rendszerrel
  403,2 MB; az 1,2-esen 398,2 MB) a mérőeszköz egységlapjai miatt lépi
  át a 400-at (a `texmem` kilépési kódja ilyenkor 1: ez a mérőeszköz
  következménye, nem a nyomoké). Ismert korlát: a `distinct6 --winter --tracks` texmem-futása a
  `bringTracks` javítása (a kamera az ember városházára áll) előtt készült, és a
  mozgók akkor nem voltak a nézetben (`prints` 0); az élő nyomokat a javított
  szkripttel csak a frametime-futások mutatták (220 lábnyom, 37 porfelhő). Képkocka-CPU
  (`frametime.mjs`, fej nélküli Chrome for Testing GPU-val, 1 játékperc
  bemelegítés 4×-en, 10 s várakozás a nyomokra, 30 s mintavétel, felváltva
  `--tracks` és `--tracks --no-trail-fx`, 3 pár, ~1790–1800 képkocka futásonként,
  1 perces load 16–25 a futások elején; ismétlésenként a p95): `medium4`,
  `--season winter` (220 élő lábnyom a keret telítésénél, 37 porfelhő,
  10 mozgó egység): nyomokkal 2,5 / 1,7 / 2,7 ms (medián 2,5), nélkül 2,2 / 2,2 /
  3,0 ms (medián 2,2) — **+0,3 ms**; átlag 1,13 / 1,25 / 1,31, illetve 0,95 /
  1,05 / 1,19 ms (medián 1,25, illetve 1,05: +0,2 ms). `inland4` (96×96 Beltenger,
  13 mozgó egység, köztük halászhajó, gálya és fregatt; 96–98 élő hajónyom, 31–33
  porfelhő; a kamera a hajókra állt): nyomokkal 2,1 / 2,2 / 1,8 ms (medián 2,1),
  nélkül 2,0 / 1,6 / 1,6 ms (medián 1,6) — **+0,5 ms**, a +0,5 ms-os keret szélén;
  átlag 1,32 / 1,49 / 1,23, illetve 1,22 / 0,91 / 1,00 ms (medián 1,32, illetve
  1,00: +0,3 ms). A mért p95 minden futásban 3,0 ms alatt volt; a futásonkénti
  szórás (±0,5 ms) akkora, mint a mért különbség, ezért a `TRACKS.max`,
  `TRACKS.wake.max` és a por `maxPerFrame` értéke nem változott. A teljes
  tesztcsomag 5045 teszt (3 kihagyott), `tsc` és `eslint src` hibátlan,
  `smoke:input` 5/5 (a `--chrome` Chrome for Testing-gel a terhelés miatt kétszer
  a 180 s-os időkorlátba futott, az alapértelmezett Chrome-mal lefutott).
  Nyitva hagyott apróságok: a 128×128-as, 6 játékosos legrosszabb esetben
  (`TRACKS.max` 220 lábnyom, 140 hajónyom) a képkocka-CPU-t nem mértük; valódi
  Chrome-ablakos 60 FPS-mérés (1.0 feltétel 2.) továbbra is a tulajdonosé; a
  kinézetet csak fej nélküli képernyőképek ellenőrizték (tesztjáték kell).

### M40 — Szél a lombokban
Ág: `feat/M40-wind` (az M39 ágára épül, amíg a PR #44 nincs merge-elve).
Változat: kiadatlan. A tulajdonos 2026-12-28-án „Merge majd folytasd éjszaka,
akár lehet 2 lépés is”-sel két lépést kért; ez a második, a scope Claude
döntése, a tulajdonos felülírhatja. A felhőárnyékok (`TileMap`) és a kéményfüst
már megvannak; a fák ma merev egészként billegnek a tövük körül (a CPU-n, a
`ForestLayer.drawRow`-ban), a bokrok mozdulatlanok, és ősszel sem hullik levél. **Csak megjelenés:** a játékmenet, az AI, a szimulációk, a körmérkőzés, a
mentési séma (22) és a rajz-rögzítések (festő-hash-ek) bitre változatlanok.
- **Ringó lombok** (Claude döntése): a merev billegés helyett a fák
  (`ForestLayer`) és a bokrok hajlanak: a csúcsukon enyhén ringanak, a tövük áll (csak a sprite felső része mozdul, a
  törzs alja nem csúszik el); fánként eltérő fázissal (a világbeli helyből), hogy
  ne mozduljon az erdő egy tömbben. A mozgás GPU-n, a csúcsárnyalóban történik,
  újrafestés és új textúra nélkül, a fény- és évszak-csővezetékekkel együtt (a
  nyári, régi csővezeték is ringat). A vetett árnyék és a kijelölési alak
  marad.
- **A szél ereje** (Claude döntése): az időjárásból jön (M37): derültben és
  ködben gyenge, esőben közepes, zivatarban erős, havazásban gyenge; az
  áttűnés az időjárás áttűnésével együtt halad (`WEATHER.fadeMs`). Egy közös
  széllökés-görbe (lassú hullám a térképen át) erősíti időnként, hogy hullámként
  fusson végig az erdőn. A szél iránya meccsenként rögzített (a magból), a
  lombok, a hulló levelek és az eső dőlése egy irányba mutat (az eső dőlése
  csak akkor, ha olcsón illeszthető — különben marad).
- **Hulló levelek** (Claude döntése): ősszel (az évszak-súly szerint, áttűnéssel)
  a nézetben lévő lombhullató fák alól sárga–rozsda–barna levelek hullanak és
  sodródnak a szél irányába, korlátos számmal (`WIND.leaves.max`); zivatarban
  több, havazásban és télen nincs. Csak a látott mezőkön, a kamera nézetében.
- **Kapcsoló** (Claude döntése): a hulló levelek az „Időjárás-effektek”
  kapcsolóhoz tartoznak (kikapcsolva nincs); a ringás mindig él, mint a
  felhőárnyékok, mert olcsó és nem takar semmit.
- **Felépítés:** tiszta, Phaser nélküli döntési modul (`src/game/wind.ts`: a
  szél ereje az időjárásból, a széllökés-görbe, az irány a magból, a ringás
  kitérése egy fára); a számok egy új `src/config/visualWind.ts`-ben (a
  `visual.ts` újraexportálja); a csúcsárnyaló-rész a meglévő csővezetékekben
  (`IsoLightPipeline` és társai); a levelek egy csak a `SystemRunner` által
  hívott rendszerben, a `m37RenderSurface.test.ts` `RENDER_ONLY` listáján.
- **Tesztek:** a szél ereje időjárásonként és áttűnéskor, a széllökés
  determinisztikus és korlátos, az irány a magból, a kitérés a tövön 0 és a
  csúcson a legnagyobb, a fánkénti fázis eltér; a levelek csak ősszel, a
  kapcsolóval, a korláttal, ködben (fog of war) nincs; a csővezeték-paraméterek
  (a ringás 0 szélben azonosság); a szimulációk és a rajz-rögzítések
  változatlanok.
- Nem része: fű ringása, a terep-darabok mozgása, zászlók, a szél hatása a
  lövedékekre vagy a hajókra, a minimap, hang (a szél zaja az M37-é).
- Keret (10.): új textúra legfeljebb 0,5 MB (a levelek); a 96×96, 4 játékosos
  eset képkocka-CPU p95-e legfeljebb 0,5 ms-mal nő (fej nélküli mérés, az M38–M39
  protokollja); JS-bundle < 2 MB gzip.
- **Állapot (2027-01-11):** kész, egy mérési megjegyzéssel (lásd a képkocka-CPU-nál).
  Szél: `src/game/wind.ts` (tiszta: `windStrength` az időjárásból és áttűnéséből,
  `windDirection` a magból, `swayDx` a kitérésre, széllökés-görbe), a számok a
  `src/config/visualWind.ts`-ben (`WIND`; a `visual.ts` újraexportálja): erő
  derült 0,25 / köd 0,15 / eső 0,55 / zivatar 1 / havazás 0,3, az irány ±50°-os
  kúpban a képernyő +x irányától, egy fa csúcsán a kilengés `lean` 0,09 + `bias`
  0,03 (a nyári, régi billegéssel azonos nagyságrend), két rezgés (1,1 és 3,1 rad/s,
  0,75 / 0,25 súllyal), a bokor `bushScale` 0,6, a széllökés `amp` 0,6, 900 px-es
  hullámhosszal. **A CPU-s forgatás megtalálása:** a spec írásakor azt hittük,
  hogy a fák mozdulatlanok; valójában a `ForestLayer.drawRow` merev egészként
  forgatta őket a CPU-n (a régi képlet a `cpuRotation`-ban maradt, tartaléknak).
  A fák most két egymásra rakott négyszöget kapnak (`treeQuads`: a törzs alja és a
  korona, `splitFrac` 0,42-nél osztva, a kitérés a magasság négyzetével nő, így a
  törzs alja áll és a felső rész hajlik), a bokor egyet (`SwayBush`); a hajlást
  a csúcsárnyaló végzi (`isoLightVert.ts`): a kitérést és a fázist a tint-effect és a
  textúra-index attribútumban viszi a csúcs (`WIND.tag` 8 + kitérés), az új
  textúra és újrafestés nélkül, a három fényezett csővezetékben (`IsoLightPipeline`
  és a két évszak-csővezeték); fény nélkül (`LIGHTING_ENABLED` hamis) és más
  csővezetéken a régi forgatás fut (`swayLightsActive`). Hulló levelek:
  `WindFxSystem` (a `SystemRunner` köti be, csak az élő meccsben), `wind/leafPlan.ts`,
  `wind/LeafLayer.ts`, `iso/art/leafArt.ts` (`wind_leaves`, 4 kocka, 11×7 világ-px sötét
  peremmel, 4928 bájt). Értékek (a kódban): `perSec` 16 (zivatarban `stormBoost` 2×,
  legalább `minWind` 0,35 szél), legfeljebb `max` 90 él, képkockánként
  `maxPerFrame` 3 új, élettartam 2,4–3,8 s, esés 36–80 px, sodródás 34 px/s,
  `spinDegPerSec` 90–260, billenés `tumbleRate` 4–7 rad/s, legalább `tumbleMin`
  0,4 magassággal (a 0,25-ös első érték mellett a levél túl sokszor állt élével a
  nézőnek, szikrának látszott); `holdSizeBelowZoom` 0,75 alatt a levél nő, hogy a
  képernyőn ugyanakkora maradjon (0,5-ös nagyításnál 1,5×); a látott lombhullató
  fák listáját `treeCacheMs` 250 ms-ig használja újra. **Claude döntései:** a
  levelek és a ringás **valós időben** járnak (a Phaser a részecskét is valós
  időben mozgatja, és a ringás órája is az), így 2× játéksebességnél a levelek
  nem gyorsulnak, de a lombbal egy ütemben maradnak; a levél a fája
  tövének során rajzolódik, így a korona mögé is, elé is kerülhet; a fejlesztői
  `window.__wind('stats' | 'off' | 'on')` a perf-mérés alapvonala (kikapcsolva a
  hajlás 0, nincs levél). A rajz-rögzítések és a szimulációk bitre változatlanok.
  Mérve (`scripts/perf/`, 1280×720, fej nélküli Chrome for Testing; a gép terhelt:
  1 perces load 2,7–6,6 a futások elején): JS-bundle **0,84 MB** gzip (881 600 bájt, < 2 MB). Textúra (swiftshader, új `texmem.mjs --autumn`: rögzített
  ősz, zivatar, a városházák bejárása, majd a legsűrűbb lombhullató fa-csoport, a
  köd felemelve, így a levelek élnek): `distinct6 --autumn` csúcs **195,5 MB** (0,65-ös
  nagyítás; `--tour` alapvonallal ugyanennyi, nagyításonként azonos), a `wind_*`
  textúrák **0,005 MB** (új `windMB`, ≤ 0,5 MB) ≤ 256 MB; `naval6 --ships --trade`
  **391,5 MB** ≤ 400 MB (M39: 391,5). Képkocka-CPU (`frametime.mjs`, `medium4`,
  fej nélküli Chrome GPU-val, 1 játékperc bemelegítés 4×-en, a köd felemelve és a
  legsűrűbb fa-csoportra nézve — új `--forest` —, 10 s várakozás, 30 s mintavétel,
  ~1790 képkocka futásonként; felváltva bekapcsolt szél és `--no-wind`; ismétlésenként
  a p95, mellette az átlag): **őszi zivatar, erdő a nézetben** (a legrosszabb eset: ringás
  és 90 hulló levél), 6 pár: szél be p95 5,3 / 3,5 / 4,9 / 6,7 / 4,4 / 5,7 ms (medián
  5,1), szél ki 3,6 / 3,5 / 6,0 / 4,7 / 4,6 / 3,6 ms (medián 4,1) — **+1,0 ms a
  p95 mediánjában**, a +0,5 ms-os célon felül; az átlag 2,50 / 2,34 / 2,38 / 2,55 /
  2,44 / 2,51 (medián 2,47), illetve 2,35 / 2,39 / 2,57 / 2,35 / 2,41 / 2,36
  (medián 2,38) — **+0,1 ms**. A hat párból kimaradt egy pár nélküli,
  bekapcsolt szelű futás (04:49, p95 3,8, átlag 1,94); vele a p95 mediánjának
  különbsége +0,8 ms. A pároknál a különbség előjele vegyes (2 pár
  negatív, 1 nulla), és a szél nélküli futások p95-e önmagában 3,5–6,0 ms között ingadozik,
  tehát a p95 különbsége a mérés szórásán (±1–2 ms) belül van; a kiegyensúlyozott
  átlag szerint a költség ~0,1 ms. **Nyár, derült** (a ringás és a csúcsárnyaló ága
  minden fán, levél nélkül), 3 pár: szél be p95 3,4 / 3,4 / 4,7 (medián 3,4), ki
  5,1 / 3,7 / 6,5 (medián 5,1); átlag 2,05 / 2,03 / 2,01 (2,03), illetve 2,17 / 1,94 /
  2,44 (2,17): nincs mérhető többlet (a p95 itt a ki-oldalon szór nagyobbat). A régi,
  CPU-s forgatás (az M39 commitja, `2bebe84`, nyár, derült, 3 futás; a nézet ott a
  legsűrűbb erdőmező-csoport, mert a levélfa-lekérdezés még nincs meg): p95 4,9 /
  3,4 / 3,6 (medián 3,6), átlag 2,22 / 2,15 / 2,11 (2,15) — az M40 nyári futásai
  (medián p95 3,4, átlag 2,03) nem lassabbak nála; a két nézet nem azonos, ezért
  csak nagyságrendi összevetés. Az eső dőlése nem változott (a terv döntése:
  a cseppek már jobbra lefelé esnek, nagyjából a szél irányába). **A hulló levelek `max` / `perSec` értéke ezért
  nem változott** (a grafika az első; a levél olvashatósága a független átnézés
  után lett beállítva); ha a valódi Chrome-ablakos mérés a zivatarban is
  túllépi a keretet, a `WIND.leaves.max` és a `perSec` csökkentése, utána a
  fa egy négyszögre (lineáris hajlás) egyszerűsítése a következő lépés
  (tulajdonosi döntés). A teljes tesztcsomag **5143 teszt** (3 kihagyott; 469 fájl),
  `tsc` és `eslint src` hibátlan, `smoke:input` 5/5. Ismert, nyitva hagyott
  apróságok: a levél a fája sorának mélységén él (egy közelebbi tárgy elé vagy
  mögé hibásan kerülhet, kicsi és rövid életű); a bokor a vágott vagy
  forgatott képkockán és tárolóban a sima úton marad; a mérőeszköz a
  `--forest`-tel a ködöt felemeli (a kezdő pillanatban az ember alig fedezett fel
  erdőt), a két futás ugyanígy mér; a valódi Chrome-ablakos 60 FPS-mérés
  (1.0 feltétel 2.) a tulajdonosé.

### M41 — Az épületek élete
Ág: `feat/M41-building-life` (a `main`-ből, a PR #45 merge-e után). Változat:
kiadatlan. A tulajdonos 2026-12-28-án az M39 és az M40 után „Merge és folytasd
#45-ek”-kel a következő lépést kérte; a téma és a scope Claude döntése, a
tulajdonos felülírhatja. Ma az épülő épület a kész textúra alulról kivágott,
felfelé növő része egy alaprajz szerinti, általános „állványos telek”-lapon
(`RenderSystem.applyConstruction`, `buildingFx/siteLook.ts`,
`paintConstructionSite`), a festett zászlók pedig a textúrába sültek és
mozdulatlanok (csak a falak oszlopán leng egy külön, színezett kis zászló:
`WallBanners`). **Csak megjelenés:** a játékmenet, az AI, a szimulációk, a
körmérkőzés, a mentési séma (22) és a meglévő rajz-rögzítések (festő-hash-ek)
bitre változatlanok.
- **Olvasható építkezés** (Claude döntése): az épülő épületen állvány áll,
  amely az épület valódi körvonalát követi: a textúra alfájából (mint az M37
  tetőhava) festett, fél felbontású réteg függőleges rudakkal, a két látható
  homlokzattal párhuzamos pallósorokkal, átlós merevítőkkel és egy létrával.
  Az állvány a már felépült rész fölé kicsit kinyúlik (a munka frontja); a
  még fel nem épült rész helyén a kész épület halvány, egyszínű „terv”-képe
  látszik, ha a képernyőképeken jól olvasható (különben elmarad). A
  csapatszín-változatok egy közös réteget használnak; a rétegek korlátos
  LRU-tárban élnek (`SCAFFOLD.max`), a festés képkockánként időkeretben fut
  (`SCAFFOLD.paintBudgetMs`), és a nem használt réteg felszabadul. Elkészüléskor
  az állvány rövid áttűnéssel eltűnik. A mai telek-lap marad. Nincs állvány a
  Csodán (saját, szakaszos grafikája van), a falon és a farmon (lapos).
- **Zászlók a szélben** (Claude döntése): a festők zászlórúdján
  (`IsoPainter.flag`, több mint 200 hívás: városházák, katonai épületek,
  tornyok, kikötők, piacok, egyedi épületek, Csodák) a zászló a meccsben
  lobog: a szél irányába (M40, mindig a képernyő jobb oldala felé, ±50°) néz,
  az erősségével (időjárás, széllökés) gyorsabban lobog és jobban kifeszül,
  szélcsendben lankad. Technika: a falak mintájára a rúd a textúrában marad,
  a zászlóvászon egy külön, színezett, képkockás kép (egy kis, fehér
  vászon-szalag, a csapatszín a tint), a festő által rögzített horgonyponton
  (mint a kéményfüst és a fények). A festő ehhez egy élő módot kap
  (`setLiveFlagCloth`), amely a vásznat nem festi, csak a horgonyt rögzíti;
  alapból ki van kapcsolva, így minden meglévő rajz-rögzítés bitre változatlan,
  és a játék induláskor kapcsolja be. A falak zászlói és A domb ura
  zászlói ugyanerre a szélre lobognak. A vászon az épület képével együtt
  látszik (a renderelő ködszabálya: a saját épület mindig, az idegen csak a
  látott mezőn), és csak a nézetben lobog; épülő és pusztuló épületen nincs. A HUD épület-képei
  a vásznat állóképként kapják vissza; a főmenü dioráma is lobogtat.
- **Kovácsszikra** (Claude döntése, mert olcsó): a kész kovácsműhely,
  öntöde és pénzverde tűzhelyéről (a festő által rögzített kovács- és
  kemencefény helyén) ritkán apró szikrák pattannak, csak a látott mezőkön és
  a nézetben.
- **Kapcsoló** (Claude döntése): nincs új kapcsoló, és az „Időjárás-effektek”
  sem érinti őket: az állvány az építkezés olvashatósága, a zászlóvászon az
  épület része (kikapcsolva eltűnne), a szikra a kéményfüst mintájára mindig él.
- **Felépítés:** tiszta, Phaser nélküli döntési modulok (`src/game/flagWave.ts`:
  a zászló képkockája, kifeszülése és dőlése a szélből;
  `src/ecs/systems/buildingFx/scaffoldLook.ts`: az állvány kivágásai az építés
  haladásából); a számok egy új
  `src/config/visualBuildings.ts`-ben (a `visual.ts` újraexportálja); az
  állvány- és a zászlórajzolók a `BuildingFxSystem` alatt
  (`buildingFx/`), így a `SystemRunner` nem nő. A `m37RenderSurface.test.ts`
  `RENDER_ONLY` listája az új modulokat is őrzi.
- **Tesztek:** az állvány-festő (determinisztikus, csak a körvonalon belül és
  a tetején legfeljebb a kinyúlásig, a rudak távolsága, a létra, a folytatható
  festés egyenlő az egyben futóval), a kivágások (a felépült rész, a
  munkafront, a terv-kép), az LRU-tár és a felszabadítás; a zászló élő módja
  (a vászon nélküli rajznapló a festett rajznapló vászon nélküli eleje, a
  horgony a rúd tetején, a régi rögzítések változatlanok), a lobogás (szélben
  gyorsabb és feszesebb, szélcsendben lankad, a képkocka folytonos, ha a szél
  változik); a szikra csak kész műhelyen, a látott mezőn; ködben nincs mozgás;
  a szimulációk változatlanok.
- Nem része: épületenkénti, kézzel rajzolt építési szakaszok (a Csodán kívül),
  állvány a falon és a farmon, a lógó (függőleges) díszlobogók mozgatása,
  szélmalom és vízikerék, a kijelölés gyülekezőzászlójának lobogása, új hang,
  a fej nélküli meccs.
- Keret (10.): az új textúrák együtt legfeljebb +4 MB a legrosszabb esetben
  (szárazföldön a 256, tengeren a 400 MB-os keret köt; a `naval6 --ships
  --trade` ma 391,5 MB); a 96×96, 4 játékosos eset képkocka-CPU p95-e
  legfeljebb 0,5 ms-mal nő (fej nélküli mérés, az M38–M40 protokollja);
  JS-bundle < 2 MB gzip.
- **Állapot (2027-01-16):** kész. Zászlók: a festő élő módja
  (`IsoPainter.setLiveFlagCloth`, a `main.ts` kapcsolja be; a `flag(…, still)`
  rúdja a textúrában marad, a vászon helyett horgonyt rögzít), a vászon egy
  festett szalag (`src/iso/art/flagArt.ts`: `flag_cloth`, 240×42, 16 képkocka,
  két sor nagy és kis zászlónak, a lombéval egyező normal map), a horgonyok
  és a lobogás `src/iso/flagOverlay.ts` és `src/game/flagWave.ts` (képkocka,
  kifeszülés, lankadás és dőlés a szélből), a meccsben
  `buildingFx/BuildingFlags.ts`, a falakon `wallJoins/WallBanners.ts`, A domb
  urán a `HillMarkerSystem`; a szél közös tárolója a
  `src/iso/art/lighting/sceneWind.ts`-be került (az `IsoLightPipeline`
  újraexportálja). A HUD és a kijelölés-panel bélyegképei
  (`ui/thumbnails.ts`), a nép-előnézet (`ui/civPreview.ts`) a vásznat
  állóképként bélyegzik rá; a főmenü dioráma és az épület-bemutató is lobogtat.
  Állvány: `src/iso/art/scaffoldArt.ts` (a sziluett alfájából festett rudak,
  pallósorok, merevítők, létra; folytatható `ScaffoldJob`),
  `src/iso/scaffoldTextures.ts` (`scaffold~<sziluett>`, fél felbontás, normal
  map nélkül, a csapatszín-változatok közösek, LRU `SCAFFOLD.max` 8),
  `buildingFx/BuildingScaffold.ts` és `scaffoldLook.ts` (a kivágások az építés
  haladásából, a terv-kép, `SCAFFOLD.fadeOutMs` 700 ms áttűnés). Szikra:
  `buildingFx/forgeAnchors.ts` (a festő kovács- és kemencefénye),
  `ForgeSparks.ts`. A `m37RenderSurface.test.ts` `RENDER_ONLY` listája az új
  modulokat őrzi; fejlesztői `window.__buildfx('stats' | 'off' | 'on')`. A
  mentési séma (22), a szimulációk, a körmérkőzés és minden rajz-rögzítés bitre
  változatlan. **Döntések:** az egyetlen `still: true` hívás a francia 2. kori
  városháza (`architecture/french/chateau.ts:72`) öregtornyának zászlója, mert
  az oldaltornyok takarják (Claude döntése); a záró átnézés után (Claude
  döntése) a lobogtatás és az állvány képkockánkénti munkája korlátos: az álló
  vászon a sprite hét számát közvetlenül hasonlítja (nincs szöveg-kulcs), a
  lobogók listája és a zászló-óra objektuma újrahasznosított, a fali zászlók a
  kamera nézetét képkockánként egyszer veszik, az állvány a többi réteghez
  hasonlóan az élő nézettel (`liveView`, `SCAFFOLD.viewMarginPx` 160) szűr, és
  a készletét és rétegeit csak akkor engedi el, ha egyetlen állványos épület sem
  épül (a nézeten kívül vagy ködben épülő sem); a fali zászlók és A domb ura
  zászlói egy képkockával a zászló-óra mögött járnak (a `BuildingFxSystem`
  később lépteti); a lerakás előtti terv-kép zászló
  nélküli marad (a terv döntése); a `ScaffoldJob` a festő tetőlapjait kapja, így
  a rudak a fő eresznél megállnak (a két pallósornál alacsonyabb lábazatokat és
  tornácokat kihagyja; a legalacsonyabb eresz azok közül a lapok közül, amelyek
  legalább 25 %-a a legnagyobbnak — Claude döntése); a fali zászlók élő vásznat
  kapnak, és csak a nézetben mozognak; a halott `fx_wall_banner`,
  `paintWallBanner`, `WALL_BANNER_ORIGIN` és `HILL_MARK.flag.frameMs` törölve.
  A képernyőképek utáni hangolás (Claude döntése): `SCAFFOLD.poleEveryPx`
  14 → 20, `FLAGS.origin.y` 0,1 → 0,15, új `FLAGS.strip` (`ampPx` 2,2, `waves`
  1,05, `crest` 0,16, `rim` 0,8) és `FLAGS.maxStepMs` 100 (egy lapváltás nem
  pörgeti a vásznakat); a `SCAFFOLD.ghost.alpha` 0,16 maradt. Mérve
  (`scripts/perf/`, 1280×720; az új `--construction` az ember városházája köré
  hat épületalapot tesz két-két építő falusival, a frametime-é a
  `--no-building-life` az egyenlő feltételű pár, a texmem minden sorban
  kiírja a `scaffoldMB`-t és a `flagMB`-t): JS-bundle **0,84 MB** gzip
  (884 077 bájt; M40: 881 600). Textúra (swiftshader, 1 perces load 22–30):
  a vászon-szalag **0,077 MB** (a normal mappel), négy élő állványréteg a város
  nézetében **0,29–0,31 MB** (mérve); a legrosszabb eset, a teli LRU a 8
  legnagyobb épület-sziluett fél méretű rétegével, **becsülten 1,4–1,7 MB** (a
  böngészőben betöltött épület-textúrák méretéből számolva, nem mért teli
  tárból) — együtt becsülten legfeljebb ~1,8 MB, a +4 MB-os kereten belül. `distinct6 --construction` csúcs 169,4 és 178,7 MB (két futás), nélküle
  166,6 MB ≤ 256 MB; `naval6 --ships --trade --construction` **394,1 MB**,
  nélküle 395,8 MB ≤ 400 MB (a különbség zaj); a telkek mellett, a város
  nézetében mért összeg 393,9 MB. Képkocka-CPU
  (`frametime.mjs`, `medium4`, fej nélküli Chrome for Testing GPU-val, 1
  játékperc bemelegítés 4×-en, 3 s várakozás a telkek után, 30 s mintavétel,
  felváltva `--construction` és `--construction --no-building-life`, 3 pár,
  ~1800 képkocka futásonként, 1 perces load 15–22; a minta alatt az állványok
  6 → 4 → 0, a lobogó zászlók 1 → 3 → 5): p95 élettel 1,5 / 1,5 / 1,4 ms
  (medián 1,5), nélküle 1,3 / 1,4 / 1,6 ms (medián 1,4) — **+0,1 ms**, a
  +0,5 ms-os kereten belül; átlag 0,995 / 0,983 / 0,972 (medián 0,98), illetve
  0,926 / 0,955 / 1,044 ms (medián 0,96): +0,03 ms. Telkek nélkül (a város a
  nézetben, 1 zászló, szikra nélkül) egy pár: p95 0,9 / 1,2 ms, átlag 0,49 /
  0,78 ms — a bekapcsolt futás volt a gyorsabb: ez a pár a többletről semmit
  nem mond (zaj). Egy festési lépés a
  böngészőben (a `ScaffoldJob` legnagyobb egysége): swiftshaderen 1,3 ms,
  GPU-val 1,4 ms — **legfeljebb 0,4 ms-mal az 1 ms-os `paintBudgetMs` fölött**;
  egy új sziluett forrásának visszaolvasása (`getImageData` a
  `scaffoldTextures`-ben, 8 hívás) legfeljebb 0,2 ms mindkettőn; a
  `BuildingFxSystem` legrosszabb képkockája 2,6 / 2,4 ms, p95-e 0,2 / 0,1 ms. Az
  első próbában látott 2141 ms-os (swiftshader), illetve 10,8 ms-os (GPU)
  legnagyobb `getImageData` nem az M41-é: a második próba hívási helyenként
  bontotta, és a nagyok a meglévő normal map-sütésből (swiftshaderen a
  `NormalLayer.finish` 0,8–1,7 s, a `normalMapFor` 27–228 ms, a legnagyobb,
  6,1 s-os hívás helye nincs naplózva; GPU-n legfeljebb 11 ms) és a Phaser
  `CanvasTexture`-ből (GPU-n 17,7 ms) jönnek. A vászon-szalag festése induláskor
  egyszer **48–56 ms** (két egyszeri próba, 5–5 ismétlés, swiftshaderen és
  GPU-val; a várt 10–20 ms helyett; a vászon CPU-n készül, a GPU nem számít). A
  teljes tesztcsomag **5240 teszt** (3 kihagyott; 482 fájl), `tsc` és `eslint src`
  hibátlan, `smoke:input` 5/5. Nyitva hagyott apróságok: a zivatarban és
  szélcsendben eltérő lobogási sebességet csak egységteszt igazolja (fej nélküli
  képernyőképen nem látszott); a ködben álló idegen kovácsműhely szikráját csak
  egységteszt fedi; a szikrák képkocka-költségét a frametime-mérés nem mérte
  (az 1. korban nincs kovácsműhely; a 4. feladat böngészős próbájának
  jelentése szerint 27–36 szikra élt kovácsműhellyel és öntödével a nézetben,
  naplófájl erről nincs); a szalag 48–56 ms-os indulási
  festése egyszeri; a kinézetet csak fej nélküli képernyőképek ellenőrizték
  (tesztjáték kell).

### M42 — Látható teher és az elesettek
Ág: `feat/M42-loads-remains` (a `main`-ből, a PR #46 merge-e után). Változat:
kiadatlan. A tulajdonos 2027-01-01-jén „Merge és folytasd a következő
lépéssel”-lel a következő lépést kérte; a téma és a scope Claude döntése
(grafika, a tulajdonosi döntést kérő irányok — domborzat, népenkénti
hajó- és királygrafika, több animációs képkocka — nélkül), a tulajdonos
felülírhatja. Ma a falusi ugyanúgy néz ki üres kézzel és teli teherrel
(`gatherer.carrying` nem látszik), a halott egység pedig a 0,9 s-os
(`DEATH_TTL_MS`) esés után eltűnik, így egy csata után nem marad nyoma.
**Csak megjelenés:** a játékmenet, az AI, a szimulációk, a körmérkőzés, a
mentési séma (22) és a rajz-rögzítések (festő-hash-ek) bitre változatlanok.
- **Látható teher** (Claude döntése): a saját és a látott idegen falusi, ha
  visz valamit (`gatherer.carrying > 0`), a teher fajtája szerint egy kis
  képet visel: fa — rönkköteg a vállán; arany — zsák aranyló fénnyel;
  étel — kosár (bogyó vagy gabona). A teher két méretben látszik: fél
  teherig kisebb, fölötte nagyobb. A halászhajó a fedélzetén halkupacot
  visz, ha van rakománya. A teher a járás és az állás közben látszik, a
  munka-animáció alatt nem (a falusi ott a szerszámot fogja); az egység
  irányához igazodik (váll-oldal tükrözéssel, járás közben enyhe
  billegéssel), az egység képével együtt látszik és tűnik el (köd, hajóban
  vagy városházában), fényezve, mint az egység. Egy közös, kis képkockás
  lap (`load_*`), nép és csapatszín nélkül.
- **Az elesettek** (Claude döntése): az elesett szárazföldi egység (lovas is)
  a halálanimáció utolsó képkockáját `REMAINS.lifeMs` ideig a földön hagyja,
  kissé sötétítve, majd `REMAINS.fadeMs` alatt elhalványul; egyszerre
  legfeljebb `REMAINS.max` test marad (teli készletnél a legrégebbi
  hamarabb halványul el). Külön textúra nincs: a test az egység saját
  lapjának képkockája; a test a lapot nem tartja meg (ha a lap felszabadul,
  a test vele együtt eltűnik). Csak az emberi játékos által
  éppen látott mezőn látszik (a felderített, de nem látott mezőn nem), és csak
  a nézetben rajzolódik. Hajó (elsüllyed), épület és a király (koronás
  lovas, M19) a mai módon; a kijelölés, az egérre mutatás és a kattintás
  átmegy rajta. Vér és csonkolás nincs. Télen a test nem kap havat (apróság,
  későbbre).
- **Kapcsoló:** nincs új kapcsoló (mint az M39-nél); a fejlesztői
  `window.__remains('stats' | 'off' | 'on')` a mérés alapvonala (kikapcsolva
  nincs teher és nincs test).
- **Felépítés:** tiszta, Phaser nélküli döntési modulok (`src/game/loads.ts`:
  mikor, melyik teher-kép, melyik méret, hova; `src/game/remains.ts`: a
  test-készlet élettartama, halványítása, korlátja), egy csak a
  `SystemRunner` által hívott rendszer (`CarryFxSystem`) és rajzolói
  (`src/ecs/systems/carry/`), a textúra `src/iso/art/loadArt.ts`, a számok
  egy új `src/config/visualCarry.ts`-ben (a `visual.ts` újraexportálja;
  `LOADS`, `REMAINS`). A `m37RenderSurface.test.ts` `RENDER_ONLY` listája az új
  rendszert és rajzolóit is őrzi (a fej nélküli meccs, a menü és az AI nem
  importálja).
- **Tesztek:** a teher-döntés (üres kéz nincs, fajta szerinti kép, két méret a
  fél teher határán, munka közben nincs, halászhajó csak rakománnyal, irány és
  tükrözés, rejtett egységen nincs); a test-készlet (élettartam, halványítás,
  korlát a legrégebbit dobja, csak látott mezőn, hajó, épület és király nem,
  kikapcsolva nincs); a teher-lap minden képkockája megfesthető, a vásznon
  belül, determinisztikus; a szimulációk, a mentés és a rajz-rögzítések
  változatlanok.
- Nem része: teher a kereskedőkocsin és -hajón, ledobott fegyverek, nyílvesszők
  a földben, vér, test a vízen, hó a testen, a testek hatása a játékmenetre, a
  fej nélküli meccs.
- Keret (10.): az új textúrák együtt ≤ 0,25 MB; a 96×96, 4 játékosos eset
  képkocka-CPU p95-e legfeljebb 0,5 ms-mal nő (fej nélküli mérés, az
  M38–M41 protokollja); szárazföldön ≤ 256 MB, tengeres térképen ≤ 400 MB
  textúra (a testek a meglévő lapokat használják, és egyiket sem tartják
  meg); JS-bundle
  < 2 MB gzip.
- **Állapot (2027-01-18):** kész. Döntések: `src/game/loads.ts` (`loadKindOf`,
  `loadSize` — fél teherig (`LOADS.bigFrom` 0,5) kicsi, fölötte nagy —,
  `showsLoad`, `foodSourceOf`, `loadPlace`, `loadFrame`) és `src/game/remains.ts`
  (`remainsEligible`, `isLastDeathFrame`, `RemainsBook`: legfeljebb
  `REMAINS.max` 60 szilárd test, mindegyik fölötti új a legrégebbi szilárd test
  halványulását indítja, `hardMax` 90 fölött a legrégebbi azonnal kiesik;
  `lifeMs` 60 s, `fadeMs` 4 s, játékidőben), Phaser és `Math.random` nélkül; a
  számok a `src/config/visualCarry.ts`-ben (`LOADS`, `REMAINS`; a `visual.ts`
  újraexportálja). Grafika: `src/iso/art/loadArt.ts` és `loadPainters.ts`
  (`load_items`: 20 cella — rönkköteg, aranyzsák csillanással, bogyós és gabonás
  kosár, halkupac; két méret, két nézet; 4×4 részminta, 1 művészi pixeles sötét
  perem, fél méretű normal map, **89 600 bájt**). Bekötés: `CarryFxSystem` (csak
  a `SystemRunner` hívja, a nyomok után), rajzolók a `src/ecs/systems/carry/`
  alatt (`LoadLayer`: újrahasznosított, fényezett képek; `RemainsLayer`: nem
  újrahasznosított test- és csapatszín-kép; `carryView`: tiszta `loadLook` és
  `corpseFrom`), `src/iso/textureHold.ts` (`markNoTextureHold`,
  `textureKeysShown`: a `RenderSystem.keysInUse` ezzel jár, a megjelölt képet
  kihagyja), a `teamMaskKey` a Phaser nélküli `iso/art/artKeys.ts`-be költözött
  (a `UnitArt.ts` újraexportálja), a `SystemRunner` három segédje a
  `scenes/game/runnerCivs.ts`-be (a fájl 500 sor alatt marad); fejlesztői
  `window.__remains('stats' | 'off' | 'on')`; a `m37RenderSurface.test.ts`
  `RENDER_ONLY` listáján a rendszer és rajzolói. A mentési séma (22), a
  szimulációk, a körmérkőzés és minden rajz-rögzítés bitre változatlan.
  **Claude döntései a megvalósítás közben:** a test azon a képkockán születik,
  amelyen a haldokló test először mutatja a halálanimáció utolsó képkockáját,
  a még halványuló test alá (`REMAINS.depthBelow` 0,05), ugyanazzal a
  helyzettel, képkockával és tükrözéssel, így az esés vége sötétedésbe fut át,
  villanás nélkül; a még meg nem festett esés (a `readyFrame` álló képkockája)
  nem ad testet; a test a lapot nem tartja (a `keysInUse` kihagyja), a textúra
  `REMOVE` eseménye minden azt mutató testet eldob (böngészőben: egy nép
  lapjainak felszabadításakor a négy angol test is eltűnt, konzolhiba nélkül); a
  képernyőképek után `REMAINS.tint` 0xb0a89c → **0x9a9288**, `teamDarken`
  0,7 → **0,55** (a régi értékekkel a testek, főleg a vörös angolok, majdnem
  olyan világosak voltak, mint az élők); a falusi teher-helyei kézzel hangolva
  (SE/E −6/−12 a test mögött, NE −3/−11, N 0/−10, NW 3/−11 elöl; a régi
  −18/−19 a kalap fölött lebegett), a halászhajóé a fedélzetre (a régi −8…−10 a
  vitorlán ült); a halászhajó halkupaca a hálóhúzás (munka) alatt is a
  fedélzeten marad (csak a falusi keze foglalt), és a hajóval együtt süllyed;
  az étel-kinézet a megmunkált lelőhelyből jön (500 ms-onként újrapásztázva),
  ismeretlen forrásnál az utoljára látott, különben bogyó. Mérve
  (`scripts/perf/`, 1280×720; az új `--battle` a `libCarry.mjs` `bringBattle`-jével
  az ember városházájánál 10–10 kardforgatót küld egymásra (az ember és az
  első AI oldalán) és 6 terhelt falusit (2 fa, 2 arany, 2 étel; fél és teli;
  a mérések után a „teli” 0,9 lett, lásd lent) járat, a frametime-é a `--no-carry-fx` az egyenlő feltételű pár, a texmem
  minden sorban kiírja a `loadMB`-t; a gép terhelt: 1 perces load a futások
  elején 15–33, kivéve a `naval6 --battle` futást (116) és a 4. pár
  bekapcsolt futását (136), a 3. pár kikapcsolt futásának mintavétele előtt 94):
  JS-bundle **0,85 MB** gzip (a Vite szerint 894,56 kB; M41: 884 077 bájt).
  Textúra (swiftshader, ugyanabban a munkamenetben): a teher-szalag a
  feltöltött méretén **0,085 MB**, a `texmem` szokása szerint (a fél méretű
  normal mapet teljes méretben számolva) **0,137 MB** (≤ 0,25 MB); a szalag a
  meccs elején készül, így a `--battle` nélküli futásban is benne van.
  `distinct6` csúcs 169,6 MB, `--battle`-lel 173,3 MB (mindkettő a 0,65-ös
  nagyításon) ≤ 256 MB; `naval6 --ships --trade` csúcs 396,0 MB (0,7-es
  nagyítás), `--battle`-lel 395,6 MB (1,0-s nagyítás) ≤ 400 MB. A `--battle`
  többlete az azonos nagyításon mindkét forgatókönyvben **+3,7 MB, és ez
  egészében a `unit_swordsman` csoport** (3,4 → 7,1 MB: az AI kardforgató-lapja,
  amelyet a mérőeszköz hoz be, nem az M42-é); a tengeresben ezen felül +0,5 MB
  fal. A swiftshaderes futásokban 20 s alatt alig telt játékidő: a `--battle`
  után 20 s-nál 0 test feküdt, a pásztázás után 3 (szárazföldön), illetve 0
  (tengeren) — a test textúrát nem hoz és nem tart, ezt a 4. feladat böngészős
  próbája igazolta, a texmem nem. A tengeres csúcs 4 MB-ra áll a keret alatt, a
  forgatókönyv futásonkénti szórása (M37: 391,6–403,8) ennél nagyobb.
  Képkocka-CPU (`frametime.mjs`, `medium4`, fej nélküli Chrome for Testing
  GPU-val, 1 játékperc bemelegítés 4×-en, 20 s várakozás a harc után, 30 s
  mintavétel, felváltva `--battle` és `--battle --no-carry-fx`, 4 pár,
  1792–1800 képkocka futásonként; bekapcsolva a mintavétel elején és végén 10
  test és 4 látott teher): p95 bekapcsolva 1,6 / 1,6 / 1,7 / 1,6 ms (medián
  1,6), kikapcsolva 1,7 / 1,6 / 1,7 / 1,5 ms (medián 1,65) — **−0,05 ms**, a
  +0,5 ms-os kereten belül; átlag 0,97 / 0,95 / 0,91 / 0,96 (medián 0,955),
  illetve 0,93 / 0,93 / 1,00 / 0,90 ms (medián 0,93): **+0,025 ms**. A 3. pár
  kikapcsolt és a 4. pár bekapcsolt futása a külső terhelési csúcs alatt
  futott. Egy pár nélküli első próba (bekapcsolva): p95 1,8, átlag 1,14 ms. A
  `REMAINS.max` és `hardMax` nem változott. A záró átnézés után: a
  `CarryFxSystem` bekötését egységteszt őrzi (`CarryFxSystem.test.ts`: egy
  haldoklóból egy test, a textúra `REMOVE` eseménye eldobja a lap testeit, a
  `destroy` leveszi a figyelőt, a fejlesztői ki/be kapcsoló üríti a terheket és
  a testeket); a `--battle` mérésben a 4–6 látott teher oka, hogy a teli
  falusi (`carrying = capacity`) a `GatheringSystem` szerint lerakni indul és a
  következő visszatöltésig üres — a mérőeszköz „teli” terhe ezért 0,9 (a
  nagy méretű teher marad, a fenti mérések még az 1-es értékkel készültek). A
  teljes tesztcsomag **5301 teszt** (3 kihagyott; 489 fájl), `tsc` és
  `eslint src` hibátlan, `smoke:input` 5/5. Nyitva hagyott apróságok: a szállítóhajóba szálló és a harangra menedékbe
  menő falusi terhét böngésző nem ellenőrizte (a test képe eltűnik, a
  `loadLook` ezt fedi); a gabonás kosarat csak egységteszt fedi (a próbameccsen
  nem volt farm); épület mögött fekvő testet nem rendeztünk be (a mélység a
  haldokló testé −0,05, ugyanazon a mezőnkénti skálán); egyes irányokban (a
  hátsó nézetek, NW/N) a halálanimáció utolsó képkockája térdelő, roskadt
  alaknak látszik, nem fekvőnek (a meglévő halál-grafika, nem az M42-é); a
  kb. 90 KB-os teher-szalag a meccsek között is a memóriában marad (mint az M38
  kis élővilág-textúrái); a kinézetet csak fej nélküli képernyőképek ellenőrizték
  (tesztjáték kell).

**Becsült munkaóra szólóban, parttime (heti ~10-15h):**
- M0-M1: 4-6 hét
- M2: 3-4 hét
- M3: 3-4 hét
- M4-M5: 6-10 hét
- M6: 4-6 hét

**Teljes MVP (M0-M3): kb. 2-3 hónap.** Ez optimista becslés.

---

## 10. Performance budget

Browser RTS nehéz. Tartsuk be:

- **Max entitás szám** egyszerre: 500 (tesztelve: ~200 már kényelmes,
  300 felett érdemes profilozni); a 128×128-as, 5–6 játékosos térképen 650
  (M15: 600 körül a szimuláció 16 ms-os lépésenként 3–3,4 ms)
- **Textúra-memória** (csak textúrák, WebGL framebufferek nélkül, 1280×720-as
  nézet, `scripts/perf/texmem.mjs`): szárazföldi térképen ≤ 256 MB, tengeres
  térképen (ahol hajó építhető) ≤ 400 MB (tulajdonosi döntés, 2026-11-13).
  Elvesztett WebGL-kontextusnál a meccs elmentődik és folytatható (1.0
  előkészítés).
- **Rajzolt csempe** egyszerre: csak a kamera által látható (viewport
  culling kötelező)
- **Pathfinding hívás** max: 5 / frame (queue-ba tesszük a többit)
- **Frame rate cél:** 60 FPS közép térképen (96×96), 4 játékossal
- **Bundle size cél:** < 2 MB gzip (Phaser 3 maga ~1 MB)

Profilozáshoz Chrome DevTools Performance tab. Phaser Debug Plugin
fejlesztési módban.

---

## 11. Tesztelés

### 11.1 Unit tesztek (Vitest)

Kötelező tesztek:
- `src/iso/coordinates.ts` — oda-vissza konverzió helyes
- `src/map/pathfinding.ts` — ismert bemeneteken ismert kimenet
- `src/save/serializer.ts` + `deserializer.ts` — round-trip azonosság
- `src/save/migrations/` — minden migráció tesztelve
- Balance / stat függvények (damage formula, stb.)

### 11.2 Integrációs tesztek

MVP-ben elegendő a manuális "smoke test": új játék → villager épít
házat → egység képződik → megtámad másikat → meghal. Ha ez OK, a fő
hurok él. A 0.9.1-től a bemenet (kijelölés, parancs) gépi smoke-ja:
`npm run smoke:input` (futó fejlesztői szerver mellett, `scripts/smoke/`).

### 11.3 Playtesting

M1 után heti egy 30 perces playtest session saját magaddal. Jegyzeteld,
mi idegesítő / érthetetlen.

---

## 12. Működési megállapodások Claude Code-dal

### 12.1 Amikor új feature-t implementál Claude Code

- **Minden új feature branch-ben.** `feat/<feature-name>`.
- **Megnyitás előtt tisztázni a scope-ot.** Ha kétséges, kérdezzen.
- **Tesztet ír azokhoz a modulokhoz, amelyek a 11.1-ben szerepelnek.**
- **A kód illeszkedjen a projekt struktúrához.** Ne hozzon létre új
  top-level mappát CLAUDE.md update nélkül.
- **NEM ír hardcode-olt magyar szöveget.** Minden UI szöveg `i18n/hu.ts`-be.

### 12.2 Amikor refactorál

- Megjeleníti a változás indokát PR leírásban.
- Futtatja a teljes teszt suite-ot.
- Ha az API-t töri, frissíti a többi hívót ugyanabban a PR-ban.

### 12.3 Amikor bug-ot javít

- Először írjon egy failing tesztet, aminél reprodukálódik a bug.
- Aztán javítsa. A teszt legyen passing.
- Commit message: `fix: <concise description>`

### 12.4 Amikor nem biztos valamiben

**Kérdezzen, ne döntsön egyedül.** Ez különösen fontos:
- Ha egy feature scope-ja nincs itt tisztázva.
- Ha egy 3rd party libet akar behúzni, ami nincs a tech stackben.
- Ha az architektúrától eltérne.
- Ha performance vs. olvashatóság tradeoff-ot kell kiszámolni.

### 12.5 Amit Claude Code NE csináljon

- Ne terjessze ki a scope-ot (pl. "amíg itt vagyok, hozzáadom a
  multiplayert is").
- Ne cseréljen le 3rd party libet anélkül, hogy egyeztetne.
- Ne írjon ki hardcode-olt konstansokat, ami a `config/balance.ts`-be
  való.
- Ne hagyja ki a tesztet azzal az indokkal, hogy "ez egyszerű".
- Ne commit-oljon 500 soros fájlokat egyetlen funkciónak — bontsa fel.

---

## 13. Verziókövetés ennek a dokumentumnak

Ez a CLAUDE.md **élő dokumentum**. Ha a scope változik, FIRST update
CLAUDE.md, THEN írj kódot. Minden változás git-ben kommitolva, clear
üzenettel.

Következő frissítés várhatóan: M0 befejezése után (retro + scope
verification).

---

*Utolsó frissítés: 2026-11-15. Zoli projekt — Saecula, v0.9.2.*
