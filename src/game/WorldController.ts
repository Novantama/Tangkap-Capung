import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import lightingTimeline from '../config/mega/lighting-magrib-timeline.json';
import { AssetLoader, type AssetProgressCallback } from './AssetLoader';
import type { AudioManager } from './AudioManager';
import { DragonflyManager } from './DragonflyManager';
import { Environment } from './Environment';
import { GrassSystem } from './GrassSystem';
import { clampLateralOnWoodenBridge, signedDistToOrganicPond } from './OrganicPondSpec';
import type { Player } from './Player';
import type { QualityProfile } from './PostProcessingPipeline';
import { SkyDome } from './SkyDome';
import {
  TREE_POS,
  TREE_TRUNK_RADIUS,
  type PasarBuffId,
  type WorldEventKind,
} from './types';
import { VfxSystem } from './VfxSystem';
import { assetUrl } from './WebGLPreflight';

export interface WorldStepCallbacks {
  onToast: (text: string, variant?: 'normal' | 'rainbow' | 'warn') => void;
}

/**
 * Owns the 3D scene world systems: lighting, sky/panorama, HDRIs, terrain/environment,
 * grass tufts, dragonflies, VFX, wind gust event, asset loading, and player bounds.
 */
export class WorldController {
  public readonly sunLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly fog: THREE.Fog;
  public readonly sky: SkyDome;
  public readonly env: Environment;
  public readonly grass: GrassSystem;
  public readonly dragonflies: DragonflyManager;
  public readonly vfx: VfxSystem;

  private readonly assetLoader: AssetLoader;
  private hdriTextures: Partial<Record<'golden' | 'sunset' | 'magrib', THREE.Texture>> = {};
  private hdriPhase = -1;

  public loadedModelsCount = 0;
  public windTimer = 18;
  public windActive = false;
  public worldEvent: WorldEventKind = 'none';
  private eventCycleCount = 0;
  private goldenBountyTimer = 22;
  private pasarSnackTimer = 16;
  public pendingPasarSnack: PasarBuffId | null = null;
  private lastRippleTime = 0;

  private readonly sunPos = new THREE.Vector3(24, 22, -46);
  private readonly menuPlayerFar = new THREE.Vector3(999, 0, 999);

  private readonly colSkyAfternoon = new THREE.Color(0x88c9e8);
  private readonly colSkySunset = new THREE.Color(0xf5924d);
  private readonly colSkyMagrib = new THREE.Color(0x3b2459);

