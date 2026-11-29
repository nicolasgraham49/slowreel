// engine.js — the fixed effects rack from the blueprint:
// voice → wow/flutter → tanh saturation → low-pass "Age" → chorus → dotted-8th feedback delay →
// generated-IR convolver reverb → crackle/hiss → compressor → master gain.
// Works on a realtime AudioContext or an OfflineAudioContext (exports render through the same chain).
export function makeIR(ctx, seconds, pow = 2.6, dark = 0.22, gain = 0.05) {
  const sr = ctx.sampleRate, len = Math.floor(sr * seconds);
  const buf = ctx.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch); let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / len, env = Math.pow(1 - t, pow);
      const w = Math.random() * 2 - 1;
      lp += dark * (w - lp); // one-pole darkening, like a real room eating the top end
      d[i] = lp * env * gain;
    }
  }
  return buf;
}
export function crackleBuffer(ctx, seconds = 6) {
  const sr = ctx.sampleRate, len = Math.floor(sr * seconds);
  const buf = ctx.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch); let lp = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; lp += 0.06 * (w - lp); d[i] = lp * 0.5; } // hiss bed
    let i = 0; // Poisson-ish pops, never periodic
    while (i < len) {
      i += Math.floor(sr * (0.12 + Math.random() * 0.55));
      const amp = 0.25 + Math.random() * 0.75, dec = Math.floor(sr * (0.004 + Math.random() * 0.025));
      for (let j = 0; j < dec && i + j < len; j++) d[i + j] += (Math.random() * 2 - 1) * amp * Math.exp(-j / (dec * 0.3));
    }
  }
  return buf;
}
export function noiseBuffer(ctx, seconds = 4) {
  const sr = ctx.sampleRate, len = Math.floor(sr * seconds);
  const buf = ctx.createBuffer(1, len, sr), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}
