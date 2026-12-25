import type { AudioManager } from './AudioManager';
import type { Player } from './Player';
import { getDiscoveredCount, loadSave, writeSave, type GameSettings, type SaveDataV1 } from './SaveStore';
import {
  ALL_SPECIES_IDS,
  DAY_DURATION_SECONDS,
  MAX_SAP_CHARGES,
  SPECIES_BALANCE,
  SPECIES_LIST,
  SPECIES_MAP,
  TREE_POS,
  UPGRADE_LIST,
  type ActivePasarBuff,
  type InputState,
  type PasarBuffId,
  type SpeciesDefinition,
  type SpeciesId,
  type UpgradeId,
  type UpgradeLevels,
} from './types';
import type { WorldController } from './WorldController';

function makeEmptySpeciesCounts(): Record<SpeciesId, number> {
  const out = {} as Record<SpeciesId, number>;
  for (const id of ALL_SPECIES_IDS) out[id] = 0;
  return out;
}

export interface CatchPopupPayload {
  species: SpeciesDefinition;
  points: number;
  coinsEarned: number;
  combo: number;
  isPerfect: boolean;
  isGolden: boolean;
  isAerial: boolean;
  isSpeedChain: boolean;
  isNewSpecies: boolean;
  totalForSpecies: number;
  discoveredCount: number;
  totalSpeciesCount: number;
}

export interface CatchHitOptions {
  isPerfect: boolean;
  isGolden?: boolean;
  isAerial?: boolean;
  hitWorldPos?: { x: number; y: number; z: number };
}

export interface CatchFeedbackDeps {
  player: Player;
  world: WorldController;
  audio: AudioManager;
  projectTipToScreen: () => { x: number; y: number };
  onToast: (text: string, variant?: 'normal' | 'rainbow' | 'warn') => void;
  onFloatingScore?: (
    text: string,
    screenX: number,
    screenY: number,
    variant: 'normal' | 'perfect' | 'rainbow',
  ) => void;
  onCatchPopup?: (payload: CatchPopupPayload) => void;
  onCameraFeel?: (trauma: number, fovKickDeg: number) => void;
}

interface EndlessChallenge {
  kind: 'catch' | 'perfect' | 'aerial' | 'combo';
  target: number;
  progress: number;
  label: string;
}

const FEVER_DURATION = 14.0;

const PASAR_BUFF_SPECS: Record<PasarBuffId, Omit<ActivePasarBuff, 'timeLeft'>> = {
  es_lilin: {
    id: 'es_lilin',
    label: 'Es Lilin Segar (Sunyi & Lincah)',
    icon: '🍧',
    duration: 16,
    accentHex: 0x38bdf8,
  },
  getah_super: {
    id: 'getah_super',
    label: 'Getah Super Nangka (Jangkauan & Emas+)',
    icon: '🍯',
    duration: 16,
    accentHex: 0xf59e0b,
  },
  permen_karet: {
    id: 'permen_karet',
    label: 'Permen Karet 90an (Kombo Awet & Rp+50%)',
    icon: '🍬',
    duration: 18,
    accentHex: 0xec4899,
  },
};

/**
 * Owns session gameplay state: timer, score, combo bar, Fever Mode ("Demam Sore x2"),
 * 5-stage 90s missions + endless time-extension challenges, Pasar Jajanan power-ups,
 * 90s Rp coins & upgrades, hold-to-stalk focus state, hitstop, and SaveDataV1 persistence.
 */
export class SessionController {
  public saveData: SaveDataV1;

  public score = 0;
  public roundCoins = 0;
  public combo = 0;
  public comboTimer = 0;
  public comboMaxTimer = 9.5;
  public bestCombo = 0;
  public totalCaught = 0;
  public perfectCatches = 0;
  public aerialCatches = 0;
  public timeSinceLastCatch = 99;

  public feverMeter = 0; // 0..1
  public feverActive = false;
  public feverTimer = 0;

  public activeBuff: ActivePasarBuff | null = null;
  public missionIndex = 0;
  private endlessChallenge: EndlessChallenge | null = null;
  private endlessCompletedCount = 0;

