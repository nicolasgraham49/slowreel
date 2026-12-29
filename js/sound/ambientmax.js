// ambientmax.js - [Ambient Max] Dec 28, 2026. Nicolas: piano keys like BandLab, "stop doing minimum
// things", the best soft-ambient + dark-ambient plug-in sound TYPES inside Slowreel. This pack is the
// Soft Ambient family (12) + ten more Dark Ambient instruments, built from the RESEARCH.md recipes
// (felt piano / strings swell / glass keys / warm poly / halo / breath choir / Karplus-Strong droplet /
// soft sub / dusty tine / granular drift / solo cello / generated air bed; bowed plate / cavern organ /
// ash dust / frozen pad / scraped strings / machine hum / whale song / abyss braam / drowned bells /
// reverse swell + whisper formants). 100% Web Audio synthesis: oscillators, generated noise, filters,
// envelopes, feedback delays, grains of SYNTHESIZED buffers only. No samples, no loops, no copied
// presets or preset names (his hard rule). He places every note; nothing here composes for him -
// granular voices only melt a synthesized chord / metal buffer made in code below.
// Same definition format as darkambient.js / soul.js. Integrator: instruments.js registers
// SOFT_SOUNDS as family "Soft Ambient" and DARK2_SOUNDS into "Dark Ambient".
// Levels were deliberately quiet (peak amp ~0.10-0.22); [Redesign 2026-12-29] balance now comes from
// per-instrument trims in instruments.js + the master chain in engine.js - see OUTPUT_TRIM_DB.
// Phone-safe: per-voice node counts kept near Dark Ambient's, maxVoices conservative, every LFO goes
// through v.lfo (Light mode switches them off), grain concurrency capped well under the mobile danger zone.
import { clamp, mtof, rng, noiseBuffer, satCurve, cached, disconnectAll, release as relParam } from './util.js?v=14';

const P = (id, name, min, max, def, extra = {}) => ({ id, name, min, max, default: def, unit: '', ...extra });
const R = rng(20261229);
const rand = (a = 0, b = 1) => a + (b - a) * R();
const vel2amp = v => Math.pow(clamp(v, 0, 1), 1.3);
const cents = c => Math.pow(2, c / 1200);

// ---------------------------------------------------------------- voice plumbing (same contract as darkambient.js)
class Voice {
  constructor(ctx, env, t) {
    this.ctx = ctx; this.env = env; this.t0 = t; this.out = ctx.createGain(); this.out.gain.value = 1;
    this.srcs = []; this.nodes = [this.out]; this.amps = []; this.rel = 1.2; this.endTime = Infinity; this.released = false;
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
  pan(v) { const p = this.node(this.ctx.createStereoPanner()); p.pan.value = clamp(v, -1, 1); return p; }
  lfo(rate, depth, param, t, type = 'sine') {
    if (this.env.light || depth === 0) return null;
    const l = this.osc(type, rate, t), g = this.gain(depth);
    l.connect(g); g.connect(param); return l;
  }
  // vibrato whose depth arrives late (strings/voices): LFO -> depth gain (ramped in) -> detune
  lateVibrato(rate, centsDepth, param, t, delay = 1.2) {
    if (this.env.light || centsDepth === 0) return null;
    const l = this.osc('sine', rate, t), g = this.gain(0);
    g.gain.setValueAtTime(0, t); g.gain.setTargetAtTime(centsDepth, t + delay, 0.7);
    l.connect(g); g.connect(param); return l;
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

// slow swell-in amp registered for release
function swellAmp(v, t, pk, atk) {
  const amp = v.gain(0); v.amps.push(amp.gain); amp.connect(v.out);
  amp.gain.setValueAtTime(0, t); amp.gain.setTargetAtTime(pk, t, Math.max(0.02, atk / 2.6));
  return amp;
}
// percussive amp: fast attack to pk, decay toward pk*sus with time constant tau
function decayAmp(v, t, pk, atk, tau, sus = 0) {
  const amp = v.gain(0); v.amps.push(amp.gain); amp.connect(v.out);
  amp.gain.setValueAtTime(0, t);
  amp.gain.linearRampToValueAtTime(pk, t + Math.max(0.002, atk));
  amp.gain.setTargetAtTime(pk * sus, t + atk, Math.max(0.02, tau));
  return amp;
}
// one partial: sine at freq -> own gain (peak g, decays to g*sus) -> dest
function partial(v, t, freq, g, tau, dest, sus = 0) {
  const o = v.osc('sine', freq, t), gn = v.gain(0);
  gn.gain.setValueAtTime(0, t);
  gn.gain.linearRampToValueAtTime(g, t + 0.004);
  gn.gain.setTargetAtTime(g * sus, t + 0.004, Math.max(0.02, tau));
  o.connect(gn); gn.connect(dest);
  return o;
}
// short filtered-noise event (hammer thump, bow scrape burst, click). Not in srcs: it ends by itself.
function noiseHit(v, t, { kind = 'white', type = 'bandpass', freq = 800, q = 1, dur = 0.05, gain = 0.03, dest }) {
  const s = v.node(v.ctx.createBufferSource()); s.buffer = noiseBuffer(v.ctx, kind); s.loop = true;
  const f = v.filter(type, freq, q), g = v.gain(0);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.003);
  g.gain.setTargetAtTime(0, t + 0.003, Math.max(0.005, dur / 3));
  s.connect(f); f.connect(g); g.connect(dest || v.out);
  s.start(t, rand(0, 5)); s.stop(t + dur * 3 + 0.05);
  return s;
}
// continuous filtered noise at a steady level (bow / breath / friction / air)
function noiseBed(v, t, { kind = 'white', type = 'bandpass', freq = 1600, q = 0.8, gain = 0.02, dest, atk = 0.6 }) {
  const s = v.noise(kind, t), f = v.filter(type, freq, q), g = v.gain(0);
  g.gain.setValueAtTime(0, t); g.gain.setTargetAtTime(gain, t, Math.max(0.02, atk / 2.6));
  s.connect(f); f.connect(g); g.connect(dest || v.out);
  return { src: s, filter: f, gainNode: g };
}

// Synthesized grain sources (made in code, cached per context): a soft chord cloud and a metal/dust
// cloud. Granular voices chop THESE - never a library sample (his melting-engine rule).
function grainBuffer(ctx, kind) {
  return cached(ctx, 'ambientmax-grain:' + kind, () => {
    const sr = ctx.sampleRate, n = Math.round(sr * 2.4), buf = ctx.createBuffer(2, n, sr), r = rng(kind === 'ash' ? 777 : 4242);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch), ph = r() * 6.28;
      let last = 0;
      for (let i = 0; i < n; i++) {
        const tt = i / sr, env = Math.min(1, tt / 0.25) * Math.exp(-tt / 1.5);
        let x = 0;
        if (kind === 'ash') {
          for (const [ratio, g] of [[1, 0.5], [1.34, 0.34], [1.67, 0.26], [2.71, 0.16], [4.18, 0.09]])
            x += Math.sin(6.28318 * 110 * ratio * tt + ph * ratio) * g;
          const w = r() * 2 - 1; last = last * 0.72 + w * 0.28; x += last * 0.55;
        } else {
          for (const [ratio, g] of [[1, 0.55], [1.5, 0.3], [2, 0.34], [2.98, 0.14], [4, 0.1]])
            x += Math.sin(6.28318 * 261.63 * ratio * tt + ph * ratio) * g;
        }
        d[i] = x * env * 0.5;
      }
      const fade = Math.round(sr * 0.06);   // loop-safe ends
      for (let i = 0; i < fade; i++) { const k = i / fade; d[n - fade + i] = d[n - fade + i] * (1 - k) + d[i] * k; }
    }
    return buf;
  });
}
// Grain scheduler shared by Grain Drift / Ash Dust. tick(horizon) is driven by the engine scheduler
// (live + offline), so renders are honest. Concurrency capped; position random-walks (melt) or freezes.
function grainVoice(v, t, { kind, baseRate, dest, interval, len, rates, gain, cap, wander, pos0 = 0.25 }) {
  const buf = grainBuffer(v.ctx, kind);
  const carrier = v.osc('sine', 40, t), cg = v.gain(0); carrier.connect(cg); cg.connect(v.out); // srcs[0]: long-lived, owns cleanup
  let next = t + 0.02, pos = pos0, active = [];
  v.tick = horizon => {
    if (v.released || v.dead) return;
    active = active.filter(end => end > horizon - 1);
    let guard = 0;
    while (next < horizon && guard++ < 64) {
      if (active.length < cap) {
        const dur = len() * rand(0.75, 1.3);
        const s = v.node(v.ctx.createBufferSource()); s.buffer = buf;
        const rate = baseRate * rates[Math.floor(rand(0, rates.length)) % rates.length];
        s.playbackRate.value = rate;
        const g = v.gain(0), pn = v.pan(rand(-0.75, 0.75));
        const pk = gain() * rand(0.6, 1.15);
        g.gain.setValueAtTime(0, next);
        g.gain.linearRampToValueAtTime(pk, next + dur * 0.42);
        g.gain.setTargetAtTime(0, next + dur * 0.42, dur / 4.5);
        s.connect(g); g.connect(pn); pn.connect(dest);
        const startPos = clamp(pos, 0, Math.max(0, buf.duration - dur * rate - 0.02));
        s.start(next, startPos); s.stop(next + dur + 0.05);
        s.onended = () => disconnectAll(s, g, pn);
        active.push(next + dur);
        pos += rand(-1, 1) * wander;
        if (pos < 0.02 || pos > 0.8) pos = clamp(pos, 0.02, 0.8);
      }
      next += Math.max(0.012, interval() * rand(0.55, 1.6));
    }
  };
}

