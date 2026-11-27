import { WORLD_CONSTANTS } from './JetSpecs.ts';

export interface LoopCallbacks {
  onFixedStep: (dt: number) => void;
  onRender: (frameDt: number, alpha: number) => void;
}

export class GameLoop {
  private rafId = 0;
  private running = false;
  private lastTime = 0;
  private accumulator = 0;
  private readonly callbacks: LoopCallbacks;

  private fpsCounter = 0;
  private fpsTimer = 0;
  private currentFps = 60;
  private simCpuMs = 0;
  private simCpuMaxMs = 0;
  private frameCpuMs = 0;

  constructor(callbacks: LoopCallbacks) {
    this.callbacks = callbacks;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTime = performance.now();
    this.accumulator = 0;
    this.rafId = requestAnimationFrame(this.tick);
  }

  stop(): void {
    this.running = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  getStats(): { fps: number; simCpuMs: number; simCpuMaxMs: number; frameCpuMs: number } {
    return {
      fps: this.currentFps,
      simCpuMs: this.simCpuMs,
      simCpuMaxMs: this.simCpuMaxMs,
      frameCpuMs: this.frameCpuMs,
    };
  }

  resetMaxStats(): void {
    this.simCpuMaxMs = 0;
  }

  private readonly tick = (now: number): void => {
    if (!this.running) return;
    const frameStart = performance.now();
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0), WORLD_CONSTANTS.MAX_FRAME_DT);

    this.accumulator += dt;
    const fixedDt = WORLD_CONSTANTS.FIXED_DT;

    let steps = 0;
    let totalSimMs = 0;
    while (this.accumulator >= fixedDt && steps < 4) {
      const s0 = performance.now();
      this.callbacks.onFixedStep(fixedDt);
      const stepMs = performance.now() - s0;
      totalSimMs += stepMs;
      if (stepMs > this.simCpuMaxMs) {
        this.simCpuMaxMs = stepMs;
      }
      this.accumulator -= fixedDt;
      steps++;
    }

    if (steps > 0) {
      const avgStep = totalSimMs / steps;
      this.simCpuMs = this.simCpuMs * 0.85 + avgStep * 0.15;
    }

    const alpha = this.accumulator / fixedDt;
    this.callbacks.onRender(dt, alpha);

    const frameDuration = performance.now() - frameStart;
    this.frameCpuMs = this.frameCpuMs * 0.85 + frameDuration * 0.15;

    this.fpsCounter++;
    this.fpsTimer += rawDt;
    if (this.fpsTimer >= 0.5) {
      this.currentFps = Math.round(this.fpsCounter / this.fpsTimer);
      this.fpsCounter = 0;
      this.fpsTimer = 0;
    }

    this.rafId = requestAnimationFrame(this.tick);
  };
}
