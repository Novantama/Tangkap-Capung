import * as THREE from 'three';
import {
  POND_CENTER,
  POND_RADIUS,
  SPECIES_MAP,
  WORLD_RADIUS,
  type SpeciesDefinition,
  type SpeciesId,
} from './types';
import type { Environment } from './Environment';

type BugState = 'perched' | 'patrol' | 'fleeing' | 'respawn';

interface DragonflyInstance {
  species: SpeciesDefinition;
  group: THREE.Group;
  wingFL: THREE.Mesh;
  wingFR: THREE.Mesh;
  wingBL: THREE.Mesh;
  wingBR: THREE.Mesh;
  ringMesh: THREE.Mesh;
  bodyMat: THREE.MeshPhysicalMaterial;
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
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  life: number;
  maxLife: number;
}

export class DragonflyManager {
  public readonly group = new THREE.Group();
  private dragonflies: DragonflyInstance[] = [];
  private particles: SparkleParticle[] = [];
  private env: Environment;

  // Shared geometries for low memory footprint
  private readonly thoraxGeo = new THREE.SphereGeometry(0.085, 8, 6);
  private readonly abdomenGeo = new THREE.CylinderGeometry(0.025, 0.042, 0.48, 6);
  private readonly wingGeo = new THREE.PlaneGeometry(0.42, 0.11);
  private readonly ringGeo = new THREE.RingGeometry(0.95, 1.0, 28);
  private readonly sparkGeo = new THREE.OctahedronGeometry(0.08, 0);

  private unguSpawned = false;
  private rainbowSpawned = false;

  constructor(env: Environment) {
    this.env = env;
    this.abdomenGeo.rotateX(Math.PI / 2);
    this.wingGeo.rotateX(-Math.PI / 2);
    this.ringGeo.rotateX(-Math.PI / 2);

    this.spawnInitialPopulation();
  }

  private spawnInitialPopulation(): void {
    // Initial afternoon ecosystem (total ~10-12 active bugs matching GDD frame budget!)
    for (let i = 0; i < 3; i++) this.createDragonfly('merah');
    for (let i = 0; i < 3; i++) this.createDragonfly('biru');
    for (let i = 0; i < 2; i++) this.createDragonfly('hijau');
    for (let i = 0; i < 2; i++) this.createDragonfly('kuning');
  }

  public reset(): void {
    for (const d of this.dragonflies) {
      this.group.remove(d.group);
      this.group.remove(d.ringMesh);
    }
    this.dragonflies = [];
    this.unguSpawned = false;
    this.rainbowSpawned = false;
    this.spawnInitialPopulation();
  }

