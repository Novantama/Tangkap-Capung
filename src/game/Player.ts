import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { loadHyperPBRTexture } from './NanoBananaTextures';
import { buildRealisticChildRig, type ChildRigHandles } from './RealisticChild';
import { MAX_SAP_CHARGES, type InputState, type MovementStance } from './types';

export class Player {
  public readonly group = new THREE.Group();
  public readonly position = this.group.position;
  public stance: MovementStance = 'walk';
  public sapCharges = MAX_SAP_CHARGES;
  public speed = 0;

  private bodyPivot = new THREE.Group();
  private rig: ChildRigHandles;
  private sapTipMesh!: THREE.Mesh;
  private sapThreadMesh!: THREE.Mesh;
  private sapTipMat!: THREE.MeshPhysicalMaterial;
  private noiseRingMesh!: THREE.Mesh;

  // Optional Fase 2 Blender/MetaHuman GLB AnimationMixer
  private glbMixer: THREE.AnimationMixer | null = null;
  private glbActions: Record<string, THREE.AnimationAction> = {};
  private activeGlbAction: string | null = null;
  private glbStickTip: THREE.Object3D | null = null;

  private walkPhase = 0;
  private breathPhase = 0;
  private blinkTimer = 2.8;
  private blinkDuration = 0;
  private facingAngle = Math.PI;
  private swingTimer = 0;
  private readonly swingDuration = 0.36;
  private swingHitWindowFired = false;

  private dipTimer = 0;
  private readonly dipDuration = 0.75;
  private bushSnagCooldown = 0;

  private readonly tmpTipPos = new THREE.Vector3();

  constructor() {
    this.position.set(0, 0, 5.5);
    this.group.add(this.bodyPivot);

    this.rig = buildRealisticChildRig();
    this.bodyPivot.add(this.rig.root);

    this.buildStickAndSap();
    this.buildNoiseRing();
    this.updateSapVisuals();
  }