// ================================================================ SOFT AMBIENT (12)

// 1. Night Felt Piano - additive partials, felt lowpass that closes, hammer thump, velocity = brightness
const nightfelt = {
  id: 'nightfelt', name: 'Night Felt Piano', kind: 'synth', maxVoices: 12,
  blurb: 'muted upright keys, cloth-soft, close and quiet', tags: ['piano', 'felt', 'keys', 'soft', 'intimate'],
  params: [P('felt', 'Felt', 0, 1, 0.65), P('ring', 'Ring', 0, 1, 0.6), P('thump', 'Hammer', 0, 1, 0.45), P('warmth', 'Warmth', 0, 1, 0.55), P('level', 'Level', 0, 1.5, 1)],
  macros: ['felt', 'ring', 'thump', 'warmth'],
  presets: [
    { id: 'after-midnight', name: 'After Midnight', params: {} },
    { id: 'neighbours-asleep', name: 'Neighbours Asleep', params: { felt: 0.92, ring: 0.45, thump: 0.7, warmth: 0.8 } },
    { id: 'morning-room', name: 'Morning Room', params: { felt: 0.35, ring: 0.8, thump: 0.25, warmth: 0.35 } },
  ],
  voice(ctx, env, p, midi, vel, t) {
    const v = new Voice(ctx, env, t), f = mtof(midi), a = vel2amp(vel);
    const amp = decayAmp(v, t, a * 0.24 * p.level, 0.006, 1.6 + p.ring * 2.2, 0.16);
    const bright = 0.45 + vel * 0.9;
    const lp = v.filter('lowpass', clamp((3500 - p.felt * 1750) * bright, 600, 6200), 0.5); lp.connect(amp);
    lp.frequency.setTargetAtTime(clamp((1550 - p.felt * 680) * bright, 380, 3000), t + 0.05, 0.55);   // [Redesign] was 2600/1100: muffled
    const B = midi < 55 ? 0.0002 : 0.00005, tau1 = clamp(3.6 - (midi - 48) * 0.045, 1.1, 4) * (0.55 + p.ring * 0.8);
    [[1, 1], [2, 0.5], [3, 0.3], [4, 0.16], [5, 0.07]].forEach(([n, g]) => {
      const fn = n * f * Math.sqrt(1 + B * n * n);
      if (fn < 12000) partial(v, t, fn, g * (1 - p.felt * 0.25 * (n - 1) / 4), tau1 / (1 + 0.6 * (n - 1)), lp, 0.1);
    });
    const tri = v.osc('triangle', f, t), tg = v.gain(0.16 + p.warmth * 0.14), tlp = v.filter('lowpass', 900, 0.5);
    tri.connect(tg); tg.connect(tlp); tlp.connect(lp);
    noiseHit(v, t, { freq: 330, q: 0.9, dur: 0.035, gain: 0.04 * p.thump * (0.4 + vel), dest: amp });
    v.rel = 0.9 + p.ring * 0.7;
    return v;
  },
};

// 2. Dawn Strings - detuned saw section, slow swell, bow noise, late vibrato; Float = flautando glass
const dawnstrings = {
  id: 'dawnstrings', name: 'Dawn Strings', kind: 'synth', maxVoices: 7,
  blurb: 'slow string swell, bow air, first light', tags: ['strings', 'pad', 'swell', 'orchestral', 'soft'],
  params: [P('swell', 'Swell', 0, 1, 0.6), P('float', 'Float', 0, 1, 0.35), P('bow', 'Bow Air', 0, 1, 0.45), P('width', 'Width', 0, 1, 0.6), P('level', 'Level', 0, 1.5, 1)],
  macros: ['swell', 'float', 'bow', 'width'],
  presets: [
    { id: 'first-light', name: 'First Light', params: {} },
    { id: 'frozen-lake', name: 'Frozen Lake', params: { swell: 0.92, float: 0.85, bow: 0.3, width: 0.8 } },
    { id: 'close-section', name: 'Close Section', params: { swell: 0.3, float: 0.1, bow: 0.75, width: 0.35 } },
  ],
  voice(ctx, env, p, midi, vel, t) {
    const v = new Voice(ctx, env, t), f = mtof(midi), a = vel2amp(vel);
    const atk = 0.35 + p.swell * 2.6;   // [Redesign] was up to 4.1 s: felt unresponsive
    const amp = swellAmp(v, t, a * 0.2 * p.level, atk);
    const lp = v.filter('lowpass', 520, 0.6); lp.connect(amp);
    lp.frequency.setValueAtTime(520, t);
    lp.frequency.setTargetAtTime(1750 + (1 - p.float) * 1400, t, Math.max(0.1, atk / 2.2));
    const sawG = v.gain(0.5 * (1 - p.float * 0.72)); sawG.connect(lp);
    const spread = 4 + p.width * 8;
    for (let i = 0; i < 6; i++) {
      const o = v.osc('sawtooth', f, t); o.detune.value = rand(-spread, spread);
      const g = v.gain(0.16), pn = v.pan(rand(-1, 1) * p.width * 0.75);
      o.connect(g); g.connect(pn); pn.connect(sawG);
      v.lateVibrato(rand(4.4, 5.4), 5.5, o.detune, t, 1.4);
      v.lfo(rand(0.04, 0.09), 2.5, o.detune, t);
    }
    // flautando core: fundamental + octave, almost no odd partials
    const fl = v.gain(0.16 + p.float * 0.5); fl.connect(lp);
    const s1 = v.osc('sine', f, t), s2 = v.osc('sine', f * 2, t), g2 = v.gain(0.42);
    s1.connect(fl); s2.connect(g2); g2.connect(fl);
    v.lateVibrato(4.9, 4, s1.detune, t, 1.6);
    noiseBed(v, t, { freq: 1900, q: 0.8, gain: 0.01 + p.bow * 0.042, dest: amp, atk });
    v.lfo(0.07, 0.012, amp.gain, t);
    v.rel = 2.6 + p.swell * 1.6;
    return v;
  },
};

// 3. Glass Celesta - FM bell + inharmonic sparkle partials, plays an octave of snow over the piano
const glasscelesta = {
  id: 'glasscelesta', name: 'Glass Celesta', kind: 'synth', maxVoices: 12,
  blurb: 'celesta sparkle, bell maths, snowfall', tags: ['celesta', 'bell', 'glass', 'music box', 'sparkle'],
  params: [P('shine', 'Shine', 0, 1, 0.6), P('ring', 'Ring', 0, 1, 0.65), P('box', 'Music Box', 0, 1, 0.3), P('soft', 'Softness', 0, 1, 0.5), P('level', 'Level', 0, 1.5, 1)],
  macros: ['shine', 'ring', 'box', 'soft'],
  presets: [
    { id: 'snow-on-glass', name: 'Snow on Glass', params: {} },
    { id: 'toy-shop-window', name: 'Toy Shop Window', params: { shine: 0.85, ring: 0.45, box: 0.9, soft: 0.3 } },
    { id: 'far-bells', name: 'Far Bells', params: { shine: 0.35, ring: 0.95, box: 0.05, soft: 0.8 } },
  ],
  voice(ctx, env, p, midi, vel, t) {
    const v = new Voice(ctx, env, t), f = mtof(midi), a = vel2amp(vel);
    const amp = decayAmp(v, t, a * 0.17 * p.level, 0.003, 1.1 + p.ring * 2, 0.02);
    const lp = v.filter('lowpass', 11000 - p.soft * 4400, 0.4); lp.connect(amp);
    const ratio = 3.01 + p.box * 2.41;
    const car = v.osc('sine', f, t), mod = v.osc('sine', f * ratio, t), mg = v.gain(0);
    const idx = (0.7 + p.shine * 2.4) * (0.5 + vel * 0.7);
    mg.gain.setValueAtTime(f * idx, t); mg.gain.setTargetAtTime(f * 0.08, t, 0.22);
    mod.connect(mg); mg.connect(car.frequency);
    const cg = v.gain(0.72); car.connect(cg); cg.connect(lp);
    [[2.76, 0.38, 1.5], [5.4, 0.16, 0.65], [8.93, 0.05, 0.28]].forEach(([r, g, tau]) => {
      if (f * r < 14000) partial(v, t, f * r, g * (0.5 + p.shine), tau * (0.5 + p.ring), lp);
    });
    if (p.box > 0.08) noiseHit(v, t, { type: 'highpass', freq: 3200, q: 0.7, dur: 0.012, gain: 0.02 * p.box, dest: amp });
    v.rel = 1.4 + p.ring * 1.2;
    return v;
  },
};

