import speciesBalanceJson from '../config/species-balance.json';

export type SpeciesId =
  | 'merah'
  | 'biru'
  | 'hijau'
  | 'kuning'
  | 'ungu'
  | 'pelangi'
  | 'sambar'
  | 'kertas'
  | 'macan'
  | 'raksasa'
  | 'api'
  | 'hantu';

export type MovementStance = 'crouch' | 'walk' | 'run';

export type GraphicsQuality = 'ultra' | 'high' | 'medium' | 'low';

export type RarityLabel = 'Umum' | 'Cukup Langka' | 'Langka' | 'Legendaris';

export type WorldRegionGroup = 'asia' | 'amerika' | 'eropa_afrika' | 'global';

export type UpgradeId = 'lidi' | 'sandal' | 'getah' | 'sepatu' | 'toples';
export type UpgradeLevels = Record<UpgradeId, number>;

export interface UpgradeDefinition {
  id: UpgradeId;
  name: string;
  icon: string;
  desc: string;
  costs: number[];
  maxLevel: number;
}

export const UPGRADE_LIST: UpgradeDefinition[] = [
  {
    id: 'lidi',
    name: 'Lidi Bambu Super',
    icon: '🎋',
    desc: '+0,35m jangkauan bidik & +1 kapasitas getah per level',
    costs: [150, 350, 750],
    maxLevel: 3,
  },
  {
    id: 'sandal',
    name: 'Sandal Jepit Sunyi',
    icon: '🩴',
    desc: '-14% suara langkah & +12% gerak mengendap lebih lincah',
    costs: [150, 350, 750],
    maxLevel: 3,
  },
  {
    id: 'getah',
    name: 'Racikan Getah Kental',
    icon: '🍯',
    desc: '+25% lebar cincin emas Sempurna & +15% bonus poin',
    costs: [200, 450, 900],
    maxLevel: 3,
  },
  {
    id: 'sepatu',
    name: 'Sepatu Warrior 90-an',
    icon: '👟',
    desc: '-0,5 dtk cooldown Sergap Cepat & +8% kecepatan lari',
    costs: [180, 400, 820],
    maxLevel: 3,
  },
  {
    id: 'toples',
    name: 'Toples Magnet Aroma',
    icon: '🏺',
    desc: '+1,8 dtk durasi kombo & peluang Capung Emas lebih sering',
    costs: [220, 480, 960],
    maxLevel: 3,
  },
];

export type PasarBuffId = 'es_lilin' | 'getah_super' | 'permen_karet';

export interface ActivePasarBuff {
  id: PasarBuffId;
  label: string;
  icon: string;
  timeLeft: number;
  duration: number;
  accentHex: number;
}

export type WorldEventKind = 'none' | 'wind' | 'pasar_swarm';

export interface CompassTarget {
  label: string;
  icon: string;
  distance: number;
  angleDeg: number;
  kind: 'golden' | 'snack';
}

export interface SpeciesDefinition {
  id: SpeciesId;
  name: string;
  englishName: string;
  scientificName: string;
  family: string;
  worldRegion: string;
  regionGroup: WorldRegionGroup;
  wingspanCm: string;
  funFact: string;
  nickname: string;
  points: number;
  bodyColor: number;
  accentColor: number;
  wingColor: number;
  swatchCss: string;
  silhouette: string;
  note1997: string;
  habitat: string;
  behaviorDesc: string;
  clueText: string;
  timeWindowLabel: string;
  minDayProgress: number;
  maxDayProgress: number;
  rarityLabel: RarityLabel;
  awarenessRadius: number;
  fleeSpeed: number;
  iridescent: boolean;
}

const SB_BY_ID = Object.fromEntries(speciesBalanceJson.species.map((s) => [s.id, s]));

export const SPECIES_BALANCE = speciesBalanceJson;

