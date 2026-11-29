// app.js — boot, the phone gate (behavior copied from the live build), worlds, river/tape
// transport, your sounds, exports, studio wiring, and verification hooks.
import { Engine, DEFAULT_MIX } from './engine.js';
import { SYNTHS, INSTRUMENTS } from './instruments.js';
import { playNote, playTrackNote, Cloud } from './player.js';
import { WORLDS, worldById } from './worlds.js';
import { Driver, progById, loopBeats } from './sequencer.js';
import { PROGRESSIONS, MODES, KEYS, scaleMidis, keyPc } from './theory.js';
import { renderTape, renderSlowedTape, freezeChordBuffer, renderArrangement, download } from './exporter.js';
import { encodeWAV, encodeMP3, normalizeLUFS, measureLUFS, peakOf, slowedReverb, stretchBuffer, reverseReverb } from './melt.js';
import { Roll } from './roll.js';
import { defaultProject, deserializeProject, serializeProject, effectiveGain, ideaStarterNotes, StudioDriver, totalSteps, STEPS_PER_BAR, newTrack } from './studio.js';
import { Lane, INST_COLORS } from './lane.js';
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
  // studio (arrangement) state — the DAW project, its transport and lanes
  let project = loadProjectState();
  let studioDriver = null, studioRec = false, stPosTimer = null, selTrackId = null;
  const stRecHeld = new Map();
  const lanes = new Map(); // track id -> Lane
  const userAudio = []; // {id, name, buffer, bytes, persisted} — his imported recordings
  const clipDur = new Map(); // clip src -> decoded seconds
  let saveTimer = null;

  function applyWorld(w) {
    worldId = w.id;
    cfg = { key: w.key, mode: w.mode, bpm: w.bpm, progression: w.progression, chordBars: 4, seed: 7,
      pad: w.pad, lead: w.lead, strings: w.strings, piano: w.piano, pluck: w.pluck, drone: w.drone,
      texture: w.texture, space: w.space, melt: w.melt, crackle: w.crackle };
    document.querySelectorAll('.world').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.id === w.id)));
    $('melt').value = Math.round(cfg.melt * 100); $('space').value = cfg.space; $('crackle').checked = cfg.crackle;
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
    haltStudio();
    stopAll();
    driver = new Driver(eng, cfg, { rollNotes: endless ? [] : rollModel.notes, endless,
      onBeat: (beat, pass) => { if (roll) roll.setPlayStep(((pass * loopBeats(cfg)) + beat) * 4); } });
    driver.start();
    $(endless ? 'btn-river' : 'btn-tape').classList.add('on');
  }
  $('btn-river').onclick = () => startDriver(true);
  $('btn-tape').onclick = () => startDriver(false);
  $('btn-stop').onclick = () => { haltStudio(); stopAll(); if (roll) roll.setPlayStep(-1); };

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
    if (!simple) renderTracks();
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
      const entry = registerImport(f.name.replace(/\.[^.]+$/, ''), await f.arrayBuffer());
      entry.buffer = await actx.decodeAudioData(entry.bytes.slice(0));
      $('imports').append(audioItem(entry.name, async () => entry.buffer, 'your recording'));
      persistImport(entry);
    }
    renderTracks();
    toast('Your recording is in — cloud it, stretch it, slow it, or place it on a studio audio track.');
  };
  restoreImports();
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

  // ---------------------------------------------------------------- the studio (DAW)
  // A BandLab-style arrangement: empty tracks and a timeline. Play plays HIS
  // notes and clips — silence if the tracks are empty. The project autosaves
  // to localStorage on every change and restores on reload.
  function loadProjectState() {
    try {
      const raw = localStorage.getItem('slowreel-studio-v1');
      if (raw) { const p = deserializeProject(JSON.parse(raw)); if (p) return p; }
    } catch {}
    return defaultProject();
  }
  function saveProject() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { try { localStorage.setItem('slowreel-studio-v1', JSON.stringify(serializeProject(project))); } catch {} }, 200);
  }
  // ---- imported recordings registry (his audio is the only "sample" source)
  function b64encode(buf) {
    const bytes = new Uint8Array(buf); let s = '';
    for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768));
    return btoa(s);
  }
  function b64decode(b64) {
    const s = atob(b64), bytes = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
    return bytes.buffer;
  }
  function registerImport(name, arrayBuffer) {
    const entry = { id: 'u' + Date.now().toString(36) + userAudio.length, name, buffer: null, bytes: arrayBuffer, persisted: false };
    userAudio.push(entry);
    return entry;
  }
  function persistImport(entry) { // small recordings ride along in localStorage as WAV; big ones stay session-only
    try {
      const wav = encodeWAV(entry.buffer);
      if (wav.size > 3_500_000) return;
      wav.arrayBuffer().then(ab => {
        try {
          const all = JSON.parse(localStorage.getItem('slowreel-imports-v1') || '[]');
          all.push({ id: entry.id, name: entry.name, b64: b64encode(ab) });
          localStorage.setItem('slowreel-imports-v1', JSON.stringify(all));
          entry.persisted = true;
        } catch {}
      });
    } catch {}
  }
  function restoreImports() {
    try {
      (JSON.parse(localStorage.getItem('slowreel-imports-v1') || '[]')).forEach(rec => {
        const entry = { id: rec.id, name: rec.name, buffer: null, bytes: b64decode(rec.b64), persisted: true };
        userAudio.push(entry);
        $('imports').append(audioItem(entry.name, async () => { if (!entry.buffer) entry.buffer = await ensureCtx().decodeAudioData(entry.bytes.slice(0)); return entry.buffer; }, 'your recording'));
      });
    } catch {}
  }
  // ---- clip buffers: songs decode through the shared cache; imports decode on demand
  async function getClipBuffer(src) {
    if (src.startsWith('song:')) return decodeURL('audio/' + src.slice(5) + '.mp3');
    if (src.startsWith('imp:')) {
      const en = userAudio.find(u => 'imp:' + u.id === src);
      if (!en) return null;
      if (!en.buffer) en.buffer = await ensureCtx().decodeAudioData(en.bytes.slice(0));
      return en.buffer;
    }
    return null;
  }
  function clipBufferSync(src) {
    if (src.startsWith('song:')) return songCache.get('audio/' + src.slice(5) + '.mp3') || null;
    const en = userAudio.find(u => 'imp:' + u.id === src);
    return en ? en.buffer : null;
  }
  function clipMissing(t) { return !!t.clip && t.clip.src.startsWith('imp:') && !userAudio.some(u => 'imp:' + u.id === t.clip.src); }
  function clipStepsFor(t) {
    if (!t.clip) return null;
    let dur = clipDur.get(t.clip.src);
    if (dur == null) {
      if (actx) getClipBuffer(t.clip.src).then(b => { if (b) { clipDur.set(t.clip.src, b.duration); drawLane(t.id); } }).catch(() => {});
      return null;
    }
    return (dur / t.clip.rate) / ((60 / project.bpm) / 4);
  }
  async function preloadClipBuffers() {
    const m = new Map();
    for (const t of project.tracks) {
      if (t.kind === 'audio' && t.clip) {
        const b = await getClipBuffer(t.clip.src).catch(() => null);
        if (b) { m.set(t.clip.src, b); clipDur.set(t.clip.src, b.duration); }
      }
    }
    return m;
  }
  // ---- lanes + track panels
  const laneEnv = { getProject: () => project, onChange: () => saveProject(),
    clipSteps: t => clipStepsFor(t), clipMissing: t => clipMissing(t), audioTap: (t, bar) => audioTap(t, bar) };
  function drawLane(id) { const l = lanes.get(id); if (l) l.draw(); }
  function audioTap(t, bar) {
    const src = t.uiSrc || ('song:' + SONGS[0][0]);
    const name = src.startsWith('song:') ? ((SONGS.find(s => 'song:' + s[0] === src) || [])[1] || src)
      : ((userAudio.find(u => 'imp:' + u.id === src) || {}).name || src);
    t.clip = { src, name, startBar: bar, rate: t.uiRate || 1 };
    if (actx) getClipBuffer(src).then(b => { if (b) { clipDur.set(src, b.duration); drawLane(t.id); } }).catch(() => {});
    saveProject(); drawLane(t.id);
    toast('Clip placed at bar ' + (bar + 1) + ' — drag it sideways to move it.');
  }
  function applyTrackGains() {
    if (!eng) return;
    project.tracks.forEach(t => { eng.setTrackGain(t.id, effectiveGain(project, t), true); eng.setTrackBed(t.id, !!t.bed); });
  }
  function syncStudioDeck() {
    $('st-key').value = project.key; $('st-mode').value = project.mode; $('st-bpm').value = project.bpm;
    $('st-bars').value = String(project.bars); $('st-prog').value = project.progression;
    $('st-space').value = project.space; $('st-melt').value = Math.round(project.melt * 100);
    $('st-loop').checked = project.loop.on;
    $('st-loop-start').value = project.loop.startBar + 1; $('st-loop-end').value = project.loop.endBar;
  }
  function renderTracks() {
    const box = $('tracks'); box.innerHTML = ''; lanes.clear();
    project.tracks.forEach(t => box.append(trackPanel(t)));
    syncStudioDeck();
  }
  function trackPanel(t) {
    const wrap = document.createElement('div');
    wrap.className = 'track' + (t.arm ? ' armed' : '') + (selTrackId === t.id ? ' selected' : '');
    const head = document.createElement('div'); head.className = 'track-head';
    const chip = document.createElement('button'); chip.className = 'tchip'; chip.title = 'Select track (QWERTY plays it)';
    chip.style.background = t.kind === 'audio' ? 'linear-gradient(135deg,#e8b34b,#c96f4a)' : (INST_COLORS[t.inst] || '#c9962e');
    chip.onclick = () => { selTrackId = t.id; renderTracks(); };
    head.append(chip);
    const nm = document.createElement('input'); nm.className = 'tname'; nm.value = t.name || ''; nm.placeholder = 'Track name'; nm.setAttribute('aria-label', 'Track name');
    nm.onchange = () => { t.name = nm.value; saveProject(); };
    head.append(nm);
    if (t.kind === 'inst') {
      const sel = document.createElement('select'); sel.className = 'tinst'; sel.setAttribute('aria-label', 'Instrument');
      INSTRUMENTS.forEach(({ id, name }) => sel.append(new Option(name, id)));
      sel.value = t.inst;
      sel.onchange = () => { t.inst = sel.value; saveProject(); renderTracks(); };
      head.append(sel);
    } else {
      const sel = document.createElement('select'); sel.className = 'tinst'; sel.setAttribute('aria-label', 'Clip source');
      SONGS.forEach(([f, name]) => sel.append(new Option('♪ ' + name, 'song:' + f)));
      userAudio.forEach(u => sel.append(new Option('● ' + u.name, 'imp:' + u.id)));
      sel.value = t.uiSrc || (t.clip ? t.clip.src : 'song:' + SONGS[0][0]); t.uiSrc = sel.value;
      sel.onchange = () => {
        t.uiSrc = sel.value;
        if (t.clip) { t.clip.src = sel.value; t.clip.name = sel.selectedOptions[0].textContent.replace(/^[♪●] /, ''); if (actx) getClipBuffer(t.clip.src).then(b => { if (b) { clipDur.set(t.clip.src, b.duration); drawLane(t.id); } }).catch(() => {}); }
        saveProject(); drawLane(t.id);
      };
      head.append(sel);
      const rate = document.createElement('select'); rate.className = 'trate'; rate.setAttribute('aria-label', 'Clip rate');
      [[1, '1×'], [0.92, '0.92×'], [0.84, '0.84× slowed'], [0.5, '0.5× half']].forEach(([v, l]) => rate.append(new Option(l, v)));
      rate.value = String(t.uiRate || (t.clip ? t.clip.rate : 1));
      rate.onchange = () => { t.uiRate = +rate.value; if (t.clip) t.clip.rate = +rate.value; saveProject(); drawLane(t.id); };
      head.append(rate);
    }
    const vol = document.createElement('input'); vol.type = 'range'; vol.className = 'tvol'; vol.min = 0; vol.max = 125; vol.value = t.vol;
    vol.setAttribute('aria-label', 'Track volume');
    const volB = document.createElement('b'); volB.className = 'tvolb'; volB.textContent = t.vol + '%';
    vol.oninput = () => { t.vol = +vol.value; volB.textContent = vol.value + '%'; applyTrackGains(); saveProject(); };
    head.append(vol, volB);
    const mkBtn = (label, cls, title, fn) => { const b = document.createElement('button'); b.className = 'key sm tbtn ' + cls; b.textContent = label; b.title = title; b.onclick = fn; head.append(b); return b; };
    const mB = mkBtn('M', t.mute ? 'on' : '', 'Mute', () => { t.mute = !t.mute; applyTrackGains(); saveProject(); renderTracks(); });
    const sB = mkBtn('S', t.solo ? 'on' : '', 'Solo', () => { t.solo = !t.solo; applyTrackGains(); saveProject(); renderTracks(); });
    if (t.kind === 'inst') {
      mkBtn('●', t.arm ? 'arm-on' : '', 'Arm for recording', () => {
        const was = t.arm; project.tracks.forEach(x => x.arm = false); t.arm = !was; selTrackId = t.id; saveProject(); renderTracks();
        if (t.arm) toast('“' + (t.name || 'Track') + '” armed — ● Record + Play, then play your keys.');
      });
      mkBtn('✦ Idea starter', '', 'Sketch editable notes from the chord progression', () => {
        t.notes = ideaStarterNotes(project, t); saveProject(); drawLane(t.id);
        toast('Idea sketched into “' + (t.name || 'Track') + '” — every note is yours to move or erase.');
      });
    }
    mkBtn('Bed', t.bed ? 'on' : '', 'Bed track: dips (Breathe) when other tracks speak', () => { t.bed = !t.bed; applyTrackGains(); saveProject(); renderTracks(); });
    if (t.kind === 'audio' && t.clip) mkBtn('✕ clip', '', 'Remove the clip', () => { t.clip = null; saveProject(); renderTracks(); });
    mkBtn('✕', '', 'Delete track', () => {
      project.tracks = project.tracks.filter(x => x.id !== t.id);
      if (selTrackId === t.id) selTrackId = null;
      saveProject(); renderTracks();
    });
    wrap.append(head);
    const lw = document.createElement('div'); lw.className = 'lanewrap';
    const cv = document.createElement('canvas'); cv.className = 'lane';
    lw.append(cv); wrap.append(lw);
    lanes.set(t.id, new Lane(cv, t, laneEnv));
    return wrap;
  }
  // ---- studio transport
  function applyStudioFx() { if (!eng) return; eng.setBpm(project.bpm); eng.setSpace(project.space); eng.setMelt(project.melt); }
  async function startStudio() {
    if (!ensureAudio()) return;
    haltStudio(); stopAll();
    await preloadClipBuffers();
    lanes.forEach(l => l.draw());
    applyStudioFx(); applyTrackGains();
    studioDriver = new StudioDriver(eng, project, { getBuffer: src => clipBufferSync(src) });
    studioDriver.start();
    $('st-play').classList.add('on');
    stPosTimer = setInterval(studioTick, 90);
  }
  function studioTick() {
    if (!studioDriver) return;
    if (!studioDriver.playing) { haltStudio(); return; } // the song ended on its own
    const s = Math.max(0, studioDriver.nowStep()); // a loop wrap shifts the clock anchor; never read negative
    lanes.forEach(l => l.setPlayStep(s));
    $('st-pos').textContent = 'bar ' + (Math.floor(s / STEPS_PER_BAR) + 1) + ' · beat ' + (Math.floor((s % STEPS_PER_BAR) / 4) + 1);
    if (studioRec) growStudioNotes();
  }
  function haltStudio() {
    finishStudioCapture();
    if (studioDriver) { studioDriver.stop(); studioDriver = null; }
    if (stPosTimer) { clearInterval(stPosTimer); stPosTimer = null; }
    lanes.forEach(l => l.setPlayStep(-1));
    const pb = $('st-play'); if (pb) pb.classList.remove('on');
    const pos = $('st-pos'); if (pos) pos.textContent = 'bar 1 · beat 1';
  }
  $('st-play').onclick = () => startStudio();
  $('st-stop').onclick = () => haltStudio();
  // ---- studio record: QWERTY capture into the ARMED track at the playhead
  function armedTrack() { return project.tracks.find(t => t.arm && t.kind === 'inst') || null; }
  function stLenSteps(downCtx) { return Math.max(1, Math.round((actx.currentTime - downCtx) / ((60 / project.bpm) / 4))); }
  function updateStRecBtn() {
    const b = $('st-rec'); if (!b) return;
    b.classList.toggle('on', studioRec); b.setAttribute('aria-pressed', String(studioRec));
    b.textContent = studioRec ? '● Recording — play your keys' : '● Record';
  }
  function finishStudioCapture() {
    if (!studioRec) return;
    studioRec = false;
    if (actx) stRecHeld.forEach(en => { en.note.len = stLenSteps(en.downCtx); });
    stRecHeld.clear(); updateStRecBtn();
    const t = armedTrack(); if (t) drawLane(t.id);
    saveProject();
  }
  function growStudioNotes() {
    if (!stRecHeld.size) return;
    stRecHeld.forEach(en => { en.note.len = stLenSteps(en.downCtx); });
    const t = armedTrack(); if (t) drawLane(t.id);
  }
  $('st-rec').onclick = async () => {
    if (studioRec) { finishStudioCapture(); toast('Record off — what you played is in the track.'); return; }
    const t = armedTrack();
    if (!t) { toast('Arm a track first — press ● on the track you want to record into.'); return; }
    if (!ensureAudio()) return;
    if (!studioDriver || !studioDriver.playing) await startStudio();
    studioRec = true; updateStRecBtn();
    toast('● Recording into “' + (t.name || 'Track') + '” — play your QWERTY keys.');
  };
  // ---- studio deck wiring
  const stKey = $('st-key'), stMode = $('st-mode'), stProg = $('st-prog');
  KEYS.forEach(k => stKey.append(new Option(k, k)));
  Object.entries(MODES).forEach(([id, m]) => stMode.append(new Option(m.name, id)));
  PROGRESSIONS.forEach(p => stProg.append(new Option(p.name, p.id)));
  [4, 6, 8, 12, 16, 24, 32].forEach(n => $('st-bars').append(new Option(n + ' bars', n)));
  const lanesResize = () => lanes.forEach(l => l.resize());
  stKey.onchange = () => { project.key = stKey.value; lanesResize(); saveProject(); };
  stMode.onchange = () => { project.mode = stMode.value; lanesResize(); saveProject(); };
  stProg.onchange = () => { project.progression = stProg.value; saveProject(); };
  $('st-bpm').onchange = e => { project.bpm = Math.min(100, Math.max(50, +e.target.value || 72)); e.target.value = project.bpm; if (eng) eng.setBpm(project.bpm); lanes.forEach(l => l.draw()); saveProject(); };
  $('st-bars').onchange = e => { project.bars = +e.target.value; project.loop.endBar = Math.min(project.loop.endBar, project.bars); lanesResize(); syncStudioDeck(); saveProject(); };
  $('st-space').onchange = e => { project.space = e.target.value; if (eng) eng.setSpace(project.space); saveProject(); };
  $('st-melt').oninput = e => { project.melt = e.target.value / 100; if (eng) eng.setMelt(project.melt); saveProject(); };
  const loopSync = () => {
    project.loop.on = $('st-loop').checked;
    project.loop.startBar = Math.max(0, Math.min(project.bars - 1, (+$('st-loop-start').value || 1) - 1));
    project.loop.endBar = Math.max(project.loop.startBar + 1, Math.min(project.bars, +$('st-loop-end').value || 4));
    $('st-loop-start').value = project.loop.startBar + 1; $('st-loop-end').value = project.loop.endBar;
    lanes.forEach(l => l.draw()); saveProject();
  };
  $('st-loop').onchange = loopSync; $('st-loop-start').onchange = loopSync; $('st-loop-end').onchange = loopSync;
  $('btn-add-inst').onclick = () => { const t = newTrack('inst', 'soft-keys', 'Track ' + (project.tracks.length + 1)); project.tracks.push(t); selTrackId = t.id; saveProject(); renderTracks(); };
  $('btn-add-audio').onclick = () => { const t = newTrack('audio', 'soft-keys', 'Audio ' + (project.tracks.length + 1)); project.tracks.push(t); selTrackId = t.id; saveProject(); renderTracks(); };
  $('btn-proj-new').onclick = () => {
    if (!confirm('Start a new project? Your current arrangement will be replaced (export it first if you want to keep it).')) return;
    haltStudio(); project = defaultProject(); selTrackId = null; saveProject(); renderTracks();
    toast('New project — empty tracks, your move.');
  };
  $('btn-proj-export').onclick = () => download(new Blob([JSON.stringify(serializeProject(project), null, 2)], { type: 'application/json' }), 'slowreel-project.json');
  $('btn-proj-import').onclick = () => $('file-proj').click();
  $('file-proj').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const p = deserializeProject(JSON.parse(await f.text()));
      if (!p) throw new Error('not a Slowreel project');
      haltStudio(); project = p; selTrackId = null; saveProject(); renderTracks();
      toast('Project imported.');
    } catch (err) { toast('Import failed: ' + err.message); }
    e.target.value = '';
  };
  // ---- studio exports: the whole arrangement, once through
  async function exportArrangement(kind) {
    if (!ensureAudio()) return;
    const st = $('st-exp-status'); st.textContent = 'Rendering your arrangement…';
    try {
      const buffers = await preloadClipBuffers();
      const raw = await renderArrangement(project, buffers, mixState);
      if (kind === 'slowed') {
        const wet = await slowedReverb(actx, raw, 0.84, eng.irs.cathedral);
        const norm = await normalizeLUFS(actx, wet, -15);
        download(encodeWAV(norm.buffer), 'slowreel-studio-slowed.wav');
      } else {
        const norm = await normalizeLUFS(actx, raw, -15);
        if (kind === 'wav') download(encodeWAV(norm.buffer), 'slowreel-studio.wav');
        else download(encodeMP3(norm.buffer), 'slowreel-studio.mp3');
      }
      st.textContent = 'Rendered — normalized to −15 LUFS.';
    } catch (err) { st.textContent = 'Export failed: ' + err.message; }
  }
  $('st-exp-wav').onclick = () => exportArrangement('wav');
  $('st-exp-mp3').onclick = () => exportArrangement('mp3');
  $('st-exp-slowed').onclick = () => exportArrangement('slowed');
  renderTracks();
  // ---- the 3D desk: glossy decks tilt gently toward the mouse. CSS 3D only,
  // and ONLY on decks that hold buttons/inputs — never on a panel holding a
  // canvas, so lane and roll pointer math stays pixel-exact. Off for reduced
  // motion and for touch pointers.
  (() => {
    try {
      if (matchMedia('(prefers-reduced-motion: reduce)').matches || matchMedia('(pointer: coarse)').matches) return;
      [document.querySelector('.brandbar'), $('studiodeck')].filter(Boolean).forEach(d => {
        d.style.transition = 'transform 0.3s ease-out'; d.style.willChange = 'transform';
        d.addEventListener('mousemove', e => {
          const r = d.getBoundingClientRect();
          const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
          d.style.transition = 'transform 0.08s ease-out';
          d.style.transform = 'rotateY(' + (x * 3.2).toFixed(2) + 'deg) rotateX(' + (-y * 3.2).toFixed(2) + 'deg)';
        });
        d.addEventListener('mouseleave', () => { d.style.transition = 'transform 0.35s ease-out'; d.style.transform = ''; });
      });
    } catch {}
  })();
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
    const inStudio = !$('view-studio').hidden;
    const kc = inStudio ? project : cfg; // the studio has its own key/mode; the tape uses the world's
    const scale = scaleMidis(keyPc(kc.key), kc.mode, 60, 84);
    const m = scale[Math.min(i, scale.length - 1)]; if (m == null) return;
    // In the studio, the keys play the armed (or selected) track's instrument,
    // through that track's own fader — like a DAW. Elsewhere, the picked instrument.
    let liveTrk = null;
    if (inStudio) {
      const t = armedTrack() || project.tracks.find(x => x.id === selTrackId && x.kind === 'inst');
      if (t) liveTrk = { id: t.id, kind: 'inst', inst: t.inst, bed: !!t.bed, gain: effectiveGain(project, t) };
    }
    held.set(e.key, liveTrk ? playTrackNote(eng, liveTrk, m, 0.55, actx.currentTime + 0.01, null)
      : playNote(eng, selInst, m, 0.55, actx.currentTime + 0.01, null));
    if (inStudio && studioRec && studioDriver && studioDriver.playing && !stRecHeld.has(e.key)) {
      const t = armedTrack();
      if (t) {
        const total = totalSteps(project);
        let step = Math.round(studioDriver.nowStep()) % total; if (step < 0) step += total;
        const liveNotes = new Set([...stRecHeld.values()].map(en => en.note));
        for (let j = t.notes.length - 1; j >= 0; j--) { // re-recording the same note replaces it
          const n = t.notes[j];
          if (n.step === step && n.midi === m && !liveNotes.has(n)) t.notes.splice(j, 1);
        }
        const note = { step, midi: m, len: 1 };
        t.notes.push(note);
        stRecHeld.set(e.key, { note, downCtx: actx.currentTime });
        drawLane(t.id);
      }
    } else if (recording && driver && driver.playing && !recHeld.has(e.key)) {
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
    const sen = stRecHeld.get(e.key);
    if (sen) { sen.note.len = stLenSteps(sen.downCtx); stRecHeld.delete(e.key); const t = armedTrack(); if (t) drawLane(t.id); saveProject(); }
    const en = recHeld.get(e.key);
    if (en) { en.note.len = recLenSteps(en.downCtx); recHeld.delete(e.key); if (roll) roll.draw(); }
  });
  const hp = new URLSearchParams(location.hash.slice(1));
  applyWorld(worldById(hp.get('w') || 'first-light'));
  if (hp.get('view') === 'studio') setView(false);
  roll = new Roll($('roll'), rollModel, () => cfg, () => $('sel-roll-inst').value);
  $('btn-clear-roll').onclick = () => { rollModel.notes = []; roll.draw(); };
  window.__roll = roll;

  // ---------------------------------------------------------------- studio verification hooks
  window.__studio = {
    project: () => serializeProject(project),
    setProject: p => {
      const d = deserializeProject(p);
      if (!d) return false;
      haltStudio(); project = d; selTrackId = null; saveProject(); renderTracks();
      return true;
    },
    addTrack: (kind, inst) => {
      const t = newTrack(kind || 'inst', inst || 'soft-keys', 'Track ' + (project.tracks.length + 1));
      project.tracks.push(t); saveProject(); renderTracks(); return t.id;
    },
    track: id => project.tracks.find(t => t.id === id) || null,
    setNotes: (id, notes) => { const t = project.tracks.find(x => x.id === id); if (t) { t.notes = notes; drawLane(id); saveProject(); } },
    setClip: (id, clip) => { const t = project.tracks.find(x => x.id === id); if (t) { t.clip = clip; saveProject(); renderTracks(); } },
    arm: id => { project.tracks.forEach(x => x.arm = x.id === id); saveProject(); renderTracks(); },
    idea: id => { const t = project.tracks.find(x => x.id === id); if (!t || t.kind !== 'inst') return 0; t.notes = ideaStarterNotes(project, t); drawLane(id); saveProject(); return t.notes.length; },
    play: () => startStudio(), stop: () => haltStudio(),
    record: () => $('st-rec').click(),
    state: () => ({ playing: !!(studioDriver && studioDriver.playing), step: studioDriver ? +studioDriver.nowStep().toFixed(2) : -1, recording: studioRec, tracks: project.tracks.length }),
    savedRaw: () => localStorage.getItem('slowreel-studio-v1'),
    async renderStats() {
      const buffers = await preloadClipBuffers();
      const raw = await renderArrangement(project, buffers, mixState);
      const spb = 60 / project.bpm, sr = raw.sampleRate, d0 = raw.getChannelData(0), d1 = raw.getChannelData(1);
      const bars = [];
      for (let b = 0; b < project.bars; b++) {
        let sq = 0, n = 0;
        const i0 = Math.floor(b * 4 * spb * sr), i1 = Math.min(d0.length, Math.floor((b + 1) * 4 * spb * sr));
        for (let i = i0; i < i1; i += 5) { const v = (d0[i] + d1[i]) / 2; sq += v * v; n++; }
        bars.push(+Math.sqrt(sq / Math.max(1, n)).toFixed(4));
      }
      return { bars, peak: +peakOf(raw).toFixed(3), lufs: +measureLUFS(raw).toFixed(2), seconds: +raw.duration.toFixed(1) };
    },
    async exportNormalized() { // the studio export path, exactly as the buttons run it
      const buffers = await preloadClipBuffers();
      const raw = await renderArrangement(project, buffers, mixState);
      const norm = await normalizeLUFS(ensureCtx(), raw, -15);
      return { lufs: +measureLUFS(norm.buffer).toFixed(2), peak: +peakOf(norm.buffer).toFixed(3) };
    },
  };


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