// 4. Warm Poly Pad - two detuned saws + pulse + sub, ladder-ish double lowpass, drift, gentle saturation
const warmpoly = {
  id: 'warmpoly', name: 'Warm Poly Pad', kind: 'synth', maxVoices: 7,
  blurb: 'old analog blanket, drifting and breathing', tags: ['pad', 'analog', 'warm', 'poly', 'chorus'],
  params: [P('warmth', 'Warmth', 0, 1, 0.6), P('drift', 'Drift', 0, 1, 0.55), P('swell', 'Swell', 0, 1, 0.5), P('glow', 'Glow', 0, 1, 0.45), P('level', 'Level', 0, 1.5, 1)],
  macros: ['warmth', 'drift', 'swell', 'glow'],
  presets: [
    { id: 'blanket', name: 'Blanket', params: {} },
    { id: 'old-hardware', name: 'Old Hardware', params: { warmth: 0.85, drift: 0.9, swell: 0.65, glow: 0.3 } },
    { id: 'open-window', name: 'Open Window', params: { warmth: 0.3, drift: 0.35, swell: 0.35, glow: 0.85 } },
  ],
  voice(ctx, env, p, midi, vel, t) {
    const v = new Voice(ctx, env, t), f = mtof(midi), a = vel2amp(vel);
    const amp = swellAmp(v, t, a * 0.2 * p.level, 0.5 + p.swell * 1.8);
    const sh = v.node(ctx.createWaveShaper()); sh.curve = satCurve(ctx, 1.15 + p.warmth * 0.9); sh.connect(amp);
    const fc = clamp((780 + p.glow * 1650) * Math.pow(1.3, (midi - 60) / 12), 350, 4200);
    const lp2 = v.filter('lowpass', fc * 1.5, 0.7); lp2.connect(sh);
    const lp1 = v.filter('lowpass', fc, 0.9); lp1.connect(lp2);
    v.lfo(rand(0.03, 0.07), 240 + p.drift * 320, lp1.detune, t);
    [-7, 7].forEach(det => {
      const o = v.osc('sawtooth', f, t); o.detune.value = det + rand(-2, 2);
      const g = v.gain(0.34), pn = v.pan(det < 0 ? -0.35 : 0.35);
      o.connect(g); g.connect(pn); pn.connect(lp1);
      v.lfo(rand(0.02, 0.05), 2 + p.drift * 5, o.detune, t);
    });
    const sq = v.osc('square', f, t), sg = v.gain(0.1), slp = v.filter('lowpass', 1150, 0.5);
    sq.connect(sg); sg.connect(slp); slp.connect(lp1);
    if (midi < 62) { const sub = v.osc('sine', f / 2, t), ug = v.gain(0.16); sub.connect(ug); ug.connect(amp); }
    v.rel = 2.4;
    return v;
  },
};

// 5. Halo Pad - two layers moving at unrelated speeds + octave/fifth halo (the evolving atmosphere)
const halopad = {
  id: 'halopad', name: 'Halo Pad', kind: 'synth', maxVoices: 6,
  blurb: 'evolving halo that never sits still', tags: ['pad', 'halo', 'evolving', 'atmosphere', 'shimmer'],
  params: [P('evolve', 'Evolve', 0, 1, 0.65), P('halo', 'Halo', 0, 1, 0.6), P('swell', 'Swell', 0, 1, 0.7), P('warmth', 'Warmth', 0, 1, 0.55), P('level', 'Level', 0, 1.5, 1)],
  macros: ['evolve', 'halo', 'swell', 'warmth'],
  presets: [
    { id: 'slow-weather', name: 'Slow Weather', params: {} },
    { id: 'angel-light', name: 'Angel Light', params: { evolve: 0.85, halo: 0.95, swell: 0.85, warmth: 0.4 } },
    { id: 'under-the-blanket', name: 'Under the Blanket', params: { evolve: 0.4, halo: 0.25, swell: 0.55, warmth: 0.9 } },
  ],
  voice(ctx, env, p, midi, vel, t) {
    const v = new Voice(ctx, env, t), f = mtof(midi), a = vel2amp(vel);
    const amp = swellAmp(v, t, a * 0.19 * p.level, 0.7 + p.swell * 2.6);
    const lp = v.filter('lowpass', 3100 - p.warmth * 1450, 0.5); lp.connect(amp);
    // body layer: additive partials crossfading at incommensurate rates
    [[1, 0.62, 0.043], [2, 0.3, 0.071], [3, 0.16, 0.029]].forEach(([r, g, rate]) => {
      const o = v.osc(r === 1 ? 'triangle' : 'sine', f * r, t), gn = v.gain(g);
      o.connect(gn); gn.connect(lp);
      v.lfo(rate, g * 0.55 * p.evolve, gn.gain, t);
    });
    // morph bandpass under the body (vowel-ish motion without formants)
    const saw = v.osc('sawtooth', f, t), bp = v.filter('bandpass', 800, 1.1), bg = v.gain(0.05 + p.evolve * 0.07);
    saw.connect(bp); bp.connect(bg); bg.connect(amp);
    v.lfo(0.029, 900 * p.evolve, bp.detune, t, 'triangle');
    // halo layer: octave + fifth, quiet, trembling
    const hp = v.filter('highpass', 750, 0.5), hg = v.gain(0.03 + p.halo * 0.17);
    hp.connect(hg); hg.connect(amp);
    [[2, 0.7], [3, 0.45]].forEach(([r, g]) => {
      const o = v.osc('sine', f * r, t), gn = v.gain(g), pn = v.pan(r === 2 ? -0.4 : 0.4);
      o.connect(gn); gn.connect(pn); pn.connect(hp);
    });
    v.lfo(0.09, (0.01 + p.halo * 0.05) * p.evolve, hg.gain, t);
    v.rel = 3.4 + p.swell * 2;
    return v;
  },
};

// 6. Breath Choir - formant vowel morph oo->ah, breath noise, ensemble detune
const VOWELS = { oo: [300, 870, 2240], oh: [570, 840, 2410], ah: [730, 1090, 2440], ee: [270, 2290, 3010] };
function formantVoice(v, t, f, { vowelFrom = 'oo', vowelTo = 'ah', morph = 6, breath = 0.03, detuneSpread = 8, dest, formantScale = 1 }) {
  const lp = v.filter('lowpass', 3400, 0.5); lp.connect(dest);
  const src = v.gain(1);
  for (let i = 0; i < 4; i++) {
    const o = v.osc('sawtooth', f, t); o.detune.value = rand(-detuneSpread, detuneSpread);
    const g = v.gain(0.42), pn = v.pan(rand(-0.55, 0.55));
    o.connect(g); g.connect(pn); pn.connect(src);
    v.lateVibrato(rand(4.6, 5.4), 7, o.detune, t, 1.1);
  }
  const A = VOWELS[vowelFrom], B = VOWELS[vowelTo];
  A.forEach((fq, i) => {
    const bp = v.filter('bandpass', fq * formantScale, 5.5 - i * 1.2), g = v.gain([1.7, 0.95, 0.5][i]);
    bp.frequency.setValueAtTime(fq * formantScale, t);
    bp.frequency.setTargetAtTime(B[i] * formantScale, t + 0.4, Math.max(0.3, morph / 2.6));
    src.connect(bp); bp.connect(g); g.connect(lp);
    v.lfo(rand(0.03, 0.07), 90, bp.detune, t);
  });
  if (breath > 0) noiseBed(v, t, { freq: A[1] * formantScale, q: 0.9, gain: breath, dest: lp, atk: 1.4 });
  return lp;
}
const breathchoir = {
  id: 'breathchoir', name: 'Breath Choir', kind: 'synth', maxVoices: 7,
  blurb: 'wordless voices breathing oo into ah', tags: ['choir', 'voices', 'vowel', 'pad', 'breath'],
  params: [P('vowel', 'Vowel', 0, 1, 0.45), P('breath', 'Breath', 0, 1, 0.5), P('swell', 'Swell', 0, 1, 0.6), P('distance', 'Distance', 0, 1, 0.45), P('level', 'Level', 0, 1.5, 1)],
  macros: ['vowel', 'breath', 'swell', 'distance'],
  presets: [
    { id: 'chapel-air', name: 'Chapel Air', params: {} },
    { id: 'oo-to-ah', name: 'Oo to Ah', params: { vowel: 0.95, breath: 0.4, swell: 0.85, distance: 0.6 } },
    { id: 'close-breath', name: 'Close Breath', params: { vowel: 0.15, breath: 0.9, swell: 0.35, distance: 0.15 } },
  ],
  voice(ctx, env, p, midi, vel, t) {
    const v = new Voice(ctx, env, t), f = mtof(midi), a = vel2amp(vel);
    const amp = swellAmp(v, t, a * 0.34 * p.level, 0.45 + p.swell * 1.8);
    const lp = v.filter('lowpass', 4300 - p.distance * 2300, 0.5); lp.connect(amp);
    formantVoice(v, t, f, { vowelFrom: 'oo', vowelTo: p.vowel > 0.66 ? 'ee' : p.vowel > 0.33 ? 'ah' : 'oh', morph: 3 + p.swell * 7, breath: 0.008 + p.breath * 0.048, dest: lp });
    v.rel = 2.8;
    return v;
  },
};

