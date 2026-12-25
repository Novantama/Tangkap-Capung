import type { AudioManager } from './AudioManager';
import type { Player } from './Player';
import { getDiscoveredCount, loadSave, writeSave, type GameSettings, type SaveDataV1 } from './SaveStore';
import {
  DAY_DURATION_SECONDS,
  MAX_SAP_CHARGES,
  SPECIES_BALANCE,
  TREE_POS,
  type InputState,
  type SpeciesDefinition,
  type SpeciesId,
} from './types';
import type { WorldController } from './WorldController';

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
}

/**
 * Owns session gameplay state: timer, score, combo, 5-stage 90s missions,
 * hold-to-stalk focus state, hitstop, and versioned SaveDataV1 persistence.
 */
export class SessionController {
  public saveData: SaveDataV1;

  public score = 0;
  public combo = 0;
  public comboTimer = 0;
  public bestCombo = 0;
  public totalCaught = 0;
  public perfectCatches = 0;
  public missionIndex = 0;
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
  public lockedTargetIndexAtRelease = -1;

  public speciesCaught: Record<SpeciesId, number> = {
    merah: 0, biru: 0, hijau: 0, kuning: 0, ungu: 0, pelangi: 0,
  };

  constructor() {
    this.saveData = loadSave();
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
    this.lockedTargetIndexAtRelease = -1;
    this.score = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.bestCombo = 0;
    this.totalCaught = 0;
    this.perfectCatches = 0;
    this.missionIndex = 0;
    this.caughtBlueFromPier = false;
    this.speciesCaught = { merah: 0, biru: 0, hijau: 0, kuning: 0, ungu: 0, pelangi: 0 };
  }

