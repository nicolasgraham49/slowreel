// sequencer.js — deterministic event generation for a tape/world, a realtime lookahead
// driver, and an offline scheduler (exports render the very same events).
import { PROGRESSIONS, voiceChord, chordTones, scaleMidis, keyPc, rng } from './theory.js';
import { playNote } from './player.js';
export function progById(id) { return PROGRESSIONS.find(p => p.id === id) || PROGRESSIONS[0]; }
export function chordBeatsOf(cfg) { return cfg.chordBars * 4; }
export function loopBeats(cfg) { return progById(cfg.progression).chords.length * chordBeatsOf(cfg); }
// Events for one chord. cfg: {key, mode, bpm, progression, chordBars, pad, lead, strings, piano, pluck, drone, seed}
export function chordEvents(cfg, chordIdx, pass = 0) {
  const prog = progById(cfg.progression);
  const [off, q] = prog.chords[chordIdx % prog.chords.length];
  const tonic = 36 + keyPc(cfg.key); // octave-2 root area
  const root = tonic + off;
  const cb = chordBeatsOf(cfg);
  const R = rng(cfg.seed * 100003 + chordIdx * 977 + pass * 131071);
  const ev = [];
  const vc = voiceChord(root, q);
  if (cfg.pad) vc.notes.forEach(m => ev.push({ beat: 0, inst: cfg.pad, midi: m, vel: 0.75, dur: cb + 2 }));
  if (cfg.strings) vc.notes.forEach(m => ev.push({ beat: 0, inst: 'strings', midi: m, vel: 0.7, dur: cb + 1 }));
  if (cfg.drone) ev.push({ beat: 0, inst: 'sub-drone', midi: vc.bass, vel: 0.8, dur: cb + 2 });
  if (cfg.piano) {
    ev.push({ beat: 0, inst: 'soft-keys', midi: vc.bass + 12, vel: 0.5, dur: 3 });
    vc.notes.forEach((m, i) => ev.push({ beat: 0.06 * i, inst: 'soft-keys', midi: m, vel: 0.42 + R() * 0.15, dur: 3.2 }));
    if (R() < 0.65) { const top = vc.notes[vc.notes.length - 1]; ev.push({ beat: cb / 2, inst: 'soft-keys', midi: top, vel: 0.4, dur: 3 }); }
  }
  if (cfg.pluck) {
    const tones = chordTones(root + 24, q);
    for (let b = 0; b < cb; b++) {
      if (R() < 0.22) continue;
      let m = tones[Math.floor(R() * tones.length)];
      if (R() < 0.2) m += 12;
      ev.push({ beat: b, inst: 'dream-pluck', midi: m, vel: 0.3 + R() * 0.25, dur: 2.5 });
    }
  }
  if (cfg.lead && cfg.lead !== 'soft-keys') {
    // sparse melody: 1–3 long notes per chord, chord tones first, stepwise when wandering
    const scale = scaleMidis(keyPc(cfg.key), cfg.mode, root + 24, root + 43);
    const tones = chordTones(root + 24, q).map(m => m + 12);
    let n = 1 + Math.floor(R() * 3), at = R() * 2;
    let prev = tones[Math.floor(R() * tones.length)];
    for (let i = 0; i < n && at < cb - 1; i++) {
      const useTone = R() < 0.72;
      let m = useTone ? tones[Math.floor(R() * tones.length)]
        : scale.reduce((a, b) => Math.abs(b - prev) < Math.abs(a - prev) ? b : a, scale[0]);
      prev = m;
      const dur = 2 + R() * 4;
      ev.push({ beat: at, inst: cfg.lead, midi: m, vel: 0.5 + R() * 0.28, dur, lead: true });
      at += dur + 0.5 + R() * 3;
    }
  }
  return ev.map(e => ({ ...e, beat: e.beat + chordIdx * cb }));
}
export function passEvents(cfg, pass = 0, rollNotes = []) {
  const prog = progById(cfg.progression);
  let ev = [];
  for (let i = 0; i < prog.chords.length; i++) ev = ev.concat(chordEvents(cfg, i, pass));
  rollNotes.forEach(n => ev.push({ beat: n.step / 4, inst: n.inst, midi: n.midi, vel: 0.72, dur: n.len / 4, roll: true }));
  return ev.sort((a, b) => a.beat - b.beat);
}
// Realtime driver with lookahead; loops the progression (river = endless passes, new seeds each pass).
export class Driver {
  constructor(eng, cfg, { rollNotes = [], endless = false, onBeat = null } = {}) {
    this.eng = eng; this.cfg = cfg; this.rollNotes = rollNotes;
    this.endless = endless; this.onBeat = onBeat; this.handles = []; this.playing = false;
  }
  start() {
    const c = this.eng.ctx; this.playing = true;
    this.startTime = c.currentTime + 0.08; this.nextBeat = 0; this.pass = 0;
    this.events = passEvents(this.cfg, 0, this.rollNotes);
    this.timer = setInterval(() => this.pump(), 42);
    this.pump();
  }
  // Fractional beat position interpolated from the audio clock (the pump only advances
  // in whole beats). Live capture uses this to timestamp played notes against the pass.
  nowBeat() {
    if (!this.playing || this.startTime == null) return -1;
    return (this.eng.ctx.currentTime - this.startTime) / (60 / this.cfg.bpm);
  }
  pump() {
    if (!this.playing) return;
    const c = this.eng.ctx, spb = 60 / this.cfg.bpm, ahead = c.currentTime + 0.18;
    const total = loopBeats(this.cfg);
    while (true) {
      const beatAbs = this.pass * total + this.nextBeat;
      const t = this.startTime + beatAbs * spb;
      if (t > ahead) break;
      const evs = this.events.filter(e => Math.abs(e.beat - this.nextBeat) < 0.001);
      evs.forEach(e => {
        try { this.handles.push(playNote(this.eng, e.inst, e.midi, e.vel, Math.max(t, c.currentTime + 0.01), e.dur * spb, e.roll ? 'roll' : e.lead ? 'lead' : undefined)); } catch {}
      });
      if (this.onBeat) this.onBeat(this.nextBeat, this.pass);
      this.nextBeat++;
      if (this.nextBeat >= total) {
        if (!this.endless) { this.stopAt(t + 1); break; }
        this.nextBeat = 0; this.pass++; this.events = passEvents(this.cfg, this.pass, this.rollNotes);
      }
    }
  }
  stopAt(t) { setTimeout(() => this.stop(), Math.max(0, (t - this.eng.ctx.currentTime) * 1000)); }
  stop() {
    this.playing = false; clearInterval(this.timer);
    const t = this.eng.ctx.currentTime;
    this.handles.forEach(h => { try { h.stop(t); } catch {} }); this.handles = [];
  }
}
// Offline: schedule a fixed number of passes into an OfflineAudioContext engine.
export function scheduleOffline(eng, cfg, passes, rollNotes = []) {
  const spb = 60 / cfg.bpm;
  for (let p = 0; p < passes; p++) {
    const evs = passEvents(cfg, p, rollNotes);
    for (const e of evs) playNote(eng, e.inst, e.midi, e.vel, 0.05 + (p * loopBeats(cfg) + e.beat) * spb, e.dur * spb, e.roll ? 'roll' : e.lead ? 'lead' : undefined);
  }
  return passes * loopBeats(cfg) * spb;
}
