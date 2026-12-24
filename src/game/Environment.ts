import * as THREE from 'three';
import {
  createBambooTexture,
  createBananaLeafTexture,
  createBarkTextures,
  createFernTexture,
  createLeafSprigTexture,
  createTaroLeafTexture,
  createTerrainTextures,
} from './ProceduralTextures';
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

/**
 * Shared heightfield for undulating kampung terrain + sunken lotus pond basin.
 */
export function getTerrainHeight(x: number, z: number): number {
  const distPond = Math.hypot(x - POND_CENTER.x, z - POND_CENTER.z);
  const distTree = Math.hypot(x - TREE_POS.x, z - TREE_POS.z);

  // Natural rolling tropical hills outside the central yard
  let h =
    Math.sin(x * 0.14) * Math.cos(z * 0.13) * 0.24 +
    Math.sin((x + z) * 0.08) * 0.16;

  // Raised gentle mound around the iconic Jackfruit Tree roots
  if (distTree < 5.0) {
    const t = 1 - distTree / 5.0;
    h += t * t * 0.38;
  }

  // Smooth sunken basin for the Lotus Pond (water plane sits at y = 0.0)
  if (distPond < POND_RADIUS + 2.4) {
    const t = Math.max(0, 1 - distPond / (POND_RADIUS + 2.4));
    h = THREE.MathUtils.lerp(h, -0.82, t * t);
  }

  // Distant rising hillside beyond bamboo fence
  const distCenter = Math.hypot(x, z);
  if (distCenter > WORLD_RADIUS) {
    const rim = (distCenter - WORLD_RADIUS) / 14;
    h += rim * rim * 3.8 + Math.sin(Math.atan2(z, x) * 5.0) * rim * 1.1;
  }

  return h;
}

export class Environment {
  public readonly group = new THREE.Group();
  public readonly flowerPerches: THREE.Vector3[] = [];
  public readonly lotusPerches: THREE.Vector3[] = [];
  public readonly reedCenters: THREE.Vector2[] = [];
  public readonly bushes: BushCollider[] = [];

  private waterUniforms: {
    uTime: { value: number };
    uSkyColor: { value: THREE.Color };
    uSunColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
  };
  private godRayUniforms: {
    uSunColor: { value: THREE.Color };
    uIntensity: { value: number };
  };
  private sapRingMesh!: THREE.Mesh;
  private sapGlowMesh!: THREE.Mesh;
  private canopyGroup = new THREE.Group();

  constructor() {
    this.waterUniforms = {
      uTime: { value: 0 },
      uSkyColor: { value: new THREE.Color(0xffb56b) },
      uSunColor: { value: new THREE.Color(0xfff1c1) },
      uSunDir: { value: new THREE.Vector3(0.4, 0.5, -0.75).normalize() },
    };

    this.godRayUniforms = {
      uSunColor: { value: new THREE.Color(0xffe0a3) },
      uIntensity: { value: 0.22 },
    };

    this.reedCenters.push(
      new THREE.Vector2(-10.5, 6.5),
      new THREE.Vector2(9.5, 8.5),
      new THREE.Vector2(-1.5, -12.5),
    );

    this.buildSculptedTerrain();
    this.buildLotusPond();
    this.buildJackfruitTree();
    this.buildVolumetricGodRays();
    this.buildBananaPalms();
    this.buildKampungUnderstory();
    this.buildKampungBench();
    this.buildFlowerPatches();
    this.buildThornyBushes();
    this.buildBambooFence();
    this.buildDistantKampungBackdrop();
  }

  private buildSculptedTerrain(): void {
    const size = (WORLD_RADIUS + 20) * 2;
    const terrainGeo = new THREE.PlaneGeometry(size, size, 88, 88);
    terrainGeo.rotateX(-Math.PI / 2);

    const pos = terrainGeo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const colGrass = new THREE.Color(0x9cb37c);
    const colSoil = new THREE.Color(0xb89c78);
    const colPondBed = new THREE.Color(0x6e5f45);
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = getTerrainHeight(x, z);
      pos.setY(i, y);

      const dPond = Math.hypot(x - POND_CENTER.x, z - POND_CENTER.z);
      const dTree = Math.hypot(x - TREE_POS.x, z - TREE_POS.z);

      tmp.copy(colGrass);
      if (dPond < POND_RADIUS + 2.2) {
        const t = 1 - Math.min(1, Math.max(0, (dPond - POND_RADIUS * 0.7) / 2.8));
        tmp.lerp(colPondBed, t * 0.9);
      }
      if (dTree < 4.5) {
        const t = 1 - dTree / 4.5;
        tmp.lerp(colSoil, t * 0.65);
      }
      // Subtle footpath from spawn to pond & jackfruit tree
      if (Math.hypot(x, z - 4) < 2.8) {
        tmp.lerp(colSoil, 0.35);
      }
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }

    terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    terrainGeo.computeVertexNormals();

    const terrainTex = createTerrainTextures();
    const groundMat = new THREE.MeshStandardMaterial({
      map: terrainTex.map,
      bumpMap: terrainTex.bumpMap,
      bumpScale: 0.08,
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.0,
    });
    const ground = new THREE.Mesh(terrainGeo, groundMat);
    ground.receiveShadow = true;
    this.group.add(ground);
  }

  private buildLotusPond(): void {
    // Mossy volcanic river stones lining the lotus pond bank
    const stoneGeo = new THREE.DodecahedronGeometry(0.55, 1);
    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0x5c584e,
      roughness: 0.84,
      metalness: 0.05,
    });
    const stoneCount = 28;
    const stones = new THREE.InstancedMesh(stoneGeo, stoneMat, stoneCount);
    stones.receiveShadow = true;
    const dummy = new THREE.Object3D();

    for (let i = 0; i < stoneCount; i++) {
      const a = (i / stoneCount) * Math.PI * 2;
      const r = POND_RADIUS + 0.15 + Math.sin(i * 3.1) * 0.28;
      const sx = POND_CENTER.x + Math.cos(a) * r;
      const sz = POND_CENTER.z + Math.sin(a) * r;
      dummy.position.set(sx, getTerrainHeight(sx, sz) + 0.12, sz);
      dummy.rotation.set(i * 0.5, a, i * 0.2);
      dummy.scale.set(1.15 + (i % 3) * 0.22, 0.44, 0.92);
      dummy.updateMatrix();
      stones.setMatrixAt(i, dummy.matrix);
    }
    this.group.add(stones);

    // Unreal-style Fresnel reflective water with underwater caustic shimmer & sun-path glitter
    const waterGeo = new THREE.CircleGeometry(POND_RADIUS + 0.4, 42);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.ShaderMaterial({
      uniforms: this.waterUniforms,
      transparent: true,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uSkyColor;
        uniform vec3 uSunColor;
        uniform vec3 uSunDir;
        varying vec2 vUv;
        varying vec3 vWorldPos;

        void main() {
          vec2 p = vWorldPos.xz * 0.95;
          float w1 = sin(p.x * 2.8 + uTime * 1.8) * cos(p.y * 2.5 - uTime * 1.4);
          float w2 = sin((p.x - p.y) * 4.4 + uTime * 2.6);
          float w3 = sin(length(vUv - 0.5) * 28.0 - uTime * 2.1) * 0.35;

          vec3 normal = normalize(vec3((w1 + w2) * 0.09, 1.0, (w2 + w3) * 0.09));
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          float fresnel = pow(1.0 - max(dot(viewDir, normal), 0.0), 3.2);

          // Caustic glow on shallow translucent pond bed
          float caustic = smoothstep(0.45, 0.95, abs(sin(p.x * 3.6 + uTime) * cos(p.y * 3.4 - uTime * 1.2)));
          vec3 halfVec = normalize(normalize(uSunDir) + viewDir);
          float spec = pow(max(dot(normal, halfVec), 0.0), 64.0) * 2.1;

          float radial = length(vUv - 0.5) * 2.0;
          vec3 deepCol = vec3(0.03, 0.14, 0.16);
          vec3 shallowCol = vec3(0.11, 0.24, 0.20) + vec3(0.12, 0.16, 0.08) * caustic;
          vec3 waterCol = mix(deepCol, shallowCol, smoothstep(0.45, 0.98, radial));

          // Sky Fresnel reflection + golden sunset specular glitter
          vec3 col = mix(waterCol, uSkyColor * 0.68, 0.25 + fresnel * 0.62);
          col += uSunColor * spec;

          float alpha = mix(0.88, 0.48, smoothstep(0.76, 1.0, radial));
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    const water = new THREE.Mesh(waterGeo, waterMat);
    water.position.set(POND_CENTER.x, 0.0, POND_CENTER.z);
    this.group.add(water);

    // Lotus pads & blooming multi-petal lotus flowers
    const padGeo = new THREE.CylinderGeometry(0.56, 0.56, 0.035, 16, 1, false, 0.2, Math.PI * 1.88);
    const padMat = new THREE.MeshStandardMaterial({ color: 0x266b28, roughness: 0.42 });
    const lotusGeo = new THREE.ConeGeometry(0.24, 0.26, 7);
    lotusGeo.rotateX(Math.PI);
    const lotusMat = new THREE.MeshStandardMaterial({
      color: 0xf472b6,
      emissive: 0x831843,
      emissiveIntensity: 0.18,
      roughness: 0.35,
    });

    const padOffsets: [number, number, number][] = [
      [-1.8, -1.2, 1.08],
      [1.7, -1.6, 0.92],
      [2.2, 1.2, 1.12],
      [-0.5, 2.3, 0.96],
      [-2.6, 1.1, 0.88],
      [0.3, -0.4, 1.16],
      [3.1, -0.2, 0.84],
      [-1.1, -2.7, 0.92],
    ];

    const pads = new THREE.InstancedMesh(padGeo, padMat, padOffsets.length);
    const flowers = new THREE.InstancedMesh(lotusGeo, lotusMat, 5);
    let flowerIdx = 0;

    padOffsets.forEach(([ox, oz, scale], i) => {
      const px = POND_CENTER.x + ox;
      const pz = POND_CENTER.z + oz;
      dummy.position.set(px, 0.03, pz);
      dummy.rotation.set(0, i * 1.3, 0);
      dummy.scale.set(scale, 1, scale);
      dummy.updateMatrix();
      pads.setMatrixAt(i, dummy.matrix);

      this.lotusPerches.push(new THREE.Vector3(px, 0.55, pz));

      if (i % 2 === 0 && flowerIdx < 5) {
        dummy.position.set(px, 0.18, pz);
        dummy.rotation.set(0, i * 0.8, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        flowers.setMatrixAt(flowerIdx++, dummy.matrix);
      }
    });

    this.group.add(pads, flowers);
  }

  private buildJackfruitTree(): void {
    const treeGroup = new THREE.Group();
    const baseY = getTerrainHeight(TREE_POS.x, TREE_POS.z);
    treeGroup.position.set(TREE_POS.x, baseY - 0.15, TREE_POS.z);

    // PBR grooved tropical bark material
    const barkTex = createBarkTextures();
    const barkMat = new THREE.MeshStandardMaterial({
      map: barkTex.map,
      bumpMap: barkTex.bumpMap,
      bumpScale: 0.12,
      roughness: 0.92,
    });

    // Organic flaring trunk with root buttresses via LatheGeometry
    const trunkProfile = [
      new THREE.Vector2(1.48, 0.0),
      new THREE.Vector2(1.12, 0.7),
      new THREE.Vector2(0.92, 1.8),
      new THREE.Vector2(0.84, 3.2),
      new THREE.Vector2(0.72, 4.6),
      new THREE.Vector2(0.55, 5.4),
    ];
    const trunk = new THREE.Mesh(new THREE.LatheGeometry(trunkProfile, 14), barkMat);
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    treeGroup.add(trunk);

    // Main organic branches (instanced: 1 draw call)
    const branchGeo = new THREE.CylinderGeometry(0.24, 0.45, 3.3, 8);
    const branchAngles = [
      { rx: 0.58, rz: 0.32, x: 0.8, y: 4.6, z: 0.65 },
      { rx: -0.52, rz: -0.48, x: -0.85, y: 4.7, z: -0.65 },
      { rx: 0.36, rz: -0.62, x: -0.65, y: 4.4, z: 0.75 },
      { rx: -0.42, rz: 0.52, x: 0.75, y: 4.5, z: -0.7 },
    ];
    const branchesInst = new THREE.InstancedMesh(branchGeo, barkMat, branchAngles.length);
    branchesInst.castShadow = true;
    const dummy = new THREE.Object3D();
    branchAngles.forEach((b, i) => {
      dummy.position.set(b.x, b.y, b.z);
      dummy.rotation.set(b.rx, 0, b.rz);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      branchesInst.setMatrixAt(i, dummy.matrix);
    });
    treeGroup.add(branchesInst);

    // Hanging jackfruits (Buah Nangka) with bumpy rind
    const fruitMat = new THREE.MeshStandardMaterial({
      color: 0x7b9e28,
      bumpMap: barkTex.bumpMap,
      bumpScale: 0.06,
      roughness: 0.72,
    });
    const fruitCoords: [number, number, number][] = [
      [0.98, 2.95, 0.35],
      [-0.88, 3.45, 0.58],
      [0.38, 3.75, -0.88],
      [0.65, 2.35, -0.78],
    ];
    const fruitsInst = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.36, 10, 8),
      fruitMat,
      fruitCoords.length,
    );
    fruitsInst.castShadow = true;
    fruitCoords.forEach(([fx, fy, fz], i) => {
      dummy.position.set(fx, fy, fz);
      dummy.rotation.set(0, i, 0);
      dummy.scale.set(0.76, 1.34, 0.76);
      dummy.updateMatrix();
      fruitsInst.setMatrixAt(i, dummy.matrix);
    });
    treeGroup.add(fruitsInst);

    // Glowing amber sap notch (bloom-ready!)
    const sapMat = new THREE.MeshPhysicalMaterial({
      color: 0xf59e0b,
      emissive: 0xffa822,
      emissiveIntensity: 1.35,
      roughness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      ior: 1.48,
      transmission: 0.25,
    });
    this.sapGlowMesh = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), sapMat);
    this.sapGlowMesh.scale.set(0.6, 1.48, 0.42);
    this.sapGlowMesh.position.set(0.78, 1.48, 0.58);
    this.sapGlowMesh.rotation.y = Math.PI * 0.25;
    treeGroup.add(this.sapGlowMesh);

    // Ground sap-dipping indicator ring
    const ringGeo = new THREE.RingGeometry(2.55, 2.75, 36);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
    });
    this.sapRingMesh = new THREE.Mesh(ringGeo, ringMat);
    this.sapRingMesh.position.y = 0.22;
    treeGroup.add(this.sapRingMesh);

    // UNREAL-STYLE FOLIAGE: 180 instanced alpha-tested jackfruit leaf-sprig cards (1 draw call!)
    const leafTex = createLeafSprigTexture();
    const leafGeo = new THREE.PlaneGeometry(1.75, 1.75);
    const leafMat = new THREE.MeshStandardMaterial({
      map: leafTex,
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      roughness: 0.55,
      metalness: 0.0,
    });
    const leafCount = 180;
    const canopyCards = new THREE.InstancedMesh(leafGeo, leafMat, leafCount);
    canopyCards.castShadow = true;
    canopyCards.receiveShadow = true;

    const clusterCenters: [number, number, number, number][] = [
      [0, 6.7, 0, 2.6],
      [2.2, 5.8, 1.2, 1.9],
      [-2.1, 6.0, 1.1, 2.0],
      [1.6, 5.9, -1.9, 1.95],
      [-1.8, 5.7, -1.8, 2.05],
      [0.2, 7.9, 0.2, 1.85],
    ];
    const leafTint = new THREE.Color();
    for (let i = 0; i < leafCount; i++) {
      const [cx, cy, cz, rad] = clusterCenters[i % clusterCenters.length];
      const u = Math.random() * Math.PI * 2;
      const v = Math.acos(2 * Math.random() - 1);
      const r = rad * (0.45 + Math.random() * 0.6);
      dummy.position.set(
        cx + Math.sin(v) * Math.cos(u) * r,
        cy + Math.cos(v) * r * 0.72,
        cz + Math.sin(v) * Math.sin(u) * r,
      );
      dummy.rotation.set(
        (Math.random() - 0.5) * 1.4,
        Math.random() * Math.PI * 2,
        (Math.random() - 0.5) * 1.2,
      );
      const s = 0.85 + Math.random() * 0.55;
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      canopyCards.setMatrixAt(i, dummy.matrix);

      // Sunlit upper canopy leaves slightly warmer/brighter than shaded underside
      const heightShade = THREE.MathUtils.clamp((dummy.position.y - 4.5) / 4.5, 0, 1);
      leafTint.setRGB(
        0.72 + heightShade * 0.35,
        0.78 + heightShade * 0.28,
        0.65 + heightShade * 0.18,
      );
      canopyCards.setColorAt(i, leafTint);
    }
    if (canopyCards.instanceColor) canopyCards.instanceColor.needsUpdate = true;
    this.canopyGroup.add(canopyCards);
    treeGroup.add(this.canopyGroup);

    this.group.add(treeGroup);
  }

  private buildVolumetricGodRays(): void {
    // Diagonal golden-hour sun shafts streaming down through the jackfruit tree canopy (1 draw call!)
    const rayGeo = new THREE.ConeGeometry(2.6, 11.5, 16, 1, true);
    const rayMat = new THREE.ShaderMaterial({
      uniforms: this.godRayUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vNormal = normalize(mat3(modelMatrix) * normal);
          vViewDir = normalize(cameraPosition - wp.xyz);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uSunColor;
        uniform float uIntensity;
        varying vec2 vUv;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          float edgeSoft = pow(abs(dot(vNormal, vViewDir)), 1.8);
          float vertFade = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.22, vUv.y);
          float alpha = edgeSoft * vertFade * uIntensity;
          gl_FragColor = vec4(uSunColor, alpha);
        }
      `,
    });

    const rays = new THREE.InstancedMesh(rayGeo, rayMat, 3);
    const dummy = new THREE.Object3D();
    const spots: [number, number, number, number][] = [
      [TREE_POS.x + 2.2, 4.4, TREE_POS.z + 1.8, 1.0],
      [TREE_POS.x - 1.2, 4.8, TREE_POS.z + 2.6, 0.82],
      [POND_CENTER.x - 1.5, 4.2, POND_CENTER.z + 1.0, 0.9],
    ];
    spots.forEach(([x, y, z, s], i) => {
      dummy.position.set(x, y, z);
      dummy.rotation.set(0.32, 0.25 * i, -0.38);
      dummy.scale.set(s, 1, s);
      dummy.updateMatrix();
      rays.setMatrixAt(i, dummy.matrix);
    });
    this.group.add(rays);
  }

  private buildBananaPalms(): void {
    const palmLocations: [number, number, number][] = [
      [13.2, -10.8, 1.08],
      [15.4, -8.2, 0.94],
      [11.0, -12.6, 0.9],
      [-15.2, -9.8, 1.02],
      [-16.4, -7.2, 0.88],
    ];

    const trunkGeo = new THREE.CylinderGeometry(0.15, 0.24, 3.2, 8);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c7a38, roughness: 0.78 });
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, palmLocations.length);

    const frondGeo = new THREE.PlaneGeometry(0.82, 2.55, 1, 4);
    const fPos = frondGeo.attributes.position;
    for (let i = 0; i < fPos.count; i++) {
      const y = fPos.getY(i);
      const t = (y + 1.275) / 2.55;
      fPos.setZ(i, -t * t * 0.72);
    }
    frondGeo.translate(0, 1.275, 0);
    frondGeo.rotateX(Math.PI * 0.36);
    frondGeo.computeVertexNormals();

    const frondMat = new THREE.MeshStandardMaterial({
      map: createBananaLeafTexture(),
      alphaTest: 0.35,
      roughness: 0.48,
      side: THREE.DoubleSide,
    });
    const frondsPerPalm = 6;
    const fronds = new THREE.InstancedMesh(frondGeo, frondMat, palmLocations.length * frondsPerPalm);

    const dummy = new THREE.Object3D();
    let fIdx = 0;
    palmLocations.forEach(([x, z, s], i) => {
      const by = getTerrainHeight(x, z);
      dummy.position.set(x, by + 1.55 * s, z);
      dummy.rotation.set(0.04, i * 1.1, 0.05);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);

      for (let f = 0; f < frondsPerPalm; f++) {
        const yaw = (f / frondsPerPalm) * Math.PI * 2 + i * 0.5;
        dummy.position.set(x, by + 3.05 * s, z);
        dummy.rotation.set(0.12, yaw, 0);
        dummy.scale.set(s, s * (0.85 + (f % 2) * 0.2), s);
        dummy.updateMatrix();
        fronds.setMatrixAt(fIdx++, dummy.matrix);
      }
    });

    this.group.add(trunks, fronds);
  }

  private buildKampungUnderstory(): void {
    // Lush Indonesian kampung understory: giant Daun Keladi (Taro) & Pakis (Ferns) around pond & fence (2 draw calls!)
    const taroGeo = new THREE.PlaneGeometry(1.15, 1.25);
    taroGeo.translate(0, 0.62, 0);
    const taroMat = new THREE.MeshStandardMaterial({
      map: createTaroLeafTexture(),
      alphaTest: 0.35,
      roughness: 0.45,
      side: THREE.DoubleSide,
    });

    const fernGeo = new THREE.PlaneGeometry(0.95, 1.05);
    fernGeo.translate(0, 0.52, 0);
    const fernMat = new THREE.MeshStandardMaterial({
      map: createFernTexture(),
      alphaTest: 0.35,
      roughness: 0.55,
      side: THREE.DoubleSide,
    });

    const taroClusters: [number, number][] = [
      [12.2, -9.2],
      [13.6, -7.0],
      [10.8, -10.8],
      [-13.8, -8.2],
      [-14.6, -5.5],
      [11.8, -1.2],
      [-12.2, 4.5],
    ];
    const leavesPerCluster = 5;
    const taroInst = new THREE.InstancedMesh(
      taroGeo,
      taroMat,
      taroClusters.length * leavesPerCluster,
    );

    const dummy = new THREE.Object3D();
    let idx = 0;
    taroClusters.forEach(([cx, cz], ci) => {
      const cy = getTerrainHeight(cx, cz);
      for (let j = 0; j < leavesPerCluster; j++) {
        const a = (j / leavesPerCluster) * Math.PI * 2 + ci * 0.7;
        const r = 0.25 + (j % 2) * 0.22;
        const s = 0.85 + (j % 3) * 0.22;
        dummy.position.set(cx + Math.cos(a) * r, cy + 0.05, cz + Math.sin(a) * r);
        dummy.rotation.set(0.55, a + Math.PI / 2, 0);
        dummy.scale.setScalar(s);
        dummy.updateMatrix();
        taroInst.setMatrixAt(idx++, dummy.matrix);
      }
    });

    // Tropical ferns lining the muddy lotus pond bank & jackfruit tree roots
    const fernCount = 46;
    const fernInst = new THREE.InstancedMesh(fernGeo, fernMat, fernCount);
    for (let i = 0; i < fernCount; i++) {
      const aroundPond = i < 30;
      const a = (i / (aroundPond ? 30 : 16)) * Math.PI * 2 + i * 0.31;
      const fx = aroundPond
        ? POND_CENTER.x + Math.cos(a) * (POND_RADIUS + 0.85 + (i % 3) * 0.45)
        : TREE_POS.x + Math.cos(a) * (2.6 + (i % 3) * 0.7);
      const fz = aroundPond
        ? POND_CENTER.z + Math.sin(a) * (POND_RADIUS + 0.85 + (i % 3) * 0.45)
        : TREE_POS.z + Math.sin(a) * (2.6 + (i % 3) * 0.7);
      const fy = getTerrainHeight(fx, fz);
      const s = 0.65 + (i % 4) * 0.16;
      dummy.position.set(fx, fy - 0.02, fz);
      dummy.rotation.set(0.68, a + (i % 2) * 0.8, 0);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      fernInst.setMatrixAt(i, dummy.matrix);
    }

    this.group.add(taroInst, fernInst);
  }

  private buildKampungBench(): void {
    // Traditional Indonesian bamboo bench (Bale-bale) near the jackfruit tree
    const bambooMat = new THREE.MeshStandardMaterial({
      map: createBambooTexture(),
      roughness: 0.65,
    });
    const bx = -11.5;
    const bz = -6.8;
    const by = getTerrainHeight(bx, bz);

    const bench = new THREE.Group();
    bench.position.set(bx, by, bz);
    bench.rotation.y = 0.55;

    const top = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.14, 1.05), bambooMat);
    top.position.y = 0.52;
    top.castShadow = true;
    top.receiveShadow = true;
    bench.add(top);

    const legGeo = new THREE.CylinderGeometry(0.06, 0.07, 0.52, 6);
    [
      [-0.95, -0.38],
      [0.95, -0.38],
      [-0.95, 0.38],
      [0.95, 0.38],
    ].forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(legGeo, bambooMat);
      leg.position.set(lx, 0.26, lz);
      bench.add(leg);
    });
    this.group.add(bench);
  }

  private buildFlowerPatches(): void {
    const flowerPositions: [number, number, number][] = [
      [-4.2, 5.2, 0xf43f5e],
      [-3.2, 6.4, 0xfb923c],
      [-5.1, 6.1, 0xfacc15],
      [2.4, 6.8, 0xf43f5e],
      [3.5, 5.9, 0xfb7185],
      [1.8, 5.6, 0xfde047],
      [-11.8, -1.8, 0xfb923c],
      [-10.6, -2.9, 0xf43f5e],
      [11.5, 2.4, 0xfacc15],
      [12.4, 1.4, 0xf43f5e],
      [-2.5, -6.5, 0xfb7185],
      [-1.4, -7.2, 0xfde047],
    ];

    const stemGeo = new THREE.CylinderGeometry(0.028, 0.038, 0.78, 5);
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x2a6628, roughness: 0.82 });
    const petalGeo = new THREE.DodecahedronGeometry(0.18, 1);
    const petalMat = new THREE.MeshStandardMaterial({ roughness: 0.45 });

    const stems = new THREE.InstancedMesh(stemGeo, stemMat, flowerPositions.length);
    const petals = new THREE.InstancedMesh(petalGeo, petalMat, flowerPositions.length);
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    flowerPositions.forEach(([x, z, hex], i) => {
      const ty = getTerrainHeight(x, z);
      dummy.position.set(x, ty + 0.38, z);
      dummy.rotation.set(0, i * 0.7, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      stems.setMatrixAt(i, dummy.matrix);

      dummy.position.set(x, ty + 0.82, z);
      dummy.scale.set(1.25, 0.6, 1.25);
      dummy.updateMatrix();
      petals.setMatrixAt(i, dummy.matrix);
      petals.setColorAt(i, color.setHex(hex));

      this.flowerPerches.push(new THREE.Vector3(x, ty + 0.98, z));
    });

    if (petals.instanceColor) petals.instanceColor.needsUpdate = true;
    this.group.add(stems, petals);
  }

  private buildThornyBushes(): void {
    const bushCoords: [number, number, number][] = [
      [-13.5, 2.5, 1.45],
      [13.8, -5.5, 1.5],
      [-4.8, 12.5, 1.45],
      [6.2, 13.0, 1.5],
      [1.2, -13.5, 1.45],
    ];

    const bushGeo = new THREE.DodecahedronGeometry(1.0, 1);
    const bushMat = new THREE.MeshStandardMaterial({
      color: 0x264419,
      roughness: 0.88,
    });
    const inst = new THREE.InstancedMesh(bushGeo, bushMat, bushCoords.length);
    inst.castShadow = true;
    inst.receiveShadow = true;
    const dummy = new THREE.Object3D();

    bushCoords.forEach(([x, z, r], i) => {
      const ty = getTerrainHeight(x, z);
      dummy.position.set(x, ty + r * 0.54, z);
      dummy.rotation.set(0, i * 1.1, 0);
      dummy.scale.set(r, r * 0.75, r);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      this.bushes.push({ x, z, radius: r * 0.95 });
    });

    this.group.add(inst);
  }

  private buildBambooFence(): void {
    // Authentic Indonesian kampung tightly-packed vertical split-bamboo fence (pagar bambu rapat, 2 draw calls!)
    const slatCount = 240;
    const railSegments = 48;
    const fenceRadius = WORLD_RADIUS + 0.4;
    const bambooMat = new THREE.MeshStandardMaterial({
      map: createBambooTexture(),
      roughness: 0.72,
    });

    const slatGeo = new THREE.CylinderGeometry(0.065, 0.075, 1.52, 6);
    const slats = new THREE.InstancedMesh(slatGeo, bambooMat, slatCount);

    const railLen = (2 * Math.PI * fenceRadius) / railSegments + 0.14;
    const railGeo = new THREE.CylinderGeometry(0.065, 0.065, railLen, 6);
    railGeo.rotateZ(Math.PI / 2);
    const rails = new THREE.InstancedMesh(railGeo, bambooMat, railSegments * 2);

    const dummy = new THREE.Object3D();
    for (let i = 0; i < slatCount; i++) {
      const a = (i / slatCount) * Math.PI * 2;
      const jitter = Math.sin(i * 11.7) * 0.05;
      const x = Math.cos(a) * (fenceRadius + jitter);
      const z = Math.sin(a) * (fenceRadius + jitter);
      const ty = getTerrainHeight(x, z);
      const hScale = 0.86 + (Math.sin(i * 3.9) * 0.5 + 0.5) * 0.24;

      dummy.position.set(x, ty + 0.72 * hScale, z);
      dummy.rotation.set(Math.sin(i * 7.3) * 0.03, -a, Math.cos(i * 5.1) * 0.035);
      dummy.scale.set(1, hScale, 0.75);
      dummy.updateMatrix();
      slats.setMatrixAt(i, dummy.matrix);
    }

    for (let i = 0; i < railSegments; i++) {
      const midA = ((i + 0.5) / railSegments) * Math.PI * 2;
      const mx = Math.cos(midA) * (fenceRadius - 0.08);
      const mz = Math.sin(midA) * (fenceRadius - 0.08);
      const mty = getTerrainHeight(mx, mz);
      for (let r = 0; r < 2; r++) {
        dummy.position.set(mx, mty + (r === 0 ? 0.45 : 1.05), mz);
        dummy.rotation.set(0, -midA + Math.PI / 2, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        rails.setMatrixAt(i * 2 + r, dummy.matrix);
      }
    }

    this.group.add(slats, rails);
  }

  private buildDistantKampungBackdrop(): void {
    // Organic rounded tropical tree-line silhouettes on the surrounding hillside (1 draw call)
    const count = 34;
    const crownGeo = new THREE.DodecahedronGeometry(3.2, 1);
    const crownMat = new THREE.MeshStandardMaterial({
      color: 0x1b3c20,
      roughness: 0.94,
    });
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, count);
    const dummy = new THREE.Object3D();

    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + 0.08;
      const r = WORLD_RADIUS + 6.5 + (i % 4) * 3.8;
      const tx = Math.cos(a) * r;
      const tz = Math.sin(a) * r;
      const ty = getTerrainHeight(tx, tz);
      const s = 0.9 + (i % 3) * 0.42;
      dummy.position.set(tx, ty + 2.8 * s, tz);
      dummy.rotation.set(0, i * 0.9, 0);
      dummy.scale.set(s * 1.15, s * 1.25, s * 1.15);
      dummy.updateMatrix();
      crowns.setMatrixAt(i, dummy.matrix);
    }
    this.group.add(crowns);
  }

  public isNearTree(pos: THREE.Vector3): boolean {
    return Math.hypot(pos.x - TREE_POS.x, pos.z - TREE_POS.z) < 3.55;
  }

  public isTouchingBush(pos: THREE.Vector3): boolean {
    for (const b of this.bushes) {
      if (Math.hypot(pos.x - b.x, pos.z - b.z) < b.radius + 0.55) {
        return true;
      }
    }
    return false;
  }

  public clampAndCollide(pos: THREE.Vector3): void {
    const dCenter = Math.hypot(pos.x, pos.z);
    const maxR = WORLD_RADIUS - 0.7;
    if (dCenter > maxR && dCenter > 0.001) {
      pos.x = (pos.x / dCenter) * maxR;
      pos.z = (pos.z / dCenter) * maxR;
    }

    const dxPond = pos.x - POND_CENTER.x;
    const dzPond = pos.z - POND_CENTER.z;
    const dPond = Math.hypot(dxPond, dzPond);
    const minPondDist = POND_RADIUS + 0.45;
    if (dPond < minPondDist && dPond > 0.001) {
      pos.x = POND_CENTER.x + (dxPond / dPond) * minPondDist;
      pos.z = POND_CENTER.z + (dzPond / dPond) * minPondDist;
    }

    const dxTree = pos.x - TREE_POS.x;
    const dzTree = pos.z - TREE_POS.z;
    const dTree = Math.hypot(dxTree, dzTree);
    const minTreeDist = TREE_TRUNK_RADIUS + 0.55;
    if (dTree < minTreeDist && dTree > 0.001) {
      pos.x = TREE_POS.x + (dxTree / dTree) * minTreeDist;
      pos.z = TREE_POS.z + (dzTree / dTree) * minTreeDist;
    }

    for (const b of this.bushes) {
      const dx = pos.x - b.x;
      const dz = pos.z - b.z;
      const d = Math.hypot(dx, dz);
      const minD = b.radius + 0.25;
      if (d < minD && d > 0.001) {
        pos.x = b.x + (dx / d) * minD;
        pos.z = b.z + (dz / d) * minD;
      }
    }
  }

  public update(
    elapsedTime: number,
    skyColor: THREE.Color,
    sunColor: THREE.Color,
    sunDir: THREE.Vector3,
    dayProgress: number,
    needsSap: boolean,
  ): void {
    this.waterUniforms.uTime.value = elapsedTime;
    this.waterUniforms.uSkyColor.value.copy(skyColor);
    this.waterUniforms.uSunColor.value.copy(sunColor);
    this.waterUniforms.uSunDir.value.copy(sunDir);

    this.godRayUniforms.uSunColor.value.copy(sunColor);
    this.godRayUniforms.uIntensity.value = Math.max(0.02, 0.16 * (1 - dayProgress * 0.72));

    this.canopyGroup.rotation.z = Math.sin(elapsedTime * 0.9) * 0.022;
    this.canopyGroup.rotation.x = Math.cos(elapsedTime * 0.7) * 0.016;

    const pulse = 1 + Math.sin(elapsedTime * (needsSap ? 6 : 2.5)) * (needsSap ? 0.08 : 0.03);
    this.sapRingMesh.scale.setScalar(pulse);
    (this.sapRingMesh.material as THREE.MeshBasicMaterial).opacity = needsSap ? 0.85 : 0.35;

    const glowMat = this.sapGlowMesh.material as THREE.MeshPhysicalMaterial;
    glowMat.emissiveIntensity = 1.15 + Math.sin(elapsedTime * 3.5) * 0.35;
  }
}
