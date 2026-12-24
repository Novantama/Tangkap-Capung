import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { AssetLoader } from './AssetLoader';
import { AudioManager } from './AudioManager';
import { DragonflyManager } from './DragonflyManager';
import { Environment } from './Environment';
import { GrassSystem } from './GrassSystem';
import { InputManager } from './InputManager';
import { Player } from './Player';
import { SkyDome } from './SkyDome';
import {
  DAY_DURATION_SECONDS,
  MAX_SAP_CHARGES,
  TREE_POS,
  type HudSnapshot,
  type SpeciesId,
} from './types';

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onToast: (text: string, variant?: 'normal' | 'rainbow' | 'warn') => void;
  onDayEnd: (snapshot: HudSnapshot) => void;
  onToggleBook: () => void;
  onToggleDebug: () => void;
}

export class GameEngine {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly fog: THREE.Fog;

  private readonly input: InputManager;
  private readonly audio: AudioManager;
  private readonly assetLoader: AssetLoader;
  private readonly sky: SkyDome;
  private readonly env: Environment;
  private readonly grass: GrassSystem;
  private readonly player: Player;
  private readonly dragonflies: DragonflyManager;
  private readonly callbacks: EngineCallbacks;

  private running = false;
  private paused = false;
  private dayEnded = false;
  private bloomEnabled = true;
  private rafId = 0;
  private lastFrameTime = 0;
  private elapsedTime = 0;
  private dayTimer = 0;

  // Dynamic chase camera state
  private cameraYaw = 0;
  private readonly camPos = new THREE.Vector3(0, 6, 13);
  private readonly camLookAt = new THREE.Vector3(0, 1.2, 5.5);

  // Scoring & collection
  private score = 0;
  private combo = 0;
  private comboTimer = 0;
  private bestCombo = 0;
  private totalCaught = 0;
  private speciesCaught: Record<SpeciesId, number> = {
    merah: 0,
    biru: 0,
    hijau: 0,
    kuning: 0,
    ungu: 0,
    pelangi: 0,
  };

  // Performance metrics
  private fpsAccum = 0;
  private fpsFrames = 0;
  private currentFps = 60;
  private lastSceneCalls = 0;
  private lastSceneTris = 0;
  private hudEmitAccum = 0;

  // Reusable colors for golden hour -> sunset -> magrib interpolation
  private readonly colSkyAfternoon = new THREE.Color(0x88c9e8);
  private readonly colSkySunset = new THREE.Color(0xf5924d);
  private readonly colSkyMagrib = new THREE.Color(0x3b2459);

  private readonly colSunAfternoon = new THREE.Color(0xffe1a8);
  private readonly colSunSunset = new THREE.Color(0xff8442);
  private readonly colSunMagrib = new THREE.Color(0x9b6bcc);

  private readonly curSky = new THREE.Color();
  private readonly curSun = new THREE.Color();

  constructor(canvas: HTMLCanvasElement, callbacks: EngineCallbacks) {
    this.callbacks = callbacks;

    // Renderer: ACES Filmic Tone Mapping + DPR cap at 1.5x (GDD performance rule)
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.fog = new THREE.Fog(0xf2be82, 26, 72);
    this.scene.fog = this.fog;

    this.camera = new THREE.PerspectiveCamera(
      52,
      window.innerWidth / window.innerHeight,
      0.1,
      160,
    );

    // Post-processing: ACES + Selective Bloom (threshold 0.92 -> only sun, sap, rainbow wings, fireflies bloom!)
    this.composer = new EffectComposer(this.renderer);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(window.innerWidth, window.innerHeight);
    const renderPass = new RenderPass(this.scene, this.camera);
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.34, // gentle cinematic strength
      0.52, // soft radius
      0.92, // high selective threshold
    );
    const outputPass = new OutputPass();
    this.composer.addPass(renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(outputPass);

    // Single Directional Light with focused shadow frustum following the child (exact GDD rule!)
    this.sunLight = new THREE.DirectionalLight(0xffe1a8, 2.5);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 48;
    const d = 14;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.hemiLight = new THREE.HemisphereLight(0xffe7c2, 0x4f6838, 1.25);
    this.scene.add(this.hemiLight);

    // Systems
    this.input = new InputManager(canvas);
    this.input.onToggleBook = callbacks.onToggleBook;
    this.input.onToggleDebug = callbacks.onToggleDebug;

    this.audio = new AudioManager();
    this.assetLoader = new AssetLoader(this.renderer);
    this.sky = new SkyDome();
    this.env = new Environment();
    this.grass = new GrassSystem(this.env.reedCenters);
    this.player = new Player();
    this.dragonflies = new DragonflyManager(this.env);

    this.scene.add(this.sky.group);
    this.scene.add(this.env.group);
    this.scene.add(this.grass.mesh);
    this.scene.add(this.player.group);
    this.scene.add(this.dragonflies.group);

    // Attempt to load any Fase 2 Blender .glb assets placed in public/models/
    void this.tryAttachProductionAssets();

    window.addEventListener('resize', this.handleResize);
    this.updateLighting(0);
    this.renderFrame();
  }

