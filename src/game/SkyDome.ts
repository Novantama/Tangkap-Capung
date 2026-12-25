import * as THREE from 'three';
import { assetUrl } from './WebGLPreflight';

/**
 * Physical Rayleigh + Mie Atmospheric SkyDome with:
 *  - Horizon-to-zenith sunset scattering gradient (16:00 Golden Hour -> 17:15 Sunset -> 18:00 Maghrib)
 *  - 3D-projected volumetric FBM cumulus clouds with warm Mie silver-lining forward scattering
 *  - Dedicated HDR `sunMesh` exposed directly to `postprocessing`'s `GodRaysEffect`
 *  - Twinkling evening stars fading in smoothly after sunset
 */
export class SkyDome {
  public readonly group = new THREE.Group();
  public readonly sunMesh: THREE.Mesh;
  public readonly starsPoints: THREE.Points;

  private readonly uniforms: {
    uTime: { value: number };
    uDayProgress: { value: number };
    uSunDir: { value: THREE.Vector3 };
    uZenithColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uSunColor: { value: THREE.Color };
    uCloudTint: { value: THREE.Color };
  };

  private readonly starsMat: THREE.PointsMaterial;
  private readonly sunMat: THREE.MeshBasicMaterial;
  private readonly panoUniforms: {
    uMap: { value: THREE.Texture };
    uTint: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uOpacity: { value: number };
  };
  private readonly sunDirTmp = new THREE.Vector3();

  private readonly zenAfternoon = new THREE.Color(0x2d6cb5);
  private readonly zenSunset = new THREE.Color(0x3a2d6b);
  private readonly zenMagrib = new THREE.Color(0x0d102c);

  private readonly horAfternoon = new THREE.Color(0xf6cf95);
  private readonly horSunset = new THREE.Color(0xfc7e38);
  private readonly horMagrib = new THREE.Color(0x47255c);

  private readonly cloudAfternoon = new THREE.Color(0xfff5e4);
  private readonly cloudSunset = new THREE.Color(0xff9f5c);
  private readonly cloudMagrib = new THREE.Color(0x523468);

