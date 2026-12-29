// keyboard.js - [Ambient Max] Dec 28, 2026. One BandLab-style playable piano keyboard, mounted twice:
// desktop Keys tab and the phone Piano tab. White/black keys over a scrollable range (C2-C6), octave
// shift scrolls a full octave, multi-touch chords + glissando via per-pointerId tracking, velocity from
// where on the key you touch (top = soft, bottom = full), note labels toggle, scale highlight for the
// tape's key. It only reports notes: onNoteOn(midi, vel) / onNoteOff(midi) go to the shared live-note
// service in app.js, which owns sound, sustain pedal and recording - so phone and desktop play (and
// record) exactly the same way. He places every note; the keyboard never composes.
import { h } from './controls.js?v=14';
import { noteName, isBlack, inScale, keyIndex } from './theory.js?v=14';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
// per-mount view state survives re-renders (desktop Keys pane rebuilds on every render)
const viewState = new Map();

/**
 * createKeyboard({ id, whitePx, height, velocityMode: 'touch'|'fixed', fixedVel: () => 0..1,
 *                  getScale: () => ({key, scale}), onNoteOn, onNoteOff, startOctave })
 * -> { el, setOctave(o), octave(), setLabels(on), labels(), refresh(), mark(midi,on), destroy() }
 */
export function createKeyboard(opts = {}) {
  const id = opts.id || 'kb';
  const st = viewState.get(id) || { octave: opts.startOctave ?? 4, labels: true, scroll: null };
  viewState.set(id, st);
  const whitePx = opts.whitePx || 52;
  const LOW = 36, HIGH = 84;   // C2..C6
  const whites = [];
  for (let m = LOW; m <= HIGH; m++) if (!isBlack(m)) whites.push(m);
  const whiteIndex = new Map(whites.map((m, i) => [m, i]));

  const inner = h('div', { class: 'piano-inner', style: { width: whites.length * whitePx + 'px', '--wp': whitePx + 'px' } });
  const wrap = h('div', { class: 'piano-wrap' + (st.labels ? ' labels-on' : ''), 'data-kb': id }, inner);
  const keyEls = new Map();
  const pointers = new Map();   // pointerId -> midi currently sounding from that finger

  function build() {
    inner.textContent = ''; keyEls.clear();
    const { key, scale } = opts.getScale ? opts.getScale() : { key: 'C', scale: 'major' };
    const rootPc = keyIndex(key);
    for (let m = LOW; m <= HIGH; m++) {
      const black = isBlack(m);
      const inS = inScale(m, key, scale), root = ((m - rootPc) % 12 + 12) % 12 === 0;
      const left = black
        ? (whiteIndex.get(m - 1) + 1) * whitePx - whitePx * 0.31
        : whiteIndex.get(m) * whitePx;
      const el = h('button', {
        type: 'button',
        class: 'pkey ' + (black ? 'black' : 'white') + (inS ? ' in-scale' : ' out-scale') + (root ? ' root' : ''),
        'data-m': m, 'aria-label': noteName(m) + (inS ? '' : ' (outside the scale)'),
        style: { left: left + 'px', width: (black ? whitePx * 0.62 : whitePx) + 'px' },
      }, h('span', { class: 'pkey-lab', text: black ? noteName(m).replace('#', '♯') : noteName(m) }),
         h('i', { class: 'pkey-dot', 'aria-hidden': 'true' }));
      el.addEventListener('keydown', e => {
        if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); e.stopPropagation(); press(m, 0.75); }
      });
      el.addEventListener('keyup', e => { if (e.key === 'Enter' || e.key === ' ') release(m); });
      inner.append(el); keyEls.set(m, el);
    }
  }
  const press = (m, vel) => { keyEls.get(m)?.classList.add('down'); opts.onNoteOn?.(m, vel); };
  const release = m => { keyEls.get(m)?.classList.remove('down'); opts.onNoteOff?.(m); };

  // which key is under this point? Black keys win in the top 62% of the keyboard.
  function keyAt(clientX, clientY) {
    const r = inner.getBoundingClientRect();
    const x = clientX - r.left, y = clientY - r.top;
    if (x < 0 || y < 0 || x > r.width || y > r.height) return null;
    const vel = opts.velocityMode === 'fixed'
      ? clamp(opts.fixedVel ? opts.fixedVel() : 0.75, 0.1, 1)
      : clamp(0.32 + 0.68 * (y / r.height), 0.15, 1);   // touch low on the key = play harder
    if (y < r.height * 0.62) {
      for (let m = LOW; m <= HIGH; m++) {
        if (!isBlack(m)) continue;
        const left = (whiteIndex.get(m - 1) + 1) * whitePx - whitePx * 0.31;
        if (x >= left && x <= left + whitePx * 0.62) return { midi: m, vel };
      }
    }
    const wi = clamp(Math.floor(x / whitePx), 0, whites.length - 1);
    return { midi: whites[wi], vel };
  }

  inner.addEventListener('pointerdown', e => {
    e.preventDefault();
    const hit = keyAt(e.clientX, e.clientY); if (!hit) return;
    try { inner.setPointerCapture(e.pointerId); } catch (err) { }
    pointers.set(e.pointerId, hit.midi);
    press(hit.midi, hit.vel);
  });
  inner.addEventListener('pointermove', e => {
    if (!pointers.has(e.pointerId)) return;
    const hit = keyAt(e.clientX, e.clientY);
    const cur = pointers.get(e.pointerId);
    if (!hit) { if (cur != null) { release(cur); pointers.set(e.pointerId, null); } return; }
    if (hit.midi !== cur) {   // glissando: slide to the next key
      if (cur != null) release(cur);
      pointers.set(e.pointerId, hit.midi);
      press(hit.midi, hit.vel);
    }
  });
  const endPointer = e => {
    if (!pointers.has(e.pointerId)) return;
    const cur = pointers.get(e.pointerId);
    pointers.delete(e.pointerId);
    if (cur != null) release(cur);
  };
  inner.addEventListener('pointerup', endPointer);
  inner.addEventListener('pointercancel', endPointer);
  inner.addEventListener('lostpointercapture', endPointer);
  inner.addEventListener('contextmenu', e => e.preventDefault());

  function scrollToOctave(o, smooth = false) {
    const cMidi = 12 * (o + 1);
    const wi = whiteIndex.get(cMidi);
    if (wi == null) return;
    const target = Math.max(0, wi * whitePx - whitePx * 1.5);
    wrap.scrollTo({ left: target, behavior: smooth ? 'smooth' : 'auto' });
    st.scroll = target;
  }

  build();
  requestAnimationFrame(() => {
    if (st.scroll != null) wrap.scrollLeft = st.scroll; else scrollToOctave(st.octave);
  });
  wrap.addEventListener('scroll', () => { st.scroll = wrap.scrollLeft; }, { passive: true });

  return {
    el: wrap,
    octave: () => st.octave,
    setOctave(o) { st.octave = clamp(o, 1, 6); scrollToOctave(st.octave, true); return st.octave; },
    labels: () => st.labels,
    setLabels(on) { st.labels = !!on; wrap.classList.toggle('labels-on', st.labels); return st.labels; },
    refresh() { const keep = wrap.scrollLeft; build(); wrap.scrollLeft = keep; },
    mark(m, on) { keyEls.get(m)?.classList.toggle('down', !!on); },
    activeNotes: () => [...pointers.values()].filter(m => m != null),
    destroy() { for (const m of pointers.values()) if (m != null) release(m); pointers.clear(); },
  };
}
