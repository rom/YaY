// YaY – Yet another Yatzi · synthesised instruments
//
// Two kinds of instruments:
//  * buffer instruments: each (instrument, pitch, velocity-layer) is rendered
//    once in plain JS into a small mono AudioBuffer (FM e-piano, additive
//    piano, Karplus–Strong guitars/basses/harp, modal mallets, drums…) and
//    then played with a single AudioBufferSourceNode + GainNode per note.
//    Very cheap at playback time; buffers are cached (LRU by sample budget).
//  * live instruments: oscillator voices for sustained/expressive parts
//    (organ, strings pad, brass, sax, flute, clarinet, accordion, harmonica,
//    violin, whistle, choir, synth leads, acid bass).
//
// play(ev, when, dur, dest) is the single entry point used by the sequencer.

import { TAU, mtof, clamp, mulberry32 } from './engine.js';

// ---------------------------------------------------------------------------
// tiny JS DSP helpers (used while rendering buffers)

function bq(type, f, Q, gainDb, sr) {
  const w = TAU * clamp(f, 5, sr * 0.49) / sr;
  const cw = Math.cos(w), sw = Math.sin(w);
  const alpha = sw / (2 * Q);
  const A = Math.pow(10, (gainDb || 0) / 40);
  let b0, b1, b2, a0, a1, a2;
  switch (type) {
    case 'lowpass': b0 = (1 - cw) / 2; b1 = 1 - cw; b2 = b0; a0 = 1 + alpha; a1 = -2 * cw; a2 = 1 - alpha; break;
    case 'highpass': b0 = (1 + cw) / 2; b1 = -(1 + cw); b2 = b0; a0 = 1 + alpha; a1 = -2 * cw; a2 = 1 - alpha; break;
    case 'bandpass': b0 = alpha; b1 = 0; b2 = -alpha; a0 = 1 + alpha; a1 = -2 * cw; a2 = 1 - alpha; break;
    case 'peaking': b0 = 1 + alpha * A; b1 = -2 * cw; b2 = 1 - alpha * A; a0 = 1 + alpha / A; a1 = -2 * cw; a2 = 1 - alpha / A; break;
    default: return null;
  }
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 };
}
export function filt(d, type, f, Q = 0.707, gainDb = 0, sr = 44100) {
  const c = bq(type, f, Q, gainDb, sr);
  if (!c) return d;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < d.length; i++) {
    const x = d[i];
    const y = c.b0 * x + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    d[i] = y;
  }
  return d;
}
function onePoleLP(d, k) { let y = 0; for (let i = 0; i < d.length; i++) { y += k * (d[i] - y); d[i] = y; } return d; }
export function fadeTail(d, sr, sec = 0.05) {
  const n = Math.min(d.length, Math.floor(sr * sec));
  for (let i = 0; i < n; i++) d[d.length - 1 - i] *= i / n;
  return d;
}
export function fadeIn(d, sr, sec = 0.002) {
  const n = Math.min(d.length, Math.floor(sr * sec));
  for (let i = 0; i < n; i++) d[i] *= i / n;
  return d;
}

/** Sum of exponentially decaying sinusoids (recursive oscillators). */
export function modal(d, sr, f, partials, { start = 0, tremolo = 0, tremRate = 5, vel = 1 } = {}) {
  const n = d.length;
  for (const [ratio, amp, decay, detune = 0] of partials) {
    const fk = f * ratio * (1 + detune);
    if (fk >= sr * 0.46) continue;
    const w = TAU * fk / sr;
    const c = 2 * Math.cos(w);
    let y1 = Math.sin(start), y2 = Math.sin(start - w);
    const m = Math.exp(-1 / (decay * sr));
    let e = amp * vel;
    for (let i = 0; i < n; i++) {
      d[i] += y1 * e;
      const y = c * y1 - y2; y2 = y1; y1 = y;
      e *= m;
      if (e < 1e-5) break;
    }
  }
  if (tremolo > 0) {
    for (let i = 0; i < n; i++) d[i] *= 1 - tremolo * (0.5 + 0.5 * Math.sin(TAU * tremRate * i / sr));
  }
  return d;
}

/** Karplus–Strong plucked string with fractional-delay tuning. */
function pluck(d, sr, f, { t60 = 2.5, bright = 0.6, pickPos = 0.15, seed = 1, vel = 1 } = {}) {
  const rnd = mulberry32(seed);
  const P = sr / f;
  const N = Math.max(2, Math.floor(P - 0.5));
  const frac = clamp(P - 0.5 - N, 0, 0.999);
  const c = (1 - frac) / (1 + frac);
  const line = new Float32Array(N);
  // excitation: filtered noise with pick-position comb
  let lp = 0;
  const k = clamp(0.15 + bright * 0.8, 0.05, 1);
  for (let i = 0; i < N; i++) { lp += k * ((rnd() * 2 - 1) - lp); line[i] = lp; }
  const pp = Math.max(1, Math.round(pickPos * N));
  const tmp = Float32Array.from(line);
  for (let i = 0; i < N; i++) line[i] = tmp[i] - tmp[(i - pp + N) % N] * 0.9;
  let mean = 0; for (let i = 0; i < N; i++) mean += line[i]; mean /= N;
  let peak = 0; for (let i = 0; i < N; i++) { line[i] -= mean; peak = Math.max(peak, Math.abs(line[i])); }
  const sc = vel / (peak || 1);
  for (let i = 0; i < N; i++) line[i] *= sc;
  const rho = Math.pow(10, -3 / (t60 * f));
  let p = 0, prev = 0, apX = 0, apY = 0;
  for (let i = 0; i < d.length; i++) {
    const cur = line[p];
    const avg = 0.5 * (cur + prev);
    const ap = c * (avg - apY) + apX; apX = avg; apY = ap;
    line[p] = ap * rho;
    prev = cur;
    d[i] += cur;
    p++; if (p >= N) p = 0;
  }
  return d;
}

// ---------------------------------------------------------------------------
// Buffer instruments.  render(d, sr, f, layerVel, midi, rnd)

const ep = (d, sr, f, v) => {
  const decay = clamp(1.3 + 2.4 * Math.pow(220 / f, 0.55), 0.7, 5.2);
  const w = TAU * f / sr;
  const tine = f < 1300 ? 1 : 0;
  const I0 = 0.5 + 1.8 * v;
  let ph = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    const amp = Math.exp(-t / decay) * (0.78 + 0.22 * Math.exp(-t / 0.12));
    const I = I0 * Math.exp(-t / 0.3) + 0.22;
    const tI = (0.6 + 1.1 * v) * Math.exp(-t / 0.035);
    const body = Math.sin(ph + I * Math.sin(ph));
    const bell = tine * Math.sin(ph + tI * Math.sin(14 * ph)) * Math.exp(-t / 0.5);
    const bark = 0.12 * v * Math.sin(2 * ph) * Math.exp(-t / 0.35);
    d[i] = amp * (0.78 * body + 0.28 * bell + bark);
    ph += w; if (ph > TAU) ph -= TAU;
  }
  fadeIn(d, sr, 0.0015);
};

const piano = (d, sr, f, v, midi, rnd) => {
  const K = Math.min(18, Math.floor(sr * 0.45 / f));
  const B = clamp(0.00018 * Math.pow(f / 130, 1.1), 0.00004, 0.004);
  const T = clamp(6.5 * Math.pow(110 / f, 0.6), 0.7, 9);
  const n = d.length;
  for (let k = 1; k <= K; k++) {
    const fk = k * f * Math.sqrt(1 + B * k * k);
    if (fk > sr * 0.45) break;
    const amp = (1 / Math.pow(k, 0.85 + (1 - v) * 0.8)) * (0.3 + 0.7 * Math.abs(Math.sin(k * Math.PI * 0.13)));
    const tk = T / (1 + 0.45 * (k - 1) * (0.6 + f / 500));
    for (let s = 0; s < 2; s++) {
      const det = (s ? 1 : -1) * 0.0007 * (0.5 + rnd());
      const w = TAU * fk * (1 + det) / sr;
      const c = 2 * Math.cos(w);
      let y1 = 0, y2 = -Math.sin(w);
      let e1 = amp * 0.62, e2 = amp * 0.38;
      const m1 = Math.exp(-1 / (tk * 0.16 * sr)), m2 = Math.exp(-1 / (tk * sr));
      for (let i = 0; i < n; i++) {
        d[i] += y1 * (e1 + e2);
        const y = c * y1 - y2; y2 = y1; y1 = y;
        e1 *= m1; e2 *= m2;
        if (e2 < 2e-5) break;
      }
    }
  }
  // hammer thump
  let lp = 0;
  const hn = Math.min(n, Math.floor(sr * 0.05));
  for (let i = 0; i < hn; i++) { lp += 0.2 * ((rnd() * 2 - 1) - lp); d[i] += lp * 0.25 * v * Math.exp(-i / (sr * 0.008)); }
  for (let i = 0; i < n; i++) d[i] *= 0.3;
  fadeIn(d, sr, 0.001);
};

