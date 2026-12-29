// phone.js - "Slowreel pocket studio" [UX redesign Dec 28, 2026]
// Phone is Nicolas's studio (no laptop for days), so the flow is BandLab-simple and in his words:
//   Piano (opens here: tap keys, play in one tap) / Make (note grid, any bars) /
//   Sounds (tap = hear it + it's on your tape) / Easy (pads that always fit) /
//   Your tape (MP3 out, speed, key, loop, sounds on/off, undo, Light mode).
// He places every note himself; nothing here composes. Projects save on the phone (IndexedDB).
import { S, on, edit, clamp, uid, isSongTrack, fmtTime, songBeats, bpb } from './state.js?v=14';
import { h } from './controls.js?v=14';
import { createDeck } from './deck.js?v=14';
import { scaleRun, noteName, keyIndex, scaleById, inScale, KEYS, scaleGroups } from './theory.js?v=14';
import { createKeyboard } from './keyboard.js?v=14';
import { favorites, toggleFavorite } from './library.js?v=14';

const $ = id => document.getElementById(id);
const lsGet = k => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch { } };
// Make rows start low (rollOct 2) so middle-C notes he records sit near the top, not below the fold
let api, deck, padOct = 4, padTrack = null, rollOct = 2, rollLen = 4, rollTrack = null;
let pianoKb = null, pianoOct = 4, soundQuery = '', soundFavOnly = false, showAllSounds = false;
let rollWindow = 0;            // Make shows 4 bars at a time; this is the first bar (0-based)
let selNote = null;            // {trackId, clipId, index} - the note tapped in Make
let lastTake = null;           // {clipId, trackId, notes} from the last finished recording
let padsSig = '', rollSig = '', soundsSig = '', lastBeatCell = -1;

const DARK_BLURB = {
  abyssdrone: 'deep drone that breathes', voidpad: 'dark pad, slow swell', ghostchoir: 'wordless voices, far away',
  rustedbell: 'detuned bell, long ring', subpulse: 'heartbeat under the song', swaypad: 'soft pad that sways',
  darksub: 'sub bass with weight', darkvox: 'hollow ooh voices', reedlead: 'breathy reed that cries', vhskeys: 'worn home-movie keys',
};
const octWord = o => ({ 1: 'Very low', 2: 'Low', 3: 'Low', 4: 'Middle keys', 5: 'High', 6: 'Very high' }[o] || 'Middle keys');
const TABS = [['ph-piano-tab', 'ph-piano-pane'], ['ph-make-tab', 'ph-make-pane'], ['ph-dark-tab', 'ph-dark-pane'],
  ['ph-pads-tab', 'ph-pads-pane'], ['ph-listen', 'ph-listen-pane']];
let curTab = 'ph-piano-tab';

function show(b) {
  curTab = b; lsSet('slowreel:phone-tab', b);
  TABS.forEach(([b2, p2]) => {
    $(b2).setAttribute('aria-selected', String(b2 === b)); $(p2).hidden = b2 !== b;
  });
  if (b === 'ph-pads-tab') pads(true);
  if (b === 'ph-piano-tab') piano();
  if (b === 'ph-make-tab') roll(true);
  if (b === 'ph-dark-tab') darkGrid(true);
  const invite = $('ph-invite');
  if (invite) invite.textContent = {
    'ph-piano-tab': 'Tap the keys and play. Nothing here can break your tape.',
    'ph-make-tab': 'Put notes in the boxes. Press Play and hear them loop.',
    'ph-dark-tab': 'Tap a sound to hear it and put it on your tape.',
    'ph-pads-tab': 'Easy pads — every pad fits your song.',
    'ph-listen': 'Your tape: get the MP3, change speed or key, turn sounds on and off.',
  }[b] || '';
}

