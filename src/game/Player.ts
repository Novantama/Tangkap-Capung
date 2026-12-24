import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MAX_SAP_CHARGES, type InputState, type MovementStance } from './types';

function colorizeGeo(geo: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const nonIndexed = geo.index ? geo.toNonIndexed() : geo.clone();
  const count = nonIndexed.attributes.position.count;
  const col = new THREE.Color(hex);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }
  nonIndexed.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  nonIndexed.deleteAttribute('uv');
  return nonIndexed;
}

export class Player {
  public readonly group = new THREE.Group();
  public readonly position = this.group.position;
  public stance: MovementStance = 'walk';
  public sapCharges = MAX_SAP_CHARGES;
  public speed = 0;

  // Articulated procedural rig (auto-swapped if Blender child.glb is loaded)
  private bodyPivot = new THREE.Group();
  private proceduralRoot = new THREE.Group();
  private headGroup = new THREE.Group();
  private leftLeg = new THREE.Group();
  private rightLeg = new THREE.Group();
  private leftArm = new THREE.Group();
  private rightArm = new THREE.Group();
  private stickPivot = new THREE.Group();
  private sapTipMesh!: THREE.Mesh;
  private sapThreadMesh!: THREE.Mesh;
  private sapTipMat!: THREE.MeshPhysicalMaterial;
  private noiseRingMesh!: THREE.Mesh;

  // Optional Fase 2 Blender GLB AnimationMixer
  private glbMixer: THREE.AnimationMixer | null = null;
  private glbActions: Record<string, THREE.AnimationAction> = {};
  private activeGlbAction: string | null = null;
  private glbStickTip: THREE.Object3D | null = null;