// 7. Droplet Pluck - true Karplus-Strong: noise burst in a pitch-tuned feedback delay
const dropletpluck = {
  id: 'dropletpluck', name: 'Droplet Pluck', kind: 'synth', maxVoices: 12,
  blurb: 'harp droplet, string physics, no samples', tags: ['pluck', 'harp', 'pizzicato', 'droplet', 'karplus'],
  params: [P('bright', 'Bright', 0, 1, 0.6), P('ring', 'Ring', 0, 1, 0.6), P('finger', 'Finger', 0, 1, 0.4), P('body', 'Body', 0, 1, 0.5), P('level', 'Level', 0, 1.5, 1)],
  macros: ['bright', 'ring', 'finger', 'body'],
  presets: [
    { id: 'rain-on-leaves', name: 'Rain on Leaves', params: {} },
    { id: 'muted-string', name: 'Muted String', params: { bright: 0.25, ring: 0.3, finger: 0.7, body: 0.7 } },
    { id: 'long-harp', name: 'Long Harp', params: { bright: 0.85, ring: 0.95, finger: 0.2, body: 0.35 } },
  ],
  voice(ctx, env, p, midi, vel, t) {
    const v = new Voice(ctx, env, t), f = clamp(mtof(midi), 40, 4000), a = vel2amp(vel);
    const amp = decayAmp(v, t, a * 0.2 * p.level, 0.003, 2.2, 0.35);   // string does its own decay; amp is the hand
    const body = v.osc('sine', f, t), bg = v.gain(0);   // srcs[0] long-lived
    bg.gain.setValueAtTime(0, t); bg.gain.linearRampToValueAtTime(0.2 + p.body * 0.34, t + 0.005);
    bg.gain.setTargetAtTime(0, t + 0.005, 0.28);
    body.connect(bg); bg.connect(amp);
    const dl = v.node(ctx.createDelay(0.1)); dl.delayTime.value = 1 / f;
    const loopLp = v.filter('lowpass', clamp((950 + p.bright * 3200) * (0.6 + vel * 0.7), 450, 6500), 0.4);   // [Redesign] string was all fizz
    const fb = v.gain(clamp(0.9 + p.ring * 0.075 - (midi - 48) * 0.0006, 0.86, 0.982));
    const outLp = v.filter('lowpass', 3200, 0.5); outLp.connect(amp);
    const outG = v.gain(1.7);
    // soft clipper INSIDE the loop: a short KS delay (< one render block at high pitch) can otherwise
    // run away to full scale in Chromium; the clipper bounds the string and adds a little warmth.
    const loopSat = v.node(ctx.createWaveShaper()); loopSat.curve = satCurve(ctx, 2.2);
    dl.connect(loopLp); loopLp.connect(loopSat); loopSat.connect(fb); fb.connect(dl);
    dl.connect(outG); outG.connect(outLp);
    // exciter: a few ms of generated noise, brighter for harp, duller for pizz
    const ex = v.node(ctx.createBufferSource()); ex.buffer = noiseBuffer(ctx, 'white'); ex.loop = true;
    const exF = v.filter('bandpass', clamp(f * (1.1 + p.bright * 1.1), 200, 7000), 0.8), exG = v.gain(0);
    const exDur = 0.006 + p.finger * 0.012;
    exG.gain.setValueAtTime(0, t); exG.gain.linearRampToValueAtTime(0.45 + vel * 0.4, t + 0.0015);
    exG.gain.setTargetAtTime(0, t + 0.0015, exDur / 3);
    ex.connect(exF); exF.connect(exG); exG.connect(dl);
    ex.start(t, rand(0, 5)); ex.stop(t + exDur * 4 + 0.03);
    v.rel = 0.55;   // note-off = hand on the string
    return v;
  },
};

// 8. Soft Sub Swell - near-sine floor with a whisper of harmonic so a phone speaker still hears it
const softsub = {
  id: 'softsub', name: 'Soft Sub Swell', kind: 'synth', maxVoices: 5,
  blurb: 'warm floor under everything, slow swell', tags: ['sub', 'bass', 'swell', 'low', 'floor'],
  params: [P('swell', 'Swell', 0, 1, 0.55), P('weight', 'Weight', 0, 1, 0.65), P('glue', 'Glue', 0, 1, 0.4), P('breath', 'Breath', 0, 1, 0.35), P('level', 'Level', 0, 1.5, 1)],
  macros: ['swell', 'weight', 'glue', 'breath'],
  presets: [
    { id: 'warm-floor', name: 'Warm Floor', params: {} },
    { id: 'slow-tide', name: 'Slow Tide', params: { swell: 0.95, weight: 0.8, glue: 0.25, breath: 0.7 } },
    { id: 'nearly-there', name: 'Nearly There', params: { swell: 0.25, weight: 0.45, glue: 0.15, breath: 0.15 } },
  ],
  voice(ctx, env, p, midi, vel, t) {
    const v = new Voice(ctx, env, t), f = mtof(midi), a = vel2amp(vel);
    const amp = swellAmp(v, t, a * 0.21 * p.level, 0.08 + p.swell * 1.1);
    const sh = v.node(ctx.createWaveShaper()); sh.curve = satCurve(ctx, 1.05 + p.glue * 1.1); sh.connect(amp);
    const lp = v.filter('lowpass', 460, 0.5); lp.connect(sh);   // [Redesign] let the harmonics through: phone speakers hear 2f/3f, not 41 Hz
    const s1 = v.osc('sine', f, t), g1 = v.gain(0.75 + p.weight * 0.45); s1.connect(g1); g1.connect(lp);
    const s2 = v.osc('sine', f * 2, t), g2 = v.gain(0.17 + p.glue * 0.2); s2.connect(g2); g2.connect(lp);
    const s3 = v.osc('sine', f * 3, t), g4 = v.gain(0.05 + p.glue * 0.05); s3.connect(g4); g4.connect(lp);
    const tri = v.osc('triangle', f, t), g3 = v.gain(0.11); tri.connect(g3); g3.connect(lp);
    v.lfo(rand(0.04, 0.08), p.breath * 0.035, amp.gain, t);
    v.rel = 1.3;
    return v;
  },
};

// 9. Dusty Tine Piano - FM bark only when played hard, stereo tremolo, dust on top
const dustytine = {
  id: 'dustytine', name: 'Dusty Tine Piano', kind: 'synth', maxVoices: 12,
  blurb: 'tine keys, bark when you dig in, suitcase tremolo', tags: ['electric piano', 'tine', 'keys', 'tremolo', 'dusty'],
  params: [P('bark', 'Bark', 0, 1, 0.55), P('tremolo', 'Tremolo', 0, 1, 0.5), P('dust', 'Dust', 0, 1, 0.5), P('ring', 'Ring', 0, 1, 0.6), P('level', 'Level', 0, 1.5, 1)],
  macros: ['bark', 'tremolo', 'dust', 'ring'],
  presets: [
    { id: 'suitcase-afternoon', name: 'Suitcase Afternoon', params: {} },
    { id: 'dig-in', name: 'Dig In', params: { bark: 0.95, tremolo: 0.3, dust: 0.3, ring: 0.5 } },
    { id: 'attic-keys', name: 'Attic Keys', params: { bark: 0.3, tremolo: 0.75, dust: 0.9, ring: 0.8 } },
  ],
  voice(ctx, env, p, midi, vel, t) {
    const v = new Voice(ctx, env, t), f = mtof(midi), a = vel2amp(vel);
    const amp = decayAmp(v, t, a * 0.22 * p.level, 0.004, 1 + p.ring * 1.6, 0.14);
    const sh = v.node(ctx.createWaveShaper()); sh.curve = satCurve(ctx, 1.15 + p.dust * 0.5); sh.connect(amp);
    const lp = v.filter('lowpass', 3700 + vel * 3000 - p.dust * 1400, 0.5); lp.connect(sh);
    // stereo tremolo: two panned paths breathing against each other
    const mkPath = side => {
      const g = v.gain(0.62), pn = v.pan(side * 0.55);
      g.connect(pn); pn.connect(lp);
      if (!env.light && p.tremolo > 0.02) {
        const l = v.osc('sine', 4.2, t), lg = v.gain(side * p.tremolo * 0.2);
        l.connect(lg); lg.connect(g.gain);
      }
      return g;
    };
    const L = mkPath(-1), Rr = mkPath(1);
    const car = v.osc('sine', f, t), mod = v.osc('sine', f * 14, t), mg = v.gain(0);
    const idx = vel * vel * (0.6 + p.bark * 3.2);
    mg.gain.setValueAtTime(f * idx, t); mg.gain.setTargetAtTime(f * 0.04, t, 0.09);
    mod.connect(mg); mg.connect(car.frequency);
    const cg = v.gain(0.78); car.connect(cg); cg.connect(L); cg.connect(Rr);
    partial(v, t, f * 2, 0.2, 0.9 + p.ring, L, 0.05);
    partial(v, t, f * 2, 0.2, 0.9 + p.ring, Rr, 0.05);
    if (p.dust > 0.1) noiseBed(v, t, { kind: 'crackle', type: 'highpass', freq: 4200, q: 0.5, gain: p.dust * 0.006, dest: amp, atk: 0.05 });
    v.rel = 0.75;
    return v;
  },
};

