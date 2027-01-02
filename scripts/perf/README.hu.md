# Mérőszkriptek

[English](README.md) · **Magyar**

Megismételhető mérések a teljesítmény-kerethez (CLAUDE.md 10.). A szkriptek
fej nélküli Chromiumban, Playwrighttal vezérlik a játékot a Vite fejlesztői
szerverén (a `window.__game` csak fejlesztői módban létezik). Nem részei a
buildnek és a teszteknek.

A Playwright nem függősége a projektnek. Ha hiányzik, a futtatáshoz
telepítsd:

```sh
npm i --no-save playwright && npx playwright install chromium
```

Ha a Playwright megvan, de a saját böngésző-változata nincs telepítve, a
`PERF_CHROMIUM` környezeti változó adhat meg egy Chromium-programot (például
egy régebbi Playwright fej nélküli héjat).

## Textúra-memória

```sh
npm run perf:texmem -- --scenario distinct6 --size 1280x720
```

A szkript elindít egy meccset, majd minden nagyításon
(`--zooms 1.2,1,0.9,0.8,0.7,0.65,0.5`) a térkép négy pontját bejárja, és a
legrosszabb összeget tartja meg. Minden textúra a képével és a normal
mapjével együtt szélesség × magasság × 4 bájtnak számít. A terep-darabok
külön is szerepelnek, azzal együtt, hogy hány van teljes, háromnegyedes és
fél felbontásban a memóriában, és külön a tetők hó-rétegei (`snow~*`, csak a
saját képük: az épület normal mapjét kölcsönzik) és az időjárás
részecske-textúrái (`fx_weather_*`), valamint az élővilág textúrái
(`wildlife_*`: a szarvaslap a normal mapjével és az árnyékával, a madár- és
halképkockák, M38). A Phaser a normal mapet a kép méretével adja meg, ezért az
összeg a fél méretű normal mapet (egységlapok, szarvas) teljes méretben
számolja; a `wildlifeMB` minden élővilág-vásznat a saját, feltöltött méretén
számol, a `wildlifeTallyMB` az összeg szokása szerint; a `trailMB` az M39 nyomtextúráit (`trail_*`),
a `windMB` (az `--autumn`-nal) az M40 levéllapját (`wind_*`), a `scaffoldMB` (a `scaffoldCount`-tal) az M41 állványrétegeit (`scaffold~*`, normal map nélkül), a `flagMB` az M41 zászlóvászon-sávját (`flag_*`, a normal mappel együtt) számolja, minden sorban (`buildingTally` a `libBuildings.mjs`-ben); a `loadMB` az M42 teher-szalagját (`load_*`, a normal mappel együtt; `carryTally` a `libCarry.mjs`-ben), minden sorban. A JSON az összeget a textúrakulcs
előtagja szerint is csoportosítja.

A csúcsot a szkript a textúra-kerettel veti össze: szárazföldi térképen
256 MB, tengeres térképen (ahol hajó építhető) 400 MB (CLAUDE.md 10.).
`WITHIN` vagy `OVER` sort ír, túllépésnél 1-es kóddal lép ki. A vízi
legrosszabb esethez a `--ships` előbb minden játékosnak ad egy-egy hajót
minden típusból, így minden nép hajólapjai elkészülnek:

```sh
npm run perf:texmem -- --scenario naval6 --ships
```

## Képkockaidő

```sh
npm run perf:frame -- --scenario medium4 --warmup 10 --seconds 30 --gpu
```

A szkript képkockánként méri a fő szál idejét a Phaser pre-step és
post-render eseménye között, és megadja az átlagot, a p95-öt és a
legrosszabb értéket. Előtte `--warmup` játékpercet gyorsítva (`--timescale`)
futtat, hogy legyenek seregek.

`--gpu` nélkül a Chromium SwiftShaderrel (szoftveres GL) renderel. Ez
lassú, kevés a képkocka, ezért az ilyen méréseket csak egymással vesd
össze, és `--warmup 0` vagy kis érték kell.

## Elvesztett WebGL-kontextus

```sh
node scripts/perf/contextlost.mjs [--shot kartya.png]
```

