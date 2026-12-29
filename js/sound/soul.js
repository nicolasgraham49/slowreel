// soul.js - [Soul Studio] the Soul family: instruments built to be FELT, not to fill space.
// Snow Piano is the first of them - the Øneheart "snowfall" piano as Nicolas describes it: a note you feel in
// your soul, the kind that can make you cry while you play it. Soft felt attack (no bright hammer transient),
// a dark blanket of a lowpass that never really opens, and sympathetic strings: when a note sounds, quiet
// resonators at its own harmonics wake slowly and answer it, the way the undamped strings of a real grand
// answer a held note with the pedal down. 100% Web Audio synthesis - no samples, ever (Nicolas's hard rule).
// Same definition format as instruments.js: {id, name, kind, maxVoices, params, macros, presets, voice(...)}.
// Integrator: instruments.js registers SOUL_SOUNDS with region 'Soul', first family in the library.
import { clamp, mtof, rng, wave, noiseBuffer, disconnectAll, release as relParam } from './util.js?v=14';

const P = (id, name, min, max, def, extra = {}) => ({ id, name, min, max, default: def, unit: '', ...extra });
const keyScale = (midi, per = 24) => Math.pow(2, (60 - midi) / per);
const R = rng(777001);   // deterministic "randomness" (same render every time)
const rand = (a = 0, b = 1) => a + (b - a) * R();
const vel2amp = v => Math.pow(clamp(v, 0, 1), 1.25);   // a gentler curve than the synths: soft playing stays present

// ---------------------------------------------------------------- voice plumbing (same contract as worldsounds.js)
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
  noise(kind, t) {
    const s = this.ctx.createBufferSource(); s.buffer = noiseBuffer(this.ctx, kind); s.loop = true;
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

// ---------------------------------------------------------------- Snow Piano
const snowpiano = {
  id: 'snowpiano', name: 'Snow Piano', kind: 'synth', maxVoices: 12,
  params: [P('felt', 'Blanket', 0, 1, 0.8), P('bloom', 'Bloom', 0, 1, 0.65), P('sustain', 'Sustain', 0, 1, 0.8), P('warmth', 'Warmth', 0, 1, 0.55),
    P('level', 'Level', 0, 1.5, 1)],
  macros: ['felt', 'bloom', 'sustain', 'warmth'],
  presets: [
    { id: 'snowfall', name: 'Snowfall', params: {} },
    { id: 'first-snow', name: 'First Snow', params: { felt: 0.55, bloom: 0.5, sustain: 0.65, warmth: 0.45 } },
    { id: 'night-window', name: 'Night Window', params: { felt: 0.95, bloom: 0.8, sustain: 0.95, warmth: 0.7, level: 1.05 } },
  ],
  voice(ctx, env, p, midi, vel, t) {
    const v = new Voice(ctx, env, t), f = mtof(midi), a = vel2amp(vel), ks = keyScale(midi);
    // [Soul Tuning] per-note life from the engine (env.hum): this note's own detune, blanket opening, attack
    // weight and resonator luck - so the same note played twice is two performances, not one photocopy.
    const hum = env.hum || null; v.humUsed = !!hum;
    const hd = hum ? hum.detune : 0, hNext = hum ? hum.next : () => 0.5;
    // the blanket: a lowpass roof that starts low and settles lower - harder playing lifts it a little, never off
    const roof = clamp(f * (2.3 + (1 - p.felt) * 4.6) * (0.68 + vel * 0.55), 420, 5600) * (hum ? hum.cutoffMul : 1);   // [Redesign] roof was ~2.2f (575 Hz at C4): snowfall, not a pillow over the piano
    const lp = v.filter('lowpass', roof, 0.5);
    const body = v.filter('peaking', 320, 0.9); body.gain.value = p.warmth * 3.4;   // the wooden body under the note ([Redesign] was +2.75 dB mud)
    const amp = v.gain(0); v.amps.push(amp.gain);
    lp.connect(body); body.connect(amp); amp.connect(v.out);
    // the string itself: a dark piano partial stack, two layers a breath apart (an old piano, loved)
    const w = wave(ctx, 'piano', [1, 0.5, 0.26, 0.15, 0.08, 0.05, 0.03, 0.018]);
    const A = v.osc(w, f, t), B = v.osc(w, f, t); A.detune.value = hd; B.detune.value = 3.5 + hd;
    const gB = v.gain(0.4); A.connect(lp); B.connect(gB); gB.connect(lp);
    const sub = v.osc('sine', f * 0.5, t); sub.detune.value = hd; const gS = v.gain(p.warmth * 0.16); sub.connect(gS); gS.connect(lp);   // weight below low notes
    // the felt hammer: a soft thump you feel more than hear, gone before the note blooms
    const n = v.noise('white', t), bp = v.filter('bandpass', clamp(f * 1.2, 200, 1400), 1.2), hg = v.gain(0);
    n.connect(bp); bp.connect(hg); hg.connect(v.out);
    hg.gain.setValueAtTime(0, t); hg.gain.linearRampToValueAtTime((1 - p.felt * 0.7) * a * 0.1 * p.level, t + 0.004);
    hg.gain.setTargetAtTime(0, t + 0.004, 0.014); v.amps.push(hg.gain);
    // sympathetic strings: the 2nd and 3rd partials and the fifth above wake slowly and answer the note -
    // this late, quiet bloom is the part that aches. It swells AFTER the attack, like the room answering.
    if (p.bloom > 0.01) {
      const res = [[2, 0.2], [3.01, 0.12], [1.5, 0.13]];
      for (const [r, lv] of res) {
        if (f * r > 12000) continue;
        const o = v.osc('sine', f * r, t); o.detune.value = hd; const g = v.gain(0); o.connect(g); g.connect(amp);
        // [Soul Tuning] each string answers a little differently every time: excitation +/-25%, swell +/-15%
        const peak = p.bloom * lv * (0.5 + vel * 0.5) * (0.75 + hNext() * 0.5);
        g.gain.setValueAtTime(0, t); g.gain.setTargetAtTime(peak, t + 0.28, (0.55 + p.bloom * 0.5) * (0.85 + hNext() * 0.3));
        g.gain.setTargetAtTime(0, t + 1.4, (1.6 + p.sustain * 3.4) * ks / 2.4);
        v.amps.push(g.gain);
      }
    }
    // envelope: a slow, soft attack (the felt), a long settle, then the long snowfall decay
    const atk = (0.008 + p.felt * 0.03) * (hum ? hum.atkMul : 1), pk = a * 0.3 * p.level, dec = (1.1 + p.sustain * 6.5) * ks;
    amp.gain.setValueAtTime(0, t); amp.gain.linearRampToValueAtTime(pk, t + atk);
    amp.gain.setTargetAtTime(pk * 0.62, t + atk, 0.14);
    amp.gain.setTargetAtTime(0, t + atk + 0.3, dec / 2.3);
    v.rel = 0.9 + p.sustain * 1.6;    // the pedal: lifting the note lets it sigh out, never cuts it
    v.stop(t + atk + 0.3 + dec * 3.1 + 0.3);
    return v;
  },
};

export const SOUL_SOUNDS = [snowpiano];