  private readonly curSky = new THREE.Color();
  private readonly curSun = new THREE.Color();

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    profile: QualityProfile,
    supportsHalfFloat: boolean,
    forceLowMode: boolean,
  ) {
    this.fog = new THREE.Fog(0xf2be82, profile.fogNear, profile.fogFar);
    scene.fog = this.fog;

    this.sunLight = new THREE.DirectionalLight(0xffe1a8, 2.05);
    this.sunLight.castShadow = profile.shadows;
    this.sunLight.shadow.mapSize.set(profile.shadowSize, profile.shadowSize);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 65;
    const d = 16;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.00035;
    this.sunLight.shadow.normalBias = 0.025;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    this.hemiLight = new THREE.HemisphereLight(0xffe9c7, 0x3b532c, 1.05);
    scene.add(this.hemiLight);

    this.assetLoader = new AssetLoader(renderer);
    this.sky = new SkyDome();
    this.env = new Environment(supportsHalfFloat && !forceLowMode);
    this.env.water.setPlanarEnabled(profile.usePlanarWater && supportsHalfFloat && !forceLowMode);
    this.grass = new GrassSystem(
      this.env.reedCenters,
      profile.grassCount,
      [...this.env.solidBoxes, ...this.env.farmBedBoxes],
      this.env.propColliders,
    );
    this.dragonflies = new DragonflyManager(this.env);
    this.vfx = new VfxSystem();
    this.env.water.excludeFromReflection.push(
      this.vfx.group,
      this.sky.starsPoints,
      this.dragonflies.group,
      this.grass.mesh,
      this.env.foliageRoot,
      this.env.farmSystem.group,
    );

    scene.add(this.sky.group);
    scene.add(this.env.group);
    scene.add(this.grass.mesh);
    scene.add(this.dragonflies.group);
    scene.add(this.vfx.group);
  }

  public loadMultiPhaseHDRIs(renderer: THREE.WebGLRenderer, scene: THREE.Scene): void {
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const rgbe = new RGBELoader();
    let settled = 0;
    const markSettled = () => {
      settled++;
      if (settled >= 3) pmrem.dispose();
    };

    const loadOne = (key: 'golden' | 'sunset' | 'magrib', relPath: string, applyImmediate = false) => {
      rgbe.load(
        assetUrl(relPath),
        (tex) => {
          const rt = pmrem.fromEquirectangular(tex);
          this.hdriTextures[key] = rt.texture;
          tex.dispose();
          if (applyImmediate) {
            scene.environment = rt.texture;
            scene.environmentIntensity = 0.92;
            this.hdriPhase = 0;
          }
          markSettled();
        },
        undefined,
        (err) => {
          console.warn(`[WorldController] HDRI ${key} failed to load:`, err);
          markSettled();
        },
      );
    };

    loadOne('golden', 'assets/ph/hdri/golden_bay_1k.hdr', true);
    window.setTimeout(() => loadOne('sunset', 'assets/cc0/sunset_1k.hdr', false), 1200);
    window.setTimeout(
      () => loadOne('magrib', 'assets/ph/hdri/evening_road_01_puresky_1k.hdr', false),
      2600,
    );
  }

  public async loadProductionAssets(
    player: Player,
    onProgress?: AssetProgressCallback,
    onDone?: () => void,
  ): Promise<void> {
    const bundle = await this.assetLoader.loadAvailableAssets(onProgress);
    this.loadedModelsCount = Object.keys(bundle).length;
    this.env.attachLoadedAssets(bundle);
    if (bundle.dragonfly) this.dragonflies.attachDragonflyGLB(bundle.dragonfly);
    if (bundle.child) {
      try {
        await player.attachGLBModel(bundle.child);
      } catch (err) {
        console.warn('[WorldController] Failed to attach child GLB, keeping fallback:', err);
      }
    }
    onDone?.();
  }

  public applyQuality(
    profile: QualityProfile,
    supportsHalfFloat: boolean,
    forceLowMode: boolean,
  ): void {
    this.sunLight.castShadow = profile.shadows;
    this.fog.near = profile.fogNear;
    this.fog.far = profile.fogFar;
    if (this.sunLight.shadow.mapSize.x !== profile.shadowSize) {
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
      this.sunLight.shadow.mapSize.set(profile.shadowSize, profile.shadowSize);
    }
    this.grass.setDensity(profile.grassCount);
    this.env.water.setPlanarEnabled(profile.usePlanarWater && supportsHalfFloat && !forceLowMode);
  }

  public updateLighting(dayProgress: number, playerPos: THREE.Vector3, scene: THREE.Scene): void {
    // Sunset descends across the OPEN western/southwestern horizon
    const elev = THREE.MathUtils.lerp(22, 2.0, dayProgress);
    const azimuth = THREE.MathUtils.lerp(-1.05, -1.42, dayProgress);
    this.sunPos.set(Math.sin(azimuth) * 52, elev, -Math.cos(azimuth) * 52);

    this.sunLight.position.set(
      playerPos.x + this.sunPos.x * 0.42,
      playerPos.y + this.sunPos.y * 0.55,
      playerPos.z + this.sunPos.z * 0.42,
    );
    this.sunLight.target.position.copy(playerPos);

    // Interpolate sun color, intensity & fog directly from `lighting-magrib-timeline.json` (16:00 -> 18:00)
    const hour = 16.0 + dayProgress * 2.0;
    const kfs = lightingTimeline.keyframes;
    let k0 = kfs[0];
    let k1 = kfs[kfs.length - 1];
    for (let i = 0; i < kfs.length - 1; i++) {
      if (hour >= kfs[i].hour && hour <= kfs[i + 1].hour) {
        k0 = kfs[i];
        k1 = kfs[i + 1];
        break;
      }
    }
    const span = Math.max(0.001, k1.hour - k0.hour);
    const alpha = THREE.MathUtils.clamp((hour - k0.hour) / span, 0, 1);

    this.curSun.set(k0.sunColor).lerp(new THREE.Color(k1.sunColor), alpha);
    this.fog.color.set(k0.fogColor).lerp(new THREE.Color(k1.fogColor), alpha);
    this.sunLight.intensity = THREE.MathUtils.lerp(k0.sunIntensity, k1.sunIntensity, alpha);

    if (dayProgress < 0.55) {
      const t = dayProgress / 0.55;
      this.curSky.copy(this.colSkyAfternoon).lerp(this.colSkySunset, t);
      this.hemiLight.intensity = THREE.MathUtils.lerp(0.95, 0.72, t);
      if (t > 0.6 && this.hdriPhase !== 1 && this.hdriTextures.sunset) {
        scene.environment = this.hdriTextures.sunset;
        this.hdriPhase = 1;
      }
    } else {
      const t = (dayProgress - 0.55) / 0.45;
      this.curSky.copy(this.colSkySunset).lerp(this.colSkyMagrib, t);
      this.hemiLight.intensity = THREE.MathUtils.lerp(0.72, 0.42, t);
      if (t > 0.45 && this.hdriPhase !== 2 && this.hdriTextures.magrib) {
        scene.environment = this.hdriTextures.magrib;
        this.hdriPhase = 2;
      }
    }

    this.sunLight.color.copy(this.curSun);
    this.hemiLight.color.copy(this.curSky).lerp(new THREE.Color(0xfff1d6), 0.35);
    scene.environmentIntensity = THREE.MathUtils.lerp(0.78, 0.45, dayProgress);
  }

  public stepMenuWorld(
    dt: number,
    elapsedTime: number,
    player: Player,
    scene: THREE.Scene,
  ): void {
    const dayProgress = 0.22;
    this.updateLighting(dayProgress, player.position, scene);
    this.sky.update(elapsedTime, dayProgress, this.sunPos, this.curSun);
    this.env.update(elapsedTime, this.curSky, this.curSun, this.sunPos, dayProgress, false);
    this.env.updateLivingProps(dt, elapsedTime, this.menuPlayerFar, 0, dayProgress, false);
    this.grass.update(elapsedTime, player.position, this.curSun, this.sunPos, dayProgress);
    this.dragonflies.update(
      dt,
      elapsedTime,
      this.menuPlayerFar,
      0,
      dayProgress,
      0,
      false,
      undefined,
      undefined,
      (x, z) => this.env.water.triggerRipple(x, z, elapsedTime, 0.45),
    );
    this.vfx.update(dt, elapsedTime, dayProgress, player.getStickTipWorldPosition(), false);
  }

  public stepPlayingWorld(
    dt: number,
    elapsedTime: number,
    dayProgress: number,
    player: Player,
    combo: number,
    focusActive: boolean,
    scene: THREE.Scene,
    audio: AudioManager,
    callbacks: WorldStepCallbacks,
    feverActive = false,
    toplesUpgradeLevel = 0,
  ): void {
    this.windTimer -= dt;
    if (this.worldEvent === 'none' && this.windTimer <= 0) {
      this.eventCycleCount++;
      if (this.eventCycleCount % 2 === 1) {
        this.worldEvent = 'wind';
        this.windActive = true;
        this.windTimer = 9.0;
        callbacks.onToast('🍃 Angin sore bertiup! Capung terbang rendah — sikat kombo!');
      } else {
        this.worldEvent = 'pasar_swarm';
        this.windActive = false;
        this.windTimer = 12.0;
        this.dragonflies.triggerPasarSwarm();
        audio.playPasarBell();
        callbacks.onToast('🏮 Lonceng Pasar Sore! Banjir capung datang beramai-ramai!', 'rainbow');
      }
    } else if (this.worldEvent !== 'none' && this.windTimer <= 0) {
      this.worldEvent = 'none';
      this.windActive = false;
      this.windTimer = 24.0;
    }

    // Periodic Golden Bounty Dragonfly ("Capung Emas Berkilau")
    this.goldenBountyTimer -= dt;
    if (this.goldenBountyTimer <= 0) {
      const spawned = this.dragonflies.spawnGoldenBounty((spName) => {
        audio.playPerfectChime();
        callbacks.onToast(
          `✨ CAPUNG EMAS BERKILAU (${spName}) muncul! Ikuti sinar emas — 3x Poin & +15 dtk!`,
          'rainbow',
        );
      });
      const baseCd = Math.max(18, 30 - toplesUpgradeLevel * 4.0);
      this.goldenBountyTimer = spawned ? baseCd : 8.0;
    }

    // Periodic 90s Pasar Jajanan Power-Up pickup beside Gerobak Es Cendol!
    if (!this.pendingPasarSnack) {
      this.pasarSnackTimer -= dt;
      if (this.pasarSnackTimer <= 0) {
        this.spawnPasarSnack(audio, callbacks.onToast);
        this.pasarSnackTimer = 30.0;
      }
    }

    const pondSignedDist = signedDistToOrganicPond(player.position.x, player.position.z);
    if (
      pondSignedDist < 0.75 &&
      !this.env.isOverPier(player.position.x, player.position.z) &&
      player.speed > 0.4 &&
      elapsedTime - this.lastRippleTime > 0.35
    ) {
      this.lastRippleTime = elapsedTime;
      this.env.water.triggerRipple(player.position.x, player.position.z, elapsedTime, 0.85);
    }

    if (!feverActive) {
      for (const b of this.env.bushes) {
        if (
          Math.hypot(player.position.x - b.x, player.position.z - b.z) < b.radius + 0.35 &&
          player.tryBushSnag()
        ) {
          audio.playBushSnag();
          callbacks.onToast('Aduh! Lidi tersangkut semak, getah berkurang!', 'warn');
        }
      }
    }

    this.dragonflies.update(
      dt,
      elapsedTime,
      player.position,
      player.getNoiseFactor(),
      dayProgress,
      combo,
      this.windActive,
      (msg, isRainbow) => callbacks.onToast(msg, isRainbow ? 'rainbow' : 'normal'),
      () => audio.playStartle(),
      (x, z) => this.env.water.triggerRipple(x, z, elapsedTime, 0.55),
      feverActive,
    );

    this.updateLighting(dayProgress, player.position, scene);
    this.sky.update(elapsedTime, dayProgress, this.sunPos, this.curSun);
    this.env.update(elapsedTime, this.curSky, this.curSun, this.sunPos, dayProgress, this.windActive);
    this.env.updateLivingProps(dt, elapsedTime, player.position, player.speed, dayProgress, this.windActive);
    this.grass.update(
      elapsedTime * (this.windActive ? 1.85 : 1.0),
      player.position,
      this.curSun,
      this.sunPos,
      dayProgress,
    );
    this.vfx.update(
      dt,
      elapsedTime,
      dayProgress,
      player.getStickTipWorldPosition(),
      player.isSwinging() || focusActive || player.isLunging(),
      feverActive,
    );
  }

  public spawnPasarSnack(
    audio: AudioManager,
    onToast: (text: string, variant?: 'normal' | 'rainbow' | 'warn') => void,
  ): PasarBuffId {
    const pool: { id: PasarBuffId; label: string; accentHex: number }[] = [
      { id: 'es_lilin', label: '🍧 Es Lilin Segar', accentHex: 0x38bdf8 },
      { id: 'getah_super', label: '🍯 Getah Super Nangka', accentHex: 0xf59e0b },
      { id: 'permen_karet', label: '🍬 Permen Karet 90-an', accentHex: 0xec4899 },
    ];
    const pick = pool[Math.floor(Math.random() * pool.length)];
    this.pendingPasarSnack = pick.id;
    this.env.pasarBackdrop.setSnackPickupState(true, pick.accentHex);
    audio.playPasarBell();
    onToast(`🛎️ Abang Es Cendol berbunyi! ${pick.label} siap diambil di Gerobak Pasar!`, 'rainbow');
    return pick.id;
  }

  public consumePasarSnack(): PasarBuffId | null {
    const snack = this.pendingPasarSnack;
    if (!snack) return null;
    this.pendingPasarSnack = null;
    this.env.pasarBackdrop.setSnackPickupState(false);
    return snack;
  }

  public constrainPlayer(player: Player, prevX: number, prevZ: number): void {
    const p = player.position;
    const wb = this.env.walkBounds;

    // 1. Organic rectangular kampung yard bounds (replaces 360° arena circle!)
    p.x = THREE.MathUtils.clamp(p.x, wb.minX, wb.maxX);
    p.z = THREE.MathUtils.clamp(p.z, wb.minZ, wb.maxZ);

    // 2. Sliding AABB collision against resident houses, warung, pos ronda, alley blockers & short fences
    const pad = 0.38;
    for (const box of this.env.solidBoxes) {
      if (
        p.x > box.minX - pad &&
        p.x < box.maxX + pad &&
        p.z > box.minZ - pad &&
        p.z < box.maxZ + pad
      ) {
        const pushLeft = p.x - (box.minX - pad);
        const pushRight = box.maxX + pad - p.x;
        const pushUp = p.z - (box.minZ - pad);
        const pushDown = box.maxZ + pad - p.z;
        const minPush = Math.min(pushLeft, pushRight, pushUp, pushDown);
        if (minPush === pushLeft) p.x = box.minX - pad;
        else if (minPush === pushRight) p.x = box.maxX + pad;
        else if (minPush === pushUp) p.z = box.minZ - pad;
        else p.z = box.maxZ + pad;
      }
    }

    // 3. Jackfruit tree trunk collision
    const dTree = Math.hypot(p.x - TREE_POS.x, p.z - TREE_POS.z);
    if (dTree < TREE_TRUNK_RADIUS + 0.3 && dTree > 0.001) {
      const push = (TREE_TRUNK_RADIUS + 0.3) / dTree;
      p.x = TREE_POS.x + (p.x - TREE_POS.x) * push;
      p.z = TREE_POS.z + (p.z - TREE_POS.z) * push;
    }

    // 3b. Circular colliders for stumps, buckets, poles, BMX, banana clumps & river stones
    for (const c of this.env.propColliders) {
      const dx = p.x - c.x;
      const dz = p.z - c.z;
      const d = Math.hypot(dx, dz);
      const minD = c.radius + 0.32;
      if (d < minD) {
        if (d > 0.001) {
          p.x = c.x + (dx / d) * minD;
          p.z = c.z + (dz / d) * minD;
        } else {
          p.x = c.x + minD;
        }
      }
    }

    // 4. Wooden bridge lateral handrail clamp + organic asymmetric lotus pond collision
    if (this.env.isOverPier(prevX, prevZ) || this.env.isOverPier(p.x, p.z)) {
      const clamped = clampLateralOnWoodenBridge(p.x, p.z, 0.26);
      p.x = clamped.x;
      p.z = clamped.z;
    }

    const onPier = this.env.isOverPier(p.x, p.z);
    if (!onPier) {
      const sd = signedDistToOrganicPond(p.x, p.z);
      if (sd < -0.15) {
        if (this.env.isOverPier(prevX, prevZ)) {
          p.x = prevX;
          p.z = prevZ;
        } else {
          // Push smoothly outward along local signed-distance gradient
          const eps = 0.25;
          const gx = signedDistToOrganicPond(p.x + eps, p.z) - signedDistToOrganicPond(p.x - eps, p.z);
          const gz = signedDistToOrganicPond(p.x, p.z + eps) - signedDistToOrganicPond(p.x, p.z - eps);
          const gLen = Math.hypot(gx, gz);
          if (gLen > 0.001) {
            const pushDist = -sd + 0.02;
            p.x += (gx / gLen) * pushDist;
            p.z += (gz / gLen) * pushDist;
          } else {
            p.x = prevX;
            p.z = prevZ;
          }
        }
      }
    }

    p.y = this.env.getWalkableHeight(p.x, p.z);
  }

  public resetRound(): void {
    this.windTimer = 18;
    this.windActive = false;
    this.worldEvent = 'none';
    this.eventCycleCount = 0;
    this.goldenBountyTimer = 22;
    this.pasarSnackTimer = 15;
    this.pendingPasarSnack = null;
    this.env.pasarBackdrop.setSnackPickupState(false);
    this.dragonflies.reset();
    this.env.resetJar();
  }

  public dispose(): void {
    this.env.water.dispose();
    this.assetLoader.dispose();
  }
}
