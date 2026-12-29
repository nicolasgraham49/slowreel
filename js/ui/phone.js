// phone.js - "Slowreel pocket studio": Listen (transport + track mutes), Play pads (scale pads on any
// instrument track), Make (thumb piano roll: tap cells to place notes) and Dark (the Dark Ambient pack).
// [Dark Ambient + phone studio] Dec 28, 2026: phones boot the full engine now - Nicolas makes music on
// his A32. Projects save on the phone through the same storage as the desktop (lib/storage.js).
import { S, on, edit, clamp, uid, isSongTrack, fmtTime, songBeats } from './state.js?v=11';
import { h } from './controls.js?v=11';
import { createDeck } from './deck.js?v=11';
import { scaleRun, noteName, keyIndex, scaleById } from './theory.js?v=11';

const $ = id => document.getElementById(id);
let api, deck, padOct = 4, padTrack = null, rollOct = 3, rollLen = 4, rollTrack = null;

const DARK_BLURB = {
  abyssdrone: 'deep drone that breathes', voidpad: 'dark pad, slow swell', ghostchoir: 'wordless voices, far away',
  rustedbell: 'detuned bell, long ring', subpulse: 'heartbeat under the song', swaypad: 'soft pad that sways',
  darksub: 'sub bass with weight', darkvox: 'hollow ooh voices', reedlead: 'breathy reed that cries', vhskeys: 'worn home-movie keys',
};

export function initPhone(a) {
  api = a;
  deck = createDeck($('ph-deck'));
  $('ph-play').onclick = () => (S.playing ? api.stop() : api.play());
  $('ph-stop').onclick = () => { if (S.playing) api.stop(); else api.returnToStart(); };
  $('ph-return').onclick = api.returnToStart;
  const tabs = [['ph-listen', 'ph-listen-pane'], ['ph-pads-tab', 'ph-pads-pane'], ['ph-make-tab', 'ph-make-pane'], ['ph-dark-tab', 'ph-dark-pane']];
  const show = b => tabs.forEach(([b2, p2]) => {
    $(b2).setAttribute('aria-selected', String(b2 === b)); $(p2).hidden = b2 !== b;
    if (b2 === b && p2 === 'ph-pads-pane') pads();
    if (b2 === b && p2 === 'ph-make-pane') roll();
    if (b2 === b && p2 === 'ph-dark-pane') darkGrid();
  });
  tabs.forEach(([b]) => { $(b).onclick = () => show(b); });
  $('ph-oct-dn').onclick = () => { padOct = clamp(padOct - 1, 2, 6); pads(); };
  $('ph-oct-up').onclick = () => { padOct = clamp(padOct + 1, 2, 6); pads(); };
  $('ph-sound').onchange = e => { padTrack = e.target.value; pads(); };
  $('ph-make-track').onchange = e => { rollTrack = e.target.value; roll(); };
  $('ph-roll-dn').onclick = () => { rollOct = clamp(rollOct - 1, 1, 6); roll(); };
  $('ph-roll-up').onclick = () => { rollOct = clamp(rollOct + 1, 1, 6); roll(); };
  document.querySelectorAll('.ph-len .key').forEach(b => {
    b.onclick = () => { rollLen = +b.dataset.len; document.querySelectorAll('.ph-len .key').forEach(x => x.setAttribute('aria-pressed', String(x === b))); };
  });
  $('ph-loop').onclick = () => api.toggleLoop4?.();
  $('ph-dark-tape').onclick = () => { api.newDarkTape?.(); show('ph-make-tab'); };
  $('ph-audio').onclick = () => import('./phone-export.js?v=11').then(m => m.openPhoneExport()).catch(e => console.error('[slowreel] phone export', e));
  $('ph-video').onclick = () => import('../visual/phone-maker.js?v=11').then(m => m.openPhoneMaker()).catch(e => console.error('[slowreel] video maker', e));
  on('project', render); on('render', render); on('loop', syncLoopBtn);
}