const guitarNylon = (d, sr, f, v, midi, rnd) => {
  pluck(d, sr, f, { t60: clamp(3.2 * Math.pow(196 / f, 0.35), 1.2, 4.5), bright: 0.25 + 0.3 * v, pickPos: 0.18, seed: midi * 7 + 1, vel: 0.7 });
  filt(d, 'peaking', 110, 1.6, 4, sr); filt(d, 'peaking', 230, 1.4, 3, sr);
  filt(d, 'lowpass', 3800 + 1500 * v, 0.7, 0, sr);
};
const guitarSteel = (d, sr, f, v, midi) => {
  pluck(d, sr, f, { t60: clamp(4 * Math.pow(196 / f, 0.3), 1.5, 5), bright: 0.55 + 0.4 * v, pickPos: 0.12, seed: midi * 13 + 5, vel: 0.65 });
  filt(d, 'peaking', 120, 1.4, 3, sr); filt(d, 'peaking', 2500, 1, 2, sr);
  filt(d, 'lowpass', 7000, 0.7, 0, sr);
};
const guitarJazz = (d, sr, f, v, midi) => {
  pluck(d, sr, f, { t60: 3, bright: 0.3 + 0.2 * v, pickPos: 0.22, seed: midi * 17 + 3, vel: 0.7 });
  filt(d, 'lowpass', 2200 + 800 * v, 0.9, 0, sr); filt(d, 'peaking', 180, 1, 3, sr);
};
const guitarMuted = (d, sr, f, v, midi) => { // funk chicken-scratch / palm mute
  pluck(d, sr, f, { t60: 0.22, bright: 0.7, pickPos: 0.1, seed: midi * 19 + 2, vel: 0.7 });
  filt(d, 'peaking', 1800, 1.2, 5, sr); filt(d, 'highpass', 140, 0.7, 0, sr);
};
const guitarDist = (d, sr, f, v, midi) => {
  pluck(d, sr, f, { t60: 4, bright: 0.8, pickPos: 0.13, seed: midi * 23 + 9, vel: 1 });
  const drive = 7;
  for (let i = 0; i < d.length; i++) d[i] = Math.tanh(d[i] * drive) * 0.5;
  filt(d, 'peaking', 800, 0.8, 4, sr); filt(d, 'lowpass', 3600, 0.9, 0, sr); filt(d, 'lowpass', 5200, 0.7, 0, sr);
  filt(d, 'highpass', 90, 0.7, 0, sr);
};
const banjo = (d, sr, f, v, midi) => {
  pluck(d, sr, f, { t60: 1.1, bright: 0.85, pickPos: 0.08, seed: midi * 29 + 4, vel: 0.6 });
  filt(d, 'peaking', 1200, 2, 6, sr); filt(d, 'highpass', 180, 0.7, 0, sr);
};
const harp = (d, sr, f, v, midi) => {
  pluck(d, sr, f, { t60: clamp(5 * Math.pow(200 / f, 0.4), 1.5, 7), bright: 0.35 + 0.2 * v, pickPos: 0.5, seed: midi * 31 + 1, vel: 0.65 });
  filt(d, 'lowpass', 5000, 0.7, 0, sr); filt(d, 'peaking', 250, 1, 2, sr);
};
const clav = (d, sr, f, v, midi) => {
  pluck(d, sr, f, { t60: 0.9, bright: 0.95, pickPos: 0.05, seed: midi * 37 + 7, vel: 0.65 });
  filt(d, 'peaking', 1500, 2.5, 7, sr); filt(d, 'highpass', 220, 0.8, 0, sr);
};
const bassUpright = (d, sr, f, v, midi, rnd) => {
  pluck(d, sr, f, { t60: 1.6, bright: 0.12 + 0.1 * v, pickPos: 0.3, seed: midi * 41 + 3, vel: 0.5 });
  let ph = 0; const w = TAU * f / sr;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    d[i] += 0.55 * Math.sin(ph) * Math.exp(-t / 0.9) * (1 - Math.exp(-t / 0.006));
    ph += w;
  }
  let lp = 0;
  for (let i = 0; i < Math.min(d.length, sr * 0.04); i++) { lp += 0.08 * ((rnd() * 2 - 1) - lp); d[i] += lp * 0.6 * Math.exp(-i / (sr * 0.01)); }
  filt(d, 'lowpass', 1400, 0.7, 0, sr);
};
const bassElectric = (d, sr, f, v, midi) => {
  pluck(d, sr, f, { t60: 4, bright: 0.35 + 0.2 * v, pickPos: 0.2, seed: midi * 43 + 1, vel: 0.5 });
  let ph = 0; const w = TAU * f / sr;
  for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] += 0.5 * Math.sin(ph) * Math.exp(-t / 2.2) * (1 - Math.exp(-t / 0.004)); ph += w; }
  filt(d, 'lowpass', 2200, 0.8, 0, sr);
};
const bassSynth = (d, sr, f, v) => { // warm analogue-ish: saw + svf lowpass with envelope + sub sine
  let ph = 0, low = 0, band = 0;
  const q = 0.55;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    const saw = 2 * (ph - Math.floor(ph + 0.5));
    const cut = 160 + (900 + 1400 * v) * Math.exp(-t / 0.12) + f * 1.5;
    const F = 2 * Math.sin(Math.PI * clamp(cut, 20, sr * 0.2) / sr);
    low += F * band; const high = saw - low - q * band; band += F * high;
    const sub = Math.sin(TAU * ph);
    d[i] = (low * 0.55 + sub * 0.45) * Math.exp(-t / 1.6) * (1 - Math.exp(-t / 0.003));
    ph += f / sr; if (ph > 1) ph -= 1;
  }
};
const bassSub = (d, sr, f) => { // 808-ish sine
  let ph = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    const ff = f * (1 + 0.6 * Math.exp(-t / 0.02));
    d[i] = Math.tanh(1.4 * Math.sin(ph)) * 0.75 * Math.exp(-t / 1.8) * (1 - Math.exp(-t / 0.004));
    ph += TAU * ff / sr;
  }
};
const bassTuba = (d, sr, f, v) => { // round oom-pah bass (tuba/sousaphone-ish)
  let ph = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    const a = (1 - Math.exp(-t / 0.025)) * Math.exp(-t / 0.7);
    d[i] = a * (0.7 * Math.sin(ph) + 0.3 * Math.sin(2 * ph) + 0.14 * Math.sin(3 * ph) * (0.5 + 0.5 * v) + 0.06 * Math.sin(4 * ph));
    ph += TAU * f / sr;
  }
};

const vibes = (d, sr, f, v) => { modal(d, sr, f, [[1, 1, 3.4], [3.93, 0.2 * v + 0.05, 0.7], [9.1, 0.05 * v, 0.22]], { tremolo: 0.28, tremRate: 5.2 }); malletNoise(d, sr, 0.04 * v, 0.3); fadeIn(d, sr, 0.001); };
const marimba = (d, sr, f, v) => { modal(d, sr, f, [[1, 1, 0.55], [3.98, 0.32 * v, 0.12], [9.2, 0.08 * v, 0.04]]); malletNoise(d, sr, 0.08 * v, 0.15); fadeIn(d, sr, 0.001); };
const glock = (d, sr, f, v) => { modal(d, sr, f, [[1, 1, 2.2], [2.756, 0.35, 0.6], [5.404, 0.18, 0.3], [8.933, 0.08, 0.12]]); malletNoise(d, sr, 0.05, 0.9); fadeIn(d, sr, 0.0008); };
const musicbox = (d, sr, f, v) => { modal(d, sr, f, [[1, 1, 1.5], [2, 0.18, 0.5], [3, 0.12, 0.2], [5.95, 0.1, 0.07], [1.002, 0.4, 1.2]]); fadeIn(d, sr, 0.0005); };
const celesta = (d, sr, f, v) => { modal(d, sr, f, [[1, 1, 1.8], [2, 0.25, 0.6], [4.1, 0.1, 0.25]]); malletNoise(d, sr, 0.03, 0.6); fadeIn(d, sr, 0.001); };
const steelpan = (d, sr, f, v) => {
  modal(d, sr, f, [[1, 1, 1.3], [2, 0.6, 0.9], [2.015, 0.25, 0.7], [3, 0.28, 0.45], [4.02, 0.12, 0.3], [5.03, 0.05, 0.15]]);
  // characteristic "ping" – brief pitch-flare overtone
  for (let i = 0; i < Math.min(d.length, sr * 0.05); i++) d[i] += 0.25 * Math.sin(TAU * f * 6.1 * i / sr) * Math.exp(-i / (sr * 0.008));
  fadeIn(d, sr, 0.002);
};
const kalimba = (d, sr, f, v) => { modal(d, sr, f, [[1, 1, 1.4], [5.4, 0.25, 0.08], [12.3, 0.08, 0.03]]); malletNoise(d, sr, 0.04, 0.4); fadeIn(d, sr, 0.001); };
const timpani = (d, sr, f, v, midi, rnd) => {
  modal(d, sr, f, [[1, 1, 1.5], [1.5, 0.55, 1.1], [1.98, 0.38, 0.8], [2.44, 0.22, 0.5], [2.9, 0.12, 0.35]]);
  let lp = 0;
  for (let i = 0; i < Math.min(d.length, sr * 0.12); i++) { lp += 0.05 * ((rnd() * 2 - 1) - lp); d[i] += lp * 2.5 * v * Math.exp(-i / (sr * 0.03)); }
  for (let i = 0; i < d.length; i++) d[i] *= 0.6;
  fadeIn(d, sr, 0.003);
};
function malletNoise(d, sr, amt, bright) {
  const rnd = mulberry32(99);
  let lp = 0; const k = 0.05 + 0.6 * bright;
  for (let i = 0; i < Math.min(d.length, sr * 0.02); i++) { lp += k * ((rnd() * 2 - 1) - lp); d[i] += lp * amt * Math.exp(-i / (sr * 0.004)); }
}