  public caughtBlueFromPier = false;
  public dayTimer = 0;
  public dayEnded = false;
  public isNewRecord = false;
  public hitStopTimer = 0;

  public holdDuration = 0;
  public focusActive = false;
  public focusCycleTime = 0;
  public focusInSweetSpot = false;
  public pendingPerfectCatch = false;
  public pendingFocusStrike = false;
  public lockedTargetIndex = -1;
  public lockBrokenThisHold = false;
  public lockedTargetIndexAtRelease = -1;

  public speciesCaught: Record<SpeciesId, number> = makeEmptySpeciesCounts();

  constructor() {
    this.saveData = loadSave();
  }

  public getUpgrades(): UpgradeLevels {
    return this.saveData.upgrades;
  }

  public getMaxSapCharges(): number {
    return MAX_SAP_CHARGES + (this.saveData.upgrades.lidi ?? 0);
  }

  public getAimReachMeters(sapCharges: number): number {
    const lidiBonus = (this.saveData.upgrades.lidi ?? 0) * 0.35;
    const sapBonus = sapCharges >= 4 ? 0.25 : 0;
    const feverBonus = this.feverActive ? 0.72 : 0;
    const buffBonus = this.activeBuff?.id === 'getah_super' ? 0.65 : 0;
    return 3.35 + lidiBonus + sapBonus + feverBonus + buffBonus;
  }

  public getSweetSpotWindow(): { min: number; max: number } {
    const fm = SPECIES_BALANCE.focusMechanic;
    const getahExpand = (this.saveData.upgrades.getah ?? 0) * 0.04;
    const buffExpand = this.activeBuff?.id === 'getah_super' ? 0.07 : 0;
    const feverExpand = this.feverActive ? 0.05 : 0;
    const halfExpand = (getahExpand + buffExpand + feverExpand) * 0.5;
    return {
      min: Math.max(0.42, fm.sweetSpotMin - halfExpand),
      max: Math.min(0.99, fm.sweetSpotMax + halfExpand),
    };
  }

  public getPlayerModifiers(): {
    maxSapCharges: number;
    crouchSpeedMult: number;
    runSpeedMult: number;
    noiseMult: number;
    lungeCooldownSec: number;
  } {
    const u = this.saveData.upgrades;
    const esLilin = this.activeBuff?.id === 'es_lilin';
    const fever = this.feverActive;
    return {
      maxSapCharges: this.getMaxSapCharges(),
      crouchSpeedMult: (1 + u.sandal * 0.12) * (esLilin ? 1.25 : 1) * (fever ? 1.12 : 1),
      runSpeedMult: (1 + u.sepatu * 0.08) * (esLilin ? 1.22 : 1) * (fever ? 1.12 : 1),
      noiseMult: Math.max(0.22, (1 - u.sandal * 0.14) * (esLilin ? 0.35 : 1) * (fever ? 0.65 : 1)),
      lungeCooldownSec: Math.max(1.6, 3.4 - u.sepatu * 0.5 - (fever ? 0.6 : 0)),
    };
  }

  public getRankTitle(score = this.score): string {
    if (score >= 9000) return '👑 Legenda Capung 1997';
    if (score >= 5500) return '🏮 Jawara Pasar Sore';
    if (score >= 3000) return '🥇 Jagoan Empang RT 04';
    if (score >= 1200) return '🎯 Pemburu Gang Melati';
    return '🌱 Bocah Baru RT 04';
  }

  public buyUpgrade(id: UpgradeId): { ok: boolean; reason?: string; newLevel: number } {
    const def = UPGRADE_LIST.find((x) => x.id === id);
    if (!def) return { ok: false, reason: 'Item tidak ditemukan.', newLevel: 0 };
    const cur = this.saveData.upgrades[id] ?? 0;
    if (cur >= def.maxLevel) return { ok: false, reason: 'Sudah level maksimal!', newLevel: cur };
    const cost = def.costs[cur];
    if (this.saveData.coins < cost) {
      return { ok: false, reason: `Koin Rp kurang (butuh Rp ${cost}).`, newLevel: cur };
    }
    this.saveData.coins -= cost;
    this.saveData.upgrades[id] = cur + 1;
    writeSave(this.saveData);
    return { ok: true, newLevel: cur + 1 };
  }

