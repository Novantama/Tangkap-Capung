import * as THREE from 'three';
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
  alertLevel: number; // 0..1
  zigPhase: number;
}

interface SparkleParticle {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  color: THREE.Color;
  life: number;
  maxLife: number;
}

const MAX_BUGS = 16;
const MAX_SPARKS = 64;

/**
 * Renders all dragonflies (bodies, tails, wings, awareness rings, and catch sparkles)
 * in just 5 InstancedMesh draw calls total to stay strictly inside the <60 draw-call GDD budget.
 */
export class DragonflyManager {
  public readonly group = new THREE.Group();
  private dragonflies: DragonflyInstance[] = [];
  private particles: SparkleParticle[] = [];
  private env: Environment;

  private readonly thoraxInst: THREE.InstancedMesh;
  private readonly tailInst: THREE.InstancedMesh;
  private readonly wingInst: THREE.InstancedMesh;
  private readonly ringInst: THREE.InstancedMesh;
  private readonly sparkInst: THREE.InstancedMesh;

  private readonly dummy = new THREE.Object3D();
  private readonly wingDummy = new THREE.Object3D();
  private readonly tmpColor = new THREE.Color();
  private readonly tmpDir = new THREE.Vector3();
  private readonly zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);

  private unguSpawned = false;
  private rainbowSpawned = false;

  constructor(env: Environment) {
    this.env = env;

    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.22,
      metalness: 0.35,
      clearcoat: 1.0,
      iridescence: 0.85,
      iridescenceIOR: 1.6,
    });

    const thoraxGeo = new THREE.SphereGeometry(0.1, 8, 6);
    thoraxGeo.scale(1.0, 0.88, 1.45);
    this.thoraxInst = new THREE.InstancedMesh(thoraxGeo, bodyMat, MAX_BUGS);
    this.thoraxInst.frustumCulled = false;

    const tailGeo = new THREE.CylinderGeometry(0.025, 0.045, 0.5, 6);
    tailGeo.rotateX(Math.PI / 2);
    tailGeo.translate(0, 0, -0.32);
    this.tailInst = new THREE.InstancedMesh(tailGeo, bodyMat, MAX_BUGS);
    this.tailInst.frustumCulled = false;

    // Photorealistic Nano Banana macro dragonfly wing texture (hexagonal venation + iridescence!)
    const wingTex = new THREE.TextureLoader().load('./assets/dragonfly-wing.jpg');
    wingTex.colorSpace = THREE.SRGBColorSpace;
    wingTex.anisotropy = 4;

    const wingGeo = new THREE.PlaneGeometry(0.54, 0.25);
    wingGeo.rotateX(-Math.PI / 2);
    const wingMat = new THREE.MeshPhysicalMaterial({
      map: wingTex,
      alphaMap: wingTex,
      color: 0xffffff,
      transparent: true,
      alphaTest: 0.07,
      opacity: 0.92,
      roughness: 0.12,
      depthWrite: false,
      side: THREE.DoubleSide,
      iridescence: 1.0,
      iridescenceIOR: 1.5,
    });
    this.wingInst = new THREE.InstancedMesh(wingGeo, wingMat, MAX_BUGS * 4);
    this.wingInst.frustumCulled = false;

    const ringGeo = new THREE.RingGeometry(0.95, 1.0, 28);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
    });
    this.ringInst = new THREE.InstancedMesh(ringGeo, ringMat, MAX_BUGS);
    this.ringInst.frustumCulled = false;

    const sparkGeo = new THREE.OctahedronGeometry(0.085, 0);
    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.sparkInst = new THREE.InstancedMesh(sparkGeo, sparkMat, MAX_SPARKS);
    this.sparkInst.frustumCulled = false;

    this.group.add(
      this.thoraxInst,
      this.tailInst,
      this.wingInst,
      this.ringInst,
      this.sparkInst,
    );

    this.spawnInitialPopulation();
    this.syncInstances(0, new THREE.Vector3(0, 0, 5.5));
  }

  private spawnInitialPopulation(): void {
    for (let i = 0; i < 3; i++) this.createDragonfly('merah');
    for (let i = 0; i < 3; i++) this.createDragonfly('biru');
    for (let i = 0; i < 2; i++) this.createDragonfly('hijau');
    for (let i = 0; i < 2; i++) this.createDragonfly('kuning');
  }

  public reset(): void {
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

    this.dragonflies.push({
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
    });
  }

  private pickHabitatSpot(id: SpeciesId): THREE.Vector3 {
    if (id === 'merah' && this.env.flowerPerches.length > 0) {
      const p = this.env.flowerPerches[Math.floor(Math.random() * this.env.flowerPerches.length)];
      return new THREE.Vector3(p.x, p.y + 0.14, p.z);
    }
    if ((id === 'biru' || id === 'pelangi') && this.env.lotusPerches.length > 0) {
      const a = Math.random() * Math.PI * 2;
      const r = POND_RADIUS - 0.55 + Math.random() * 0.9;
      return new THREE.Vector3(
        POND_CENTER.x + Math.cos(a) * r,
        id === 'pelangi' ? 1.15 : 0.85,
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
    return new THREE.Vector3(Math.cos(a) * r, 1.15 + Math.random() * 0.45, Math.sin(a) * r);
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
    const count = isRainbow ? 20 : 12;
    const rainbowPalette = [0xec4899, 0xf59e0b, 0x2dd4bf, 0x818cf8, 0xfef08a];
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= MAX_SPARKS) this.particles.shift();
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const spd = 2.0 + Math.random() * 3.5;
      this.particles.push({
        position: pos.clone(),
        velocity: new THREE.Vector3(
          Math.cos(angle) * spd,
          1.8 + Math.random() * 2.8,
          Math.sin(angle) * spd,
        ),
        color: new THREE.Color(isRainbow ? rainbowPalette[i % rainbowPalette.length] : colorHex),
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

    this.spawnBurst(
      closest.position,
      closest.species.bodyColor,
      closest.species.id === 'pelangi',
    );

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

      const flutterRate = d.state === 'perched' ? 6 : 44;
      d.wingPhase += dt * flutterRate;

      const distPlayer = Math.hypot(
        d.position.x - playerPos.x,
        d.position.z - playerPos.z,
      );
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
              1.6,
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
          const orbitSpeed = d.species.id === 'pelangi' ? 0.62 : 0.48;
          const a = elapsedTime * orbitSpeed + d.zigPhase * 0.2;
          const r = POND_RADIUS - 0.35 + Math.sin(elapsedTime * 1.3 + d.zigPhase) * 0.7;
          d.targetPos.set(
            POND_CENTER.x + Math.cos(a) * r,
            (d.species.id === 'pelangi' ? 1.15 : 0.9) + Math.sin(elapsedTime * 2.4) * 0.16,
            POND_CENTER.z + Math.sin(a) * r,
          );
        } else if (d.species.id === 'kuning') {
          if (d.position.distanceTo(d.targetPos) < 1.2 || d.timer <= 0) {
            d.targetPos.copy(this.pickHabitatSpot('kuning'));
            d.timer = 2.2 + Math.random() * 1.5;
          }
        } else if (d.position.distanceTo(d.targetPos) < 0.75 || d.timer <= 0) {
          if (d.species.id === 'merah' || d.species.id === 'hijau') {
            d.homePos.copy(d.targetPos);
            d.state = 'perched';
            d.timer = 4.0 + Math.random() * 3.5;
          } else {
            d.targetPos.copy(this.pickHabitatSpot(d.species.id));
            d.timer = 2.6 + Math.random() * 2.2;
          }
        }

        this.tmpDir.subVectors(d.targetPos, d.position);
        const dist = this.tmpDir.length();
        if (dist > 0.05) {
          this.tmpDir.divideScalar(dist);
          const cruiseSpeed =
            d.species.id === 'kuning'
              ? 4.2
              : d.species.id === 'ungu'
                ? 3.8
                : d.species.id === 'pelangi'
                  ? 3.1
                  : 2.3;
          if (d.species.id === 'kuning') {
            const perpX = -this.tmpDir.z;
            const perpZ = this.tmpDir.x;
            const zig = Math.sin(d.zigPhase) * 1.7;
            d.position.x += (this.tmpDir.x * cruiseSpeed + perpX * zig) * dt;
            d.position.z += (this.tmpDir.z * cruiseSpeed + perpZ * zig) * dt;
          } else {
            d.position.x += this.tmpDir.x * cruiseSpeed * dt;
            d.position.z += this.tmpDir.z * cruiseSpeed * dt;
          }
          d.position.y = THREE.MathUtils.lerp(d.position.y, d.targetPos.y, dt * 3.5);
          d.yaw = Math.atan2(this.tmpDir.x, this.tmpDir.z);
        }
      } else if (d.state === 'fleeing') {
        d.timer -= dt;
        d.position.addScaledVector(d.velocity, dt);
        d.velocity.y = THREE.MathUtils.lerp(d.velocity.y, 0.2, dt * 2.5);
        d.yaw = Math.atan2(d.velocity.x, d.velocity.z);

        const r = Math.hypot(d.position.x, d.position.z);
        if (r > WORLD_RADIUS - 1.5) {
          d.velocity.x *= -0.7;
          d.velocity.z *= -0.7;
        }
        if (d.timer <= 0) {
          d.state = 'patrol';
          d.alertLevel = 0;
          d.targetPos.copy(this.pickHabitatSpot(d.species.id));
          d.timer = 2.8;
        }
      }
    }

    // Update catch sparkle particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      p.velocity.y -= 6.5 * dt;
      p.position.addScaledVector(p.velocity, dt);
    }

    this.syncInstances(elapsedTime, playerPos);
  }

  private syncInstances(elapsedTime: number, playerPos: THREE.Vector3): void {
    const count = this.dragonflies.length;
    this.thoraxInst.count = count;
    this.tailInst.count = count;
    this.wingInst.count = count * 4;
    this.ringInst.count = count;

    for (let i = 0; i < count; i++) {
      const d = this.dragonflies[i];
      if (d.state === 'respawn') {
        this.thoraxInst.setMatrixAt(i, this.zeroMatrix);
        this.tailInst.setMatrixAt(i, this.zeroMatrix);
        this.ringInst.setMatrixAt(i, this.zeroMatrix);
        for (let w = 0; w < 4; w++) {
          this.wingInst.setMatrixAt(i * 4 + w, this.zeroMatrix);
        }
        continue;
      }

      // Body & tail transform
      this.dummy.position.copy(d.position);
      this.dummy.rotation.set(0, d.yaw, 0);
      this.dummy.scale.setScalar(d.species.id === 'pelangi' ? 1.25 : 1.0);
      this.dummy.updateMatrix();
      this.thoraxInst.setMatrixAt(i, this.dummy.matrix);
      this.tailInst.setMatrixAt(i, this.dummy.matrix);

      // Species color (rainbow shifts HSL continuously with HDR boost for selective bloom!)
      if (d.species.id === 'pelangi') {
        this.tmpColor.setHSL((elapsedTime * 0.32) % 1, 0.92, 0.62).multiplyScalar(1.65);
      } else {
        this.tmpColor.setHex(d.species.bodyColor);
      }
      this.thoraxInst.setColorAt(i, this.tmpColor);
      this.tailInst.setColorAt(i, this.tmpColor);

      // 4 Wings in local bug space transformed by body matrix (root attached cleanly to thorax!)
      const flap = Math.sin(d.wingPhase) * (d.state === 'perched' ? 0.08 : 0.48);
      const wingSpecs: [number, number, number, number][] = [
        [-0.27, 0.05, flap, -1],
        [0.27, 0.05, -flap, 1],
        [-0.25, -0.07, -flap * 0.85, -1],
        [0.25, -0.07, flap * 0.85, 1],
      ];

      this.tmpColor.setHex(d.species.wingColor);
      if (d.species.id === 'pelangi') {
        this.tmpColor.setHSL((elapsedTime * 0.45 + 0.3) % 1, 0.9, 0.78).multiplyScalar(1.85);
      }

      for (let w = 0; w < 4; w++) {
        const [wx, wz, rotZ, dirX] = wingSpecs[w];
        this.wingDummy.position.set(wx, 0.04, wz);
        this.wingDummy.rotation.set(0, 0, rotZ);
        this.wingDummy.scale.set(dirX, 1, 1);
        this.wingDummy.updateMatrix();
        this.wingDummy.matrix.premultiply(this.dummy.matrix);
        this.wingInst.setMatrixAt(i * 4 + w, this.wingDummy.matrix);
        this.wingInst.setColorAt(i * 4 + w, this.tmpColor);
      }

      // Ground awareness ring (visible only when player is near & bug isn't fleeing)
      const distPlayer = Math.hypot(
        d.position.x - playerPos.x,
        d.position.z - playerPos.z,
      );
      if (d.state !== 'fleeing' && distPlayer < d.species.awarenessRadius * 1.65) {
        const ringY = Math.max(0.05, getTerrainHeight(d.position.x, d.position.z) + 0.06);
        this.dummy.position.set(d.position.x, ringY, d.position.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.setScalar(d.species.awarenessRadius);
        this.dummy.updateMatrix();
        this.ringInst.setMatrixAt(i, this.dummy.matrix);

        if (d.alertLevel > 0.6) {
          this.tmpColor.setHex(0xef4444);
        } else if (d.alertLevel > 0.25) {
          this.tmpColor.setHex(0xf59e0b);
        } else {
          this.tmpColor.setHex(0x5eead4);
        }
        this.ringInst.setColorAt(i, this.tmpColor);
      } else {
        this.ringInst.setMatrixAt(i, this.zeroMatrix);
      }
    }

    this.thoraxInst.instanceMatrix.needsUpdate = true;
    this.tailInst.instanceMatrix.needsUpdate = true;
    this.wingInst.instanceMatrix.needsUpdate = true;
    this.ringInst.instanceMatrix.needsUpdate = true;
    if (this.thoraxInst.instanceColor) this.thoraxInst.instanceColor.needsUpdate = true;
    if (this.tailInst.instanceColor) this.tailInst.instanceColor.needsUpdate = true;
    if (this.wingInst.instanceColor) this.wingInst.instanceColor.needsUpdate = true;
    if (this.ringInst.instanceColor) this.ringInst.instanceColor.needsUpdate = true;

    // Sparkles
    this.sparkInst.count = this.particles.length;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      const fade = 1 - p.life / p.maxLife;
      this.dummy.position.copy(p.position);
      this.dummy.rotation.set(p.life * 8, p.life * 6, 0);
      this.dummy.scale.setScalar(Math.max(0.01, fade * 1.2));
      this.dummy.updateMatrix();
      this.sparkInst.setMatrixAt(i, this.dummy.matrix);
      this.sparkInst.setColorAt(i, p.color);
    }
    this.sparkInst.instanceMatrix.needsUpdate = true;
    if (this.sparkInst.instanceColor) this.sparkInst.instanceColor.needsUpdate = true;
  }
}
