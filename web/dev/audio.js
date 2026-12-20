// YaY audio workbench: listen to every track and effect, plus an offline
// render/analysis harness used by automated tests (window.yayAudioTest).
import { audio, createEngine } from '../js/audio/engine.js';
import { TRACKS, playTrack, stopMusic, setIntensity, createMusicPlayer } from '../js/audio/music.js';
import { sfx, SFX_NAMES, playSfx } from '../js/audio/sfx.js';

const $ = (id) => document.getElementById(id);
const lang = (navigator.language || 'en').startsWith('sv') ? 'sv' : 'en';

function gesture() { audio.init(); }
document.addEventListener('pointerdown', gesture, { capture: true });
document.addEventListener('keydown', gesture, { capture: true });

// ---- UI
const trackBox = $('tracks');
TRACKS.forEach((t, i) => {
  const b = document.createElement('button');
  const label = i < 40 ? `L${i + 1}${t.boss ? ' ★' : ''}` : ['Menu', 'Demo', 'Victory', 'Finale'][i - 40];
  b.innerHTML = `${label} · ${t.name[lang]}<small>${t.style} · ${t.bpm} bpm${t.scene ? ' · ' + t.scene : ''}</small>`;
  b.addEventListener('click', () => {
    audio.init();
    playTrack(i);
    document.querySelectorAll('#tracks button').forEach((x) => x.classList.remove('on'));
    b.classList.add('on');
    $('now').textContent = `${i}: ${t.name[lang]} (${t.style}, ${t.bpm} bpm)`;
  });
  trackBox.appendChild(b);
});
const sfxBox = $('sfx');
for (const name of SFX_NAMES) {
  const b = document.createElement('button');
  b.textContent = name;
  b.addEventListener('click', () => { audio.init(); sfx(name, { intensity: Math.random() }); });
  if (name === 'hover') b.addEventListener('pointerenter', () => sfx('hover'));
  sfxBox.appendChild(b);
}
for (const bus of ['master', 'music', 'sfx']) {
  const el = $('vol-' + bus);
  el.value = audio.getVolume(bus);
  el.addEventListener('input', () => audio.setVolume(bus, +el.value));
}
$('intensity').addEventListener('input', (e) => setIntensity(+e.target.value));
$('mute').addEventListener('change', (e) => audio.mute(e.target.checked));
$('stop').addEventListener('click', () => { stopMusic(1); $('now').textContent = '–'; });
document.addEventListener('visibilitychange', () => { if (document.hidden) audio.suspend(); else audio.resume(); });

$('render').addEventListener('click', async () => {
  const idx = Math.max(0, TRACKS.findIndex((_, i) => document.querySelectorAll('#tracks button')[i].classList.contains('on')));
  $('render-out').textContent = 'rendering…';
  const r = await renderTrack(idx, 10);
  $('render-out').textContent = `track ${idx}: ${r.renderMs.toFixed(0)} ms, peak ${r.stats.peakDb.toFixed(1)} dBFS, rms ${r.stats.rmsDb.toFixed(1)} dBFS`;
});

// ---- offline harness
function analyse(buffer) {
  const chans = [];
  for (let c = 0; c < buffer.numberOfChannels; c++) chans.push(buffer.getChannelData(c));
  const n = buffer.length, sr = buffer.sampleRate;
  let peak = 0, sum = 0, nan = 0, clip = 0;
  for (const d of chans) for (let i = 0; i < n; i++) {
    const x = d[i];
    if (!(x === x)) { nan++; continue; }
    const a = Math.abs(x); if (a > peak) peak = a; if (a >= 0.999) clip++; sum += x * x;
  }
  const rms = Math.sqrt(sum / (n * chans.length));
  // silence windows (500 ms) after the first second
  const win = Math.floor(sr / 2); let silent = 0, windows = 0;
  for (let w = sr; w + win <= n; w += win) {
    let s = 0; for (let i = w; i < w + win; i++) s += chans[0][i] * chans[0][i];
    windows++; if (Math.sqrt(s / win) < 0.001) silent++;
  }
  // coarse spectrum: 16 log bands via Goertzel-free DFT on a few windows
  const bands = new Array(16).fill(0);
  const N = 2048;
  for (let w = sr; w + N < n; w += Math.floor(sr * 0.75)) {
    for (let b = 0; b < 16; b++) {
      const f = 50 * Math.pow(2, b * 0.55);
      const k = 2 * Math.PI * f / sr;
      let re = 0, im = 0;
      for (let i = 0; i < N; i++) { const x = chans[0][w + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)); re += x * Math.cos(k * i); im += x * Math.sin(k * i); }
      bands[b] += Math.sqrt(re * re + im * im);
    }
  }
  const bs = bands.reduce((a, b) => a + b, 0) || 1;
  // onset envelope -> tempo estimate (autocorrelation 60..220 bpm)
  const hop = 512; const env = [];
  let prevE = 0;
  for (let i = 0; i + hop < n; i += hop) { let e = 0; for (let j = i; j < i + hop; j++) e += chans[0][j] * chans[0][j]; const v = Math.max(0, e - prevE); env.push(v); prevE = e; }
  let best = 0, bestBpm = 0;
  for (let bpm = 60; bpm <= 220; bpm++) {
    const lag = Math.round((60 / bpm) * sr / hop);
    let s = 0; for (let i = lag; i < env.length; i++) s += env[i] * env[i - lag];
    s /= Math.max(1, env.length - lag);
    if (s > best) { best = s; bestBpm = bpm; }
  }
  return {
    peak, peakDb: 20 * Math.log10(peak || 1e-9), rms, rmsDb: 20 * Math.log10(rms || 1e-9), nan, clip, silentWindows: silent, windows,
    spectrum: bands.map((x) => x / bs), tempoGuess: bestBpm,
  };
}

