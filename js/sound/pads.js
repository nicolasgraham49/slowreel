// pads.js - [Golden Hour renovation] the dream pad roster. Slow attacks, long releases, movement without
// harshness - every pad here is built to sit under a piano or strings and make the room feel bigger.
// Pure Web Audio synthesis (no samples), same definition format as instruments.js.
//   cathedralpad  warm analog pad: detuned saws + a sine sub under a lowpass that itself drifts, slowly
//   shimmerpad    saws with octave-up partials that bloom in late, like light arriving after the chord
//   glasspad      ice and glass: sparse sine partials beating against each other, cool and weightless
import { clamp, mtof, rng, disconnectAll, release as relParam } from './util.js?v=11';

const P = (id, name, min, max, def, extra = {}) => ({ id, name, min, max, default: def, unit: '', ...extra });
const R = rng(5150);
const rand = (a = 0, b = 1) => a + (b - a) * R();
const vel2amp = v => Math.pow(clamp(v, 0, 1), 1.4);

class Voice {
  constructor(ctx, env, t) {
    this.ctx = ctx; this.env = env; this.t0 = t; this.out = ctx.createGain(); this.out.gain.value = 1;
    this.srcs = []; this.nodes = [this.out]; this.amps = []; this.rel = 0.5; this.endTime = Infinity; this.released = false;
  }
  node(n) { this.nodes.push(n); return n; }
  gain(v = 1) { const g = this.ctx.createGain(); g.gain.value = v; return this.node(g); }
  filter(type, f, q = 0.7) { const b = this.ctx.createBiquadFilter(); b.type = type; b.frequency.value = clamp(f, 10, 20000); b.Q.value = q; return this.node(b); }
  pan(v) { const p = this.ctx.createStereoPanner(); p.pan.value = clamp(v, -1, 1); return this.node(p); }
  osc(type, freq, t) {
    const o = this.ctx.createOscillator();
    if (typeof type === 'string') o.type = type; else o.setPeriodicWave(type);
    o.frequency.value = freq; o.start(t); this.srcs.push(o); return this.node(o);
  }
  release(t, r = this.rel) {
    if (this.released) return; this.released = true;
    t = Math.max(t, this.ctx.currentTime);
    for (const a of this.amps) relParam(a, t, r);
    this.stop(t + r * 1.7 + 0.05);
  }
  stop(t) {
    t = Math.max(t, this.ctx.currentTime);
    if (t >= this.endTime) return;
    this.endTime = t;
    for (const s of this.srcs) { try { s.stop(t); } catch (e) { } }
    const first = this.srcs[0];
    if (first) first.onended = () => { if (this.dead) return; disconnectAll(...this.nodes); this.dead = true; this.env.voiceEnded?.(this); };
    else this.dead = true;
  }
  kill(t) { for (const a of this.amps) relParam(a, t, 0.04); this.released = true; this.stop(t + 0.08); }
}

