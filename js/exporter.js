// exporter.js — renders the tape through the same engine + sequencer, offline,
// then loudness-normalizes for streaming (−14 to −16 LUFS genre target; we aim −15).
import { Engine } from './engine.js';
import { scheduleOffline, chordEvents, loopBeats } from './sequencer.js';
import { playNote } from './player.js';
import { normalizeLUFS, slowedReverb, peakOf } from './melt.js';
import { scheduleArrangement, arrangementSeconds, effectiveGain } from './studio.js';
export const SR = 48000;
export async function renderTape(cfg, passes = 1, rollNotes = [], mix = null) {
  const secs = loopBeats(cfg) * (60 / cfg.bpm) * passes + 8; // + reverb tail
  const off = new OfflineAudioContext(2, Math.ceil(secs * SR), SR);
  const eng = new Engine(off);
  eng.setBpm(cfg.bpm); eng.setSpace(cfg.space); eng.setMelt(cfg.melt);
  eng.setCrackle(cfg.crackle, -28); eng.setTexture(cfg.texture, -26);
  if (mix) eng.applyMix(mix); // the artist's mixer + Breathe ride into every export
  scheduleOffline(eng, cfg, passes, rollNotes);
  return off.startRendering();
}
export async function renderSlowedTape(cfg, rate, passes = 1, rollNotes = [], mix = null) {
  const base = await renderTape(cfg, passes, rollNotes, mix);
  const anyCtx = new OfflineAudioContext(2, SR, SR);
  const eng = new Engine(anyCtx); // only for its generated IRs
  const slowed = await slowedReverb(anyCtx, base, rate, eng.irs.cathedral);
  const norm = await normalizeLUFS(anyCtx, slowed, -15);
  return norm.buffer;
}
// One chord, pads + strings + drone only, 8 s — the raw material for a granular Freeze.
export async function freezeChordBuffer(cfg, chordIdx = 0, mix = null) {
  const off = new OfflineAudioContext(2, 8 * SR, SR);
  const eng = new Engine(off);
  eng.setBpm(cfg.bpm); eng.setSpace(cfg.space); eng.setMelt(cfg.melt);
  if (mix) eng.applyMix(mix);
  const spb = 60 / cfg.bpm;
  chordEvents({ ...cfg, lead: null, piano: false, pluck: false }, chordIdx, 0)
    .forEach(e => playNote(eng, e.inst, e.midi, e.vel, 0.05 + e.beat * spb, Math.min(e.dur * spb, 7)));
  const buf = await off.startRendering();
  const pk = peakOf(buf); // keep the frozen cloud out of clipping
  if (pk > 0.7) for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] *= 0.7 / pk; }
  return buf;
}
// The studio arrangement, whole song once (loop brace ignored), rendered
// through the same engine: per-track faders and bed flags applied first, the
// artist's global mixer + Breathe on top. buffers: Map src -> AudioBuffer for
// the audio-clip tracks. The caller loudness-normalizes, like the tape path.
export async function renderArrangement(project, buffers = new Map(), mix = null) {
  const secs = arrangementSeconds(project, buffers) + 8; // + reverb tail
  const off = new OfflineAudioContext(2, Math.ceil(secs * SR), SR);
  const eng = new Engine(off);
  eng.setBpm(project.bpm); eng.setSpace(project.space); eng.setMelt(project.melt);
  if (mix) eng.applyMix(mix);
  eng.applyTracks(project.tracks.map(t => ({ id: t.id, gain: effectiveGain(project, t), bed: !!t.bed })));
  scheduleArrangement(eng, project, buffers);
  return off.startRendering();
}
export function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
