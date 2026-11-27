import { describe, expect, it } from 'vitest';
import { InputManager } from '../src/core/InputManager.ts';
import { SettingsManager } from '../src/core/SettingsManager.ts';

describe('Settings Quality Presets & Controls', () => {
  it('exposes ULTRA, HIGH, and PERFORMANCE profiles with valid DPR and particle budgets', () => {
    const mgr = new SettingsManager();
    expect(mgr.getQualityConfig().preset).toBe('HIGH');

    mgr.update({ quality: 'ULTRA' });
    expect(mgr.getQualityConfig().maxDpr).toBe(2.0);
    expect(mgr.getQualityConfig().bloomEnabled).toBe(true);

    mgr.update({ quality: 'PERFORMANCE' });
    expect(mgr.getQualityConfig().maxDpr).toBe(1.0);
    expect(mgr.getQualityConfig().bloomEnabled).toBe(false);
    expect(mgr.getQualityConfig().shadowsEnabled).toBe(false);
  });

  it('maps Ctrl and X to Airbrake/Throttle Down and Shift to Afterburner/Throttle Up', () => {
    const fakeWindow: Record<string, Set<(e: unknown) => void>> = {};
    const prevWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = {
      innerWidth: 1280,
      innerHeight: 720,
      addEventListener(ev: string, fn: (e: unknown) => void) {
        if (!fakeWindow[ev]) fakeWindow[ev] = new Set();
        fakeWindow[ev].add(fn);
      },
      removeEventListener() {},
    };

    try {
      const im = new InputManager();
      im.attach();
      im.setCombatActive(true);
      for (const fn of fakeWindow.keydown ?? []) {
        fn({ code: 'KeyX', preventDefault() {} });
      }
      const resX = im.pollCombatInputs({
        quality: 'HIGH',
        mouseAimEnabled: false,
        mouseSensitivity: 1,
        invertY: false,
        masterVolume: 1,
        sfxVolume: 1,
        engineVolume: 1,
        muted: false,
      });
      expect(resX.throttleDown).toBe(true);
      expect(resX.vectorDrift).toBe(false);

      for (const fn of fakeWindow.keyup ?? []) {
        fn({ code: 'KeyX' });
      }
      for (const fn of fakeWindow.keydown ?? []) {
        fn({ code: 'ControlLeft', preventDefault() {} });
      }
      const resCtrl = im.pollCombatInputs({
        quality: 'HIGH',
        mouseAimEnabled: false,
        mouseSensitivity: 1,
        invertY: false,
        masterVolume: 1,
        sfxVolume: 1,
        engineVolume: 1,
        muted: false,
      });
      expect(resCtrl.throttleDown).toBe(true);
    } finally {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  });

  it('persists master, sfx, engine volume and mute updates in SettingsManager', () => {
    const store = new Map<string, string>();
    const prevStorage = (globalThis as { localStorage?: unknown }).localStorage;
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
    };
    try {
      const mgr = new SettingsManager();
      mgr.update({ masterVolume: 0.6, sfxVolume: 0.4, engineVolume: 0.9, muted: true });
      expect(mgr.get().masterVolume).toBe(0.6);
      expect(mgr.get().sfxVolume).toBe(0.4);
      expect(mgr.get().engineVolume).toBe(0.9);
      expect(mgr.get().muted).toBe(true);

      const reloaded = new SettingsManager();
      expect(reloaded.get().masterVolume).toBe(0.6);
      expect(reloaded.get().sfxVolume).toBe(0.4);
      expect(reloaded.get().engineVolume).toBe(0.9);
      expect(reloaded.get().muted).toBe(true);

      // Corrupted / out-of-range storage recovers safely
      store.set(
        'apex_vector_settings_v1',
        JSON.stringify({
          quality: 'INVALID_PRESET',
          mouseSensitivity: 0.01,
          masterVolume: null,
          sfxVolume: 99,
          engineVolume: -4,
          muted: 'yes',
        })
      );
      const sanitized = new SettingsManager();
      expect(sanitized.get().quality).toBe('HIGH');
      expect(sanitized.getQualityConfig().preset).toBe('HIGH');
      expect(sanitized.get().mouseSensitivity).toBe(0.4);
      expect(sanitized.get().masterVolume).toBe(0.75);
      expect(sanitized.get().sfxVolume).toBe(1);
      expect(sanitized.get().engineVolume).toBe(0);
      expect(sanitized.get().muted).toBe(false);
    } finally {
      (globalThis as { localStorage?: unknown }).localStorage = prevStorage;
    }
  });
});