// ---------------------------------------------------------------- 1. Cathedral Pad (warm analog)
const cathedralpad = {
  id: 'cathedralpad', name: 'Cathedral Pad', kind: 'synth', maxVoices: 7,
  params: [P('warmth', 'Warmth', 0, 1, 0.55), P('drift', 'Drift', 0, 1, 0.5), P('swell', 'Swell', 0, 1, 0.6), P('air', 'Air', 0, 1, 0.25),
    P('level', 'Level', 0, 1.5, 1)],
  macros: ['warmth', 'drift', 'swell', 'air'],
  presets: [
    { id: 'golden-nave', name: 'Golden Nave', params: {} },
    { id: 'soft-walls', name: 'Soft Walls', params: { warmth: 0.75, drift: 0.35, swell: 0.8, air: 0.15 } },
    { id: 'dusk-hall', name: 'Dusk Hall', params: { warmth: 0.45, drift: 0.65, swell: 0.5, air: 0.4, level: 1.05 } },
  ],
  voice(ctx, env, p, midi, vel, t) {
    const v = new Voice(ctx, env, t), f = mtof(midi), a = vel2amp(vel);
    const amp = v.gain(0); v.amps.push(amp.gain); amp.connect(v.out);
    const cut = clamp(5200 * Math.pow(0.14, p.warmth), 500, 7000);
    const lp = v.filter('lowpass', cut, 0.6);
    const shelf = v.filter('highshelf', 5200, 0.7); shelf.gain.value = -4 + p.air * 5;   // air lifts the top shelf, gently
    lp.connect(shelf); shelf.connect(amp);
    // two detuned saws left/right + a triangle at pitch + a sine sub below
    const mk = (type, det, pan, lv) => {
      const o = v.osc(type, f, t); o.detune.value = det;
      const g = v.gain(lv), pn = v.pan(pan);
      o.connect(g); g.connect(pn); pn.connect(lp); return o;
    };
    const oscs = [mk('sawtooth', -6, -0.3, 0.3), mk('sawtooth', 6, 0.3, 0.3), mk('triangle', 1, 0, 0.34)];
    const sub = v.osc('sine', f * 0.5, t), sg = v.gain(0.3); sub.connect(sg); sg.connect(lp); oscs.push(sub);
    // drift: the roof of the sound breathes open and closed over ~20 seconds, never the same twice
    if (p.drift > 0.01 && !env.light) {
      const l = v.osc('sine', 0.045 + p.drift * 0.05, t), lg = v.gain(p.drift * cut * 0.35);
      l.connect(lg); lg.connect(lp.detune);
      const l2 = v.osc('sine', 0.07, t), lg2 = v.gain(p.drift * 5);
      l2.connect(lg2); oscs.forEach(o => lg2.connect(o.detune));
    }
    const at = 0.4 + p.swell * 3.4;
    amp.gain.setValueAtTime(0, t); amp.gain.setTargetAtTime(a * 0.15 * p.level, t, at / 2.4);
    v.rel = 1.1 + p.swell * 2.6;
    return v;
  },
};

// ---------------------------------------------------------------- 2. Shimmer Pad
const shimmerpad = {
  id: 'shimmerpad', name: 'Shimmer Pad', kind: 'synth', maxVoices: 7,
  params: [P('shine', 'Shine', 0, 1, 0.5), P('bloom', 'Bloom', 0, 1, 0.6), P('swell', 'Swell', 0, 1, 0.55), P('drift', 'Drift', 0, 1, 0.4),
    P('level', 'Level', 0, 1.5, 1)],
  macros: ['shine', 'bloom', 'swell', 'drift'],
  presets: [
    { id: 'angel-shimmer', name: 'Angel Shimmer', params: {} },
    { id: 'high-windows', name: 'High Windows', params: { shine: 0.7, bloom: 0.8, swell: 0.7, drift: 0.3, level: 0.9 } },
    { id: 'far-choir-saw', name: 'Far Light', params: { shine: 0.35, bloom: 0.45, swell: 0.85, drift: 0.6 } },
  ],
  voice(ctx, env, p, midi, vel, t) {
    const v = new Voice(ctx, env, t), f = mtof(midi), a = vel2amp(vel);
    const amp = v.gain(0); v.amps.push(amp.gain); amp.connect(v.out);
    const lp = v.filter('lowpass', clamp(2600 + p.shine * 4200, 600, 9000), 0.5); lp.connect(amp);
    const s1 = v.osc('sawtooth', f, t), s2 = v.osc('sawtooth', f, t);
    s1.detune.value = -5; s2.detune.value = 5;
    const sg = v.gain(0.26); s1.connect(sg); s2.connect(sg); sg.connect(lp);
    const tri = v.osc('triangle', f, t), tg = v.gain(0.3); tri.connect(tg); tg.connect(lp);
    // the shimmer: octave and fifth sines that are not there when the chord lands - they bloom in
    // a second later and hang after it, the way light stays in a room after the sun moves.
    if (p.bloom > 0.01) {
      for (const [r, lv, pan] of [[2, 0.16, -0.25], [2, 0.16, 0.25], [3.01, 0.08, 0]]) {
        const o = v.osc('sine', f * r, t), g = v.gain(0), pn = v.pan(pan);
        o.connect(g); g.connect(pn); pn.connect(amp);
        g.gain.setValueAtTime(0, t); g.gain.setTargetAtTime(lv * p.bloom * (0.4 + p.shine * 0.6), t + 0.7, 1.1);
        v.amps.push(g.gain);
      }
    }
    if (p.drift > 0.01 && !env.light) {
      const l = v.osc('sine', 0.06, t), lg = v.gain(p.drift * 6);
      l.connect(lg); lg.connect(s1.detune); lg.connect(s2.detune);
    }
    const at = 0.35 + p.swell * 3;
    amp.gain.setValueAtTime(0, t); amp.gain.setTargetAtTime(a * 0.15 * p.level, t, at / 2.4);
    v.rel = 1.3 + p.swell * 2.4;
    return v;
  },
};

