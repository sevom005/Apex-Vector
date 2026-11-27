import { safeFreq, safeGain } from './JetTurbineSynth.ts';

export class RadarLockSynth {
  private lockOsc: OscillatorNode | null = null;
  private lockGain: GainNode | null = null;
  private rwrTimer = 0;
  private stallTimer = 0;
  private chirpTimer = 0;

  init(ctx: AudioContext, dest: AudioNode): void {
    this.lockOsc = ctx.createOscillator();
    this.lockOsc.type = 'sine';
    this.lockOsc.frequency.value = 1360;

    this.lockGain = ctx.createGain();
    this.lockGain.gain.value = 0.0001;

    this.lockOsc.connect(this.lockGain);
    this.lockGain.connect(dest);
    this.lockOsc.start();
  }

  update(
    ctx: AudioContext,
    dest: AudioNode,
    dt: number,
    active: boolean,
    lockProgress: number,
    locked: boolean,
    incomingWarning: boolean,
    stallWarning: boolean
  ): void {
    const now = ctx.currentTime;
    if (!this.lockGain || !this.lockOsc) return;

    if (!active) {
      this.lockGain.gain.setTargetAtTime(0.0001, now, 0.04);
      return;
    }

    // Solid lock tone when locked
    if (locked) {
      this.lockOsc.frequency.setTargetAtTime(1420, now, 0.03);
      this.lockGain.gain.setTargetAtTime(0.055, now, 0.03);
    } else {
      this.lockGain.gain.setTargetAtTime(0.0001, now, 0.03);
      if (lockProgress > 0.12) {
        this.chirpTimer -= dt;
        if (this.chirpTimer <= 0) {
          this.chirpTimer = 0.28 - lockProgress * 0.14;
          this.beep(ctx, dest, 860 + lockProgress * 420, 0.04, 0.045);
        }
      }
    }

    // Urgent RWR missile warning klaxon
    if (incomingWarning) {
      this.rwrTimer -= dt;
      if (this.rwrTimer <= 0) {
        this.rwrTimer = 0.22;
        this.beep(ctx, dest, 1780, 0.08, 0.085);
      }
    }

    // Stall caution tone
    if (stallWarning) {
      this.stallTimer -= dt;
      if (this.stallTimer <= 0) {
        this.stallTimer = 0.45;
        this.beep(ctx, dest, 440, 0.14, 0.075);
      }
    }
  }

  playHitConfirm(ctx: AudioContext, dest: AudioNode): void {
    this.beep(ctx, dest, 1960, 0.035, 0.08);
  }

  playKillChime(ctx: AudioContext, dest: AudioNode): void {
    const now = ctx.currentTime;
    this.beepAt(ctx, dest, 1040, now, 0.07, 0.1);
    this.beepAt(ctx, dest, 1560, now + 0.06, 0.11, 0.1);
  }

  private beep(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    dur: number,
    vol: number
  ): void {
    this.beepAt(ctx, dest, freq, ctx.currentTime, dur, vol);
  }

  private beepAt(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    startTime: number,
    dur: number,
    vol: number
  ): void {
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(safeFreq(freq), startTime);
    const g = ctx.createGain();
    g.gain.setValueAtTime(safeGain(vol), startTime);
    g.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);
    osc.connect(g);
    g.connect(dest);
    osc.start(startTime);
    osc.stop(startTime + dur + 0.01);
  }
}
