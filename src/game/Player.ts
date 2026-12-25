import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { loadAndRetargetMixamoClips } from './MixamoClipLoader';
import { loadHyperPBRTexture } from './NanoBananaTextures';
import { buildRealisticChildRig, type ChildRigHandles } from './RealisticChild';
import { MAX_SAP_CHARGES, type InputState, type MovementStance } from './types';

export class Player {
  public readonly group = new THREE.Group();
  public readonly position = this.group.position;
  public stance: MovementStance = 'walk';
  public sapCharges = MAX_SAP_CHARGES;
  public maxSapCharges = MAX_SAP_CHARGES;
  public speed = 0;

  private crouchSpeedMult = 1.0;
  private runSpeedMult = 1.0;
  private noiseMult = 1.0;
  private lungeCooldownMax = 3.4;
  private lungeCooldown = 0;
  private lungeTimer = 0;
  private readonly lungeDuration = 0.22;
  private lungeDirX = 0;
  private lungeDirZ = -1;

  private bodyPivot = new THREE.Group();
  private rig: ChildRigHandles;
  private stickGroup = new THREE.Group();
  private sapTipMesh!: THREE.Mesh;
  private sapThreadMesh!: THREE.Mesh;
  private sapTipMat!: THREE.MeshPhysicalMaterial;
  private noiseRingMesh!: THREE.Mesh;
  private caughtPreviewMesh!: THREE.Mesh;

  private glbModel: THREE.Object3D | null = null;
  private glbMixer: THREE.AnimationMixer | null = null;
  private glbActions: Record<string, THREE.AnimationAction> = {};
  private activeGlbAction: string | null = null;
  private rightHandBone: THREE.Object3D | null = null;
  private hasRealGlb = false;

  private walkPhase = 0;
  private breathPhase = 0;
  private blinkTimer = 2.8;
  private blinkDuration = 0;
  private facingAngle = Math.PI;
  private swingTimer = 0;
  private readonly swingDuration = 0.34;
  private swingHitWindowFired = false;

  private focusActive = false;
  private aimPitch = 0;
  private caughtShowTimer = 0;

  private dipTimer = 0;
  private readonly dipDuration = 0.85;
  private bushSnagCooldown = 0;

  private readonly tmpTipPos = new THREE.Vector3();

  constructor() {
    this.position.set(0, 0, 5.5);
    this.bodyPivot.rotation.y = this.facingAngle;
    this.group.add(this.bodyPivot);

    this.rig = buildRealisticChildRig();
    this.bodyPivot.add(this.rig.root);

    this.buildStickAndSap();
    this.rig.stickPivot.add(this.stickGroup);
    this.buildNoiseRing();
    this.updateSapVisuals();
  }

