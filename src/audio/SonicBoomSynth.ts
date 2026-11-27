import { safeGain } from './JetTurbineSynth.ts';

export class SonicBoomSynth {
  play(ctx: AudioContext, dest: AudioNode, noiseBuffer: AudioBuffer): void {
    const now = ctx.currentTime;

    // Sharp pressure crack
    const crack = ctx.createBufferSource();
    crack.buffer = noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(1200, now);
    hp.frequency.exponentialRampToValueAtTime(180, now + 0.35);
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(safeGain(0.45), now);
    cg.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);

    crack.connect(hp);
    hp.connect(cg);
    cg.connect(dest);
    crack.start(now);
    crack.stop(now + 0.4);

    // Deep shock wave thump
    const thump = ctx.createOscillator();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(110, now);
    thump.frequency.exponentialRampToValueAtTime(28, now + 0.42);
    const tg = ctx.createGain();
    tg.gain.setValueAtTime(safeGain(0.42), now);
    tg.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
    thump.connect(tg);
    tg.connect(dest);
    thump.start(now);
    thump.stop(now + 0.48);
  }
}
