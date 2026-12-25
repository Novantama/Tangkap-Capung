import * as THREE from 'three';
import type { SolidBox } from './KampungBuildings';
import { signedDistToOrganicPond } from './OrganicPondSpec';

interface FenceSegmentSpec {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
}

interface FarmBedSpec {
  cx: number;
  cz: number;
  width: number;
  depth: number;
  crop: 'tomat' | 'cabe' | 'kemangi';
}

type ChickenKind = 'rooster' | 'hen' | 'chick';
type ChickenState = 'idle' | 'walk' | 'peck' | 'flee';

interface ChickenAgent {
  kind: ChickenKind;
  plumageHex: number;
  baseBodyY: number;
  root: THREE.Group;
  bodyPivot: THREE.Object3D;
  neckPivot: THREE.Object3D;
  wingL: THREE.Object3D | null;
  wingR: THREE.Object3D | null;
  legL: THREE.Object3D;
  legR: THREE.Object3D;
  pos: THREE.Vector3;
  homeX: number;
  homeZ: number;
  homeRadius: number;
  targetX: number;
  targetZ: number;
  yaw: number;
  state: ChickenState;
  timer: number;
  phase: number;
  peckPhase: number;
  speed: number;
  followIndex: number;
  followOffsetX: number;
  followOffsetZ: number;
}

function createTilledSoilTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#4a3220';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle horizontal furrow stripes (alur bedengan)
  for (let y = 0; y < 256; y += 16) {
    ctx.fillStyle = 'rgba(28, 18, 10, 0.32)';
    ctx.fillRect(0, y, 256, 6);
    ctx.fillStyle = 'rgba(104, 72, 46, 0.20)';
    ctx.fillRect(0, y + 6, 256, 5);
  }

  let seed = 88121;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 1600; i++) {
    const px = rand() * 256;
    const py = rand() * 256;
    const r = 1 + rand() * 3.2;
    const shade = 48 + Math.round(rand() * 52);
    ctx.fillStyle = `rgba(${shade}, ${Math.round(shade * 0.68)}, ${Math.round(shade * 0.42)}, 0.42)`;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 4);
  return tex;
}

function createFarmSignTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 192;
  const ctx = c.getContext('2d')!;

  // Weathered timber plank base
  ctx.fillStyle = '#5c3b21';
  ctx.fillRect(0, 0, 512, 192);

  // Subtle plank grain lines
  for (let y = 0; y < 192; y += 6) {
    ctx.fillStyle = y % 12 === 0 ? 'rgba(255, 224, 178, 0.06)' : 'rgba(20, 10, 4, 0.14)';
    ctx.fillRect(0, y, 512, 3);
  }

  // Painted border
  ctx.strokeStyle = '#f5d79b';
  ctx.lineWidth = 8;
  ctx.strokeRect(12, 12, 488, 168);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fef3c7';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText('LADANG SAYUR PAK TANI', 256, 72);

  ctx.fillStyle = '#bef264';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText('Kemangi • Tomat • Cabe', 256, 126);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function buildBarbClusterGeometry(): THREE.BufferGeometry {
  // Single crossed pair of double-ended metallic spikes (reads clearly as barbed wire)
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];

  const addSpike = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: number) => {
    const dir = new THREE.Vector3(bx - ax, by - ay, bz - az);
    const len = dir.length();
    const g = new THREE.CylinderGeometry(r * 0.18, r, len * 0.5, 4);
    const makeHalf = (sign: number) => {
      const hg = g.clone();
      const q = new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        dir.clone().normalize().multiplyScalar(sign),
      );
      const mid = new THREE.Vector3(
        (ax + bx) * 0.5,
        (ay + by) * 0.5,
        (az + bz) * 0.5,
      ).addScaledVector(dir.clone().normalize(), sign * len * 0.25);
      const mat = new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1));
      hg.applyMatrix4(mat);
      const nonIdx = hg.index ? hg.toNonIndexed() : hg;
      const p = nonIdx.attributes.position as THREE.BufferAttribute;
      const n = nonIdx.attributes.normal as THREE.BufferAttribute;
      const base = positions.length / 3;
      for (let i = 0; i < p.count; i++) {
        positions.push(p.getX(i), p.getY(i), p.getZ(i));
        normals.push(n.getX(i), n.getY(i), n.getZ(i));
        indices.push(base + i);
      }
      hg.dispose();
      if (nonIdx !== hg) nonIdx.dispose();
    };
    makeHalf(1);
    makeHalf(-1);
    g.dispose();
  };

  addSpike(-0.045, -0.042, 0.035, 0.045, 0.042, -0.035, 0.0085);
  addSpike(-0.042, 0.044, -0.035, 0.042, -0.044, 0.035, 0.0085);

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  out.setIndex(indices);
  return out;
}

/**
 * 3D Indonesian Kampung Farm System:
 *  - Raised soil vegetable beds (Kemangi, Tomat w/ bamboo trellises, Cabe Merah & Rawit)
 *  - Galvanized 3-strand Pagar Kawat Berduri (barbed-wire fence) with wide walkable gates
 *  - 10 animated roaming Ayam Kampung (roosters, hens & following chicks)
 */
export class KampungFarmSystem {
  public readonly group = new THREE.Group();
  public readonly solidBoxes: SolidBox[] = [];
  public readonly propColliders: { x: number; z: number; radius: number }[] = [];
  public readonly farmBedBoxes: SolidBox[] = [];
  public readonly farmFlowerPerches: THREE.Vector3[] = [];
  public readonly chickenCount = 10;

  private readonly getHeight: (x: number, z: number) => number;
  private readonly chickens: ChickenAgent[] = [];
  private readonly seedRand: () => number;
  private readonly fallbackCropsGroup = new THREE.Group();
  private readonly fallbackPostsGroup = new THREE.Group();
  private readonly glbFarmGroup = new THREE.Group();
  private readonly tomatoPlacements: THREE.Matrix4[] = [];
  private readonly chiliPlacements: THREE.Matrix4[] = [];
  private readonly kemangiPlacements: THREE.Matrix4[] = [];
  private readonly fencePostPlacements: THREE.Matrix4[] = [];

