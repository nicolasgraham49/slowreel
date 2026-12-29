// phone.js - "Slowreel pocket studio": Listen (transport + track mutes), Play pads (scale pads on any
// instrument track), Make (thumb piano roll: tap cells to place notes) and Dark (the Dark Ambient pack).
// [Dark Ambient + phone studio] Dec 28, 2026: phones boot the full engine now - Nicolas makes music on
// his A32. Projects save on the phone through the same storage as the desktop (lib/storage.js).
import { S, on, edit, clamp, uid, isSongTrack, fmtTime, songBeats } from './state.js?v=14';
import { h } from './controls.js?v=14';
import { createDeck } from './deck.js?v=14';
import { scaleRun, noteName, keyIndex, scaleById, inScale } from './theory.js?v=14';
import { createKeyboard } from './keyboard.js?v=14';   // [Ambient Max] BandLab-style piano
import { favorites, toggleFavorite } from './library.js?v=14';   // [Ambient Max] shared favorites

const $ = id => document.getElementById(id);
let api, deck, padOct = 4, padTrack = null, rollOct = 3, rollLen = 4, rollTrack = null;
let pianoKb = null, pianoOct = 4, soundQuery = '', soundFavOnly = false;   // [Ambient Max]

const DARK_BLURB = {   // first Dark ten; newer instruments carry their own blurb in the engine metadata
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
  const tabs = [['ph-listen', 'ph-listen-pane'], ['ph-pads-tab', 'ph-pads-pane'], ['ph-piano-tab', 'ph-piano-pane'], ['ph-make-tab', 'ph-make-pane'], ['ph-dark-tab', 'ph-dark-pane']];
  const show = b => tabs.forEach(([b2, p2]) => {
    $(b2).setAttribute('aria-selected', String(b2 === b)); $(p2).hidden = b2 !== b;
    if (b2 === b && p2 === 'ph-pads-pane') pads();
    if (b2 === b && p2 === 'ph-piano-pane') piano();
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
  $('ph-soft-tape').onclick = () => { api.newSoftTape?.(); show('ph-piano-tab'); };
  // [Ambient Max] Piano tab controls (keyboard itself is built once in piano(), never rebuilt mid-touch)
  $('ph-piano-track').onchange = e => { padTrack = e.target.value; render(); };
  $('ph-piano-dn').onclick = () => { pianoOct = clamp(pianoOct - 1, 1, 6); pianoKb?.setOctave(pianoOct); $('ph-piano-oct').textContent = `Oct ${pianoOct}`; };
  $('ph-piano-up').onclick = () => { pianoOct = clamp(pianoOct + 1, 1, 6); pianoKb?.setOctave(pianoOct); $('ph-piano-oct').textContent = `Oct ${pianoOct}`; };
  $('ph-sustain').onclick = e => { const on = e.currentTarget.getAttribute('aria-pressed') !== 'true'; e.currentTarget.setAttribute('aria-pressed', String(on)); api.setSustain?.(on); };
  $('ph-quantize').onclick = e => { const on = e.currentTarget.getAttribute('aria-pressed') !== 'true'; e.currentTarget.setAttribute('aria-pressed', String(on)); api.setQuantize?.(on); };
  $('ph-labels').onclick = e => { const on = e.currentTarget.getAttribute('aria-pressed') !== 'true'; e.currentTarget.setAttribute('aria-pressed', String(on)); pianoKb?.setLabels(on); };
  $('ph-rec').onclick = () => { if (padTrack) api.toggleRec?.(padTrack); syncRecBtn(); };
  $('ph-sound-search').addEventListener('input', e => { soundQuery = e.target.value; darkGrid(); });
  $('ph-sound-fav').onclick = e => { soundFavOnly = !soundFavOnly; e.currentTarget.setAttribute('aria-pressed', String(soundFavOnly)); darkGrid(); };
  on('live', syncRecBtn);
  $('ph-audio').onclick = () => import('./phone-export.js?v=14').then(m => m.openPhoneExport()).catch(e => console.error('[slowreel] phone export', e));
  $('ph-video').onclick = () => import('../visual/phone-maker.js?v=14').then(m => m.openPhoneMaker()).catch(e => console.error('[slowreel] video maker', e));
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
  const psel = $('ph-piano-track'); psel.textContent = '';
  inst.forEach(t => psel.append(h('option', { value: t.id, selected: t.id === padTrack }, t.name)));
  if (!$('ph-pads-pane').hidden) pads();
  if (!$('ph-make-pane').hidden) roll();
  if (!$('ph-dark-pane').hidden) darkGrid();
  if (pianoKb) pianoKb.refresh();   // scale highlight follows the tape; scroll + fingers untouched
  syncLoopBtn(); syncRecBtn();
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
    b.addEventListener('pointerdown', e => { e.preventDefault(); if (!t) return; if (S.ctx.state !== 'running') S.ctx.resume(); b.classList.add('down');
      const r = b.getBoundingClientRect(), vel = clamp(0.35 + 0.65 * ((e.clientY - r.top) / Math.max(1, r.height)), 0.2, 1);   // [Ambient Max] low on the pad = harder
      api.keyOn(t.id, m, vel); try { b.setPointerCapture?.(e.pointerId); } catch (err) { } });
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
  // [Ambient Max] recorded chromatic notes (from the Piano tab) get their own rows instead of vanishing:
  // any pitch in the first clip that is not an in-key row is merged in, marked with a ♯ row label.
  const scaleNotes = scaleRun(S.project.key, S.project.scale, rollOct, 15);
  const extra = [...new Set((c.notes || []).filter(n => n.s < 16 && !scaleNotes.includes(n.p)).map(n => n.p))];
  const notes = [...scaleNotes, ...extra].sort((a, b) => b - a);
  const rootPc = keyIndex(S.project.key);
  el.style.gridTemplateColumns = '46px repeat(16, 46px)';
  el.style.setProperty('--c', t.color);
  el.append(h('span', { class: 'ph-beatlab', text: '' }));
  for (let b = 0; b < 16; b++) el.append(h('span', { class: 'ph-beatlab', text: b % 4 === 0 ? String(b / 4 + 1) : '·' }));
  for (const m of notes) {
    const chroma = !inScale(m, S.project.key, S.project.scale);
    el.append(h('span', { class: 'ph-rowlab' + ((m - rootPc) % 12 === 0 ? ' root' : '') + (chroma ? ' chroma' : ''), text: noteName(m) }));
    for (let b = 0; b < 16; b++) {
      const starts = (c.notes || []).some(n => n.p === m && Math.floor(n.s) === b);
      const covers = (c.notes || []).some(n => n.p === m && n.s < b + 1 && n.s + n.d > b);   // duration is visible now
      const cell = h('button', {
        class: 'ph-cell' + (b % 4 === 0 ? ' bar' : '') + (starts ? ' on' : covers ? ' held' : '') + (chroma ? ' chroma' : ''), type: 'button',
        'aria-label': `${noteName(m)} beat ${b + 1}${covers ? ', note placed, tap to remove' : ', tap to place'}`,
        'aria-pressed': String(covers),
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
    const i = c.notes.findIndex(n => n.p === midi && n.s < beat + 1 && n.s + n.d > beat);   // tap anywhere on a held note removes it
    if (i >= 0) c.notes.splice(i, 1);
    else { c.notes.push({ p: midi, s: beat, d: rollLen, v: 0.75 }); placed = true; }
    if (c.lengthBeats < 16) c.lengthBeats = 16;
  }, { type: 'notes', trackId });
  if (placed) {
    if (S.ctx.state !== 'running') S.ctx.resume();
    api.keyOn(trackId, midi, 0.75, { noRec: true }); setTimeout(() => api.keyOff(trackId, midi), 900);
  }
  roll();
}

// [Ambient Max] Piano: the shared keyboard on the selected track. Built once; render() only refreshes
// the scale highlight, so a finger mid-chord is never disturbed by an autosave re-render.
function piano() {
  if (pianoKb) { pianoKb.refresh(); syncRecBtn(); return; }
  pianoKb = createKeyboard({
    id: 'phone', whitePx: 46, startOctave: pianoOct,
    getScale: () => ({ key: S.project.key, scale: S.project.scale }),
    onNoteOn: (m, vel) => { if (padTrack) { if (S.ctx.state !== 'running') S.ctx.resume(); api.keyOn(padTrack, m, vel); } },
    onNoteOff: m => { if (padTrack) api.keyOff(padTrack, m); },
  });
  $('ph-piano-mount').append(pianoKb.el);
  syncRecBtn();
}
function syncRecBtn() {
  const btn = $('ph-rec'); if (!btn || !api?.recState) return;
  const st = api.recState();
  btn.setAttribute('aria-pressed', String(!!st.rec));
  btn.textContent = st.rec ? '● Recording… tap to finish' : '● Record';
  btn.classList.toggle('recording', !!st.rec);
}

// Sounds: Soft Ambient + Dark Ambient families - search, favorites, tap adds the track and hears it.
function darkGrid() {
  const el = $('ph-sound-sections'); if (!el || !S.engine) return;
  el.textContent = '';
  const q = soundQuery.trim().toLowerCase(), favs = favorites();
  for (const family of ['Soft Ambient', 'Dark Ambient']) {
    const items = (S.engine.instruments || []).filter(d => d.region === family)
      .filter(d => (!soundFavOnly || favs.has(d.id)) &&
        (!q || [d.name, family, d.blurb || DARK_BLURB[d.id] || '', ...(d.tags || []), ...(d.presets || []).map(p => p.name)].join(' ').toLowerCase().includes(q)));
    if (!items.length) continue;
    const grid = h('div', { class: 'ph-dark-grid' });
    for (const d of items) {
      const existing = S.project?.tracks.find(t => t.instrument?.id === d.id);
      const blurb = d.blurb || DARK_BLURB[d.id] || '';
      const star = h('button', { class: 'ph-star' + (favs.has(d.id) ? ' on' : ''), type: 'button',
        'aria-pressed': String(favs.has(d.id)), 'aria-label': (favs.has(d.id) ? 'Unstar ' : 'Star ') + d.name,
        text: favs.has(d.id) ? '★' : '☆' });
      star.onclick = e => { e.stopPropagation(); toggleFavorite(d.id); darkGrid(); };
      const card = h('button', { class: 'key ph-dark-card' + (existing ? ' on' : ''), type: 'button',
        'aria-label': existing ? `${d.name}, already a track, tap to hear it` : `Add ${d.name} track` },
        h('strong', { text: d.name }), h('span', { text: blurb + (existing ? ' · on tape' : '') }));
      card.onclick = () => {
        if (S.ctx.state !== 'running') S.ctx.resume();
        const t = existing || api.addTrackInst?.(d.id) || api.addDarkTrack?.(d.id);
        if (!t) return;
        padTrack = t.id; rollTrack = t.id;
        const root = scaleRun(S.project.key, S.project.scale, 3, 1)[0];
        api.keyOn(t.id, root, 0.75, { noRec: true }); setTimeout(() => api.keyOff(t.id, root), 1600);
        render();
      };
      grid.append(h('div', { class: 'ph-card-cell' }, card, star));
    }
    el.append(h('h3', { class: 'ph-family', text: family }), grid);
  }
  if (!el.children.length) el.append(h('p', { class: 'ph-note', text: soundFavOnly ? 'No starred sounds yet. Tap ☆ on any card.' : `Nothing matches “${soundQuery}”.` }));
}

export function phoneFrame({ beat, dt, level, playing, frac }) {
  deck.draw({ playing, frac: clamp(frac, 0, 1), level, analyser: S.engine?.analyser, dt, still: matchMedia('(prefers-reduced-motion: reduce)').matches });
  $('ph-time').textContent = fmtTime(beat * 60 / (S.project?.bpm || 70));
  $('ph-bar').style.width = clamp(beat / songBeats(), 0, 1) * 100 + '%';
}
