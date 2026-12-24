import * as THREE from 'three';
import { getTerrainHeight } from './Environment';
import { POND_CENTER, POND_RADIUS, TREE_POS, WORLD_RADIUS } from './types';

const MAX_BLADES = 22000;

/**
 * Ultra-Dense Meadow Grass System (1 Draw Call via InstancedMesh):
 *  - 7-vertex curved segmented tapered blade (3 height segments + natural arch)
 *  - 2D travelling wind-gust waves + subtle high-frequency flutter
 *  - Golden-Hour Subsurface Scattering (SSS) back-lit translucency
 *  - Root Ambient Occlusion darkening & lush biome tint variation
 *  - Smooth interactive radial bend away from the boy's footsteps & stick swing
 *  - Dynamic quality scaling (`setDensity(count)`) up to 22,000 blades
 */
export class GrassSystem {
  public readonly mesh: THREE.InstancedMesh;
  private readonly uniforms: {
    uTime: { value: number };
    uPlayerPos: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uDayProgress: { value: number };
  };

  constructor(reedCenters: THREE.Vector2[], initialCount = 14000) {
    // 7-vertex curved segmented tapered grass blade (3 quads-ish segments converging to sharp tip)
    const segs = 3;
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let s = 0; s < segs; s++) {
      const t = s / segs;
      const w = 0.042 * (1.0 - t * 0.72);
      const y = t * 0.62;
      const curveZ = t * t * 0.095;
      // Left & Right vertices tilted slightly outward for cross-curved specular sheen
      positions.push(-w, y, curveZ, w, y, curveZ);
      normals.push(-0.28, 0.75, 0.58, 0.28, 0.75, 0.58);
      uvs.push(0, t, 1, t);
    }
    // Sharp tip vertex (index = segs * 2 = 6)
    positions.push(0, 0.66, 0.14);
    normals.push(0, 0.5, 0.86);
    uvs.push(0.5, 1.0);

