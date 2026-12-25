import * as THREE from 'three';
import type { AudioManager } from './AudioManager';
import type { Environment } from './Environment';
import type { Player } from './Player';
import type { PostProcessingPipeline } from './PostProcessingPipeline';
import { downloadAnalogPhoto } from './ShareCard';
import { SPECIES_BALANCE, TREE_POS } from './types';

/**
 * Owns camera rigging, menu golden-hour orbit, chase/focus/portrait FOV interpolation,
 * screen-space projection for floating score popups, and 1997 analog photo capture.
 */
const MIN_PITCH = -1.12; // ~-64 deg looking steeply UP (mendongak ke atas)
const MAX_PITCH = 1.05;  // ~+60 deg looking steeply DOWN (menunduk ke bawah)

export class CameraPhotoController {
  public cameraYaw = 0;
  public cameraPitch = 0;
  public targetYaw = 0;
  public targetPitch = 0;
  public portraitCam = false;

  private customCamOverride: { pos: THREE.Vector3; look: THREE.Vector3 } | null = null;
  private manualLookTimer = 0;
  private trauma = 0;
  private shakeClock = 0;
  private fovKick = 0;
  public reduceShake = false;
  public readonly camPos = new THREE.Vector3(0, 4.0, 11.4);
  public readonly camLookAt = new THREE.Vector3(0, 1.0, 5.5);
  private readonly desiredCamPos = new THREE.Vector3();
  private readonly desiredLookAt = new THREE.Vector3();
  private readonly projVec = new THREE.Vector3();

  public reset(): void {
    this.cameraYaw = 0;
    this.cameraPitch = 0;
    this.targetYaw = 0;
    this.targetPitch = 0;
    this.portraitCam = false;
    this.customCamOverride = null;
    this.manualLookTimer = 0;
    this.trauma = 0;
    this.fovKick = 0;
  }

  public addTrauma(amount: number): void {
    this.trauma = Math.min(1.0, this.trauma + Math.max(0, amount));
  }

  public addFovKick(deg: number): void {
    this.fovKick = THREE.MathUtils.clamp(this.fovKick + deg, -8, 12);
  }

  public decayUnscaledFeel(realDt: number): void {
    if (this.trauma > 0) {
      this.trauma = Math.max(0, this.trauma - 2.4 * realDt);
      this.shakeClock += realDt * 34.0;
    }
    if (Math.abs(this.fovKick) > 0.01) {
      this.fovKick = THREE.MathUtils.lerp(this.fovKick, 0, 1 - Math.exp(-9.0 * realDt));
      if (Math.abs(this.fovKick) <= 0.02) this.fovKick = 0;
    }
  }

  public applyLookDelta(yawDelta: number, pitchDelta: number): void {
    this.targetYaw += yawDelta;
    this.targetPitch = THREE.MathUtils.clamp(this.targetPitch + pitchDelta, MIN_PITCH, MAX_PITCH);
    if (Math.abs(yawDelta) > 0.0004 || Math.abs(pitchDelta) > 0.0004) {
      this.manualLookTimer = 2.0;
    }
  }

  public togglePortrait(): boolean {
    this.portraitCam = !this.portraitCam;
    this.customCamOverride = null;
    return this.portraitCam;
  }

  public setPortrait(on: boolean): void {
    this.portraitCam = on;
    this.customCamOverride = null;
  }

  public setCustomOverride(
    px: number,
    py: number,
    pz: number,
    lx: number,
    ly: number,
    lz: number,
    camera: THREE.PerspectiveCamera,
  ): void {
    this.customCamOverride = {
      pos: new THREE.Vector3(px, py, pz),
      look: new THREE.Vector3(lx, ly, lz),
    };
    camera.position.set(px, py, pz);
    camera.lookAt(lx, ly, lz);
  }

  public clearCustomOverride(): void {
    this.customCamOverride = null;
  }

  public updateMenuOrbit(elapsedTime: number, camera: THREE.PerspectiveCamera): void {
    const orbit = Math.sin(elapsedTime * 0.14) * 0.52;
    camera.position.set(
      Math.sin(orbit) * 14.5 - 1.5,
      5.2 + Math.sin(elapsedTime * 0.35) * 0.35,
      14.5 + Math.cos(orbit) * 3.5,
    );
    camera.lookAt(0.5, 1.5, -4.5);
  }

