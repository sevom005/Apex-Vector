import { safeFreq, safeGain } from './JetTurbineSynth.ts';

export class WeaponAudioSynth {
  private lastPlayerCannonTime = 0;
  private lastAiCannonTime = 0;

  playCannonPulse(ctx: AudioContext, dest: AudioNode, noiseBuffer: AudioBuffer, isPlayer: boolean): void {
    const now = ctx.currentTime;
    if (isPlayer) {
      if (now - this.lastPlayerCannonTime < 0.048) return;
      this.lastPlayerCannonTime = now;
    } else {
      if (now - this.lastAiCannonTime < 0.14) return;
      this.lastAiCannonTime = now;
    }

    const vol = isPlayer ? 0.18 : 0.04;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(safeFreq(135 + Math.random() * 18), now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.045);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(safeGain(vol), now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + 0.055);

    const n = ctx.createBufferSource();
    n.buffer = noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1450;
    bp.Q.value = 1.1;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(safeGain(vol * 0.75), now);
    ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.042);

    n.connect(bp);
    bp.connect(ng);
    ng.connect(dest);
    n.start(now);
    n.stop(now + 0.048);
  }

  playMissileLaunch(ctx: AudioContext, dest: AudioNode, noiseBuffer: AudioBuffer, isPlayer: boolean): void {
    const now = ctx.currentTime;
    const vol = isPlayer ? 0.35 : 0.08;

    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2400, now);
    bp.frequency.exponentialRampToValueAtTime(480, now + 0.55);
    bp.Q.value = 0.9;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(safeGain(vol), now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.62);

    src.connect(bp);
    bp.connect(g);
    g.connect(dest);
    src.start(now);
    src.stop(now + 0.65);
  }

  playFlarePop(ctx: AudioContext, dest: AudioNode, noiseBuffer: AudioBuffer): void {
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1800;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);

    src.connect(hp);
    hp.connect(g);
    g.connect(dest);
    src.start(now);
    src.stop(now + 0.18);
  }

  playExplosion(ctx: AudioContext, dest: AudioNode, noiseBuffer: AudioBuffer, intensity: number): void {
    const now = ctx.currentTime;
    const vol = safeGain(0.45 * Math.min(1.2, intensity));

    // Sub-bass impact drop
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(105, now);
    sub.frequency.exponentialRampToValueAtTime(24, now + 0.55);
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(vol, now);
    sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.7);
    sub.connect(sg);
    sg.connect(dest);
    sub.start(now);
    sub.stop(now + 0.72);

    // Muffled explosion roar
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(980, now);
    lp.frequency.exponentialRampToValueAtTime(140, now + 0.9);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(vol * 0.9, now);
    ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.95);

    src.connect(lp);
    lp.connect(ng);
    ng.connect(dest);
    src.start(now);
    src.stop(now + 1.0);
  }
}
