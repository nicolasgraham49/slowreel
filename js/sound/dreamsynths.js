// dreamsynths.js - [Golden Hour renovation] the dreamy synth voices. Leads, keys and bass, but every one of
// them passed through the warm / worn / nostalgic lens: nothing buzzes, nothing shouts, nothing belongs in a club.
// Pure Web Audio synthesis (no samples), same definition format as instruments.js.
//   softlead   a mellow analog lead: triangle + sine, slow vibrato that arrives late, a low roof over the top
//   dreamkeys  arp-friendly keys: a soft pluck with a chorus-hearted detune pair, made to be sequenced slowly
//   softbass   a round, gentle bass: sine + triangle through a whisper of saturation, all pillow, no buzz
import { clamp, mtof, rng, satCurve, disconnectAll, release as relParam } from './util.js?v=11';

const P = (id, name, min, max, def, extra = {}) => ({ id, name, min, max, default: def, unit: '', ...extra });
const keyScale = (midi, per = 24) => Math.pow(2, (60 - midi) / per);
const R = rng(31415);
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

// ---------------------------------------------------------------- 1. Mellow Lead
const softlead = {
  id: 'softlead', name: 'Mellow Lead', kind: 'synth', maxVoices: 3,
  params: [P('tone', 'Tone', 0, 1, 0.4), P('glide', 'Glide', 0, 1, 0.35), P('vibrato', 'Vibrato', 0, 1, 0.4), P('breath', 'Breath', 0, 1, 0.25),
    P('level', 'Level', 0, 1.5, 1)],
  macros: ['tone', 'glide', 'vibrato', 'breath'],
  presets: [
    { id: 'warm-lead', name: 'Warm Lead', params: {} },
    { id: 'sine-song', name: 'Sine Song', params: { tone: 0.2, glide: 0.5, vibrato: 0.55, breath: 0.45, level: 1.1 } },
    { id: 'dusk-lead', name: 'Dusk Lead', params: { tone: 0.55, glide: 0.25, vibrato: 0.3, breath: 0.15 } },
  ],
  voice(ctx, env, p, midi, vel, t) {
    const v = new Voice(ctx, env, t), f = mtof(midi), a = vel2amp(vel);
    const amp = v.gain(0); v.amps.push(amp.gain); amp.connect(v.out);
    const lp = v.filter('lowpass', clamp(f * (1.6 + p.tone * 3.4), 300, 5200), 0.6); lp.connect(amp);
    const tri = v.osc('triangle', f, t), sine = v.osc('sine', f, t), oct = v.osc('sine', f * 2, t);
    const og = v.gain(0.14 + p.breath * 0.1);
    tri.connect(lp); sine.connect(lp); oct.connect(og); og.connect(lp);
    const oscs = [tri, sine, oct];
    // glide: the note leans in from a few cents flat instead of snapping - a singer, not a switch
    if (p.glide > 0.01) for (const o of oscs) { o.detune.setValueAtTime(-30 * p.glide, t); o.detune.setTargetAtTime(0, t + 0.01, 0.05 + p.glide * 0.3); }
    if (p.vibrato > 0.01) {   // vibrato arrives after the note settles, like a held breath finding its shake
      const l = v.osc('sine', rand(4.8, 5.4), t), lg = v.gain(0); l.connect(lg); oscs.forEach(o => lg.connect(o.detune));
      lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(p.vibrato * 11, t + 0.5 + p.glide);
    }
    const at = 0.05 + p.glide * 0.35;
    amp.gain.setValueAtTime(0, t); amp.gain.setTargetAtTime(a * 0.2 * p.level, t, at / 2.2);
    v.rel = 0.55 + p.glide * 0.5;
    return v;
  },
};

