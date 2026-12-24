import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { getTerrainHeight, type Environment } from './Environment';
import {
  POND_CENTER,
  POND_RADIUS,
  SPECIES_MAP,
  WORLD_RADIUS,
  type SpeciesDefinition,
  type SpeciesId,
} from './types';

type BugState = 'perched' | 'patrol' | 'fleeing' | 'respawn';

interface DragonflyInstance {
  species: SpeciesDefinition;
  position: THREE.Vector3;
  yaw: number;
  state: BugState;
  homePos: THREE.Vector3;
  targetPos: THREE.Vector3;
  velocity: THREE.Vector3;
  timer: number;
  wingPhase: number;
  alertLevel: number;
  zigPhase: number;
  // Articulated 3D GLB instance group (if loaded)
  modelGroup: THREE.Group | null;
  wings: THREE.Object3D[];
  bodyMat: THREE.MeshPhysicalMaterial | null;
  wingMat: THREE.MeshPhysicalMaterial | null;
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

/**
 * Ultra-Detailed Odonata Dragonfly Manager:
 *  - Renders each dragonfly with the real Blender 5.3 multi-part `dragonfly.glb`:
 *    sculpted 10-segment body + faceted compound eyes + 6 spiny legs + 4 corrugated flapping wings!
 *  - Species-specific physical metallic iridescence & HDR rainbow shimmer (selective bloom!)
 *  - Stealth awareness rings on ground + sparkling catch burst VFX
 */
export class DragonflyManager {
  public readonly group = new THREE.Group();
  private dragonflies: DragonflyInstance[] = [];
  private particles: SparkleParticle[] = [];
  private env: Environment;

  private glbTemplate: THREE.Object3D | null = null;
  private readonly modelRoot = new THREE.Group();
  private readonly fallbackRoot = new THREE.Group();

  private readonly ringInst: THREE.InstancedMesh;
  private readonly sparkInst: THREE.InstancedMesh;

  private readonly dummy = new THREE.Object3D();
  private readonly tmpColor = new THREE.Color();
  private readonly tmpDir = new THREE.Vector3();
  private readonly zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);

  private unguSpawned = false;
  private rainbowSpawned = false;

  constructor(env: Environment) {
    this.env = env;

    const ringGeo = new THREE.RingGeometry(0.92, 1.0, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.44,
      side: THREE.DoubleSide,
    });
    this.ringInst = new THREE.InstancedMesh(ringGeo, ringMat, MAX_BUGS);
    this.ringInst.frustumCulled = false;

    const sparkGeo = new THREE.OctahedronGeometry(0.075, 0);
    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    this.sparkInst = new THREE.InstancedMesh(sparkGeo, sparkMat, MAX_SPARKS);
    this.sparkInst.frustumCulled = false;

