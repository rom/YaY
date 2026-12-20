// YaY – Yet another Yatzi · audio engine
// Owns the AudioContext, the bus graph (master / music / sfx), master
// dynamics (glue compressor + safety limiter) and two generated convolution
// reverbs (a warm room for music, a shorter one for sound effects).
// Everything is procedural – no audio files are ever loaded.
//
// The graph can be built on any BaseAudioContext (createEngine(ctx)), which
// lets the music/sfx code render into an OfflineAudioContext for testing.

export const TAU = Math.PI * 2;
export const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

/** Small fast seeded PRNG (mulberry32). Returns a function -> [0,1). */
export function mulberry32(seed) {
  let a = (seed >>> 0) || 0x9e3779b9;
  return function rand() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Generate a stereo reverb impulse response: early reflections + a diffuse
 * exponentially decaying tail whose high frequencies die faster (damping). */
export function makeImpulse(ctx, { seconds = 2.4, decay = 2.2, predelay = 0.012, damp = 0.55, early = 0.5, seed = 7 } = {}) {
  const sr = ctx.sampleRate;
  const len = Math.max(1, Math.floor(sr * seconds));
  const buf = ctx.createBuffer(2, len, sr);
  const rnd = mulberry32(seed);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    const pre = Math.floor(predelay * sr * (ch ? 1.13 : 1));
    // diffuse tail: noise -> time-varying one-pole lowpass (darker over time)
    let lp = 0;
    for (let i = pre; i < len; i++) {
      const t = (i - pre) / sr;
      const env = Math.pow(1 - (i - pre) / (len - pre), decay * 1.6) * Math.exp(-t * (3.2 / seconds));
      const k = clamp(0.95 - damp * (t / seconds) * 1.4, 0.05, 0.95); // lowpass coefficient
      const n = rnd() * 2 - 1;
      lp += k * (n - lp);
      // slow build-up of density during the first 60ms
      const build = 1 - Math.exp(-t / 0.018);
      d[i] = lp * env * build;
    }
    // early reflections: a handful of discrete taps
    const taps = 14;
    for (let j = 0; j < taps; j++) {
      const tt = predelay + 0.004 + rnd() * 0.075;
      const idx = Math.floor(tt * sr);
      if (idx < len) d[idx] += (rnd() < 0.5 ? -1 : 1) * early * (1 - tt / 0.09) * (0.4 + rnd() * 0.6);
    }
  }
  // normalise energy so different sizes have comparable loudness
  let e = 0;
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) e += d[i] * d[i];
  }
  const norm = 1 / Math.sqrt(e / 2 + 1e-9) * 0.9;
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] *= norm;
  }
  return buf;
}

function makeNoise(ctx, seconds, kind, seed) {
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * seconds);
  const buf = ctx.createBuffer(1, len, sr);
  const d = buf.getChannelData(0);
  const rnd = mulberry32(seed);
  if (kind === 'pink') {
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const w = rnd() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.969 * b2 + w * 0.153852; b3 = 0.8665 * b3 + w * 0.3104856;
      b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
      d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    }
  } else if (kind === 'brown') {
    let last = 0;
    for (let i = 0; i < len; i++) {
      last = (last + 0.02 * (rnd() * 2 - 1)) / 1.02;
      d[i] = last * 3.5;
    }
  } else {
    for (let i = 0; i < len; i++) d[i] = rnd() * 2 - 1;
  }
  return buf;
}

/** Build the full bus graph on a context. Returns the engine object used by
 * music.js and sfx.js. */
