export function safeGain(v: number): number {
  return Number.isFinite(v) ? Math.max(0.0001, Math.min(2.0, v)) : 0.0001;
}

export function safeFreq(v: number): number {
  return Number.isFinite(v) ? Math.max(20, Math.min(18000, v)) : 100;
}

export class JetTurbineSynth {
  private readonly osc1: OscillatorNode;
  private readonly osc2: OscillatorNode;
  private readonly oscGain: GainNode;
  private readonly noiseFilter: BiquadFilterNode;
  private readonly noiseGain: GainNode;
  private readonly abFilter: BiquadFilterNode;
  private readonly abGain: GainNode;

  constructor(ctx: AudioContext, destination: AudioNode, noiseBuffer: AudioBuffer) {
    this.osc1 = ctx.createOscillator();
    this.osc1.type = 'sawtooth';
    this.osc1.frequency.value = 82;

    this.osc2 = ctx.createOscillator();
    this.osc2.type = 'triangle';
    this.osc2.frequency.value = 164;

    this.oscGain = ctx.createGain();
    this.oscGain.gain.value = 0.0001;

    const oscFilter = ctx.createBiquadFilter();
    oscFilter.type = 'lowpass';
    oscFilter.frequency.value = 460;

    this.osc1.connect(oscFilter);
    this.osc2.connect(oscFilter);
    oscFilter.connect(this.oscGain);
    this.oscGain.connect(destination);

    // Jet wash broadband noise
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuffer;
    noiseSrc.loop = true;

    this.noiseFilter = ctx.createBiquadFilter();
    this.noiseFilter.type = 'bandpass';
    this.noiseFilter.frequency.value = 540;
    this.noiseFilter.Q.value = 0.85;

    this.noiseGain = ctx.createGain();
    this.noiseGain.gain.value = 0.0001;

    noiseSrc.connect(this.noiseFilter);
    this.noiseFilter.connect(this.noiseGain);
    this.noiseGain.connect(destination);

    // Afterburner low-end rumble
    const abSrc = ctx.createBufferSource();
    abSrc.buffer = noiseBuffer;
    abSrc.loop = true;

    this.abFilter = ctx.createBiquadFilter();
    this.abFilter.type = 'lowpass';
    this.abFilter.frequency.value = 115;

    this.abGain = ctx.createGain();
    this.abGain.gain.value = 0.0001;

    abSrc.connect(this.abFilter);
    this.abFilter.connect(this.abGain);
    this.abGain.connect(destination);

    this.osc1.start();
    this.osc2.start();
    noiseSrc.start();
    abSrc.start();
  }

  update(
    ctx: AudioContext,
    active: boolean,
    throttle: number,
    mach: number,
    afterburner: boolean,
    driftActive: boolean
  ): void {
    const now = ctx.currentTime;
    if (!active) {
      this.oscGain.gain.setTargetAtTime(0.0001, now, 0.08);
      this.noiseGain.gain.setTargetAtTime(0.0001, now, 0.08);
      this.abGain.gain.setTargetAtTime(0.0001, now, 0.08);
      return;
    }

    const spdRatio = Math.min(1.5, Math.max(0.15, mach));
    const baseF = 72 + throttle * 65 + spdRatio * 55;
    this.osc1.frequency.setTargetAtTime(safeFreq(baseF), now, 0.06);
    this.osc2.frequency.setTargetAtTime(safeFreq(baseF * 2.02), now, 0.06);
    this.oscGain.gain.setTargetAtTime(safeGain(0.055 + throttle * 0.06), now, 0.06);

    const washF = 420 + spdRatio * 680 + (driftActive ? 260 : 0);
    this.noiseFilter.frequency.setTargetAtTime(safeFreq(washF), now, 0.08);
    this.noiseGain.gain.setTargetAtTime(safeGain(0.08 + throttle * 0.14), now, 0.08);

    const abLevel = afterburner ? 0.34 : driftActive ? 0.22 : 0.02;
    this.abFilter.frequency.setTargetAtTime(safeFreq(afterburner ? 165 : 95), now, 0.08);
    this.abGain.gain.setTargetAtTime(safeGain(abLevel), now, 0.08);
  }
}