// analogue-style section voices rendered to buffers (much cheaper than live
// oscillators for stabs and chords): detuned polyBLEP saws -> SVF lowpass with
// envelope -> amp envelope (sustain held to the end, release by the player)
function polyblep(t, dt) {
  if (t < dt) { t /= dt; return t + t - t * t - 1; }
  if (t > 1 - dt) { t = (t - 1) / dt; return t * t + t + t + 1; }
  return 0;
}
function section(d, sr, f, v, { det = [-6, 6], cutBase = 2.5, cutEnv = 3, envDec = 0.1, q = 0.6, att = 0.02, vib = 0, formant = 0, sub = 0 } = {}) {
  const ph = det.map((_, k) => (k * 0.618 + 0.11) % 1);
  const inc = det.map((c) => f * Math.pow(2, c / 1200) / sr);
  let low = 0, band = 0;
  const n = d.length;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    let x = 0;
    const vm = vib ? 1 + 0.003 * Math.sin(TAU * 5.3 * t) * Math.min(1, t / 0.4) : 1;
    for (let k = 0; k < ph.length; k++) {
      const dt = inc[k] * vm;
      x += 2 * ph[k] - 1 - polyblep(ph[k], dt);
      ph[k] += dt; if (ph[k] >= 1) ph[k] -= 1;
    }
    x /= ph.length;
    const cut = clamp(f * cutBase * (0.6 + 0.6 * v) * (1 + cutEnv * v * Math.exp(-t / envDec)), 80, sr * 0.22);
    const F = 2 * Math.sin(Math.PI * cut / sr);
    low += F * band; const high = x - low - q * band; band += F * high;
    const a = Math.min(1, t / att) * (0.85 + 0.15 * Math.exp(-t / 0.25));
    d[i] = low * a;
  }
  if (formant) filt(d, 'peaking', formant, 2, 6, sr);
}
const brassBuf = (d, sr, f, v) => { section(d, sr, f, v, { det: [-5, 4, 9], cutBase: 3, cutEnv: 2.5, envDec: 0.09, q: 0.9, att: 0.025, vib: 1 }); };
const saxSectBuf = (d, sr, f, v) => section(d, sr, f, v, { det: [-7, 0, 7], cutBase: 2.4, cutEnv: 1.2, envDec: 0.12, q: 1.1, att: 0.03, vib: 1, formant: 750 });
const stringsMarcBuf = (d, sr, f, v) => section(d, sr, f, v, { det: [-8, -2, 5, 9], cutBase: 4, cutEnv: 1.5, envDec: 0.06, q: 0.5, att: 0.012 });

// name -> {render, sr, dur(f), layers, gain, rel}
export const BUFFER_INSTS = {
  ep: { render: ep, sr: 24000, dur: (f) => clamp(5 * Math.pow(220 / f, 0.45), 1.6, 5), layers: 2, gain: 0.5, rel: 0.25 },
  piano: { render: piano, sr: 24000, dur: (f) => clamp(6 * Math.pow(160 / f, 0.5), 1.2, 6), layers: 2, gain: 0.75, rel: 0.3 },
  nylon: { render: guitarNylon, sr: 32000, dur: (f) => clamp(4 * Math.pow(196 / f, 0.3), 1.5, 4.5), layers: 2, gain: 0.7, rel: 0.12 },
  steel: { render: guitarSteel, sr: 32000, dur: () => 4, layers: 2, gain: 0.6, rel: 0.12 },
  jazzgtr: { render: guitarJazz, sr: 32000, dur: () => 3.2, layers: 2, gain: 0.7, rel: 0.1 },
  mutegtr: { render: guitarMuted, sr: 32000, dur: () => 0.5, layers: 1, gain: 0.55, rel: 0.04 },
  distgtr: { render: guitarDist, sr: 32000, dur: () => 3.5, layers: 1, gain: 0.45, rel: 0.08 },
  banjo: { render: banjo, sr: 32000, dur: () => 1.8, layers: 1, gain: 0.55, rel: 0.1 },
  harp: { render: harp, sr: 32000, dur: (f) => clamp(6 * Math.pow(200 / f, 0.4), 2, 7), layers: 1, gain: 0.6, rel: 0.4 },
  clav: { render: clav, sr: 32000, dur: () => 1.4, layers: 1, gain: 0.45, rel: 0.05 },
  upright: { render: bassUpright, sr: 22050, dur: () => 2.6, layers: 2, gain: 1.0, rel: 0.08 },
  ebass: { render: bassElectric, sr: 22050, dur: () => 3.5, layers: 2, gain: 0.9, rel: 0.08 },
  synthbass: { render: bassSynth, sr: 22050, dur: () => 2.2, layers: 2, gain: 0.75, rel: 0.06 },
  subbass: { render: bassSub, sr: 22050, dur: () => 3, layers: 1, gain: 0.8, rel: 0.1 },
  tuba: { render: bassTuba, sr: 22050, dur: () => 1.8, layers: 1, gain: 0.8, rel: 0.08 },
  vibes: { render: vibes, sr: 32000, dur: () => 4.5, layers: 2, gain: 0.45, rel: 0.5 },
  marimba: { render: marimba, sr: 32000, dur: () => 1.6, layers: 2, gain: 0.55, rel: 0.2 },
  glock: { render: glock, sr: 44100, dur: () => 2.8, layers: 1, gain: 0.25, rel: 0.4 },
  musicbox: { render: musicbox, sr: 44100, dur: () => 2.4, layers: 1, gain: 0.3, rel: 0.4 },
  celesta: { render: celesta, sr: 44100, dur: () => 2.4, layers: 1, gain: 0.3, rel: 0.4 },
  steelpan: { render: steelpan, sr: 32000, dur: () => 2.2, layers: 1, gain: 0.38, rel: 0.3 },
  kalimba: { render: kalimba, sr: 32000, dur: () => 2, layers: 1, gain: 0.45, rel: 0.3 },
  timpani: { render: timpani, sr: 22050, dur: () => 3.5, layers: 2, gain: 0.9, rel: 0.6 },
  brass: { render: brassBuf, sr: 32000, dur: () => 2.6, layers: 2, gain: 0.38, rel: 0.1 },
  saxsect: { render: saxSectBuf, sr: 32000, dur: () => 2.6, layers: 1, gain: 0.42, rel: 0.1 },
  stringsMarc: { render: stringsMarcBuf, sr: 32000, dur: () => 1.5, layers: 1, gain: 0.32, rel: 0.12 },
};

// ---------------------------------------------------------------------------
// Drum kit (rendered at the context rate). render(d, sr, rnd)

function metallic(t, scale) {
  // TR-808 style: six square waves at inharmonic ratios
  const F = [205.3, 304.4, 369.6, 522.7, 540, 800];
  let s = 0;
  for (let k = 0; k < 6; k++) s += (Math.sin(TAU * F[k] * scale * t) > 0 ? 1 : -1);
  return s / 6;
}
const env = (t, a, dcy) => (t < a ? t / a : Math.exp(-(t - a) / dcy));

