<div align="center">

# ⬢ Saecula

**Izometrikus, történelmi, valós idejű stratégiai játék a böngésződben.**
Három kor · tíz nép · AI ellenfelek — Rómától a felvilágosodásig.

[![Verzió](https://img.shields.io/badge/verzi%C3%B3-0.9.2-f5a857)](CHANGELOG.hu.md)
[![CI](https://github.com/ZoliQua/Saecula-Strategy-Game/actions/workflows/ci.yml/badge.svg)](https://github.com/ZoliQua/Saecula-Strategy-Game/actions/workflows/ci.yml)
[![Licenc: MIT](https://img.shields.io/badge/licenc-MIT-blue)](LICENSE)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6)
![Phaser](https://img.shields.io/badge/Phaser-3.80-8e44ad)

[English](README.md) · **Magyar**

![A Saecula főmenüje](docs/images/main-menu.jpg)

</div>

---

## A játékról

A *Saecula* (latinul „korszakok, évszázadok”) egyjátékos skirmish RTS az
*Age of Empires II* szellemében, szándékosan kisebb terjedelemben. Válassz
népet, gyűjts ételt, fát és aranyat, építs várost, képezz sereget, és vezesd
a népedet három történelmi koron át — miközben legfeljebb öt AI ellenfél
ugyanezt próbálja.

Minden, amit látsz és hallasz, **kódból készül**: a terep, az épületek, az
egységek, a fények, a hangeffektek és az alkalmazkodó zene. Külső kép- vagy
hangfájl nincs a játékban.

A játék felülete **magyar**; a kód angol, a dokumentáció angol és magyar.

## Jellemzők

- 🏛️ **Három kor** — római kor, középkor, felvilágosodás. Minden kor új
  épületeket és egységeket hoz, és a város a korváltáskor láthatóan átalakul.
- 🛡️ **Tíz nép** — magyar, angol, német, francia, spanyol, olasz, orosz,
  finn, lengyel és oszmán. Minden népnek koronként saját építészete, falai,
  egységviselete és saját Csodája van (Speyer, Versailles, Alhambra, Firenze,
  Szent Vazul, Petäjävesi, Wawel, Szülejmán-mecset…).
- ⚔️ **Tizenöt egységtípus** — falusi, felderítő, kardforgató, íjász, lovag,
  lándzsás, számszeríjász, muskétás, ágyú, könnyűlovas és szerzetes, valamint
  négy hajó: halászhajó, szállítóhajó, gálya és fregatt.
- 🎖️ **Egyedi egységek és bónuszok** — minden nép egyik alap egységét a
  sajátjára váltja (huszár, hosszúíjász, landsknecht, királyi muskétás,
  konkvisztádor, légiós, kozák, sissi, szárnyas huszár, janicsár), és állandó
  bónusza van.
- 🤖 **AI ellenfelek** — négy nehézségi szint (Könnyűtől Mesteriig) és három
  személyiség (rohamozó, gazdálkodó, védekező), csalás nélkül.
- 🗺️ **Hét térképtípus** — Mezőség, Vadon, Szigetek, Erődítmény, Véletlen és
  két vízi térkép, Beltenger és Szigetvilág, három méretben (64², 96², 128²),
  2–6 játékosra.
- ⛵ **Hajóhad** — kikötő a parton, halászat, tengeri harc, és a sereg
  szállítóhajón kel át a vízen (az AI is így tesz).
- 🏆 **Három győzelmi feltétel** — hódítás, egy Csoda megtartása tíz percig,
  vagy a legtöbb pont, amikor lejár a 60 perces időkorlát.
- 👑 **Két játékmód** — Királygyilkos (védd a királyodat; ha elesik, kiesel; tenger nélküli térképen) és
  A domb ura (tartsd nyolc percig a térkép közepén megjelölt dombot); az AI is
  játssza mindkettőt.
- 🤝 **Csapatok és meccs-beállítások** — gépi szövetségesekkel egy ellenséges
  csapat ellen (közös látás, csapatgyőzelem), 10 vagy 20 perces fegyverszünet,
  normál, magas vagy halálmeccs kezdő nyersanyag, és 1×, 1,5× vagy 2× sebesség.
- 💰 **Kereskedelem és egyedi épületek** — piac, ahol az ételt és a fát változó
  áron aranyra cserélheted, kereskedőkocsik és -hajók baráti piacok és kikötők
  között, és néped saját egyedi épülete (végvár, királyi hajógyár, Hanza-kontor,
  akadémia, pénzverde, bankház, osztrog, tóparti szauna, sóbánya vagy hamam),
  mindegyik saját
  hatással.
- 🌗 **Élő világ** — dinamikus 2D fények normal map-ekkel, napszakváltás,
  vetett árnyékok, háborús köd, építési és összeomlási animációk.
- ❄️ **Évszakok és időjárás** — tavasz, nyár, ősz és tél követi egymást 15
  játékpercenként (vagy választhatsz egy rögzített évszakot): ősszel színesek a
  fák, télen hó lepi a földet és minden tetőt. Eső, villámló zivatar, havazás és
  köd jön és megy, saját hanggal; az időjárás-effektek a megjelenítési
  beállításokban kikapcsolhatók.
- 🦌 **Élővilág** — szarvascsordák legelnek az erdők szélén és elfutnak a
  közelükbe érő egységek elől, varjak röppennek fel az erdőből és szállnak át a
  képen, sirályok köröznek a tenger fölött, és halak ugranak ki a halrajokból.
  Csak az látszik, amit éppen látsz; csak díszítés (nincs vadászat, a
  játékmenetre nincs hatása), és a megjelenítési beállításokban kikapcsolható.
- 🎵 **Procedurális hang** — térbeli hangeffektek és koronkénti generatív
  zene, amely a játék intenzitásával együtt erősödik.
- 💾 **Mentés és betöltés** — öt mentési hely és ötpercenkénti automatikus
  mentés, mind helyben (IndexedDB).
- 📊 **Pontszám és statisztika** — élő pontszámtábla, falusi-áttekintés,
  fejlődési fa, és meccsnapló győzelmi aránnyal, nép és nehézség szerinti
  bontással, JSON-exporttal.
- ⌨️ **Testreszabható irányítás** — átállítható billentyűk, érintőpad-támogatás
  (két ujjas mozgatás, csippentéses nagyítás) és környezetfüggő kurzorok.

## Képek

| | |
|---|---|
| ![Spanyol város a felvilágosodás korában](docs/images/spanish-town.jpg) | ![A játék HUD-ja az élő pontszámtáblával](docs/images/hud.jpg) |
| Spanyol város a felvilágosodás korában | A HUD az élő pontszámtáblával |

![Egy Csoda négy építési szakasza](docs/images/wonder-stages.jpg)
<p align="center"><em>Egy Csoda épülése szakaszról szakaszra</em></p>

## Gyors kezdés

[Node.js](https://nodejs.org/) 20 vagy újabb kell hozzá.

```bash
git clone https://github.com/ZoliQua/Saecula-Strategy-Game.git
cd Saecula-Strategy-Game
npm install
npm run dev        # → http://localhost:5173
```

| Parancs | Mit csinál |
|---|---|
| `npm run dev` | Fejlesztői szerver azonnali újratöltéssel |
| `npm run build` | Típusellenőrzés és éles build a `dist/` mappába |
| `npm run preview` | Az éles build helyi kiszolgálása |
| `npm test` | Egység- és szimulációs tesztek (Vitest) |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript, szigorú módban |

## Irányítás

| Művelet | Alapértelmezés |
|---|---|
| Kijelölés | Bal klikk, vagy keret húzása |
| Parancs (mozgás, gyűjtés, építés, támadás) | Jobb klikk, vagy Ctrl + bal klikk |
| Kamera mozgatása | `W` `A` `S` `D`, nyilak, képernyőszél, két ujjas húzás |
| Nagyítás | Egérgörgő, csippentés, vagy a térkép `+` / `−` gombja |
| Ugrás a városházára | `H`, vagy a „Haza” gomb |
| Pontszám / falusiak panel | `Tab` / `V` |
| Fejlődési fa | `T`, vagy a szünet menü |
| A kijelölt épület törlése | `Delete` vagy `Backspace` |
| Következő tétlen falusi | `.` |
| Gyülekezőpont (kijelölt képző épülettel) | Jobb klikk a térképen; magára az épületre: törlés |
| Kontrollcsoportok | `Ctrl` + `1`…`9` mentés, `Shift` + szám hozzáadás, szám előhívás, kétszer: kamera |
| Támadó mozgás | `Q`, majd kattintás a térképen |
| Útpont | `Shift` + jobb klikk üres mezőre |
| Megállás | `X` |
| Őrjárat | `P`, majd kattintás a túlsó végpontra |
| Harci magatartás | Gombok a kijelölés-panelen |
| Azonos típus kijelölése a képernyőn | Dupla klikk egy saját egységre vagy épületre (`Shift`: hozzáadás) |
| Építési sor | `Shift` + kattintás lerakáskor; az építési mód aktív marad |
| Ugrás a legutóbbi támadás-riasztásra | `Z` (újra: a korábbiak) |
| Következő játéksebesség (1× → 1,5× → 2×) | `,` vagy kattintás az óra melletti jelvényre |
| Öt egység képzése egyszerre | `Shift` + kattintás a képző gombra (vagy `Shift` + a billentyűje) |
| A teljes képzési sor visszavonása | `Shift` + kattintás a sor egy elemére |
| Parancspanel gombja (építés, képzés, kutatás) | `E` `R` `F` `G` `C` `B` `U` `I` `O` `J` `K` `L` `N` `M` (a gomb helye szerint) |
| Szünet menü | `Esc` |

Az `Esc`, a nyilak, a csoportszámok és az útpontos `Shift` kivételével mindez átállítható a
**Beállítások → Irányítás** menüben. Meccs közben a szünet menü **Irányítás** kártyája
minden billentyűt és egérmozdulatot felsorol, a te beállításaiddal.

## Technológia

| | |
|---|---|
| Motor | [Phaser 3](https://phaser.io/) (WebGL, Light2D) |
| Nyelv | TypeScript (`strict`, `noUncheckedIndexedAccess`) |
| Build | Vite |
| Játékállapot | [Miniplex](https://github.com/hmans/miniplex) ECS |
| UI-állapot | Zustand (vanilla), DOM-alapú felület |
| Útkeresés | `pathfinding` (A\*) |
| Tárolás és validáció | localforage (IndexedDB), zod |
| Tesztek | Vitest |

A játék egyetlen hiteles állapota az ECS világ; a Phaser objektumok csak
megjelenítik. A teljes architektúra, a scope és a konvenciók a
[`CLAUDE.md`](CLAUDE.md)-ben vannak.

## Állapot és ütemterv

A Saecula jelenlegi verziója **0.9.2**. Az egyes verziók tartalmát a
[változásnapló](CHANGELOG.hu.md) sorolja fel.

| Mérföldkő | Tartalom | Állapot |
|---|---|---|
| M0–M3 | Motor, gazdaság, harc, AI, három kor | ✅ 0.1.0 |
| M4–M5 | Nyolc nép saját építészettel | ✅ 0.2.0 |
| M6 | Mentés, hang, Csoda-győzelem, Mesteri AI | ✅ 0.2.0 |
| M7 | Playtest-javítások, irányítás, pontszám, statisztika | ✅ 0.2.0 |
| M8 | Egyedi egységek és népbónuszok | ✅ 0.3.0 |
| M9 | Időgyőzelem, könnyebb terep kicsinyítve | ✅ 0.4.0 |
| M10 | Megosztható mentések (JSON), mérőszkriptek | ✅ 0.5.0 |
| M11 | Szerzetesek és kolostorok: gyógyítás és térítés | ✅ 0.6.0 |
| M12 | Tíz új technológia | ✅ 0.7.0 |
| M13 | Háromküldetéses kampány | ✅ 0.8.0 |
| M14 | Hajók, kikötő, halászat és két vízi térkép | ✅ 0.9.0 |
| M18 | Oktató mód, épületjavítás, színtévesztő-barát színek | 🔧 kiadatlan |
| M19 | Királygyilkos és A domb ura játékmód | 🔧 kiadatlan |
| M20 | A kampány II. fejezete és három rövid küldetés | 🔧 kiadatlan |
| M21 | Két új nép: lengyel és oszmán | 🔧 kiadatlan |
| M24 | A kampány III. fejezete a lengyelekkel és az oszmánokkal | 🔧 kiadatlan |
| M25 | Kontrollcsoportok, gyülekezőpont, tétlen falusi billentyű | 🔧 kiadatlan |
| M26 | Önvédelem, támadó mozgás, útpontok, megállás | 🔧 kiadatlan |
| M27 | Harci magatartás, őrjárat | 🔧 kiadatlan |
| M28 | Típus szerinti kijelölés, építési sor | 🔧 kiadatlan |
| M29 | Támadás-riasztás, jel a minimapen, ugrás a helyszínre | 🔧 kiadatlan |
| M30 | Gyorsbillentyűk a parancspanelen | 🔧 kiadatlan |
| M31 | Játéksebesség meccs közben | 🔧 kiadatlan |
| M32 | Ötös képzés, a sor visszavonása | 🔧 kiadatlan |
| M33 | Az irányítás áttekintése a szünet menüben | 🔧 kiadatlan |
| M34 | Képzés több kijelölt épületből | 🔧 kiadatlan |
| M35 | Tétlen katonák, a falusiak önvédelme | 🔧 kiadatlan |
| M36 | Városharang: a falusiak menedéke a városházán | 🔧 kiadatlan |
| M37 | Évszakok és időjárás | 🔧 kiadatlan |
| M38 | Élő világ: szarvasok, madarak, halak | 🔧 kiadatlan |
| M39 | A mozgás és a munka nyomai: hajónyom, por, lábnyom | 🔧 kiadatlan |
| M40 | Szél a lombokban: hajló fák és bokrok, hulló őszi levelek | 🔧 kiadatlan |
| M41 | Az épületek élete: zászlók a szélben, állvány, kovácsszikra | 🔧 kiadatlan |
| M42 | Látható teher és az elesettek: cipelt teher, testek a csatatéren | 🔧 kiadatlan |
| Következő | A tesztjátékok alapján | 🔜 |

Tudatosan nem része: többjátékos mód, mobil érintéses irányítás, hosszú sztori-kampány.

## Dokumentumok

- [`CHANGELOG.hu.md`](CHANGELOG.hu.md) — változásnapló
- [`CONTRIBUTING.hu.md`](CONTRIBUTING.hu.md) — hogyan járulhatsz hozzá
- [`CODE_OF_CONDUCT.hu.md`](CODE_OF_CONDUCT.hu.md) — közösségi irányelvek
- [`CONTRIBUTORS.md`](CONTRIBUTORS.md) — a játék készítői
- [`CLAUDE.md`](CLAUDE.md) — scope és architektúra
- [`PROGRAM_TERV.md`](PROGRAM_TERV.md) — részletes fejlesztési terv

## Közreműködés

Hibajelentést, ötletet és pull requestet szívesen fogadunk. Előtte olvasd el a
[`CONTRIBUTING.hu.md`](CONTRIBUTING.hu.md)-t, és tartsd be a
[magatartási kódexet](CODE_OF_CONDUCT.hu.md).

## Licenc

A Saecula az [MIT licenc](LICENSE) alatt érhető el © 2026 Dul Zoltán.
(A licenc jogilag kötelező szövege angol.)

A játék az [Inter](https://rsms.me/inter/) és a
[Cinzel](https://fonts.google.com/specimen/Cinzel) betűtípust a Google
Fonts-ról tölti be; mindkettő SIL Open Font License 1.1 licenc alatt áll.