Az 1.0-s biztosítékot ellenőrzi: elindít egy kis meccset, elveszíti a
WebGL-kontextust (`WEBGL_lose_context`), és megnézi, hogy megjelenik-e a
kártya, a meccs megáll és elmentődik-e, és az „Újratöltés és folytatás”
ugyanazt a meccset tölti-e be. Ellenőrzésenként `PASS` / `FAIL` sort ír,
hibánál 1-es kóddal lép ki.

## Kapcsolók

| Kapcsoló | Jelentés |
|---|---|
| `--scenario` | `distinct6` (128×128 Szigetek, 6 játékos), `twoCiv` (96×96, magyar + angol), `medium4` (96×96, 4 játékos), `inland4` (96×96 Beltenger, 4 játékos, M38), `naval6` (128×128 Szigetvilág, 6 Nehéz játékos) |
| `--size` | Nézetméret, például `1728x963` |
| `--url` | Már futó fejlesztői szerver használata, ahelyett hogy az 5199-es porton indítana egyet |
| `--gpu` | A Chromium alapértelmezett GL-motorja |
| `--ships` | csak a texmem: mérés előtt minden játékosnak egy-egy hajó minden típusból |
| `--trade` | csak a texmem: minden játékos a 2. korban, kész piaccal, egyedi épülettel és kereskedőkocsival (M17) |
| `--winter` | csak a texmem: rögzített tél, kényszerített havazással; minden városházát meglátogat, majd a tetők hó-gyorsítótárát (`SNOW_OVERLAY.max`) a legnagyobb épület-sziluettekből tölti fel — a hó legrosszabb esete (M37). Nézőpontonként 6 s várakozás |
| `--tour` | csak a texmem: ugyanezek a látogatások és várakozások tél nélkül, a `--winter` egyenlő idejű összevetéséhez |
| `--season` | csak a frametime: rögzített évszak (`cycle` — váltakozó, `spring`, `summer`, `autumn`, `winter`) |
| `--weather` | csak a frametime: kényszerített időjárás a bemelegítés után (`clear`, `rain`, `storm`, `snow`, `fog`), 16×-os sebességgel beúsztatva a mintavétel előtt |
| `--onset` | csak a frametime (télen): mintavétel közben 2 s-onként minden tető hó-rétegét eldobja és újrafesti |
| `--wildlife` | mindkettő: egy szarvascsordát a látómezőbe hoz (`window.__wildlife('herd')`), és megvárja, amíg a szarvaslap teljesen kisül (140 képkocka); a texmem tengeres térképen ezután egy látott halrajon egy halugrást is megvár; az élővilág statisztikáját kiírja (M38). A texmem a városházák bejárása után, a frametime a bemelegítés és az időjárás után teszi, és a csordával a képen vesz mintát |
| `--tracks` | mindkettő: mozgó egységeket hoz a látómezőbe (`bringTracks`: 4 lovag, egy kereskedőkocsi, egy ágyú és 4 kardforgató az embernek, tengeres térképen egy halászhajó, egy gálya és egy fregatt is; egy oldalon futó időzítő 3 másodpercenként két, kb. 8 mezőre lévő mező között küldi őket), és legalább 10 másodpercet vár (a texmem legfeljebb 90-et, a frametime 60-at), amíg lábnyom, por vagy hajónyom él; a `window.__trails('stats')` értékét mintavétel előtt és után kiírja (M39). A texmem a városházák bejárása után, a frametime a bemelegítés és az időjárás után teszi. Megváltoztatja a meccset, mint a `--ships`. A lábnyomhoz tél kell (texmem `--winter`, frametime `--season winter`); tengeren a kamera a hajókra áll, ha a legközelebbi tenger 10 mezőnél messzebb van a nézettől |
| `--no-trail-fx` | a `--tracks`-szel: a mozgók behozatala után rögtön `window.__trails('off')` — az egyenlő feltételű pár (ugyanazok a mozgók, a rendszer kikapcsolva). Utána rögzített 10 s-ot vár, a bekapcsolt futás viszont addig, amíg egy nyom megjelenik (legfeljebb 60 s a `frametime.mjs`-ben, 90 s a `texmem.mjs`-ben), így lassú gépen a pár két futása eltérő játékidőnél mérhet |
| `--autumn` | csak a texmem: rögzített ősz kényszerített zivatarral (`window.__weather('storm')`); előbb minden városházát bejár (6 s várakozás), majd a legsűrűbb lombhullató fa-csoportra néz (`bringForest` a `libWind.mjs`-ben, a ködöt felemeli, hogy a fák látszanak, két kardforgatót tesz mellé), így a hulló levelek élnek; a `windMB` minden sorban számolva (M40) |
| `--forest` | csak a frametime: ugyanez a `bringForest` nézet a bemelegítés és az időjárás után, 10 másodpercet vár, és a `window.__wind('stats')` értékét mintavétel előtt és után kiírja (M40) |
| `--no-wind` | csak a frametime: rögtön `window.__wind('off')` (hajlás 0, nincs levél; a csúcsárnyaló ringató ága ettől még fut) — az egyenlő feltételű pár a szélhez (M40). Az M39-es commit (`2bebe84`) futtatása a régi CPU-s forgatást mutatja |
| `--construction` | mindkettő: a kamerát az ember városházájára állítja (1-es nagyítás), és köré hat épületalapot tesz az embernek (2 laktanya, 2 ház, egy faraktár, egy bányászkunyhó; `bringConstruction` a `libBuildings.mjs`-ben), mindegyikhez két új falusit, akik építeni kezdik; a texmem 20 másodpercet vár (hogy az állványrétegek elkészüljenek, és ekkor a város nézetét is megméri: a pásztázás a kamerát elviszi a telkekről, így az állványuk felszabadulhat), a frametime 3-at (két falusival egy ház kb. 15, egy laktanya kb. 30 játékmásodperc alatt épül fel, így a minta látja, ahogy nőnek és eltűnnek). A `window.__buildfx('stats')` értékét kiírja (a frametime mintavétel előtt, félidőben és után; M41). A texmem a többi előkészítő lépés után, a frametime a bemelegítés és az időjárás után teszi. Megváltoztatja a meccset, mint a `--ships` |
| `--no-building-life` | csak a frametime: a bemelegítés után rögtön `window.__buildfx('off')` (nincs állvány, terv-kép és szikra; a zászlóvásznak állnak) — az egyenlő feltételű pár az M41 effektjeihez; a `window.__buildfx('stats')` értékét mintavétel előtt és után kiírja |
| `--battle` | mindkettő: a kamerát az ember városházájára állítja (1-es nagyítás); az embernek és az első AI-nak 10-10 kardforgatót tesz járható, látott mezőkre, egymástól kb. 5 mezőre, mindegyiket a másik oldal egyikére küldi támadni, és az embernek 6 falusit teherrel (2 fa, 2 arany, 2 étel; fél és majdnem teli: a teherbírás 0,9-e, így egyik sem indul lerakni); egy oldalon futó időzítő (`window.__carryTimer`) 3 másodpercenként két, kb. 8 mezőre lévő mező között küldi a falusikat (a terhüket visszatöltve), és a tétlen élő kardforgatókat a legközelebbi ellenséges kardforgatóra (`bringBattle` a `libCarry.mjs`-ben). 20 másodpercet vár, így kb. tíz test fekszik; a `window.__remains('stats')` értékét mintavétel előtt és után kiírja (a texmem 20 s után, a város nézetének összesítésével, és a pásztázás után; M42). A texmem a többi előkészítő lépés után, a frametime a bemelegítés és az időjárás után teszi. Megváltoztatja a meccset, mint a `--ships` |
| `--no-carry-fx` | csak a frametime, a `--battle`-lel: a harc behozása után rögtön `window.__remains('off')` (nincs teher és nincs test) — az egyenlő feltételű pár (ugyanaz a harc, a rendszer kikapcsolva) |
| `--no-wildlife` | csak a frametime: a főmenüben, a meccs indulása előtt kikapcsolja az élővilág megjelenítési beállítását — a `--wildlife` egyenlő feltételű párja |

Az eredmény JSON-ként a `scripts/perf/results/` alá kerül (a git figyelmen kívül hagyja).
