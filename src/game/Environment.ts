import * as THREE from 'three';
import type { LoadedAssetBundle } from './AssetLoader';
import { KampungBuildings, type SolidBox } from './KampungBuildings';
import { loadCutoutBotanicalTexture, loadHyperPBRTexture } from './NanoBananaTextures';
import { WaterSystem } from './WaterSystem';
import { assetUrl } from './WebGLPreflight';
import {
  POND_CENTER,
  POND_RADIUS,
  TREE_POS,
  TREE_TRUNK_RADIUS,
  type SpeciesDefinition,
} from './types';

export interface BushCollider {
  x: number;
  z: number;
  radius: number;
}

export interface WalkablePierZone {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  surfaceY: number;
}

export interface WalkBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

function fbm2D(x: number, z: number): number {
  return (
    Math.sin(x * 0.11) * Math.cos(z * 0.10) * 0.10 +
    Math.sin((x + z) * 0.06) * 0.07 +
    Math.sin(x * 0.25 - z * 0.21) * 0.03
  );
}

function distToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  const t = lenSq > 0.0001 ? Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / lenSq)) : 0;
  return Math.hypot(px - (ax + abx * t), pz - (az + abz * t));
}

/**
 * Shared path/yard clearance (0 = wild grassy ground, 1 = swept dirt kampung path/courtyard).
 * Used identically by BOTH the terrain splat shader AND GrassSystem clustered scatter!
 */
export function getPathClearance(x: number, z: number): number {
  const dWarungToYard = distToSegment(x, z, -1.6, -7.8, 0.0, 2.2);
  const dWarungToRonda = distToSegment(x, z, -1.6, -7.8, -7.5, -6.2);
  const dGangUtara = distToSegment(x, z, -7.5, -6.2, -7.6, -14.2);
  const dYardToNangka = distToSegment(x, z, 0.0, 2.2, TREE_POS.x - 1.2, TREE_POS.z + 0.6);
  const dYardToPier = distToSegment(x, z, 0.0, 2.2, POND_CENTER.x - POND_RADIUS - 0.6, POND_CENTER.z - 0.6);
  const dYardToWestAlley = distToSegment(x, z, 0.0, 2.2, -9.8, 1.5);
  const dWestAlley = distToSegment(x, z, -9.8, 1.5, -12.6, 4.4);
  const dYardToBench = distToSegment(x, z, 0.0, 2.2, -3.2, 3.4);

  const minDist = Math.min(
    dWarungToYard,
    dWarungToRonda,
    dGangUtara,
    dYardToNangka,
    dYardToPier,
    dYardToWestAlley,
    dWestAlley,
    dYardToBench,
  );
  const pathVal = THREE.MathUtils.clamp(1.0 - (minDist - 0.85) / 1.45, 0.0, 1.0);

  // Swept front courtyard around central spawn (0, 2.2) & in front of Warung (-1.8, -8.2)
  const dCenterYard = Math.hypot(x - -0.6, z - 1.2);
  const centerClear = THREE.MathUtils.clamp(1.0 - (dCenterYard - 2.0) / 2.2, 0.0, 1.0);
  const dWarungYard = Math.hypot(x - -1.8, z - -7.8);
  const warungClear = THREE.MathUtils.clamp(1.0 - (dWarungYard - 2.2) / 2.0, 0.0, 1.0);

  return Math.max(pathVal, centerClear * 0.92, warungClear * 0.95);
}

/**
 * Gentle open Indonesian kampung terrain contour — NO crater bowl rim!
 *  - North side rises softly (+1.3m max) behind neighbor roofs & Musholla.
 *  - South & Southwest slope gently open toward distant rice fields & sunset sky.
 */
export function getTerrainHeight(x: number, z: number): number {
  const distPond = Math.hypot(x - POND_CENTER.x, z - POND_CENTER.z);
  const distTree = Math.hypot(x - TREE_POS.x, z - TREE_POS.z);

  let h = fbm2D(x, z);

  // Gentle root mound under the Jackfruit Tree
  if (distTree < 4.0) {
    const t = 1 - distTree / 4.0;
    h += t * t * 0.22;
  }

  // Sunken lotus pond basin on south-east side
  if (distPond < POND_RADIUS + 2.2) {
    const t = Math.max(0, 1 - distPond / (POND_RADIUS + 2.2));
    h = THREE.MathUtils.lerp(h, -0.82, t * t);
  }

  // Very gentle rise ONLY behind northern/western background neighborhood
  if (z < -16) {
    const nz = Math.min(1, (-16 - z) / 28);
    h += nz * nz * 1.35;
  }

  // Open gentle slope downward toward southern rice fields & sunset horizon
  if (z > 16) {
    const sz = Math.min(1, (z - 16) / 30);
    h -= sz * 0.75;
  }

  return h;
}

function placeExactModel(
  template: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  rotY = 0,
  uniformScale = 1.0,
  groundAlign = true,
  castShadow = true,
  receiveShadow = true,
  sinkY = 0,
): THREE.Group {
  const holder = new THREE.Group();
  const clone = template.clone(true);

  clone.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const m = obj as THREE.Mesh;
      m.castShadow = castShadow;
      m.receiveShadow = receiveShadow;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mat of mats) {
        if (mat instanceof THREE.MeshStandardMaterial) {
          mat.envMapIntensity = 0.75;
        }
      }
    }
  });

  clone.position.set(0, 0, 0);
  clone.scale.setScalar(uniformScale);
  clone.updateMatrixWorld(true);

  if (groundAlign) {
    const box = new THREE.Box3().setFromObject(clone);
    clone.position.y -= box.min.y + sinkY;
  } else {
    clone.position.y -= sinkY;
  }

  holder.position.set(x, y, z);
  holder.rotation.y = rotY;
  holder.add(clone);
  return holder;
}

