export type SpeciesId = 'merah' | 'biru' | 'hijau' | 'kuning' | 'ungu' | 'pelangi';

export type MovementStance = 'crouch' | 'walk' | 'run';

export type GraphicsQuality = 'ultra' | 'high' | 'medium' | 'low';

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
    habitat: 'Area terbuka halaman',
    behaviorDesc: 'Terbang zig-zag lincah dan hanya berhenti sebentar—butuh timing tempel yang pas!',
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
    habitat: 'Muncul saat langit jingga',
    behaviorDesc: 'Agresif dan sangat waspada. Mulai muncul ketika cahaya sore berubah jingga hangat.',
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
    behaviorDesc: 'Legenda sore kampung! Hanya muncul saat kombo 3x atau cahaya senja menyentuh kolam.',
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
}

export const WORLD_RADIUS = 22;
export const POND_CENTER = { x: 6.5, z: -4.5 };
export const POND_RADIUS = 5.4;
export const TREE_POS = { x: -7.5, z: -5.5 };
export const TREE_TRUNK_RADIUS = 1.15;
export const MAX_SAP_CHARGES = 5;
export const DAY_DURATION_SECONDS = 180; // 3 menit dari 16:00 hingga 18:00 Magrib
