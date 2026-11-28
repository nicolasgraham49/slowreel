// app.js — boot, the phone gate (behavior copied from the live build), worlds, river/tape
// transport, your sounds, exports, studio wiring, and verification hooks.
import { Engine, DEFAULT_MIX } from './engine.js';
import { SYNTHS, INSTRUMENTS } from './instruments.js';
import { playNote, Cloud } from './player.js';
import { WORLDS, worldById } from './worlds.js';
import { Driver, progById, loopBeats } from './sequencer.js';
import { PROGRESSIONS, MODES, KEYS, scaleMidis, keyPc } from './theory.js';
import { renderTape, renderSlowedTape, freezeChordBuffer, download } from './exporter.js';
import { encodeWAV, encodeMP3, normalizeLUFS, measureLUFS, slowedReverb, stretchBuffer, reverseReverb } from './melt.js';
import { Roll } from './roll.js';
const $ = id => document.getElementById(id);
const toast = msg => { const t = $('toast'); t.textContent = msg; t.classList.add('show'); setTimeout(() => t.classList.remove('show'), 3200); };

// ---------------------------------------------------------------- phone gate
// Slowreel is PC only: a phone (coarse pointer + small screen) gets a calm "open this on your
// computer" screen and never starts the audio engine. ?device=phone|pc overrides (tests).
const PC_ONLY_SCREEN = (() => {
  try {
    const q = new URLSearchParams(location.search).get('device'); if (q === 'phone' || q === 'pc') return q === 'phone';
    const coarse = matchMedia('(pointer: coarse)').matches, small = Math.min(screen.width || innerWidth, screen.height || innerHeight) < 600;
    return coarse && small;
  } catch { return false; }
})();
if (PC_ONLY_SCREEN) {
  document.documentElement.classList.add('pc-only');
  $('pconly').hidden = false;
  const cv = $('pc-reels'), c = cv.getContext('2d');
  const draw = () => { // two resting reels, drawn once — no engine, no animation loop
    c.clearRect(0, 0, cv.width, cv.height);
    [[95, 85], [205, 85]].forEach(([x, y]) => {
      c.beginPath(); c.arc(x, y, 52, 0, 7); c.fillStyle = '#4a3421'; c.fill();
      c.beginPath(); c.arc(x, y, 44, 0, 7); c.fillStyle = '#f3dfba'; c.fill();
      for (let i = 0; i < 3; i++) { const a = i * 2.1 + 0.5; c.beginPath(); c.arc(x + Math.cos(a) * 24, y + Math.sin(a) * 24, 9, 0, 7); c.fillStyle = '#4a3421'; c.fill(); }
      c.beginPath(); c.arc(x, y, 7, 0, 7); c.fillStyle = '#c9962e'; c.fill();
    });
  };
  requestAnimationFrame(draw);
} else { boot(); }

