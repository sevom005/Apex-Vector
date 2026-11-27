import type * as THREE from 'three';
import type { SimTelemetry } from './types.ts';

declare global {
  interface Window {
    __APEX_TELEMETRY__?: SimTelemetry;
  }
}

export class WebGLTelemetry {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly webglRendererName: string;
  private readonly isSoftware: boolean;
  private consoleErrors = 0;
  private shaderErrors = 0;
  private activeMissiles = 0;
  private activeParticles = 0;

  constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer;
    const gl = renderer.getContext();
    let name = 'Unknown WebGL Renderer';
    try {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      if (dbg) {
        const raw = gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL);
        if (typeof raw === 'string' && raw.length > 0) {
          name = raw;
        }
      } else {
        const fallback = gl.getParameter(gl.RENDERER);
        if (typeof fallback === 'string') name = fallback;
      }
    } catch {
      // Ignore context probe failures
    }
    this.webglRendererName = name;
    this.isSoftware = /swiftshader|llvmpipe|lavapipe|software|basic render/i.test(name);
    this.attachErrorHooks();
  }

  private attachErrorHooks(): void {
    this.renderer.debug.onShaderError = (gl, program, glVertexShader, glFragmentShader) => {
      this.recordShaderError();
      const vLog = gl.getShaderInfoLog(glVertexShader) ?? '';
      const fLog = gl.getShaderInfoLog(glFragmentShader) ?? '';
      const pLog = gl.getProgramInfoLog(program) ?? '';
      console.error('[APEX WebGL Shader Error]', pLog, vLog, fLog);
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('error', () => {
        this.recordConsoleError();
      });
      window.addEventListener('unhandledrejection', () => {
        this.recordConsoleError();
      });
    }
  }

  recordConsoleError(): void {
    this.consoleErrors++;
  }

  recordShaderError(): void {
    this.shaderErrors++;
  }

  setCombatCounts(activeMissiles: number, activeParticles: number): void {
    this.activeMissiles = activeMissiles;
    this.activeParticles = activeParticles;
  }

  isSoftwareWebGL(): boolean {
    return this.isSoftware;
  }

  getRendererName(): string {
    return this.webglRendererName;
  }

  snapshot(
    loopStats: {
      fps: number;
      simCpuMs: number;
      simCpuMaxMs: number;
      frameCpuMs: number;
    },
    overrideDrawCalls?: number,
    overrideTriangles?: number
  ): SimTelemetry {
    const info = this.renderer.info.render;
    const telemetry: SimTelemetry = {
      fps: loopStats.fps,
      simCpuMs: Number(loopStats.simCpuMs.toFixed(3)),
      simCpuMaxMs: Number(loopStats.simCpuMaxMs.toFixed(3)),
      frameCpuMs: Number(loopStats.frameCpuMs.toFixed(3)),
      drawCalls: overrideDrawCalls ?? info.calls,
      triangles: overrideTriangles ?? info.triangles,
      webglRenderer: this.webglRendererName,
      isSoftwareWebGL: this.isSoftware,
      consoleErrors: this.consoleErrors,
      shaderErrors: this.shaderErrors,
      activeMissiles: this.activeMissiles,
      activeParticles: this.activeParticles,
    };
    if (typeof window !== 'undefined') {
      window.__APEX_TELEMETRY__ = telemetry;
    }
    return telemetry;
  }
}