  private async tryAttachProductionAssets(): Promise<void> {
    const bundle = await this.assetLoader.loadAvailableAssets();
    if (bundle.child) {
      this.player.attachGLBModel(bundle.child);
      this.callbacks.onToast('Model Blender child.glb aktif!');
    }
  }

  private handleResize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(w, h);
  };

  public start(): void {
    this.audio.init();
    this.running = true;
    this.paused = false;
    this.dayEnded = false;
    this.lastFrameTime = performance.now();
    this.emitHud();
    if (!this.rafId) {
      this.rafId = requestAnimationFrame(this.loop);
    }
  }

  public restart(): void {
    this.dayTimer = 0;
    this.dayEnded = false;
    this.paused = false;
    this.score = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.bestCombo = 0;
    this.totalCaught = 0;
    this.speciesCaught = {
      merah: 0,
      biru: 0,
      hijau: 0,
      kuning: 0,
      ungu: 0,
      pelangi: 0,
    };
    this.player.position.set(0, 0, 5.5);
    this.player.sapCharges = MAX_SAP_CHARGES;
    this.dragonflies.reset();
    this.start();
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (!paused) {
      this.lastFrameTime = performance.now();
    }
  }

  public toggleMute(): boolean {
    const next = !this.audio.isMuted();
    this.audio.setMuted(next);
    return next;
  }

  public toggleBloom(): boolean {
    this.bloomEnabled = !this.bloomEnabled;
    return this.bloomEnabled;
  }

  public getSnapshot(): HudSnapshot {
    const dayProgress = Math.min(1, this.dayTimer / DAY_DURATION_SECONDS);
    const totalMinutes = Math.floor(dayProgress * 120); // 16:00 -> 18:00
    const hour = 16 + Math.floor(totalMinutes / 60);
    const minute = totalMinutes % 60;
    const clockText = `${hour.toString().padStart(2, '0')}:${minute.toString().padStart(2, '0')}`;

    const phaseLabel =
      dayProgress < 0.35
        ? 'Sore Cerah'
        : dayProgress < 0.72
          ? 'Senja Jingga'
          : 'Menjelang Magrib';

    let promptText: string | null = null;
    const nearTree = this.env.isNearTree(this.player.position);
    if (nearTree && this.player.sapCharges < MAX_SAP_CHARGES) {
      promptText = 'Tekan [E] atau tombol Oles untuk oleskan Getah Nangka segar!';
    } else if (this.player.sapCharges === 0) {
      promptText = 'Getah mengering! Kembali ke Pohon Nangka untuk oles ulang.';
    }

    return {
      score: this.score,
      combo: this.combo,
      bestCombo: this.bestCombo,
      totalCaught: this.totalCaught,
      speciesCaught: { ...this.speciesCaught },
      sapCharges: this.player.sapCharges,
      maxSapCharges: MAX_SAP_CHARGES,
      stance: this.player.stance,
      dayProgress,
      clockText,
      phaseLabel,
      promptText,
      activeDragonflies: this.dragonflies.getActiveCount(),
      fps: this.currentFps,
      drawCalls: this.lastSceneCalls,
      triangles: this.lastSceneTris,
      dpr: this.renderer.getPixelRatio(),
    };
  }

  private renderFrame(): void {
    this.renderer.info.autoReset = false;
    this.renderer.info.reset();
    if (this.bloomEnabled) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    this.lastSceneCalls = this.renderer.info.render.calls;
    this.lastSceneTris = this.renderer.info.render.triangles;
  }

  private loop = (now: number): void => {
    this.rafId = requestAnimationFrame(this.loop);
    const rawDt = (now - this.lastFrameTime) / 1000;
    this.lastFrameTime = now;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));

    // FPS counter
    this.fpsAccum += dt;
    this.fpsFrames++;
    if (this.fpsAccum >= 0.5) {
      this.currentFps = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    if (this.running && !this.paused && !this.dayEnded) {
      this.updateSimulation(dt);
    }

    this.renderFrame();
  };

  private updateSimulation(dt: number): void {
    this.elapsedTime += dt;
    this.dayTimer += dt;
    const dayProgress = Math.min(1, this.dayTimer / DAY_DURATION_SECONDS);

    // Combo decay timer (12 seconds window)
    if (this.combo > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.combo = 0;
      }
    }

    const inputState = this.input.sample();
    this.cameraYaw += inputState.cameraYawDelta;

    // Dip sap action near Jackfruit Tree
    if (inputState.dipPressed) {
      if (this.env.isNearTree(this.player.position)) {
        if (this.player.triggerDip(TREE_POS.x, TREE_POS.z)) {
          this.audio.playDipSap();
          this.callbacks.onToast('Getah nangka segar dioleskan! Radius tangkap maksimal!');
        }
      } else {
        this.callbacks.onToast('Dekati batang Pohon Nangka dulu untuk mengoles getah!', 'warn');
      }
    }

    // Swing stick action
    if (inputState.catchPressed) {
      if (this.player.sapCharges <= 0) {
        this.callbacks.onToast('Getah kering! Oles ulang di Pohon Nangka dulu.', 'warn');
      } else if (this.player.triggerSwing()) {
        this.audio.playSwing();
      }
    }

    // Update player physics & animation
    const { checkCatchHit, runningInGrass } = this.player.update(
      dt,
      inputState,
      this.cameraYaw,
      (pos) => this.env.clampAndCollide(pos),
    );

    if (runningInGrass) {
      this.audio.playGrassRustle();
    }

    // Bush snag check
    if (this.env.isTouchingBush(this.player.position) && this.player.speed > 1.8) {
      if (this.player.tryBushSnag()) {
        this.audio.playBushSnag();
        this.callbacks.onToast('Aduh! Lidi tersangkut semak, getah berkurang.', 'warn');
      }
    }

    // Catch hit test
    if (checkCatchHit) {
      const tipPos = this.player.getStickTipWorldPosition();
      const caught = this.dragonflies.tryCatchAt(tipPos, this.player.getCatchRadius());
      if (caught) {
        this.combo++;
        this.comboTimer = 12;
        if (this.combo > this.bestCombo) this.bestCombo = this.combo;
        this.totalCaught++;
        this.speciesCaught[caught.id]++;

        const earned = caught.points + (this.combo - 1) * 35;
        this.score += earned;
        this.player.consumeSap(1);
        this.audio.playCatch(this.combo, caught.id === 'pelangi');

        const comboSuffix = this.combo >= 2 ? ` • Kombo x${this.combo}!` : '';
        this.callbacks.onToast(
          `Dapat ${caught.name}! +${earned}${comboSuffix}`,
          caught.id === 'pelangi' ? 'rainbow' : 'normal',
        );
      }
    }

    // Update atmosphere, sky dome, lighting, environment, grass, dragonflies & spatial audio
    this.updateLighting(dayProgress);
    this.sky.update(this.elapsedTime, dayProgress, this.curSun);
    this.env.update(
      this.elapsedTime,
      this.curSky,
      this.curSun,
      this.sky.sunDirection,
      this.player.sapCharges <= 1,
    );
    this.grass.update(this.elapsedTime, this.player.position, this.curSun, this.fog.color);
    this.dragonflies.update(
      dt,
      this.elapsedTime,
      this.player.position,
      this.player.getNoiseFactor(),
      dayProgress,
      this.combo,
      (msg, isRainbow) => this.callbacks.onToast(msg, isRainbow ? 'rainbow' : 'normal'),
      () => this.audio.playStartle(),
    );

    const closest = this.dragonflies.getClosestDragonflyInfo(this.player.position, this.cameraYaw);
    this.audio.updateAmbience(dt, dayProgress, closest.distance, closest.pan);
    this.updateCamera(dt);

    // Emit HUD at ~10 Hz
    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.1) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }

    if (dayProgress >= 1) {
      this.dayEnded = true;
      this.emitHud();
      this.callbacks.onDayEnd(this.getSnapshot());
    }
  }

  private updateLighting(dayProgress: number): void {
    if (dayProgress < 0.55) {
      const t = dayProgress / 0.55;
      this.curSky.copy(this.colSkyAfternoon).lerp(this.colSkySunset, t);
      this.curSun.copy(this.colSunAfternoon).lerp(this.colSunSunset, t);
    } else {
      const t = (dayProgress - 0.55) / 0.45;
      this.curSky.copy(this.colSkySunset).lerp(this.colSkyMagrib, t);
      this.curSun.copy(this.colSunSunset).lerp(this.colSunMagrib, t);
    }

    this.fog.color.copy(this.curSky).lerp(this.curSun, 0.25);

    this.sunLight.color.copy(this.curSun);
    this.sunLight.intensity = 2.5 - dayProgress * 1.1;
    this.hemiLight.color.copy(this.curSky);
    this.hemiLight.intensity = 1.25 - dayProgress * 0.42;

    // Align shadow-casting directional light with sky sun disc!
    const sunDir = this.sky.sunDirection;
    this.sunLight.position.set(
      this.player.position.x + sunDir.x * 24,
      Math.max(6.5, sunDir.y * 28),
      this.player.position.z + sunDir.z * 24,
    );
    this.sunLight.target.position.copy(this.player.position);
  }

  private updateCamera(dt: number): void {
    const isDipping = this.player.isDipping();
    const isCrouching = this.player.stance === 'crouch';

    const dist = isDipping ? 4.3 : isCrouching ? 6.4 : 7.6;
    const height = isDipping ? 2.6 : isCrouching ? 3.9 : 4.9;

    const desiredPos = new THREE.Vector3(
      this.player.position.x + Math.sin(this.cameraYaw) * dist,
      this.player.position.y + height,
      this.player.position.z + Math.cos(this.cameraYaw) * dist,
    );
    const desiredLook = new THREE.Vector3(
      this.player.position.x,
      this.player.position.y + 1.25,
      this.player.position.z,
    );

    const smooth = Math.min(1, dt * 6.5);
    this.camPos.lerp(desiredPos, smooth);
    this.camLookAt.lerp(desiredLook, smooth);

    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLookAt);
  }

  private emitHud(): void {
    this.callbacks.onHudUpdate(this.getSnapshot());
  }
}