export const DRUMS = {
  kick: { dur: 0.55, gain: 0.95, pan: 0, render(d, sr, rnd) {
    let ph = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / sr; const f = 52 + 105 * Math.exp(-t / 0.035);
      ph += TAU * f / sr;
      d[i] = Math.tanh(1.5 * Math.sin(ph) * Math.exp(-t / 0.26)) * 0.9 + (rnd() * 2 - 1) * 0.25 * Math.exp(-t / 0.0025);
    }
    filt(d, 'lowpass', 5000, 0.7, 0, sr);
  } },
  kickSoft: { dur: 0.45, gain: 0.8, pan: 0, render(d, sr, rnd) {
    let ph = 0; let lp = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / sr; const f = 48 + 55 * Math.exp(-t / 0.03);
      ph += TAU * f / sr; lp += 0.05 * ((rnd() * 2 - 1) - lp);
      d[i] = Math.sin(ph) * Math.exp(-t / 0.2) * 0.85 + lp * 0.5 * Math.exp(-t / 0.02);
    }
  } },
  kickHouse: { dur: 0.6, gain: 1.0, pan: 0, render(d, sr, rnd) {
    let ph = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / sr; const f = 47 + 125 * Math.exp(-t / 0.032);
      ph += TAU * f / sr;
      d[i] = Math.tanh(2.2 * Math.sin(ph) * Math.exp(-t / 0.34)) * 0.85 + (rnd() * 2 - 1) * 0.3 * Math.exp(-t / 0.0018);
    }
    filt(d, 'lowpass', 6000, 0.7, 0, sr);
  } },
  kickDeep: { dur: 1.2, gain: 0.95, pan: 0, render(d, sr) {
    let ph = 0;
    for (let i = 0; i < d.length; i++) { const t = i / sr; const f = 44 + 70 * Math.exp(-t / 0.05); ph += TAU * f / sr; d[i] = Math.tanh(1.6 * Math.sin(ph)) * 0.8 * Math.exp(-t / 0.55) * (1 - Math.exp(-t / 0.002)); }
  } },
  snare: { dur: 0.4, gain: 0.7, pan: 0.05, render(d, sr, rnd) {
    const nz = new Float32Array(d.length); for (let i = 0; i < d.length; i++) nz[i] = rnd() * 2 - 1;
    filt(nz, 'highpass', 900, 0.7, 0, sr); filt(nz, 'lowpass', 9000, 0.7, 0, sr);
    for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = 0.55 * Math.sin(TAU * 185 * t) * Math.exp(-t / 0.06) + 0.25 * Math.sin(TAU * 330 * t) * Math.exp(-t / 0.04) + nz[i] * 0.75 * Math.exp(-t / 0.13); }
  } },
  snareRock: { dur: 0.5, gain: 0.8, pan: 0.05, render(d, sr, rnd) {
    const nz = new Float32Array(d.length); for (let i = 0; i < d.length; i++) nz[i] = rnd() * 2 - 1;
    filt(nz, 'highpass', 700, 0.7, 0, sr); filt(nz, 'peaking', 3000, 1, 3, sr);
    for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = Math.tanh(1.3 * (0.6 * Math.sin(TAU * (170 + 30 * Math.exp(-t / 0.01)) * t) * Math.exp(-t / 0.08) + nz[i] * 0.85 * Math.exp(-t / 0.18))); }
  } },
  brushTap: { dur: 0.3, gain: 0.45, pan: 0.05, render(d, sr, rnd) {
    for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = (rnd() * 2 - 1) * env(t, 0.003, 0.08) + 0.15 * Math.sin(TAU * 210 * t) * Math.exp(-t / 0.04); }
    filt(d, 'highpass', 1400, 0.7, 0, sr); filt(d, 'lowpass', 7000, 0.7, 0, sr);
  } },
  brushSweep: { dur: 0.55, gain: 0.22, pan: 0.05, render(d, sr, rnd) {
    for (let i = 0; i < d.length; i++) { const t = i / sr; const p = t / 0.55; d[i] = (rnd() * 2 - 1) * Math.pow(Math.sin(Math.PI * Math.min(1, p)), 1.5); }
    filt(d, 'bandpass', 3800, 0.6, 0, sr);
  } },
  rim: { dur: 0.12, gain: 0.45, pan: 0.1, render(d, sr, rnd) {
    for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = 0.6 * Math.sin(TAU * 480 * t) * Math.exp(-t / 0.025) + 0.4 * Math.sin(TAU * 1650 * t) * Math.exp(-t / 0.012) + (rnd() * 2 - 1) * 0.5 * Math.exp(-t / 0.004); }
    filt(d, 'highpass', 300, 0.7, 0, sr);
  } },
  clap: { dur: 0.35, gain: 0.6, pan: -0.05, render(d, sr, rnd) {
    for (let i = 0; i < d.length; i++) {
      const t = i / sr;
      let e = 0; for (const o of [0, 0.011, 0.023]) if (t >= o) e = Math.max(e, Math.exp(-(t - o) / 0.0045));
      if (t >= 0.031) e = Math.max(e, 0.8 * Math.exp(-(t - 0.031) / 0.11));
      d[i] = (rnd() * 2 - 1) * e;
    }
    filt(d, 'bandpass', 1200, 0.9, 0, sr); filt(d, 'peaking', 2500, 1, 4, sr);
  } },
  snap: { dur: 0.15, gain: 0.4, pan: -0.25, render(d, sr, rnd) {
    for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = (rnd() * 2 - 1) * Math.exp(-t / 0.025); }
    filt(d, 'bandpass', 2400, 2.5, 0, sr);
  } },
  hat: { dur: 0.15, gain: 0.32, pan: 0.3, render(d, sr, rnd) {
    for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = (metallic(t, 1.7) * 0.7 + (rnd() * 2 - 1) * 0.3) * Math.exp(-t / 0.035); }
    filt(d, 'highpass', 7000, 0.7, 0, sr); filt(d, 'highpass', 6000, 0.7, 0, sr);
  } },
  hatOpen: { dur: 0.6, gain: 0.3, pan: 0.3, render(d, sr, rnd) {
    for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = (metallic(t, 1.7) * 0.7 + (rnd() * 2 - 1) * 0.3) * env(t, 0.002, 0.22); }
    filt(d, 'highpass', 6500, 0.7, 0, sr); filt(d, 'highpass', 6000, 0.7, 0, sr);
  } },
  hatPedal: { dur: 0.1, gain: 0.25, pan: 0.3, render(d, sr, rnd) {
    for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = (metallic(t, 1.6) * 0.6 + (rnd() * 2 - 1) * 0.4) * Math.exp(-t / 0.02); }
    filt(d, 'highpass', 5000, 0.7, 0, sr);
  } },
  ride: { dur: 2.0, gain: 0.26, pan: -0.3, render(d, sr, rnd) {
    for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = (metallic(t, 2.5) * 0.5 + (rnd() * 2 - 1) * 0.5) * (0.55 * Math.exp(-t / 0.06) + 0.45 * Math.exp(-t / 1.1)) + 0.12 * Math.sin(TAU * 3120 * t) * Math.exp(-t / 0.7); }
    filt(d, 'highpass', 3500, 0.7, 0, sr); filt(d, 'peaking', 8000, 1, -3, sr);
  } },
  rideBell: { dur: 1.6, gain: 0.22, pan: -0.3, render(d, sr, rnd) {
    for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = (0.4 * Math.sin(TAU * 722 * t) + 0.35 * Math.sin(TAU * 1103 * t) + 0.25 * Math.sin(TAU * 1561 * t) + 0.3 * metallic(t, 3)) * Math.exp(-t / 0.6); }
    filt(d, 'highpass', 600, 0.7, 0, sr);
  } },
  crash: { dur: 2.6, gain: 0.28, pan: -0.35, render(d, sr, rnd) {
    for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = ((rnd() * 2 - 1) * 0.7 + metallic(t, 2.2) * 0.3) * env(t, 0.003, 0.9); }
    filt(d, 'highpass', 2800, 0.7, 0, sr); filt(d, 'lowpass', 12000, 0.7, 0, sr);
  } },
  shaker: { dur: 0.15, gain: 0.26, pan: 0.4, render(d, sr, rnd) {
    for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = (rnd() * 2 - 1) * env(t, 0.012, 0.035); }
    filt(d, 'bandpass', 6500, 0.9, 0, sr); filt(d, 'highpass', 3000, 0.7, 0, sr);
  } },
  tamb: { dur: 0.35, gain: 0.2, pan: -0.4, render(d, sr, rnd) {
    const J = [5240, 6130, 7020, 7690, 8410, 9600];
    for (let i = 0; i < d.length; i++) { const t = i / sr; let s = 0; for (const f of J) s += Math.sin(TAU * f * t + f); d[i] = (s / 6 * 0.6 + (rnd() * 2 - 1) * 0.4) * env(t, 0.004, 0.1) * (0.7 + 0.3 * Math.sin(TAU * 41 * t)); }
    filt(d, 'highpass', 4500, 0.7, 0, sr);
  } },
  congaHi: { dur: 0.45, gain: 0.55, pan: 0.35, render(d, sr, rnd) { drumTone(d, sr, rnd, 330, 30, 0.17, 0.3); } },
  congaLo: { dur: 0.5, gain: 0.6, pan: -0.25, render(d, sr, rnd) { drumTone(d, sr, rnd, 215, 25, 0.22, 0.25); } },
  congaSlap: { dur: 0.2, gain: 0.5, pan: 0.35, render(d, sr, rnd) {
    for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = (rnd() * 2 - 1) * 0.7 * Math.exp(-t / 0.025) + 0.5 * Math.sin(TAU * 360 * t) * Math.exp(-t / 0.04); }
    filt(d, 'bandpass', 1900, 0.8, 0, sr); filt(d, 'peaking', 360, 1, 4, sr);
  } },
  bongoHi: { dur: 0.25, gain: 0.5, pan: 0.45, render(d, sr, rnd) { drumTone(d, sr, rnd, 480, 50, 0.08, 0.35); } },
  bongoLo: { dur: 0.3, gain: 0.5, pan: 0.2, render(d, sr, rnd) { drumTone(d, sr, rnd, 330, 40, 0.11, 0.3); } },
  claves: { dur: 0.15, gain: 0.4, pan: -0.45, render(d, sr) { for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = (Math.sin(TAU * 2500 * t) + 0.2 * Math.sin(TAU * 5050 * t)) * Math.exp(-t / 0.03); } } },
  cowbell: { dur: 0.45, gain: 0.3, pan: -0.3, render(d, sr) {
    for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = ((Math.sin(TAU * 562 * t) > 0 ? 1 : -1) + (Math.sin(TAU * 845 * t) > 0 ? 1 : -1)) * 0.5 * (0.7 * Math.exp(-t / 0.05) + 0.3 * Math.exp(-t / 0.22)); }
    filt(d, 'bandpass', 900, 1.4, 0, sr);
  } },
  woodblock: { dur: 0.15, gain: 0.4, pan: 0.4, render(d, sr) { for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = (Math.sin(TAU * 950 * t) * 0.8 + 0.3 * Math.sin(TAU * 2470 * t)) * Math.exp(-t / 0.035); } } },
  timbale: { dur: 0.6, gain: 0.4, pan: 0.25, render(d, sr, rnd) {
    for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = (0.6 * Math.sin(TAU * 520 * t) + 0.25 * Math.sin(TAU * 1390 * t) + 0.15 * Math.sin(TAU * 2210 * t)) * Math.exp(-t / 0.22) + (rnd() * 2 - 1) * 0.6 * Math.exp(-t / 0.012); }
  } },
  timbaleShell: { dur: 0.12, gain: 0.35, pan: 0.25, render(d, sr, rnd) {
    for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = (rnd() * 2 - 1) * Math.exp(-t / 0.012) + 0.5 * Math.sin(TAU * 1900 * t) * Math.exp(-t / 0.02); }
    filt(d, 'highpass', 900, 0.7, 0, sr);
  } },
  guiro: { dur: 0.26, gain: 0.3, pan: -0.4, render(d, sr, rnd) {
    for (let i = 0; i < d.length; i++) { const t = i / sr; const tick = (t * 85) % 1; d[i] = (rnd() * 2 - 1) * Math.exp(-tick / 0.25) * Math.sin(Math.PI * Math.min(1, t / 0.24)); }
    filt(d, 'bandpass', 3500, 1.2, 0, sr);
  } },
  tomHi: { dur: 0.6, gain: 0.6, pan: -0.2, render(d, sr, rnd) { drumTone(d, sr, rnd, 200, 60, 0.28, 0.25); } },
  tomMid: { dur: 0.7, gain: 0.6, pan: 0, render(d, sr, rnd) { drumTone(d, sr, rnd, 150, 45, 0.32, 0.25); } },
  tomLo: { dur: 0.9, gain: 0.7, pan: 0.2, render(d, sr, rnd) { drumTone(d, sr, rnd, 100, 35, 0.4, 0.22); } },
  surdo: { dur: 0.9, gain: 0.7, pan: 0, render(d, sr, rnd) { drumTone(d, sr, rnd, 68, 18, 0.45, 0.15); } },
  cajon: { dur: 0.4, gain: 0.8, pan: 0, render(d, sr, rnd) {
    let lp = 0;
    for (let i = 0; i < d.length; i++) { const t = i / sr; lp += 0.06 * ((rnd() * 2 - 1) - lp); d[i] = 0.8 * Math.sin(TAU * (78 + 30 * Math.exp(-t / 0.02)) * t) * Math.exp(-t / 0.14) + lp * 1.5 * Math.exp(-t / 0.05); }
  } },
  cajonSlap: { dur: 0.3, gain: 0.45, pan: 0, render(d, sr, rnd) {
    for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = (rnd() * 2 - 1) * Math.exp(-t / 0.05) + 0.3 * Math.sin(TAU * 230 * t) * Math.exp(-t / 0.04); }
    filt(d, 'bandpass', 2600, 0.7, 0, sr); filt(d, 'peaking', 230, 1, 6, sr);
  } },
  swell: { dur: 2.0, gain: 0.18, pan: 0, render(d, sr, rnd) { // reverse cymbal
    for (let i = 0; i < d.length; i++) { const p = i / d.length; d[i] = (rnd() * 2 - 1) * Math.pow(p, 3) * (p > 0.97 ? (1 - p) / 0.03 : 1); }
    filt(d, 'highpass', 3000, 0.7, 0, sr);
  } },
  gong: { dur: 5, gain: 0.35, pan: 0, render(d, sr) {
    modal(d, sr, 92, [[1, 1, 3.5], [1.47, 0.7, 2.8], [2.09, 0.6, 2.2], [2.56, 0.5, 1.8], [3.16, 0.4, 1.5], [3.88, 0.3, 1.2], [4.47, 0.2, 1], [5.6, 0.15, 0.8], [6.9, 0.1, 0.6]]);
    for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] *= 0.35 * (1 - Math.exp(-t / 0.08)) * (1 + 0.15 * Math.sin(TAU * 3 * t)); }
  } },
};
// --- ambience one-shots (used by the 'fx' role)
function birdCall(d, sr, rnd, kind) {
  const n = d.length;
  let t0 = 0.02;
  const syl = kind === 0 ? 3 + Math.floor(rnd() * 3) : kind === 1 ? 8 + Math.floor(rnd() * 6) : kind === 2 ? 2 : kind === 3 ? 4 : 5;
  for (let s = 0; s < syl; s++) {
    const len = kind === 1 ? 0.035 + rnd() * 0.02 : kind === 2 ? 0.25 + rnd() * 0.1 : 0.06 + rnd() * 0.08;
    const f0 = (kind === 2 ? 2400 : 3000) + rnd() * 2200;
    const sweep = (kind === 2 ? -900 : (rnd() < 0.5 ? 1 : -1) * (600 + rnd() * 1800));
    const tr = kind === 4 ? 45 + rnd() * 30 : 0;
    let ph = 0;
    const i0 = Math.floor(t0 * sr), i1 = Math.min(n, Math.floor((t0 + len) * sr));
    for (let i = i0; i < i1; i++) {
      const p = (i - i0) / (i1 - i0);
      const f = f0 + sweep * p + (tr ? 500 * Math.sin(TAU * tr * (i - i0) / sr) : 0) + (kind === 3 ? 900 * Math.sin(Math.PI * p) : 0);
      ph += TAU * f / sr;
      const a = Math.sin(Math.PI * p) * (kind === 2 ? 0.6 : 1);
      d[i] += a * (Math.sin(ph) + 0.15 * Math.sin(2 * ph));
    }
    t0 += len + (kind === 1 ? 0.012 : kind === 2 ? 0.12 : 0.04 + rnd() * 0.08);
    if (t0 > n / sr - 0.3) break;
  }
  for (let i = 0; i < n; i++) d[i] *= 0.35;
}
function loopFade(d, sr, sec = 0.5) { fadeIn(d, sr, sec); fadeTail(d, sr, sec); }
Object.assign(DRUMS, {
  bird1: { dur: 1.2, gain: 0.12, pan: 0.5, render(d, sr, rnd) { birdCall(d, sr, rnd, 0); } },
  bird2: { dur: 1.2, gain: 0.1, pan: -0.5, render(d, sr, rnd) { birdCall(d, sr, rnd, 1); } },
  bird3: { dur: 1.4, gain: 0.1, pan: 0.2, render(d, sr, rnd) { birdCall(d, sr, rnd, 2); } },
  bird4: { dur: 1.2, gain: 0.11, pan: -0.3, render(d, sr, rnd) { birdCall(d, sr, rnd, 3); } },
  bird5: { dur: 1.2, gain: 0.1, pan: 0.6, render(d, sr, rnd) { birdCall(d, sr, rnd, 4); } },
  vinyl: { dur: 4.8, gain: 0.5, pan: 0, render(d, sr, rnd) {
    let lp = 0;
    for (let i = 0; i < d.length; i++) {
      lp += 0.08 * ((rnd() * 2 - 1) - lp);
      d[i] = lp * 0.05;
      if (rnd() < 18 / sr) { const a = (rnd() * 0.5 + 0.2) * (rnd() < 0.5 ? -1 : 1); for (let k = 0; k < 30 && i + k < d.length; k++) d[i + k] += a * Math.exp(-k / 4); }
    }
    filt(d, 'highpass', 300, 0.7, 0, sr); filt(d, 'lowpass', 7000, 0.7, 0, sr);
    loopFade(d, sr, 0.4);
  } },
  rain: { dur: 5.6, gain: 0.45, pan: 0, render(d, sr, rnd) {
    for (let i = 0; i < d.length; i++) {
      d[i] = (rnd() * 2 - 1) * 0.06;
      if (rnd() < 60 / sr) { const f = 1800 + rnd() * 3000; const a = rnd() * 0.12; for (let k = 0; k < sr * 0.02 && i + k < d.length; k++) d[i + k] += a * Math.sin(TAU * f * k / sr) * Math.exp(-k / (sr * 0.004)); }
    }
    filt(d, 'lowpass', 5000, 0.6, 0, sr); filt(d, 'highpass', 400, 0.7, 0, sr);
    loopFade(d, sr, 0.6);
  } },
  crowd: { dur: 5.6, gain: 0.35, pan: 0, render(d, sr, rnd) {
    // murmur: several band-limited "voices" with syllabic amplitude modulation
    const tmp = new Float32Array(d.length);
    for (let v = 0; v < 6; v++) {
      for (let i = 0; i < d.length; i++) tmp[i] = rnd() * 2 - 1;
      filt(tmp, 'bandpass', 350 + rnd() * 700, 3, 0, sr);
      const rate = 2.5 + rnd() * 3, ph = rnd() * 6;
      for (let i = 0; i < d.length; i++) { const t = i / sr; const m = Math.max(0, Math.sin(TAU * rate * t + ph) + 0.3 * Math.sin(TAU * rate * 2.3 * t)); d[i] += tmp[i] * m * 0.18; }
    }
    loopFade(d, sr, 0.6);
  } },
  waves: { dur: 7, gain: 0.4, pan: 0, render(d, sr, rnd) {
    let lp = 0;
    for (let i = 0; i < d.length; i++) { const t = i / sr; lp += 0.05 * ((rnd() * 2 - 1) - lp); const sw = Math.pow(Math.sin(Math.PI * Math.min(1, t / 6.5)), 2); d[i] = lp * sw * 0.6; }
    filt(d, 'lowpass', 2500, 0.6, 0, sr);
    loopFade(d, sr, 0.4);
  } },
});

