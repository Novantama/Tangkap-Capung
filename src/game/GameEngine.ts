import * as THREE from 'three';
import { AudioManager } from './AudioManager';
import { CameraPhotoController } from './CameraPhotoController';
import { InputManager } from './InputManager';
import { Player } from './Player';
import { PostProcessingPipeline, QUALITY_PROFILES } from './PostProcessingPipeline';
import type { GameSettings, SaveDataV1 } from './SaveStore';
import { SessionController, type CatchFeedbackDeps } from './SessionController';
import {
  DAY_DURATION_SECONDS,
  MAX_SAP_CHARGES,
  type GraphicsQuality,
  type HudSnapshot,
  type SpeciesId,
} from './types';
import { checkWebGLSupport, type WebGLCapability } from './WebGLPreflight';
import { WorldController } from './WorldController';

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onToast: (text: string, variant?: 'normal' | 'rainbow' | 'warn') => void;
  onDayEnd: (snapshot: HudSnapshot) => void;
  onToggleBook: () => void;
  onToggleDebug: () => void;
  onTogglePause: () => void;
  onTogglePortrait?: (active: boolean) => void;
  onAssetProgress?: (pct: number, label: string, done: boolean) => void;
  onFloatingScore?: (
    text: string,
    screenX: number,
    screenY: number,
    variant: 'normal' | 'perfect' | 'rainbow',
  ) => void;
  onDeviceChange?: (device: 'keyboard' | 'touch' | 'gamepad') => void;
  onContextLost?: () => void;
  onContextRestored?: () => void;
}

export interface EngineBootOptions {
  forceLowMode?: boolean;
}

const QUALITY_ORDER: GraphicsQuality[] = ['ultra', 'high', 'medium', 'low'];

/**
 * Thin loop orchestrator coordinating WorldController, SessionController,
 * CameraPhotoController, Player, InputManager, AudioManager, and PostProcessingPipeline.
 */
