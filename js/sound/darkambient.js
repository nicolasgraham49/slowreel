// darkambient.js - [Dark Ambient] a dark, moody, cinematic family for Nicolas, built Dec 28, 2026 after he
// saw a paid preset ad and asked for that world inside Slowreel instead. 100% Web Audio synthesis - no samples,
// no loops, no copied presets (his hard rule). Style only: deep drones, slow dark pads, wordless formant
// voices, a rusted bell, a heartbeat sub, a soft evolving sway pad, dark sub bass, a hollow vox pad, a
// breathy reed lead and worn VHS keys. He places every note; nothing here composes for him.
// Same definition format as soul.js. Integrator: instruments.js registers DARK_SOUNDS, family "Dark Ambient".
// Levels were deliberately quiet; [Redesign 2026-12-29] balance via OUTPUT_TRIM_DB (instruments.js) + master (engine.js).
import { clamp, mtof, rng, wave, noiseBuffer, satCurve, disconnectAll, release as relParam } from './util.js?v=14';

const P = (id, name, min, max, def, extra = {}) => ({ id, name, min, max, default: def, unit: '', ...extra });
const R = rng(20261228);
const rand = (a = 0, b = 1) => a + (b - a) * R();
const vel2amp = v => Math.pow(clamp(v, 0, 1), 1.3);