// ---------------------------------------------------------------- 2. Dream Keys (arp-friendly)
const dreamkeys = {
  id: 'dreamkeys', name: 'Dream Keys', kind: 'synth', maxVoices: 12,
  params: [P('bright', 'Bright', 0, 1, 0.4), P('decay', 'Decay', 0, 1, 0.55), P('chorus', 'Chorus', 0, 1, 0.5), P('wobble', 'Wobble', 0, 1, 0.3),
    P('level', 'Level', 0, 1.5, 1)],
  macros: ['bright', 'decay', 'chorus', 'wobble'],
  presets: [
    { id: 'dream-keys', name: 'Dream Keys', params: {} },
    { id: 'pillow-arp', name: 'Pillow Arp', params: { bright: 0.3, decay: 0.4, chorus: 0.65, wobble: 0.4, level: 1.05 } },
    { id: 'music-room-keys', name: 'Music Room', params: { bright: 0.5, decay: 0.75, chorus: 0.35, wobble: 0.2 } },
  ],
  voice(ctx, env, p, midi, vel, t) {
    const v = new Voice(ctx, env, t), f = mtof(midi), a = vel2amp(vel), ks = keyScale(midi, 20);
    const amp = v.gain(0); v.amps.push(amp.gain); amp.connect(v.out);
    const top = clamp(f * (2 + p.bright * 9 * (0.4 + vel)), 300, 9000);
    const lp = v.filter('lowpass', top, 0.5); lp.connect(amp);
    lp.frequency.setValueAtTime(top, t); lp.frequency.setTargetAtTime(clamp(f * 1.5, 180, 3800), t + 0.004, 0.06 + p.decay * 0.3);
    // a detuned pair whose width is the chorus; a sine octave keeps the body round
    const det = 2 + p.chorus * 9;
    const o1 = v.osc('triangle', f, t), o2 = v.osc('triangle', f, t), o3 = v.osc('sine', f * 2, t);
    o1.detune.value = -det; o2.detune.value = det;
    const g3 = v.gain(0.22); o1.connect(lp); o2.connect(lp); o3.connect(g3); g3.connect(lp);
    if (p.chorus > 0.05 && !env.light) {   // the pair breathes against itself
      const l = v.osc('sine', 0.16, t), lg = v.gain(p.chorus * 4);
      l.connect(lg); lg.connect(o1.detune); lg.connect(o2.detune);
    }
    if (p.wobble > 0.01 && !env.light) {
      const l = v.osc('sine', rand(0.3, 0.55), t), lg = v.gain(p.wobble * 6);
      l.connect(lg); lg.connect(o1.detune); lg.connect(o2.detune); lg.connect(o3.detune);
    }
    const dec = (0.25 + p.decay * 2) * ks, pk = a * 0.24 * p.level;
    amp.gain.setValueAtTime(0, t); amp.gain.linearRampToValueAtTime(pk, t + 0.004);
    amp.gain.setTargetAtTime(pk * 0.4, t + 0.004, 0.07); amp.gain.setTargetAtTime(0, t + 0.12, dec / 2.4);
    v.rel = 0.35 + p.decay * 0.7;
    v.stop(t + 0.12 + dec * 2.8 + 0.15);
    return v;
  },
};

// ---------------------------------------------------------------- 3. Soft Bass
const softbass = {
  id: 'softbass', name: 'Soft Bass', kind: 'synth', maxVoices: 4,
  params: [P('body', 'Body', 0, 1, 0.6), P('round', 'Round', 0, 1, 0.6), P('sustain', 'Sustain', 0, 1, 0.6), P('bloom', 'Bloom', 0, 1, 0.3),
    P('level', 'Level', 0, 1.5, 1)],
  macros: ['body', 'round', 'sustain', 'bloom'],
  presets: [
    { id: 'soft-round', name: 'Soft Round', params: {} },
    { id: 'deep-pillow', name: 'Deep Pillow', params: { body: 0.8, round: 0.85, sustain: 0.8, bloom: 0.2, level: 1.1 } },
    { id: 'warm-root', name: 'Warm Root', params: { body: 0.45, round: 0.45, sustain: 0.5, bloom: 0.55 } },
  ],
  voice(ctx, env, p, midi, vel, t) {
    const v = new Voice(ctx, env, t), f = mtof(midi), a = vel2amp(vel);
    const amp = v.gain(0); v.amps.push(amp.gain); amp.connect(v.out);
    const hp = v.filter('highpass', 30, 0.7); hp.connect(amp);
    const sh = v.node(ctx.createWaveShaper()); sh.curve = satCurve(ctx, 1.15);   // a whisper of warmth, never grit
    const lp = v.filter('lowpass', clamp(240 + (1 - p.round) * 700 + f, 120, 1400), 0.6);
    sh.connect(lp); lp.connect(hp);
    const s1 = v.osc('sine', f, t), g1 = v.gain(0.55 + p.body * 0.4); s1.connect(g1); g1.connect(sh);
    const s2 = v.osc('triangle', f, t), g2 = v.gain(0.2); s2.connect(g2); g2.connect(sh);
    const s3 = v.osc('sine', f * 2, t), g3 = v.gain(p.bloom * 0.14); s3.connect(g3); g3.connect(sh);
    const at = 0.02 + p.bloom * 0.4;
    amp.gain.setValueAtTime(0, t); amp.gain.setTargetAtTime(a * 0.26 * p.level, t, at / 2.2);
    v.rel = 0.7 + p.sustain * 1.6;
    return v;
  },
};

export const DREAM_SYNTHS = [softlead, dreamkeys, softbass];