export class GameEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly post: PostProcessingPipeline;

  private readonly input: InputManager;
  private readonly audio: AudioManager;
  private readonly player: Player;
  private readonly world: WorldController;
  private readonly session: SessionController;
  private readonly cameraCtrl: CameraPhotoController;
  private readonly callbacks: EngineCallbacks;
  private readonly capabilities: WebGLCapability;
  private readonly forceLowMode: boolean;

  private quality: GraphicsQuality;
  private bloomEnabled: boolean;
  private contextLost = false;
  private mode: 'menu' | 'playing' = 'menu';
  private paused = false;

  private rafId = 0;
  private lastFrameTime = 0;
  private elapsedTime = 0;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private currentFps = 60;
  private lastSceneCalls = 0;
  private lastSceneTris = 0;
  private statsAccum = 1.0;
  private hudEmitAccum = 0;

  constructor(
    canvas: HTMLCanvasElement,
    callbacks: EngineCallbacks,
    capabilities?: WebGLCapability,
    bootOptions: EngineBootOptions = {},
  ) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    this.forceLowMode = Boolean(bootOptions.forceLowMode);
    this.session = new SessionController();
    this.cameraCtrl = new CameraPhotoController();

    const saved = this.session.getSettings();
    this.quality = this.forceLowMode ? 'low' : saved.quality;
    this.bloomEnabled = this.forceLowMode ? false : saved.bloom;

    this.capabilities = capabilities ?? checkWebGLSupport();
    if (!this.capabilities.ok && !this.forceLowMode) {
      throw new Error(this.capabilities.reason ?? 'WebGL tidak tersedia di perangkat ini.');
    }

    this.renderer = this.createSafeRenderer(canvas);
    const profile = QUALITY_PROFILES[this.quality];
    const isMobile = window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth < 820;
    const dpr = this.forceLowMode
      ? 1
      : Math.min(window.devicePixelRatio || 1, profile.dprCap, isMobile ? 1.5 : 2.0);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.08, 190);

    this.input = new InputManager(canvas);
    this.input.setSensitivity(saved.sensitivity);
    this.input.setInvertY(saved.invertY);
    this.input.onToggleBook = callbacks.onToggleBook;
    this.input.onToggleDebug = callbacks.onToggleDebug;
    this.input.onTogglePause = callbacks.onTogglePause;
    this.input.onDeviceChange = callbacks.onDeviceChange;
    this.input.onTogglePortraitCam = () => {
      if (this.mode !== 'playing') return;
      this.callbacks.onTogglePortrait?.(this.togglePortraitCamera());
    };

    this.audio = new AudioManager();
    this.audio.setMuted(saved.muted);
    this.audio.setBgmVolume(saved.bgmVolume);
    this.audio.setSfxVolume(saved.sfxVolume);

    this.world = new WorldController(
      this.renderer,
      this.scene,
      profile,
      this.capabilities.supportsHalfFloat,
      this.forceLowMode,
    );

    this.player = new Player();
    this.player.position.set(0, this.world.env.getWalkableHeight(0, 2.2), 2.2);
    this.scene.add(this.player.group);

    this.post = new PostProcessingPipeline(
      this.renderer,
      this.scene,
      this.camera,
      this.world.sky.sunMesh,
      this.quality,
      {
        supportsHalfFloat: this.capabilities.supportsHalfFloat,
        forceDirectRender: this.forceLowMode,
        lockDprOne: this.forceLowMode,
      },
    );
    this.post.setBloomEnabled(this.bloomEnabled);

    this.canvas.addEventListener('webglcontextlost', this.handleContextLost);
    this.canvas.addEventListener('webglcontextrestored', this.handleContextRestored);
    window.addEventListener('resize', this.handleResize);

    this.world.loadMultiPhaseHDRIs(this.renderer, this.scene);
    void this.world.loadProductionAssets(this.player, callbacks.onAssetProgress, () => this.emitHud());
    this.exposeDebugHandle();

    this.world.updateLighting(0, this.player.position, this.scene);
    this.camera.position.copy(this.cameraCtrl.camPos);
    this.camera.lookAt(this.cameraCtrl.camLookAt);
    try {
      this.renderFrame(0.016);
    } catch (err) {
      console.warn('[GameEngine] Initial frame render skipped:', err);
    }

    this.lastFrameTime = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  private createSafeRenderer(canvas: HTMLCanvasElement): THREE.WebGLRenderer {
    try {
      return new THREE.WebGLRenderer({
        canvas,
        antialias: !this.capabilities.isSoftware && !this.forceLowMode,
        powerPreference: this.forceLowMode ? 'low-power' : 'high-performance',
        stencil: false,
        failIfMajorPerformanceCaveat: false,
      });
    } catch {
      return new THREE.WebGLRenderer({
        canvas,
        antialias: false,
        stencil: false,
        failIfMajorPerformanceCaveat: false,
      });
    }
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
    this.paused = true;
    this.callbacks.onContextLost?.();
  };

  private handleContextRestored = (): void => {
    this.contextLost = false;
    this.post.rebuild(this.quality);
    this.post.setBloomEnabled(this.bloomEnabled);
    this.lastFrameTime = performance.now();
    this.callbacks.onContextRestored?.();
  };

  private handleResize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.post.resize(w, h);
  };

  private getCatchDeps(): CatchFeedbackDeps {
    return {
      player: this.player,
      world: this.world,
      audio: this.audio,
      projectTipToScreen: () =>
        this.cameraCtrl.projectToScreen(this.player.getStickTipWorldPosition(), this.camera),
      onToast: this.callbacks.onToast,
      onFloatingScore: this.callbacks.onFloatingScore,
    };
  }

  private exposeDebugHandle(): void {
    const win = window as unknown as Record<string, unknown>;
    win.__GAME_DEBUG__ = {
      getBounds: () => {
        const out: Record<string, unknown> = {};
        const fmt = (b: THREE.Box3) => {
          const s = new THREE.Vector3();
          b.getSize(s);
          return {
            w: +s.x.toFixed(3),
            h: +s.y.toFixed(3),
            d: +s.z.toFixed(3),
            minY: +b.min.y.toFixed(3),
            maxY: +b.max.y.toFixed(3),
          };
        };
        out.child = fmt(this.player.getCharacterBounds());
        out.playerPos = {
          x: +this.player.position.x.toFixed(2),
          y: +this.player.position.y.toFixed(2),
          z: +this.player.position.z.toFixed(2),
        };
        for (const [k, obj] of Object.entries(this.world.env.debugRefs)) {
          out[k] = fmt(new THREE.Box3().setFromObject(obj));
        }
        out.loadedModels = this.world.loadedModelsCount;
        out.quality = this.quality;
        out.mode = this.mode;
        return out;
      },
      setCamera: (px: number, py: number, pz: number, lx: number, ly: number, lz: number) => {
        this.cameraCtrl.setCustomOverride(px, py, pz, lx, ly, lz, this.camera);
        this.renderFrame(0.016);
      },
      clearCamera: () => this.cameraCtrl.clearCustomOverride(),
      setPortrait: (on: boolean) => this.cameraCtrl.setPortrait(on),
      setQuality: (q: GraphicsQuality) => this.setQuality(q),
      triggerMagribEnd: () => {
        this.session.triggerMagribEnd();
        this.emitHud();
        this.callbacks.onDayEnd(this.buildSnapshot());
      },
      simulateCatch: (speciesId: SpeciesId = 'merah', isPerfect = true) => {
        this.session.simulateCatch(speciesId, isPerfect, this.getCatchDeps(), this.cameraCtrl.cameraYaw);
        this.emitHud();
      },
      setDayProgress: (p: number) => {
        this.session.dayTimer = THREE.MathUtils.clamp(p, 0, 0.995) * DAY_DURATION_SECONDS;
        this.emitHud();
      },
      tryMovePlayer: (x: number, z: number) => {
        const px = this.player.position.x;
        const pz = this.player.position.z;
        this.player.position.set(x, this.player.position.y, z);
        this.world.constrainPlayer(this.player, px, pz);
        this.renderFrame(0.016);
        return {
          x: +this.player.position.x.toFixed(3),
          y: +this.player.position.y.toFixed(3),
          z: +this.player.position.z.toFixed(3),
        };
      },
      getAuditMetrics: () => ({
        fps: this.currentFps,
        drawCalls: this.lastSceneCalls,
        triangles: this.lastSceneTris,
        solidBoxes: this.world.env.solidBoxes.length,
        propColliders: this.world.env.propColliders.length,
      }),
    };
  }

  public getSaveData(): SaveDataV1 {
    return this.session.getSaveData();
  }

  public getSettings(): GameSettings {
    return this.session.getSettings();
  }

  public updateSettings(partial: Partial<GameSettings>): void {
    this.session.updateSettings(partial);
    if (partial.quality !== undefined) this.setQuality(partial.quality);
    if (partial.bloom !== undefined) {
      this.bloomEnabled = partial.bloom;
      this.post.setBloomEnabled(partial.bloom);
    }
    if (partial.bgmVolume !== undefined) this.audio.setBgmVolume(partial.bgmVolume);
    if (partial.sfxVolume !== undefined) this.audio.setSfxVolume(partial.sfxVolume);
    if (partial.muted !== undefined) this.audio.setMuted(partial.muted);
    if (partial.sensitivity !== undefined) this.input.setSensitivity(partial.sensitivity);
    if (partial.invertY !== undefined) this.input.setInvertY(partial.invertY);
    this.emitHud();
  }

  public setQuality(q: GraphicsQuality): void {
    const targetQ = this.forceLowMode ? 'low' : q;
    this.quality = targetQ;
    this.session.updateSettings({ quality: targetQ });
    const profile = QUALITY_PROFILES[targetQ];
    this.world.applyQuality(profile, this.capabilities.supportsHalfFloat, this.forceLowMode);
    this.post.setForceLowMode(this.forceLowMode || targetQ === 'low');
    this.post.rebuild(targetQ);
    this.post.setBloomEnabled(this.bloomEnabled);
    this.emitHud();
  }

  public cycleQuality(): GraphicsQuality {
    const next = QUALITY_ORDER[(QUALITY_ORDER.indexOf(this.quality) + 1) % QUALITY_ORDER.length];
    this.setQuality(next);
    return next;
  }

  public start(): void {
    this.audio.init();
    this.mode = 'playing';
    this.paused = false;
    this.resetRoundState();
    this.lastFrameTime = performance.now();
    this.emitHud();
    if (!this.rafId) this.rafId = requestAnimationFrame(this.loop);
  }

  public returnToMenu(): void {
    this.mode = 'menu';
    this.paused = false;
    this.session.focusActive = false;
    this.cameraCtrl.reset();
    this.audio.setFocusMuffle(false);
    this.emitHud();
  }

  public restart(): void {
    this.mode = 'playing';
    this.paused = false;
    this.resetRoundState();
    this.lastFrameTime = performance.now();
    this.emitHud();
    if (!this.rafId) this.rafId = requestAnimationFrame(this.loop);
  }

  private resetRoundState(): void {
    this.session.resetRound();
    this.cameraCtrl.reset();
    this.player.position.set(-1.2, this.world.env.getWalkableHeight(-1.2, -4.6), -4.6);
    this.player.sapCharges = MAX_SAP_CHARGES;
    this.player.setFocusMode(false);
    this.world.resetRound();
    this.audio.resetDayAudio();
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) this.audio.setFocusMuffle(false);
    if (!paused) this.lastFrameTime = performance.now();
  }

  public togglePortraitCamera(): boolean {
    const active = this.cameraCtrl.togglePortrait();
    this.emitHud();
    return active;
  }

  public captureAnalogPhoto(): string | null {
    return this.cameraCtrl.captureAnalogPhoto(this.renderer, this.audio, () => this.renderFrame(0));
  }

  public toggleBloom(): boolean {
    this.bloomEnabled = !this.bloomEnabled;
    this.session.updateSettings({ bloom: this.bloomEnabled });
    this.post.setBloomEnabled(this.bloomEnabled);
    return this.bloomEnabled;
  }

  public toggleMute(): boolean {
    const next = !this.audio.isMuted();
    this.audio.setMuted(next);
    this.session.updateSettings({ muted: next });
    return next;
  }

  private loop = (now: number): void => {
    this.rafId = requestAnimationFrame(this.loop);
    if (this.contextLost) return;

    const rawDt = (now - this.lastFrameTime) / 1000;
    this.lastFrameTime = now;
    const dt = Math.min(Math.max(rawDt, 0), 0.05);

    this.fpsAccum += Math.max(rawDt, 0.001);
    this.fpsFrames++;
    if (this.fpsAccum >= 0.45) {
      this.currentFps = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    if (this.mode === 'menu') {
      this.elapsedTime += dt;
      this.world.stepMenuWorld(dt, this.elapsedTime, this.player, this.scene);
      this.post.updateDayGrade(0.22);
      this.cameraCtrl.updateMenuOrbit(this.elapsedTime, this.camera);
    } else if (!this.paused && !this.session.dayEnded) {
      if (this.session.hitStopTimer > 0) {
        this.session.hitStopTimer -= dt;
        this.stepSimulation(dt * 0.22);
      } else {
        this.stepSimulation(dt);
      }
    }

    this.renderFrame(dt);

    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.06) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  };

  private stepSimulation(dt: number): void {
    this.elapsedTime += dt;
    const dayProgress = this.session.stepTimers(dt);
    const inputState = this.input.sample();
    this.cameraCtrl.applyLookDelta(inputState.cameraYawDelta, inputState.cameraPitchDelta);

    const nearTree = this.world.env.isNearTree(this.player.position.x, this.player.position.z);
    this.session.handleFocusAndSwingInput(
      dt,
      inputState,
      this.player,
      nearTree,
      this.audio,
      this.callbacks.onToast,
    );
    this.player.setFocusMode(this.session.focusActive);
    this.audio.setFocusMuffle(this.session.focusActive);

    const nearestInfo = this.world.dragonflies.getClosestDragonflyInfo(
      this.player.position,
      this.cameraCtrl.cameraYaw,
    );
    const lookTarget = nearestInfo.distance < 8.5 ? nearestInfo.position : null;
    const prevX = this.player.position.x;
    const prevZ = this.player.position.z;

    this.player.update(dt, inputState, this.cameraCtrl.cameraYaw, lookTarget, () => {
      const tip = this.player.getStickTipWorldPosition();
      const sapFreshBonus = this.player.sapCharges >= 4 ? 0.12 : 0;
      const radiusBonus = (this.session.pendingPerfectCatch ? 0.65 : 0.0) + sapFreshBonus;
      const caught = this.world.dragonflies.tryCatchAt(tip, this.player.getCatchRadius() + radiusBonus);
      if (caught) {
        this.session.handleCatchHit(caught, this.session.pendingPerfectCatch, this.getCatchDeps());
      } else if (this.session.pendingPerfectCatch) {
        const fallbackCaught = this.world.dragonflies.tryCatchAt(
          this.player.position.clone().add(new THREE.Vector3(0, 0.9, 0)),
          2.5,
        );
        if (fallbackCaught) {
          this.session.handleCatchHit(fallbackCaught, true, this.getCatchDeps());
        } else {
          this.world.dragonflies.startleNearby(tip, 3.4, () => this.audio.playStartle());
        }
      } else {
        this.world.dragonflies.startleNearby(tip, 3.0, () => this.audio.playStartle());
      }
      this.session.pendingPerfectCatch = false;
    });

    this.world.constrainPlayer(this.player, prevX, prevZ);
    this.world.stepPlayingWorld(
      dt,
      this.elapsedTime,
      dayProgress,
      this.player,
      this.session.combo,
      this.session.focusActive,
      this.scene,
      this.audio,
      { onToast: this.callbacks.onToast },
    );

    this.post.updateDayGrade(dayProgress);
    this.audio.updateAmbience(dt, dayProgress, nearestInfo.distance, nearestInfo.pan);
    this.cameraCtrl.updatePlayingCamera(
      dt,
      this.camera,
      this.player,
      this.world.env,
      this.post,
      this.session.focusActive,
      nearTree,
    );

    if (dayProgress >= 1 && !this.session.dayEnded) {
      this.session.markDayEnded();
      this.audio.setFocusMuffle(false);
      this.emitHud();
      this.callbacks.onDayEnd(this.buildSnapshot());
    }
  }

  private renderFrame(dt: number): void {
    this.world.env.water.renderReflection(this.renderer, this.scene, this.camera);
    this.post.render(dt);
    this.statsAccum += dt;
    if (this.statsAccum >= 1.0) {
      this.statsAccum = 0;
      let calls = 0;
      let tris = 0;
      this.scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh && obj.visible) {
          calls++;
          const mesh = obj as THREE.Mesh;
          const idxCount = mesh.geometry.index
            ? mesh.geometry.index.count
            : (mesh.geometry.attributes.position?.count ?? 0);
          const mult = (mesh as THREE.InstancedMesh).isInstancedMesh
            ? (mesh as THREE.InstancedMesh).count
            : 1;
          tris += Math.round((idxCount / 3) * mult);
        }
      });
      this.lastSceneCalls = calls;
      this.lastSceneTris = tris;
    }
  }

  private buildSnapshot(): HudSnapshot {
    const { clockText, phaseLabel, dayProgress } = this.session.getClockAndPhase();
    const nearTree = this.world.env.isNearTree(this.player.position.x, this.player.position.z);
    const isTouch = document.body.classList.contains('is-touch');
    let promptText: string | null = null;
    if (nearTree) {
      promptText = isTouch ? '🍯 Tap Oles untuk ambil Getah' : '[E] Oles Getah di Pohon Nangka';
    } else if (this.player.sapCharges === 0) {
      promptText = isTouch
        ? '🍯 Getah habis! Oles di Pohon Nangka'
        : 'Getah habis! [E] Oles Getah di Pohon Nangka';
    } else if (this.session.focusActive) {
      promptText = this.session.focusInSweetSpot
        ? '✨ LEPAS SEKARANG! (Tangkapan Sempurna 2x!)'
        : 'Tahan napas... tunggu cincin emas!';
    }

    return {
      score: this.session.score,
      highScore: this.session.saveData.highScore,
      combo: this.session.combo,
      bestCombo: this.session.bestCombo,
      totalCaught: this.session.totalCaught,
      perfectCatches: this.session.perfectCatches,
      speciesCaught: { ...this.session.speciesCaught },
      allTimeSpeciesCaught: this.session.getAllTimeSpeciesCaught(),
      sapCharges: this.player.sapCharges,
      maxSapCharges: MAX_SAP_CHARGES,
      stance: this.player.stance,
      noiseLevel: THREE.MathUtils.clamp(this.player.getNoiseFactor() / 1.35, 0.12, 1.0),
      nearTree,
      dayProgress,
      clockText,
      phaseLabel,
      promptText,
      questText: this.session.getCurrentMissionText(),
      missionIndex: this.session.missionIndex,
      focusActive: this.session.focusActive,
      focusProgress: this.session.getFocusProgress(),
      focusInSweetSpot: this.session.focusInSweetSpot,
      windActive: this.world.windActive,
      portraitCam: this.cameraCtrl.portraitCam,
      quality: this.quality,
      activeDragonflies: this.world.dragonflies.getActiveCount(),
      loadedModels: this.world.loadedModelsCount,
      fps: this.currentFps,
      drawCalls: this.lastSceneCalls,
      triangles: this.lastSceneTris,
      dpr: this.renderer.getPixelRatio(),
      isNewRecord: this.session.isNewRecord,
    };
  }

  public getDiscoveredCount(): number {
    return this.session.getDiscoveredCount();
  }

  private emitHud(): void {
    this.callbacks.onHudUpdate(this.buildSnapshot());
  }

  public dispose(): void {
    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);
    window.removeEventListener('resize', this.handleResize);
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.world.dispose();
    this.post.dispose();
    this.renderer.dispose();
  }
}
