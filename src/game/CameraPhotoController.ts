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
  }

  public applyLookDelta(yawDelta: number, pitchDelta: number): void {
    this.cameraYaw += yawDelta;
    this.cameraPitch = THREE.MathUtils.clamp(this.cameraPitch + pitchDelta, -0.32, 0.52);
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
  ): void {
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
      const faceYaw = player.getFacingAngle();
      this.desiredCamPos.set(
        p.x - Math.sin(faceYaw) * 2.85 + Math.cos(faceYaw) * 0.65,
        p.y + 1.48,
        p.z - Math.cos(faceYaw) * 2.85 - Math.sin(faceYaw) * 0.65,
      );
      this.desiredLookAt.set(p.x + Math.sin(faceYaw) * 1.4, p.y + 1.0, p.z + Math.cos(faceYaw) * 1.4);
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
      const crouchOffset = player.stance === 'crouch' ? -0.55 : 0;
      const dist = (player.stance === 'crouch' ? 4.4 : 5.4) + portraitFactor * 0.9;
      const pitchOffset = Math.sin(this.cameraPitch) * 1.8;
      this.desiredCamPos.set(
        p.x + Math.sin(this.cameraYaw) * dist,
        p.y + 2.35 + portraitFactor * 0.25 + crouchOffset + pitchOffset,
        p.z + Math.cos(this.cameraYaw) * dist,
      );
      this.desiredLookAt.set(p.x, p.y + 1.0, p.z);
      post.setDofTarget(false, 6.0);
    }

    const fovNext = THREE.MathUtils.lerp(camera.fov, targetFov, 1 - Math.exp(-10 * dt));
    if (Math.abs(fovNext - camera.fov) > 0.02) {
      camera.fov = fovNext;
      camera.updateProjectionMatrix();
    }

    const alpha = 1 - Math.exp(-8.5 * dt);
    this.camPos.lerp(this.desiredCamPos, alpha);
    this.camLookAt.lerp(this.desiredLookAt, alpha);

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
