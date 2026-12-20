// YaY – Yet another Yatzi · procedural sound effects
//
// sfx(name, opts) – opts {intensity 0..1, pan -1..1, pitch (rate multiplier,
// default 1), dice (1..6, for 'shake'/'roll'), surface ('felt'|'wood'), volume}.
// Safe to call before audio.init() (no-op), unknown names are ignored, and it
// never throws. Dice sounds are built from many tiny randomised "clacks"
// (pre-rendered resonant impulses) so every roll sounds different.

import { audio, mulberry32, clamp, mtof, TAU } from './engine.js';
import { InstrumentBank, filt, modal, fadeTail, fadeIn } from './instruments.js';

export const SFX_NAMES = ['click', 'hover', 'open', 'close', 'shake', 'roll', 'land', 'hold', 'release', 'score', 'scoreBig',
  'zero', 'bonus', 'yatzy', 'levelup', 'victory', 'defeat', 'error', 'tick', 'whoosh', 'coin', 'applause', 'boo', 'cheer',
  'page', 'typewriter', 'thunder', 'swoosh', 'pop', 'sparkle', 'stamina', 'strength'];

const rnd = mulberry32(0xd1ce);
const R = (a, b) => a + (b - a) * rnd();

// ---------------------------------------------------------------------------
// per-engine state (buffers are rendered lazily, once)

const states = new WeakMap();
function st(E) {
  let s = states.get(E);
  if (!s) { s = { bufs: new Map(), bank: new InstrumentBank(E) }; states.set(E, s); }
  return s;
}
function buf(E, key, seconds, render, channels = 1) {
  const s = st(E);
  let b = s.bufs.get(key);
  if (b) return b;
  const sr = Math.min(48000, E.ctx.sampleRate);
  b = E.ctx.createBuffer(channels, Math.max(32, Math.floor(seconds * sr)), sr);
  const r = mulberry32(key.length * 131 + key.charCodeAt(key.length - 1) * 7);
  for (let c = 0; c < channels; c++) {
    const d = b.getChannelData(c);
    try { render(d, sr, r, c); } catch (e) { console.warn('[audio] sfx render', key, e); }
    for (let i = 0; i < d.length; i++) if (!(d[i] === d[i])) d[i] = 0;
    fadeTail(d, sr, 0.01);
  }
  s.bufs.set(key, b);
  return b;
}

// ---------------------------------------------------------------------------
// building blocks

function out(E, o, verb = 0.15, gain = 1) {
  const ctx = E.ctx;
  const g = ctx.createGain();
  g.gain.value = gain * (o.volume ?? 1);
  let head = g;
  if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = clamp(o.pan || 0, -1, 1); g.connect(p); head = p; }
  head.connect(E.sfxIn);
  if (verb > 0) { const s = ctx.createGain(); s.gain.value = verb; head.connect(s); s.connect(E.sfxVerbIn); }
  return g;
}

function play(E, b, t, dest, { rate = 1, gain = 1, pan = null, offset = 0, dur = null } = {}) {
  const ctx = E.ctx;
  const src = ctx.createBufferSource();
  src.buffer = b;
  src.playbackRate.value = rate;
  const g = ctx.createGain();
  g.gain.value = gain;
  src.connect(g);
  if (pan != null && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); g.connect(p); p.connect(dest); }
  else g.connect(dest);
  if (dur != null) src.start(t, offset, dur); else src.start(t, offset);
  return { src, g };
}

function tone(E, t, f, dur, dest, { type = 'sine', gain = 0.3, a = 0.005, f2 = null, sweep = 'exp', q = null, lp = null, vib = 0 } = {}) {
  const ctx = E.ctx;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (f2) { if (sweep === 'exp') o.frequency.exponentialRampToValueAtTime(Math.max(1, f2), t + dur); else o.frequency.linearRampToValueAtTime(f2, t + dur); }
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + a);
  g.gain.setTargetAtTime(0, t + a, Math.max(0.005, (dur - a) / 4));
  let head = o;
  if (lp) { const f0 = ctx.createBiquadFilter(); f0.type = 'lowpass'; f0.frequency.value = lp; if (q) f0.Q.value = q; o.connect(f0); head = f0; }
  if (vib) { const l = ctx.createOscillator(); l.frequency.value = vib; const lg = ctx.createGain(); lg.gain.value = 25; l.connect(lg); lg.connect(o.detune); l.start(t); l.stop(t + dur + 0.1); }
  head.connect(g); g.connect(dest);
  o.start(t); o.stop(t + dur + 0.05);
  return o;
}