export function createEngine(ctx) {
  const now = () => ctx.currentTime;
  const g = (v = 1) => { const n = ctx.createGain(); n.gain.value = v; return n; };

  // ---- master chain: master gain -> DC/rumble highpass -> glue comp -> limiter -> out
  const master = g(1);
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass'; hp.frequency.value = 24; hp.Q.value = 0.6;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16; comp.knee.value = 9; comp.ratio.value = 3;
  comp.attack.value = 0.006; comp.release.value = 0.2;
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -4; limiter.knee.value = 0; limiter.ratio.value = 20;
  limiter.attack.value = 0.001; limiter.release.value = 0.09;
  const out = g(0.84);
  const muteGain = g(1);
  master.connect(hp); hp.connect(comp); comp.connect(limiter); limiter.connect(out);
  out.connect(muteGain); muteGain.connect(ctx.destination);

  // ---- music bus: dry input + reverb send
  const music = g(1);
  const musicIn = g(1);
  const musicVerbIn = g(1);
  const musicVerb = ctx.createConvolver();
  musicVerb.normalize = false;
  musicVerb.buffer = makeImpulse(ctx, { seconds: 2.6, decay: 1.9, predelay: 0.018, damp: 0.6, seed: 11 });
  const musicVerbOut = g(0.42);
  const musicVerbHP = ctx.createBiquadFilter();
  musicVerbHP.type = 'highpass'; musicVerbHP.frequency.value = 180;
  musicIn.connect(music);
  musicVerbIn.connect(musicVerbHP); musicVerbHP.connect(musicVerb); musicVerb.connect(musicVerbOut); musicVerbOut.connect(music);
  music.connect(master);

  // ---- sfx bus
  const sfx = g(1);
  const sfxIn = g(1);
  const sfxVerbIn = g(1);
  const sfxVerb = ctx.createConvolver();
  sfxVerb.normalize = false;
  sfxVerb.buffer = makeImpulse(ctx, { seconds: 1.5, decay: 2.4, predelay: 0.008, damp: 0.5, seed: 23 });
  const sfxVerbOut = g(0.38);
  sfxIn.connect(sfx);
  sfxVerbIn.connect(sfxVerb); sfxVerb.connect(sfxVerbOut); sfxVerbOut.connect(sfx);
  sfx.connect(master);

  const noise = {
    white: makeNoise(ctx, 2.5, 'white', 101),
    pink: makeNoise(ctx, 2.5, 'pink', 202),
    brown: makeNoise(ctx, 3, 'brown', 303),
  };

  return {
    ctx, now, master, music, sfx, musicIn, musicVerbIn, sfxIn, sfxVerbIn,
    compressor: comp, limiter, out, muteGain, noise,
    buses: { master, music, sfx },
  };
}

// ---------------------------------------------------------------------------
// Singleton used by the game.

const DEFAULT_VOL = { master: 0.85, music: 0.6, sfx: 0.8 };
const volToGain = (v) => { v = clamp(+v || 0, 0, 1); return v * v; }; // perceptual-ish curve

const readyListeners = [];

export const audio = {
  ctx: null,
  engine: null,
  muted: false,
  ready: false,
  _vol: { ...DEFAULT_VOL },

  /** Create the AudioContext (call from the first user gesture). Safe to call
   * repeatedly; later calls just resume. opts.context may supply an existing
   * (e.g. Offline) context. */
  init(opts = {}) {
    if (this.engine) { this.resume(); return this; }
    try {
      let ctx = opts.context;
      if (!ctx) {
        const Ctx = (typeof window !== 'undefined') && (window.AudioContext || window.webkitAudioContext);
        if (!Ctx) return this;
        ctx = new Ctx({ latencyHint: 'interactive' });
      }
      this.ctx = ctx;
      this.engine = createEngine(ctx);
      this.ready = true;
      for (const k of Object.keys(this._vol)) this._apply(k, true);
      this.mute(this.muted);
      if (ctx.state === 'suspended' && ctx.resume) ctx.resume().catch(() => {});
      for (const fn of readyListeners.splice(0)) { try { fn(this.engine); } catch (e) { console.warn('[audio] ready listener', e); } }
    } catch (e) {
      console.warn('[audio] init failed', e);
      this.engine = null; this.ctx = null; this.ready = false;
    }
    return this;
  },

  /** Run fn(engine) once the engine exists (immediately if it already does). */
  onReady(fn) {
    if (this.engine) { try { fn(this.engine); } catch (e) { console.warn(e); } }
    else readyListeners.push(fn);
  },

  _apply(bus, instant) {
    if (!this.engine) return;
    const node = this.engine.buses[bus];
    if (!node) return;
    const v = volToGain(this._vol[bus]);
    const t = this.ctx.currentTime;
    try {
      node.gain.cancelScheduledValues(t);
      if (instant) node.gain.setValueAtTime(v, t);
      else { node.gain.setValueAtTime(node.gain.value, t); node.gain.setTargetAtTime(v, t, 0.04); }
    } catch (e) { node.gain.value = v; }
  },

  setVolume(bus, v) {
    if (!(bus in this._vol)) return;
    this._vol[bus] = clamp(Number(v) || 0, 0, 1);
    this._apply(bus, false);
  },

  getVolume(bus) { return bus in this._vol ? this._vol[bus] : 0; },

  mute(on = true) {
    this.muted = !!on;
    if (!this.engine) return;
    const gn = this.engine.muteGain.gain;
    const t = this.ctx.currentTime;
    try { gn.cancelScheduledValues(t); gn.setValueAtTime(gn.value, t); gn.setTargetAtTime(this.muted ? 0 : 1, t, 0.03); }
    catch (e) { gn.value = this.muted ? 0 : 1; }
  },

  resume() {
    try { if (this.ctx && this.ctx.state === 'suspended' && this.ctx.resume) return this.ctx.resume().catch(() => {}); }
    catch (e) { /* ignore */ }
    return Promise.resolve();
  },

  suspend() {
    try { if (this.ctx && this.ctx.state === 'running' && this.ctx.suspend) return this.ctx.suspend().catch(() => {}); }
    catch (e) { /* ignore */ }
    return Promise.resolve();
  },
};

export default audio;