  constructor(getHeight: (x: number, z: number) => number) {
    this.getHeight = getHeight;
    let seed = 199704;
    this.seedRand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    this.group.add(this.fallbackCropsGroup, this.fallbackPostsGroup, this.glbFarmGroup);
    this.buildVegetableFields();
    this.buildBarbedWireFence();
    this.buildChickens();
  }

  private buildVegetableFields(): void {
    const soilTex = createTilledSoilTexture();
    const soilMat = new THREE.MeshStandardMaterial({
      map: soilTex,
      roughness: 0.96,
      metalness: 0.0,
      envMapIntensity: 0.25,
    });
    const soilSkirtMat = new THREE.MeshStandardMaterial({
      color: 0x3b2819,
      roughness: 0.98,
    });
    const bambooMat = new THREE.MeshStandardMaterial({
      color: 0xc29f61,
      roughness: 0.80,
    });
    const foliageTomatoMat = new THREE.MeshStandardMaterial({
      color: 0x3b7a2c,
      roughness: 0.72,
      flatShading: true,
    });
    const foliageChiliMat = new THREE.MeshStandardMaterial({
      color: 0x2e6b27,
      roughness: 0.70,
      flatShading: true,
    });
    const foliageKemangiMat = new THREE.MeshStandardMaterial({
      color: 0x56a336,
      roughness: 0.62,
      flatShading: true,
    });
    const tomatoFruitMat = new THREE.MeshStandardMaterial({
      roughness: 0.26,
      metalness: 0.04,
      envMapIntensity: 0.75,
    });
    const chiliFruitMat = new THREE.MeshStandardMaterial({
      roughness: 0.22,
      metalness: 0.05,
      envMapIntensity: 0.78,
    });
    const kemangiFlowerMat = new THREE.MeshStandardMaterial({
      color: 0xf1f5e9,
      roughness: 0.55,
    });

    const beds: FarmBedSpec[] = [
      // East Vegetable Farm (Ladang Timur) — aligned cleanly with west gate (z:1.8..6.2) & central aisle (z:6.8..9.6)
      { cx: 20.2, cz: 3.2, width: 1.75, depth: 7.0, crop: 'tomat' },
      { cx: 23.3, cz: 3.2, width: 1.75, depth: 7.0, crop: 'cabe' },
      { cx: 26.4, cz: 3.2, width: 1.75, depth: 7.0, crop: 'kemangi' },
      { cx: 20.2, cz: 13.1, width: 1.75, depth: 7.0, crop: 'tomat' },
      { cx: 23.3, cz: 13.1, width: 1.75, depth: 7.0, crop: 'cabe' },
      { cx: 26.4, cz: 13.1, width: 1.75, depth: 7.0, crop: 'kemangi' },
      // South Sunlit Vegetable Patch (Kebun Selatan)
      { cx: 1.0, cz: 16.2, width: 13.0, depth: 1.15, crop: 'kemangi' },
      { cx: 1.0, cz: 18.4, width: 13.0, depth: 1.15, crop: 'cabe' },
      { cx: 1.0, cz: 20.6, width: 13.0, depth: 1.15, crop: 'tomat' },
    ];

    const stakeTransforms: THREE.Matrix4[] = [];
    const railTransforms: THREE.Matrix4[] = [];
    const tomatoLeaves: THREE.Matrix4[] = [];
    const tomatoFruits: { matrix: THREE.Matrix4; color: number }[] = [];
    const chiliLeaves: THREE.Matrix4[] = [];
    const chiliFruits: { matrix: THREE.Matrix4; color: number }[] = [];
    const kemangiLeaves: THREE.Matrix4[] = [];
    const kemangiFlowers: THREE.Matrix4[] = [];

    const dummy = new THREE.Object3D();

    const addBedMesh = (bed: FarmBedSpec) => {
      const gy = this.getHeight(bed.cx, bed.cz);
      const bedH = 0.24;
      const top = new THREE.Mesh(
        new THREE.BoxGeometry(bed.width, bedH, bed.depth),
        [soilSkirtMat, soilSkirtMat, soilMat, soilSkirtMat, soilSkirtMat, soilSkirtMat],
      );
      top.position.set(bed.cx, gy + bedH * 0.5 - 0.03, bed.cz);
      top.receiveShadow = true;
      top.castShadow = true;
      this.group.add(top);

      // Keep GrassSystem outside tilled soil beds without blocking player movement
      this.farmBedBoxes.push({
        minX: bed.cx - bed.width * 0.5 - 0.25,
        maxX: bed.cx + bed.width * 0.5 + 0.25,
        minZ: bed.cz - bed.depth * 0.5 - 0.25,
        maxZ: bed.cz + bed.depth * 0.5 + 0.25,
      });
    };

    const samplePlantPoints = (bed: FarmBedSpec, spacingAlong: number, rowOffset: number) => {
      const horizontal = bed.width > bed.depth;
      const len = horizontal ? bed.width : bed.depth;
      const count = Math.max(2, Math.floor((len - 0.6) / spacingAlong) + 1);
      const pts: { x: number; z: number; gy: number }[] = [];
      for (let i = 0; i < count; i++) {
        const along = -len * 0.5 + 0.45 + (i / Math.max(1, count - 1)) * (len - 0.9);
        for (const side of [-1, 1]) {
          const jitterA = (this.seedRand() - 0.5) * 0.14;
          const jitterS = (this.seedRand() - 0.5) * 0.08;
          const x = horizontal ? bed.cx + along + jitterA : bed.cx + side * rowOffset + jitterS;
          const z = horizontal ? bed.cz + side * rowOffset + jitterS : bed.cz + along + jitterA;
          pts.push({ x, z, gy: this.getHeight(x, z) + 0.20 });
        }
      }
      return { pts, horizontal, len };
    };

    for (const bed of beds) {
      addBedMesh(bed);
      if (bed.crop === 'tomat') {
        const { pts, horizontal, len } = samplePlantPoints(bed, 1.35, 0.36);
        const railLen = len - 0.6;
        // Horizontal bamboo tie poles (ajir penghubung)
        for (const hOff of [0.58, 0.96]) {
          dummy.position.set(bed.cx, this.getHeight(bed.cx, bed.cz) + 0.20 + hOff, bed.cz);
          dummy.rotation.set(
            horizontal ? 0 : Math.PI * 0.5,
            0,
            horizontal ? Math.PI * 0.5 : 0,
          );
          dummy.scale.set(1, railLen, 1);
          dummy.updateMatrix();
          railTransforms.push(dummy.matrix.clone());
        }

        pts.forEach((p, idx) => {
          // Record sculpted GLB plant transform (bottom pivot Y=0 at bed surface)
          dummy.position.set(p.x, p.gy - 0.02, p.z);
          dummy.rotation.set(0, this.seedRand() * Math.PI * 2, 0);
          const sc = 0.88 + this.seedRand() * 0.22;
          dummy.scale.setScalar(sc);
          dummy.updateMatrix();
          this.tomatoPlacements.push(dummy.matrix.clone());

          // Bamboo stake (ajir)
          dummy.position.set(p.x, p.gy + 0.60, p.z);
          dummy.rotation.set(
            (this.seedRand() - 0.5) * 0.09,
            this.seedRand() * Math.PI,
            (this.seedRand() - 0.5) * 0.09,
          );
          dummy.scale.set(1, 1.18 + this.seedRand() * 0.15, 1);
          dummy.updateMatrix();
          stakeTransforms.push(dummy.matrix.clone());

          // Bushy tomato vine foliage (3 stacked leafy puffs per plant)
          for (let k = 0; k < 3; k++) {
            const sc = 0.20 + this.seedRand() * 0.09;
            dummy.position.set(
              p.x + (this.seedRand() - 0.5) * 0.20,
              p.gy + 0.24 + k * 0.24,
              p.z + (this.seedRand() - 0.5) * 0.20,
            );
            dummy.rotation.set(this.seedRand() * 0.5, this.seedRand() * Math.PI * 2, this.seedRand() * 0.5);
            dummy.scale.set(sc * 1.22, sc * 0.92, sc * 1.15);
            dummy.updateMatrix();
            tomatoLeaves.push(dummy.matrix.clone());
          }

          // Glossy red, orange-ripe, and light-green 3D tomatoes
          const fruitColors = [0xdc2626, 0xef4444, 0xf97316, 0x84cc16];
          for (let f = 0; f < 3; f++) {
            const ang = (f / 3) * Math.PI * 2 + idx * 0.7;
            const r = 0.16 + this.seedRand() * 0.08;
            const fs = 0.048 + this.seedRand() * 0.018;
            dummy.position.set(
              p.x + Math.cos(ang) * r,
              p.gy + 0.26 + this.seedRand() * 0.52,
              p.z + Math.sin(ang) * r,
            );
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(fs * 1.08, fs * 0.88, fs * 1.08);
            dummy.updateMatrix();
            tomatoFruits.push({
              matrix: dummy.matrix.clone(),
              color: fruitColors[Math.floor(this.seedRand() * fruitColors.length)],
            });
          }
        });

        // Dragonfly perches above tomato stakes
        this.farmFlowerPerches.push(
          new THREE.Vector3(bed.cx, this.getHeight(bed.cx, bed.cz) + 1.38, bed.cz - (horizontal ? 0 : 1.5)),
          new THREE.Vector3(bed.cx + (horizontal ? 2.5 : 0), this.getHeight(bed.cx, bed.cz) + 1.35, bed.cz + (horizontal ? 0 : 1.6)),
        );
      } else if (bed.crop === 'cabe') {
        const { pts } = samplePlantPoints(bed, 1.15, 0.34);
        pts.forEach((p, idx) => {
          // Record sculpted GLB chili transform
          dummy.position.set(p.x, p.gy - 0.02, p.z);
          dummy.rotation.set(0, this.seedRand() * Math.PI * 2, 0);
          dummy.scale.setScalar(0.88 + this.seedRand() * 0.22);
          dummy.updateMatrix();
          this.chiliPlacements.push(dummy.matrix.clone());

          // Woody leafy chili shrub
          for (let k = 0; k < 2; k++) {
            const sc = 0.19 + this.seedRand() * 0.07;
            dummy.position.set(
              p.x + (this.seedRand() - 0.5) * 0.12,
              p.gy + 0.22 + k * 0.19,
              p.z + (this.seedRand() - 0.5) * 0.12,
            );
            dummy.rotation.set(this.seedRand() * 0.4, this.seedRand() * Math.PI * 2, this.seedRand() * 0.4);
            dummy.scale.set(sc * 1.25, sc * 0.95, sc * 1.25);
            dummy.updateMatrix();
            chiliLeaves.push(dummy.matrix.clone());
          }

          // Hanging glossy red & green cabe merah / rawit
          for (let f = 0; f < 4; f++) {
            const ang = (f / 4) * Math.PI * 2 + idx * 0.9;
            const r = 0.14 + this.seedRand() * 0.08;
            dummy.position.set(
              p.x + Math.cos(ang) * r,
              p.gy + 0.19 + this.seedRand() * 0.28,
              p.z + Math.sin(ang) * r,
            );
            // Tip pointing downward/outward
            dummy.rotation.set(Math.PI + (this.seedRand() - 0.5) * 0.55, ang, (this.seedRand() - 0.5) * 0.4);
            dummy.scale.set(0.019, 0.095 + this.seedRand() * 0.04, 0.019);
            dummy.updateMatrix();
            const c = this.seedRand() < 0.72 ? (this.seedRand() < 0.5 ? 0xdc2626 : 0xb91c1c) : 0x65a30d;
            chiliFruits.push({ matrix: dummy.matrix.clone(), color: c });
          }
        });

        this.farmFlowerPerches.push(
          new THREE.Vector3(bed.cx, this.getHeight(bed.cx, bed.cz) + 0.88, bed.cz),
        );
      } else {
        // Kemangi (Indonesian lemon basil) — lush mounds + delicate pale flower spikes
        const { pts } = samplePlantPoints(bed, 0.95, 0.32);
        pts.forEach((p) => {
          // Record sculpted GLB kemangi transform
          dummy.position.set(p.x, p.gy - 0.02, p.z);
          dummy.rotation.set(0, this.seedRand() * Math.PI * 2, 0);
          dummy.scale.setScalar(0.92 + this.seedRand() * 0.28);
          dummy.updateMatrix();
          this.kemangiPlacements.push(dummy.matrix.clone());

          for (let k = 0; k < 3; k++) {
            const sc = 0.17 + this.seedRand() * 0.06;
            const ang = (k / 3) * Math.PI * 2 + this.seedRand() * 0.5;
            dummy.position.set(
              p.x + Math.cos(ang) * 0.09,
              p.gy + 0.14 + (k === 0 ? 0.07 : 0),
              p.z + Math.sin(ang) * 0.09,
            );
            dummy.rotation.set(this.seedRand() * 0.35, this.seedRand() * Math.PI * 2, this.seedRand() * 0.35);
            dummy.scale.set(sc * 1.18, sc * 0.82, sc * 1.18);
            dummy.updateMatrix();
            kemangiLeaves.push(dummy.matrix.clone());
          }
          // Upright pale-white/lavender kemangi flower spikes
          for (let s = 0; s < 2; s++) {
            dummy.position.set(
              p.x + (this.seedRand() - 0.5) * 0.18,
              p.gy + 0.33 + this.seedRand() * 0.08,
              p.z + (this.seedRand() - 0.5) * 0.18,
            );
            dummy.rotation.set((this.seedRand() - 0.5) * 0.2, 0, (this.seedRand() - 0.5) * 0.2);
            dummy.scale.set(0.022, 0.12 + this.seedRand() * 0.06, 0.022);
            dummy.updateMatrix();
            kemangiFlowers.push(dummy.matrix.clone());
          }
        });

        this.farmFlowerPerches.push(
          new THREE.Vector3(bed.cx, this.getHeight(bed.cx, bed.cz) + 0.78, bed.cz - 1.2),
          new THREE.Vector3(bed.cx, this.getHeight(bed.cx, bed.cz) + 0.78, bed.cz + 1.2),
        );
      }
    }

    const pushInst = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      mats: THREE.Matrix4[],
      castShadow = false,
      receiveShadow = true,
      target: THREE.Group = this.fallbackCropsGroup,
    ) => {
      if (mats.length === 0) return;
      const inst = new THREE.InstancedMesh(geo, mat, mats.length);
      inst.castShadow = castShadow;
      inst.receiveShadow = receiveShadow;
      for (let i = 0; i < mats.length; i++) inst.setMatrixAt(i, mats[i]);
      inst.instanceMatrix.needsUpdate = true;
      target.add(inst);
    };

