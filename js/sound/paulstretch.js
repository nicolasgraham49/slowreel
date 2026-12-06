// paulstretch.js - [Pro upgrade 5] Paulstretch: extreme spectral time-stretch of Nico's OWN recordings.
// STFT with a long window, magnitudes kept, phase replaced with fresh random phase every frame, and the read
// position crawling through the source at 1/factor of the synthesis hop. Random phase is what makes it smooth:
// no rhythm, no transients, just the tonal body of the original, smeared as long as you ask. One random phase
// set per frame is shared by both channels, so the stereo image of the source survives.
// Pure DSP on AudioBuffers (no worklets, no external assets); runs in slices so the page stays alive.

/** Iterative radix-2 FFT in place on separate re/im arrays (length must be a power of two). */
function fft(re, im, invert) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { const tr = re[i]; re[i] = re[j]; re[j] = tr; const ti = im[i]; im[i] = im[j]; im[j] = ti; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (invert ? 2 : -2) * Math.PI / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cwr = 1, cwi = 0;
      for (let j = 0; j < len / 2; j++) {
        const ur = re[i + j], ui = im[i + j];
        const vr = re[i + j + len / 2] * cwr - im[i + j + len / 2] * cwi;
        const vi = re[i + j + len / 2] * cwi + im[i + j + len / 2] * cwr;
        re[i + j] = ur + vr; im[i + j] = ui + vi;
        re[i + j + len / 2] = ur - vr; im[i + j + len / 2] = ui - vi;
        const nwr = cwr * wr - cwi * wi; cwi = cwr * wi + cwi * wr; cwr = nwr;
      }
    }
  }
  if (invert) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}

const yieldSlice = () => new Promise(r => setTimeout(r, 0));

/**
 * Stretch `buffer` by `factor` (4-50). Options: windowSize (FFT size, default 8192), maxSeconds (output cap -
 * the source is only read as far as the cap needs), onProgress(0..1). Resolves a new AudioBuffer of
 * (input duration x factor) seconds, trimmed at the cap, with a short fade at the very end.
 */
export async function paulstretch(buffer, { factor = 8, windowSize = 8192, maxSeconds = Infinity, onProgress } = {}) {
  factor = Math.min(50, Math.max(1, +factor || 8));
  const sr = buffer.sampleRate, ch = Math.min(2, buffer.numberOfChannels), inLen = buffer.length;
  const W = windowSize, hop = Math.floor(W / 8);
  const wantOut = Math.min(Math.round(inLen * factor), Math.floor(maxSeconds * sr));
  const frames = Math.max(1, Math.ceil(wantOut / hop));
  const outLen = Math.min(wantOut, frames * hop + W);
  const outs = [], env = new Float32Array(outLen);
  for (let c = 0; c < ch; c++) outs.push(new Float32Array(outLen));
  const win = new Float32Array(W);
  for (let i = 0; i < W; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / W);   // Hann
  const src = []; for (let c = 0; c < ch; c++) src.push(buffer.getChannelData(c));
  const re = new Float32Array(W), im = new Float32Array(W), phases = new Float32Array(W / 2 + 1);
  for (let f = 0; f < frames; f++) {
    const inPos = Math.floor(f * hop / factor), outPos = f * hop;
    for (let k = 0; k <= W / 2; k++) phases[k] = Math.random() * 2 * Math.PI;
    for (let c = 0; c < ch; c++) {
      const d = src[c];
      for (let i = 0; i < W; i++) { const s = inPos + i < inLen ? d[inPos + i] : 0; re[i] = s * win[i]; im[i] = 0; }
      fft(re, im, false);
      for (let k = 0; k <= W / 2; k++) {
        const mag = Math.hypot(re[k], im[k]), ph = phases[k];
        if (k === 0 || k === W / 2) { re[k] = mag * (ph < Math.PI ? 1 : -1); im[k] = 0; }   // DC and Nyquist must stay real, else the frame leaks a phantom tone
        else { re[k] = mag * Math.cos(ph); im[k] = mag * Math.sin(ph); re[W - k] = re[k]; im[W - k] = -im[k]; }
      }
      fft(re, im, true);
      const o = outs[c];
      for (let i = 0; i < W && outPos + i < outLen; i++) o[outPos + i] += re[i] * win[i];
    }
    for (let i = 0; i < W && outPos + i < outLen; i++) env[outPos + i] += win[i] * win[i];
    if (onProgress && f % 16 === 0) onProgress(f / frames);
    if (f % 48 === 47) await yieldSlice();
  }
  const out = new AudioBuffer({ numberOfChannels: ch, length: outLen, sampleRate: sr });
  const fade = Math.min(outLen, Math.round(0.35 * sr));
  // The random-phase frames add incoherently, so where the window envelope is still ramping (the first and
  // last window) dividing by env itself would blow up: floor the divisor at 30% of the steady envelope and
  // fade both ends. In the steady middle the divisor is env exactly, as WOLA intends.
  let envMax = 0; for (let i = 0; i < outLen; i++) if (env[i] > envMax) envMax = env[i];
  const envFloor = Math.max(1e-4, envMax * 0.3);
  for (let c = 0; c < ch; c++) {
    const o = out.getChannelData(c), s = outs[c];
    for (let i = 0; i < outLen; i++) {
      let v = s[i] / Math.max(env[i], envFloor);
      if (i > outLen - fade) v *= (outLen - i) / fade;   // no click where the cap (or the source) cut it
      if (i < fade) v *= i / fade;
      o[i] = v;
    }
  }
  onProgress?.(1);
  return out;
}