function noise(E, t, dur, dest, { kind = 'white', type = 'bandpass', f = 1000, f2 = null, Q = 1, gain = 0.3, a = 0.005, shape = 'exp', rate = 1 } = {}) {
  const ctx = E.ctx;
  const src = ctx.createBufferSource();
  src.buffer = E.noise[kind] || E.noise.white;
  src.loop = true;
  src.playbackRate.value = rate;
  const fl = ctx.createBiquadFilter();
  fl.type = type; fl.Q.value = Q;
  fl.frequency.setValueAtTime(f, t);
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  if (shape === 'bell') { g.gain.linearRampToValueAtTime(gain, t + dur * 0.45); g.gain.linearRampToValueAtTime(0, t + dur); }
  else { g.gain.linearRampToValueAtTime(gain, t + a); g.gain.setTargetAtTime(0, t + a, Math.max(0.005, (dur - a) / 4)); }
  src.connect(fl); fl.connect(g); g.connect(dest);
  src.start(t, rnd() * 2); src.stop(t + dur + 0.1);
  return g;
}

/** Play an instrument note from the shared synth bank (celesta, brass…). */
function note(E, inst, midi, t, dur, dest, vel = 0.8, extra) {
  st(E).bank.play({ i: inst, n: midi, v: vel, ...(extra || {}) }, t, dur, dest);
}

// --- dice: pre-rendered clack variants (small hard cube: a few high damped modes + click)
const CLACKS = 12;
function clackBuf(E, k) {
  return buf(E, 'clack' + k, 0.09, (d, sr, r) => {
    const r2 = mulberry32(k * 977 + 5);
    const modes = [];
    for (let m = 0; m < 5; m++) modes.push([R2(r2, 1800, 7200) / 1000, R2(r2, 0.25, 1), R2(r2, 0.006, 0.022)]);
    modal(d, sr, 1000, modes);
    for (let i = 0; i < Math.min(d.length, sr * 0.004); i++) d[i] += (r() * 2 - 1) * 0.8 * Math.exp(-i / (sr * 0.0007));
    filt(d, 'highpass', 900, 0.7, 0, sr);
    for (let i = 0; i < d.length; i++) d[i] *= 0.5;
  });
}
function R2(r, a, b) { return a + (b - a) * r(); }
function thudBuf(E, surface) {
  return buf(E, 'thud' + surface, 0.18, (d, sr, r) => {
    const f = surface === 'wood' ? 190 : 120;
    for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = Math.sin(TAU * f * t * (1 + 0.3 * Math.exp(-t / 0.01))) * Math.exp(-t / (surface === 'wood' ? 0.045 : 0.025)); }
    let lp = 0; for (let i = 0; i < Math.min(d.length, sr * 0.02); i++) { lp += 0.2 * ((r() * 2 - 1) - lp); d[i] += lp * 0.6 * Math.exp(-i / (sr * 0.004)); }
    if (surface === 'wood') { filt(d, 'peaking', 420, 3, 6, sr); }
  });
}
function clack(E, t, dest, gain, rate = 1, pan = null, muffle = null) {
  const b = clackBuf(E, Math.floor(rnd() * CLACKS));
  if (muffle) {
    const f = E.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = muffle; f.Q.value = 0.9; f.connect(dest);
    return play(E, b, t, f, { rate: rate * R(0.85, 1.2), gain, pan });
  }
  return play(E, b, t, dest, { rate: rate * R(0.85, 1.2), gain, pan });
}

