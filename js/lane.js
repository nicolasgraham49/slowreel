// lane.js — one track's timeline lane: a scale-locked note grid for instrument
// tracks (click to place/remove, drag horizontally to move), or a clip lane
// for audio tracks (click to place the clip, drag it by bars). Rows are only
// notes in the project key/mode — the genre is diatonic, there are no wrong
// notes to hit. A ruler strip on top carries the bar numbers.
import { scaleMidis, keyPc } from './theory.js';
import { STEPS_PER_BAR, totalSteps } from './studio.js';

export const INST_COLORS = { 'violin-lead': '#c96f4a', 'dream-pluck': '#b98a2f', 'soft-keys': '#7a9a52',
  'warm-pad': '#c9962e', 'dark-pad': '#8a6d4f', 'string-bed': '#a86a9e', 'sub-drone': '#5c7a8a' };

export class Lane {
  // env: { getProject(), onChange(), clipSteps(track)->steps|null, clipMissing(track)->bool }
  constructor(canvas, track, env) {
    this.cv = canvas; this.ctx = canvas.getContext('2d');
    this.track = track; this.env = env;
    this.stepW = 12; this.rowH = 13; this.rulerH = 14;
    this.playStep = -1; this.drag = null;
    canvas.addEventListener('pointerdown', e => this.onDown(e));
    canvas.addEventListener('pointermove', e => this.onMove(e));
    canvas.addEventListener('pointerup', e => this.onUp(e));
    canvas.addEventListener('pointercancel', () => { this.drag = null; this.draw(); });
    this.resize();
  }
  rows() { const p = this.env.getProject(); return scaleMidis(keyPc(p.key), p.mode, 48, 84).reverse(); }
  geometry() { const p = this.env.getProject(); return { rows: this.rows(), steps: totalSteps(p) }; }
  resize() {
    const { rows, steps } = this.geometry();
    this.cv.width = steps * this.stepW; this.cv.height = this.rulerH + rows.length * this.rowH;
    this.draw();
  }
  draw() {
    const p = this.env.getProject(), { rows, steps } = this.geometry(), c = this.ctx, t = this.track;
    const W = this.cv.width, H = this.cv.height, top = this.rulerH;
    c.fillStyle = '#11151B'; c.fillRect(0, 0, W, H);
    // ruler: bar numbers + bar lines
    c.fillStyle = 'rgba(245,165,36,0.07)'; c.fillRect(0, 0, W, top);
    c.fillStyle = '#9A9387'; c.font = '9px "IBM Plex Mono", monospace'; c.textAlign = 'left';
    for (let b = 0; b < p.bars; b++) c.fillText(String(b + 1), b * STEPS_PER_BAR * this.stepW + 3, top - 4);
    // loop brace shading (outside the loop is dimmed)
    if (p.loop && p.loop.on) {
      c.fillStyle = 'rgba(0,0,0,0.38)';
      c.fillRect(0, top, p.loop.startBar * STEPS_PER_BAR * this.stepW, H - top);
      c.fillRect(p.loop.endBar * STEPS_PER_BAR * this.stepW, top, W - p.loop.endBar * STEPS_PER_BAR * this.stepW, H - top);
      c.strokeStyle = 'rgba(240,98,42,0.7)'; c.lineWidth = 1.5;
      [p.loop.startBar, p.loop.endBar].forEach(b => { const x = b * STEPS_PER_BAR * this.stepW; c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); });
      c.lineWidth = 1;
    }
    // rows
    rows.forEach((m, r) => {
      if (m % 12 === keyPc(p.key)) { c.fillStyle = 'rgba(245,165,36,0.06)'; c.fillRect(0, top + r * this.rowH, W, this.rowH); }
      c.strokeStyle = 'rgba(196,214,236,0.05)'; c.beginPath(); c.moveTo(0, top + r * this.rowH); c.lineTo(W, top + r * this.rowH); c.stroke();
    });
    for (let s = 0; s < steps; s += 4) {
      c.strokeStyle = s % 16 === 0 ? 'rgba(196,214,236,0.16)' : 'rgba(196,214,236,0.05)';
      c.beginPath(); c.moveTo(s * this.stepW, top); c.lineTo(s * this.stepW, H); c.stroke();
    }
    if (t.kind === 'audio') this.drawClip(c, rows, top, H);
    else {
      const col = INST_COLORS[t.inst] || '#7a9a52';
      t.notes.forEach(n => {
        const r = rows.indexOf(n.midi); if (r < 0) return;
        let step = n.step;
        if (this.drag && this.drag.note === n) step = this.drag.previewStep;
        c.fillStyle = col; c.globalAlpha = t.mute ? 0.35 : 0.92;
        c.beginPath(); c.roundRect(step * this.stepW + 1, top + r * this.rowH + 2, Math.max(6, n.len * this.stepW - 2), this.rowH - 4, 4); c.fill();
        c.globalAlpha = 1;
      });
    }
    if (this.playStep >= 0) {
      c.save(); c.shadowColor = 'rgba(240,98,42,0.8)'; c.shadowBlur = 6;
      c.fillStyle = 'rgba(240,98,42,0.9)'; c.fillRect(this.playStep * this.stepW - 1, 0, 2.5, H); c.restore();
    }
  }
  drawClip(c, rows, top, H) {
    const t = this.track; if (!t.clip) {
      c.fillStyle = 'rgba(239,231,217,0.42)'; c.font = '12px Archivo, sans-serif';
      c.fillText('Click a bar to place the clip chosen above — your song or recording, in sync with the timeline.', 10, top + 26);
      return;
    }
    const cs = this.env.clipSteps(t);
    const startBar = (this.drag && this.drag.clip) ? this.drag.previewBar : t.clip.startBar;
    const x = startBar * STEPS_PER_BAR * this.stepW;
    const w = Math.max(this.stepW * 4, (cs == null ? STEPS_PER_BAR * 4 : cs) * this.stepW);
    const y = top + 6, h = H - top - 12;
    const grad = c.createLinearGradient(x, y, x, y + h);
    const missing = this.env.clipMissing && this.env.clipMissing(t);
    grad.addColorStop(0, missing ? '#5A626C' : '#F5A524'); grad.addColorStop(1, missing ? '#363C44' : '#F0622A');
    c.fillStyle = grad; c.globalAlpha = t.mute ? 0.35 : 0.9;
    c.beginPath(); c.roundRect(x + 1, y, w - 2, h, 8); c.fill(); c.globalAlpha = 1;
    c.strokeStyle = 'rgba(244,230,204,0.35)'; c.lineWidth = 1;
    for (let i = 1; i < 6; i++) { const wx = x + (w / 6) * i; c.beginPath(); c.moveTo(wx, y + 5); c.lineTo(wx, y + h - 5); c.stroke(); }
    c.fillStyle = '#FFF3E2'; c.font = '600 12px Archivo, sans-serif';
    const label = (t.clip.name || 'clip') + (t.clip.rate !== 1 ? ' · ' + t.clip.rate + '×' : '') + (missing ? ' · re-import to hear it' : '');
    c.fillText(label, x + 10, y + 20, Math.max(40, w - 16));
  }
  pos(e) {
    const rect = this.cv.getBoundingClientRect();
    const x = e.clientX - rect.left, y = e.clientY - rect.top;
    return { step: Math.floor(x / this.stepW), row: Math.floor((y - this.rulerH) / this.rowH), x };
  }
  onDown(e) {
    e.preventDefault();
    const { step, row } = this.pos(e), t = this.track, p = this.env.getProject();
    this.cv.setPointerCapture && e.pointerId != null && this.cv.setPointerCapture(e.pointerId);
    if (t.kind === 'audio') {
      const bar = Math.max(0, Math.min(p.bars - 1, Math.floor(step / STEPS_PER_BAR)));
      if (t.clip && bar >= t.clip.startBar) { this.drag = { clip: true, fromBar: t.clip.startBar, startX: e.clientX, previewBar: t.clip.startBar }; }
      else this.env.audioTap(t, bar);
      return;
    }
    const { rows } = this.geometry();
    if (row < 0 || row >= rows.length || step < 0 || step >= totalSteps(p)) return;
    const midi = rows[row];
    const hit = t.notes.find(n => n.step === step && n.midi === midi);
    this.drag = { note: hit || null, midi, step, startX: e.clientX, shift: e.shiftKey, previewStep: step, moved: false };
    if (!hit) { // place immediately, like the roll — drag then adjusts it
      const note = { step, midi, len: e.shiftKey ? 8 : 4 };
      t.notes.push(note); this.drag.note = note; this.drag.fresh = true;
      this.env.onChange(); this.draw();
    }
  }
  onMove(e) {
    if (!this.drag) return;
    const d = this.drag, dx = e.clientX - d.startX;
    if (Math.abs(dx) >= this.stepW) d.moved = true;
    if (d.clip) { d.previewBar = Math.max(0, Math.min(this.env.getProject().bars - 1, d.fromBar + Math.round(dx / (this.stepW * STEPS_PER_BAR)))); this.draw(); return; }
    if (d.note) { const p = this.env.getProject(); d.previewStep = Math.max(0, Math.min(totalSteps(p) - 1, d.step + Math.round(dx / this.stepW))); this.draw(); }
  }
  onUp(e) {
    const d = this.drag; if (!d) return; this.drag = null;
    const t = this.track;
    if (d.clip) {
      if (d.previewBar !== t.clip.startBar) { t.clip.startBar = d.previewBar; this.env.onChange(); }
      this.draw(); return;
    }
    if (!d.note) return;
    if (d.moved && d.previewStep !== d.note.step) { // horizontal drag: move, unless it lands on a twin
      const clash = t.notes.some(n => n !== d.note && n.step === d.previewStep && n.midi === d.note.midi);
      if (!clash) d.note.step = d.previewStep;
      this.env.onChange();
    } else if (!d.moved && !d.fresh) { // plain click on an existing note removes it
      const ix = t.notes.indexOf(d.note); if (ix >= 0) t.notes.splice(ix, 1);
      this.env.onChange();
    }
    this.draw();
  }
  setPlayStep(s) { this.playStep = s; this.draw(); }
}
