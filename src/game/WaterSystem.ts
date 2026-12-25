import * as THREE from 'three';
import {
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
  public readonly excludeFromReflection: THREE.Object3D[] = [];
  private readonly reflectRT: THREE.WebGLRenderTarget;
  private readonly reflectCam = new THREE.PerspectiveCamera();
  private readonly clipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.01);
  private readonly texMatrix = new THREE.Matrix4();
  private readonly waterY = ORGANIC_POND_WATER_Y;
  private readonly pondWorldBox = new THREE.Box3(
    new THREE.Vector3(-11.5, ORGANIC_POND_WATER_Y - 0.6, -2.2),
    new THREE.Vector3(11.5, ORGANIC_POND_WATER_Y + 0.6, 14.2),
  );
  private readonly reflFrustum = new THREE.Frustum();
  private readonly projScreenMat = new THREE.Matrix4();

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

    // Subdivided grid pond plane with exact per-vertex signed distance to organic shoreline
    const geo = new THREE.PlaneGeometry(22.5, 16.0, 36, 30);
    geo.rotateX(-Math.PI / 2);
    geo.translate(0.0, 0.0, 6.0);

    const posAttr = geo.attributes.position as THREE.BufferAttribute;
    const sdAttr = new Float32Array(posAttr.count);
    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vz = posAttr.getZ(i);
      sdAttr[i] = signedDistToOrganicPond(vx, vz);
    }
    geo.setAttribute('aSignedDist', new THREE.BufferAttribute(sdAttr, 1));

    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        attribute float aSignedDist;
        uniform mat4 uTexMatrix;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec4 vReflUv;
        varying float vSignedDist;
        void main() {
          vUv = uv;
          vSignedDist = aSignedDist;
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
        varying float vSignedDist;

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
          if (vSignedDist > 0.48) discard;

          vec2 p = vWorldPos.xz;
          float eps = 0.06;
          float hC = waveHeight(p, uTime);
          float hR = waveHeight(p + vec2(eps, 0.0), uTime);
          float hU = waveHeight(p + vec2(0.0, eps), uTime);
          vec3 waveN = normalize(vec3((hC - hR) * 10.4, 1.0, (hC - hU) * 10.4));
          vec2 nUv1 = p * 0.24 + vec2(uTime * 0.032, -uTime * 0.022);
          vec2 nUv2 = p * 0.37 + vec2(-uTime * 0.026, uTime * 0.028);
          vec3 mapN1 = texture2D(uWaterNormalMap, nUv1).rgb * 2.0 - 1.0;
          vec3 mapN2 = texture2D(uWaterNormalMap, nUv2).rgb * 2.0 - 1.0;
          vec3 microN = normalize(vec3((mapN1.x + mapN2.x) * 0.14, 1.0, (mapN1.y + mapN2.y) * 0.14));
          vec3 N = normalize(waveN + vec3(microN.x, 0.0, microN.z) * 0.48);

          vec3 V = normalize(cameraPosition - vWorldPos + vec3(1e-5));
          vec3 L = normalize(uSunDir + vec3(1e-5));
          float NdotV = clamp(dot(N, V), 0.001, 1.0);
          float fresnel = 0.02 + 0.98 * pow(max(0.0001, 1.0 - NdotV), 4.2);

          // Exact organic shoreline depth from signed distance to asymmetric contour
          float depth = clamp(-vSignedDist / 3.2, 0.04, 1.0);
          float shoreFactor = clamp(1.0 - (-vSignedDist) / 1.4, 0.0, 1.0);

          // Soft organic underwater caustics on shallow muddy rim
          float c1 = abs(sin((p.x + N.x * 0.7) * 2.6 + uTime * 1.1) * cos((p.y + N.z * 0.7) * 2.3 - uTime * 0.95));
          float c2 = abs(sin((p.x - p.y) * 2.1 - uTime * 1.3));
          float caustic = smoothstep(0.55, 0.98, c1 * 0.65 + c2 * 0.45) * (1.0 - depth * 0.75) * 0.52;

          // Beer-Lambert shallow emerald-olive -> deep pond teal absorption
          vec3 shallowCol = vec3(0.12, 0.20, 0.13) + uSunColor * vec3(0.14, 0.13, 0.08) * caustic;
          vec3 deepCol = vec3(0.02, 0.072, 0.064);
          vec3 transmittance = exp(-vec3(1.8, 0.95, 1.25) * depth * 1.65);
          vec3 waterBody = mix(deepCol, shallowCol, transmittance.g);

          // Planar Mirror Reflection on Ultra, or lush tropical canopy Fresnel sky
          vec3 reflDir = reflect(-V, N);
          vec3 canopyTint = mix(vec3(0.09, 0.19, 0.11), uSkyColor * 0.78, smoothstep(0.0, 0.48, max(reflDir.y, 0.0)));
          vec3 reflCol = canopyTint;
          if (uHasReflection > 0.5 && vReflUv.w > 0.001) {
            vec2 projUv = vReflUv.xy / vReflUv.w;
            projUv += N.xz * (0.036 + 0.018 * depth);
            projUv = clamp(projUv, vec2(0.002), vec2(0.998));
            vec3 sampled = texture2D(uReflectMap, projUv).rgb;
            reflCol = mix(canopyTint, max(sampled, vec3(0.0)), 0.88);
          }

          // Sharp sun specular glint
          vec3 H = normalize(L + V + vec3(1e-5));
          float NdotH = max(dot(N, H), 0.0);
          float specBroad = pow(max(0.0001, NdotH), 42.0) * 0.36;
          float specSharp = pow(max(0.0001, NdotH), 260.0) * 2.8;

          // Subtle meniscus foam edge where water laps against muddy stones
          float foam = smoothstep(0.75, 0.98, shoreFactor) * 0.12;

          vec3 col = mix(waterBody, reflCol, clamp(0.16 + fresnel * 0.82, 0.0, 0.94));
          col += uSunColor * (specBroad + specSharp);
          col = mix(col, vec3(0.84, 0.82, 0.74), foam);

          float alpha = smoothstep(0.45, -0.28, vSignedDist) * 0.94;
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
    this.projScreenMat.multiplyMatrices(mainCam.projectionMatrix, mainCam.matrixWorldInverse);
    this.reflFrustum.setFromProjectionMatrix(this.projScreenMat);
    if (!this.reflFrustum.intersectsBox(this.pondWorldBox)) return;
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
    const prevExcludeVis = this.excludeFromReflection.map((obj) => obj.visible);

    try {
      this.mesh.visible = false;
      for (const obj of this.excludeFromReflection) obj.visible = false;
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
      this.excludeFromReflection.forEach((obj, i) => {
        obj.visible = prevExcludeVis[i];
      });
      this.mesh.visible = true;
    }
  }

  public dispose(): void {
    this.reflectRT.dispose();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