export function initPhone(a) {
  api = a;
  deck = createDeck($('ph-deck'));
  $('ph-play').onclick = () => (S.playing ? api.stop() : api.play());
  $('ph-stop').onclick = () => { if (S.playing) api.stop(); else api.returnToStart(); };
  $('ph-return').onclick = api.returnToStart;
  TABS.forEach(([b]) => { $(b).onclick = () => show(b); });
  // Easy pads
  $('ph-oct-dn').onclick = () => { padOct = clamp(padOct - 1, 2, 6); pads(true); };
  $('ph-oct-up').onclick = () => { padOct = clamp(padOct + 1, 2, 6); pads(true); };
  $('ph-sound').onchange = e => { padTrack = e.target.value; pads(true); };
  $('ph-pads-rec').onclick = () => { if (padTrack) api.toggleRec?.(padTrack); syncRecBtn(); };
  // Make
  $('ph-make-track').onchange = e => { rollTrack = e.target.value; selNote = null; roll(true); };
  $('ph-roll-dn').onclick = () => { rollOct = clamp(rollOct - 1, 1, 6); roll(true); };
  $('ph-roll-up').onclick = () => { rollOct = clamp(rollOct + 1, 1, 6); roll(true); };
  $('ph-bars-prev').onclick = () => { rollWindow = Math.max(0, rollWindow - 4); selNote = null; roll(true); };
  $('ph-bars-next').onclick = () => { rollWindow = Math.min(maxWindowBar(), rollWindow + 4); selNote = null; roll(true); };
  document.querySelectorAll('#ph-make-pane .ph-len .key').forEach(b => {
    b.onclick = () => { rollLen = +b.dataset.len; document.querySelectorAll('#ph-make-pane .ph-len .key').forEach(x => x.setAttribute('aria-pressed', String(x === b))); };
  });
  $('ph-loop').onclick = () => api.setLoopBars?.(loopIsWindow() ? 0 : 4, rollWindow * bpb());
  $('ph-note-del').onclick = () => moveSelNote('del');
  $('ph-note-left').onclick = () => moveSelNote('left');
  $('ph-note-right').onclick = () => moveSelNote('right');
  $('ph-note-up').onclick = () => moveSelNote('up');
  // Piano
  $('ph-piano-track').onchange = e => { padTrack = e.target.value; render(); };
  $('ph-piano-dn').onclick = () => { pianoOct = clamp(pianoOct - 1, 1, 6); pianoKb?.setOctave(pianoOct); $('ph-piano-oct').textContent = octWord(pianoOct); };
  $('ph-piano-up').onclick = () => { pianoOct = clamp(pianoOct + 1, 1, 6); pianoKb?.setOctave(pianoOct); $('ph-piano-oct').textContent = octWord(pianoOct); };
  $('ph-sustain').onclick = e => { const onv = e.currentTarget.getAttribute('aria-pressed') !== 'true'; e.currentTarget.setAttribute('aria-pressed', String(onv)); api.setSustain?.(onv); };
  $('ph-quantize').onclick = e => { const onv = e.currentTarget.getAttribute('aria-pressed') !== 'true'; e.currentTarget.setAttribute('aria-pressed', String(onv)); api.setQuantize?.(onv);
    recStatus(onv ? 'Fix timing is on: recorded notes snap gently onto the beat.' : 'Fix timing is off: your exact timing stays.'); };
  $('ph-labels').onclick = e => { const onv = e.currentTarget.getAttribute('aria-pressed') !== 'true'; e.currentTarget.setAttribute('aria-pressed', String(onv)); pianoKb?.setLabels(onv); };
  $('ph-rec').onclick = () => { if (!padTrack) { recStatus('Pick a sound first — tap Sounds below.'); return; } api.toggleRec?.(padTrack); syncRecBtn(); };
  $('ph-see-notes').onclick = () => { if (lastTake) { rollTrack = lastTake.trackId; rollWindow = Math.floor((lastTake.startBeat || 0) / bpb() / 4) * 4; } show('ph-make-tab'); setTimeout(() => document.querySelector('#ph-roll .ph-cell.on')?.scrollIntoView({ block: 'center' }), 80); };
  $('ph-del-take').onclick = () => { if (lastTake) { api.deleteTake?.(lastTake.trackId, lastTake.clipId); lastTake = null; showTakeBar(false); recStatus('Take deleted. Your tape is back how it was.'); } };
  const undo = () => { api.undo?.(); recStatus('Undone.'); };
  $('ph-undo').onclick = undo; $('ph-make-undo').onclick = undo; $('ph-undo2').onclick = undo;
  // Sounds
  $('ph-sound-search').addEventListener('input', e => { soundQuery = e.target.value; darkGrid(true); });
  $('ph-sound-fav').onclick = e => { soundFavOnly = !soundFavOnly; e.currentTarget.setAttribute('aria-pressed', String(soundFavOnly)); darkGrid(true); };
  $('ph-more-sounds').onclick = e => { showAllSounds = !showAllSounds; e.currentTarget.setAttribute('aria-expanded', String(showAllSounds));
    e.currentTarget.textContent = showAllSounds ? 'Hide the other sounds' : 'Show all the other sounds'; darkGrid(true); };
  $('ph-sound-play').onclick = () => show('ph-piano-tab');
  $('ph-dark-tape').onclick = () => { api.newDarkTape?.(); show('ph-piano-tab'); };
  $('ph-soft-tape').onclick = () => { api.newSoftTape?.(); show('ph-piano-tab'); };
  // Your tape
  $('ph-export').onclick = () => api.openExport?.();
  $('ph-tempo-dn').onclick = () => api.setTempo?.((S.project?.bpm || 64) - 2);
  $('ph-tempo-up').onclick = () => api.setTempo?.((S.project?.bpm || 64) + 2);
  $('ph-key').onchange = e => api.setKey?.(e.target.value);
  $('ph-scale').onchange = e => api.setScale?.(e.target.value);
  document.querySelectorAll('.ux-loop-len .key').forEach(b => { b.onclick = () => api.setLoopBars?.(+b.dataset.loop, 0); });
  $('ph-light').onclick = () => api.setLight?.(!api.isLight?.());
  $('ph-audio').onclick = () => import('./phone-export.js?v=14').then(m => m.openPhoneExport()).catch(e => console.error('[slowreel] phone export', e));
  $('ph-video').onclick = () => import('../visual/phone-maker.js?v=14').then(m => m.openPhoneMaker()).catch(e => console.error('[slowreel] video maker', e));
  on('live', st => { syncRecBtn(st); if (st?.lastTake) onTakeDone(st.lastTake); });
  on('project', render); on('render', render); on('loop', syncLoopBtns); on('history', syncUndo);
  // Open where he left off; first time ever, Piano - he can play in one tap.
  const savedTab = lsGet('slowreel:phone-tab');
  show(TABS.some(([b]) => b === savedTab) ? savedTab : 'ph-piano-tab');
}