  public addCoins(amount: number): void {
    const add = Math.max(0, Math.round(amount));
    this.roundCoins += add;
    this.saveData.coins += add;
    writeSave(this.saveData);
  }

  public activatePasarBuff(
    id: PasarBuffId,
    onToast: (text: string, variant?: 'normal' | 'rainbow' | 'warn') => void,
  ): ActivePasarBuff {
    const spec = PASAR_BUFF_SPECS[id];
    this.activeBuff = { ...spec, timeLeft: spec.duration };
    onToast(`${spec.icon} Jajanan Pasar: ${spec.label} (${spec.duration} dtk)!`, 'rainbow');
    return this.activeBuff;
  }

  public triggerFever(
    player: Player,
    audio: AudioManager,
    onToast: (text: string, variant?: 'normal' | 'rainbow' | 'warn') => void,
    onCameraFeel?: (trauma: number, fovKickDeg: number) => void,
  ): void {
    this.feverActive = true;
    this.feverTimer = FEVER_DURATION;
    this.feverMeter = 1.0;
    player.refillSapFull();
    audio.playFeverStart();
    onCameraFeel?.(0.58, 7.5);
    onToast('🔥 DEMAM SORE x2 AKTIF! Skor 2x, Getah Tak Habis & Capung Lebih Tenang!', 'rainbow');
  }

  public resetRound(): void {
    this.dayTimer = 0;
    this.dayEnded = false;
    this.isNewRecord = false;
    this.hitStopTimer = 0;
    this.focusActive = false;
    this.focusInSweetSpot = false;
    this.focusCycleTime = 0;
    this.holdDuration = 0;
    this.pendingPerfectCatch = false;
    this.pendingFocusStrike = false;
    this.lockedTargetIndex = -1;
    this.lockBrokenThisHold = false;
    this.lockedTargetIndexAtRelease = -1;
    this.score = 0;
    this.roundCoins = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.comboMaxTimer = 9.5 + (this.saveData.upgrades.toples ?? 0) * 1.8;
    this.bestCombo = 0;
    this.totalCaught = 0;
    this.perfectCatches = 0;
    this.aerialCatches = 0;
    this.timeSinceLastCatch = 99;
    this.feverMeter = 0;
    this.feverActive = false;
    this.feverTimer = 0;
    this.activeBuff = null;
    this.missionIndex = 0;
    this.endlessChallenge = null;
    this.endlessCompletedCount = 0;
    this.caughtBlueFromPier = false;
    this.speciesCaught = makeEmptySpeciesCounts();
  }

  public stepTimers(dt: number): number {
    this.dayTimer += dt;
    this.timeSinceLastCatch += dt;

    if (this.comboTimer > 0) {
      const decayRate = this.activeBuff?.id === 'permen_karet' ? 0.55 : 1.0;
      this.comboTimer -= dt * decayRate;
      if (this.comboTimer <= 0) {
        this.comboTimer = 0;
        this.combo = 0;
      }
    }

    if (this.feverActive) {
      this.feverTimer -= dt;
      if (this.feverTimer <= 0) {
        this.feverActive = false;
        this.feverTimer = 0;
        this.feverMeter = 0;
      } else {
        this.feverMeter = this.feverTimer / FEVER_DURATION;
      }
    } else if (this.feverMeter > 0) {
      this.feverMeter = Math.max(0, this.feverMeter - dt * 0.015);
    }

    if (this.activeBuff) {
      this.activeBuff.timeLeft -= dt;
      if (this.activeBuff.timeLeft <= 0) {
        this.activeBuff = null;
      }
    }

    return this.getDayProgress();
  }

  public getDayProgress(): number {
    return Math.min(1, Math.max(0, this.dayTimer) / DAY_DURATION_SECONDS);
  }

  public extendAfternoonTime(seconds: number): void {
    this.dayTimer = Math.max(0, this.dayTimer - seconds);
  }

