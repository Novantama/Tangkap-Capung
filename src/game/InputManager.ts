import inputTuning from '../config/input-tuning.json';
import type { InputState, MovementStance } from './types';

function applyRadialDeadzone(x: number, y: number, deadzone: number): [number, number, number] {
  const mag = Math.hypot(x, y);
  if (mag <= deadzone) return [0, 0, 0];
  const scaled = Math.min(1, (mag - deadzone) / (1 - deadzone));
  const nx = (x / mag) * scaled;
  const ny = (y / mag) * scaled;
  return [nx, ny, scaled];
}

function clampDragDelta(v: number, maxPx = 65): number {
  return Math.max(-maxPx, Math.min(maxPx, v));
}

export class InputManager {
  private keys = new Set<string>();
  private catchQueued = false;
  private catchHeld = false;
  private catchReleased = false;
  private dipQueued = false;
  private lungeQueued = false;
  private cameraYawDelta = 0;
  private cameraPitchDelta = 0;

  private sensitivity = inputTuning.mouse.defaultSensitivity;
  private invertY = inputTuning.mouse.invertY;

  // Touch joystick state
  private joyActive = false;
  private joyPointerId: number | null = null;
  private joyOriginX = 0;
  private joyOriginY = 0;
  private joyX = 0;
  private joyY = 0;
  private touchCrouchToggle = false;
  private readonly joyMaxRadius = Math.min(34, inputTuning.touch.joystickMaxRadiusPx);

  // Touch right-zone free camera drag
  private lookActive = false;
  private lookPointerId: number | null = null;
  private lastLookX = 0;
  private lastLookY = 0;

  // Gamepad previous button states for edge triggers
  private prevGamepadCatch = false;
  private prevGamepadDip = false;
  private prevGamepadLunge = false;
  private prevGamepadPhoto = false;
  private prevGamepadBook = false;
  private prevGamepadPause = false;

  // Mouse drag & unrestricted 360° desktop free-look / pointer lock
  private gameplayLookActive = false;
  private programmaticPointerUnlock = false;
  private lastPointerUnlockPauseAt = 0;
  private isDraggingCamera = false;
  private isAimDragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private lastHoverX: number | null = null;
  private lastHoverY: number | null = null;
  private freeCursorEdgePan = 0;
  // Touch catch-button hold-and-slide aiming
  private catchPointerId: number | null = null;
  private lastCatchX = 0;
  private lastCatchY = 0;
  private canvas: HTMLCanvasElement;
  private joyKnob: HTMLElement | null;
  private joyBase: HTMLElement | null = null;

  public onToggleBook?: () => void;
  public onToggleShop?: () => void;
  public onToggleDebug?: () => void;
  public onTogglePortraitCam?: () => void;
  public onTogglePause?: () => void;
  public onDeviceChange?: (device: 'keyboard' | 'touch' | 'gamepad') => void;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.joyKnob = document.getElementById('joystick-knob');

    if ('ontouchstart' in window || navigator.maxTouchPoints > 0) {
      document.body.classList.add('is-touch');
    }