// 10. Grain Drift - grains of a synthesized chord cloud, position wandering (melted keys)
const graindrift = {
  id: 'graindrift', name: 'Grain Drift', kind: 'granular', maxVoices: 4,
  blurb: 'melted chord grains floating past', tags: ['granular', 'cloud', 'melt', 'texture', 'drift'],
  params: [P('melt', 'Melt', 0, 1, 0.65), P('density', 'Density', 0, 1, 0.55), P('wander', 'Wander', 0, 1, 0.55), P('bright', 'Bright', 0, 1, 0.5), P('level', 'Level', 0, 1.5, 1)],
  macros: ['melt', 'density', 'wander', 'bright'],
  presets: [
    { id: 'slow-melt', name: 'Slow Melt', params: {} },
    { id: 'held-cloud', name: 'Held Cloud', params: { melt: 0.95, density: 0.85, wander: 0.15, bright: 0.4 } },
    { id: 'sparks', name: 'Sparks', params: { melt: 0.25, density: 0.35, wander: 0.9, bright: 0.9 } },
  ],
  voice(ctx, env, p, midi, vel, t) {
    const v = new Voice(ctx, env, t), f = mtof(midi), a = vel2amp(vel);
    const amp = swellAmp(v, t, a * 0.32 * p.level, 1.2 + p.melt * 2);
    const lp = v.filter('lowpass', 1800 + p.bright * 3600, 0.5); lp.connect(amp);
    grainVoice(v, t, {
      kind: 'chord', baseRate: clamp(f / 261.63, 0.25, 4), dest: lp,
      interval: () => 0.09 - p.density * 0.055, len: () => 0.1 + p.melt * 0.24,
      rates: [1, 1, 1, 1, 1.5, 2, 0.5], gain: () => 0.85, cap: env.light ? 10 : 20,
      wander: 0.01 + p.wander * 0.09,
    });
    v.rel = 2.8;
    return v;
  },
};

// 11. Solo Cello - one bowed voice that leans into the note; Voice macro lifts it toward viola
const solocello = {
  id: 'solocello', name: 'Solo Cello', kind: 'synth', maxVoices: 4,
  blurb: 'one bowed voice, rosin and wood', tags: ['cello', 'viola', 'solo', 'strings', 'lead'],
  params: [P('bow', 'Bow', 0, 1, 0.55), P('cry', 'Cry', 0, 1, 0.6), P('voice', 'Voice', 0, 1, 0.35), P('swell', 'Swell', 0, 1, 0.5), P('level', 'Level', 0, 1.5, 1)],
  macros: ['bow', 'cry', 'voice', 'swell'],
  presets: [
    { id: 'wood-and-rosin', name: 'Wood and Rosin', params: {} },
    { id: 'viola-heart', name: 'Viola Heart', params: { bow: 0.45, cry: 0.85, voice: 0.9, swell: 0.65 } },
    { id: 'low-prayer', name: 'Low Prayer', params: { bow: 0.7, cry: 0.4, voice: 0.05, swell: 0.85 } },
  ],
  voice(ctx, env, p, midi, vel, t) {
    const v = new Voice(ctx, env, t), f = mtof(midi) * (1 + p.voice * 0.5), a = vel2amp(vel);
    const amp = swellAmp(v, t, a * 0.21 * p.level, 0.16 + p.swell * 0.7);
    amp.gain.setTargetAtTime(a * 0.21 * p.level * (1 + p.swell * 0.35), t + 0.8, 0.9);   // mid-note swell
    const lp = v.filter('lowpass', 1650 + p.voice * 1300 + vel * 650, 1.1); lp.connect(amp);
    const wood = v.filter('bandpass', 820 + p.voice * 500, 2.4), wg = v.gain(0.35);
    wood.connect(wg); wg.connect(amp);
    [-4, 4].forEach(det => {
      const o = v.osc('sawtooth', f * 0.97, t);   // leans in from just under the pitch
      o.frequency.setValueAtTime(f * 0.97, t);
      o.frequency.exponentialRampToValueAtTime(f, t + 0.14);
      o.detune.value = det;
      const g = v.gain(0.3); o.connect(g); g.connect(lp); g.connect(wood);
      v.lateVibrato(5.1, 4 + p.cry * 9, o.detune, t, 0.7);
      v.lfo(rand(0.05, 0.1), 3, o.detune, t);
    });
    const s1 = v.osc('sine', f, t), sg = v.gain(0.34); s1.connect(sg); sg.connect(amp);
    noiseBed(v, t, { freq: 2400, q: 0.7, gain: 0.008 + p.bow * 0.042, dest: amp, atk: 0.25 });
    v.rel = 0.95;
    return v;
  },
};

// 12. Air Bed - generated rain / wind / tape hiss, tuned quiet, droplet pings. No rain sample, ever.
const airbed = {
  id: 'airbed', name: 'Air Bed', kind: 'texture', maxVoices: 3,
  blurb: 'generated rain, wind and tape hiss under the music', tags: ['rain', 'wind', 'hiss', 'air', 'texture', 'noise'],
  params: [P('rain', 'Rain', 0, 1, 0.55), P('wind', 'Wind', 0, 1, 0.4), P('hiss', 'Tape Hiss', 0, 1, 0.3), P('drops', 'Droplets', 0, 1, 0.45), P('level', 'Level', 0, 1.5, 1)],
  macros: ['rain', 'wind', 'hiss', 'drops'],
  presets: [
    { id: 'porch-rain', name: 'Porch Rain', params: {} },
    { id: 'night-wind', name: 'Night Wind', params: { rain: 0.15, wind: 0.9, hiss: 0.2, drops: 0.1 } },
    { id: 'old-tape-room', name: 'Old Tape Room', params: { rain: 0.05, wind: 0.1, hiss: 0.95, drops: 0 } },
  ],
  voice(ctx, env, p, midi, vel, t) {
    const v = new Voice(ctx, env, t), a = vel2amp(vel);
    const amp = swellAmp(v, t, a * 0.52 * p.level, 1.6);
    const carrier = v.osc('sine', 40, t), cg = v.gain(0); carrier.connect(cg); cg.connect(v.out);
    if (p.rain > 0.02) {
      const bed = noiseBed(v, t, { type: 'lowpass', freq: 4200, q: 0.4, gain: p.rain * 0.3, dest: amp, atk: 1.6 });
      const hp = v.filter('highpass', 300, 0.4); bed.gainNode.disconnect(); bed.gainNode.connect(hp); hp.connect(amp);
      v.lfo(0.05, 420, bed.filter.detune, t);
    }
    if (p.wind > 0.02) {
      [-0.5, 0.5].forEach(side => {
        const s = v.noise('pink', t), bp = v.filter('bandpass', 640, 0.7), g = v.gain(0), pn = v.pan(side);
        g.gain.setValueAtTime(0, t); g.gain.setTargetAtTime(p.wind * 0.32, t, 1.2);
        s.connect(bp); bp.connect(g); g.connect(pn); pn.connect(amp);
        v.lfo(side < 0 ? 0.037 : 0.053, 620, bp.detune, t);
      });
    }
    if (p.hiss > 0.02) {
      const bed = noiseBed(v, t, { kind: 'crackle', type: 'highpass', freq: 4800, q: 0.4, gain: p.hiss * 0.04, dest: amp, atk: 0.4 });
      const lp = v.filter('lowpass', 11000, 0.4); bed.gainNode.disconnect(); bed.gainNode.connect(lp); lp.connect(amp);
    }
    // droplet pings scheduled by the engine tick (live + offline alike)
    let next = t + rand(0.2, 1.2);
    v.tick = horizon => {
      if (v.released || v.dead || p.drops <= 0.02) return;
      let guard = 0;
      while (next < horizon && guard++ < 24) {
        const f0 = rand(1700, 3300), o = v.node(ctx.createOscillator()), g = v.gain(0), pn = v.pan(rand(-0.8, 0.8));
        o.type = 'sine';
        o.frequency.setValueAtTime(f0, next);
        o.frequency.exponentialRampToValueAtTime(f0 * 0.68, next + 0.07);
        g.gain.setValueAtTime(0, next);
        g.gain.linearRampToValueAtTime(0.045 + p.drops * 0.09, next + 0.004);
        g.gain.setTargetAtTime(0, next + 0.004, 0.03);
        o.connect(g); g.connect(pn); pn.connect(amp);
        o.start(next); o.stop(next + 0.25);
        o.onended = () => disconnectAll(o, g, pn);
        next += rand(0.35, 2.2) / (0.25 + p.drops);
      }
    };
    v.rel = 2.2;
    return v;
  },
};

export const SOFT_SOUNDS = [nightfelt, dawnstrings, glasscelesta, warmpoly, halopad, breathchoir,
  dropletpluck, softsub, dustytine, graindrift, solocello, airbed];
export const SOFT_IDS = SOFT_SOUNDS.map(d => d.id);

// ================================================================ DARK AMBIENT, ten more