  public getComboProgress(): number {
    if (this.combo <= 0 || this.comboMaxTimer <= 0) return 0;
    return Math.min(1, Math.max(0, this.comboTimer / this.comboMaxTimer));
  }

  public getFeverProgress(): number {
    return this.feverActive ? Math.min(1, Math.max(0, this.feverTimer / FEVER_DURATION)) : 0;
  }

  public getFocusProgress(): number {
    const cycle = SPECIES_BALANCE.focusMechanic.holdDurationSec;
    return this.focusActive ? Math.min(1, (this.focusCycleTime % (cycle + 0.1)) / cycle) : 0;
  }

  public getClockAndPhase(): { clockText: string; phaseLabel: string; dayProgress: number } {
    const dayProgress = this.getDayProgress();
    const totalMinutes = 16 * 60 + Math.floor(dayProgress * 120);
    const hh = String(Math.floor(totalMinutes / 60)).padStart(2, '0');
    const mm = String(totalMinutes % 60).padStart(2, '0');
    const phaseLabel =
      this.feverActive
        ? '🔥 DEMAM SORE x2!'
        : dayProgress < 0.35
          ? 'Sore Cerah'
          : dayProgress < 0.65
            ? 'Golden Hour'
            : dayProgress < 0.875
              ? 'Jingga Senja'
              : 'Menjelang Magrib';
    return { clockText: `${hh}:${mm}`, phaseLabel, dayProgress };
  }

  private rollNextEndlessChallenge(): EndlessChallenge {
    const pool: EndlessChallenge[] = [
      { kind: 'catch', target: 3, progress: 0, label: 'Tangkap 3 capung lagi' },
      { kind: 'perfect', target: 2, progress: 0, label: 'Raih 2 tangkapan Sempurna' },
      { kind: 'aerial', target: 2, progress: 0, label: 'Tangkap 2 capung di udara' },
      { kind: 'combo', target: 5, progress: 0, label: 'Capai Kombo x5' },
    ];
    return pool[this.endlessCompletedCount % pool.length];
  }

  public getCurrentMissionText(): string {
    switch (this.missionIndex) {
      case 0:
        return `Misi 1/5: Isi Toples di lincak (${Math.min(2, this.totalCaught)}/2 capung)`;
      case 1:
        return document.body.classList.contains('is-touch')
          ? 'Misi 2/5: Tahan Tempel → lepas di cincin emas!'
          : 'Misi 2/5: Tahan Spasi/Klik → lepas di cincin emas (Sempurna!)';
      case 2:
        return 'Misi 3/5: Naik ke Jembatan Empang & tangkap Capung Biru!';
      case 3:
        return 'Misi 4/5: Raih Kombo x3 atau tangkap Capung Ungu saat senja!';
      case 4:
        return 'Misi 5/5: Tangkap Capung Pelangi sebelum Magrib!';
      default: {
        if (!this.endlessChallenge) this.endlessChallenge = this.rollNextEndlessChallenge();
        const ch = this.endlessChallenge;
        return `⚡ Tantangan #${this.endlessCompletedCount + 1}: ${ch.label} (${Math.min(ch.target, ch.progress)}/${ch.target}) [+12dtk]`;
      }
    }
  }