  private walkPhase = 0;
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
    this.bodyPivot.add(this.proceduralRoot);
    this.buildCharacterMesh();
    this.updateSapVisuals();
  }

  /**
   * Fase 2 hook: replaces procedural body with an exported Blender 4.x SkinnedMesh GLB
   * while preserving all gameplay physics, sap dipping, and swing hit windows.
   */
  public attachGLBModel(gltf: GLTF): void {
    const model = gltf.scene;
    model.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
      if (obj.name.toLowerCase().includes('sticktip')) {
        this.glbStickTip = obj;
      }
    });

    this.proceduralRoot.visible = false;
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

  private buildCharacterMesh(): void {
    const sharedBodyMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.72,
    });

    // 1. Merged Leg + Sandal geometry (1 draw call per leg instead of 2)
    const makeLegMesh = (): THREE.Mesh => {
      const leg = colorizeGeo(new THREE.CapsuleGeometry(0.11, 0.36, 4, 8).translate(0, -0.22, 0), 0xe6a87c);
      const sandal = colorizeGeo(new THREE.BoxGeometry(0.18, 0.06, 0.32).translate(0, -0.47, 0.04), 0x38bdf8);
      const merged = mergeGeometries([leg, sandal]);
      const mesh = new THREE.Mesh(merged, sharedBodyMat);
      mesh.castShadow = true;
      return mesh;
    };

    this.leftLeg.position.set(-0.16, 0.52, 0);
    this.leftLeg.add(makeLegMesh());
    this.rightLeg.position.set(0.16, 0.52, 0);
    this.rightLeg.add(makeLegMesh());
    this.proceduralRoot.add(this.leftLeg, this.rightLeg);

    // 2. Merged Shorts + Teal T-Shirt Torso (1 draw call instead of 2)
    const shorts = colorizeGeo(new THREE.CylinderGeometry(0.27, 0.3, 0.32, 10).translate(0, 0.62, 0), 0x4b3f35);
    const shirt = colorizeGeo(new THREE.CapsuleGeometry(0.26, 0.36, 6, 10).translate(0, 1.02, 0), 0x0f8b8d);
    const torsoMesh = new THREE.Mesh(mergeGeometries([shorts, shirt]), sharedBodyMat);
    torsoMesh.castShadow = true;
    this.proceduralRoot.add(torsoMesh);

    // 3. Merged Head + Hair + Eyes + Red Cap + Brim (1 draw call instead of 6!)
    this.headGroup.position.set(0, 1.48, 0);
    const headParts = [
      colorizeGeo(new THREE.SphereGeometry(0.27, 12, 10), 0xe6a87c),
      colorizeGeo(
        new THREE.SphereGeometry(0.28, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55).translate(0, 0.03, 0),
        0x231a16,
      ),
      colorizeGeo(new THREE.SphereGeometry(0.032, 6, 6).translate(-0.09, 0.02, 0.24), 0x1a120e),
      colorizeGeo(new THREE.SphereGeometry(0.032, 6, 6).translate(0.09, 0.02, 0.24), 0x1a120e),
      colorizeGeo(
        new THREE.SphereGeometry(0.29, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5).translate(0, 0.06, 0),
        0xd93829,
      ),
      colorizeGeo(
        new THREE.CylinderGeometry(0.27, 0.3, 0.04, 12, 1, false, -0.9, 1.8)
          .rotateX(0.12)
          .translate(0, 0.08, 0.17),
        0xd93829,
      ),
    ];
    const headMesh = new THREE.Mesh(mergeGeometries(headParts), sharedBodyMat);
    headMesh.castShadow = true;
    this.headGroup.add(headMesh);
    this.proceduralRoot.add(this.headGroup);

    // 4. Arms
    const armGeo = colorizeGeo(new THREE.CapsuleGeometry(0.085, 0.34, 4, 8).translate(0, -0.18, 0), 0xe6a87c);
    this.leftArm.position.set(-0.33, 1.2, 0);
    this.leftArm.add(new THREE.Mesh(armGeo, sharedBodyMat));
    this.proceduralRoot.add(this.leftArm);

    this.rightArm.position.set(0.33, 1.2, 0);
    this.rightArm.add(new THREE.Mesh(armGeo, sharedBodyMat));
    this.proceduralRoot.add(this.rightArm);

    // 5. Bamboo Stick (Lidi Bambu) + Sticky Jackfruit Sap
    this.stickPivot.position.set(0, -0.35, 0.08);
    this.rightArm.add(this.stickPivot);

    const stickLen = 2.25;
    const stickGeo = new THREE.CylinderGeometry(0.015, 0.028, stickLen, 6);
    stickGeo.rotateX(Math.PI / 2);
    const stickMat = new THREE.MeshStandardMaterial({ color: 0xc2a25d, roughness: 0.65 });
    const stickMesh = new THREE.Mesh(stickGeo, stickMat);
    stickMesh.position.z = stickLen * 0.5 - 0.15;
    this.stickPivot.add(stickMesh);

    // Glowing Jackfruit Sap (MeshPhysicalMaterial: clearcoat 1.0, IOR 1.48 + selective bloom glow!)
    this.sapTipMat = new THREE.MeshPhysicalMaterial({
      color: 0xf59e0b,
      emissive: 0xffa822,
      emissiveIntensity: 1.35,
      roughness: 0.06,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      ior: 1.48,
      transmission: 0.25,
    });
    this.sapTipMesh = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), this.sapTipMat);
    this.sapTipMesh.position.set(0, 0, stickLen - 0.15);
    this.sapTipMesh.scale.set(0.85, 0.85, 1.45);
    this.stickPivot.add(this.sapTipMesh);

    this.sapThreadMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.025, 0.45, 6),
      this.sapTipMat,
    );
    this.sapThreadMesh.position.set(0, -0.22, stickLen - 0.15);
    this.sapThreadMesh.visible = false;
    this.stickPivot.add(this.sapThreadMesh);

    // Subtle ground stealth/noise ring
    const noiseGeo = new THREE.RingGeometry(0.45, 0.53, 32);
    noiseGeo.rotateX(-Math.PI / 2);
    const noiseMat = new THREE.MeshBasicMaterial({
      color: 0x2dd4bf,
      transparent: true,
      opacity: 0.26,
      side: THREE.DoubleSide,
    });
    this.noiseRingMesh = new THREE.Mesh(noiseGeo, noiseMat);
    this.noiseRingMesh.position.y = 0.03;
    this.group.add(this.noiseRingMesh);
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
      this.sapTipMesh.scale.set(0.85 * s, 0.85 * s, 1.35 * s);
      this.sapTipMat.color.setHex(0xf59e0b);
      this.sapTipMat.emissive.setHex(0xffa822);
      // Fresh sap (>3 charges) gently crosses bloom threshold for Unreal-style amber glow!
      this.sapTipMat.emissiveIntensity = 0.4 + ratio * 1.15;
      this.sapTipMat.roughness = 0.24 - ratio * 0.18;
    }
  }

  public update(
    dt: number,
    input: InputState,
    cameraYaw: number,
    clampFn: (pos: THREE.Vector3) => void,
  ): { checkCatchHit: boolean; runningInGrass: boolean } {
    if (this.bushSnagCooldown > 0) this.bushSnagCooldown -= dt;
    this.glbMixer?.update(dt);

    let checkCatchHit = false;
    let runningInGrass = false;

    if (this.dipTimer > 0) {
      this.dipTimer = Math.max(0, this.dipTimer - dt);
      const t = 1 - this.dipTimer / this.dipDuration;
      this.speed = 0;
      this.stance = 'crouch';
      this.bodyPivot.rotation.y = this.lerpAngle(this.bodyPivot.rotation.y, this.facingAngle, 12 * dt);
      this.bodyPivot.position.y = -0.14 * Math.sin(t * Math.PI);
      this.rightArm.rotation.x = -0.85 - Math.sin(t * Math.PI * 2) * 0.22;
      this.stickPivot.rotation.x = -0.15;
      this.sapThreadMesh.visible = t > 0.25 && t < 0.88;
      this.sapThreadMesh.scale.y = 0.5 + Math.sin(t * Math.PI) * 1.4;
      this.playGlbClip('dip');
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

    this.bodyPivot.rotation.y = this.lerpAngle(
      this.bodyPivot.rotation.y,
      this.facingAngle,
      Math.min(1, dt * 12),
    );

    const crouchOffset = this.stance === 'crouch' ? -0.2 : 0;
    const forwardLean =
      this.stance === 'crouch' ? 0.28 : this.stance === 'run' ? 0.18 : 0.04;

    if (this.speed > 0.15) {
      const freq = this.stance === 'crouch' ? 6.5 : this.stance === 'run' ? 13.5 : 9.2;
      this.walkPhase += dt * freq;
      const stride = this.stance === 'crouch' ? 0.35 : this.stance === 'run' ? 0.85 : 0.55;

      this.leftLeg.rotation.x = Math.sin(this.walkPhase) * stride;
      this.rightLeg.rotation.x = -Math.sin(this.walkPhase) * stride;
      this.leftArm.rotation.x = -Math.sin(this.walkPhase) * stride * 0.7;
      this.bodyPivot.position.y =
        crouchOffset +
        Math.abs(Math.sin(this.walkPhase)) * (this.stance === 'crouch' ? 0.035 : 0.075);
      this.playGlbClip(this.stance);
    } else {
      this.leftLeg.rotation.x = THREE.MathUtils.lerp(this.leftLeg.rotation.x, 0, dt * 10);
      this.rightLeg.rotation.x = THREE.MathUtils.lerp(this.rightLeg.rotation.x, 0, dt * 10);
      this.leftArm.rotation.x = THREE.MathUtils.lerp(this.leftArm.rotation.x, 0, dt * 10);
      this.bodyPivot.position.y = THREE.MathUtils.lerp(this.bodyPivot.position.y, crouchOffset, dt * 10);
      this.playGlbClip('idle');
    }

    this.bodyPivot.rotation.x = THREE.MathUtils.lerp(this.bodyPivot.rotation.x, forwardLean, dt * 10);

    if (this.swingTimer > 0) {
      this.swingTimer = Math.max(0, this.swingTimer - dt);
      const p = 1 - this.swingTimer / this.swingDuration;
      const thrust = Math.sin(p * Math.PI);
      this.rightArm.rotation.x = -0.55 - thrust * 0.65;
      this.rightArm.rotation.z = -0.18 * thrust;
      this.stickPivot.rotation.x = -0.1 + thrust * 0.35;
      this.playGlbClip('swing');

      if (p >= 0.35 && p <= 0.75 && !this.swingHitWindowFired) {
        this.swingHitWindowFired = true;
        checkCatchHit = true;
      }
    } else {
      const holdAngle = this.stance === 'crouch' ? -0.68 : -0.45;
      this.rightArm.rotation.x = THREE.MathUtils.lerp(this.rightArm.rotation.x, holdAngle, dt * 10);
      this.rightArm.rotation.z = THREE.MathUtils.lerp(this.rightArm.rotation.z, 0, dt * 10);
      this.stickPivot.rotation.x = THREE.MathUtils.lerp(
        this.stickPivot.rotation.x,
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
      mat.opacity = 0.25;
    } else if (this.stance === 'run') {
      mat.color.setHex(0xf87171);
      mat.opacity = 0.42;
    } else {
      mat.color.setHex(0xfbbf24);
      mat.opacity = 0.2;
    }
  }

  private lerpAngle(a: number, b: number, t: number): number {
    let diff = b - a;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return a + diff * t;
  }
}