// 13. Bowed Plate - inharmonic partial cluster crawling under friction noise + comb ring
const bowedplate = {
  id: 'bowedplate', name: 'Bowed Plate', kind: 'synth', maxVoices: 5,
  blurb: 'bowed metal plate, partials between the notes', tags: ['metal', 'bowed', 'dark', 'drone', 'inharmonic'],
  params: [P('pressure', 'Pressure', 0, 1, 0.5), P('swell', 'Swell', 0, 1, 0.7), P('friction', 'Friction', 0, 1, 0.5), P('ring', 'Ring', 0, 1, 0.55), P('level', 'Level', 0, 1.5, 1)],
  macros: ['pressure', 'swell', 'friction', 'ring'],
  presets: [
    { id: 'cold-plate', name: 'Cold Plate', params: {} },
    { id: 'under-pressure', name: 'Under Pressure', params: { pressure: 0.95, swell: 0.55, friction: 0.9, ring: 0.7 } },
    { id: 'far-away-metal', name: 'Far Away Metal', params: { pressure: 0.2, swell: 0.95, friction: 0.25, ring: 0.4 } },
  ],
  voice(ctx, env, p, midi, vel, t) {
    const v = new Voice(ctx, env, t), f = clamp(mtof(midi), 40, 600), a = vel2amp(vel);
    const amp = swellAmp(v, t, a * 0.19 * p.level, 1 + p.swell * 3.6);
    const sh = v.node(ctx.createWaveShaper()); sh.curve = satCurve(ctx, 1 + p.pressure * 1.3); sh.connect(amp);
    const lp = v.filter('lowpass', 1150 + p.pressure * 2800, 0.6); lp.connect(sh);
    [[1, 0.62], [1.34, 0.4], [1.67, 0.32], [2.09, 0.24], [2.71, 0.17], [3.43, 0.12], [4.18, 0.08], [5.07, 0.05]].forEach(([r, g]) => {
      const o = v.osc('sine', f * r * (1 + p.pressure * 0.004 * r), t), gn = v.gain(g * (r === 1 ? 1 : 1 - p.pressure * 0.35));
      o.connect(gn); gn.connect(lp);
      v.lfo(rand(0.03, 0.11), g * 0.55, gn.gain, t);   // spectrum crawls on its own
    });
    // comb ring tuned near the 2.71 partial
    const dl = v.node(ctx.createDelay(0.05)); dl.delayTime.value = clamp(1 / (2.7 * f), 0.001, 0.045);
    const clp = v.filter('lowpass', 3000, 0.5), fb = v.gain(0.35 + p.ring * 0.42), cg = v.gain(0.3);
    lp.connect(dl); dl.connect(clp); clp.connect(fb); fb.connect(dl); clp.connect(cg); cg.connect(amp);
    const bed = noiseBed(v, t, { freq: 1500, q: 3.2, gain: 0.004 + p.friction * 0.032, dest: amp, atk: 2 });
    v.lfo(0.07, 750, bed.filter.detune, t);
    v.rel = 4.2;
    return v;
  },
};

// 14. Cavern Organ - drawbar harmonics with a second rank beating, low formants, breath
const cavernorgan = {
  id: 'cavernorgan', name: 'Cavern Organ', kind: 'synth', maxVoices: 6,
  blurb: 'cathedral drawbars in a cave', tags: ['organ', 'cathedral', 'drone', 'dark', 'drawbar'],
  params: [P('drawbars', 'Drawbars', 0, 1, 0.55), P('swell', 'Swell', 0, 1, 0.65), P('breath', 'Breath', 0, 1, 0.4), P('stone', 'Stone', 0, 1, 0.6), P('level', 'Level', 0, 1.5, 1)],
  macros: ['drawbars', 'swell', 'breath', 'stone'],
  presets: [
    { id: 'under-the-church', name: 'Under the Church', params: {} },
    { id: 'all-stops', name: 'All Stops', params: { drawbars: 0.95, swell: 0.5, breath: 0.55, stone: 0.45 } },
    { id: 'one-candle', name: 'One Candle', params: { drawbars: 0.2, swell: 0.9, breath: 0.3, stone: 0.85 } },
  ],
  voice(ctx, env, p, midi, vel, t) {
    const v = new Voice(ctx, env, t), f = mtof(midi), a = vel2amp(vel);
    const amp = swellAmp(v, t, a * 0.135 * p.level, 0.6 + p.swell * 2);
    const lp = v.filter('lowpass', 2500 - p.stone * 950, 0.5); lp.connect(amp);
    const pk1 = v.filter('peaking', 320, 1); pk1.gain.value = 2.2; pk1.connect(lp);
    const pk2 = v.filter('peaking', 900, 1); pk2.gain.value = 1.4; pk2.connect(lp);
    [[1, 0.85], [2, 0.5], [3, 0.3], [4, 0.2], [6, 0.11], [8, 0.06]].forEach(([r, g], i) => {
      const gg = g * (i === 0 ? 1 : 0.25 + p.drawbars * 1.15);
      const o = v.osc('sine', f * r, t), gn = v.gain(gg); o.connect(gn); gn.connect(pk1); gn.connect(pk2);
      const o2 = v.osc('sine', f * r, t); o2.detune.value = 4;   // second rank, slow beating
      const g2 = v.gain(gg * 0.36); o2.connect(g2); g2.connect(pk1);
    });
    noiseBed(v, t, { freq: 600, q: 0.8, gain: 0.003 + p.breath * 0.02, dest: amp, atk: 1.6 });
    v.rel = 3.6;
    return v;
  },
};

// 15. Ash Dust - sparse short grains of synthesized metal/noise, weather not melody
const ashdust = {
  id: 'ashdust', name: 'Ash Dust', kind: 'granular', maxVoices: 4,
  blurb: 'granular ash and crackle weather', tags: ['granular', 'dust', 'ash', 'crackle', 'dark', 'texture'],
  params: [P('density', 'Density', 0, 1, 0.5), P('grain', 'Grain', 0, 1, 0.45), P('storm', 'Storm', 0, 1, 0.4), P('dark', 'Darkness', 0, 1, 0.6), P('level', 'Level', 0, 1.5, 1)],
  macros: ['density', 'grain', 'storm', 'dark'],
  presets: [
    { id: 'ash-falling', name: 'Ash Falling', params: {} },
    { id: 'dust-storm', name: 'Dust Storm', params: { density: 0.92, grain: 0.65, storm: 0.9, dark: 0.45 } },
    { id: 'embers', name: 'Embers', params: { density: 0.22, grain: 0.3, storm: 0.15, dark: 0.8 } },
  ],
  voice(ctx, env, p, midi, vel, t) {
    const v = new Voice(ctx, env, t), f = mtof(midi), a = vel2amp(vel);
    const amp = swellAmp(v, t, a * 0.34 * p.level, 1.4);
    const hp = v.filter('highpass', 280, 0.5), lp = v.filter('lowpass', 6200 - p.dark * 3800, 0.5);
    hp.connect(lp); lp.connect(amp);
    const minor = [1, Math.pow(2, 3 / 12), Math.pow(2, 7 / 12), 2, 0.5, Math.pow(2, 10 / 12)];
    grainVoice(v, t, {
      kind: 'ash', baseRate: clamp(f / 110, 0.3, 3.4), dest: hp,
      interval: () => 0.22 - p.density * 0.15, len: () => 0.03 + p.grain * 0.11,
      rates: minor, gain: () => 1.1 + p.storm * 0.8, cap: env.light ? 8 : 16, wander: 0.16, pos0: rand(0.05, 0.7),
    });
    v.rel = 2.4;
    return v;
  },
};

// 16. Frozen Pad - a chord's tail held forever: partials with independent slow breathing + held noise
const frozenpad = {
  id: 'frozenpad', name: 'Frozen Pad', kind: 'synth', maxVoices: 6,
  blurb: 'held reverb cloud, frozen mid-air', tags: ['frozen', 'pad', 'hold', 'dark', 'cloud'],
  params: [P('drift', 'Drift', 0, 1, 0.55), P('bright', 'Bright', 0, 1, 0.4), P('hold', 'Hold', 0, 1, 0.7), P('shimmer', 'Shimmer', 0, 1, 0.45), P('level', 'Level', 0, 1.5, 1)],
  macros: ['drift', 'bright', 'hold', 'shimmer'],
  presets: [
    { id: 'held-breath', name: 'Held Breath', params: {} },
    { id: 'ice-cathedral', name: 'Ice Cathedral', params: { drift: 0.8, bright: 0.75, hold: 0.9, shimmer: 0.85 } },
    { id: 'deep-freeze', name: 'Deep Freeze', params: { drift: 0.3, bright: 0.15, hold: 0.95, shimmer: 0.2 } },
  ],
  voice(ctx, env, p, midi, vel, t) {
    const v = new Voice(ctx, env, t), f = mtof(midi), a = vel2amp(vel);
    const amp = swellAmp(v, t, a * 0.2 * p.level, 1 + p.hold * 2.2);
    const lp = v.filter('lowpass', 1450 + p.bright * 3500, 0.5); lp.connect(amp);
    [[1, 0.6], [2, 0.34], [3, 0.18], [4, 0.1], [5.02, 0.05]].forEach(([r, g]) => {
      [-5, 5].forEach(det => {
        const o = v.osc('sine', f * r, t); o.detune.value = det;
        const gn = v.gain(g * 0.62), pn = v.pan(det < 0 ? -0.45 : 0.45);
        o.connect(gn); gn.connect(pn); pn.connect(lp);
        v.lfo(rand(0.025, 0.08), g * 0.34 * (0.3 + p.drift), gn.gain, t);
      });
    });
    if (p.shimmer > 0.04) {
      const o = v.osc('sine', f * 4, t), gn = v.gain(p.shimmer * 0.07);
      o.connect(gn); gn.connect(lp);
      v.lfo(0.11, p.shimmer * 0.045, gn.gain, t);
    }
    noiseBed(v, t, { freq: 900 + p.bright * 1400, q: 0.6, gain: 0.004 + p.drift * 0.014, dest: lp, atk: 2.4 });
    v.rel = 3 + p.hold * 3.2;
    return v;
  },
};