    for (let s = 0; s < segs - 1; s++) {
      const a = s * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
    const lastL = (segs - 1) * 2;
    indices.push(lastL, lastL + 1, segs * 2);

    const bladeGeo = new THREE.BufferGeometry();
    bladeGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    bladeGeo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    bladeGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    bladeGeo.setIndex(indices);

    this.uniforms = {
      uTime: { value: 0 },
      uPlayerPos: { value: new THREE.Vector3(0, 0, 5.5) },
      uSunColor: { value: new THREE.Color(0xffe1a8) },
      uSunDir: { value: new THREE.Vector3(0.4, 0.5, -0.75).normalize() },
      uDayProgress: { value: 0 },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uPlayerPos;
        varying float vHeight;
        varying vec3 vColor;
        varying vec3 vWorldPos;
        varying vec3 vNormalW;
        varying float vGust;

        void main() {
          vec4 baseWorld = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
          float h = clamp(position.y / 0.66, 0.0, 1.0);
          vHeight = h;

          // 2D travelling tropical wind-gust wave + delicate micro-flutter
          float gust = sin(baseWorld.x * 0.28 + baseWorld.z * 0.22 - uTime * 1.65)
                     + 0.45 * cos(baseWorld.x * 0.62 - uTime * 2.35);
          vGust = gust * 0.5 + 0.5;
          float sway = (gust * 0.14 + sin(uTime * 3.1 + baseWorld.x * 2.1 + baseWorld.z * 1.7) * 0.045) * h * h;
          wp.x += sway;
          wp.z += sway * 0.55;

          // Smooth interactive radial push away from the boy's feet
          vec2 toGrass = wp.xz - uPlayerPos.xz;
          float dist = length(toGrass);
          if (dist < 1.38 && dist > 0.001) {
            float push = (1.0 - dist / 1.38);
            push = push * push * h;
            vec2 dir = toGrass / dist;
            wp.x += dir.x * push * 0.68;
            wp.z += dir.y * push * 0.68;
            wp.y -= push * 0.30;
          }

          vWorldPos = wp.xyz;
          vec3 nObj = normalize(mat3(instanceMatrix) * normal + vec3(1e-5));
          vNormalW = normalize(mat3(modelMatrix) * nObj + vec3(1e-5));
          vColor = instanceColor;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uSunColor;
        uniform vec3 uSunDir;
        uniform float uDayProgress;
        varying float vHeight;
        varying vec3 vColor;
        varying vec3 vWorldPos;
        varying vec3 vNormalW;
        varying float vGust;

        void main() {
          vec3 L = normalize(uSunDir + vec3(1e-5));
          vec3 V = normalize(cameraPosition - vWorldPos + vec3(1e-5));
          vec3 N = normalize(vNormalW + vec3(1e-5));

          // Ground contact AO darkening at blade roots -> vibrant sunlit tips
          float rootAO = mix(0.28, 1.0, pow(max(0.0001, vHeight), 0.72));
          vec3 tipTint = mix(vColor, vColor * vec3(1.26, 1.18, 0.78), vHeight * 0.65);

          // Wrap diffuse so meadow stays lush even away from key light
          float ndl = clamp((dot(N, L) + 0.55) / 1.55, 0.0, 1.0);
          float skyFill = mix(0.32, 0.58, vHeight);

          // Golden-Hour Subsurface Scattering (SSS) back-lit translucency!
          float sss = pow(max(0.0001, dot(V, -L)), 2.8) * vHeight * 1.15;
          float gustHighlight = vGust * vHeight * 0.14;

          vec3 col = tipTint * rootAO * (skyFill + uSunColor * ndl * 0.82);
          col += tipTint * uSunColor * (sss + gustHighlight) * (1.0 - uDayProgress * 0.45);

          // Distance atmospheric aerial perspective matching Fog
          float camDist = length(cameraPosition - vWorldPos);
          float fogFactor = smoothstep(26.0, 74.0, camDist);
          vec3 fogCol = mix(vec3(0.95, 0.75, 0.51), vec3(0.26, 0.16, 0.34), uDayProgress);
          col = mix(col, fogCol, fogFactor * 0.85);

          gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
        }
      `,
    });

    this.mesh = new THREE.InstancedMesh(bladeGeo, mat, MAX_BLADES);
    this.mesh.frustumCulled = false;

    const dummy = new THREE.Object3D();
    const colA = new THREE.Color(0x284e1b); // rich tropical emerald base
    const colB = new THREE.Color(0x528226); // sunlit meadow green
    const colC = new THREE.Color(0x7c8f2b); // golden wild ilalang accent
    const colTmp = new THREE.Color();

    // Deterministic seeded RNG so meadow framing is reproducible
    let seed = 4207;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < MAX_BLADES; i++) {
      let x = 0;
      let z = 0;
      let isReed = false;

      if (i < MAX_BLADES * 0.16 && reedCenters.length > 0) {
        const rc = reedCenters[i % reedCenters.length];
        const a = rand() * Math.PI * 2;
        const r = Math.sqrt(rand()) * 3.1;
        x = rc.x + Math.cos(a) * r;
        z = rc.y + Math.sin(a) * r;
        isReed = true;
      } else {
        for (let tries = 0; tries < 6; tries++) {
          const a = rand() * Math.PI * 2;
          const r = Math.sqrt(rand()) * (WORLD_RADIUS + 4.5);
          x = Math.cos(a) * r;
          z = Math.sin(a) * r;
          const dPond = Math.hypot(x - POND_CENTER.x, z - POND_CENTER.z);
          const dTree = Math.hypot(x - TREE_POS.x, z - TREE_POS.z);
          // Leave clean bare-soil ring around Jackfruit Tree & pond basin
          if (dPond > POND_RADIUS + 0.4 && dTree > 1.75) break;
        }
      }

      const y = getTerrainHeight(x, z);
      dummy.position.set(x, y - 0.03, z);
      dummy.rotation.set(
        (rand() - 0.5) * 0.22,
        rand() * Math.PI * 2,
        (rand() - 0.5) * 0.22,
      );

      if (isReed) {
        dummy.scale.set(1.15, 2.0 + rand() * 1.15, 1.15);
      } else {
        const clump = 0.72 + Math.sin(x * 0.45) * Math.cos(z * 0.42) * 0.28;
        const h = (0.58 + rand() * 0.92) * clump;
        dummy.scale.set(0.85 + rand() * 0.5, h, 0.85 + rand() * 0.5);
      }
      dummy.updateMatrix();
      this.mesh.setMatrixAt(i, dummy.matrix);

      colTmp.copy(colA).lerp(colB, rand() * 0.85);
      if (isReed || rand() > 0.72) {
        colTmp.lerp(colC, isReed ? 0.55 : 0.35);
      }
      this.mesh.setColorAt(i, colTmp);
    }

    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.mesh.count = Math.min(MAX_BLADES, Math.max(1000, initialCount));
  }

  public setDensity(count: number): void {
    this.mesh.count = Math.min(MAX_BLADES, Math.max(1000, Math.floor(count)));
  }

  public update(
    elapsedTime: number,
    playerPos: THREE.Vector3,
    sunColor: THREE.Color,
    sunPos: THREE.Vector3,
    dayProgress: number,
  ): void {
    this.uniforms.uTime.value = elapsedTime;
    this.uniforms.uPlayerPos.value.copy(playerPos);
    this.uniforms.uSunColor.value.copy(sunColor);
    this.uniforms.uSunDir.value.copy(sunPos).normalize();
    this.uniforms.uDayProgress.value = dayProgress;
  }
}
