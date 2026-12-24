import type { InputState, MovementStance } from './types';

export class InputManager {
  private keys = new Set<string>();
  private catchQueued = false;
  private catchHeld = false;
  private catchReleased = false;
  private dipQueued = false;
  private cameraYawDelta = 0;

  // Touch joystick state
  private joyActive = false;
  private joyPointerId: number | null = null;
  private joyOriginX = 0;
  private joyOriginY = 0;
  private joyX = 0;
  private joyY = 0;
  private readonly joyMaxRadius = 44;

  // Gamepad previous button states for edge trigger
  private prevGamepadCatch = false;
  private prevGamepadDip = false;

  // Mouse drag for subtle camera orbit
  private isDraggingCamera = false;
  private lastPointerX = 0;
  private canvas: HTMLCanvasElement;
  private joyKnob: HTMLElement | null;

  public onToggleBook?: () => void;
  public onToggleDebug?: () => void;
  public onTogglePortraitCam?: () => void;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.joyKnob = document.getElementById('joystick-knob');

    if ('ontouchstart' in window || navigator.maxTouchPoints > 0) {
      document.body.classList.add('is-touch');
    }

    this.bindKeyboard();
    this.bindMouse();
    this.bindTouchControls();
  }

  private bindKeyboard(): void {
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      const code = e.code;
      this.keys.add(code);

      if (code === 'Space' || code === 'KeyF') {
        if (code === 'Space') e.preventDefault();
        if (!this.catchHeld) this.catchQueued = true;
        this.catchHeld = true;
      } else if (code === 'KeyE') {
        this.dipQueued = true;
      } else if (code === 'KeyB') {
        this.onToggleBook?.();
      } else if (code === 'KeyV') {
        this.onTogglePortraitCam?.();
      } else if (code === 'F3') {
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
      this.keys.clear();
      this.catchHeld = false;
    });
  }

  private bindMouse(): void {
    this.canvas.addEventListener('mousedown', (e) => {
      if (e.button === 0) {
        if (!this.catchHeld) this.catchQueued = true;
        this.catchHeld = true;
      } else if (e.button === 2) {
        this.isDraggingCamera = true;
        this.lastPointerX = e.clientX;
      }
    });

    window.addEventListener('mousemove', (e) => {
      if (!this.isDraggingCamera) return;
      const dx = e.clientX - this.lastPointerX;
      this.lastPointerX = e.clientX;
      this.cameraYawDelta -= dx * 0.005;
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) {
        if (this.catchHeld) this.catchReleased = true;
        this.catchHeld = false;
      } else if (e.button === 2) {
        this.isDraggingCamera = false;
      }
    });

    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private bindTouchControls(): void {
    const joyZone = document.getElementById('joystick-zone');
    const joyBase = joyZone?.querySelector('.joystick-base') as HTMLElement | null;
    const btnCatch = document.getElementById('touch-catch');
    const btnDip = document.getElementById('touch-dip');

    if (joyBase) {
      joyBase.addEventListener('pointerdown', (e) => {
        document.body.classList.add('is-touch');
        this.joyActive = true;
        this.joyPointerId = e.pointerId;
        const rect = joyBase.getBoundingClientRect();
        this.joyOriginX = rect.left + rect.width / 2;
        this.joyOriginY = rect.top + rect.height / 2;
        joyBase.setPointerCapture(e.pointerId);
        this.updateJoystick(e.clientX, e.clientY);
      });

      joyBase.addEventListener('pointermove', (e) => {
        if (!this.joyActive || e.pointerId !== this.joyPointerId) return;
        this.updateJoystick(e.clientX, e.clientY);
      });

      const endJoy = (e: PointerEvent) => {
        if (e.pointerId !== this.joyPointerId) return;
        this.joyActive = false;
        this.joyPointerId = null;
        this.joyX = 0;
        this.joyY = 0;
        if (this.joyKnob) {
          this.joyKnob.style.transform = 'translate(-50%, -50%)';
        }
      };

      joyBase.addEventListener('pointerup', endJoy);
      joyBase.addEventListener('pointercancel', endJoy);
    }

    btnCatch?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.catchQueued = true;
    });

    btnDip?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.dipQueued = true;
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

    // 1. Keyboard
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveZ -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveZ += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveX -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveX += 1;

    if (this.keys.has('KeyQ')) this.cameraYawDelta += 0.025;
    if (this.keys.has('KeyR')) this.cameraYawDelta -= 0.025;

    // 2. Touch Joystick (overrides keyboard if active)
    if (this.joyActive && Math.hypot(this.joyX, this.joyY) > 0.06) {
      moveX = this.joyX;
      moveZ = this.joyY;
      analogMagnitude = Math.min(1, Math.hypot(this.joyX, this.joyY));
    }

    // 3. Gamepad API (Xbox / PS / Switch Bluetooth)
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const pad of pads) {
      if (!pad) continue;
      const lx = Math.abs(pad.axes[0] ?? 0) > 0.14 ? pad.axes[0] : 0;
      const ly = Math.abs(pad.axes[1] ?? 0) > 0.14 ? pad.axes[1] : 0;
      const mag = Math.min(1, Math.hypot(lx, ly));
      if (mag > 0.14) {
        moveX = lx;
        moveZ = ly;
        analogMagnitude = mag;
      }

      const rx = Math.abs(pad.axes[2] ?? 0) > 0.18 ? pad.axes[2] : 0;
      if (rx !== 0) {
        this.cameraYawDelta -= rx * 0.032;
      }

      const gpCatch = Boolean(pad.buttons[0]?.pressed || pad.buttons[7]?.pressed);
      const gpDip = Boolean(pad.buttons[2]?.pressed || pad.buttons[3]?.pressed);
      if (gpCatch && !this.prevGamepadCatch) this.catchQueued = true;
      if (gpDip && !this.prevGamepadDip) this.dipQueued = true;
      this.prevGamepadCatch = gpCatch;
      this.prevGamepadDip = gpDip;
      break;
    }

    const rawMag = Math.hypot(moveX, moveZ);
    if (rawMag > 1) {
      moveX /= rawMag;
      moveZ /= rawMag;
    }
    const magnitude = analogMagnitude !== null ? analogMagnitude : Math.min(1, rawMag);

    // Determine stance:
    // - Analog tilt < 0.55 => automatic tiptoe crouch! (exact GDD design)
    // - Keyboard: C/ControlLeft => crouch, Shift => run, otherwise walk
    let stance: MovementStance = 'walk';
    if (this.keys.has('KeyC') || this.keys.has('ControlLeft') || this.keys.has('ControlRight')) {
      stance = 'crouch';
    } else if (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) {
      stance = 'run';
    } else if (analogMagnitude !== null && magnitude > 0.05) {
      if (analogMagnitude < 0.56) {
        stance = 'crouch';
      } else if (analogMagnitude > 0.88) {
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
      cameraYawDelta: this.cameraYawDelta,
    };

    this.catchQueued = false;
    this.catchReleased = false;
    this.dipQueued = false;
    this.cameraYawDelta = 0;
    return state;
  }
}
