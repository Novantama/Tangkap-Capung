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
export class CameraPhotoController {
  public cameraYaw = 0;
  public cameraPitch = 0;
  public portraitCam = false;

  private customCamOverride: { pos: THREE.Vector3; look: THREE.Vector3 } | null = null;
  private manualLookTimer = 0;
  public readonly camPos = new THREE.Vector3(0, 4.0, 11.4);
  public readonly camLookAt = new THREE.Vector3(0, 1.0, 5.5);
  private readonly desiredCamPos = new THREE.Vector3();
  private readonly desiredLookAt = new THREE.Vector3();
  private readonly projVec = new THREE.Vector3();

  public reset(): void {
    this.cameraYaw = 0;
    this.cameraPitch = 0;
    this.portraitCam = false;
    this.customCamOverride = null;
    this.manualLookTimer = 0;
  }

  public applyLookDelta(yawDelta: number, pitchDelta: number): void {
    this.cameraYaw += yawDelta;
    this.cameraPitch = THREE.MathUtils.clamp(this.cameraPitch + pitchDelta, -0.45, 0.55);
    if (Math.abs(yawDelta) > 0.0005 || Math.abs(pitchDelta) > 0.0005) {
      this.manualLookTimer = 1.4;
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
        // so it stays dead-center at screen (50%, 50%) / NDC (0, 0) while moving!
        const dx = lockedTargetPos.x - p.x;
        const dz = lockedTargetPos.z - p.z;
        const aimYaw = Math.atan2(-dx, -dz);
        const yawDiff = Math.atan2(
          Math.sin(aimYaw - this.cameraYaw),
          Math.cos(aimYaw - this.cameraYaw),
        );
        this.cameraYaw += yawDiff * (1 - Math.exp(-16 * dt));

        const lookDy = lockedTargetPos.y - (p.y + 1.08);
        const horiz = Math.max(0.5, Math.hypot(dx, dz));
        const targetPitch = THREE.MathUtils.clamp(-Math.atan2(lookDy, horiz), -0.45, 0.55);
        this.cameraPitch = THREE.MathUtils.lerp(this.cameraPitch, targetPitch, 1 - Math.exp(-14 * dt));

        const fwdX = -Math.sin(this.cameraYaw);
        const fwdZ = -Math.cos(this.cameraYaw);
        const rightX = Math.cos(this.cameraYaw);
        const rightZ = -Math.sin(this.cameraYaw);
        this.desiredCamPos.set(
          p.x - fwdX * 2.55 + rightX * 0.58,
          p.y + 1.46,
          p.z - fwdZ * 2.55 + rightZ * 0.58,
        );
        this.desiredLookAt.copy(lockedTargetPos);
      } else {
        const fwdX = -Math.sin(this.cameraYaw);
        const fwdZ = -Math.cos(this.cameraYaw);
        const rightX = Math.cos(this.cameraYaw);
        const rightZ = -Math.sin(this.cameraYaw);
        const pitchSin = Math.sin(this.cameraPitch);
        this.desiredCamPos.set(
          p.x - fwdX * 2.55 + rightX * 0.58,
          p.y + 1.46 + pitchSin * 0.65,
          p.z - fwdZ * 2.55 + rightZ * 0.58,
        );
        this.desiredLookAt.set(
          p.x + fwdX * 6.0 + rightX * 0.16,
          p.y + 1.08 - pitchSin * 3.4,
          p.z + fwdZ * 6.0 + rightZ * 0.16,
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
      const backingStraightUp = moveZ > 0.55 && Math.abs(moveX) < 0.25;
      if (this.manualLookTimer <= 0 && player.speed > 0.25 && !backingStraightUp) {
        const behindYaw = player.getFacingAngle() + Math.PI;
        const yawDiff = Math.atan2(
          Math.sin(behindYaw - this.cameraYaw),
          Math.cos(behindYaw - this.cameraYaw),
        );
        this.cameraYaw += yawDiff * (1 - Math.exp(-3.4 * dt));
        this.cameraPitch = THREE.MathUtils.lerp(this.cameraPitch, 0.04, 1 - Math.exp(-1.5 * dt));
      }

      const crouchOffset = player.stance === 'crouch' ? -0.42 : 0;
      const dist = (player.stance === 'crouch' ? 3.5 : 4.2) + portraitFactor * 0.65;
      const pitchOffset = Math.sin(this.cameraPitch) * 1.45;
      this.desiredCamPos.set(
        p.x + Math.sin(this.cameraYaw) * dist,
        p.y + 1.85 + portraitFactor * 0.18 + crouchOffset + pitchOffset,
        p.z + Math.cos(this.cameraYaw) * dist,
      );
      this.desiredLookAt.set(
        p.x - Math.sin(this.cameraYaw) * 2.2,
        p.y + 1.18 - Math.sin(this.cameraPitch) * 1.1,
        p.z - Math.cos(this.cameraYaw) * 2.2,
      );
      post.setDofTarget(false, 6.0);
    }

    const fovNext = THREE.MathUtils.lerp(camera.fov, targetFov, 1 - Math.exp(-10 * dt));
    if (Math.abs(fovNext - camera.fov) > 0.02) {
      camera.fov = fovNext;
      camera.updateProjectionMatrix();
    }

    if (focusActive && lockedTargetPos) {
      const camPosAlpha = 1 - Math.exp(-16 * dt);
      const lookAtAlpha = 1 - Math.exp(-45 * dt);
      this.camPos.lerp(this.desiredCamPos, camPosAlpha);
      this.camLookAt.lerp(this.desiredLookAt, lookAtAlpha);
    } else {
      const alpha = 1 - Math.exp(-8.5 * dt);
      this.camPos.lerp(this.desiredCamPos, alpha);
      this.camLookAt.lerp(this.desiredLookAt, alpha);
    }

    const groundAtCam = env.getWalkableHeight(this.camPos.x, this.camPos.z) + 0.4;
    if (this.camPos.y < groundAtCam) this.camPos.y = groundAtCam;

    camera.position.copy(this.camPos);
    camera.lookAt(this.camLookAt);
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