  public handleFocusAndSwingInput(
    dt: number,
    inputState: InputState,
    player: Player,
    nearTree: boolean,
    _nearPasarKios: boolean,
    audio: AudioManager,
    onToast: (text: string, variant?: 'normal' | 'rainbow' | 'warn') => void,
    currentAimTargetIndex = -1,
    currentAimLocked = false,
  ): void {
    if (inputState.dipPressed && nearTree) {
      if (player.triggerDip(TREE_POS.x, TREE_POS.z)) {
        audio.playDipSap();
        onToast(`Getah nangka segar teroles penuh! (${player.maxSapCharges}/${player.maxSapCharges})`);
      }
    }

    if (inputState.catchHeld && player.sapCharges > 0 && !player.isDipping()) {
      if (!this.lockBrokenThisHold) {
        if (this.lockedTargetIndex < 0 && currentAimLocked && currentAimTargetIndex >= 0) {
          // Instant sticky lock-on the moment mouse/catch button is held on an aimed dragonfly!
          this.lockedTargetIndex = currentAimTargetIndex;
          this.focusActive = true;
          this.focusCycleTime = 0;
          this.holdDuration = 0.25;
          audio.playLockOn();
        } else if (this.lockedTargetIndex < 0) {
          this.holdDuration += dt;
          if (this.holdDuration >= 0.15 && !this.focusActive) {
            this.focusActive = true;
            this.focusCycleTime = 0;
          }
        }

        if (this.focusActive) {
          this.focusCycleTime += dt;
          const fm = SPECIES_BALANCE.focusMechanic;
          const p = Math.min(1, (this.focusCycleTime % (fm.holdDurationSec + 0.1)) / fm.holdDurationSec);
          const sw = this.getSweetSpotWindow();
          this.focusInSweetSpot = this.lockedTargetIndex >= 0 && p >= sw.min && p <= sw.max;
        }
      }
    }

    if (inputState.catchReleased) {
      if (this.lockBrokenThisHold) {
        // Already failed because the dragonfly flew out of reach while holding
        this.lockBrokenThisHold = false;
        this.lockedTargetIndex = -1;
        this.focusActive = false;
        this.focusInSweetSpot = false;
        this.holdDuration = 0;
        this.pendingFocusStrike = false;
        this.lockedTargetIndexAtRelease = -1;
        this.pendingPerfectCatch = false;
      } else if (this.lockedTargetIndex >= 0) {
        this.pendingFocusStrike = true;
        this.lockedTargetIndexAtRelease = this.lockedTargetIndex;
        this.pendingPerfectCatch = this.focusInSweetSpot;
        this.lockedTargetIndex = -1;
        this.focusActive = false;
        this.focusInSweetSpot = false;
        this.holdDuration = 0;
        if (player.triggerSwing(true)) audio.playSwing();
      } else if (this.focusActive) {
        this.pendingFocusStrike = true;
        this.lockedTargetIndexAtRelease = currentAimLocked ? currentAimTargetIndex : -1;
        this.pendingPerfectCatch = this.focusInSweetSpot && currentAimLocked;
        this.focusActive = false;
        this.focusInSweetSpot = false;
        this.holdDuration = 0;
        if (player.triggerSwing(true)) audio.playSwing();
      } else {
        this.holdDuration = 0;
        if (!(this.pendingFocusStrike && player.isSwinging())) {
          this.pendingFocusStrike = false;
          this.lockedTargetIndexAtRelease = -1;
          this.pendingPerfectCatch = false;
        }
        if (player.sapCharges <= 0 && !nearTree) {
          onToast(
            document.body.classList.contains('is-touch')
              ? 'Getah habis! Dekati Pohon Nangka lalu tap Oles'
              : 'Getah habis! Oles lagi di Pohon Nangka [E]',
            'warn',
          );
        } else if (!this.pendingFocusStrike && player.triggerSwing()) {
          audio.playSwing();
        }
      }
    } else if (inputState.catchPressed && !inputState.catchHeld) {
      if (!(this.pendingFocusStrike && player.isSwinging())) {
        this.pendingFocusStrike = false;
        this.lockedTargetIndexAtRelease = -1;
        this.pendingPerfectCatch = false;
        if (player.sapCharges <= 0 && !nearTree) {
          onToast('Getah habis! Oles lagi di Pohon Nangka [E]', 'warn');
        } else if (player.triggerSwing()) {
          audio.playSwing();
        }
      }
    }
  }

  private recordSpeciesCatch(id: SpeciesId, isPerfect: boolean): boolean {
    const entry = this.saveData.species[id];
    const isNewSpecies = !entry.discovered;
    entry.discovered = true;
    entry.count++;
    if (!entry.firstCaughtAt) entry.firstCaughtAt = new Date().toISOString();
    if (isPerfect) {
      entry.bestQuality = 'Sempurna';
    } else if (!entry.bestQuality) {
      entry.bestQuality = 'Biasa';
    }
    this.saveData.totalCaught++;
    return isNewSpecies;
  }

