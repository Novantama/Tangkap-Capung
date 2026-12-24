import * as THREE from 'three';
import type { LoadedAssetBundle } from './AssetLoader';
import { WaterSystem } from './WaterSystem';
import {
  POND_CENTER,
  POND_RADIUS,
  TREE_POS,
  TREE_TRUNK_RADIUS,
  WORLD_RADIUS,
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

function fbm2D(x: number, z: number): number {
  return (
    Math.sin(x * 0.14) * Math.cos(z * 0.13) * 0.24 +
    Math.sin((x + z) * 0.08) * 0.16 +
    Math.sin(x * 0.31 - z * 0.27) * 0.065 +
    Math.cos(x * 0.58 + z * 0.49) * 0.025
  );
}

/**
 * Shared heightfield for undulating Indonesian kampung terrain + sunken lotus pond basin.
 */
export function getTerrainHeight(x: number, z: number): number {
  const distPond = Math.hypot(x - POND_CENTER.x, z - POND_CENTER.z);
  const distTree = Math.hypot(x - TREE_POS.x, z - TREE_POS.z);

  let h = fbm2D(x, z);

  // Subtle mound under the Hero Jackfruit Tree
  if (distTree < 5.2) {
    const t = 1 - distTree / 5.2;
    h += t * t * 0.42;
  }

  // Sunken lotus pond basin
  if (distPond < POND_RADIUS + 2.5) {
    const t = Math.max(0, 1 - distPond / (POND_RADIUS + 2.5));
    h = THREE.MathUtils.lerp(h, -0.88, t * t);
  }

  // Surrounding kampung hillside rim for natural framing
  const distCenter = Math.hypot(x, z);
  if (distCenter > WORLD_RADIUS) {
    const rim = (distCenter - WORLD_RADIUS) / 14;
    h += rim * rim * 4.2 + Math.sin(Math.atan2(z, x) * 5.0) * rim * 1.25;
  }

  return h;
}

/**
 * Helper to place a cloned GLTF model cleanly grounded at (x, y, z) normalized to a target height.
 */
function placeNormalizedModel(
  template: THREE.Object3D,
  targetHeight: number,
  x: number,
  y: number,
  z: number,
  rotY = 0,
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
          mat.envMapIntensity = 1.05;
        }
      }
    }
  });

  const box = new THREE.Box3().setFromObject(clone);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const scale = size.y > 0.001 ? targetHeight / size.y : 1;
  clone.scale.setScalar(scale);
  clone.position.set(-center.x * scale, -box.min.y * scale - sinkY, -center.z * scale);

  holder.position.set(x, y, z);
  holder.rotation.y = rotY;
  holder.add(clone);
  return holder;
}

/**
 * Ultra-Detailed Indonesian Kampung Environment:
 *  - 192x192 sculpted terrain with 3-biome Poly Haven PBR splatting (`aerial_grass_rock`,
 *    `forrest_ground_01`, `mud_forest`) + wet shoreline specular sheen
 *  - Real planar-reflected `WaterSystem` pond with Beer-Lambert depth & caustics
 *  - Poly Haven photogrammetry hero trees (`island_tree_01` Jackfruit Tree, `island_tree_02`),
 *    mossy boulders (`rock_moss_set_01`, `boulder_01`), walkable wooden pier (`modular_wooden_pier`),
 *    stump, bucket, warm tungsten lantern, shrubs, ferns, and wildflowers
 *  - Blender 5.3 `kampung_hero_kit.glb`: hanging Jackfruits, glowing Amber Sap Wound,
 *    curled 3D Lotus Pads & Blossoms, Cattail Reeds, and Joglo/Limasan Houses
 */
export class Environment {
  public readonly group = new THREE.Group();
  public readonly water = new WaterSystem();
  public readonly flowerPerches: THREE.Vector3[] = [];
  public readonly lotusPerches: THREE.Vector3[] = [];
  public readonly reedCenters: THREE.Vector2[] = [];
  public readonly bushes: BushCollider[] = [];
  public pierZone: WalkablePierZone | null = null;

