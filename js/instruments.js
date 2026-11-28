// instruments.js — 100% synthesis, at the research report's exact parameters.
// No samples of any kind live in this studio (owner's decision). Where synthesis is an
// approximation it is named honestly: "Soft Keys" is a felt-piano *approximation*, not a piano.
import { mtof } from './theory.js';
function adsr(g, t, a, peak, s, dur, r) {
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + a);
  if (dur != null) { g.gain.setTargetAtTime(s * peak, t + a, Math.max(0.05, dur * 0.3)); g.gain.setTargetAtTime(0, t + dur, r / 3); return t + dur + r; }
  g.gain.setTargetAtTime(s * peak, t + a, 0.4); return null;
}
function osc(ctx, type, freq, detuneCents, lfoBus) {
  const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq;
  if (detuneCents) o.detune.value = detuneCents;
  if (lfoBus) lfoBus.connect(o.detune);
  return o;
}
function lp(ctx, out, freq, q = 0.7) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq; f.Q.value = q; f.connect(out); return f; }
const hash = (a, b) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };

export const SYNTHS = {
  'warm-pad': {
    name: 'Warm Pad', sends: { chorus: 0.4, reverb: 0.5, delay: 0.05 },
    play(ctx, out, m, vel, t, dur, eng) {
      const f = mtof(m), g = ctx.createGain(), flt = lp(ctx, g, 1400, 0.7);
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07; const lg = ctx.createGain(); lg.gain.value = 250;
      lfo.connect(lg).connect(flt.frequency); lfo.start(t);
      [-12, 0, 12].forEach(dc => { const o = osc(ctx, 'sawtooth', f, dc, eng?.detuneSum); o.connect(flt); o.start(t); o.stop(t + (dur || 8) + 5); });
      const sub = osc(ctx, 'sine', f / 2, 0, eng?.detuneSum); const sg = ctx.createGain(); sg.gain.value = 0.5;
      sub.connect(sg).connect(flt); sub.start(t); sub.stop(t + (dur || 8) + 5);
      g.connect(out); const end = adsr(g, t, 2.5, vel * 0.16, 0.8, dur, 4); lfo.stop((end || t + 30) + 0.1);
      return { stop: tt => { g.gain.cancelScheduledValues(tt); g.gain.setTargetAtTime(0, tt, 1.2); } };
    }
  },
  'dark-pad': {
    name: 'Dark Pad', sends: { chorus: 0.25, reverb: 0.65, delay: 0 },
    play(ctx, out, m, vel, t, dur, eng) {
      const f = mtof(m), g = ctx.createGain(), flt = lp(ctx, g, 800, 0.6);
      [-18, 18].forEach(dc => { const o = osc(ctx, 'sawtooth', f, dc, eng?.detuneSum); o.connect(flt); o.start(t); o.stop(t + (dur || 8) + 7); });
      const sq = osc(ctx, 'square', f / 2, 0, eng?.detuneSum); const sg = ctx.createGain(); sg.gain.value = 0.35;
      sq.connect(sg).connect(flt); sq.start(t); sq.stop(t + (dur || 8) + 7);
      g.connect(out); adsr(g, t, 4, vel * 0.15, 0.7, dur, 6);
      return { stop: tt => { g.gain.cancelScheduledValues(tt); g.gain.setTargetAtTime(0, tt, 1.8); } };
    }
  },
  'soft-keys': {
    name: 'Soft Keys (felt-piano approximation)', sends: { chorus: 0.1, reverb: 0.45, delay: 0.25 },
    play(ctx, out, m, vel, t, dur, eng) {
      const f = mtof(m), g = ctx.createGain();
      const flt = lp(ctx, g, 1200 + vel * 1800, 0.5); // velocity → cutoff: soft playing is darker
      [0, 3].forEach((dc, i) => { const o = osc(ctx, i ? 'sine' : 'triangle', f, dc, eng?.detuneSum); o.connect(flt); o.start(t); o.stop(t + 4.5); });
      const nb = ctx.createBuffer(1, ctx.sampleRate * 0.05, ctx.sampleRate), nd = nb.getChannelData(0);
      for (let i = 0; i < nd.length; i++) nd[i] = (Math.random() * 2 - 1) * (1 - i / nd.length);
      const ns = ctx.createBufferSource(); ns.buffer = nb;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 400; bp.Q.value = 1.2;
      const ng = ctx.createGain(); ng.gain.value = 0.12 * vel;
      ns.connect(bp).connect(ng).connect(g); ns.start(t);
      g.connect(out);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel * 0.42, t + 0.008);
      g.gain.setTargetAtTime(0, t + 0.01, 0.85);
      return { stop: tt => g.gain.setTargetAtTime(0, tt, 0.3) };
    }
  },
  'dream-pluck': {
    name: 'Dream Pluck', sends: { chorus: 0.1, reverb: 0.4, delay: 0.5 },
    play(ctx, out, m, vel, t, dur, eng) {
      const f = mtof(m), g = ctx.createGain(), flt = lp(ctx, g, 4000, 0.5);
      flt.frequency.setValueAtTime(4000, t); flt.frequency.exponentialRampToValueAtTime(800, t + 1.8);
      const o = osc(ctx, 'sine', f, 0, eng?.detuneSum); o.connect(flt); o.start(t); o.stop(t + 4);
      const o2 = osc(ctx, 'triangle', f * 2, 4, eng?.detuneSum); const g2 = ctx.createGain(); g2.gain.value = 0.126;
      o2.connect(g2).connect(flt); o2.start(t); o2.stop(t + 4);
      g.connect(out);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel * 0.42, t + 0.003);
      g.gain.setTargetAtTime(0, t + 0.01, 0.62);
      return { stop: tt => g.gain.setTargetAtTime(0, tt, 0.25) };
    }
  },
  'sub-drone': {
    name: 'Sub Drone', sends: { chorus: 0, reverb: 0.06, delay: 0 },
    play(ctx, out, m, vel, t, dur, eng) {
      const f = mtof(m), g = ctx.createGain(), flt = lp(ctx, g, 300, 0.5);
      [['sine', 0.72], ['triangle', 0.28]].forEach(([ty, gv]) => { const o = osc(ctx, ty, f, 0, eng?.detuneSum); const og = ctx.createGain(); og.gain.value = gv; o.connect(og).connect(flt); o.start(t); o.stop(t + (dur || 8) + 6); });
      g.connect(out); adsr(g, t, 3, vel * 0.34, 1, dur, 5);
      return { stop: tt => { g.gain.cancelScheduledValues(tt); g.gain.setTargetAtTime(0, tt, 1.5); } };
    }
  },
  // Synth string bed: detuned saw stack, slow swell, per-voice delayed vibrato, dark low-pass.
  // Reads as strings in slow chords under reverb — the blueprint's synth-bed recipe.
  'string-bed': {
    name: 'String Bed (synth ensemble)', sends: { chorus: 0.3, reverb: 0.55, delay: 0.05 },
    play(ctx, out, m, vel, t, dur, eng) {
      const f = mtof(m), g = ctx.createGain(), flt = lp(ctx, g, 1600, 0.5);
      const D = dur || 8;
      [-11, -4, 5, 12].forEach((dc, i) => {
        const o = osc(ctx, 'sawtooth', f, dc, eng?.detuneSum);
        const vib = ctx.createOscillator(); vib.frequency.value = 5.0 + hash(m, i) * 0.6;
        const vg = ctx.createGain(); vg.gain.setValueAtTime(0, t);
        vg.gain.setValueAtTime(0, t + 0.4 + hash(m, i + 7) * 0.5);
        vg.gain.linearRampToValueAtTime(8, t + 1.4 + hash(m, i) * 0.5); // vibrato fades in, like a section settling
        vib.connect(vg).connect(o.detune); vib.start(t); vib.stop(t + D + 5);
        o.connect(flt); o.start(t); o.stop(t + D + 5);
      });
      const swell = ctx.createOscillator(); swell.frequency.value = 0.05 + hash(m, 3) * 0.03;
      const swg = ctx.createGain(); swg.gain.value = 0.02; swell.connect(swg).connect(g.gain); swell.start(t); swell.stop(t + D + 5);
      g.connect(out); adsr(g, t, 2.8, vel * 0.075, 0.85, dur, 3.5);
      return { stop: tt => { g.gain.cancelScheduledValues(tt); g.gain.setTargetAtTime(0, tt, 1.1); } };
    }
  },
  // Synth violin-style lead: saw → low-pass + formant peak, vibrato 5.5 Hz / ±20 cents with a
  // 300 ms delayed, ramped onset, and amplitude modulation at the vibrato rate (JASA finding).
  'violin-lead': {
    name: 'Violin Lead (synth)', sends: { chorus: 0.1, reverb: 0.5, delay: 0.3 },
    play(ctx, out, m, vel, t, dur, eng) {
      const f = mtof(m), g = ctx.createGain(), flt = lp(ctx, g, 2800, 0.6);
      const form = ctx.createBiquadFilter(); form.type = 'peaking'; form.frequency.value = 1150; form.Q.value = 0.9; form.gain.value = 5;
      flt.connect(form).connect(g);
      const o = osc(ctx, 'sawtooth', f, 0, eng?.detuneSum); o.connect(flt);
      const o2 = osc(ctx, 'sawtooth', f, 6, eng?.detuneSum); const og = ctx.createGain(); og.gain.value = 0.4; o2.connect(og).connect(flt);
      const vib = ctx.createOscillator(); vib.frequency.value = 5.5;
      const vg = ctx.createGain(); vg.gain.setValueAtTime(0, t);
      vg.gain.setValueAtTime(0, t + 0.3); vg.gain.linearRampToValueAtTime(20, t + 1.0); // delayed, ramped vibrato
      vib.connect(vg); vg.connect(o.detune); vg.connect(o2.detune);
      const am = ctx.createGain(); am.gain.value = 0; // AM depth on the voice gain, same rate
      vib.connect(am).connect(g.gain);
      am.gain.setValueAtTime(0, t); am.gain.setValueAtTime(0, t + 0.3); am.gain.linearRampToValueAtTime(0.018, t + 1.0);
      const D = dur || 3;
      vib.start(t); vib.stop(t + D + 1.5); o.start(t); o.stop(t + D + 1.5); o2.start(t); o2.stop(t + D + 1.5);
      g.connect(out);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel * 0.14, t + 0.15);
      if (dur) { g.gain.setValueAtTime(vel * 0.14 * 0.92, t + Math.max(0.16, dur - 0.2)); g.gain.linearRampToValueAtTime(0, t + dur + 0.8); }
      return { stop: tt => { g.gain.cancelScheduledValues(tt); g.gain.setTargetAtTime(0, tt, 0.25); try { o.stop(tt + 1); o2.stop(tt + 1); vib.stop(tt + 1); } catch {} } };
    }
  },
};
export const INSTRUMENTS = Object.keys(SYNTHS).map(id => ({ id, name: SYNTHS[id].name }));
export const instDef = id => ({ name: SYNTHS[id].name, sends: SYNTHS[id].sends });
