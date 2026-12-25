import speciesBalanceJson from '../config/species-balance.json';

export type SpeciesId = 'merah' | 'biru' | 'hijau' | 'kuning' | 'ungu' | 'pelangi';

export type MovementStance = 'crouch' | 'walk' | 'run';

export type GraphicsQuality = 'ultra' | 'high' | 'medium' | 'low';

export type RarityLabel = 'Umum' | 'Cukup Langka' | 'Langka' | 'Legendaris';

export interface SpeciesDefinition {
  id: SpeciesId;
  name: string;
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
    nickname: 'Cabai Taman',
    points: SB_BY_ID.capung_merah?.baseScore ?? 140,
    bodyColor: 0xe11d48,
    accentColor: 0xfb7185,
    wingColor: 0xffedd5,
    swatchCss: '#e11d48',
    silhouette: SB_BY_ID.capung_merah?.silhouette ?? 'assets/kit/silhouettes/capung-2.svg',
    note1997: SB_BY_ID.capung_merah?.note1997 ?? '',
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
    nickname: 'Penjaga Kolam',
    points: SB_BY_ID.capung_jarum_biru?.baseScore ?? 180,
    bodyColor: 0x0284c7,
    accentColor: 0x38bdf8,
    wingColor: 0xe0f2fe,
    swatchCss: '#0284c7',
    silhouette: SB_BY_ID.capung_jarum_biru?.silhouette ?? 'assets/kit/silhouettes/capung-3.svg',
    note1997: SB_BY_ID.capung_jarum_biru?.note1997 ?? '',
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
    nickname: 'Hantu Ilalang',
    points: SB_BY_ID.capung_rumput?.baseScore ?? 100,
    bodyColor: 0x16a34a,
    accentColor: 0x86efac,
    wingColor: 0xdcfce7,
    swatchCss: '#16a34a',
    silhouette: SB_BY_ID.capung_rumput?.silhouette ?? 'assets/kit/silhouettes/capung-1.svg',
    note1997: SB_BY_ID.capung_rumput?.note1997 ?? '',
    habitat: SB_BY_ID.capung_rumput?.habitat ?? 'Ilalang tinggi',
    behaviorDesc: 'Berkamuflase di rumpun ilalang tinggi dan mudah kaget bila rumput diinjak berlari.',
    clueText: 'Bersembunyi di rumpun ilalang dekat Pos Ronda & pagar bambu.',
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
    nickname: 'Kilat Sore',
    points: SB_BY_ID.capung_emas?.baseScore ?? 210,
    bodyColor: 0xeab308,
    accentColor: 0xfef08a,
    wingColor: 0xfef9c3,
    swatchCss: '#eab308',
    silhouette: SB_BY_ID.capung_emas?.silhouette ?? 'assets/kit/silhouettes/capung-4.svg',
    note1997: SB_BY_ID.capung_emas?.note1997 ?? '',
    habitat: SB_BY_ID.capung_emas?.habitat ?? 'Dekat pohon nangka & halaman',
    behaviorDesc: 'Terbang zig-zag lincah dan hanya berhenti sebentar—butuh timing tahan napas yang pas!',
    clueText: 'Melayang lincah zig-zag di sekitar pohon nangka & halaman terbuka.',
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
    nickname: 'Pemburu Senja',
    points: SB_BY_ID.capung_hijau_raksasa?.baseScore ?? 300,
    bodyColor: 0x7c3aed,
    accentColor: 0xc084fc,
    wingColor: 0xf3e8ff,
    swatchCss: '#7c3aed',
    silhouette: SB_BY_ID.capung_hijau_raksasa?.silhouette ?? 'assets/kit/silhouettes/capung-5.svg',
    note1997: SB_BY_ID.capung_hijau_raksasa?.note1997 ?? '',
    habitat: SB_BY_ID.capung_hijau_raksasa?.habitat ?? 'Kebun rimbun saat langit jingga',
    behaviorDesc: 'Sangat waspada. Wajib mengendap dan memakai getah segar saat cahaya sore memerah.',
    clueText: 'Mulai muncul di area rimbun ketika matahari berubah jingga hangat.',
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
    nickname: 'Raja Senja',
    points: SB_BY_ID.capung_senja?.baseScore ?? 500,
    bodyColor: 0xec4899,
    accentColor: 0x2dd4bf,
    wingColor: 0xfef08a,
    swatchCss: 'linear-gradient(135deg, #ec4899, #f59e0b, #14b8a6, #6366f1)',
    silhouette: SB_BY_ID.capung_senja?.silhouette ?? 'assets/kit/silhouettes/capung-6.svg',
    note1997: SB_BY_ID.capung_senja?.note1997 ?? '',
    habitat: SB_BY_ID.capung_senja?.habitat ?? 'Kolam teratai saat kombo 3x / senja',
    behaviorDesc: 'Legenda sore kampung! Hanya muncul saat kombo 3x atau cahaya senja ungu menyentuh kolam.',
    clueText: 'Terbang berkilau di atas kolam teratai saat kombo x3 atau menjelang magrib.',
    timeWindowLabel: '17:20 – 17:57',
    minDayProgress: 0.62,
    maxDayProgress: 1.0,
    rarityLabel: 'Legendaris',
    awarenessRadius: SB_BY_ID.capung_senja?.alertRadiusMeters.walk ?? 5.8,
    fleeSpeed: 11.5,
    iridescent: true,
  },
];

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
  cameraYawDelta: number;
  cameraPitchDelta: number;
}

export interface HudSnapshot {
  score: number;
  highScore: number;
  combo: number;
  bestCombo: number;
  totalCaught: number;
  perfectCatches: number;
  speciesCaught: Record<SpeciesId, number>;
  allTimeSpeciesCaught: Record<SpeciesId, number>;
  sapCharges: number;
  maxSapCharges: number;
  stance: MovementStance;
  noiseLevel: number; // 0..1
  nearTree: boolean;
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

export const WORLD_RADIUS = 24;
export const POND_CENTER = { x: 0.0, z: 6.2 };
export const POND_RADIUS = 8.4;
export const TREE_POS = { x: 12.2, z: -5.8 };
export const TREE_TRUNK_RADIUS = 1.15;
export const MAX_SAP_CHARGES = 5;
export const DAY_DURATION_SECONDS = 180; // 3 menit dari 16:00 hingga 18:00 Magrib