  private readonly sapRingMesh: THREE.Mesh;
  private readonly sapGlowMesh: THREE.Mesh;
  private readonly lanternLight: THREE.PointLight;
  private readonly windowMaterials: THREE.MeshStandardMaterial[] = [];
  private readonly foliageRoot = new THREE.Group();
  private readonly fallbackTreeGroup = new THREE.Group();
  private readonly heroPropsRoot = new THREE.Group();
  private readonly lanternLights: THREE.PointLight[] = [];

  constructor() {
    this.reedCenters.push(
      new THREE.Vector2(-10.5, 6.5),
      new THREE.Vector2(9.5, 8.5),
      new THREE.Vector2(-1.5, -12.5),
    );

    this.buildSculptedSplatTerrain();
    this.group.add(this.water.mesh);
    this.group.add(this.heroPropsRoot);
    this.group.add(this.foliageRoot);

    // Warm kampung lantern point light (gentle ambient fill that intensifies at Maghrib)
    this.lanternLight = new THREE.PointLight(0xffa94d, 0.8, 12, 1.8);
    const pierLanternY = getTerrainHeight(POND_CENTER.x - POND_RADIUS - 0.8, POND_CENTER.z + 1.8) + 1.65;
    this.lanternLight.position.set(POND_CENTER.x - POND_RADIUS - 0.8, pierLanternY, POND_CENTER.z + 1.8);
    this.group.add(this.lanternLight);
    this.lanternLights.push(this.lanternLight);

    // Interactive Sap Wound beacon at the Jackfruit Tree trunk (always present for gameplay!)
    const treeGroundY = getTerrainHeight(TREE_POS.x, TREE_POS.z);
    const sapMat = new THREE.MeshPhysicalMaterial({
      color: 0xf59e0b,
      emissive: new THREE.Color(0xff9a1a),
      emissiveIntensity: 1.85,
      roughness: 0.05,
      clearcoat: 1.0,
      ior: 1.48,
    });
    this.sapGlowMesh = new THREE.Mesh(new THREE.SphereGeometry(0.18, 14, 12), sapMat);
    this.sapGlowMesh.scale.set(0.9, 1.35, 0.55);
    this.sapGlowMesh.position.set(
      TREE_POS.x + 0.55,
      treeGroundY + 1.18,
      TREE_POS.z + 0.65,
    );
    this.group.add(this.sapGlowMesh);

    const ringGeo = new THREE.RingGeometry(1.55, 1.72, 36);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide,
    });
    this.sapRingMesh = new THREE.Mesh(ringGeo, ringMat);
    this.sapRingMesh.position.set(TREE_POS.x, treeGroundY + 0.06, TREE_POS.z);
    this.group.add(this.sapRingMesh);

    // Minimal placeholder tree visible only until `island_tree_01.glb` finishes loading
    this.buildFallbackTree(treeGroundY);
    this.group.add(this.fallbackTreeGroup);

    // Seed gameplay perches immediately so dragonflies spawn cleanly on frame 1
    this.seedInitialPerches();
    this.buildBambooPerimeterFence();
  }

  private seedInitialPerches(): void {
    const padOffsets: [number, number][] = [
      [-1.8, -1.2], [1.7, -1.6], [2.2, 1.2], [-0.5, 2.3],
      [-2.6, 1.1], [0.3, -0.4], [3.1, -0.2], [-1.1, -2.7],
      [0.9, 1.9], [-2.1, -0.1],
    ];
    for (const [ox, oz] of padOffsets) {
      this.lotusPerches.push(new THREE.Vector3(POND_CENTER.x + ox, 0.58, POND_CENTER.z + oz));
    }

    const flowerClusters: [number, number][] = [
      [-2.5, 2.8], [3.2, 3.8], [-5.2, 5.8], [1.5, -6.5],
      [-8.5, 0.5], [10.2, 2.0], [4.5, 7.6], [-4.2, -9.8],
    ];
    for (const [fx, fz] of flowerClusters) {
      this.flowerPerches.push(new THREE.Vector3(fx, getTerrainHeight(fx, fz) + 0.55, fz));
    }

    // Thorny bushes (gameplay obstacle that snags fresh sap)
    const bushSpots: [number, number, number][] = [
      [-12.2, -0.8, 1.35],
      [-2.8, -10.5, 1.25],
      [12.8, 3.5, 1.35],
      [4.5, 11.5, 1.3],
      [-8.8, 10.2, 1.4],
    ];
    for (const [bx, bz, r] of bushSpots) {
      this.bushes.push({ x: bx, z: bz, radius: r });
    }
  }

  private buildFallbackTree(groundY: number): void {
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.72, 4.2, 10),
      new THREE.MeshStandardMaterial({ color: 0x4b3523, roughness: 0.92 }),
    );
    trunk.position.set(TREE_POS.x, groundY + 2.0, TREE_POS.z);
    trunk.castShadow = true;
    trunk.receiveShadow = true;

    const crown = new THREE.Mesh(
      new THREE.DodecahedronGeometry(3.2, 1),
      new THREE.MeshStandardMaterial({ color: 0x2f5a20, roughness: 0.85 }),
    );
    crown.position.set(TREE_POS.x, groundY + 4.8, TREE_POS.z);
    crown.scale.set(1.15, 0.82, 1.08);
    crown.castShadow = true;
    this.fallbackTreeGroup.add(trunk, crown);
  }

  /**
   * 192x192 Terrain with 3-Biome Poly Haven PBR Splatting + Wet Shoreline Specular Sheen.
   * Vertex attributes carry biome weights (`aSplat`: R=soil/root, G=mud/pond, B=worn footpath).
   */
  private buildSculptedSplatTerrain(): void {
    const size = (WORLD_RADIUS + 26) * 2;
    const terrainGeo = new THREE.PlaneGeometry(size, size, 192, 192);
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

      // Weight R: tropical leaf-litter soil around hero tree & ridge edges
      const wSoil = THREE.MathUtils.clamp(1.0 - (dTree - 1.2) / 4.2, 0.0, 1.0);
      // Weight G: wet muddy pond basin & shoreline
      const wMud = THREE.MathUtils.clamp(1.0 - (dPond - (POND_RADIUS - 0.6)) / 2.6, 0.0, 1.0);
      // Weight B: subtle worn footpath from spawn (0, 5.5) -> Jackfruit Tree & Pond Pier
      const dPathTree = distToSegment(x, z, 0, 5.5, TREE_POS.x + 1.2, TREE_POS.z + 1.8);
      const dPathPond = distToSegment(x, z, 0, 5.5, POND_CENTER.x - POND_RADIUS + 0.2, POND_CENTER.z + 1.0);
      const wPath = Math.max(
        THREE.MathUtils.clamp(1.0 - dPathTree / 1.8, 0.0, 1.0),
        THREE.MathUtils.clamp(1.0 - dPathPond / 1.6, 0.0, 1.0),
      ) * 0.65;

      splat[i * 3] = Math.min(1, wSoil + wPath * 0.85);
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

    const grassDiff = setupTex('./assets/ph/terrain/aerial_grass_rock/aerial_grass_rock_diff_1k.jpg', true, 16);
    const grassNor = setupTex('./assets/ph/terrain/aerial_grass_rock/aerial_grass_rock_nor_gl_1k.jpg', false, 16);
    const soilDiff = setupTex('./assets/ph/terrain/forrest_ground_01/forrest_ground_01_diff_1k.jpg', true, 14);
    const mudDiff = setupTex('./assets/ph/terrain/mud_forest/mud_forest_diff_1k.jpg', true, 14);

    const groundMat = new THREE.MeshStandardMaterial({
      map: grassDiff,
      normalMap: grassNor,
      normalScale: new THREE.Vector2(1.35, 1.35),
      roughness: 0.90,
      metalness: 0.0,
    });

    // Inject 3-biome splatting + wet pond shoreline sheen into stock PBR lighting!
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

               vec3 soilCol = texture2D(uSoilMap, vTerrainWorld.xz * 0.22).rgb;
               vec3 mudCol = texture2D(uMudMap, vTerrainWorld.xz * 0.26).rgb;

               vec3 biome = mix(grassCol, soilCol, clamp(vSplat.x, 0.0, 1.0));
               biome = mix(biome, mudCol, clamp(vSplat.y, 0.0, 1.0));

               // Wet pond shoreline darkening near y <= 0.18
               float wetness = 1.0 - smoothstep(-0.08, 0.22, vTerrainWorld.y);
               biome *= mix(1.0, 0.56, wetness * 0.85);
               diffuseColor *= vec4(biome, 1.0);
             #endif`,
          )
          .replace(
            '#include <roughnessmap_fragment>',
            `#include <roughnessmap_fragment>
             float shoreWet = 1.0 - smoothstep(-0.08, 0.22, vTerrainWorld.y);
             roughnessFactor = mix(roughnessFactor, 0.14, shoreWet * 0.92);`,
          );
    };
    groundMat.customProgramCacheKey = () => 'kampung-3biome-splat-v1';

    const ground = new THREE.Mesh(terrainGeo, groundMat);
    ground.receiveShadow = true;
    this.group.add(ground);
  }

  private buildBambooPerimeterFence(): void {
    const texLoader = new THREE.TextureLoader();
    const bamMap = texLoader.load('./assets/bamboo-fence.jpg');
    bamMap.colorSpace = THREE.SRGBColorSpace;
    bamMap.wrapS = THREE.RepeatWrapping;
    bamMap.wrapT = THREE.RepeatWrapping;
    bamMap.repeat.set(2, 1);

    const postMat = new THREE.MeshStandardMaterial({
      map: bamMap,
      roughness: 0.78,
      color: 0xd9bf8c,
    });
    const postCount = 48;
    const postGeo = new THREE.CylinderGeometry(0.065, 0.08, 1.65, 7);
    const posts = new THREE.InstancedMesh(postGeo, postMat, postCount);
    posts.castShadow = true;
    posts.receiveShadow = true;

    const railGeo = new THREE.CylinderGeometry(0.042, 0.042, 3.05, 6);
    railGeo.rotateZ(Math.PI / 2);
    const rails = new THREE.InstancedMesh(railGeo, postMat, postCount * 2);
    rails.castShadow = true;

    const dummy = new THREE.Object3D();
    for (let i = 0; i < postCount; i++) {
      const a = (i / postCount) * Math.PI * 2;
      const r = WORLD_RADIUS + 0.8;
      const px = Math.cos(a) * r;
      const pz = Math.sin(a) * r;
      const py = getTerrainHeight(px, pz);

      dummy.position.set(px, py + 0.75, pz);
      dummy.rotation.set(0, -a, (Math.sin(i * 1.7) * 0.04));
      dummy.scale.set(1, 0.92 + (i % 3) * 0.08, 1);
      dummy.updateMatrix();
      posts.setMatrixAt(i, dummy.matrix);

      // Horizontal rails connecting posts
      const na = ((i + 1) / postCount) * Math.PI * 2;
      const nx = Math.cos(na) * r;
      const nz = Math.sin(na) * r;
      const mx = (px + nx) * 0.5;
      const mz = (pz + nz) * 0.5;
      const my = getTerrainHeight(mx, mz);
      const yaw = -Math.atan2(nz - pz, nx - px);

      for (let row = 0; row < 2; row++) {
        dummy.position.set(mx, my + (row === 0 ? 0.58 : 1.18), mz);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        rails.setMatrixAt(i * 2 + row, dummy.matrix);
      }
    }
    posts.instanceMatrix.needsUpdate = true;
    rails.instanceMatrix.needsUpdate = true;
    this.group.add(posts, rails);
  }

  /**
   * Attaches all loaded Poly Haven photogrammetry models + Blender 5.3 Kampung Hero Kit!
   */
  public attachLoadedAssets(bundle: LoadedAssetBundle): void {
    // 1. Hero Jackfruit Tree (island_tree_01)
    if (bundle.island_tree_01) {
      this.fallbackTreeGroup.visible = false;
      const ty = getTerrainHeight(TREE_POS.x, TREE_POS.z);
      const heroTree = placeNormalizedModel(
        bundle.island_tree_01.scene,
        9.4,
        TREE_POS.x,
        ty,
        TREE_POS.z,
        0.5,
        true,
        true,
        0.18,
      );
      this.heroPropsRoot.add(heroTree);
    }

    // 2. Surrounding tropical canopy trees (island_tree_02 & island_tree_01 instances)
    const rimTrees: [number, number, number, number, boolean][] = [
      [-18.5, -13.5, 9.8, 1.2, true],
      [19.2, -12.8, 10.6, 2.4, false],
      [16.5, 16.5, 8.8, 0.8, true],
      [-17.2, 15.2, 9.2, 3.8, false],
      [-2.0, -21.5, 11.4, 2.1, true],
      [11.8, -20.5, 9.6, 4.3, false],
    ];
    for (const [tx, tz, h, rot, use02] of rimTrees) {
      const src = use02 ? bundle.island_tree_02?.scene : bundle.island_tree_01?.scene;
      if (!src) continue;
      this.heroPropsRoot.add(
        placeNormalizedModel(src, h, tx, getTerrainHeight(tx, tz), tz, rot, true, true, 0.25),
      );
    }

    // 3. Blender 5.3 Kampung Hero Kit: Jackfruits, Sap Wound, Lotus Pads/Blossoms, Cattails, Joglo Houses
    if (bundle.kampung_hero_kit) {
      const kit = bundle.kampung_hero_kit.scene;
      const jfSrc = kit.getObjectByName('Jackfruit');
      const swSrc = kit.getObjectByName('SapWound');
      const padSrc = kit.getObjectByName('LotusPad');
      const blossomSrc = kit.getObjectByName('LotusBlossom');
      const reedSrc = kit.getObjectByName('CattailReed');
      const jogloSrc = kit.getObjectByName('JogloHouse');

      // Hang 4 sculpted spiky Buah Nangka on the hero Jackfruit Tree trunk!
      if (jfSrc) {
        const ty = getTerrainHeight(TREE_POS.x, TREE_POS.z);
        const fruitSpots: [number, number, number, number][] = [
          [0.58, 2.05, 0.42, 0.48],
          [-0.52, 2.35, 0.55, 0.54],
          [0.12, 2.75, -0.58, 0.44],
          [-0.65, 1.85, -0.25, 0.39],
        ];
        for (const [ox, oy, oz, sz] of fruitSpots) {
          this.heroPropsRoot.add(
            placeNormalizedModel(
              jfSrc,
              sz,
              TREE_POS.x + ox,
              ty + oy,
              TREE_POS.z + oz,
              Math.atan2(ox, oz),
              true,
              true,
            ),
          );
        }
      }

      if (swSrc) {
        const ty = getTerrainHeight(TREE_POS.x, TREE_POS.z);
        const wound = placeNormalizedModel(
          swSrc,
          0.46,
          TREE_POS.x + 0.58,
          ty + 1.02,
          TREE_POS.z + 0.68,
          0.65,
          false,
          false,
        );
        this.heroPropsRoot.add(wound);
        this.sapGlowMesh.visible = false; // Replaced by sculpted glowing sap wound!
      }

      // Lotus pads & blossoms floating cleanly on the planar-reflected pond
      if (padSrc) {
        this.lotusPerches.forEach((p, idx) => {
          const pad = placeNormalizedModel(
            padSrc,
            0.12 + (idx % 3) * 0.025,
            p.x,
            0.015,
            p.z,
            idx * 1.4,
            false,
            true,
          );
          pad.scale.multiplyScalar(1.35);
          this.heroPropsRoot.add(pad);

          if (blossomSrc && idx % 2 === 0) {
            const flower = placeNormalizedModel(
              blossomSrc,
              0.38,
              p.x + 0.14,
              0.08,
              p.z - 0.1,
              idx * 0.9,
              true,
              true,
            );
            this.heroPropsRoot.add(flower);
          }
        });
      }

      // Cattail reed clusters around reedCenters & pond edge
      if (reedSrc) {
        for (const rc of this.reedCenters) {
          for (let i = 0; i < 8; i++) {
            const a = (i / 8) * Math.PI * 2 + 0.3;
            const r = 0.5 + (i % 3) * 0.55;
            const rx = rc.x + Math.cos(a) * r;
            const rz = rc.y + Math.sin(a) * r;
            this.heroPropsRoot.add(
              placeNormalizedModel(
                reedSrc,
                1.45 + (i % 3) * 0.32,
                rx,
                getTerrainHeight(rx, rz),
                rz,
                a,
                true,
                true,
                0.08,
              ),
            );
          }
        }
      }

      // Authentic Indonesian Kampung Joglo/Limasan Houses on distant hillside
      if (jogloSrc) {
        const houseSpots: [number, number, number, number][] = [
          [-26.5, -26.0, 7.6, 0.55],
          [24.5, -27.5, 7.2, -0.42],
          [-28.5, 10.5, 6.8, 1.48],
        ];
        for (const [hx, hz, hh, hrot] of houseSpots) {
          const hObj = placeNormalizedModel(
            jogloSrc,
            hh,
            hx,
            getTerrainHeight(hx, hz),
            hz,
            hrot,
            true,
            true,
            0.25,
          );
          hObj.traverse((o) => {
            if ((o as THREE.Mesh).isMesh) {
              const mats = Array.isArray((o as THREE.Mesh).material)
                ? ((o as THREE.Mesh).material as THREE.Material[])
                : [(o as THREE.Mesh).material as THREE.Material];
              for (const mat of mats) {
                if (
                  mat instanceof THREE.MeshStandardMaterial &&
                  mat.name.toLowerCase().includes('window')
                ) {
                  this.windowMaterials.push(mat);
                }
              }
            }
          });
          this.heroPropsRoot.add(hObj);
        }
      }
    }

    // 4. Walkable Modular Wooden Pier extending onto the Lotus Pond!
    if (bundle.modular_wooden_pier) {
      // Pick one clean planked section if modular, otherwise normalize whole pier
      const pierSec =
        bundle.modular_wooden_pier.scene.getObjectByName('modular_wooden_pier_section_01') ??
        bundle.modular_wooden_pier.scene;
      const pierX = POND_CENTER.x - POND_RADIUS + 0.35;
      const pierZ = POND_CENTER.z + 1.25;
      const pierObj = placeNormalizedModel(pierSec, 1.38, pierX, -0.78, pierZ, Math.PI / 2, true, true);
      this.heroPropsRoot.add(pierObj);

      const pBox = new THREE.Box3().setFromObject(pierObj);
      this.pierZone = {
        minX: pBox.min.x + 0.1,
        maxX: pBox.max.x - 0.1,
        minZ: pBox.min.z + 0.1,
        maxZ: pBox.max.z - 0.1,
        surfaceY: pBox.max.y - 0.04,
      };
    }

    // 5. Mossy Pond Boulders (rock_moss_set_01 & boulder_01)
    if (bundle.rock_moss_set_01 || bundle.boulder_01) {
      const rockCount = 16;
      for (let i = 0; i < rockCount; i++) {
        const a = (i / rockCount) * Math.PI * 2 + 0.15;
        // Leave clear gap where the wooden pier touches shore
        const rx = POND_CENTER.x + Math.cos(a) * (POND_RADIUS + 0.35 + (i % 2) * 0.25);
        const rz = POND_CENTER.z + Math.sin(a) * (POND_RADIUS + 0.35 + (i % 2) * 0.25);
        if (Math.abs(rz - (POND_CENTER.z + 1.25)) < 1.35 && rx < POND_CENTER.x) continue;
        const src = i % 3 === 0 && bundle.boulder_01 ? bundle.boulder_01.scene : bundle.rock_moss_set_01?.scene;
        if (!src) continue;
        this.heroPropsRoot.add(
          placeNormalizedModel(
            src,
            0.68 + (i % 3) * 0.28,
            rx,
            getTerrainHeight(rx, rz),
            rz,
            i * 1.15,
            true,
            true,
            0.16,
          ),
        );
      }
    }

    // 6. Storytelling Kampung Props (tree_stump_01, wooden_bucket_01, wooden_lantern_01)
    if (bundle.tree_stump_01) {
      this.heroPropsRoot.add(
        placeNormalizedModel(
          bundle.tree_stump_01.scene,
          0.78,
          TREE_POS.x + 2.6,
          getTerrainHeight(TREE_POS.x + 2.6, TREE_POS.z + 2.1),
          TREE_POS.z + 2.1,
          0.8,
          true,
          true,
          0.08,
        ),
      );
    }
    if (bundle.wooden_bucket_01) {
      this.heroPropsRoot.add(
        placeNormalizedModel(
          bundle.wooden_bucket_01.scene,
          0.46,
          TREE_POS.x + 1.35,
          getTerrainHeight(TREE_POS.x + 1.35, TREE_POS.z + 1.45),
          TREE_POS.z + 1.45,
          1.4,
          true,
          true,
        ),
      );
    }
    if (bundle.wooden_lantern_01) {
      const lx = POND_CENTER.x - POND_RADIUS - 0.8;
      const lz = POND_CENTER.z + 1.8;
      this.heroPropsRoot.add(
        placeNormalizedModel(
          bundle.wooden_lantern_01.scene,
          0.62,
          lx,
          getTerrainHeight(lx, lz),
          lz,
          0.4,
          true,
          true,
        ),
      );
    }

    // 7. Shrubs, Ferns & Gazania Wildflowers
    if (bundle.shrub_01) {
      this.bushes.forEach((b, idx) => {
        this.foliageRoot.add(
          placeNormalizedModel(
            bundle.shrub_01!.scene,
            1.45,
            b.x,
            getTerrainHeight(b.x, b.z),
            b.z,
            idx * 1.9,
            true,
            true,
            0.08,
          ),
        );
      });
    }

    if (bundle.fern_02) {
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        const r = i < 6 ? 2.4 + (i % 2) * 0.9 : 13.5 + (i % 3) * 2.2;
        const fx = i < 6 ? TREE_POS.x + Math.cos(a) * r : Math.cos(a) * r;
        const fz = i < 6 ? TREE_POS.z + Math.sin(a) * r : Math.sin(a) * r;
        if (Math.hypot(fx - POND_CENTER.x, fz - POND_CENTER.z) < POND_RADIUS + 1.0) continue;
        this.foliageRoot.add(
          placeNormalizedModel(
            bundle.fern_02.scene,
            0.78 + (i % 3) * 0.18,
            fx,
            getTerrainHeight(fx, fz),
            fz,
            a,
            true,
            true,
            0.05,
          ),
        );
      }
    }

    if (bundle.flower_gazania) {
      this.flowerPerches.forEach((p, idx) => {
        this.foliageRoot.add(
          placeNormalizedModel(
            bundle.flower_gazania!.scene,
            0.52,
            p.x,
            getTerrainHeight(p.x, p.z),
            p.z,
            idx * 1.1,
            false,
            true,
          ),
        );
      });
    }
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
    return (
      x >= this.pierZone.minX &&
      x <= this.pierZone.maxX &&
      z >= this.pierZone.minZ &&
      z <= this.pierZone.maxZ
    );
  }

  public isNearTree(x: number, z: number): boolean {
    return Math.hypot(x - TREE_POS.x, z - TREE_POS.z) < TREE_TRUNK_RADIUS + 2.4;
  }

  public isNearPond(x: number, z: number): boolean {
    return Math.hypot(x - POND_CENTER.x, z - POND_CENTER.z) < POND_RADIUS + 0.35;
  }

  public update(
    elapsedTime: number,
    skyColor: THREE.Color,
    sunColor: THREE.Color,
    sunPos: THREE.Vector3,
    dayProgress: number,
  ): void {
    this.water.updateUniforms(elapsedTime, skyColor, sunColor, sunPos);

    // Pulse sap interaction ring smoothly
    const pulse = 0.5 + 0.5 * Math.sin(elapsedTime * 3.0);
    (this.sapRingMesh.material as THREE.MeshBasicMaterial).opacity = 0.28 + pulse * 0.34;
    this.sapRingMesh.scale.setScalar(0.96 + pulse * 0.08);

    // Warm lantern & Joglo house windows bloom brighter as evening approaches Maghrib!
    const duskGlow = THREE.MathUtils.smoothstep(dayProgress, 0.28, 0.85);
    for (const light of this.lanternLights) {
      light.intensity = 0.4 + duskGlow * 3.6 + Math.sin(elapsedTime * 7.2) * 0.12;
    }
    for (const wm of this.windowMaterials) {
      wm.emissiveIntensity = 0.8 + duskGlow * 2.8;
    }
  }
}

function distToSegment(px: number, pz: number, x1: number, z1: number, x2: number, z2: number): number {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const lenSq = dx * dx + dz * dz;
  const t = lenSq > 0 ? Math.max(0, Math.min(1, ((px - x1) * dx + (pz - z1) * dz) / lenSq)) : 0;
  return Math.hypot(px - (x1 + t * dx), pz - (z1 + t * dz));
}