function syncLoopBtn() {
  const btn = $('ph-loop'); if (!btn) return;
  const on4 = !!S.project?.loop?.on && (S.project.loop.endBeat - S.project.loop.startBeat) === 16;
  btn.setAttribute('aria-pressed', String(on4));
  btn.textContent = on4 ? 'Looping first 4 bars · tap to stop' : 'Loop first 4 bars';
}

function render() {
  if (!S.project) return;
  $('ph-title').textContent = S.project.name;
  const ul = $('ph-tracks'); ul.textContent = '';
  S.project.tracks.forEach(t => ul.append(h('li', { style: { '--c': t.color } }, h('i'), h('span', { text: t.name }),
    h('button', { class: 'key', 'aria-pressed': String(!t.mute), 'aria-label': `${t.name} ${t.mute ? 'off' : 'on'}`, text: t.mute ? 'Off' : 'On',
      onclick: () => edit(p => { const x = p.tracks.find(x => x.id === t.id); x.mute = !x.mute; }, { type: 'mixer', trackId: t.id }) }))));
  const inst = S.project.tracks.filter(t => !isSongTrack(t));
  const sel = $('ph-sound'); sel.textContent = '';
  if (!inst.find(t => t.id === padTrack)) padTrack = inst[0]?.id || null;
  inst.forEach(t => sel.append(h('option', { value: t.id, selected: t.id === padTrack }, t.name)));
  const msel = $('ph-make-track'); msel.textContent = '';
  if (!inst.find(t => t.id === rollTrack)) rollTrack = inst[0]?.id || null;
  inst.forEach(t => msel.append(h('option', { value: t.id, selected: t.id === rollTrack }, t.name)));
  if (!$('ph-pads-pane').hidden) pads();
  if (!$('ph-make-pane').hidden) roll();
  if (!$('ph-dark-pane').hidden) darkGrid();
  syncLoopBtn();
}

function pads() {
  const el = $('pads'); el.textContent = '';
  $('ph-oct').textContent = `Oct ${padOct}`;
  const t = S.project.tracks.find(x => x.id === padTrack);
  const notes = scaleRun(S.project.key, S.project.scale, padOct, 16);
  const rootPc = keyIndex(S.project.key);
  const rows = [12, 8, 4, 0].flatMap(r => notes.slice(r, r + 4));
  rows.forEach(m => {
    const b = h('button', { class: 'key pad' + ((m - rootPc) % 12 === 0 ? ' root' : ''), style: { '--c': t?.color || 'var(--signal)' }, 'aria-label': `Play ${noteName(m)}` }, noteName(m));
    const up = () => { b.classList.remove('down'); if (t) api.keyOff(t.id, m); };
    b.addEventListener('pointerdown', e => { e.preventDefault(); if (!t) return; if (S.ctx.state !== 'running') S.ctx.resume(); b.classList.add('down'); api.keyOn(t.id, m); b.setPointerCapture?.(e.pointerId); });
    b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up);
    b.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat && t) { e.preventDefault(); e.stopPropagation(); b.classList.add('down'); api.keyOn(t.id, m); } });
    b.addEventListener('keyup', e => { if (e.key === 'Enter' || e.key === ' ') up(); });
    el.append(b);
  });
  $('ph-scale-note').textContent = `${S.project.key} ${scaleById(S.project.scale).name.toLowerCase()} · every pad is in key`;
}

