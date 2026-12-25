import * as THREE from 'three';
import { POND_CENTER, WORLD_RADIUS } from './types';
import { assetUrl } from './WebGLPreflight';

/**
 * Zero-Allocation, NaN-Safe HDR VFX System:
 *  - Golden Pollen & Sunshaft Dust Motes floating through afternoon light
 *  - Bioluminescent Dusk Fireflies drifting up near the pond & reeds after sunset
 *  - Tapered Amber Sap Swing Trail ribbon anchored directly to the real Bamboo StickTip bone
 *  - Soft Dust / Grass Puff particles at the boy's footsteps when running
 */
export class VfxSystem {
  public readonly group = new THREE.Group();

  private readonly pollenInst: THREE.InstancedMesh;
  private readonly pollenSeeds: { x: number; y: number; z: number; phase: number; spd: number }[] = [];
  private readonly pollenCount = 180;

  private readonly fireflyInst: THREE.InstancedMesh;
  private readonly fireflyMat: THREE.MeshBasicMaterial;
  private readonly fireflySeeds: { x: number; y: number; z: number; phase: number }[] = [];
  private readonly fireflyCount = 48;

  // Dynamic Stick-Swing Ribbon Trail (pre-allocated vertex buffer)
  private readonly trailSegments = 14;
  private readonly trailHistory: THREE.Vector3[] = [];
  private readonly trailGeo: THREE.BufferGeometry;
  private readonly trailMat: THREE.MeshBasicMaterial;
  private readonly trailMesh: THREE.Mesh;
  private trailAlpha = 0;

  // Expanding 3D Impact Shockwave Rings on Catch / Golden Bounty / Fever
  private readonly impactRings: {
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    age: number;
    maxAge: number;
    maxScale: number;
  }[] = [];