export class Environment {
  public readonly group = new THREE.Group();
  public readonly water: WaterSystem;
  public readonly kampungBuildings: KampungBuildings;

  public readonly flowerPerches: THREE.Vector3[] = [];
  public readonly porchFlowerPerches: THREE.Vector3[] = [];
  public readonly lotusPerches: THREE.Vector3[] = [];
  public readonly reedCenters: THREE.Vector2[] = [];
  public readonly bananaGroveCenters: THREE.Vector2[] = [];
  public readonly bushes: BushCollider[] = [];
  public readonly solidBoxes: SolidBox[] = [];
  public readonly walkBounds: WalkBounds = { minX: -12.0, maxX: 14.0, minZ: -13.2, maxZ: 15.2 };
  public readonly clotheslinePos: THREE.Vector3;

  public pierZone: WalkablePierZone | null = null;
  public readonly debugRefs: Record<string, THREE.Object3D> = {};

  private readonly sapRingMesh: THREE.Mesh;
  private readonly posRondaBulbLight: THREE.PointLight;
  private readonly heroPropsRoot = new THREE.Group();
  private readonly foliageRoot = new THREE.Group();
  private readonly jarInteriorGroup = new THREE.Group();
  private readonly hangingKites: THREE.Object3D[] = [];
  private jarCount = 0;

  private readonly jarBenchPos = { x: -3.2, z: 3.4 };