  private checkMissionProgress(
    player: Player,
    audio: AudioManager,
    onToast: (text: string, variant?: 'normal' | 'rainbow' | 'warn') => void,
    isPerfect: boolean,
    isAerial: boolean,
  ): void {
    const reward = (pts: number, coins: number, msg: string, bonusSec = 0) => {
      this.missionIndex++;
      this.score += pts;
      this.roundCoins += coins;
      this.saveData.coins += coins;
      if (bonusSec > 0) this.extendAfternoonTime(bonusSec);
      player.refillSapFull();
      audio.playPerfectChime();
      onToast(
        `🏆 ${msg} (+${pts} poin, +Rp ${coins}${bonusSec > 0 ? `, +${bonusSec}dtk` : ''} & Getah Penuh!)`,
        'rainbow',
      );
    };

    if (this.missionIndex === 0 && this.totalCaught >= 2) {
      reward(300, 120, 'Misi 1 Selesai: Toples Tutup Merah Terisi!');
    } else if (this.missionIndex === 1 && this.perfectCatches >= 1) {
      reward(400, 160, 'Misi 2 Selesai: Teknik Bocah Pro!');
    } else if (this.missionIndex === 2 && this.caughtBlueFromPier) {
      reward(500, 200, 'Misi 3 Selesai: Penjaga Empang RT 04!', 8);
    } else if (this.missionIndex === 3 && (this.combo >= 3 || this.speciesCaught.ungu > 0)) {
      reward(600, 240, 'Misi 4 Selesai: Pemburu Senja Jingga!', 10);
    } else if (this.missionIndex === 4 && this.speciesCaught.pelangi > 0) {
      reward(800, 350, 'Misi 5 Selesai: Legenda Sebelum Magrib!', 15);
      this.endlessChallenge = this.rollNextEndlessChallenge();
    } else if (this.missionIndex >= 5) {
      if (!this.endlessChallenge) this.endlessChallenge = this.rollNextEndlessChallenge();
      const ch = this.endlessChallenge;
      if (ch.kind === 'catch') ch.progress++;
      else if (ch.kind === 'perfect' && isPerfect) ch.progress++;
      else if (ch.kind === 'aerial' && isAerial) ch.progress++;
      else if (ch.kind === 'combo') ch.progress = Math.max(ch.progress, this.combo);

      if (ch.progress >= ch.target) {
        this.endlessCompletedCount++;
        const pts = 500 + this.endlessCompletedCount * 100;
        const coins = 220 + this.endlessCompletedCount * 40;
        this.score += pts;
        this.roundCoins += coins;
        this.saveData.coins += coins;
        this.extendAfternoonTime(12);
        player.refillSapFull();
        audio.playPerfectChime();
        onToast(`🔥 Tantangan #${this.endlessCompletedCount} TUNTAS! +${pts} poin, +Rp ${coins}, +12 dtk!`, 'rainbow');
        this.endlessChallenge = this.rollNextEndlessChallenge();
      }
    }
  }