export const SPECIES_LIST: SpeciesDefinition[] = [
  {
    id: 'merah',
    name: 'Capung Merah',
    englishName: 'Scarlet Skimmer',
    scientificName: 'Crocothemis servilia',
    family: 'Libellulidae',
    worldRegion: 'Asia Tenggara, India & Jepang',
    regionGroup: 'asia',
    wingspanCm: '6,5–7,5 cm',
    funFact: 'Jantan dewasanya berubah merah menyala saat dewasa dan sering menjaga satu tangkai bunga sebagai wilayah teritorial.',
    nickname: 'Cabai Taman',
    points: SB_BY_ID.capung_merah?.baseScore ?? 140,
    bodyColor: 0xe11d48,
    accentColor: 0xfb7185,
    wingColor: 0xffedd5,
    swatchCss: '#e11d48',
    silhouette: SB_BY_ID.capung_merah?.silhouette ?? 'assets/kit/silhouettes/capung-2.svg',
    note1997: SB_BY_ID.capung_merah?.note1997 ?? 'Warnanya mencolok di bunga soka sore hari, tapi gampang kaget kalau berlari.',
    habitat: SB_BY_ID.capung_merah?.habitat ?? 'Kelopak bunga taman',
    behaviorDesc: 'Suka hinggap rendah di bunga. Tetap tenang jika didekati sambil mengendap pelan.',
    clueText: 'Sering hinggap di bunga pekarangan saat sore masih cerah.',
    timeWindowLabel: '16:00 – 17:30',
    minDayProgress: 0.0,
    maxDayProgress: 0.75,
    rarityLabel: 'Umum',
    awarenessRadius: SB_BY_ID.capung_merah?.alertRadiusMeters.walk ?? 3.8,
    fleeSpeed: 7.5,
    iridescent: false,
  },
  {
    id: 'biru',
    name: 'Capung Biru',
    englishName: 'Blue Dasher',
    scientificName: 'Pachydiplax longipennis',
    family: 'Libellulidae',
    worldRegion: 'Amerika Utara & Tengah',
    regionGroup: 'amerika',
    wingspanCm: '5–6,5 cm',
    funFact: 'Mampu menjaga posisi terbang diam di udara dengan akurasi tinggi saat mengintai mangsa kecil di atas air.',
    nickname: 'Penjaga Kolam',
    points: SB_BY_ID.capung_jarum_biru?.baseScore ?? 180,
    bodyColor: 0x0284c7,
    accentColor: 0x38bdf8,
    wingColor: 0xe0f2fe,
    swatchCss: '#0284c7',
    silhouette: SB_BY_ID.capung_jarum_biru?.silhouette ?? 'assets/kit/silhouettes/capung-3.svg',
    note1997: SB_BY_ID.capung_jarum_biru?.note1997 ?? 'Tubuhnya ramping seperti jarum, suka berpindah cepat antar daun teratai.',
    habitat: SB_BY_ID.capung_jarum_biru?.habitat ?? 'Atas kolam teratai',
    behaviorDesc: 'Berpatroli rendah di atas daun teratai dan air kolam yang berkilau.',
    clueText: 'Terbang rendah di atas daun teratai & tepi jembatan empang.',
    timeWindowLabel: '16:15 – 17:45',
    minDayProgress: 0.0,
    maxDayProgress: 0.9,
    rarityLabel: 'Cukup Langka',
    awarenessRadius: SB_BY_ID.capung_jarum_biru?.alertRadiusMeters.walk ?? 4.2,
    fleeSpeed: 8.5,
    iridescent: false,
  },
  {
    id: 'hijau',
    name: 'Capung Hijau',
    englishName: 'Slender Skimmer',
    scientificName: 'Orthetrum sabina',
    family: 'Libellulidae',
    worldRegion: 'Asia, Afrika & Australia',
    regionGroup: 'asia',
    wingspanCm: '6–8,5 cm',
    funFact: 'Dikenal sebagai pemburu ganas di antara capung—sering memangsa kupu-kupu, lebah kecil, bahkan capung spesies lain.',
    nickname: 'Hantu Ilalang',
    points: SB_BY_ID.capung_rumput?.baseScore ?? 100,
    bodyColor: 0x16a34a,
    accentColor: 0x86efac,
    wingColor: 0xdcfce7,
    swatchCss: '#16a34a',
    silhouette: SB_BY_ID.capung_rumput?.silhouette ?? 'assets/kit/silhouettes/capung-1.svg',
    note1997: SB_BY_ID.capung_rumput?.note1997 ?? 'Paling sering hinggap di ujung alang-alang dekat lapangan voli RT 04.',
    habitat: SB_BY_ID.capung_rumput?.habitat ?? 'Ilalang tinggi',
    behaviorDesc: 'Berkamuflase di rumpun ilalang tinggi dan mudah kaget bila rumput diinjak berlari.',
    clueText: 'Bersembunyi di rumpun ilalang dekat Pos Ronda & kebun pisang.',
    timeWindowLabel: '16:00 – 18:00',
    minDayProgress: 0.0,
    maxDayProgress: 1.0,
    rarityLabel: 'Umum',
    awarenessRadius: SB_BY_ID.capung_rumput?.alertRadiusMeters.walk ?? 3.2,
    fleeSpeed: 8.8,
    iridescent: false,
  },
  {
    id: 'kuning',
    name: 'Capung Kuning',
    englishName: 'Wandering Glider',
    scientificName: 'Pantala flavescens',
    family: 'Libellulidae',
    worldRegion: 'Global (Antarbenua, kecuali Antartika)',
    regionGroup: 'global',
    wingspanCm: '8–9 cm',
    funFact: 'Pemegang rekor migrasi serangga terjauh di dunia—menempuh lebih dari 14.000 km melintasi Samudra Hindia mengikuti angin musim!',
    nickname: 'Kilat Sore',
    points: SB_BY_ID.capung_emas?.baseScore ?? 210,
    bodyColor: 0xeab308,
    accentColor: 0xfef08a,
    wingColor: 0xfef9c3,
    swatchCss: '#eab308',
    silhouette: SB_BY_ID.capung_emas?.silhouette ?? 'assets/kit/silhouettes/capung-4.svg',
    note1997: SB_BY_ID.capung_emas?.note1997 ?? 'Sayapnya berkilau saat cahaya matahari mulai condong ke barat.',
    habitat: SB_BY_ID.capung_emas?.habitat ?? 'Dekat pohon nangka & halaman',
    behaviorDesc: 'Terbang zig-zag lincah dan hanya berhenti sebentar—butuh timing tahan napas yang pas!',
    clueText: 'Melayang lincah zig-zag di sekitar pohon nangka & jemuran.',
    timeWindowLabel: '16:30 – 17:45',
    minDayProgress: 0.0,
    maxDayProgress: 0.95,
    rarityLabel: 'Cukup Langka',
    awarenessRadius: SB_BY_ID.capung_emas?.alertRadiusMeters.walk ?? 4.5,
    fleeSpeed: 10.2,
    iridescent: false,
  },
  {
    id: 'ungu',
    name: 'Capung Ungu',
    englishName: 'Violet Dropwing',
    scientificName: 'Trithemis annulata',
    family: 'Libellulidae',
    worldRegion: 'Afrika, Timur Tengah & Eropa Selatan',
    regionGroup: 'eropa_afrika',
    wingspanCm: '6–7 cm',
    funFact: 'Warna ungu metaliknya muncul dari lapisan lilin mikroskopis bernama pruinescence yang memantulkan sinar matahari.',
    nickname: 'Pemburu Senja',
    points: SB_BY_ID.capung_hijau_raksasa?.baseScore ?? 300,
    bodyColor: 0x7c3aed,
    accentColor: 0xc084fc,
    wingColor: 0xf3e8ff,
    swatchCss: '#7c3aed',
    silhouette: SB_BY_ID.capung_hijau_raksasa?.silhouette ?? 'assets/kit/silhouettes/capung-5.svg',
    note1997: SB_BY_ID.capung_hijau_raksasa?.note1997 ?? 'Wajib mengendap pelan dengan getah segar—sekali meleset langsung melesat tinggi.',
    habitat: SB_BY_ID.capung_hijau_raksasa?.habitat ?? 'Kebun rimbun saat langit jingga',
    behaviorDesc: 'Sangat waspada. Wajib mengendap dan memakai getah segar saat cahaya sore memerah.',
    clueText: 'Mulai muncul di kebun pisang ketika matahari berubah jingga hangat.',
    timeWindowLabel: '16:45 – 17:51',
    minDayProgress: 0.36,
    maxDayProgress: 0.98,
    rarityLabel: 'Langka',
    awarenessRadius: SB_BY_ID.capung_hijau_raksasa?.alertRadiusMeters.walk ?? 5.2,
    fleeSpeed: 10.8,
    iridescent: true,
  },
  {
    id: 'pelangi',
    name: 'Capung Pelangi',
    englishName: 'Common Picture Wing',
    scientificName: 'Rhyothemis variegata',
    family: 'Libellulidae',
    worldRegion: 'India, Indonesia & Asia Selatan',
    regionGroup: 'asia',
    wingspanCm: '6,5–7,5 cm',
    funFact: 'Sayapnya bermotif kuning-cokelat berkilau menyerupai kupu-kupu sehingga sering terbang mengapung anggun di angin sore.',
    nickname: 'Raja Senja',
    points: SB_BY_ID.capung_senja?.baseScore ?? 500,
    bodyColor: 0xec4899,
    accentColor: 0x2dd4bf,
    wingColor: 0xfef08a,
    swatchCss: 'linear-gradient(135deg, #ec4899, #f59e0b, #14b8a6, #6366f1)',
    silhouette: SB_BY_ID.capung_senja?.silhouette ?? 'assets/kit/silhouettes/capung-6.svg',
    note1997: SB_BY_ID.capung_senja?.note1997 ?? 'Hanya muncul beberapa menit sebelum azan magrib. Buruan paling dibanggakan bocah RT 04.',
    habitat: SB_BY_ID.capung_senja?.habitat ?? 'Kolam teratai saat kombo 3x / senja',
    behaviorDesc: 'Legenda sore kampung! Hanya muncul saat kombo 3x atau cahaya senja ungu menyentuh kolam.',
    clueText: 'Terbang berkilau di atas kolam teratai saat kombo x3 atau menjelang magrib.',
    timeWindowLabel: '17:05 – 17:57',
    minDayProgress: 0.56,
    maxDayProgress: 1.0,
    rarityLabel: 'Legendaris',
    awarenessRadius: SB_BY_ID.capung_senja?.alertRadiusMeters.walk ?? 5.8,
    fleeSpeed: 11.5,
    iridescent: true,
  },
  {
    id: 'sambar',
    name: 'Capung Kaisar Biru',
    englishName: 'Emperor Dragonfly',
    scientificName: 'Anax imperator',
    family: 'Aeshnidae',
    worldRegion: 'Eropa, Afrika & Timur Tengah',
    regionGroup: 'eropa_afrika',
    wingspanCm: '9,5–11 cm',
    funFact: 'Salah satu capung terbesar di Eropa; bisa terbang hingga 48 km/jam dan sering menyantap mangsanya sambil melayang tanpa hinggap.',
    nickname: 'Raja Langit Biru',
    points: 320,
    bodyColor: 0x0ea5e9,
    accentColor: 0x22c55e,
    wingColor: 0xe0f2fe,
    swatchCss: 'linear-gradient(135deg, #0ea5e9, #22c55e)',
    silhouette: 'assets/kit/silhouettes/capung-5.svg',
    note1997: 'Tubuhnya bongsor dan terbang gagah melintasi tengah empang tanpa takut angin.',
    habitat: 'Udara terbuka di atas empang',
    behaviorDesc: 'Berpatroli tinggi dan cepat di atas empang; gunakan bidikan tahan napas agar tidak meleset.',
    clueText: 'Terbang gagah lebih tinggi di sekitar jembatan empang sepanjang sore.',
    timeWindowLabel: '16:00 – 17:50',
    minDayProgress: 0.0,
    maxDayProgress: 0.92,
    rarityLabel: 'Langka',
    awarenessRadius: 4.8,
    fleeSpeed: 10.6,
    iridescent: false,
  },
  {
    id: 'kertas',
    name: 'Capung Sayap Kertas',
    englishName: 'Banded Demoiselle',
    scientificName: 'Calopteryx splendens',
    family: 'Calopterygidae',
    worldRegion: 'Eropa & Asia Barat',
    regionGroup: 'eropa_afrika',
    wingspanCm: '6–7 cm',
    funFact: 'Jantannya memiliki bercak biru tua metalik di tengah sayap dan melakukan tarian kepak pelan untuk memikat pasangan di tepi air.',
    nickname: 'Kupu-Kupu Sungai',
    points: 220,
    bodyColor: 0x2563eb,
    accentColor: 0x38bdf8,
    wingColor: 0x93c5fd,
    swatchCss: 'linear-gradient(135deg, #1d4ed8, #38bdf8)',
    silhouette: 'assets/kit/silhouettes/capung-3.svg',
    note1997: 'Kepak sayapnya berkedip biru kobalt seperti kertas logam terkena matahari sore.',
    habitat: 'Permukaan air & alang-alang tepi empang',
    behaviorDesc: 'Melayang anggun rendah di atas air dengan kepakan ritmis mirip kupu-kupu.',
    clueText: 'Menari pelan tepat di atas permukaan air dekat tepian empang.',
    timeWindowLabel: '16:00 – 17:45',
    minDayProgress: 0.0,
    maxDayProgress: 0.88,
    rarityLabel: 'Cukup Langka',
    awarenessRadius: 4.0,
    fleeSpeed: 8.6,
    iridescent: true,
  },
  {
    id: 'macan',
    name: 'Capung Macan Jepang',
    englishName: 'Golden-ringed Dragonfly',
    scientificName: 'Anotogaster sieboldii',
    family: 'Cordulegastridae',
    worldRegion: 'Jepang, Taiwan & Asia Timur',
    regionGroup: 'asia',
    wingspanCm: '10–11,5 cm',
    funFact: 'Capung terbesar di Jepang dengan belang hitam-kuning tegas; matanya hijau zamrud dan sering melintas berulang di jalur yang sama.',
    nickname: 'Oniyanma',
    points: 360,
    bodyColor: 0xeab308,
    accentColor: 0x18181b,
    wingColor: 0xfef9c3,
    swatchCss: 'repeating-linear-gradient(135deg, #eab308 0 6px, #18181b 6px 12px)',
    silhouette: 'assets/kit/silhouettes/capung-4.svg',
    note1997: 'Motif belang hitam-kuningnya bikin semua bocah kampung berhenti mengejar untuk menonton.',
    habitat: 'Lorong kebun pisang & tepi rumpun bambu',
    behaviorDesc: 'Berpatroli mondar-mandir dengan gagah di sepanjang batas kebun yang teduh.',
    clueText: 'Sering melintas di lorong teduh kebun pisang dan pohon nangka.',
    timeWindowLabel: '16:00 – 17:40',
    minDayProgress: 0.0,
    maxDayProgress: 0.85,
    rarityLabel: 'Langka',
    awarenessRadius: 5.0,
    fleeSpeed: 10.9,
    iridescent: false,
  },
  {
    id: 'raksasa',
    name: 'Capung Helikopter Amazon',
    englishName: 'Blue-winged Helicopter Damselfly',
    scientificName: 'Megaloprepus caerulatus',
    family: 'Pseudostigmatidae',
    worldRegion: 'Hutan Hujan Amerika Tengah & Selatan',
    regionGroup: 'amerika',
    wingspanCm: '15–19 cm',
    funFact: 'Memiliki rentang sayap terlebar di antara seluruh Odonata hidup di bumi—dan uniknya suka memetik laba-laba langsung dari jaringnya!',
    nickname: 'Raksasa Rimba',
    points: 450,
    bodyColor: 0x4f46e5,
    accentColor: 0x22d3ee,
    wingColor: 0xc7d2fe,
    swatchCss: 'linear-gradient(135deg, #4f46e5, #22d3ee)',
    silhouette: 'assets/kit/silhouettes/capung-6.svg',
    note1997: 'Sayap lebarnya bergerak bergantian lambat seperti baling-baling helikopter mainan.',
    habitat: 'Bawah tajuk pohon nangka & jemuran teduh',
    behaviorDesc: 'Spesies langka raksasa yang terbang tenang namun mudah kaget oleh gerakan mendadak.',
    clueText: 'Muncul saat sore mulai hangat (~16:28) di bawah bayangan pohon nangka.',
    timeWindowLabel: '16:28 – 17:55',
    minDayProgress: 0.24,
    maxDayProgress: 0.98,
    rarityLabel: 'Legendaris',
    awarenessRadius: 5.4,
    fleeSpeed: 9.8,
    iridescent: true,
  },
  {
    id: 'api',
    name: 'Capung Api',
    englishName: 'Flame Skimmer',
    scientificName: 'Libellula saturata',
    family: 'Libellulidae',
    worldRegion: 'Amerika Serikat Barat & Meksiko',
    regionGroup: 'amerika',
    wingspanCm: '8–9 cm',
    funFact: 'Hampir seluruh tubuh dan urat pangkal sayap jantannya berwarna jingga membara seperti bara api, sehingga mudah dikenali dari jauh.',
    nickname: 'Bara Sore',
    points: 240,
    bodyColor: 0xea580c,
    accentColor: 0xfb923c,
    wingColor: 0xffedd5,
    swatchCss: 'linear-gradient(135deg, #c2410c, #fb923c)',
    silhouette: 'assets/kit/silhouettes/capung-2.svg',
    note1997: 'Kalau hinggap di bunga sore hari, warnanya tampak menyala seperti arang bakar.',
    habitat: 'Bunga teras & halaman yang terkena matahari',
    behaviorDesc: 'Aktif berjemur di bunga terbuka lalu melesat cepat saat ada bayangan mendekat.',
    clueText: 'Hinggap di area bunga teras dan pinggiran pekarangan cerah.',
    timeWindowLabel: '16:00 – 17:35',
    minDayProgress: 0.0,
    maxDayProgress: 0.8,
    rarityLabel: 'Cukup Langka',
    awarenessRadius: 4.1,
    fleeSpeed: 9.2,
    iridescent: false,
  },
  {
    id: 'hantu',
    name: 'Capung Batu Purba',
    englishName: 'Giant Petaltail',
    scientificName: 'Petalura ingentissima',
    family: 'Petaluridae',
    worldRegion: 'Queensland, Australia',
    regionGroup: 'global',
    wingspanCm: '14–16 cm',
    funFact: 'Keturunan garis evolusi purba yang sudah ada lebih dari 150 juta tahun sejak zaman dinosaurus—larvanya menggali liang di tanah rawa.',
    nickname: 'Fosil Hidup',
    points: 550,
    bodyColor: 0x64748b,
    accentColor: 0xe2e8f0,
    wingColor: 0xf1f5f9,
    swatchCss: 'linear-gradient(135deg, #334155, #94a3b8, #f1f5f9)',
    silhouette: 'assets/kit/silhouettes/capung-5.svg',
    note1997: 'Muncul saat cahaya senja mulai redup dengan kilau perak misterius di dekat kebun.',
    habitat: 'Tepi kebun pisang & tepian empang saat senja',
    behaviorDesc: 'Legenda purba yang sangat peka suara. Wajib mengendap penuh saat menjelang magrib!',
    clueText: 'Muncul saat kombo x4 atau menjelang magrib (~17:20) di area rimbun.',
    timeWindowLabel: '17:20 – 18:00',
    minDayProgress: 0.68,
    maxDayProgress: 1.0,
    rarityLabel: 'Legendaris',
    awarenessRadius: 5.9,
    fleeSpeed: 11.8,
    iridescent: true,
  },
];