// 17. Scraped Strings - ponticello cluster, tremolo bowing, scrape louder than pitch, quiet horror
const scrapedstrings = {
  id: 'scrapedstrings', name: 'Scraped Strings', kind: 'synth', maxVoices: 6,
  blurb: 'string cluster, bow scrape, quiet dread', tags: ['strings', 'cluster', 'horror', 'dark', 'scrape'],
  params: [P('cluster', 'Cluster', 0, 1, 0.45), P('tremolo', 'Tremolo', 0, 1, 0.55), P('scrape', 'Scrape', 0, 1, 0.55), P('swell', 'Swell', 0, 1, 0.65), P('level', 'Level', 0, 1.5, 1)],
  macros: ['cluster', 'tremolo', 'scrape', 'swell'],
  presets: [
    { id: 'something-coming', name: 'Something Coming', params: {} },
    { id: 'full-cluster', name: 'Full Cluster', params: { cluster: 0.95, tremolo: 0.8, scrape: 0.85, swell: 0.45 } },
    { id: 'glass-harmonics', name: 'Glass Harmonics', params: { cluster: 0.15, tremolo: 0.35, scrape: 0.3, swell: 0.9 } },
  ],
  voice(ctx, env, p, midi, vel, t) {
    const v = new Voice(ctx, env, t), f = mtof(midi), a = vel2amp(vel);
    const amp = swellAmp(v, t, a * 0.17 * p.level, 0.7 + p.swell * 2.4);
    const hp = v.filter('highpass', 420, 0.5), pk = v.filter('peaking', 3200, 2), lp = v.filter('lowpass', 5400, 0.5);
    pk.gain.value = 3.2; hp.connect(pk); pk.connect(lp); lp.connect(amp);   // [Redesign] +6 dB @3.2k was a dentist drill
    const trem = v.gain(1); trem.connect(hp);
    if (!env.light && p.tremolo > 0.02) {
      const l = v.osc('triangle', rand(6.5, 10.5), t), lg = v.gain(p.tremolo * 0.34);
      trem.gain.value = 1 - p.tremolo * 0.3;
      l.connect(lg); lg.connect(trem.gain);
    }
    const addSaw = (freq, g, det) => {
      const o = v.osc('sawtooth', freq, t); o.detune.value = det;
      const gn = v.gain(g), pn = v.pan(rand(-0.6, 0.6));
      o.connect(gn); gn.connect(pn); pn.connect(trem);
      v.lfo(rand(0.02, 0.05), 14, o.detune, t);   // slow gliss breathing
    };
    addSaw(f, 0.3, -11); addSaw(f, 0.3, 12); addSaw(f * 2, 0.12, 6);
    if (p.cluster > 0.04) { addSaw(f * cents(100), 0.26 * p.cluster, -7); addSaw(f * cents(-100), 0.2 * p.cluster, 9); }
    const s1 = v.osc('sine', f, t), sg = v.gain(0.15); s1.connect(sg); sg.connect(amp);
    noiseBed(v, t, { freq: 2800, q: 1.4, gain: 0.003 + p.scrape * 0.026, dest: amp, atk: 1.2 });
    v.rel = 3.4;
    return v;
  },
};

// 18. Machine Hum - mains-family harmonic stack, beating pair, ventilation noise through a wall
const machinehum = {
  id: 'machinehum', name: 'Machine Hum', kind: 'synth', maxVoices: 4,
  blurb: 'machine room drone through the wall', tags: ['industrial', 'hum', 'machine', 'drone', 'dark'],
  params: [P('door', 'Door Opens', 0, 1, 0.3), P('beat', 'Beating', 0, 1, 0.55), P('vent', 'Ventilation', 0, 1, 0.5), P('weight', 'Weight', 0, 1, 0.65), P('level', 'Level', 0, 1.5, 1)],
  macros: ['door', 'beat', 'vent', 'weight'],
  presets: [
    { id: 'through-the-wall', name: 'Through the Wall', params: {} },
    { id: 'door-open', name: 'Door Open', params: { door: 0.9, beat: 0.7, vent: 0.8, weight: 0.55 } },
    { id: 'reactor-sleep', name: 'Reactor Sleep', params: { door: 0.08, beat: 0.35, vent: 0.3, weight: 0.9 } },
  ],
  voice(ctx, env, p, midi, vel, t) {
    const v = new Voice(ctx, env, t), f = clamp(mtof(midi) / 2, 28, 220), a = vel2amp(vel);
    const amp = swellAmp(v, t, a * 0.2 * p.level, 2.2);
    const hp = v.filter('highpass', 26, 0.5), lp = v.filter('lowpass', 1050 + p.door * 2900, 0.6);
    hp.connect(lp); lp.connect(amp);
    const add = (type, freq, g) => { const o = v.osc(type, freq, t), gn = v.gain(g); o.connect(gn); gn.connect(hp); return o; };
    add('sine', f, 0.55 + p.weight * 0.5);
    add('sine', f * 2, 0.34);
    add('sine', f * 2 + 0.3 + p.beat * 0.9, 0.3);   // beating pair
    add('triangle', f * 3, 0.13);
    add('sine', f * 4, 0.07);
    const bed = noiseBed(v, t, { kind: 'pink', type: 'lowpass', freq: 620, q: 0.4, gain: 0.006 + p.vent * 0.042, dest: amp, atk: 2 });
    v.lfo(0.04, 0.008 * p.vent, bed.gainNode.gain, t);
    v.rel = 4;
    return v;
  },
};

// 19. Whale Song - one gliding voice, formant moving against the pitch, breath, phrase shape
const whalesong = {
  id: 'whalesong', name: 'Whale Song', kind: 'synth', maxVoices: 3,
  blurb: 'deep gliding call, underwater cathedral', tags: ['whale', 'glide', 'lead', 'dark', 'voice'],
  params: [P('glide', 'Glide', 0, 1, 0.65), P('call', 'Call', 0, 1, 0.6), P('breath', 'Breath', 0, 1, 0.45), P('depth', 'Depth', 0, 1, 0.55), P('level', 'Level', 0, 1.5, 1)],
  macros: ['glide', 'call', 'breath', 'depth'],
  presets: [
    { id: 'deep-call', name: 'Deep Call', params: {} },
    { id: 'answering', name: 'Answering', params: { glide: 0.4, call: 0.9, breath: 0.6, depth: 0.4 } },
    { id: 'far-below', name: 'Far Below', params: { glide: 0.95, call: 0.35, breath: 0.3, depth: 0.9 } },
  ],
  voice(ctx, env, p, midi, vel, t) {
    const v = new Voice(ctx, env, t), f = mtof(midi), a = vel2amp(vel);
    const glideT = 0.5 + p.glide * 2.2;
    const amp = swellAmp(v, t, a * 0.2 * p.level, 0.7);
    const lp = v.filter('lowpass', 3100 - p.depth * 1550, 0.5); lp.connect(amp);
    const dry = v.gain(0.62); dry.connect(lp);
    const bp = v.filter('bandpass', 1050, 4.5), bg = v.gain(0.55 + p.call * 0.7);
    bp.frequency.setValueAtTime(1050, t);
    bp.frequency.setTargetAtTime(480, t, glideT / 2.4);   // formant falls as pitch rises
    bp.connect(bg); bg.connect(lp);
    const start = f * (0.62 + (1 - p.call) * 0.2);
    [[1, 'sine', 0.8], [2, 'sine', 0.2], [1, 'triangle', 0.13]].forEach(([r, type, g]) => {
      const o = v.osc(type, start * r, t);
      o.frequency.setValueAtTime(start * r, t);
      o.frequency.exponentialRampToValueAtTime(f * r, t + glideT);
      const gn = v.gain(g); o.connect(gn); gn.connect(dry); gn.connect(bp);
      v.lateVibrato(4.8, 5 + p.call * 9, o.detune, t, glideT * 0.75);
    });
    noiseBed(v, t, { freq: clamp(f * 2, 300, 2400), q: 1.1, gain: 0.003 + p.breath * 0.024, dest: lp, atk: 0.9 });
    v.rel = 1.9;
    return v;
  },
};