  public stepTimers(dt: number): number {
    this.dayTimer += dt;
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 0;
    }
    return this.getDayProgress();
  }

  public getDayProgress(): number {
    return Math.min(1, this.dayTimer / DAY_DURATION_SECONDS);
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
      dayProgress < 0.35
        ? 'Sore Cerah'
        : dayProgress < 0.65
          ? 'Golden Hour'
          : dayProgress < 0.875
            ? 'Jingga Senja'
            : 'Menjelang Magrib';
    return { clockText: `${hh}:${mm}`, phaseLabel, dayProgress };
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
      default:
        return 'Semua misi selesai! Kejar skor tertinggi sebelum Magrib!';
    }
  }

  public handleFocusAndSwingInput(
    dt: number,
    inputState: InputState,
    player: Player,
    nearTree: boolean,
    audio: AudioManager,
    onToast: (text: string, variant?: 'normal' | 'rainbow' | 'warn') => void,
    currentAimTargetIndex = -1,
    currentAimLocked = false,
  ): void {
    if (inputState.dipPressed && nearTree) {
      if (player.triggerDip(TREE_POS.x, TREE_POS.z)) {
        audio.playDipSap();
        onToast('Getah nangka segar teroles penuh! (5/5)');
      }
    }

    if (inputState.catchHeld && player.sapCharges > 0 && !nearTree) {
      this.holdDuration += dt;
      if (this.holdDuration >= 0.22) {
        if (!this.focusActive) {
          this.focusActive = true;
          this.focusCycleTime = 0;
        }
        this.focusCycleTime += dt;
        const fm = SPECIES_BALANCE.focusMechanic;
        const p = Math.min(1, (this.focusCycleTime % (fm.holdDurationSec + 0.1)) / fm.holdDurationSec);
        this.focusInSweetSpot = currentAimLocked && p >= fm.sweetSpotMin && p <= fm.sweetSpotMax;
      }
    }

    if (inputState.catchReleased) {
      if (this.focusActive) {
        this.pendingFocusStrike = true;
        this.lockedTargetIndexAtRelease = currentAimLocked ? currentAimTargetIndex : -1;
        this.pendingPerfectCatch = this.focusInSweetSpot && currentAimLocked;
        this.focusActive = false;
        this.focusInSweetSpot = false;
        this.holdDuration = 0;
        if (player.triggerSwing()) audio.playSwing();
      } else {
        this.pendingFocusStrike = false;
        this.lockedTargetIndexAtRelease = -1;
        this.pendingPerfectCatch = false;
        this.holdDuration = 0;
        if (player.sapCharges <= 0 && !nearTree) {
          onToast(
            document.body.classList.contains('is-touch')
              ? 'Getah habis! Dekati Pohon Nangka lalu tap Oles'
              : 'Getah habis! Oles lagi di Pohon Nangka [E]',
            'warn',
          );
        } else if (player.triggerSwing()) {
          audio.playSwing();
        }
      }
    } else if (inputState.catchPressed && !inputState.catchHeld) {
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
  ): void {
    const reward = (pts: number, msg: string) => {
      this.missionIndex++;
      this.score += pts;
      player.sapCharges = MAX_SAP_CHARGES;
      audio.playPerfectChime();
      onToast(`🏆 ${msg} (+${pts} poin & Getah Penuh!)`, 'rainbow');
    };
    if (this.missionIndex === 0 && this.totalCaught >= 2) {
      reward(300, 'Misi 1 Selesai: Toples Tutup Merah Terisi!');
    } else if (this.missionIndex === 1 && this.perfectCatches >= 1) {
      reward(400, 'Misi 2 Selesai: Teknik Bocah Pro!');
    } else if (this.missionIndex === 2 && this.caughtBlueFromPier) {
      reward(500, 'Misi 3 Selesai: Penjaga Empang RT 04!');
    } else if (this.missionIndex === 3 && (this.combo >= 3 || this.speciesCaught.ungu > 0)) {
      reward(600, 'Misi 4 Selesai: Pemburu Senja Jingga!');
    } else if (this.missionIndex === 4 && this.speciesCaught.pelangi > 0) {
      reward(800, 'Misi 5 Selesai: Legenda Sebelum Magrib!');
    }
  }

  public handleCatchHit(caught: SpeciesDefinition, isPerfect: boolean, deps: CatchFeedbackDeps): void {
    if (isPerfect) {
      this.perfectCatches++;
      this.hitStopTimer = (SPECIES_BALANCE.focusMechanic.hitstopMs / 1000) * 1.8;
      deps.audio.playPerfectChime();
    } else {
      this.hitStopTimer = SPECIES_BALANCE.focusMechanic.hitstopMs / 1000;
      deps.player.consumeSap(1);
    }

    this.combo++;
    this.comboTimer = 9.5;
    if (this.combo > this.bestCombo) this.bestCombo = this.combo;

    const perfectMult = isPerfect ? SPECIES_BALANCE.focusMechanic.perfectScoreMultiplier : 1;
    const pts = Math.round(caught.points * Math.min(5, this.combo) * perfectMult);
    this.score += pts;
    this.totalCaught++;
    this.speciesCaught[caught.id]++;
    const isNewSpecies = this.recordSpeciesCatch(caught.id, isPerfect);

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

    deps.player.showCaughtOnTip(caught.bodyColor);
    deps.world.env.addCaughtDragonflyToJar(caught);
    writeSave(this.saveData);
    this.checkMissionProgress(deps.player, deps.audio, deps.onToast);

    try {
      navigator.vibrate?.(isPerfect ? [25, 30, 35] : 25);
    } catch {
      // Ignore
    }

    const screen = deps.projectTipToScreen();
    const floatLabel = isPerfect
      ? `+${pts} SEMPURNA!${this.combo > 1 ? ` x${this.combo}` : ''}`
      : `+${pts}${this.combo > 1 ? ` x${this.combo}` : ''}`;
    deps.onFloatingScore?.(
      floatLabel,
      screen.x,
      screen.y,
      caught.id === 'pelangi' ? 'rainbow' : isPerfect ? 'perfect' : 'normal',
    );

    deps.audio.playCatch(this.combo, caught.id === 'pelangi');
    if (isNewSpecies) {
      deps.onToast(`📖 Spesies Baru! ${caught.name} masuk Buku Catatan`, 'rainbow');
    } else {
      deps.onToast(
        isPerfect
          ? `🌟 SEMPURNA! ${caught.name} (+${pts} • Getah utuh!)`
          : `🎯 ${caught.name} (+${pts}${this.combo > 1 ? ` • Kombo x${this.combo}` : ''})`,
        caught.id === 'pelangi' || isPerfect ? 'rainbow' : 'normal',
      );
    }
  }

  public simulateCatch(speciesId: SpeciesId, isPerfect: boolean, deps: CatchFeedbackDeps, yaw: number): void {
    const def = deps.world.dragonflies.getClosestDragonflyInfo(deps.player.position, yaw).species;
    if (def && def.id === speciesId) {
      this.handleCatchHit(def, isPerfect, deps);
      return;
    }
    this.score += isPerfect ? 200 : 100;
    this.combo = Math.max(1, this.combo + 1);
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    this.totalCaught++;
    this.speciesCaught[speciesId]++;
    this.recordSpeciesCatch(speciesId, isPerfect);
    if (this.score > this.saveData.highScore) {
      this.saveData.highScore = this.score;
      this.isNewRecord = true;
    }
    if (this.bestCombo > this.saveData.bestCombo) {
      this.saveData.bestCombo = this.bestCombo;
    }
    writeSave(this.saveData);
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
    return {
      merah: this.saveData.species.merah.count,
      biru: this.saveData.species.biru.count,
      hijau: this.saveData.species.hijau.count,
      kuning: this.saveData.species.kuning.count,
      ungu: this.saveData.species.ungu.count,
      pelangi: this.saveData.species.pelangi.count,
    };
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
