// Dev preview for scenes (no inline scripts; CSP script-src 'self').
// URL params: scene, v, night=1, aspect=WxH|window, n, stage=full|right|bottom, outline=0, bar=0, perf=1, t=seconds(freeze)
import { SCENES, createScene } from '../js/art/scenes.js';

const $ = (id) => document.getElementById(id);
const q = new URLSearchParams(location.search);
const cv = $('cv');
const ctx = cv.getContext('2d');
let scene = null;
let W = 0, H = 0, DPR = 1;

for (const s of SCENES) {
  const o = document.createElement('option');
  o.value = s.id; o.textContent = `${s.name.en} (${s.id})`;
  $('scene').appendChild(o);
}
if (q.get('scene')) $('scene').value = q.get('scene');
if (q.get('v')) $('variant').value = q.get('v');
if (q.get('night') === '1') $('night').checked = true;
if (q.get('aspect')) $('aspect').value = q.get('aspect');
if (q.get('n')) $('seats').value = q.get('n');
if (q.get('stage')) $('stage').value = q.get('stage');
if (q.get('outline') === '0') $('outline').checked = false;
if (q.get('bar') === '0') { $('hidebar').checked = true; }
const freezeT = q.get('t') !== null ? parseFloat(q.get('t')) : null;

function applyBar() { $('bar').classList.toggle('hidden', $('hidebar').checked); }
applyBar();

function stageRect() {
  const s = $('stage').value;
  if (s === 'right') return { x: 0, y: 0, w: W * 0.68, h: H };
  if (s === 'bottom') return { x: 0, y: 0, w: W, h: H * 0.62 };
  return { x: 0, y: 0, w: W, h: H };
}

function layout() {
  const a = $('aspect').value;
  const vw = window.innerWidth, vh = window.innerHeight;
  if (a === 'window') { W = vw; H = vh; }
  else { const [w, h] = a.split('x').map(Number); W = w; H = h; }
  DPR = parseFloat(q.get('dpr') || '') || window.devicePixelRatio || 1;
  const fit = Math.min(vw / W, vh / H, 1);
  cv.style.width = W * fit + 'px';
  cv.style.height = H * fit + 'px';
  cv.width = Math.round(W * DPR);
  cv.height = Math.round(H * DPR);
  if (scene) { scene.resize(W, H, DPR); scene.setStage(stageRect()); }
}

function build() {
  if (scene) scene.dispose();
  scene = createScene($('scene').value, { variant: +$('variant').value, night: $('night').checked });
  scene.resize(W, H, DPR);
  scene.setStage(stageRect());
  window.__scene = scene;
}

function placeholder(g, x, y, h, i) {
  const hue = [200, 20, 120][i % 3];
  g.save();
  g.fillStyle = `hsla(${hue},45%,45%,0.92)`;
  g.strokeStyle = 'rgba(255,255,255,0.6)';
  g.lineWidth = Math.max(1, h * 0.004);
  const sh = h * 0.13, hr = h * 0.06;
  g.beginPath();
  g.moveTo(x - sh, y + h * 0.05);
  g.lineTo(x - sh, y - h * 0.3);
  g.quadraticCurveTo(x - sh, y - h * 0.36, x - sh * 0.4, y - h * 0.37);
  g.lineTo(x + sh * 0.4, y - h * 0.37);
  g.quadraticCurveTo(x + sh, y - h * 0.36, x + sh, y - h * 0.3);
  g.lineTo(x + sh, y + h * 0.05);
  g.closePath(); g.fill(); g.stroke();
  g.beginPath(); g.ellipse(x, y - h * 0.44, hr * 0.85, hr, 0, 0, Math.PI * 2); g.fill(); g.stroke();
  g.strokeStyle = 'rgba(255,255,0,0.9)';
  g.beginPath(); g.moveTo(x - h * 0.08, y); g.lineTo(x + h * 0.08, y); g.stroke();
  g.restore();
}

const times = [];
let last = performance.now();
let fpsAcc = 0, fpsN = 0, fpsT = 0;
function frame(now) {
  const t = freezeT !== null ? freezeT : now / 1000;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  const t0 = performance.now();
  scene.drawBack(ctx, t);
  const n = +$('seats').value;
  const seats = n ? scene.seats(n) : [];
  seats.forEach((s, i) => placeholder(ctx, s.x, s.y, s.h, i));
  scene.drawTable(ctx, t);
  scene.drawFront(ctx, t);
  const t1 = performance.now();
  times.push(t1 - t0);
  if (times.length > 240) times.shift();
  if ($('outline').checked) {
    const r = scene.tableRect();
    ctx.strokeStyle = 'rgba(255,0,255,0.9)'; ctx.lineWidth = 2; ctx.setLineDash([8, 6]);
    ctx.strokeRect(r.x, r.y, r.w, r.h); ctx.setLineDash([]);
    const st = stageRect();
    ctx.strokeStyle = 'rgba(0,255,255,0.6)'; ctx.strokeRect(st.x + 1, st.y + 1, st.w - 2, st.h - 2);
  }
  fpsAcc += now - last; fpsN++; last = now;
  if (now - fpsT > 500) {
    const avg = times.reduce((a, b) => a + b, 0) / times.length;
    $('fps').textContent = `${(1000 / (fpsAcc / fpsN)).toFixed(0)} fps · draw ${avg.toFixed(2)} ms · ${W}×${H}@${DPR}`;
    fpsAcc = 0; fpsN = 0; fpsT = now;
  }
  requestAnimationFrame(frame);
}

for (const id of ['scene', 'variant', 'night']) $(id).addEventListener('change', build);
$('aspect').addEventListener('change', layout);
$('stage').addEventListener('change', () => scene.setStage(stageRect()));
$('hidebar').addEventListener('change', applyBar);
window.addEventListener('resize', layout);

layout();
build();

// performance probe: average draw time of back+table+front over 120 frames
window.__perf = (frames = 120, flush = false) => {
  const ts = [];
  const n = +$('seats').value;
  for (let i = 0; i < 5; i++) { scene.drawBack(ctx, i / 60); scene.drawTable(ctx, i / 60); scene.drawFront(ctx, i / 60); }
  for (let i = 0; i < frames; i++) {
    const t = 10 + i / 60;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    const a = performance.now();
    scene.drawBack(ctx, t);
    if (n) scene.seats(n);
    scene.drawTable(ctx, t);
    scene.drawFront(ctx, t);
    if (flush) ctx.getImageData(0, 0, 1, 1); // force rasterisation each frame
    ts.push(performance.now() - a);
  }
  ctx.getImageData(0, 0, 1, 1); // flush
  const avg = ts.reduce((a, b) => a + b, 0) / ts.length;
  return { avg, max: Math.max(...ts), min: Math.min(...ts) };
};
window.__build = () => { const a = performance.now(); scene.resize(W, H, DPR); scene.setStage(stageRect()); return performance.now() - a; };
requestAnimationFrame(frame);
window.__ready = true;
