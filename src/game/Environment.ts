import * as THREE from 'three';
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

    // Reed (ilalang tinggi) zones where Capung Hijau camouflages
    this.reedCenters.push(
      new THREE.Vector2(-10.5, 6.5),
      new THREE.Vector2(9.5, 8.5),
      new THREE.Vector2(-1.5, -12.5),
    );

    this.buildGround();
    this.buildLotusPond();
    this.buildJackfruitTree();
    this.buildBananaPalms();
    this.buildFlowerPatches();
    this.buildThornyBushes();
    this.buildBambooFence();
    this.buildDistantKampungBackdrop();
  }

  private buildGround(): void {
    // Ground disk with subtle warm soil/grass vertex shading
    const groundGeo = new THREE.CircleGeometry(WORLD_RADIUS + 18, 48);
    groundGeo.rotateX(-Math.PI / 2);

    const pos = groundGeo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const colGrass = new THREE.Color(0x4b6e2f);
    const colSoil = new THREE.Color(0x7c5a37);
    const colShore = new THREE.Color(0x5e4c32);
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const dPond = Math.hypot(x - POND_CENTER.x, z - POND_CENTER.z);
      const dTree = Math.hypot(x - TREE_POS.x, z - TREE_POS.z);

      tmp.copy(colGrass);
      if (dPond < POND_RADIUS + 2.2) {
        const t = 1 - Math.min(1, Math.max(0, (dPond - POND_RADIUS) / 2.2));
        tmp.lerp(colShore, t * 0.85);
      }
      if (dTree < 4.2) {
        const t = 1 - dTree / 4.2;
        tmp.lerp(colSoil, t * 0.72);
      }
      if (Math.hypot(x, z - 4) < 3.0) {
        tmp.lerp(colSoil, 0.35);
      }
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    groundGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const groundMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.0,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.receiveShadow = true;
    this.group.add(ground);
  }

  private buildLotusPond(): void {
    // Pond basin rim stones (instanced for 1 draw call)
    const stoneGeo = new THREE.DodecahedronGeometry(0.55, 0);
    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0x6f685f,
      roughness: 0.9,
      flatShading: true,
    });
    const stoneCount = 26;
    const stones = new THREE.InstancedMesh(stoneGeo, stoneMat, stoneCount);
    stones.receiveShadow = true;
    const dummy = new THREE.Object3D();

    for (let i = 0; i < stoneCount; i++) {
      const a = (i / stoneCount) * Math.PI * 2;
      const r = POND_RADIUS + 0.15 + Math.sin(i * 3.1) * 0.25;
      dummy.position.set(
        POND_CENTER.x + Math.cos(a) * r,
        0.12,
        POND_CENTER.z + Math.sin(a) * r,
      );
      dummy.rotation.set(i * 0.5, a, i * 0.2);
      dummy.scale.set(1.1 + (i % 3) * 0.22, 0.45, 0.9);
      dummy.updateMatrix();
      stones.setMatrixAt(i, dummy.matrix);
    }
    this.group.add(stones);

    // Reflective sunset water plane with gentle ripples
    const waterGeo = new THREE.CircleGeometry(POND_RADIUS, 36);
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
          vec2 p = vWorldPos.xz * 0.9;
          float w1 = sin(p.x * 2.8 + uTime * 1.8) * cos(p.y * 2.5 - uTime * 1.4);
          float w2 = sin((p.x - p.y) * 4.2 + uTime * 2.5);
          float w3 = sin(length(vUv - 0.5) * 26.0 - uTime * 2.2) * 0.35;

          vec3 normal = normalize(vec3((w1 + w2) * 0.08, 1.0, (w2 + w3) * 0.08));
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          float fresnel = pow(1.0 - max(dot(viewDir, normal), 0.0), 3.0);

          // Golden-hour sun glitter reflection path across water
          vec3 halfVec = normalize(normalize(uSunDir) + viewDir);
          float spec = pow(max(dot(normal, halfVec), 0.0), 56.0) * 1.85;
          float shimmer = smoothstep(0.55, 0.96, (w1 + w2) * 0.5 + 0.36);

          float radial = length(vUv - 0.5) * 2.0;
          vec3 deepCol = vec3(0.05, 0.21, 0.24);
          vec3 surfaceCol = mix(deepCol, uSkyColor * 0.72, 0.32 + fresnel * 0.55);
          surfaceCol += uSunColor * (shimmer * 0.32 + spec);

          float edge = smoothstep(0.86, 1.0, radial);
          surfaceCol = mix(surfaceCol, vec3(0.76, 0.72, 0.58), edge * 0.32);

          gl_FragColor = vec4(surfaceCol, 0.93);
        }
      `,
    });
    const water = new THREE.Mesh(waterGeo, waterMat);
    water.position.set(POND_CENTER.x, 0.04, POND_CENTER.z);
    this.group.add(water);

    // Lotus pads (instanced) + lotus flowers (instanced)
    const padGeo = new THREE.CylinderGeometry(0.55, 0.55, 0.04, 14, 1, false, 0.2, Math.PI * 1.88);
    const padMat = new THREE.MeshStandardMaterial({ color: 0x2f7d32, roughness: 0.6 });
    const lotusGeo = new THREE.ConeGeometry(0.22, 0.24, 6);
    lotusGeo.rotateX(Math.PI);
    const lotusMat = new THREE.MeshStandardMaterial({
      color: 0xf472b6,
      emissive: 0x831843,
      emissiveIntensity: 0.2,
      roughness: 0.4,
    });

    const padOffsets: [number, number, number][] = [
      [-1.8, -1.2, 1.05],
      [1.7, -1.6, 0.9],
      [2.2, 1.2, 1.1],
      [-0.5, 2.3, 0.95],
      [-2.6, 1.1, 0.85],
      [0.3, -0.4, 1.15],
      [3.1, -0.2, 0.82],
      [-1.1, -2.7, 0.9],
    ];

    const pads = new THREE.InstancedMesh(padGeo, padMat, padOffsets.length);
    const flowers = new THREE.InstancedMesh(lotusGeo, lotusMat, 5);
    let flowerIdx = 0;

    padOffsets.forEach(([ox, oz, scale], i) => {
      const px = POND_CENTER.x + ox;
      const pz = POND_CENTER.z + oz;
      dummy.position.set(px, 0.07, pz);
      dummy.rotation.set(0, i * 1.3, 0);
      dummy.scale.set(scale, 1, scale);
      dummy.updateMatrix();
      pads.setMatrixAt(i, dummy.matrix);

      this.lotusPerches.push(new THREE.Vector3(px, 0.55, pz));

      if (i % 2 === 0 && flowerIdx < 5) {
        dummy.position.set(px, 0.22, pz);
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
    treeGroup.position.set(TREE_POS.x, 0, TREE_POS.z);

    // Sturdy tropical bark trunk
    const barkMat = new THREE.MeshStandardMaterial({
      color: 0x5c3c24,
      roughness: 0.92,
      flatShading: true,
    });
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 1.2, 5.2, 10), barkMat);
    trunk.position.y = 2.6;
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    treeGroup.add(trunk);

    // Main branches (instanced: 1 draw call)
    const branchGeo = new THREE.CylinderGeometry(0.28, 0.48, 3.0, 7);
    const branchAngles = [
      { rx: 0.55, rz: 0.3, x: 0.7, y: 4.5, z: 0.6 },
      { rx: -0.5, rz: -0.45, x: -0.8, y: 4.6, z: -0.6 },
      { rx: 0.35, rz: -0.6, x: -0.6, y: 4.3, z: 0.7 },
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

    // Hanging jackfruits (Buah Nangka) directly on trunk/branches (instanced: 1 draw call)
    const fruitMat = new THREE.MeshStandardMaterial({
      color: 0x84a92c,
      roughness: 0.75,
      flatShading: true,
    });
    const fruitCoords: [number, number, number][] = [
      [0.95, 2.9, 0.3],
      [-0.85, 3.4, 0.55],
      [0.35, 3.7, -0.85],
    ];
    const fruitsInst = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.36, 9, 8),
      fruitMat,
      fruitCoords.length,
    );
    fruitsInst.castShadow = true;
    fruitCoords.forEach(([fx, fy, fz], i) => {
      dummy.position.set(fx, fy, fz);
      dummy.rotation.set(0, i, 0);
      dummy.scale.set(0.78, 1.32, 0.78);
      dummy.updateMatrix();
      fruitsInst.setMatrixAt(i, dummy.matrix);
    });
    treeGroup.add(fruitsInst);

    // Glowing amber sap notch (tempat oles getah) on front-right of trunk (bloom-ready!)
    const sapMat = new THREE.MeshPhysicalMaterial({
      color: 0xf59e0b,
      emissive: 0xffa822,
      emissiveIntensity: 1.35,
      roughness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      ior: 1.48,
      transmission: 0.25,
    });
    this.sapGlowMesh = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 10), sapMat);
    this.sapGlowMesh.scale.set(0.65, 1.45, 0.45);
    this.sapGlowMesh.position.set(0.82, 1.45, 0.62);
    this.sapGlowMesh.rotation.y = Math.PI * 0.25;
    treeGroup.add(this.sapGlowMesh);

    // Subtle ground indicator ring around tree for sap dipping
    const ringGeo = new THREE.RingGeometry(2.55, 2.78, 36);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
    });
    this.sapRingMesh = new THREE.Mesh(ringGeo, ringMat);
    this.sapRingMesh.position.y = 0.05;
    treeGroup.add(this.sapRingMesh);

    // Lush layered foliage canopy (instanced: 1 draw call!)
    const canopyMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.78,
      flatShading: true,
    });
    const blobs: [number, number, number, number, number][] = [
      [0, 6.4, 0, 2.7, 0x255b26],
      [2.1, 5.7, 1.1, 1.9, 0x3b7a2c],
      [-2.0, 5.9, 1.0, 2.0, 0x255b26],
      [1.4, 5.8, -1.8, 1.95, 0x3b7a2c],
      [-1.7, 5.6, -1.7, 2.1, 0x255b26],
      [0.3, 7.6, 0.2, 1.95, 0x458b32],
    ];
    const canopyInst = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(1.0, 1),
      canopyMat,
      blobs.length,
    );
    canopyInst.castShadow = true;
    canopyInst.receiveShadow = true;
    const leafCol = new THREE.Color();
    blobs.forEach(([x, y, z, r, hex], i) => {
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, i * 0.6, 0);
      dummy.scale.set(r, r * 0.78, r);
      dummy.updateMatrix();
      canopyInst.setMatrixAt(i, dummy.matrix);
      canopyInst.setColorAt(i, leafCol.setHex(hex));
    });
    if (canopyInst.instanceColor) canopyInst.instanceColor.needsUpdate = true;
    this.canopyGroup.add(canopyInst);
    treeGroup.add(this.canopyGroup);

    this.group.add(treeGroup);
  }

  private buildBananaPalms(): void {
    // Iconic Indonesian banana palms (Pohon Pisang) behind the lotus pond (2 draw calls total!)
    const palmLocations: [number, number, number][] = [
      [13.2, -10.8, 1.05],
      [15.4, -8.2, 0.92],
      [11.0, -12.6, 0.88],
      [-15.2, -9.8, 1.0],
      [-16.4, -7.2, 0.85],
    ];

    const trunkGeo = new THREE.CylinderGeometry(0.16, 0.24, 3.2, 7);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5f7d3a, roughness: 0.82 });
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, palmLocations.length);

    const frondGeo = new THREE.PlaneGeometry(0.62, 2.35, 1, 3);
    // Gentle tropical droop along the frond length
    const fPos = frondGeo.attributes.position;
    for (let i = 0; i < fPos.count; i++) {
      const y = fPos.getY(i);
      const t = (y + 1.175) / 2.35;
      fPos.setZ(i, -t * t * 0.65);
    }
    frondGeo.translate(0, 1.175, 0);
    frondGeo.rotateX(Math.PI * 0.36);
    frondGeo.computeVertexNormals();

    const frondMat = new THREE.MeshStandardMaterial({
      color: 0x3f8c2f,
      roughness: 0.6,
      side: THREE.DoubleSide,
    });
    const frondsPerPalm = 6;
    const fronds = new THREE.InstancedMesh(frondGeo, frondMat, palmLocations.length * frondsPerPalm);

    const dummy = new THREE.Object3D();
    let fIdx = 0;
    palmLocations.forEach(([x, z, s], i) => {
      dummy.position.set(x, 1.55 * s, z);
      dummy.rotation.set(0.04, i * 1.1, 0.05);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);

      for (let f = 0; f < frondsPerPalm; f++) {
        const yaw = (f / frondsPerPalm) * Math.PI * 2 + i * 0.5;
        dummy.position.set(x, 3.05 * s, z);
        dummy.rotation.set(0.12, yaw, 0);
        dummy.scale.set(s, s * (0.85 + (f % 2) * 0.2), s);
        dummy.updateMatrix();
        fronds.setMatrixAt(fIdx++, dummy.matrix);
      }
    });

    this.group.add(trunks, fronds);
  }

  private buildFlowerPatches(): void {
    // Colorful kampung flowers where Capung Merah perches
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

    const stemGeo = new THREE.CylinderGeometry(0.03, 0.04, 0.75, 5);
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x2e6f2d, roughness: 0.85 });
    const petalGeo = new THREE.DodecahedronGeometry(0.18, 0);
    const petalMat = new THREE.MeshStandardMaterial({ roughness: 0.55 });

    const stems = new THREE.InstancedMesh(stemGeo, stemMat, flowerPositions.length);
    const petals = new THREE.InstancedMesh(petalGeo, petalMat, flowerPositions.length);
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    flowerPositions.forEach(([x, z, hex], i) => {
      dummy.position.set(x, 0.37, z);
      dummy.rotation.set(0, i * 0.7, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      stems.setMatrixAt(i, dummy.matrix);

      dummy.position.set(x, 0.8, z);
      dummy.scale.set(1.25, 0.65, 1.25);
      dummy.updateMatrix();
      petals.setMatrixAt(i, dummy.matrix);
      petals.setColorAt(i, color.setHex(hex));

      this.flowerPerches.push(new THREE.Vector3(x, 0.96, z));
    });

    if (petals.instanceColor) petals.instanceColor.needsUpdate = true;
    this.group.add(stems, petals);
  }

  private buildThornyBushes(): void {
    // Semak belukar: brushing into them can dry/snag the sap!
    const bushCoords: [number, number, number][] = [
      [-13.5, 2.5, 1.45],
      [13.8, -5.5, 1.5],
      [-4.8, 12.5, 1.45],
      [6.2, 13.0, 1.5],
      [1.2, -13.5, 1.45],
    ];

    const bushGeo = new THREE.DodecahedronGeometry(1.0, 1);
    const bushMat = new THREE.MeshStandardMaterial({
      color: 0x2c4a1d,
      roughness: 0.92,
      flatShading: true,
    });
    const inst = new THREE.InstancedMesh(bushGeo, bushMat, bushCoords.length);
    inst.castShadow = true;
    inst.receiveShadow = true;
    const dummy = new THREE.Object3D();

    bushCoords.forEach(([x, z, r], i) => {
      dummy.position.set(x, r * 0.58, z);
      dummy.rotation.set(0, i * 1.1, 0);
      dummy.scale.set(r, r * 0.78, r);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      this.bushes.push({ x, z, radius: r * 0.95 });
    });

    this.group.add(inst);
  }

  private buildBambooFence(): void {
    // Pagar bambu encircling the yard (2 instanced meshes: posts + rails)
    const segments = 44;
    const fenceRadius = WORLD_RADIUS + 0.4;
    const postGeo = new THREE.CylinderGeometry(0.11, 0.13, 1.55, 7);
    const bambooMat = new THREE.MeshStandardMaterial({
      color: 0xb69553,
      roughness: 0.72,
    });
    const posts = new THREE.InstancedMesh(postGeo, bambooMat, segments);

    const railLen = (2 * Math.PI * fenceRadius) / segments + 0.15;
    const railGeo = new THREE.CylinderGeometry(0.075, 0.075, railLen, 6);
    railGeo.rotateZ(Math.PI / 2);
    const rails = new THREE.InstancedMesh(railGeo, bambooMat, segments * 2);

    const dummy = new THREE.Object3D();
    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      const x = Math.cos(a) * fenceRadius;
      const z = Math.sin(a) * fenceRadius;

      dummy.position.set(x, 0.75, z);
      dummy.rotation.set(0, -a, (Math.sin(i * 2.1) * 0.05));
      dummy.scale.set(1, 0.92 + (i % 3) * 0.08, 1);
      dummy.updateMatrix();
      posts.setMatrixAt(i, dummy.matrix);

      const midA = ((i + 0.5) / segments) * Math.PI * 2;
      const mx = Math.cos(midA) * fenceRadius;
      const mz = Math.sin(midA) * fenceRadius;
      for (let r = 0; r < 2; r++) {
        dummy.position.set(mx, r === 0 ? 0.55 : 1.15, mz);
        dummy.rotation.set(0, -midA + Math.PI / 2, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        rails.setMatrixAt(i * 2 + r, dummy.matrix);
      }
    }

    this.group.add(posts, rails);
  }

  private buildDistantKampungBackdrop(): void {
    // Low-cost distant silhouette trees & banana palms outside the fence for depth
    const count = 28;
    const crownGeo = new THREE.ConeGeometry(2.6, 5.4, 7);
    const crownMat = new THREE.MeshStandardMaterial({
      color: 0x1e4322,
      roughness: 0.95,
      flatShading: true,
    });
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, count);
    const dummy = new THREE.Object3D();

    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + 0.12;
      const r = WORLD_RADIUS + 6.5 + (i % 4) * 3.5;
      const s = 0.95 + (i % 3) * 0.35;
      dummy.position.set(Math.cos(a) * r, 2.7 * s, Math.sin(a) * r);
      dummy.rotation.set(0, i * 0.9, 0);
      dummy.scale.set(s, s * 1.1, s);
      dummy.updateMatrix();
      crowns.setMatrixAt(i, dummy.matrix);
    }
    this.group.add(crowns);
  }

  public isNearTree(pos: THREE.Vector3): boolean {
    return Math.hypot(pos.x - TREE_POS.x, pos.z - TREE_POS.z) < 3.45;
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
    // Keep inside bamboo fence
    const dCenter = Math.hypot(pos.x, pos.z);
    const maxR = WORLD_RADIUS - 0.7;
    if (dCenter > maxR && dCenter > 0.001) {
      pos.x = (pos.x / dCenter) * maxR;
      pos.z = (pos.z / dCenter) * maxR;
    }

    // Keep out of deep pond water (can stand right on the shore!)
    const dxPond = pos.x - POND_CENTER.x;
    const dzPond = pos.z - POND_CENTER.z;
    const dPond = Math.hypot(dxPond, dzPond);
    const minPondDist = POND_RADIUS + 0.45;
    if (dPond < minPondDist && dPond > 0.001) {
      pos.x = POND_CENTER.x + (dxPond / dPond) * minPondDist;
      pos.z = POND_CENTER.z + (dzPond / dPond) * minPondDist;
    }

    // Keep out of jackfruit tree trunk
    const dxTree = pos.x - TREE_POS.x;
    const dzTree = pos.z - TREE_POS.z;
    const dTree = Math.hypot(dxTree, dzTree);
    const minTreeDist = TREE_TRUNK_RADIUS + 0.5;
    if (dTree < minTreeDist && dTree > 0.001) {
      pos.x = TREE_POS.x + (dxTree / dTree) * minTreeDist;
      pos.z = TREE_POS.z + (dzTree / dTree) * minTreeDist;
    }

    // Push gently out of bush cores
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
    needsSap: boolean,
  ): void {
    this.waterUniforms.uTime.value = elapsedTime;
    this.waterUniforms.uSkyColor.value.copy(skyColor);
    this.waterUniforms.uSunColor.value.copy(sunColor);
    this.waterUniforms.uSunDir.value.copy(sunDir);

    // Gentle canopy sway
    this.canopyGroup.rotation.z = Math.sin(elapsedTime * 0.9) * 0.025;
    this.canopyGroup.rotation.x = Math.cos(elapsedTime * 0.7) * 0.018;

    // Pulse sap ring stronger when sap is low/dry
    const pulse = 1 + Math.sin(elapsedTime * (needsSap ? 6 : 2.5)) * (needsSap ? 0.08 : 0.03);
    this.sapRingMesh.scale.setScalar(pulse);
    (this.sapRingMesh.material as THREE.MeshBasicMaterial).opacity = needsSap ? 0.85 : 0.35;

    const glowMat = this.sapGlowMesh.material as THREE.MeshPhysicalMaterial;
    glowMat.emissiveIntensity = 1.15 + Math.sin(elapsedTime * 3.5) * 0.35;
  }
}