  public updatePlayingCamera(
    dt: number,
    camera: THREE.PerspectiveCamera,
    player: Player,
    env: Environment,
    post: PostProcessingPipeline,
    focusActive: boolean,
    nearTree: boolean,
    lockedTargetPos: THREE.Vector3 | null = null,
    moveX = 0,
    moveZ = 0,
  ): void {
    if (this.manualLookTimer > 0) {
      this.manualLookTimer = Math.max(0, this.manualLookTimer - dt);
    }
    if (this.customCamOverride) {
      camera.position.copy(this.customCamOverride.pos);
      camera.lookAt(this.customCamOverride.look);
      post.setDofTarget(false, 6.0);
      return;
    }

    const p = player.position;
    // Widen vertical FOV slightly on narrow portrait phones so the kampung & trees breathe!
    const portraitFactor = camera.aspect < 0.78 ? THREE.MathUtils.clamp((0.78 - camera.aspect) / 0.34, 0, 1) : 0;
    let targetFov = 50 + portraitFactor * 11;
    let isManualSphericalLook = false;

    if (this.portraitCam) {
      targetFov = 38 + portraitFactor * 6;
      const faceYaw = player.getFacingAngle();
      this.desiredCamPos.set(
        p.x + Math.sin(faceYaw) * 1.9,
        p.y + 1.1,
        p.z + Math.cos(faceYaw) * 1.9,
      );
      this.desiredLookAt.set(p.x, p.y + 0.92, p.z);
      post.setDofTarget(true, 1.9);
    } else if (focusActive) {
      targetFov = 50 + portraitFactor * 8 + SPECIES_BALANCE.focusMechanic.fovZoomDeltaDeg;
      if (lockedTargetPos) {
        // Active lock-on: smoothly orient behind the player and look DIRECTLY at the dragonfly
        const dx = lockedTargetPos.x - p.x;
        const dz = lockedTargetPos.z - p.z;
        const aimYaw = Math.atan2(-dx, -dz);
        const targetYawDiff = Math.atan2(
          Math.sin(aimYaw - this.targetYaw),
          Math.cos(aimYaw - this.targetYaw),
        );
        const lockTrackAlpha = 1 - Math.exp(-15 * dt);
        this.targetYaw += targetYawDiff * lockTrackAlpha;

        const lookDy = lockedTargetPos.y - (p.y + 1.28);
        const horiz = Math.max(0.5, Math.hypot(dx, dz));
        const aimPitch = THREE.MathUtils.clamp(-Math.atan2(lookDy, horiz), MIN_PITCH, MAX_PITCH);
        this.targetPitch = THREE.MathUtils.lerp(this.targetPitch, aimPitch, lockTrackAlpha);

        const dampLock = 1 - Math.exp(-16 * dt);
        const yawDiff = Math.atan2(
          Math.sin(this.targetYaw - this.cameraYaw),
          Math.cos(this.targetYaw - this.cameraYaw),
        );
        this.cameraYaw += yawDiff * dampLock;
        this.cameraPitch = THREE.MathUtils.lerp(this.cameraPitch, this.targetPitch, dampLock);

        const cosP = Math.cos(this.cameraPitch);
        const sinP = Math.sin(this.cameraPitch);
        const horizFwdX = -Math.sin(this.cameraYaw);
        const horizFwdZ = -Math.cos(this.cameraYaw);
        const rightX = Math.cos(this.cameraYaw);
        const rightZ = -Math.sin(this.cameraYaw);
        const lookDirX = horizFwdX * cosP;
        const lookDirY = -sinP;
        const lookDirZ = horizFwdZ * cosP;

        const shoulderX = p.x + rightX * 0.48;
        const shoulderY = p.y + 1.28;
        const shoulderZ = p.z + rightZ * 0.48;
        this.desiredCamPos.set(
          shoulderX - lookDirX * 2.45,
          shoulderY - lookDirY * 2.45,
          shoulderZ - lookDirZ * 2.45,
        );
        const minCamY = env.getWalkableHeight(this.desiredCamPos.x, this.desiredCamPos.z) + 0.34;
        if (this.desiredCamPos.y < minCamY) this.desiredCamPos.y = minCamY;
        this.desiredLookAt.copy(lockedTargetPos);
      } else {
        isManualSphericalLook = true;
        const dampAim = 1 - Math.exp(-9.5 * dt);
        const yawDiff = Math.atan2(
          Math.sin(this.targetYaw - this.cameraYaw),
          Math.cos(this.targetYaw - this.cameraYaw),
        );
        this.cameraYaw += yawDiff * dampAim;
        this.cameraPitch = THREE.MathUtils.lerp(this.cameraPitch, this.targetPitch, dampAim);

        const cosP = Math.cos(this.cameraPitch);
        const sinP = Math.sin(this.cameraPitch);
        const horizFwdX = -Math.sin(this.cameraYaw);
        const horizFwdZ = -Math.cos(this.cameraYaw);
        const rightX = Math.cos(this.cameraYaw);
        const rightZ = -Math.sin(this.cameraYaw);
        const lookDirX = horizFwdX * cosP;
        const lookDirY = -sinP;
        const lookDirZ = horizFwdZ * cosP;

        const shoulderX = p.x + rightX * 0.48;
        const shoulderY = p.y + 1.28;
        const shoulderZ = p.z + rightZ * 0.48;
        this.desiredCamPos.set(
          shoulderX - lookDirX * 2.45,
          shoulderY - lookDirY * 2.45,
          shoulderZ - lookDirZ * 2.45,
        );
        const minCamY = env.getWalkableHeight(this.desiredCamPos.x, this.desiredCamPos.z) + 0.34;
        if (this.desiredCamPos.y < minCamY) this.desiredCamPos.y = minCamY;
        this.desiredLookAt.set(
          this.desiredCamPos.x + lookDirX * 8.0,
          this.desiredCamPos.y + lookDirY * 8.0,
          this.desiredCamPos.z + lookDirZ * 8.0,
        );
      }
      post.setDofTarget(true, 3.2);
    } else if (player.isDipping() && nearTree) {
      targetFov = 44 + portraitFactor * 8;
      const angle = Math.atan2(p.x - TREE_POS.x, p.z - TREE_POS.z);
      this.desiredCamPos.set(
        p.x + Math.sin(angle + 0.5) * 3.0,
        p.y + 1.4,
        p.z + Math.cos(angle + 0.5) * 3.0,
      );
      this.desiredLookAt.set(TREE_POS.x, p.y + 1.05, TREE_POS.z);
      post.setDofTarget(true, 3.0);
    } else {
      isManualSphericalLook = true;
      const isTouch = document.body.classList.contains('is-touch');
      const backingStraightUp = moveZ > 0.55 && Math.abs(moveX) < 0.25;
      // Only auto-recenter behind the boy on touch devices; desktop gets free 360° cursor aim!
      if (isTouch && this.manualLookTimer <= 0 && player.speed > 0.25 && !backingStraightUp) {
        const behindYaw = player.getFacingAngle() + Math.PI;
        const behindDiff = Math.atan2(
          Math.sin(behindYaw - this.targetYaw),
          Math.cos(behindYaw - this.targetYaw),
        );
        this.targetYaw += behindDiff * (1 - Math.exp(-2.2 * dt));
        this.targetPitch = THREE.MathUtils.lerp(this.targetPitch, 0.06, 1 - Math.exp(-0.65 * dt));
      }

      const dampChase = 1 - Math.exp(-11.5 * dt);
      const yawDiff = this.targetYaw - this.cameraYaw;
      this.cameraYaw += yawDiff * dampChase;
      this.cameraPitch = THREE.MathUtils.lerp(this.cameraPitch, this.targetPitch, dampChase);

      const crouchOffset = player.stance === 'crouch' ? -0.42 : 0;
      const dist = (player.stance === 'crouch' ? 3.4 : 4.0) + portraitFactor * 0.65;
      const cosP = Math.cos(this.cameraPitch);
      const sinP = Math.sin(this.cameraPitch);
      const horizFwdX = -Math.sin(this.cameraYaw);
      const horizFwdZ = -Math.cos(this.cameraYaw);
      const rightX = Math.cos(this.cameraYaw);
      const rightZ = -Math.sin(this.cameraYaw);
      const lookDirX = horizFwdX * cosP;
      const lookDirY = -sinP;
      const lookDirZ = horizFwdZ * cosP;

      // Subtle right-shoulder offset so center (50%, 50%) aim dot sits in open space right in front of the boy!
      const rightOffset = 0.38;
      const pivotX = p.x + rightX * rightOffset;
      const pivotY = p.y + 1.36 + crouchOffset;
      const pivotZ = p.z + rightZ * rightOffset;
      this.desiredCamPos.set(
        pivotX - lookDirX * dist,
        pivotY - lookDirY * dist,
        pivotZ - lookDirZ * dist,
      );
      const minCamY = env.getWalkableHeight(this.desiredCamPos.x, this.desiredCamPos.z) + 0.38;
      if (this.desiredCamPos.y < minCamY) this.desiredCamPos.y = minCamY;
      this.desiredLookAt.set(
        this.desiredCamPos.x + lookDirX * (dist + 3.2),
        this.desiredCamPos.y + lookDirY * (dist + 3.2),
        this.desiredCamPos.z + lookDirZ * (dist + 3.2),
      );
      post.setDofTarget(false, 6.0);
    }

    const fovNext = THREE.MathUtils.lerp(camera.fov, targetFov + this.fovKick, 1 - Math.exp(-10 * dt));
    if (Math.abs(fovNext - camera.fov) > 0.02) {
      camera.fov = fovNext;
      camera.updateProjectionMatrix();
    }

    if (focusActive && lockedTargetPos) {
      const camPosAlpha = 1 - Math.exp(-11 * dt);
      const lookAtAlpha = 1 - Math.exp(-95 * dt);
      this.camPos.lerp(this.desiredCamPos, camPosAlpha);
      this.camLookAt.lerp(this.desiredLookAt, lookAtAlpha);
    } else if (focusActive) {
      const alpha = 1 - Math.exp(-10.5 * dt);
      this.camPos.lerp(this.desiredCamPos, alpha);
      this.camLookAt.lerp(this.desiredLookAt, alpha);
    } else {
      const alpha = 1 - Math.exp(-6.8 * dt);
      this.camPos.lerp(this.desiredCamPos, alpha);
      this.camLookAt.lerp(this.desiredLookAt, alpha);
    }

    const groundAtCam = env.getWalkableHeight(this.camPos.x, this.camPos.z) + 0.34;
    if (this.camPos.y < groundAtCam) {
      const lift = groundAtCam - this.camPos.y;
      this.camPos.y = groundAtCam;
      if (isManualSphericalLook) {
        this.camLookAt.y += lift;
      }
    }

    camera.position.copy(this.camPos);
    if (!this.reduceShake && this.trauma > 0.001) {
      const shake = this.trauma * this.trauma;
      const ox = Math.sin(this.shakeClock * 1.7) * 0.14 * shake;
      const oy = Math.sin(this.shakeClock * 2.3) * 0.11 * shake;
      const oz = Math.cos(this.shakeClock * 1.9) * 0.08 * shake;
      camera.position.x += ox;
      camera.position.y += oy;
      camera.position.z += oz;
    }
    camera.lookAt(this.camLookAt);
    if (!this.reduceShake && this.trauma > 0.001) {
      const shake = this.trauma * this.trauma;
      camera.rotation.z += Math.sin(this.shakeClock * 1.3) * 0.032 * shake;
    }
  }

  public projectToScreen(worldPos: THREE.Vector3, camera: THREE.PerspectiveCamera): { x: number; y: number } {
    this.projVec.copy(worldPos).project(camera);
    const x = (this.projVec.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-this.projVec.y * 0.5 + 0.5) * window.innerHeight;
    return {
      x: Math.min(window.innerWidth - 80, Math.max(80, x)),
      y: Math.min(window.innerHeight - 100, Math.max(100, y)),
    };
  }

  public captureAnalogPhoto(
    renderer: THREE.WebGLRenderer,
    audio: AudioManager,
    renderSync: () => void,
  ): string | null {
    try {
      audio.playCameraShutter();
      renderSync();
      return downloadAnalogPhoto(renderer.domElement);
    } catch (err) {
      console.warn('[CameraPhotoController] Failed to capture photo:', err);
      return null;
    }
  }
}
