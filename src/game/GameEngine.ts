import * as THREE from 'three';
import { AudioManager } from './AudioManager';
import { CameraPhotoController } from './CameraPhotoController';
import type { AimTargetResult } from './DragonflyManager';
import { InputManager } from './InputManager';
import { Player } from './Player';
import { PostProcessingPipeline, QUALITY_PROFILES } from './PostProcessingPipeline';
import type { GameSettings, SaveDataV1 } from './SaveStore';
import { SessionController, type CatchFeedbackDeps, type CatchPopupPayload } from './SessionController';
import {
  DAY_DURATION_SECONDS,
  type CompassTarget,
  type GraphicsQuality,
  type HudSnapshot,
  type SpeciesId,
  type UpgradeId,
} from './types';
import { checkWebGLSupport, type WebGLCapability } from './WebGLPreflight';
import { WorldController } from './WorldController';

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onToast: (text: string, variant?: 'normal' | 'rainbow' | 'warn') => void;
  onDayEnd: (snapshot: HudSnapshot) => void;
  onToggleBook: () => void;
  onToggleShop?: () => void;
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
  onCatchPopup?: (payload: CatchPopupPayload) => void;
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
  private renderTick = 0;
  private perfWarmupSec = 0;
  private lowFpsStreak = 0;
  private highFpsStreak = 0;
  private adaptiveGrassTrimmed = false;
  private hudEmitAccum = 0;
  private lastAimResult: AimTargetResult = {
    status: 'none',
    species: null,
    distance: Infinity,
    instanceIndex: -1,
    position: null,
  };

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
    this.capabilities = capabilities ?? checkWebGLSupport();
    if (!this.capabilities.ok && !this.forceLowMode) {
      throw new Error(this.capabilities.reason ?? 'WebGL tidak tersedia di perangkat ini.');
    }
    const autoSoftwareLow = this.forceLowMode || Boolean(this.capabilities.isSoftware);
    this.quality = autoSoftwareLow ? 'low' : saved.quality;
    this.bloomEnabled = autoSoftwareLow ? false : saved.bloom;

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
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.08, 240);

    this.input = new InputManager(canvas);
    this.input.setSensitivity(saved.sensitivity);
    this.input.setInvertY(saved.invertY);
    this.input.onToggleBook = callbacks.onToggleBook;
    this.input.onToggleShop = callbacks.onToggleShop;
    this.input.onToggleDebug = callbacks.onToggleDebug;
    this.input.onTogglePause = callbacks.onTogglePause;
    this.input.onDeviceChange = callbacks.onDeviceChange;
    this.cameraCtrl.reduceShake = Boolean(saved.reduceShake);
    this.input.onTogglePortraitCam = () => {
      if (this.mode !== 'playing' || this.paused || this.session.dayEnded) return;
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
    this.player.applyModifiers(this.session.getPlayerModifiers());
    this.player.refillSapFull();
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
        forceDirectRender: this.forceLowMode || Boolean(this.capabilities.isSoftware),
        lockDprOne: this.forceLowMode,
      },
    );
    this.post.setBloomEnabled(this.bloomEnabled);

    this.canvas.addEventListener('webglcontextlost', this.handleContextLost);
    this.canvas.addEventListener('webglcontextrestored', this.handleContextRestored);
    window.addEventListener('resize', this.handleResize);

    if (!autoSoftwareLow) {
      this.world.loadMultiPhaseHDRIs(this.renderer, this.scene);
    }
    void this.world.loadProductionAssets(this.player, callbacks.onAssetProgress, () => {
      this.renderer.shadowMap.needsUpdate = true;
      this.emitHud();
    });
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
      onCatchPopup: this.callbacks.onCatchPopup,
      onCameraFeel: (trauma: number, fovKick: number) => {
        this.cameraCtrl.addTrauma(trauma);
        this.cameraCtrl.addFovKick(fovKick);
      },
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
        this.audio.setFocusMuffle(false);
        this.audio.silenceProximityBuzz(true);
        this.syncGameplayLookActive();
        this.emitHud();
        this.callbacks.onDayEnd(this.buildSnapshot(true));
      },
      simulateCatch: (speciesId: SpeciesId = 'merah', isPerfect = true, isGolden = false) => {
        this.session.simulateCatch(speciesId, isPerfect, this.getCatchDeps(), this.cameraCtrl.cameraYaw, isGolden);
        this.player.applyModifiers(this.session.getPlayerModifiers());
        this.emitHud();
      },
      triggerFever: () => {
        this.session.triggerFever(
          this.player,
          this.audio,
          this.callbacks.onToast,
          (t, f) => {
            this.cameraCtrl.addTrauma(t);
            this.cameraCtrl.addFovKick(f);
          },
        );
        this.player.applyModifiers(this.session.getPlayerModifiers());
        this.emitHud();
      },
      spawnGolden: () => {
        const ok = this.world.dragonflies.spawnGoldenBounty((n) =>
          this.callbacks.onToast(`✨ CAPUNG EMAS (${n}) muncul!`, 'rainbow'),
        );
        this.emitHud();
        return ok;
      },
      spawnPasarSnack: () => {
        const id = this.world.spawnPasarSnack(this.audio, this.callbacks.onToast);
        this.emitHud();
        return id;
      },
      addCoins: (amt: number) => {
        this.session.addCoins(amt);
        this.emitHud();
      },
      buyUpgrade: (id: UpgradeId) => this.buyUpgrade(id),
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
      getWalkBounds: () => ({ ...this.world.env.walkBounds }),
      getFarmStats: () => ({
        chickens: this.world.env.farmSystem.chickenCount,
        farmPerches: this.world.env.farmSystem.farmFlowerPerches.length,
        fenceBoxes: this.world.env.farmSystem.solidBoxes.length,
      }),
      getCameraAngles: () => ({
        yaw: this.cameraCtrl.cameraYaw,
        pitch: this.cameraCtrl.cameraPitch,
        targetYaw: this.cameraCtrl.targetYaw,
        targetPitch: this.cameraCtrl.targetPitch,
        lookDirY: -Math.sin(this.cameraCtrl.cameraPitch),
      }),
      applyLookDelta: (dyaw: number, dpitch: number) =>
        this.cameraCtrl.applyLookDelta(dyaw, dpitch),
      getAimAndLockState: () => ({
        aimStatus: this.lastAimResult.status,
        aimTargetName: this.lastAimResult.species?.name ?? null,
        aimDist: Number.isFinite(this.lastAimResult.distance)
          ? +this.lastAimResult.distance.toFixed(2)
          : -1,
        lockedTargetIndex: this.session.lockedTargetIndex,
        focusActive: this.session.focusActive,
        cameraYaw: +this.cameraCtrl.cameraYaw.toFixed(4),
        cameraPitch: +this.cameraCtrl.cameraPitch.toFixed(4),
        targetYaw: +this.cameraCtrl.targetYaw.toFixed(4),
        targetPitch: +this.cameraCtrl.targetPitch.toFixed(4),
      }),
      moveDragonfly: (index: number, x: number, y: number, z: number) =>
        this.world.dragonflies.moveDragonflyDebug(index, x, y, z),
      getFirstActiveDragonflyIndex: () =>
        this.world.dragonflies.getFirstActiveDragonflyIndex(),
      getBugAuditState: () => ({
        sapCharges: this.player.sapCharges,
        maxSapCharges: this.player.maxSapCharges,
        feverActive: this.session.feverActive,
        focusActive: this.session.focusActive,
        pendingFocusStrike: this.session.pendingFocusStrike,
        isSwinging: this.player.isSwinging(),
        portraitCam: this.cameraCtrl.portraitCam,
        paused: this.paused,
        dayEnded: this.session.dayEnded,
        nearTree: this.world.env.isNearTree(this.player.position.x, this.player.position.z),
        nearPasarKios: this.world.env.isNearPasarKios(this.player.position.x, this.player.position.z),
        firstBush: this.world.env.bushes[0] ? { ...this.world.env.bushes[0] } : null,
      }),
      getPerfState: () => ({
        fps: this.currentFps,
        quality: this.quality,
        dpr: +this.renderer.getPixelRatio().toFixed(2),
        dynamicResScale: this.post.getDynamicResolutionScale(),
        bypassPost: this.post.isRuntimeBypassingPost(),
        adaptiveGrassTrimmed: this.adaptiveGrassTrimmed,
        grassCount: this.world.grass.mesh.count,
        drawCalls: this.renderer.info.render.calls,
        triangles: this.renderer.info.render.triangles,
        shadowAutoUpdate: this.renderer.shadowMap.autoUpdate,
        dragonflyNoShadow: this.world.dragonflies.group.children.every((g) => {
          let anyShadow = false;
          g.traverse((o) => {
            if ((o as THREE.Mesh).isMesh && o.castShadow) anyShadow = true;
          });
          return !anyShadow;
        }),
      }),
      simulateFpsGovernorSample: (fps: number) => {
        this.stepAdaptive60FpsGovernor(fps, true);
      },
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
    if (partial.reduceShake !== undefined) this.cameraCtrl.reduceShake = partial.reduceShake;
    this.emitHud();
  }

  public buyUpgrade(id: UpgradeId): { ok: boolean; reason?: string; newLevel: number } {
    const res = this.session.buyUpgrade(id);
    if (res.ok) {
      this.audio.playCoinUpgrade();
      this.player.applyModifiers(this.session.getPlayerModifiers());
      this.emitHud();
    }
    return res;
  }

  public setQuality(q: GraphicsQuality): void {
    const targetQ = this.forceLowMode ? 'low' : q;
    this.quality = targetQ;
    this.session.updateSettings({ quality: targetQ });
    const profile = QUALITY_PROFILES[targetQ];
    this.world.applyQuality(profile, this.capabilities.supportsHalfFloat, this.forceLowMode);
    this.lowFpsStreak = 0;
    this.highFpsStreak = 0;
    this.adaptiveGrassTrimmed = false;
    this.post.setForceLowMode(
      this.forceLowMode || Boolean(this.capabilities.isSoftware) || targetQ === 'low',
      this.forceLowMode || targetQ === 'low',
    );
    this.post.rebuild(targetQ);
    this.post.setBloomEnabled(this.bloomEnabled);
    this.renderer.shadowMap.needsUpdate = true;
    this.emitHud();
  }

  private stepAdaptive60FpsGovernor(measuredFps: number, forceEvaluate = false): void {
    if (!forceEvaluate && (this.forceLowMode || this.capabilities.isSoftware)) return;
    if (!forceEvaluate && (this.paused || this.contextLost || this.perfWarmupSec < 2.0)) return;

    const curScale = this.post.getDynamicResolutionScale();
    if (measuredFps < 55) {
      this.lowFpsStreak++;
      this.highFpsStreak = 0;
      if (curScale > 0.68) {
        this.post.setDynamicResolutionScale(Math.max(0.68, curScale - 0.1));
      } else if (this.lowFpsStreak >= 2 && this.quality !== 'ultra') {
        if (!this.post.isRuntimeBypassingPost()) {
          this.post.setRuntimeBypassPost(true);
        }
        if (!this.adaptiveGrassTrimmed) {
          this.adaptiveGrassTrimmed = true;
          this.world.grass.setDensity(Math.round(QUALITY_PROFILES[this.quality].grassCount * 0.65));
        }
      }
    } else if (measuredFps >= 59) {
      this.lowFpsStreak = 0;
      this.highFpsStreak++;
      if (this.highFpsStreak >= 6 && curScale < 1.0 && !this.post.isRuntimeBypassingPost()) {
        this.post.setDynamicResolutionScale(Math.min(1.0, curScale + 0.05));
      }
    } else {
      this.lowFpsStreak = 0;
      this.highFpsStreak = 0;
    }
  }

  public cycleQuality(): GraphicsQuality {
    const next = QUALITY_ORDER[(QUALITY_ORDER.indexOf(this.quality) + 1) % QUALITY_ORDER.length];
    this.setQuality(next);
    return next;
  }

  private syncGameplayLookActive(): void {
    this.input.setGameplayLookActive(
      this.mode === 'playing' &&
        !this.paused &&
        !this.session.dayEnded &&
        !this.cameraCtrl.portraitCam,
    );
  }

  public start(): void {
    this.audio.init();
    this.mode = 'playing';
    this.paused = false;
    this.resetRoundState();
    this.syncGameplayLookActive();
    this.lastFrameTime = performance.now();
    this.emitHud();
    if (!this.rafId) this.rafId = requestAnimationFrame(this.loop);
  }

  public returnToMenu(): void {
    this.mode = 'menu';
    this.paused = false;
    this.session.focusActive = false;
    this.session.lockedTargetIndex = -1;
    this.session.lockBrokenThisHold = false;
    this.cameraCtrl.reset();
    this.audio.setFocusMuffle(false);
    this.audio.silenceProximityBuzz(true);
    this.syncGameplayLookActive();
    this.emitHud();
  }

  public restart(): void {
    this.mode = 'playing';
    this.paused = false;
    this.resetRoundState();
    this.syncGameplayLookActive();
    this.lastFrameTime = performance.now();
    this.emitHud();
    if (!this.rafId) this.rafId = requestAnimationFrame(this.loop);
  }

  private resetRoundState(): void {
    this.session.resetRound();
    this.cameraCtrl.reset();
    this.player.position.set(-1.2, this.world.env.getWalkableHeight(-1.2, -4.6), -4.6);
    this.player.resetFacing(Math.PI);
    this.player.resetLunge();
    this.player.applyModifiers(this.session.getPlayerModifiers());
    this.player.refillSapFull();
    this.player.setFocusMode(false);
    this.lastAimResult = {
      status: 'none',
      species: null,
      distance: Infinity,
      instanceIndex: -1,
      position: null,
    };
    this.world.resetRound();
    this.audio.resetDayAudio();
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) {
      this.audio.setFocusMuffle(false);
      this.audio.silenceProximityBuzz(true);
    }
    this.syncGameplayLookActive();
    if (!paused) this.lastFrameTime = performance.now();
  }

  public togglePortraitCamera(): boolean {
    const active = this.cameraCtrl.togglePortrait();
    this.syncGameplayLookActive();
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

    if (!this.paused && !this.contextLost) this.perfWarmupSec += dt;
    this.fpsAccum += Math.max(rawDt, 0.001);
    this.fpsFrames++;
    if (this.fpsAccum >= 0.45) {
      this.currentFps = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsAccum = 0;
      this.fpsFrames = 0;
      this.stepAdaptive60FpsGovernor(this.currentFps);
    }

    if (this.mode === 'menu') {
      this.elapsedTime += dt;
      this.world.stepMenuWorld(dt, this.elapsedTime, this.player, this.scene);
      this.post.updateDayGrade(0.22);
      this.cameraCtrl.updateMenuOrbit(this.elapsedTime, this.camera);
    } else if (!this.paused && !this.session.dayEnded) {
      // Unscaled trauma shake & FOV kick decay smoothly even during hit-stop!
      this.cameraCtrl.decayUnscaledFeel(dt);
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
    const nearPasarKios = this.world.env.isNearPasarKios(this.player.position.x, this.player.position.z);

    // Sync active upgrade + Pasar Buff + Fever modifiers onto player
    this.player.applyModifiers(this.session.getPlayerModifiers());

    // Auto-collect glowing Pasar Jajanan power-up when walking close, or press [E] at Gerobak Es Cendol!
    if (this.world.pendingPasarSnack) {
      const sp = this.world.env.pasarBackdrop.getSnackPickupPosition();
      const dSnack = Math.hypot(this.player.position.x - sp.x, this.player.position.z - sp.z);
      if (dSnack < 1.65 || (nearPasarKios && inputState.dipPressed)) {
        const snackId = this.world.consumePasarSnack();
        if (snackId) {
          this.session.activatePasarBuff(snackId, this.callbacks.onToast);
          this.audio.playPowerUpPickup();
          this.world.vfx.spawnCatchRing(sp, 0x38bdf8, true);
          this.cameraCtrl.addTrauma(0.28);
          this.cameraCtrl.addFovKick(4.0);
        }
      }
    } else if (nearPasarKios && inputState.dipPressed) {
      this.callbacks.onToggleShop?.();
    }

    // Active Movement Skill: Sergap Cepat (Lunge Dash!)
    if (inputState.lungePressed && !this.session.focusActive) {
      if (this.player.triggerLunge(this.cameraCtrl.cameraYaw, inputState.moveX, inputState.moveZ)) {
        this.audio.playLungeDash();
        this.world.vfx.spawnLungeDust(this.player.position);
        this.cameraCtrl.addTrauma(0.18);
        this.cameraCtrl.addFovKick(4.5);
      }
    }

    const maxReach = this.session.getAimReachMeters(this.player.sapCharges);
    const reticleRadiusPx = window.innerWidth <= 640 ? 44 : 54;

    let aimedTargetPos: THREE.Vector3 | null = null;
    if (this.session.lockedTargetIndex >= 0 && inputState.catchHeld) {
      // Sticky lock-on: NEVER breaks from mouse jitter; only breaks when dead or out of reach!
      const lockStatus = this.world.dragonflies.checkLockedTarget(
        this.session.lockedTargetIndex,
        this.player.position,
        maxReach,
      );
      if (!lockStatus.alive) {
        this.session.lockedTargetIndex = -1;
        this.session.focusActive = false;
        this.session.focusInSweetSpot = false;
        this.lastAimResult = this.world.dragonflies.evaluateReticleTarget(
          this.camera,
          this.player.position,
          maxReach,
          0.5,
          0.5,
          reticleRadiusPx,
          -1,
        );
      } else if (!lockStatus.inRange) {
        this.session.lockedTargetIndex = -1;
        this.session.lockBrokenThisHold = true;
        this.session.focusActive = false;
        this.session.focusInSweetSpot = false;
        this.audio.playLockBreak();
        this.callbacks.onToast('💨 Terlepas! Capung terbang terlalu jauh dari jangkauan lidi!', 'warn');
        this.lastAimResult = {
          status: 'none',
          species: null,
          distance: Infinity,
          instanceIndex: -1,
          position: null,
        };
      } else {
        this.session.focusActive = true;
        aimedTargetPos = lockStatus.position;
        this.lastAimResult = {
          status: 'locked',
          species: lockStatus.species,
          distance: lockStatus.distance,
          instanceIndex: this.session.lockedTargetIndex,
          position: lockStatus.position,
          isGolden: lockStatus.isGolden,
        };
      }
    } else {
      this.lastAimResult = this.world.dragonflies.evaluateReticleTarget(
        this.camera,
        this.player.position,
        maxReach,
        0.5,
        0.5,
        reticleRadiusPx,
        -1,
      );
    }

    this.session.handleFocusAndSwingInput(
      dt,
      inputState,
      this.player,
      nearTree,
      nearPasarKios,
      this.audio,
      this.callbacks.onToast,
      this.lastAimResult.instanceIndex,
      this.lastAimResult.status === 'locked',
    );
    this.player.setFocusMode(this.session.focusActive);
    this.audio.setFocusMuffle(this.session.focusActive);

    if (this.session.lockedTargetIndex >= 0 && this.lastAimResult.status === 'locked') {
      aimedTargetPos = this.lastAimResult.position;
    }

    const nearestInfo = this.world.dragonflies.getClosestDragonflyInfo(
      this.player.position,
      this.cameraCtrl.cameraYaw,
    );
    const prevX = this.player.position.x;
    const prevZ = this.player.position.z;

    this.player.update(
      dt,
      inputState,
      this.cameraCtrl.cameraYaw,
      this.cameraCtrl.cameraPitch,
      aimedTargetPos,
      () => {
      const tip = this.player.getStickTipWorldPosition();
      const catchReachBonus =
        (this.session.getUpgrades().lidi ?? 0) * 0.16 +
        (this.session.feverActive ? 0.28 : 0) +
        (this.session.activeBuff?.id === 'getah_super' ? 0.24 : 0);
      if (this.session.pendingFocusStrike) {
        const hit =
          this.session.lockedTargetIndexAtRelease >= 0
            ? this.world.dragonflies.catchTargetByIndex(
                this.session.lockedTargetIndexAtRelease,
                this.player.position,
                maxReach + 0.85,
              )
            : null;
        if (hit) {
          this.session.handleCatchHit(
            hit.species,
            {
              isPerfect: this.session.pendingPerfectCatch,
              isGolden: hit.isGolden,
              isAerial: hit.isAerial,
              hitWorldPos: hit.position,
            },
            this.getCatchDeps(),
          );
        } else {
          this.world.dragonflies.startleNearby(tip, 2.8, () => this.audio.playStartle());
          this.callbacks.onToast('Gagal dapat! Capung sudah di luar jangkauan lidi.', 'warn');
        }
      } else {
        const faceYaw = this.player.getFacingAngle();
        const facingFwd = new THREE.Vector3(Math.sin(faceYaw), 0, Math.cos(faceYaw));
        const hit = this.world.dragonflies.tryCatchAt(
          tip,
          this.player.getCatchRadius(catchReachBonus),
          facingFwd,
          this.player.position,
        );
        if (hit) {
          this.session.handleCatchHit(
            hit.species,
            {
              isPerfect: false,
              isGolden: hit.isGolden,
              isAerial: hit.isAerial,
              hitWorldPos: hit.position,
            },
            this.getCatchDeps(),
          );
        } else {
          this.world.dragonflies.startleNearby(tip, 2.6, () => this.audio.playStartle());
        }
      }
      this.session.pendingFocusStrike = false;
      this.session.lockedTargetIndexAtRelease = -1;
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
      this.session.feverActive,
      this.session.getUpgrades().toples ?? 0,
    );

    this.post.updateDayGrade(dayProgress);
    this.audio.updateAmbience(
      dt,
      dayProgress,
      nearestInfo.distance,
      nearestInfo.pan,
      this.session.feverActive,
    );
    this.cameraCtrl.updatePlayingCamera(
      dt,
      this.camera,
      this.player,
      this.world.env,
      this.post,
      this.session.focusActive,
      nearTree,
      aimedTargetPos,
      inputState.moveX,
      inputState.moveZ,
    );

    if (dayProgress >= 1 && !this.session.dayEnded) {
      this.session.markDayEnded();
      this.audio.setFocusMuffle(false);
      this.audio.silenceProximityBuzz(true);
      this.syncGameplayLookActive();
      this.emitHud();
      this.callbacks.onDayEnd(this.buildSnapshot(true));
    }
  }

  private renderFrame(dt: number): void {
    this.renderTick++;
    if (QUALITY_PROFILES[this.quality].shadows) {
      const stride = this.quality === 'ultra' ? 1 : this.mode === 'menu' ? 4 : 2;
      if (this.renderTick % stride === 0) {
        this.renderer.shadowMap.needsUpdate = true;
      }
    }
    this.world.env.water.renderReflection(this.renderer, this.scene, this.camera);
    this.post.render(dt);
    this.lastSceneCalls = this.renderer.info.render.calls;
    this.lastSceneTris = this.renderer.info.render.triangles;
  }

  private computeCompassTarget(): CompassTarget | null {
    const golden = this.world.dragonflies.getGoldenBountyPosition();
    let targetPos: THREE.Vector3 | null = null;
    let label = '';
    let icon = '✨';
    let kind: 'golden' | 'snack' = 'golden';

    if (golden) {
      targetPos = golden.pos;
      label = `Capung Emas (${golden.name})`;
      icon = '✨';
      kind = 'golden';
    } else if (this.world.pendingPasarSnack) {
      targetPos = this.world.env.pasarBackdrop.getSnackPickupPosition();
      label = 'Jajanan Pasar 90-an';
      icon = '🍧';
      kind = 'snack';
    }
    if (!targetPos) return null;

    const dx = targetPos.x - this.player.position.x;
    const dz = targetPos.z - this.player.position.z;
    const dist = Math.hypot(dx, dz);
    const fwdX = -Math.sin(this.cameraCtrl.cameraYaw);
    const fwdZ = -Math.cos(this.cameraCtrl.cameraYaw);
    const rightX = Math.cos(this.cameraCtrl.cameraYaw);
    const rightZ = -Math.sin(this.cameraCtrl.cameraYaw);
    const forwardDot = dx * fwdX + dz * fwdZ;
    const rightDot = dx * rightX + dz * rightZ;
    const angleDeg = THREE.MathUtils.radToDeg(Math.atan2(rightDot, forwardDot));
    return { label, icon, distance: Math.round(dist), angleDeg, kind };
  }

  private buildSnapshot(includeSpeciesHistory = false): HudSnapshot {
    const { clockText, phaseLabel, dayProgress } = this.session.getClockAndPhase();
    const nearTree = this.world.env.isNearTree(this.player.position.x, this.player.position.z);
    const nearPasarKios = this.world.env.isNearPasarKios(this.player.position.x, this.player.position.z);
    const isTouch = document.body.classList.contains('is-touch');
    let promptText: string | null = null;
    if (nearTree) {
      promptText = isTouch ? '🍯 Tap Oles untuk ambil Getah' : '[E] Oles Getah di Pohon Nangka';
    } else if (nearPasarKios && this.world.pendingPasarSnack) {
      promptText = isTouch
        ? '🍧 Tap Oles untuk ambil Jajanan Pasar!'
        : '[E] Ambil Jajanan Pasar 90-an (Buff Gratis!)';
    } else if (nearPasarKios) {
      promptText = isTouch
        ? '🏮 Gerobak Pasar 90-an (Buka Kios di Jeda)'
        : '[E] / [K] Buka Kios Jajanan & Upgrade Alat 90-an';
    } else if (this.player.sapCharges === 0) {
      promptText = isTouch
        ? '🍯 Getah habis! Oles di Pohon Nangka'
        : 'Getah habis! [E] Oles Getah di Pohon Nangka';
    } else if (this.session.focusActive) {
      promptText = null;
    }

    return {
      score: this.session.score,
      highScore: this.session.saveData.highScore,
      coins: this.session.saveData.coins,
      roundCoins: this.session.roundCoins,
      combo: this.session.combo,
      comboProgress: this.session.getComboProgress(),
      bestCombo: this.session.bestCombo,
      feverMeter: this.session.feverMeter,
      feverActive: this.session.feverActive,
      feverProgress: this.session.getFeverProgress(),
      lungeCooldownRatio: this.player.getLungeCooldownRatio(),
      totalCaught: this.session.totalCaught,
      perfectCatches: this.session.perfectCatches,
      speciesCaught: includeSpeciesHistory
        ? { ...this.session.speciesCaught }
        : this.session.speciesCaught,
      allTimeSpeciesCaught: includeSpeciesHistory
        ? this.session.getAllTimeSpeciesCaught()
        : this.session.speciesCaught,
      sapCharges: this.player.sapCharges,
      maxSapCharges: this.player.maxSapCharges,
      stance: this.player.stance,
      noiseLevel: THREE.MathUtils.clamp(this.player.getNoiseFactor() / 1.35, 0.12, 1.0),
      nearTree,
      nearPasarKios,
      pasarSnackReady: Boolean(this.world.pendingPasarSnack),
      activeBuff: this.session.activeBuff ? { ...this.session.activeBuff } : null,
      worldEvent: this.world.worldEvent,
      compassTarget: this.computeCompassTarget(),
      rankTitle: this.session.getRankTitle(),
      dayProgress,
      clockText,
      phaseLabel,
      promptText,
      questText: this.session.getCurrentMissionText(),
      missionIndex: this.session.missionIndex,
      focusActive: this.session.focusActive,
      focusProgress: this.session.getFocusProgress(),
      focusInSweetSpot: this.session.focusInSweetSpot,
      aimTargetStatus: this.lastAimResult.status,
      aimTargetName: this.lastAimResult.isGolden
        ? `✨ ${this.lastAimResult.species?.name ?? 'Capung'} EMAS`
        : (this.lastAimResult.species?.name ?? null),
      aimTargetDistance: Number.isFinite(this.lastAimResult.distance)
        ? this.lastAimResult.distance
        : Infinity,
      isTargetLockedHold: this.session.lockedTargetIndex >= 0,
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

  public getHudSnapshot(): HudSnapshot {
    return this.buildSnapshot(true);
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