function recStatus(msg) { const el = $('ph-rec-status'); if (el) el.textContent = msg; }
function showTakeBar(onv) { const b = $('ph-take-bar'); b.hidden = !onv; b.style.display = onv ? '' : 'none'; }
function onTakeDone(take) {
  lastTake = take;
  showTakeBar(true);
  recStatus(take.notes
    ? `Got it — ${take.notes} note${take.notes === 1 ? '' : 's'} saved into Make. Play it back, see the notes, or delete the take.`
    : 'No notes that time. Tap Record and play while it counts you in.');
}
function syncUndo() {
  const can = api?.canUndo ? api.canUndo() : true;
  ['ph-undo', 'ph-make-undo', 'ph-undo2'].forEach(id => { const b = $(id); if (b) b.disabled = !can; });
}
const maxWindowBar = () => Math.max(0, Math.floor(((S.project?.lengthBars || 16) - 1) / 4) * 4);
const loopIsWindow = () => { const L = S.project?.loop; return !!L?.on && L.startBeat === rollWindow * bpb() && (L.endBeat - L.startBeat) === 4 * bpb(); };
function syncLoopBtns() {
  const btn = $('ph-loop'); if (!btn) return;
  btn.setAttribute('aria-pressed', String(loopIsWindow()));
  btn.textContent = loopIsWindow() ? `Looping bars ${rollWindow + 1}–${rollWindow + 4} · tap to stop` : `Loop bars ${rollWindow + 1}–${rollWindow + 4}`;
  const L = S.project?.loop, bars = L?.on ? Math.round((L.endBeat - L.startBeat) / bpb()) : 0;
  document.querySelectorAll('.ux-loop-len .key').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.loop === bars && (!bars || L.startBeat === 0))));
}

