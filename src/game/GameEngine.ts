import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { AssetLoader } from './AssetLoader';
import { AudioManager } from './AudioManager';
import { DragonflyManager } from './DragonflyManager';
import { Environment, getTerrainHeight } from './Environment';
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

const STORAGE_KEY = 'tangkap_capung_save_v1';

interface SavedProgress {
  highScore: number;
  allTimeSpeciesCaught: Record<SpeciesId, number>;
}

/**
 * GTA VI / Unreal Engine-inspired Post-Process Volume:
 * Subtle golden-hour color grading (warm sunlit highlights, rich cool-emerald shadows) + soft cinema vignette.
 */
const CinematicGradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uWarmth: { value: 0.08 },
    uVignette: { value: 0.24 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uWarmth;
    uniform float uVignette;
    varying vec2 vUv;
    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 col = tex.rgb;

      // Subtle S-curve contrast & golden-hour highlight warmth
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col += vec3(uWarmth, uWarmth * 0.45, -uWarmth * 0.35) * smoothstep(0.25, 0.9, lum);
      col = mix(vec3(lum), col, 1.09);

      // Soft photographic lens vignette
      vec2 d = vUv - 0.5;
      float vig = 1.0 - dot(d, d) * uVignette * 2.2;
      col *= clamp(vig, 0.72, 1.0);

      gl_FragColor = vec4(col, tex.a);
    }
  `,
};

export class GameEngine {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private readonly gradePass: ShaderPass;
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
  private portraitCam = false;
  private rafId = 0;
  private lastFrameTime = 0;
  private elapsedTime = 0;
  private dayTimer = 0;

  // Dynamic chase camera state
  private cameraYaw = 0;
  private readonly camPos = new THREE.Vector3(0, 6, 13);
  private readonly camLookAt = new THREE.Vector3(0, 1.2, 5.5);

  // Scoring, quests & persistent collection
  private score = 0;
  private highScore = 0;
  private combo = 0;
  private comboTimer = 0;
  private bestCombo = 0;
  private totalCaught = 0;
  private dippedSapOnce = false;
  private speciesCaught: Record<SpeciesId, number> = {
    merah: 0,
    biru: 0,
    hijau: 0,
    kuning: 0,
    ungu: 0,
    pelangi: 0,
  };
  private allTimeSpeciesCaught: Record<SpeciesId, number> = {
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

  // Reusable colors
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
    this.loadSavedProgress();

    // Renderer: ACES Filmic Tone Mapping + DPR cap at 1.5x
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.fog = new THREE.Fog(0xf2be82, 26, 74);
    this.scene.fog = this.fog;

    // Real Image-Based Lighting (IBL) via PMREMGenerator for Unreal-style sky bounce & PBR reflections!
    this.buildSunsetIBL();

    this.camera = new THREE.PerspectiveCamera(
      50,
      window.innerWidth / window.innerHeight,
      0.1,
      160,
    );

    // Post-processing: Render -> Selective Bloom -> GTA/Unreal Color Grading & Vignette -> ACES Output
    this.composer = new EffectComposer(this.renderer);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(window.innerWidth, window.innerHeight);
    const renderPass = new RenderPass(this.scene, this.camera);
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.32,
      0.5,
      0.94,
    );
    this.gradePass = new ShaderPass(CinematicGradeShader);
    const outputPass = new OutputPass();

    this.composer.addPass(renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.gradePass);
    this.composer.addPass(outputPass);

    // Single Directional Light with crisp 2048x2048 shadow frustum tracking the child
    this.sunLight = new THREE.DirectionalLight(0xffe1a8, 2.55);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 52;
    const d = 14;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0004;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.hemiLight = new THREE.HemisphereLight(0xffe7c2, 0x4f6838, 1.15);
    this.scene.add(this.hemiLight);

    // Systems
    this.input = new InputManager(canvas);
    this.input.onToggleBook = callbacks.onToggleBook;
    this.input.onToggleDebug = callbacks.onToggleDebug;
    this.input.onTogglePortraitCam = () => {
      const active = this.togglePortraitCamera();
      this.callbacks.onToast(
        active ? '📷 Kamera Potret Wajah aktif (tekan V untuk kembali)' : '🎥 Kamera Berburu aktif',
      );
    };

    this.audio = new AudioManager();
    this.assetLoader = new AssetLoader(this.renderer);
    this.sky = new SkyDome();
    this.env = new Environment();
    this.grass = new GrassSystem(this.env.reedCenters);
    this.player = new Player();
    this.player.position.y = getTerrainHeight(this.player.position.x, this.player.position.z);
    this.dragonflies = new DragonflyManager(this.env);

    this.scene.add(this.sky.group);
    this.scene.add(this.env.group);
    this.scene.add(this.grass.mesh);
    this.scene.add(this.player.group);
    this.scene.add(this.dragonflies.group);

    void this.tryAttachProductionAssets();

    window.addEventListener('resize', this.handleResize);
    this.updateLighting(0);
    this.renderFrame();
  }

  /**
   * Generates a warm golden-hour HDR IBL environment map via PMREMGenerator
   * so realistic skin, glossy jackfruit leaves, bark, water, and metallic dragonflies reflect sky light.
   */
  private buildSunsetIBL(): void {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new THREE.Scene();

    const envSkyGeo = new THREE.SphereGeometry(20, 16, 12);
    const envSkyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: /* glsl */ `
        varying vec3 vPos;
        void main() {
          vPos = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vPos;
        void main() {
          float y = vPos.y;
          vec3 ground = vec3(0.18, 0.24, 0.11);
          vec3 horizon = vec3(1.15, 0.72, 0.38);
          vec3 zenith = vec3(0.32, 0.56, 0.85);
          vec3 col = y > 0.0
            ? mix(horizon, zenith, pow(y, 0.55))
            : mix(horizon * 0.7, ground, clamp(-y * 2.5, 0.0, 1.0));
          // Bright golden sun bounce lobe
          vec3 sunDir = normalize(vec3(0.45, 0.38, -0.8));
          col += vec3(2.4, 1.8, 0.9) * pow(max(dot(vPos, sunDir), 0.0), 18.0);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    envScene.add(new THREE.Mesh(envSkyGeo, envSkyMat));

    const envRT = pmrem.fromScene(envScene, 0.04);
    this.scene.environment = envRT.texture;
    envSkyGeo.dispose();
    envSkyMat.dispose();
    pmrem.dispose();

    // Upgrade seamlessly to real CC0 Poly Haven golden-hour sunset HDRI (`bambanani_sunset_1k.hdr`)!
    const rgbeLoader = new RGBELoader();
    rgbeLoader.load(
      './assets/cc0/sunset_1k.hdr',
      (hdrTex) => {
        const hdrPmrem = new THREE.PMREMGenerator(this.renderer);
        hdrPmrem.compileEquirectangularShader();
        const realEnvRT = hdrPmrem.fromEquirectangular(hdrTex);
        this.scene.environment = realEnvRT.texture;
        this.scene.environmentIntensity = 0.95;
        hdrTex.dispose();
        hdrPmrem.dispose();
      },
      undefined,
      () => {
        // Keep procedural Sunset IBL fallback if HDRI unavailable
      },
    );
  }

  private loadSavedProgress(): void {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<SavedProgress>;
      if (typeof parsed.highScore === 'number') {
        this.highScore = parsed.highScore;
      }
      if (parsed.allTimeSpeciesCaught) {
        this.allTimeSpeciesCaught = {
          ...this.allTimeSpeciesCaught,
          ...parsed.allTimeSpeciesCaught,
        };
      }
    } catch {
      // Ignore storage errors in restricted contexts
    }
  }

  private saveProgress(): void {
    try {
      const payload: SavedProgress = {
        highScore: this.highScore,
        allTimeSpeciesCaught: this.allTimeSpeciesCaught,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage errors
    }
  }

  private async tryAttachProductionAssets(): Promise<void> {
    const bundle = await this.assetLoader.loadAvailableAssets();
    if (bundle.child) {
      this.player.attachGLBModel(bundle.child);
      this.callbacks.onToast('Model realistis child.glb aktif!');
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
    this.portraitCam = false;
    this.score = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.bestCombo = 0;
    this.totalCaught = 0;
    this.dippedSapOnce = false;
    this.speciesCaught = {
      merah: 0,
      biru: 0,
      hijau: 0,
      kuning: 0,
      ungu: 0,
      pelangi: 0,
    };
    this.player.position.set(0, getTerrainHeight(0, 5.5), 5.5);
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

  public togglePortraitCamera(): boolean {
    this.portraitCam = !this.portraitCam;
    return this.portraitCam;
  }

  private getCurrentQuestText(): string {
    if (this.speciesCaught.merah < 2) {
      return `Misi: Tangkap Capung Merah di bunga (${this.speciesCaught.merah}/2)`;
    }
    if (!this.dippedSapOnce) {
      return 'Misi: Oleskan getah segar di Pohon Nangka [E]';
    }
    if (this.speciesCaught.biru < 2) {
      return `Misi: Tangkap Capung Biru di Kolam Teratai (${this.speciesCaught.biru}/2)`;
    }
    if (this.speciesCaught.pelangi < 1) {
      return 'Misi Rahasia: Capai Kombo x3 / Senja & tangkap Capung Pelangi!';
    }
    return '🏆 Semua Misi Sore Selesai! Pecahkan Rekor Tertinggimu!';
  }

  public getSnapshot(): HudSnapshot {
    const dayProgress = Math.min(1, this.dayTimer / DAY_DURATION_SECONDS);
    const totalMinutes = Math.floor(dayProgress * 120);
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
      highScore: this.highScore,
      combo: this.combo,
      bestCombo: this.bestCombo,
      totalCaught: this.totalCaught,
      speciesCaught: { ...this.speciesCaught },
      allTimeSpeciesCaught: { ...this.allTimeSpeciesCaught },
      sapCharges: this.player.sapCharges,
      maxSapCharges: MAX_SAP_CHARGES,
      stance: this.player.stance,
      dayProgress,
      clockText,
      phaseLabel,
      promptText,
      questText: this.getCurrentQuestText(),
      portraitCam: this.portraitCam,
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

    if (this.combo > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.combo = 0;
      }
    }

    const inputState = this.input.sample();
    this.cameraYaw += inputState.cameraYawDelta;

    // Dip sap action
    if (inputState.dipPressed) {
      if (this.env.isNearTree(this.player.position)) {
        if (this.player.triggerDip(TREE_POS.x, TREE_POS.z)) {
          this.dippedSapOnce = true;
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

    const closestBefore = this.dragonflies.getClosestDragonflyInfo(
      this.player.position,
      this.cameraYaw,
    );

    const { checkCatchHit, runningInGrass } = this.player.update(
      dt,
      inputState,
      this.cameraYaw,
      (pos) => this.env.clampAndCollide(pos),
      getTerrainHeight,
      closestBefore.position,
    );

    if (runningInGrass) {
      this.audio.playGrassRustle();
    }

    if (this.env.isTouchingBush(this.player.position) && this.player.speed > 1.8) {
      if (this.player.tryBushSnag()) {
        this.audio.playBushSnag();
        this.callbacks.onToast('Aduh! Lidi tersangkut semak, getah berkurang.', 'warn');
      }
    }

    if (checkCatchHit) {
      const tipPos = this.player.getStickTipWorldPosition();
      const caught = this.dragonflies.tryCatchAt(tipPos, this.player.getCatchRadius());
      if (caught) {
        this.combo++;
        this.comboTimer = 12;
        if (this.combo > this.bestCombo) this.bestCombo = this.combo;
        this.totalCaught++;
        this.speciesCaught[caught.id]++;
        this.allTimeSpeciesCaught[caught.id]++;

        const earned = caught.points + (this.combo - 1) * 35;
        this.score += earned;
        if (this.score > this.highScore) {
          this.highScore = this.score;
        }
        this.saveProgress();

        this.player.consumeSap(1);
        this.audio.playCatch(this.combo, caught.id === 'pelangi');

        const comboSuffix = this.combo >= 2 ? ` • Kombo x${this.combo}!` : '';
        this.callbacks.onToast(
          `Dapat ${caught.name}! +${earned}${comboSuffix}`,
          caught.id === 'pelangi' ? 'rainbow' : 'normal',
        );
      }
    }

    this.updateLighting(dayProgress);
    this.sky.update(this.elapsedTime, dayProgress, this.curSun);
    this.env.update(
      this.elapsedTime,
      this.curSky,
      this.curSun,
      this.sky.sunDirection,
      dayProgress,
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

    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.1) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }

    if (dayProgress >= 1) {
      this.dayEnded = true;
      this.saveProgress();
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
    this.sunLight.intensity = 2.55 - dayProgress * 1.1;
    this.hemiLight.color.copy(this.curSky);
    this.hemiLight.intensity = 1.15 - dayProgress * 0.4;

    // Subtle golden-hour warmth boost in post-process grading during peak sunset
    const sunsetPeak = Math.sin(dayProgress * Math.PI);
    this.gradePass.uniforms['uWarmth'].value = 0.05 + sunsetPeak * 0.08;

    const sunDir = this.sky.sunDirection;
    this.sunLight.position.set(
      this.player.position.x + sunDir.x * 24,
      Math.max(6.5, sunDir.y * 28),
      this.player.position.z + sunDir.z * 24,
    );
    this.sunLight.target.position.copy(this.player.position);
  }

  private updateCamera(dt: number): void {
    const desiredPos = new THREE.Vector3();
    const desiredLook = new THREE.Vector3();

    if (this.portraitCam) {
      // Cinematic close-up portrait camera right in front of the 10-year-old child's face!
      const faceYaw = this.player.getFacingAngle();
      desiredPos.set(
        this.player.position.x + Math.sin(faceYaw) * 1.18 + Math.cos(faceYaw) * 0.22,
        this.player.position.y + 1.44,
        this.player.position.z + Math.cos(faceYaw) * 1.18 - Math.sin(faceYaw) * 0.22,
      );
      desiredLook.set(
        this.player.position.x,
        this.player.position.y + 1.36,
        this.player.position.z,
      );
    } else {
      const isDipping = this.player.isDipping();
      const isCrouching = this.player.stance === 'crouch';

      const dist = isDipping ? 4.2 : isCrouching ? 6.2 : 7.4;
      const height = isDipping ? 2.5 : isCrouching ? 3.8 : 4.7;

      desiredPos.set(
        this.player.position.x + Math.sin(this.cameraYaw) * dist,
        this.player.position.y + height,
        this.player.position.z + Math.cos(this.cameraYaw) * dist,
      );
      desiredLook.set(
        this.player.position.x,
        this.player.position.y + 1.18,
        this.player.position.z,
      );
    }

    const smooth = Math.min(1, dt * 7.2);
    this.camPos.lerp(desiredPos, smooth);
    this.camLookAt.lerp(desiredLook, smooth);

    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLookAt);
  }

  private emitHud(): void {
    this.callbacks.onHudUpdate(this.getSnapshot());
  }
}
