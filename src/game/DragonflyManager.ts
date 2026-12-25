import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import habitatAnchors from '../config/mega/dragonfly-habitat-anchors.json';
import { getTerrainHeight, type Environment } from './Environment';
import {
  SPECIES_MAP,
  type SpeciesDefinition,
  type SpeciesId,
} from './types';
import { assetUrl } from './WebGLPreflight';

type BugState = 'perched' | 'alert' | 'cruising' | 'fleeing' | 'respawn';

export interface AimTargetResult {
  status: 'none' | 'too_far' | 'locked';
  species: SpeciesDefinition | null;
  distance: number;
  instanceIndex: number;
  position: THREE.Vector3 | null;
}

interface DragonflyInstance {
  species: SpeciesDefinition;
  position: THREE.Vector3;
  yaw: number;
  state: BugState;
  prevState: 'perched' | 'cruising';
  homePos: THREE.Vector3;
  targetPos: THREE.Vector3;
  velocity: THREE.Vector3;
  timer: number;
  wingPhase: number;
  alertLevel: number;
  zigPhase: number;
  modelGroup: THREE.Group | null;
  isFallbackMesh: boolean;
  wings: THREE.Object3D[];
  bodyMat: THREE.MeshPhysicalMaterial | null;
  glintSprite: THREE.Sprite | null;
  alertSprite: THREE.Sprite | null;
}

interface SparkleParticle {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  color: THREE.Color;
  life: number;
  maxLife: number;
}

const MAX_BUGS = 16;
const MAX_SPARKS = 72;

function makeGlintTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,250,210,1.0)');
  grad.addColorStop(0.28, 'rgba(255,225,130,0.65)');
  grad.addColorStop(1, 'rgba(255,200,100,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

function makeAlertTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = 'rgba(245, 158, 11, 0.95)';
  ctx.beginPath();
  ctx.arc(32, 32, 24, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1f160c';
  ctx.font = 'bold 42px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('!', 32, 34);
  return new THREE.CanvasTexture(c);
}

const SPECIES_SCALE: Record<SpeciesId, number> = {
  merah: 1.05,
  biru: 1.15,
  hijau: 1.08,
  kuning: 1.12,
  ungu: 1.25,
  pelangi: 1.48,
};

/**
 * Real-world proportioned Odonata Dragonfly Manager:
 *  - Uses exact 1:1 `dragonfly.glb` (16.7cm wingspan, head facing +Z forward!)
 *  - Species-specific scale (0.9x–1.48x) + soft sun-glint wing sparkle for readable silhouettes
 *  - Clear 3-stage alert system (calm -> suspicious `!` badge -> flee)
 *  - Wind Gust low-flight event so players can chain combos!
 */
export class DragonflyManager {
  public readonly group = new THREE.Group();
  public readonly fxGroup = new THREE.Group();
  private dragonflies: DragonflyInstance[] = [];
  private particles: SparkleParticle[] = [];
  private env: Environment;

  private glbTemplate: THREE.Object3D | null = null;
  private readonly modelRoot = new THREE.Group();
  private readonly ringInst: THREE.InstancedMesh;
  private readonly sparkInst: THREE.InstancedMesh;
  private readonly glintTex = makeGlintTexture();
  private readonly alertTex = makeAlertTexture();

  private readonly dummy = new THREE.Object3D();
  private readonly tmpColor = new THREE.Color();
  private readonly tmpDir = new THREE.Vector3();
  private readonly projVec = new THREE.Vector3();
  private readonly zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);

  private unguSpawned = false;
  private rainbowSpawned = false;

  constructor(env: Environment) {
    this.env = env;

    const ringGeo = new THREE.RingGeometry(0.68, 0.74, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.44,
      side: THREE.DoubleSide,
    });
    this.ringInst = new THREE.InstancedMesh(ringGeo, ringMat, MAX_BUGS);
    this.ringInst.frustumCulled = false;

    const sparkTex = new THREE.TextureLoader().load(assetUrl('assets/mega/vfx/kilau_tangkap_sempurna.png'));
    sparkTex.colorSpace = THREE.SRGBColorSpace;
    const sparkGeo = new THREE.PlaneGeometry(0.24, 0.24);
    const sparkMat = new THREE.MeshBasicMaterial({
      map: sparkTex,
      color: 0xffffff,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    this.sparkInst = new THREE.InstancedMesh(sparkGeo, sparkMat, MAX_SPARKS);
    this.sparkInst.frustumCulled = false;

    this.fxGroup.add(this.ringInst, this.sparkInst);
    this.group.add(this.modelRoot, this.fxGroup);
    this.spawnInitialPopulation();
  }

  public attachDragonflyGLB(gltf: GLTF): void {
    this.glbTemplate = gltf.scene;
    for (const d of this.dragonflies) {
      if (!d.modelGroup || d.isFallbackMesh) {
        this.disposeModelGroup(d);
        this.mountGlbOnDragonfly(d);
      }
    }
  }

  private disposeModelGroup(d: DragonflyInstance): void {
    if (!d.modelGroup) return;
    this.modelRoot.remove(d.modelGroup);
    d.modelGroup.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        if (d.isFallbackMesh) mesh.geometry.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) m.dispose();
      } else if ((obj as THREE.Sprite).isSprite) {
        (obj as THREE.Sprite).material.dispose();
      }
    });
    d.modelGroup = null;
    d.wings = [];
    d.bodyMat = null;
    d.glintSprite = null;
    d.alertSprite = null;
    d.isFallbackMesh = false;
  }

  private mountProceduralFallback(d: DragonflyInstance): void {
    const g = new THREE.Group();
    const s = SPECIES_SCALE[d.species.id] ?? 1.1;
    g.scale.setScalar(s);

    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: d.species.bodyColor,
      emissive: d.species.iridescent ? d.species.accentColor : d.species.bodyColor,
      emissiveIntensity: d.species.id === 'pelangi' ? 1.1 : 0.2,
      roughness: 0.25,
      metalness: 0.55,
      clearcoat: 0.9,
    });
    const wingMat = new THREE.MeshPhysicalMaterial({
      color: d.species.wingColor,
      transparent: true,
      opacity: 0.72,
      roughness: 0.15,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const thorax = new THREE.Mesh(new THREE.CapsuleGeometry(0.015, 0.032, 4, 8), bodyMat);
    thorax.rotation.x = Math.PI / 2;
    g.add(thorax);

    const abdomen = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.005, 0.11, 6), bodyMat);
    abdomen.rotation.x = Math.PI / 2;
    abdomen.position.set(0, 0, -0.068);
    g.add(abdomen);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 8), bodyMat);
    head.position.set(0, 0.004, 0.034);
    g.add(head);

    const wings: THREE.Object3D[] = [];
    const makeWing = (name: string, side: number, zOff: number, len: number) => {
      const pivot = new THREE.Object3D();
      pivot.name = name;
      pivot.position.set(side * 0.01, 0.012, zOff);
      const blade = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.024), wingMat);
      blade.rotation.x = -Math.PI / 2;
      blade.position.x = side * (len * 0.5);
      pivot.add(blade);
      g.add(pivot);
      wings.push(pivot);
    };
    makeWing('ForeWing_L', -1, 0.01, 0.088);
    makeWing('ForeWing_R', 1, 0.01, 0.088);
    makeWing('HindWing_L', -1, -0.014, 0.078);
    makeWing('HindWing_R', 1, -0.014, 0.078);

    const glint = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glintTex,
        color: d.species.id === 'pelangi' ? 0xfef08a : d.species.accentColor,
        transparent: true,
        opacity: d.species.id === 'pelangi' ? 0.85 : 0.42,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    glint.scale.setScalar(d.species.id === 'pelangi' ? 0.42 : 0.24);
    glint.position.set(0, 0.03, 0);
    g.add(glint);

    const alertSp = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: this.alertTex, transparent: true, depthWrite: false }),
    );
    alertSp.scale.setScalar(0.16);
    alertSp.position.set(0, 0.2, 0);
    alertSp.visible = false;
    g.add(alertSp);

    d.modelGroup = g;
    d.isFallbackMesh = true;
    d.wings = wings;
    d.bodyMat = bodyMat;
    d.glintSprite = glint;
    d.alertSprite = alertSp;
    this.modelRoot.add(g);
  }

  private mountGlbOnDragonfly(d: DragonflyInstance): void {
    if (!this.glbTemplate) return;
    const g = this.glbTemplate.clone(true) as THREE.Group;
    g.scale.setScalar(SPECIES_SCALE[d.species.id] ?? 1.1);

    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: d.species.bodyColor,
      emissive: d.species.iridescent ? d.species.accentColor : d.species.bodyColor,
      emissiveIntensity: d.species.id === 'pelangi' ? 1.25 : d.species.iridescent ? 0.45 : 0.16,
      roughness: 0.2,
      metalness: 0.58,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      iridescence: d.species.iridescent ? 1.0 : 0.72,
      iridescenceIOR: 1.6,
    });

    const wingMat = new THREE.MeshPhysicalMaterial({
      color: d.species.wingColor,
      transparent: true,
      opacity: 0.88,
      roughness: 0.1,
      metalness: 0.15,
      side: THREE.DoubleSide,
      depthWrite: false,
      iridescence: 1.0,
      iridescenceIOR: 1.5,
      emissive: d.species.id === 'pelangi' ? d.species.accentColor : 0x000000,
      emissiveIntensity: d.species.id === 'pelangi' ? 0.55 : 0.0,
    });

    const wings: THREE.Object3D[] = [];
    g.traverse((obj) => {
      if (obj.name.startsWith('ForeWing') || obj.name.startsWith('HindWing')) {
        wings.push(obj);
      }
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        if (mesh.name.includes('Body')) {
          mesh.material = bodyMat;
        } else if (mesh.name.includes('Wing')) {
          const orig = mesh.material as THREE.MeshStandardMaterial;
          if (orig.map) wingMat.map = orig.map;
          mesh.material = wingMat;
        }
      }
    });

    // Subtle sunlit wing glint sprite so realistic 16cm dragonflies stay easy to spot!
    const glint = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glintTex,
        color: d.species.id === 'pelangi' ? 0xfef08a : d.species.accentColor,
        transparent: true,
        opacity: d.species.id === 'pelangi' ? 0.85 : 0.42,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    glint.scale.setScalar(d.species.id === 'pelangi' ? 0.42 : 0.24);
    glint.position.set(0, 0.03, 0);
    g.add(glint);

    // Clear `!` alert badge when suspicious
    const alertSp = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: this.alertTex, transparent: true, depthWrite: false }),
    );
    alertSp.scale.setScalar(0.16);
    alertSp.position.set(0, 0.20, 0);
    alertSp.visible = false;
    g.add(alertSp);

    d.modelGroup = g;
    d.isFallbackMesh = false;
    d.wings = wings;
    d.bodyMat = bodyMat;
    d.glintSprite = glint;
    d.alertSprite = alertSp;
    this.modelRoot.add(g);
  }

  private spawnInitialPopulation(): void {
    for (let i = 0; i < 3; i++) this.createDragonfly('merah');
    for (let i = 0; i < 3; i++) this.createDragonfly('biru');
    for (let i = 0; i < 2; i++) this.createDragonfly('hijau');
    for (let i = 0; i < 2; i++) this.createDragonfly('kuning');
  }

  public reset(): void {
    for (const d of this.dragonflies) {
      this.disposeModelGroup(d);
    }
    this.dragonflies = [];
    this.particles = [];
    this.unguSpawned = false;
    this.rainbowSpawned = false;
    this.spawnInitialPopulation();
  }

  private createDragonfly(speciesId: SpeciesId): void {
    if (this.dragonflies.length >= MAX_BUGS) return;
    const species = SPECIES_MAP[speciesId];
    const homePos = this.pickHabitatSpot(speciesId);
    const startState: 'perched' | 'cruising' =
      speciesId === 'merah' || speciesId === 'hijau' ? 'perched' : 'cruising';
    const inst: DragonflyInstance = {
      species,
      position: homePos.clone(),
      yaw: Math.random() * Math.PI * 2,
      state: startState,
      prevState: startState,
      homePos: homePos.clone(),
      targetPos: homePos.clone(),
      velocity: new THREE.Vector3(),
      timer: 1.5 + Math.random() * 3.5,
      wingPhase: Math.random() * Math.PI * 2,
      alertLevel: 0,
      zigPhase: Math.random() * Math.PI * 2,
      modelGroup: null,
      isFallbackMesh: false,
      wings: [],
      bodyMat: null,
      glintSprite: null,
      alertSprite: null,
    };
    if (this.glbTemplate) {
      this.mountGlbOnDragonfly(inst);
    } else {
      this.mountProceduralFallback(inst);
    }
    this.dragonflies.push(inst);
  }

  public startleNearby(pos: THREE.Vector3, radius: number, onStartle?: () => void): number {
    let startled = 0;
    for (const d of this.dragonflies) {
      if (d.state === 'respawn' || d.state === 'fleeing') continue;
      const dist = Math.hypot(d.position.x - pos.x, d.position.z - pos.z);
      if (dist <= radius) {
        d.alertLevel = 1;
        d.state = 'fleeing';
        d.timer = 2.0;
        const ax = d.position.x - pos.x;
        const az = d.position.z - pos.z;
        const len = Math.hypot(ax, az) || 1;
        d.velocity.set((ax / len) * d.species.fleeSpeed, 1.4, (az / len) * d.species.fleeSpeed);
        startled++;
      }
    }
    if (startled > 0) onStartle?.();
    return startled;
  }

  private pickHabitatSpot(id: SpeciesId): THREE.Vector3 {
    const zones = habitatAnchors.zones;
    const sampleZone = (zone: { centerXZ: number[]; radius: number }, yMin: number, ySpan: number) => {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * zone.radius;
      const x = zone.centerXZ[0] + Math.cos(a) * r;
      const z = zone.centerXZ[1] + Math.sin(a) * r;
      return new THREE.Vector3(x, Math.max(0.45, getTerrainHeight(x, z)) + yMin + Math.random() * ySpan, z);
    };

    if (id === 'merah') {
      if (Math.random() < 0.65) {
        const pool = [...this.env.porchFlowerPerches, ...this.env.flowerPerches];
        if (pool.length > 0) {
          const p = pool[Math.floor(Math.random() * pool.length)];
          return new THREE.Vector3(p.x, p.y + 0.16, p.z);
        }
      }
      return sampleZone(zones.teras_bunga, 0.45, 0.55);
    }
    if (id === 'biru' || id === 'pelangi') {
      const z = zones.jembatan_empang;
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * z.radius;
      return new THREE.Vector3(
        z.centerXZ[0] + Math.cos(a) * r,
        id === 'pelangi' ? 0.92 : 0.68,
        z.centerXZ[1] + Math.sin(a) * r,
      );
    }
    if (id === 'hijau') {
      if (Math.random() < 0.55) {
        const pool = [...this.env.bananaGroveCenters, ...this.env.reedCenters];
        if (pool.length > 0) {
          const rc = pool[Math.floor(Math.random() * pool.length)];
          const a = Math.random() * Math.PI * 2;
          const r = Math.random() * 1.9;
          return new THREE.Vector3(rc.x + Math.cos(a) * r, 0.92, rc.y + Math.sin(a) * r);
        }
      }
      return sampleZone(zones.teras_bunga, 0.5, 0.5);
    }
    if (id === 'kuning') {
      return sampleZone(zones.jemuran_nangka, 0.75, 0.55);
    }
    if (id === 'ungu') {
      return sampleZone(zones.kebun_pisang, 0.85, 0.55);
    }
    return sampleZone(zones.jemuran_nangka, 0.7, 0.4);
  }

  public getActiveCount(): number {
    return this.dragonflies.filter((d) => d.state !== 'respawn').length;
  }

  public getClosestDragonflyInfo(
    playerPos: THREE.Vector3,
    cameraYaw: number,
  ): { distance: number; pan: number; position: THREE.Vector3 | null; species: SpeciesDefinition | null } {
    let minDist = Infinity;
    let pan = 0;
    let position: THREE.Vector3 | null = null;
    let species: SpeciesDefinition | null = null;
    const rightX = Math.cos(cameraYaw);
    const rightZ = -Math.sin(cameraYaw);

    for (const d of this.dragonflies) {
      if (d.state === 'respawn') continue;
      const dx = d.position.x - playerPos.x;
      const dz = d.position.z - playerPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < minDist) {
        minDist = dist;
        position = d.position;
        species = d.species;
        if (dist > 0.01) {
          pan = THREE.MathUtils.clamp((dx * rightX + dz * rightZ) / dist, -1, 1);
        }
      }
    }
    return { distance: minDist, pan, position, species };
  }

  public spawnBurst(pos: THREE.Vector3, colorHex: number, isRainbow: boolean): void {
    const count = isRainbow ? 26 : 14;
    const rainbowPalette = [0xec4899, 0xf59e0b, 0x2dd4bf, 0x818cf8, 0xfef08a];
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= MAX_SPARKS) this.particles.shift();
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const spd = 1.6 + Math.random() * 2.8;
      this.particles.push({
        position: pos.clone(),
        velocity: new THREE.Vector3(Math.cos(angle) * spd, 1.4 + Math.random() * 2.2, Math.sin(angle) * spd),
        color: new THREE.Color(isRainbow ? rainbowPalette[i % rainbowPalette.length] : colorHex).multiplyScalar(1.6),
        life: 0,
        maxLife: 0.52 + Math.random() * 0.32,
      });
    }
  }

  public evaluateReticleTarget(
    camera: THREE.PerspectiveCamera,
    playerPos: THREE.Vector3,
    maxReachMeters: number,
    reticleScreenXNorm = 0.5,
    reticleScreenYNorm = 0.5,
    reticlePxRadius = 52,
    preferredIndex = -1,
  ): AimTargetResult {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const retX = reticleScreenXNorm * w;
    const retY = reticleScreenYNorm * h;
    const chestY = playerPos.y + 0.95;

    let bestIdx = -1;
    let bestPxDist = Infinity;
    let bestWorldDist = Infinity;

    camera.updateMatrixWorld();

    for (let i = 0; i < this.dragonflies.length; i++) {
      const d = this.dragonflies[i];
      if (d.state === 'respawn') continue;

      this.projVec.copy(d.position).project(camera);
      if (this.projVec.z < -1 || this.projVec.z > 1) continue;

      const sx = (this.projVec.x * 0.5 + 0.5) * w;
      const sy = (-this.projVec.y * 0.5 + 0.5) * h;
      const pxDist = Math.hypot(sx - retX, sy - retY);
      const isPreferred = i === preferredIndex;
      const allowedRadius = isPreferred ? reticlePxRadius * 1.65 : reticlePxRadius;
      if (pxDist > allowedRadius) continue;

      const worldDist = Math.hypot(
        d.position.x - playerPos.x,
        d.position.y - chestY,
        d.position.z - playerPos.z,
      );

      // Retain active lock while tracking inside reach (+0.45m grace for brief fluttering)
      if (isPreferred && worldDist <= maxReachMeters + 0.45) {
        return {
          status: 'locked',
          species: d.species,
          distance: worldDist,
          instanceIndex: i,
          position: d.position,
        };
      }

      if (pxDist < bestPxDist - 0.5 || (Math.abs(pxDist - bestPxDist) <= 0.5 && worldDist < bestWorldDist)) {
        bestPxDist = pxDist;
        bestWorldDist = worldDist;
        bestIdx = i;
      }
    }

    if (bestIdx < 0) {
      return { status: 'none', species: null, distance: Infinity, instanceIndex: -1, position: null };
    }

    const bestBug = this.dragonflies[bestIdx];
    if (bestWorldDist <= maxReachMeters) {
      return {
        status: 'locked',
        species: bestBug.species,
        distance: bestWorldDist,
        instanceIndex: bestIdx,
        position: bestBug.position,
      };
    }
    if (bestWorldDist <= maxReachMeters + 4.5) {
      return {
        status: 'too_far',
        species: bestBug.species,
        distance: bestWorldDist,
        instanceIndex: -1,
        position: null,
      };
    }
    return { status: 'none', species: null, distance: bestWorldDist, instanceIndex: -1, position: null };
  }

  public catchTargetByIndex(
    instanceIndex: number,
    playerPos: THREE.Vector3,
    maxAllowedDist: number,
  ): SpeciesDefinition | null {
    const d = this.dragonflies[instanceIndex];
    if (!d || d.state === 'respawn') return null;

    const chestY = playerPos.y + 0.95;
    const dist = Math.hypot(
      d.position.x - playerPos.x,
      d.position.y - chestY,
      d.position.z - playerPos.z,
    );
    if (dist > maxAllowedDist + 0.65) return null;

    this.spawnBurst(d.position, d.species.bodyColor, d.species.id === 'pelangi');
    d.state = 'respawn';
    d.timer = d.species.id === 'pelangi' ? 16 : 5 + Math.random() * 3.5;
    return d.species;
  }

  public tryCatchAt(
    tipPos: THREE.Vector3,
    catchRadius: number,
    facingForward?: THREE.Vector3,
    playerPos?: THREE.Vector3,
  ): SpeciesDefinition | null {
    if (catchRadius <= 0) return null;
    let closest: DragonflyInstance | null = null;
    let closestDist = catchRadius;

    for (const d of this.dragonflies) {
      if (d.state === 'respawn') continue;

      if (facingForward && playerPos) {
        const dx = d.position.x - playerPos.x;
        const dz = d.position.z - playerPos.z;
        const hLen = Math.hypot(dx, dz);
        if (hLen > 0.05) {
          const dot = (dx * facingForward.x + dz * facingForward.z) / hLen;
          if (dot < 0.45) continue;
        }
      }

      const dist = Math.hypot(
        d.position.x - tipPos.x,
        (d.position.y - tipPos.y) * 0.65,
        d.position.z - tipPos.z,
      );
      if (dist < closestDist) {
        closestDist = dist;
        closest = d;
      }
    }
    if (!closest) return null;

    this.spawnBurst(closest.position, closest.species.bodyColor, closest.species.id === 'pelangi');
    closest.state = 'respawn';
    closest.timer = closest.species.id === 'pelangi' ? 16 : 5 + Math.random() * 3.5;
    return closest.species;
  }

  public update(
    dt: number,
    elapsedTime: number,
    playerPos: THREE.Vector3,
    playerNoise: number,
    dayProgress: number,
    combo: number,
    windActive: boolean,
    onSpecialSpawn?: (message: string, isRainbow: boolean) => void,
    onStartle?: () => void,
    onSkimPond?: (x: number, z: number) => void,
  ): void {
    if (!this.unguSpawned && dayProgress >= 0.36) {
      this.unguSpawned = true;
      this.createDragonfly('ungu');
      this.createDragonfly('ungu');
      onSpecialSpawn?.('Langit mulai jingga! Capung Ungu yang gesit mulai bermunculan!', false);
    }

    if (!this.rainbowSpawned && (combo >= 3 || dayProgress >= 0.62)) {
      this.rainbowSpawned = true;
      this.createDragonfly('pelangi');
      onSpecialSpawn?.('✨ CAPUNG PELANGI legendaris muncul di Kolam Teratai!', true);
    }

    for (const d of this.dragonflies) {
      if (d.state === 'respawn') {
        d.timer -= dt;
        if (d.timer <= 0) {
          d.homePos.copy(this.pickHabitatSpot(d.species.id));
          d.targetPos.copy(d.homePos);
          d.position.copy(d.homePos);
          d.alertLevel = 0;
          const nextState: 'perched' | 'cruising' =
            d.species.id === 'merah' || d.species.id === 'hijau' ? 'perched' : 'cruising';
          d.state = nextState;
          d.prevState = nextState;
          d.timer = 2.0 + Math.random() * 2.5;
        }
        continue;
      }

      const flutterRate =
        d.state === 'alert' ? 28 : d.state === 'perched' ? 5 : 42;
      d.wingPhase += dt * flutterRate;

      const distPlayer = Math.hypot(d.position.x - playerPos.x, d.position.z - playerPos.z);
      const effectiveRadius = d.species.awarenessRadius * playerNoise;

      if (d.state !== 'fleeing') {
        if (playerNoise > 0.01 && distPlayer < effectiveRadius) {
          const urgency = (1 - distPlayer / effectiveRadius) * (playerNoise > 0.9 ? 2.4 : 0.92);
          d.alertLevel = Math.min(1, d.alertLevel + dt * urgency);
          if (d.alertLevel >= 1) {
            d.state = 'fleeing';
            d.timer = 2.4;
            const awayX = d.position.x - playerPos.x;
            const awayZ = d.position.z - playerPos.z;
            const len = Math.hypot(awayX, awayZ) || 1;
            d.velocity.set((awayX / len) * d.species.fleeSpeed, 1.5, (awayZ / len) * d.species.fleeSpeed);
            onStartle?.();
          } else if (d.alertLevel >= 0.35 && d.state !== 'alert') {
            d.prevState = d.state === 'perched' ? 'perched' : 'cruising';
            d.state = 'alert';
          }
        } else {
          d.alertLevel = Math.max(0, d.alertLevel - dt * 0.72);
          if (d.state === 'alert' && d.alertLevel < 0.25) {
            d.state = d.prevState;
          }
        }
      }

      if (d.state === 'perched' || d.state === 'alert') {
        const shiver = d.state === 'alert' ? 0.045 : 0.025;
        d.position.y = d.homePos.y + Math.sin(elapsedTime * (d.state === 'alert' ? 8 : 3) + d.zigPhase) * shiver;
        if (d.state === 'perched') {
          d.timer -= dt;
          if (d.timer <= 0) {
            d.state = 'cruising';
            d.prevState = 'cruising';
            d.targetPos.copy(this.pickHabitatSpot(d.species.id));
            d.timer = 3.0 + Math.random() * 3.0;
          }
        }
      } else if (d.state === 'cruising') {
        d.timer -= dt;
        d.zigPhase += dt * (d.species.id === 'kuning' ? 6.5 : 2.6);

        if (d.species.id === 'biru' || d.species.id === 'pelangi') {
          const z = habitatAnchors.zones.jembatan_empang;
          const orbitSpeed = d.species.id === 'pelangi' ? 0.92 : 0.68;
          const a = elapsedTime * orbitSpeed + d.zigPhase * 0.1;
          const r = z.radius * 0.72 + Math.sin(elapsedTime * 1.4 + d.zigPhase) * 1.35;
          d.targetPos.set(
            z.centerXZ[0] + Math.cos(a) * r,
            (windActive ? 0.56 : 0.74) + Math.sin(elapsedTime * 2.5 + d.zigPhase) * 0.22,
            z.centerXZ[1] + Math.sin(a) * r,
          );
          if (d.position.y < 0.62 && Math.random() < dt * 1.2) {
            onSkimPond?.(d.position.x, d.position.z);
          }
        } else if (d.timer <= 0) {
          if (d.species.id === 'merah' || d.species.id === 'hijau') {
            d.homePos.copy(this.pickHabitatSpot(d.species.id));
            d.targetPos.copy(d.homePos);
            d.state = 'perched';
            d.prevState = 'perched';
            d.timer = 2.8 + Math.random() * 3.0;
          } else {
            d.targetPos.copy(this.pickHabitatSpot(d.species.id));
            d.timer = 2.2 + Math.random() * 2.0;
          }
        }

        // During Hembusan Angin Sore, ALL dragonflies hover lower & slower for easy combos!
        if (windActive && d.targetPos.y > 0.92) {
          d.targetPos.y = THREE.MathUtils.lerp(d.targetPos.y, 0.85, dt * 3);
        }

        this.tmpDir.subVectors(d.targetPos, d.position);
        const dist = this.tmpDir.length();
        if (dist > 0.08) {
          this.tmpDir.normalize();
          const baseSpd = d.species.id === 'kuning' ? 3.5 : d.species.id === 'ungu' ? 3.8 : 2.3;
          const speed = windActive ? baseSpd * 0.65 : baseSpd;
          d.position.addScaledVector(this.tmpDir, Math.min(dist, speed * dt));
          d.yaw = Math.atan2(this.tmpDir.x, this.tmpDir.z);
        }
        if (d.species.id === 'kuning') {
          d.position.x += Math.sin(d.zigPhase) * dt * 1.05;
        }
      } else if (d.state === 'fleeing') {
        d.timer -= dt;
        d.position.addScaledVector(d.velocity, dt);
        d.velocity.multiplyScalar(0.985);
        d.yaw = Math.atan2(d.velocity.x, d.velocity.z);
        const wb = this.env.walkBounds;
        const outOfBounds =
          d.position.x < wb.minX - 5 ||
          d.position.x > wb.maxX + 5 ||
          d.position.z < wb.minZ - 5 ||
          d.position.z > wb.maxZ + 5;
        if (d.timer <= 0 || outOfBounds) {
          d.state = 'respawn';
          d.timer = 2.8;
        }
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      p.velocity.y -= 5.8 * dt;
      p.position.addScaledVector(p.velocity, dt);
    }

    this.syncVisuals(elapsedTime, playerPos);
  }

  private syncVisuals(elapsedTime: number, playerPos: THREE.Vector3): void {
    for (let i = 0; i < MAX_BUGS; i++) {
      const d = this.dragonflies[i];
      if (!d || d.state === 'respawn') {
        this.ringInst.setMatrixAt(i, this.zeroMatrix);
        if (d?.modelGroup) d.modelGroup.visible = false;
        continue;
      }

      if (d.modelGroup) {
        d.modelGroup.visible = true;
        d.modelGroup.position.copy(d.position);
        const pitchAlert = d.alertLevel > 0.35 && d.state !== 'fleeing' ? -0.25 : 0;
        d.modelGroup.rotation.set(pitchAlert, d.yaw, Math.sin(elapsedTime * 2.5 + d.zigPhase) * 0.08);

        const flapFore = Math.sin(d.wingPhase) * 0.56;
        const flapHind = Math.sin(d.wingPhase + 1.1) * 0.56;
        for (const w of d.wings) {
          const isLeft = w.name.endsWith('L');
          const isFore = w.name.startsWith('Fore');
          const ang = isFore ? flapFore : flapHind;
          w.rotation.z = isLeft ? -ang : ang;
        }

        if (d.species.id === 'pelangi' && d.bodyMat) {
          const hue = (elapsedTime * 0.25 + i * 0.1) % 1;
          d.bodyMat.color.setHSL(hue, 0.92, 0.55);
          d.bodyMat.emissive.setHSL((hue + 0.15) % 1, 1.0, 0.5);
        }

        if (d.glintSprite) {
          const pulse = 0.72 + Math.sin(elapsedTime * 11 + i) * 0.28;
          d.glintSprite.scale.setScalar((d.species.id === 'pelangi' ? 0.42 : 0.24) * pulse);
        }

        if (d.alertSprite) {
          d.alertSprite.visible = d.alertLevel > 0.38 && d.state !== 'fleeing';
        }
      }

      const dist = Math.hypot(d.position.x - playerPos.x, d.position.z - playerPos.z);
      if (dist < 8.5) {
        const gy = Math.max(0.05, getTerrainHeight(d.position.x, d.position.z) + 0.06);
        this.dummy.position.set(d.position.x, gy, d.position.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(0.45 + d.alertLevel * 0.45, 1, 0.45 + d.alertLevel * 0.45);
        this.dummy.updateMatrix();
        this.ringInst.setMatrixAt(i, this.dummy.matrix);
        this.tmpColor.setHex(d.alertLevel > 0.6 ? 0xf97316 : d.alertLevel > 0.35 ? 0xfacc15 : 0x2dd4bf);
        this.ringInst.setColorAt(i, this.tmpColor);
      } else {
        this.ringInst.setMatrixAt(i, this.zeroMatrix);
      }
    }
    this.ringInst.instanceMatrix.needsUpdate = true;
    if (this.ringInst.instanceColor) this.ringInst.instanceColor.needsUpdate = true;

    for (let i = 0; i < MAX_SPARKS; i++) {
      const p = this.particles[i];
      if (!p) {
        this.sparkInst.setMatrixAt(i, this.zeroMatrix);
        continue;
      }
      const s = 1 - p.life / p.maxLife;
      this.dummy.position.copy(p.position);
      this.dummy.rotation.set(elapsedTime * 5 + i, elapsedTime * 3, 0);
      this.dummy.scale.setScalar(s * 1.1);
      this.dummy.updateMatrix();
      this.sparkInst.setMatrixAt(i, this.dummy.matrix);
      this.sparkInst.setColorAt(i, p.color);
    }
    this.sparkInst.instanceMatrix.needsUpdate = true;
    if (this.sparkInst.instanceColor) this.sparkInst.instanceColor.needsUpdate = true;
  }
}