function drumTone(d, sr, rnd, f0, bend, dcy, noiseAmt) {
  let ph = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    ph += TAU * (f0 + bend * Math.exp(-t / 0.02)) / sr;
    d[i] = Math.sin(ph) * Math.exp(-t / dcy) * 0.85 + 0.12 * Math.sin(ph * 1.58) * Math.exp(-t / (dcy * 0.5)) + (rnd() * 2 - 1) * noiseAmt * Math.exp(-t / 0.006);
  }
}

// ---------------------------------------------------------------------------
// Live (oscillator) instruments

const HARM = {
  flute: [0, 1, 0.32, 0.1, 0.05, 0.02],
  clarinet: [0, 1, 0.03, 0.55, 0.03, 0.32, 0.02, 0.18, 0.02, 0.09, 0.01, 0.05],
  reed: [0, 1, 0.75, 0.6, 0.48, 0.42, 0.33, 0.26, 0.2, 0.14, 0.1, 0.07, 0.05],
  oboe: [0, 0.6, 1, 0.75, 0.5, 0.4, 0.22, 0.15, 0.1, 0.06],
  // drawbar organs (osc runs at f/2 so index 1 = 16', 2 = 8', 3 = 5 1/3', 4 = 4', 6 = 2 2/3', 8 = 2', 10 = 1 3/5', 12 = 1 1/3', 16 = 1')
  organJazz: { 1: 0.9, 2: 1, 3: 0.9, 4: 0.15, 6: 0.1, 8: 0.05 },
  organGospel: { 1: 0.9, 2: 1, 3: 0.95, 4: 0.8, 6: 0.4, 8: 0.6, 16: 0.35 },
  organSoft: { 2: 1, 4: 0.45, 8: 0.15 },
  organRock: { 1: 0.8, 2: 1, 3: 0.95, 4: 0.85, 6: 0.6, 8: 0.6, 10: 0.3, 12: 0.3, 16: 0.4 },
};

