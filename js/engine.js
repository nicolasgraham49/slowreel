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
export class Engine {
  constructor(ctx) {
    this.ctx = ctx;
    const c = ctx;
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
    this.master = c.createGain(); this.master.gain.value = 0.75;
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
