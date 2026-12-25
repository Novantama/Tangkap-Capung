import * as THREE from 'three';
import { getPathClearance, getTerrainHeight, type BushCollider } from './Environment';
import type { SolidBox } from './KampungBuildings';
import { loadCutoutBotanicalTexture } from './NanoBananaTextures';
import { ORGANIC_POND_POINTS, signedDistToOrganicPond } from './OrganicPondSpec';
import { TREE_POS } from './types';
import { assetUrl } from './WebGLPreflight';

const MAX_TUFTS = 4200;

function buildCrossedTuftGeometry(width = 0.62, height = 0.48): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const angles = [0, Math.PI / 3, (2 * Math.PI) / 3];
  const segY = 2;

  angles.forEach((ang, pIdx) => {
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);
    const baseVertex = pIdx * (segY + 1) * 2;

    for (let s = 0; s <= segY; s++) {
      const t = s / segY;
      const y = t * height;
      const bend = t * t * 0.045;
      const halfW = width * 0.5;

      const lx = -halfW * cosA - bend * sinA;
      const lz = -halfW * sinA + bend * cosA;
      const rx = halfW * cosA - bend * sinA;
      const rz = halfW * sinA + bend * cosA;

      positions.push(lx, y, lz, rx, y, rz);
      normals.push(-sinA * 0.35, 0.9, cosA * 0.35, -sinA * 0.35, 0.9, cosA * 0.35);
      uvs.push(0, t, 1, t);
    }

    for (let s = 0; s < segY; s++) {
      const a = baseVertex + s * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
  });

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * Clustered-Noise Meadow Grass System (1 Draw Call via InstancedMesh):
 *  - Replaces uniform polka-dot scatter with lush natural clusters concentrated along:
 *      * southern pond rim,
 *      * path/courtyard borders (leaving swept kampung paths completely clean!),
 *      * around the jackfruit tree & east banana grove,
 *      * wild reed patches & garden corners.
 */
export class GrassSystem {
  public readonly mesh: THREE.InstancedMesh;
  private readonly uniforms: {
    uMap: { value: THREE.Texture };
    uTime: { value: number };
    uPlayerPos: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
    uSunDir: { value: THREE.Color | THREE.Vector3 };
    uDayProgress: { value: number };
  };