    this.bindKeyboard();
    this.bindMouse();
    this.bindTouchControls();
    this.bindGamepadEvents();
  }

  public setSensitivity(sens: number): void {
    this.sensitivity = Math.min(
      inputTuning.mouse.maxSensitivity,
      Math.max(inputTuning.mouse.minSensitivity, sens),
    );
  }

  public setInvertY(invert: boolean): void {
    this.invertY = invert;
  }

  public clearQueuedActions(): void {
    this.keys.clear();
    this.catchQueued = false;
    this.catchHeld = false;
    this.catchReleased = false;
    this.dipQueued = false;
    this.lungeQueued = false;
    this.cameraYawDelta = 0;
    this.cameraPitchDelta = 0;
    this.isDraggingCamera = false;
    this.isAimDragging = false;
    this.freeCursorEdgePan = 0;
    this.lastHoverX = null;
    this.lastHoverY = null;
    this.catchPointerId = null;
    document.getElementById('touch-catch')?.classList.remove('is-held');
  }

  public setGameplayLookActive(active: boolean): void {
    const isTouch = document.body.classList.contains('is-touch');
    this.gameplayLookActive = active;
    if (!active) {
      this.clearQueuedActions();
      if (document.pointerLockElement === this.canvas) {
        this.programmaticPointerUnlock = true;
        try {
          document.exitPointerLock?.();
        } catch {
          // Ignore
        }
        window.setTimeout(() => {
          this.programmaticPointerUnlock = false;
        }, 80);
      }
    } else if (!isTouch) {
      this.requestPointerLockSafe();
    }
  }

  private requestPointerLockSafe(): void {
    if (document.body.classList.contains('is-touch')) return;
    if (document.pointerLockElement === this.canvas) return;
    try {
      const req = this.canvas.requestPointerLock?.() as Promise<void> | undefined;
      if (req && typeof req.catch === 'function') {
        req.catch(() => {});
      }
    } catch {
      // Fallback free-hover + edge-pan 360° still works smoothly
    }
  }

  private bindGamepadEvents(): void {
    window.addEventListener('gamepadconnected', () => this.onDeviceChange?.('gamepad'));
    window.addEventListener('gamepaddisconnected', () => {
      const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
      this.onDeviceChange?.(isTouch ? 'touch' : 'keyboard');
    });
  }

  private bindKeyboard(): void {
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      const target = e.target as HTMLElement | null;
      const isEditable = Boolean(
        target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            target.isContentEditable),
      );
      if (isEditable) {
        if (e.code === 'Escape') {
          e.preventDefault();
          target?.blur();
          this.onTogglePause?.();
        }
        return;
      }

      const code = e.code;
      if (this.gameplayLookActive) {
        this.keys.add(code);
      }

      if (code === 'Space' || code === 'KeyF') {
        if (!this.gameplayLookActive) return;
        if (code === 'Space') e.preventDefault();
        if (!this.catchHeld) this.catchQueued = true;
        this.catchHeld = true;
      } else if (code === 'KeyE') {
        if (this.gameplayLookActive) this.dipQueued = true;
      } else if (code === 'KeyX' || code === 'KeyZ') {
        if (this.gameplayLookActive) this.lungeQueued = true;
      } else if (code === 'KeyK') {
        this.onToggleShop?.();
      } else if (code === 'KeyB') {
        this.onToggleBook?.();
      } else if (code === 'KeyV') {
        this.onTogglePortraitCam?.();
      } else if (code === 'Escape') {
        e.preventDefault();
        if (performance.now() - this.lastPointerUnlockPauseAt < 220) return;
        this.onTogglePause?.();
      } else if (code === 'F3' || (code === 'KeyD' && e.shiftKey)) {
        e.preventDefault();
        this.onToggleDebug?.();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'Space' || e.code === 'KeyF') {
        if (this.catchHeld) this.catchReleased = true;
        this.catchHeld = false;
      }
    });

    window.addEventListener('blur', () => {
      this.clearQueuedActions();
    });

    document.addEventListener('pointerlockchange', () => {
      if (
        document.pointerLockElement !== this.canvas &&
        this.gameplayLookActive &&
        !this.programmaticPointerUnlock &&
        !document.body.classList.contains('is-touch')
      ) {
        this.lastPointerUnlockPauseAt = performance.now();
        this.onTogglePause?.();
      }
    });
  }

  private bindMouse(): void {
    this.canvas.addEventListener('mousedown', (e) => {
      if (this.gameplayLookActive && !document.body.classList.contains('is-touch')) {
        this.requestPointerLockSafe();
      }
      if (e.button === 0) {
        if (!this.catchHeld) this.catchQueued = true;
        this.catchHeld = true;
        this.isAimDragging = true;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
      } else if (e.button === 2) {
        this.isDraggingCamera = true;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
      }
    });

    window.addEventListener('mousemove', (e) => {
      const ySign = this.invertY ? -1 : 1;
      const isTouch = document.body.classList.contains('is-touch');

      // 1. True unrestricted 360° Pointer Lock look (no button hold required!)
      if (document.pointerLockElement === this.canvas && this.gameplayLookActive && !isTouch) {
        const dx = clampDragDelta(e.movementX, 95);
        const dy = clampDragDelta(e.movementY, 95);
        this.cameraYawDelta -= dx * 0.0024 * this.sensitivity;
        this.cameraPitchDelta += dy * 0.0022 * this.sensitivity * ySign;
        this.freeCursorEdgePan = 0;
        return;
      }

      // 2. Right-drag orbit or left-drag aiming
      if (this.isDraggingCamera) {
        const dx = clampDragDelta(e.clientX - this.lastPointerX, 95);
        const dy = clampDragDelta(e.clientY - this.lastPointerY, 95);
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
        this.cameraYawDelta -= dx * 0.0026 * this.sensitivity;
        this.cameraPitchDelta += dy * 0.0024 * this.sensitivity * ySign;
        return;
      }
      if (this.isAimDragging && this.catchHeld) {
        const dx = clampDragDelta(e.clientX - this.lastPointerX, 95);
        const dy = clampDragDelta(e.clientY - this.lastPointerY, 95);
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
        this.cameraYawDelta -= dx * 0.0022 * this.sensitivity;
        this.cameraPitchDelta += dy * 0.0022 * this.sensitivity * ySign;
        return;
      }

      // 3. Fallback free-cursor hover + edge-pan continuous 360° rotation when Pointer Lock isn't active
      if (this.gameplayLookActive && !isTouch) {
        let dx = 0;
        let dy = 0;
        if (Math.abs(e.movementX) > 0 || Math.abs(e.movementY) > 0) {
          dx = e.movementX;
          dy = e.movementY;
        } else if (this.lastHoverX !== null && this.lastHoverY !== null) {
          dx = e.clientX - this.lastHoverX;
          dy = e.clientY - this.lastHoverY;
        }
        this.lastHoverX = e.clientX;
        this.lastHoverY = e.clientY;
        dx = clampDragDelta(dx, 95);
        dy = clampDragDelta(dy, 95);
        this.cameraYawDelta -= dx * 0.0022 * this.sensitivity;
        this.cameraPitchDelta += dy * 0.0020 * this.sensitivity * ySign;

        const w = Math.max(1, window.innerWidth);
        const edgeMargin = Math.max(24, w * 0.08);
        if (e.clientX <= edgeMargin) {
          this.freeCursorEdgePan = Math.min(1, (edgeMargin - e.clientX) / edgeMargin);
        } else if (e.clientX >= w - edgeMargin) {
          this.freeCursorEdgePan = -Math.min(1, (e.clientX - (w - edgeMargin)) / edgeMargin);
        } else {
          this.freeCursorEdgePan = 0;
        }
      } else {
        this.freeCursorEdgePan = 0;
      }
    });

    window.addEventListener('mouseleave', () => {
      this.freeCursorEdgePan = 0;
      this.lastHoverX = null;
      this.lastHoverY = null;
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) {
        if (this.catchHeld) this.catchReleased = true;
        this.catchHeld = false;
        this.isAimDragging = false;
      } else if (e.button === 2) {
        this.isDraggingCamera = false;
      }
    });

    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private bindTouchControls(): void {
    const joyZone = document.getElementById('joystick-zone');
    this.joyBase = (joyZone?.querySelector('.joystick-base') as HTMLElement | null) ?? null;
    const lookZone = document.getElementById('touch-look-zone');
    const btnCatch = document.getElementById('touch-catch');
    const btnDip = document.getElementById('touch-dip');
    const btnLunge = document.getElementById('touch-lunge');
    const btnPhoto = document.getElementById('touch-photo');
    const btnCrouch = document.getElementById('touch-crouch-toggle');

    if (this.joyBase) {
      const base = this.joyBase;
      base.addEventListener('pointerdown', (e) => {
        if ((e.target as HTMLElement | null)?.closest('#touch-crouch-toggle')) return;
        document.body.classList.add('is-touch');
        this.onDeviceChange?.('touch');
        this.joyActive = true;
        this.joyPointerId = e.pointerId;
        const rect = base.getBoundingClientRect();
        this.joyOriginX = rect.left + rect.width / 2;
        this.joyOriginY = rect.top + rect.height / 2;
        try {
          base.setPointerCapture(e.pointerId);
        } catch {
          // Ignore synthetic pointer events
        }
        this.updateJoystick(e.clientX, e.clientY);
      });

      base.addEventListener('pointermove', (e) => {
        if (!this.joyActive || e.pointerId !== this.joyPointerId) return;
        this.updateJoystick(e.clientX, e.clientY);
      });

      const endJoy = (e: PointerEvent) => {
        if (e.pointerId !== this.joyPointerId) return;
        this.joyActive = false;
        this.joyPointerId = null;
        this.joyX = 0;
        this.joyY = 0;
        base.dataset.stance = 'walk';
        if (this.joyKnob) {
          this.joyKnob.style.transform = 'translate(-50%, -50%)';
        }
      };

      base.addEventListener('pointerup', endJoy);
      base.addEventListener('pointercancel', endJoy);
    }

    // Right dual-zone free camera look
    if (lookZone) {
      lookZone.addEventListener('pointerdown', (e) => {
        if (e.target !== lookZone) return;
        this.lookActive = true;
        this.lookPointerId = e.pointerId;
        this.lastLookX = e.clientX;
        this.lastLookY = e.clientY;
        try {
          lookZone.setPointerCapture(e.pointerId);
        } catch {
          // Ignore
        }
      });

      lookZone.addEventListener('pointermove', (e) => {
        if (!this.lookActive || e.pointerId !== this.lookPointerId) return;
        const dx = clampDragDelta(e.clientX - this.lastLookX);
        const dy = clampDragDelta(e.clientY - this.lastLookY);
        this.lastLookX = e.clientX;
        this.lastLookY = e.clientY;
        this.cameraYawDelta -= dx * inputTuning.touch.lookSensitivity * this.sensitivity;
        const ySign = this.invertY ? -1 : 1;
        this.cameraPitchDelta += dy * inputTuning.touch.lookSensitivity * 0.95 * this.sensitivity * ySign;
      });

      const endLook = (e: PointerEvent) => {
        if (e.pointerId !== this.lookPointerId) return;
        this.lookActive = false;
        this.lookPointerId = null;
      };
      lookZone.addEventListener('pointerup', endLook);
      lookZone.addEventListener('pointercancel', endLook);
    }

    // Holdable catch button (press-and-hold = Tahan Napas + slide to aim, release = Tempel!)
    btnCatch?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (!this.catchHeld) this.catchQueued = true;
      this.catchHeld = true;
      this.catchPointerId = e.pointerId;
      this.lastCatchX = e.clientX;
      this.lastCatchY = e.clientY;
      btnCatch.classList.add('is-held');
      try {
        btnCatch.setPointerCapture(e.pointerId);
      } catch {
        // Ignore synthetic pointer events
      }
    });
    btnCatch?.addEventListener('pointermove', (e) => {
      if (!this.catchHeld || e.pointerId !== this.catchPointerId) return;
      const dx = clampDragDelta(e.clientX - this.lastCatchX);
      const dy = clampDragDelta(e.clientY - this.lastCatchY);
      this.lastCatchX = e.clientX;
      this.lastCatchY = e.clientY;
      this.cameraYawDelta -= dx * inputTuning.touch.lookSensitivity * 0.78 * this.sensitivity;
      const ySign = this.invertY ? -1 : 1;
      this.cameraPitchDelta += dy * inputTuning.touch.lookSensitivity * 0.88 * this.sensitivity * ySign;
    });
    const endCatch = (e: PointerEvent) => {
      if (this.catchPointerId !== null && e.pointerId !== this.catchPointerId) return;
      e.preventDefault();
      if (this.catchHeld) this.catchReleased = true;
      this.catchHeld = false;
      this.catchPointerId = null;
      btnCatch?.classList.remove('is-held');
    };
    btnCatch?.addEventListener('pointerup', endCatch);
    btnCatch?.addEventListener('pointercancel', endCatch);

    btnDip?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.dipQueued = true;
    });

    btnLunge?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.lungeQueued = true;
    });

    btnPhoto?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.onTogglePortraitCam?.();
    });

    btnCrouch?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.touchCrouchToggle = !this.touchCrouchToggle;
      btnCrouch.classList.toggle('is-active', this.touchCrouchToggle);
    });
  }

  private updateJoystick(clientX: number, clientY: number): void {
    const dx = clientX - this.joyOriginX;
    const dy = clientY - this.joyOriginY;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, this.joyMaxRadius);
    const angle = Math.atan2(dy, dx);
    const nx = dist > 2 ? (Math.cos(angle) * clamped) / this.joyMaxRadius : 0;
    const ny = dist > 2 ? (Math.sin(angle) * clamped) / this.joyMaxRadius : 0;

    this.joyX = nx;
    this.joyY = ny;

    const mag = Math.hypot(nx, ny);
    if (this.joyBase) {
      this.joyBase.dataset.stance =
        this.touchCrouchToggle || (mag > 0.05 && mag < 0.52)
          ? 'crouch'
          : mag > 0.88
            ? 'run'
            : 'walk';
    }

    if (this.joyKnob) {
      const px = nx * this.joyMaxRadius;
      const py = ny * this.joyMaxRadius;
      this.joyKnob.style.transform = `translate(calc(-50% + ${px}px), calc(-50% + ${py}px))`;
    }
  }

  public sample(): InputState {
    let moveX = 0;
    let moveZ = 0;
    let analogMagnitude: number | null = null;
    let gpCrouch = false;
    let gpRun = false;

    // 1. Keyboard
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveZ -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveZ += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveX -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveX += 1;

    if (this.keys.has('KeyQ')) this.cameraYawDelta += 0.014 * this.sensitivity;
    if (this.keys.has('KeyR')) this.cameraYawDelta -= 0.014 * this.sensitivity;

    // Continuous 360° edge-pan when pointer lock is unavailable on desktop
    if (
      this.gameplayLookActive &&
      !document.body.classList.contains('is-touch') &&
      document.pointerLockElement !== this.canvas &&
      Math.abs(this.freeCursorEdgePan) > 0.01
    ) {
      this.cameraYawDelta += this.freeCursorEdgePan * 0.026 * this.sensitivity;
    }

    // 2. Touch Joystick
    if (this.joyActive && Math.hypot(this.joyX, this.joyY) > 0.06) {
      moveX = this.joyX;
      moveZ = this.joyY;
      analogMagnitude = Math.min(1, Math.hypot(this.joyX, this.joyY));
    }

    // 3. Bluetooth Gamepad API with 0.15 radial deadzone
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const pad of pads) {
      if (!pad) continue;
      const [lx, ly, lMag] = applyRadialDeadzone(
        pad.axes[0] ?? 0,
        pad.axes[1] ?? 0,
        inputTuning.gamepad.radialDeadzone,
      );
      if (lMag > 0) {
        moveX = lx;
        moveZ = ly;
        analogMagnitude = lMag;
      }

      const [rx, ry, rMag] = applyRadialDeadzone(
        pad.axes[2] ?? 0,
        pad.axes[3] ?? 0,
        inputTuning.gamepad.radialDeadzone,
      );
      if (rMag > 0) {
        this.cameraYawDelta -= rx * 0.020 * this.sensitivity;
        const ySign = this.invertY ? -1 : 1;
        this.cameraPitchDelta += ry * 0.016 * this.sensitivity * ySign;
      }

      // RT (7) or A (0) => Holdable Tahan Napas & Tempel
      const gpCatch = Boolean(pad.buttons[0]?.pressed || pad.buttons[7]?.pressed);
      if (gpCatch && !this.prevGamepadCatch) {
        this.catchQueued = true;
        this.catchHeld = true;
      } else if (!gpCatch && this.prevGamepadCatch) {
        this.catchReleased = true;
        this.catchHeld = false;
      }
      this.prevGamepadCatch = gpCatch;

      // LT (6) or B (1) => Mengendap
      gpCrouch = Boolean(pad.buttons[6]?.pressed || pad.buttons[1]?.pressed);
      // LB (4) or L3 (10) => Lari
      gpRun = Boolean(pad.buttons[4]?.pressed || pad.buttons[10]?.pressed);

      // X (2) => Oles Getah / Interaksi Pasar
      const gpDip = Boolean(pad.buttons[2]?.pressed);
      if (gpDip && !this.prevGamepadDip) this.dipQueued = true;
      this.prevGamepadDip = gpDip;

      // RB (5) => Sergap Cepat (Lunge Dash)
      const gpLunge = Boolean(pad.buttons[5]?.pressed);
      if (gpLunge && !this.prevGamepadLunge) this.lungeQueued = true;
      this.prevGamepadLunge = gpLunge;

      // Y (3) => Mode Potret
      const gpPhoto = Boolean(pad.buttons[3]?.pressed);
      if (gpPhoto && !this.prevGamepadPhoto) this.onTogglePortraitCam?.();
      this.prevGamepadPhoto = gpPhoto;

      // Select/Back (8) => Buku Koleksi
      const gpBook = Boolean(pad.buttons[8]?.pressed);
      if (gpBook && !this.prevGamepadBook) this.onToggleBook?.();
      this.prevGamepadBook = gpBook;

      // Start (9) => Pause
      const gpPause = Boolean(pad.buttons[9]?.pressed);
      if (gpPause && !this.prevGamepadPause) this.onTogglePause?.();
      this.prevGamepadPause = gpPause;
      break;
    }

    const rawMag = Math.hypot(moveX, moveZ);
    if (rawMag > 1) {
      moveX /= rawMag;
      moveZ /= rawMag;
    }
    const magnitude = analogMagnitude !== null ? analogMagnitude : Math.min(1, rawMag);

    let stance: MovementStance = 'walk';
    if (
      gpCrouch ||
      this.touchCrouchToggle ||
      this.keys.has('KeyC') ||
      this.keys.has('ControlLeft') ||
      this.keys.has('ControlRight')
    ) {
      stance = 'crouch';
    } else if (gpRun || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) {
      stance = 'run';
    } else if (analogMagnitude !== null && magnitude > 0.05) {
      if (analogMagnitude < inputTuning.touch.crouchRatioMax) {
        stance = 'crouch';
      } else if (analogMagnitude > inputTuning.touch.runRatioMin) {
        stance = 'run';
      } else {
        stance = 'walk';
      }
    }

    const state: InputState = {
      moveX,
      moveZ,
      magnitude,
      stance,
      catchPressed: this.catchQueued,
      catchHeld: this.catchHeld,
      catchReleased: this.catchReleased,
      dipPressed: this.dipQueued,
      lungePressed: this.lungeQueued,
      cameraYawDelta: this.cameraYawDelta,
      cameraPitchDelta: this.cameraPitchDelta,
    };

    this.catchQueued = false;
    this.catchReleased = false;
    this.dipQueued = false;
    this.lungeQueued = false;
    this.cameraYawDelta = 0;
    this.cameraPitchDelta = 0;
    return state;
  }
}
