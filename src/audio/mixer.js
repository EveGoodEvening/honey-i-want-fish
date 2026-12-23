// Buses and master chain.
//   sfx   (the world)      ─► LP ─► LP ─┬─► world ─► pre      LPs = the medium: wide open in air,
//   close (your own gear)  ─► LP ───────┤                      dark under water and darker with depth
//   body  (inside you)     ─► LP ───────┤
//   under / air ambience   ─► LP each ──┘   … sends ─► dark (water) or open (air) convolution
//   music ─► LP ─► level ─► pre, send ─► hall
//   ui ─► pre
//   pre ─► HP ─► master ─► glue ─► limiter ─► soft clip ─► out
import { Smooth, chain } from './voice.js';
import { softClip } from './dsp.js';

export class Mixer {
  constructor(ctx) {
    this.ctx = ctx;
    const gain = (v = 1) => { const g = ctx.createGain(); g.gain.value = v; return g; };
    const flt = (type, f, q = 0.6) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
    const comp = (th, knee, ratio, a, r) => {
      const c = ctx.createDynamicsCompressor();
      c.threshold.value = th; c.knee.value = knee; c.ratio.value = ratio; c.attack.value = a; c.release.value = r; return c;
    };
    // Chrome's compressors add make-up gain; the trim in front takes it back out.
    const pre = gain(0.62); const master = gain(0); const clip = ctx.createWaveShaper(); clip.curve = softClip();
    this.outNode = gain(0.5);
    chain(pre, flt('highpass', 26), master, comp(-17, 12, 2.5, 0.015, 0.3), comp(-3, 0, 20, 0.001, 0.13), this.outNode, clip, ctx.destination);
    this.master = new Smooth(master.gain, 0);

    const world = gain(1); const worldLP = flt('lowpass', 20000); chain(world, worldLP, pre);
    this.world = new Smooth(world.gain, 1); this.worldCut = new Smooth(worldLP.frequency, 20000);

    const conv = () => { const c = ctx.createConvolver(); c.normalize = false; return c; };
    this.dark = gain(1); this.darkConv = conv(); chain(this.dark, flt('highpass', 110), this.darkConv, gain(0.9), world);
    this.hall = gain(1); this.hallConv = conv(); chain(this.hall, flt('highpass', 160), this.hallConv, gain(0.8), pre);

    this.sfx = gain(1); const a = flt('lowpass', 18000); const b = flt('lowpass', 18000); const sOut = gain(1);
    chain(this.sfx, a, b, sOut, world); const sSend = gain(0); chain(sOut, sSend, this.dark);
    this.cutA = new Smooth(a.frequency, 18000, 0.02); this.cutB = new Smooth(b.frequency, 18000, 0.02); this.wet = new Smooth(sSend.gain, 0);

    this.close = gain(1); const c = flt('lowpass', 18000); const cSend = gain(0); chain(this.close, c, world); chain(c, cSend, this.dark);
    this.cutC = new Smooth(c.frequency, 18000, 0.02); this.wetC = new Smooth(cSend.gain, 0);
    this.body = gain(1); chain(this.body, flt('lowpass', 420), world);

    this.under = gain(1); const u = flt('lowpass', 9000); const uSend = gain(0.2); chain(this.under, u, world); chain(u, uSend, this.dark);
    this.cutU = new Smooth(u.frequency, 9000, 0.02);
    this.air = gain(1); const r = flt('lowpass', 16000); chain(this.air, r, world); this.cutR = new Smooth(r.frequency, 16000, 0.02);

    this.music = gain(1); const m = flt('lowpass', 14000); const mv = gain(0); const mSend = gain(0.34); chain(this.music, m, mv, pre); chain(mv, mSend, this.hall);
    this.cutM = new Smooth(m.frequency, 14000, 0.02); this.musicVol = new Smooth(mv.gain, 0);
    this.ui = gain(1); this.ui.connect(pre);
  }
  /** Impulse responses arrive later: they are built in the background after unlock. */
  pump(bank) {
    const sr = this.ctx.sampleRate;
    for (const [node, key] of [[this.darkConv, `irDark#0@${sr}`], [this.hallConv, `irHall#0@${sr}`]]) {
      if (node.buffer) continue;
      if (!bank.has(key)) { bank.want(key); return false; }
      node.buffer = bank.get(key); return false; // one per frame
    }
    return true;
  }
  /** under 0|1, depth in metres, fog 0..1 = consciousness closing in, paused. */
  medium(now, under, depth, fog, paused) {
    const cut = under ? 3000 / (1 + depth / 38) + 500 : 18000; const k = 1 - fog * 0.93; const tau = 0.05;
    this.cutA.set(cut * k, now, tau); this.cutB.set(Math.min(18000, cut * 1.3) * k, now, tau);
    this.cutC.set((under ? 7000 - Math.min(2600, depth * 30) : 18000) * k, now, tau);
    this.cutU.set((under ? 8000 / (1 + depth / 30) + 400 : 500) * k, now, tau);
    this.cutR.set(under ? 260 : 16000 * k, now, tau);
    this.wet.set(under ? 0.5 : 0, now, tau); this.wetC.set(under ? 0.16 : 0, now, tau);
    this.world.set(paused ? 0.1 : 1, now, 0.12); this.worldCut.set(paused ? 600 : 20000, now, 0.1);
  }
}