  constructor(
    reedCenters: THREE.Vector2[],
    initialCount = 3000,
    solidBoxes: SolidBox[] = [],
    propColliders: BushCollider[] = [],
  ) {
    const tuftGeo = buildCrossedTuftGeometry(0.68, 0.50);
    const grassTex = loadCutoutBotanicalTexture(assetUrl('assets/grass-tuft-nb.png'), 24, 2.2);

    this.uniforms = {
      uMap: { value: grassTex.map },
      uTime: { value: 0 },
      uPlayerPos: { value: new THREE.Vector3(0, 0, 2.2) },
      uSunColor: { value: new THREE.Color(0xffe1a8) },
      uSunDir: { value: new THREE.Vector3(-0.6, 0.45, 0.65).normalize() },
      uDayProgress: { value: 0 },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uPlayerPos;
        varying vec2 vUv;
        varying vec3 vColor;
        varying vec3 vWorldPos;
        varying vec3 vNormalW;
        varying float vGust;

        void main() {
          vUv = uv;
          vec4 baseWorld = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
          float h = clamp(uv.y, 0.0, 1.0);

          float gust = sin(baseWorld.x * 0.28 + baseWorld.z * 0.22 - uTime * 1.6)
                     + 0.45 * cos(baseWorld.x * 0.58 - uTime * 2.25);
          vGust = gust * 0.5 + 0.5;
          float sway = (gust * 0.11 + sin(uTime * 2.8 + baseWorld.x * 2.0 + baseWorld.z * 1.6) * 0.032) * h * h;
          wp.x += sway;
          wp.z += sway * 0.55;

          vec2 toGrass = wp.xz - uPlayerPos.xz;
          float dist = length(toGrass);
          if (dist < 1.32 && dist > 0.001) {
            float push = 1.0 - dist / 1.32;
            push = push * push * h;
            vec2 dir = toGrass / dist;
            wp.x += dir.x * push * 0.55;
            wp.z += dir.y * push * 0.55;
            wp.y -= push * 0.24;
          }

          vWorldPos = wp.xyz;
          vec3 nObj = normalize(mat3(instanceMatrix) * normal + vec3(1e-5));
          vNormalW = normalize(mat3(modelMatrix) * nObj + vec3(1e-5));
          vColor = instanceColor;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform vec3 uSunColor;
        uniform vec3 uSunDir;
        uniform float uDayProgress;
        varying vec2 vUv;
        varying vec3 vColor;
        varying vec3 vWorldPos;
        varying vec3 vNormalW;
        varying float vGust;

        void main() {
          vec4 tex = texture2D(uMap, vUv);
          if (tex.a < 0.34) discard;

          vec3 L = normalize(uSunDir + vec3(1e-5));
          vec3 V = normalize(cameraPosition - vWorldPos + vec3(1e-5));
          vec3 N = normalize(vNormalW + vec3(1e-5));

          vec3 baseCol = tex.rgb * vColor * 1.18;
          float rootAO = mix(0.62, 1.0, smoothstep(0.0, 0.38, vUv.y));
          float ndl = clamp((dot(N, L) + 0.72) / 1.72, 0.0, 1.0);
          float skyFill = mix(0.58, 0.88, vUv.y);
          float sss = pow(max(0.0001, dot(V, -L)), 2.4) * vUv.y * 0.58;
          float gustHighlight = vGust * vUv.y * 0.12;

          vec3 col = baseCol * rootAO * (skyFill + uSunColor * ndl * 0.85);
          col += baseCol * uSunColor * (sss + gustHighlight) * (1.0 - uDayProgress * 0.45);

          float camDist = length(cameraPosition - vWorldPos);
          float fogFactor = smoothstep(26.0, 74.0, camDist);
          vec3 fogCol = mix(vec3(0.95, 0.75, 0.51), vec3(0.26, 0.16, 0.34), uDayProgress);
          col = mix(col, fogCol, fogFactor * 0.85);

          gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
        }
      `,
    });

    this.mesh = new THREE.InstancedMesh(tuftGeo, mat, MAX_TUFTS);
    this.mesh.frustumCulled = false;

    const dummy = new THREE.Object3D();
    const colFresh = new THREE.Color(0xdcf2c6);
    const colOlive = new THREE.Color(0xc8c88a);
    const colLush = new THREE.Color(0x96be78);
    const colTmp = new THREE.Color();

    let seed = 4207;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    // Build organic cluster anchor points (pond rim, east banana grove, path borders, reeds)
    interface Cluster {
      x: number;
      z: number;
      radius: number;
      isReed: boolean;
      count: number;
    }
    const clusters: Cluster[] = [];

    // 1. Tall reed patches
    for (const rc of reedCenters) {
      clusters.push({ x: rc.x, z: rc.y, radius: 2.1, isReed: true, count: 160 });
    }

    // 2. Dense natural clusters hugging the organic pond contour shoreline (zero circular scatter!)
    for (let i = 0; i < ORGANIC_POND_POINTS.length; i += 3) {
      const [px, pz] = ORGANIC_POND_POINTS[i];
      const eps = 0.35;
      const gx = signedDistToOrganicPond(px + eps, pz) - signedDistToOrganicPond(px - eps, pz);
      const gz = signedDistToOrganicPond(px, pz + eps) - signedDistToOrganicPond(px, pz - eps);
      const gl = Math.max(0.01, Math.hypot(gx, gz));
      const offset = 0.85 + rand() * 1.45;
      const cx = px + (gx / gl) * offset;
      const cz = pz + (gz / gl) * offset;
      if (getPathClearance(cx, cz) > 0.32) continue;
      clusters.push({ x: cx, z: cz, radius: 1.35 + rand() * 0.55, isReed: false, count: 28 });
    }

    // 3. Thick clumps along East banana garden & around jackfruit tree
    for (let i = 0; i < 42; i++) {
      const cx = 10.5 + rand() * 8.5;
      const cz = -10.5 + rand() * 23.0;
      if (signedDistToOrganicPond(cx, cz) < 0.65) continue;
      if (Math.hypot(cx - TREE_POS.x, cz - TREE_POS.z) < 1.9) continue;
      if (getPathClearance(cx, cz) > 0.3) continue;
      clusters.push({ x: cx, z: cz, radius: 1.15 + rand() * 0.85, isReed: false, count: 24 });
    }

    // 4. Natural meadow patches edging swept kampung paths (NEVER inside pond, paths, or houses!)
    for (let i = 0; i < 88; i++) {
      const cx = -18.0 + rand() * 36.0;
      const cz = -14.5 + rand() * 29.0;
      if (signedDistToOrganicPond(cx, cz) < 0.7) continue;
      if (Math.hypot(cx - TREE_POS.x, cz - TREE_POS.z) < 2.0) continue;
      if (getPathClearance(cx, cz) > 0.24) continue;
      if (cz < -13.5) continue;
      clusters.push({ x: cx, z: cz, radius: 0.9 + rand() * 1.1, isReed: false, count: 22 });
    }

    let placed = 0;
    for (const cl of clusters) {
      if (placed >= MAX_TUFTS) break;
      for (let k = 0; k < cl.count && placed < MAX_TUFTS; k++) {
        const a = rand() * Math.PI * 2;
        const r = Math.sqrt(rand()) * cl.radius;
        const x = cl.x + Math.cos(a) * r;
        const z = cl.z + Math.sin(a) * r;
        if (getPathClearance(x, z) > 0.38) continue;
        if (signedDistToOrganicPond(x, z) < 0.42) continue;
        let blocked = false;
        for (const b of solidBoxes) {
          if (x > b.minX - 0.35 && x < b.maxX + 0.35 && z > b.minZ - 0.35 && z < b.maxZ + 0.35) {
            blocked = true;
            break;
          }
        }
        if (blocked) continue;
        for (const c of propColliders) {
          if (Math.hypot(x - c.x, z - c.z) < c.radius * 0.85) {
            blocked = true;
            break;
          }
        }
        if (blocked) continue;

        const y = getTerrainHeight(x, z);
        dummy.position.set(x, y - 0.05, z);
        dummy.rotation.set((rand() - 0.5) * 0.14, rand() * Math.PI * 2, (rand() - 0.5) * 0.14);

        if (cl.isReed) {
          const rs = 1.1 + rand() * 0.45;
          dummy.scale.set(rs, 1.85 + rand() * 0.72, rs);
        } else {
          // Larger tufts near cluster center, smaller tufts feathering out organically!
          const edgeFade = 1.0 - (r / cl.radius) * 0.38;
          const scXZ = (0.72 + rand() * 0.65) * edgeFade;
          const scY = (0.58 + rand() * 0.78) * edgeFade;
          dummy.scale.set(scXZ, scY, scXZ);
        }
        dummy.updateMatrix();
        this.mesh.setMatrixAt(placed, dummy.matrix);

        colTmp.copy(colLush).lerp(colFresh, rand() * 0.85);
        if (cl.isReed || rand() > 0.68) colTmp.lerp(colOlive, cl.isReed ? 0.52 : 0.36);
        this.mesh.setColorAt(placed, colTmp);
        placed++;
      }
    }

    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.mesh.count = Math.min(placed, Math.max(600, initialCount));
  }

  public setDensity(count: number): void {
    this.mesh.count = Math.min(MAX_TUFTS, Math.max(600, Math.floor(count)));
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
    (this.uniforms.uSunDir.value as THREE.Vector3).copy(sunPos).normalize();
    this.uniforms.uDayProgress.value = dayProgress;
  }
}
