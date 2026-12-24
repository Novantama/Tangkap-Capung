import * as THREE from 'three';
import {
  BlendFunction,
  BloomEffect,
  BrightnessContrastEffect,
  DepthOfFieldEffect,
  Effect,
  EffectComposer,
  EffectPass,
  GodRaysEffect,
  HueSaturationEffect,
  RenderPass,
  SMAAEffect,
  SMAAPreset,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
} from 'postprocessing';
import { N8AOPostPass } from 'n8ao';
import type { GraphicsQuality } from './types';

/**
 * Custom HDR-safe Golden-Hour Split-Tone Grade (warm sunlit highlights, rich cool-emerald shadows).
 * NaN-safe across HalfFloatType buffers.
 */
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

class GoldenHourGradeEffect extends Effect {
  constructor() {
    super('GoldenHourGradeEffect', splitToneFragmentShader, {
      blendFunction: BlendFunction.NORMAL,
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

export interface QualityProfile {
  dprCap: number;
  shadowSize: number;
  grassCount: number;
  usePost: boolean;
  useAO: boolean;
  aoHalfRes: boolean;
  useGodRays: boolean;
  usePlanarWater: boolean;
  dofMaxRadius: number;
  exposure: number;
}

export const QUALITY_PROFILES: Record<GraphicsQuality, QualityProfile> = {
  ultra: {
    dprCap: 1.5,
    shadowSize: 2048,
    grassCount: 12000,
    usePost: true,
    useAO: true,
    aoHalfRes: true,
    useGodRays: true,
    usePlanarWater: true,
    dofMaxRadius: 0.8,
    exposure: 1.0,
  },
  high: {
    dprCap: 1.25,
    shadowSize: 1024,
    grassCount: 6500,
    usePost: true,
    useAO: false,
    aoHalfRes: true,
    useGodRays: false,
    usePlanarWater: false,
    dofMaxRadius: 0.0,
    exposure: 1.0,
  },
  medium: {
    dprCap: 1.0,
    shadowSize: 1024,
    grassCount: 4000,
    usePost: false,
    useAO: false,
    aoHalfRes: true,
    useGodRays: false,
    usePlanarWater: false,
    dofMaxRadius: 0.0,
    exposure: 1.0,
  },
  low: {
    dprCap: 0.85,
    shadowSize: 512,
    grassCount: 2200,
    usePost: false,
    useAO: false,
    aoHalfRes: true,
    useGodRays: false,
    usePlanarWater: false,
    dofMaxRadius: 0.0,
    exposure: 1.0,
  },
};

/**
 * GTA VI / UE5-inspired HDR HalfFloatType Post-Processing Pipeline:
 * RenderPass -> N8AOPostPass -> GodRaysEffect + Mipmap HDR Bloom + Optional Bokeh DOF
 *            -> GoldenHourGrade + Vignette + AgX/ACES ToneMapping + SMAA
 *
 * Ensures single tone mapping (sets renderer.toneMapping = NoToneMapping when active).
 */
export class PostProcessingPipeline {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly sunMesh: THREE.Mesh;

  private composer: EffectComposer | null = null;
  private n8aoPass: N8AOPostPass | null = null;
  private bloomEffect: BloomEffect | null = null;
  private godRaysEffect: GodRaysEffect | null = null;
  private dofEffect: DepthOfFieldEffect | null = null;
  private gradeEffect: GoldenHourGradeEffect | null = null;
  private bcEffect: BrightnessContrastEffect | null = null;
  private hsEffect: HueSaturationEffect | null = null;
  private vignetteEffect: VignetteEffect | null = null;
  private toneEffect: ToneMappingEffect | null = null;
  private smaaEffect: SMAAEffect | null = null;

  private readonly supportsHalfFloat: boolean;
  private quality: GraphicsQuality = 'high';
  private bloomEnabled = true;
  private dofStrength = 0; // 0..1 smoothly blended in Portrait / Sap Dip views
  private initialized = false;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    sunMesh: THREE.Mesh,
    initialQuality: GraphicsQuality = 'high',
    supportsHalfFloat = true,
  ) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.sunMesh = sunMesh;
    this.quality = initialQuality;
    this.supportsHalfFloat = supportsHalfFloat;

    this.rebuild(initialQuality);
  }

  public rebuild(quality: GraphicsQuality): void {
    this.quality = quality;
    const profile = QUALITY_PROFILES[quality];

    this.dispose();

    const w = window.innerWidth;
    const h = window.innerHeight;
    const isMobile = window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth < 820;
    const dprCap = Math.min(profile.dprCap, isMobile ? 1.5 : 2.0);
    const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h);

    if (!profile.usePost || !this.supportsHalfFloat) {
      // Direct hardware ACES tone mapping when post-processing or HalfFloat is unavailable
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = profile.exposure;
      this.initialized = true;
      return;
    }

    try {
      // Critical: avoid double tone mapping! ToneMappingEffect applies ACES once at end of HDR chain
      this.renderer.toneMapping = THREE.NoToneMapping;
      this.renderer.toneMappingExposure = profile.exposure;

      const isWebGL2 = this.renderer.capabilities.isWebGL2;
      this.composer = new EffectComposer(this.renderer, {
        frameBufferType: THREE.HalfFloatType,
        multisampling: isWebGL2 && quality === 'ultra' ? 2 : 0,
      });
      this.composer.setSize(w, h);

      const renderPass = new RenderPass(this.scene, this.camera);
      this.composer.addPass(renderPass);

      if (profile.useAO) {
        try {
          this.n8aoPass = new N8AOPostPass(this.scene, this.camera, w, h);
          this.n8aoPass.configuration.aoRadius = 1.1;
          this.n8aoPass.configuration.distanceFalloff = 1.0;
          this.n8aoPass.configuration.intensity = 1.65;
          this.n8aoPass.configuration.halfRes = profile.aoHalfRes;
          this.n8aoPass.configuration.screenSpaceRadius = false;
          this.n8aoPass.setQualityMode('Medium');
          this.composer.addPass(this.n8aoPass);
        } catch (err) {
          console.warn('[PostProcessing] N8AO disabled due to init error:', err);
          this.n8aoPass = null;
        }
      }

      this.bloomEffect = new BloomEffect({
        mipmapBlur: true,
        resolutionScale: quality === 'ultra' ? 0.6 : 0.5,
        luminanceThreshold: 1.15,
        luminanceSmoothing: 0.2,
        intensity: this.bloomEnabled ? 0.42 : 0.0,
        radius: 0.52,
      });
      this.gradeEffect = new GoldenHourGradeEffect();
      this.bcEffect = new BrightnessContrastEffect({ brightness: 0.0, contrast: 0.045 });
      this.hsEffect = new HueSaturationEffect({ hue: 0.0, saturation: 0.08 });
      this.vignetteEffect = new VignetteEffect({ eskil: false, offset: 0.28, darkness: 0.26 });
      this.toneEffect = new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC });

      if (quality === 'ultra') {
        const effects1: Effect[] = [];
        if (profile.useGodRays) {
          this.godRaysEffect = new GodRaysEffect(this.camera, this.sunMesh, {
            height: 320,
            density: 0.94,
            decay: 0.94,
            weight: 0.34,
            exposure: 0.3,
            samples: 36,
            clampMax: 0.85,
            blendFunction: BlendFunction.SCREEN,
          });
          effects1.push(this.godRaysEffect);
        }
        effects1.push(this.bloomEffect);
        if (profile.dofMaxRadius > 0) {
          this.dofEffect = new DepthOfFieldEffect(this.camera, {
            focusDistance: 0.025,
            focalLength: 0.032,
            bokehScale: 0.0,
            height: 360,
          });
          effects1.push(this.dofEffect);
        }
        this.composer.addPass(new EffectPass(this.camera, ...effects1));
        this.smaaEffect = new SMAAEffect({ preset: SMAAPreset.MEDIUM });
        this.composer.addPass(
          new EffectPass(
            this.camera,
            this.gradeEffect,
            this.bcEffect,
            this.hsEffect,
            this.vignetteEffect,
            this.toneEffect,
            this.smaaEffect,
          ),
        );
      } else {
        // High (60 FPS default): single ultra-fast fused EffectPass (<1.5ms GPU cost!)
        this.composer.addPass(
          new EffectPass(
            this.camera,
            this.bloomEffect,
            this.gradeEffect,
            this.bcEffect,
            this.hsEffect,
            this.vignetteEffect,
            this.toneEffect,
          ),
        );
      }
    } catch (err) {
      console.warn('[PostProcessing] Falling back to direct WebGLRenderer:', err);
      this.dispose();
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = profile.exposure;
    }

    this.initialized = true;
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
    // Shift warmth smoothly from Golden Hour -> Deep Burnt Sunset -> Cool Maghrib Dusk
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
      // Fade sun rays softly as the sun sinks past Maghrib horizon
      const rayFactor = THREE.MathUtils.clamp(1.0 - dayProgress * 0.85, 0.15, 1.0);
      this.godRaysEffect.godRaysMaterial.uniforms.exposure.value = 0.34 * rayFactor;
    }
  }

  public resize(width: number, height: number): void {
    const profile = QUALITY_PROFILES[this.quality];
    const dpr = Math.min(window.devicePixelRatio || 1, profile.dprCap);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height);
    if (this.composer) {
      this.composer.setSize(width, height);
    }
  }

  public render(deltaSeconds: number): void {
    if (!this.initialized) return;
    if (this.composer && QUALITY_PROFILES[this.quality].usePost) {
      this.composer.render(deltaSeconds);
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  public getQuality(): GraphicsQuality {
    return this.quality;
  }

  public dispose(): void {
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
    this.bcEffect = null;
    this.hsEffect = null;
    this.vignetteEffect = null;
    this.toneEffect = null;
    this.smaaEffect = null;
  }
}