function tanhCurve(k) {
  const n = 256, c = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = Math.tanh(k * x) / Math.tanh(k); }
  return c;
}
// --- mixer staging -----------------------------------------------------------
// Slider positions are percents (100 = the staged default); MIX_BASE is the real
// gain each layer gets at 100%. Pass 2 re-staged the whole mix quiet: the old
// full-layers tape rendered at peak 1.72 / RMS 0.52, and this genre sits far
// lower. Exports still normalize to −15 LUFS afterwards — they just no longer
// have to fight a hot mix to get there.
export const MIX_BASE = { master: 0.29, pad: 0.74, strings: 0.75, piano: 0.7, pluck: 0.68, drone: 0.8, melody: 0.88, notes: 0.88 };
export const MIX_LAYERS = Object.keys(MIX_BASE);
export const DEFAULT_MIX = { master: 100, pad: 100, strings: 100, piano: 100, pluck: 100, drone: 100, melody: 100, notes: 100, breathe: 35 };
export const BED_LAYERS = ['pad', 'strings', 'drone']; // the bed the Breathe duck dips
export const FG_LAYERS = ['piano', 'melody', 'notes']; // foreground voices that trigger the duck
export class Engine {
  constructor(ctx) {
    this.ctx = ctx;
    const c = ctx;
    // --- mixer state (percents) + per-layer taps, created lazily by the player
    this.mix = { ...DEFAULT_MIX }; this.breathe = DEFAULT_MIX.breathe / 100;
    this._taps = {}; MIX_LAYERS.forEach(l => { if (l !== 'master') this._taps[l] = []; });
    // --- studio track taps: one level+duck pair per arrangement track id, so a
    // DAW track has its own fader and its own place in the Breathe sidechain
    // (bed tracks duck; foreground tracks speak). Gains are linear (1 = unity).
    this._trackTaps = {}; this._trackGain = {}; this._trackBed = {};
    // --- tape modulation bus (wow 0.55 Hz, flutter 5.3 Hz, slow random drift) summed into one gain
    this.detuneSum = c.createGain(); this.detuneSum.gain.value = 0;
    this.wowOsc = c.createOscillator(); this.wowOsc.frequency.value = 0.55;
    this.wowGain = c.createGain(); this.wowGain.gain.value = 10;
    this.wowOsc.connect(this.wowGain).connect(this.detuneSum); this.wowOsc.start();
    this.flOsc = c.createOscillator(); this.flOsc.frequency.value = 5.3;
    this.flGain = c.createGain(); this.flGain.gain.value = 3;
    this.flOsc.connect(this.flGain).connect(this.detuneSum); this.flOsc.start();
    const driftSrc = c.createBufferSource(); driftSrc.buffer = noiseBuffer(c, 7); driftSrc.loop = true;
    const driftLP = c.createBiquadFilter(); driftLP.type = 'lowpass'; driftLP.frequency.value = 0.18;
    this.driftGain = c.createGain(); this.driftGain.gain.value = 5;
    driftSrc.connect(driftLP).connect(this.driftGain).connect(this.detuneSum); driftSrc.start();
    // --- master rack
    this.busIn = c.createGain();
    this.sat = c.createWaveShaper(); this.sat.curve = tanhCurve(2.2); this.sat.oversample = '2x';
    this.age = c.createBiquadFilter(); this.age.type = 'lowpass'; this.age.frequency.value = 9000; this.age.Q.value = 0.4;
    this.comp = c.createDynamicsCompressor();
    this.comp.threshold.value = -18; this.comp.ratio.value = 2; this.comp.attack.value = 0.03; this.comp.release.value = 0.4;
    this.master = c.createGain(); this.master.gain.value = this.mixGain('master');
    this.analyser = c.createAnalyser(); this.analyser.fftSize = 2048;
    this.busIn.connect(this.sat).connect(this.age);
    this.age.connect(this.comp);
    this.comp.connect(this.master); this.master.connect(this.analyser); this.analyser.connect(c.destination);
    // --- chorus (two modulated delays, L/R phase offset)
    this.chorusIn = c.createGain();
    this.chorusLP = c.createBiquadFilter(); this.chorusLP.type = 'lowpass'; this.chorusLP.frequency.value = 5200;
    this.chorusIn.connect(this.chorusLP);
    [[0.017, 0], [0.021, Math.PI / 2]].forEach(([base, ph], i) => {
      const dl = c.createDelay(0.06); dl.delayTime.value = base;
      const lfo = c.createOscillator(); lfo.frequency.value = 0.5; lfo.detune.value = ph * 57.3;
      const lg = c.createGain(); lg.gain.value = 0.0035;
      lfo.connect(lg).connect(dl.delayTime); lfo.start();
      const fb = c.createGain(); fb.gain.value = 0.12; dl.connect(fb).connect(dl);
      const pan = c.createStereoPanner(); pan.pan.value = i ? 0.5 : -0.5;
      this.chorusLP.connect(dl); dl.connect(pan).connect(this.comp);
    });
    // --- dotted-eighth feedback delay, loop low-passed so repeats darken
    this.delayIn = c.createGain();
    this.delay = c.createDelay(2); this.delay.delayTime.value = 0.625;
    const dFb = c.createGain(); dFb.gain.value = 0.38;
    const dLP = c.createBiquadFilter(); dLP.type = 'lowpass'; dLP.frequency.value = 2000;
    this.delay.connect(dLP).connect(dFb).connect(this.delay);
    const dOut = c.createGain(); dOut.gain.value = 0.9;
    this.delay.connect(dOut).connect(this.comp);
    this.delayIn.connect(this.delay);
    // --- reverb: generated IRs, pre-delay, band-limited return
    this.verbIn = c.createGain();
    this.verbPre = c.createDelay(0.2); this.verbPre.delayTime.value = 0.04;
    this.verb = c.createConvolver();
    this.irs = { room: makeIR(c, 1.8, 2.8, 0.3, 0.10), hall: makeIR(c, 4.5, 2.6, 0.22, 0.055), cathedral: makeIR(c, 7.0, 2.4, 0.16, 0.042) };
    this.verb.buffer = this.irs.hall;
    const vHP = c.createBiquadFilter(); vHP.type = 'highpass'; vHP.frequency.value = 250;
    const vLP = c.createBiquadFilter(); vLP.type = 'lowpass'; vLP.frequency.value = 7000;
    this.verbGain = c.createGain(); this.verbGain.gain.value = 1;
    this.verbIn.connect(this.verbPre).connect(this.verb); this.verb.connect(vHP).connect(vLP).connect(this.verbGain).connect(this.comp);
    // --- crackle / hiss bed (generated, toggle, default −30 dB)
    this.crackle = c.createBufferSource(); this.crackle.buffer = crackleBuffer(c); this.crackle.loop = true;
    this.crackleGain = c.createGain(); this.crackleGain.gain.value = 0;
    this.crackle.connect(this.crackleGain).connect(this.comp); this.crackle.start();
    // --- texture layer (rain / room / leaves — generated noise, band-shaped, slow gain LFO)
    this.texSrc = c.createBufferSource(); this.texSrc.buffer = noiseBuffer(c, 5); this.texSrc.loop = true;
    this.texBP = c.createBiquadFilter(); this.texBP.type = 'bandpass'; this.texBP.frequency.value = 800; this.texBP.Q.value = 0.45;
    this.texGain = c.createGain(); this.texGain.gain.value = 0;
    const texLFO = c.createOscillator(); texLFO.frequency.value = 0.07;
    const texLFOG = c.createGain(); texLFOG.gain.value = 0.003;
    texLFO.connect(texLFOG).connect(this.texGain.gain); texLFO.start();
    this.texSrc.connect(this.texBP).connect(this.texGain).connect(this.comp); this.texSrc.start();
    this.melt = 0.35;
    this.setMelt(this.melt);
  }
  setBpm(bpm) { this.delay.delayTime.setTargetAtTime((60 / bpm) * 0.75, this.ctx.currentTime, 0.1); }
  setSpace(name) { if (this.irs[name]) this.verb.buffer = this.irs[name]; }
  setCrackle(on, db = -30) { this.crackleGain.gain.setTargetAtTime(on ? Math.pow(10, db / 20) : 0, this.ctx.currentTime, 0.4); }
  setTexture(kind, db = -26) {
    const t = this.ctx.currentTime;
    if (!kind || kind === 'none') { this.texGain.gain.setTargetAtTime(0, t, 0.5); return; }
    const f = { rain: 850, room: 240, leaves: 1600, wind: 420 }[kind] || 800;
    this.texBP.frequency.setTargetAtTime(f, t, 0.3);
    this.texGain.gain.setTargetAtTime(Math.pow(10, db / 20), t, 0.8);
  }
  // The Melt macro: wow depth → ±20c, Age LP → ~5 kHz, reverb up, saturation up.
  setMelt(v) {
    this.melt = v; const t = this.ctx.currentTime;
    this.wowGain.gain.setTargetAtTime(4 + v * 16, t, 0.2);
    this.flGain.gain.setTargetAtTime(2 + v * 3, t, 0.2);
    this.age.frequency.setTargetAtTime(9000 * Math.pow(5000 / 9000, v), t, 0.2);
    this.verbGain.gain.setTargetAtTime(0.75 + v * 0.9, t, 0.2);
    this.sat.curve = tanhCurve(2 + v * 4);
  }
  mixGain(layer) { return MIX_BASE[layer] * (this.mix[layer] / 100); }
  // A mixer tap for one layer feeding one destination (a strip input): the voice
  // connects to the returned node. Level and duck live on separate gains in
  // series, so the slider and the sidechain never fight over one AudioParam.
  tap(layer, dest) {
    const c = this.ctx;
    const lvl = c.createGain(); lvl.gain.value = this.mixGain(layer);
    const dk = c.createGain(); dk.gain.value = 1;
    lvl.connect(dk).connect(dest);
    (this._taps[layer] = this._taps[layer] || []).push({ lvl, dk });
    return lvl;
  }
  // Apply a mixer state ({layer: percent, ..., breathe: percent}). Live engines
  // smooth the moves; offline engines (exports) set values outright. Taps made
  // later read this.mix, so a state applied before scheduling governs every note.
  setMix(mix, smooth = false) {
    Object.assign(this.mix, mix);
    this.breathe = this.mix.breathe / 100;
    const t = this.ctx.currentTime;
    const set = (p, v) => { if (smooth) p.setTargetAtTime(v, t, 0.03); else p.value = v; };
    set(this.master.gain, this.mixGain('master'));
    for (const l in this._taps) this._taps[l].forEach(tp => set(tp.lvl.gain, this.mixGain(l)));
  }
  applyMix(mix) { this.setMix(mix, false); }
  // A mixer tap for one studio track feeding one destination (its instrument
  // strip). Same series design as layer taps: level gain, then duck gain.
  trackTap(id, dest) {
    if (!this._trackTaps[id]) {
      const c = this.ctx;
      const lvl = c.createGain(); lvl.gain.value = this._trackGain[id] ?? 1;
      const dk = c.createGain(); dk.gain.value = 1;
      lvl.connect(dk).connect(dest);
      this._trackTaps[id] = { lvl, dk };
    }
    return this._trackTaps[id].lvl;
  }
  setTrackGain(id, linear, smooth = false) {
    this._trackGain[id] = linear;
    const tp = this._trackTaps[id]; if (!tp) return;
    if (smooth) tp.lvl.gain.setTargetAtTime(linear, this.ctx.currentTime, 0.03); else tp.lvl.gain.value = linear;
  }
  setTrackBed(id, bed) { this._trackBed[id] = !!bed; }
  // Snapshot a whole arrangement's track state (used by offline renders, where
  // taps are created during scheduling and read these values as they appear).
  applyTracks(list) { list.forEach(({ id, gain, bed }) => { this._trackGain[id] = gain; this._trackBed[id] = !!bed; const tp = this._trackTaps[id]; if (tp) tp.lvl.gain.value = gain; }); }
  // The studio-mode Breathe: a foreground track note dips every track flagged
  // as bed. Same musical shape and floor as the layer duck above.
  duckBedTracks(t, amount) {
    const depth = Math.min(1, Math.max(0, amount)) * this.breathe;
    if (depth <= 0.003) return;
    const m = Math.max(0.15, 1 - 0.85 * depth);
    for (const id in this._trackTaps) {
      if (!this._trackBed[id]) continue;
      const dk = this._trackTaps[id].dk.gain;
      dk.setTargetAtTime(m, t, 0.03);
      dk.setTargetAtTime(1, t + 0.12, 0.35);
    }
  }
  // Sidechain "breathing": a foreground note (piano, melody, the artist's own
  // notes) dips the bed buses — pad, strings, sub drone. Musical shape: ~90 ms
  // dip (τ 30 ms), ~1 s recovery (τ 0.35 s after a short hold). The floor keeps
  // the bed audible — at full Breathe it breathes, it never mutes. Scheduled on
  // the context clock, so realtime playback and offline exports duck identically.
  duck(t, amount) {
    const depth = Math.min(1, Math.max(0, amount)) * this.breathe;
    if (depth <= 0.003) return;
    const m = Math.max(0.15, 1 - 0.85 * depth);
    for (const l of BED_LAYERS) (this._taps[l] || []).forEach(tp => {
      tp.dk.gain.setTargetAtTime(m, t, 0.03);
      tp.dk.gain.setTargetAtTime(1, t + 0.12, 0.35);
    });
  }
  // A per-instrument channel strip: gain → (connects to busIn) with chorus/delay/reverb sends.
  strip(sends = {}) {
    const c = this.ctx;
    const input = c.createGain();
    const dry = c.createGain(); dry.gain.value = 1;
    input.connect(dry).connect(this.busIn);
    const mk = (target, amt) => { if (amt > 0) { const g = c.createGain(); g.gain.value = amt; input.connect(g).connect(target); } };
    mk(this.chorusIn, sends.chorus || 0); mk(this.delayIn, sends.delay || 0); mk(this.verbIn, sends.reverb || 0);
    return { input, dry };
  }
  level() { // RMS of master output, for meters / verification
    const a = new Float32Array(this.analyser.fftSize); this.analyser.getFloatTimeDomainData(a);
    let s = 0, pk = 0; for (const v of a) { s += v * v; pk = Math.max(pk, Math.abs(v)); }
    return { rms: Math.sqrt(s / a.length), peak: pk };
  }
}