  private createDragonfly(speciesId: SpeciesId): DragonflyInstance {
    const species = SPECIES_MAP[speciesId];
    const bugGroup = new THREE.Group();

    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: species.bodyColor,
      emissive: species.iridescent ? species.accentColor : species.bodyColor,
      emissiveIntensity: species.iridescent ? 0.45 : 0.14,
      roughness: species.iridescent ? 0.14 : 0.32,
      metalness: species.iridescent ? 0.65 : 0.25,
      clearcoat: 1.0,
      iridescence: species.iridescent ? 1.0 : 0.25,
      iridescenceIOR: 1.6,
    });

    const thorax = new THREE.Mesh(this.thoraxGeo, bodyMat);
    thorax.scale.set(1.0, 0.9, 1.35);
    bugGroup.add(thorax);

    const abdomen = new THREE.Mesh(this.abdomenGeo, bodyMat);
    abdomen.position.z = -0.3;
    bugGroup.add(abdomen);

    // Big glossy compound eyes
    const eyeMat = new THREE.MeshStandardMaterial({
      color: species.accentColor,
      roughness: 0.1,
      metalness: 0.3,
    });
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 6), eyeMat);
    eyeL.position.set(-0.055, 0.02, 0.11);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.055;
    bugGroup.add(eyeL, eyeR);

    // Translucent iridescent wings
    const wingMat = new THREE.MeshPhysicalMaterial({
      color: species.wingColor,
      emissive: species.iridescent ? 0x67e8f9 : 0x000000,
      emissiveIntensity: species.iridescent ? 0.35 : 0,
      transparent: true,
      opacity: species.iridescent ? 0.72 : 0.52,
      roughness: 0.1,
      side: THREE.DoubleSide,
      iridescence: species.iridescent ? 1.0 : 0.4,
    });

    const makeWing = (side: -1 | 1, zOff: number): THREE.Mesh => {
      const m = new THREE.Mesh(this.wingGeo, wingMat);
      m.position.set(side * 0.22, 0.04, zOff);
      return m;
    };

    const wingFL = makeWing(-1, 0.05);
    const wingFR = makeWing(1, 0.05);
    const wingBL = makeWing(-1, -0.06);
    const wingBR = makeWing(1, -0.06);
    bugGroup.add(wingFL, wingFR, wingBL, wingBR);

    // Ground awareness ring (shows stealth proximity feedback cleanly on ground)
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
    });
    const ringMesh = new THREE.Mesh(this.ringGeo, ringMat);
    ringMesh.position.y = 0.06;
    ringMesh.scale.setScalar(species.awarenessRadius);

    const homePos = this.pickHabitatSpot(speciesId);
    bugGroup.position.copy(homePos);

    const inst: DragonflyInstance = {
      species,
      group: bugGroup,
      wingFL,
      wingFR,
      wingBL,
      wingBR,
      ringMesh,
      bodyMat,
      state: speciesId === 'merah' || speciesId === 'hijau' ? 'perched' : 'patrol',
      homePos: homePos.clone(),
      targetPos: homePos.clone(),
      velocity: new THREE.Vector3(),
      timer: 1.5 + Math.random() * 3.5,
      wingPhase: Math.random() * Math.PI * 2,
      alertLevel: 0,
      zigPhase: Math.random() * Math.PI * 2,
    };

    this.group.add(bugGroup);
    this.group.add(ringMesh);
    this.dragonflies.push(inst);
    return inst;
  }

  private pickHabitatSpot(id: SpeciesId): THREE.Vector3 {
    if (id === 'merah' && this.env.flowerPerches.length > 0) {
      const p = this.env.flowerPerches[Math.floor(Math.random() * this.env.flowerPerches.length)];
      return new THREE.Vector3(p.x, p.y + 0.14, p.z);
    }
    if ((id === 'biru' || id === 'pelangi') && this.env.lotusPerches.length > 0) {
      // Hover near pond edge/lotus so player can reach with bamboo stick from shore!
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
    // Kuning / Ungu open yard
    const a = Math.random() * Math.PI * 2;
    const r = 4.5 + Math.random() * (WORLD_RADIUS - 8);
    return new THREE.Vector3(Math.cos(a) * r, 1.15 + Math.random() * 0.45, Math.sin(a) * r);
  }

  public getActiveCount(): number {
    return this.dragonflies.filter((d) => d.state !== 'respawn').length;
  }

  public spawnBurst(pos: THREE.Vector3, colorHex: number, isRainbow: boolean): void {
    const count = isRainbow ? 22 : 12;
    const rainbowPalette = [0xec4899, 0xf59e0b, 0x2dd4bf, 0x818cf8, 0xfef08a];
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: isRainbow ? rainbowPalette[i % rainbowPalette.length] : colorHex,
      });
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.position.copy(pos);
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const spd = 2.0 + Math.random() * 3.5;
      const vel = new THREE.Vector3(
        Math.cos(angle) * spd,
        1.8 + Math.random() * 2.8,
        Math.sin(angle) * spd,
      );
      this.group.add(mesh);
      this.particles.push({ mesh, velocity: vel, life: 0, maxLife: 0.55 + Math.random() * 0.35 });
    }
  }

  public tryCatchAt(tipPos: THREE.Vector3, catchRadius: number): SpeciesDefinition | null {
    if (catchRadius <= 0) return null;

    let closest: DragonflyInstance | null = null;
    let closestDist = catchRadius;

    for (const d of this.dragonflies) {
      if (d.state === 'respawn') continue;
      // Generous vertical tolerance for kid-friendly 3D depth feel
      const dx = d.group.position.x - tipPos.x;
      const dz = d.group.position.z - tipPos.z;
      const dy = (d.group.position.y - tipPos.y) * 0.65;
      const dist = Math.hypot(dx, dy, dz);
      if (dist < closestDist) {
        closestDist = dist;
        closest = d;
      }
    }

    if (!closest) return null;

    this.spawnBurst(
      closest.group.position,
      closest.species.bodyColor,
      closest.species.id === 'pelangi',
    );

    // Respawn later at another habitat spot
    closest.state = 'respawn';
    closest.group.visible = false;
    closest.ringMesh.visible = false;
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
    // Spawn Capung Ungu once sky turns orange (~38% dayProgress)
    if (!this.unguSpawned && dayProgress >= 0.36) {
      this.unguSpawned = true;
      this.createDragonfly('ungu');
      this.createDragonfly('ungu');
      onSpecialSpawn?.('Langit mulai jingga! Capung Ungu yang gesit mulai bermunculan!', false);
    }

    // Spawn Capung Pelangi when combo >= 3 OR golden sunset touches pond (~62% dayProgress)
    if (!this.rainbowSpawned && (combo >= 3 || dayProgress >= 0.62)) {
      this.rainbowSpawned = true;
      this.createDragonfly('pelangi');
      onSpecialSpawn?.('✨ CAPUNG PELANGI muncul berkilau di dekat Kolam Teratai!', true);
    }

    for (const d of this.dragonflies) {
      // Rainbow dynamic iridescent color shift
      if (d.species.id === 'pelangi') {
        const hue = (elapsedTime * 0.32) % 1;
        d.bodyMat.color.setHSL(hue, 0.9, 0.58);
        d.bodyMat.emissive.setHSL((hue + 0.15) % 1, 0.9, 0.45);
      }

      if (d.state === 'respawn') {
        d.timer -= dt;
        if (d.timer <= 0) {
          d.homePos.copy(this.pickHabitatSpot(d.species.id));
          d.targetPos.copy(d.homePos);
          d.group.position.copy(d.homePos);
          d.group.visible = true;
          d.ringMesh.visible = true;
          d.alertLevel = 0;
          d.state = d.species.id === 'merah' || d.species.id === 'hijau' ? 'perched' : 'patrol';
          d.timer = 2.0 + Math.random() * 2.5;
        }
        continue;
      }

      // Wing flutter animation (fast when flying, gentle when perched)
      const flutterRate = d.state === 'perched' ? 6 : 44;
      d.wingPhase += dt * flutterRate;
      const flap = Math.sin(d.wingPhase) * (d.state === 'perched' ? 0.08 : 0.48);
      d.wingFL.rotation.z = flap;
      d.wingFR.rotation.z = -flap;
      d.wingBL.rotation.z = -flap * 0.85;
      d.wingBR.rotation.z = flap * 0.85;

      // Distance & stealth awareness check
      const distPlayer = Math.hypot(
        d.group.position.x - playerPos.x,
        d.group.position.z - playerPos.z,
      );
      const effectiveRadius = d.species.awarenessRadius * playerNoise;

      if (d.state !== 'fleeing') {
        if (distPlayer < effectiveRadius) {
          // Faster buildup if running or very close; slow/safe if crouching!
          const urgency = (1 - distPlayer / effectiveRadius) * (playerNoise > 0.9 ? 2.4 : 0.95);
          d.alertLevel = Math.min(1, d.alertLevel + dt * urgency);
          if (d.alertLevel >= 1) {
            d.state = 'fleeing';
            d.timer = 2.4;
            const awayX = d.group.position.x - playerPos.x;
            const awayZ = d.group.position.z - playerPos.z;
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

      // State Machine movement
      if (d.state === 'perched') {
        d.group.position.y = d.homePos.y + Math.sin(elapsedTime * 3 + d.zigPhase) * 0.03;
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
          // Graceful orbit over the lotus pond rim
          const orbitSpeed = d.species.id === 'pelangi' ? 0.62 : 0.48;
          const a = elapsedTime * orbitSpeed + d.zigPhase * 0.2;
          const r = POND_RADIUS - 0.35 + Math.sin(elapsedTime * 1.3 + d.zigPhase) * 0.7;
          d.targetPos.set(
            POND_CENTER.x + Math.cos(a) * r,
            (d.species.id === 'pelangi' ? 1.15 : 0.9) + Math.sin(elapsedTime * 2.4) * 0.16,
            POND_CENTER.z + Math.sin(a) * r,
          );
        } else if (d.species.id === 'kuning') {
          // Lively zig-zag across yard
          const toTarget = d.targetPos.clone().sub(d.group.position);
          if (toTarget.length() < 1.2 || d.timer <= 0) {
            d.targetPos.copy(this.pickHabitatSpot('kuning'));
            d.timer = 2.2 + Math.random() * 1.5;
          }
        } else if (d.group.position.distanceTo(d.targetPos) < 0.75 || d.timer <= 0) {
          if (d.species.id === 'merah' || d.species.id === 'hijau') {
            d.homePos.copy(d.targetPos);
            d.state = 'perched';
            d.timer = 4.0 + Math.random() * 3.5;
          } else {
            d.targetPos.copy(this.pickHabitatSpot(d.species.id));
            d.timer = 2.6 + Math.random() * 2.2;
          }
        }

        const dir = d.targetPos.clone().sub(d.group.position);
        const dist = dir.length();
        if (dist > 0.05) {
          dir.normalize();
          const cruiseSpeed =
            d.species.id === 'kuning'
              ? 4.2
              : d.species.id === 'ungu'
                ? 3.8
                : d.species.id === 'pelangi'
                  ? 3.1
                  : 2.3;
          // Zig-zag perpendicular offset for Capung Kuning
          if (d.species.id === 'kuning') {
            const perpX = -dir.z;
            const perpZ = dir.x;
            const zig = Math.sin(d.zigPhase) * 1.7;
            d.group.position.x += (dir.x * cruiseSpeed + perpX * zig) * dt;
            d.group.position.z += (dir.z * cruiseSpeed + perpZ * zig) * dt;
          } else {
            d.group.position.x += dir.x * cruiseSpeed * dt;
            d.group.position.z += dir.z * cruiseSpeed * dt;
          }
          d.group.position.y = THREE.MathUtils.lerp(d.group.position.y, d.targetPos.y, dt * 3.5);
          const heading = Math.atan2(dir.x, dir.z);
          d.group.rotation.y = heading;
        }
      } else if (d.state === 'fleeing') {
        d.timer -= dt;
        d.group.position.addScaledVector(d.velocity, dt);
        d.velocity.y = THREE.MathUtils.lerp(d.velocity.y, 0.2, dt * 2.5);
        d.group.rotation.y = Math.atan2(d.velocity.x, d.velocity.z);

        // Keep within outer fence
        const r = Math.hypot(d.group.position.x, d.group.position.z);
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

      // Ground awareness ring feedback
      d.ringMesh.position.set(d.group.position.x, 0.06, d.group.position.z);
      const ringMat = d.ringMesh.material as THREE.MeshBasicMaterial;
      if (d.state === 'fleeing') {
        ringMat.opacity = 0;
      } else if (distPlayer < d.species.awarenessRadius * 1.75) {
        const proximity = 1 - distPlayer / (d.species.awarenessRadius * 1.75);
        ringMat.opacity = 0.14 + proximity * 0.35 + d.alertLevel * 0.35;
        if (d.alertLevel > 0.6) {
          ringMat.color.setHex(0xef4444);
        } else if (d.alertLevel > 0.25) {
          ringMat.color.setHex(0xf59e0b);
        } else {
          ringMat.color.setHex(0x5eead4);
        }
      } else {
        ringMat.opacity = 0;
      }
    }

    // Update celebratory catch sparkle particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.group.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
        continue;
      }
      p.velocity.y -= 6.5 * dt;
      p.mesh.position.addScaledVector(p.velocity, dt);
      const fade = 1 - p.life / p.maxLife;
      p.mesh.scale.setScalar(fade * 1.15);
      p.mesh.rotation.x += dt * 8;
      p.mesh.rotation.y += dt * 6;
    }
  }
}
