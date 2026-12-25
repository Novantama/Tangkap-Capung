import * as THREE from 'three';
import type { LoadedAssetBundle } from './AssetLoader';
import { KampungBuildings, type SolidBox } from './KampungBuildings';
import { KampungFarmSystem } from './KampungFarmSystem';
import { Pasar90sBackdrop } from './Pasar90sBackdrop';
import { loadCutoutBotanicalTexture, loadHyperPBRTexture } from './NanoBananaTextures';
import {
  buildOrganicWoodenBridge,
  ORGANIC_POND_CENTROID,
  ORGANIC_POND_REED_ANCHORS,
  ORGANIC_POND_STONE_ANCHORS,
  ORGANIC_POND_WATER_Y,
  projectOntoWoodenBridge,
  signedDistToOrganicPond,
} from './OrganicPondSpec';
import { BANANA_CLUMP_SPOTS, buildTropicalTrees3D, type TropicalTreesHandle } from './TropicalTrees3D';
import { WaterSystem } from './WaterSystem';
import { assetUrl } from './WebGLPreflight';
import {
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
 * Connects northern houses, Warung Bu Siti, Gang Melati, Pos Ronda, Jackfruit tree, and wooden bridge!
 */
export function getPathClearance(x: number, z: number): number {
  const dNorthRoad = distToSegment(x, z, -16.0, -12.8, 13.5, -12.2);
  const dEastTokoRoad = distToSegment(x, z, 13.5, -12.2, 25.0, -12.4);
  const dNWShopRoad = distToSegment(x, z, -16.0, -12.8, -23.2, -12.6);
  const dGangMelati = distToSegment(x, z, 0.5, -19.5, -0.6, -5.0);
  const dYardToBridge = distToSegment(x, z, -1.2, -12.5, -1.2, -1.2);
  const dYardToNangka = distToSegment(x, z, -1.2, -6.5, TREE_POS.x - 1.2, TREE_POS.z + 0.4);
  const dNangkaToPos = distToSegment(x, z, TREE_POS.x, TREE_POS.z, 15.8, -11.4);
  const dNangkaToFarm = distToSegment(x, z, 9.2, -4.6, 16.5, 4.2);
  const dFarmCentralAisle = distToSegment(x, z, 16.5, 8.2, 27.2, 8.2);
  const dFarmNorthSouthAisle = distToSegment(x, z, 21.8, -1.8, 21.8, 18.8);
  const dFarmWestEntry = distToSegment(x, z, 16.5, 4.2, 18.0, 8.2);
  const dWestAlley = distToSegment(x, z, -19.0, 2.5, -11.8, -4.8);
  const dWestToYard = distToSegment(x, z, -14.2, -11.5, -12.6, 8.8);
  const dSouthLoopW = distToSegment(x, z, -12.6, 8.8, -15.5, 16.2);
  const dSouthLoopMid = distToSegment(x, z, -15.5, 16.2, 0.0, 14.4);
  const dSouthLoopE = distToSegment(x, z, 0.0, 14.4, 13.5, 14.8);
  const dSouthToFarmGate = distToSegment(x, z, 13.5, 14.8, 22.4, 19.2);
  const dYardToBench = distToSegment(x, z, -1.2, -5.2, -5.2, -5.8);

  const minDist = Math.min(
    dNorthRoad,
    dEastTokoRoad,
    dNWShopRoad,
    dGangMelati,
    dYardToBridge,
    dYardToNangka,
    dNangkaToPos,
    dNangkaToFarm,
    dFarmCentralAisle,
    dFarmNorthSouthAisle,
    dFarmWestEntry,
    dWestAlley,
    dWestToYard,
    dSouthLoopW,
    dSouthLoopMid,
    dSouthLoopE,
    dSouthToFarmGate,
    dYardToBench,
  );
  const pathVal = THREE.MathUtils.clamp(1.0 - (minDist - 1.05) / 1.55, 0.0, 1.0);

  // Swept central courtyard & shop yards
  const dCenterYard = Math.hypot(x - -1.2, z - -5.5);
  const centerClear = THREE.MathUtils.clamp(1.0 - (dCenterYard - 2.6) / 2.4, 0.0, 1.0);
  const dWarungYard = Math.hypot(x - 6.8, z - -13.2);
  const warungClear = THREE.MathUtils.clamp(1.0 - (dWarungYard - 2.4) / 2.0, 0.0, 1.0);
  const dTokoSembakoYard = Math.hypot(x - 23.5, z - -12.6);
  const tokoSembakoClear = THREE.MathUtils.clamp(1.0 - (dTokoSembakoYard - 2.2) / 2.0, 0.0, 1.0);
  const dWarkopYard = Math.hypot(x - -15.5, z - 16.2);
  const warkopClear = THREE.MathUtils.clamp(1.0 - (dWarkopYard - 2.1) / 1.8, 0.0, 1.0);

  return Math.max(pathVal, centerClear * 0.94, warungClear * 0.95, tokoSembakoClear * 0.92, warkopClear * 0.92);
}

/**
 * Gentle open Indonesian kampung terrain contour with organic asymmetric pond basin!
 */
export function getTerrainHeight(x: number, z: number): number {
  const pondSignedDist = signedDistToOrganicPond(x, z);
  const distTree = Math.hypot(x - TREE_POS.x, z - TREE_POS.z);

  let h = fbm2D(x, z);

  // Gentle root mound under the Jackfruit Tree
  if (distTree < 4.2) {
    const t = 1 - distTree / 4.2;
    h += t * t * 0.22;
  }

  // Organic asymmetric sunken lotus pond basin following `pond-organic-contour.json`
  if (pondSignedDist < 2.2) {
    const t = THREE.MathUtils.clamp((2.2 - pondSignedDist) / 4.4, 0, 1);
    const smoothT = t * t * (3 - 2 * t);
    h = THREE.MathUtils.lerp(h, -1.02, smoothT);
  }

  // Gentle rise ONLY behind distant northern neighborhood
  if (z < -28) {
    const nz = Math.min(1, (-28 - z) / 30);
    h += nz * nz * 1.45;
  }

  // Open gentle slope downward toward distant southern rice fields & sunset horizon
  if (z > 27) {
    const sz = Math.min(1, (z - 27) / 32);
    h -= sz * 0.78;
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

const UTILITY_POLE_SPOTS: [number, number][] = [
  [-11.4, -13.2],
  [1.8, -13.6],
  [13.2, -11.6],
];

function pushOntoPondBank(x: number, z: number, minBankDist = 0.48): [number, number] {
  const sd = signedDistToOrganicPond(x, z);
  if (sd >= minBankDist) return [x, z];
  const eps = 0.25;
  const gx = signedDistToOrganicPond(x + eps, z) - signedDistToOrganicPond(x - eps, z);
  const gz = signedDistToOrganicPond(x, z + eps) - signedDistToOrganicPond(x, z - eps);
  const gLen = Math.hypot(gx, gz);
  if (gLen > 0.001) {
    const push = minBankDist - sd + 0.05;
    return [x + (gx / gLen) * push, z + (gz / gLen) * push];
  }
  return [x, z];
}

export class Environment {
  public readonly group = new THREE.Group();
  public readonly water: WaterSystem;
  public readonly kampungBuildings: KampungBuildings;
  public readonly farmSystem: KampungFarmSystem;
  public readonly pasarBackdrop: Pasar90sBackdrop;

  public readonly flowerPerches: THREE.Vector3[] = [];
  public readonly porchFlowerPerches: THREE.Vector3[] = [];
  public readonly lotusPerches: THREE.Vector3[] = [];
  public readonly reedCenters: THREE.Vector2[] = [];
  public readonly bananaGroveCenters: THREE.Vector2[] = [];
  public readonly bushes: BushCollider[] = [];
  public readonly propColliders: BushCollider[] = [];
  public readonly solidBoxes: SolidBox[] = [];
  public readonly farmBedBoxes: SolidBox[] = [];
  public readonly walkBounds: WalkBounds = { minX: -28.0, maxX: 30.0, minZ: -20.5, maxZ: 24.0 };
  public readonly clotheslinePos: THREE.Vector3;

  public pierZone: WalkablePierZone | null = null;
  public bridgeBaseDeckY = 0.28;
  public readonly debugRefs: Record<string, THREE.Object3D> = {};

  private readonly sapRingMesh: THREE.Mesh;
  private readonly posRondaBulbLight: THREE.PointLight;
  private readonly heroPropsRoot = new THREE.Group();
  public readonly foliageRoot = new THREE.Group();
  private readonly jarInteriorGroup = new THREE.Group();
  private readonly hangingKites: THREE.Object3D[] = [];
  private readonly tropicalTrees: TropicalTreesHandle;
  private readonly nangkaWindUniforms = {
    uTime: { value: 0 },
    uWind: { value: 0.2 },
    uSunDir: { value: new THREE.Vector3(0.4, 0.4, -0.8) },
    uSunColor: { value: new THREE.Color(0xffe1a8) },
  };
  private jarCount = 0;

  private readonly jarBenchPos = { x: -5.2, z: -5.8 };

  constructor(supportsHalfFloat = true) {
    this.water = new WaterSystem(supportsHalfFloat);
    this.kampungBuildings = new KampungBuildings(getTerrainHeight);
    this.solidBoxes.push(...this.kampungBuildings.solidBoxes);
    this.propColliders.push(...this.kampungBuildings.poleColliders);
    for (const [px, pz] of UTILITY_POLE_SPOTS) {
      this.propColliders.push({ x: px, z: pz, radius: 0.26 });
    }
    for (const [bx, bz, sc] of BANANA_CLUMP_SPOTS) {
      this.propColliders.push({ x: bx, z: bz, radius: 0.68 * sc });
    }
    for (const [rx, rz] of ORGANIC_POND_STONE_ANCHORS) {
      this.propColliders.push({ x: rx, z: rz, radius: 0.48 });
    }
    // Lincak bamboo bench & glass jar solid collider
    this.solidBoxes.push({
      minX: -6.15,
      maxX: -4.25,
      minZ: -6.35,
      maxZ: -5.25,
    });
    this.porchFlowerPerches.push(...this.kampungBuildings.porchFlowerPerches);
    this.clotheslinePos = this.kampungBuildings.clotheslinePos;

    for (const [rx, rz] of ORGANIC_POND_REED_ANCHORS) {
      this.reedCenters.push(new THREE.Vector2(rx, rz));
    }

    this.bananaGroveCenters.push(
      new THREE.Vector2(30.2, -5.5),
      new THREE.Vector2(30.5, 1.5),
      new THREE.Vector2(30.2, 8.8),
      new THREE.Vector2(29.6, 15.8),
      new THREE.Vector2(-9.2, 23.2),
    );

    this.buildSculptedSplatTerrain();
    this.group.add(this.kampungBuildings.group);
    this.group.add(this.water.mesh);
    this.group.add(this.heroPropsRoot);
    this.group.add(this.foliageRoot);
    this.group.add(this.jarInteriorGroup);

    this.farmSystem = new KampungFarmSystem(getTerrainHeight);
    this.group.add(this.farmSystem.group);
    this.solidBoxes.push(...this.farmSystem.solidBoxes);
    this.propColliders.push(...this.farmSystem.propColliders);
    this.flowerPerches.push(...this.farmSystem.farmFlowerPerches);
    this.farmBedBoxes.push(...this.farmSystem.farmBedBoxes);

    this.pasarBackdrop = new Pasar90sBackdrop(getTerrainHeight);
    this.group.add(this.pasarBackdrop.group);
    this.solidBoxes.push(...this.pasarBackdrop.solidBoxes);
    this.propColliders.push(...this.pasarBackdrop.propColliders);

    // 1 PointLight for Pos Ronda (at [17, -12] per village-houses-layout.json; Warung has the other!)
    const prX = 17.0;
    const prZ = -12.0;
    this.posRondaBulbLight = new THREE.PointLight(0xffd275, 0.25, 13, 1.7);
    this.posRondaBulbLight.position.set(prX, getTerrainHeight(prX, prZ) + 2.35, prZ);
    this.group.add(this.posRondaBulbLight);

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
    const bridge = buildOrganicWoodenBridge(getTerrainHeight);
    this.bridgeBaseDeckY = bridge.baseDeckY;
    this.heroPropsRoot.add(bridge.group);
    this.debugRefs.pier = bridge.group;
    this.buildOrganicPondShoreReeds();
    this.buildDistantTreelineBelt();
    this.tropicalTrees = buildTropicalTrees3D(getTerrainHeight);
    this.foliageRoot.add(this.tropicalTrees.group);
    this.buildUtilityWires();
  }

  private seedInitialPerches(): void {
    const padOffsets: [number, number][] = [
      [-5.2, 4.2], [-3.4, 8.6], [3.6, 2.8], [5.8, 5.4],
      [4.2, 9.2], [-4.8, 2.4], [6.4, 7.6], [-2.2, 10.4],
    ];
    for (const [ox, oz] of padOffsets) {
      this.lotusPerches.push(new THREE.Vector3(ox, ORGANIC_POND_WATER_Y + 0.24, oz));
    }

    const flowerClusters: [number, number][] = [
      [-11.5, -11.2], [-8.8, -13.6], [4.2, -13.4], [9.8, -9.6],
      [13.4, 2.2], [-13.8, -2.5], [-14.2, 7.4], [8.8, 12.8],
    ];
    for (const [fx, fz] of flowerClusters) {
      this.flowerPerches.push(new THREE.Vector3(fx, getTerrainHeight(fx, fz) + 0.28, fz));
    }

    // Natural hedge & bush colliders kept clear of East Farm entry gate
    const bushSpots: [number, number, number][] = [
      [14.2, -3.2, 0.9],
      [13.8, 9.8, 0.9],
      [12.4, 12.2, 0.9],
      [11.2, -11.8, 0.9],
      [-13.4, 10.8, 0.9],
      [-23.2, 4.5, 0.9],
    ];
    for (const [bx, bz, r] of bushSpots) {
      this.bushes.push({ x: bx, z: bz, radius: r });
    }
  }

  private buildSculptedSplatTerrain(): void {
    const size = 188;
    const terrainGeo = new THREE.PlaneGeometry(size, size, 160, 160);
    terrainGeo.rotateX(-Math.PI / 2);

    const pos = terrainGeo.attributes.position;
    const splat = new Float32Array(pos.count * 3);

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = getTerrainHeight(x, z);
      pos.setY(i, y);

      const pondSd = signedDistToOrganicPond(x, z);
      const dTree = Math.hypot(x - TREE_POS.x, z - TREE_POS.z);

      const wSoil = THREE.MathUtils.clamp(1.0 - (dTree - 1.1) / 3.4, 0.0, 1.0);
      // 1.1m–2.4m organic mud & river-stone shoreline band following `pond-organic-contour.json`
      const wMud = THREE.MathUtils.clamp(1.0 - (pondSd - 0.1) / 2.35, 0.0, 1.0);
      const wPath = getPathClearance(x, z);

      splat[i * 3] = Math.min(1, wSoil + wPath * 0.95);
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
    const grassNor = setupTex(assetUrl('assets/ultimate/pbr/11_jalan_tanah_kampung_normal.jpg'), false, 18);
    const soilDiff = setupTex(assetUrl('assets/ultimate/surfaces/11_jalan_tanah_kampung.jpg'), true, 18);
    const mudDiff = setupTex(assetUrl('assets/ultimate/surfaces/09_tepi_empang_lumpur_batu.jpg'), true, 16);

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
   * Lush pond-edge reeds (`19_alang_alang_empang_alpha.png`) strictly rooted on the
   * muddy/grassy bank (`sd >= 0.48`) so no plant floats over open pond water.
   */
  private buildOrganicPondShoreReeds(): void {
    const loader = new THREE.TextureLoader();
    const makeCrossGeo = (w: number, h: number, planes = 3) => {
      const pos: number[] = [];
      const nrm: number[] = [];
      const uv: number[] = [];
      const idx: number[] = [];
      const hw = w * 0.5;
      for (let pIdx = 0; pIdx < planes; pIdx++) {
        const ang = (pIdx / planes) * Math.PI;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        const base = pIdx * 4;
        pos.push(-hw * ca, 0, -hw * sa, hw * ca, 0, hw * sa, -hw * ca, h, -hw * sa, hw * ca, h, hw * sa);
        nrm.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
        uv.push(0, 0, 1, 0, 0, 1, 1, 1);
        idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      return g;
    };

    const reedTex = loader.load(assetUrl('assets/ultimate/sprites/19_alang_alang_empang_alpha.png'));
    reedTex.colorSpace = THREE.SRGBColorSpace;
    const reedMat = new THREE.MeshStandardMaterial({
      map: reedTex,
      alphaTest: 0.50,
      transparent: false,
      side: THREE.DoubleSide,
      roughness: 0.76,
    });
    const reedInst = new THREE.InstancedMesh(makeCrossGeo(1.18, 1.75, 3), reedMat, ORGANIC_POND_REED_ANCHORS.length * 3);
    reedInst.castShadow = true;
    reedInst.receiveShadow = true;

    // Photorealistic floating lotus accents (`20_teratai_empang_alpha.png`) on water surface
    const lotusTex = loader.load(assetUrl('assets/ultimate/sprites/20_teratai_empang_alpha.png'));
    lotusTex.colorSpace = THREE.SRGBColorSpace;
    const lotusGeo = new THREE.PlaneGeometry(1.05, 1.05);
    lotusGeo.rotateX(-Math.PI / 2);
    const lotusMat = new THREE.MeshStandardMaterial({
      map: lotusTex,
      alphaTest: 0.4,
      transparent: false,
      side: THREE.DoubleSide,
      roughness: 0.55,
    });
    const lotusInst = new THREE.InstancedMesh(lotusGeo, lotusMat, this.lotusPerches.length);
    lotusInst.receiveShadow = true;
    const lotusDummy = new THREE.Object3D();
    this.lotusPerches.forEach((p, idx) => {
      lotusDummy.position.set(p.x + 0.45, ORGANIC_POND_WATER_Y + 0.025, p.z + 0.35);
      lotusDummy.rotation.set(0, idx * 1.35, 0);
      lotusDummy.scale.setScalar(0.85 + (idx % 3) * 0.16);
      lotusDummy.updateMatrix();
      lotusInst.setMatrixAt(idx, lotusDummy.matrix);
    });
    lotusInst.instanceMatrix.needsUpdate = true;
    this.foliageRoot.add(lotusInst);

    const dummy = new THREE.Object3D();
    let rIdx = 0;
    ORGANIC_POND_REED_ANCHORS.forEach(([ax, az], ai) => {
      for (let k = 0; k < 3; k++) {
        const ang = ai * 1.1 + k * 2.1;
        const rad = k === 0 ? 0 : 0.75 + (k % 2) * 0.45;
        const [rx, rz] = pushOntoPondBank(ax + Math.cos(ang) * rad, az + Math.sin(ang) * rad, 0.48);
        dummy.position.set(rx, getTerrainHeight(rx, rz) - 0.24, rz);
        dummy.rotation.set(0, ang, (k - 1) * 0.04);
        dummy.scale.setScalar(0.82 + (k % 3) * 0.16);
        dummy.updateMatrix();
        reedInst.setMatrixAt(rIdx++, dummy.matrix);
      }
    });
    reedInst.instanceMatrix.needsUpdate = true;
    this.foliageRoot.add(reedInst);
  }

  /**
   * Single-draw-call distant 3D kampung treeline silhouette belt bridging flat outer
   * ground and the sunset horizon while keeping a sunset gap at azimuth -1.25 ± 0.25.
   */
  private buildDistantTreelineBelt(): void {
    const loader = new THREE.TextureLoader();
    const treeTex = loader.load(assetUrl('assets/ultimate/sprites/14_pohon_mangga_kampung_alpha.png'));
    treeTex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshStandardMaterial({
      map: treeTex,
      color: 0x6d7d5c,
      alphaTest: 0.45,
      transparent: false,
      side: THREE.DoubleSide,
      roughness: 0.88,
      envMapIntensity: 0.35,
    });

    const w = 8.8;
    const h = 7.8;
    const hw = w * 0.5;
    const pos: number[] = [];
    const nrm: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let p = 0; p < 3; p++) {
      const ang = (p / 3) * Math.PI;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const base = p * 4;
      pos.push(-hw * ca, 0, -hw * sa, hw * ca, 0, hw * sa, -hw * ca, h, -hw * sa, hw * ca, h, hw * sa);
      nrm.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
      uv.push(0, 0, 1, 0, 0, 1, 1, 1);
      idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);

    const spots: { x: number; z: number; rot: number; sc: number }[] = [];
    const total = 44;
    for (let i = 0; i < total; i++) {
      const a = (i / total) * Math.PI * 2 + Math.sin(i * 2.7) * 0.05;
      // Leave sunset corridor open around azimuth -1.25 ± 0.25 (sin(-1.25), -cos(-1.25))
      const azDiff = Math.abs(Math.atan2(Math.sin(a - -1.25), Math.cos(a - -1.25)));
      if (azDiff < 0.25) continue;
      const r = 48 + (i % 5) * 3.8 + Math.sin(i * 1.9) * 2.0;
      const x = Math.sin(a) * r;
      const z = -Math.cos(a) * r;
      spots.push({ x, z, rot: i * 1.17, sc: 0.85 + (i % 4) * 0.16 });
    }

    const inst = new THREE.InstancedMesh(geo, mat, spots.length);
    inst.receiveShadow = false;
    inst.castShadow = false;
    const dummy = new THREE.Object3D();
    spots.forEach((s, i) => {
      dummy.position.set(s.x, getTerrainHeight(s.x, s.z) - 0.55, s.z);
      dummy.rotation.set(0, s.rot, 0);
      dummy.scale.set(s.sc * 1.05, s.sc * (0.88 + (i % 3) * 0.12), s.sc * 1.05);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    });
    inst.instanceMatrix.needsUpdate = true;
    this.foliageRoot.add(inst);
  }

  private addInstancedFromTemplate(
    targetGroup: THREE.Group,
    template: THREE.Object3D,
    placements: { x: number; y: number; z: number; rotY: number; scale: number; sinkY?: number }[],
    castShadow: boolean,
    receiveShadow: boolean,
    groundAlign = true,
  ): void {
    if (placements.length === 0) return;
    const clone = template.clone(true);
    clone.position.set(0, 0, 0);
    clone.rotation.set(0, 0, 0);
    clone.scale.setScalar(1);
    clone.updateMatrixWorld(true);

    const groundOffset = groundAlign ? -new THREE.Box3().setFromObject(clone).min.y : 0;
    const parts: { geo: THREE.BufferGeometry; mat: THREE.Material | THREE.Material[]; localMat: THREE.Matrix4 }[] = [];

    clone.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mat of mats) {
          if (mat instanceof THREE.MeshStandardMaterial) {
            mat.envMapIntensity = 0.72;
          }
        }
        parts.push({
          geo: m.geometry,
          mat: m.material,
          localMat: m.matrixWorld.clone(),
        });
      }
    });

    const dummy = new THREE.Object3D();
    const instMat = new THREE.Matrix4();
    for (const part of parts) {
      const inst = new THREE.InstancedMesh(part.geo, part.mat, placements.length);
      inst.castShadow = castShadow;
      inst.receiveShadow = receiveShadow;
      for (let i = 0; i < placements.length; i++) {
        const p = placements[i];
        dummy.position.set(p.x, p.y + (groundOffset - (p.sinkY ?? 0)) * p.scale, p.z);
        dummy.rotation.set(0, p.rotY, 0);
        dummy.scale.setScalar(p.scale);
        dummy.updateMatrix();
        instMat.multiplyMatrices(dummy.matrix, part.localMat);
        inst.setMatrixAt(i, instMat);
      }
      inst.instanceMatrix.needsUpdate = true;
      targetGroup.add(inst);
    }
  }

  private buildUtilityWires(): void {
    const wireMat = new THREE.MeshBasicMaterial({ color: 0x1a1a1a });
    const poles = UTILITY_POLE_SPOTS.map(
      ([px, pz]) => new THREE.Vector3(px, getTerrainHeight(px, pz) + 6.3, pz),
    );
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
    // 1. Pohon Nangka Besar di sisi timur pekarangan (Sculpted organic Blender 5.3 hero!)
    if (bundle.pohon_nangka) {
      const ty = getTerrainHeight(TREE_POS.x, TREE_POS.z);
      const nangka = placeExactModel(bundle.pohon_nangka.scene, TREE_POS.x, ty, TREE_POS.z, -0.5, 1.0, true, true, true, 0.08);
      const barkPbr = loadHyperPBRTexture(assetUrl('assets/jackfruit-bark.jpg'), {
        repeatX: 2,
        repeatY: 2,
        normalStrength: 2.8,
        baseRoughness: 0.88,
        roughnessVariance: 0.24,
      });
      const jfPbr = loadHyperPBRTexture(assetUrl('assets/jackfruit-skin-nb.png'), {
        repeatX: 2,
        repeatY: 2,
        normalStrength: 3.4,
        baseRoughness: 0.62,
        roughnessVariance: 0.30,
      });
      nangka.traverse((o) => {
        if (!(o as THREE.Mesh).isMesh) return;
        const mesh = o as THREE.Mesh;
        const lowName = o.name.toLowerCase();
        const hasVC = Boolean(mesh.geometry.attributes.color);
        if (lowName.includes('trunk') || lowName.includes('stem')) {
          mesh.material = new THREE.MeshStandardMaterial({
            map: barkPbr.map,
            normalMap: barkPbr.normalMap,
            normalScale: new THREE.Vector2(1.35, 1.35),
            roughnessMap: barkPbr.roughnessMap,
            roughness: 0.88,
            vertexColors: hasVC,
            envMapIntensity: 0.48,
          });
        } else if (lowName.includes('buahnangka')) {
          mesh.material = new THREE.MeshStandardMaterial({
            map: jfPbr.map,
            normalMap: jfPbr.normalMap,
            normalScale: new THREE.Vector2(1.5, 1.5),
            roughnessMap: jfPbr.roughnessMap,
            roughness: 0.62,
            metalness: 0.02,
            vertexColors: hasVC,
            envMapIntensity: 0.58,
          });
        } else if (lowName.includes('canopy')) {
          const mat = (mesh.material as THREE.MeshStandardMaterial).clone();
          mat.alphaTest = 0.40;
          mat.transparent = false;
          mat.side = THREE.DoubleSide;
          mat.roughness = 0.48;
          mat.vertexColors = hasVC;
          mat.envMapIntensity = 0.55;
          mat.onBeforeCompile = (shader) => {
            shader.uniforms.uTime = this.nangkaWindUniforms.uTime;
            shader.uniforms.uWind = this.nangkaWindUniforms.uWind;
            shader.uniforms.uSunDir = this.nangkaWindUniforms.uSunDir;
            shader.uniforms.uSunColor = this.nangkaWindUniforms.uSunColor;
            shader.vertexShader =
              `uniform float uTime;\nuniform float uWind;\n` +
              shader.vertexShader.replace(
                '#include <begin_vertex>',
                `#include <begin_vertex>
                 float tipW = smoothstep(2.6, 6.5, position.y) * clamp(length(position.xz) / 2.8, 0.15, 1.0);
                 float ph = uTime * (1.55 + uWind * 1.45) + position.x * 0.72 + position.z * 0.58;
                 float swayAmp = (0.045 + uWind * 0.085) * tipW;
                 transformed.x += sin(ph) * swayAmp;
                 transformed.z += cos(ph * 0.83) * swayAmp * 0.75;
                 transformed.y += sin(ph * 1.9 + position.x * 1.4) * swayAmp * 0.35;`,
              );
            shader.fragmentShader =
              `uniform vec3 uSunDir;\nuniform vec3 uSunColor;\n` +
              shader.fragmentShader.replace(
                '#include <opaque_fragment>',
                `float sss = pow(max(0.0, dot(normalize(vViewPosition + vec3(1e-5)), -normalize(uSunDir + vec3(1e-5)))), 2.5);
                 outgoingLight += diffuseColor.rgb * uSunColor * sss * 0.35;
                 #include <opaque_fragment>`,
              );
          };
          mat.customProgramCacheKey = () => 'nangka-canopy-wind-sss-v1';
          mesh.material = mat;
        }
      });
      this.heroPropsRoot.add(nangka);
      this.debugRefs.pohon_nangka = nangka;
    }

    // 2. Background 3D shade trees behind expanded northern/eastern/western/southern kampung
    const rimTrees: [number, number, number, number, boolean][] = [
      [-34.5, -28.5, 1.95, 1.2, true],
      [34.0, -24.5, 2.05, 2.4, false],
      [35.2, 6.5, 1.95, 0.8, true],
      [-1.5, -32.5, 2.15, 2.1, true],
      [18.0, -31.5, 1.95, 4.3, false],
      [-35.8, 13.5, 1.90, 3.1, false],
      [29.5, 26.8, 1.85, 1.9, true],
      [-2.0, 28.5, 1.90, 0.6, false],
    ];
    for (const [tx, tz, sc, rot, use02] of rimTrees) {
      const src = use02 ? bundle.island_tree_02?.scene : bundle.island_tree_01?.scene;
      if (!src) continue;
      this.heroPropsRoot.add(placeExactModel(src, tx, getTerrainHeight(tx, tz), tz, rot, sc, false, false, true, 0.25));
    }

    // 3. KAMPUNG 1990-AN HERO KIT
    if (bundle.kampung_90s_kit) {
      const kit = bundle.kampung_90s_kit.scene;
      const getPart = (name: string) => kit.getObjectByName(name);

      // B. SandalJepitSwallow at northern wooden bridge entrance
      const sandalSrc = getPart('SandalJepitSwallow');
      if (sandalSrc) {
        const sx = -2.1;
        const sz = -1.65;
        this.heroPropsRoot.add(placeExactModel(sandalSrc, sx, getTerrainHeight(sx, sz), sz, 0.55, 1.0, true, true, true));
      }

      // D. SepedaBMX90s parked outside Pos Ronda plinth
      const bmxSrc = getPart('SepedaBMX90s');
      if (bmxSrc) {
        const bx = 13.8;
        const bz = -9.6;
        this.heroPropsRoot.add(placeExactModel(bmxSrc, bx, getTerrainHeight(bx, bz), bz, 1.15, 1.0, true, true, true));
        this.propColliders.push({ x: bx, z: bz, radius: 0.52 });
      }

      // E. LincakBambu & ToplesTutupMerah di halaman depan rumah
      const benchSrc = getPart('LincakBambu');
      const jarSrc = getPart('ToplesTutupMerah');
      if (benchSrc) {
        const bx = this.jarBenchPos.x;
        const bz = this.jarBenchPos.z;
        const by = getTerrainHeight(bx, bz);
        this.heroPropsRoot.add(placeExactModel(benchSrc, bx, by, bz, 0.32, 1.0, true, true, true));
        if (jarSrc) {
          this.heroPropsRoot.add(placeExactModel(jarSrc, bx + 0.18, by + 0.47, bz - 0.04, 0, 1.0, true, true, true));
        }
      }

      // F. 3 TiangListrik90s + LayanganPutus tersangkut di kabel!
      const poleSrc = getPart('TiangListrik90s');
      const kiteSrc = getPart('LayanganPutus');
      if (poleSrc) {
        UTILITY_POLE_SPOTS.forEach(([px, pz], idx) => {
          this.heroPropsRoot.add(placeExactModel(poleSrc, px, getTerrainHeight(px, pz), pz, 0.15, 1.0, true, true, true, 0.15));
          if (kiteSrc && idx === 1) {
            const kite = placeExactModel(kiteSrc, -4.8, getTerrainHeight(-4.8, -13.4) + 5.6, -13.4, 0.35, 1.15, false, false, false);
            this.heroPropsRoot.add(kite);
            this.hangingKites.push(kite);
          }
        });
      }

      // G. Lotus pads & blossoms floating on organic pond water surface (InstancedMesh!)
      const padSrc = getPart('LotusPad');
      const blossomSrc = getPart('LotusBlossom');
      if (padSrc) {
        this.addInstancedFromTemplate(
          this.heroPropsRoot,
          padSrc,
          this.lotusPerches.map((p, idx) => ({
            x: p.x,
            y: ORGANIC_POND_WATER_Y + 0.015,
            z: p.z,
            rotY: idx * 1.4,
            scale: 0.95 + (idx % 3) * 0.16,
          })),
          false,
          true,
          false,
        );
      }
      if (blossomSrc) {
        this.addInstancedFromTemplate(
          this.heroPropsRoot,
          blossomSrc,
          this.lotusPerches
            .filter((_, idx) => idx % 2 === 0)
            .map((p, idx) => ({
              x: p.x + 0.16,
              y: ORGANIC_POND_WATER_Y + 0.03,
              z: p.z - 0.12,
              rotY: idx * 1.8,
              scale: 1.0,
            })),
          false,
          true,
          false,
        );
      }

      // H. Cattail reeds strictly rooted on organic pond bank (InstancedMesh!)
      const reedSrc = getPart('CattailReed');
      if (reedSrc) {
        const reedPlacements: { x: number; y: number; z: number; rotY: number; scale: number; sinkY: number }[] = [];
        for (const rc of this.reedCenters) {
          for (let i = 0; i < 5; i++) {
            const a = (i / 5) * Math.PI * 2 + 0.3;
            const r = 0.45 + (i % 3) * 0.42;
            const [rx, rz] = pushOntoPondBank(rc.x + Math.cos(a) * r, rc.y + Math.sin(a) * r, 0.48);
            reedPlacements.push({
              x: rx,
              y: getTerrainHeight(rx, rz),
              z: rz,
              rotY: a,
              scale: 0.85 + (i % 3) * 0.16,
              sinkY: 0.18,
            });
          }
        }
        this.addInstancedFromTemplate(this.heroPropsRoot, reedSrc, reedPlacements, false, true, true);
      }
    }

    // 4. Asymmetric 3D river stones on `pond-organic-contour.json` `riverStoneAnchorsXZ` (InstancedMesh!)
    if (bundle.rock_01 || bundle.rock_02) {
      const rock1Placements: { x: number; y: number; z: number; rotY: number; scale: number; sinkY: number }[] = [];
      const rock2Placements: { x: number; y: number; z: number; rotY: number; scale: number; sinkY: number }[] = [];
      ORGANIC_POND_STONE_ANCHORS.forEach(([rx, rz], i) => {
        const p1 = { x: rx, y: getTerrainHeight(rx, rz), z: rz, rotY: i * 1.25, scale: 0.95 + (i % 3) * 0.22, sinkY: 0.10 };
        if (i % 2 === 0 && bundle.rock_01) rock1Placements.push(p1);
        else rock2Placements.push(p1);
        const sx = rx + Math.cos(i * 2.1) * 0.72;
        const sz = rz + Math.sin(i * 2.1) * 0.72;
        const p2 = { x: sx, y: getTerrainHeight(sx, sz), z: sz, rotY: i * 0.7, scale: 0.62 + (i % 2) * 0.16, sinkY: 0.08 };
        if (i % 2 === 1 && bundle.rock_01) rock1Placements.push(p2);
        else rock2Placements.push(p2);
      });
      if (bundle.rock_01) this.addInstancedFromTemplate(this.heroPropsRoot, bundle.rock_01.scene, rock1Placements, false, true, true);
      if (bundle.rock_02) this.addInstancedFromTemplate(this.heroPropsRoot, bundle.rock_02.scene, rock2Placements, false, true, true);
    }

    // 5. Poly Haven storytelling props
    if (bundle.tree_stump_01) {
      const sx = TREE_POS.x - 2.4;
      const sz = TREE_POS.z + 1.9;
      this.heroPropsRoot.add(placeExactModel(bundle.tree_stump_01.scene, sx, getTerrainHeight(sx, sz), sz, 0.8, 0.72, true, true, true, 0.08));
      this.propColliders.push({ x: sx, z: sz, radius: 0.52 });
    }
    if (bundle.wooden_bucket_01) {
      const bx = TREE_POS.x - 1.55;
      const bz = TREE_POS.z + 1.45;
      this.heroPropsRoot.add(placeExactModel(bundle.wooden_bucket_01.scene, bx, getTerrainHeight(bx, bz), bz, 1.4, 0.9, true, true, true));
      this.propColliders.push({ x: bx, z: bz, radius: 0.34 });
    }
    if (bundle.wooden_lantern_01) {
      const lx = -0.25;
      const lz = -1.35;
      this.heroPropsRoot.add(placeExactModel(bundle.wooden_lantern_01.scene, lx, getTerrainHeight(lx, lz), lz, 0.4, 1.0, true, true, true));
      this.propColliders.push({ x: lx, z: lz, radius: 0.24 });
    }

    // 6. Volumetric 3D bushes, ferns, and 3D kampung flowers (zero flat 2D X-billboard trees!)
    this.buildNanoBananaBushes(bundle);
    this.buildKampungFlowers(bundle);

    // 7. Custom Blender 5.3 sculpted farm, chicken, barbed-wire post & 90s shop/gerobak GLB pack
    if (bundle.kampung_farm_shop_pack) {
      this.farmSystem.attachFarmGlbPack(bundle.kampung_farm_shop_pack.scene);
      const addedShopBoxes = this.kampungBuildings.attachShopGlbPack(bundle.kampung_farm_shop_pack.scene);
      this.solidBoxes.push(...addedShopBoxes);
    }

    // 8. Custom Blender 5.3 sculpted kampung architecture GLB pack (houses, warung/toko, Pos Ronda, Musholla)
    if (bundle.kampung_architecture_pack) {
      this.kampungBuildings.attachArchitectureGlbPack(bundle.kampung_architecture_pack.scene);
    }

    // 9. Custom Blender 5.3 1990s Pasar Sore backdrop & foreground kiosks/becak pack
    if (bundle.pasar_90s_pack) {
      this.pasarBackdrop.attachPasarGlbPack(bundle.pasar_90s_pack.scene);
    }
  }

  private buildNanoBananaBushes(bundle: LoadedAssetBundle): void {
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

    // Prefer genuine 3D shrub & fern GLBs batched via InstancedMesh!
    if (bundle.shrub_single) {
      const shrubPlacements = allCenters.map((c, i) => ({
        x: c.x,
        y: getTerrainHeight(c.x, c.z),
        z: c.z,
        rotY: i * 1.37,
        scale: c.scale * 1.15,
        sinkY: 0.06,
      }));
      this.addInstancedFromTemplate(this.foliageRoot, bundle.shrub_single.scene, shrubPlacements, true, true, true);
      if (bundle.fern_single) {
        const fernPlacements: { x: number; y: number; z: number; rotY: number; scale: number; sinkY: number }[] = [];
        allCenters.forEach((c, i) => {
          if (i % 2 === 0) {
            const fx = c.x + Math.cos(i * 2.1) * 0.72;
            const fz = c.z + Math.sin(i * 2.1) * 0.72;
            fernPlacements.push({
              x: fx,
              y: getTerrainHeight(fx, fz),
              z: fz,
              rotY: i * 0.9,
              scale: 0.92 + (i % 3) * 0.14,
              sinkY: 0.04,
            });
          }
        });
        this.addInstancedFromTemplate(this.foliageRoot, bundle.fern_single.scene, fernPlacements, false, true, true);
      }
      return;
    }

    // Fallback: curved hemispherical multi-card bush clusters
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

    const cardsPerBush = 12;
    const inst = new THREE.InstancedMesh(cardGeo, bushMat, allCenters.length * cardsPerBush);
    inst.castShadow = false;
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

  private buildKampungFlowers(bundle: LoadedAssetBundle): void {
    // Use real 3D flower GLB clusters batched via InstancedMesh!
    if (bundle.flower_single) {
      const flowerPlacements: { x: number; y: number; z: number; rotY: number; scale: number; sinkY: number }[] = [];
      this.flowerPerches.forEach((p, pi) => {
        for (let k = 0; k < 2; k++) {
          const a = (k / 2) * Math.PI * 2 + pi * 0.7;
          const r = k === 0 ? 0 : 0.34;
          const fx = p.x + Math.cos(a) * r;
          const fz = p.z + Math.sin(a) * r;
          flowerPlacements.push({
            x: fx,
            y: getTerrainHeight(fx, fz),
            z: fz,
            rotY: a,
            scale: k === 0 ? 1.15 : 0.9,
            sinkY: 0.03,
          });
        }
      });
      this.addInstancedFromTemplate(this.foliageRoot, bundle.flower_single.scene, flowerPlacements, false, true, true);
      return;
    }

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
    inst.castShadow = false;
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
    const bridge = projectOntoWoodenBridge(x, z, this.bridgeBaseDeckY);
    if (bridge.onBridge) {
      return Math.max(terrainY, bridge.surfaceY);
    }
    return terrainY;
  }

  public isOverPier(x: number, z: number): boolean {
    return projectOntoWoodenBridge(x, z, this.bridgeBaseDeckY).onBridge;
  }

  public getPondCentroid(): THREE.Vector2 {
    return ORGANIC_POND_CENTROID;
  }

  public isNearTree(x: number, z: number): boolean {
    return Math.hypot(x - TREE_POS.x, z - TREE_POS.z) < TREE_TRUNK_RADIUS + 2.2;
  }

  public isNearPasarKios(x: number, z: number): boolean {
    return this.pasarBackdrop.isNearPasarKios(x, z);
  }

  public updateLivingProps(
    dt: number,
    elapsedTime: number,
    playerPos: THREE.Vector3,
    playerSpeed: number,
    dayProgress = 0,
    windActive = false,
  ): void {
    this.farmSystem.update(dt, elapsedTime, playerPos, playerSpeed);
    this.pasarBackdrop.update(dt, elapsedTime, dayProgress, windActive);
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
    this.tropicalTrees.updateWind(elapsedTime, windActive);
    this.nangkaWindUniforms.uTime.value = elapsedTime;
    this.nangkaWindUniforms.uWind.value += ((windActive ? 1.0 : 0.18) - this.nangkaWindUniforms.uWind.value) * 0.06;
    this.nangkaWindUniforms.uSunDir.value.copy(sunPos).normalize();
    this.nangkaWindUniforms.uSunColor.value.copy(sunColor);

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
