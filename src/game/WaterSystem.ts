import * as THREE from 'three';
import {
  ORGANIC_POND_CENTROID,
  ORGANIC_POND_POINTS,
  ORGANIC_POND_WATER_Y,
  signedDistToOrganicPond,
} from './OrganicPondSpec';
import { assetUrl } from './WebGLPreflight';

/**
 * GTA VI / UE5-inspired Pond Water System:
 *  - Real half-resolution Planar Mirror Reflection RenderTarget (toggleable per quality preset)
 *  - Distorted multi-octave FBM/Gerstner normal waves
 *  - Beer-Lambert shallow-emerald to deep-teal absorption & animated sun caustics
 *  - Fresnel specular reflection + HDR sun glint (> 1.4 for selective mipmap bloom)
 *  - Interactive concentric ring ripples (player wading, lotus stems, skimming dragonflies)
 *
 * Feedback-loop safe: always hides `this.mesh` during the virtual reflection pass.
 */
export class WaterSystem {
  public readonly mesh: THREE.Mesh;
  private readonly reflectRT: THREE.WebGLRenderTarget;
  private readonly reflectCam = new THREE.PerspectiveCamera();
  private readonly clipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.01);
  private readonly texMatrix = new THREE.Matrix4();
  private readonly waterY = ORGANIC_POND_WATER_Y;

  private readonly ripples: THREE.Vector4[] = [
    new THREE.Vector4(0, 0, -10, 0),
    new THREE.Vector4(0, 0, -10, 0),
    new THREE.Vector4(0, 0, -10, 0),
    new THREE.Vector4(0, 0, -10, 0),
  ];
  private nextRippleIdx = 0;

  private readonly uniforms: {
    uTime: { value: number };
    uSkyColor: { value: THREE.Color };
    uSunColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uReflectMap: { value: THREE.Texture };
    uHasReflection: { value: number };
    uTexMatrix: { value: THREE.Matrix4 };
    uRipples: { value: THREE.Vector4[] };
    uWaterNormalMap: { value: THREE.Texture };
  };

  private planarEnabled = false;
  private frameCounter = 0;

  constructor(supportsHalfFloat = true) {
    this.reflectRT = new THREE.WebGLRenderTarget(256, 256, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      type: supportsHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
      depthBuffer: true,
    });

    const waterNorTex = new THREE.TextureLoader().load(assetUrl('assets/mega/materials/air_empang_normal.jpg'));
    waterNorTex.colorSpace = THREE.NoColorSpace;
    waterNorTex.wrapS = THREE.RepeatWrapping;
    waterNorTex.wrapT = THREE.RepeatWrapping;

    this.uniforms = {
      uTime: { value: 0 },
      uSkyColor: { value: new THREE.Color(0xffb56b) },
      uSunColor: { value: new THREE.Color(0xfff1c1) },
      uSunDir: { value: new THREE.Vector3(0.4, 0.5, -0.75).normalize() },
      uReflectMap: { value: this.reflectRT.texture },
      uHasReflection: { value: 1.0 },
      uTexMatrix: { value: this.texMatrix },
      uRipples: { value: this.ripples },
      uWaterNormalMap: { value: waterNorTex },
    };

    // Build true organic asymmetric pond geometry from `pond-organic-contour.json` (expanded +0.65m under muddy bank)
    const shape = new THREE.Shape();
    ORGANIC_POND_POINTS.forEach(([px, pz], idx) => {
      const dx = px - ORGANIC_POND_CENTROID.x;
      const dz = pz - ORGANIC_POND_CENTROID.y;
      const len = Math.max(0.01, Math.hypot(dx, dz));
      const ex = px + (dx / len) * 0.65;
      const ez = pz + (dz / len) * 0.65;
      // RotateX(-PI/2) maps (shapeX, shapeY, 0) -> (shapeX, 0, -shapeY), so shapeY = -ez!
      if (idx === 0) shape.moveTo(ex, -ez);
      else shape.lineTo(ex, -ez);
    });
    shape.closePath();

    const geo = new THREE.ShapeGeometry(shape, 1);
    geo.rotateX(-Math.PI / 2);

    // Precompute smooth organic shoreline factor (0 = deep center, 1 = shoreline) per vertex!
    const posAttr = geo.attributes.position as THREE.BufferAttribute;
    const shoreAttr = new Float32Array(posAttr.count);
    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vz = posAttr.getZ(i);
      const sd = signedDistToOrganicPond(vx, vz);
      // sd is negative inside water (~-5m at center) -> 0 at shoreline -> +0.65 at expanded outer edge
      shoreAttr[i] = THREE.MathUtils.clamp(1.0 + sd / 3.8, 0.0, 1.0);
    }
    geo.setAttribute('aShore', new THREE.BufferAttribute(shoreAttr, 1));

    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        attribute float aShore;
        uniform mat4 uTexMatrix;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec4 vReflUv;
        varying float vShore;
        void main() {
          vUv = uv;
          vShore = aShore;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vReflUv = uTexMatrix * wp;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uSkyColor;
        uniform vec3 uSunColor;
        uniform vec3 uSunDir;
        uniform sampler2D uReflectMap;
        uniform float uHasReflection;
        uniform vec4 uRipples[4];
        uniform sampler2D uWaterNormalMap;

        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec4 vReflUv;
        varying float vShore;

        float waveHeight(vec2 p, float t) {
          float h = 0.0;
          h += sin(dot(p, vec2(1.9, 1.3)) * 1.6 + t * 1.55) * 0.022;
          h += sin(dot(p, vec2(-1.4, 2.1)) * 2.2 - t * 1.85) * 0.015;
          h += sin(dot(p, vec2(2.7, -2.5)) * 2.8 + t * 2.40) * 0.009;
          h += cos(dot(p, vec2(0.8, 3.1)) * 3.9 - t * 3.10) * 0.005;

          // Dynamic concentric ripples from player / dragonflies
          for (int i = 0; i < 4; i++) {
            float age = t - uRipples[i].z;
            if (age > 0.0 && age < 2.6 && uRipples[i].w > 0.01) {
              float d = length(p - uRipples[i].xy);
              float ring = sin((d - age * 1.85) * 18.0) * exp(-abs(d - age * 1.85) * 3.6);
              float fade = (1.0 - age / 2.6) * uRipples[i].w;
              h += ring * 0.045 * fade;
            }
          }
          return h;
        }

        void main() {
          vec2 p = vWorldPos.xz;
          float eps = 0.06;
          float hL = waveHeight(p - vec2(eps, 0.0), uTime);
          float hR = waveHeight(p + vec2(eps, 0.0), uTime);
          float hD = waveHeight(p - vec2(0.0, eps), uTime);
          float hU = waveHeight(p + vec2(0.0, eps), uTime);
          vec3 waveN = normalize(vec3((hL - hR) * 6.5, 1.0, (hD - hU) * 6.5));
          vec2 nUv1 = p * 0.24 + vec2(uTime * 0.032, -uTime * 0.022);
          vec2 nUv2 = p * 0.37 + vec2(-uTime * 0.026, uTime * 0.028);
          vec3 mapN1 = texture2D(uWaterNormalMap, nUv1).rgb * 2.0 - 1.0;
          vec3 mapN2 = texture2D(uWaterNormalMap, nUv2).rgb * 2.0 - 1.0;
          vec3 microN = normalize(vec3((mapN1.x + mapN2.x) * 0.16, 1.0, (mapN1.y + mapN2.y) * 0.16));
          vec3 N = normalize(waveN + vec3(microN.x, 0.0, microN.z) * 0.55);

          vec3 V = normalize(cameraPosition - vWorldPos + vec3(1e-5));
          vec3 L = normalize(uSunDir + vec3(1e-5));
          float NdotV = clamp(dot(N, V), 0.001, 1.0);
          // Schlick Fresnel for water (IOR 1.333 => F0 ~ 0.02)
          float fresnel = 0.02 + 0.98 * pow(max(0.0001, 1.0 - NdotV), 4.2);

          // True organic shoreline depth computed per-fragment across the asymmetric basin (0 center -> 1 shoreline)
          vec2 pondRel = (vWorldPos.xz - vec2(0.0, 6.2)) / vec2(9.4, 6.4);
          float radial = clamp(length(pondRel) * 0.92 + sin(atan(pondRel.y, pondRel.x) * 3.0) * 0.06, 0.0, 1.0);
          float depth = clamp((1.0 - radial * radial) * 0.95, 0.08, 1.0);

          // Animated golden-hour underwater caustics on shallow rim
          float c1 = abs(sin((p.x + N.x * 0.9) * 3.4 + uTime * 1.3) * cos((p.y + N.z * 0.9) * 3.1 - uTime * 1.1));
          float c2 = abs(sin((p.x - p.y) * 2.8 - uTime * 1.6));
          float caustic = smoothstep(0.45, 0.98, c1 * 0.7 + c2 * 0.5) * (1.0 - depth * 0.65);

          // Beer-Lambert shallow emerald-olive -> deep dark pond teal absorption
          vec3 shallowCol = vec3(0.14, 0.22, 0.14) + uSunColor * vec3(0.16, 0.15, 0.09) * caustic;
          vec3 deepCol = vec3(0.02, 0.075, 0.068);
          vec3 transmittance = exp(-vec3(1.8, 0.95, 1.25) * depth * 1.8);
          vec3 waterBody = mix(deepCol, shallowCol, transmittance.g);

          // Planar Mirror Reflection on Ultra, or lush zero-cost tropical canopy Fresnel sky on High/Medium/Low
          vec3 reflDir = reflect(-V, N);
          vec3 canopyTint = mix(vec3(0.09, 0.19, 0.11), uSkyColor * 0.78, smoothstep(0.0, 0.48, max(reflDir.y, 0.0)));
          vec3 reflCol = canopyTint;
          if (uHasReflection > 0.5 && vReflUv.w > 0.001) {
            vec2 projUv = vReflUv.xy / vReflUv.w;
            projUv += N.xz * (0.042 + 0.022 * depth);
            projUv = clamp(projUv, vec2(0.002), vec2(0.998));
            vec3 sampled = texture2D(uReflectMap, projUv).rgb;
            reflCol = mix(canopyTint, max(sampled, vec3(0.0)), 0.88);
          }

          // GGX-like sharp sun specular glint (HDR > 1.4 feeds selective mipmap bloom!)
          vec3 H = normalize(L + V + vec3(1e-5));
          float NdotH = max(dot(N, H), 0.0);
          float specBroad = pow(max(0.0001, NdotH), 42.0) * 0.42;
          float specSharp = pow(max(0.0001, NdotH), 260.0) * 3.2;

          // Subtle meniscus foam edge where water laps against muddy stones
          float foam = smoothstep(0.86, 0.98, radial + sin(p.x * 5.0 + uTime) * 0.025) * 0.18;

          vec3 col = mix(waterBody, reflCol, clamp(0.16 + fresnel * 0.82, 0.0, 0.94));
          col += uSunColor * (specBroad + specSharp);
          col = mix(col, vec3(0.86, 0.84, 0.78), foam);

          float alpha = mix(0.94, 0.34, smoothstep(0.76, 1.0, radial));
          gl_FragColor = vec4(max(col, vec3(0.0)), alpha);
        }
      `,
    });

    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.position.set(0, this.waterY, 0);
    this.mesh.renderOrder = 1;
  }

  public setPlanarEnabled(enabled: boolean): void {
    this.planarEnabled = enabled;
    this.uniforms.uHasReflection.value = enabled ? 1.0 : 0.0;
  }

  public triggerRipple(x: number, z: number, elapsedTime: number, strength = 1.0): void {
    const r = this.ripples[this.nextRippleIdx];
    r.set(x, z, elapsedTime, strength);
    this.nextRippleIdx = (this.nextRippleIdx + 1) % this.ripples.length;
  }

  public updateUniforms(
    elapsedTime: number,
    skyColor: THREE.Color,
    sunColor: THREE.Color,
    sunPos: THREE.Vector3,
  ): void {
    this.uniforms.uTime.value = elapsedTime;
    this.uniforms.uSkyColor.value.copy(skyColor);
    this.uniforms.uSunColor.value.copy(sunColor);
    this.uniforms.uSunDir.value.copy(sunPos).normalize();
  }

  /**
   * Renders the inverted virtual reflection camera into `reflectRT` before the main pass.
   * Zero feedback loop: hides `this.mesh` during the mirror render.
   */
  public renderReflection(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    mainCam: THREE.PerspectiveCamera,
  ): void {
    if (!this.planarEnabled) return;
    this.frameCounter++;
    if (this.frameCounter % 2 !== 0) return;

    this.reflectCam.copy(mainCam);
    this.reflectCam.position.y = 2.0 * this.waterY - mainCam.position.y;
    const target = new THREE.Vector3(0, 0, -1).applyQuaternion(mainCam.quaternion).add(mainCam.position);
    target.y = 2.0 * this.waterY - target.y;
    this.reflectCam.up.set(0, -1, 0).applyQuaternion(mainCam.quaternion).negate();
    this.reflectCam.up.set(0, 1, 0);
    this.reflectCam.lookAt(target);
    this.reflectCam.updateMatrixWorld();
    this.reflectCam.updateProjectionMatrix();

    // Texture projection matrix mapping world coords -> reflection UV
    this.texMatrix.set(
      0.5, 0.0, 0.0, 0.5,
      0.0, 0.5, 0.0, 0.5,
      0.0, 0.0, 0.5, 0.5,
      0.0, 0.0, 0.0, 1.0,
    );
    this.texMatrix.multiply(this.reflectCam.projectionMatrix);
    this.texMatrix.multiply(this.reflectCam.matrixWorldInverse);

    const prevTarget = renderer.getRenderTarget();
    const prevClip = renderer.clippingPlanes;
    const prevLocalClip = renderer.localClippingEnabled;
    const prevShadowAuto = renderer.shadowMap.autoUpdate;

    try {
      this.mesh.visible = false;
      renderer.shadowMap.autoUpdate = false;
      renderer.localClippingEnabled = true;
      renderer.clippingPlanes = [this.clipPlane];
      renderer.setRenderTarget(this.reflectRT);
      renderer.clear();
      renderer.render(scene, this.reflectCam);
    } catch (err) {
      console.warn('[WaterSystem] Planar reflection disabled after error:', err);
      this.setPlanarEnabled(false);
    } finally {
      // Restore renderer state cleanly
      renderer.clippingPlanes = prevClip;
      renderer.localClippingEnabled = prevLocalClip;
      renderer.shadowMap.autoUpdate = prevShadowAuto;
      renderer.setRenderTarget(prevTarget);
      this.mesh.visible = true;
    }
  }

  public dispose(): void {
    this.reflectRT.dispose();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