export const ALL_SPECIES_IDS: SpeciesId[] = SPECIES_LIST.map((s) => s.id);

export const SPECIES_MAP: Record<SpeciesId, SpeciesDefinition> = SPECIES_LIST.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<SpeciesId, SpeciesDefinition>,
);

export interface InputState {
  moveX: number; // -1..1
  moveZ: number; // -1..1
  magnitude: number; // 0..1
  stance: MovementStance;
  catchPressed: boolean;
  catchHeld: boolean;
  catchReleased: boolean;
  dipPressed: boolean;
  lungePressed: boolean;
  cameraYawDelta: number;
  cameraPitchDelta: number;
}

export interface HudSnapshot {
  score: number;
  highScore: number;
  coins: number;
  roundCoins: number;
  combo: number;
  comboProgress: number; // 0..1
  bestCombo: number;
  feverMeter: number; // 0..1
  feverActive: boolean;
  feverProgress: number; // 0..1
  lungeCooldownRatio: number; // 0 = ready, 0..1 cooling
  totalCaught: number;
  perfectCatches: number;
  speciesCaught: Record<SpeciesId, number>;
  allTimeSpeciesCaught: Record<SpeciesId, number>;
  sapCharges: number;
  maxSapCharges: number;
  stance: MovementStance;
  noiseLevel: number; // 0..1
  nearTree: boolean;
  nearPasarKios: boolean;
  pasarSnackReady: boolean;
  activeBuff: ActivePasarBuff | null;
  worldEvent: WorldEventKind;
  compassTarget: CompassTarget | null;
  rankTitle: string;
  dayProgress: number; // 0..1 (16:00 -> 18:00)
  clockText: string;
  phaseLabel: string;
  promptText: string | null;
  questText: string;
  missionIndex: number;
  focusActive: boolean;
  focusProgress: number; // 0..1 (0.68..0.94 = sweet spot!)
  focusInSweetSpot: boolean;
  aimTargetStatus: 'none' | 'too_far' | 'locked';
  aimTargetName: string | null;
  aimTargetDistance: number;
  isTargetLockedHold: boolean;
  windActive: boolean;
  portraitCam: boolean;
  quality: GraphicsQuality;
  activeDragonflies: number;
  loadedModels: number;
  fps: number;
  drawCalls: number;
  triangles: number;
  dpr: number;
  isNewRecord: boolean;
}

export const WORLD_RADIUS = 38;
export const POND_CENTER = { x: 0.0, z: 6.2 };
export const POND_RADIUS = 8.4;
export const TREE_POS = { x: 12.2, z: -5.8 };
export const TREE_TRUNK_RADIUS = 1.15;
export const MAX_SAP_CHARGES = 5;
export const DAY_DURATION_SECONDS = 180; // 3 menit dari 16:00 hingga 18:00 Magrib