  /**
   * Fase 2/3 Production Hook: seamlessly attaches an exported Blender / MetaHuman / ReadyPlayerMe
   * photorealistic 10-year-old child `.glb`, auto-normalizing height to 1.38m and tuning PBR skin.
   */
  public attachGLBModel(gltf: GLTF): void {
    const model = gltf.scene;
    const box = new THREE.Box3().setFromObject(model);
    const size = new THREE.Vector3();
    box.getSize(size);
    if (size.y > 0.01) {
      const targetHeight = 1.38; // Realistic 10-year-old Indonesian child height
      const scale = targetHeight / size.y;
      model.scale.setScalar(scale);
    }

    model.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        if (mesh.material instanceof THREE.MeshStandardMaterial) {
          mesh.material.envMapIntensity = 1.15;
        }
      }
      if (obj.name.toLowerCase().includes('sticktip')) {
        this.glbStickTip = obj;
      }
    });

    this.rig.root.visible = false;
    this.bodyPivot.add(model);

    if (gltf.animations.length > 0) {
      this.glbMixer = new THREE.AnimationMixer(model);
      for (const clip of gltf.animations) {
        this.glbActions[clip.name.toLowerCase()] = this.glbMixer.clipAction(clip);
      }
    }
  }

  private playGlbClip(name: string): void {
    if (!this.glbMixer) return;
    const key = name.toLowerCase();
    if (this.activeGlbAction === key || !this.glbActions[key]) return;
    const next = this.glbActions[key];
    const prev = this.activeGlbAction ? this.glbActions[this.activeGlbAction] : null;
    next.reset().fadeIn(0.18).play();
    prev?.fadeOut(0.18);
    this.activeGlbAction = key;
  }

  private buildStickAndSap(): void {
    const stickLen = 2.25;
    const stickGeo = new THREE.CylinderGeometry(0.012, 0.024, stickLen, 7);
    stickGeo.rotateX(Math.PI / 2);
    const stickPbr = loadHyperPBRTexture('./assets/bamboo-fence.jpg', {
      repeatX: 1,
      repeatY: 3,
      normalStrength: 2.0,
      baseRoughness: 0.62,
    });
    const stickMat = new THREE.MeshStandardMaterial({
      map: stickPbr.map,
      normalMap: stickPbr.normalMap,
      roughness: 0.58,
    });
    const stickMesh = new THREE.Mesh(stickGeo, stickMat);
    stickMesh.position.z = stickLen * 0.5 - 0.14;
    stickMesh.castShadow = true;
    this.rig.stickPivot.add(stickMesh);

    // Sticky glowing jackfruit sap (MeshPhysicalMaterial: clearcoat 1.0, IOR 1.48 + selective bloom)
    this.sapTipMat = new THREE.MeshPhysicalMaterial({
      color: 0xf59e0b,
      emissive: 0xffa822,
      emissiveIntensity: 1.35,
      roughness: 0.05,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      ior: 1.48,
      transmission: 0.25,
    });
    this.sapTipMesh = new THREE.Mesh(new THREE.SphereGeometry(0.088, 12, 10), this.sapTipMat);
    this.sapTipMesh.position.set(0, 0, stickLen - 0.14);
    this.sapTipMesh.scale.set(0.85, 0.85, 1.48);
    this.rig.stickPivot.add(this.sapTipMesh);

    // Subtle dripping jackfruit sap bead hanging beneath the fresh tip (just like the kampung key art!)
    const dripDrop = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.11, 7), this.sapTipMat);
    dripDrop.rotation.x = Math.PI;
    dripDrop.position.set(0, -0.095, 0.02);
    this.sapTipMesh.add(dripDrop);

    this.sapThreadMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.01, 0.022, 0.45, 6),
      this.sapTipMat,
    );
    this.sapThreadMesh.position.set(0, -0.22, stickLen - 0.14);
    this.sapThreadMesh.visible = false;
    this.rig.stickPivot.add(this.sapThreadMesh);
  }

  private buildNoiseRing(): void {
    const noiseGeo = new THREE.RingGeometry(0.45, 0.52, 32);
    noiseGeo.rotateX(-Math.PI / 2);
    const noiseMat = new THREE.MeshBasicMaterial({
      color: 0x2dd4bf,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
    });
    this.noiseRingMesh = new THREE.Mesh(noiseGeo, noiseMat);
    this.noiseRingMesh.position.y = 0.04;
    this.group.add(this.noiseRingMesh);
  }

  public getFacingAngle(): number {
    return this.bodyPivot.rotation.y;
  }

  public isDipping(): boolean {
    return this.dipTimer > 0;
  }

  public isSwinging(): boolean {
    return this.swingTimer > 0;
  }

  public triggerSwing(): boolean {
    if (this.swingTimer > 0 || this.dipTimer > 0) return false;
    this.swingTimer = this.swingDuration;
    this.swingHitWindowFired = false;
    return true;
  }

  public triggerDip(treeX: number, treeZ: number): boolean {
    if (this.dipTimer > 0) return false;
    this.dipTimer = this.dipDuration;
    this.facingAngle = Math.atan2(treeX - this.position.x, treeZ - this.position.z);
    this.sapCharges = MAX_SAP_CHARGES;
    this.updateSapVisuals();
    return true;
  }

  public consumeSap(amount = 1): void {
    this.sapCharges = Math.max(0, this.sapCharges - amount);
    this.updateSapVisuals();
  }

  public tryBushSnag(): boolean {
    if (this.bushSnagCooldown > 0 || this.sapCharges <= 0) return false;
    this.bushSnagCooldown = 2.6;
    this.consumeSap(1);
    return true;
  }

  public getCatchRadius(): number {
    if (this.sapCharges <= 0) return 0;
    const freshness = this.sapCharges / MAX_SAP_CHARGES;
    return 0.95 + freshness * 0.45;
  }

  public getNoiseFactor(): number {
    if (this.speed < 0.15) return 0.15;
    if (this.stance === 'crouch') return 0.28;
    if (this.stance === 'walk') return 0.72;
    return 1.45;
  }

  public getStickTipWorldPosition(out = this.tmpTipPos): THREE.Vector3 {
    if (this.glbStickTip) {
      this.glbStickTip.getWorldPosition(out);
    } else {
      this.sapTipMesh.getWorldPosition(out);
    }
    return out;
  }

  private updateSapVisuals(): void {
    const ratio = this.sapCharges / MAX_SAP_CHARGES;
    if (this.sapCharges <= 0) {
      this.sapTipMesh.scale.set(0.35, 0.35, 0.45);
      this.sapTipMat.color.setHex(0x786248);
      this.sapTipMat.emissive.setHex(0x2a1f14);
      this.sapTipMat.emissiveIntensity = 0.05;
      this.sapTipMat.roughness = 0.85;
    } else {
      const s = 0.6 + ratio * 0.6;
      this.sapTipMesh.scale.set(0.85 * s, 0.85 * s, 1.4 * s);
      this.sapTipMat.color.setHex(0xf59e0b);
      this.sapTipMat.emissive.setHex(0xffa822);
      this.sapTipMat.emissiveIntensity = 0.4 + ratio * 1.15;
      this.sapTipMat.roughness = 0.22 - ratio * 0.17;
    }
  }

  private updateLifeDetails(dt: number, lookTarget: THREE.Vector3 | null): void {
    // Natural chest breathing
    this.breathPhase += dt * 2.4;
    this.rig.torsoGroup.scale.y = 1 + Math.sin(this.breathPhase) * 0.012;

    // Realistic eye blink every 2.8 - 5.2 seconds
    if (this.blinkDuration > 0) {
      this.blinkDuration -= dt;
      const closed = this.blinkDuration > 0;
      for (const lid of this.rig.eyelids) lid.visible = closed;
    } else {
      this.blinkTimer -= dt;
      if (this.blinkTimer <= 0) {
        this.blinkDuration = 0.13;
        this.blinkTimer = 2.6 + Math.random() * 2.8;
      }
    }

    // Subtle head tracking toward closest dragonfly for lifelike curiosity!
    let desiredHeadYaw = 0;
    if (lookTarget) {
      const dx = lookTarget.x - this.position.x;
      const dz = lookTarget.z - this.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 8.5 && dist > 0.4) {
        const worldAngle = Math.atan2(dx, dz);
        let rel = worldAngle - this.bodyPivot.rotation.y;
        while (rel > Math.PI) rel -= Math.PI * 2;
        while (rel < -Math.PI) rel += Math.PI * 2;
        desiredHeadYaw = THREE.MathUtils.clamp(rel, -0.58, 0.58);
      }
    }
    this.rig.headGroup.rotation.y = THREE.MathUtils.lerp(
      this.rig.headGroup.rotation.y,
      desiredHeadYaw,
      Math.min(1, dt * 6),
    );
  }

  public update(
    dt: number,
    input: InputState,
    cameraYaw: number,
    clampFn: (pos: THREE.Vector3) => void,
    getHeightFn: (x: number, z: number) => number,
    lookTarget: THREE.Vector3 | null = null,
  ): { checkCatchHit: boolean; runningInGrass: boolean } {
    if (this.bushSnagCooldown > 0) this.bushSnagCooldown -= dt;
    this.glbMixer?.update(dt);
    this.updateLifeDetails(dt, lookTarget);

    let checkCatchHit = false;
    let runningInGrass = false;

    if (this.dipTimer > 0) {
      this.dipTimer = Math.max(0, this.dipTimer - dt);
      const t = 1 - this.dipTimer / this.dipDuration;
      this.speed = 0;
      this.stance = 'crouch';
      this.bodyPivot.rotation.y = this.lerpAngle(this.bodyPivot.rotation.y, this.facingAngle, 12 * dt);
      this.bodyPivot.position.y = -0.14 * Math.sin(t * Math.PI);
      this.rig.rightArm.rotation.x = -0.85 - Math.sin(t * Math.PI * 2) * 0.22;
      this.rig.stickPivot.rotation.x = -0.15;
      this.sapThreadMesh.visible = t > 0.25 && t < 0.88;
      this.sapThreadMesh.scale.y = 0.5 + Math.sin(t * Math.PI) * 1.4;
      this.playGlbClip('dip');
      this.position.y = getHeightFn(this.position.x, this.position.z);
      this.updateNoiseRing(dt);
      return { checkCatchHit: false, runningInGrass: false };
    }
    this.sapThreadMesh.visible = false;

    const hasMove = input.magnitude > 0.05;
    this.stance = hasMove ? input.stance : input.stance === 'crouch' ? 'crouch' : 'walk';

    const maxSpeed =
      this.stance === 'crouch' ? 2.15 : this.stance === 'run' ? 6.4 : 4.0;

    if (hasMove) {
      const sin = Math.sin(cameraYaw);
      const cos = Math.cos(cameraYaw);
      const worldX = input.moveX * cos + input.moveZ * sin;
      const worldZ = -input.moveX * sin + input.moveZ * cos;

      const desiredSpeed = maxSpeed * Math.max(0.35, input.magnitude);
      this.speed = THREE.MathUtils.lerp(this.speed, desiredSpeed, Math.min(1, dt * 12));

      const dirLen = Math.hypot(worldX, worldZ) || 1;
      const nx = worldX / dirLen;
      const nz = worldZ / dirLen;

      this.position.x += nx * this.speed * dt;
      this.position.z += nz * this.speed * dt;
      clampFn(this.position);

      this.facingAngle = Math.atan2(nx, nz);
      if (this.stance === 'run' && this.speed > 4.8) {
        runningInGrass = true;
      }
    } else {
      this.speed = THREE.MathUtils.lerp(this.speed, 0, Math.min(1, dt * 14));
    }

    this.position.y = getHeightFn(this.position.x, this.position.z);

    this.bodyPivot.rotation.y = this.lerpAngle(
      this.bodyPivot.rotation.y,
      this.facingAngle,
      Math.min(1, dt * 12),
    );

    const crouchOffset = this.stance === 'crouch' ? -0.18 : 0;
    const forwardLean =
      this.stance === 'crouch' ? 0.26 : this.stance === 'run' ? 0.16 : 0.03;

    if (this.speed > 0.15) {
      const freq = this.stance === 'crouch' ? 6.5 : this.stance === 'run' ? 13.5 : 9.2;
      this.walkPhase += dt * freq;
      const stride = this.stance === 'crouch' ? 0.34 : this.stance === 'run' ? 0.82 : 0.52;

      this.rig.leftLeg.rotation.x = Math.sin(this.walkPhase) * stride;
      this.rig.rightLeg.rotation.x = -Math.sin(this.walkPhase) * stride;
      this.rig.leftArm.rotation.x = -Math.sin(this.walkPhase) * stride * 0.65;
      this.bodyPivot.position.y =
        crouchOffset +
        Math.abs(Math.sin(this.walkPhase)) * (this.stance === 'crouch' ? 0.03 : 0.065);
      this.playGlbClip(this.stance);
    } else {
      this.rig.leftLeg.rotation.x = THREE.MathUtils.lerp(this.rig.leftLeg.rotation.x, 0, dt * 10);
      this.rig.rightLeg.rotation.x = THREE.MathUtils.lerp(this.rig.rightLeg.rotation.x, 0, dt * 10);
      this.rig.leftArm.rotation.x = THREE.MathUtils.lerp(this.rig.leftArm.rotation.x, 0, dt * 10);
      this.bodyPivot.position.y = THREE.MathUtils.lerp(this.bodyPivot.position.y, crouchOffset, dt * 10);
      this.playGlbClip('idle');
    }

    this.rig.torsoGroup.rotation.x = THREE.MathUtils.lerp(
      this.rig.torsoGroup.rotation.x,
      forwardLean,
      dt * 10,
    );

    if (this.swingTimer > 0) {
      this.swingTimer = Math.max(0, this.swingTimer - dt);
      const p = 1 - this.swingTimer / this.swingDuration;
      const thrust = Math.sin(p * Math.PI);
      this.rig.rightArm.rotation.x = -0.55 - thrust * 0.65;
      this.rig.rightArm.rotation.z = -0.18 * thrust;
      this.rig.stickPivot.rotation.x = -0.1 + thrust * 0.35;
      this.playGlbClip('swing');

      if (p >= 0.35 && p <= 0.75 && !this.swingHitWindowFired) {
        this.swingHitWindowFired = true;
        checkCatchHit = true;
      }
    } else {
      const holdAngle = this.stance === 'crouch' ? -0.68 : -0.45;
      this.rig.rightArm.rotation.x = THREE.MathUtils.lerp(this.rig.rightArm.rotation.x, holdAngle, dt * 10);
      this.rig.rightArm.rotation.z = THREE.MathUtils.lerp(this.rig.rightArm.rotation.z, 0, dt * 10);
      this.rig.stickPivot.rotation.x = THREE.MathUtils.lerp(
        this.rig.stickPivot.rotation.x,
        this.stance === 'crouch' ? 0.05 : -0.18,
        dt * 10,
      );
    }

    this.updateNoiseRing(dt);
    return { checkCatchHit, runningInGrass };
  }

  private updateNoiseRing(dt: number): void {
    const targetScale =
      this.stance === 'crouch' ? 1.15 : this.stance === 'run' ? 4.4 : 2.2;
    const current = this.noiseRingMesh.scale.x;
    const next = THREE.MathUtils.lerp(current, targetScale, Math.min(1, dt * 8));
    this.noiseRingMesh.scale.set(next, next, 1);

    const mat = this.noiseRingMesh.material as THREE.MeshBasicMaterial;
    if (this.stance === 'crouch') {
      mat.color.setHex(0x2dd4bf);
      mat.opacity = 0.22;
    } else if (this.stance === 'run') {
      mat.color.setHex(0xf87171);
      mat.opacity = 0.38;
    } else {
      mat.color.setHex(0xfbbf24);
      mat.opacity = 0.18;
    }
  }

  private lerpAngle(a: number, b: number, t: number): number {
    let diff = b - a;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return a + diff * t;
  }
}
