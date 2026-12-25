import * as THREE from 'three';
import type {
  BloomEffect,
  DepthOfFieldEffect,
  Effect,
  EffectComposer,
  GodRaysEffect,
} from 'postprocessing';
import type { N8AOPostPass } from 'n8ao';
import qualityPresetsJson from '../config/quality-presets.json';
import type { GraphicsQuality } from './types';

type PostProcessingModule = typeof import('postprocessing');

interface GradeEffectHandle extends Effect {
  setWarmth(warmth: number, shadowCool: number): void;
}

const splitToneFragmentShader = /* glsl */ `
  uniform float uWarmth;
  uniform float uShadowCool;
  void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
    vec3 col = max(inputColor.rgb, vec3(0.0));
    float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
    vec3 warm = vec3(uWarmth * 1.1, uWarmth * 0.42, -uWarmth * 0.38);
    vec3 cool = vec3(-uShadowCool * 0.35, uShadowCool * 0.14, uShadowCool * 0.48);
    col += warm * smoothstep(0.28, 0.92, lum);
    col += cool * (1.0 - smoothstep(0.0, 0.42, lum));
    outputColor = vec4(max(col, vec3(0.0)), inputColor.a);
  }
`;

function createGoldenHourGradeEffect(pp: PostProcessingModule): GradeEffectHandle {
  class GoldenHourGradeEffect extends pp.Effect {
    constructor() {
      super('GoldenHourGradeEffect', splitToneFragmentShader, {
        blendFunction: pp.BlendFunction.NORMAL,
        uniforms: new Map<string, THREE.Uniform<number>>([
          ['uWarmth', new THREE.Uniform(0.065)],
          ['uShadowCool', new THREE.Uniform(0.032)],
        ]),
      });
    }

    public setWarmth(warmth: number, shadowCool: number): void {
      const w = this.uniforms.get('uWarmth');
      const c = this.uniforms.get('uShadowCool');
      if (w) w.value = warmth;
      if (c) c.value = shadowCool;
    }
  }
  return new GoldenHourGradeEffect();
}

export interface QualityProfile {
  dprCap: number;
  shadowSize: number;
  shadows: boolean;
  grassCount: number;
  usePost: boolean;
  useAO: boolean;
  aoHalfRes: boolean;
  useGodRays: boolean;
  usePlanarWater: boolean;
  dofMaxRadius: number;
  fogNear: number;
  fogFar: number;
  exposure: number;
}

const BASE_GRASS_TUFTS = 3000;
const QP = qualityPresetsJson.presets;

export const QUALITY_PROFILES: Record<GraphicsQuality, QualityProfile> = {
  ultra: {
    dprCap: QP.ultra.maxDpr,
    shadowSize: QP.ultra.shadowMapSize,
    shadows: QP.ultra.shadows,
    grassCount: Math.round(BASE_GRASS_TUFTS * QP.ultra.grassDensityMultiplier),
    usePost: QP.ultra.enablePostProcessing,
    useAO: QP.ultra.enableN8AO,
    aoHalfRes: true,
    useGodRays: true,
    usePlanarWater: QP.ultra.planarWater,
    dofMaxRadius: 0.8,
    fogNear: QP.ultra.fogNear,
    fogFar: QP.ultra.fogFar,
    exposure: 1.0,
  },
  high: {
    dprCap: QP.high.maxDpr,
    shadowSize: QP.high.shadowMapSize,
    shadows: QP.high.shadows,
    grassCount: Math.round(BASE_GRASS_TUFTS * QP.high.grassDensityMultiplier),
    usePost: QP.high.enablePostProcessing,
    useAO: QP.high.enableN8AO,
    aoHalfRes: true,
    useGodRays: false,
    usePlanarWater: QP.high.planarWater,
    dofMaxRadius: 0.0,
    fogNear: QP.high.fogNear,
    fogFar: QP.high.fogFar,
    exposure: 1.0,
  },
  medium: {
    dprCap: QP.medium.maxDpr,
    shadowSize: QP.medium.shadowMapSize,
    shadows: QP.medium.shadows,
    grassCount: Math.round(BASE_GRASS_TUFTS * QP.medium.grassDensityMultiplier),
    usePost: QP.medium.enablePostProcessing,
    useAO: QP.medium.enableN8AO,
    aoHalfRes: true,
    useGodRays: false,
    usePlanarWater: QP.medium.planarWater,
    dofMaxRadius: 0.0,
    fogNear: QP.medium.fogNear,
    fogFar: QP.medium.fogFar,
    exposure: 1.0,
  },
  low: {
    dprCap: QP.low.maxDpr,
    shadowSize: QP.low.shadowMapSize,
    shadows: QP.low.shadows,
    grassCount: Math.round(BASE_GRASS_TUFTS * QP.low.grassDensityMultiplier),
    usePost: QP.low.enablePostProcessing,
    useAO: QP.low.enableN8AO,
    aoHalfRes: true,
    useGodRays: false,
    usePlanarWater: QP.low.planarWater,
    dofMaxRadius: 0.0,
    fogNear: QP.low.fogNear,
    fogFar: QP.low.fogFar,
    exposure: 1.0,
  },
};