// crowd buffers (JS formant synthesis)
function crowdBuf(E, kind) {
  const secs = kind === 'applause' ? 3.2 : kind === 'cheer' ? 2.6 : 2.4;
  return buf(E, 'crowd-' + kind, secs, (d, sr, r, ch) => {
    const n = d.length;
    if (kind === 'applause' || kind === 'cheer') {
      // individual claps
      const rate = kind === 'applause' ? 70 : 40;
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        const envA = Math.min(1, t / 0.25) * (t < secs - 1.4 ? 1 : Math.max(0, (secs - t) / 1.4));
        if (r() < rate * envA / sr) {
          const len = Math.floor(sr * R2(r, 0.006, 0.014));
          const a = R2(r, 0.2, 0.6);
          const tmp = new Float32Array(len + 20);
          for (let k = 0; k < tmp.length; k++) tmp[k] = (r() * 2 - 1) * Math.exp(-k / (len * 0.4));
          filt(tmp, 'bandpass', R2(r, 900, 2600), 1.2, 0, sr);
          for (let k = 0; k < tmp.length && i + k < n; k++) d[i + k] += tmp[k] * a;
        }
      }
    }
    if (kind === 'cheer' || kind === 'boo') {
      const voices = 9;
      const tmp = new Float32Array(n);
      for (let v = 0; v < voices; v++) {
        tmp.fill(0);
        const f0 = kind === 'cheer' ? R2(r, 180, 330) : R2(r, 95, 170);
        const t0 = R2(r, 0, 0.25), t1 = t0 + R2(r, 0.9, 1.6);
        let ph = 0;
        for (let i = Math.floor(t0 * sr); i < Math.min(n, t1 * sr); i++) {
          const p = (i / sr - t0) / (t1 - t0);
          const glide = kind === 'cheer' ? 1 + 0.45 * Math.sin(Math.PI * Math.min(1, p * 1.6)) : 1 - 0.25 * p;
          ph += f0 * glide * (1 + 0.01 * Math.sin(TAU * 5.5 * i / sr)) / sr;
          const saw = 2 * (ph - Math.floor(ph + 0.5));
          tmp[i] = saw * Math.sin(Math.PI * p) * (0.7 + 0.3 * Math.sin(TAU * 3 * p));
        }
        const a = tmp.slice(), b2 = tmp.slice();
        if (kind === 'cheer') { filt(a, 'bandpass', 750, 6, 0, sr); filt(b2, 'bandpass', 1300, 8, 0, sr); }
        else { filt(a, 'bandpass', 320, 6, 0, sr); filt(b2, 'bandpass', 800, 8, 0, sr); }
        for (let i = 0; i < n; i++) d[i] += (a[i] + 0.6 * b2[i]) * 0.5;
      }
      // breath/noise layer
      let lp = 0;
      for (let i = 0; i < n; i++) { const t = i / sr; lp += 0.15 * ((r() * 2 - 1) - lp); d[i] += lp * 0.15 * Math.sin(Math.PI * Math.min(1, t / (secs - 0.2))); }
      if (kind === 'cheer') { // a couple of whistles
        for (let w = 0; w < 2; w++) {
          const t0 = R2(r, 0.1, 0.6), len = R2(r, 0.35, 0.6), fw = R2(r, 1900, 2600);
          let ph = 0;
          for (let i = Math.floor(t0 * sr); i < Math.min(n, (t0 + len) * sr); i++) { const p = (i / sr - t0) / len; ph += TAU * fw * (1 + 0.25 * p - 0.3 * p * p) / sr; d[i] += Math.sin(ph) * 0.1 * Math.sin(Math.PI * p); }
        }
      }
    }
    let pk = 0; for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(d[i]));
    for (let i = 0; i < n; i++) d[i] *= 0.7 / (pk || 1);
    fadeIn(d, sr, 0.02);
  }, 2);
}

function thunderBuf(E) {
  return buf(E, 'thunder', 5.5, (d, sr, r, ch) => {
    let b = 0, lp = 0, env2 = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / sr;
      b = (b + 0.02 * (r() * 2 - 1)) / 1.02;
      lp += 0.3 * ((r() * 2 - 1) - lp);
      // rolling: random swells
      if (r() < 3 / sr) env2 = Math.min(1.4, env2 + R2(r, 0.3, 0.9));
      env2 *= 1 - 1.5 / sr;
      const crack = t < 0.35 ? lp * Math.exp(-t / 0.06) * 1.2 : 0;
      d[i] = b * 7 * (0.5 + env2) * Math.exp(-t / 1.8) * Math.min(1, t / 0.05) + crack;
    }
    filt(d, 'lowpass', 900, 0.6, 0, sr);
    let pk = 0; for (let i = 0; i < d.length; i++) pk = Math.max(pk, Math.abs(d[i]));
    for (let i = 0; i < d.length; i++) d[i] *= 0.8 / (pk || 1);
  }, 2);
}

// ---------------------------------------------------------------------------
// the effects