  public handleCatchHit(
    caught: SpeciesDefinition,
    optsOrPerfect: boolean | CatchHitOptions,
    deps: CatchFeedbackDeps,
  ): void {
    const opts: CatchHitOptions =
      typeof optsOrPerfect === 'boolean' ? { isPerfect: optsOrPerfect } : optsOrPerfect;
    const isPerfect = opts.isPerfect;
    const isGolden = Boolean(opts.isGolden);
    const isAerial = Boolean(opts.isAerial);
    const isSpeedChain = this.combo >= 1 && this.timeSinceLastCatch <= 4.2;
    this.timeSinceLastCatch = 0;

    if (isAerial) this.aerialCatches++;

    if (isPerfect || this.feverActive || isGolden) {
      if (isPerfect) this.perfectCatches++;
      this.hitStopTimer = (SPECIES_BALANCE.focusMechanic.hitstopMs / 1000) * (isGolden ? 2.2 : 1.75);
      if (isPerfect || isGolden) deps.audio.playPerfectChime();
    } else {
      this.hitStopTimer = SPECIES_BALANCE.focusMechanic.hitstopMs / 1000;
      deps.player.consumeSap(1);
    }

    this.combo++;
    this.comboMaxTimer = 9.5 + (this.saveData.upgrades.toples ?? 0) * 1.8;
    this.comboTimer = this.comboMaxTimer;
    if (this.combo > this.bestCombo) this.bestCombo = this.combo;

    // Score multiplier stack (Combo x Perfect x Fever x Golden x Aerial x SpeedChain x Getah Upgrade!)
    const perfectMult = isPerfect ? SPECIES_BALANCE.focusMechanic.perfectScoreMultiplier : 1;
    const getahMult = 1 + (this.saveData.upgrades.getah ?? 0) * 0.15;
    const feverMult = this.feverActive ? 2.0 : 1.0;
    const goldenMult = isGolden ? 3.0 : 1.0;
    const aerialMult = isAerial ? 1.45 : 1.0;
    const speedMult = isSpeedChain ? 1.35 : 1.0;
    const comboMult = Math.min(6, 1 + (this.combo - 1) * 0.55);

    const pts = Math.round(
      caught.points * comboMult * perfectMult * getahMult * feverMult * goldenMult * aerialMult * speedMult,
    );
    this.score += pts;
    this.totalCaught++;
    this.speciesCaught[caught.id]++;
    const isNewSpecies = this.recordSpeciesCatch(caught.id, isPerfect);

    // 90s Rupiah Coins earned
    const coinBuffMult = this.activeBuff?.id === 'permen_karet' ? 1.5 : 1.0;
    const coinsEarned = Math.max(
      15,
      Math.round(
        (pts * 0.11 + (isNewSpecies ? 100 : 0) + (isGolden ? 180 : 0) + (isPerfect ? 25 : 0)) *
          coinBuffMult,
      ),
    );
    this.roundCoins += coinsEarned;
    this.saveData.coins += coinsEarned;

    // Golden Bounty instant rewards
    if (isGolden) {
      this.extendAfternoonTime(15);
      deps.player.refillSapFull();
    }

    // Charge Fever Meter (or extend Fever slightly on Golden/Perfect!)
    if (!this.feverActive) {
      const feverAdd =
        0.24 + (isPerfect ? 0.16 : 0) + (isGolden ? 0.45 : 0) + (isAerial ? 0.10 : 0) + (isSpeedChain ? 0.08 : 0);
      this.feverMeter = Math.min(1.0, this.feverMeter + feverAdd);
      if (this.feverMeter >= 1.0 || this.combo >= 4) {
        this.triggerFever(deps.player, deps.audio, deps.onToast, deps.onCameraFeel);
      }
    } else if (isGolden || isPerfect) {
      this.feverTimer = Math.min(FEVER_DURATION, this.feverTimer + (isGolden ? 3.0 : 1.2));
    }

    if (this.score > this.saveData.highScore) {
      this.saveData.highScore = this.score;
      this.isNewRecord = true;
    }
    if (this.bestCombo > this.saveData.bestCombo) {
      this.saveData.bestCombo = this.bestCombo;
    }
    if (
      caught.id === 'biru' &&
      deps.world.env.isOverPier(deps.player.position.x, deps.player.position.z)
    ) {
      this.caughtBlueFromPier = true;
    }

    deps.player.showCaughtOnTip(isGolden ? 0xfacc15 : caught.bodyColor);
    deps.world.env.addCaughtDragonflyToJar(caught);

    // 3D Shockwave Ring & Trauma Screen Shake!
    const ringPos = opts.hitWorldPos
      ? deps.player.getStickTipWorldPosition().clone().set(opts.hitWorldPos.x, opts.hitWorldPos.y, opts.hitWorldPos.z)
      : deps.player.getStickTipWorldPosition();
    const isLegendary = caught.rarityLabel === 'Legendaris';
    deps.world.vfx.spawnCatchRing(
      ringPos,
      isGolden ? 0xfacc15 : isLegendary ? 0xec4899 : caught.bodyColor,
      isGolden || isLegendary || isPerfect,
    );
    const traumaAmt = isGolden || isLegendary ? 0.56 : isPerfect || isAerial ? 0.34 : 0.18;
    const fovPunch = isGolden || isLegendary ? 5.5 : isPerfect ? 3.2 : 1.5;
    deps.onCameraFeel?.(traumaAmt, fovPunch);

    writeSave(this.saveData);
    this.checkMissionProgress(deps.player, deps.audio, deps.onToast, isPerfect, isAerial);

    try {
      navigator.vibrate?.(isGolden || isPerfect ? [28, 25, 42] : 22);
    } catch {
      // Ignore
    }

    const screen = deps.projectTipToScreen();
    const tags: string[] = [];
    if (isGolden) tags.push('EMAS x3');
    if (isPerfect) tags.push('SEMPURNA');
    if (isAerial) tags.push('UDARA');
    if (isSpeedChain) tags.push('KILAT');
    const tagStr = tags.length > 0 ? ` ${tags.join(' • ')}!` : '';
    const floatLabel = `+${pts}${tagStr}${this.combo > 1 ? ` x${this.combo}` : ''} (+Rp${coinsEarned})`;
    deps.onFloatingScore?.(
      floatLabel,
      screen.x,
      screen.y,
      isGolden || isLegendary ? 'rainbow' : isPerfect || isAerial ? 'perfect' : 'normal',
    );

    deps.audio.playCatch(this.combo, isLegendary || isGolden);
    deps.onCatchPopup?.({
      species: caught,
      points: pts,
      coinsEarned,
      combo: this.combo,
      isPerfect,
      isGolden,
      isAerial,
      isSpeedChain,
      isNewSpecies,
      totalForSpecies: this.saveData.species[caught.id]?.count ?? 1,
      discoveredCount: getDiscoveredCount(this.saveData),
      totalSpeciesCount: SPECIES_LIST.length,
    });

    if (isGolden) {
      deps.onToast(`✨ CAPUNG EMAS TERTANGKAP! +${pts} poin, +Rp ${coinsEarned}, +15 dtk Waktu Sore!`, 'rainbow');
    } else if (isNewSpecies) {
      deps.onToast(`📖 Spesies Baru! ${caught.name} masuk Buku Koleksi (+Rp ${coinsEarned})`, 'rainbow');
    } else {
      deps.onToast(
        isPerfect
          ? `🌟 SEMPURNA! ${caught.name} (+${pts} • +Rp ${coinsEarned} • Getah utuh!)`
          : `🎯 ${caught.name} (+${pts} • +Rp ${coinsEarned}${this.combo > 1 ? ` • Kombo x${this.combo}` : ''})`,
        isLegendary || isPerfect || isAerial ? 'rainbow' : 'normal',
      );
    }
  }