function wavBase64(buffer) {
  const ch = buffer.numberOfChannels, n = buffer.length, sr = buffer.sampleRate;
  const bytes = new ArrayBuffer(44 + n * ch * 2);
  const v = new DataView(bytes);
  const ws = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  ws(0, 'RIFF'); v.setUint32(4, 36 + n * ch * 2, true); ws(8, 'WAVE'); ws(12, 'fmt '); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, ch, true); v.setUint32(24, sr, true); v.setUint32(28, sr * ch * 2, true);
  v.setUint16(32, ch * 2, true); v.setUint16(34, 16, true); ws(36, 'data'); v.setUint32(40, n * ch * 2, true);
  const data = []; for (let c = 0; c < ch; c++) data.push(buffer.getChannelData(c));
  let o = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) { const x = Math.max(-1, Math.min(1, data[c][i])); v.setInt16(o, x < 0 ? x * 0x8000 : x * 0x7fff, true); o += 2; }
  let s = ''; const u8 = new Uint8Array(bytes);
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}

async function renderTrack(index, seconds = 20, { sr = 44100, intensity = 0.5, wav = false, offset = 0 } = {}) {
  const total = seconds + offset;
  const ctx = new OfflineAudioContext(2, Math.floor(sr * total), sr);
  const eng = createEngine(ctx);
  const p = createMusicPlayer(eng);
  p.intensity = intensity;
  const t0 = performance.now();
  p.playTrack(index, { fade: 0.05, at: 0 });
  // emulate the live lookahead scheduler: schedule in small chunks while rendering
  const step = 0.25;
  let schedMs = 0;
  p.scheduleUntil(step * 2, 0);
  for (let t = step; t < total; t += step) {
    ctx.suspend(t).then(() => { const a = performance.now(); p.scheduleUntil(t + step * 2, t); p.warmSome(4); schedMs += performance.now() - a; ctx.resume(); });
  }
  const buf = await ctx.startRendering();
  const renderMs = performance.now() - t0;
  let use = buf;
  if (offset > 0) { // analyse only the tail part
    const o = new OfflineAudioContext(2, Math.floor(sr * seconds), sr).createBuffer(2, Math.floor(sr * seconds), sr);
    for (let c = 0; c < 2; c++) o.getChannelData(c).set(buf.getChannelData(c).subarray(Math.floor(offset * sr), Math.floor(offset * sr) + o.length));
    use = o;
  }
  return { index, schedMs, renderMs, stats: analyse(use), wav: wav ? wavBase64(use) : null };
}

async function renderSfx(name, opts = {}, { sr = 44100, seconds = 3.5, wav = false } = {}) {
  const ctx = new OfflineAudioContext(2, Math.floor(sr * seconds), sr);
  const eng = createEngine(ctx);
  const t0 = performance.now();
  const ok = playSfx(eng, name, opts, 0.05);
  const buf = await ctx.startRendering();
  return { name, ok, renderMs: performance.now() - t0, stats: analyse(buf), wav: wav ? wavBase64(buf) : null };
}

window.yayAudioTest = { renderTrack, renderSfx, TRACKS, SFX_NAMES, audio, playTrack, sfx, stopMusic, setIntensity };
