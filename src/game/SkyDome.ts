import * as THREE from 'three';
import { WORLD_RADIUS } from './types';

/**
 * Procedural atmospheric sky dome with smooth Golden Hour -> Orange Sunset -> Purple Magrib transition,
 * descending glowing sun disc, soft drifting evening clouds, emerging stars, and glowing sunset fireflies.
 * Total cost: just 2 draw calls (SkyDome + Instanced Fireflies).
 */
export class SkyDome {
  public readonly group = new THREE.Group();
  public readonly sunDirection = new THREE.Vector3(0.4, 0.5, -0.75).normalize();

  private readonly skyUniforms: {
    uTime: { value: number };
    uDayProgress: { value: number };
    uSunDir: { value: THREE.Vector3 };
    uZenithColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uSunColor: { value: THREE.Color };
  };

  private readonly fireflies: THREE.InstancedMesh;
  private readonly fireflySeeds: {
    angle: number;
    radius: number;
    baseY: number;
    speed: number;
    phase: number;
  }[] = [];
  private readonly fireflyMat: THREE.MeshBasicMaterial;
  private readonly dummy = new THREE.Object3D();

  // Palette anchors
  private readonly zenithAfternoon = new THREE.Color(0x3a82c4);
  private readonly zenithSunset = new THREE.Color(0x6b3fa0);
  private readonly zenithMagrib = new THREE.Color(0x161032);

  private readonly horizonAfternoon = new THREE.Color(0xfcd299);
  private readonly horizonSunset = new THREE.Color(0xf97336);
  private readonly horizonMagrib = new THREE.Color(0x4c245e);

