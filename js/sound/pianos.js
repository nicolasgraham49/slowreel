// pianos.js - [Golden Hour renovation] the Grand Piano, Slowreel's crown-jewel keyboard.
// Pure Web Audio synthesis (no samples), same definition format as instruments.js.
// Built like a real grand, in layers:
//   - two unison strings per note, a few cents apart, so the tone choruses gently as it decays
//   - velocity brightness: a harder touch opens the lowpass and lifts the upper partials,
//     a soft touch stays dark and round (three-ish velocity layers, blended, not switched)
//   - a felt layer that softens the attack and pulls a blanket over the top when you ask for it
//   - pedal: sympathetic resonance - quiet 2nd/3rd/4th partials that ring on after the note,
//     and a damper release that stretches so chords melt into each other
//   - hammer thump and a whisper of key noise, kept low, because a piano is also wood and felt
import { clamp, mtof, rng, disconnectAll, release as relParam } from './util.js?v=11';
import { wave, noiseBuffer } from './util.js?v=11';

const P = (id, name, min, max, def, extra = {}) => ({ id, name, min, max, default: def, unit: '', ...extra });
const keyScale = (midi, per = 24) => Math.pow(2, (60 - midi) / per);
const R = rng(777001);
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
  osc(type, freq, t) {
    const o = this.ctx.createOscillator();
    if (typeof type === 'string') o.type = type; else o.setPeriodicWave(type);
    o.frequency.value = freq; o.start(t); this.srcs.push(o); return this.node(o);
  }
  noise(t) {
    const s = this.ctx.createBufferSource(); s.buffer = noiseBuffer(this.ctx, 'white'); s.loop = true;
    s.start(t, rand(0, 5)); this.srcs.push(s); return this.node(s);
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

const grand = {
  id: 'grand', name: 'Grand Piano', kind: 'synth', maxVoices: 12,
  params: [P('bright', 'Bright', 0, 1, 0.5), P('felt', 'Felt', 0, 1, 0.25), P('pedal', 'Pedal', 0, 1, 0.45), P('wobble', 'Wobble', 0, 1, 0.2),
    P('sustain', 'Sustain', 0, 1, 0.6), P('level', 'Level', 0, 1.5, 1)],
  macros: ['bright', 'felt', 'pedal', 'wobble'],
  presets: [
    { id: 'golden-hour-grand', name: 'Golden Hour Grand', params: {} },
    { id: 'felt-grand', name: 'Felt Grand', params: { bright: 0.25, felt: 0.85, pedal: 0.6, sustain: 0.55, wobble: 0.15 } },
    { id: 'rainy-grand', name: 'Rainy Window', params: { bright: 0.35, felt: 0.55, pedal: 0.5, sustain: 0.7, wobble: 0.65 } },
    { id: 'first-light-grand', name: 'First Light', params: { bright: 0.55, felt: 0.35, pedal: 0.55, sustain: 0.75, wobble: 0.2 } },
  ],
  voice(ctx, env, p, midi, vel, t) {
    const v = new Voice(ctx, env, t), f = mtof(midi), ks = keyScale(midi), a = vel2amp(vel);
    const w = wave(ctx, 'grand', [1, 0.5, 0.34, 0.2, 0.13, 0.09, 0.06, 0.04, 0.026, 0.017, 0.011, 0.007]);
    // velocity brightness: touch opens the lid. soft hands stay under the felt, hard hands ring.
    const velBright = 0.25 + vel * 0.95;
    const top = clamp(f * (1.6 + p.bright * 11 * velBright) * (1 - p.felt * 0.45), 320, 12500);
    const rest = clamp(f * (1.15 + p.bright * 2.4) * (1 - p.felt * 0.35), 220, 6000);
    const lp = v.filter('lowpass', top, 0.5);
    const body = v.filter('peaking', 260, 0.9); body.gain.value = 2.2;         // the wooden body
    const shelf = v.filter('highshelf', 5800, 0.7); shelf.gain.value = -3 - p.felt * 6;
    const amp = v.gain(0); v.amps.push(amp.gain);
    lp.connect(body); body.connect(shelf); shelf.connect(amp); amp.connect(v.out);
    lp.frequency.setValueAtTime(top, t); lp.frequency.setTargetAtTime(rest, t + 0.01, 0.1 + p.felt * 0.3);
    // two unison strings, a few cents apart; the beating between them is the chorus of a real grand
    const A = v.osc(w, f, t), B = v.osc(w, f, t);
    A.detune.value = -2.2; B.detune.value = 2.4;
    const mixB = v.gain(0.5); A.connect(lp); B.connect(mixB); mixB.connect(lp);
    // a third string an octave up, barely there, only when the touch is bright - the shimmer in the lid
    if (vel > 0.35 && p.felt < 0.8) {
      const C = v.osc('sine', f * 2, t), cg = v.gain(0);
      C.connect(cg); cg.connect(lp);
      cg.gain.setValueAtTime(0.05 * vel * (1 - p.felt), t); cg.gain.setTargetAtTime(0, t + 0.01, 0.35 * ks);
    }
    const pk = a * 0.3 * p.level, at = 0.002 + p.felt * 0.011, sus = (0.9 + p.sustain * 5.5) * ks;
    amp.gain.setValueAtTime(0, t); amp.gain.linearRampToValueAtTime(pk, t + at);
    amp.gain.setTargetAtTime(pk * 0.5, t + at, 0.1); amp.gain.setTargetAtTime(0, t + at + 0.3, sus / 2.2);
    // hammer: a soft felt thump, darker than the upright's
    const n = v.noise(t), bp = v.filter('bandpass', clamp(f * 1.2, 200, 1800), 1.1), hg = v.gain(0);
    n.connect(bp); bp.connect(hg); hg.connect(v.out);
    hg.gain.setValueAtTime(0, t); hg.gain.linearRampToValueAtTime(a * 0.13 * p.level, t + 0.002); hg.gain.setTargetAtTime(0, t + 0.002, 0.014);
    v.amps.push(hg.gain);
    // pedal down: sympathetic strings. quiet partials that keep ringing after everything else,
    // so one chord hands its warmth to the next.
    if (p.pedal > 0.01) {
      const sg = v.gain(0); sg.connect(amp);
      for (const [r, lv] of [[2, 0.055], [3.005, 0.032], [4.02, 0.016]]) {
        const s = v.osc('sine', f * r, t), g = v.gain(lv * p.pedal * (0.4 + vel * 0.6));
        s.connect(g); g.connect(sg);
      }
      sg.gain.setValueAtTime(1, t); sg.gain.setTargetAtTime(0, t + 0.15, (1.6 + p.sustain * 3) * ks);
    }
    // tape wobble, very shallow - an old grand in a warm room, not a broken one
    if (p.wobble > 0.01 && !env.light) {
      const l = v.osc('sine', rand(0.3, 0.6), t), lg = v.gain(p.wobble * 6);
      l.connect(lg); lg.connect(A.detune); lg.connect(B.detune);
    }
    v.rel = 0.3 + p.pedal * 2.1 + p.felt * 0.2;      // pedal down = the dampers stay up, the ring goes long
    v.stop(t + at + 0.3 + sus * 3.2);
    return v;
  },
};

export const PIANOS = [grand];