// spec: waves [{h|type, det(cents), g}], sub (osc at f/2), filter {type,kf(mult of f),min,max,Q,env(mult),dec}, env {a,d,s,r},
// vib {rate,cents,delay}, noise {g,kf,Q}, formants [[f,Q,g]], gain, scoop (cents), half (organ at f/2)
export const LIVE_INSTS = {
  flute: { waves: [{ h: 'flute' }], filter: { type: 'lowpass', kf: 6, min: 1800, max: 9000, Q: 0.5 }, env: { a: 0.05, d: 0.2, s: 0.85, r: 0.12 }, vib: { rate: 5.1, cents: 14, delay: 0.22 }, noise: { g: 0.09, kf: 2, Q: 1.5 }, gain: 0.36, scoop: 0 },
  piccolo: { waves: [{ h: 'flute' }], filter: { type: 'lowpass', kf: 5, min: 2500, max: 10000, Q: 0.5 }, env: { a: 0.03, d: 0.15, s: 0.85, r: 0.08 }, vib: { rate: 5.6, cents: 12, delay: 0.15 }, noise: { g: 0.06, kf: 2, Q: 2 }, gain: 0.28 },
  whistle: { waves: [{ type: 'sine' }], env: { a: 0.03, d: 0.1, s: 0.9, r: 0.08 }, vib: { rate: 5.6, cents: 18, delay: 0.15 }, noise: { g: 0.04, kf: 1, Q: 4 }, gain: 0.3, glide: 0.05 },
  clarinet: { waves: [{ h: 'clarinet' }], filter: { type: 'lowpass', kf: 5, min: 1200, max: 5000, Q: 0.7, env: 1.5, dec: 0.15 }, env: { a: 0.04, d: 0.15, s: 0.8, r: 0.1 }, vib: { rate: 4.6, cents: 8, delay: 0.35 }, noise: { g: 0.03, kf: 3, Q: 1 }, gain: 0.32 },
  oboe: { waves: [{ h: 'oboe' }], filter: { type: 'lowpass', kf: 6, min: 1500, max: 6000, Q: 1.2 }, formants: [[1100, 3, 1.2], [2700, 4, 0.5]], env: { a: 0.04, d: 0.15, s: 0.85, r: 0.1 }, vib: { rate: 5.2, cents: 12, delay: 0.25 }, gain: 0.3 },
  sax: { waves: [{ type: 'sawtooth' }, { type: 'square', det: 3, g: 0.35 }], filter: { type: 'lowpass', kf: 4, min: 900, max: 4200, Q: 1.6, env: 2.5, dec: 0.12 }, formants: [[650, 2.2, 1.0], [1700, 3.5, 0.55]], env: { a: 0.035, d: 0.2, s: 0.75, r: 0.09 }, vib: { rate: 5, cents: 16, delay: 0.3 }, noise: { g: 0.05, kf: 2.5, Q: 1 }, gain: 0.26, scoop: 60 },
  trumpet: { waves: [{ type: 'sawtooth' }], filter: { type: 'lowpass', kf: 5, min: 1200, max: 7000, Q: 1.1, env: 3, dec: 0.08 }, env: { a: 0.025, d: 0.15, s: 0.8, r: 0.07 }, vib: { rate: 5.5, cents: 10, delay: 0.3 }, gain: 0.22, scoop: 40 },
  muted: { waves: [{ type: 'sawtooth' }], filter: { type: 'bandpass', kf: 3, min: 1100, max: 2400, Q: 2.4 }, env: { a: 0.03, d: 0.2, s: 0.7, r: 0.07 }, vib: { rate: 5, cents: 9, delay: 0.3 }, gain: 0.55, scoop: 30 },
  trombone: { waves: [{ type: 'sawtooth' }], filter: { type: 'lowpass', kf: 4, min: 600, max: 3000, Q: 1, env: 2, dec: 0.1 }, env: { a: 0.05, d: 0.2, s: 0.8, r: 0.1 }, vib: { rate: 5, cents: 10, delay: 0.35 }, gain: 0.26, scoop: 50, glide: 0.06 },
  harmonica: { waves: [{ h: 'reed' }], filter: { type: 'bandpass', kf: 3, min: 700, max: 3000, Q: 1.1 }, env: { a: 0.04, d: 0.2, s: 0.8, r: 0.09 }, vib: { rate: 6, cents: 22, delay: 0.25 }, gain: 0.6, scoop: 80 },
  accordion: { waves: [{ h: 'reed', det: -7 }, { h: 'reed', det: 7 }], filter: { type: 'lowpass', kf: 6, min: 1800, max: 5000, Q: 0.6 }, env: { a: 0.03, d: 0.1, s: 0.9, r: 0.06 }, gain: 0.17 },
  bandoneon: { waves: [{ h: 'reed', det: -3 }, { h: 'reed', det: 4, oct: -1, g: 0.6 }], filter: { type: 'lowpass', kf: 5, min: 1400, max: 4200, Q: 0.7 }, env: { a: 0.02, d: 0.12, s: 0.8, r: 0.05 }, gain: 0.18 },
  violin: { waves: [{ type: 'sawtooth' }, { type: 'sawtooth', det: 4, g: 0.6 }], filter: { type: 'lowpass', kf: 7, min: 2200, max: 7500, Q: 0.6 }, formants: [[480, 2, 0.8], [2900, 2.5, 0.7]], env: { a: 0.07, d: 0.2, s: 0.85, r: 0.15 }, vib: { rate: 5.6, cents: 20, delay: 0.18 }, gain: 0.13, scoop: 25 },
  synthlead: { waves: [{ type: 'sawtooth', det: -9 }, { type: 'sawtooth', det: 9 }, { type: 'square', oct: -1, g: 0.3 }], filter: { type: 'lowpass', kf: 5, min: 1200, max: 8000, Q: 3, env: 3, dec: 0.18 }, env: { a: 0.01, d: 0.25, s: 0.65, r: 0.12 }, vib: { rate: 5.5, cents: 10, delay: 0.3 }, gain: 0.12, glide: 0.04 },
  synthpluck: { waves: [{ type: 'sawtooth', det: -6 }, { type: 'sawtooth', det: 6 }], filter: { type: 'lowpass', kf: 2, min: 400, max: 5000, Q: 4, env: 8, dec: 0.08 }, env: { a: 0.003, d: 0.25, s: 0.0, r: 0.12 }, gain: 0.2 },
  acid: { waves: [{ type: 'sawtooth' }], filter: { type: 'lowpass', kf: 3, min: 180, max: 4000, Q: 14, env: 10, dec: 0.12 }, env: { a: 0.004, d: 0.18, s: 0.5, r: 0.04 }, gain: 0.22, glide: 0.06 },
  // chordal
  strings: { waves: [{ type: 'sawtooth', det: -7 }, { type: 'sawtooth', det: 7 }], filter: { type: 'lowpass', kf: 5, min: 1200, max: 4200, Q: 0.4 }, env: { a: 0.35, d: 0.6, s: 0.85, r: 0.7 }, vib: { rate: 5.3, cents: 6, delay: 0.4 }, gain: 0.07 },
  synthpad: { waves: [{ type: 'sawtooth', det: -12 }, { type: 'sawtooth', det: 12 }, { type: 'triangle', oct: -1, g: 0.4 }], filter: { type: 'lowpass', kf: 3, min: 600, max: 2600, Q: 1.5 }, env: { a: 0.6, d: 1, s: 0.8, r: 1.2 }, gain: 0.05 },
  choir: { waves: [{ type: 'sawtooth', det: -5 }, { type: 'sawtooth', det: 6 }], formants: [[700, 5, 1], [1150, 7, 0.6], [2600, 8, 0.25]], env: { a: 0.4, d: 0.5, s: 0.9, r: 0.8 }, vib: { rate: 5, cents: 12, delay: 0.3 }, gain: 0.22 },
  organ: { half: true, waves: [{ h: 'organJazz' }], env: { a: 0.006, d: 0.05, s: 1, r: 0.05 }, gain: 0.075, click: 0.05 },
  organGospel: { half: true, waves: [{ h: 'organGospel' }], env: { a: 0.005, d: 0.05, s: 1, r: 0.06 }, gain: 0.06, click: 0.06 },
  organSoft: { half: true, waves: [{ h: 'organSoft' }], env: { a: 0.02, d: 0.05, s: 1, r: 0.12 }, gain: 0.08 },
  organRock: { half: true, waves: [{ h: 'organRock' }], env: { a: 0.004, d: 0.05, s: 1, r: 0.05 }, gain: 0.05, click: 0.08 },
};