// Make: thumb piano roll - 16 beats x in-key rows, tap places/removes. He places every note.
function rollClip(t) {
  let c = (t.clips || []).find(x => !x.song);
  if (!c) {
    const id = uid('c');
    edit(p => { p.tracks.find(x => x.id === t.id).clips.push({ id, startBeat: 0, lengthBeats: 16, notes: [] }); }, { type: 'clips', trackId: t.id });
    c = S.project.tracks.find(x => x.id === t.id).clips.find(x => x.id === id);
  }
  return c;
}
function roll() {
  const el = $('ph-roll'); if (!el || !S.project) return;
  $('ph-roll-oct').textContent = `Oct ${rollOct}`;
  const t = S.project.tracks.find(x => x.id === rollTrack) || S.project.tracks.find(x => !isSongTrack(x));
  el.textContent = '';
  if (!t) { el.append(h('p', { class: 'ph-note', text: 'Add a track from the Dark tab first.' })); return; }
  rollTrack = t.id;
  const wrap = $('ph-roll-wrap'), keepScroll = wrap ? wrap.scrollLeft : 0;
  const c = rollClip(t);
  const notes = scaleRun(S.project.key, S.project.scale, rollOct, 15).reverse();
  const rootPc = keyIndex(S.project.key);
  el.style.gridTemplateColumns = '46px repeat(16, 46px)';
  el.style.setProperty('--c', t.color);
  el.append(h('span', { class: 'ph-beatlab', text: '' }));
  for (let b = 0; b < 16; b++) el.append(h('span', { class: 'ph-beatlab', text: b % 4 === 0 ? String(b / 4 + 1) : '·' }));
  for (const m of notes) {
    el.append(h('span', { class: 'ph-rowlab' + ((m - rootPc) % 12 === 0 ? ' root' : ''), text: noteName(m) }));
    for (let b = 0; b < 16; b++) {
      const has = (c.notes || []).some(n => n.p === m && Math.floor(n.s) === b);
      const cell = h('button', {
        class: 'ph-cell' + (b % 4 === 0 ? ' bar' : '') + (has ? ' on' : ''), type: 'button',
        'aria-label': `${noteName(m)} beat ${b + 1}${has ? ', note placed, tap to remove' : ', tap to place'}`,
        'aria-pressed': String(has),
      });
      cell.onclick = () => toggleNote(t.id, c.id, m, b);
      el.append(cell);
    }
  }
  if (wrap && keepScroll) wrap.scrollLeft = keepScroll;   // placing a note never yanks the grid sideways
}
function toggleNote(trackId, clipId, midi, beat) {
  let placed = false;
  edit(p => {
    const t = p.tracks.find(x => x.id === trackId); const c = t?.clips.find(x => x.id === clipId);
    if (!c) return;
    c.notes = c.notes || [];
    const i = c.notes.findIndex(n => n.p === midi && Math.floor(n.s) === beat);
    if (i >= 0) c.notes.splice(i, 1);
    else { c.notes.push({ p: midi, s: beat, d: rollLen, v: 0.75 }); placed = true; }
    if (c.lengthBeats < 16) c.lengthBeats = 16;
  }, { type: 'notes', trackId });
  if (placed) {
    if (S.ctx.state !== 'running') S.ctx.resume();
    api.keyOn(trackId, midi); setTimeout(() => api.keyOff(trackId, midi), 900);
  }
  roll();
}

// Dark: the Dark Ambient pack - tap adds the track (or selects it) and sounds the root.
function darkGrid() {
  const el = $('ph-dark-grid'); if (!el || !S.engine) return;
  el.textContent = '';
  const dark = (S.engine.instruments || []).filter(d => d.region === 'Dark Ambient');
  for (const d of dark) {
    const existing = S.project?.tracks.find(t => t.instrument?.id === d.id);
    const card = h('button', { class: 'key ph-dark-card' + (existing ? ' on' : ''), type: 'button',
      'aria-label': existing ? `${d.name}, already a track, tap to hear it` : `Add ${d.name} track` },
      h('strong', { text: d.name }), h('span', { text: (DARK_BLURB[d.id] || '') + (existing ? ' · on tape' : '') }));
    card.onclick = () => {
      if (S.ctx.state !== 'running') S.ctx.resume();
      const t = existing || api.addDarkTrack?.(d.id);
      if (!t) return;
      padTrack = t.id; rollTrack = t.id;
      const root = scaleRun(S.project.key, S.project.scale, 3, 1)[0];
      api.keyOn(t.id, root); setTimeout(() => api.keyOff(t.id, root), 1600);
      render();
    };
    el.append(card);
  }
}

export function phoneFrame({ beat, dt, level, playing, frac }) {
  deck.draw({ playing, frac: clamp(frac, 0, 1), level, analyser: S.engine?.analyser, dt, still: matchMedia('(prefers-reduced-motion: reduce)').matches });
  $('ph-time').textContent = fmtTime(beat * 60 / (S.project?.bpm || 70));
  $('ph-bar').style.width = clamp(beat / songBeats(), 0, 1) * 100 + '%';
}