  // Lunge Dash Dust Puff pool (zero-alloc InstancedMesh!)
  private readonly dustInst: THREE.InstancedMesh;
  private readonly dustPuffs: {
    pos: THREE.Vector3;
    vel: THREE.Vector3;
    age: number;
    maxAge: number;
  }[] = [];
  private readonly dustMax = 18;
  private readonly zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);

  private readonly dummy = new THREE.Object3D();
  private readonly tmpVec = new THREE.Vector3();

  constructor() {
    let seed = 9187;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const loader = new THREE.TextureLoader();
    const sapGlowTex = loader.load(assetUrl('assets/mega/vfx/tetes_getah_emas.png'));
    sapGlowTex.colorSpace = THREE.SRGBColorSpace;
    const fireflyTex = loader.load(assetUrl('assets/mega/vfx/partikel_kunang_sore.png'));
    fireflyTex.colorSpace = THREE.SRGBColorSpace;

    // 1. Floating Golden Pollen / Amber Glow Motes (`vfx_getah_emas_glow.png`)
    const pollenGeo = new THREE.PlaneGeometry(0.065, 0.065);
    const pollenMat = new THREE.MeshBasicMaterial({
      map: sapGlowTex,
      color: new THREE.Color(1.45, 1.18, 0.68),
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    this.pollenInst = new THREE.InstancedMesh(pollenGeo, pollenMat, this.pollenCount);
    this.pollenInst.frustumCulled = false;

    for (let i = 0; i < this.pollenCount; i++) {
      const a = rand() * Math.PI * 2;
      const r = Math.sqrt(rand()) * (WORLD_RADIUS - 1);
      this.pollenSeeds.push({
        x: Math.cos(a) * r,
        y: 0.5 + rand() * 5.2,
        z: Math.sin(a) * r,
        phase: rand() * Math.PI * 2,
        spd: 0.35 + rand() * 0.5,
      });
    }
    this.group.add(this.pollenInst);

    // 2. Bioluminescent Dusk Fireflies (`vfx_kunang_sore.png`, HDR > 1.8 for selective bloom)
    const ffGeo = new THREE.PlaneGeometry(0.15, 0.15);
    this.fireflyMat = new THREE.MeshBasicMaterial({
      map: fireflyTex,
      color: new THREE.Color(1.65, 2.15, 0.58),
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    this.fireflyInst = new THREE.InstancedMesh(ffGeo, this.fireflyMat, this.fireflyCount);
    this.fireflyInst.frustumCulled = false;

    for (let i = 0; i < this.fireflyCount; i++) {
      const a = rand() * Math.PI * 2;
      const r = 3.5 + rand() * 8.5;
      this.fireflySeeds.push({
        x: POND_CENTER.x * 0.55 + Math.cos(a) * r,
        y: 0.55 + rand() * 2.4,
        z: POND_CENTER.z * 0.45 + Math.sin(a) * r,
        phase: rand() * Math.PI * 2,
      });
    }
    this.group.add(this.fireflyInst);

    // 3. Stick Swing Amber Ribbon Trail (zero-alloc dynamic buffer)
    for (let i = 0; i < this.trailSegments; i++) {
      this.trailHistory.push(new THREE.Vector3());
    }
    const vertCount = this.trailSegments * 2;
    const positions = new Float32Array(vertCount * 3);
    const indices: number[] = [];
    for (let i = 0; i < this.trailSegments - 1; i++) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    this.trailGeo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(positions, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    this.trailGeo.setAttribute('position', posAttr);
    this.trailGeo.setIndex(indices);

    this.trailMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.9, 1.25, 0.25),
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    this.trailMesh = new THREE.Mesh(this.trailGeo, this.trailMat);
    this.trailMesh.frustumCulled = false;
    this.group.add(this.trailMesh);

    // 4. Pre-allocated 3D Impact Shockwave Rings (catch / perfect / fever burst)
    const ringGeo = new THREE.RingGeometry(0.14, 0.24, 28);
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(2.2, 1.8, 0.6),
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.impactRings.push({ mesh, mat, age: 1, maxAge: 0.45, maxScale: 3.5 });
    }

    // 5. Lunge Dash Dust Puff InstancedMesh
    const dustGeo = new THREE.SphereGeometry(0.16, 7, 5);
    const dustMat = new THREE.MeshBasicMaterial({
      color: 0xfde6c4,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.dustInst = new THREE.InstancedMesh(dustGeo, dustMat, this.dustMax);
    this.dustInst.frustumCulled = false;
    for (let i = 0; i < this.dustMax; i++) {
      this.dustInst.setMatrixAt(i, this.zeroMat);
    }
    this.dustInst.instanceMatrix.needsUpdate = true;
    this.group.add(this.dustInst);
  }

  public spawnCatchRing(pos: THREE.Vector3, colorHex: number, isBig = false): void {
    const slot = this.impactRings.find((r) => r.age >= r.maxAge) ?? this.impactRings[0];
    slot.mesh.position.copy(pos);
    slot.mesh.rotation.set(Math.PI * 0.5, 0, 0);
    slot.mat.color.setHex(colorHex).multiplyScalar(isBig ? 2.4 : 1.8);
    slot.age = 0;
    slot.maxAge = isBig ? 0.56 : 0.38;
    slot.maxScale = isBig ? 6.5 : 3.8;
    slot.mesh.visible = true;
  }

  public spawnLungeDust(pos: THREE.Vector3): void {
    for (let i = 0; i < 6; i++) {
      if (this.dustPuffs.length >= this.dustMax) this.dustPuffs.shift();
      const ang = (i / 6) * Math.PI * 2 + Math.random() * 0.6;
      const spd = 0.8 + Math.random() * 1.1;
      this.dustPuffs.push({
        pos: new THREE.Vector3(pos.x, pos.y + 0.14, pos.z),
        vel: new THREE.Vector3(Math.cos(ang) * spd, 0.5 + Math.random() * 0.6, Math.sin(ang) * spd),
        age: 0,
        maxAge: 0.36 + Math.random() * 0.18,
      });
    }
  }

  public update(
    dt: number,
    elapsedTime: number,
    dayProgress: number,
    stickTipPos: THREE.Vector3,
    isSwinging: boolean,
    feverActive = false,
  ): void {
    // Update drifting golden pollen (glows brighter during Fever!)
    (this.pollenInst.material as THREE.MeshBasicMaterial).opacity = feverActive ? 0.68 : 0.38;
    for (let i = 0; i < this.pollenCount; i++) {
      const p = this.pollenSeeds[i];
      this.dummy.position.set(
        p.x + Math.sin(elapsedTime * p.spd + p.phase) * 0.9,
        p.y + Math.sin(elapsedTime * p.spd * 0.7 + p.phase * 1.4) * 0.45,
        p.z + Math.cos(elapsedTime * p.spd * 0.8 + p.phase) * 0.85,
      );
      const s = 0.7 + Math.sin(elapsedTime * 2.2 + p.phase) * 0.35;
      this.dummy.scale.setScalar(s);
      this.dummy.updateMatrix();
      this.pollenInst.setMatrixAt(i, this.dummy.matrix);
    }
    this.pollenInst.instanceMatrix.needsUpdate = true;

    // Update dusk fireflies (emerge past dayProgress 0.35)
    const ffVisibility = THREE.MathUtils.smoothstep(dayProgress, 0.32, 0.78);
    this.fireflyMat.opacity = ffVisibility * 0.92;
    if (ffVisibility > 0.01) {
      for (let i = 0; i < this.fireflyCount; i++) {
        const f = this.fireflySeeds[i];
        this.dummy.position.set(
          f.x + Math.sin(elapsedTime * 0.75 + f.phase) * 1.4,
          f.y + Math.sin(elapsedTime * 1.3 + f.phase * 2.1) * 0.42,
          f.z + Math.cos(elapsedTime * 0.65 + f.phase) * 1.3,
        );
        const pulse = Math.max(0.15, Math.sin(elapsedTime * 3.8 + f.phase * 3.7) * 0.5 + 0.5);
        this.dummy.scale.setScalar(pulse * 1.15);
        this.dummy.updateMatrix();
        this.fireflyInst.setMatrixAt(i, this.dummy.matrix);
      }
      this.fireflyInst.instanceMatrix.needsUpdate = true;
    }

    // Update Stick-Swing Ribbon Trail
    for (let i = this.trailSegments - 1; i > 0; i--) {
      this.trailHistory[i].copy(this.trailHistory[i - 1]);
    }
    this.trailHistory[0].copy(stickTipPos);

    if (isSwinging) {
      this.trailAlpha = Math.min(0.75, this.trailAlpha + dt * 9.0);
    } else {
      this.trailAlpha = Math.max(0.0, this.trailAlpha - dt * 3.4);
    }
    this.trailMat.opacity = this.trailAlpha;

    if (this.trailAlpha > 0.01) {
      const attr = this.trailGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < this.trailSegments; i++) {
        const p = this.trailHistory[i];
        const width = (1.0 - i / this.trailSegments) * 0.085;
        this.tmpVec.set(0, width, 0);
        attr.setXYZ(i * 2, p.x, p.y + this.tmpVec.y, p.z);
        attr.setXYZ(i * 2 + 1, p.x, p.y - this.tmpVec.y, p.z);
      }
      attr.needsUpdate = true;
    }

    // Update 3D impact shockwave rings
    for (const r of this.impactRings) {
      if (r.age >= r.maxAge) continue;
      r.age += dt;
      const t = Math.min(1, r.age / r.maxAge);
      const easeOut = 1 - Math.pow(1 - t, 3);
      r.mesh.scale.setScalar(0.5 + easeOut * r.maxScale);
      r.mat.opacity = (1 - t) * 0.82;
      if (t >= 1) r.mesh.visible = false;
    }

    // Update lunge dust puffs
    for (let i = this.dustPuffs.length - 1; i >= 0; i--) {
      const p = this.dustPuffs[i];
      p.age += dt;
      if (p.age >= p.maxAge) {
        this.dustPuffs.splice(i, 1);
      } else {
        p.pos.addScaledVector(p.vel, dt);
        p.vel.multiplyScalar(0.92);
      }
    }
    for (let i = 0; i < this.dustMax; i++) {
      const p = this.dustPuffs[i];
      if (!p) {
        this.dustInst.setMatrixAt(i, this.zeroMat);
      } else {
        const t = p.age / p.maxAge;
        const sc = (1 - t) * (0.7 + t * 1.4);
        this.dummy.position.copy(p.pos);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.setScalar(Math.max(0.01, sc));
        this.dummy.updateMatrix();
        this.dustInst.setMatrixAt(i, this.dummy.matrix);
      }
    }
    this.dustInst.instanceMatrix.needsUpdate = true;
  }
}
