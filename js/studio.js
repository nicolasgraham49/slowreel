// studio.js — the arrangement model: a BandLab-style project of tracks on a
// timeline. Nothing here composes for the artist: a project is only what he
// placed, recorded or deliberately asked the idea starter to sketch. The tape
// engine (instruments, Melt rack, mixer, Breathe) is reused as the sound layer.
import { passEvents } from './sequencer.js';
import { playTrackNote, playClip, primeTrack } from './player.js';

export const STEPS_PER_BAR = 16; // 16th-note grid, like the piano roll
export const totalSteps = p => p.bars * STEPS_PER_BAR;
export const totalBeats = p => p.bars * 4;
export const stepSeconds = p => (60 / p.bpm) / 4;

let _uid = 0;
export function trackId() { return 't' + (++_uid).toString(36) + Date.now().toString(36).slice(-3); }
export function newTrack(kind = 'inst', inst = 'soft-keys', name = '') {
  return { id: trackId(), kind, inst, name, notes: [], vol: 100, mute: false, solo: false,
    arm: false, bed: false, clip: null };
}
export function defaultProject() {
  const a = newTrack('inst', 'soft-keys', 'Soft keys');
  const b = newTrack('inst', 'string-bed', 'String bed');
  return { key: 'C', mode: 'major', bpm: 72, bars: 8, progression: 'firstlight', space: 'hall', melt: 0.35,
    loop: { on: false, startBar: 0, endBar: 4 }, tracks: [a, b] };
}
// Mute/solo are gain decisions, not event filtering — a soloed-out track still
// exists on the timeline, it just speaks at zero gain (and never ducks a bed).
export function effectiveGain(project, track) {
  const anySolo = project.tracks.some(t => t.solo);
  if (track.mute || (anySolo && !track.solo)) return 0;
  return track.vol / 100;
}
const trkOf = (project, t) => ({ id: t.id, kind: t.kind, inst: t.inst, bed: !!t.bed, gain: effectiveGain(project, t) });
export function noteEvents(project) {
  const out = [];
  project.tracks.forEach(t => {
    if (t.kind !== 'inst') return;
    const trk = trkOf(project, t);
    t.notes.forEach(n => out.push({ step: n.step, beat: n.step / 4, midi: n.midi, durBeats: n.len / 4, trk }));
  });
  return out.sort((a, b) => a.step - b.step);
}
export function clipEvents(project) {
  const out = [];
  project.tracks.forEach(t => {
    if (t.kind === 'audio' && t.clip) out.push({ step: t.clip.startBar * STEPS_PER_BAR, beat: t.clip.startBar * 4, src: t.clip.src, rate: t.clip.rate, trk: trkOf(project, t) });
  });
  return out;
}
// How long the arrangement sounds, in seconds (clips may ring past the last bar).
export function arrangementSeconds(project, buffers = new Map()) {
  let secs = totalBeats(project) * (60 / project.bpm);
  clipEvents(project).forEach(c => {
    const buf = buffers.get(c.src);
    if (buf) secs = Math.max(secs, c.beat * (60 / project.bpm) + buf.duration / c.rate);
  });
  return secs;
}
// Offline scheduling of the whole arrangement into an engine (exports).
export function scheduleArrangement(eng, project, buffers = new Map()) {
  const spb = 60 / project.bpm;
  project.tracks.forEach(t => primeTrack(eng, trkOf(project, t)));
  noteEvents(project).forEach(e => {
    try { playTrackNote(eng, e.trk, e.midi, 0.72, 0.05 + e.beat * spb, e.durBeats * spb); } catch {}
  });
  clipEvents(project).forEach(c => {
    const buf = buffers.get(c.src);
    if (buf) try { playClip(eng, c.trk, buf, 0.05 + c.beat * spb, c.rate, 0); } catch {}
  });
  return arrangementSeconds(project, buffers);
}
// Realtime driver for the arrangement: pumps in 16th steps (the tape Driver
// pumps in whole beats, which would drop off-beat notes), loops the brace when
// asked, and plays ONLY the artist's arrangement — empty tracks, silence.
export class StudioDriver {
  constructor(eng, project, { getBuffer = () => null, onStep = null } = {}) {
    this.eng = eng; this.project = project; this.getBuffer = getBuffer; this.onStep = onStep;
    this.handles = []; this.playing = false;
  }
  start() {
    const p = this.project, c = this.eng.ctx;
    this.spb = 60 / p.bpm; this.stepDur = this.spb / 4;
    this.startStep = p.loop.on ? p.loop.startBar * STEPS_PER_BAR : 0;
    this.endStep = p.loop.on ? Math.min(totalSteps(p), p.loop.endBar * STEPS_PER_BAR) : totalSteps(p);
    if (this.endStep <= this.startStep) this.endStep = Math.min(totalSteps(p), this.startStep + STEPS_PER_BAR);
    this.events = new Map();
    noteEvents(p).forEach(e => { if (!this.events.has(e.step)) this.events.set(e.step, []); this.events.get(e.step).push(e); });
    this.clips = clipEvents(p).map(cl => {
      const buf = this.getBuffer(cl.src);
      if (!buf) return null;
      return { ...cl, buf, durSteps: (buf.duration / cl.rate) / this.stepDur };
    }).filter(Boolean);
    p.tracks.forEach(t => primeTrack(this.eng, trkOf(p, t)));
    this.clipStarted = new Set();
    this.playing = true;
    this.startTime = c.currentTime + 0.08;
    this.nextStep = this.startStep;
    this.timer = setInterval(() => this.pump(), 42);
    this.pump();
  }
  nowStep() {
    if (!this.playing || this.startTime == null) return -1;
    // Clamped at the start step: the 80 ms lead-in and a loop wrap (which
    // shifts the clock anchor forward) would otherwise read slightly negative.
    return Math.max(this.startStep, this.startStep + (this.eng.ctx.currentTime - this.startTime) / this.stepDur);
  }
  pump() {
    if (!this.playing) return;
    const c = this.eng.ctx, ahead = c.currentTime + 0.18;
    while (true) {
      const t = this.startTime + (this.nextStep - this.startStep) * this.stepDur;
      if (t > ahead) break;
      const s = this.nextStep;
      (this.events.get(s) || []).forEach(e => {
        try { this.handles.push(playTrackNote(this.eng, e.trk, e.midi, 0.72, Math.max(t, c.currentTime + 0.01), e.durBeats * this.spb)); } catch {}
      });
      this.clips.forEach((cl, i) => {
        if (s >= cl.step && s < cl.step + cl.durSteps && !this.clipStarted.has(i)) {
          this.clipStarted.add(i);
          const off = (s - cl.step) * this.stepDur * cl.rate;
          try { this.handles.push(playClip(this.eng, cl.trk, cl.buf, Math.max(t, c.currentTime + 0.01), cl.rate, off)); } catch {}
        }
      });
      if (this.onStep) this.onStep(s);
      this.nextStep++;
      if (this.nextStep >= this.endStep) {
        if (this.project.loop.on) { // wrap: shift the clock, clips may start again
          this.startTime += (this.endStep - this.startStep) * this.stepDur;
          this.nextStep = this.startStep; this.clipStarted.clear();
        } else { this.stopAt(t + 1.5); break; }
      }
    }
  }
  stopAt(t) { setTimeout(() => this.stop(), Math.max(0, (t - this.eng.ctx.currentTime) * 1000)); }
  stop() {
    if (!this.playing) return;
    this.playing = false; clearInterval(this.timer);
    const t = this.eng.ctx.currentTime;
    this.handles.forEach(h => { try { h.stop(t); } catch {} }); this.handles = [];
    if (this.onStep) this.onStep(-1);
  }
}
// Idea starter: sketch one track from the progression library (the old
// sequencer's chord material), as ordinary editable notes. He can move, thin
// or delete every note afterwards — it is a pencil sketch, not a composer.
export function ideaStarterNotes(project, track) {
  const cfg = { key: project.key, mode: project.mode, bpm: project.bpm, progression: project.progression,
    chordBars: Math.max(1, Math.round(project.bars / 4)), seed: 7,
    pad: 'warm-pad', lead: 'violin-lead', strings: true, piano: true, pluck: true, drone: true,
    texture: 'none', space: project.space, melt: project.melt, crackle: false };
  const want = {
    'warm-pad': e => e.inst === 'warm-pad', 'dark-pad': e => e.inst === 'warm-pad',
    'string-bed': e => e.inst === 'strings', 'soft-keys': e => e.inst === 'soft-keys',
    'dream-pluck': e => e.inst === 'dream-pluck', 'sub-drone': e => e.inst === 'sub-drone',
    'violin-lead': e => !!e.lead,
  }[track.inst] || (() => false);
  const total = totalSteps(project), byKey = new Map();
  passEvents(cfg, 0, []).filter(want).forEach(e => {
    const step = Math.round(e.beat * 4);
    if (step < 0 || step >= total) return;
    const len = Math.max(1, Math.min(Math.round(e.dur * 4), total - step));
    const k = step + '|' + e.midi, prev = byKey.get(k);
    if (!prev || len > prev.len) byKey.set(k, { step, midi: e.midi, len });
  });
  return [...byKey.values()].sort((a, b) => a.step - b.step || a.midi - b.midi);
}
// Persistence: a project is pure data (notes, clip placements, settings) — the
// audio itself stays in files/imports and is re-linked by src on load.
export function serializeProject(p) { return JSON.parse(JSON.stringify(p)); }
export function deserializeProject(o) {
  if (!o || typeof o !== 'object' || !Array.isArray(o.tracks)) return null;
  const p = { ...defaultProject(), ...o };
  p.bars = Math.min(32, Math.max(4, p.bars | 0 || 8));
  p.bpm = Math.min(100, Math.max(50, +p.bpm || 72));
  p.loop = { on: false, startBar: 0, endBar: 4, ...(o.loop || {}) };
  p.tracks = o.tracks.map(t => ({
    ...newTrack(t.kind === 'audio' ? 'audio' : 'inst', t.inst || 'soft-keys', t.name || ''),
    ...t, notes: Array.isArray(t.notes) ? t.notes.filter(n => n && isFinite(n.step) && isFinite(n.midi)) : [],
    clip: t.clip && t.clip.src ? { src: String(t.clip.src), name: String(t.clip.name || ''), startBar: Math.max(0, t.clip.startBar | 0), rate: [1, 0.92, 0.84, 0.5].includes(+t.clip.rate) ? +t.clip.rate : 1 } : null,
  }));
  return p;
}
