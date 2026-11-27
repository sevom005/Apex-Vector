import type { QualityConfig, QualityPreset, UserSettings } from './types.ts';

const QUALITY_PROFILES: Record<QualityPreset, QualityConfig> = {
  ULTRA: {
    preset: 'ULTRA',
    maxDpr: 2.0,
    bloomEnabled: true,
    bloomStrength: 0.55,
    cloudPuffs: 420,
    maxParticles: 1800,
    terrainSegments: 192,
    oceanSegments: 160,
    shadowsEnabled: true,
  },
  HIGH: {
    preset: 'HIGH',
    maxDpr: 1.5,
    bloomEnabled: true,
    bloomStrength: 0.45,
    cloudPuffs: 280,
    maxParticles: 1200,
    terrainSegments: 144,
    oceanSegments: 128,
    shadowsEnabled: true,
  },
  PERFORMANCE: {
    preset: 'PERFORMANCE',
    maxDpr: 1.0,
    bloomEnabled: false,
    bloomStrength: 0,
    cloudPuffs: 180,
    maxParticles: 700,
    terrainSegments: 104,
    oceanSegments: 96,
    shadowsEnabled: false,
  },
};

const STORAGE_KEY = 'apex_vector_settings_v1';

export class SettingsManager {
  private settings: UserSettings;
  private listeners = new Set<(s: UserSettings, q: QualityConfig) => void>();

  constructor() {
    this.settings = this.load();
  }

  private load(): UserSettings {
    const defaults: UserSettings = {
      quality: 'HIGH',
      mouseAimEnabled: true,
      mouseSensitivity: 1.0,
      invertY: false,
      masterVolume: 0.75,
      sfxVolume: 0.85,
      engineVolume: 0.65,
      muted: false,
    };
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
      if (!raw) return defaults;
      const parsed = JSON.parse(raw) as Partial<UserSettings>;
      const clampFinite = (v: unknown, min: number, max: number, fallback: number): number =>
        typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
      const validQuality =
        parsed.quality === 'ULTRA' || parsed.quality === 'HIGH' || parsed.quality === 'PERFORMANCE'
          ? parsed.quality
          : defaults.quality;
      return {
        quality: validQuality,
        mouseAimEnabled: typeof parsed.mouseAimEnabled === 'boolean' ? parsed.mouseAimEnabled : defaults.mouseAimEnabled,
        mouseSensitivity: clampFinite(parsed.mouseSensitivity, 0.4, 2.2, defaults.mouseSensitivity),
        invertY: typeof parsed.invertY === 'boolean' ? parsed.invertY : defaults.invertY,
        masterVolume: clampFinite(parsed.masterVolume, 0, 1, defaults.masterVolume),
        sfxVolume: clampFinite(parsed.sfxVolume, 0, 1, defaults.sfxVolume),
        engineVolume: clampFinite(parsed.engineVolume, 0, 1, defaults.engineVolume),
        muted: typeof parsed.muted === 'boolean' ? parsed.muted : defaults.muted,
      };
    } catch {
      return defaults;
    }
  }

  private save(): void {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
      }
    } catch {
      // Ignore storage failures in restricted contexts
    }
  }

  get(): Readonly<UserSettings> {
    return this.settings;
  }

  getQualityConfig(): QualityConfig {
    return QUALITY_PROFILES[this.settings.quality];
  }

  update(patch: Partial<UserSettings>): void {
    this.settings = { ...this.settings, ...patch };
    this.save();
    const q = this.getQualityConfig();
    for (const fn of this.listeners) {
      fn(this.settings, q);
    }
  }

  onChange(fn: (s: UserSettings, q: QualityConfig) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
}