function render() {
  if (!S.project) return;
  $('ph-title').textContent = S.project.name;
  $('ph-tempo-val').textContent = `${Math.round(S.project.bpm)} beats a minute`;
  const keySel = $('ph-key');
  if (!keySel.options.length) {
    KEYS.forEach(k => keySel.append(h('option', { value: k, text: k })));
    const sc = $('ph-scale');
    scaleGroups().forEach(g => sc.append(h('optgroup', { label: g.label }, ...g.scales.map(s => h('option', { value: s.id, text: s.name })))));
  }
  keySel.value = String(S.project.key || 'C').replace(/m$/, '');
  $('ph-scale').value = S.project.scale || 'major';
  $('ph-light').setAttribute('aria-pressed', String(!!api.isLight?.()));
  const ul = $('ph-tracks'); ul.textContent = '';
  if (!S.project.tracks.length) ul.append(h('li', { class: 'ux-empty' }, h('span', { text: 'No sounds yet. Tap Sounds and pick one.' })));
  S.project.tracks.forEach(t => ul.append(h('li', { style: { '--c': t.color } }, h('i'), h('span', { text: t.name }),
    h('button', { class: 'key', 'aria-pressed': String(!t.mute), 'aria-label': `${t.name} ${t.mute ? 'off' : 'on'}`, text: t.mute ? 'Off' : 'On',
      onclick: () => edit(p => { const x = p.tracks.find(x => x.id === t.id); x.mute = !x.mute; }, { type: 'mixer', trackId: t.id }) }))));
  const inst = S.project.tracks.filter(t => !isSongTrack(t));
  const fill = (id, cur) => { const sel = $(id); sel.textContent = '';
    if (!inst.length) sel.append(h('option', { value: '', text: 'No sounds yet — tap Sounds' }));
    inst.forEach(t => sel.append(h('option', { value: t.id, selected: t.id === cur }, t.name))); };
  if (!inst.find(t => t.id === padTrack)) padTrack = inst[0]?.id || null;
  if (!inst.find(t => t.id === rollTrack)) rollTrack = inst[0]?.id || null;
  fill('ph-sound', padTrack); fill('ph-make-track', rollTrack); fill('ph-piano-track', padTrack);
  // Only rebuild the open pane when something it shows actually changed: an autosave
  // re-render must never yank the grid/cards from under his finger.
  if (!$('ph-pads-pane').hidden) pads();
  if (!$('ph-make-pane').hidden) roll();
  if (!$('ph-dark-pane').hidden) darkGrid();
  if (pianoKb) pianoKb.refresh();
  syncLoopBtns(); syncRecBtn(); syncUndo();
}