// ---------------------------------------------------------------- 3. Glass Pad (ice)
const glasspad = {
  id: 'glasspad', name: 'Glass Pad', kind: 'synth', maxVoices: 8,
  params: [P('ice', 'Ice', 0, 1, 0.45), P('shimmer', 'Shimmer', 0, 1, 0.5), P('swell', 'Swell', 0, 1, 0.55), P('motion', 'Motion', 0, 1, 0.4),
    P('level', 'Level', 0, 1.5, 1)],
  macros: ['ice', 'shimmer', 'swell', 'motion'],
  presets: [
    { id: 'ice-flowers', name: 'Ice Flowers', params: {} },
    { id: 'winter-light', name: 'Winter Light', params: { ice: 0.3, shimmer: 0.65, swell: 0.75, motion: 0.3 } },
    { id: 'frozen-lake', name: 'Frozen Lake', params: { ice: 0.65, shimmer: 0.4, swell: 0.45, motion: 0.6, level: 0.9 } },
  ],
  voice(ctx, env, p, midi, vel, t) {
    const v = new Voice(ctx, env, t), f = mtof(midi), a = vel2amp(vel);
    const amp = v.gain(0); v.amps.push(amp.gain); amp.connect(v.out);
    const bp = v.filter('bandpass', clamp(f * (1.5 + p.ice * 2.5), 300, 7000), 0.45); bp.connect(amp);
    const direct = v.gain(0.5); direct.connect(amp);
    // sparse sine partials, each a couple of cents off true, beating slowly against each other
    const parts = [[1, 0.5], [2.003, 0.26], [2.99, 0.16], [4.16, 0.1], [5.43, 0.06]];
    parts.forEach(([r, lv], i) => {
      if (f * r > 15000) return;
      const o = v.osc('sine', f * r, t); o.detune.value = (i - 2) * 2.5;
      const g = v.gain(lv * (i === 0 ? 1 : 0.4 + p.shimmer * 0.8)), pn = v.pan((i - 2) * 0.16);
      o.connect(g); g.connect(pn); pn.connect(i === 0 ? direct : bp);
      if (p.motion > 0.01 && !env.light) {   // each partial shivers at its own slow rate
        const l = v.osc('sine', 0.05 + i * 0.037, t), lg = v.gain(p.motion * 0.1);
        l.connect(lg); lg.connect(g.gain);
      }
    });
    const at = 0.5 + p.swell * 3.6;
    amp.gain.setValueAtTime(0, t); amp.gain.setTargetAtTime(a * 0.17 * p.level, t, at / 2.4);
    v.rel = 1.4 + p.swell * 2.6;
    return v;
  },
};

export const DREAM_PADS = [cathedralpad, shimmerpad, glasspad];
