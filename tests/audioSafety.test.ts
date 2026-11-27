import { describe, expect, it } from 'vitest';
import { safeFreq, safeGain } from '../src/audio/JetTurbineSynth.ts';
import { ProceduralAudioEngine } from '../src/audio/ProceduralAudioEngine.ts';
import { EventBus } from '../src/core/EventBus.ts';
import type { UserSettings } from '../src/core/types.ts';

function createMockAudioContextClass() {
  const recordedParams: number[] = [];
  const makeParam = (initial = 0) => ({
    value: initial,
    setTargetAtTime(v: number) {
      recordedParams.push(v);
      this.value = v;
    },
    setValueAtTime(v: number) {
      recordedParams.push(v);
      this.value = v;
    },
    linearRampToValueAtTime(v: number) {
      recordedParams.push(v);
      this.value = v;
    },
    exponentialRampToValueAtTime(v: number) {
      recordedParams.push(v);
      this.value = v;
    },
  });
  class MockAudioContext {
    state: AudioContextState = 'suspended';
    sampleRate = 48000;
    currentTime = 1.0;
    destination = {};
    resumeCalled = false;
    resume() {
      this.resumeCalled = true;
      this.state = 'running';
      return Promise.resolve();
    }
    createDynamicsCompressor() {
      return {
        threshold: makeParam(-12),
        knee: makeParam(6),
        ratio: makeParam(8),
        attack: makeParam(0.005),
        release: makeParam(0.18),
        connect() {},
      };
    }
    createGain() {
      return { gain: makeParam(1), connect() {} };
    }
    createOscillator() {
      return {
        type: 'sine',
        frequency: makeParam(440),
        connect() {},
        start() {},
        stop() {},
      };
    }
    createBiquadFilter() {
      return {
        type: 'lowpass',
        frequency: makeParam(500),
        Q: makeParam(1),
        connect() {},
      };
    }
    createBuffer(_ch: number, len: number) {
      const arr = new Float32Array(len);
      return { getChannelData: () => arr };
    }
    createBufferSource() {
      return { buffer: null, loop: false, connect() {}, start() {}, stop() {} };
    }
  }
  return { MockAudioContext, recordedParams };
}

describe('Procedural Audio Parameter Guards', () => {
  it('clamps NaN, Infinity, zero, and negative gains safely', () => {
    expect(safeGain(Number.NaN)).toBe(0.0001);
    expect(safeGain(Number.POSITIVE_INFINITY)).toBe(0.0001);
    expect(safeGain(-5)).toBe(0.0001);
    expect(safeGain(0)).toBe(0.0001);
    expect(safeGain(0.5)).toBe(0.5);
    expect(safeGain(9)).toBe(2.0);
  });

  it('clamps NaN and out-of-range frequencies safely', () => {
    expect(safeFreq(Number.NaN)).toBe(100);
    expect(safeFreq(-100)).toBe(20);
    expect(safeFreq(30000)).toBe(18000);
    expect(safeFreq(440)).toBe(440);
  });

  it('initializes AudioContext on user gesture, applies master/sfx/engine/mute gains, and rejects NaN params', () => {
    const listeners: Record<string, Set<() => void>> = {};
    const { MockAudioContext, recordedParams } = createMockAudioContextClass();
    const prevWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = {
      AudioContext: MockAudioContext,
      addEventListener(ev: string, fn: () => void) {
        if (!listeners[ev]) listeners[ev] = new Set();
        listeners[ev].add(fn);
      },
      removeEventListener() {},
    };

    try {
      const bus = new EventBus();
      const baseSettings: UserSettings = {
        quality: 'HIGH',
        mouseAimEnabled: true,
        mouseSensitivity: 1.0,
        invertY: false,
        masterVolume: 0.75,
        sfxVolume: 0.85,
        engineVolume: 0.65,
        muted: false,
      };
      const engine = new ProceduralAudioEngine(bus, baseSettings);
      expect(engine.getStatus().initialized).toBe(false);

      // Simulate user click gesture
      for (const fn of listeners.pointerdown ?? []) fn();
      const afterInit = engine.getStatus();
      expect(afterInit.initialized).toBe(true);
      expect(afterInit.state).toBe('running');
      expect(afterInit.masterGain).toBeCloseTo(0.75);
      expect(afterInit.sfxGain).toBeCloseTo(0.85);
      expect(afterInit.engineGain).toBeCloseTo(0.65);

      // Update SFX & Engine sliders + test NaN safety + mute toggle
      engine.applySettings({ ...baseSettings, sfxVolume: 0.3, engineVolume: 0.9 });
      expect(engine.getStatus().sfxGain).toBeCloseTo(0.3);
      expect(engine.getStatus().engineGain).toBeCloseTo(0.9);

      engine.applySettings({
        ...baseSettings,
        masterVolume: Number.NaN,
        sfxVolume: Number.NaN,
        engineVolume: -1,
      });
      expect(engine.getStatus().masterGain).toBe(0.0001);
      expect(engine.getStatus().sfxGain).toBe(0.0001);
      expect(engine.getStatus().engineGain).toBe(0.0001);

      engine.applySettings({ ...baseSettings, muted: true });
      expect(engine.getStatus().masterGain).toBe(0.0001);

      // AI cannon burst immediately before player cannon must NOT starve player Vulcan audio
      const countBeforePlayerShot = recordedParams.length;
      bus.emit('cannon:fired', { ownerId: 'OBS_1', isPlayer: false });
      const countAfterAiShot = recordedParams.length;
      bus.emit('cannon:fired', { ownerId: 'VAN_0', isPlayer: true });
      expect(recordedParams.length).toBeGreaterThan(countAfterAiShot);
      expect(recordedParams.slice(countAfterAiShot)).toContain(0.18);
      expect(countAfterAiShot).toBeGreaterThan(countBeforePlayerShot);

      expect(recordedParams.every((v) => Number.isFinite(v))).toBe(true);
    } finally {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  });
});
