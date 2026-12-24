import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { AssetLoader } from './AssetLoader';
import { AudioManager } from './AudioManager';
import { DragonflyManager } from './DragonflyManager';
import { Environment } from './Environment';
import { GrassSystem } from './GrassSystem';
import { InputManager } from './InputManager';
import { Player } from './Player';
import { PostProcessingPipeline, QUALITY_PROFILES } from './PostProcessingPipeline';
import {
  getDiscoveredCount,
  loadSave,
  writeSave,
  type GameSettings,
  type SaveDataV1,
} from './SaveStore';
import { downloadAnalogPhoto } from './ShareCard';
import { SkyDome } from './SkyDome';
import {
  DAY_DURATION_SECONDS,
  MAX_SAP_CHARGES,
  POND_CENTER,
  POND_RADIUS,
  TREE_POS,
  TREE_TRUNK_RADIUS,
  WORLD_RADIUS,
  type GraphicsQuality,
  type HudSnapshot,
  type SpeciesDefinition,
  type SpeciesId,
} from './types';
import { VfxSystem } from './VfxSystem';
import { assetUrl, checkWebGLSupport, type WebGLCapability } from './WebGLPreflight';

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

const QUALITY_ORDER: GraphicsQuality[] = ['ultra', 'high', 'medium', 'low'];