// ---------------------------------------------------------------- voice plumbing (same contract as soul.js)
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
  // slow LFO -> param, depth in the param's own units (cents for detune, Hz-ish via detune on filters)
  lfo(rate, depth, param, t, type = 'sine') {
    if (this.env.light || depth === 0) return null;
    const l = this.osc(type, rate, t), g = this.gain(depth);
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

// shared: a slow swell-in amp registered for release, peak pk, attack seconds atk
function swellAmp(v, t, pk, atk) {
  const amp = v.gain(0); v.amps.push(amp.gain); amp.connect(v.out);
  amp.gain.setValueAtTime(0, t); amp.gain.setTargetAtTime(pk, t, Math.max(0.02, atk / 2.6));
  return amp;
}

// ---------------------------------------------------------------- 1. Abyss Drone
const abyssdrone = {
  id: 'abyssdrone', name: 'Abyss Drone', kind: 'synth', maxVoices: 5,
  params: [P('depth', 'Depth', 0, 1, 0.75), P('breath', 'Breath', 0, 1, 0.55), P('grit', 'Grit', 0, 1, 0.25), P('drift', 'Drift', 0, 1, 0.5), P('level', 'Level', 0, 1.5, 1)],
  macros: ['depth', 'breath', 'grit', 'drift'],
  presets: [
    { id: 'cave-hum', name: 'Cave Hum', params: {} },
    { id: 'black-water', name: 'Black Water', params: { depth: 0.95, breath: 0.35, grit: 0.1, drift: 0.75 } },
    { id: 'old-engine', name: 'Old Engine Room', params: { depth: 0.55, breath: 0.7, grit: 0.65, drift: 0.3 } },
  ],
  voice(ctx, env, p, midi, vel, t) {
    const v = new Voice(ctx, env, t), f = mtof(midi), a = vel2amp(vel);
    const amp = swellAmp(v, t, a * 0.17 * p.level, 1.4 + p.depth * 2.2);
    const hp = v.filter('highpass', 26, 0.7); hp.connect(amp);
    // sub pair a few cents apart: the slow beating IS the breathing
    const s1 = v.osc('sine', f * 0.5, t), s2 = v.osc('sine', f * 0.5, t);
    s1.detune.value = -4 - p.drift * 5; s2.detune.value = 4 + p.drift * 5;
    const sg = v.gain(0.55 + p.depth * 0.5); s1.connect(sg); s2.connect(sg); sg.connect(hp);
    const tri = v.osc('triangle', f, t), tg = v.gain(0.24); tri.connect(tg); tg.connect(hp);   // [Redesign] harmonic weight for small speakers
    // dark reed body through a low roof that breathes
    const saw = v.osc('sawtooth', f, t), saw2 = v.osc('sawtooth', f * 1.5, t); saw2.detune.value = 6;
    const lp = v.filter('lowpass', 240 + (1 - p.depth) * 800, 1.1);
    const sh = v.node(ctx.createWaveShaper()); sh.curve = satCurve(ctx, 1 + p.grit * 3.5);
    const rg = v.gain(0.1 + p.grit * 0.14), r2g = v.gain(0.35);
    saw.connect(rg); saw2.connect(r2g); r2g.connect(rg); rg.connect(lp); lp.connect(sh); sh.connect(hp);
    v.lfo(rand(0.04, 0.09), p.breath * 700, lp.detune, t);
    v.lfo(rand(0.03, 0.07), p.drift * 9, s1.detune, t);
    v.lfo(rand(0.05, 0.11), p.breath * 0.05, amp.gain, t);   // bellows: the whole drone inhales
    v.rel = 2.6;
    return v;
  },
};

// ---------------------------------------------------------------- 2. Void Pad
const voidpad = {
  id: 'voidpad', name: 'Void Pad', kind: 'synth', maxVoices: 8,
  params: [P('dark', 'Darkness', 0, 1, 0.7), P('swell', 'Swell', 0, 1, 0.7), P('wear', 'Tape Wear', 0, 1, 0.45), P('width', 'Width', 0, 1, 0.6), P('level', 'Level', 0, 1.5, 1)],
  macros: ['dark', 'swell', 'wear', 'width'],
  presets: [
    { id: 'empty-room', name: 'Empty Room', params: {} },
    { id: 'winter-static', name: 'Winter Static', params: { dark: 0.5, swell: 0.5, wear: 0.85, width: 0.8 } },
    { id: 'below-the-ice', name: 'Below the Ice', params: { dark: 0.95, swell: 0.95, wear: 0.3, width: 0.45 } },
  ],
  voice(ctx, env, p, midi, vel, t) {
    const v = new Voice(ctx, env, t), f = mtof(midi), a = vel2amp(vel);
    const amp = swellAmp(v, t, a * 0.21 * p.level, 0.6 + p.swell * 2.6);
    const roof = clamp(3600 * Math.pow(0.2, p.dark) + f * 0.9, 300, 5200);   // [Redesign] roof was ~660 Hz at default: pure mud
    const lp = v.filter('lowpass', roof, 0.6); lp.connect(amp);
    v.lfo(rand(0.03, 0.08), 320 + p.wear * 500, lp.detune, t);
    // three detuned saws + a sine octave below, spread wide; minor colour comes from his notes, the pad stays dark
    const spread = 5 + p.width * 14;
    [[-spread, -p.width * 0.8], [0, 0], [spread, p.width * 0.8]].forEach(([det, pn]) => {
      const o = v.osc('sawtooth', f, t); o.detune.value = det + rand(-2, 2);
      const g = v.gain(0.3), pp = v.pan(pn); o.connect(g); g.connect(pp); pp.connect(lp);
      v.lfo(rand(0.05, 0.16), 2 + p.wear * 10, o.detune, t);   // worn tape pitch wander
    });
    const sub = v.osc('sine', f * 0.5, t), sg = v.gain(0.2); sub.connect(sg); sg.connect(amp);
    if (p.wear > 0.05) {   // tape dust riding under the pad
      const n = v.noise('pink', t), bp = v.filter('bandpass', 2400, 0.4), ng = v.gain(p.wear * 0.016);
      n.connect(bp); bp.connect(ng); ng.connect(amp);
    }
    v.rel = 1.6 + p.swell * 2.4;
    return v;
  },
};

// ---------------------------------------------------------------- 3. Ghost Choir (formant, wordless)
const ghostchoir = {
  id: 'ghostchoir', name: 'Ghost Choir', kind: 'synth', maxVoices: 8,
  params: [P('haunt', 'Haunt', 0, 1, 0.6), P('swell', 'Swell', 0, 1, 0.65), P('breath', 'Breath', 0, 1, 0.4), P('distance', 'Distance', 0, 1, 0.55), P('level', 'Level', 0, 1.5, 1)],
  macros: ['haunt', 'swell', 'breath', 'distance'],
  presets: [
    { id: 'far-chapel', name: 'Far Chapel', params: {} },
    { id: 'she-is-still-here', name: 'She Is Still Here', params: { haunt: 0.85, swell: 0.85, breath: 0.6, distance: 0.75 } },
    { id: 'close-whisper', name: 'Close Whisper', params: { haunt: 0.35, swell: 0.35, breath: 0.8, distance: 0.2 } },
  ],
  voice(ctx, env, p, midi, vel, t) {
    const v = new Voice(ctx, env, t), f = mtof(midi), a = vel2amp(vel);
    const amp = swellAmp(v, t, a * 0.24 * p.level, 0.55 + p.swell * 2.2);
    const lp = v.filter('lowpass', clamp(6400 * Math.pow(0.2, p.distance), 600, 7500), 0.5); lp.connect(amp);
    // two detuned saw "throats" through slowly drifting oo->ah formants; haunt widens the drift + detune
    const sum = v.gain(0.5);   // feeds the formant bank only; formants feed lp
    [-1, 1].forEach(s => {
      const o = v.osc('sawtooth', f, t); o.detune.value = s * (4 + p.haunt * 9);
      const pp = v.pan(s * 0.45); o.connect(pp); pp.connect(sum);
      v.lfo(rand(0.04, 0.1), 3 + p.haunt * 8, o.detune, t);
    });
    // formant bank (fixed vowel centres, gains breathe against each other = vowel morph with no words)
    const forms = [[420, 4.5, 0.9], [760, 5, 0.62], [1150, 6, 0.4], [2400, 8, 0.2]];
    forms.forEach(([fq, q, lv], i) => {
      const bp = v.filter('bandpass', fq, q), g = v.gain(lv * 1.9);
      sum.connect(bp); bp.connect(g); g.connect(lp);
      v.lfo(rand(0.03, 0.07) * (i + 1), p.haunt * 260, bp.detune, t);
      v.lfo(rand(0.05, 0.12), lv * (0.25 + p.haunt * 0.6), g.gain, t);
    });
    if (p.breath > 0.03) {
      const n = v.noise('pink', t), bp = v.filter('bandpass', clamp(f * 3, 700, 4200), 0.9), ng = v.gain(p.breath * 0.05);
      n.connect(bp); bp.connect(ng); ng.connect(amp);
      v.lfo(rand(0.06, 0.13), p.breath * 0.03, ng.gain, t);
    }
    v.rel = 1.8 + p.swell * 2.2;
    return v;
  },
};

// ---------------------------------------------------------------- 4. Rusted Bell
const rustedbell = {
  id: 'rustedbell', name: 'Rusted Bell', kind: 'synth', maxVoices: 10,
  params: [P('rust', 'Rust', 0, 1, 0.6), P('ring', 'Ring', 0, 1, 0.7), P('strike', 'Strike', 0, 1, 0.4), P('hollow', 'Hollow', 0, 1, 0.5), P('level', 'Level', 0, 1.5, 1)],
  macros: ['rust', 'ring', 'strike', 'hollow'],
  presets: [
    { id: 'church-fog', name: 'Church in Fog', params: {} },
    { id: 'sunken-bell', name: 'Sunken Bell', params: { rust: 0.9, ring: 0.95, strike: 0.2, hollow: 0.85 } },
    { id: 'gate-at-night', name: 'Gate at Night', params: { rust: 0.4, ring: 0.45, strike: 0.75, hollow: 0.3 } },
  ],
  voice(ctx, env, p, midi, vel, t) {
    const v = new Voice(ctx, env, t), f = mtof(midi), a = vel2amp(vel);
    const amp = v.gain(0); v.amps.push(amp.gain); amp.connect(v.out);
    const lp = v.filter('lowpass', clamp(8000 * Math.pow(0.22, p.rust), 700, 9000), 0.5); lp.connect(amp);
    const ring = 1.2 + p.ring * 6.5;
    // inharmonic partials, each slightly mistuned by rust; upper partials die first
    const parts = [[0.5, 0.5 + p.hollow * 0.4, 1.15], [1, 1, 1], [2.02, 0.42, 0.62], [2.74, 0.3, 0.45], [3.76, 0.18, 0.3], [5.43, 0.1, 0.18]];
    for (const [r, lv, dk] of parts) {
      if (f * r > 15000) continue;
      const o = v.osc('sine', f * r, t); o.detune.value = rand(-1, 1) * p.rust * 14;
      const g = v.gain(0); o.connect(g); g.connect(lp);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(lv, t + 0.004);
      g.gain.setTargetAtTime(0, t + 0.004, ring * dk / 3);
      v.lfo(rand(0.1, 0.4), p.rust * 4, o.detune, t);   // corroded metal shimmers unevenly
    }
    if (p.strike > 0.03) {   // the clapper: dull metallic knock, no brightness
      const n = v.noise('white', t), bp = v.filter('bandpass', clamp(f * 2.4, 400, 3200), 2.2), ng = v.gain(0);
      n.connect(bp); bp.connect(ng); ng.connect(amp);
      ng.gain.setValueAtTime(p.strike * a * 0.14 * p.level, t); ng.gain.setTargetAtTime(0, t + 0.002, 0.02);
      v.amps.push(ng.gain);
    }
    amp.gain.setValueAtTime(0, t); amp.gain.linearRampToValueAtTime(a * 0.16 * p.level, t + 0.005);
    v.rel = 1.2 + p.ring * 2.6;                 // bells ring past the finger
    v.stop(t + ring * 2.4 + 0.2);
    return v;
  },
};

// ---------------------------------------------------------------- 5. Sub Pulse (heartbeat)
const subpulse = {
  id: 'subpulse', name: 'Sub Pulse', kind: 'synth', maxVoices: 4,
  params: [P('rate', 'Rate', 0.2, 2.4, 0.85, { unit: 'Hz' }), P('weight', 'Weight', 0, 1, 0.7), P('double', 'Double Beat', 0, 1, 0.55), P('dark', 'Darkness', 0, 1, 0.6), P('level', 'Level', 0, 1.5, 1)],
  macros: ['rate', 'weight', 'double', 'dark'],
  presets: [
    { id: 'still-alive', name: 'Still Alive', params: {} },
    { id: 'panic-quiet', name: 'Quiet Panic', params: { rate: 1.7, weight: 0.55, double: 0.8, dark: 0.4 } },
    { id: 'sleeping-giant', name: 'Sleeping Giant', params: { rate: 0.4, weight: 0.95, double: 0.25, dark: 0.9 } },
  ],
  voice(ctx, env, p, midi, vel, t) {
    const v = new Voice(ctx, env, t), f = mtof(midi), a = vel2amp(vel);
    const amp = swellAmp(v, t, a * 0.2 * p.level, 0.35);
    const lp = v.filter('lowpass', clamp(900 * Math.pow(0.2, p.dark) + f, 90, 1200), 0.8); lp.connect(amp);
    const s = v.osc('sine', f * 0.5, t), tri = v.osc('triangle', f, t);
    const sg = v.gain(0.75), tg = v.gain(0.12 + (1 - p.dark) * 0.12);
    // lub-dub gate: a shaped LFO (sine through a waveshaper) so each beat is a thump, not a wobble
    const gate = v.gain(0.25 + (1 - p.weight) * 0.4);
    s.connect(sg); tri.connect(tg); sg.connect(gate); tg.connect(gate); gate.connect(lp);
    const l = v.osc('sine', p.rate, t), sh = v.node(ctx.createWaveShaper());
    const curve = new Float32Array(257);
    for (let i = 0; i < 257; i++) { const x = i / 128 - 1; curve[i] = Math.pow(Math.max(0, x), 2.2) + p.double * 0.55 * Math.pow(Math.max(0, -x - 0.25), 2.6); }
    sh.curve = curve;
    const lg = v.gain(p.weight * 0.85);
    l.connect(sh); sh.connect(lg); lg.connect(gate.gain);
    v.rel = 1.4;
    return v;
  },
};

// ---------------------------------------------------------------- 6. Slow Sway Pad (soft evolving pad)
const swaypad = {
  id: 'swaypad', name: 'Slow Sway Pad', kind: 'synth', maxVoices: 8,
  params: [P('sway', 'Sway', 0, 1, 0.6), P('soft', 'Softness', 0, 1, 0.65), P('evolve', 'Evolve', 0, 1, 0.55), P('warmth', 'Warmth', 0, 1, 0.6), P('level', 'Level', 0, 1.5, 1)],
  macros: ['sway', 'soft', 'evolve', 'warmth'],
  presets: [
    { id: 'porch-at-dusk', name: 'Porch at Dusk', params: {} },
    { id: 'her-sweater', name: 'Her Sweater', params: { sway: 0.45, soft: 0.85, evolve: 0.4, warmth: 0.85 } },
    { id: 'tide-coming-in', name: 'Tide Coming In', params: { sway: 0.9, soft: 0.5, evolve: 0.9, warmth: 0.45 } },
  ],
  voice(ctx, env, p, midi, vel, t) {
    const v = new Voice(ctx, env, t), f = mtof(midi), a = vel2amp(vel);
    const amp = swellAmp(v, t, a * 0.19 * p.level, 0.7 + p.soft * 1.9);
    const lp = v.filter('lowpass', clamp(4600 * Math.pow(0.2, p.soft) + f, 380, 6200), 0.55); lp.connect(amp);
    v.lfo(rand(0.025, 0.06), 240 + p.evolve * 760, lp.detune, t);      // the slow evolve
    const body = v.filter('peaking', 300, 0.9); body.gain.value = p.warmth * 4; body.connect(lp);
    [-1, 0, 1].forEach(i => {
      const o = v.osc(i === 0 ? 'triangle' : 'sawtooth', f, t);
      o.detune.value = i * (5 + p.sway * 8);
      const g = v.gain(i === 0 ? 0.42 : 0.26), pp = v.pan(i * 0.55);
      o.connect(g); g.connect(pp); pp.connect(body);
      v.lfo(0.05 + Math.abs(i) * 0.023 + rand(0, 0.02), 2 + p.sway * 7, o.detune, t);
      v.lfo(rand(0.04, 0.09), p.sway * 0.1, g.gain, t);                 // voices sway against each other
    });
    const sub = v.osc('sine', f * 0.5, t), sg = v.gain(p.warmth * 0.2); sub.connect(sg); sg.connect(amp);
    v.rel = 1.8 + p.soft * 1.8;
    return v;
  },
};

// ---------------------------------------------------------------- 7. Dark Sub (bass)
const darksub = {
  id: 'darksub', name: 'Dark Sub', kind: 'synth', maxVoices: 6,
  params: [P('weight', 'Weight', 0, 1, 0.8), P('edge', 'Edge', 0, 1, 0.3), P('glide', 'Glide', 0, 1, 0.35), P('growl', 'Growl', 0, 1, 0.3), P('level', 'Level', 0, 1.5, 1)],
  macros: ['weight', 'edge', 'glide', 'growl'],
  presets: [
    { id: 'floorboards', name: 'Floorboards', params: {} },
    { id: 'dirty-sub', name: 'Dirty Sub', params: { weight: 0.65, edge: 0.6, glide: 0.2, growl: 0.75 } },
    { id: 'pure-weight', name: 'Pure Weight', params: { weight: 1, edge: 0.05, glide: 0.6, growl: 0.05 } },
  ],
  voice(ctx, env, p, midi, vel, t) {
    const v = new Voice(ctx, env, t), f = mtof(midi), a = vel2amp(vel);
    const amp = swellAmp(v, t, a * 0.21 * p.level, 0.06 + p.glide * 0.5);
    const hp = v.filter('highpass', 24, 0.7); hp.connect(amp);
    const s = v.osc('sine', f * 0.5, t), sg = v.gain(0.55 + p.weight * 0.55); s.connect(sg); sg.connect(hp);
    // a breath of saw + saturation so the note reads on a phone speaker, kept dark
    const saw = v.osc('sawtooth', f, t);
    const lp = v.filter('lowpass', 200 + p.edge * 1200, 1.2);
    const sh = v.node(ctx.createWaveShaper()); sh.curve = satCurve(ctx, 1 + p.growl * 4);
    const eg = v.gain(0.08 + p.edge * 0.22);   // [Redesign] edge harmonic so the sub reads on a phone
    saw.connect(eg); eg.connect(lp); lp.connect(sh); sh.connect(hp);
    v.lfo(rand(0.06, 0.14), p.growl * 500, lp.detune, t);
    if (p.glide > 0.03) {   // pitch settles in from a touch flat, like a heavy string
      for (const o of [s, saw]) { o.detune.value = -p.glide * 55; o.detune.setValueAtTime(-p.glide * 55, t); o.detune.setTargetAtTime(0, t + 0.02, 0.1 + p.glide * 0.35); }
    }
    v.rel = 0.9;
    return v;
  },
};

// ---------------------------------------------------------------- 8. Hollow Vox
const darkvox = {
  id: 'darkvox', name: 'Hollow Vox', kind: 'synth', maxVoices: 8,
  params: [P('hollow', 'Hollow', 0, 1, 0.65), P('swell', 'Swell', 0, 1, 0.6), P('air', 'Air', 0, 1, 0.35), P('drift', 'Drift', 0, 1, 0.5), P('level', 'Level', 0, 1.5, 1)],
  macros: ['hollow', 'swell', 'air', 'drift'],
  presets: [
    { id: 'empty-choir-stall', name: 'Empty Choir Stall', params: {} },
    { id: 'ooh-in-the-dark', name: 'Ooh in the Dark', params: { hollow: 0.85, swell: 0.8, air: 0.25, drift: 0.7 } },
    { id: 'nearly-human', name: 'Nearly Human', params: { hollow: 0.35, swell: 0.4, air: 0.6, drift: 0.3 } },
  ],
  voice(ctx, env, p, midi, vel, t) {
    const v = new Voice(ctx, env, t), f = mtof(midi), a = vel2amp(vel);
    const amp = swellAmp(v, t, a * 0.21 * p.level, 0.5 + p.swell * 2);
    const lp = v.filter('lowpass', clamp(5400 * Math.pow(0.24, p.hollow), 600, 6500), 0.5); lp.connect(amp);
    const sum = v.gain(0.5);
    [-6, 6].forEach(det => {
      const o = v.osc('sawtooth', f, t); o.detune.value = det;
      o.connect(sum);
      v.lfo(rand(0.04, 0.09), 2 + p.drift * 7, o.detune, t);
    });
    // narrow "ooh" formants; hollow pulls the upper formants down until the voice feels scooped out
    [[380, 5, 1], [720, 6, 0.55], [1080, 7, 0.3 * (1 - p.hollow * 0.7)], [2600, 9, 0.12 * (1 - p.hollow)]].forEach(([fq, q, lv]) => {
      const bp = v.filter('bandpass', fq, q), g = v.gain(lv * 2.1);
      sum.connect(bp); bp.connect(g); g.connect(lp);
      v.lfo(rand(0.03, 0.08), p.drift * 180, bp.detune, t);
    });
    if (p.air > 0.03) {
      const n = v.noise('pink', t), bp = v.filter('bandpass', clamp(f * 2.2, 600, 3600), 0.8), ng = v.gain(p.air * 0.04);
      n.connect(bp); bp.connect(ng); ng.connect(amp);
    }
    v.rel = 1.6 + p.swell * 2;
    return v;
  },
};

// ---------------------------------------------------------------- 9. Breath Reed Lead (duduk-style)
const reedlead = {
  id: 'reedlead', name: 'Breath Reed Lead', kind: 'synth', maxVoices: 6,
  params: [P('breath', 'Breath', 0, 1, 0.55), P('cry', 'Cry', 0, 1, 0.55), P('dark', 'Darkness', 0, 1, 0.45), P('bend', 'Bend In', 0, 1, 0.4), P('level', 'Level', 0, 1.5, 1)],
  macros: ['breath', 'cry', 'dark', 'bend'],
  presets: [
    { id: 'mountain-air', name: 'Mountain Air', params: {} },
    { id: 'last-letter', name: 'Last Letter', params: { breath: 0.75, cry: 0.85, dark: 0.6, bend: 0.65 } },
    { id: 'dry-reed', name: 'Dry Reed', params: { breath: 0.3, cry: 0.3, dark: 0.25, bend: 0.15 } },
  ],
  voice(ctx, env, p, midi, vel, t) {
    const v = new Voice(ctx, env, t), f = mtof(midi), a = vel2amp(vel);
    const amp = swellAmp(v, t, a * 0.15 * p.level, 0.18 + p.breath * 0.5);
    const lp = v.filter('lowpass', clamp(3600 * Math.pow(0.22, p.dark) + f * 0.6, 420, 5200), 0.8); lp.connect(amp);
    // reedy odd-harmonic stack; cry = late vibrato that arrives like a voice breaking
    const w = wave(ctx, 'darkreed', [1, 0.12, 0.55, 0.08, 0.32, 0.05, 0.18, 0.03, 0.09]);
    const o = v.osc(w, f, t), og = v.gain(0.75); o.connect(og); og.connect(lp);
    const o2 = v.osc('sine', f * 2, t), g2 = v.gain(0.1); o2.connect(g2); g2.connect(lp);
    if (p.bend > 0.03) {
      for (const x of [o, o2]) { x.detune.value = -p.bend * 70; x.detune.setValueAtTime(-p.bend * 70, t); x.detune.setTargetAtTime(0, t + 0.03, 0.12 + p.bend * 0.3); }
    }
    if (p.cry > 0.03 && !env.light) {
      const l = v.osc('sine', rand(4.4, 5.4), t), lg = v.gain(0);
      l.connect(lg); lg.connect(o.detune); lg.connect(o2.detune);
      lg.gain.setValueAtTime(0, t); lg.gain.setTargetAtTime(p.cry * 22, t + 0.5, 0.7);   // vibrato blooms late
    }
    if (p.breath > 0.03) {   // air around the reed, loudest at the attack then settling
      const n = v.noise('pink', t), bp = v.filter('bandpass', clamp(f * 2.6, 700, 4500), 0.9), ng = v.gain(0);
      n.connect(bp); bp.connect(ng); ng.connect(amp);
      ng.gain.setValueAtTime(0, t); ng.gain.linearRampToValueAtTime(p.breath * 0.09, t + 0.06);
      ng.gain.setTargetAtTime(p.breath * 0.035, t + 0.06, 0.5);
      v.amps.push(ng.gain);
    }
    v.rel = 0.7 + p.cry * 0.8;
    return v;
  },
};

// ---------------------------------------------------------------- 10. VHS Keys
const vhskeys = {
  id: 'vhskeys', name: 'VHS Keys', kind: 'synth', maxVoices: 12,
  params: [P('wobble', 'Tracking', 0, 1, 0.55), P('soft', 'Softness', 0, 1, 0.6), P('ring', 'Ring', 0, 1, 0.55), P('hiss', 'Hiss', 0, 1, 0.35), P('level', 'Level', 0, 1.5, 1)],
  macros: ['wobble', 'soft', 'ring', 'hiss'],
  presets: [
    { id: 'home-movie-1998', name: 'Home Movie 1998', params: {} },
    { id: 'rewound-too-much', name: 'Rewound Too Much', params: { wobble: 0.9, soft: 0.75, ring: 0.7, hiss: 0.65 } },
    { id: 'clean-tape', name: 'Clean Tape', params: { wobble: 0.2, soft: 0.4, ring: 0.45, hiss: 0.1 } },
  ],
  voice(ctx, env, p, midi, vel, t) {
    const v = new Voice(ctx, env, t), f = mtof(midi), a = vel2amp(vel);
    const amp = v.gain(0); v.amps.push(amp.gain); amp.connect(v.out);
    const lp = v.filter('lowpass', clamp(6600 * Math.pow(0.2, p.soft), 600, 8000), 0.5); lp.connect(amp);
    // worn electric-piano stack: fundamental + tine partial, pitch sagging like bad tracking
    const w = wave(ctx, 'vhskeys', [1, 0.42, 0.2, 0.1, 0.05, 0.025]);
    const o = v.osc(w, f, t), og = v.gain(0.8); o.connect(og); og.connect(lp);
    const tine = v.osc('sine', f * 3.98, t), tg = v.gain(0);
    tine.connect(tg); tg.connect(lp);
    tg.gain.setValueAtTime((1 - p.soft * 0.7) * 0.22, t); tg.gain.setTargetAtTime(0, t + 0.004, 0.1 + p.ring * 0.25);
    v.lfo(rand(0.3, 0.6), p.wobble * 16, o.detune, t);          // slow tracking drift
    v.lfo(rand(5.2, 6.4), p.wobble * 5, o.detune, t, 'triangle'); // flutter
    const dec = 0.9 + p.ring * 4.2, pk = a * 0.26 * p.level;
    amp.gain.setValueAtTime(0, t); amp.gain.linearRampToValueAtTime(pk, t + 0.006 + p.soft * 0.02);
    amp.gain.setTargetAtTime(pk * 0.5, t + 0.03, 0.16);
    amp.gain.setTargetAtTime(0, t + 0.2, dec / 2.4);
    if (p.hiss > 0.03) {
      const n = v.noise('pink', t), bp = v.filter('bandpass', 3800, 0.4), ng = v.gain(0);
      n.connect(bp); bp.connect(ng); ng.connect(amp);
      ng.gain.setValueAtTime(p.hiss * 0.02, t); ng.gain.setTargetAtTime(0, t + 0.05, dec / 3);
    }
    v.rel = 0.8 + p.ring * 1.4;
    v.stop(t + dec * 2.6 + 0.3);
    return v;
  },
};

export const DARK_SOUNDS = [abyssdrone, voidpad, ghostchoir, rustedbell, subpulse, swaypad, darksub, darkvox, reedlead, vhskeys];
export const DARK_IDS = DARK_SOUNDS.map(d => d.id);
