import type { EventBus } from '../core/EventBus.ts';
import type { AircraftEntity, UserSettings } from '../core/types.ts';
import { JetTurbineSynth, safeGain } from './JetTurbineSynth.ts';
import { RadarLockSynth } from './RadarLockSynth.ts';
import { SonicBoomSynth } from './SonicBoomSynth.ts';
import { WeaponAudioSynth } from './WeaponAudioSynth.ts';

export class ProceduralAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private turbine: JetTurbineSynth | null = null;
  private readonly weapons = new WeaponAudioSynth();
  private readonly radar = new RadarLockSynth();
  private readonly sonicBoom = new SonicBoomSynth();
  private settings: UserSettings;

  constructor(bus: EventBus, initialSettings: UserSettings) {
    this.settings = initialSettings;

    const unlock = (): void => {
      this.ensureInitialized();
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    window.addEventListener('click', unlock, { passive: true });

    bus.on('cannon:fired', (e) => {
      if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
      this.weapons.playCannonPulse(this.ctx, this.sfxGain, this.noiseBuffer, e.isPlayer);
    });
    bus.on('missile:fired', (e) => {
      if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
      this.weapons.playMissileLaunch(this.ctx, this.sfxGain, this.noiseBuffer, e.isPlayer);
    });
    bus.on('flare:deployed', (e) => {
      if (!e.isPlayer || !this.ctx || !this.sfxGain || !this.noiseBuffer) return;
      this.weapons.playFlarePop(this.ctx, this.sfxGain, this.noiseBuffer);
    });
    bus.on('hit:confirmed', (e) => {
      if (!e.isPlayer || !this.ctx || !this.sfxGain) return;
      this.radar.playHitConfirm(this.ctx, this.sfxGain);
    });
    bus.on('entity:destroyed', (e) => {
      if (e.killerId === 'VAN_0' && this.ctx && this.sfxGain) {
        this.radar.playKillChime(this.ctx, this.sfxGain);
      }
    });
    bus.on('explosion', (e) => {
      if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
      const intensity = e.isPlayerNear ? Math.min(1.2, e.scale * 0.55) : 0.14;
      this.weapons.playExplosion(this.ctx, this.sfxGain, this.noiseBuffer, intensity);
    });
    bus.on('mach:crossed', (e) => {
      if (!e.isPlayer || !this.ctx || !this.sfxGain || !this.noiseBuffer) return;
      this.sonicBoom.play(this.ctx, this.sfxGain, this.noiseBuffer);
    });
  }

  private ensureInitialized(): void {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -12;
    compressor.knee.value = 6;
    compressor.ratio.value = 8;
    compressor.attack.value = 0.005;
    compressor.release.value = 0.18;
    compressor.connect(ctx.destination);

    const masterGain = ctx.createGain();
    masterGain.connect(compressor);

    const engineGain = ctx.createGain();
    engineGain.connect(masterGain);

    const sfxGain = ctx.createGain();
    sfxGain.connect(masterGain);

    // Pre-bake 1.5s reusable white-noise buffer
    const len = Math.floor(ctx.sampleRate * 1.5);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    this.ctx = ctx;
    this.masterGain = masterGain;
    this.engineGain = engineGain;
    this.sfxGain = sfxGain;
    this.noiseBuffer = buf;

    this.turbine = new JetTurbineSynth(ctx, engineGain, buf);
    this.radar.init(ctx, sfxGain);
    this.applySettings(this.settings);
  }

  applySettings(settings: UserSettings): void {
    this.settings = settings;
    if (!this.ctx || !this.masterGain || !this.engineGain || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const master = settings.muted ? 0.0001 : safeGain(settings.masterVolume);
    this.masterGain.gain.setTargetAtTime(master, now, 0.04);
    this.engineGain.gain.setTargetAtTime(safeGain(settings.engineVolume), now, 0.04);
    this.sfxGain.gain.setTargetAtTime(safeGain(settings.sfxVolume), now, 0.04);
  }

  getStatus(): {
    initialized: boolean;
    state: AudioContextState | 'uninitialized';
    sampleRate: number;
    masterGain: number;
    engineGain: number;
    sfxGain: number;
    muted: boolean;
    masterSetting: number;
    sfxSetting: number;
    engineSetting: number;
  } {
    return {
      initialized: Boolean(this.ctx),
      state: this.ctx ? this.ctx.state : 'uninitialized',
      sampleRate: this.ctx ? this.ctx.sampleRate : 0,
      masterGain: this.masterGain ? this.masterGain.gain.value : 0,
      engineGain: this.engineGain ? this.engineGain.gain.value : 0,
      sfxGain: this.sfxGain ? this.sfxGain.gain.value : 0,
      muted: this.settings.muted,
      masterSetting: this.settings.masterVolume,
      sfxSetting: this.settings.sfxVolume,
      engineSetting: this.settings.engineVolume,
    };
  }

  update(dt: number, inCombat: boolean, player: AircraftEntity | null): void {
    if (!this.ctx || !this.turbine || !this.sfxGain) return;
    const active = inCombat && Boolean(player?.alive);
    if (player && active) {
      this.turbine.update(
        this.ctx,
        true,
        player.flight.throttle,
        player.flight.mach,
        player.flight.afterburnerActive,
        player.flight.driftActive
      );
      this.radar.update(
        this.ctx,
        this.sfxGain,
        dt,
        true,
        player.weapons.lockProgress,
        player.weapons.locked,
        player.incomingMissileWarning,
        player.flight.stallWarning
      );
    } else {
      this.turbine.update(this.ctx, false, 0, 0, false, false);
      this.radar.update(this.ctx, this.sfxGain, dt, false, 0, false, false, false);
    }
  }
}