// default mixing per instrument: pan, reverb send, fx
export const CHANNEL_DEFAULTS = {
  ep: { pan: -0.12, verb: 0.25, fx: 'autopan' }, piano: { pan: -0.08, verb: 0.25 }, nylon: { pan: 0.2, verb: 0.25 },
  steel: { pan: 0.25, verb: 0.2 }, jazzgtr: { pan: 0.3, verb: 0.2 }, mutegtr: { pan: 0.35, verb: 0.1 }, distgtr: { pan: -0.3, verb: 0.12 },
  banjo: { pan: 0.3, verb: 0.15 }, harp: { pan: -0.25, verb: 0.4 }, clav: { pan: 0.25, verb: 0.08 },
  upright: { pan: 0, verb: 0.08 }, ebass: { pan: 0, verb: 0.05 }, synthbass: { pan: 0, verb: 0.03 }, subbass: { pan: 0, verb: 0 }, tuba: { pan: 0, verb: 0.1 },
  vibes: { pan: 0.2, verb: 0.35, fx: 'autopan' }, marimba: { pan: 0.2, verb: 0.25 }, glock: { pan: 0.3, verb: 0.4 }, musicbox: { pan: 0.25, verb: 0.45 },
  celesta: { pan: 0.25, verb: 0.4 }, steelpan: { pan: 0.15, verb: 0.3 }, kalimba: { pan: -0.2, verb: 0.35 }, timpani: { pan: 0, verb: 0.35 },
  flute: { pan: 0.1, verb: 0.35 }, piccolo: { pan: 0.15, verb: 0.35 }, whistle: { pan: 0.05, verb: 0.35 }, clarinet: { pan: 0.08, verb: 0.3 },
  oboe: { pan: 0.08, verb: 0.3 }, sax: { pan: 0.05, verb: 0.28 }, trumpet: { pan: -0.05, verb: 0.3 }, muted: { pan: -0.08, verb: 0.28 },
  trombone: { pan: -0.15, verb: 0.3 }, harmonica: { pan: 0.05, verb: 0.25 }, accordion: { pan: 0.1, verb: 0.25 }, bandoneon: { pan: 0.05, verb: 0.3 },
  violin: { pan: 0.12, verb: 0.35 }, synthlead: { pan: 0, verb: 0.25, fx: 'delay' }, synthpluck: { pan: 0.2, verb: 0.2, fx: 'delay' }, acid: { pan: 0, verb: 0.1, fx: 'delay' },
  strings: { pan: -0.05, verb: 0.45 }, stringsMarc: { pan: -0.1, verb: 0.35 }, synthpad: { pan: 0, verb: 0.4 }, choir: { pan: 0, verb: 0.5 },
  brass: { pan: -0.15, verb: 0.28 }, saxsect: { pan: 0.18, verb: 0.25 }, organ: { pan: -0.18, verb: 0.2, fx: 'leslie' },
  organGospel: { pan: -0.18, verb: 0.22, fx: 'leslie' }, organSoft: { pan: -0.15, verb: 0.3, fx: 'leslie' }, organRock: { pan: -0.2, verb: 0.18, fx: 'leslie' },
  drums: { pan: 0, verb: 0.12 },
};

// ---------------------------------------------------------------------------

/** Holds caches (buffers, periodic waves) for one context. */
export class InstrumentBank {
  constructor(engine) {
    this.engine = engine;
    this.ctx = engine.ctx;
    this.cache = new Map();      // key -> AudioBuffer (tonal), LRU
    this.cacheSamples = 0;
    this.maxSamples = 16e6;      // ~64 MB of float32
    this.drums = new Map();
    this.waves = new Map();
    this.rnd = mulberry32(1234);
  }

  _layer(inst, vel) {
    const spec = BUFFER_INSTS[inst];
    return spec && spec.layers > 1 && vel > 0.62 ? 1 : 0;
  }

  /** Get (render if needed) the buffer for a tonal buffer instrument. */
  buffer(inst, midi, vel = 0.7) {
    const spec = BUFFER_INSTS[inst];
    if (!spec) return null;
    midi = Math.round(midi);
    const layer = this._layer(inst, vel);
    const key = inst + ':' + midi + ':' + layer;
    let b = this.cache.get(key);
    if (b) { this.cache.delete(key); this.cache.set(key, b); return b; }
    const f = mtof(midi);
    const sr = spec.sr;
    const len = Math.max(64, Math.floor(spec.dur(f) * sr));
    b = this.ctx.createBuffer(1, len, sr);
    const d = b.getChannelData(0);
    try { spec.render(d, sr, f, layer ? 1 : 0.55, midi, mulberry32(midi * 977 + layer)); }
    catch (e) { console.warn('[audio] render', inst, e); }
    fadeTail(d, sr, 0.04);
    for (let i = 0; i < len; i++) if (!(d[i] === d[i])) d[i] = 0; // NaN guard
    this.cache.set(key, b);
    this.cacheSamples += len;
    while (this.cacheSamples > this.maxSamples && this.cache.size > 1) {
      const [k0, b0] = this.cache.entries().next().value;
      this.cache.delete(k0); this.cacheSamples -= b0.length;
    }
    return b;
  }

  has(inst, midi, vel) {
    return this.cache.has(inst + ':' + Math.round(midi) + ':' + this._layer(inst, vel));
  }