  constructor() {
    this.uniforms = {
      uTime: { value: 0 },
      uDayProgress: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.42, 0.36, -0.83).normalize() },
      uZenithColor: { value: this.zenAfternoon.clone() },
      uHorizonColor: { value: this.horAfternoon.clone() },
      uSunColor: { value: new THREE.Color(0xffe7b8) },
      uCloudTint: { value: this.cloudAfternoon.clone() },
    };

    const skyGeo = new THREE.SphereGeometry(128, 48, 28);
    const skyMat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uDayProgress;
        uniform vec3 uSunDir;
        uniform vec3 uZenithColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunColor;
        uniform vec3 uCloudTint;
        varying vec3 vWorldDir;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash21(i + vec2(0.0, 0.0)), hash21(i + vec2(1.0, 0.0)), u.x),
            mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.52;
          mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
          for (int i = 0; i < 5; i++) {
            v += a * noise(p);
            p = rot * p * 2.04 + vec2(1.7, 9.2);
            a *= 0.48;
          }
          return v;
        }

        void main() {
          vec3 dir = normalize(vWorldDir + vec3(1e-5));
          vec3 sunDir = normalize(uSunDir + vec3(1e-5));
          float elev = max(dir.y, 0.0);

          // Physical Rayleigh sky gradient
          float horizonBand = pow(max(0.0001, 1.0 - elev), 3.2);
          vec3 sky = mix(uZenithColor, uHorizonColor, pow(max(0.0001, 1.0 - elev), 1.65));

          // Mie forward scattering glow around the sun
          float sunDot = clamp(dot(dir, sunDir), 0.0, 1.0);
          float mieWide = pow(max(0.0001, sunDot), 6.0) * 0.48 * (0.45 + 0.55 * horizonBand);
          float mieTight = pow(max(0.0001, sunDot), 48.0) * 0.95;
          float sunDisc = smoothstep(0.9986, 0.9996, sunDot) * 2.8;
          sky += uSunColor * (mieWide + mieTight + sunDisc) * (1.0 - uDayProgress * 0.35);

          // Horizon warm atmospheric belt
          float belt = exp(-elev * 7.5) * (0.4 + 0.6 * sunDot);
          sky += mix(uHorizonColor, uSunColor, 0.55) * belt * 0.36;

          // 3D-projected Volumetric FBM Clouds with silver-lining rim
          if (dir.y > 0.03) {
            vec2 cloudUv = dir.xz / (dir.y + 0.19) * 1.15;
            cloudUv += vec2(uTime * 0.009, uTime * 0.004);
            float n1 = fbm(cloudUv);
            float n2 = fbm(cloudUv + sunDir.xz * 0.18);
            float density = smoothstep(0.46, 0.80, n1);
            float litEdge = clamp((n1 - n2) * 3.2 + 0.48, 0.0, 1.0);
            float silverLining = pow(max(0.0001, sunDot), 10.0) * (1.0 - density * 0.45) * 1.15;
            float fade = smoothstep(0.03, 0.24, dir.y);

            vec3 cloudShadow = mix(uZenithColor * 0.62, uCloudTint * 0.55, 0.42);
            vec3 cloudBright = uCloudTint * 1.18 + uSunColor * silverLining * 0.7;
            vec3 cloudCol = mix(cloudShadow, cloudBright, litEdge);
            sky = mix(sky, cloudCol, density * fade * 0.78);
          } else {
            // Below horizon bounce blends smoothly with distant fog
            sky = mix(uHorizonColor * 0.72, uZenithColor * 0.25, clamp(-dir.y * 2.5, 0.0, 1.0));
          }

          gl_FragColor = vec4(max(sky, vec3(0.0)), 1.0);
        }
      `,
    });
    const skyMesh = new THREE.Mesh(skyGeo, skyMat);
    skyMesh.frustumCulled = false;
    this.group.add(skyMesh);

    // 360° 1990s Indonesian Kampung Horizon Panorama Cylinder (MirroredRepeat eliminates seam!)
    const panoTex = new THREE.TextureLoader().load(assetUrl('assets/ultimate/surfaces/01_kampung_horizon_pano.jpg'));
    panoTex.colorSpace = THREE.SRGBColorSpace;
    panoTex.wrapS = THREE.MirroredRepeatWrapping;
    panoTex.wrapT = THREE.ClampToEdgeWrapping;
    panoTex.repeat.set(2, 1);
    panoTex.anisotropy = 4;

    this.panoUniforms = {
      uMap: { value: panoTex },
      uTint: { value: new THREE.Color(0xffe8cc) },
      uHorizonColor: this.uniforms.uHorizonColor,
      uOpacity: { value: 0.92 },
    };

    const panoGeo = new THREE.CylinderGeometry(92, 92, 24, 64, 1, true);
    const panoMat = new THREE.ShaderMaterial({
      uniforms: this.panoUniforms,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      fog: false,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform vec3 uTint;
        uniform vec3 uHorizonColor;
        uniform float uOpacity;
        varying vec2 vUv;
        void main() {
          vec3 col = texture2D(uMap, vUv).rgb * uTint;
          // Trim blurry stretched bottom strip & blend treeline into Rayleigh sunset haze
          float topFade = smoothstep(0.94, 0.56, vUv.y);
          float bottomFade = smoothstep(0.22, 0.40, vUv.y);
          col = mix(col, uHorizonColor * 0.82, 0.34 + (1.0 - topFade) * 0.25);
          float alpha = topFade * bottomFade * uOpacity;
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(max(col, vec3(0.0)), alpha);
        }
      `,
    });
    const panoMesh = new THREE.Mesh(panoGeo, panoMat);
    panoMesh.position.y = 4.2;
    panoMesh.renderOrder = -1;
    panoMesh.frustumCulled = false;
    this.group.add(panoMesh);

    // Dedicated HDR Sun Disc Mesh feeding pmndrs/postprocessing GodRaysEffect
    const sunGeo = new THREE.SphereGeometry(5.6, 20, 16);
    this.sunMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.4, 1.9, 1.15),
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    });
    this.sunMesh = new THREE.Mesh(sunGeo, this.sunMat);
    this.sunMesh.frustumCulled = false;
    this.group.add(this.sunMesh);

    // Evening Maghrib stars (deterministic pseudo-random sphere)
    const starCount = 420;
    const starPos = new Float32Array(starCount * 3);
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < starCount; i++) {
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(0.18 + rand() * 0.82);
      const r = 118;
      starPos[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
      starPos[i * 3 + 1] = Math.cos(phi) * r;
      starPos[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const sc = document.createElement('canvas');
    sc.width = 32;
    sc.height = 32;
    const sctx = sc.getContext('2d')!;
    const sg = sctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    sg.addColorStop(0.0, 'rgba(255,255,255,1.0)');
    sg.addColorStop(0.35, 'rgba(235,244,255,0.65)');
    sg.addColorStop(1.0, 'rgba(235,244,255,0.0)');
    sctx.fillStyle = sg;
    sctx.fillRect(0, 0, 32, 32);
    const starTex = new THREE.CanvasTexture(sc);
    starTex.colorSpace = THREE.SRGBColorSpace;

    this.starsMat = new THREE.PointsMaterial({
      map: starTex,
      color: 0xeef4ff,
      size: 0.85,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    this.starsPoints = new THREE.Points(starGeo, this.starsMat);
    this.group.add(this.starsPoints);
  }

  public update(
    elapsedTime: number,
    dayProgress: number,
    sunPos: THREE.Vector3,
    sunColor: THREE.Color,
  ): void {
    this.uniforms.uTime.value = elapsedTime;
    this.uniforms.uDayProgress.value = dayProgress;
    this.sunDirTmp.copy(sunPos).normalize();
    this.uniforms.uSunDir.value.copy(this.sunDirTmp);
    this.uniforms.uSunColor.value.copy(sunColor);

    if (dayProgress < 0.55) {
      const t = dayProgress / 0.55;
      this.uniforms.uZenithColor.value.copy(this.zenAfternoon).lerp(this.zenSunset, t);
      this.uniforms.uHorizonColor.value.copy(this.horAfternoon).lerp(this.horSunset, t);
      this.uniforms.uCloudTint.value.copy(this.cloudAfternoon).lerp(this.cloudSunset, t);
    } else {
      const t = (dayProgress - 0.55) / 0.45;
      this.uniforms.uZenithColor.value.copy(this.zenSunset).lerp(this.zenMagrib, t);
      this.uniforms.uHorizonColor.value.copy(this.horSunset).lerp(this.horMagrib, t);
      this.uniforms.uCloudTint.value.copy(this.cloudSunset).lerp(this.cloudMagrib, t);
    }

    // Position physical sun mesh along the ray direction (used directly by GodRaysEffect)
    this.sunMesh.position.copy(this.sunDirTmp).multiplyScalar(102);
    const hdrBoost = THREE.MathUtils.lerp(2.6, 0.9, dayProgress);
    this.sunMat.color.setRGB(
      sunColor.r * hdrBoost,
      sunColor.g * hdrBoost * 0.92,
      sunColor.b * hdrBoost * 0.78,
    );
    this.sunMat.opacity = THREE.MathUtils.clamp(1.0 - dayProgress * 0.65, 0.15, 1.0);

    // Stars gently emerge past golden sunset into twilight Maghrib
    this.starsMat.opacity = THREE.MathUtils.smoothstep(dayProgress, 0.52, 0.96) * 0.88;

    // Tint the 1990s kampung horizon panorama smoothly from Golden Hour -> Sunset -> Maghrib dusk
    if (dayProgress < 0.55) {
      const t = dayProgress / 0.55;
      this.panoUniforms.uTint.value.setRGB(
        THREE.MathUtils.lerp(1.04, 1.08, t),
        THREE.MathUtils.lerp(0.96, 0.72, t),
        THREE.MathUtils.lerp(0.86, 0.54, t),
      );
    } else {
      const t = (dayProgress - 0.55) / 0.45;
      this.panoUniforms.uTint.value.setRGB(
        THREE.MathUtils.lerp(1.08, 0.42, t),
        THREE.MathUtils.lerp(0.72, 0.28, t),
        THREE.MathUtils.lerp(0.54, 0.52, t),
      );
    }
  }
}