const FX = {
  click(E, t, o) {
    const g = out(E, o, 0.04, 0.5);
    const p = o.pitch;
    tone(E, t, 2100 * p, 0.03, g, { type: 'triangle', gain: 0.35, a: 0.001 });
    noise(E, t, 0.02, g, { type: 'highpass', f: 3500, gain: 0.25, a: 0.0005 });
  },
  hover(E, t, o) {
    const g = out(E, o, 0.03, 0.22);
    tone(E, t, 2900 * o.pitch, 0.025, g, { type: 'sine', gain: 0.3, a: 0.001 });
  },
  tick(E, t, o) {
    const g = out(E, o, 0.05, 0.4);
    play(E, st(E).bank.drum('woodblock'), t, g, { rate: 1.6 * o.pitch, gain: 0.7 });
  },
  open(E, t, o) {
    const g = out(E, o, 0.25, 0.6);
    note(E, 'celesta', 79, t, 0.4, g, 0.6); note(E, 'celesta', 86, t + 0.07, 0.5, g, 0.7);
    noise(E, t, 0.25, g, { f: 900, f2: 3000, Q: 1.2, gain: 0.08, shape: 'bell' });
  },
  close(E, t, o) {
    const g = out(E, o, 0.25, 0.55);
    note(E, 'celesta', 86, t, 0.3, g, 0.55); note(E, 'celesta', 79, t + 0.07, 0.5, g, 0.6);
    noise(E, t, 0.22, g, { f: 3000, f2: 800, Q: 1.2, gain: 0.07, shape: 'bell' });
  },
  hold(E, t, o) {
    const g = out(E, o, 0.08, 0.6);
    clack(E, t, g, 0.6, 0.8 * o.pitch);
    play(E, thudBuf(E, 'wood'), t, g, { gain: 0.4, rate: 1.3 });
    tone(E, t + 0.01, 620 * o.pitch, 0.12, g, { type: 'sine', gain: 0.18, f2: 930 * o.pitch });
  },
  release(E, t, o) {
    const g = out(E, o, 0.08, 0.9);
    clack(E, t, g, 0.4, 0.9 * o.pitch);
    tone(E, t + 0.01, 900 * o.pitch, 0.12, g, { type: 'sine', gain: 0.15, f2: 560 * o.pitch });
  },
  land(E, t, o) {
    const surface = o.surface || 'felt';
    const g = out(E, o, 0.06, 0.55 + 0.45 * o.intensity);
    clack(E, t, g, 0.7, o.pitch, null, surface === 'felt' ? 3800 : null);
    play(E, thudBuf(E, surface), t, g, { gain: 0.5 + 0.3 * o.intensity, rate: R(0.9, 1.1) });
    if (rnd() < 0.6) clack(E, t + R(0.035, 0.06), g, 0.25, o.pitch, null, 3000);
  },
  shake(E, t, o) {
    // dice rattling inside a leather cup, ~0.6 s (opts.duration to override)
    const dur = clamp(o.duration || 0.6, 0.2, 3);
    const nDice = clamp(Math.round(o.dice || 5), 1, 6);
    const g = out(E, o, 0.05, 0.75 + 0.3 * o.intensity);
    const muff = E.ctx.createBiquadFilter(); muff.type = 'lowpass'; muff.frequency.value = 3200; muff.Q.value = 1.2;
    const body = E.ctx.createBiquadFilter(); body.type = 'peaking'; body.frequency.value = 650; body.Q.value = 1.5; body.gain.value = 6;
    muff.connect(body); body.connect(g);
    const stroke = R(0.1, 0.13);
    const strokes = Math.max(2, Math.round(dur / stroke));
    for (let s = 0; s < strokes; s++) {
      const ts = t + s * stroke;
      // dice hit the cup wall at each reversal, then rattle among themselves
      const hits = Math.round(nDice * R(1.2, 2.2));
      for (let h = 0; h < hits; h++) {
        const dt = Math.pow(rnd(), 1.8) * stroke * 0.9;
        clack(E, ts + dt, muff, R(0.25, 0.7) * (1 - dt / stroke * 0.6), o.pitch * R(0.8, 1.1), R(-0.3, 0.3));
      }
      // cup thump & leather rub
      play(E, thudBuf(E, 'felt'), ts, g, { gain: 0.25, rate: R(1.4, 1.8) });
    }
    noise(E, t, dur, g, { kind: 'pink', f: 900, Q: 0.8, gain: 0.05, shape: 'bell' });
  },
  roll(E, t, o) {
    // dice tumbling onto the table: bounces with shrinking intervals, rolling rattles, die-die hits
    const nDice = clamp(Math.round(o.dice || 2 + o.intensity * 3), 1, 6);
    const surface = o.surface || 'felt';
    const g = out(E, o, 0.07, 0.6 + 0.3 * o.intensity);
    const lpF = surface === 'felt' ? 4200 : 9000;
    for (let k = 0; k < nDice; k++) {
      let tt = t + R(0, 0.07);
      let interval = R(0.1, 0.16) * (0.7 + 0.5 * o.intensity);
      let amp = R(0.6, 0.9);
      const pan = R(-0.5, 0.5);
      const bounces = 3 + Math.floor(rnd() * 3);
      for (let b = 0; b < bounces; b++) {
        clack(E, tt, g, amp, o.pitch, pan, lpF);
        play(E, thudBuf(E, surface), tt, g, { gain: amp * 0.55, rate: R(0.9, 1.15), pan });
        tt += interval; interval *= R(0.55, 0.7); amp *= 0.6;
      }
      // tumbling: quick low-level rattles
      const rolls = 2 + Math.floor(rnd() * 4);
      for (let r2 = 0; r2 < rolls; r2++) { tt += R(0.02, 0.05); clack(E, tt, g, amp * R(0.3, 0.7), o.pitch * 0.9, pan, lpF * 0.6); }
      if (k > 0 && rnd() < 0.5) clack(E, t + R(0.12, 0.3), g, 0.45, o.pitch * 1.15, pan); // dice collide
    }
    noise(E, t, 0.45 + 0.1 * nDice, g, { kind: 'pink', type: 'bandpass', f: surface === 'felt' ? 1200 : 2500, Q: 0.7, gain: 0.04, shape: 'bell' });
  },
  score(E, t, o) {
    // chime arpeggio rising with value (intensity)
    const g = out(E, o, 0.3, 0.7);
    const base = 74 + Math.round(o.intensity * 12);
    [0, 4, 7].forEach((iv, k) => note(E, 'celesta', base + iv, t + k * 0.055, 0.6, g, 0.65 + 0.1 * k));
    note(E, 'vibes', base + 12, t + 0.17, 0.8, g, 0.5);
  },
  scoreBig(E, t, o) {
    const g = out(E, o, 0.35, 0.75);
    const base = 72 + Math.round(o.intensity * 7);
    [0, 4, 7, 12, 16, 19].forEach((iv, k) => note(E, 'celesta', base + iv, t + k * 0.05, 0.8, g, 0.6 + 0.06 * k));
    [0, 4, 7, 11].forEach((iv) => note(E, 'vibes', base + iv, t + 0.3, 1.4, g, 0.55));
    FX.sparkle(E, t + 0.25, { ...o, volume: (o.volume ?? 1) * 0.6 });
  },
  zero(E, t, o) {
    // pen scratch + disappointed "bwomp"
    const g = out(E, o, 0.08, 0.7);
    const ctx = E.ctx;
    const src = ctx.createBufferSource(); src.buffer = E.noise.white; src.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 2.5;
    bp.frequency.setValueAtTime(2600, t); bp.frequency.linearRampToValueAtTime(1400, t + 0.35);
    const am = ctx.createGain(); am.gain.value = 0;
    const lfo = ctx.createOscillator(); lfo.type = 'sawtooth'; lfo.frequency.value = 38;
    const lg = ctx.createGain(); lg.gain.value = 0.25; lfo.connect(lg); lg.connect(am.gain);
    const env = ctx.createGain(); env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(0.6, t + 0.02); env.gain.linearRampToValueAtTime(0, t + 0.38);
    src.connect(bp); bp.connect(am); am.connect(env); env.connect(g);
    src.start(t, rnd()); src.stop(t + 0.45); lfo.start(t); lfo.stop(t + 0.45);
    tone(E, t + 0.08, 260 * o.pitch, 0.4, g, { type: 'triangle', gain: 0.25, f2: 110 * o.pitch, a: 0.01, lp: 900 });
  },
  bonus(E, t, o) {
    const g = out(E, o, 0.4, 0.6);
    const sc = [0, 4, 7, 9, 12, 16, 19, 21, 24];
    sc.forEach((iv, k) => note(E, 'glock', 76 + iv, t + k * 0.06, 0.5, g, 0.55 + k * 0.03));
    [0, 4, 7].forEach((iv) => note(E, 'vibes', 72 + iv, t + 0.55, 1.6, g, 0.6));
    FX.sparkle(E, t + 0.45, { ...o, volume: (o.volume ?? 1) * 0.7 });
  },
  yatzy(E, t, o) {
    // big brass fanfare: triplet pickup -> held major chord, timpani roll, cymbal, sparkles
    const g = out(E, o, 0.3, 0.9);
    const p = Math.round(12 * Math.log2(o.pitch || 1));
    const C = 67 + p; // G4
    const tr = 0.09;
    [[C - 7, 0], [C - 7, tr], [C - 7, 2 * tr], [C - 2, 3 * tr]].forEach(([m, dt]) => note(E, 'trumpet', m + 5, t + dt, tr * 0.85, g, 0.85));
    const tc = t + 4 * tr + 0.02;
    [C - 7, C - 3, C, C + 5].forEach((m) => note(E, 'brass', m, tc, 1.3, g, 0.9));
    note(E, 'trumpet', C + 5, tc, 1.3, g, 0.9);
    note(E, 'trumpet', C + 9, tc + 0.5, 0.9, g, 0.8);
    note(E, 'trombone', C - 19, tc, 1.3, g, 0.8);
    const bank = st(E).bank;
    for (let k = 0; k < 12; k++) bank.play({ i: 'drum', n: 'timp', m: 43 + p, v: 0.3 + k * 0.04 }, t + k * 0.03, 0.3, g);
    bank.play({ i: 'drum', n: 'timp', m: 36 + p, v: 1 }, tc, 2, g);
    bank.play({ i: 'drum', n: 'crash', v: 0.9 }, tc, 2, g);
    FX.sparkle(E, tc + 0.1, { ...o, volume: (o.volume ?? 1) * 0.8 });
    FX.sparkle(E, tc + 0.6, { ...o, volume: (o.volume ?? 1) * 0.6 });
  },
  levelup(E, t, o) {
    const g = out(E, o, 0.35, 0.65);
    const pent = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
    pent.forEach((iv, k) => note(E, 'synthpluck', 67 + iv, t + k * 0.045, 0.25, g, 0.6 + k * 0.03));
    [0, 4, 7, 11, 14].forEach((iv) => note(E, 'celesta', 79 + iv, t + 0.5, 1.2, g, 0.6));
    noise(E, t, 0.6, g, { f: 400, f2: 6000, Q: 1.5, gain: 0.08, shape: 'bell' });
    FX.sparkle(E, t + 0.5, o);
  },
  victory(E, t, o) {
    const g = out(E, o, 0.3, 0.85);
    const mel = [[60, 0, 0.14], [64, 0.15, 0.14], [67, 0.3, 0.14], [72, 0.45, 0.45], [67, 0.95, 0.14], [72, 1.1, 1.0]];
    mel.forEach(([m, dt, d]) => note(E, 'trumpet', m + 7, t + dt, d, g, 0.9));
    [[60, 64, 67], [65, 69, 72], [67, 71, 74], [60, 64, 67, 72]].forEach((ch, k) => ch.forEach((m) => note(E, 'brass', m, t + [0, 0.45, 0.95, 1.1][k], k === 3 ? 1.3 : 0.4, g, 0.75)));
    const bank = st(E).bank;
    bank.play({ i: 'drum', n: 'timp', m: 43, v: 0.9 }, t, 1, g);
    bank.play({ i: 'drum', n: 'timp', m: 36, v: 1 }, t + 1.1, 2, g);
    bank.play({ i: 'drum', n: 'crash', v: 0.8 }, t + 1.1, 2, g);
    note(E, 'tuba', 36, t + 1.1, 1.2, g, 0.9);
    FX.sparkle(E, t + 1.15, o);
  },
  defeat(E, t, o) {
    // sad trombone "wah wah wah waaah"
    const g = out(E, o, 0.25, 0.9);
    const ctx = E.ctx;
    const wah = ctx.createBiquadFilter(); wah.type = 'lowpass'; wah.Q.value = 6; wah.connect(g);
    const notes = [[55, 0, 0.42], [54, 0.48, 0.42], [53, 0.96, 0.42], [52, 1.44, 1.3]];
    for (const [m, dt, d] of notes) {
      note(E, 'trombone', m, t + dt, d, wah, 0.9);
      wah.frequency.setValueAtTime(400, t + dt);
      wah.frequency.linearRampToValueAtTime(1800, t + dt + 0.12);
      wah.frequency.linearRampToValueAtTime(500, t + dt + d);
    }
    const lfo = ctx.createOscillator(); lfo.frequency.value = 6; const lg = ctx.createGain(); lg.gain.value = 0;
    lg.gain.setValueAtTime(0, t + 1.6); lg.gain.linearRampToValueAtTime(500, t + 1.9);
    lfo.connect(lg); lg.connect(wah.frequency); lfo.start(t + 1.4); lfo.stop(t + 3);
  },
  error(E, t, o) {
    const g = out(E, o, 0.02, 0.5);
    tone(E, t, 185 * o.pitch, 0.09, g, { type: 'square', gain: 0.25, lp: 1100, a: 0.003 });
    tone(E, t + 0.12, 155 * o.pitch, 0.13, g, { type: 'square', gain: 0.25, lp: 1000, a: 0.003 });
  },
  whoosh(E, t, o) {
    const g = out(E, o, 0.15, 1.6);
    noise(E, t, 0.55, g, { kind: 'pink', f: 300 * o.pitch, f2: 1800 * o.pitch, Q: 1.4, gain: 0.5, shape: 'bell' });
    noise(E, t + 0.05, 0.45, g, { f: 900 * o.pitch, f2: 3500 * o.pitch, Q: 3, gain: 0.08, shape: 'bell' });
  },
  swoosh(E, t, o) {
    const g = out(E, o, 0.12, 1.1);
    noise(E, t, 0.25, g, { f: 1500 * o.pitch, f2: 5500 * o.pitch, Q: 1.8, gain: 0.35, shape: 'bell' });
  },
  coin(E, t, o) {
    const g = out(E, o, 0.18, 0.5);
    tone(E, t, 988 * o.pitch, 0.08, g, { type: 'square', gain: 0.18, a: 0.001, lp: 5000 });
    tone(E, t + 0.075, 1319 * o.pitch, 0.45, g, { type: 'square', gain: 0.18, a: 0.001, lp: 5000 });
    note(E, 'glock', 88 + Math.round(12 * Math.log2(o.pitch)), t + 0.075, 0.5, g, 0.5);
  },
  applause(E, t, o) {
    const g = out(E, o, 0.2, 0.6 + 0.4 * o.intensity);
    play(E, crowdBuf(E, 'applause'), t, g, { rate: R(0.95, 1.05) });
  },
  cheer(E, t, o) {
    const g = out(E, o, 0.25, 0.75 + 0.3 * o.intensity);
    play(E, crowdBuf(E, 'cheer'), t, g, { rate: R(0.96, 1.06) * o.pitch });
  },
  boo(E, t, o) {
    const g = out(E, o, 0.25, 0.8);
    play(E, crowdBuf(E, 'boo'), t, g, { rate: R(0.95, 1.05) * o.pitch });
  },
  page(E, t, o) {
    const g = out(E, o, 0.1, 0.6);
    const ctx = E.ctx;
    const n = noise(E, t, 0.32, g, { f: 2600 * o.pitch, f2: 1400 * o.pitch, Q: 0.9, gain: 0.45, shape: 'bell' });
    const lfo = ctx.createOscillator(); lfo.frequency.value = 55; const lg = ctx.createGain(); lg.gain.value = 0.15; lfo.connect(lg); lg.connect(n.gain);
    lfo.start(t); lfo.stop(t + 0.35);
    noise(E, t + 0.22, 0.08, g, { type: 'highpass', f: 3000, gain: 0.15 });
  },
  typewriter(E, t, o) {
    const g = out(E, o, 0.06, 0.55);
    noise(E, t, 0.012, g, { type: 'highpass', f: 2200, gain: 0.6, a: 0.0005 });
    tone(E, t, R(110, 140), 0.035, g, { type: 'sine', gain: 0.5, a: 0.001 });
    noise(E, t + 0.004, 0.03, g, { f: 900, Q: 2, gain: 0.25 });
    tone(E, t + 0.002, R(3000, 3400), 0.04, g, { type: 'sine', gain: 0.05 });
    if (o.bell) note(E, 'glock', 93, t + 0.05, 0.8, g, 0.6);
  },
  thunder(E, t, o) {
    const g = out(E, o, 0.35, 0.95);
    play(E, thunderBuf(E), t, g, { rate: R(0.85, 1.1) * o.pitch });
  },
  pop(E, t, o) {
    const g = out(E, o, 0.08, 0.6);
    tone(E, t, 320 * o.pitch, 0.07, g, { type: 'sine', gain: 0.5, f2: 1100 * o.pitch, a: 0.001 });
    noise(E, t, 0.01, g, { type: 'highpass', f: 2000, gain: 0.15, a: 0.0005 });
  },
  sparkle(E, t, o) {
    const g = out(E, o, 0.5, 0.35);
    const pent = [0, 2, 4, 7, 9];
    const n = 9 + Math.floor(rnd() * 6);
    for (let k = 0; k < n; k++) {
      const m = 91 + pent[Math.floor(rnd() * 5)] + 12 * Math.floor(rnd() * 2);
      const tt = t + Math.pow(rnd(), 1.3) * 0.7;
      const pg = E.ctx.createStereoPanner ? E.ctx.createStereoPanner() : null;
      if (pg) { pg.pan.value = R(-0.8, 0.8); pg.connect(g); }
      tone(E, tt, mtof(m) * o.pitch, R(0.15, 0.35), pg || g, { type: 'sine', gain: R(0.08, 0.2), a: 0.002 });
    }
  },
  stamina(E, t, o) {
    // energising swell: rising filtered chord + heartbeat + sparkle
    const g = out(E, o, 0.3, 0.6);
    const ctx = E.ctx;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 4;
    lp.frequency.setValueAtTime(300, t); lp.frequency.exponentialRampToValueAtTime(5000, t + 0.8);
    lp.connect(g);
    for (const m of [60, 64, 67, 72]) tone(E, t, mtof(m), 0.95, lp, { type: 'sawtooth', gain: 0.1, f2: mtof(m + 12), a: 0.3 });
    const bank = st(E).bank;
    bank.play({ i: 'drum', n: 'kickSoft', v: 0.8 }, t, 0.3, g); bank.play({ i: 'drum', n: 'kickSoft', v: 0.6 }, t + 0.16, 0.3, g);
    FX.sparkle(E, t + 0.7, { ...o, volume: (o.volume ?? 1) * 0.7 });
  },
  strength(E, t, o) {
    // heavy impact + metallic clang + power stab
    const g = out(E, o, 0.25, 0.85);
    const bank = st(E).bank;
    bank.play({ i: 'drum', n: 'kickDeep', v: 1 }, t, 1, g);
    bank.play({ i: 'drum', n: 'timp', m: 38, v: 1 }, t, 1.5, g);
    const clang = buf(E, 'clang', 1.6, (d, sr) => { modal(d, sr, 310, [[1, 1, 0.9], [2.37, 0.7, 0.6], [3.91, 0.5, 0.45], [5.4, 0.35, 0.3], [6.8, 0.2, 0.2]]); for (let i = 0; i < d.length; i++) d[i] *= 0.25; });
    play(E, clang, t + 0.01, g, { gain: 0.6, rate: o.pitch });
    [40, 47, 52].forEach((m) => note(E, 'distgtr', m, t, 0.8, g, 0.9));
    noise(E, t, 0.3, g, { type: 'lowpass', f: 600, gain: 0.3 });
  },
};

