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

export const SPECIES_LIST: SpeciesDefinition[] = [
  {
    id: 'merah',
    name: 'Capung Merah',
    nickname: 'Cabai Taman',
    points: 100,
    bodyColor: 0xe11d48,
    accentColor: 0xfb7185,
    wingColor: 0xffedd5,
    swatchCss: '#e11d48',
    habitat: 'Kelopak bunga taman',
    behaviorDesc: 'Suka hinggap rendah di bunga. Tetap tenang jika didekati sambil mengendap pelan.',
    clueText: 'Sering hinggap di bunga pekarangan saat sore masih cerah.',
    timeWindowLabel: '16:00 – 17:40',
    minDayProgress: 0.0,
    maxDayProgress: 0.85,
    rarityLabel: 'Umum',
    awarenessRadius: 3.4,
    fleeSpeed: 7.5,
    iridescent: false,
  },
  {
    id: 'biru',
    name: 'Capung Biru',
    nickname: 'Penjaga Kolam',
    points: 150,
    bodyColor: 0x0284c7,
    accentColor: 0x38bdf8,
    wingColor: 0xe0f2fe,
    swatchCss: '#0284c7',
    habitat: 'Atas kolam teratai',
    behaviorDesc: 'Berpatroli rendah di atas daun teratai dan air kolam yang berkilau.',
    clueText: 'Terbang rendah di atas daun teratai & tepi jembatan empang.',
    timeWindowLabel: '16:10 – 17:45',
    minDayProgress: 0.0,
    maxDayProgress: 0.9,
    rarityLabel: 'Umum',
    awarenessRadius: 3.8,
    fleeSpeed: 8.5,
    iridescent: false,
  },
  {
    id: 'hijau',
    name: 'Capung Hijau',
    nickname: 'Hantu Ilalang',
    points: 180,
    bodyColor: 0x16a34a,
    accentColor: 0x86efac,
    wingColor: 0xdcfce7,
    swatchCss: '#16a34a',
    habitat: 'Ilalang tinggi',
    behaviorDesc: 'Berkamuflase di rumpun ilalang tinggi dan mudah kaget bila rumput diinjak berlari.',
    clueText: 'Bersembunyi di rumpun ilalang dekat Pos Ronda & kebun.',
    timeWindowLabel: '16:00 – 18:00',
    minDayProgress: 0.0,
    maxDayProgress: 1.0,
    rarityLabel: 'Cukup Langka',
    awarenessRadius: 4.1,
    fleeSpeed: 8.8,
    iridescent: false,
  },
  {
    id: 'kuning',
    name: 'Capung Kuning',
    nickname: 'Kilat Sore',
    points: 220,
    bodyColor: 0xeab308,
    accentColor: 0xfef08a,
    wingColor: 0xfef9c3,
    swatchCss: '#eab308',
    habitat: 'Dekat pohon nangka & halaman',
    behaviorDesc: 'Terbang zig-zag lincah dan hanya berhenti sebentar—butuh timing tahan napas yang pas!',
    clueText: 'Melayang lincah zig-zag di sekitar pohon nangka & halaman terbuka.',
    timeWindowLabel: '16:25 – 17:50',
    minDayProgress: 0.0,
    maxDayProgress: 0.95,
    rarityLabel: 'Cukup Langka',
    awarenessRadius: 4.2,
    fleeSpeed: 10.2,
    iridescent: false,
  },
  {
    id: 'ungu',
    name: 'Capung Ungu',
    nickname: 'Pemburu Senja',
    points: 300,
    bodyColor: 0x7c3aed,
    accentColor: 0xc084fc,
    wingColor: 0xf3e8ff,
    swatchCss: '#7c3aed',
    habitat: 'Kebun rimbun saat langit jingga',
    behaviorDesc: 'Sangat waspada. Wajib mengendap dan memakai getah segar saat cahaya sore memerah.',
    clueText: 'Mulai muncul di area rimbun ketika matahari berubah jingga hangat.',
    timeWindowLabel: '16:45 – 17:55',
    minDayProgress: 0.36,
    maxDayProgress: 0.98,
    rarityLabel: 'Langka',
    awarenessRadius: 4.7,
    fleeSpeed: 10.8,
    iridescent: true,
  },
  {
    id: 'pelangi',
    name: 'Capung Pelangi',
    nickname: 'Raja Senja',
    points: 600,
    bodyColor: 0xec4899,
    accentColor: 0x2dd4bf,
    wingColor: 0xfef08a,
    swatchCss: 'linear-gradient(135deg, #ec4899, #f59e0b, #14b8a6, #6366f1)',
    habitat: 'Kolam teratai saat kombo 3x / senja',
    behaviorDesc: 'Legenda sore kampung! Hanya muncul saat kombo 3x atau cahaya senja ungu menyentuh kolam.',
    clueText: 'Terbang berkilau di atas kolam teratai saat kombo x3 atau menjelang magrib.',
    timeWindowLabel: '17:20 – 17:58',
    minDayProgress: 0.62,
    maxDayProgress: 1.0,
    rarityLabel: 'Legendaris',
    awarenessRadius: 5.0,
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

export const WORLD_RADIUS = 22;
export const POND_CENTER = { x: 6.5, z: -4.5 };
export const POND_RADIUS = 5.4;
export const TREE_POS = { x: -7.5, z: -5.5 };
export const TREE_TRUNK_RADIUS = 1.15;
export const MAX_SAP_CHARGES = 5;
export const DAY_DURATION_SECONDS = 180; // 3 menit dari 16:00 hingga 18:00 Magrib