  constructor(supportsHalfFloat = true) {
    this.water = new WaterSystem(supportsHalfFloat);
    this.kampungBuildings = new KampungBuildings(getTerrainHeight);
    this.solidBoxes.push(...this.kampungBuildings.solidBoxes);
    this.porchFlowerPerches.push(...this.kampungBuildings.porchFlowerPerches);
    this.clotheslinePos = this.kampungBuildings.clotheslinePos;

    this.reedCenters.push(
      new THREE.Vector2(9.6, 11.4),
      new THREE.Vector2(-1.4, 12.2),
      new THREE.Vector2(11.6, 3.8),
    );

    this.bananaGroveCenters.push(
      new THREE.Vector2(13.2, -5.8),
      new THREE.Vector2(13.8, -0.8),
      new THREE.Vector2(13.4, 4.6),
      new THREE.Vector2(11.8, -9.2),
    );

    this.buildSculptedSplatTerrain();
    this.group.add(this.kampungBuildings.group);
    this.group.add(this.water.mesh);
    this.group.add(this.heroPropsRoot);
    this.group.add(this.foliageRoot);
    this.group.add(this.jarInteriorGroup);

    // 1 PointLight for Pos Ronda (Warung has the other PointLight in KampungBuildings -> 2 total!)
    const prX = -7.8;
    const prZ = -6.4;
    this.posRondaBulbLight = new THREE.PointLight(0xffd275, 0.25, 11, 1.7);
    this.posRondaBulbLight.position.set(prX, getTerrainHeight(prX, prZ) + 1.9, prZ);
    this.group.add(this.posRondaBulbLight);
    this.solidBoxes.push({ minX: prX - 1.35, maxX: prX + 1.35, minZ: prZ - 1.35, maxZ: prZ + 1.35 });

    // Subtle ground ring showing interactive sap-dip spot at Jackfruit Tree
    const ty = getTerrainHeight(TREE_POS.x, TREE_POS.z);
    const ringGeo = new THREE.RingGeometry(1.45, 1.60, 36);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide,
    });
    this.sapRingMesh = new THREE.Mesh(ringGeo, ringMat);
    this.sapRingMesh.position.set(TREE_POS.x, ty + 0.06, TREE_POS.z);
    this.group.add(this.sapRingMesh);

    this.seedInitialPerches();
    this.buildSegmentedGardenFence();
    this.buildBananaGroves();
    this.buildUtilityWires();
  }

  private seedInitialPerches(): void {
    const padOffsets: [number, number][] = [
      [-1.5, -1.2], [1.4, -1.6], [1.9, 1.1], [-0.4, 2.0],
      [-2.1, 1.2], [0.4, -0.3], [2.6, -0.2], [-1.0, -2.3],
    ];
    for (const [ox, oz] of padOffsets) {
      this.lotusPerches.push(new THREE.Vector3(POND_CENTER.x + ox, 0.24, POND_CENTER.z + oz));
    }

    const flowerClusters: [number, number][] = [
      [-4.2, -3.2], [3.6, -5.8], [5.8, 1.6], [-5.2, 6.2],
      [-2.0, 9.6], [9.8, 7.6], [1.2, -5.6], [-7.8, 2.8],
    ];
    for (const [fx, fz] of flowerClusters) {
      this.flowerPerches.push(new THREE.Vector3(fx, getTerrainHeight(fx, fz) + 0.28, fz));
    }

    // Natural hedge & bush colliders concentrated along East garden & pond edges (NOT circular!)
    const bushSpots: [number, number, number][] = [
      [12.4, -3.8, 0.95],
      [12.8, 2.2, 0.95],
      [10.8, 7.2, 0.95],
      [6.4, -8.2, 0.9],
      [-8.4, 7.8, 0.9],
    ];
    for (const [bx, bz, r] of bushSpots) {
      this.bushes.push({ x: bx, z: bz, radius: r });
    }
  }

  private buildSculptedSplatTerrain(): void {
    const size = 128;
    const terrainGeo = new THREE.PlaneGeometry(size, size, 128, 128);
    terrainGeo.rotateX(-Math.PI / 2);

    const pos = terrainGeo.attributes.position;
    const splat = new Float32Array(pos.count * 3);

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = getTerrainHeight(x, z);
      pos.setY(i, y);

      const dPond = Math.hypot(x - POND_CENTER.x, z - POND_CENTER.z);
      const dTree = Math.hypot(x - TREE_POS.x, z - TREE_POS.z);

      const wSoil = THREE.MathUtils.clamp(1.0 - (dTree - 1.1) / 3.2, 0.0, 1.0);
      const wMud = THREE.MathUtils.clamp(1.0 - (dPond - (POND_RADIUS - 0.5)) / 2.4, 0.0, 1.0);
      const wPath = getPathClearance(x, z);

      splat[i * 3] = Math.min(1, wSoil + wPath * 0.92);
      splat[i * 3 + 1] = wMud;
      splat[i * 3 + 2] = wPath;
    }

    terrainGeo.setAttribute('aSplat', new THREE.BufferAttribute(splat, 3));
    terrainGeo.computeVertexNormals();

    const loader = new THREE.TextureLoader();
    const setupTex = (path: string, isColor: boolean, repeat = 18) => {
      const t = loader.load(path);
      t.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(repeat, repeat);
      t.anisotropy = 8;
      return t;
    };

    const grassDiff = setupTex(assetUrl('assets/kampung-meadow-ground-nb.png'), true, 18);
    const grassNor = setupTex('./assets/ph/terrain/aerial_grass_rock/aerial_grass_rock_nor_gl_1k.jpg', false, 18);
    const soilDiff = setupTex(assetUrl('assets/kampung-dirt-path-nb.jpg'), true, 16);
    const mudDiff = setupTex('./assets/ph/terrain/mud_forest/mud_forest_diff_1k.jpg', true, 14);

    const groundMat = new THREE.MeshStandardMaterial({
      map: grassDiff,
      normalMap: grassNor,
      normalScale: new THREE.Vector2(0.5, 0.5),
      roughness: 0.95,
      metalness: 0.0,
      envMapIntensity: 0.22,
    });

    groundMat.onBeforeCompile = (shader) => {
      shader.uniforms.uSoilMap = { value: soilDiff };
      shader.uniforms.uMudMap = { value: mudDiff };

      shader.vertexShader =
        'attribute vec3 aSplat;\nvarying vec3 vSplat;\nvarying vec3 vTerrainWorld;\n' +
        shader.vertexShader.replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
           vSplat = aSplat;
           vTerrainWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
        );

      shader.fragmentShader =
        'uniform sampler2D uSoilMap;\nuniform sampler2D uMudMap;\nvarying vec3 vSplat;\nvarying vec3 vTerrainWorld;\n' +
        shader.fragmentShader
          .replace(
            '#include <map_fragment>',
            `#ifdef USE_MAP
               vec2 tiledUv = vTerrainWorld.xz * 0.14;
               vec2 altUv = vec2(tiledUv.x * 0.8 + tiledUv.y * 0.6, -tiledUv.x * 0.6 + tiledUv.y * 0.8) * 0.43;
               vec4 g1 = texture2D(map, tiledUv);
               vec4 g2 = texture2D(map, altUv);
               vec3 grassCol = mix(g1.rgb, g2.rgb, 0.36);

               vec3 soilCol = texture2D(uSoilMap, vTerrainWorld.xz * 0.24).rgb * vec3(1.16, 1.04, 0.88);
               vec3 mudCol = texture2D(uMudMap, vTerrainWorld.xz * 0.26).rgb;

               vec3 biome = mix(grassCol, soilCol, clamp(vSplat.x, 0.0, 1.0));
               biome = mix(biome, mudCol, clamp(vSplat.y, 0.0, 1.0));

               float shoreWet = smoothstep(0.68, 0.98, vSplat.y);
               biome *= mix(1.0, 0.68, shoreWet);
               diffuseColor *= vec4(biome, 1.0);
             #endif`,
          )
          .replace(
            '#include <roughnessmap_fragment>',
            `#include <roughnessmap_fragment>
             float shoreWetR = smoothstep(0.68, 0.98, vSplat.y);
             roughnessFactor = mix(0.95, 0.52, shoreWetR);`,
          );
    };
    groundMat.customProgramCacheKey = () => 'kampung-open-paths-splat-v4';

    const ground = new THREE.Mesh(terrainGeo, groundMat);
    ground.receiveShadow = true;
    this.group.add(ground);
  }

  /**
   * Short segmented bamboo garden fence — ONLY along partial east garden boundary (NOT a 360° arena!)
   */
  private buildSegmentedGardenFence(): void {
    const texLoader = new THREE.TextureLoader();
    const bamMap = texLoader.load(assetUrl('assets/bamboo-fence.jpg'));
    bamMap.colorSpace = THREE.SRGBColorSpace;
    bamMap.wrapS = THREE.RepeatWrapping;
    bamMap.wrapT = THREE.RepeatWrapping;
    bamMap.repeat.set(2, 1);

    const mat = new THREE.MeshStandardMaterial({ map: bamMap, roughness: 0.80, color: 0xd9bf8c });
    const segments: { x1: number; z1: number; x2: number; z2: number; posts: number }[] = [
      { x1: 14.3, z1: -8.2, x2: 14.3, z2: 1.8, posts: 6 },
      { x1: 11.4, z1: 6.2, x2: 14.5, z2: 6.2, posts: 3 },
    ];

    const postGeo = new THREE.CylinderGeometry(0.05, 0.062, 1.08, 6);
    const dummy = new THREE.Object3D();

    for (const seg of segments) {
      const posts = new THREE.InstancedMesh(postGeo, mat, seg.posts);
      posts.castShadow = true;
      for (let i = 0; i < seg.posts; i++) {
        const t = i / (seg.posts - 1);
        const px = THREE.MathUtils.lerp(seg.x1, seg.x2, t);
        const pz = THREE.MathUtils.lerp(seg.z1, seg.z2, t);
        const py = getTerrainHeight(px, pz);
        dummy.position.set(px, py + 0.5, pz);
        dummy.rotation.set(0, i * 0.4, Math.sin(i * 1.3) * 0.04);
        dummy.scale.set(1, 0.94 + (i % 2) * 0.08, 1);
        dummy.updateMatrix();
        posts.setMatrixAt(i, dummy.matrix);
      }
      posts.instanceMatrix.needsUpdate = true;
      this.group.add(posts);

      const len = Math.hypot(seg.x2 - seg.x1, seg.z2 - seg.z1);
      const yaw = -Math.atan2(seg.z2 - seg.z1, seg.x2 - seg.x1);
      const mx = (seg.x1 + seg.x2) * 0.5;
      const mz = (seg.z1 + seg.z2) * 0.5;
      const my = getTerrainHeight(mx, mz);

      [0.36, 0.78].forEach((hOff) => {
        const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, len, 6), mat);
        rail.rotation.z = Math.PI / 2;
        rail.rotation.y = yaw;
        rail.position.set(mx, my + hOff, mz);
        rail.castShadow = true;
        this.group.add(rail);
      });

      this.solidBoxes.push({
        minX: Math.min(seg.x1, seg.x2) - 0.35,
        maxX: Math.max(seg.x1, seg.x2) + 0.35,
        minZ: Math.min(seg.z1, seg.z2) - 0.35,
        maxZ: Math.max(seg.z1, seg.z2) + 0.35,
      });
    }
  }

  /**
   * Crossed-plane transparent `banana-clump-nb.png` grove (1 draw call InstancedMesh!)
   * forming a natural East garden boundary with taro/banana clumps.
   */
  private buildBananaGroves(): void {
    const clumpTex = new THREE.TextureLoader().load(assetUrl('assets/banana-clump-nb.png'));
    clumpTex.colorSpace = THREE.SRGBColorSpace;
    clumpTex.anisotropy = 8;

    const w = 3.6;
    const h = 3.8;
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    [0, Math.PI / 2].forEach((ang, pIdx) => {
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);
      const hw = w * 0.5;
      const base = pIdx * 4;
      positions.push(
        -hw * cosA, 0, -hw * sinA,
        hw * cosA, 0, hw * sinA,
        -hw * cosA, h, -hw * sinA,
        hw * cosA, h, hw * sinA,
      );
      normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
      uvs.push(0, 0, 1, 0, 0, 1, 1, 1);
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    });

    const clumpGeo = new THREE.BufferGeometry();
    clumpGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    clumpGeo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    clumpGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    clumpGeo.setIndex(indices);

    const clumpMat = new THREE.MeshStandardMaterial({
      map: clumpTex,
      alphaTest: 0.45,
      transparent: false,
      side: THREE.DoubleSide,
      roughness: 0.72,
      metalness: 0.0,
      envMapIntensity: 0.5,
    });

    const trees: [number, number, number][] = [
      [13.0, -6.2, 1.05], [14.2, -4.4, 0.94], [12.4, -4.8, 0.86],
      [13.6, -1.2, 1.10], [14.5, 0.6, 0.96], [12.9, 1.1, 0.84],
      [13.2, 4.4, 1.04], [12.1, 5.4, 0.88], [10.8, 9.8, 0.98],
      [12.2, -9.0, 1.12], [11.0, -10.2, 0.92], [-10.2, -14.4, 0.96],
    ];

    const inst = new THREE.InstancedMesh(clumpGeo, clumpMat, trees.length);
    inst.castShadow = true;
    inst.receiveShadow = true;

    const dummy = new THREE.Object3D();
    trees.forEach(([x, z, sc], i) => {
      const gy = getTerrainHeight(x, z);
      dummy.position.set(x, gy - 0.12, z);
      dummy.rotation.set(0, i * 0.95, (i % 2 === 0 ? 1 : -1) * 0.03);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    });
    inst.instanceMatrix.needsUpdate = true;
    this.foliageRoot.add(inst);
  }

  private buildUtilityWires(): void {
    const wireMat = new THREE.MeshBasicMaterial({ color: 0x1a1a1a });
    const poles = [
      new THREE.Vector3(-8.2, getTerrainHeight(-8.2, -8.8) + 6.3, -8.8),
      new THREE.Vector3(2.8, getTerrainHeight(2.8, -8.4) + 6.3, -8.4),
      new THREE.Vector3(11.6, getTerrainHeight(11.6, -7.8) + 6.3, -7.8),
    ];
    for (let i = 0; i < poles.length - 1; i++) {
      const mid = poles[i].clone().lerp(poles[i + 1], 0.5);
      mid.y -= 0.72;
      const curve = new THREE.QuadraticBezierCurve3(poles[i], mid, poles[i + 1]);
      this.group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.016, 4, false), wireMat));
    }
  }

  public addCaughtDragonflyToJar(species: SpeciesDefinition): void {
    if (this.jarCount >= 10) return;
    const jx = this.jarBenchPos.x + 0.18;
    const jz = this.jarBenchPos.z - 0.04;
    const benchTopY = getTerrainHeight(this.jarBenchPos.x, this.jarBenchPos.z) + 0.48;
    const angle = this.jarCount * 2.1;
    const rad = 0.025 + (this.jarCount % 3) * 0.015;
    const bug = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.008, 0.036, 4, 6),
      new THREE.MeshStandardMaterial({
        color: species.bodyColor,
        emissive: species.iridescent ? species.accentColor : 0x000000,
        emissiveIntensity: species.iridescent ? 0.8 : 0.0,
        roughness: 0.25,
        metalness: 0.5,
      }),
    );
    bug.position.set(
      jx + Math.cos(angle) * rad,
      benchTopY + 0.05 + (this.jarCount % 4) * 0.032,
      jz + Math.sin(angle) * rad,
    );
    bug.rotation.set(0.3, angle, Math.PI * 0.42);
    this.jarInteriorGroup.add(bug);
    this.jarCount++;
  }

  public resetJar(): void {
    while (this.jarInteriorGroup.children.length > 0) {
      this.jarInteriorGroup.remove(this.jarInteriorGroup.children[0]);
    }
    this.jarCount = 0;
  }

  public attachLoadedAssets(bundle: LoadedAssetBundle): void {
    // 1. Pohon Nangka Besar di sisi timur pekarangan
    if (bundle.pohon_nangka) {
      const ty = getTerrainHeight(TREE_POS.x, TREE_POS.z);
      const nangka = placeExactModel(bundle.pohon_nangka.scene, TREE_POS.x, ty, TREE_POS.z, -0.5, 1.0, true, true, true, 0.06);
      const jfPbr = loadHyperPBRTexture(assetUrl('assets/jackfruit-skin-nb.png'), {
        repeatX: 2,
        repeatY: 2,
        normalStrength: 3.4,
        baseRoughness: 0.66,
        roughnessVariance: 0.32,
      });
      nangka.traverse((o) => {
        if (!(o as THREE.Mesh).isMesh) return;
        const mesh = o as THREE.Mesh;
        const lowName = o.name.toLowerCase();
        if (lowName.includes('canopy')) {
          const mat = mesh.material as THREE.MeshStandardMaterial;
          mat.alphaTest = 0.42;
          mat.transparent = false;
          mat.side = THREE.DoubleSide;
        } else if (lowName.includes('buahnangka')) {
          mesh.material = new THREE.MeshStandardMaterial({
            map: jfPbr.map,
            normalMap: jfPbr.normalMap,
            normalScale: new THREE.Vector2(1.4, 1.4),
            roughnessMap: jfPbr.roughnessMap,
            roughness: 0.72,
            metalness: 0.02,
            envMapIntensity: 0.65,
          });
        }
      });
      this.heroPropsRoot.add(nangka);
      this.debugRefs.pohon_nangka = nangka;
    }

    // 2. Background trees behind northern/eastern kampung (leave South/Southwest sunset open!)
    const rimTrees: [number, number, number, number, boolean][] = [
      [-18.5, -16.5, 1.75, 1.2, true],
      [19.5, -15.0, 2.0, 2.4, false],
      [21.0, 4.5, 1.85, 0.8, true],
      [-1.5, -26.5, 2.1, 2.1, true],
      [14.0, -24.5, 1.9, 4.3, false],
    ];
    for (const [tx, tz, sc, rot, use02] of rimTrees) {
      const src = use02 ? bundle.island_tree_02?.scene : bundle.island_tree_01?.scene;
      if (!src) continue;
      this.heroPropsRoot.add(placeExactModel(src, tx, getTerrainHeight(tx, tz), tz, rot, sc, true, false, true, 0.25));
    }

    // 3. KAMPUNG 1990-AN HERO KIT
    if (bundle.kampung_90s_kit) {
      const kit = bundle.kampung_90s_kit.scene;
      const getPart = (name: string) => kit.getObjectByName(name);

      // A. WoodenPier90s — menjorok ke Empang Selatan
      const pierSrc = getPart('WoodenPier90s');
      if (pierSrc) {
        const px = POND_CENTER.x - POND_RADIUS + 1.25;
        const pz = POND_CENTER.z - 0.6;
        const pier = placeExactModel(pierSrc, px, 0.22, pz, -Math.PI / 2, 1.0, false, true, true);
        this.heroPropsRoot.add(pier);
        this.debugRefs.pier = pier;

        const pBox = new THREE.Box3().setFromObject(pier);
        this.pierZone = {
          minX: pBox.min.x + 0.05,
          maxX: pBox.max.x - 0.05,
          minZ: pBox.min.z + 0.05,
          maxZ: pBox.max.z - 0.05,
          surfaceY: 0.22,
        };
      }

      // B. SandalJepitSwallow at pier entrance
      const sandalSrc = getPart('SandalJepitSwallow');
      if (sandalSrc) {
        const sx = POND_CENTER.x - POND_RADIUS - 0.95;
        const sz = POND_CENTER.z - 0.55;
        this.heroPropsRoot.add(placeExactModel(sandalSrc, sx, getTerrainHeight(sx, sz), sz, 0.65, 1.0, true, true, true));
      }

      // C. PosRonda90s di sudut gang barat-utara
      const posSrc = getPart('PosRonda90s');
      if (posSrc) {
        const rx = -7.8;
        const rz = -6.4;
        const posRonda = placeExactModel(posSrc, rx, getTerrainHeight(rx, rz), rz, 0.48, 1.0, true, true, true, 0.04);
        this.heroPropsRoot.add(posRonda);
        this.debugRefs.pos_ronda = posRonda;
      }

      // D. SepedaBMX90s bersandar di samping Pos Ronda
      const bmxSrc = getPart('SepedaBMX90s');
      if (bmxSrc) {
        const bx = -6.1;
        const bz = -7.2;
        this.heroPropsRoot.add(placeExactModel(bmxSrc, bx, getTerrainHeight(bx, bz), bz, 1.15, 1.0, true, true, true));
      }

      // E. LincakBambu & ToplesTutupMerah di halaman depan rumah
      const benchSrc = getPart('LincakBambu');
      const jarSrc = getPart('ToplesTutupMerah');
      if (benchSrc) {
        const bx = this.jarBenchPos.x;
        const bz = this.jarBenchPos.z;
        const by = getTerrainHeight(bx, bz);
        this.heroPropsRoot.add(placeExactModel(benchSrc, bx, by, bz, 0.4, 1.0, true, true, true));
        if (jarSrc) {
          this.heroPropsRoot.add(placeExactModel(jarSrc, bx + 0.18, by + 0.47, bz - 0.04, 0, 1.0, true, true, true));
        }
      }

      // F. 3 TiangListrik90s + LayanganPutus tersangkut di kabel!
      const poleSrc = getPart('TiangListrik90s');
      const kiteSrc = getPart('LayanganPutus');
      if (poleSrc) {
        [[-8.2, -8.8], [2.8, -8.4], [11.6, -7.8]].forEach(([px, pz], idx) => {
          this.heroPropsRoot.add(placeExactModel(poleSrc, px, getTerrainHeight(px, pz), pz, 0.15, 1.0, true, true, true, 0.15));
          if (kiteSrc && idx === 1) {
            const kite = placeExactModel(kiteSrc, -2.5, getTerrainHeight(-2.5, -8.6) + 5.6, -8.6, 0.35, 1.15, false, false, false);
            this.heroPropsRoot.add(kite);
            this.hangingKites.push(kite);
          }
        });
      }

      // G. Lotus pads & blossoms on southern pond surface
      const padSrc = getPart('LotusPad');
      const blossomSrc = getPart('LotusBlossom');
      if (padSrc) {
        this.lotusPerches.forEach((p, idx) => {
          this.heroPropsRoot.add(placeExactModel(padSrc, p.x, 0.012, p.z, idx * 1.4, 0.9 + (idx % 3) * 0.15, false, false, true));
          if (blossomSrc && idx % 2 === 0) {
            this.heroPropsRoot.add(placeExactModel(blossomSrc, p.x + 0.16, 0.025, p.z - 0.12, idx * 0.9, 1.0, false, true, true));
          }
        });
      }

      // H. Cattail reeds along southern pond rim
      const reedSrc = getPart('CattailReed');
      if (reedSrc) {
        for (const rc of this.reedCenters) {
          for (let i = 0; i < 8; i++) {
            const a = (i / 8) * Math.PI * 2 + 0.3;
            const r = 0.45 + (i % 3) * 0.48;
            const rx = rc.x + Math.cos(a) * r;
            const rz = rc.y + Math.sin(a) * r;
            this.heroPropsRoot.add(placeExactModel(reedSrc, rx, getTerrainHeight(rx, rz), rz, a, 0.85 + (i % 3) * 0.16, true, true, true, 0.08));
          }
        }
      }
    }

    // 4. Mossy pond rocks
    if (bundle.rock_01 || bundle.rock_02) {
      const rockCount = 14;
      for (let i = 0; i < rockCount; i++) {
        const a = (i / rockCount) * Math.PI * 2 + 0.18;
        const rx = POND_CENTER.x + Math.cos(a) * (POND_RADIUS + 0.18 + (i % 2) * 0.2);
        const rz = POND_CENTER.z + Math.sin(a) * (POND_RADIUS + 0.18 + (i % 2) * 0.2);
        if (Math.abs(rz - (POND_CENTER.z - 0.6)) < 1.3 && rx < POND_CENTER.x) continue;
        const src = i % 2 === 0 && bundle.rock_01 ? bundle.rock_01.scene : bundle.rock_02?.scene;
        if (!src) continue;
        this.heroPropsRoot.add(placeExactModel(src, rx, getTerrainHeight(rx, rz), rz, i * 1.15, 0.85 + (i % 3) * 0.18, true, false, true, 0.10));
      }
    }

    // 5. Poly Haven storytelling props
    if (bundle.tree_stump_01) {
      const sx = TREE_POS.x - 2.3;
      const sz = TREE_POS.z + 2.0;
      this.heroPropsRoot.add(placeExactModel(bundle.tree_stump_01.scene, sx, getTerrainHeight(sx, sz), sz, 0.8, 0.72, true, true, true, 0.08));
    }
    if (bundle.wooden_bucket_01) {
      const bx = TREE_POS.x - 1.2;
      const bz = TREE_POS.z + 1.25;
      this.heroPropsRoot.add(placeExactModel(bundle.wooden_bucket_01.scene, bx, getTerrainHeight(bx, bz), bz, 1.4, 0.9, true, true, true));
    }
    if (bundle.wooden_lantern_01) {
      const lx = POND_CENTER.x - POND_RADIUS - 0.65;
      const lz = POND_CENTER.z + 0.95;
      this.heroPropsRoot.add(placeExactModel(bundle.wooden_lantern_01.scene, lx, getTerrainHeight(lx, lz), lz, 0.4, 1.0, true, true, true));
    }

    // 6. Nano Banana tropical bush hedges, coconut palms & kampung flowers (1 draw call each!)
    this.buildNanoBananaBushes();
    this.buildCoconutPalms();
    this.buildKampungFlowers();
  }

  private buildNanoBananaBushes(): void {
    const bushTex = loadCutoutBotanicalTexture(assetUrl('assets/tropical-bush-nb.png'), 24, 2.4);
    const cardGeo = new THREE.PlaneGeometry(1.18, 1.08, 2, 2);
    cardGeo.translate(0, 0.54, 0);
    const pos = cardGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      pos.setZ(i, -(px * px) * 0.22 + (py / 1.08) * 0.06);
    }
    cardGeo.computeVertexNormals();

    const bushMat = new THREE.MeshStandardMaterial({
      map: bushTex.map,
      normalMap: bushTex.normalMap,
      normalScale: new THREE.Vector2(1.1, 1.1),
      alphaTest: 0.36,
      transparent: false,
      side: THREE.DoubleSide,
      roughness: 0.68,
      metalness: 0.0,
      envMapIntensity: 0.55,
    });

    const extraSpots: { x: number; z: number; scale: number }[] = [
      // Dense natural hedge bordering East garden & bamboo segments
      { x: 13.8, z: -7.6, scale: 1.25 },
      { x: 14.0, z: -2.2, scale: 1.3 },
      { x: 14.0, z: 2.8, scale: 1.22 },
      { x: 13.2, z: 6.4, scale: 1.18 },
      { x: 10.6, z: 11.4, scale: 1.2 },
      // Soft corner accents near pond & house edges
      { x: -2.6, z: 11.4, scale: 1.05 },
      { x: 3.4, z: -9.8, scale: 1.12 },
      { x: -10.5, z: -12.6, scale: 1.15 },
    ];

    const allCenters = [...this.bushes.map((b) => ({ x: b.x, z: b.z, scale: 1.05 })), ...extraSpots];
    const cardsPerBush = 12;
    const inst = new THREE.InstancedMesh(cardGeo, bushMat, allCenters.length * cardsPerBush);
    inst.castShadow = true;
    inst.receiveShadow = true;

    const dummy = new THREE.Object3D();
    const innerCol = new THREE.Color(0x7a9670);
    const outerCol = new THREE.Color(0xe6f0d2);
    const tmpCol = new THREE.Color();

    let seed = 9197;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    let idx = 0;
    for (const c of allCenters) {
      const gy = getTerrainHeight(c.x, c.z);
      for (let k = 0; k < cardsPerBush; k++) {
        const isInner = k < 4;
        const a = (k / (isInner ? 4 : 8)) * Math.PI * 2 + rand() * 0.45;
        const rad = isInner ? rand() * 0.16 : 0.24 + rand() * 0.24;
        const sc = c.scale * (isInner ? 0.92 + rand() * 0.2 : 0.78 + rand() * 0.34);
        dummy.position.set(c.x + Math.cos(a) * rad, gy - 0.08, c.z + Math.sin(a) * rad);
        dummy.rotation.set(
          (isInner ? -0.1 : -0.22) + (rand() - 0.5) * 0.18,
          a + Math.PI * 0.5 + (rand() - 0.5) * 0.55,
          (rand() - 0.5) * 0.16,
        );
        dummy.scale.set(sc, sc * (0.85 + rand() * 0.28), sc);
        dummy.updateMatrix();
        inst.setMatrixAt(idx, dummy.matrix);

        tmpCol.copy(isInner ? innerCol : outerCol);
        if (!isInner) tmpCol.offsetHSL((rand() - 0.5) * 0.03, 0, (rand() - 0.5) * 0.06);
        inst.setColorAt(idx, tmpCol);
        idx++;
      }
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    this.foliageRoot.add(inst);
  }

  private buildCoconutPalms(): void {
    const palmTex = loadCutoutBotanicalTexture(assetUrl('assets/coconut-palm-nb.png'), 22, 1.8);
    const planeW = 6.8;
    const planeH = 11.4;
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    [0, Math.PI / 2].forEach((ang, pIdx) => {
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);
      const hw = planeW * 0.5;
      const base = pIdx * 4;
      positions.push(-hw * cosA, 0, -hw * sinA, hw * cosA, 0, hw * sinA, -hw * cosA, planeH, -hw * sinA, hw * cosA, planeH, hw * sinA);
      normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
      uvs.push(0, 0, 1, 0, 0, 1, 1, 1);
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    });

    const palmGeo = new THREE.BufferGeometry();
    palmGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    palmGeo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    palmGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    palmGeo.setIndex(indices);

    const palmMat = new THREE.MeshStandardMaterial({
      map: palmTex.map,
      alphaTest: 0.34,
      transparent: false,
      side: THREE.DoubleSide,
      roughness: 0.78,
      metalness: 0.0,
      envMapIntensity: 0.45,
    });

    // Placed behind North/West houses, Musholla & East garden — leaving South-Southwest sky OPEN!
    const spots: [number, number, number][] = [
      [-18.0, -18.0, 1.08], [-11.5, -22.5, 1.15], [-2.5, -21.0, 1.05],
      [6.5, -22.0, 1.18], [16.0, -18.5, 1.1], [19.5, -9.0, 1.04],
      [20.5, 0.5, 1.12], [18.5, 9.5, 1.0], [-20.5, -8.0, 1.14],
      [-21.5, 2.5, 1.06], [-26.5, -14.5, 1.2], [-25.0, -23.5, 1.16],
      [14.5, -28.0, 1.22], [-6.5, -29.5, 1.18],
    ];
    const inst = new THREE.InstancedMesh(palmGeo, palmMat, spots.length);
    inst.receiveShadow = true;

    const dummy = new THREE.Object3D();
    spots.forEach(([x, z, sc], i) => {
      dummy.position.set(x, getTerrainHeight(x, z) - 0.35, z);
      dummy.rotation.set(0, i * 0.85, (i % 2 === 0 ? 1 : -1) * 0.04);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    });
    inst.instanceMatrix.needsUpdate = true;
    this.heroPropsRoot.add(inst);
  }

  private buildKampungFlowers(): void {
    const flowerTex = loadCutoutBotanicalTexture(assetUrl('assets/kampung-flowers-nb.png'), 24, 2.0);
    const w = 0.76;
    const h = 0.68;
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    [0, Math.PI / 2].forEach((ang, pIdx) => {
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);
      const hw = w * 0.5;
      const base = pIdx * 4;
      positions.push(-hw * cosA, 0, -hw * sinA, hw * cosA, 0, hw * sinA, -hw * cosA, h, -hw * sinA, hw * cosA, h, hw * sinA);
      normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
      uvs.push(0, 0, 1, 0, 0, 1, 1, 1);
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    });

    const fGeo = new THREE.BufferGeometry();
    fGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    fGeo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    fGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    fGeo.setIndex(indices);

    const fMat = new THREE.MeshStandardMaterial({
      map: flowerTex.map,
      alphaTest: 0.36,
      transparent: false,
      side: THREE.DoubleSide,
      roughness: 0.72,
      metalness: 0.0,
      envMapIntensity: 0.5,
    });

    const perPerch = 3;
    const inst = new THREE.InstancedMesh(fGeo, fMat, this.flowerPerches.length * perPerch);
    inst.castShadow = true;
    inst.receiveShadow = true;

    const dummy = new THREE.Object3D();
    let idx = 0;
    this.flowerPerches.forEach((p, pi) => {
      for (let k = 0; k < perPerch; k++) {
        const a = (k / perPerch) * Math.PI * 2 + pi * 0.7;
        const r = k === 0 ? 0 : 0.38;
        const fx = p.x + Math.cos(a) * r;
        const fz = p.z + Math.sin(a) * r;
        const sc = k === 0 ? 1.05 : 0.76 + (k % 2) * 0.16;
        dummy.position.set(fx, getTerrainHeight(fx, fz) - 0.04, fz);
        dummy.rotation.set(0, a, 0);
        dummy.scale.setScalar(sc);
        dummy.updateMatrix();
        inst.setMatrixAt(idx++, dummy.matrix);
      }
    });
    inst.instanceMatrix.needsUpdate = true;
    this.foliageRoot.add(inst);
  }

  public getWalkableHeight(x: number, z: number): number {
    const terrainY = getTerrainHeight(x, z);
    if (
      this.pierZone &&
      x >= this.pierZone.minX &&
      x <= this.pierZone.maxX &&
      z >= this.pierZone.minZ &&
      z <= this.pierZone.maxZ
    ) {
      return Math.max(terrainY, this.pierZone.surfaceY);
    }
    return terrainY;
  }

  public isOverPier(x: number, z: number): boolean {
    if (!this.pierZone) return false;
    return x >= this.pierZone.minX && x <= this.pierZone.maxX && z >= this.pierZone.minZ && z <= this.pierZone.maxZ;
  }

  public isNearTree(x: number, z: number): boolean {
    return Math.hypot(x - TREE_POS.x, z - TREE_POS.z) < TREE_TRUNK_RADIUS + 2.2;
  }

  public update(
    elapsedTime: number,
    skyColor: THREE.Color,
    sunColor: THREE.Color,
    sunPos: THREE.Vector3,
    dayProgress: number,
    windActive: boolean,
  ): void {
    this.water.updateUniforms(elapsedTime, skyColor, sunColor, sunPos);
    this.kampungBuildings.update(elapsedTime, dayProgress, windActive);

    const pulse = 0.5 + 0.5 * Math.sin(elapsedTime * 3.0);
    (this.sapRingMesh.material as THREE.MeshBasicMaterial).opacity = 0.26 + pulse * 0.34;
    this.sapRingMesh.scale.setScalar(0.96 + pulse * 0.07);

    // Pos Ronda bulb warms up right around 17:22–17:30!
    const lampOn = THREE.MathUtils.smoothstep(dayProgress, 0.68, 0.78);
    this.posRondaBulbLight.intensity = 0.25 + lampOn * 3.2 + Math.sin(elapsedTime * 5.0) * 0.08 * lampOn;

    const kiteAmp = windActive ? 0.42 : 0.14;
    for (const k of this.hangingKites) {
      k.rotation.z = Math.sin(elapsedTime * (windActive ? 4.2 : 1.8)) * kiteAmp;
      k.rotation.x = Math.cos(elapsedTime * (windActive ? 3.5 : 1.4)) * kiteAmp * 0.6;
    }
  }
}
