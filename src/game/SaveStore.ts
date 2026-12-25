import { ALL_SPECIES_IDS, type GraphicsQuality, type SpeciesId, type UpgradeLevels } from './types';

export interface SpeciesSaveEntry {
  discovered: boolean;
  count: number;
  firstCaughtAt: string | null;
  bestQuality: 'Biasa' | 'Sempurna' | null;
}

export interface GameSettings {
  quality: GraphicsQuality;
  bloom: boolean;
  bgmVolume: number;
  sfxVolume: number;
  muted: boolean;
  sensitivity: number;
  invertY: boolean;
  showHints: boolean;
  reduceShake: boolean;
}

export interface SaveDataV1 {
  version: 1;
  highScore: number;
  bestCombo: number;
  totalCaught: number;
  sessionsPlayed: number;
  coins: number;
  upgrades: UpgradeLevels;
  species: Record<SpeciesId, SpeciesSaveEntry>;
  settings: GameSettings;
}

const SAVE_KEY = 'tangkap_capung_save_v1';
const LEGACY_KEY = 'tangkap_capung_save_v3';

function makeDefaultSpecies(): Record<SpeciesId, SpeciesSaveEntry> {
  const out = {} as Record<SpeciesId, SpeciesSaveEntry>;
  for (const id of ALL_SPECIES_IDS) {
    out[id] = { discovered: false, count: 0, firstCaughtAt: null, bestQuality: null };
  }
  return out;
}

export function makeDefaultUpgrades(): UpgradeLevels {
  return { lidi: 0, sandal: 0, getah: 0, sepatu: 0, toples: 0 };
}

export function makeDefaultSettings(): GameSettings {
  return {
    quality: 'high',
    bloom: true,
    bgmVolume: 0.7,
    sfxVolume: 0.85,
    muted: false,
    sensitivity: 1.0,
    invertY: false,
    showHints: true,
    reduceShake: false,
  };
}

export function makeDefaultSave(): SaveDataV1 {
  return {
    version: 1,
    highScore: 0,
    bestCombo: 0,
    totalCaught: 0,
    sessionsPlayed: 0,
    coins: 0,
    upgrades: makeDefaultUpgrades(),
    species: makeDefaultSpecies(),
    settings: makeDefaultSettings(),
  };
}

export function loadSave(): SaveDataV1 {
  const base = makeDefaultSave();
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SaveDataV1>;
      base.highScore = typeof parsed.highScore === 'number' ? parsed.highScore : 0;
      base.bestCombo = typeof parsed.bestCombo === 'number' ? parsed.bestCombo : 0;
      base.totalCaught = typeof parsed.totalCaught === 'number' ? parsed.totalCaught : 0;
      base.sessionsPlayed = typeof parsed.sessionsPlayed === 'number' ? parsed.sessionsPlayed : 0;
      base.coins = typeof parsed.coins === 'number' ? Math.max(0, Math.floor(parsed.coins)) : 0;
      if (parsed.upgrades) {
        const u = parsed.upgrades;
        base.upgrades = {
          lidi: typeof u.lidi === 'number' ? Math.min(3, Math.max(0, Math.floor(u.lidi))) : 0,
          sandal: typeof u.sandal === 'number' ? Math.min(3, Math.max(0, Math.floor(u.sandal))) : 0,
          getah: typeof u.getah === 'number' ? Math.min(3, Math.max(0, Math.floor(u.getah))) : 0,
          sepatu: typeof u.sepatu === 'number' ? Math.min(3, Math.max(0, Math.floor(u.sepatu))) : 0,
          toples: typeof u.toples === 'number' ? Math.min(3, Math.max(0, Math.floor(u.toples))) : 0,
        };
      }
      if (parsed.species) {
        for (const id of ALL_SPECIES_IDS) {
          const entry = parsed.species[id];
          if (entry && typeof entry.count === 'number') {
            base.species[id] = {
              discovered: Boolean(entry.discovered || entry.count > 0),
              count: Math.max(0, entry.count),
              firstCaughtAt: entry.firstCaughtAt ?? null,
              bestQuality:
                entry.bestQuality === 'Sempurna' || entry.bestQuality === 'Biasa'
                  ? entry.bestQuality
                  : null,
            };
          }
        }
      }
      if (parsed.settings) {
        const s = parsed.settings;
        const validQ: GraphicsQuality[] = ['ultra', 'high', 'medium', 'low'];
        base.settings = {
          quality: validQ.includes(s.quality) ? s.quality : 'high',
          bloom: typeof s.bloom === 'boolean' ? s.bloom : true,
          bgmVolume: typeof s.bgmVolume === 'number' ? Math.min(1, Math.max(0, s.bgmVolume)) : 0.7,
          sfxVolume: typeof s.sfxVolume === 'number' ? Math.min(1, Math.max(0, s.sfxVolume)) : 0.85,
          muted: Boolean(s.muted),
          sensitivity:
            typeof s.sensitivity === 'number' ? Math.min(2.2, Math.max(0.4, s.sensitivity)) : 1.0,
          invertY: Boolean(s.invertY),
          showHints: typeof s.showHints === 'boolean' ? s.showHints : true,
          reduceShake: Boolean(s.reduceShake),
        };
      }
      return base;
    }

    // Migrate legacy v3 save seamlessly if present
    const legacyRaw = localStorage.getItem(LEGACY_KEY);
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw) as {
        highScore?: number;
        allTimeSpeciesCaught?: Partial<Record<SpeciesId, number>>;
      };
      if (typeof legacy.highScore === 'number') base.highScore = legacy.highScore;
      if (legacy.allTimeSpeciesCaught) {
        let sum = 0;
        for (const id of ALL_SPECIES_IDS) {
          const c = legacy.allTimeSpeciesCaught[id] ?? 0;
          if (c > 0) {
            sum += c;
            base.species[id] = {
              discovered: true,
              count: c,
              firstCaughtAt: new Date().toISOString(),
              bestQuality: 'Biasa',
            };
          }
        }
        base.totalCaught = sum;
      }
      writeSave(base);
    }
  } catch {
    // Ignore storage errors (private mode, quota, etc.)
  }
  return base;
}

export function writeSave(data: SaveDataV1): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage errors
  }
}

export function getDiscoveredCount(data: SaveDataV1): number {
  let count = 0;
  for (const id of ALL_SPECIES_IDS) {
    if (data.species[id]?.discovered || (data.species[id]?.count ?? 0) > 0) count++;
  }
  return count;
}