  drum(name) {
    let b = this.drums.get(name);
    if (b) return b;
    const spec = DRUMS[name];
    if (!spec) return null;
    const sr = Math.min(48000, this.ctx.sampleRate);
    const len = Math.floor(spec.dur * sr);
    b = this.ctx.createBuffer(1, len, sr);
    const d = b.getChannelData(0);
    try { spec.render(d, sr, mulberry32(name.length * 7919 + name.charCodeAt(0))); } catch (e) { console.warn('[audio] drum', name, e); }
    fadeTail(d, sr, 0.02);
    for (let i = 0; i < len; i++) if (!(d[i] === d[i])) d[i] = 0;
    this.drums.set(name, b);
    return b;
  }

  wave(name) {
    let w = this.waves.get(name);
    if (w) return w;
    const h = HARM[name];
    if (!h) return null;
    const N = 20;
    const real = new Float32Array(N), imag = new Float32Array(N);
    if (Array.isArray(h)) for (let i = 1; i < Math.min(N, h.length); i++) imag[i] = h[i];
    else for (const k in h) if (+k < N) imag[+k] = h[k];
    w = this.ctx.createPeriodicWave(real, imag, { disableNormalization: false });
    this.waves.set(name, w);
    return w;
  }

  /** Is this name something we can play? */
  static kind(inst) {
    if (inst === 'drum') return 'drum';
    if (BUFFER_INSTS[inst]) return 'buffer';
    if (LIVE_INSTS[inst]) return 'live';
    return null;
  }

  /** Make sure the buffer needed by an event exists (for pre-warming). */
  warm(ev) {
    const k = InstrumentBank.kind(ev.i);
    if (k === 'buffer') this.buffer(ev.i, ev.n, ev.v);
    else if (k === 'drum') { if (ev.n === 'timp') this.buffer('timpani', ev.m || 45, ev.v); else this.drum(ev.n); }
  }

  /** Play one note event at `when` lasting `dur` seconds into AudioNode `dest`. */
  play(ev, when, dur, dest) {
    const kind = InstrumentBank.kind(ev.i);
    if (kind === 'buffer') return this._playBuffer(ev.i, ev.n, ev.v, when, dur, dest, ev);
    if (kind === 'drum') return this._playDrum(ev, when, dest);
    if (kind === 'live') return this._playLive(ev, when, dur, dest);
  }

  _playBuffer(inst, midi, vel, when, dur, dest, ev) {
    const spec = BUFFER_INSTS[inst];
    const b = this.buffer(inst, midi, vel);
    if (!b) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = b;
    const frac = midi - Math.round(midi);
    if (frac) src.playbackRate.value = Math.pow(2, frac / 12);
    if (ev && ev.bend) { // pitch bend up into the note (blues guitar)
      src.playbackRate.setValueAtTime(Math.pow(2, -ev.bend / 12), when);
      src.playbackRate.linearRampToValueAtTime(1, when + 0.12);
    }
    const g = ctx.createGain();
    const amp = spec.gain * Math.pow(clamp(vel, 0, 1.2), 1.4);
    g.gain.setValueAtTime(amp, when);
    const total = b.duration;
    const end = when + Math.min(dur, total);
    src.connect(g); g.connect(dest);
    src.start(when);
    if (dur < total - 0.02) {
      g.gain.setTargetAtTime(0, end, spec.rel / 4);
      src.stop(end + spec.rel * 1.5 + 0.02);
    }
  }

  _playDrum(ev, when, dest) {
    if (ev.n === 'timp') return this._playBuffer('timpani', ev.m || 45, ev.v, when, 3, dest, null);
    const spec = DRUMS[ev.n];
    const b = this.drum(ev.n);
    if (!b || !spec) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = b;
    src.playbackRate.value = (ev.pr || 1) * (1 + (this.rnd() - 0.5) * 0.02);
    const g = ctx.createGain();
    g.gain.value = spec.gain * Math.pow(clamp(ev.v, 0, 1.2), 1.3);
    if (ev.d && ev.choke) { g.gain.setValueAtTime(g.gain.value, when + ev.d); g.gain.setTargetAtTime(0, when + ev.d, 0.02); }
    src.connect(g);
    if (ev.pan != null && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = clamp(ev.pan, -1, 1); g.connect(p); p.connect(dest); }
    else g.connect(dest);
    src.start(when);
  }

  _playLive(ev, when, dur, dest) {
    const spec = LIVE_INSTS[ev.i];
    const ctx = this.ctx;
    const f = mtof(ev.n);
    const vel = clamp(ev.v, 0, 1.2);
    const E = spec.env;
    const rel = E.r;
    const stopAt = when + dur + rel * 3 + 0.05;
    const amp = ctx.createGain();
    const peak = spec.gain * (0.35 + 0.65 * vel);
    amp.gain.setValueAtTime(0, when);
    amp.gain.linearRampToValueAtTime(peak, when + E.a);
    amp.gain.setTargetAtTime(peak * E.s, when + E.a, E.d / 3 + 0.001);
    const relAt = Math.max(when + E.a * 0.5, when + dur);
    amp.gain.setTargetAtTime(0, relAt, rel / 3 + 0.001);

    // tone source(s)
    let head = amp;
    let filter = null;
    if (spec.filter) {
      const F = spec.filter;
      filter = ctx.createBiquadFilter();
      filter.type = F.type; filter.Q.value = F.Q || 0.7;
      const base = clamp(f * F.kf * (0.6 + 0.5 * vel), F.min, F.max);
      if (F.env) {
        const top = clamp(base * (1 + F.env * vel), 40, 16000);
        filter.frequency.setValueAtTime(base * 0.7, when);
        filter.frequency.linearRampToValueAtTime(top, when + 0.012 + E.a * 0.3);
        filter.frequency.setTargetAtTime(base, when + 0.012 + E.a * 0.3, F.dec);
      } else filter.frequency.value = base;
      filter.connect(head); head = filter;
    }
    if (spec.formants) {
      // chain of peaking filters (built backwards from the amp) = vowel-ish colouring
      for (const [ff, q, gg] of spec.formants) {
        const pk = ctx.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = ff; pk.Q.value = q; pk.gain.value = 9 * gg;
        pk.connect(head); head = pk;
      }
    }
    const target = head; // oscillators connect here
    const oscs = [];
    const base = spec.half ? f / 2 : f;
    for (const w of spec.waves) {
      const o = ctx.createOscillator();
      if (w.h) { const pw = this.wave(w.h); if (pw) o.setPeriodicWave(pw); }
      else o.type = w.type || 'sine';
      const fo = base * (w.oct ? Math.pow(2, w.oct) : 1);
      o.detune.value = (w.det || 0) + (this.rnd() - 0.5) * 4;
      if (ev.from && spec.glide) {
        const ff0 = mtof(ev.from) * (spec.half ? 0.5 : 1) * (w.oct ? Math.pow(2, w.oct) : 1);
        o.frequency.setValueAtTime(ff0, when);
        o.frequency.exponentialRampToValueAtTime(fo, when + spec.glide);
      } else if (spec.scoop || ev.bend) {
        const cents = ev.bend ? ev.bend * 100 : spec.scoop * (0.4 + 0.6 * this.rnd());
        o.frequency.setValueAtTime(fo * Math.pow(2, -cents / 1200), when);
        o.frequency.exponentialRampToValueAtTime(fo, when + (ev.bend ? 0.14 : 0.06));
      } else o.frequency.setValueAtTime(fo, when);
      let og = o;
      if (w.g != null && w.g !== 1) { og = ctx.createGain(); og.gain.value = w.g; o.connect(og); }
      og.connect(target);
      o.start(when); o.stop(stopAt);
      oscs.push(o);
    }
    if (spec.vib && dur > spec.vib.delay) {
      const lfo = ctx.createOscillator();
      lfo.frequency.value = spec.vib.rate * (0.92 + this.rnd() * 0.16);
      const lg = ctx.createGain();
      lg.gain.setValueAtTime(0, when);
      lg.gain.setValueAtTime(0, when + spec.vib.delay);
      lg.gain.linearRampToValueAtTime(spec.vib.cents * (0.7 + 0.5 * vel), when + spec.vib.delay + 0.35);
      lfo.connect(lg);
      for (const o of oscs) lg.connect(o.detune);
      lfo.start(when); lfo.stop(stopAt);
    }
    if (spec.noise) {
      const ns = ctx.createBufferSource();
      ns.buffer = this.engine.noise.white; ns.loop = true;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = clamp(f * spec.noise.kf, 200, 12000); bp.Q.value = spec.noise.Q;
      const ng = ctx.createGain(); ng.gain.value = spec.noise.g * 3;
      ns.connect(bp); bp.connect(ng); ng.connect(amp);
      ns.start(when, this.rnd() * 2); ns.stop(stopAt);
    }
    if (spec.click) { // organ key click
      const ns = ctx.createBufferSource(); ns.buffer = this.engine.noise.white;
      const cg = ctx.createGain(); cg.gain.setValueAtTime(spec.click * vel, when); cg.gain.setTargetAtTime(0, when, 0.004);
      ns.connect(cg); cg.connect(dest);
      ns.start(when, this.rnd()); ns.stop(when + 0.03);
    }
    amp.connect(dest);
  }
}
