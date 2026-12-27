import { CIV_BONUS, HILL, LANDMARK, NAVAL } from '../config/balance';

/** A balance fraction as a whole percent, e.g. 0.15 -> "15%". */
const pct = (fraction: number): string => `${Math.round(fraction * 100)}%`;

/** The minutes a team must hold the hill (M19). */
const HILL_MINUTES = HILL.holdMs / 60_000;
/** "a, b és c" (M19). */
const listOf = (items: readonly string[]): string =>
  items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} és ${items[items.length - 1]}`;

/** What a tutorial hint is filled with (hu.campaign.tutorial.hints). */
export interface TutorialHintArgs {
  /** The command click as set (hu.campaign.tutorial.command). */
  readonly cmd: string;
  /** The age-up's food and gold cost. */
  readonly ageFood: number;
  readonly ageGold: number;
}

export const hu = {
  title: 'Saecula',
  subtitle: 'Izometrikus történelmi stratégia',
  menu: {
    newGame: 'Új játék',
    loadGame: 'Betöltés',
    settings: 'Beállítások',
    stats: 'Statisztika',
    campaign: 'Kampány',
    credits: 'Készítők',
    eyebrow: 'Skirmish · Rómától a felvilágosodásig',
    headline: 'Építs birodalmat.\nVédd meg a földed.',
    tagline:
      'Gyűjts nyersanyagot, emelj városokat, képezz sereget — és győzd le a szomszédos népeket valós idejű csatákban.',
    comingSoon: 'Hamarosan',
    footer: 'Böngészőben fut · telepítés nélkül',
    /** The game version in the menu footer. */
    version: (v: string): string => `v${v}`,
    /** How many civs can be played, and how many are still to come. */
    civCount: (available: number, upcoming: number): string => (upcoming === 0 ? `${available} nép` : `${available} nép · ${upcoming} hamarosan`),
    features: (available: number, upcoming: number): string[] => ['3 történelmi kor', hu.menu.civCount(available, upcoming), 'AI ellenfelek'],
  },
  civs: {
    hungarian: 'Magyar',
    english: 'Angol',
    german: 'Német',
    french: 'Francia',
    spanish: 'Spanyol',
    italian: 'Olasz',
    russian: 'Orosz',
    finnish: 'Finn',
    polish: 'Lengyel',
    ottoman: 'Oszmán',
  },
  setup: {
    eyebrow: 'Új játék · Skirmish',
    title: 'Játék beállítása',
    subtitle: 'Válaszd ki a térképet és az ellenfeleket, majd indulhat a csata.',
    comingSoon: 'hamarosan',
    template: 'Térkép típusa',
    templates: {
      meadow: { name: 'Mezőség', desc: 'Nyílt rétek, erdőfoltok' },
      wilderness: { name: 'Vadon', desc: 'Sűrű erdő, keskeny utak' },
      islands: { name: 'Szigetek', desc: 'Szigetek sziklák között, keskeny hidak' },
      fortress: { name: 'Erődítmény', desc: 'Falakkal védett kezdőzónák' },
      random: { name: 'Véletlen', desc: 'Zajalapú, változatos' },
      inland_sea: { name: 'Beltenger', desc: 'Nagy tó középen, körbe járható part' },
      archipelago: { name: 'Szigetvilág', desc: 'Mindenki saját szigeten, csak hajóval' },
    },
    size: 'Térkép mérete',
    sizes: { small: 'Kicsi', medium: 'Közepes', large: 'Nagy' },
    opponents: 'Ellenfelek',
    opponentsOk: 'Ajánlott ezen a méreten',
    opponentsCrowded: 'Zsúfolt lesz ezen a méreten, és a gép is többet dolgozik',
    difficulty: 'Nehézség',
    difficulties: { easy: 'Könnyű', medium: 'Közepes', hard: 'Nehéz', master: 'Mesteri' },
    civ: 'Néped',
    /** One line per civ under its name on the setup card (architecture, CLAUDE.md §4.2). */
    civDesc: {
      hungarian: 'Kő és fa, félköríves boltívek',
      english: 'Szürke terméskő, meredek nádtetők',
      german: 'Fachwerk, lépcsős oromzatok, toronysisakok',
      french: 'Világos mészkő, kúpsisakos tornyok, magas palatetők',
      spanish: 'Fehér vakolat, lapos tetős udvarházak, lépcsős pártázat',
      italian: 'Téglatornyok fecskefarkú pártázattal, árkádok, terrakotta kupolák',
      russian: 'Gerendaházak, sátortetős tornyok, aranyló hagymakupolák',
      finnish: 'Tőzegtetős faházak, gránitvár harangtoronnyal, vörös deszkaházak',
      polish: 'Nádtetős sorházak, téglagótika egyenlőtlen ikertoronnyal, csipkés attikák',
      ottoman: 'Sávos falak, ólomkupolák, ceruzavékony minaretek',
    },
    /** The permanent bonus of each civ, one line under its description (M8); percentages come from CIV_BONUS. */
    civBonus: {
      hungarian: `Lovas egységek +${pct(CIV_BONUS.cavalrySpeed)} sebesség`,
      english: `Farmok +${pct(CIV_BONUS.farmFood)} étel`,
      german: `Épületek +${pct(CIV_BONUS.buildingHp)} életerő`,
      french: `Istállói egységek +${pct(CIV_BONUS.stableHp)} életerő`,
      spanish: `Aranygyűjtés +${pct(CIV_BONUS.goldGather)}`,
      italian: `Építés ${pct(CIV_BONUS.buildSpeed)}-kal gyorsabb`,
      russian: `Fagyűjtés +${pct(CIV_BONUS.woodGather)}`,
      finnish: `Gyalogság +${pct(CIV_BONUS.infantrySpeed)} sebesség`,
      polish: `Falusiak +${pct(CIV_BONUS.villagerSpeed)} sebesség`,
      ottoman: `Laktanya, lőtér és istálló ${pct(CIV_BONUS.trainSpeed)}-kal gyorsabban képez`,
    },
    /** The unique unit line; `replaced` is the base unit's name (lower-cased here, "az" before a vowel). */
    uniqueUnit: (unit: string, replaced: string) => {
      const name = replaced.toLocaleLowerCase('hu');
      const article = /^[aáeéiíoóöőuúüű]/.test(name) ? 'az' : 'a';
      return `Egyedi egység: ${unit} (${article} ${name} helyett)`;
    },
    aiCivs: 'Ellenfelek népe',
    aiCivMixed: 'Vegyes',
    aiCivMixedSub: 'véletlen',
    seed: 'Térkép-mag',
    seedHint: 'Ugyanaz a mag ugyanazt a térképet adja',
    reroll: 'Új véletlen mag',
    back: 'Vissza',
    start: 'Játék indítása',
    loading: 'Betöltés…',
    summary: (players: number, tiles: number) => `${players} játékos · ${tiles}×${tiles} mező`,
    victory: 'Győzelem',
    victories: {
      conquest: 'Hódítás',
      conquest_wonder: 'Hódítás vagy Csoda',
      conquest_time: 'Hódítás vagy idő',
      all: 'Hódítás, Csoda vagy idő',
      regicide: 'Királygyilkos',
      hill: 'A domb ura',
    },
    /** Under the victory row on a template without a hill (M19). */
    hillOnly: (maps: readonly string[]) => `A domb ura csak ${listOf(maps)} térképen játszható.`,
    /** Under the victory row on a template with sea (M19). */
    regicideOnly: (maps: readonly string[]) => `A Királygyilkos csak tenger nélküli térképen játszható (${listOf(maps)}).`,
    /** The template took the chosen hill away (M19). */
    hillReset: (mode: string) => `A domb ura ezen a térképen nem játszható, ezért a győzelem módja visszaállt: ${mode}.`,
    /** The template took the chosen Regicide away (M19). */
    regicideReset: (mode: string) => `A Királygyilkos ezen a térképen nem játszható, ezért a győzelem módja visszaállt: ${mode}.`,
    allies: 'Szövetségesek',
    /** Under the allies row: who is on whose side (M16). */
    alliesHint: (allies: number, enemies: number) =>
      allies === 0 ? 'Minden gépi ellenfél ellened játszik' : `Csapatod: te és ${allies} gépi szövetséges · ellenfél: ${enemies}`,
    treaty: 'Fegyverszünet',
    treatyLabel: (minutes: number) => (minutes === 0 ? 'Nincs' : `${minutes} perc`),
    startResources: 'Kezdő nyersanyag',
    startResourceNames: { normal: 'Normál', high: 'Magas', deathmatch: 'Halálmeccs' },
    speed: 'Sebesség',
    speedLabel: (speed: number) => `${String(speed).replace('.', ',')}×`,
    /** The season row (M37). */
    season: 'Évszak',
    seasonNames: { cycle: 'Váltakozó', spring: 'Tavasz', summer: 'Nyár', autumn: 'Ősz', winter: 'Tél' },
    mapFailed: 'Ezzel a térkép-maggal nem sikerült játszható térképet készíteni. Válassz másik magot vagy térképtípust.',
  },
  game: {
    sceneActive: 'GameScene aktív',
    hint: 'WASD / nyilak — kamera · Egér-kerék — zoom · Bal klikk — kijelölés · Jobb klikk — mozgás',
  },
  resources: {
    food: 'Étel',
    wood: 'Fa',
    gold: 'Arany',
  },
  ages: {
    roman: 'Római kor',
    medieval: 'Középkor',
    enlightenment: 'Felvilágosodás',
  },
  techs: {
    feudalism: { name: 'Feudalizmus', role: 'Belépés a Középkorba' },
    enlightenment: { name: 'Felvilágosodás', role: 'Belépés a Felvilágosodás korába' },
    blade_sharpening_1: { name: 'Penge élesítése I', role: '+1 közelharci támadás' },
    blade_sharpening_2: { name: 'Penge élesítése II', role: '+1 további közelharci támadás' },
    arrow_sharpening_1: { name: 'Nyilak élesítése I', role: '+1 távolsági támadás (íjászok, számszeríjászok, muskétások)' },
    arrow_sharpening_2: { name: 'Nyilak élesítése II', role: '+1 további távolsági támadás' },
    armor_1: { name: 'Páncél I', role: '+1 közelharci védelem' },
    armor_2: { name: 'Páncél II', role: '+1 további közelharci védelem' },
    shield_1: { name: 'Pajzs I', role: '+1 távolsági védelem' },
    shield_2: { name: 'Pajzs II', role: '+1 további távolsági védelem' },
    double_saw: { name: 'Kettős fűrész', role: '+10% fa gyűjtési sebesség' },
    two_man_saw: { name: 'Kétember fűrész', role: '+15% fa gyűjtési sebesség' },
    steam_saw: { name: 'Gőzfűrész', role: '+20% fa gyűjtési sebesség' },
    gold_mining_1: { name: 'Arany-bányászat I', role: '+15% arany gyűjtési sebesség' },
    gold_mining_2: { name: 'Arany-bányászat II', role: '+15% arany gyűjtési sebesség' },
    deep_mining: { name: 'Mély-bányászat', role: '+20% arany gyűjtési sebesség' },
    crop_rotation: { name: 'Vetésforgó', role: '+15% étel gyűjtési sebesség farmokról' },
    heavy_plow: { name: 'Ekés szántás', role: '+15% étel gyűjtési sebesség farmokról' },
    mechanized_harvest: { name: 'Gépesített aratás', role: '+20% étel gyűjtési sebesség farmokról' },
    artisan_guilds: { name: 'Kézműves céhek', role: 'Minden ház +2 népesség-limit' },
    infantry_march: { name: 'Gyaloglósulás', role: 'A gyalogosok 10%-kal gyorsabbak' },
    cavalry_training: { name: 'Lovas kiképzés', role: 'A lovasok +10% életerőt kapnak' },
    wheelbarrow: { name: 'Talicska', role: 'A falusiak 10%-kal gyorsabbak' },
    treadmill_crane: { name: 'Taposókerekes daru', role: 'Az építés 20%-kal gyorsabb' },
    husbandry: { name: 'Lótenyésztés', role: 'A lovasok 10%-kal gyorsabbak' },
    cavalry_armor: { name: 'Lovas vértezet', role: 'A lovasok +15% életerőt kapnak' },
    forced_march: { name: 'Erőltetett menet', role: 'A gyalogosok további 10%-kal gyorsabbak' },
    conscription: { name: 'Sorozás', role: 'Laktanyában, lőtéren és istállóban 25%-kal gyorsabb képzés' },
    chemistry: { name: 'Kémia', role: '+1 távolsági támadás a muskétásoknak és az ágyúknak' },
    sanctity: { name: 'Szentség', role: 'A szerzetesek +50% életerőt kapnak' },
    fervor: { name: 'Buzgóság', role: 'A szerzetesek 15%-kal gyorsabbak' },
    illumination: { name: 'Megvilágosodás', role: 'Térítés után feleannyi idő kell az újabbhoz' },
  },
  population: 'Népesség',
  units: {
    villager: 'Falusi',
    scout: 'Felderítő',
    swordsman: 'Kardforgató',
    archer: 'Íjász',
    knight: 'Lovag',
    pikeman: 'Lándzsás',
    crossbowman: 'Számszeríjász',
    musketeer: 'Muskétás',
    cannon: 'Ágyú',
    cavalry: 'Lovasság',
    hussar: 'Huszár',
    longbowman: 'Hosszúíjász',
    landsknecht: 'Landsknecht',
    mousquetaire: 'Királyi muskétás',
    conquistador: 'Konkvisztádor',
    legionary: 'Légiós',
    cossack: 'Kozák',
    sissi: 'Sissi',
    winged_hussar: 'Szárnyas huszár',
    janissary: 'Janicsár',
    monk: 'Szerzetes',
    fishing_boat: 'Halászhajó',
    transport: 'Szállítóhajó',
    galley: 'Gálya',
    frigate: 'Fregatt',
    trade_cart: 'Kereskedőkocsi',
    trade_ship: 'Kereskedőhajó',
    king: 'Király',
  },
  buildings: {
    town_center: 'Városháza',
    house: 'Ház',
    farm: 'Farm',
    lumber_camp: 'Faraktár',
    mining_camp: 'Bányászkunyhó',
    barracks: 'Laktanya',
    archery_range: 'Lőtér',
    stable: 'Istálló',
    blacksmith: 'Kovácsműhely',
    foundry: 'Ágyúöntöde',
    tower: 'Őrtorony',
    wall: 'Fal',
    wonder: 'Csoda',
    monastery: 'Kolostor',
    dock: 'Kikötő',
    market: 'Piac',
    landmark: 'Egyedi épület',
  },
  /** Each nation's landmark (M17): its name and one-line effect; numbers come from LANDMARK. */
  landmarks: {
    hungarian: { name: 'Végvár', role: `Erőd: távolról lő, mint az őrtorony, erősebben (${LANDMARK.fort.range} mező)` },
    english: { name: 'Királyi hajógyár', role: `A kikötő ${pct(LANDMARK.dockTrainSpeed)}-kal gyorsabban képez` },
    german: { name: 'Hanza-kontor', role: `A kereskedelem ${pct(LANDMARK.tradeGold)}-kal több aranyat hoz` },
    french: { name: 'Akadémia', role: `A kutatás ${pct(LANDMARK.researchSpeed)}-kal gyorsabb` },
    spanish: { name: 'Pénzverde', role: `Percenként ${LANDMARK.mintGoldPerMin} aranyat termel` },
    italian: { name: 'Bankház', role: 'Jobb piaci árak: kisebb eladási díj, lassabban romló ár' },
    russian: { name: 'Osztrog', role: `Gerenda-erőd: távolról lő, mint az őrtorony, erősebben (${LANDMARK.fort.range} mező)` },
    finnish: { name: 'Szauna', role: `A ${LANDMARK.sauna.range} mezőn belül álló saját egységeket gyógyítja (${LANDMARK.sauna.healPerSec} életerő/mp)` },
    polish: { name: 'Wieliczkai sóbánya', role: `Percenként ${LANDMARK.mintGoldPerMin} aranyat termel` },
    ottoman: { name: 'Hamam', role: `A ${LANDMARK.sauna.range} mezőn belül álló saját egységeket gyógyítja (${LANDMARK.sauna.healPerSec} életerő/mp)` },
  },
  /** The right-edge side panel (M7): scores and villager activity. */
  side: {
    score: 'Pontszám',
    villagers: 'Falusiak',
    you: 'Te',
    /** Chip on an allied player's score row (M16). */
    ally: 'Szövetséges',
    defeated: 'Legyőzve',
    /** `key`: the score panel key as bound. */
    collapse: (key: string) => `Panel összecsukása (${key})`,
    expand: (key: string) => `Pontszám és falusiak (${key})`,
    activity: {
      food: 'Étel',
      wood: 'Fa',
      gold: 'Arany',
      build: 'Építés',
      idle: 'Tétlen',
      other: 'Egyéb',
    },
    selectRow: (n: number, what: string) => `${n} falusi kijelölése (${what.toLowerCase()})`,
    total: (n: number) => `${n} falusi összesen`,
  },
  hud: {
    /** The season and weather chip next to the clock (M37): „Ősz · eső”. */
    seasonNames: { spring: 'Tavasz', summer: 'Nyár', autumn: 'Ősz', winter: 'Tél' },
    weatherNames: { clear: 'derült', rain: 'eső', storm: 'zivatar', snow: 'havazás', fog: 'köd' },
    seasonChip: (season: string, weather: string) => `${season} · ${weather}`,
    /** The chip's tooltip: whole game minutes left of the cycling season. */
    seasonLeft: (minutes: number) => `Még ${minutes} perc az évszakból`,
    /** The chip's tooltip when the season is fixed in the setup. */
    seasonFixed: 'Rögzített évszak',
    /** The idle villager key (M25) found none. */
    noIdleVillager: 'Nincs tétlen falusi',
    /** The idle villager key with Shift (M35) found no idle fighter. */
    noIdleFighter: 'Nincs tétlen katona',
    /** A Shift placement (M28) where every selected villager's build queue is full. */
    buildQueueFull: 'Az építési sor megtelt',
    /** An attack alert (M29) far from the camera; `key` is the jump key's label. */
    attackedUnits: (key: string) => `Támadás éri az egységeidet! (${key}: odaugrás)`,
    attackedBuilding: (key: string) => `Támadás éri egy épületedet! (${key}: odaugrás)`,
    /** The alert jump key (M29) found no recent alert. */
    noRecentAlert: 'Nincs friss riasztás',
    /** M31: after a speed change. */
    speedChanged: (label: string) => `Sebesség: ${label}`,
    speedTip: (key: string) => `Játéksebesség · kattintás vagy ${key}: a következő`,
    /** The attack-move key (M26) armed: the next click on the map sends the fighters. */
    attackMoveArmed: 'Támadó mozgás: kattints a térképen a célra (jobb klikk vagy Esc: mégse)',
    /** The patrol key (M27) armed: the next click on the map sets the far end. */
    patrolArmed: 'Őrjárat: kattints a térképen a túlsó végpontra (jobb klikk vagy Esc: mégse)',
    /** The stance buttons (M27) on the selection panel. */
    stance: 'Magatartás',
    stances: { aggressive: 'Agresszív', defensive: 'Védekező', standGround: 'Helyben álló' },
    stanceTips: {
      aggressive: 'Magától megtámadja a közeli ellenséget, és messzire üldözi.',
      defensive: 'Csak a nagyon közeli ellenséget támadja, és csak röviden üldözi.',
      standGround: 'Nem mozdul: csak a lőtávján belüli ellenséget támadja.',
    },
    noSelection: 'Nincs kijelölés',
    noSelectionHint: 'Kattints egy egységre vagy épületre, vagy húzz keretet több egységhez.',
    hp: 'Életerő',
    attack: 'Sebzés',
    range: 'Hatótáv',
    speed: 'Sebesség',
    armor: 'Páncél',
    /** Tooltip of the owner badge (player colour + civ name). */
    owner: 'Tulajdonos népe',
    carrying: 'Visz',
    cargo: 'Rakomány',
    /** A trader's route (M17): home ↔ target and the gold one leg brings. */
    route: 'Útvonal',
    routeLine: (home: string, target: string, gold: number) => `${home} ↔ ${target}, ~${gold} arany/út`,
    routeAlly: (name: string) => `${name} (szövetséges)`,
    noRoute: 'Nincs útvonal — jobb klikk egy másik saját vagy szövetséges piacra (hajóval kikötőre)',
    unload: 'Kirakodás',
    unloadTip: 'A rakomány partra száll a legközelebbi szárazföldön (jobb klikk a partra: ott száll ki).',
    /** The town bell (M36): the town centre's button, its sheltered row and notices. */
    bell: 'Harang',
    bellTip: 'A közeli falusiak abbahagyják a munkát, és a legközelebbi városházába menekülnek; amíg bent vannak, a városháza lő.',
    allClear: 'Vége a riadónak',
    allClearTip: 'A menedékben lévő falusiak kijönnek, és folytatják, amit a harang előtt csináltak.',
    sheltered: 'Menedékben',
    bellRung: (sent: number, full: number) =>
      full > 0 ? `Megszólalt a harang: ${sent} falusi menedékbe indul, ${full} nem fér be` : `Megszólalt a harang: ${sent} falusi menedékbe indul`,
    bellNobody: 'Nincs falusi a harang közelében',
    bellNoRoom: 'A városházák megteltek, a falusiak dolgoznak tovább',
    allClearDone: (n: number) => `Vége a riadónak: ${n} falusi visszatér a munkájához`,
    /** The market's exchange buttons (M17). */
    market: {
      title: 'Csere',
      lot: { food: 'étel', wood: 'fa' },
      buy: (lot: number, res: string, gold: number) => `Vétel ${lot} ${res} — ${gold} arany`,
      sell: (lot: number, res: string, gold: number) => `Eladás ${lot} ${res} — ${gold} arany`,
      tip: 'Minden vétel drágítja, minden eladás olcsóbbítja az adott nyersanyagot; az eladásnál díj vonódik le.',
    },
    amount: 'Készlet',
    queue: 'Kiképzési sor',
    build: 'Építés',
    train: 'Kiképzés',
    commands: 'Parancsok',
    /** A command button's hotkey in its tooltip (M30). */
    hotkey: (key: string) => `(${key})`,
    minimap: 'Térkép',
    /** The Haza button (top-left); `key`: the home key as bound. */
    home: 'Haza',
    homeTip: (key: string) => `Vissza a városházához (${key}) · több városháza között lépked`,
    zoomIn: 'Nagyítás',
    zoomOut: 'Kicsinyítés',
    /** The top bar's population counter opens the side panel's villager view. */
    populationTip: 'Népesség · kattints: mit csinálnak a falusiak',
    underConstruction: 'Építés alatt',
    /** A selected villager's role line while it repairs a building (M18). */
    repairing: 'Javít',
    enemy: 'Ellenség',
    /** An allied player's unit or building (M16). */
    ally: 'Szövetséges',
    selectedMore: 'további kijelölve',
    population: 'Népesség',
    wallLineHint: (segments: number, wood: number) => `${segments} szakasz · ${wood} fa`,
    wallPlacementHint: 'húzd az egeret a fal lerakásához · Jobb klikk / ESC: mégse',
    placementHint: 'kattints a térképre az elhelyezéshez · Jobb klikk / ESC: mégse',
    notEnough: {
      food: 'Nincs elég étel',
      wood: 'Nincs elég fa',
      gold: 'Nincs elég arany',
    },
    populationFull: 'Elérted a népesség-limitet — építs házat!',
    queueFull: 'A kiképzési sor megtelt',
    /** M32: a Shift-batch that stopped part-way. */
    notEnoughResources: 'Nincs elég nyersanyag',
    batchPartial: (n: number, why: string) => `${n} egység került a sorba — ${why.charAt(0).toLowerCase()}${why.slice(1)}`,
    /** M32: the train button's tooltip line for Shift. */
    batchTip: (n: number) => `Shift: ${n} egység`,
    /** M32: the queue items' tooltip. */
    queueItemTip: (unit: string) => `${unit} · kattintás: visszavonás, Shift+kattintás: az egész sor`,
    researching: 'Kutatás',
    ageRequired: 'szükséges',
    trainingBusy: 'A városháza éppen kiképez — várd meg vagy töröld a sort',
    researchBusy: 'A városháza éppen kutat — nem képezhet ki egységet',
    researchRunning: 'Már folyik egy kutatás',
    uniqueBuilt: 'Ebből csak egy építhető',
    researchElsewhere: 'Ezt a fejlesztést már egy másik épület kutatja',
    seconds: 'mp',
    ageReached: {
      2: 'Beléptél a Középkorba!',
      3: 'Beléptél a Felvilágosodás korába!',
    },
    /** `keys`: the camera pan keys as bound (keymap.keysHint), e.g. 'WASD'; `gesture`: the command gesture's key (null: none). */
    controls: (keys: string, gesture: string | null) =>
      `${keys}: kamera · Görgő / csípés: zoom · Jobb klikk${gesture === null ? '' : ` vagy ${gesture}+klikk`}: parancs`,
    wonderClock: (t: string) => `Csoda: ${t}`,
    /** The time-limit clock (time victory): time left until the best score wins. */
    timeLimitClock: (t: string) => `Időkorlát: ${t}`,
    timeLimitLeader: 'Éllovas',
    timeLimitLeaderYou: 'Te vezetsz',
    /** Team match (M16): the human's team leads / the enemy team leads. */
    timeLimitLeaderTeam: 'Csapatod vezet',
    timeLimitLeaderEnemyTeam: 'Az ellenséges csapat vezet',
    timeLimitFinal: 'Az utolsó 5 perc! A legtöbb pont nyer.',
    wonderOwn: 'Felépült a Csodád! Tartsd meg 10 percig a győzelemhez.',
    wonderAlly: 'Szövetségesed Csodája elkészült — 10 perc múlva győztök!',
    wonderEnemy: (id: number) => `A(z) ${id}. játékos Csodát épített — 10 perc múlva győz!`,
    wonderLost: 'Egy Csoda elpusztult.',
    /** Conversions (M11). */
    convertedToYou: (unit: string) => `Egy ellenséges ${unit} áttért hozzád`,
    convertedFromYou: (unit: string) => `Egy ${unit} egységedet áttérítették`,
    /** The selection panel's delete button; `pct` is the refund of a site (0 = none). */
    deleteBuilding: (pct: number) => (pct > 0 ? `Törlés · +${pct} %` : 'Törlés'),
    /** The armed button, waiting for the confirming second press. */
    deleteConfirm: (pct: number) => (pct > 0 ? `Biztosan? · +${pct} %` : 'Biztosan törlöd?'),
    /** Armed on the owner's only town centre: deleting it loses the match. */
    deleteConfirmLast: 'Utolsó városháza – vereség!',
    /** `key`: the delete key's label as bound. */
    deleteTip: (pct: number, key: string) =>
      pct > 0
        ? `Az épület lebontása, az ára ${pct} %-a visszajár. Kattints kétszer (vagy ${key}).`
        : `Az épület lebontása, visszatérítés nélkül. Kattints kétszer (vagy ${key}).`,
  },
  resourceNodes: {
    food: 'Bogyós bokor',
    wood: 'Fa',
    gold: 'Arany-lelőhely',
  },
  unitRoles: {
    villager: 'Gyűjt és épít',
    scout: 'Gyors felderítő',
    swordsman: 'Közelharci gyalogos',
    archer: 'Távolsági gyalogos',
    knight: 'Nehézlovas',
    pikeman: 'Lovasság-ellenes',
    crossbowman: 'Erős távolsági',
    musketeer: 'Lőfegyveres',
    cannon: 'Ostromgép',
    cavalry: 'Könnyűlovas',
    hussar: 'Portyázó könnyűlovas',
    longbowman: 'Nagy lőtávú íjász',
    landsknecht: 'Lovasság-ellenes zsoldos',
    mousquetaire: 'Elit lőfegyveres',
    conquistador: 'Páncélos lovas',
    legionary: 'Nyílálló gyalogos',
    cossack: 'Portyázó lovas',
    sissi: 'Gyors portyázó íjász',
    winged_hussar: 'Rohamozó lovas',
    janissary: 'Elit íjász',
    monk: 'Gyógyít · ellenséges egységet térít',
    fishing_boat: 'Halból ételt gyűjt · a kikötőbe viszi',
    transport: `Legfeljebb ${NAVAL.transportCapacity} szárazföldi egységet visz át a vízen`,
    galley: 'Távolsági hajó · hajók és a part ellen',
    frigate: 'Ágyús hadihajó · épület- és hajórombolás',
    trade_cart: 'Két saját vagy szövetséges piac között ingázik · aranyat hoz',
    trade_ship: 'Két saját vagy szövetséges kikötő között ingázik · aranyat hoz',
    king: 'Nem harcol · ha elesik, a gazdája kiesik',
  },
  buildingRoles: {
    town_center: 'Falusiak képzése · nyersanyag-lerakó',
    house: 'Növeli a népesség-limitet',
    farm: 'Végtelen étel-forrás',
    lumber_camp: 'Fa-lerakó',
    mining_camp: 'Arany-lerakó',
    barracks: 'Gyalogság kiképzése',
    archery_range: 'Íjászok kiképzése',
    stable: 'Lovasság kiképzése',
    blacksmith: 'Fejlesztések',
    foundry: 'Ágyúk gyártása',
    tower: 'Védelmi torony',
    wall: 'Védőfal',
    wonder: 'Győzelmi emlékmű',
    monastery: 'Szerzeteseket képez',
    dock: 'Hajókat képez · a halászhajók ide hozzák a halat',
    market: 'Étel és fa vétele, eladása aranyért',
    landmark: 'A nép egyedi épülete · csak egy építhető',
  },
  mapLoading: {
    kicker: 'Térkép előkészítése',
    title: 'A táj formálódik',
    body: 'Sziklák, partok és erdők rajzolása…',
  },
  gameOver: {
    victoryTitle: 'Győzelem!',
    defeatTitle: 'Vereség',
    /** Body line per cause and outcome. */
    bodies: {
      conquest: {
        victory: 'Minden ellenfél városházája elpusztult. A föld a tiéd.',
        defeat: 'Az ellenfelek legyőztek téged. Még egy menet?',
      },
      wonder: {
        victory: 'Csodád 10 percig dacolt az ellenséggel. A győzelem a tiéd.',
        defeat: 'Egy ellenfél Csodája 10 percig állt. Még egy menet?',
      },
      time: {
        victory: 'Lejárt a 60 perc, és a te pontszámod a legmagasabb. A győzelem a tiéd.',
        defeat: 'Lejárt a 60 perc, és egy ellenfél több pontot gyűjtött. Még egy menet?',
      },
      mission: {
        victory: 'Minden célt teljesítettél. A küldetés sikerült.',
        defeat: 'A küldetés nem sikerült. Próbáld újra!',
      },
      regicide: {
        victory: 'Minden ellenfél kiesett. A trón a tiéd.',
        defeat: 'Elesett a királyod. Még egy menet?',
      },
      hill: {
        victory: `Összesen ${HILL_MINUTES} percig tartottad a dombot. A győzelem a tiéd.`,
        defeat: `Egy ellenfél összesen ${HILL_MINUTES} percig tartotta a dombot. Még egy menet?`,
      },
    },
    /** Body lines in a team match (M16): the team wins or loses together, the human loses alone when their town centres fall. */
    teamBodies: {
      conquest: {
        victory: 'Az ellenséges csapat minden városházája elpusztult. A föld a csapatodé.',
        defeat: 'Elestek a városházáid, számodra véget ért a meccs. Még egy menet?',
      },
      wonder: {
        victory: 'Csapatod Csodája 10 percig dacolt az ellenséggel. A győzelem a tiétek.',
        defeat: 'Az ellenséges csapat Csodája 10 percig állt. Még egy menet?',
      },
      time: {
        victory: 'Lejárt a 60 perc, és csapatod összpontszáma a legmagasabb. A győzelem a tiétek.',
        defeat: 'Lejárt a 60 perc, és az ellenséges csapat több pontot gyűjtött. Még egy menet?',
      },
      regicide: {
        victory: 'Az ellenséges csapat minden tagja kiesett. A trón a csapatodé.',
        defeat: 'Elesett a királyod, számodra véget ért a meccs. Még egy menet?',
      },
      hill: {
        victory: `Csapatod összesen ${HILL_MINUTES} percig tartotta a dombot. A győzelem a tiétek.`,
        defeat: `Az ellenséges csapat összesen ${HILL_MINUTES} percig tartotta a dombot. Még egy menet?`,
      },
    },
    backToMenu: 'Vissza a főmenübe',
    statsHeader: 'Statisztika',
    durationLabel: 'Játékidő',
    causeLabel: 'Döntött',
    causes: { conquest: 'Hódítás', wonder: 'Csoda', time: 'Idő', mission: 'Küldetés', regicide: 'Királygyilkos', hill: 'A domb ura' },
    /** The player table. */
    players: 'Játékosok',
    human: 'Te',
    /** Chip on an allied player's row (M16). */
    ally: 'Szövetséges',
    outcomes: { winner: 'Győztes', defeated: 'Legyőzve', standing: 'Talpon' },
    ageLabel: (a: number) => `${a}. kor`,
  },
  /** Saved games (CLAUDE.md §5.4). */
  save: {
    title: 'Mentés',
    loadTitle: 'Betöltés',
    /** Kicker over the slot list. */
    kicker: 'Mentett játékok',
    slotName: (n: number) => `${n}. hely`,
    autoSlot: 'Automatikus mentés',
    empty: 'Üres hely',
    overwrite: 'Felülírod ezt a mentést?',
    loadConfirm: 'Betöltöd ezt a mentést? A nem mentett haladás elvész.',
    saved: 'Játék mentve',
    autosaved: 'Automatikus mentés kész',
    errors: {
      unavailable: 'A mentés nem érhető el ebben a böngészőben (privát mód?)',
      corrupt: 'Sérült mentés — nem tölthető be',
      newer: 'Újabb játékverzióval készült mentés',
      loadFailed: 'A mentés betöltése nem sikerült',
      saveFailed: 'A mentés nem sikerült',
    },
    /** Save sharing (M10): a slot's save as a JSON file, and loading one. */
    exportSlot: 'Exportálás',
    exportSlotLabel: (slot: string) => `${slot} exportálása JSON-fájlba`,
    exported: 'A mentés letöltése elindult',
    importFile: 'Importálás fájlból',
    importing: 'Fájl beolvasása…',
    /** The exported file's name (slot: 1..5 or "auto", date: YYYY-MM-DD). */
    exportFile: (slot: string, date: string) => `saecula-mentes-${slot}-${date}.json`,
    importErrors: {
      tooLarge: (mb: number) => `A fájl túl nagy (legfeljebb ${mb} MB)`,
      unreadable: 'A fájl nem olvasható',
      corrupt: 'Ez a fájl nem Saecula-mentés, vagy sérült',
      newer: 'Újabb játékverzióval készült mentés',
    },
  },
  /** The lost-WebGL-context card (1.0 safeguard): the match is saved, the page reloads into it. */
  contextLost: {
    kicker: 'Grafikus hiba',
    title: 'A grafikus megjelenítés leállt',
    /** Why it can happen, under the title. */
    cause: 'A böngésző visszavette a játék grafikus memóriáját (kevés videomemória vagy illesztőprogram-hiba).',
    saving: 'A meccs mentése folyamatban…',
    saved: 'A meccs állását elmentettük. Újratöltés után onnan folytathatod.',
    notSaved: 'A meccs mentése nem sikerült. Újratöltés után az utolsó automatikus mentésből folytathatod, ha van.',
    noMatch: 'Töltsd újra az oldalt a folytatáshoz.',
    resume: 'Újratöltés és folytatás',
    reload: 'Oldal újratöltése',
    /** On the main menu after the reload, when the autosave cannot be loaded. */
    resumeFailed: 'Az automatikus mentés nem tölthető be',
  },
  /** The statistics screen (main menu): the local match log. */
  stats: {
    kicker: 'Eddigi meccseid',
    title: 'Statisztika',
    kpis: { matches: 'Meccsek', winRate: 'Győzelmi arány', avgLength: 'Átlagos hossz', bestScore: 'Legjobb pontszám' },
    /** Under the matches tile. */
    record: (wins: number, defeats: number, abandoned: number) => `${wins} győzelem · ${defeats} vereség · ${abandoned} feladva`,
    byCiv: 'Néped szerint',
    byDifficulty: 'Nehézség szerint',
    /** A group row's count: wins of matches. */
    groupCount: (wins: number, matches: number) => `${wins} / ${matches}`,
    recent: 'Legutóbbi meccsek',
    recentHint: (shown: number, total: number) => (shown < total ? `a legutóbbi ${shown} (összesen ${total})` : `${total} meccs`),
    outcomes: { victory: 'Győzelem', defeat: 'Vereség', abandoned: 'Feladva' },
    opponents: (n: number) => `${n} ellenfél`,
    scoreLabel: 'pont',
    emptyTitle: 'Még nincs lejátszott meccs',
    emptyBody: 'Játssz egy meccset: a végén — vagy ha a szünetből kilépsz — ide kerül minden fontos adata.',
    corrupt: (n: number) => `${n} sérült bejegyzés kihagyva`,
    unavailable: 'A meccsnapló nem érhető el ebben a böngészőben (privát mód?)',
    export: 'Exportálás (JSON)',
    exported: 'A meccsnapló letöltése elindult',
    /** The exported file's name (date: YYYY-MM-DD). */
    exportFile: (date: string) => `saecula-meccsek-${date}.json`,
  },
  /** The campaign (M13): mission list, briefing, objectives and closing texts. */
  campaign: {
    kicker: 'Saecula krónikája',
    title: 'Kampány',
    intro: 'Kezdd az oktató küldetéssel, ha most ismerkedsz a játékkal. Utána három fejezet, kilenc küldetés vezet Rómától a felvilágosodásig: mindegyik a következőt nyitja meg, a teljesítetteket újrajátszhatod. A rövid küldetések bármikor játszhatók.',
    missionNumber: (n: number) => `${n}. küldetés`,
    /** The list's section titles (M20, M24): the three chapters and the short scenarios. */
    sections: {
      chapters: ['I. fejezet · Rómától a felvilágosodásig', 'II. fejezet · Tengerek, kereskedők, királyok', 'III. fejezet · Sas és félhold'] as readonly string[],
      short: 'Rövid küldetések · bármikor játszhatók',
    },
    /** A short scenario's list badge and briefing kicker (M20). */
    shortBadge: (n: number) => `R${n}`,
    shortKicker: 'Rövid küldetés',
    status: { locked: 'Zárolva', available: 'Elérhető', completed: 'Teljesítve' },
    lockedHint: 'Előbb teljesítsd az előző küldetést.',
    objectivesTitle: 'Célok',
    start: 'Küldetés indítása',
    replay: 'Újrajátszás',
    objectiveDone: (text: string) => `Cél teljesítve: ${text}`,
    objectives: {
      reachAge: (age: string) => `Lépj be: ${age}`,
      ownBuildings: (name: string, n: number) => (n === 1 ? `Építs fel: ${name}` : `Építs fel ${n} épületet: ${name}`),
      ownUnits: (name: string, n: number) => `Képezz ${n} egységet: ${name}`,
      survive: (min: number) => `Tarts ki ${min} percig (a városházád álljon)`,
      /** By the mission's victory mode (M20). */
      winMatch: {
        conquest: 'Nyerd meg a meccset (hódítás)',
        conquest_wonder: 'Nyerd meg a meccset (hódítás vagy Csoda)',
        conquest_time: 'Nyerd meg a meccset (hódítás vagy idő)',
        all: 'Nyerd meg a meccset (hódítás, Csoda vagy idő)',
        regicide: 'Nyerd meg a meccset (királygyilkosság vagy hódítás)',
        hill: 'Nyerd meg a meccset (a domb megtartása vagy hódítás)',
      },
      built: (name: string, n: number) => (n === 1 ? `Építs egy új épületet: ${name}` : `Építs ${n} új épületet: ${name}`),
      gathered: (resource: string, n: number) => `Gyűjts ${n} egységnyi nyersanyagot: ${resource}`,
      repaired: (n: number) => (n === 1 ? 'Javíts meg egy sérült épületet' : `Javíts meg ${n} sérült épületet`),
    },
    /** The objective's progress, e.g. "1 / 2" (minutes for a survive objective). */
    progress: (have: number, need: number) => `${have} / ${need}`,
    /** The step-by-step tutorial (M18): the first row of the campaign list, outside the mission chain. */
    tutorial: {
      title: 'Első lépések',
      place: 'Oktató küldetés · Magyarok · kicsi Mezőség · 20 perc fegyverszünet',
      /** The list row's badge (in place of a mission number). */
      badge: 'Okt.',
      kicker: 'Oktató küldetés',
      briefing:
        'Ez a küldetés lépésről lépésre megtanítja a játék alapjait: nyersanyaggyűjtés, építés, kiképzés, javítás és korváltás. A célok egymás után jönnek, mindegyik alatt egy tipp mondja meg, mit és hol kell kattintani. Húsz perc fegyverszünet van: addig senki sem támadhat.',
      victory: 'Megtanultad az alapokat: a falu él, a sereg áll, és beléptél a középkorba. Indulhat a kampány!',
      defeat: 'A falu elesett. Semmi baj: indítsd újra az oktató küldetést, és haladj a tippek szerint.',
      /** The tutorial's objective lines, one per step, given the step's need (in place of the generic objective lines). */
      steps: [
        (n: number) => `Gyűjts ${n} fát`,
        () => 'Építs egy házat',
        (n: number) => `Gyűjts ${n} ételt`,
        (n: number) => `Legyen ${n} falusid`,
        () => 'Építs laktanyát',
        (n: number) => `Képezz ${n} kardforgatót`,
        () => 'Javítsd meg a sérült házat',
        () => 'Lépj a középkorba',
      ] as readonly ((need: number) => string)[],
      /** The command click as the controls are set: the right click, and the gesture's left click when one is set (a verb phrase). */
      command: (gestureKey: string | null) => (gestureKey === null ? 'kattints jobb gombbal' : `kattints jobb gombbal (vagy ${gestureKey}+klikkel)`),
      /** One hint per step, in objective order: `cmd` is `command(...)`, `age` the age-up's food and gold cost. */
      hints: [
        ({ cmd }: TutorialHintArgs) => `Jelölj ki egy falusit bal klikkel, majd ${cmd} egy fára: a falusi kivágja, és a fát a városházára hordja.`,
        () => 'Jelölj ki egy falusit, a parancspanelen válaszd a Házat, és tedd le bal klikkel egy szabad, füves helyre.',
        ({ cmd }: TutorialHintArgs) => `Küldj falusit a bogyós bokrokhoz (${cmd} a bokorra), vagy építs farmot: az étel is a városházára kerül.`,
        () => 'Jelöld ki a városházát bal klikkel, és a parancspanelen képezz falusiakat (ételbe kerülnek).',
        () => 'Jelölj ki egy falusit, a parancspanelen válaszd a Laktanyát, és tedd le bal klikkel egy szabad helyre.',
        () => 'Jelöld ki a laktanyát bal klikkel, és képezz kardforgatókat (ételbe és aranyba kerülnek).',
        ({ cmd }: TutorialHintArgs) => `Jelölj ki egy falusit, majd ${cmd} a sérült házra (kalapács-kurzor): a falusi megjavítja. A javítás nyersanyagba kerül.`,
        ({ cmd, ageFood, ageGold }: TutorialHintArgs) =>
          `A korváltás ${ageFood} ételbe és ${ageGold} aranyba kerül. Aranyért küldj falusiakat az aranyérhez (${cmd} az aranyra), majd jelöld ki a városházát, és a parancspanelen indítsd a korváltást a középkorba.`,
      ] as readonly ((args: TutorialHintArgs) => string)[],
    },
    missions: {
      first_monastery: {
        title: 'Az első kolostor',
        place: 'Magyarok · kicsi Mezőség · 1 könnyű ellenfél',
        briefing:
          'A római utak mentén új hit terjed. A törzsfők azt akarják, hogy a népnek saját kolostora legyen, ahol szerzetesek gyógyítják a sebesülteket, és békével fordítják maguk felé a szomszédokat. Fejlődj a középkorba, emeld fel a kolostort, és képezz két szerzetest.',
        victory: 'A kolostor harangja először szólal meg a völgyben. A szerzetesek útnak indulnak; a hír eljut a határ menti várakhoz is.',
        defeat: 'A városháza elesett, a kolostor csak terv maradt. Gyűjts erőt, és próbáld újra.',
      },
      border_guards: {
        title: 'A határ őrei',
        place: 'Angolok · közepes Erődítmény · 2 közepes ellenfél · középkorból indulva',
        briefing:
          'A szomszédos német fejedelemségek szövetségre léptek ellenünk. A király parancsa: húsz percig tartsd a határt, amíg a felmentő sereg megérkezik. Építs négy őrtornyot a falak mentén, és ne engedd, hogy a városháza elessen.',
        victory: 'A felmentő sereg zászlói feltűnnek a dombon. A tornyok kitartottak; a határ biztonságban van.',
        defeat: 'A falak leomlottak, a határvidék elveszett. A király új parancsot ad: próbáld újra.',
      },
      age_of_wonders: {
        title: 'Csodák kora',
        place: 'Olaszok · közepes Szigetek · 2 nehéz ellenfél · a felvilágosodásban',
        briefing:
          'A szigetvilág városállamai egy új korszak vezetéséért versengenek. Bőséges kincstárral indulsz: építs Csodát és tartsd meg, vagy foglald el ellenfeleid városházáit. Csak egy út vezet a győzelemhez: nyerd meg a meccset.',
        victory: 'A krónika első fejezete lezárul: a te néped neve fémjelzi a kort. A második fejezet már vár a tengereken túl.',
        defeat: 'A szigetek ura más lett. A krónika utolsó lapja még üres: próbáld újra.',
      },
      new_shores: {
        title: 'Új partok',
        place: 'Spanyolok · közepes Szigetvilág · 1 közepes ellenfél',
        briefing:
          'A korona új földeket keres a tengeren túl, de a szigeted kicsi, és a szomszéd francia flotta is a vizeket kémleli. Építs kikötőt, etesd a népet a tenger halaiból, állíts két gályát a partok védelmére, és lépj a középkorba.',
        victory: 'A gályák vitorlái fehérlenek a láthatáron, a halászok tele hálóval térnek haza. A tenger a tiéd.',
        defeat: 'A sziget elesett, a flotta szétszóródott. Építs gyorsabban kikötőt, és próbáld újra.',
      },
      hansa_roads: {
        title: 'A Hanza útjai',
        place: 'Németek · közepes Mezőség · 1 szövetséges, 2 közepes ellenfél · 20 perc fegyverszünet',
        briefing:
          'A városok kereskedőszövetsége a te vezetésedet várja. A fegyverszünet alatt még béke van, de a riválisok utána fegyvert ragadnak: építs piacot és Hanza-kontort, indíts kereskedőkocsikat a szövetséges piaca felé, és töltsd meg a kincstárat.',
        victory: 'A kocsisorok megtelt ládákkal érkeznek, a kontor mérlege arannyal billen. A Hanza útjai a te városodba vezetnek.',
        defeat: 'A riválisok felégették a raktárakat. Erősítsd meg a várost a fegyverszünet alatt, és próbáld újra.',
      },
      kings_head: {
        title: 'A király feje',
        place: 'Franciák · közepes Vadon · Királygyilkos · 2 nehéz ellenfél · középkorból indulva',
        briefing:
          'Két trónkövetelő vonult fel a vadon szélén, és mindkettő a koronádra tör. Ebben a háborúban a király élete a tét: védd a magadét, és ejtsd el az övékét, vagy rombold le minden városházájukat.',
        victory: 'Az ellenséges királyok elestek, a vadon csendes. A krónika második fejezete lezárul; keleten már gyülekeznek a harmadik szereplői.',
        defeat: 'A király elesett, a korona elveszett. Tartsd közelebb az udvart a sereghez, és próbáld újra.',
      },
      salt_mine: {
        title: 'A sóbánya',
        place: 'Lengyelek · közepes Mezőség · 1 közepes ellenfél (oszmán)',
        briefing:
          'A hegyek mélyén fehér kincs rejlik: só, amely aranyat ér. A király azt akarja, hogy a bánya a te kezedben legyen, mielőtt a déli szomszéd igényt formál rá. Lépj a középkorba, nyisd meg a Wieliczkai sóbányát, és töltsd meg a kincstárat.',
        victory: 'A sóhordók sorban gördülnek a piacra, a kincstár ládái megteltek. A korona gazdag, a szomszéd figyel.',
        defeat: 'A városháza elesett, a bánya aknái beomlottak. Védd jobban a várost, és próbáld újra.',
      },
      janissaries: {
        title: 'A janicsárok',
        place: 'Oszmánok · közepes Erődítmény · 2 közepes ellenfél · középkorból indulva',
        briefing:
          'A szultán új, fegyelmezett gyalogságot akar, amely nem a hűbérurakat, hanem csak őt szolgálja. A határvidék két fejedelme gyanakodva figyel. Építs fürdőt a sebesültek ápolására, képezd ki a janicsárokat, és vezesd a birodalmat a felvilágosodás korába.',
        victory: 'A janicsárok dobjai szólnak a bástyákon. A birodalom új korba lépett, és a hadserege soha nem volt erősebb.',
        defeat: 'A határvidék elveszett. Erősítsd meg a falakat, mielőtt a sereget építed, és próbáld újra.',
      },
      winged_hussars: {
        title: 'A szárnyas huszárok',
        place: 'Lengyelek · közepes Vadon · 2 nehéz ellenfél (oszmán) · a felvilágosodásban',
        briefing:
          'Két nagy sereg vonul a vadonon át a város ellen. A felmentés úton van, de addig neked kell tartanod a falakat. Állítsd fel a szárnyas huszárok ezredét, és ne engedd, hogy a városháza elessen.',
        victory: 'A szárnyak suhogása betölti a völgyet: a huszárok rohama elsöpri az ostromlókat. A Saecula krónikája a te nevedet írja a kor fölé. Gratulálunk, teljesítetted a kampányt!',
        defeat: 'A város elesett, mielőtt a felmentés megérkezett. Építs hamarabb védelmet, és próbáld újra.',
      },
      hill_rush: {
        title: 'A domb',
        place: 'Rövid küldetés · Oroszok · kicsi Erődítmény · A domb ura · 1 közepes ellenfél',
        briefing:
          'A vidék közepén álló dombot az uralja, aki elég sokáig tartja. Középkori sereggel indulsz: foglald el a dombot, és tartsd elég sokáig, mielőtt az ellenfél teszi meg.',
        victory: 'A zászlód a dombtetőn lobog. A vidék a tiéd.',
        defeat: 'A domb másé lett. Vonulj fel hamarabb, és próbáld újra.',
      },
      wonder_race: {
        title: 'Versenyfutás a Csodáért',
        place: 'Rövid küldetés · Finnek · kicsi Mezőség · 1 közepes ellenfél · a felvilágosodásban',
        briefing:
          'A kincstár tele, de a szomszéd is Csodára gyűjt, és a serege már a határon áll. Gyűjts, védd a falakat, és emeld fel a Csodát, mielőtt az ellenfél a magáét befejezi vagy a városodat ostromolja.',
        victory: 'A Csoda áll, a szomszédok csodálattal néznek fel rá. Megnyerted a versenyt.',
        defeat: 'Az ellenfél gyorsabb volt. Állíts több falusit az építkezésre, és próbáld újra.',
      },
      last_stand: {
        title: 'Az utolsó bástya',
        place: 'Rövid küldetés · Magyarok · kicsi Erődítmény · 2 nehéz ellenfél · középkorból indulva',
        briefing:
          'Két sereg vonul a végvár ellen, a felmentés úton van. Erősítsd a falakat, építsd fel a Végvárat, és tartsd a városházát, amíg a felmentők megérkeznek.',
        victory: 'A felmentő sereg kürtje megszólal. A bástya kitartott.',
        defeat: 'A bástya elesett. Építs hamarabb védelmet, és próbáld újra.',
      },
    },
  },
  /** The pause menu (Esc). */
  pause: {
    title: 'Szünet',
    /** Kicker over the title. */
    kicker: 'A játék áll',
    resume: 'Folytatás',
    save: 'Mentés',
    load: 'Betöltés',
    techTree: 'Fejlődési fa',
    keyGuide: 'Irányítás',
    settings: 'Beállítások',
    quit: 'Kilépés a főmenübe',
    quitConfirm: 'Biztosan kilépsz? A nem mentett haladás elvész.',
  },
  /** The controls overview card (M33, pause menu): every key and mouse gesture, grouped. */
  keyGuide: {
    title: 'Irányítás',
    kicker: 'Billentyűk és egérmozdulatok',
    groups: { camera: 'Kamera', selection: 'Kijelölés', orders: 'Parancsok', build: 'Építés és képzés', panels: 'Panelek és játék' },
    keys: {
      arrows: 'Nyilak',
      wheel: 'Görgetés',
      click: 'Kattintás',
      drag: 'Húzás',
      shiftDrag: 'Shift+húzás',
      doubleClick: 'Dupla kattintás',
      shiftDoubleClick: 'Shift+dupla kattintás',
      groupSave: (n: number) => `Ctrl+1–${n}`,
      groupAdd: (n: number) => `Shift+1–${n}`,
      groupRecall: (n: number) => `1–${n}`,
      edge: 'Egér a képernyő szélén',
      minimap: 'Kattintás vagy húzás a térképen',
      wallDrag: 'Húzás a fallal',
      rightClick: 'Jobb klikk',
      gestureClick: (mod: string) => `${mod}+klikk`,
      shiftOrder: 'Shift+parancs',
      shiftTrain: 'Shift+képzés',
      shiftPlace: 'Shift+lerakás',
      queueClick: 'Kattintás a soron',
      shiftQueueClick: 'Shift+kattintás a soron',
      /** M35: Shift + the idle villager key's label. */
      shiftKey: (key: string) => `Shift+${key}`,
      esc: 'Esc',
    },
    rows: {
      pan: 'A kamera mozgatása',
      arrows: 'A kamera mozgatása (fix)',
      select: 'Egy egység vagy épület kijelölése',
      drag: 'Több egység kijelölése kerettel',
      shiftDrag: 'Hozzáadás a kijelöléshez',
      doubleClick: 'A képernyő összes azonos típusú saját egysége vagy épülete',
      shiftDoubleClick: 'Az azonos típusúak hozzáadása',
      groupSave: 'A kijelölés mentése csoportba',
      groupAdd: 'Hozzáadás a csoporthoz',
      groupRecall: 'A csoport előhívása (kétszer gyorsan: oda a kamera); a parancshoz kötött szám a parancsé',
      edge: 'A kamera mozgatása',
      minimap: 'A kamera odaugrik (kis térkép)',
      wallDrag: 'Falszakaszok egy vonalban',
      order: 'Parancs: mozgás, támadás, gyűjtés, építés, javítás',
      shiftOrder: 'Útpont az út végére',
      panel: 'A parancspanel gombjai, helyük szerint (a máshoz kötött betű gombja billentyű nélkül marad)',
      shiftTrain: (n: number) => `${n} egység a sorba egyszerre`,
      shiftPlace: 'Lerakás után az építési mód marad (építési sor)',
      queueClick: 'Egy elem visszavonása a képzési sorból',
      shiftQueueClick: 'Az egész sor visszavonása, teljes visszatérítéssel',
      cancelPlace: 'A lerakás vagy a felkészített parancs megszakítása',
      idleFighter: 'Tétlen katona (körben, oda a kamera)',
      pause: 'Szünet',
    },
  },
  /** The tech tree card (pause menu, T key). */
  techTree: {
    title: 'Fejlődési fa',
    kicker: 'Mi mikor válik elérhetővé',
    numerals: { 1: 'I', 2: 'II', 3: 'III' },
    states: { past: 'Elért kor', current: 'Jelenlegi kor', locked: 'Zárolva' },
    startAge: 'Kezdő kor',
    entry: 'Korváltás a Városházán',
    buildings: 'Új épületek',
    training: 'Kiképzés',
    techs: 'Fejlesztések',
    /** Before the other trainers of a unit ("Lőtéren is"). */
    alsoAt: 'Itt is:',
    /** On a trainer unlocked in an earlier age. */
    earlier: 'korábbi',
    /** Badge on a civ's unique unit. */
    unique: 'egyedi',
    researched: 'Kifejlesztve',
    noTechs: 'Nincs új fejlesztés',
    scrollHint: 'Görgess a további tartalomért',
  },
  /** The settings card (main menu and pause). */
  settings: {
    title: 'Beállítások',
    /** Kicker over the title. */
    kicker: 'Hang, irányítás és megjelenítés',
    audio: 'Hang',
    volumes: { master: 'Fő hangerő', music: 'Zene', sfx: 'Hangeffektek', notifications: 'Értesítések' },
    mute: 'Némítás',
    keys: 'Billentyűk',
    tabs: { audio: 'Hang', controls: 'Irányítás', display: 'Megjelenítés' },
    /** The display tab (M18): team colours. */
    teamColors: 'Csapatszínek',
    teamPalette: 'Színkészlet',
    teamPalettes: { default: 'Alapértelmezett', colorblind: 'Színtévesztő-barát' },
    teamPaletteNote: 'A következő meccstől érvényes.',
    /** The display tab (M37): weather effects on / off. */
    weatherEffects: 'Időjárás-effektek',
    weatherEffectsTip: 'Eső, hó, köd és villámlás. Kikapcsolva az évszak színei maradnak.',
    weatherEffectsLabel: 'Effektek',
    weatherEffectsOn: 'Be',
    weatherEffectsOff: 'Ki',
    /** The display tab (M38): wildlife on / off. */
    wildlife: 'Élővilág',
    wildlifeLabel: 'Vadak és madarak',
    wildlifeOn: 'Be',
    wildlifeOff: 'Ki',
    wildlifeTip: 'Szarvasok, madarak és ugró halak. Csak díszítés: a játékmenetre nincs hatásuk.',
    mouse: 'Egér és érintőpad',
    actions: {
      panUp: 'Kamera fel',
      panDown: 'Kamera le',
      panLeft: 'Kamera balra',
      panRight: 'Kamera jobbra',
      home: 'Ugrás haza',
      scorePanel: 'Pontszám panel',
      villagerPanel: 'Falusiak panel',
      techTree: 'Fejlődési fa',
      deleteBuilding: 'Épület törlése',
      idleVillager: 'Tétlen falusi',
      attackMove: 'Támadó mozgás',
      stop: 'Megállás',
      patrol: 'Őrjárat',
      alertJump: 'Ugrás a riasztásra',
      speed: 'Sebesség',
    },
    keyGroups: { camera: 'Kamera', commands: 'Parancsok' },
    /** The command gesture: which modifier turns a left click into a command. */
    gesture: 'Parancs bal klikkel',
    gestureHint: 'A jobb gomb mindig parancsot ad; ezzel a módosítóval a bal klikk is (és nem jelöl ki).',
    gestures: { ctrl: 'Ctrl', meta: 'Cmd ⌘', alt: 'Alt ⌥', none: 'Nincs' },
    /** The gesture's key in the HUD hint (null: no gesture). */
    gestureKey: { ctrl: 'Ctrl', meta: 'Cmd', alt: 'Alt', none: null } as Record<'ctrl' | 'meta' | 'alt' | 'none', string | null>,
    scroll: 'Görgetés',
    scrollHint: {
      auto: 'Érintőpad: két ujjal mozgat, csípéssel nagyít · Egér görgője: nagyít',
      zoom: 'A görgetés mindig nagyít (Mac egérhez)',
      pan: 'A görgetés mindig mozgat; nagyítás csípéssel',
    },
    scrollModes: { auto: 'Automatikus', zoom: 'Nagyítás', pan: 'Mozgatás' },
    pressKey: 'Nyomj meg egy billentyűt… (Esc: mégse)',
    reserved: 'Ez a billentyű foglalt (Esc, nyilak, módosítók)',
    swapped: (a: string) => `Csere: a(z) „${a}” megkapta a korábbi billentyűt`,
    fixedKeys: 'Esc: szünet · Nyilak: kamera · ⌫: törlés · 1–9: csoportok (Ctrl: mentés, Shift: hozzáadás) · Shift+parancs: útpont · dupla katt: azonos típus · Shift+lerakás: építési sor · E, R, F…: parancspanel (fix; Shift: 5 egység képzése) · Shift+katt a soron: az egész sor visszavonása · Shift+tétlen falusi: tétlen katona',
    /** The fixed second key of a command (shown beside its keycap, never remappable). */
    secondaryKeys: { deleteBuilding: '⌫' } as Partial<Record<string, string>>,
    secondaryTip: 'Fix második billentyű (MacBook: delete)',
    /** Tab is reserved for every action but the score panel. */
    reservedTab: 'A Tab csak a pontszám panelé lehet',
    reset: 'Alapértelmezés',
    resetDone: 'Az alapértelmezett beállítások visszaállítva',
    notSaved: 'A beállítások nem menthetők — csak erre a munkamenetre érvényesek',
    /** Keycap labels for keys whose `key` prints nothing useful (by KeyboardEvent.code). */
    keyNames: { Space: 'Szóköz', Tab: 'Tab', Delete: 'Delete', Backspace: 'Backspace' } as Record<string, string>,
  },
  /** Trade routes (M17): why a route order was refused. */
  trade: {
    tooClose: (min: number) => `Túl közel van: a két épület között legalább ${min} mező kell.`,
    notFriendly: 'Csak saját vagy szövetséges piaccal (kikötővel) lehet kereskedni.',
    unfinished: 'Az épület még nem készült el.',
    sameAsHome: 'Ez a kocsi (hajó) saját piaca: válassz egy másikat.',
    noHome: 'Nincs kész saját piac (kikötő), ahonnan az útvonal indulhatna.',
    unreachable: 'Oda nem lehet eljutni: a piac (kikötő) másik szigeten vagy másik vízen van, vagy el van zárva.',
  },
  /** Building repair (M18). */
  repair: {
    outOfResources: 'Elfogyott a nyersanyag a javításhoz.',
  },
  /** The Regicide notices (M19). */
  kings: {
    attacked: 'Támadás éri a királyodat!',
    fellOwn: 'Elesett a királyod!',
    fellAlly: (id: number) => `Elesett szövetségesed királya (${id}. játékos)!`,
    fellEnemy: (id: number) => `Elesett a(z) ${id}. játékos királya!`,
  },
  /** King of the Hill (M19): the HUD's hill panel. */
  hill: {
    title: 'A domb',
    tip: `Az győz, aki összesen ${HILL_MINUTES} percig egyedül tartja a dombot. A szövetségesek közösen tartják; csak harcoló szárazföldi egység foglalhatja el, falusi nem.`,
    empty: 'Üres',
    contested: 'Vitatott',
    heldYou: 'Te tartod',
    heldTeam: 'Csapatod tartja',
    heldEnemy: 'Ellenfél tartja',
    you: 'Te',
    ownTeam: 'Csapatod',
    enemyTeam: 'Ellenséges csapat',
    waiting: 'Az órák állnak a fegyverszünet végéig',
    nearWin: 'Egy ellenfél közel jár a győzelemhez!',
  },
  /** The treaty (M16): the HUD countdown and its notices. */
  treaty: {
    clock: (t: string) => `Fegyverszünet: ${t}`,
    blocked: 'Fegyverszünet van: most nem támadhatsz, az egységek csak odamennek.',
    ended: 'Véget ért a fegyverszünet! Kezdődhet a harc.',
  },
  common: {
    yes: 'Igen',
    cancel: 'Mégse',
    back: 'Vissza',
  },
  /** AI personalities (shown with the AI's difficulty on the game-over table). */
  personalities: { rusher: 'Rohamozó', boomer: 'Gazdálkodó', turtle: 'Védekező' },
  loading: 'Betöltés…',
  /** Dev-build only (AI thoughts overlay); never shown in production. */
  dev: {
    aiThoughts: {
      title: 'AI gondolatai',
      hint: '` / F9',
      player: (id: number) => `${id}. játékos`,
      age: (age: number) => `${age}. kor`,
      plan: 'Terv',
      recent: 'Döntések',
      none: '—',
      strategies: { easy: 'Könnyű', medium: 'Közepes', hard: 'Nehéz', master: 'Mesteri' } as Record<string, string>,
      phases: {
        opening: 'Nyitás',
        ageUp: 'Korváltásra gyűjt',
        buildUp: 'Építkezés',
        attacking: 'Támadás',
        defending: 'Védekezés',
      },
      kinds: {
        train: 'Kiképzés',
        build: 'Építés',
        research: 'Fejlesztés',
        ageUp: 'Korváltás',
        attack: 'Támadás',
        defend: 'Védekezés',
        retreat: 'Visszavonulás',
        scout: 'Felderítés',
        explore: 'Felfedezés',
        rebalance: 'Átcsoportosítás',
        harass: 'Portyázás',
        flank: 'Bekerítés',
        landing: 'Partraszállás',
        stance: 'Stratégiaváltás',
      },
      stanceLabel: 'Stratégia',
      stances: {
        balanced: 'Kiegyensúlyozott',
        turtle: 'Védekező (tornyok, falak)',
        rush: 'Roham',
        tech: 'Fejlesztés',
      } as Record<string, string>,
    },
  },
} as const;

export type I18nKey = keyof typeof hu;
