// melt.js — the melting engine, offline half: PaulStretch-lite granular stretching,
// reverse-reverb swells, and varispeed slowed+reverb rendering. All of it runs on the
// owner's OWN audio (his songs, his recordings) — never on third-party material.
export function reverseBuffer(ctx, buffer) {
  const out = ctx.createBuffer(buffer.numberOfChannels, buffer.length, buffer.sampleRate);
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const d = buffer.getChannelData(ch), o = out.getChannelData(ch);
    for (let i = 0; i < d.length; i++) o[i] = d[d.length - 1 - i];
  }
  return out;
}
// PaulStretch-lite: 90 ms Hann grains, position jitter, pitch preserved, transients smeared
// into a pad in the key of the source. factor 4 ≈ the classic ambient wash.
export function stretchBuffer(ctx, buffer, factor = 4) {
  const sr = buffer.sampleRate, grain = Math.floor(sr * 0.09), hop = Math.floor(grain / 2);
  const inLen = buffer.length, outLen = Math.floor(inLen * factor);
  const out = ctx.createBuffer(buffer.numberOfChannels, outLen + grain, sr);
  const win = new Float32Array(grain);
  for (let i = 0; i < grain; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / grain);
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const d = buffer.getChannelData(ch), o = out.getChannelData(ch);
    for (let op = 0; op < outLen; op += hop) {
      const ip = Math.floor(op / factor + (Math.random() - 0.5) * grain * 0.5);
      for (let i = 0; i < grain; i++) {
        const src = ip + i; if (src < 0 || src >= inLen) continue;
        o[op + i] += d[src] * win[i];
      }
    }
    let pk = 0; for (let i = 0; i < o.length; i++) pk = Math.max(pk, Math.abs(o[i]));
    if (pk > 0.9) { const s = 0.9 / pk; for (let i = 0; i < o.length; i++) o[i] *= s; }
  }
  return out;
}
// Reverse reverb: reverse → reverb → reverse again, so the swell rises INTO each note.
export async function reverseReverb(ctx, buffer, ir, wet = 0.55) {
  const sr = buffer.sampleRate, dur = buffer.duration + ir.duration;
  const off = new OfflineAudioContext(2, Math.ceil(dur * sr), sr);
  const src = off.createBufferSource(); src.buffer = reverseBuffer(off, buffer);
  const conv = off.createConvolver(); conv.buffer = ir;
  const g = off.createGain(); g.gain.value = 1;
  src.connect(conv).connect(g).connect(off.destination); src.start();
  const wetBuf = await off.startRendering();
  const wetRev = reverseBuffer(ctx, wetBuf);
  const out = ctx.createBuffer(2, buffer.length, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = buffer.getChannelData(Math.min(ch, buffer.numberOfChannels - 1)), o = out.getChannelData(ch);
    const w = wetRev.getChannelData(ch);
    for (let i = 0; i < o.length; i++) o[i] = d[i] * (1 - wet * 0.5) + (w[i] || 0) * wet;
  }
  return out;
}
// Varispeed slowed + reverb: pitch and tempo fall together, like tape (the genre's release format).
export async function slowedReverb(ctx, buffer, rate = 0.84, ir) {
  const sr = buffer.sampleRate, dur = buffer.duration / rate + ir.duration + 1;
  const off = new OfflineAudioContext(2, Math.ceil(dur * sr), sr);
  const src = off.createBufferSource(); src.buffer = buffer; src.playbackRate.value = rate;
  const dry = off.createGain(); dry.gain.value = 0.8;
  const conv = off.createConvolver(); conv.buffer = ir;
  const wetG = off.createGain(); wetG.gain.value = 0.5;
  const hp = off.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 220;
  src.connect(dry).connect(off.destination);
  src.connect(conv); conv.connect(hp).connect(wetG).connect(off.destination);
  src.start();
  return off.startRendering();
}
// ---- loudness (ITU-R BS.1770 K-weighting at 48 kHz, absolute + relative gate, simplified) ----
const K1 = { b: [1.53512485958697, -2.69169618940638, 1.19839281085285], a: [1, -1.69065929318241, 0.73248077421585] };
const K2 = { b: [1, -2, 1], a: [1, -1.99004745483398, 0.99007225036621] };
function biquadRun(x, f) {
  const y = new Float64Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) { const v = f.b[0] * x[i] + f.b[1] * x1 + f.b[2] * x2 - f.a[1] * y1 - f.a[2] * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; }
  return y;
}
export function measureLUFS(buffer) {
  const sr = buffer.sampleRate, block = Math.floor(sr * 0.4), hop = Math.floor(sr * 0.1);
  const chans = [];
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) chans.push(biquadRun(biquadRun(buffer.getChannelData(ch), K1), K2));
  const blocks = [];
  for (let s = 0; s + block <= buffer.length; s += hop) {
    let ms = 0;
    for (const c of chans) { let sum = 0; for (let i = s; i < s + block; i++) sum += c[i] * c[i]; ms += sum / block; }
    blocks.push(ms);
  }
  if (!blocks.length) return -70;
  const loud = ms => -0.691 + 10 * Math.log10(ms);
  const abs = blocks.filter(ms => loud(ms) > -70);
  if (!abs.length) return -70;
  const ungated = abs.reduce((a, b) => a + b, 0) / abs.length;
  const rel = abs.filter(ms => loud(ms) > loud(ungated) - 10);
  return loud(rel.reduce((a, b) => a + b, 0) / rel.length);
}
export function peakOf(buffer) { let pk = 0; for (let ch = 0; ch < buffer.numberOfChannels; ch++) { const d = buffer.getChannelData(ch); for (let i = 0; i < d.length; i++) pk = Math.max(pk, Math.abs(d[i])); } return pk; }
export async function normalizeLUFS(ctx, buffer, target = -15, ceilingDb = -1) {
  const lufs = measureLUFS(buffer);
  let gain = Math.pow(10, (target - lufs) / 20);
  const pk = peakOf(buffer), ceil = Math.pow(10, ceilingDb / 20);
  if (pk * gain > ceil) gain = ceil / pk;
  const out = ctx.createBuffer(buffer.numberOfChannels, buffer.length, buffer.sampleRate);
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) { const d = buffer.getChannelData(ch), o = out.getChannelData(ch); for (let i = 0; i < d.length; i++) o[i] = d[i] * gain; }
  return { buffer: out, gainDb: 20 * Math.log10(gain), fromLUFS: lufs };
}
// ---- encoders ----
export function encodeWAV(buffer) {
  const nCh = Math.min(2, buffer.numberOfChannels), sr = buffer.sampleRate, len = buffer.length;
  const ab = new ArrayBuffer(44 + len * nCh * 2), v = new DataView(ab);
  const wstr = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  wstr(0, 'RIFF'); v.setUint32(4, 36 + len * nCh * 2, true); wstr(8, 'WAVEfmt '); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, nCh, true); v.setUint32(24, sr, true); v.setUint32(28, sr * nCh * 2, true);
  v.setUint16(32, nCh * 2, true); v.setUint16(34, 16, true); wstr(36, 'data'); v.setUint32(40, len * nCh * 2, true);
  const chans = []; for (let ch = 0; ch < nCh; ch++) chans.push(buffer.getChannelData(ch));
  let o = 44;
  for (let i = 0; i < len; i++) for (let ch = 0; ch < nCh; ch++) { const s = Math.max(-1, Math.min(1, chans[ch][i])); v.setInt16(o, s * 0x7fff, true); o += 2; }
  return new Blob([ab], { type: 'audio/wav' });
}
export function encodeMP3(buffer, kbps = 160) {
  if (!window.lamejs) throw new Error('MP3 encoder not loaded');
  const enc = new window.lamejs.Mp3Encoder(2, buffer.sampleRate, kbps);
  const L = buffer.getChannelData(0), R = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : L;
  const parts = [], N = 1152;
  const to16 = (f, s, n) => { const a = new Int16Array(n); for (let i = 0; i < n; i++) a[i] = Math.max(-1, Math.min(1, f[s + i])) * 0x7fff; return a; };
  for (let i = 0; i < L.length; i += N) {
    const n = Math.min(N, L.length - i);
    const d = enc.encodeBuffer(to16(L, i, n), to16(R, i, n));
    if (d.length) parts.push(new Uint8Array(d));
  }
  const end = enc.flush(); if (end.length) parts.push(new Uint8Array(end));
  return new Blob(parts, { type: 'audio/mpeg' });
}
