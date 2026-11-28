// theory.js — modes, chord qualities, progressions and voicing, per the research blueprint.
// Genre rules: no dominants, no resolution; maj7/m9/m7 colour; 7th/9th on top; pedal root in the bass.
export const MODES = {
  dorian:  { name: 'Dorian (Øneheart / Antent feel)', steps: [0, 2, 3, 5, 7, 9, 10] },
  aeolian: { name: 'Minor (Aeolian)',                 steps: [0, 2, 3, 5, 7, 8, 10] },
  major:   { name: 'Major',                           steps: [0, 2, 4, 5, 7, 9, 11] },
  lydian:  { name: 'Lydian (floating)',               steps: [0, 2, 4, 6, 7, 9, 11] },
};
export const QUALITIES = {
  maj7: [0, 4, 7, 11], maj9: [0, 4, 7, 11, 14], m7: [0, 3, 7, 10], m9: [0, 3, 7, 10, 14],
  add9: [0, 4, 7, 14], madd9: [0, 3, 7, 14], sus2: [0, 2, 7], m11: [0, 3, 7, 10, 14, 17],
};
// Progressions as [semitone offset from tonic, quality]. Pedal-aware: the bass holds the tonic/root of each chord.
export const PROGRESSIONS = [
  { id: 'snowfall', name: 'Snowfall loop — Imaj7 · iim9 · vim9 · IVmaj7', mode: 'major',
    chords: [[0, 'maj7'], [2, 'm9'], [9, 'm9'], [5, 'maj7']] },
  { id: 'darkdrift', name: 'Dark drift — im9 · ♭VImaj7 · ♭VIIadd9 (Dorian)', mode: 'dorian',
    chords: [[0, 'm9'], [8, 'maj7'], [10, 'add9'], [0, 'm9']] },
  { id: 'hope', name: 'Hope — im9 · ivm7 (Dorian, Antent-like)', mode: 'dorian',
    chords: [[0, 'm9'], [5, 'm7'], [0, 'm9'], [10, 'maj7']] },
  { id: 'firstlight', name: 'First Light — Imaj7 · IVmaj7 (neoclassical dawn)', mode: 'major',
    chords: [[0, 'maj7'], [5, 'maj7'], [9, 'm9'], [5, 'maj7']] },
  { id: 'lydianfloat', name: 'Lydian float — Imaj7 · IImaj9', mode: 'lydian',
    chords: [[0, 'maj7'], [2, 'maj9'], [0, 'maj7'], [7, 'maj7']] },
  { id: 'warmloop', name: 'Warm loop — Imaj9 · IVmaj7 · vim7 · IVmaj7', mode: 'major',
    chords: [[0, 'maj9'], [5, 'maj7'], [9, 'm7'], [5, 'maj7']] },
  { id: 'nightpedaL', name: 'Night pedal — imadd9 held over a tonic pedal', mode: 'aeolian',
    chords: [[0, 'madd9'], [8, 'maj7'], [0, 'madd9'], [10, 'sus2']] },
];
export const KEYS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const PC = { C: 0, Db: 1, D: 2, Eb: 3, E: 4, F: 5, Gb: 6, G: 7, Ab: 8, A: 9, Bb: 10, B: 11 };
export const keyPc = k => PC[k] ?? 0;
export const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
// Voice a chord the genre way: root+fifth low (no 3rd in the lowest voice), colour tones spread
// over the two octaves above ~D3, 7th/9th on top. bassMidi = the pedal/root note (octave 2).
export function voiceChord(rootMidi, quality) {
  const iv = QUALITIES[quality] || QUALITIES.maj7;
  const bass = rootMidi;
  const low = [rootMidi + 12, rootMidi + 19]; // root + fifth, octave 3
  const upper = iv.filter(i => i !== 0 && i !== 7).map(i => rootMidi + 12 + i);
  // push the highest colour tone (7th/9th) up an octave so it crowns the voicing
  if (upper.length) upper[upper.length - 1] += 12;
  return { bass, notes: [...new Set([...low, ...upper])].sort((a, b) => a - b) };
}
export function scaleMidis(tonicPc, modeId, lo, hi) {
  const steps = (MODES[modeId] || MODES.dorian).steps;
  const out = [];
  for (let m = lo; m <= hi; m++) if (steps.includes(((m - tonicPc) % 12 + 12) % 12)) out.push(m);
  return out;
}
export function chordTones(rootMidi, quality) { return (QUALITIES[quality] || []).map(i => rootMidi + i); }
// Deterministic RNG so realtime play and offline export render the same river.
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