    this.group.add(this.modelRoot, this.fallbackRoot, this.ringInst, this.sparkInst);
    this.spawnInitialPopulation();
  }

  public attachDragonflyGLB(gltf: GLTF): void {
    this.glbTemplate = gltf.scene;
    for (const d of this.dragonflies) {
      if (!d.modelGroup) {
        this.mountGlbOnDragonfly(d);
      }
    }
  }

  private mountGlbOnDragonfly(d: DragonflyInstance): void {
    if (!this.glbTemplate) return;
    const g = this.glbTemplate.clone(true);
    g.scale.setScalar(1.38);

    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: d.species.bodyColor,
      emissive: d.species.iridescent ? d.species.accentColor : 0x000000,
      emissiveIntensity: d.species.id === 'pelangi' ? 1.15 : d.species.iridescent ? 0.35 : 0.0,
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
      opacity: 0.86,
      roughness: 0.1,
      metalness: 0.15,
      side: THREE.DoubleSide,
      depthWrite: false,
      iridescence: 1.0,
      iridescenceIOR: 1.5,
      emissive: d.species.id === 'pelangi' ? d.species.accentColor : 0x000000,
      emissiveIntensity: d.species.id === 'pelangi' ? 0.65 : 0.0,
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
          // Copy original RGBA venation map from Blender-exported wing material!
          const orig = mesh.material as THREE.MeshStandardMaterial;
          if (orig.map) {
            wingMat.map = orig.map;
            wingMat.alphaMap = null;
          }
          mesh.material = wingMat;
        }
      }
    });

    d.modelGroup = g as THREE.Group;
    d.wings = wings;
    d.bodyMat = bodyMat;
    d.wingMat = wingMat;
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
      if (d.modelGroup) this.modelRoot.remove(d.modelGroup);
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

    const inst: DragonflyInstance = {
      species,
      position: homePos.clone(),
      yaw: Math.random() * Math.PI * 2,
      state: speciesId === 'merah' || speciesId === 'hijau' ? 'perched' : 'patrol',
      homePos: homePos.clone(),
      targetPos: homePos.clone(),
      velocity: new THREE.Vector3(),
      timer: 1.5 + Math.random() * 3.5,
      wingPhase: Math.random() * Math.PI * 2,
      alertLevel: 0,
      zigPhase: Math.random() * Math.PI * 2,
      modelGroup: null,
      wings: [],
      bodyMat: null,
      wingMat: null,
    };

    if (this.glbTemplate) this.mountGlbOnDragonfly(inst);
    this.dragonflies.push(inst);
  }

  private pickHabitatSpot(id: SpeciesId): THREE.Vector3 {
    if (id === 'merah' && this.env.flowerPerches.length > 0) {
      const p = this.env.flowerPerches[Math.floor(Math.random() * this.env.flowerPerches.length)];
      return new THREE.Vector3(p.x, p.y + 0.16, p.z);
    }
    if ((id === 'biru' || id === 'pelangi') && this.env.lotusPerches.length > 0) {
      const a = Math.random() * Math.PI * 2;
      const r = POND_RADIUS - 0.65 + Math.random() * 0.9;
      return new THREE.Vector3(
        POND_CENTER.x + Math.cos(a) * r,
        id === 'pelangi' ? 1.18 : 0.86,
        POND_CENTER.z + Math.sin(a) * r,
      );
    }
    if (id === 'hijau' && this.env.reedCenters.length > 0) {
      const rc = this.env.reedCenters[Math.floor(Math.random() * this.env.reedCenters.length)];
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * 2.5;
      return new THREE.Vector3(rc.x + Math.cos(a) * r, 1.05, rc.y + Math.sin(a) * r);
    }
    const a = Math.random() * Math.PI * 2;
    const r = 4.5 + Math.random() * (WORLD_RADIUS - 8);
    return new THREE.Vector3(Math.cos(a) * r, 1.2 + Math.random() * 0.45, Math.sin(a) * r);
  }

  public getActiveCount(): number {
    return this.dragonflies.filter((d) => d.state !== 'respawn').length;
  }

  public getClosestDragonflyInfo(
    playerPos: THREE.Vector3,
    cameraYaw: number,
  ): { distance: number; pan: number; position: THREE.Vector3 | null } {
    let minDist = Infinity;
    let pan = 0;
    let position: THREE.Vector3 | null = null;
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
        if (dist > 0.01) {
          pan = THREE.MathUtils.clamp((dx * rightX + dz * rightZ) / dist, -1, 1);
        }
      }
    }
    return { distance: minDist, pan, position };
  }

  public spawnBurst(pos: THREE.Vector3, colorHex: number, isRainbow: boolean): void {
    const count = isRainbow ? 26 : 14;
    const rainbowPalette = [0xec4899, 0xf59e0b, 0x2dd4bf, 0x818cf8, 0xfef08a];
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= MAX_SPARKS) this.particles.shift();
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const spd = 2.1 + Math.random() * 3.6;
      this.particles.push({
        position: pos.clone(),
        velocity: new THREE.Vector3(
          Math.cos(angle) * spd,
          1.8 + Math.random() * 2.8,
          Math.sin(angle) * spd,
        ),
        color: new THREE.Color(isRainbow ? rainbowPalette[i % rainbowPalette.length] : colorHex).multiplyScalar(1.6),
        life: 0,
        maxLife: 0.55 + Math.random() * 0.35,
      });
    }
  }

  public tryCatchAt(tipPos: THREE.Vector3, catchRadius: number): SpeciesDefinition | null {
    if (catchRadius <= 0) return null;

    let closest: DragonflyInstance | null = null;
    let closestDist = catchRadius;

    for (const d of this.dragonflies) {
      if (d.state === 'respawn') continue;
      const dx = d.position.x - tipPos.x;
      const dz = d.position.z - tipPos.z;
      const dy = (d.position.y - tipPos.y) * 0.65;
      const dist = Math.hypot(dx, dy, dz);
      if (dist < closestDist) {
        closestDist = dist;
        closest = d;
      }
    }

    if (!closest) return null;

    this.spawnBurst(closest.position, closest.species.bodyColor, closest.species.id === 'pelangi');
    closest.state = 'respawn';
    closest.timer = closest.species.id === 'pelangi' ? 18 : 5 + Math.random() * 4;
    return closest.species;
  }

  public update(
    dt: number,
    elapsedTime: number,
    playerPos: THREE.Vector3,
    playerNoise: number,
    dayProgress: number,
    combo: number,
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
      onSpecialSpawn?.('✨ CAPUNG PELANGI muncul berkilau di dekat Kolam Teratai!', true);
    }

    for (const d of this.dragonflies) {
      if (d.state === 'respawn') {
        d.timer -= dt;
        if (d.timer <= 0) {
          d.homePos.copy(this.pickHabitatSpot(d.species.id));
          d.targetPos.copy(d.homePos);
          d.position.copy(d.homePos);
          d.alertLevel = 0;
          d.state = d.species.id === 'merah' || d.species.id === 'hijau' ? 'perched' : 'patrol';
          d.timer = 2.0 + Math.random() * 2.5;
        }
        continue;
      }

      const flutterRate = d.state === 'perched' ? 6 : 42;
      d.wingPhase += dt * flutterRate;

      const distPlayer = Math.hypot(d.position.x - playerPos.x, d.position.z - playerPos.z);
      const effectiveRadius = d.species.awarenessRadius * playerNoise;

      if (d.state !== 'fleeing') {
        if (distPlayer < effectiveRadius) {
          const urgency = (1 - distPlayer / effectiveRadius) * (playerNoise > 0.9 ? 2.4 : 0.95);
          d.alertLevel = Math.min(1, d.alertLevel + dt * urgency);
          if (d.alertLevel >= 1) {
            d.state = 'fleeing';
            d.timer = 2.4;
            const awayX = d.position.x - playerPos.x;
            const awayZ = d.position.z - playerPos.z;
            const len = Math.hypot(awayX, awayZ) || 1;
            d.velocity.set(
              (awayX / len) * d.species.fleeSpeed,
              1.5,
              (awayZ / len) * d.species.fleeSpeed,
            );
            onStartle?.();
          }
        } else {
          d.alertLevel = Math.max(0, d.alertLevel - dt * 0.65);
        }
      }

      if (d.state === 'perched') {
        d.position.y = d.homePos.y + Math.sin(elapsedTime * 3 + d.zigPhase) * 0.03;
        d.timer -= dt;
        if (d.timer <= 0) {
          d.state = 'patrol';
          d.targetPos.copy(this.pickHabitatSpot(d.species.id));
          d.timer = 3.0 + Math.random() * 3.0;
        }
      } else if (d.state === 'patrol') {
        d.timer -= dt;
        d.zigPhase += dt * (d.species.id === 'kuning' ? 6.5 : 2.6);

        if (d.species.id === 'biru' || d.species.id === 'pelangi') {
          const orbitSpeed = d.species.id === 'pelangi' ? 0.95 : 0.7;
          const a = elapsedTime * orbitSpeed + d.zigPhase * 0.1;
          const r = POND_RADIUS - 0.8 + Math.sin(elapsedTime * 1.4 + d.zigPhase) * 0.9;
          d.targetPos.set(
            POND_CENTER.x + Math.cos(a) * r,
            0.78 + Math.sin(elapsedTime * 2.5 + d.zigPhase) * 0.28,
            POND_CENTER.z + Math.sin(a) * r,
          );
          if (d.position.y < 0.62 && Math.random() < dt * 1.2) {
            onSkimPond?.(d.position.x, d.position.z);
          }
        } else if (d.timer <= 0) {
          if (d.species.id === 'merah' || d.species.id === 'hijau') {
            d.homePos.copy(this.pickHabitatSpot(d.species.id));
            d.targetPos.copy(d.homePos);
            d.state = 'perched';
            d.timer = 2.8 + Math.random() * 3.0;
          } else {
            d.targetPos.copy(this.pickHabitatSpot(d.species.id));
            d.timer = 2.2 + Math.random() * 2.0;
          }
        }

        this.tmpDir.subVectors(d.targetPos, d.position);
        const dist = this.tmpDir.length();
        if (dist > 0.1) {
          this.tmpDir.normalize();
          const speed = d.species.id === 'kuning' ? 3.8 : d.species.id === 'ungu' ? 4.1 : 2.5;
          d.position.addScaledVector(this.tmpDir, Math.min(dist, speed * dt));
          d.yaw = Math.atan2(this.tmpDir.x, this.tmpDir.z);
        }
        if (d.species.id === 'kuning') {
          d.position.x += Math.sin(d.zigPhase) * dt * 1.2;
        }
      } else if (d.state === 'fleeing') {
        d.timer -= dt;
        d.position.addScaledVector(d.velocity, dt);
        d.velocity.multiplyScalar(0.985);
        d.yaw = Math.atan2(d.velocity.x, d.velocity.z);
        if (d.timer <= 0 || Math.hypot(d.position.x, d.position.z) > WORLD_RADIUS + 4) {
          d.state = 'respawn';
          d.timer = 2.8;
        }
      }
    }

    // Update burst sparkles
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
        d.modelGroup.rotation.set(0, d.yaw, Math.sin(elapsedTime * 2.5 + d.zigPhase) * 0.08);

        // Animate 4 independent corrugated wings at 42 Hz with realistic counter-phase flap!
        const flapFore = Math.sin(d.wingPhase) * 0.56;
        const flapHind = Math.sin(d.wingPhase + 1.1) * 0.56;
        for (const w of d.wings) {
          const isLeft = w.name.endsWith('L');
          const isFore = w.name.startsWith('Fore');
          const ang = isFore ? flapFore : flapHind;
          w.rotation.z = isLeft ? -ang : ang;
        }

        // Dynamic rainbow iridescence hue shift on Capung Pelangi
        if (d.species.id === 'pelangi' && d.bodyMat) {
          const hue = (elapsedTime * 0.25 + i * 0.1) % 1;
          d.bodyMat.color.setHSL(hue, 0.92, 0.55);
          d.bodyMat.emissive.setHSL((hue + 0.15) % 1, 1.0, 0.5);
        }
      }

      // Ground awareness ring shown subtly when player is nearby
      const dist = Math.hypot(d.position.x - playerPos.x, d.position.z - playerPos.z);
      if (dist < 9.5) {
        const gy = Math.max(0.05, getTerrainHeight(d.position.x, d.position.z) + 0.06);
        this.dummy.position.set(d.position.x, gy, d.position.z);
        this.dummy.rotation.set(0, 0, 0);
        const r = 0.55 + d.alertLevel * 0.65;
        this.dummy.scale.set(r, 1, r);
        this.dummy.updateMatrix();
        this.ringInst.setMatrixAt(i, this.dummy.matrix);
        this.tmpColor.setHex(d.alertLevel > 0.6 ? 0xf97316 : d.alertLevel > 0.25 ? 0xfacc15 : 0x2dd4bf);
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
      this.dummy.scale.setScalar(s * 1.15);
      this.dummy.updateMatrix();
      this.sparkInst.setMatrixAt(i, this.dummy.matrix);
      this.sparkInst.setColorAt(i, p.color);
    }
    this.sparkInst.instanceMatrix.needsUpdate = true;
    if (this.sparkInst.instanceColor) this.sparkInst.instanceColor.needsUpdate = true;
  }
}