// ---------------------------------------------------------------------------

const MIN_GAP = { hover: 0.04, tick: 0.02, click: 0.025, land: 0.012, typewriter: 0.02, pop: 0.02 };
const last = new Map();
let recent = [];

/** Play an effect on a given engine at time `when` (default: now). For tests / offline rendering. */
export function playSfx(E, name, opts = {}, when) {
  const fx = FX[name];
  if (!fx || !E) return false;
  const t = when != null ? when : E.ctx.currentTime + 0.005;
  const o = { ...opts };
  o.intensity = clamp(o.intensity == null ? 0.5 : Number(o.intensity) || 0, 0, 1);
  o.pitch = clamp(o.pitch == null ? 1 : Number(o.pitch) || 1, 0.25, 4);
  o.pan = clamp(Number(o.pan) || 0, -1, 1);
  fx(E, t, o);
  return true;
}

/** Contract entry point: sfx(name, {intensity, pan, pitch}). Never throws. */
export function sfx(name, opts = {}) {
  try {
    const E = audio.engine;
    if (!E || !FX[name] || audio.muted) return;
    const ctx = E.ctx;
    if (ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const gap = MIN_GAP[name] ?? 0.03;
    const l = last.get(name);
    if (l != null && now - l < gap) return;
    recent = recent.filter((x) => now - x < 1);
    if (recent.length > 48) return; // voice budget
    recent.push(now);
    last.set(name, now);
    playSfx(E, name, opts || {});
  } catch (e) {
    console.warn('[audio] sfx', name, e);
  }
}

export default sfx;