  constructor() {
    this.skyUniforms = {
      uTime: { value: 0 },
      uDayProgress: { value: 0 },
      uSunDir: { value: this.sunDirection.clone() },
      uZenithColor: { value: this.zenithAfternoon.clone() },
      uHorizonColor: { value: this.horizonAfternoon.clone() },
      uSunColor: { value: new THREE.Color(0xfff0c2) },
    };

    const skyGeo = new THREE.SphereGeometry(98, 28, 18);
    const skyMat = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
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
        varying vec3 vWorldDir;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float noise2d(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y, 0.0, 1.0);

          // Sky vertical gradient
          vec3 col = mix(uHorizonColor, uZenithColor, pow(h, 0.58));

          // Warm golden-orange scattering band near horizon
          float horizonBand = exp(-abs(dir.y) * 5.2);
          col += uSunColor * horizonBand * (0.28 - uDayProgress * 0.12);

          // Glowing descending sun disc & soft halo (triggers selective bloom!)
          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          float sunHalo = pow(sunDot, 12.0) * 0.52 + pow(sunDot, 96.0) * 0.9;
          float sunDisc = smoothstep(0.9972, 0.9992, sunDot) * 2.2;
          float sunVisible = smoothstep(-0.04, 0.04, dir.y);
          col += uSunColor * (sunHalo + sunDisc) * sunVisible * (1.0 - uDayProgress * 0.42);

          // Soft drifting evening clouds
          if (dir.y > 0.03) {
            vec2 cloudUv = dir.xz / (dir.y + 0.18) * 1.35;
            cloudUv.x += uTime * 0.014;
            cloudUv.y += uTime * 0.005;
            float c1 = noise2d(cloudUv * 2.2);
            float c2 = noise2d(cloudUv * 4.7 + 3.1);
            float cloud = smoothstep(0.54, 0.84, c1 * 0.65 + c2 * 0.35);
            cloud *= smoothstep(0.03, 0.22, dir.y) * smoothstep(0.95, 0.35, dir.y);

            vec3 cloudTint = mix(vec3(1.0, 0.92, 0.78), uSunColor * 1.15, 0.55);
            cloudTint = mix(cloudTint, vec3(0.45, 0.25, 0.52), smoothstep(0.65, 1.0, uDayProgress));
            col = mix(col, cloudTint, cloud * 0.55);
          }

          // Subtle twinkling first stars emerging at magrib
          float starFade = smoothstep(0.62, 0.98, uDayProgress) * smoothstep(0.18, 0.55, dir.y);
          if (starFade > 0.01) {
            vec2 starGrid = floor(dir.xz / max(0.25, dir.y) * 95.0);
            float rnd = hash21(starGrid);
            if (rnd > 0.992) {
              float twinkle = 0.55 + 0.45 * sin(uTime * 3.5 + rnd * 120.0);
              col += vec3(1.0, 0.96, 0.88) * starFade * twinkle * 1.35;
            }
          }

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    const skyMesh = new THREE.Mesh(skyGeo, skyMat);
    skyMesh.frustumCulled = false;
    this.group.add(skyMesh);

    // Golden dust motes / Magrib fireflies (kunang-kunang) in 1 draw call!
    const count = 48;
    const ffGeo = new THREE.OctahedronGeometry(0.055, 0);
    // Bright HDR-like color > 1.0 triggers clean selective bloom
    this.fireflyMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.8, 1.45, 0.55),
      transparent: true,
      opacity: 0.75,
    });
    this.fireflies = new THREE.InstancedMesh(ffGeo, this.fireflyMat, count);
    this.fireflies.frustumCulled = false;

    for (let i = 0; i < count; i++) {
      this.fireflySeeds.push({
        angle: Math.random() * Math.PI * 2,
        radius: 2.5 + Math.sqrt(Math.random()) * (WORLD_RADIUS - 3.5),
        baseY: 0.7 + Math.random() * 2.6,
        speed: 0.08 + Math.random() * 0.16,
        phase: Math.random() * Math.PI * 2,
      });
    }
    this.group.add(this.fireflies);
  }

  public update(elapsedTime: number, dayProgress: number, sunColor: THREE.Color): void {
    this.skyUniforms.uTime.value = elapsedTime;
    this.skyUniforms.uDayProgress.value = dayProgress;
    this.skyUniforms.uSunColor.value.copy(sunColor);

    // Lower the sun gracefully toward the horizon behind the lotus pond
    const elev = THREE.MathUtils.lerp(0.46, 0.045, dayProgress);
    const azimuth = THREE.MathUtils.lerp(-0.65, -1.18, dayProgress);
    this.sunDirection
      .set(Math.cos(azimuth) * Math.cos(elev), Math.sin(elev), Math.sin(azimuth) * Math.cos(elev))
      .normalize();
    this.skyUniforms.uSunDir.value.copy(this.sunDirection);

    if (dayProgress < 0.55) {
      const t = dayProgress / 0.55;
      this.skyUniforms.uZenithColor.value
        .copy(this.zenithAfternoon)
        .lerp(this.zenithSunset, t);
      this.skyUniforms.uHorizonColor.value
        .copy(this.horizonAfternoon)
        .lerp(this.horizonSunset, t);
    } else {
      const t = (dayProgress - 0.55) / 0.45;
      this.skyUniforms.uZenithColor.value
        .copy(this.zenithSunset)
        .lerp(this.zenithMagrib, t);
      this.skyUniforms.uHorizonColor.value
        .copy(this.horizonSunset)
        .lerp(this.horizonMagrib, t);
    }

    // Shift floating golden pollen into bright warm kunang-kunang (fireflies) near magrib!
    const ffIntensity = 1.2 + dayProgress * 1.4;
    this.fireflyMat.color.setRGB(
      1.35 * ffIntensity,
      (1.15 + dayProgress * 0.25) * ffIntensity,
      (0.45 - dayProgress * 0.18) * ffIntensity,
    );
    this.fireflyMat.opacity = 0.45 + dayProgress * 0.5;

    for (let i = 0; i < this.fireflySeeds.length; i++) {
      const s = this.fireflySeeds[i];
      const a = s.angle + elapsedTime * s.speed;
      const x = Math.cos(a) * s.radius + Math.sin(elapsedTime * 0.7 + s.phase) * 0.7;
      const z = Math.sin(a) * s.radius + Math.cos(elapsedTime * 0.6 + s.phase) * 0.7;
      const y = s.baseY + Math.sin(elapsedTime * 1.6 + s.phase) * 0.45;
      const pulse = 0.55 + 0.65 * Math.max(0, Math.sin(elapsedTime * 2.8 + s.phase * 2.0));

      this.dummy.position.set(x, y, z);
      this.dummy.rotation.set(0, elapsedTime + s.phase, 0);
      this.dummy.scale.setScalar(pulse * (0.75 + dayProgress * 0.65));
      this.dummy.updateMatrix();
      this.fireflies.setMatrixAt(i, this.dummy.matrix);
    }
    this.fireflies.instanceMatrix.needsUpdate = true;
  }
}