function pads(force = false) {
  if (!S.project) return;
  const sig = [padTrack, padOct, S.project?.key, S.project?.scale, S.project?.tracks.length].join('|');
  if (!force && sig === padsSig) return; padsSig = sig;
  const el = $('pads'); el.textContent = '';
  $('ph-oct').textContent = octWord(padOct).replace(' keys', '');
  const t = S.project.tracks.find(x => x.id === padTrack);
  if (!t) { el.append(h('p', { class: 'ph-note', text: 'No sounds yet. Tap Sounds and pick one first.' })); return; }
  const notes = scaleRun(S.project.key, S.project.scale, padOct, 16);
  const rootPc = keyIndex(S.project.key);
  const rows = [12, 8, 4, 0].flatMap(r => notes.slice(r, r + 4));
  rows.forEach(m => {
    const b = h('button', { class: 'key pad' + ((m - rootPc) % 12 === 0 ? ' root' : ''), style: { '--c': t?.color || 'var(--signal)' }, 'aria-label': `Play ${noteName(m)}` }, noteName(m));
    const up = () => { b.classList.remove('down'); if (t) api.keyOff(t.id, m); };
    b.addEventListener('pointerdown', e => { e.preventDefault(); if (!t) return; if (S.ctx.state !== 'running') S.ctx.resume(); b.classList.add('down');
      const r = b.getBoundingClientRect(), vel = clamp(0.35 + 0.65 * ((e.clientY - r.top) / Math.max(1, r.height)), 0.2, 1);
      api.keyOn(t.id, m, vel); try { b.setPointerCapture?.(e.pointerId); } catch (err) { } });
    b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up);
    b.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat && t) { e.preventDefault(); e.stopPropagation(); b.classList.add('down'); api.keyOn(t.id, m); } });
    b.addEventListener('keyup', e => { if (e.key === 'Enter' || e.key === ' ') up(); });
    el.append(b);
  });
  $('ph-scale-note').textContent = `${S.project.key} ${scaleById(S.project.scale).name.toLowerCase()} · every pad fits`;
}