  public simulateCatch(
    speciesId: SpeciesId,
    isPerfect: boolean,
    deps: CatchFeedbackDeps,
    _yaw: number,
    isGolden = false,
  ): void {
    const def = SPECIES_MAP[speciesId];
    if (def) {
      this.handleCatchHit(def, { isPerfect, isGolden, isAerial: false }, deps);
    }
  }

  public markDayEnded(): void {
    this.dayEnded = true;
    this.saveData.sessionsPlayed++;
    writeSave(this.saveData);
  }

  public triggerMagribEnd(): void {
    this.dayTimer = DAY_DURATION_SECONDS;
    this.markDayEnded();
  }

  public getAllTimeSpeciesCaught(): Record<SpeciesId, number> {
    const out = makeEmptySpeciesCounts();
    for (const id of ALL_SPECIES_IDS) {
      out[id] = this.saveData.species[id]?.count ?? 0;
    }
    return out;
  }

  public updateSettings(partial: Partial<GameSettings>): void {
    this.saveData.settings = { ...this.saveData.settings, ...partial };
    writeSave(this.saveData);
  }

  public getSettings(): GameSettings {
    return { ...this.saveData.settings };
  }

  public getSaveData(): SaveDataV1 {
    return this.saveData;
  }

  public getDiscoveredCount(): number {
    return getDiscoveredCount(this.saveData);
  }
}