export class GameEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly fog: THREE.Fog;
  private readonly post: PostProcessingPipeline;

  private readonly input: InputManager;
  private readonly audio: AudioManager;
  private readonly assetLoader: AssetLoader;
  private readonly sky: SkyDome;
  private readonly env: Environment;
  private readonly grass: GrassSystem;
  private readonly player: Player;
  private readonly dragonflies: DragonflyManager;
  private readonly vfx: VfxSystem;
  private readonly callbacks: EngineCallbacks;
  private readonly capabilities: WebGLCapability;

  private saveData: SaveDataV1;
  private quality: GraphicsQuality = 'high';
  private loadedModelsCount = 0;
  private contextLost = false;

  private hdriPhase = -1;
  private hdriTextures: Partial<Record<'golden' | 'sunset' | 'magrib', THREE.Texture>> = {};

  private mode: 'menu' | 'playing' = 'menu';
  private paused = false;
  private dayEnded = false;
  private isNewRecord = false;
  private bloomEnabled = true;
  private portraitCam = false;
  private rafId = 0;
  private lastFrameTime = 0;
  private elapsedTime = 0;
  private dayTimer = 0;
  private lastRippleTime = 0;
  private hitStopTimer = 0;

  // Hold-to-Stalk Focus Catch state
  private holdDuration = 0;
  private focusActive = false;
  private focusCycleTime = 0;
  private focusInSweetSpot = false;
  private pendingPerfectCatch = false;

  // Wind Gust Event ("Hembusan Angin Sore")
  private windTimer = 18;
  private windActive = false;

  // Camera state
  private cameraYaw = 0;
  private cameraPitch = 0;
  private customCamOverride: { pos: THREE.Vector3; look: THREE.Vector3 } | null = null;
  private readonly camPos = new THREE.Vector3(0, 4.0, 11.4);
  private readonly camLookAt = new THREE.Vector3(0, 1.0, 5.5);
  private readonly desiredCamPos = new THREE.Vector3();
  private readonly desiredLookAt = new THREE.Vector3();
  private readonly sunPos = new THREE.Vector3(24, 22, -46);
  private readonly menuPlayerFar = new THREE.Vector3(999, 0, 999);
  private readonly projVec = new THREE.Vector3();

  // Scoring, 5-stage 90s missions & persistent collection
  private score = 0;
  private combo = 0;
  private comboTimer = 0;
  private bestCombo = 0;
  private totalCaught = 0;
  private perfectCatches = 0;
  private missionIndex = 0;
  private caughtBlueFromPier = false;
  private speciesCaught: Record<SpeciesId, number> = {
    merah: 0, biru: 0, hijau: 0, kuning: 0, ungu: 0, pelangi: 0,
  };

  private fpsAccum = 0;
  private fpsFrames = 0;
  private currentFps = 60;
  private lastSceneCalls = 0;
  private lastSceneTris = 0;
  private statsAccum = 1.0;
  private hudEmitAccum = 0;

  private readonly colSkyAfternoon = new THREE.Color(0x88c9e8);
  private readonly colSkySunset = new THREE.Color(0xf5924d);
  private readonly colSkyMagrib = new THREE.Color(0x3b2459);

  private readonly colSunAfternoon = new THREE.Color(0xffe1a8);
  private readonly colSunSunset = new THREE.Color(0xff8442);
  private readonly colSunMagrib = new THREE.Color(0x9b6bcc);

  private readonly curSky = new THREE.Color();
  private readonly curSun = new THREE.Color();

  constructor(
    canvas: HTMLCanvasElement,
    callbacks: EngineCallbacks,
    capabilities?: WebGLCapability,
  ) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    this.saveData = loadSave();
    this.quality = this.saveData.settings.quality;
    this.bloomEnabled = this.saveData.settings.bloom;

    this.capabilities = capabilities ?? checkWebGLSupport();
    if (!this.capabilities.ok) {
      throw new Error(this.capabilities.reason ?? 'WebGL tidak tersedia di perangkat ini.');
    }

    this.renderer = this.createSafeRenderer(canvas);
    const profile = QUALITY_PROFILES[this.quality];
    const isMobile = window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth < 820;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, profile.dprCap, isMobile ? 1.5 : 2.0));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.fog = new THREE.Fog(0xf2be82, 28, 86);
    this.scene.fog = this.fog;

    this.camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.08, 190);

    this.sunLight = new THREE.DirectionalLight(0xffe1a8, 2.05);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(profile.shadowSize, profile.shadowSize);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 65;
    const d = 16;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.00035;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.hemiLight = new THREE.HemisphereLight(0xffe9c7, 0x3b532c, 1.05);
    this.scene.add(this.hemiLight);

    this.input = new InputManager(canvas);
    this.input.setSensitivity(this.saveData.settings.sensitivity);
    this.input.setInvertY(this.saveData.settings.invertY);
    this.input.onToggleBook = callbacks.onToggleBook;
    this.input.onToggleDebug = callbacks.onToggleDebug;
    this.input.onTogglePause = callbacks.onTogglePause;
    this.input.onDeviceChange = callbacks.onDeviceChange;
    this.input.onTogglePortraitCam = () => {
      if (this.mode !== 'playing') return;
      const active = this.togglePortraitCamera();
      this.callbacks.onTogglePortrait?.(active);
    };

    this.audio = new AudioManager();
    this.audio.setMuted(this.saveData.settings.muted);
    this.audio.setBgmVolume(this.saveData.settings.bgmVolume);
    this.audio.setSfxVolume(this.saveData.settings.sfxVolume);

    this.assetLoader = new AssetLoader(this.renderer);
    this.sky = new SkyDome();
    this.env = new Environment(this.capabilities.supportsHalfFloat);
    this.env.water.setPlanarEnabled(profile.usePlanarWater && this.capabilities.supportsHalfFloat);
    this.grass = new GrassSystem(this.env.reedCenters, profile.grassCount);
    this.player = new Player();
    this.player.position.y = this.env.getWalkableHeight(this.player.position.x, this.player.position.z);
    this.dragonflies = new DragonflyManager(this.env);
    this.vfx = new VfxSystem();

    this.scene.add(this.sky.group);
    this.scene.add(this.env.group);
    this.scene.add(this.grass.mesh);
    this.scene.add(this.player.group);
    this.scene.add(this.dragonflies.group);
    this.scene.add(this.vfx.group);

    this.post = new PostProcessingPipeline(
      this.renderer,
      this.scene,
      this.camera,
      this.sky.sunMesh,
      this.quality,
      this.capabilities.supportsHalfFloat,
    );
    this.post.setBloomEnabled(this.bloomEnabled);

    this.canvas.addEventListener('webglcontextlost', this.handleContextLost);
    this.canvas.addEventListener('webglcontextrestored', this.handleContextRestored);
    window.addEventListener('resize', this.handleResize);

    this.loadMultiPhaseHDRIs();
    void this.loadProductionAssets();
    this.exposeDebugHandle();

    this.updateLighting(0);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLookAt);
    try {
      this.renderFrame(0.016);
    } catch (err) {
      console.warn('[GameEngine] Initial frame render skipped:', err);
    }

    // Start live golden-hour 3D orbit diorama immediately behind #start-screen
    this.lastFrameTime = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  private createSafeRenderer(canvas: HTMLCanvasElement): THREE.WebGLRenderer {
    try {
      return new THREE.WebGLRenderer({
        canvas,
        antialias: !this.capabilities.isSoftware,
        powerPreference: 'high-performance',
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
        for (const [k, obj] of Object.entries(this.env.debugRefs)) {
          out[k] = fmt(new THREE.Box3().setFromObject(obj));
        }
        out.loadedModels = this.loadedModelsCount;
        out.quality = this.quality;
        out.mode = this.mode;
        return out;
      },
      setCamera: (px: number, py: number, pz: number, lx: number, ly: number, lz: number) => {
        this.customCamOverride = {
          pos: new THREE.Vector3(px, py, pz),
          look: new THREE.Vector3(lx, ly, lz),
        };
        this.camera.position.set(px, py, pz);
        this.camera.lookAt(lx, ly, lz);
        this.renderFrame(0.016);
      },
      clearCamera: () => {
        this.customCamOverride = null;
      },
      setPortrait: (on: boolean) => {
        this.portraitCam = on;
        this.customCamOverride = null;
      },
      setQuality: (q: GraphicsQuality) => this.setQuality(q),
      triggerMagribEnd: () => {
        this.dayTimer = DAY_DURATION_SECONDS;
        this.dayEnded = true;
        this.saveData.sessionsPlayed++;
        writeSave(this.saveData);
        this.emitHud();
        this.callbacks.onDayEnd(this.buildSnapshot());
      },
      simulateCatch: (speciesId: SpeciesId = 'merah', isPerfect = true) => {
        const def = this.dragonflies.getClosestDragonflyInfo(this.player.position, this.cameraYaw).species;
        const fakeSpecies = def && def.id === speciesId ? def : null;
        if (fakeSpecies) {
          this.handleCatchHit(fakeSpecies, isPerfect);
        } else {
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
          this.emitHud();
        }
      },
    };
  }

  private loadMultiPhaseHDRIs(): void {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();
    const rgbe = new RGBELoader();

    const loadOne = (key: 'golden' | 'sunset' | 'magrib', relPath: string, applyImmediate = false) => {
      rgbe.load(
        assetUrl(relPath),
        (tex) => {
          const rt = pmrem.fromEquirectangular(tex);
          this.hdriTextures[key] = rt.texture;
          tex.dispose();
          if (applyImmediate) {
            this.scene.environment = rt.texture;
            this.scene.environmentIntensity = 0.92;
            this.hdriPhase = 0;
          }
        },
        undefined,
        (err) => {
          console.warn(`[GameEngine] HDRI ${key} failed to load:`, err);
        },
      );
    };

    loadOne('golden', 'assets/ph/hdri/golden_bay_1k.hdr', true);
    loadOne('sunset', 'assets/cc0/sunset_1k.hdr', false);
    loadOne('magrib', 'assets/ph/hdri/evening_road_01_puresky_1k.hdr', false);
  }

  private async loadProductionAssets(): Promise<void> {
    const bundle = await this.assetLoader.loadAvailableAssets((pct, label, done) => {
      this.callbacks.onAssetProgress?.(pct, label, done);
    });
    this.loadedModelsCount = Object.keys(bundle).length;
    this.env.attachLoadedAssets(bundle);
    if (bundle.dragonfly) this.dragonflies.attachDragonflyGLB(bundle.dragonfly);
    if (bundle.child) {
      try {
        await this.player.attachGLBModel(bundle.child);
      } catch (err) {
        console.warn('[GameEngine] Failed to attach child GLB, keeping procedural fallback:', err);
      }
    }
    this.emitHud();
  }

  private handleResize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.post.resize(w, h);
  };

  public getSaveData(): SaveDataV1 {
    return this.saveData;
  }

  public getSettings(): GameSettings {
    return { ...this.saveData.settings };
  }

  public updateSettings(partial: Partial<GameSettings>): void {
    this.saveData.settings = { ...this.saveData.settings, ...partial };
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
    writeSave(this.saveData);
    this.emitHud();
  }

  public setQuality(q: GraphicsQuality): void {
    if (this.quality === q && this.saveData.settings.quality === q) return;
    this.quality = q;
    this.saveData.settings.quality = q;
    const profile = QUALITY_PROFILES[q];
    if (this.sunLight.shadow.mapSize.x !== profile.shadowSize) {
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
      this.sunLight.shadow.mapSize.set(profile.shadowSize, profile.shadowSize);
    }
    this.grass.setDensity(profile.grassCount);
    this.env.water.setPlanarEnabled(profile.usePlanarWater && this.capabilities.supportsHalfFloat);
    this.post.rebuild(q);
    this.post.setBloomEnabled(this.bloomEnabled);
    writeSave(this.saveData);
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
    this.dayEnded = false;
    this.customCamOverride = null;
    this.resetRoundState();
    this.lastFrameTime = performance.now();
    this.emitHud();
    if (!this.rafId) this.rafId = requestAnimationFrame(this.loop);
  }

  public returnToMenu(): void {
    this.mode = 'menu';
    this.paused = false;
    this.portraitCam = false;
    this.focusActive = false;
    this.audio.setFocusMuffle(false);
    this.customCamOverride = null;
    this.emitHud();
  }

  public restart(): void {
    this.mode = 'playing';
    this.paused = false;
    this.dayEnded = false;
    this.customCamOverride = null;
    this.resetRoundState();
    this.lastFrameTime = performance.now();
    this.emitHud();
    if (!this.rafId) this.rafId = requestAnimationFrame(this.loop);
  }

  private resetRoundState(): void {
    this.dayTimer = 0;
    this.isNewRecord = false;
    this.portraitCam = false;
    this.focusActive = false;
    this.focusInSweetSpot = false;
    this.holdDuration = 0;
    this.score = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.bestCombo = 0;
    this.totalCaught = 0;
    this.perfectCatches = 0;
    this.missionIndex = 0;
    this.caughtBlueFromPier = false;
    this.windTimer = 18;
    this.windActive = false;
    this.speciesCaught = { merah: 0, biru: 0, hijau: 0, kuning: 0, ungu: 0, pelangi: 0 };
    this.player.position.set(0, this.env.getWalkableHeight(0, 5.5), 5.5);
    this.player.sapCharges = MAX_SAP_CHARGES;
    this.player.setFocusMode(false);
    this.cameraYaw = 0;
    this.cameraPitch = 0;
    this.dragonflies.reset();
    this.env.resetJar();
    this.audio.resetDayAudio();
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) this.audio.setFocusMuffle(false);
    if (!paused) this.lastFrameTime = performance.now();
  }

  public togglePortraitCamera(): boolean {
    this.portraitCam = !this.portraitCam;
    this.customCamOverride = null;
    this.emitHud();
    return this.portraitCam;
  }

  public captureAnalogPhoto(): string | null {
    try {
      this.audio.playCameraShutter();
      this.renderFrame(0);
      return downloadAnalogPhoto(this.renderer.domElement);
    } catch (err) {
      console.warn('[GameEngine] Failed to capture photo:', err);
      return null;
    }
  }

  public toggleBloom(): boolean {
    this.bloomEnabled = !this.bloomEnabled;
    this.saveData.settings.bloom = this.bloomEnabled;
    this.post.setBloomEnabled(this.bloomEnabled);
    writeSave(this.saveData);
    return this.bloomEnabled;
  }

  public toggleMute(): boolean {
    const next = !this.audio.isMuted();
    this.audio.setMuted(next);
    this.saveData.settings.muted = next;
    writeSave(this.saveData);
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
      this.stepMenuDiorama(dt);
    } else if (!this.paused && !this.dayEnded) {
      if (this.hitStopTimer > 0) {
        this.hitStopTimer -= dt;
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

  private stepMenuDiorama(dt: number): void {
    this.elapsedTime += dt;
    const dayProgress = 0.22; // Warm golden-hour showcase
    this.updateLighting(dayProgress);
    this.sky.update(this.elapsedTime, dayProgress, this.sunPos, this.curSun);
    this.env.update(this.elapsedTime, this.curSky, this.curSun, this.sunPos, dayProgress, false);
    this.grass.update(this.elapsedTime, this.player.position, this.curSun, this.sunPos, dayProgress);
    this.dragonflies.update(
      dt,
      this.elapsedTime,
      this.menuPlayerFar,
      0,
      dayProgress,
      0,
      false,
      undefined,
      undefined,
      (x, z) => this.env.water.triggerRipple(x, z, this.elapsedTime, 0.45),
    );
    this.vfx.update(dt, this.elapsedTime, dayProgress, this.player.getStickTipWorldPosition(), false);
    this.post.updateDayGrade(dayProgress);

    // Gentle orbit framing Pohon Nangka, boy, pond & flying dragonflies
    const orbit = this.elapsedTime * 0.14;
    this.camera.position.set(Math.sin(orbit) * 13.5, 4.1 + Math.sin(this.elapsedTime * 0.35) * 0.35, Math.cos(orbit) * 12.0 + 1.5);
    this.camera.lookAt(-0.5, 1.35, -1.0);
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

  private checkMissionProgress(): void {
    const reward = (pts: number, msg: string) => {
      this.missionIndex++;
      this.score += pts;
      this.player.sapCharges = MAX_SAP_CHARGES;
      this.audio.playPerfectChime();
      this.callbacks.onToast(`🏆 ${msg} (+${pts} poin & Getah Penuh!)`, 'rainbow');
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

  private getCurrentMissionText(): string {
    switch (this.missionIndex) {
      case 0:
        return `Misi 1/5: Isi Toples di lincak (${Math.min(2, this.totalCaught)}/2 capung)`;
      case 1:
        return 'Misi 2/5: Tahan Spasi/Klik → lepas di cincin emas (Sempurna!)';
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

  private projectToScreen(worldPos: THREE.Vector3): { x: number; y: number } {
    this.projVec.copy(worldPos).project(this.camera);
    const x = (this.projVec.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-this.projVec.y * 0.5 + 0.5) * window.innerHeight;
    return {
      x: Math.min(window.innerWidth - 80, Math.max(80, x)),
      y: Math.min(window.innerHeight - 100, Math.max(100, y)),
    };
  }

  private handleCatchHit(caught: SpeciesDefinition, isPerfect: boolean): void {
    if (isPerfect) {
      this.perfectCatches++;
      this.hitStopTimer = 0.11;
      this.audio.playPerfectChime();
    } else {
      this.hitStopTimer = 0.06;
      this.player.consumeSap(1);
    }

    this.combo++;
    this.comboTimer = 9.5;
    if (this.combo > this.bestCombo) this.bestCombo = this.combo;

    const perfectMult = isPerfect ? 2 : 1;
    const pts = caught.points * Math.min(5, this.combo) * perfectMult;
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
    if (caught.id === 'biru' && this.env.isOverPier(this.player.position.x, this.player.position.z)) {
      this.caughtBlueFromPier = true;
    }

    this.player.showCaughtOnTip(caught.bodyColor);
    this.env.addCaughtDragonflyToJar(caught);
    writeSave(this.saveData);
    this.checkMissionProgress();

    try {
      navigator.vibrate?.(isPerfect ? [25, 30, 35] : 25);
    } catch {
      // Ignore
    }

    const screen = this.projectToScreen(this.player.getStickTipWorldPosition());
    const floatLabel = isPerfect
      ? `+${pts} SEMPURNA!${this.combo > 1 ? ` x${this.combo}` : ''}`
      : `+${pts}${this.combo > 1 ? ` x${this.combo}` : ''}`;
    this.callbacks.onFloatingScore?.(
      floatLabel,
      screen.x,
      screen.y,
      caught.id === 'pelangi' ? 'rainbow' : isPerfect ? 'perfect' : 'normal',
    );

    this.audio.playCatch(this.combo, caught.id === 'pelangi');
    if (isNewSpecies) {
      this.callbacks.onToast(`📖 Spesies Baru! ${caught.name} masuk Buku Catatan`, 'rainbow');
    } else {
      this.callbacks.onToast(
        isPerfect
          ? `🌟 SEMPURNA! ${caught.name} (+${pts} • Getah utuh!)`
          : `🎯 ${caught.name} (+${pts}${this.combo > 1 ? ` • Kombo x${this.combo}` : ''})`,
        caught.id === 'pelangi' || isPerfect ? 'rainbow' : 'normal',
      );
    }
  }

  private stepSimulation(dt: number): void {
    this.elapsedTime += dt;
    this.dayTimer += dt;
    const dayProgress = Math.min(1, this.dayTimer / DAY_DURATION_SECONDS);

    // Wind Gust Event ("Hembusan Angin Sore")
    this.windTimer -= dt;
    if (!this.windActive && this.windTimer <= 0) {
      this.windActive = true;
      this.windTimer = 8.0;
      this.callbacks.onToast('🍃 Angin sore bertiup! Capung terbang rendah — sikat kombo!');
    } else if (this.windActive && this.windTimer <= 0) {
      this.windActive = false;
      this.windTimer = 28.0;
    }

    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 0;
    }

    const inputState = this.input.sample();
    this.cameraYaw += inputState.cameraYawDelta;
    this.cameraPitch = THREE.MathUtils.clamp(
      this.cameraPitch + inputState.cameraPitchDelta,
      -0.32,
      0.52,
    );

    const nearTree = this.env.isNearTree(this.player.position.x, this.player.position.z);

    if (inputState.dipPressed && nearTree) {
      if (this.player.triggerDip(TREE_POS.x, TREE_POS.z)) {
        this.audio.playDipSap();
        this.callbacks.onToast('Getah nangka segar teroles penuh! (5/5)');
      }
    }

    // Hold-to-Stalk Focus Catch vs Quick Tap Swing
    if (inputState.catchHeld && this.player.sapCharges > 0 && !nearTree) {
      this.holdDuration += dt;
      if (this.holdDuration >= 0.22) {
        if (!this.focusActive) {
          this.focusActive = true;
          this.focusCycleTime = 0;
        }
        this.focusCycleTime += dt;
        const p = Math.min(1, (this.focusCycleTime % 0.95) / 0.85);
        this.focusInSweetSpot = p >= 0.68 && p <= 0.94;
      }
    }

    if (inputState.catchReleased) {
      if (this.focusActive) {
        this.pendingPerfectCatch = this.focusInSweetSpot;
        this.focusActive = false;
        this.focusInSweetSpot = false;
        this.holdDuration = 0;
        if (this.player.triggerSwing()) this.audio.playSwing();
      } else {
        this.pendingPerfectCatch = false;
        this.holdDuration = 0;
        if (this.player.sapCharges <= 0 && !nearTree) {
          this.callbacks.onToast('Getah habis! Oles lagi di Pohon Nangka [E]', 'warn');
        } else if (this.player.triggerSwing()) {
          this.audio.playSwing();
        }
      }
    } else if (inputState.catchPressed && !inputState.catchHeld) {
      this.pendingPerfectCatch = false;
      if (this.player.sapCharges <= 0 && !nearTree) {
        this.callbacks.onToast('Getah habis! Oles lagi di Pohon Nangka [E]', 'warn');
      } else if (this.player.triggerSwing()) {
        this.audio.playSwing();
      }
    }

    this.player.setFocusMode(this.focusActive);
    this.audio.setFocusMuffle(this.focusActive);

    const nearestInfo = this.dragonflies.getClosestDragonflyInfo(this.player.position, this.cameraYaw);
    const lookTarget = nearestInfo.distance < 8.5 ? nearestInfo.position : null;

    const prevX = this.player.position.x;
    const prevZ = this.player.position.z;

    this.player.update(dt, inputState, this.cameraYaw, lookTarget, () => {
      const tip = this.player.getStickTipWorldPosition();
      const sapFreshBonus = this.player.sapCharges >= 4 ? 0.12 : 0;
      const radiusBonus = (this.pendingPerfectCatch ? 0.65 : 0.0) + sapFreshBonus;
      const caught = this.dragonflies.tryCatchAt(tip, this.player.getCatchRadius() + radiusBonus);
      if (caught) {
        this.handleCatchHit(caught, this.pendingPerfectCatch);
      } else if (this.pendingPerfectCatch) {
        const fallbackCaught = this.dragonflies.tryCatchAt(
          this.player.position.clone().add(new THREE.Vector3(0, 0.9, 0)),
          2.5,
        );
        if (fallbackCaught) {
          this.handleCatchHit(fallbackCaught, true);
        } else {
          this.dragonflies.startleNearby(tip, 3.4, () => this.audio.playStartle());
        }
      } else {
        this.dragonflies.startleNearby(tip, 3.0, () => this.audio.playStartle());
      }
      this.pendingPerfectCatch = false;
    });

    this.constrainPlayer(prevX, prevZ);

    const distPond = Math.hypot(
      this.player.position.x - POND_CENTER.x,
      this.player.position.z - POND_CENTER.z,
    );
    if (
      distPond < POND_RADIUS + 0.65 &&
      !this.env.isOverPier(this.player.position.x, this.player.position.z) &&
      this.player.speed > 0.4 &&
      this.elapsedTime - this.lastRippleTime > 0.35
    ) {
      this.lastRippleTime = this.elapsedTime;
      this.env.water.triggerRipple(this.player.position.x, this.player.position.z, this.elapsedTime, 0.85);
    }

    for (const b of this.env.bushes) {
      if (
        Math.hypot(this.player.position.x - b.x, this.player.position.z - b.z) < b.radius + 0.35 &&
        this.player.tryBushSnag()
      ) {
        this.audio.playBushSnag();
        this.callbacks.onToast('Aduh! Lidi tersangkut semak, getah berkurang!', 'warn');
      }
    }

    this.dragonflies.update(
      dt,
      this.elapsedTime,
      this.player.position,
      this.player.getNoiseFactor(),
      dayProgress,
      this.combo,
      this.windActive,
      (msg, isRainbow) => this.callbacks.onToast(msg, isRainbow ? 'rainbow' : 'normal'),
      () => this.audio.playStartle(),
      (x, z) => this.env.water.triggerRipple(x, z, this.elapsedTime, 0.55),
    );

    this.updateLighting(dayProgress);
    this.sky.update(this.elapsedTime, dayProgress, this.sunPos, this.curSun);
    this.env.update(this.elapsedTime, this.curSky, this.curSun, this.sunPos, dayProgress, this.windActive);
    this.grass.update(
      this.elapsedTime * (this.windActive ? 1.85 : 1.0),
      this.player.position,
      this.curSun,
      this.sunPos,
      dayProgress,
    );
    this.vfx.update(
      dt,
      this.elapsedTime,
      dayProgress,
      this.player.getStickTipWorldPosition(),
      this.player.isSwinging() || this.focusActive,
    );
    this.post.updateDayGrade(dayProgress);
    this.audio.updateAmbience(dt, dayProgress, nearestInfo.distance, nearestInfo.pan);

    this.updateCamera(dt, nearTree);

    if (dayProgress >= 1 && !this.dayEnded) {
      this.dayEnded = true;
      this.saveData.sessionsPlayed++;
      this.audio.setFocusMuffle(false);
      writeSave(this.saveData);
      this.emitHud();
      this.callbacks.onDayEnd(this.buildSnapshot());
    }
  }

  private constrainPlayer(prevX: number, prevZ: number): void {
    const p = this.player.position;
    const distWorld = Math.hypot(p.x, p.z);
    if (distWorld > WORLD_RADIUS - 0.8) {
      const s = (WORLD_RADIUS - 0.8) / distWorld;
      p.x *= s;
      p.z *= s;
    }

    const dTree = Math.hypot(p.x - TREE_POS.x, p.z - TREE_POS.z);
    if (dTree < TREE_TRUNK_RADIUS + 0.3 && dTree > 0.001) {
      const push = (TREE_TRUNK_RADIUS + 0.3) / dTree;
      p.x = TREE_POS.x + (p.x - TREE_POS.x) * push;
      p.z = TREE_POS.z + (p.z - TREE_POS.z) * push;
    }

    const onPier = this.env.isOverPier(p.x, p.z);
    if (!onPier) {
      const dPond = Math.hypot(p.x - POND_CENTER.x, p.z - POND_CENTER.z);
      if (dPond < POND_RADIUS - 0.5) {
        if (this.env.isOverPier(prevX, prevZ)) {
          p.x = prevX;
          p.z = prevZ;
        } else if (dPond > 0.001) {
          const push = (POND_RADIUS - 0.5) / dPond;
          p.x = POND_CENTER.x + (p.x - POND_CENTER.x) * push;
          p.z = POND_CENTER.z + (p.z - POND_CENTER.z) * push;
        }
      }
    }

    p.y = this.env.getWalkableHeight(p.x, p.z);
  }

  private updateCamera(dt: number, nearTree: boolean): void {
    if (this.customCamOverride) {
      this.camera.position.copy(this.customCamOverride.pos);
      this.camera.lookAt(this.customCamOverride.look);
      this.post.setDofTarget(false, 6.0);
      return;
    }

    const p = this.player.position;
    let targetFov = 50;

    if (this.portraitCam) {
      targetFov = 38;
      const faceYaw = this.player.getFacingAngle();
      this.desiredCamPos.set(
        p.x + Math.sin(faceYaw) * 1.9,
        p.y + 1.1,
        p.z + Math.cos(faceYaw) * 1.9,
      );
      this.desiredLookAt.set(p.x, p.y + 0.92, p.z);
      this.post.setDofTarget(true, 1.9);
    } else if (this.focusActive) {
      targetFov = 41;
      const faceYaw = this.player.getFacingAngle();
      this.desiredCamPos.set(
        p.x - Math.sin(faceYaw) * 2.85 + Math.cos(faceYaw) * 0.65,
        p.y + 1.48,
        p.z - Math.cos(faceYaw) * 2.85 - Math.sin(faceYaw) * 0.65,
      );
      this.desiredLookAt.set(p.x + Math.sin(faceYaw) * 1.4, p.y + 1.0, p.z + Math.cos(faceYaw) * 1.4);
      this.post.setDofTarget(true, 3.2);
    } else if (this.player.isDipping() && nearTree) {
      targetFov = 44;
      const angle = Math.atan2(p.x - TREE_POS.x, p.z - TREE_POS.z);
      this.desiredCamPos.set(
        p.x + Math.sin(angle + 0.5) * 3.0,
        p.y + 1.4,
        p.z + Math.cos(angle + 0.5) * 3.0,
      );
      this.desiredLookAt.set(TREE_POS.x, p.y + 1.05, TREE_POS.z);
      this.post.setDofTarget(true, 3.0);
    } else {
      const crouchOffset = this.player.stance === 'crouch' ? -0.55 : 0;
      const dist = this.player.stance === 'crouch' ? 4.4 : 5.4;
      const pitchOffset = Math.sin(this.cameraPitch) * 1.8;
      this.desiredCamPos.set(
        p.x + Math.sin(this.cameraYaw) * dist,
        p.y + 2.35 + crouchOffset + pitchOffset,
        p.z + Math.cos(this.cameraYaw) * dist,
      );
      this.desiredLookAt.set(p.x, p.y + 1.0, p.z);
      this.post.setDofTarget(false, 6.0);
    }

    const fovNext = THREE.MathUtils.lerp(this.camera.fov, targetFov, 1 - Math.exp(-10 * dt));
    if (Math.abs(fovNext - this.camera.fov) > 0.02) {
      this.camera.fov = fovNext;
      this.camera.updateProjectionMatrix();
    }

    const alpha = 1 - Math.exp(-8.5 * dt);
    this.camPos.lerp(this.desiredCamPos, alpha);
    this.camLookAt.lerp(this.desiredLookAt, alpha);

    const groundAtCam = this.env.getWalkableHeight(this.camPos.x, this.camPos.z) + 0.4;
    if (this.camPos.y < groundAtCam) this.camPos.y = groundAtCam;

    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLookAt);
  }

  private updateLighting(dayProgress: number): void {
    const elev = THREE.MathUtils.lerp(24, 2.2, dayProgress);
    const azimuth = THREE.MathUtils.lerp(0.45, -0.35, dayProgress);
    this.sunPos.set(Math.sin(azimuth) * 52, elev, -Math.cos(azimuth) * 52);

    this.sunLight.position.set(
      this.player.position.x + this.sunPos.x * 0.42,
      this.player.position.y + this.sunPos.y * 0.55,
      this.player.position.z + this.sunPos.z * 0.42,
    );
    this.sunLight.target.position.copy(this.player.position);

    if (dayProgress < 0.55) {
      const t = dayProgress / 0.55;
      this.curSky.copy(this.colSkyAfternoon).lerp(this.colSkySunset, t);
      this.curSun.copy(this.colSunAfternoon).lerp(this.colSunSunset, t);
      this.sunLight.intensity = THREE.MathUtils.lerp(2.05, 1.75, t);
      this.hemiLight.intensity = THREE.MathUtils.lerp(0.92, 0.72, t);
      if (t > 0.6 && this.hdriPhase !== 1 && this.hdriTextures.sunset) {
        this.scene.environment = this.hdriTextures.sunset;
        this.hdriPhase = 1;
      }
    } else {
      const t = (dayProgress - 0.55) / 0.45;
      this.curSky.copy(this.colSkySunset).lerp(this.colSkyMagrib, t);
      this.curSun.copy(this.colSunSunset).lerp(this.colSunMagrib, t);
      this.sunLight.intensity = THREE.MathUtils.lerp(1.75, 0.75, t);
      this.hemiLight.intensity = THREE.MathUtils.lerp(0.72, 0.42, t);
      if (t > 0.45 && this.hdriPhase !== 2 && this.hdriTextures.magrib) {
        this.scene.environment = this.hdriTextures.magrib;
        this.hdriPhase = 2;
      }
    }

    this.sunLight.color.copy(this.curSun);
    this.fog.color.copy(this.curSky).lerp(this.curSun, 0.35);
    this.hemiLight.color.copy(this.curSky).lerp(new THREE.Color(0xfff1d6), 0.35);
    this.scene.environmentIntensity = THREE.MathUtils.lerp(0.75, 0.45, dayProgress);
  }

  private renderFrame(dt: number): void {
    this.env.water.renderReflection(this.renderer, this.scene, this.camera);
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
    const dayProgress = Math.min(1, this.dayTimer / DAY_DURATION_SECONDS);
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

    const nearTree = this.env.isNearTree(this.player.position.x, this.player.position.z);
    let promptText: string | null = null;
    if (nearTree) {
      promptText = '[E] Oles Getah di Pohon Nangka';
    } else if (this.player.sapCharges === 0) {
      promptText = 'Getah habis! [E] Oles Getah di Pohon Nangka';
    } else if (this.focusActive) {
      promptText = this.focusInSweetSpot
        ? '✨ LEPAS SEKARANG! (Tangkapan Sempurna 2x!)'
        : 'Tahan napas... tunggu cincin emas!';
    }

    const allTimeSpeciesCaught: Record<SpeciesId, number> = {
      merah: this.saveData.species.merah.count,
      biru: this.saveData.species.biru.count,
      hijau: this.saveData.species.hijau.count,
      kuning: this.saveData.species.kuning.count,
      ungu: this.saveData.species.ungu.count,
      pelangi: this.saveData.species.pelangi.count,
    };

    const focusProgress = this.focusActive ? Math.min(1, (this.focusCycleTime % 0.95) / 0.85) : 0;
    const rawNoise = this.player.getNoiseFactor();
    const noiseLevel = THREE.MathUtils.clamp(rawNoise / 1.35, 0.12, 1.0);

    return {
      score: this.score,
      highScore: this.saveData.highScore,
      combo: this.combo,
      bestCombo: this.bestCombo,
      totalCaught: this.totalCaught,
      perfectCatches: this.perfectCatches,
      speciesCaught: { ...this.speciesCaught },
      allTimeSpeciesCaught,
      sapCharges: this.player.sapCharges,
      maxSapCharges: MAX_SAP_CHARGES,
      stance: this.player.stance,
      noiseLevel,
      nearTree,
      dayProgress,
      clockText: `${hh}:${mm}`,
      phaseLabel,
      promptText,
      questText: this.getCurrentMissionText(),
      missionIndex: this.missionIndex,
      focusActive: this.focusActive,
      focusProgress,
      focusInSweetSpot: this.focusInSweetSpot,
      windActive: this.windActive,
      portraitCam: this.portraitCam,
      quality: this.quality,
      activeDragonflies: this.dragonflies.getActiveCount(),
      loadedModels: this.loadedModelsCount,
      fps: this.currentFps,
      drawCalls: this.lastSceneCalls,
      triangles: this.lastSceneTris,
      dpr: this.renderer.getPixelRatio(),
      isNewRecord: this.isNewRecord,
    };
  }

  public getDiscoveredCount(): number {
    return getDiscoveredCount(this.saveData);
  }

  private emitHud(): void {
    this.callbacks.onHudUpdate(this.buildSnapshot());
  }

  public dispose(): void {
    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);
    window.removeEventListener('resize', this.handleResize);
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.env.water.dispose();
    this.post.dispose();
    this.assetLoader.dispose();
    this.renderer.dispose();
  }
}