// Make: note grid over ANY 4 bars of the song. Notes from every clip on the track show
// where they really are (a recorded take in bar 9 is in bars 9-12, not lost). Tap empty =
// place; tap a note = select it, then Earlier / Later / Higher / Delete. He places every note.
function windowNotes(t) {
  const B = bpb(), start = rollWindow * B, end = start + 4 * B, out = [];
  (t.clips || []).forEach(c => { if (c.song) return;
    (c.notes || []).forEach((n, i) => { const abs = c.startBeat + n.s;
      if (abs + n.d > start && abs < end) out.push({ clipId: c.id, index: i, p: n.p, abs, d: n.d }); }); });
  return out;
}
function roll(force = false) {
  const el = $('ph-roll'); if (!el || !S.project) return;
  rollWindow = clamp(rollWindow, 0, maxWindowBar());
  const t = S.project.tracks.find(x => x.id === rollTrack) || S.project.tracks.find(x => !isSongTrack(x));
  const sig = t ? [t.id, rollWindow, rollOct, S.project.key, S.project.scale,
    JSON.stringify(windowNotes(t).map(n => [n.p, n.abs, n.d])), selNote ? selNote.clipId + ':' + selNote.index : ''].join('|') : 'none';
  if (!force && sig === rollSig) return; rollSig = sig;
  $('ph-roll-oct').textContent = octWord(rollOct).replace(' keys', ' notes');
  $('ph-bar-label').textContent = `Bars ${rollWindow + 1}–${rollWindow + 4} of ${S.project.lengthBars}`;
  $('ph-bars-prev').disabled = rollWindow === 0;
  $('ph-bars-next').disabled = rollWindow >= maxWindowBar();
  el.textContent = ''; lastBeatCell = -1;
  if (!t) { el.append(h('p', { class: 'ph-note', text: 'No sounds yet. Tap Sounds and pick one first.' })); return; }
  rollTrack = t.id;
  const wrap = $('ph-roll-wrap'), keepScroll = wrap ? wrap.scrollLeft : 0;
  const B = bpb(), start = rollWindow * B, notesHere = windowNotes(t);
  const scaleNotes = scaleRun(S.project.key, S.project.scale, rollOct, 15);
  const extra = [...new Set(notesHere.filter(n => !scaleNotes.includes(n.p)).map(n => n.p))];
  const rows = [...scaleNotes, ...extra].sort((a, b) => b - a);
  const rootPc = keyIndex(S.project.key);
  el.style.gridTemplateColumns = '48px repeat(16, 48px)';   // [UX] 48px cells (height is designer's css hook .ph-cell)
  el.style.setProperty('--c', t.color);
  el.append(h('span', { class: 'ph-beatlab', text: '' }));
  for (let b = 0; b < 16; b++) el.append(h('span', { class: 'ph-beatlab', 'data-beat': start + b, text: b % B === 0 ? String(rollWindow + b / B + 1) : '·' }));
  for (const m of rows) {
    const chroma = !inScale(m, S.project.key, S.project.scale);
    el.append(h('span', { class: 'ph-rowlab' + ((m - rootPc) % 12 === 0 ? ' root' : '') + (chroma ? ' chroma' : ''), text: noteName(m) }));
    for (let b = 0; b < 16; b++) {
      const abs = start + b;
      const hit = notesHere.find(n => n.p === m && n.abs < abs + 1 && n.abs + n.d > abs);
      const starts = hit && Math.floor(hit.abs) === abs;
      const selected = hit && selNote && selNote.clipId === hit.clipId && selNote.index === hit.index;
      const cell = h('button', {
        class: 'ph-cell' + (b % B === 0 ? ' bar' : '') + (starts ? ' on' : hit ? ' held' : '') + (chroma ? ' chroma' : '') + (selected ? ' ux-selected' : ''),
        type: 'button', 'data-beat': abs,
        'aria-label': `${noteName(m)}, bar ${rollWindow + Math.floor(b / B) + 1}${hit ? ', note here, tap to move or delete it' : ', tap to place a note'}`,
        'aria-pressed': String(!!hit),
      });
      cell.onclick = () => tapCell(t.id, m, abs, hit);
      el.append(cell);
    }
  }
  if (wrap && keepScroll) wrap.scrollLeft = keepScroll;
  syncNoteBar(t);
  syncLoopBtns();
}
function tapCell(trackId, midi, absBeat, hit) {
  if (hit) {   // select, don't delete by accident - Delete is a clear button below
    selNote = { trackId, clipId: hit.clipId, index: hit.index };
    roll(true);
    const t = S.project.tracks.find(x => x.id === trackId);
    if (t) { if (S.ctx.state !== 'running') S.ctx.resume(); api.keyOn(trackId, midi, 0.75, { noRec: true }); setTimeout(() => api.keyOff(trackId, midi), 700); }
    return;
  }
  selNote = null;
  placeNote(trackId, midi, absBeat);
}
function placeNote(trackId, midi, absBeat) {
  const B = bpb();
  edit(p => {
    const t = p.tracks.find(x => x.id === trackId); if (!t) return;
    t.clips = t.clips || [];
    // put it in a clip that covers this beat, or start one at this bar
    let c = t.clips.find(x => !x.song && absBeat >= x.startBeat && absBeat < x.startBeat + x.lengthBeats);
    if (!c) { c = { id: uid('c'), startBeat: Math.floor(absBeat / B) * B, lengthBeats: 4 * B, notes: [] }; t.clips.push(c); }
    c.notes = c.notes || [];
    c.notes.push({ p: midi, s: Math.round((absBeat - c.startBeat) * 100) / 100, d: rollLen, v: 0.75 });
    if (c.startBeat + c.lengthBeats < absBeat + rollLen) c.lengthBeats = Math.ceil((absBeat + rollLen - c.startBeat) / B) * B;
  }, { type: 'notes', trackId });
  if (S.ctx.state !== 'running') S.ctx.resume();
  api.keyOn(trackId, midi, 0.75, { noRec: true }); setTimeout(() => api.keyOff(trackId, midi), 900);
  roll(true);
}
function syncNoteBar(t) {
  const bar = $('ph-note-bar'); if (!bar) return;
  const n = selNote && t ? windowNotes(t).find(x => x.clipId === selNote.clipId && x.index === selNote.index) : null;
  bar.hidden = !n;
  if (n) $('ph-note-status').textContent = `${noteName(n.p)} in bar ${Math.floor(n.abs / bpb()) + 1}. Move it, or delete it.`;
  else selNote = null;
}
function moveSelNote(what) {
  if (!selNote) return;
  const { trackId, clipId, index } = selNote;
  edit(p => {
    const c = p.tracks.find(x => x.id === trackId)?.clips.find(x => x.id === clipId);
    const n = c?.notes?.[index]; if (!n) return;
    if (what === 'del') c.notes.splice(index, 1);
    else if (what === 'left') n.s = Math.max(-c.startBeat, Math.round((n.s - 1) * 100) / 100);
    else if (what === 'right') n.s = Math.round((n.s + 1) * 100) / 100;
    else if (what === 'up') n.p = clamp(n.p + 1, 0, 127);
    if (what !== 'del' && c.startBeat + c.lengthBeats < c.startBeat + n.s + n.d)
      c.lengthBeats = Math.ceil((n.s + n.d) / bpb()) * bpb();
  }, { type: 'notes', trackId });
  if (what === 'del') selNote = null;
  roll(true);
}

