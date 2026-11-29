// roll.js — a small scale-locked piano roll. Rows are only notes in the current key/mode
// (the genre is diatonic; there are no wrong notes to hit). Click adds a note, click again
// removes it, Shift-click adds a long note. Notes play through the chosen instrument.
import { scaleMidis, keyPc } from './theory.js';
export class Roll {
  constructor(canvas, model, getCfg, getInst) {
    this.cv = canvas; this.ctx = canvas.getContext('2d');
    this.model = model; this.getCfg = getCfg; this.getInst = getInst;
    this.stepW = 13; this.rowH = 15; this.playStep = -1;
    canvas.addEventListener('pointerdown', e => this.onTap(e));
    this.resize();
  }
  geometry() {
    const cfg = this.getCfg();
    const rows = scaleMidis(keyPc(cfg.key), cfg.mode, 45, 84).reverse();
    const totalBeats = cfg.chordBars * 4 * 4; // 4 chords × chordBars bars × 4 beats (upper bound grid)
    return { rows, steps: totalBeats * 4 };
  }
  resize() {
    const { rows, steps } = this.geometry();
    this.cv.width = steps * this.stepW; this.cv.height = rows.length * this.rowH;
    this.draw();
  }
  draw() {
    const { rows, steps } = this.geometry(); const c = this.ctx;
    c.fillStyle = '#11151B'; c.fillRect(0, 0, this.cv.width, this.cv.height);
    rows.forEach((m, r) => {
      if (m % 12 === keyPc(this.getCfg().key)) { c.fillStyle = 'rgba(245,165,36,0.06)'; c.fillRect(0, r * this.rowH, this.cv.width, this.rowH); }
      c.strokeStyle = 'rgba(196,214,236,0.05)'; c.beginPath(); c.moveTo(0, r * this.rowH); c.lineTo(this.cv.width, r * this.rowH); c.stroke();
    });
    for (let s = 0; s < steps; s += 4) { c.strokeStyle = s % 16 === 0 ? 'rgba(196,214,236,0.15)' : 'rgba(196,214,236,0.05)'; c.beginPath(); c.moveTo(s * this.stepW, 0); c.lineTo(s * this.stepW, this.cv.height); c.stroke(); }
    this.model.notes.forEach(n => {
      const r = rows.indexOf(n.midi); if (r < 0) return;
      c.fillStyle = n.inst === 'violin-lead' ? '#c96f4a' : n.inst === 'dream-pluck' ? '#b98a2f' : '#7a9a52';
      c.beginPath(); c.roundRect(n.step * this.stepW + 1, r * this.rowH + 2, n.len * this.stepW - 2, this.rowH - 4, 4); c.fill();
    });
    if (this.playStep >= 0) { c.fillStyle = 'rgba(240,98,42,0.4)'; c.fillRect(this.playStep * this.stepW, 0, 2, this.cv.height); }
  }
  onTap(e) {
    const rect = this.cv.getBoundingClientRect();
    const step = Math.floor((e.clientX - rect.left) / this.stepW);
    const { rows } = this.geometry();
    const row = Math.floor((e.clientY - rect.top) / this.rowH);
    if (row < 0 || row >= rows.length || step < 0) return;
    const midi = rows[row];
    const ix = this.model.notes.findIndex(n => n.step === step && n.midi === midi);
    if (ix >= 0) this.model.notes.splice(ix, 1);
    else this.model.notes.push({ step, midi, len: e.shiftKey ? 8 : 4, inst: this.getInst() });
    this.draw();
  }
  setPlayStep(s) { this.playStep = s; this.draw(); }
}
