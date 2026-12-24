import * as THREE from 'three';
import type { LoadedAssetBundle } from './AssetLoader';
import { loadCutoutBotanicalTexture, loadHyperPBRTexture } from './NanoBananaTextures';
import { WaterSystem } from './WaterSystem';
import { assetUrl } from './WebGLPreflight';
import {
  POND_CENTER,
  POND_RADIUS,
  TREE_POS,
  TREE_TRUNK_RADIUS,
  WORLD_RADIUS,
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

function fbm2D(x: number, z: number): number {
  return (
    Math.sin(x * 0.14) * Math.cos(z * 0.13) * 0.22 +
    Math.sin((x + z) * 0.08) * 0.14 +
    Math.sin(x * 0.31 - z * 0.27) * 0.055 +
    Math.cos(x * 0.58 + z * 0.49) * 0.02
  );
}

export function getTerrainHeight(x: number, z: number): number {
  const distPond = Math.hypot(x - POND_CENTER.x, z - POND_CENTER.z);
  const distTree = Math.hypot(x - TREE_POS.x, z - TREE_POS.z);

  let h = fbm2D(x, z);

  // Gentle root mound under the Jackfruit Tree
  if (distTree < 4.5) {
    const t = 1 - distTree / 4.5;
    h += t * t * 0.28;
  }

  // Sunken lotus pond basin
  if (distPond < POND_RADIUS + 2.4) {
    const t = Math.max(0, 1 - distPond / (POND_RADIUS + 2.4));
    h = THREE.MathUtils.lerp(h, -0.86, t * t);
  }

  // Surrounding kampung hillside rim
  const distCenter = Math.hypot(x, z);
  if (distCenter > WORLD_RADIUS) {
    const rim = (distCenter - WORLD_RADIUS) / 14;
    h += rim * rim * 3.8 + Math.sin(Math.atan2(z, x) * 5.0) * rim * 1.1;
  }

  return h;
}

/**
 * Places a 1:1 REAL-WORLD METER-SCALE GLB/glTF model cleanly grounded at (x, y, z)
 * WITHOUT destructive targetHeight/size.y distortion!
 */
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
          mat.envMapIntensity = 1.05;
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
  public readonly flowerPerches: THREE.Vector3[] = [];
  public readonly lotusPerches: THREE.Vector3[] = [];
  public readonly reedCenters: THREE.Vector2[] = [];
  public readonly bushes: BushCollider[] = [];
  public pierZone: WalkablePierZone | null = null;

  // Exposed named hero groups for runtime Box3 QA audit
  public readonly debugRefs: Record<string, THREE.Object3D> = {};

  private readonly sapRingMesh: THREE.Mesh;
  private readonly lanternLight: THREE.PointLight;
  private readonly posRondaBulbLight: THREE.PointLight;
  private readonly windowMaterials: THREE.MeshStandardMaterial[] = [];
  private readonly heroPropsRoot = new THREE.Group();
  private readonly foliageRoot = new THREE.Group();
  private readonly jarInteriorGroup = new THREE.Group();
  private readonly hangingKites: THREE.Object3D[] = [];
  private jarCount = 0;

  constructor(supportsHalfFloat = true) {
    this.water = new WaterSystem(supportsHalfFloat);
    this.reedCenters.push(
      new THREE.Vector2(-10.5, 6.5),
      new THREE.Vector2(9.5, 8.5),
      new THREE.Vector2(-1.5, -12.5),
    );

    this.buildSculptedSplatTerrain();
    this.group.add(this.water.mesh);
    this.group.add(this.heroPropsRoot);
    this.group.add(this.foliageRoot);
    this.group.add(this.jarInteriorGroup);

    // Warm kampung lantern at pond pier
    const lx = POND_CENTER.x - POND_RADIUS - 0.65;
    const lz = POND_CENTER.z + 1.55;
    this.lanternLight = new THREE.PointLight(0xffad52, 0.6, 10, 1.8);
    this.lanternLight.position.set(lx, getTerrainHeight(lx, lz) + 0.9, lz);
    this.group.add(this.lanternLight);

    // Warm 5-watt yellow tungsten bulb inside Pos Ronda RT 04!
    this.posRondaBulbLight = new THREE.PointLight(0xffd275, 0.8, 12, 1.8);
    this.posRondaBulbLight.position.set(-11.2, getTerrainHeight(-11.2, 7.6) + 1.9, 7.6);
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
    this.buildBambooPerimeterFence();
  }

  private seedInitialPerches(): void {
    const padOffsets: [number, number][] = [
      [-1.8, -1.2], [1.7, -1.6], [2.2, 1.2], [-0.5, 2.3],
      [-2.6, 1.1], [0.3, -0.4], [3.1, -0.2], [-1.1, -2.7],
      [0.9, 1.9], [-2.1, -0.1],
    ];
    for (const [ox, oz] of padOffsets) {
      this.lotusPerches.push(new THREE.Vector3(POND_CENTER.x + ox, 0.24, POND_CENTER.z + oz));
    }

    const flowerClusters: [number, number][] = [
      [-2.4, 2.6], [3.0, 3.6], [-5.0, 5.2], [1.5, -6.2],
      [-8.2, 0.6], [10.0, 2.1], [4.4, 7.2], [-4.2, -9.2],
    ];
    for (const [fx, fz] of flowerClusters) {
      this.flowerPerches.push(new THREE.Vector3(fx, getTerrainHeight(fx, fz) + 0.28, fz));
    }

    const bushSpots: [number, number, number][] = [
      [-11.8, -1.2, 0.95],
      [-2.8, -10.5, 0.95],
      [12.8, 3.5, 0.95],
      [4.5, 11.2, 0.95],
      [-8.8, 10.6, 0.95],
    ];
    for (const [bx, bz, r] of bushSpots) {
      this.bushes.push({ x: bx, z: bz, radius: r });
    }
  }

  private buildSculptedSplatTerrain(): void {
    const size = (WORLD_RADIUS + 26) * 2;
    const terrainGeo = new THREE.PlaneGeometry(size, size, 112, 112);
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

      const wSoil = THREE.MathUtils.clamp(1.0 - (dTree - 1.1) / 3.8, 0.0, 1.0);
      const wMud = THREE.MathUtils.clamp(1.0 - (dPond - (POND_RADIUS - 0.6)) / 2.5, 0.0, 1.0);
      const dPathTree = distToSegment(x, z, 0, 5.5, TREE_POS.x + 1.0, TREE_POS.z + 1.2);
      const dPathPond = distToSegment(x, z, 0, 5.5, POND_CENTER.x - POND_RADIUS - 0.5, POND_CENTER.z + 0.8);
      const dPathRonda = distToSegment(x, z, 0, 5.5, -10.5, 7.6);
      const wPath = Math.max(
        THREE.MathUtils.clamp(1.0 - dPathTree / 1.4, 0.0, 1.0),
        THREE.MathUtils.clamp(1.0 - dPathPond / 1.4, 0.0, 1.0),
        THREE.MathUtils.clamp(1.0 - dPathRonda / 1.3, 0.0, 1.0),
      ) * 0.72;

      splat[i * 3] = Math.min(1, wSoil + wPath * 0.88);
      splat[i * 3 + 1] = wMud;
      splat[i * 3 + 2] = wPath;
    }

    terrainGeo.setAttribute('aSplat', new THREE.BufferAttribute(splat, 3));
    terrainGeo.computeVertexNormals();

    const loader = new THREE.TextureLoader();
    const setupTex = (path: string, isColor: boolean, repeat = 16) => {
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
    const soilDiff = setupTex('./assets/ph/terrain/forrest_ground_01/forrest_ground_01_diff_1k.jpg', true, 14);
    const mudDiff = setupTex('./assets/ph/terrain/mud_forest/mud_forest_diff_1k.jpg', true, 14);

    const groundMat = new THREE.MeshStandardMaterial({
      map: grassDiff,
      normalMap: grassNor,
      normalScale: new THREE.Vector2(0.55, 0.55),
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

               vec3 soilCol = texture2D(uSoilMap, vTerrainWorld.xz * 0.24).rgb;
               vec3 mudCol = texture2D(uMudMap, vTerrainWorld.xz * 0.26).rgb;

               vec3 biome = mix(grassCol, soilCol, clamp(vSplat.x, 0.0, 1.0));
               biome = mix(biome, mudCol, clamp(vSplat.y, 0.0, 1.0));

               // Damp darkening ONLY on muddy pond rim (never across dry meadow!)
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
    groundMat.customProgramCacheKey = () => 'kampung-3biome-splat-v3-matte';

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
    const postGeo = new THREE.CylinderGeometry(0.055, 0.068, 1.35, 7);
    const posts = new THREE.InstancedMesh(postGeo, postMat, postCount);
    posts.castShadow = true;
    posts.receiveShadow = true;

    const railGeo = new THREE.CylinderGeometry(0.036, 0.036, 3.05, 6);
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

      dummy.position.set(px, py + 0.62, pz);
      dummy.rotation.set(0, -a, Math.sin(i * 1.7) * 0.04);
      dummy.scale.set(1, 0.94 + (i % 3) * 0.06, 1);
      dummy.updateMatrix();
      posts.setMatrixAt(i, dummy.matrix);

      const na = ((i + 1) / postCount) * Math.PI * 2;
      const nx = Math.cos(na) * r;
      const nz = Math.sin(na) * r;
      const mx = (px + nx) * 0.5;
      const mz = (pz + nz) * 0.5;
      const my = getTerrainHeight(mx, mz);
      const yaw = -Math.atan2(nz - pz, nx - px);

      for (let row = 0; row < 2; row++) {
        dummy.position.set(mx, my + (row === 0 ? 0.48 : 0.98), mz);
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

  public addCaughtDragonflyToJar(species: SpeciesDefinition): void {
    if (this.jarCount >= 10) return;
    const jx = -3.45;
    const jz = 4.65;
    const benchTopY = getTerrainHeight(-3.6, 4.7) + 0.48;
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

  /**
   * Places ALL 1:1 exact-meter Blender 5.3 & Poly Haven models cleanly with zero distortion!
   */
  public attachLoadedAssets(bundle: LoadedAssetBundle): void {
    // Ensure alpha-cutout foliage cards render cleanly with doubleSide & alphaTest!
    if (bundle.pohon_nangka) {
      const ty = getTerrainHeight(TREE_POS.x, TREE_POS.z);
      const nangka = placeExactModel(
        bundle.pohon_nangka.scene,
        TREE_POS.x,
        ty,
        TREE_POS.z,
        0.0,
        1.0,
        true,
        true,
        true,
        0.06,
      );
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

    // 2. Distant photogrammetry hillside canopy framing (strictly outside main clearing!)
    const rimTrees: [number, number, number, number, boolean][] = [
      [-19.5, -14.5, 1.8, 1.2, true],
      [20.2, -13.5, 2.1, 2.4, false],
      [17.8, 17.2, 1.75, 0.8, true],
      [-18.0, 16.0, 1.9, 3.8, false],
      [-1.5, -23.0, 2.2, 2.1, true],
      [13.0, -22.0, 1.95, 4.3, false],
    ];
    for (const [tx, tz, sc, rot, use02] of rimTrees) {
      const src = use02 ? bundle.island_tree_02?.scene : bundle.island_tree_01?.scene;
      if (!src) continue;
      this.heroPropsRoot.add(
        placeExactModel(src, tx, getTerrainHeight(tx, tz), tz, rot, sc, true, false, true, 0.25),
      );
    }

    // 3. KAMPUNG 1990-AN HERO KIT (ALL 1:1 REAL-WORLD METERS!)
    if (bundle.kampung_90s_kit) {
      const kit = bundle.kampung_90s_kit.scene;
      const getPart = (name: string) => kit.getObjectByName(name);

      // A. WoodenPier90s — intact planked jetty extending onto lotus pond (plank top = Y = 0.20m!)
      const pierSrc = getPart('WoodenPier90s');
      if (pierSrc) {
        const px = POND_CENTER.x - POND_RADIUS + 1.25;
        const pz = POND_CENTER.z + 0.8;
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

      // B. SandalJepitSwallow — white rubber flip-flops w/ blue straps left at pier entrance
      const sandalSrc = getPart('SandalJepitSwallow');
      if (sandalSrc) {
        const sx = POND_CENTER.x - POND_RADIUS - 0.95;
        const sz = POND_CENTER.z + 0.85;
        this.heroPropsRoot.add(
          placeExactModel(sandalSrc, sx, getTerrainHeight(sx, sz), sz, 0.65, 1.0, true, true, true),
        );
      }

      // C. PosRonda90s (Gardu Siskamling RT 04 w/ Kentongan & 5W yellow bulb!)
      const posSrc = getPart('PosRonda90s');
      if (posSrc) {
        const rx = -11.2;
        const rz = 7.6;
        const posRonda = placeExactModel(
          posSrc,
          rx,
          getTerrainHeight(rx, rz),
          rz,
          2.25,
          1.0,
          true,
          true,
          true,
          0.04,
        );
        this.heroPropsRoot.add(posRonda);
        this.debugRefs.pos_ronda = posRonda;
      }

      // D. SepedaBMX90s leaning cheerfully beside Pos Ronda RT 04!
      const bmxSrc = getPart('SepedaBMX90s');
      if (bmxSrc) {
        const bx = -9.1;
        const bz = 6.9;
        const bmx = placeExactModel(bmxSrc, bx, getTerrainHeight(bx, bz), bz, 1.15, 1.0, true, true, true);
        this.heroPropsRoot.add(bmx);
        this.debugRefs.sepeda_bmx = bmx;
      }

      // E. LincakBambu + ToplesTutupMerah (classic 90s dragonfly jar station!)
      const lincakSrc = getPart('LincakBambu');
      const jarSrc = getPart('ToplesTutupMerah');
      if (lincakSrc) {
        const bx = -3.6;
        const bz = 4.7;
        const by = getTerrainHeight(bx, bz);
        const bench = placeExactModel(lincakSrc, bx, by, bz, 0.48, 1.0, true, true, true);
        this.heroPropsRoot.add(bench);
        this.debugRefs.lincak = bench;

        if (jarSrc) {
          const jar = placeExactModel(jarSrc, -3.45, by + 0.48, 4.65, 0.0, 1.0, true, true, false);
          this.heroPropsRoot.add(jar);
        }
      }

      // F. Utility Poles (TiangListrik90s) + catenary wires + LayanganPutus snagged in breeze!
      const poleSrc = getPart('TiangListrik90s');
      const kiteSrc = getPart('LayanganPutus');
      if (poleSrc) {
        const poleCoords: [number, number][] = [
          [-15.5, -13.5],
          [3.5, -16.5],
          [17.8, -8.5],
        ];
        const poleTops: THREE.Vector3[] = [];
        for (const [px, pz] of poleCoords) {
          const py = getTerrainHeight(px, pz);
          this.heroPropsRoot.add(placeExactModel(poleSrc, px, py, pz, 0.15, 1.0, true, true, true, 0.15));
          poleTops.push(new THREE.Vector3(px, py + 6.55, pz));
        }

        // Catenary power wires connecting poles
        const wireMat = new THREE.LineBasicMaterial({ color: 0x1e2024 });
        for (let i = 0; i < poleTops.length - 1; i++) {
          for (const wireOff of [-0.55, 0.55]) {
            const pts: THREE.Vector3[] = [];
            for (let s = 0; s <= 16; s++) {
              const t = s / 16;
              const p = poleTops[i].clone().lerp(poleTops[i + 1], t);
              p.x += wireOff * 0.4;
              p.y -= Math.sin(t * Math.PI) * 0.55;
              pts.push(p);
            }
            const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wireMat);
            this.heroPropsRoot.add(line);

            // Hang a nostalgic Layangan Putus right on the mid wire!
            if (kiteSrc && i === 0 && wireOff > 0) {
              const kp = pts[8];
              const kite = placeExactModel(kiteSrc, kp.x, kp.y - 0.18, kp.z, 0.6, 1.0, false, true, false);
              this.heroPropsRoot.add(kite);
              this.hangingKites.push(kite);
            }
          }
        }
      }

      // G. Realistic 42cm LotusPads & 18cm LotusBlossoms on pond surface (y = 0.012)
      const padSrc = getPart('LotusPad');
      const blossomSrc = getPart('LotusBlossom');
      if (padSrc) {
        this.lotusPerches.forEach((p, idx) => {
          const pad = placeExactModel(padSrc, p.x, 0.012, p.z, idx * 1.4, 0.9 + (idx % 3) * 0.15, false, false, true);
          this.heroPropsRoot.add(pad);
          if (blossomSrc && idx % 2 === 0) {
            this.heroPropsRoot.add(
              placeExactModel(blossomSrc, p.x + 0.16, 0.025, p.z - 0.12, idx * 0.9, 1.0, false, true, true),
            );
          }
        });
      }

      // H. Cattail Reeds
      const reedSrc = getPart('CattailReed');
      if (reedSrc) {
        for (const rc of this.reedCenters) {
          for (let i = 0; i < 8; i++) {
            const a = (i / 8) * Math.PI * 2 + 0.3;
            const r = 0.5 + (i % 3) * 0.52;
            const rx = rc.x + Math.cos(a) * r;
            const rz = rc.y + Math.sin(a) * r;
            this.heroPropsRoot.add(
              placeExactModel(reedSrc, rx, getTerrainHeight(rx, rz), rz, a, 0.85 + (i % 3) * 0.16, true, true, true, 0.08),
            );
          }
        }
      }

      // I. Authentic Indonesian Kampung Joglo Houses seated firmly into sloped hills!
      const jogloSrc = getPart('JogloHouse');
      if (jogloSrc) {
        const houseSpots: [number, number, number][] = [
          [-24.5, -24.0, 0.55],
          [23.5, -25.5, -0.42],
          [-27.5, 10.5, 1.48],
        ];
        for (const [hx, hz, hrot] of houseSpots) {
          const hObj = placeExactModel(jogloSrc, hx, getTerrainHeight(hx, hz), hz, hrot, 1.0, true, false, true, 1.45);
          hObj.traverse((o) => {
            if ((o as THREE.Mesh).isMesh) {
              const mats = Array.isArray((o as THREE.Mesh).material)
                ? ((o as THREE.Mesh).material as THREE.Material[])
                : [(o as THREE.Mesh).material as THREE.Material];
              for (const mat of mats) {
                if (mat instanceof THREE.MeshStandardMaterial && mat.name.toLowerCase().includes('window')) {
                  this.windowMaterials.push(mat);
                }
              }
            }
          });
          this.heroPropsRoot.add(hObj);
        }
      }
    }

    // 4. SINGLE MOSSY POND ROCKS (rock_01 & rock_02, ~0.62..0.78m real size!)
    if (bundle.rock_01 || bundle.rock_02) {
      const rockCount = 18;
      for (let i = 0; i < rockCount; i++) {
        const a = (i / rockCount) * Math.PI * 2 + 0.12;
        const rx = POND_CENTER.x + Math.cos(a) * (POND_RADIUS + 0.18 + (i % 2) * 0.22);
        const rz = POND_CENTER.z + Math.sin(a) * (POND_RADIUS + 0.18 + (i % 2) * 0.22);
        if (Math.abs(rz - (POND_CENTER.z + 0.8)) < 1.35 && rx < POND_CENTER.x) continue;
        const src = i % 2 === 0 && bundle.rock_01 ? bundle.rock_01.scene : bundle.rock_02?.scene;
        if (!src) continue;
        this.heroPropsRoot.add(
          placeExactModel(src, rx, getTerrainHeight(rx, rz), rz, i * 1.15, 0.85 + (i % 3) * 0.18, true, false, true, 0.10),
        );
      }
    }

    // 5. Poly Haven single storytelling props (1:1 real meter scale!)
    if (bundle.tree_stump_01) {
      const sx = TREE_POS.x + 2.4;
      const sz = TREE_POS.z + 2.1;
      this.heroPropsRoot.add(placeExactModel(bundle.tree_stump_01.scene, sx, getTerrainHeight(sx, sz), sz, 0.8, 0.72, true, true, true, 0.08));
    }
    if (bundle.wooden_bucket_01) {
      const bx = TREE_POS.x + 1.25;
      const bz = TREE_POS.z + 1.35;
      this.heroPropsRoot.add(placeExactModel(bundle.wooden_bucket_01.scene, bx, getTerrainHeight(bx, bz), bz, 1.4, 0.9, true, true, true));
    }
    if (bundle.wooden_lantern_01) {
      const lx = POND_CENTER.x - POND_RADIUS - 0.65;
      const lz = POND_CENTER.z + 1.55;
      this.heroPropsRoot.add(placeExactModel(bundle.wooden_lantern_01.scene, lx, getTerrainHeight(lx, lz), lz, 0.4, 1.0, true, true, true));
    }

    // 6. Lush Nano Banana tropical bush clusters, towering coconut palms & kampung flowers (1 draw call each!)
    this.buildNanoBananaBushes();
    this.buildCoconutPalms();
    this.buildKampungFlowers();
    if (bundle.fern_single) {
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const r = i < 6 ? 2.2 + (i % 2) * 0.7 : 12.5 + (i % 3) * 2.0;
        const fx = i < 6 ? TREE_POS.x + Math.cos(a) * r : Math.cos(a) * r;
        const fz = i < 6 ? TREE_POS.z + Math.sin(a) * r : Math.sin(a) * r;
        if (Math.hypot(fx - POND_CENTER.x, fz - POND_CENTER.z) < POND_RADIUS + 0.9) continue;
        this.foliageRoot.add(
          placeExactModel(bundle.fern_single.scene, fx, getTerrainHeight(fx, fz), fz, a, 0.85 + (i % 3) * 0.16, true, false, true, 0.04),
        );
      }
    }
    // (Dried flower_single replaced by vibrant Nano Banana buildKampungFlowers() above!)
  }

  private buildNanoBananaBushes(): void {
    const bushTex = loadCutoutBotanicalTexture(assetUrl('assets/tropical-bush-nb.png'), 24, 2.4);

    // Slightly curved vertical foliage card with bottom pivot at Y=0
    const cardGeo = new THREE.PlaneGeometry(1.18, 1.08, 2, 2);
    cardGeo.translate(0, 0.54, 0);
    const pos = cardGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      const arch = -(px * px) * 0.22 + (py / 1.08) * 0.06;
      pos.setZ(i, arch);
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
      { x: -13.5, z: -2.0, scale: 1.25 },
      { x: -11.5, z: -10.8, scale: 1.15 },
      { x: -3.5, z: -13.2, scale: 1.2 },
      { x: 3.5, z: -13.5, scale: 1.18 },
      { x: 11.8, z: -10.5, scale: 1.28 },
      { x: 13.8, z: -2.8, scale: 1.22 },
      { x: 13.2, z: 5.2, scale: 1.15 },
      { x: 8.6, z: 10.6, scale: 1.1 },
      { x: -6.8, z: 11.8, scale: 1.18 },
      { x: -14.2, z: 5.8, scale: 1.25 },
    ];

    const allCenters = [
      ...this.bushes.map((b) => ({ x: b.x, z: b.z, scale: 1.05 })),
      ...extraSpots,
    ];
    const cardsPerBush = 12;
    const total = allCenters.length * cardsPerBush;
    const inst = new THREE.InstancedMesh(cardGeo, bushMat, total);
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
      positions.push(
        -hw * cosA, 0, -hw * sinA,
        hw * cosA, 0, hw * sinA,
        -hw * cosA, planeH, -hw * sinA,
        hw * cosA, planeH, hw * sinA,
      );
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

    const spots: [number, number, number][] = [
      [-18.5, -18.5, 1.05], [-9.5, -24.5, 1.15], [3.5, -25.0, 1.08],
      [15.5, -22.5, 1.2], [22.5, -15.0, 1.0], [25.5, -3.5, 1.12],
      [23.0, 10.5, 1.05], [14.5, 20.5, 0.98], [-4.5, 23.0, 1.1],
      [-17.5, 19.5, 1.05], [-24.5, 7.5, 1.16], [-23.5, -6.5, 1.02],
    ];
    const inst = new THREE.InstancedMesh(palmGeo, palmMat, spots.length);
    inst.castShadow = false;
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
    const total = this.flowerPerches.length * perPerch;
    const inst = new THREE.InstancedMesh(fGeo, fMat, total);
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
    return (
      x >= this.pierZone.minX &&
      x <= this.pierZone.maxX &&
      z >= this.pierZone.minZ &&
      z <= this.pierZone.maxZ
    );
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

    const pulse = 0.5 + 0.5 * Math.sin(elapsedTime * 3.0);
    (this.sapRingMesh.material as THREE.MeshBasicMaterial).opacity = 0.26 + pulse * 0.34;
    this.sapRingMesh.scale.setScalar(0.96 + pulse * 0.07);

    // Warm 5-watt tungsten bulbs & Joglo windows glow brightly toward Maghrib!
    const duskGlow = THREE.MathUtils.smoothstep(dayProgress, 0.25, 0.85);
    this.lanternLight.intensity = 0.4 + duskGlow * 3.2 + Math.sin(elapsedTime * 7.2) * 0.1;
    this.posRondaBulbLight.intensity = 0.6 + duskGlow * 4.2 + Math.sin(elapsedTime * 5.0) * 0.08;
    for (const wm of this.windowMaterials) {
      wm.emissiveIntensity = 0.8 + duskGlow * 2.8;
    }

    // Sway the Layangan Putus gently on the utility wire!
    const kiteAmp = windActive ? 0.42 : 0.14;
    for (const k of this.hangingKites) {
      k.rotation.z = Math.sin(elapsedTime * (windActive ? 4.2 : 1.8)) * kiteAmp;
      k.rotation.x = Math.cos(elapsedTime * (windActive ? 3.5 : 1.4)) * kiteAmp * 0.6;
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