// Piano: the shared keyboard on the selected sound. Built once; render() only refreshes
// the scale highlight, so a finger mid-chord is never disturbed by an autosave re-render.
function piano() {
  if (pianoKb) { pianoKb.refresh(); syncRecBtn(); return; }
  pianoKb = createKeyboard({
    id: 'phone', whitePx: 52,   // [UX] >=48px touch width on the A32 startOctave: pianoOct,
    getScale: () => S.project ? ({ key: S.project.key, scale: S.project.scale }) : ({ key: 'C', scale: 'major' }),   // keyboard can mount before the tape loads
    onNoteOn: (m, vel) => { if (padTrack) { if (S.ctx.state !== 'running') S.ctx.resume(); api.keyOn(padTrack, m, vel); } },
    onNoteOff: m => { if (padTrack) api.keyOff(padTrack, m); },
  });
  $('ph-piano-mount').append(pianoKb.el);
  syncRecBtn();
}
function syncRecBtn(st) {
  const state = st && typeof st.rec === 'boolean' ? st : api?.recState?.();
  if (!state) return;
  const label = state.rec   // short: the status line above explains; a long label bursts the 4-button grid
    ? (state.counting ? '● Get ready…' : `● ${state.notes || 0} notes · finish`)
    : '● Record';
  [['ph-rec'], ['ph-pads-rec']].forEach(([id]) => { const btn = $(id); if (!btn) return;
    btn.setAttribute('aria-pressed', String(!!state.rec)); btn.textContent = label; btn.classList.toggle('recording', !!state.rec); });
  if (state.rec) recStatus(state.counting
    ? 'Get ready — listen for the clicks, then play.'
    : 'Recording… play now. Tap Record again when you are done. Your notes land in Make.');
}