  public async attachGLBModel(gltf: GLTF): Promise<boolean> {
    const model = gltf.scene;
    const charBox = new THREE.Box3();
    let foundSkinned = false;

    model.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        const lower = mesh.name.toLowerCase();
        // Hide any stray non-character placeholder mesh (safety guard against Icosphere)
        if (lower.includes('icosphere')) {
          mesh.visible = false;
          return;
        }
        const isFaceDecal =
          lower.includes('eye') || lower.includes('brow') || lower === 'h_geo';
        mesh.castShadow = !isFaceDecal;
        mesh.receiveShadow = true;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of mats) {
          if (mat instanceof THREE.MeshStandardMaterial) {
            const mLower = mat.name.toLowerCase();
            if (mLower.includes('eye') || mLower.includes('brow') || mLower.includes('mouth')) {
              mat.transparent = true;
              mat.depthWrite = false;
              mat.alphaTest = 0.04;
              mat.side = THREE.DoubleSide;
              mat.polygonOffset = true;
              mat.polygonOffsetFactor = -2;
              mat.polygonOffsetUnits = -2;
              mat.roughness = mLower.includes('eye') ? 0.15 : 0.72;
              mat.envMapIntensity = 0.45;
              mat.needsUpdate = true;
            } else {
              mat.envMapIntensity = 0.75;
            }
          }
        }
        if ((obj as THREE.SkinnedMesh).isSkinnedMesh || lower.includes('boy01') || lower === 'h_geo') {
          foundSkinned = true;
        }
      }
      if (
        obj.name.toLowerCase().includes('righthand') &&
        !obj.name.toLowerCase().includes('thumb') &&
        !obj.name.toLowerCase().includes('index') &&
        !obj.name.toLowerCase().includes('middle') &&
        !obj.name.toLowerCase().includes('ring') &&
        !obj.name.toLowerCase().includes('pinky')
      ) {
        this.rightHandBone = obj;
      }
    });

    // Measure ONLY actual character meshes (never stray Icosphere!)
    model.updateMatrixWorld(true);
    model.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh && obj.visible) {
        const lower = obj.name.toLowerCase();
        if (!foundSkinned || lower.includes('boy01') || lower === 'h_geo' || (obj as THREE.SkinnedMesh).isSkinnedMesh) {
          charBox.expandByObject(obj);
        }
      }
    });

    const size = new THREE.Vector3();
    charBox.getSize(size);
    if (size.y > 0.2) {
      const scaleFix = 1.38 / size.y;
      model.scale.multiplyScalar(scaleFix);
      model.updateMatrixWorld(true);
      const b2 = new THREE.Box3();
      model.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh && obj.visible) {
          b2.expandByObject(obj);
        }
      });
      model.position.y -= b2.min.y;
    }

    this.glbModel = model;
    this.rig.root.visible = false;
    this.bodyPivot.add(model);
    this.hasRealGlb = true;

    // Mount slender bamboo stick directly onto mixamorig:RightHand bone!
    if (this.rightHandBone) {
      this.rightHandBone.add(this.stickGroup);
      const wScale = new THREE.Vector3();
      this.rightHandBone.getWorldScale(wScale);
      const inv = wScale.x > 0.0001 ? 1 / wScale.x : 1;
      this.stickGroup.scale.setScalar(inv);
      this.stickGroup.position.set(0, 0.06 * inv, 0.015 * inv);
      // Natural forward-upward grip along palm axis
      this.stickGroup.rotation.set(-0.95, 0.18, 0.12);
    } else {
      this.bodyPivot.add(this.stickGroup);
      this.stickGroup.position.set(0.24, 0.90, 0.12);
    }

    const clips = await loadAndRetargetMixamoClips(model, {
      idle: './models/animations/idle.json',
      walk: './models/animations/walk.json',
      run: './models/animations/run.json',
      sneak: './models/animations/sneak.json',
      crouchwalk: './models/animations/crouchWalk.json',
      dip: './models/animations/open.json',
      swing: './models/animations/punch.json',
      victory: './models/animations/victory.json',
    });

    this.glbMixer = new THREE.AnimationMixer(model);
    for (const [key, clip] of Object.entries(clips)) {
      const action = this.glbMixer.clipAction(clip);
      if (key === 'swing' || key === 'dip' || key === 'victory') {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = false;
      }
      this.glbActions[key] = action;
    }

    if (this.glbActions.idle) {
      this.glbActions.idle.play();
      this.activeGlbAction = 'idle';
    }
    return true;
  }

  public getCharacterBounds(): THREE.Box3 {
    const box = new THREE.Box3();
    const target = this.glbModel ?? this.rig.root;
    target.updateMatrixWorld(true);
    target.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh && obj.visible) {
        box.expandByObject(obj);
      }
    });
    return box;
  }

  public isUsingRealGlb(): boolean {
    return this.hasRealGlb;
  }

  private playGlbClip(name: string, fadeSec = 0.18, speedScale = 1.0): void {
    if (!this.glbMixer) return;
    const key = name.toLowerCase();
    const next = this.glbActions[key];
    if (!next) return;
    next.setEffectiveTimeScale(speedScale);
    if (this.activeGlbAction === key) return;
    const prev = this.activeGlbAction ? this.glbActions[this.activeGlbAction] : null;
    next.reset().fadeIn(fadeSec).play();
    prev?.fadeOut(fadeSec);
    this.activeGlbAction = key;
  }

  private buildStickAndSap(): void {
    // Realistic slender Indonesian bamboo lidi: 1.62m long, 1.6cm base -> 0.56cm tip!
    const stickLen = 1.62;
    const stickGeo = new THREE.CylinderGeometry(0.0028, 0.008, stickLen, 8);
    stickGeo.rotateX(Math.PI / 2);
    const stickPbr = loadHyperPBRTexture('./assets/bamboo-fence.jpg', {
      repeatX: 1,
      repeatY: 3,
      normalStrength: 1.8,
      baseRoughness: 0.65,
    });
    const stickMat = new THREE.MeshStandardMaterial({
      map: stickPbr.map,
      normalMap: stickPbr.normalMap,
      color: 0xd9bb77,
      roughness: 0.62,
    });
    const stickMesh = new THREE.Mesh(stickGeo, stickMat);
    stickMesh.position.z = stickLen * 0.5 - 0.12;
    stickMesh.castShadow = true;
    this.stickGroup.add(stickMesh);

    // Realistic glossy jackfruit sap coating (11cm long, ~1.8cm diameter — NOT a 24cm lamp orb!)
    this.sapTipMat = new THREE.MeshPhysicalMaterial({
      color: 0xf7b733,
      emissive: 0xffa820,
      emissiveIntensity: 1.2,
      roughness: 0.05,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      ior: 1.48,
    });
    this.sapTipMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.009, 0.095, 6, 8), this.sapTipMat);
    this.sapTipMesh.rotation.x = Math.PI / 2;
    this.sapTipMesh.position.set(0, 0, stickLen - 0.16);
    this.stickGroup.add(this.sapTipMesh);

    // Tiny glossy hanging latex bead
    const bead = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 8, 6), this.sapTipMat);
    bead.position.set(0, -0.015, 0.03);
    bead.scale.set(0.85, 1.35, 0.85);
    this.sapTipMesh.add(bead);

    this.sapThreadMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0025, 0.006, 0.24, 6),
      this.sapTipMat,
    );
    this.sapThreadMesh.position.set(0, -0.11, stickLen - 0.16);
    this.sapThreadMesh.visible = false;
    this.stickGroup.add(this.sapThreadMesh);

    // Tiny fluttering caught dragonfly indicator glued to the sap tip for 0.7s on catch!
    this.caughtPreviewMesh = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.012, 0.075, 4, 6),
      new THREE.MeshStandardMaterial({ color: 0xec4899, emissive: 0xf59e0b, emissiveIntensity: 0.9 }),
    );
    this.caughtPreviewMesh.position.set(0, 0.025, stickLen - 0.14);
    this.caughtPreviewMesh.visible = false;
    this.stickGroup.add(this.caughtPreviewMesh);
  }

  private buildNoiseRing(): void {
    const noiseGeo = new THREE.RingGeometry(0.38, 0.44, 36);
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

  public showCaughtOnTip(colorHex: number): void {
    (this.caughtPreviewMesh.material as THREE.MeshStandardMaterial).color.setHex(colorHex);
    this.caughtPreviewMesh.visible = true;
    this.caughtShowTimer = 0.75;
  }

  public setFocusMode(active: boolean): void {
    this.focusActive = active;
  }

  public getFacingAngle(): number {
    return this.bodyPivot.rotation.y;
  }

  public resetFacing(angle = Math.PI): void {
    this.facingAngle = angle;
    this.bodyPivot.rotation.y = angle;
  }

  public isDipping(): boolean {
    return this.dipTimer > 0;
  }

  public isSwinging(): boolean {
    return this.swingTimer > 0;
  }

  public isLunging(): boolean {
    return this.lungeTimer > 0;
  }

  public getLungeCooldownRatio(): number {
    if (this.lungeCooldown <= 0) return 0;
    return THREE.MathUtils.clamp(this.lungeCooldown / Math.max(0.5, this.lungeCooldownMax), 0, 1);
  }

  public applyModifiers(mods: {
    maxSapCharges: number;
    crouchSpeedMult: number;
    runSpeedMult: number;
    noiseMult: number;
    lungeCooldownSec: number;
  }): void {
    const prevMax = this.maxSapCharges;
    this.maxSapCharges = mods.maxSapCharges;
    if (this.maxSapCharges > prevMax) {
      this.sapCharges = Math.min(this.maxSapCharges, this.sapCharges + (this.maxSapCharges - prevMax));
    } else if (this.sapCharges > this.maxSapCharges) {
      this.sapCharges = this.maxSapCharges;
    }
    this.crouchSpeedMult = mods.crouchSpeedMult;
    this.runSpeedMult = mods.runSpeedMult;
    this.noiseMult = mods.noiseMult;
    this.lungeCooldownMax = Math.max(1.5, mods.lungeCooldownSec);
    this.updateSapVisuals();
  }

  public triggerLunge(cameraYaw: number, moveX: number, moveZ: number): boolean {
    if (this.lungeCooldown > 0 || this.lungeTimer > 0 || this.dipTimer > 0) return false;
    const sin = Math.sin(cameraYaw);
    const cos = Math.cos(cameraYaw);
    let dx = -sin;
    let dz = -cos;
    if (Math.hypot(moveX, moveZ) > 0.15) {
      dx = moveX * cos + moveZ * sin;
      dz = -moveX * sin + moveZ * cos;
    }
    const len = Math.hypot(dx, dz) || 1;
    this.lungeDirX = dx / len;
    this.lungeDirZ = dz / len;
    this.facingAngle = Math.atan2(this.lungeDirX, this.lungeDirZ);
    this.lungeTimer = this.lungeDuration;
    this.lungeCooldown = this.lungeCooldownMax;
    return true;
  }

  public resetLunge(): void {
    this.lungeTimer = 0;
    this.lungeCooldown = 0;
  }

  public triggerSwing(forceRestart = false): boolean {
    if (this.dipTimer > 0) return false;
    if (this.swingTimer > 0 && !forceRestart) return false;
    this.swingTimer = this.swingDuration;
    this.swingHitWindowFired = false;
    return true;
  }

  public triggerDip(treeX: number, treeZ: number): boolean {
    if (this.dipTimer > 0) return false;
    this.dipTimer = this.dipDuration;
    this.facingAngle = Math.atan2(treeX - this.position.x, treeZ - this.position.z);
    this.sapCharges = this.maxSapCharges;
    this.updateSapVisuals();
    return true;
  }

  public refillSapFull(): void {
    this.sapCharges = this.maxSapCharges;
    this.updateSapVisuals();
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

  public getCatchRadius(bonusMeters = 0): number {
    if (this.sapCharges <= 0) return 0;
    const freshness = this.sapCharges / Math.max(1, this.maxSapCharges);
    return 0.62 + freshness * 0.34 + bonusMeters;
  }

  public getNoiseFactor(): number {
    if (this.lungeTimer > 0) return 1.55 * this.noiseMult;
    if (this.focusActive) return 0.18 * this.noiseMult;
    if (this.speed < 0.15) return 0.15 * this.noiseMult;
    if (this.stance === 'crouch') return 0.28 * this.noiseMult;
    if (this.stance === 'walk') return 0.72 * this.noiseMult;
    return 1.45 * this.noiseMult;
  }

  public getStickTipWorldPosition(out = this.tmpTipPos): THREE.Vector3 {
    this.sapTipMesh.getWorldPosition(out);
    return out;
  }

  private updateSapVisuals(): void {
    const ratio = this.sapCharges / Math.max(1, this.maxSapCharges);
    if (this.sapCharges <= 0) {
      this.sapTipMesh.scale.setScalar(0.55);
      this.sapTipMat.color.setHex(0x786248);
      this.sapTipMat.emissive.setHex(0x2a1f14);
      this.sapTipMat.emissiveIntensity = 0.05;
      this.sapTipMat.roughness = 0.85;
    } else {
      this.sapTipMesh.scale.setScalar(0.75 + ratio * 0.45);
      this.sapTipMat.color.setHex(0xf7b733);
      this.sapTipMat.emissive.setHex(0xffa820);
      this.sapTipMat.emissiveIntensity = 0.4 + ratio * 1.15;
      this.sapTipMat.roughness = 0.18 - ratio * 0.13;
    }
  }

  public update(
    dt: number,
    input: InputState,
    cameraYaw: number,
    cameraPitch = 0,
    aimedTargetPos: THREE.Vector3 | null = null,
    onSwingHitWindow: () => void = () => {},
  ): void {
    if (this.bushSnagCooldown > 0) this.bushSnagCooldown -= dt;
    if (this.lungeCooldown > 0) this.lungeCooldown = Math.max(0, this.lungeCooldown - dt);
    if (this.caughtShowTimer > 0) {
      this.caughtShowTimer -= dt;
      this.caughtPreviewMesh.rotation.z = Math.sin(this.caughtShowTimer * 45) * 0.3;
      if (this.caughtShowTimer <= 0) this.caughtPreviewMesh.visible = false;
    }

    if (this.lungeTimer > 0) {
      this.lungeTimer = Math.max(0, this.lungeTimer - dt);
      const t = this.lungeTimer / this.lungeDuration; // 1 -> 0
      const burstSpeed = (11.8 * t + 3.2) * this.runSpeedMult;
      this.position.x += this.lungeDirX * burstSpeed * dt;
      this.position.z += this.lungeDirZ * burstSpeed * dt;
      this.speed = burstSpeed;
    }

    const moving = input.magnitude > 0.06 && this.dipTimer <= 0 && this.lungeTimer <= 0;
    this.stance = this.focusActive ? 'crouch' : input.stance;

    const maxSpeed = this.focusActive
      ? 1.55 * this.crouchSpeedMult
      : this.stance === 'crouch'
        ? 2.25 * this.crouchSpeedMult
        : this.stance === 'run'
          ? 6.45 * this.runSpeedMult
          : 4.05 * Math.sqrt(this.runSpeedMult);
    if (this.lungeTimer <= 0) {
      const targetSpeed = moving ? maxSpeed * input.magnitude : 0;
      this.speed = THREE.MathUtils.lerp(this.speed, targetSpeed, 1 - Math.exp(-12 * dt));
    }

    if (moving) {
      const sin = Math.sin(cameraYaw);
      const cos = Math.cos(cameraYaw);
      const moveWorldX = input.moveX * cos + input.moveZ * sin;
      const moveWorldZ = -input.moveX * sin + input.moveZ * cos;
      const len = Math.hypot(moveWorldX, moveWorldZ) || 1;
      const nx = moveWorldX / len;
      const nz = moveWorldZ / len;

      this.position.x += nx * this.speed * dt;
      this.position.z += nz * this.speed * dt;
      if (!this.focusActive) {
        this.facingAngle = Math.atan2(nx, nz);
      }
    }
    if (this.focusActive) {
      if (aimedTargetPos) {
        // Soft auto-aim ONLY toward the specific dragonfly locked under the center reticle
        this.facingAngle = Math.atan2(
          aimedTargetPos.x - this.position.x,
          aimedTargetPos.z - this.position.z,
        );
      } else {
        // No dragonfly aimed at -> follow camera forward manually
        this.facingAngle = Math.atan2(-Math.sin(cameraYaw), -Math.cos(cameraYaw));
      }
    } else if (!moving && this.dipTimer <= 0 && this.lungeTimer <= 0) {
      // Gently turn boy & lidi to align with free 360° camera aim dot in front of him
      const aimForward = Math.atan2(-Math.sin(cameraYaw), -Math.cos(cameraYaw));
      const diffAim = Math.atan2(
        Math.sin(aimForward - this.facingAngle),
        Math.cos(aimForward - this.facingAngle),
      );
      this.facingAngle += diffAim * (1 - Math.exp(-6.5 * dt));
    }

    const angleDiff = Math.atan2(
      Math.sin(this.facingAngle - this.bodyPivot.rotation.y),
      Math.cos(this.facingAngle - this.bodyPivot.rotation.y),
    );
    this.bodyPivot.rotation.y += angleDiff * (1 - Math.exp(-12 * dt));

    let swingArc = 0;
    if (this.swingTimer > 0) {
      this.swingTimer -= dt;
      const p = 1 - Math.max(0, this.swingTimer) / this.swingDuration;
      swingArc = Math.sin(p * Math.PI);
      if (!this.swingHitWindowFired && p >= 0.42) {
        this.swingHitWindowFired = true;
        onSwingHitWindow();
      }
    }

    if (this.dipTimer > 0) {
      this.dipTimer -= dt;
      this.sapThreadMesh.visible = this.dipTimer > 0.12;
    } else {
      this.sapThreadMesh.visible = false;
    }

    if (this.glbMixer && this.glbModel) {
      if (this.dipTimer > 0) {
        this.playGlbClip('dip', 0.16, 1.35);
      } else if (this.swingTimer > 0) {
        this.playGlbClip('swing', 0.08, 2.2);
      } else if (this.speed > 0.25) {
        if (this.stance === 'crouch') {
          this.playGlbClip(this.glbActions.crouchwalk ? 'crouchwalk' : 'sneak', 0.2, 1.0);
        } else if (this.stance === 'run') {
          this.playGlbClip('run', 0.16, 1.05);
        } else {
          this.playGlbClip('walk', 0.2, 1.02);
        }
      } else {
        this.playGlbClip(
          this.stance === 'crouch' || this.focusActive ? 'sneak' : 'idle',
          0.22,
          this.stance === 'crouch' || this.focusActive ? 0.15 : 1.0,
        );
      }
      this.glbMixer.update(dt);

      if (this.rightHandBone) {
        const wScale = new THREE.Vector3();
        this.rightHandBone.getWorldScale(wScale);
        const inv = wScale.x > 0.0001 ? 1 / wScale.x : 1;
        this.stickGroup.scale.setScalar(inv);
        const focusExtend = this.focusActive ? -0.35 : 0;
        const targetAimPitch = this.focusActive ? cameraPitch : cameraPitch * 0.35;
        this.aimPitch = THREE.MathUtils.lerp(this.aimPitch, targetAimPitch, 1 - Math.exp(-10 * dt));
        this.stickGroup.rotation.set(
          -0.95 + focusExtend + this.aimPitch * 0.72 - swingArc * 0.55 + (this.dipTimer > 0 ? 0.25 : 0),
          0.18 + swingArc * 0.20,
          0.12,
        );
      }
    } else {
      this.breathPhase += dt * 2.4;
      this.rig.torsoGroup.scale.y = 1 + Math.sin(this.breathPhase) * 0.012;
      if (this.blinkDuration > 0) {
        this.blinkDuration -= dt;
        this.rig.eyelids.forEach((l) => (l.visible = true));
      } else {
        this.rig.eyelids.forEach((l) => (l.visible = false));
        this.blinkTimer -= dt;
        if (this.blinkTimer <= 0) {
          this.blinkTimer = 3.0 + Math.random() * 2.4;
          this.blinkDuration = 0.12;
        }
      }
      const strideRate = this.stance === 'run' ? 12.5 : this.stance === 'crouch' ? 5.2 : 8.4;
      if (this.speed > 0.2) this.walkPhase += dt * strideRate;
      const swingLeg = this.speed > 0.2 ? Math.sin(this.walkPhase) * 0.45 : 0;
      this.rig.leftLeg.rotation.x = swingLeg;
      this.rig.rightLeg.rotation.x = -swingLeg;
      const targetAimPitch = this.focusActive ? cameraPitch : cameraPitch * 0.35;
      this.aimPitch = THREE.MathUtils.lerp(this.aimPitch, targetAimPitch, 1 - Math.exp(-10 * dt));
      this.rig.rightArm.rotation.x = -0.55 + this.aimPitch * 0.72 - swingArc * 0.9;
    }

    // Stealth awareness ring
    const ringMat = this.noiseRingMesh.material as THREE.MeshBasicMaterial;
    const noiseScale = this.focusActive
      ? 0.92
      : this.speed < 0.2
        ? 0.85
        : this.stance === 'crouch'
          ? 1.1
          : this.stance === 'run'
            ? 2.45
            : 1.55;
    this.noiseRingMesh.scale.setScalar(THREE.MathUtils.lerp(this.noiseRingMesh.scale.x, noiseScale, dt * 8));
    if (this.focusActive) {
      ringMat.color.setHex(0xfbbf24);
      ringMat.opacity = 0.45;
    } else if (this.stance === 'crouch') {
      ringMat.color.setHex(0x2dd4bf);
      ringMat.opacity = 0.26;
    } else if (this.stance === 'run') {
      ringMat.color.setHex(0xf97316);
      ringMat.opacity = 0.42;
    } else {
      ringMat.color.setHex(0xfef08a);
      ringMat.opacity = 0.20;
    }
  }
}