function boot() {
  // ---------------------------------------------------------------- state
  const SONGS = [
    ['after-the-storm', 'After the Storm'], ['ballet-of-life', 'Ballet of Life'], ['hopeful-romantic', 'Hopeful Romantic'],
    ['i-am-with-you-always', 'I Am With You Always'], ['ill-never-leave-you', "I'll Never Leave You"],
    ['infinite-love', 'Infinite Love'], ['nature-of-love', 'Nature of Love'], ['sleepy-rain', 'Sleepy Rain'],
  ];
  let actx = null, eng = null, driver = null;
  let cfg = null, worldId = 'first-light';
  let mixState = { ...DEFAULT_MIX }; // mixer percents + Breathe; session-only, rides into exports
  const rollModel = { notes: [] };
  let selInst = 'violin-lead';
  let roll = null;
  const clouds = new Set(); const held = new Map();
  // live record state: QWERTY notes captured into the roll while a driver runs
  let recording = false; const recHeld = new Map(); let recTimer = null;
  let songCache = new Map();

  function applyWorld(w) {
    worldId = w.id;
    cfg = { key: w.key, mode: w.mode, bpm: w.bpm, progression: w.progression, chordBars: 4, seed: 7,
      pad: w.pad, lead: w.lead, strings: w.strings, piano: w.piano, pluck: w.pluck, drone: w.drone,
      texture: w.texture, space: w.space, melt: w.melt, crackle: w.crackle };
    document.querySelectorAll('.world').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.id === w.id)));
    $('melt').value = Math.round(cfg.melt * 100); $('space').value = cfg.space; $('crackle').checked = cfg.crackle;
    syncStudio();
    if (eng) applyFx();
    if (roll) roll.resize();
  }
  function applyFx() {
    eng.setBpm(cfg.bpm); eng.setSpace(cfg.space); eng.setMelt(cfg.melt);
    eng.setCrackle(cfg.crackle, -28); eng.setTexture(cfg.texture, -26);
    $('melt').value = Math.round(cfg.melt * 100); $('space').value = cfg.space; $('crackle').checked = cfg.crackle;
  }
  function ensureAudio() {
    if (eng) { if (actx.state === 'suspended') actx.resume(); return true; }
    try {
      actx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'playback' });
      eng = new Engine(actx); applyFx(); eng.setMix(mixState, true);
      const loop = () => { if (eng) $('meter-fill').style.width = Math.min(100, eng.level().rms * 520) + '%'; requestAnimationFrame(loop); };
      requestAnimationFrame(loop);
      return true;
    } catch (e) { toast('Audio could not start: ' + e.message); return false; }
  }
  function stopAll() {
    finishCapture(); // stopping playback ends any live capture, closing held notes
    if (driver) { driver.stop(); driver = null; }
    clouds.forEach(cl => cl.stop()); clouds.clear();
    stopSong();
    held.forEach(h => { try { h.stop(actx.currentTime); } catch {} }); held.clear();
    $('btn-river').classList.remove('on'); $('btn-tape').classList.remove('on');
  }
  function startDriver(endless) {
    if (!ensureAudio()) return;
    stopAll();
    driver = new Driver(eng, cfg, { rollNotes: endless ? [] : rollModel.notes, endless,
      onBeat: (beat, pass) => { if (roll) roll.setPlayStep(((pass * loopBeats(cfg)) + beat) * 4); } });
    driver.start();
    $(endless ? 'btn-river' : 'btn-tape').classList.add('on');
  }
  $('btn-river').onclick = () => startDriver(true);
  $('btn-tape').onclick = () => startDriver(false);
  $('btn-stop').onclick = () => { stopAll(); if (roll) roll.setPlayStep(-1); };

  // ---------------------------------------------------------------- live record
  // Press ● Record: if nothing is playing, the tape starts so there is always a clock.
  // Every QWERTY note played is then written into rollModel.notes at the driver's live
  // beat position (Driver.nowBeat, from the audio clock), quantized to the 16th grid and
  // wrapped within the pass; its length is the held duration in steps. Captured notes are
  // ordinary roll notes — "Play my tape" replays them and every export already includes
  // rollModel.notes. Toggling Record off, pressing Stop, or the tape ending on its own
  // all finish the capture and close any held note.
  const recBtns = [$('btn-rec'), $('btn-rec-roll')];
  function recLenSteps(downCtx) { return Math.max(1, Math.round((actx.currentTime - downCtx) / (60 / cfg.bpm) * 4)); }
  function updateRecBtns() {
    recBtns.forEach(b => { if (!b) return; b.classList.toggle('on', recording); b.setAttribute('aria-pressed', String(recording)); b.textContent = recording ? '● Recording — play your keys' : '● Record'; });
  }
  function finishCapture() {
    if (!recording) return;
    recording = false;
    if (recTimer) { clearInterval(recTimer); recTimer = null; }
    if (actx) recHeld.forEach(en => { en.note.len = recLenSteps(en.downCtx); });
    recHeld.clear();
    updateRecBtns();
    if (roll) roll.draw();
  }
  function recTick() {
    if (!recording) return;
    if (!driver || !driver.playing) { finishCapture(); return; } // the tape ended by itself
    if (recHeld.size) { recHeld.forEach(en => { en.note.len = recLenSteps(en.downCtx); }); if (roll) roll.draw(); }
  }
  function toggleRecord() {
    if (recording) { finishCapture(); toast('Record off — what you played is in the roll.'); return; }
    if (!ensureAudio()) return;
    if (!driver || !driver.playing) startDriver(false);
    recording = true; updateRecBtns();
    recTimer = setInterval(recTick, 100);
    toast('● Recording — play your QWERTY keys; your notes land in the piano roll.');
  }
  recBtns.forEach(b => { if (b) b.onclick = toggleRecord; });

  // ---------------------------------------------------------------- worlds + simple view
  const wbox = $('worlds');
  WORLDS.forEach(w => {
    const b = document.createElement('button');
    b.className = 'world'; b.dataset.id = w.id; b.setAttribute('aria-pressed', 'false');
    b.innerHTML = `<b>${w.name}</b><span>${w.tag}</span><span>${w.key} ${w.mode} · ${w.bpm} BPM</span>`;
    b.onclick = () => { applyWorld(w); toast(w.name + ' loaded — press Endless River'); };
    wbox.append(b);
  });
  $('melt').oninput = e => { cfg.melt = e.target.value / 100; if (eng) eng.setMelt(cfg.melt); };
  $('space').onchange = e => { cfg.space = e.target.value; if (eng) eng.setSpace(cfg.space); };
  $('crackle').onchange = e => { cfg.crackle = e.target.checked; if (eng) eng.setCrackle(cfg.crackle, -28); };
  $('view-simple-btn').onclick = () => setView(true);
  $('view-studio-btn').onclick = () => setView(false);
  function setView(simple) {
    $('view-simple').hidden = !simple; $('view-studio').hidden = simple;
    $('view-simple-btn').setAttribute('aria-pressed', String(simple));
    $('view-studio-btn').setAttribute('aria-pressed', String(!simple));
    if (!simple && roll) roll.resize();
  }

  // ---------------------------------------------------------------- your audio (songs + imports)
  let curSong = null;
  function stopSong() { if (curSong) { try { curSong.stop(); } catch {} curSong = null; } document.querySelectorAll('.song .play').forEach(b => b.textContent = '▶ Play'); }
  async function decodeURL(url) {
    if (!songCache.has(url)) { const r = await fetch(url); songCache.set(url, await (await ensureCtx()).decodeAudioData(await r.arrayBuffer())); }
    return songCache.get(url);
  }
  function ensureCtx() { ensureAudio(); return actx; }
  function audioItem(name, getBuffer, srcLabel) {
    const row = document.createElement('div'); row.className = 'song';
    row.innerHTML = `<span class="nm">${name}</span><span class="src">${srcLabel}</span>`;
    const mk = (label, cls = '') => { const b = document.createElement('button'); b.className = 'key sm ' + cls; b.textContent = label; row.append(b); return b; };
    const play = mk('▶ Play', 'play');
    play.onclick = async () => {
      if (!ensureAudio()) return;
      if (curSong) { stopSong(); return; }
      const buf = await getBuffer();
      const s = actx.createBufferSource(); s.buffer = buf; s.loop = true;
      s.connect(eng.strip({ chorus: 0.15, reverb: 0.45, delay: 0.05 }).input); s.start();
      curSong = s; play.textContent = '■ Stop';
    };
    const cloud = mk('☁ Cloud');
    cloud.onclick = async () => {
      if (!ensureAudio()) return;
      const buf = await getBuffer();
      const cl = new Cloud(eng, buf, { gain: 0.55 }); clouds.add(cl);
      cloud.textContent = '☁ Clouding… (Stop ends it)'; cloud.classList.add('on');
    };
    const stretch = mk('≈ Stretch 4×');
    stretch.onclick = async () => {
      if (!ensureAudio()) return;
      stretch.textContent = '≈ Stretching…';
      const buf = await getBuffer();
      const st = stretchBuffer(actx, buf, 4);
      const s = actx.createBufferSource(); s.buffer = st; s.loop = true;
      s.connect(eng.strip({ chorus: 0.2, reverb: 0.6, delay: 0.1 }).input); s.start();
      stopSong(); curSong = s; stretch.textContent = '≈ Stretch 4×';
      toast('Stretched — a pad in the key of ' + name);
    };
    const rev = mk('↩ Reverse swell');
    rev.onclick = async () => {
      if (!ensureAudio()) return;
      rev.textContent = '↩ Rendering…';
      try {
        const buf = await getBuffer();
        const wet = await reverseReverb(actx, buf, eng.irs.cathedral, 0.55);
        const norm = await normalizeLUFS(actx, wet, -15);
        download(encodeWAV(norm.buffer), name.replace(/[^\w\- ]/g, '') + ' (reverse swell).wav');
      } catch (e) { toast('Reverse swell failed: ' + e.message); }
      rev.textContent = '↩ Reverse swell';
    };
    const slowed = mk('↓ Slowed + Reverb');
    slowed.onclick = async () => {
      if (!ensureAudio()) return;
      slowed.textContent = '↓ Rendering…';
      try {
        const buf = await getBuffer();
        const wet = await slowedReverb(actx, buf, 0.84, eng.irs.cathedral);
        const norm = await normalizeLUFS(actx, wet, -15);
        download(encodeWAV(norm.buffer), name.replace(/[^\w\- ]/g, '') + ' (slowed + reverb).wav');
      } catch (e) { toast('Slowed render failed: ' + e.message); }
      slowed.textContent = '↓ Slowed + Reverb';
    };
    return row;
  }
  const sbox = $('songs');
  SONGS.forEach(([file, name]) => sbox.append(audioItem(name, () => decodeURL('audio/' + file + '.mp3'), 'your song')));
  $('btn-import').onclick = () => $('file-import').click();
  $('file-import').onchange = async e => {
    if (!ensureAudio()) return;
    for (const f of e.target.files) {
      const buf = await actx.decodeAudioData(await f.arrayBuffer());
      $('imports').append(audioItem(f.name.replace(/\.[^.]+$/, ''), async () => buf, 'your recording'));
    }
    toast('Your recording is in — cloud it, stretch it, slow it.');
  };
  $('btn-freeze').onclick = async () => {
    if (!ensureAudio()) return;
    $('freeze-status').textContent = 'Freezing…';
    const buf = await freezeChordBuffer(cfg, 0, mixState);
    const cl = new Cloud(eng, buf, { gain: 0.6 }); clouds.add(cl);
    $('freeze-status').textContent = 'Frozen — the chord is now a cloud. Stop ends it.';
  };

  // ---------------------------------------------------------------- exports
  const busy = (on, msg) => { $('exp-status').textContent = on ? msg : ''; };
  async function exportTape(kind) {
    if (!ensureAudio()) return;
    busy(true, 'Rendering your tape…');
    try {
      if (kind === 'slowed') {
        const rate = parseFloat($('slow-rate').value);
        const buf = await renderSlowedTape(cfg, rate, 1, rollModel.notes, mixState);
        download(encodeWAV(buf), `slowreel-${worldId}-slowed.wav`);
      } else {
        const raw = await renderTape(cfg, 1, rollModel.notes, mixState);
        const norm = await normalizeLUFS(actx, raw, -15);
        if (kind === 'wav') download(encodeWAV(norm.buffer), `slowreel-${worldId}.wav`);
        else download(encodeMP3(norm.buffer), `slowreel-${worldId}.mp3`);
        busy(true, `Rendered at ${norm.fromLUFS.toFixed(1)} LUFS → normalized to −15 LUFS (${norm.gainDb >= 0 ? '+' : ''}${norm.gainDb.toFixed(1)} dB).`);
        return;
      }
      busy(false);
    } catch (e) { busy(true, 'Export failed: ' + e.message); }
  }
  $('exp-wav').onclick = () => exportTape('wav');
  $('exp-mp3').onclick = () => exportTape('mp3');
  $('exp-slowed').onclick = () => exportTape('slowed');
  $('exp-video').onclick = async () => {
    if (!ensureAudio()) return;
    busy(true, 'Recording video — the tape plays once…');
    try {
      const cv = document.createElement('canvas'); cv.width = 960; cv.height = 540;
      const c2 = cv.getContext('2d');
      const stream = cv.captureStream(30);
      const dest = actx.createMediaStreamDestination(); eng.master.connect(dest);
      const mix = new MediaStream([...stream.getVideoTracks(), ...dest.stream.getAudioTracks()]);
      const rec = new MediaRecorder(mix, { mimeType: 'video/webm' });
      const chunks = []; rec.ondataavailable = e => chunks.push(e.data);
      const durMs = loopBeats(cfg) * (60 / cfg.bpm) * 1000;
      const t0 = performance.now();
      const draw = () => {
        const p = (performance.now() - t0) / durMs, tt = performance.now() / 1000;
        const gr = c2.createLinearGradient(0, 0, 960, 540);
        gr.addColorStop(0, '#f9efdb'); gr.addColorStop(0.55, '#f0d3a0'); gr.addColorStop(1, '#dd9d88');
        c2.fillStyle = gr; c2.fillRect(0, 0, 960, 540);
        for (let i = 0; i < 5; i++) { const x = (Math.sin(tt * 0.11 + i * 1.7) * 0.5 + 0.5) * 960, y = 120 + i * 70 + Math.cos(tt * 0.07 + i) * 22;
          const rg = c2.createRadialGradient(x, y, 4, x, y, 130); rg.addColorStop(0, 'rgba(255,246,220,0.75)'); rg.addColorStop(1, 'rgba(255,246,220,0)');
          c2.fillStyle = rg; c2.beginPath(); c2.arc(x, y, 130, 0, 7); c2.fill(); }
        c2.save(); c2.translate(480, 250); c2.scale(3.1, 3.1); // fox heart
        c2.beginPath(); c2.moveTo(0, 12); c2.bezierCurveTo(-16, 0, -11, -13, 0, -6); c2.bezierCurveTo(11, -13, 16, 0, 0, 12);
        c2.fillStyle = 'rgba(201,111,74,0.9)'; c2.fill();
        c2.beginPath(); c2.moveTo(-13, -8); c2.lineTo(-16, -17); c2.lineTo(-7, -12); c2.closePath(); c2.fill();
        c2.beginPath(); c2.moveTo(13, -8); c2.lineTo(16, -17); c2.lineTo(7, -12); c2.closePath(); c2.fill(); c2.restore();
        c2.fillStyle = '#4a3421'; c2.textAlign = 'center';
        c2.font = '600 34px Georgia'; c2.fillText(worldById(worldId).name, 480, 440);
        c2.font = '20px Georgia'; c2.fillText('nicofoxheart', 480, 472);
        c2.fillStyle = 'rgba(74,52,33,0.5)'; c2.fillRect(330, 500, 300 * Math.min(1, p), 4);
        if (p < 1.02) requestAnimationFrame(draw);
      };
      draw(); rec.start(250); startDriver(false);
      rec.onstop = () => { download(new Blob(chunks, { type: 'video/webm' }), `slowreel-${worldId}.webm`); busy(false); };
      setTimeout(() => { if (rec.state !== 'inactive') rec.stop(); }, durMs + 1200);
    } catch (e) { busy(true, 'Video failed: ' + e.message); }
  };

  // ---------------------------------------------------------------- studio
  const keySel = $('sel-key'), modeSel = $('sel-mode'), progSel = $('sel-prog');
  KEYS.forEach(k => keySel.append(new Option(k, k)));
  Object.entries(MODES).forEach(([id, m]) => modeSel.append(new Option(m.name, id)));
  PROGRESSIONS.forEach(p => progSel.append(new Option(p.name, p.id)));
  function syncStudio() {
    keySel.value = cfg.key; modeSel.value = cfg.mode; progSel.value = cfg.progression;
    $('bpm').value = cfg.bpm; $('sel-bars').value = String(cfg.chordBars); $('sel-texture').value = cfg.texture;
    $('ly-pad').checked = !!cfg.pad; $('ly-strings').checked = cfg.strings; $('ly-piano').checked = cfg.piano;
    $('ly-pluck').checked = cfg.pluck; $('ly-drone').checked = cfg.drone;
  }
  const upd = () => { if (eng) applyFx(); if (roll) roll.resize(); };
  keySel.onchange = () => { cfg.key = keySel.value; upd(); };
  modeSel.onchange = () => { cfg.mode = modeSel.value; upd(); };
  progSel.onchange = () => { cfg.progression = progSel.value; upd(); };
  $('bpm').onchange = e => { cfg.bpm = Math.min(100, Math.max(50, +e.target.value || 72)); if (eng) eng.setBpm(cfg.bpm); };
  $('sel-bars').onchange = e => { cfg.chordBars = +e.target.value; upd(); };
  $('sel-texture').onchange = e => { cfg.texture = e.target.value; if (eng) eng.setTexture(cfg.texture, -26); };
  $('ly-pad').onchange = e => { cfg.pad = e.target.checked ? worldById(worldId).pad : null; };
  $('ly-strings').onchange = e => { cfg.strings = e.target.checked; };
  $('ly-piano').onchange = e => { cfg.piano = e.target.checked; };
  $('ly-pluck').onchange = e => { cfg.pluck = e.target.checked; };
  $('ly-drone').onchange = e => { cfg.drone = e.target.checked; };
  // ---------------------------------------------------------------- mixer
  // Sliders write straight into the live engine (audible mid-playback, no
  // restart) and into mixState, which every export render applies — so what he
  // hears is what the WAV/MP3 gets. Session-only: a reload returns to the
  // staged defaults in engine.js DEFAULT_MIX.
  const mixRows = document.querySelectorAll('#mixer input[type="range"]');
  function syncMixer() { mixRows.forEach(r => { r.value = mixState[r.dataset.layer]; r.nextElementSibling.textContent = Math.round(mixState[r.dataset.layer]) + '%'; }); }
  mixRows.forEach(r => { r.oninput = () => { mixState[r.dataset.layer] = +r.value; r.nextElementSibling.textContent = r.value + '%'; if (eng) eng.setMix(mixState, true); }; });
  syncMixer();
  const ilist = $('inst-list');
  INSTRUMENTS.forEach(({ id, name }) => {
    const b = document.createElement('button'); b.className = 'key sm'; b.textContent = name;
    b.setAttribute('aria-pressed', String(id === selInst));
    b.onclick = () => { selInst = id; document.querySelectorAll('#inst-list .key').forEach(x => x.setAttribute('aria-pressed', 'false')); b.setAttribute('aria-pressed', 'true'); audition(id); };
    ilist.append(b);
  });
  function audition(id) { if (!ensureAudio()) return; const t = actx.currentTime + 0.03; playNote(eng, id, 60, 0.5, t, 1.6); playNote(eng, id, 64, 0.44, t + 0.18, 1.6); playNote(eng, id, 67, 0.44, t + 0.36, 2.2); }
  const KEYMAP = 'awsedftgyhujkolp;';
  addEventListener('keydown', e => {
    if (e.repeat || e.target.matches('input,select,textarea')) return;
    const i = KEYMAP.indexOf(e.key.toLowerCase()); if (i < 0 || !ensureAudio()) return;
    const scale = scaleMidis(keyPc(cfg.key), cfg.mode, 60, 84);
    const m = scale[Math.min(i, scale.length - 1)]; if (m == null) return;
    held.set(e.key, playNote(eng, selInst, m, 0.55, actx.currentTime + 0.01, null));
    if (recording && driver && driver.playing && !recHeld.has(e.key)) {
      const total = loopBeats(cfg);
      const step = Math.round((Math.max(0, driver.nowBeat()) % total) * 4) % (total * 4);
      const liveNotes = new Set([...recHeld.values()].map(en => en.note));
      for (let j = rollModel.notes.length - 1; j >= 0; j--) { // re-recording the same note replaces it
        const n = rollModel.notes[j];
        if (n.step === step && n.midi === m && n.inst === selInst && !liveNotes.has(n)) rollModel.notes.splice(j, 1);
      }
      const note = { step, midi: m, len: 1, inst: selInst };
      rollModel.notes.push(note);
      recHeld.set(e.key, { note, downCtx: actx.currentTime });
      if (roll) roll.draw();
    }
  });
  addEventListener('keyup', e => {
    const h = held.get(e.key); if (h) { h.stop(actx.currentTime); held.delete(e.key); }
    const en = recHeld.get(e.key);
    if (en) { en.note.len = recLenSteps(en.downCtx); recHeld.delete(e.key); if (roll) roll.draw(); }
  });
  const hp = new URLSearchParams(location.hash.slice(1));
  applyWorld(worldById(hp.get('w') || 'first-light'));
  if (hp.get('view') === 'studio') setView(false);
  roll = new Roll($('roll'), rollModel, () => cfg, () => $('sel-roll-inst').value);
  $('btn-clear-roll').onclick = () => { rollModel.notes = []; roll.draw(); };
  window.__roll = roll;


  // ---------------------------------------------------------------- verification hooks
  window.__slowreel = {
    ready: true, pcOnly: false,
    async testNote(instId, midi = 60, dur = 1.8) {
      const off = new OfflineAudioContext(2, Math.ceil((dur + 3) * 48000), 48000);
      const e2 = new Engine(off); e2.setMelt(0.35);
      playNote(e2, instId, midi, 0.75, 0.05, dur);
      const buf = await off.startRendering();
      let pk = 0, sq = 0, n = 0;
      for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < d.length; i += 7) { pk = Math.max(pk, Math.abs(d[i])); sq += d[i] * d[i]; n++; } }
      return { peak: +pk.toFixed(4), rms: +Math.sqrt(sq / n).toFixed(5) };
    },
    async testTape() {
      const raw = await renderTape({ ...cfg, chordBars: 1 }, 1, []);
      let pk = 0, sq = 0, n = 0;
      for (let ch = 0; ch < 2; ch++) { const d = raw.getChannelData(ch); for (let i = 0; i < d.length; i += 7) { pk = Math.max(pk, Math.abs(d[i])); sq += d[i] * d[i]; n++; } }
      return { peak: +pk.toFixed(4), rms: +Math.sqrt(sq / n).toFixed(5), lufs: +measureLUFS(raw).toFixed(1), seconds: +raw.duration.toFixed(1) };
    },
    mix: () => ({ ...mixState }),
    setMix: m => { Object.assign(mixState, m); syncMixer(); if (eng) eng.setMix(mixState, true); },
    // Full layers-on tape render with an explicit mix (defaults to the live mixState).
    async testMix(over = {}, mix = null, notes = []) {
      const c2 = { key: 'A', mode: 'dorian', bpm: 70, progression: 'hope', chordBars: 2, seed: 7,
        pad: 'warm-pad', lead: 'violin-lead', strings: true, piano: true, pluck: true, drone: true,
        texture: 'room', space: 'hall', melt: 0.55, crackle: true, ...over };
      const raw = await renderTape(c2, 1, notes, mix || { ...mixState });
      let pk = 0, sq = 0, n = 0;
      for (let ch = 0; ch < 2; ch++) { const d = raw.getChannelData(ch); for (let i = 0; i < d.length; i++) { pk = Math.max(pk, Math.abs(d[i])); sq += d[i] * d[i]; n++; } }
      return { peak: +pk.toFixed(4), rms: +Math.sqrt(sq / n).toFixed(4), lufs: +measureLUFS(raw).toFixed(1) };
    },
    // The full export path exactly as the Export buttons run it: render with the
    // live mix, then normalize — returns the normalized LUFS and peak.
    async testExport() {
      const raw = await renderTape({ ...cfg, chordBars: 1 }, 1, rollModel.notes, mixState);
      const norm = await normalizeLUFS(ensureCtx(), raw, -15);
      let pk = 0; for (let ch = 0; ch < 2; ch++) { const d = norm.buffer.getChannelData(ch); for (let i = 0; i < d.length; i++) pk = Math.max(pk, Math.abs(d[i])); }
      return { lufs: +measureLUFS(norm.buffer).toFixed(2), peak: +pk.toFixed(3), gainDb: +norm.gainDb.toFixed(1) };
    },
    // Breathe proof rig: a long warm-pad chord with two short violin notes at
    // 3 s and 6 s, rendered at a given Breathe %. Returns 0.25 s windowed RMS so
    // the dip around the onsets can be measured (render lead-only / pad-only
    // variants to subtract the violin's own energy).
    async testDuck(breathePct, { lead = true, pad = true } = {}) {
      const off = new OfflineAudioContext(2, 10 * 48000, 48000);
      // Seed Math.random while the engine builds its IRs/noise, so separate
      // renders (mix vs lead-only) share identical rooms and can be subtracted.
      const realRandom = Math.random; let seed = 1234567;
      Math.random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
      const e2 = new Engine(off);
      Math.random = realRandom;
      e2.setMelt(0.3); e2.setSpace('hall');
      e2.applyMix({ ...DEFAULT_MIX, breathe: breathePct });
      if (pad) [48, 52, 55, 59].forEach(m => playNote(e2, 'warm-pad', m, 0.75, 0.1, 9.5));
      if (lead) { playNote(e2, 'violin-lead', 84, 0.9, 3.0, 0.25); playNote(e2, 'violin-lead', 81, 0.9, 6.0, 0.25); }
      const buf = await off.startRendering();
      const d0 = buf.getChannelData(0), d1 = buf.getChannelData(1), sr = buf.sampleRate, out = [];
      for (let s = 0; s + 0.25 <= buf.duration; s += 0.25) {
        let sq = 0, n = 0;
        for (let i = Math.floor(s * sr); i < Math.floor((s + 0.25) * sr); i += 3) { const v = (d0[i] + d1[i]) / 2; sq += v * v; n++; }
        out.push(+Math.sqrt(sq / n).toFixed(4));
      }
      return out;
    },
    cfg: () => cfg, worlds: WORLDS.map(w => w.id), instruments: INSTRUMENTS.map(i => i.id),
    play: (endless = true) => startDriver(endless), stop: () => stopAll(), level: () => (eng ? eng.level() : null),
    rollNotes: () => rollModel.notes.map(n => ({ ...n })),
    recState: () => ({ recording, playing: !!(driver && driver.playing), selInst }),
  };
}
