import type { ControlInputs, SquadOrder, UserSettings } from './types.ts';

export class InputManager {
  private keys = new Set<string>();
  private justPressed = new Set<string>();
  private mouseButtons = new Set<number>();
  private mouseJustPressed = new Set<number>();
  private mouseNormX = 0;
  private mouseNormY = 0;
  private mouseRawX = 0;
  private mouseRawY = 0;
  private mouseMovedRecently = false;
  private mouseEngaged = false;
  private mouseStartX: number | null = null;
  private mouseStartY: number | null = null;
  private lastMouseMoveMs = 0;
  private enabled = false;

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (this.enabled) {
      if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        e.preventDefault();
      } else if (e.ctrlKey && !e.shiftKey && !e.altKey && e.code !== 'F12') {
        e.preventDefault();
      }
    }
    if (!this.keys.has(e.code)) {
      this.justPressed.add(e.code);
    }
    this.keys.add(e.code);
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private readonly onMouseMove = (e: MouseEvent): void => {
    if (!this.enabled) return;
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const nx = (e.clientX / w) * 2 - 1;
    const ny = (e.clientY / h) * 2 - 1;
    if (this.mouseStartX === null || this.mouseStartY === null) {
      this.mouseStartX = e.clientX;
      this.mouseStartY = e.clientY;
    }
    if (!this.mouseEngaged) {
      const movedPx = Math.hypot(e.clientX - this.mouseStartX, e.clientY - this.mouseStartY);
      if (Math.hypot(nx, ny) <= 0.48 || movedPx >= 160) {
        this.mouseEngaged = true;
      }
    }
    this.mouseNormX = nx;
    this.mouseNormY = ny;
    this.mouseRawX = nx;
    this.mouseRawY = ny;
    this.mouseMovedRecently = true;
    this.lastMouseMoveMs = performance.now();
  };

  private readonly onMouseDown = (e: MouseEvent): void => {
    if (!this.enabled) return;
    if (!this.mouseButtons.has(e.button)) {
      this.mouseJustPressed.add(e.button);
    }
    this.mouseButtons.add(e.button);
  };

  private readonly onMouseUp = (e: MouseEvent): void => {
    this.mouseButtons.delete(e.button);
  };

  private readonly onContextMenu = (e: MouseEvent): void => {
    if (this.enabled) e.preventDefault();
  };

  private readonly onBlur = (): void => {
    this.clearAll();
  };

  attach(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('blur', this.onBlur);
  }

  detach(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('blur', this.onBlur);
  }

  setCombatActive(active: boolean): void {
    this.enabled = active;
    if (!active) {
      this.clearButtons();
    }
  }

  clearAll(): void {
    this.keys.clear();
    this.justPressed.clear();
    this.clearButtons();
  }

  private clearButtons(): void {
    this.mouseButtons.clear();
    this.mouseJustPressed.clear();
    this.mouseNormX = 0;
    this.mouseNormY = 0;
    this.mouseRawX = 0;
    this.mouseRawY = 0;
    this.mouseMovedRecently = false;
    this.mouseEngaged = false;
    this.mouseStartX = null;
    this.mouseStartY = null;
  }

  consumeEscapePressed(): boolean {
    if (this.justPressed.has('Escape')) {
      this.justPressed.delete('Escape');
      return true;
    }
    return false;
  }

  pollCombatInputs(settings: Readonly<UserSettings>): ControlInputs {
    const invertSign = settings.invertY ? -1 : 1;

    // Keyboard pitch: S pulls nose up (+1), W pushes nose down (-1), inverted if invertY
    let keyPitch = 0;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) keyPitch += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) keyPitch -= 1;
    keyPitch *= invertSign;

    let yaw = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) yaw += 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) yaw -= 1;

    let roll = 0;
    if (this.keys.has('KeyQ')) roll += 1;
    if (this.keys.has('KeyE')) roll -= 1;

    // Mandatory Adjustment #3:
    // Vector-Drift on Space ONLY (no Shift+S conflict).
    // Shift = Afterburner / Throttle Up, Ctrl or X = Airbrake / Throttle Down.
    const throttleUp = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const throttleDown =
      this.keys.has('ControlLeft') ||
      this.keys.has('ControlRight') ||
      this.keys.has('KeyX');
    const vectorDrift = this.keys.has('Space');

    const fireCannon = this.mouseButtons.has(0) || this.keys.has('KeyJ');
    const fireMissileJustPressed = this.mouseJustPressed.has(2) || this.justPressed.has('KeyK');
    const deployFlareJustPressed = this.justPressed.has('KeyF');
    const cycleMissileJustPressed = this.justPressed.has('KeyR');
    const cycleTargetJustPressed = this.justPressed.has('Tab');
    const cycleCameraJustPressed = this.justPressed.has('KeyC');

    let squadOrderJustPressed: SquadOrder | null = null;
    if (this.justPressed.has('Digit1')) squadOrderJustPressed = 'ATTACK_TARGET';
    else if (this.justPressed.has('Digit2')) squadOrderJustPressed = 'COVER_ME';
    else if (this.justPressed.has('Digit3')) squadOrderJustPressed = 'ENGAGE_CARRIER';

    let mouseAimX = 0;
    let mouseAimY = 0;
    const keySteerActive = keyPitch !== 0 || yaw !== 0;
    if (keySteerActive && this.mouseEngaged && performance.now() - this.lastMouseMoveMs > 150) {
      this.mouseEngaged = false;
      this.mouseMovedRecently = false;
    }

    const mouseActive =
      settings.mouseAimEnabled &&
      this.mouseMovedRecently &&
      this.mouseEngaged &&
      this.enabled;
    if (mouseActive) {
      const deadzone = 0.055;
      const sens = settings.mouseSensitivity;
      const mag = Math.hypot(this.mouseRawX, this.mouseRawY);
      if (mag > deadzone) {
        const scaledMag = (mag - deadzone) / (1 - deadzone);
        const factor = (scaledMag / mag) * sens * 1.35;
        mouseAimX = Math.max(-1, Math.min(1, this.mouseNormX * factor));
        mouseAimY = Math.max(-1, Math.min(1, -this.mouseNormY * factor * invertSign));
      }
    }

    this.justPressed.clear();
    this.mouseJustPressed.clear();

    return {
      pitch: keyPitch,
      yaw,
      roll,
      throttleUp,
      throttleDown,
      vectorDrift,
      fireCannon,
      fireMissileJustPressed,
      deployFlareJustPressed,
      cycleMissileJustPressed,
      cycleTargetJustPressed,
      cycleCameraJustPressed,
      squadOrderJustPressed,
      mouseAimX,
      mouseAimY,
      mouseActive,
    };
  }
}