// 20. Abyss Braam - soft brass-like swell over a breathing sub, dissonant colour partials kept low
const abyssbraam = {
  id: 'abyssbraam', name: 'Abyss Braam', kind: 'synth', maxVoices: 4,
  blurb: 'slow abyss swell, dread without loudness', tags: ['braam', 'sub', 'drone', 'dark', 'swell'],
  params: [P('swell', 'Swell', 0, 1, 0.65), P('weight', 'Weight', 0, 1, 0.7), P('colour', 'Dissonance', 0, 1, 0.4), P('breath', 'Breath', 0, 1, 0.5), P('level', 'Level', 0, 1.5, 1)],
  macros: ['swell', 'weight', 'colour', 'breath'],
  presets: [
    { id: 'the-deep-answers', name: 'The Deep Answers', params: {} },
    { id: 'soft-braam', name: 'Soft Braam', params: { swell: 0.4, weight: 0.85, colour: 0.25, breath: 0.35 } },
    { id: 'wrong-note-below', name: 'Wrong Note Below', params: { swell: 0.85, weight: 0.6, colour: 0.9, breath: 0.7 } },
  ],
  voice(ctx, env, p, midi, vel, t) {
    const v = new Voice(ctx, env, t), f = clamp(mtof(midi), 30, 260), a = vel2amp(vel);
    const atk = 0.55 + p.swell * 2;
    const amp = swellAmp(v, t, a * 0.21 * p.level, atk);
    const hp = v.filter('highpass', 24, 0.5); hp.connect(amp);
    const sh = v.node(ctx.createWaveShaper()); sh.curve = satCurve(ctx, 1.1 + p.weight * 0.9); sh.connect(hp);
    const s1 = v.osc('sine', f, t), g1 = v.gain(0.6 + p.weight * 0.55); s1.connect(g1); g1.connect(sh);
    const s2 = v.osc('sine', f * 2, t), g2 = v.gain(0.26); s2.connect(g2); g2.connect(sh);
    const saw = v.osc('sawtooth', f, t), slp = v.filter('lowpass', 130, 0.8), sg = v.gain(0.3);
    slp.frequency.setValueAtTime(130, t);
    slp.frequency.setTargetAtTime(190 + p.weight * 560, t, atk / 2.2);   // harmonic bloom follows the swell ([Redesign] wider: reads on phone)
    saw.connect(sg); sg.connect(slp); slp.connect(sh);
    [[2.83, 0.05], [4.24, 0.028]].forEach(([r, g]) => {
      const o = v.osc('sine', f * r, t), gn = v.gain(g * (0.2 + p.colour * 1.6));
      o.connect(gn); gn.connect(hp);
      v.lfo(0.06, g * p.colour, gn.gain, t);
    });
    v.lfo(0.05, p.breath * 0.04, amp.gain, t);
    v.rel = 3.8;
    return v;
  },
};

// 21. Drowned Bells - detuned bell partials, pitch sagging as it sinks, losing-pitch echo inside
const drownedbells = {
  id: 'drownedbells', name: 'Drowned Bells', kind: 'synth', maxVoices: 9,
  blurb: 'bells underwater, pitch sinking away', tags: ['bell', 'drowned', 'dark', 'music box', 'detuned'],
  params: [P('sink', 'Sink', 0, 1, 0.6), P('ring', 'Ring', 0, 1, 0.7), P('echo', 'Echo', 0, 1, 0.5), P('broken', 'Broken', 0, 1, 0.4), P('level', 'Level', 0, 1.5, 1)],
  macros: ['sink', 'ring', 'echo', 'broken'],
  presets: [
    { id: 'under-the-lake', name: 'Under the Lake', params: {} },
    { id: 'broken-tooth', name: 'Broken Tooth', params: { sink: 0.45, ring: 0.55, echo: 0.35, broken: 0.95 } },
    { id: 'deep-water', name: 'Deep Water', params: { sink: 0.95, ring: 0.92, echo: 0.8, broken: 0.25 } },
  ],
  voice(ctx, env, p, midi, vel, t) {
    const v = new Voice(ctx, env, t), f = mtof(midi), a = vel2amp(vel);
    const amp = decayAmp(v, t, a * 0.2 * p.level, 0.004, 1.6 + p.ring * 2.4, 0.03);
    const lp = v.filter('lowpass', 2700 - p.sink * 950, 0.5); lp.connect(amp);
    lp.frequency.setTargetAtTime(1600 - p.sink * 700, t + 0.1, 0.9);   // sinking
    const sag = -(14 + p.sink * 42), brokenNote = R() < p.broken * 0.45;
    [[1, 0.85, 2.6], [2.76, brokenNote ? 0.62 : 0.3, 1.5], [5.4, 0.1, 0.7], [8.93, 0.03, 0.3]].forEach(([r, g, tau]) => {
      if (f * r > 13000) return;
      const o = partial(v, t, f * r * cents(rand(-1, 1) * p.broken * 26), g, tau * (0.6 + p.ring * 0.9), lp);
      o.detune.setValueAtTime(0, t);
      o.detune.setTargetAtTime(sag, t + 0.05, 1.1);   // tape slowing under water
    });
    if (brokenNote) noiseHit(v, t, { type: 'highpass', freq: 2600, q: 0.7, dur: 0.02, gain: 0.03, dest: amp });
    if (p.echo > 0.03) {
      const dl = v.node(ctx.createDelay(1)); dl.delayTime.value = 0.42;
      const elp = v.filter('lowpass', 1750, 0.5), fb = v.gain(0.18 + p.echo * 0.34), eg = v.gain(0.5);
      lp.connect(dl); dl.connect(elp); elp.connect(fb); fb.connect(dl); elp.connect(eg); eg.connect(amp);
      dl.delayTime.setValueAtTime(0.42, t);
      dl.delayTime.setTargetAtTime(0.42 * 1.02, t, 2.5);   // repeats lose pitch as the delay stretches
    }
    v.rel = 2 + p.ring * 1.6;
    return v;
  },
};

// 22. Reverse Swell - backwards keys (high partials first, abrupt end) + whisper formants, no words
const reverseswell = {
  id: 'reverseswell', name: 'Reverse Swell', kind: 'synth', maxVoices: 6,
  blurb: 'backwards keys blooming into the chord, whisper air', tags: ['reverse', 'swell', 'whisper', 'dark', 'transition'],
  params: [P('bloom', 'Bloom', 0, 1, 0.65), P('whisper', 'Whisper', 0, 1, 0.45), P('bright', 'Bright', 0, 1, 0.5), P('ghost', 'Ghost', 0, 1, 0.5), P('level', 'Level', 0, 1.5, 1)],
  macros: ['bloom', 'whisper', 'bright', 'ghost'],
  presets: [
    { id: 'backwards-memory', name: 'Backwards Memory', params: {} },
    { id: 'whispering-room', name: 'Whispering Room', params: { bloom: 0.5, whisper: 0.92, bright: 0.35, ghost: 0.8 } },
    { id: 'tape-rewind', name: 'Tape Rewind', params: { bloom: 0.9, whisper: 0.15, bright: 0.8, ghost: 0.35 } },
  ],
  voice(ctx, env, p, midi, vel, t) {
    const v = new Voice(ctx, env, t), f = mtof(midi), a = vel2amp(vel);
    const bloomT = 0.9 + p.bloom * 2.8;
    const amp = v.gain(0); v.amps.push(amp.gain); amp.connect(v.out);
    amp.gain.setValueAtTime(0, t);
    amp.gain.setTargetAtTime(a * 0.2 * p.level, t, bloomT / 2.4);
    const lp = v.filter('lowpass', 1900 + p.bright * 3000, 0.5); lp.connect(amp);
    // partials arrive in reverse order: sparkle first, fundamental last
    [[5, 0.05, 0], [4, 0.09, 0.12], [3, 0.17, 0.3], [2, 0.38, 0.55], [1, 0.9, 0.85]].forEach(([n, g, frac]) => {
      const o = v.osc('sine', f * n, t), gn = v.gain(0);
      gn.gain.setValueAtTime(0, t);
      gn.gain.setTargetAtTime(g, t + bloomT * frac, Math.max(0.08, bloomT / 5));
      o.connect(gn); gn.connect(lp);
    });
    const tri = v.osc('triangle', f, t), tg = v.gain(0);
    tg.gain.setValueAtTime(0, t); tg.gain.setTargetAtTime(0.16, t + bloomT * 0.8, bloomT / 6);
    tri.connect(tg); tg.connect(lp);
    if (p.whisper > 0.03) {
      // synthesized whisper: noise through vowel formants jumping at random - movement, never words
      const src = v.noise('white', t), wlp = v.filter('lowpass', 3400, 0.5), whp = v.filter('highpass', 400, 0.5);
      const wg = v.gain(0), pn = v.pan(0);
      wg.gain.setValueAtTime(0, t); wg.gain.setTargetAtTime(p.whisper * 0.075, t, bloomT / 2.6);
      whp.connect(wlp); wlp.connect(wg); wg.connect(pn); pn.connect(amp);
      v.lfo(0.045, 0.55 * p.ghost, pn.pan, t);
      const vowelKeys = Object.keys(VOWELS);
      [0, 1, 2].forEach(i => {
        const bp = v.filter('bandpass', VOWELS.ah[i], 6.5), g = v.gain([1, 0.55, 0.3][i]);
        src.connect(bp); bp.connect(g); g.connect(whp);
        let tt = t + 0.1;   // pre-schedule vowel jumps (offline renders stay honest)
        for (let k = 0; k < 26; k++) {
          const target = VOWELS[vowelKeys[Math.floor(rand(0, 4)) % 4]][i];
          bp.frequency.setTargetAtTime(target, tt, 0.03);
          tt += rand(0.4, 1.1);
        }
      });
    }
    v.rel = 0.14;   // the backwards cut: bloom, then gone
    return v;
  },
};

export const DARK2_SOUNDS = [bowedplate, cavernorgan, ashdust, frozenpad, scrapedstrings,
  machinehum, whalesong, abyssbraam, drownedbells, reverseswell];
export const DARK2_IDS = DARK2_SOUNDS.map(d => d.id);
