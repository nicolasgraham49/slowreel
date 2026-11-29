// player.js — dispatches notes to synth voices through per-instrument strips, builds the
// string ensemble from layered synth beds, and runs granular clouds over the owner's own audio.
import { SYNTHS, instDef } from './instruments.js';
import { FG_LAYERS } from './engine.js';
function stripFor(eng, instId) {
  eng._strips = eng._strips || {};
  if (!eng._strips[instId]) eng._strips[instId] = eng.strip(instDef(instId).sends);
  return eng._strips[instId].input;
}
// Mixer routing: every voice reaches its strip through a per-layer tap on the
// engine, so the Mixer card's sliders (and the Breathe sidechain) govern live
// playing and offline exports alike. `kind` reassigns two voices: the
// sequencer's lead line ('lead' → Melody) and piano-roll / recorded notes
// ('roll' → Your Notes), whatever instrument they were drawn with.
const LAYER_OF = { 'warm-pad': 'pad', 'dark-pad': 'pad', 'string-bed': 'strings', 'strings': 'strings',
  'soft-keys': 'piano', 'dream-pluck': 'pluck', 'sub-drone': 'drone', 'violin-lead': 'melody' };
function layerOf(instId, kind) {
  if (kind === 'roll') return 'notes';
  if (kind === 'lead') return 'melody';
  return LAYER_OF[instId] || 'melody';
}
function outFor(eng, instId, layer) {
  eng._outs = eng._outs || {};
  const key = instId + '|' + layer;
  if (!eng._outs[key]) eng._outs[key] = eng.tap(layer, stripFor(eng, instId));
  return eng._outs[key];
}
export function playNote(eng, instId, midi, vel, t, dur, kind) {
  const ctx = eng.ctx;
  const layer = layerOf(instId, kind);
  if (FG_LAYERS.includes(layer)) eng.duck(t, vel); // a foreground voice speaks → the bed breathes
  if (instId === 'strings') { // composite: two smeared string beds + a warm pad underneath
    const sb = outFor(eng, 'string-bed', 'strings'), wp = outFor(eng, 'warm-pad', 'strings');
    const hs = [
      SYNTHS['string-bed'].play(ctx, sb, midi, vel * 0.6, t, dur, eng),
      SYNTHS['string-bed'].play(ctx, sb, midi, vel * 0.5, t + 0.045, dur, eng),
      SYNTHS['warm-pad'].play(ctx, wp, midi, vel * 0.22, t, dur, eng),
    ];
    return { stop: tt => hs.forEach(h => h.stop && h.stop(tt)) };
  }
  return SYNTHS[instId].play(ctx, outFor(eng, instId, layer), midi, vel, t, dur, eng);
}
// --- studio (arrangement) playback -------------------------------------------
// A studio track routes through its OWN engine tap (per-track fader + Breathe
// place), not through the tape's layer taps. Foreground tracks (bed = false)
// trigger the bed-track duck; bed tracks never duck anything.
export function primeTrack(eng, trk) { // create the tap before scheduling, so early ducks land
  return eng.trackTap(trk.id, trk.kind === 'audio' ? clipStrip(eng) : stripFor(eng, trk.inst));
}
export function playTrackNote(eng, trk, midi, vel, t, dur) {
  const out = primeTrack(eng, trk);
  if (!trk.bed && (trk.gain == null || trk.gain > 0)) eng.duckBedTracks(t, vel);
  return SYNTHS[trk.inst].play(eng.ctx, out, midi, vel, t, dur, eng);
}
function clipStrip(eng) {
  eng._clipStrip = eng._clipStrip || eng.strip({ chorus: 0.15, reverb: 0.4, delay: 0.05 }).input;
  return eng._clipStrip;
}
// An audio clip on a timeline track: the owner's own song or recording, played
// through the track tap into the master chain, varispeed rate and all.
export function playClip(eng, trk, buffer, t, rate, offsetSec = 0) {
  const ctx = eng.ctx;
  const src = ctx.createBufferSource(); src.buffer = buffer; src.playbackRate.value = rate;
  src.connect(primeTrack(eng, trk));
  src.start(t, offsetSec % buffer.duration);
  return { stop: tt => { try { src.stop(tt); } catch {} } };
}
// Granular cloud / freeze: 80 ms grains, density ~40/s, ±10 cents jitter (blueprint numbers).
// Works on any buffer the owner owns: his songs, his phone recordings, a frozen chord.
export class Cloud {
  constructor(eng, buffer, { rate = 1, gain = 0.5 } = {}) {
    this.eng = eng; this.buf = buffer; this.rate = rate;
    this.out = eng.ctx.createGain(); this.out.gain.value = 0;
    this.out.connect(eng.strip({ chorus: 0.2, reverb: 0.6, delay: 0.1 }).input);
    this.out.gain.setTargetAtTime(gain, eng.ctx.currentTime, 1.2);
    this.playing = true; this.pos = Math.random() * Math.max(0.1, buffer.duration - 0.2);
    const tick = () => {
      if (!this.playing) return;
      const c = eng.ctx, now = c.currentTime;
      for (let i = 0; i < 4; i++) {
        const s = c.createBufferSource(); s.buffer = buffer;
        s.playbackRate.value = this.rate * Math.pow(2, ((Math.random() - 0.5) * 20) / 1200);
        const g = c.createGain(), at = now + i * 0.025 + 0.02, gl = 0.09;
        g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.16, at + gl / 2); g.gain.linearRampToValueAtTime(0, at + gl);
        const off = Math.min(buffer.duration - 0.12, Math.max(0, this.pos + (Math.random() - 0.5) * 0.35));
        s.connect(g).connect(this.out); s.start(at, off, gl + 0.05);
      }
      this.pos += 0.028 * this.rate; if (this.pos > buffer.duration - 0.3) this.pos = 0.05;
      this.timer = setTimeout(tick, 100);
    };
    tick();
  }
  stop() { this.playing = false; clearTimeout(this.timer); this.out.gain.setTargetAtTime(0, this.eng.ctx.currentTime, 0.5); }
}