    const pushColoredInst = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      items: { matrix: THREE.Matrix4; color: number }[],
    ) => {
      if (items.length === 0) return;
      const inst = new THREE.InstancedMesh(geo, mat, items.length);
      const col = new THREE.Color();
      for (let i = 0; i < items.length; i++) {
        inst.setMatrixAt(i, items[i].matrix);
        col.setHex(items[i].color);
        inst.setColorAt(i, col);
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      this.fallbackCropsGroup.add(inst);
    };

    pushInst(new THREE.CylinderGeometry(0.020, 0.026, 1.0, 5), bambooMat, stakeTransforms, true, true, this.fallbackCropsGroup);
    pushInst(new THREE.CylinderGeometry(0.015, 0.015, 1.0, 5), bambooMat, railTransforms, false, true, this.group);
    pushInst(new THREE.DodecahedronGeometry(1.0, 0), foliageTomatoMat, tomatoLeaves, true, true);
    pushColoredInst(new THREE.SphereGeometry(1.0, 7, 6), tomatoFruitMat, tomatoFruits);
    pushInst(new THREE.DodecahedronGeometry(1.0, 0), foliageChiliMat, chiliLeaves, true, true);
    pushColoredInst(new THREE.ConeGeometry(1.0, 1.0, 5), chiliFruitMat, chiliFruits);
    pushInst(new THREE.IcosahedronGeometry(1.0, 0), foliageKemangiMat, kemangiLeaves, false, true);
    pushInst(new THREE.ConeGeometry(1.0, 1.0, 5), kemangiFlowerMat, kemangiFlowers, false, false);

    // Wooden Farm Signpost right beside West Gate of Ladang Timur
    const sx = 16.0;
    const sz = 1.4;
    const sy = this.getHeight(sx, sz);
    const signGroup = new THREE.Group();
    signGroup.position.set(sx, sy, sz);
    signGroup.rotation.y = -Math.PI * 0.42;

    const postGeo = new THREE.CylinderGeometry(0.042, 0.052, 1.55, 6);
    const postMat = new THREE.MeshStandardMaterial({ color: 0x5c422c, roughness: 0.90 });
    const postL = new THREE.Mesh(postGeo, postMat);
    postL.position.set(-0.46, 0.72, 0);
    postL.castShadow = true;
    const postR = new THREE.Mesh(postGeo, postMat);
    postR.position.set(0.46, 0.72, 0);
    postR.castShadow = true;
    signGroup.add(postL, postR);

    const signTex = createFarmSignTexture();
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(1.38, 0.54, 0.05),
      [
        postMat,
        postMat,
        postMat,
        postMat,
        new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.74 }),
        new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.74 }),
      ],
    );
    board.position.set(0, 1.28, 0);
    board.castShadow = true;
    signGroup.add(board);
    this.group.add(signGroup);
    this.propColliders.push({ x: sx, z: sz, radius: 0.45 });
  }

  private buildBarbedWireFence(): void {
    const segments: FenceSegmentSpec[] = [
      // East Farm West Wall (wide open 4.4m entry gate at z:1.8..6.2)
      { x1: 16.5, z1: -2.2, x2: 16.5, z2: 1.8 },
      { x1: 16.5, z1: 6.2, x2: 16.5, z2: 18.6 },
      // East Farm North Wall (wide 4.0m north gate at x:20.4..24.4)
      { x1: 16.5, z1: -2.2, x2: 20.4, z2: -2.2 },
      { x1: 24.4, z1: -2.2, x2: 28.6, z2: -2.2 },
      // East Farm East Wall
      { x1: 28.6, z1: -2.2, x2: 28.6, z2: 18.6 },
      // East Farm South Wall (wide 4.0m south gate at x:20.4..24.4)
      { x1: 16.5, z1: 18.6, x2: 20.4, z2: 18.6 },
      { x1: 24.4, z1: 18.6, x2: 28.6, z2: 18.6 },
      // Outer South Kampung Perimeter (with scenic openings)
      { x1: -26.5, z1: 23.0, x2: -19.5, z2: 23.0 },
      { x1: -11.5, z1: 23.0, x2: 12.5, z2: 23.0 },
      { x1: 16.0, z1: 23.0, x2: 28.6, z2: 23.0 },
      // Outer West Pasture Fence
      { x1: -27.2, z1: -10.5, x2: -27.2, z2: 23.0 },
    ];

    const postMat = new THREE.MeshStandardMaterial({
      color: 0x6f5a44,
      roughness: 0.90,
      metalness: 0.04,
    });
    const capMat = new THREE.MeshStandardMaterial({
      color: 0x4b5563,
      roughness: 0.55,
      metalness: 0.55,
    });
    const wireMat = new THREE.MeshStandardMaterial({
      color: 0x9aa3ad,
      roughness: 0.34,
      metalness: 0.80,
      envMapIntensity: 0.9,
    });
    const barbMat = new THREE.MeshStandardMaterial({
      color: 0x6b7280,
      roughness: 0.30,
      metalness: 0.85,
      envMapIntensity: 0.9,
    });

    const postMatrices: THREE.Matrix4[] = [];
    const capMatrices: THREE.Matrix4[] = [];
    const wireMatrices: THREE.Matrix4[] = [];
    const barbMatrices: THREE.Matrix4[] = [];

    const dummy = new THREE.Object3D();
    const up = new THREE.Vector3(0, 1, 0);
    const vStart = new THREE.Vector3();
    const vEnd = new THREE.Vector3();
    const vDir = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const wireHeights = [0.36, 0.74, 1.12];

    for (const seg of segments) {
      const segLen = Math.hypot(seg.x2 - seg.x1, seg.z2 - seg.z1);
      const postCount = Math.max(2, Math.round(segLen / 2.3) + 1);
      const postPts: THREE.Vector3[] = [];

      for (let i = 0; i < postCount; i++) {
        const t = i / (postCount - 1);
        const px = THREE.MathUtils.lerp(seg.x1, seg.x2, t);
        const pz = THREE.MathUtils.lerp(seg.z1, seg.z2, t);
        const py = this.getHeight(px, pz);
        postPts.push(new THREE.Vector3(px, py, pz));

        // Ground-pivoted placement for sculpted Blender TiangKawatBerduri GLB
        dummy.position.set(px, py - 0.02, pz);
        dummy.rotation.set(0, (i % 2 === 0 ? 0 : Math.PI * 0.5), 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        this.fencePostPlacements.push(dummy.matrix.clone());

        dummy.position.set(px, py + 0.62, pz);
        dummy.rotation.set(
          (this.seedRand() - 0.5) * 0.04,
          this.seedRand() * Math.PI,
          (this.seedRand() - 0.5) * 0.04,
        );
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        postMatrices.push(dummy.matrix.clone());

        // Angled galvanized post cap
        dummy.position.set(px, py + 1.29, pz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        capMatrices.push(dummy.matrix.clone());
      }

      // 3 taut metallic wire strands + instanced 3D barb clusters between posts
      for (let i = 0; i < postPts.length - 1; i++) {
        const p0 = postPts[i];
        const p1 = postPts[i + 1];
        for (const h of wireHeights) {
          vStart.set(p0.x, p0.y + h, p0.z);
          vEnd.set(p1.x, p1.y + h, p1.z);
          vDir.subVectors(vEnd, vStart);
          const span = vDir.length();
          if (span < 0.05) continue;
          vDir.normalize();
          quat.setFromUnitVectors(up, vDir);

          const mid = vStart.clone().lerp(vEnd, 0.5);
          const wMat = new THREE.Matrix4().compose(mid, quat, new THREE.Vector3(1, span, 1));
          wireMatrices.push(wMat);

          const barbCount = Math.max(1, Math.floor(span / 0.42));
          for (let b = 0; b < barbCount; b++) {
            const bt = (b + 0.5) / barbCount;
            const bp = vStart.clone().lerp(vEnd, bt);
            const spin = new THREE.Quaternion().setFromAxisAngle(vDir, (b + i) * 0.9);
            const bQuat = spin.multiply(quat.clone());
            barbMatrices.push(new THREE.Matrix4().compose(bp, bQuat, new THREE.Vector3(1, 1, 1)));
          }
        }
      }

      // Solid collider box for fence segment (thickness ±0.28m)
      this.solidBoxes.push({
        minX: Math.min(seg.x1, seg.x2) - 0.28,
        maxX: Math.max(seg.x1, seg.x2) + 0.28,
        minZ: Math.min(seg.z1, seg.z2) - 0.28,
        maxZ: Math.max(seg.z1, seg.z2) + 0.28,
      });
    }

    const addInst = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      mats: THREE.Matrix4[],
      castShadow: boolean,
      target: THREE.Group = this.group,
    ) => {
      const inst = new THREE.InstancedMesh(geo, mat, mats.length);
      inst.castShadow = castShadow;
      inst.receiveShadow = true;
      for (let i = 0; i < mats.length; i++) inst.setMatrixAt(i, mats[i]);
      inst.instanceMatrix.needsUpdate = true;
      target.add(inst);
    };

    addInst(new THREE.CylinderGeometry(0.055, 0.068, 1.32, 6), postMat, postMatrices, true, this.fallbackPostsGroup);
    addInst(new THREE.CylinderGeometry(0.068, 0.060, 0.08, 6), capMat, capMatrices, false, this.fallbackPostsGroup);
    addInst(new THREE.CylinderGeometry(0.011, 0.011, 1.0, 5), wireMat, wireMatrices, false, this.group);
    addInst(buildBarbClusterGeometry(), barbMat, barbMatrices, false, this.group);
  }

  private createChickenModel(kind: ChickenKind, plumageHex: number): Omit<
    ChickenAgent,
    'pos' | 'homeX' | 'homeZ' | 'homeRadius' | 'targetX' | 'targetZ' | 'yaw' | 'state' | 'timer' | 'phase' | 'peckPhase' | 'speed' | 'followIndex' | 'followOffsetX' | 'followOffsetZ' | 'kind' | 'plumageHex' | 'baseBodyY'
  > {
    const root = new THREE.Group();
    const scale = kind === 'rooster' ? 1.18 : kind === 'hen' ? 0.96 : 0.44;
    root.scale.setScalar(scale);

    const bodyMat = new THREE.MeshStandardMaterial({ color: plumageHex, roughness: 0.84 });
    const combMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.55 });
    const beakMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.48 });
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.20 });
    const tailMat = new THREE.MeshStandardMaterial({
      color: kind === 'rooster' ? 0x134e38 : plumageHex,
      roughness: 0.62,
    });
    const legMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.55 });

    const bodyPivot = new THREE.Group();
    bodyPivot.position.y = 0.24;
    root.add(bodyPivot);

    // Plump oval torso
    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), bodyMat);
    torso.scale.set(0.86, 0.92, 1.28);
    torso.castShadow = true;
    bodyPivot.add(torso);

    // Folded wings
    const wingGeo = new THREE.SphereGeometry(0.095, 8, 6);
    wingGeo.scale(0.32, 0.72, 1.22);
    const wingL = new THREE.Mesh(wingGeo, bodyMat);
    wingL.position.set(-0.125, 0.015, -0.01);
    wingL.castShadow = true;
    const wingR = new THREE.Mesh(wingGeo, bodyMat);
    wingR.position.set(0.125, 0.015, -0.01);
    wingR.castShadow = true;
    bodyPivot.add(wingL, wingR);

    // Tail fan
    if (kind !== 'chick') {
      const featherCount = kind === 'rooster' ? 3 : 2;
      for (let i = 0; i < featherCount; i++) {
        const ang = (i - (featherCount - 1) * 0.5) * 0.34;
        const tail = new THREE.Mesh(
          new THREE.ConeGeometry(kind === 'rooster' ? 0.052 : 0.045, kind === 'rooster' ? 0.28 : 0.16, 5),
          tailMat,
        );
        tail.position.set(Math.sin(ang) * 0.04, kind === 'rooster' ? 0.14 : 0.08, -0.19);
        tail.rotation.set(-0.62 - (kind === 'rooster' ? 0.28 : 0), ang, 0);
        tail.castShadow = true;
        bodyPivot.add(tail);
      }
    }

    // Articulated neck & head
    const neckPivot = new THREE.Group();
    neckPivot.position.set(0, 0.08, 0.13);
    bodyPivot.add(neckPivot);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.072, 0.14, 7), bodyMat);
    neck.position.set(0, 0.05, 0.015);
    neck.rotation.x = 0.22;
    neckPivot.add(neck);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.072, 9, 8), bodyMat);
    head.position.set(0, kind === 'chick' ? 0.095 : 0.135, 0.035);
    head.castShadow = true;
    neckPivot.add(head);

    // Beak
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.068, 5), beakMat);
    beak.rotation.x = Math.PI * 0.52;
    beak.position.set(0, head.position.y - 0.008, 0.105);
    neckPivot.add(beak);

    // Bead eyes
    [-0.046, 0.046].forEach((ex) => {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.011, 5, 5), eyeMat);
      eye.position.set(ex, head.position.y + 0.015, 0.082);
      neckPivot.add(eye);
    });

    // Red serrated comb (jengger) & wattles for rooster/hen
    if (kind !== 'chick') {
      const bumps = kind === 'rooster' ? 3 : 2;
      for (let c = 0; c < bumps; c++) {
        const comb = new THREE.Mesh(
          new THREE.SphereGeometry(kind === 'rooster' ? 0.026 : 0.018, 6, 5),
          combMat,
        );
        comb.scale.set(0.55, 1.35, 0.95);
        comb.position.set(0, head.position.y + 0.072, 0.02 + c * 0.025);
        neckPivot.add(comb);
      }
      if (kind === 'rooster') {
        const wattle = new THREE.Mesh(new THREE.SphereGeometry(0.020, 6, 5), combMat);
        wattle.scale.set(0.6, 1.3, 0.7);
        wattle.position.set(0, head.position.y - 0.045, 0.075);
        neckPivot.add(wattle);
      }
    }

    // Articulated yellow legs with feet
    const makeLeg = (lx: number) => {
      const leg = new THREE.Group();
      leg.position.set(lx, 0.15, 0.01);
      const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.010, 0.15, 5), legMat);
      shin.position.y = -0.075;
      leg.add(shin);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.014, 0.068), legMat);
      foot.position.set(0, -0.145, 0.018);
      leg.add(foot);
      root.add(leg);
      return leg;
    };

    const legL = makeLeg(-0.055);
    const legR = makeLeg(0.055);

    return { root, bodyPivot, neckPivot, wingL, wingR, legL, legR };
  }

  private buildChickens(): void {
    const specs: {
      kind: ChickenKind;
      x: number;
      z: number;
      radius: number;
      color: number;
      followIdx?: number;
      ox?: number;
      oz?: number;
    }[] = [
      // 2 Ayam Jago (Roosters)
      { kind: 'rooster', x: 4.5, z: -11.8, radius: 3.8, color: 0x9a3412 },
      { kind: 'rooster', x: 21.5, z: -9.0, radius: 3.6, color: 0x7c2d12 },
      // 5 Ayam Betina (Hens)
      { kind: 'hen', x: -3.2, z: -9.8, radius: 3.4, color: 0x8c4a27 }, // mother hen (index 2)
      { kind: 'hen', x: -11.5, z: 13.5, radius: 3.2, color: 0xe8dcc4 },
      { kind: 'hen', x: 14.2, z: 6.5, radius: 2.6, color: 0x4a453f },
      { kind: 'hen', x: 18.2, z: 8.2, radius: 2.4, color: 0xc28a46 }, // inside farm central aisle!
      { kind: 'hen', x: -14.0, z: -7.5, radius: 3.0, color: 0x7a3420 },
      // 3 Anak Ayam (Chicks) following mother hen at index 2
      { kind: 'chick', x: -3.6, z: -10.2, radius: 2.0, color: 0xfacc15, followIdx: 2, ox: -0.45, oz: -0.38 },
      { kind: 'chick', x: -2.8, z: -10.3, radius: 2.0, color: 0xfde68a, followIdx: 2, ox: 0.42, oz: -0.42 },
      { kind: 'chick', x: -3.2, z: -10.6, radius: 2.0, color: 0xfacc15, followIdx: 2, ox: 0.05, oz: -0.68 },
    ];

    specs.forEach((sp, i) => {
      const model = this.createChickenModel(sp.kind, sp.color);
      const y = this.getHeight(sp.x, sp.z);
      model.root.position.set(sp.x, y, sp.z);
      this.group.add(model.root);

      this.chickens.push({
        kind: sp.kind,
        plumageHex: sp.color,
        baseBodyY: 0.24,
        ...model,
        pos: new THREE.Vector3(sp.x, y, sp.z),
        homeX: sp.x,
        homeZ: sp.z,
        homeRadius: sp.radius,
        targetX: sp.x,
        targetZ: sp.z,
        yaw: i * 1.1,
        state: sp.kind === 'chick' ? 'walk' : i % 2 === 0 ? 'peck' : 'walk',
        timer: 1.5 + this.seedRand() * 2.5,
        phase: this.seedRand() * Math.PI * 2,
        peckPhase: 0,
        speed: sp.kind === 'chick' ? 1.35 : sp.kind === 'rooster' ? 1.05 : 0.92,
        followIndex: sp.followIdx ?? -1,
        followOffsetX: sp.ox ?? 0,
        followOffsetZ: sp.oz ?? 0,
      });
    });
  }

  public update(dt: number, elapsedTime: number, playerPos: THREE.Vector3, playerSpeed: number): void {
    const safeDt = Math.min(0.05, dt);
    const minX = -26.4;
    const maxX = 27.6;
    const minZ = -18.5;
    const maxZ = 22.0;

    for (const ch of this.chickens) {
      ch.timer -= safeDt;
      const distPlayer = Math.hypot(ch.pos.x - playerPos.x, ch.pos.z - playerPos.z);

      // Startled flee if player approaches quickly
      if (distPlayer < 2.6 && playerSpeed > 1.4 && ch.state !== 'flee') {
        ch.state = 'flee';
        ch.timer = 1.45;
        const ax = ch.pos.x - playerPos.x;
        const az = ch.pos.z - playerPos.z;
        const len = Math.max(0.01, Math.hypot(ax, az));
        ch.targetX = THREE.MathUtils.clamp(ch.pos.x + (ax / len) * 3.8, minX, maxX);
        ch.targetZ = THREE.MathUtils.clamp(ch.pos.z + (az / len) * 3.8, minZ, maxZ);
      }

      if (ch.kind === 'chick' && ch.followIndex >= 0 && ch.state !== 'flee') {
        const mom = this.chickens[ch.followIndex];
        const sinY = Math.sin(mom.yaw);
        const cosY = Math.cos(mom.yaw);
        ch.targetX = mom.pos.x + ch.followOffsetX * cosY + ch.followOffsetZ * sinY;
        ch.targetZ = mom.pos.z - ch.followOffsetX * sinY + ch.followOffsetZ * cosY;
        const distMom = Math.hypot(ch.targetX - ch.pos.x, ch.targetZ - ch.pos.z);
        ch.state = distMom > 0.25 ? 'walk' : ch.timer < 0.8 ? 'peck' : 'idle';
        if (ch.timer <= 0) ch.timer = 2.0 + this.seedRand() * 2.0;
      } else if (ch.timer <= 0) {
        if (ch.state === 'flee' || ch.state === 'peck' || ch.state === 'idle') {
          ch.state = 'walk';
          ch.timer = 2.5 + this.seedRand() * 3.0;
          const a = this.seedRand() * Math.PI * 2;
          const r = 0.6 + this.seedRand() * ch.homeRadius;
          let tx = THREE.MathUtils.clamp(ch.homeX + Math.cos(a) * r, minX, maxX);
          let tz = THREE.MathUtils.clamp(ch.homeZ + Math.sin(a) * r, minZ, maxZ);
          if (signedDistToOrganicPond(tx, tz) < 1.0) {
            tx = ch.homeX;
            tz = ch.homeZ;
          }
          ch.targetX = tx;
          ch.targetZ = tz;
        } else {
          ch.state = this.seedRand() < 0.65 ? 'peck' : 'idle';
          ch.timer = 1.4 + this.seedRand() * 2.4;
        }
      }

      let moveSpeed = 0;
      if (ch.state === 'walk' || ch.state === 'flee') {
        const dx = ch.targetX - ch.pos.x;
        const dz = ch.targetZ - ch.pos.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.14) {
          const desiredYaw = Math.atan2(dx, dz);
          const diff = Math.atan2(Math.sin(desiredYaw - ch.yaw), Math.cos(desiredYaw - ch.yaw));
          ch.yaw += diff * Math.min(1, safeDt * 7.5);
          moveSpeed = ch.state === 'flee' ? ch.speed * 2.45 : ch.speed;
          const step = Math.min(dist, moveSpeed * safeDt);
          const nx = THREE.MathUtils.clamp(ch.pos.x + (dx / dist) * step, minX, maxX);
          const nz = THREE.MathUtils.clamp(ch.pos.z + (dz / dist) * step, minZ, maxZ);
          if (signedDistToOrganicPond(nx, nz) >= 0.85) {
            ch.pos.x = nx;
            ch.pos.z = nz;
          } else {
            ch.timer = 0;
          }
        } else if (ch.state === 'walk') {
          ch.timer = 0;
        }
      }

      // Grounding & articulation
      const gy = this.getHeight(ch.pos.x, ch.pos.z);
      ch.pos.y = gy;
      ch.root.position.copy(ch.pos);
      ch.root.rotation.y = ch.yaw;

      if (ch.state === 'walk' || ch.state === 'flee') {
        ch.phase += safeDt * (ch.state === 'flee' ? 18 : 10.5);
        const swing = Math.sin(ch.phase) * 0.55;
        ch.legL.rotation.x = swing;
        ch.legR.rotation.x = -swing;
        ch.bodyPivot.position.y = ch.baseBodyY + Math.abs(Math.sin(ch.phase)) * (ch.state === 'flee' ? 0.06 : 0.02);
        ch.neckPivot.rotation.x = Math.sin(ch.phase * 2) * 0.14 + (ch.state === 'flee' ? -0.18 : 0);
        const flap = ch.state === 'flee' ? 0.45 + Math.sin(elapsedTime * 28 + ch.phase) * 0.42 : 0;
        if (ch.wingL) ch.wingL.rotation.z = flap;
        if (ch.wingR) ch.wingR.rotation.z = -flap;
      } else if (ch.state === 'peck') {
        ch.peckPhase += safeDt * 12;
        ch.legL.rotation.x = 0;
        ch.legR.rotation.x = 0;
        ch.bodyPivot.position.y = ch.baseBodyY - 0.01;
        if (ch.wingL) ch.wingL.rotation.z = 0;
        if (ch.wingR) ch.wingR.rotation.z = 0;
        ch.neckPivot.rotation.x = 0.95 + Math.max(0, Math.sin(ch.peckPhase)) * 0.48;
      } else {
        ch.legL.rotation.x = 0;
        ch.legR.rotation.x = 0;
        ch.bodyPivot.position.y = ch.baseBodyY;
        if (ch.wingL) ch.wingL.rotation.z = 0;
        if (ch.wingR) ch.wingR.rotation.z = 0;
        ch.neckPivot.rotation.x = Math.sin(elapsedTime * 2.2 + ch.phase) * 0.06;
        ch.neckPivot.rotation.y = Math.sin(elapsedTime * 1.4 + ch.phase) * 0.22;
      }
    }
  }

  private addInstancedGlb(
    targetGroup: THREE.Group,
    template: THREE.Object3D,
    placements: THREE.Matrix4[],
    castShadow: boolean,
    receiveShadow: boolean,
  ): void {
    if (placements.length === 0) return;
    const clone = template.clone(true);
    clone.position.set(0, 0, 0);
    clone.rotation.set(0, 0, 0);
    clone.scale.setScalar(1);
    clone.updateMatrixWorld(true);

    const parts: { geo: THREE.BufferGeometry; mat: THREE.Material | THREE.Material[]; localMat: THREE.Matrix4 }[] = [];
    clone.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mat of mats) {
          if (mat instanceof THREE.MeshStandardMaterial) {
            mat.envMapIntensity = 0.68;
          }
        }
        parts.push({ geo: m.geometry, mat: m.material, localMat: m.matrixWorld.clone() });
      }
    });

    const combined = new THREE.Matrix4();
    for (const part of parts) {
      const inst = new THREE.InstancedMesh(part.geo, part.mat, placements.length);
      inst.castShadow = castShadow;
      inst.receiveShadow = receiveShadow;
      for (let i = 0; i < placements.length; i++) {
        combined.multiplyMatrices(placements[i], part.localMat);
        inst.setMatrixAt(i, combined);
      }
      inst.instanceMatrix.needsUpdate = true;
      targetGroup.add(inst);
    }
  }

  public attachFarmGlbPack(packScene: THREE.Object3D): void {
    // 1. Replace primitive vegetable crops with sculpted Blender GLB plants
    const tomat = packScene.getObjectByName('TanamanTomat');
    const cabe = packScene.getObjectByName('TanamanCabe');
    const kemangi = packScene.getObjectByName('RumpunKemangi');
    if (tomat && cabe && kemangi) {
      this.fallbackCropsGroup.visible = false;
      this.addInstancedGlb(this.glbFarmGroup, tomat, this.tomatoPlacements, false, true);
      this.addInstancedGlb(this.glbFarmGroup, cabe, this.chiliPlacements, false, true);
      this.addInstancedGlb(this.glbFarmGroup, kemangi, this.kemangiPlacements, false, true);
    }

    // 2. Replace cylinder fence posts with sculpted concrete/wood TiangKawatBerduri GLB
    const post = packScene.getObjectByName('TiangKawatBerduri');
    if (post) {
      this.fallbackPostsGroup.visible = false;
      this.addInstancedGlb(this.glbFarmGroup, post, this.fencePostPlacements, true, true);
    }

    // 3. Upgrade all 10 articulated chickens with Blender GLB rigs & distinct hen plumage tints
    const jagoSrc = packScene.getObjectByName('AyamJago');
    const betinaSrc = packScene.getObjectByName('AyamBetina');
    const anakSrc = packScene.getObjectByName('AnakAyam');
    if (jagoSrc && betinaSrc && anakSrc) {
      const findPart = (root: THREE.Object3D, key: string): THREE.Object3D | null => {
        let found: THREE.Object3D | null = null;
        root.traverse((o) => {
          if (!found && o !== root && o.name.includes(key)) found = o;
        });
        return found;
      };

      for (const ch of this.chickens) {
        const src = ch.kind === 'rooster' ? jagoSrc : ch.kind === 'hen' ? betinaSrc : anakSrc;
        const clone = src.clone(true);
        clone.position.set(0, 0, 0);
        clone.rotation.set(0, 0, 0);
        clone.scale.setScalar(1);

        clone.traverse((obj) => {
          if (!(obj as THREE.Mesh).isMesh) return;
          const m = obj as THREE.Mesh;
          m.castShadow = ch.kind !== 'chick';
          m.receiveShadow = true;
          if (ch.kind === 'hen' && m.material instanceof THREE.MeshStandardMaterial) {
            if (m.material.name.includes('PlumageHen')) {
              const tinted = m.material.clone();
              tinted.color.setHex(ch.plumageHex);
              tinted.envMapIntensity = 0.65;
              m.material = tinted;
            } else {
              m.material.envMapIntensity = 0.65;
            }
          } else if (m.material instanceof THREE.MeshStandardMaterial) {
            m.material.envMapIntensity = 0.65;
          }
        });

        const bodyPivot = findPart(clone, 'Body');
        const neckPivot = findPart(clone, 'HeadPivot');
        const wingL = findPart(clone, 'WingL');
        const wingR = findPart(clone, 'WingR');
        const legL = findPart(clone, 'LegL');
        const legR = findPart(clone, 'LegR');
        if (!bodyPivot || !neckPivot || !legL || !legR) continue;

        const wrapper = new THREE.Group();
        wrapper.position.copy(ch.pos);
        wrapper.rotation.y = ch.yaw;
        wrapper.add(clone);

        this.group.remove(ch.root);
        this.group.add(wrapper);

        ch.root = wrapper;
        ch.bodyPivot = bodyPivot;
        ch.neckPivot = neckPivot;
        ch.wingL = wingL;
        ch.wingR = wingR;
        ch.legL = legL;
        ch.legR = legR;
        ch.baseBodyY = bodyPivot.position.y;
      }
    }
  }
}