export interface PostProcessingOptions {
  supportsHalfFloat?: boolean;
  forceDirectRender?: boolean;
  lockDprOne?: boolean;
}

/**
 * Lazy-loaded HDR HalfFloatType Post-Processing Pipeline:
 * - Zero static runtime import of `postprocessing` or `n8ao`!
 * - Preset `low` / `medium` or `forceDirectRender` NEVER downloads either chunk.
 * - Direct hardware ACES render stays active immediately until async composer finishes building.
 */
export class PostProcessingPipeline {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly sunMesh: THREE.Mesh;
  private readonly supportsHalfFloat: boolean;
  private forceDirectRender: boolean;
  private lockDprOne: boolean;

  private composer: EffectComposer | null = null;
  private n8aoPass: N8AOPostPass | null = null;
  private bloomEffect: BloomEffect | null = null;
  private godRaysEffect: GodRaysEffect | null = null;
  private dofEffect: DepthOfFieldEffect | null = null;
  private gradeEffect: GradeEffectHandle | null = null;

  private quality: GraphicsQuality = 'high';
  private bloomEnabled = true;
  private dofStrength = 0;
  private dynamicResScale = 1.0;
  private runtimeBypassPost = false;
  private initialized = false;
  private disposed = false;
  private buildToken = 0;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    sunMesh: THREE.Mesh,
    initialQuality: GraphicsQuality = 'high',
    options: PostProcessingOptions = {},
  ) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.sunMesh = sunMesh;
    this.quality = initialQuality;
    this.supportsHalfFloat = options.supportsHalfFloat ?? true;
    this.forceDirectRender = options.forceDirectRender ?? false;
    this.lockDprOne = options.lockDprOne ?? false;

    this.rebuild(initialQuality);
  }

  public setForceLowMode(forceDirect: boolean, lockDpr = forceDirect): void {
    this.forceDirectRender = forceDirect;
    this.lockDprOne = lockDpr;
  }

  private computeDpr(profile: QualityProfile): number {
    if (this.lockDprOne) return 1;
    const isMobile = window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth < 820;
    const dprCap = Math.min(profile.dprCap, isMobile ? 1.35 : 1.75);
    const raw = Math.min(window.devicePixelRatio || 1, dprCap) * this.dynamicResScale;
    return Math.max(0.65, +raw.toFixed(2));
  }

  public setDynamicResolutionScale(scale: number): void {
    if (this.lockDprOne) return;
    const clamped = THREE.MathUtils.clamp(+scale.toFixed(2), 0.68, 1.0);
    if (Math.abs(clamped - this.dynamicResScale) < 0.01) return;
    this.dynamicResScale = clamped;
    this.resize(window.innerWidth, window.innerHeight);
  }

  public getDynamicResolutionScale(): number {
    return this.dynamicResScale;
  }

  public setRuntimeBypassPost(bypass: boolean): void {
    if (this.runtimeBypassPost === bypass) return;
    this.runtimeBypassPost = bypass;
    this.renderer.toneMapping =
      bypass || !this.composer ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
    this.renderer.toneMappingExposure = QUALITY_PROFILES[this.quality].exposure;
  }

  public isRuntimeBypassingPost(): boolean {
    return this.runtimeBypassPost;
  }

  public rebuild(quality: GraphicsQuality): void {
    this.quality = quality;
    const token = ++this.buildToken;
    const profile = QUALITY_PROFILES[quality];

    this.dynamicResScale = 1.0;
    this.runtimeBypassPost = false;
    this.clearComposer();

    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setPixelRatio(this.computeDpr(profile));
    this.renderer.setSize(w, h);

    // Always start with direct hardware ACES tone mapping so frames render immediately
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = profile.exposure;
    this.initialized = true;

    if (!profile.usePost || !this.supportsHalfFloat || this.forceDirectRender) {
      return;
    }

    void this.loadAndBuildComposer(quality, profile, w, h, token);
  }

  private async loadAndBuildComposer(
    quality: GraphicsQuality,
    profile: QualityProfile,
    w: number,
    h: number,
    token: number,
  ): Promise<void> {
    try {
      const pp = await import('postprocessing');
      if (this.disposed || token !== this.buildToken) return;

      const isWebGL2 = this.renderer.capabilities.isWebGL2;
      const composer = new pp.EffectComposer(this.renderer, {
        frameBufferType: THREE.HalfFloatType,
        multisampling: isWebGL2 && quality === 'ultra' ? 2 : 0,
      });
      composer.setSize(w, h);

      composer.addPass(new pp.RenderPass(this.scene, this.camera));

      let n8aoPass: N8AOPostPass | null = null;
      if (profile.useAO) {
        try {
          const { N8AOPostPass } = await import('n8ao');
          if (this.disposed || token !== this.buildToken) {
            composer.dispose();
            return;
          }
          n8aoPass = new N8AOPostPass(this.scene, this.camera, w, h);
          n8aoPass.configuration.aoRadius = 1.1;
          n8aoPass.configuration.distanceFalloff = 1.0;
          n8aoPass.configuration.intensity = 1.65;
          n8aoPass.configuration.halfRes = profile.aoHalfRes;
          n8aoPass.configuration.screenSpaceRadius = false;
          n8aoPass.setQualityMode('Medium');
          composer.addPass(n8aoPass);
        } catch (err) {
          console.warn('[PostProcessing] N8AO disabled due to init error:', err);
          n8aoPass = null;
        }
      }

      const bloomEffect = new pp.BloomEffect({
        mipmapBlur: true,
        resolutionScale: quality === 'ultra' ? 0.55 : 0.42,
        luminanceThreshold: 1.15,
        luminanceSmoothing: 0.2,
        intensity: this.bloomEnabled ? 0.42 : 0.0,
        radius: 0.52,
      });
      const gradeEffect = createGoldenHourGradeEffect(pp);
      const bcEffect = new pp.BrightnessContrastEffect({ brightness: 0.0, contrast: 0.045 });
      const hsEffect = new pp.HueSaturationEffect({ hue: 0.0, saturation: 0.08 });
      const vignetteEffect = new pp.VignetteEffect({ eskil: false, offset: 0.28, darkness: 0.26 });
      const toneEffect = new pp.ToneMappingEffect({ mode: pp.ToneMappingMode.ACES_FILMIC });

      let godRaysEffect: GodRaysEffect | null = null;
      let dofEffect: DepthOfFieldEffect | null = null;

      if (quality === 'ultra') {
        const effects1: Effect[] = [];
        if (profile.useGodRays) {
          godRaysEffect = new pp.GodRaysEffect(this.camera, this.sunMesh, {
            height: 320,
            density: 0.94,
            decay: 0.94,
            weight: 0.34,
            exposure: 0.3,
            samples: 36,
            clampMax: 0.85,
            blendFunction: pp.BlendFunction.SCREEN,
          });
          effects1.push(godRaysEffect);
        }
        effects1.push(bloomEffect);
        if (profile.dofMaxRadius > 0) {
          dofEffect = new pp.DepthOfFieldEffect(this.camera, {
            focusDistance: 0.025,
            focalLength: 0.032,
            bokehScale: 0.0,
            height: 360,
          });
          effects1.push(dofEffect);
        }
        composer.addPass(new pp.EffectPass(this.camera, ...effects1));
        const smaaEffect = new pp.SMAAEffect({ preset: pp.SMAAPreset.MEDIUM });
        composer.addPass(
          new pp.EffectPass(
            this.camera,
            gradeEffect,
            bcEffect,
            hsEffect,
            vignetteEffect,
            toneEffect,
            smaaEffect,
          ),
        );
      } else {
        composer.addPass(
          new pp.EffectPass(
            this.camera,
            bloomEffect,
            gradeEffect,
            bcEffect,
            hsEffect,
            vignetteEffect,
            toneEffect,
          ),
        );
      }

      if (this.disposed || token !== this.buildToken) {
        n8aoPass?.dispose();
        composer.dispose();
        return;
      }

      this.renderer.toneMapping = this.runtimeBypassPost
        ? THREE.ACESFilmicToneMapping
        : THREE.NoToneMapping;
      this.composer = composer;
      this.n8aoPass = n8aoPass;
      this.bloomEffect = bloomEffect;
      this.godRaysEffect = godRaysEffect;
      this.dofEffect = dofEffect;
      this.gradeEffect = gradeEffect;
    } catch (err) {
      console.warn('[PostProcessing] Falling back to direct WebGLRenderer:', err);
      this.clearComposer();
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = profile.exposure;
    }
  }

  public setBloomEnabled(enabled: boolean): void {
    this.bloomEnabled = enabled;
    if (this.bloomEffect) {
      this.bloomEffect.intensity = enabled ? 0.42 : 0.0;
    }
  }

  public setDofTarget(active: boolean, focusDistanceWorld = 3.2): void {
    const profile = QUALITY_PROFILES[this.quality];
    const target = active && profile.dofMaxRadius > 0 ? 1.0 : 0.0;
    this.dofStrength = THREE.MathUtils.lerp(this.dofStrength, target, 0.12);
    if (this.dofEffect) {
      this.dofEffect.bokehScale = this.dofStrength * 3.4 * profile.dofMaxRadius;
      const cocMat = this.dofEffect.circleOfConfusionMaterial as THREE.ShaderMaterial & {
        worldFocusDistance?: number;
      };
      if (cocMat && 'worldFocusDistance' in cocMat) {
        cocMat.worldFocusDistance = focusDistanceWorld;
      }
    }
  }

  public updateDayGrade(dayProgress: number): void {
    if (this.gradeEffect) {
      if (dayProgress < 0.55) {
        const t = dayProgress / 0.55;
        this.gradeEffect.setWarmth(
          THREE.MathUtils.lerp(0.055, 0.095, t),
          THREE.MathUtils.lerp(0.025, 0.045, t),
        );
      } else {
        const t = (dayProgress - 0.55) / 0.45;
        this.gradeEffect.setWarmth(
          THREE.MathUtils.lerp(0.095, 0.02, t),
          THREE.MathUtils.lerp(0.045, 0.095, t),
        );
      }
    }
    if (this.godRaysEffect) {
      const rayFactor = THREE.MathUtils.clamp(1.0 - dayProgress * 0.85, 0.15, 1.0);
      this.godRaysEffect.godRaysMaterial.uniforms.exposure.value = 0.34 * rayFactor;
    }
  }

  public resize(width: number, height: number): void {
    const profile = QUALITY_PROFILES[this.quality];
    this.renderer.setPixelRatio(this.computeDpr(profile));
    this.renderer.setSize(width, height);
    if (this.composer) {
      this.composer.setSize(width, height);
    }
  }

  public render(deltaSeconds: number): void {
    if (!this.initialized) return;
    if (
      this.composer &&
      QUALITY_PROFILES[this.quality].usePost &&
      !this.forceDirectRender &&
      !this.runtimeBypassPost
    ) {
      this.composer.render(deltaSeconds);
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  public getQuality(): GraphicsQuality {
    return this.quality;
  }

  private clearComposer(): void {
    if (this.n8aoPass) {
      this.n8aoPass.dispose();
      this.n8aoPass = null;
    }
    if (this.composer) {
      this.composer.dispose();
      this.composer = null;
    }
    this.bloomEffect = null;
    this.godRaysEffect = null;
    this.dofEffect = null;
    this.gradeEffect = null;
  }

  public dispose(): void {
    this.disposed = true;
    this.buildToken++;
    this.clearComposer();
  }
}