// Sounds: favorites first, then Soft + Dark, then every other family behind one button.
// Tap a card = hear it AND it's on your tape, with a clear "play it now" next step.
function soundCard(d, family) {
  const favs = favorites();
  const existing = S.project?.tracks.find(t => t.instrument?.id === d.id);
  const blurb = d.blurb || DARK_BLURB[d.id] || '';
  const star = h('button', { class: 'ph-star ux-star' + (favs.has(d.id) ? ' on' : ''), type: 'button',
    style: { minWidth: '48px', minHeight: '48px' },
    'aria-pressed': String(favs.has(d.id)), 'aria-label': (favs.has(d.id) ? 'Unstar ' : 'Star ') + d.name,
    text: favs.has(d.id) ? '★' : '☆' });
  star.onclick = e => { e.stopPropagation(); toggleFavorite(d.id); soundsSig = ''; darkGrid(true); };
  const card = h('button', { class: 'key ph-dark-card' + (existing ? ' on' : ''), type: 'button',
    'aria-label': existing ? `${d.name}, already on your tape, tap to hear it and play it` : `Add ${d.name} to your tape and hear it` },
    h('strong', { text: d.name }), h('span', { text: blurb + (existing ? ' · ✓ on your tape' : '') }));
  card.onclick = () => {
    if (S.ctx.state !== 'running') S.ctx.resume();
    const t = existing || api.addTrackInst?.(d.id) || api.addDarkTrack?.(d.id);
    if (!t) return;
    padTrack = t.id; rollTrack = t.id;
    const root = scaleRun(S.project.key, S.project.scale, 4, 1)[0];
    api.keyOn(t.id, root, 0.8, { noRec: true }); setTimeout(() => api.keyOff(t.id, root), 1800);
    const st = $('ph-sound-status');
    st.hidden = false;
    st.textContent = existing ? `${d.name} is on your tape and ready on the Piano.` : `✓ ${d.name} is on your tape now. That's how it sounds.`;
    $('ph-sound-play').hidden = false;
    $('ph-sound-play').textContent = `Play ${d.name} on the Piano →`;
    soundsSig = ''; render();
  };
  return h('div', { class: 'ph-card-cell' }, card, star);
}
function darkGrid(force = false) {
  const el = $('ph-sound-sections'); if (!el || !S.engine) return;
  const sig = [soundQuery, soundFavOnly, showAllSounds, [...favorites()].sort().join(','),
    (S.project?.tracks || []).map(t => t.instrument?.id).join(',')].join('|');
  if (!force && sig === soundsSig) return; soundsSig = sig;
  el.textContent = ''; $('ph-more-sections').textContent = '';
  const q = soundQuery.trim().toLowerCase(), favs = favorites();
  const match = d => (!soundFavOnly || favs.has(d.id)) &&
    (!q || [d.name, d.region || '', d.blurb || DARK_BLURB[d.id] || '', ...(d.tags || []), ...(d.presets || []).map(p => p.name)].join(' ').toLowerCase().includes(q));
  const section = (parent, label, items) => {
    if (!items.length) return 0;
    const grid = h('div', { class: 'ph-dark-grid' });
    items.forEach(d => grid.append(soundCard(d, label)));
    parent.append(h('h3', { class: 'ph-family', text: label }), grid);
    return items.length;
  };
  let shown = 0;
  if (!q && !soundFavOnly && favs.size)
    shown += section(el, '★ Your starred sounds', (S.engine.instruments || []).filter(d => favs.has(d.id)));
  for (const family of ['Soft Ambient', 'Dark Ambient'])
    shown += section(el, family, (S.engine.instruments || []).filter(d => d.region === family && match(d)));
  if (showAllSounds || q) {
    const others = [...new Set((S.engine.instruments || []).map(d => d.region || 'More sounds'))]
      .filter(f => f !== 'Soft Ambient' && f !== 'Dark Ambient');
    for (const family of others)
      shown += section($('ph-more-sections'), family || 'More sounds',
        (S.engine.instruments || []).filter(d => (d.region || 'More sounds') === family && match(d)));
  }
  $('ph-more-sections').hidden = !(showAllSounds || q);
  if (!shown) el.append(h('p', { class: 'ph-note', text: soundFavOnly && !favs.size
    ? 'No starred sounds yet. Tap ☆ on any sound to keep it here.'
    : `Nothing matches “${soundQuery}”. Try felt, choir, rain, bell…` }));
}

export function phoneFrame({ beat, dt, level, playing, frac }) {
  deck.draw({ playing, frac: clamp(frac, 0, 1), level, analyser: S.engine?.analyser, dt, still: matchMedia('(prefers-reduced-motion: reduce)').matches });
  $('ph-time').textContent = fmtTime(beat * 60 / (S.project?.bpm || 70));
  $('ph-bar').style.width = clamp(beat / songBeats(), 0, 1) * 100 + '%';
  const lab = $('ph-play-label');
  if (lab) lab.textContent = playing ? 'Pause' : 'Play';
  // Make: light up the column that's playing (only when the beat changes, cheap on a phone)
  if (curTab === 'ph-make-tab' && playing) {
    const b = Math.floor(beat);
    if (b !== lastBeatCell) {
      lastBeatCell = b;
      document.querySelectorAll('#ph-roll .ux-now').forEach(c => c.classList.remove('ux-now'));
      document.querySelectorAll(`#ph-roll [data-beat="${b}"]`).forEach(c => c.classList.add('ux-now'));
    }
  }
}
