// YaY – Yet another Yatzi: cinematic film sequences (see docs/CONTRACTS.md §3).
//
//   playCinematic(kind, opts) -> { skip(), done: Promise<void> }
//
// kinds: 'intro' | 'levelIntro' | 'bossIntro' | 'victory' | 'defeat' | 'yatzy' | 'finale'
// opts : { canvas, lang, sceneId, characters:[ids], playerName, level, difficulty, score, xp, sfx(name) }
//        dev/testing extras: seek (start at t seconds), freeze (render one frame at `seek` and hold until skip()).
//
// Everything is procedural: the scene comes from scenes.js, the actors from characters.js, and the logo, title
// cards, 3D dice, particles (confetti, fireworks, sparkles, smoke, dust), lightning, spotlights, letterbox,
// vignette and film grain are generated here. Static artwork (logo, title cards, grain, glow sprites) is
// rendered once into offscreen canvases and cached.
import { SCENES, createScene } from './scenes.js';
import { createActor, getInfo, getQuote, BOSSES, ROSTER } from './characters.js';

const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const win = (t, a, b) => clamp((t - a) / (b - a));
const eIO = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const eOut = (t) => 1 - Math.pow(1 - t, 3);
const eIn = (t) => t * t * t;
const eBack = (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
const eElastic = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * (TAU / 3)) + 1);
const fadeIO = (t, a, b, f = 0.4) => Math.min(win(t, a, a + f), 1 - win(t, b - f, b));

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hexRgb(h) {
  h = String(h || '#888888').replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h.slice(0, 6), 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const rgba = (h, a) => { const [r, g, b] = hexRgb(h); return `rgba(${r},${g},${b},${a})`; };
function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h));
  return c;
}

// ------------------------------------------------------------------ text / i18n
const TXT = {
  en: {
    tagline: 'Yet another Yatzi', level: 'Level', boss: 'Boss', victory: 'Victory!', defeat: 'Defeat',
    yatzy: 'YATZY!', complete: 'Campaign complete!', champion: 'Grand Yatzimaster', xp: 'XP', score: 'Score',
    wellPlayed: 'Well played, {name}!', nextTime: 'Better luck next time, {name}', starring: 'Starring',
    bosses: 'The Bosses', credits: 'A game of dice, luck and nerve', code: 'Design, art, music & code',
    codeBy: 'Procedurally generated – no pixels were harmed', scenes: 'Locations', thanks: 'Thanks for playing!',
    you: 'You', press: 'Press any key', levelUp: 'Level up!',
    diff: { supereasy: 'Super easy', easy: 'Easy', normal: 'Normal', hard: 'Hard', superhard: 'Super hard', insane: 'Insane' },
  },
  sv: {
    tagline: 'Yet another Yatzi', level: 'Nivå', boss: 'Boss', victory: 'Seger!', defeat: 'Förlust',
    yatzy: 'YATZY!', complete: 'Kampanjen avklarad!', champion: 'Stor-Yatzimästare', xp: 'XP', score: 'Poäng',
    wellPlayed: 'Snyggt spelat, {name}!', nextTime: 'Bättre lycka nästa gång, {name}', starring: 'Medverkande',
    bosses: 'Bossarna', credits: 'Ett spel om tärningar, tur och nerver', code: 'Design, grafik, musik & kod',
    codeBy: 'Procedurellt genererat – inga pixlar kom till skada', scenes: 'Platser', thanks: 'Tack för att du spelade!',
    you: 'Du', press: 'Tryck på valfri tangent', levelUp: 'Ny nivå!',
    diff: { supereasy: 'Superlätt', easy: 'Lätt', normal: 'Normal', hard: 'Svår', superhard: 'Supersvår', insane: 'Vansinnig' },
  },
};
const tr = (lang, k) => (TXT[lang] || TXT.en)[k] ?? TXT.en[k];
const sceneName = (id, lang) => { const s = SCENES.find((x) => x.id === id); return s ? (s.name[lang] || s.name.en) : id; };

const FONT_SANS = '"Trebuchet MS", "Segoe UI", "Helvetica Neue", Arial, system-ui, sans-serif';
const FONT_SERIF = 'Georgia, "Times New Roman", "DejaVu Serif", serif';
const FONT_ROUND = '"Arial Rounded MT Bold", "Trebuchet MS", "Segoe UI", system-ui, sans-serif';

// ------------------------------------------------------------------ title cards (cached per text/size/style)
const STYLES = {
  gold: { fill: ['#fff7c9', '#ffd75a', '#e0a01f', '#a8650e'], line: '#3a1c05', inner: '#fff1b0', glow: '#ffb02e', font: FONT_ROUND, w: 900 },
  victory: { fill: ['#ffffff', '#ffe46b', '#ffae1c', '#d4620a'], line: '#4a1600', inner: '#fff6c8', glow: '#ffcf4a', font: FONT_ROUND, w: 900 },
  defeat: { fill: ['#f2f6ff', '#b9c6dc', '#7b8aa6', '#4a5670'], line: '#0c1220', inner: '#dfe7f7', glow: '#5a7ab8', font: FONT_SERIF, w: 700 },
  boss: { fill: ['#fff2e0', '#ff9a3c', '#e0281e', '#6a0810'], line: '#1a0004', inner: '#ffd1a0', glow: '#ff3a1a', font: FONT_SERIF, w: 900 },
  neon: { fill: ['#ffffff', '#9ff4ff', '#36c8ff', '#1060ff'], line: '#020a2a', inner: '#e8fcff', glow: '#3ad0ff', font: FONT_SANS, w: 900 },
  yatzy: { fill: ['#ffffff', '#fff06a', '#ff9d1e', '#ff2d6a'], line: '#2b0026', inner: '#ffffff', glow: '#ff7ad9', font: FONT_ROUND, w: 900 },
  white: { fill: ['#ffffff', '#f4efe6', '#d8d0c2', '#b8ad9c'], line: '#16100a', inner: '#ffffff', glow: '#ffffff', font: FONT_SANS, w: 800 },
  cream: { fill: ['#fffaf0', '#f8e9c8', '#e6cc96', '#c6a462'], line: '#2a1a08', inner: '#fffaf0', glow: '#ffdca0', font: FONT_SERIF, w: 700 },
};
const titleCache = new Map();
function makeTitle(text, sizePx, styleName = 'gold', opts = {}) {
  const key = `${text}|${Math.round(sizePx)}|${styleName}|${opts.spacing || 0}|${opts.italic ? 1 : 0}`;
  let T = titleCache.get(key);
  if (T) return T;
  if (titleCache.size > 80) titleCache.clear();
  const S = STYLES[styleName] || STYLES.gold;
  const size = Math.max(6, sizePx);
  const font = `${opts.italic ? 'italic ' : ''}${S.w} ${size}px ${S.font}`;
  const m = makeCanvas(4, 4).getContext('2d');
  m.font = font;
  const sp = (opts.spacing || 0) * size;
  const chars = [...text];
  const widths = chars.map((c) => m.measureText(c).width);
  const total = widths.reduce((a, b) => a + b, 0) + sp * Math.max(0, chars.length - 1);
  const pad = size * 0.55;
  const W = total + pad * 2, H = size * 1.5 + pad * 2;
  const c = makeCanvas(W, H);
  const g = c.getContext('2d');
  g.font = font; g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  const base = pad + size * 1.02;
  const letters = [];
  let x = pad;
  for (let i = 0; i < chars.length; i++) { letters.push({ ch: chars[i], x0: x, x1: x + widths[i] }); x += widths[i] + sp; }
  const each = (fn) => { for (const L of letters) if (L.ch.trim()) fn(L); };
  g.lineJoin = 'round'; g.miterLimit = 2;
  // glow
  g.save(); g.shadowColor = rgba(S.glow, 0.85); g.shadowBlur = size * 0.35; g.fillStyle = rgba(S.glow, 0.9);
  each((L) => g.fillText(L.ch, L.x0, base)); g.restore();
  // drop shadow / extrusion
  for (let k = 6; k >= 1; k--) {
    g.fillStyle = k === 6 ? 'rgba(0,0,0,.45)' : S.line;
    const o = size * 0.012 * k;
    each((L) => g.fillText(L.ch, L.x0 + o * 0.35, base + o));
  }
  // outline
  g.strokeStyle = S.line; g.lineWidth = size * 0.13;
  each((L) => g.strokeText(L.ch, L.x0, base));
  g.strokeStyle = S.inner; g.lineWidth = size * 0.045;
  each((L) => g.strokeText(L.ch, L.x0, base));
  // gradient body
  const gr = g.createLinearGradient(0, base - size * 0.8, 0, base + size * 0.12);
  gr.addColorStop(0, S.fill[0]); gr.addColorStop(0.38, S.fill[1]); gr.addColorStop(0.62, S.fill[2]); gr.addColorStop(1, S.fill[3]);
  g.fillStyle = gr;
  each((L) => g.fillText(L.ch, L.x0, base));
  // glossy top band
  g.save();
  g.globalCompositeOperation = 'source-atop';
  const gl = g.createLinearGradient(0, base - size * 0.8, 0, base - size * 0.3);
  gl.addColorStop(0, 'rgba(255,255,255,.55)'); gl.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gl; g.fillRect(0, base - size * 0.85, W, size * 0.5);
  g.restore();
  // a white silhouette used for the moving shine sweep
  const wc = makeCanvas(W, H);
  const wg = wc.getContext('2d'); wg.font = font; wg.fillStyle = '#fff';
  for (const L of letters) if (L.ch.trim()) wg.fillText(L.ch, L.x0, base);
  T = { c, wc, letters, W, H, base, size, pad, cy: base - size * 0.36 };
  titleCache.set(key, T);
  return T;
}
/**
 * draw a cached title centred at (cx, cy) in css px. `rt` is time since reveal start (s).
 * opts: {stagger, alpha, shine (0..1 sweep phase or null), scale, wobble, t, from:'drop'|'pop'|'fade'}
 */
function drawTitle(ctx, T, cx, cy, rt, dpr, o = {}) {
  const fit = Math.min(1, (ctx.canvas.width * 0.94) / T.W);
  const k = ((o.scale ?? 1) * fit) / dpr;
  const stagger = o.stagger ?? 0.05;
  const alpha = o.alpha ?? 1;
  if (alpha <= 0.002 || rt <= 0) return;
  const ox = cx - (T.W / 2) * k, oy = cy - T.cy * k;
  const n = T.letters.length;
  for (let i = 0; i < n; i++) {
    const L = T.letters[i];
    if (!L.ch.trim()) continue;
    const lt = clamp((rt - i * stagger) / 0.55);
    if (lt <= 0) continue;
    const a = clamp(lt * 2.2) * alpha;
    let s = 1, dy = 0, rot = 0;
    if (o.from === 'drop') { s = 1; dy = -(1 - eOut(lt)) * T.size * 1.4; rot = (1 - eOut(lt)) * (i % 2 ? 0.3 : -0.3); }
    else if (o.from === 'fade') { s = lerp(1.25, 1, eOut(lt)); }
    else s = eBack(lt);
    if (o.wobble) { const w = o.wobble; dy += Math.sin((o.t || 0) * 5 + i * 0.7) * T.size * 0.05 * w; rot += Math.sin((o.t || 0) * 3.3 + i) * 0.04 * w; }
    const lx0 = Math.max(0, L.x0 - T.size * 0.3), lx1 = Math.min(T.W, L.x1 + T.size * 0.3);
    const lcx = (L.x0 + L.x1) / 2;
    ctx.save();
    ctx.globalAlpha *= a;
    ctx.translate(ox + lcx * k, oy + T.cy * k + dy * k);
    ctx.rotate(rot); ctx.scale(s, s);
    ctx.drawImage(T.c, lx0, 0, lx1 - lx0, T.H, (lx0 - lcx) * k, -T.cy * k, (lx1 - lx0) * k, T.H * k);
    ctx.restore();
  }
  if (o.shine != null && o.shine > 0 && o.shine < 1) {
    // moving bright band (white silhouette slice drawn additively)
    const bw = T.size * 0.9;
    const bx = lerp(-bw, T.W, o.shine);
    const x0 = clamp(bx, 0, T.W), x1 = clamp(bx + bw, 0, T.W);
    if (x1 > x0 + 1) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const steps = 6;
      for (let j = 0; j < steps; j++) {
        const sx0 = lerp(x0, x1, j / steps), sx1 = lerp(x0, x1, (j + 1) / steps);
        const mid = (j + 0.5) / steps;
        ctx.globalAlpha = alpha * 0.55 * Math.sin(mid * Math.PI);
        ctx.drawImage(T.wc, sx0, 0, sx1 - sx0, T.H, ox + sx0 * k, oy, (sx1 - sx0) * k, T.H * k);
      }
      ctx.restore();
    }
  }
}

// plain subtitle-ish text with soft shadow
function plainText(ctx, text, x, y, size, o = {}) {
  ctx.save();
  ctx.font = `${o.italic ? 'italic ' : ''}${o.weight || 600} ${size}px ${o.font || FONT_SANS}`;
  ctx.textAlign = o.align || 'center'; ctx.textBaseline = 'middle';
  ctx.globalAlpha *= o.alpha ?? 1;
  if (o.spacing && 'letterSpacing' in ctx) ctx.letterSpacing = `${o.spacing * size}px`;
  if (o.cheap) { ctx.fillStyle = 'rgba(0,0,0,.7)'; ctx.fillText(text, x + size * 0.04, y + size * 0.07); }
  else { ctx.shadowColor = o.shadow || 'rgba(0,0,0,.75)'; ctx.shadowBlur = size * 0.35; ctx.shadowOffsetY = size * 0.06; }
  if (o.stroke) { ctx.lineJoin = 'round'; ctx.strokeStyle = o.stroke; ctx.lineWidth = size * 0.14; ctx.strokeText(text, x, y); }
  ctx.fillStyle = o.color || '#fff';
  ctx.fillText(text, x, y);
  ctx.restore();
}
function wrap(ctx, text, maxW) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let cur = '';
  for (const w of words) {
    const t = cur ? cur + ' ' + w : w;
    if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t;
  }
  if (cur) lines.push(cur);
  return lines;
}

// ------------------------------------------------------------------ 3D dice
const PIPS = {
  1: [[0, 0]], 2: [[-0.5, -0.5], [0.5, 0.5]], 3: [[-0.5, -0.5], [0, 0], [0.5, 0.5]],
  4: [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]],
  5: [[-0.5, -0.5], [0.5, -0.5], [0, 0], [-0.5, 0.5], [0.5, 0.5]],
  6: [[-0.5, -0.55], [0.5, -0.55], [-0.5, 0], [0.5, 0], [-0.5, 0.55], [0.5, 0.55]],
};
// faces: normal, u axis, v axis
const FACES = [
  { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] }, // front
  { n: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0] }, // back
  { n: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0] }, // right
  { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] }, // left
  { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] }, // top (y is down)
  { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1] }, // bottom
];
/** values for [front, back, right, left, top, bottom] such that `top` shows on top (opposites sum to 7) */
function dieFaces(top = 6, front = null) {
  const others = [1, 2, 3, 4, 5, 6].filter((v) => v !== top && v !== 7 - top);
  const f = front && others.includes(front) ? front : others[0];
  const r = others.find((v) => v !== f && v !== 7 - f);
  return [f, 7 - f, r, 7 - r, top, 7 - top];
}
function rot3(p, rx, ry, rz) {
  let [x, y, z] = p;
  let c = Math.cos(rx), s = Math.sin(rx);
  [y, z] = [y * c - z * s, y * s + z * c];
  c = Math.cos(ry); s = Math.sin(ry);
  [x, z] = [x * c + z * s, -x * s + z * c];
  c = Math.cos(rz); s = Math.sin(rz);
  [x, y] = [x * c - y * s, x * s + y * c];
  return [x, y, z];
}
const LIGHT = (() => { const v = [-0.45, -0.7, 0.75]; const l = Math.hypot(...v); return v.map((a) => a / l); })();
/**
 * pseudo-3D rounded die. (x,y) centre, s half-size in css px, rotation rx/ry/rz,
 * o: {faces, body, pip, edge, alpha, glow}
 */
function drawDie(ctx, x, y, s, rx, ry, rz, o = {}) {
  const faces = o.faces || [1, 6, 3, 4, 2, 5];
  const body = o.body || '#fbf7ee', pipC = o.pip || '#1d1a22', edge = o.edge || '#b9ae9c';
  const D = 6;
  const proj = (p) => { const f = D / (D - p[2]); return [x + p[0] * s * f, y + p[1] * s * f, p[2]]; };
  ctx.save();
  if (o.alpha != null) ctx.globalAlpha *= o.alpha;
  // silhouette (rounded hull) in edge colour
  const verts = [];
  for (const a of [-1, 1]) for (const b of [-1, 1]) for (const c of [-1, 1]) verts.push(proj(rot3([a, b, c], rx, ry, rz)));
  const hull = convexHull(verts);
  if (o.shadow) {
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,.28)';
    ctx.beginPath(); ctx.ellipse(x + s * 0.2, y + s * 1.25, s * 1.35, s * 0.35, 0, 0, TAU); ctx.fill();
    ctx.restore();
  }
  ctx.beginPath();
  hull.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
  ctx.closePath();
  ctx.lineJoin = 'round'; ctx.lineWidth = s * 0.28; ctx.strokeStyle = edge; ctx.fillStyle = edge;
  if (o.glow) { ctx.shadowColor = o.glow; ctx.shadowBlur = s * 1.2; }
  ctx.fill(); ctx.stroke();
  ctx.shadowBlur = 0;
  const [br, bg, bb] = hexRgb(body);
  for (let i = 0; i < 6; i++) {
    const F = FACES[i];
    const n = rot3(F.n, rx, ry, rz);
    if (n[2] <= 0.03) continue;
    const ctr = F.n;
    const c0 = proj(rot3(ctr, rx, ry, rz));
    const pu = proj(rot3([ctr[0] + F.u[0], ctr[1] + F.u[1], ctr[2] + F.u[2]], rx, ry, rz));
    const pv = proj(rot3([ctr[0] + F.v[0], ctr[1] + F.v[1], ctr[2] + F.v[2]], rx, ry, rz));
    const lam = clamp(0.5 + 0.6 * (n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]), 0.25, 1.12);
    ctx.save();
    ctx.transform(pu[0] - c0[0], pu[1] - c0[1], pv[0] - c0[0], pv[1] - c0[1], c0[0], c0[1]);
    const g = ctx.createRadialGradient(-0.35, -0.4, 0.1, 0, 0, 1.6);
    const sh = (m) => `rgb(${Math.min(255, br * lam * m) | 0},${Math.min(255, bg * lam * m) | 0},${Math.min(255, bb * lam * m) | 0})`;
    g.addColorStop(0, sh(1.08)); g.addColorStop(1, sh(0.86));
    ctx.fillStyle = g;
    rrect(ctx, -0.93, -0.93, 1.86, 1.86, 0.36); ctx.fill();
    // pips (sunken: dark with a tiny highlight)
    const v = faces[i];
    ctx.fillStyle = pipC;
    for (const [px, py] of PIPS[v] || []) {
      ctx.beginPath(); ctx.arc(px, py, v === 1 ? 0.26 : 0.19, 0, TAU); ctx.fill();
    }
    ctx.fillStyle = `rgba(255,255,255,${0.35 * lam})`;
    for (const [px, py] of PIPS[v] || []) {
      ctx.beginPath(); ctx.arc(px + 0.05, py + 0.07, v === 1 ? 0.1 : 0.07, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }
  ctx.restore();
}
function convexHull(pts) {
  const p = pts.map((q) => [q[0], q[1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
function rrect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

// ------------------------------------------------------------------ logo (cached)
const logoCache = new Map();
function makeLogo(sizePx) {
  const key = Math.round(sizePx);
  let L = logoCache.get(key);
  if (L) return L;
  if (logoCache.size > 6) logoCache.clear();
  const S = sizePx; // logo height of the letters
  const W = S * 3.1, H = S * 2.05;
  const c = makeCanvas(W, H);
  const g = c.getContext('2d');
  const cx = W / 2, base = S * 1.22;
  // back plate: soft radial glow
  const rg = g.createRadialGradient(cx, base - S * 0.4, S * 0.1, cx, base - S * 0.4, S * 1.5);
  rg.addColorStop(0, 'rgba(255,200,90,.35)'); rg.addColorStop(1, 'rgba(255,160,40,0)');
  g.fillStyle = rg; g.fillRect(0, 0, W, H);
  // dice behind the letters
  drawDie(g, cx + S * 1.12, base - S * 0.95, S * 0.26, -0.5, 0.65, 0.35, { faces: dieFaces(5, 3), body: '#d8203a', pip: '#fff6ea', edge: '#7c0c1e' });
  drawDie(g, cx - S * 1.2, base - S * 0.18, S * 0.2, -0.4, -0.6, -0.3, { faces: dieFaces(6, 2), body: '#fbf7ee', pip: '#1b1824', edge: '#a99c88' });
  // letters
  const parts = [
    { ch: 'Y', style: 'gold', dx: -S * 0.86, rot: -0.1, sc: 1.08 },
    { ch: 'a', style: 'yatzyA', dx: 0, rot: 0.06, sc: 0.86 },
    { ch: 'Y', style: 'gold', dx: S * 0.86, rot: 0.1, sc: 1.08 },
  ];
  const fontOf = (sc) => `900 ${S * sc}px ${FONT_ROUND}`;
  g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.lineJoin = 'round';
  for (const P of parts) {
    g.save();
    g.translate(cx + P.dx, base); g.rotate(P.rot);
    g.font = fontOf(P.sc);
    const sz = S * P.sc;
    g.save(); g.shadowColor = 'rgba(255,170,40,.9)'; g.shadowBlur = S * 0.3; g.fillStyle = 'rgba(255,170,40,.8)'; g.fillText(P.ch, 0, 0); g.restore();
    for (let k = 8; k >= 1; k--) { g.fillStyle = k > 6 ? 'rgba(0,0,0,.35)' : (P.style === 'gold' ? '#4a2205' : '#4a0718'); g.fillText(P.ch, k * sz * 0.006, k * sz * 0.012); }
    g.strokeStyle = P.style === 'gold' ? '#2e1303' : '#33020f'; g.lineWidth = sz * 0.14; g.strokeText(P.ch, 0, 0);
    g.strokeStyle = P.style === 'gold' ? '#fff0b0' : '#ffd0dc'; g.lineWidth = sz * 0.04; g.strokeText(P.ch, 0, 0);
    const gr = g.createLinearGradient(0, -sz * 0.78, 0, sz * 0.08);
    if (P.style === 'gold') { gr.addColorStop(0, '#fffbe0'); gr.addColorStop(0.35, '#ffd659'); gr.addColorStop(0.6, '#e99a17'); gr.addColorStop(1, '#9a540a'); }
    else { gr.addColorStop(0, '#ffe1ea'); gr.addColorStop(0.35, '#ff5a78'); gr.addColorStop(0.65, '#d4143e'); gr.addColorStop(1, '#7a0620'); }
    g.fillStyle = gr; g.fillText(P.ch, 0, 0);
    // gloss
    g.save(); g.globalCompositeOperation = 'source-atop';
    const gl = g.createLinearGradient(0, -sz * 0.8, 0, -sz * 0.35);
    gl.addColorStop(0, 'rgba(255,255,255,.6)'); gl.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gl; g.fillRect(-sz, -sz, sz * 2, sz * 0.62);
    g.restore();
    g.restore();
  }
  // dice-dot sparkles on the letters
  g.fillStyle = '#fff';
  for (const [dx, dy, r] of [[-0.98, -0.62, 0.05], [0.66, -0.66, 0.04], [0.1, -0.42, 0.03]]) {
    g.save(); g.globalAlpha = 0.9; g.translate(cx + dx * S, base + dy * S);
    g.beginPath();
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU, rr = i % 2 ? r * S * 0.25 : r * S; g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    g.fill(); g.restore();
  }
  // ribbon banner with the tagline
  const ry = base + S * 0.38, rw = S * 2.5, rh = S * 0.36;
  const ribbon = (x0, x1, col, depth) => {
    g.fillStyle = col;
    g.beginPath();
    g.moveTo(x0, ry - rh / 2 + depth); g.lineTo(x1, ry - rh / 2 + depth); g.lineTo(x1, ry + rh / 2 + depth); g.lineTo(x0, ry + rh / 2 + depth); g.closePath(); g.fill();
  };
  // tails
  for (const sgn of [-1, 1]) {
    g.fillStyle = '#7a0c22';
    g.beginPath();
    const xa = cx + sgn * rw * 0.42, xb = cx + sgn * rw * 0.6;
    g.moveTo(xa, ry - rh * 0.25); g.lineTo(xb, ry - rh * 0.25); g.lineTo(xb - sgn * rh * 0.3, ry + rh * 0.3); g.lineTo(xb, ry + rh * 0.85); g.lineTo(xa, ry + rh * 0.85); g.closePath(); g.fill();
    g.fillStyle = '#4a0614';
    g.beginPath(); g.moveTo(xa, ry + rh * 0.5); g.lineTo(cx + sgn * rw * 0.5, ry + rh * 0.5); g.lineTo(xa, ry + rh * 0.85); g.closePath(); g.fill();
  }
  ribbon(cx - rw / 2, cx + rw / 2, 'rgba(0,0,0,.3)', rh * 0.12);
  const rgr = g.createLinearGradient(0, ry - rh / 2, 0, ry + rh / 2);
  rgr.addColorStop(0, '#ff4a62'); rgr.addColorStop(0.5, '#d41a3a'); rgr.addColorStop(1, '#8e0c26');
  ribbon(cx - rw / 2, cx + rw / 2, rgr, 0);
  g.strokeStyle = 'rgba(255,220,160,.8)'; g.lineWidth = S * 0.012; g.setLineDash([S * 0.035, S * 0.025]);
  g.strokeRect(cx - rw / 2 + S * 0.04, ry - rh / 2 + S * 0.04, rw - S * 0.08, rh - S * 0.08);
  g.setLineDash([]);
  g.font = `italic 700 ${S * 0.22}px ${FONT_SERIF}`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = 'rgba(60,0,10,.6)'; g.fillText(TXT.en.tagline, cx + S * 0.01, ry + S * 0.02);
  g.fillStyle = '#fff4dc'; g.fillText(TXT.en.tagline, cx, ry);
  L = { c, W, H, cx, cy: base - S * 0.45 };
  logoCache.set(key, L);
  return L;
}
function drawLogo(ctx, x, y, sizeCss, dpr, o = {}) {
  const L = makeLogo(sizeCss * dpr);
  const k = (o.scale ?? 1) / dpr;
  ctx.save();
  ctx.globalAlpha *= o.alpha ?? 1;
  ctx.translate(x, y); ctx.rotate(o.rot || 0);
  ctx.drawImage(L.c, -L.cx * k, -L.cy * k, L.W * k, L.H * k);
  if (o.shine != null && o.shine > 0 && o.shine < 1) {
    ctx.globalCompositeOperation = 'lighter';
    const bx = lerp(-L.W * 0.3, L.W * 1.1, o.shine);
    const gr = ctx.createLinearGradient((bx - L.cx) * k, 0, (bx + L.W * 0.2 - L.cx) * k, 0);
    gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,240,200,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha *= 0.9;
    ctx.save();
    ctx.beginPath(); ctx.rect(-L.cx * k, -L.cy * k, L.W * k, L.H * k); ctx.clip();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = gr;
    ctx.transform(1, 0, -0.4, 1, 0, 0);
    ctx.fillRect(-L.cx * k - L.W * k, -L.cy * k, L.W * 3 * k, L.H * k);
    ctx.restore();
  }
  ctx.restore();
}

// ------------------------------------------------------------------ sprites, grain
const glowCache = new Map();
function glowSprite(color, hard = 0) {
  const key = color + hard;
  let c = glowCache.get(key);
  if (c) return c;
  c = makeCanvas(64, 64);
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, rgba(color, 1)); gr.addColorStop(hard, rgba(color, 0.85));
  gr.addColorStop(Math.min(1, hard + 0.3), rgba(color, 0.28)); gr.addColorStop(1, rgba(color, 0));
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  glowCache.set(key, c);
  return c;
}
let smokeSprite = null;
function getSmoke() {
  if (smokeSprite) return smokeSprite;
  const S = 128;
  smokeSprite = makeCanvas(S, S);
  const g = smokeSprite.getContext('2d');
  const r = rng(77);
  for (let i = 0; i < 14; i++) {
    const x = S / 2 + (r() - 0.5) * S * 0.35, y = S / 2 + (r() - 0.5) * S * 0.35, rr = S * (0.16 + r() * 0.2);
    const gr = g.createRadialGradient(x, y, 0, x, y, rr);
    gr.addColorStop(0, 'rgba(255,255,255,.2)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, rr, 0, TAU); g.fill();
  }
  return smokeSprite;
}
let grainCanvas = null;
function getGrain() {
  if (grainCanvas) return grainCanvas;
  const N = 192;
  grainCanvas = makeCanvas(N, N);
  const g = grainCanvas.getContext('2d');
  const img = g.createImageData(N, N);
  const r = rng(1234);
  // sparse light/dark specks with alpha: blended with plain source-over (much cheaper than 'overlay')
  for (let i = 0; i < N * N; i++) {
    const n = r() - 0.5;
    const v = n > 0 ? 255 : 0;
    img.data[i * 4] = v; img.data[i * 4 + 1] = v; img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = (Math.pow(Math.abs(n) * 2, 1.6) * 255) | 0;
  }
  g.putImageData(img, 0, 0);
  return grainCanvas;
}

// ------------------------------------------------------------------ particle system
const CONFETTI = ['#ff3b5c', '#ffd23f', '#3bceac', '#4d8dff', '#b26bff', '#ff8c2e', '#ffffff', '#5fe36b'];
class Particles {
  constructor(seed) { this.p = []; this.r = rng(seed); this.events = []; }
  add(o) { this.p.push(Object.assign({ age: 0, life: 2, vx: 0, vy: 0, g: 0, drag: 0, size: 4, rot: 0, vr: 0, alpha: 1 }, o)); }
  confetti(x, y, n, o = {}) {
    const r = this.r;
    for (let i = 0; i < n; i++) {
      const a = (o.angle ?? -Math.PI / 2) + (r() - 0.5) * (o.spread ?? 1.4);
      const sp = (o.speed ?? 600) * (0.35 + r() * 0.75);
      this.add({
        type: 'confetti', x: x + (r() - 0.5) * (o.w || 0), y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        g: 520, drag: 1.6, life: (o.life ?? 3.5) * (0.7 + r() * 0.5), size: (o.size ?? 9) * (0.6 + r() * 0.8),
        color: CONFETTI[(r() * CONFETTI.length) | 0], rot: r() * TAU, vr: (r() - 0.5) * 12, flip: r() * TAU, vf: 6 + r() * 10,
        sway: r() * TAU, shape: r() < 0.25 ? 'curl' : 'rect',
      });
    }
  }
  sparks(x, y, n, o = {}) {
    const r = this.r;
    for (let i = 0; i < n; i++) {
      const a = r() * TAU, sp = (o.speed ?? 400) * (0.2 + Math.pow(r(), 0.6) * 0.8);
      this.add({
        type: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, g: o.g ?? 160, drag: o.drag ?? 1.4,
        life: (o.life ?? 1.4) * (0.6 + r() * 0.6), size: (o.size ?? 3) * (0.6 + r() * 0.8),
        color: o.colors ? o.colors[(r() * o.colors.length) | 0] : (o.color || '#ffe08a'), trail: o.trail ?? true, twinkle: r() < 0.4,
      });
    }
  }
  sparkle(x, y, o = {}) {
    const r = this.r;
    this.add({ type: 'star', x, y, vx: (r() - 0.5) * 30, vy: -10 - r() * 30, life: o.life ?? (0.6 + r() * 0.8), size: o.size ?? (6 + r() * 10), color: o.color || '#fff6d0', rot: r() * TAU, vr: (r() - 0.5) * 2 });
  }
  firework(x, y0, ty, o = {}) {
    const col = o.color || ['#ff4d6d', '#ffd166', '#06d6a0', '#4cc9f0', '#c77dff', '#ff9e00'][(this.r() * 6) | 0];
    const T = o.rise ?? 0.9;
    this.add({ type: 'shell', x, y: y0, tx: x + (this.r() - 0.5) * 60, ty, life: T, color: col, size: o.size ?? 1, sx: x, sy: y0 });
  }
  smoke(x, y, n, o = {}) {
    const r = this.r;
    for (let i = 0; i < n; i++) {
      this.add({
        type: 'smoke', x: x + (r() - 0.5) * (o.w || 0), y: y + (r() - 0.5) * (o.h || 0), vx: (o.vx ?? 0) + (r() - 0.5) * (o.spread ?? 40),
        vy: (o.vy ?? -20) * (0.5 + r()), drag: 0.3, life: (o.life ?? 4) * (0.7 + r() * 0.6), size: (o.size ?? 120) * (0.6 + r() * 0.8),
        grow: o.grow ?? 0.6, color: o.color || '#cfcfd8', alpha: o.alpha ?? 0.5, rot: r() * TAU, vr: (r() - 0.5) * 0.3,
      });
    }
  }
  dust(x, y, w, h, n, o = {}) {
    const r = this.r;
    for (let i = 0; i < n; i++) {
      this.add({
        type: 'dust', x: x + r() * w, y: y + r() * h, vx: (r() - 0.5) * 8, vy: -2 - r() * 6, life: o.life ?? (4 + r() * 5),
        size: (o.size ?? 2) * (0.4 + r()), color: o.color || '#fff2cc', alpha: o.alpha ?? 0.6, ph: r() * TAU, age: r() * 2,
      });
    }
  }
  dice(x, y, n, o = {}) {
    const r = this.r;
    for (let i = 0; i < n; i++) {
      const a = (o.angle ?? -Math.PI / 2) + (r() - 0.5) * (o.spread ?? TAU);
      const sp = (o.speed ?? 700) * (0.55 + r() * 0.6);
      this.add({
        type: 'die', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, g: o.g ?? 900, drag: o.drag ?? 0.4,
        life: o.life ?? 2.2, size: (o.size ?? 26) * (0.7 + r() * 0.6), rx: r() * TAU, ry: r() * TAU, rz: r() * TAU,
        vrx: (r() - 0.5) * 12, vry: (r() - 0.5) * 12, vrz: (r() - 0.5) * 8, faces: dieFaces(o.top ?? (1 + ((r() * 6) | 0))),
        body: o.body, pip: o.pip, edge: o.edge, grow: o.grow ?? 0,
      });
    }
  }
  step(dt) {
    const out = [];
    for (const q of this.p) {
      q.age += dt;
      if (q.type === 'shell') {
        const k = clamp(q.age / q.life);
        q.x = lerp(q.sx, q.tx, k); q.y = lerp(q.sy, q.ty, eOut(k));
        if (this.r() < 0.8) this.add({ type: 'spark', x: q.x, y: q.y, vx: (this.r() - 0.5) * 30, vy: 40, g: 60, drag: 2, life: 0.5, size: 2.2, color: '#ffe3a0', trail: false });
        if (q.age >= q.life) {
          const n = (70 * q.size) | 0;
          const alt = ['#ffffff', q.color];
          this.sparks(q.x, q.y, n, { speed: 330 * Math.sqrt(q.size), colors: [q.color, q.color, alt[(this.r() * 2) | 0]], life: 1.6, g: 120, drag: 1.3, size: 3.2 });
          this.add({ type: 'flash', x: q.x, y: q.y, life: 0.35, size: 160 * q.size, color: q.color });
          this.events.push('firework');
          continue;
        }
        out.push(q); continue;
      }
      if (q.age >= q.life) continue;
      q.px = q.x; q.py = q.y;
      const dr = Math.exp(-q.drag * dt);
      q.vx *= dr; q.vy *= dr;
      q.vy += q.g * dt;
      if (q.type === 'confetti') { q.sway += dt * 3; q.vx += Math.sin(q.sway) * 60 * dt; q.vy = Math.min(q.vy, 170); q.flip += q.vf * dt; }
      if (q.type === 'dust') { q.ph += dt; q.vx += Math.sin(q.ph * 0.9) * 3 * dt; }
      if (q.type === 'die') { q.rx += q.vrx * dt; q.ry += q.vry * dt; q.rz += q.vrz * dt; }
      q.x += q.vx * dt; q.y += q.vy * dt; q.rot += q.vr * dt;
      out.push(q);
    }
    this.p = out;
  }
  draw(ctx, filter) {
    for (const q of this.p) {
      if (filter && !filter(q)) continue;
      const k = q.age / q.life;
      switch (q.type) {
        case 'confetti': {
          const a = (1 - win(k, 0.75, 1)) * q.alpha;
          ctx.save(); ctx.globalAlpha *= a; ctx.translate(q.x, q.y); ctx.rotate(q.rot);
          const fl = Math.cos(q.flip);
          ctx.scale(1, fl);
          ctx.fillStyle = q.color;
          if (q.shape === 'curl') {
            ctx.strokeStyle = q.color; ctx.lineWidth = q.size * 0.3; ctx.beginPath();
            ctx.arc(0, 0, q.size * 0.6, 0, Math.PI * 1.3); ctx.stroke();
          } else {
            ctx.fillRect(-q.size * 0.5, -q.size * 0.3, q.size, q.size * 0.6);
            ctx.fillStyle = `rgba(255,255,255,${0.35 * Math.max(0, fl)})`;
            ctx.fillRect(-q.size * 0.5, -q.size * 0.3, q.size, q.size * 0.2);
          }
          ctx.restore();
          break;
        }
        case 'spark': {
          let a = 1 - k;
          if (q.twinkle) a *= 0.55 + 0.45 * Math.sin(q.age * 40);
          const s = q.size * (1 - k * 0.5);
          if (q.trail && q.px != null) {
            ctx.strokeStyle = rgba(q.color, a * 0.6); ctx.lineWidth = s * 0.9; ctx.lineCap = 'round';
            ctx.beginPath(); ctx.moveTo(q.px - (q.x - q.px) * 2.5, q.py - (q.y - q.py) * 2.5); ctx.lineTo(q.x, q.y); ctx.stroke();
          }
          ctx.globalAlpha = a;
          const gs = glowSprite(q.color, 0.15);
          ctx.drawImage(gs, q.x - s * 3, q.y - s * 3, s * 6, s * 6);
          ctx.globalAlpha = 1;
          break;
        }
        case 'flash': {
          ctx.globalAlpha = (1 - k) * 0.6;
          const s = q.size * (0.5 + k);
          ctx.drawImage(glowSprite(q.color, 0), q.x - s, q.y - s, s * 2, s * 2);
          ctx.globalAlpha = 1;
          break;
        }
        case 'star': {
          const a = Math.sin(Math.PI * k);
          const s = q.size * (0.4 + 0.6 * Math.sin(Math.PI * k));
          ctx.save(); ctx.globalAlpha *= a; ctx.translate(q.x, q.y); ctx.rotate(q.rot);
          ctx.drawImage(glowSprite(q.color, 0.1), -s * 1.2, -s * 1.2, s * 2.4, s * 2.4);
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          for (let i = 0; i < 8; i++) { const an = (i / 8) * TAU, rr = i % 2 ? s * 0.12 : s; ctx.lineTo(Math.cos(an) * rr, Math.sin(an) * rr); }
          ctx.fill();
          ctx.restore();
          break;
        }
        case 'smoke': {
          const a = q.alpha * Math.sin(Math.PI * clamp(k)) ;
          const s = q.size * (1 + q.grow * k);
          ctx.save(); ctx.globalAlpha *= a; ctx.translate(q.x, q.y); ctx.rotate(q.rot);
          ctx.drawImage(getSmoke(), -s / 2, -s / 2, s, s);
          if (q.color !== '#ffffff') { ctx.globalCompositeOperation = 'source-atop'; }
          ctx.restore();
          break;
        }
        case 'dust': {
          const a = q.alpha * Math.sin(Math.PI * clamp(k)) * (0.6 + 0.4 * Math.sin(q.ph * 3));
          ctx.globalAlpha = a;
          const s = q.size;
          ctx.drawImage(glowSprite(q.color, 0.3), q.x - s * 2, q.y - s * 2, s * 4, s * 4);
          ctx.globalAlpha = 1;
          break;
        }
        case 'die': {
          const a = 1 - win(k, 0.8, 1);
          drawDie(ctx, q.x, q.y, q.size * (1 + q.grow * k), q.rx, q.ry, q.rz, { faces: q.faces, alpha: a, body: q.body, pip: q.pip, edge: q.edge });
          break;
        }
        case 'shell': {
          ctx.drawImage(glowSprite('#fff0c0', 0.3), q.x - 6, q.y - 6, 12, 12);
          break;
        }
        default: break;
      }
    }
  }
}

// ------------------------------------------------------------------ lightning
function makeBolt(r, x0, y0, x1, y1, detail, branchP = 0.35) {
  let pts = [[x0, y0], [x1, y1]];
  let disp = Math.hypot(x1 - x0, y1 - y0) * 0.22;
  for (let it = 0; it < detail; it++) {
    const np = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const mx = (a[0] + b[0]) / 2 + (r() - 0.5) * disp, my = (a[1] + b[1]) / 2 + (r() - 0.5) * disp * 0.3;
      np.push([mx, my], b);
    }
    pts = np; disp *= 0.55;
  }
  const branches = [];
  for (let i = 2; i < pts.length - 2; i += 2) {
    if (r() < branchP * 0.25) {
      const [bx, by] = pts[i];
      const len = Math.hypot(x1 - x0, y1 - y0) * (0.15 + r() * 0.25);
      const ang = Math.atan2(y1 - y0, x1 - x0) + (r() < 0.5 ? -1 : 1) * (0.4 + r() * 0.6);
      branches.push(makeBolt(r, bx, by, bx + Math.cos(ang) * len, by + Math.sin(ang) * len, Math.max(2, detail - 2), 0).main);
    }
  }
  return { main: pts, branches };
}
function drawBolt(ctx, B, a, w) {
  const path = (pts) => { ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.stroke(); };
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const [col, lw] of [['rgba(120,140,255,', w * 7], ['rgba(170,190,255,', w * 3], ['rgba(255,255,255,', w]]) {
    ctx.strokeStyle = col + a + ')'; ctx.lineWidth = lw; path(B.main);
    ctx.lineWidth = lw * 0.5; for (const b of B.branches) path(b);
  }
  ctx.restore();
}

// ------------------------------------------------------------------ stage helpers
function pickOpponents(opts, n = 1) {
  const ids = (opts.characters || []).filter((id) => getInfo(id));
  if (ids.length) return ids.slice(0, 3);
  const regs = ROSTER.filter((r) => !r.boss);
  const lv = Math.max(1, opts.level | 0 || 1);
  const out = [];
  for (let i = 0; i < n; i++) out.push(regs[(lv * 3 + i * 7) % regs.length].id);
  return out;
}
function bossFor(opts) {
  const ids = (opts.characters || []).filter((id) => getInfo(id)?.boss);
  if (ids.length) return ids[0];
  const lv = Math.max(1, opts.level | 0 || 10);
  const idx = clamp(Math.round(lv / 10) - 1, 0, BOSSES.length - 1);
  return BOSSES[idx] || BOSSES[0];
}

/** a walking/sitting actor on stage */
class Walker {
  constructor(id, seed, seat, opts = {}) {
    this.id = id;
    this.a = createActor(id, { seed });
    this.seat = seat;
    this.from = opts.from ?? seat.x;
    this.start = opts.start ?? 0;
    this.walkDur = opts.walkDur ?? 1.8;
    this.sitDur = 0.45;
    this.state = 'wait';
    this.facing = 1;
    this.light = opts.light;
    this.seated = !!opts.seated;
    if (this.seated) { this.state = 'seated'; this.a.setPose('idle'); }
  }
  get x() {
    if (this.state === 'walk' || this.state === 'wait') return lerp(this.from, this.seat.x, eIO(clamp(this._wk || 0)) * 0.15 + clamp(this._wk || 0) * 0.85);
    return this.seat.x;
  }
  update(t, dt) {
    const a = this.a;
    if (this.state === 'wait' && t >= this.start) { this.state = 'walk'; a.setPose('walk', { loop: true, blend: 0.25 }); }
    if (this.state === 'walk') {
      this._wk = (t - this.start) / this.walkDur;
      this.facing = this.seat.x < this.from ? -1 : 1;
      if (this._wk >= 1) { this._wk = 1; this.state = 'sit'; this.sitT = t; a.setPose('idle', { blend: 0.4 }); this.facing = 1; }
    }
    if (this.state === 'sit' && t - this.sitT >= this.sitDur) this.state = 'seated';
    a.update(dt);
  }
  draw(ctx, t, o = {}) {
    if (this.state === 'wait') return;
    const S = this.seat, a = this.a;
    const opt = { light: this.light, lightAmount: 0.08, ...o };
    if (this.state === 'seated') { a.draw(ctx, S.x, S.y, S.h, { framing: 'seated', ...opt }); return; }
    const leg = a.legLength(S.h);
    const k = (S.h / 100) * a.L.stature;
    const standP = S.y - S.h * 0.05; // pelvis while standing behind the table
    const sitP = S.y + 2 * k;
    let pel = standP;
    if (this.state === 'sit') pel = lerp(standP, sitP, eIO(clamp((t - this.sitT) / this.sitDur)));
    a.draw(ctx, this.x, pel + leg, S.h, { framing: 'full', facing: this.facing, ...opt });
  }
}

// ------------------------------------------------------------------ the player
class Film {
  constructor(kind, opts) {
    this.kind = kind;
    this.opts = opts;
    this.lang = opts.lang === 'sv' ? 'sv' : 'en';
    this.canvas = opts.canvas;
    this.ctx = this.canvas.getContext('2d');
    this.t = 0;
    this.dur = 5;
    this.transparent = false;
    this.fx = new Particles(0xC1E + (kind.length * 977));
    this.fxFront = new Particles(0xF00D + kind.length);
    this.cam = { x: 0, y: 0, z: 1, shake: 0 };
    this.letter = 0.11;
    this.letterK = 1;
    this.grain = 0.07;
    this.flash = 0;
    this.fade = 0;
    this.fired = new Set();
    this.walkers = [];
    this.scene = null;
    this.r = rng(0xABCD ^ (opts.level | 0) * 131);
    this.sub = null;
    this.ended = false;
    this.skipAt = null;
  }
  sfx(name, at) {
    const k = name + '@' + at;
    if (this.fired.has(k) || this.t < at) return;
    this.fired.add(k);
    if (this.fastForward) return;
    try { this.opts.sfx && this.opts.sfx(name); } catch (_) { /* ignore */ }
  }
  once(key, at, fn) {
    if (this.t >= at && !this.fired.has(key)) { this.fired.add(key); fn(); }
  }
  // canvas sizing: clientWidth/Height * min(dpr, 2), capped at 3840 device px wide
  size() {
    const cv = this.canvas;
    const cw = Math.max(1, cv.clientWidth || cv.width || 640), ch = Math.max(1, cv.clientHeight || cv.height || 360);
    let dpr = Math.min(2, (typeof devicePixelRatio === 'number' && devicePixelRatio) || 1);
    dpr = Math.min(dpr, 3840 / cw, 2400 / ch);
    dpr = Math.max(0.25, dpr);
    const W = Math.round(cw * dpr), H = Math.round(ch * dpr);
    if (cv.width !== W || cv.height !== H || this.W !== cw || this.H !== ch) {
      cv.width = W; cv.height = H;
      this.W = cw; this.H = ch; this.dpr = dpr;
      this.onResize();
    }
  }
  onResize() {
    if (this.scene) {
      this.scene.resize(this.W, this.H, this.dpr);
      this.layout();
    }
  }
  layout() {}
  useScene(id, o = {}) {
    this.sceneId = SCENES.some((s) => s.id === id) ? id : 'livingroom';
    this.scene = createScene(this.sceneId, { variant: o.variant ?? ((Math.max(1, this.opts.level | 0) - 1) % 5), night: !!o.night });
    if (this.W) { this.scene.resize(this.W, this.H, this.dpr); }
  }
  seats(n) {
    const sc = this.scene;
    if (!sc) return [];
    return sc.seats(n);
  }
  applyCam(ctx) {
    const { W, H, dpr, cam } = this;
    const z = Math.max(1, cam.z);
    let sx = 0, sy = 0;
    if (cam.shake > 0) { sx = (Math.sin(this.t * 91) + Math.sin(this.t * 53)) * cam.shake * 0.5; sy = (Math.cos(this.t * 77) + Math.sin(this.t * 61)) * cam.shake * 0.5; }
    // focus point (cx, cy) in css px; keep the zoomed view inside the canvas
    const half = (1 - 1 / z) / 2;
    const fx = clamp(cam.x, -half, half), fy = clamp(cam.y, -half, half);
    const cx = W / 2 + fx * W, cy = H / 2 + fy * H;
    ctx.setTransform(dpr * z, 0, 0, dpr * z, dpr * (W / 2 - cx * z + sx), dpr * (H / 2 - cy * z + sy));
  }
  screen(ctx) { ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); }
  /** screen-space y (css px) of a world y under the current camera */
  toScreenY(y) {
    const z = Math.max(1, this.cam.z), half = (1 - 1 / z) / 2;
    const cy = this.H / 2 + clamp(this.cam.y, -half, half) * this.H;
    return this.H / 2 + (y - cy) * z;
  }
  /** a good vertical spot for a title card: over the (empty) table, below the opponents' faces */
  cardY(big) {
    const top = this.scene ? this.toScreenY(this.scene.tableRect().y) : this.H * 0.5;
    return clamp(top + big * 0.7, this.H * 0.42, this.H * 0.68);
  }
  // ---- post effects
  drawVignette(ctx, amt = 0.55) {
    const { W, H } = this;
    const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.hypot(W, H) * 0.62);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${amt})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  drawGrain(ctx, amt) {
    if (amt <= 0) return;
    const gc = getGrain();
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const pat = ctx.createPattern(gc, 'repeat');
    const ox = (Math.random() * gc.width) | 0, oy = (Math.random() * gc.height) | 0;
    const sc = Math.max(1, this.dpr * 0.75);
    if (pat.setTransform && typeof DOMMatrix !== 'undefined') pat.setTransform(new DOMMatrix([sc, 0, 0, sc, ox, oy]));
    ctx.globalAlpha = amt * 0.9;
    ctx.fillStyle = pat;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    // occasional film scratches / flecks
    const r = Math.random();
    if (r < 0.06) {
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = amt * 2.5;
      ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = Math.max(1, this.dpr * 0.6);
      const x = Math.random() * this.canvas.width;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + (Math.random() - 0.5) * 30, this.canvas.height); ctx.stroke();
    }
    ctx.restore();
  }
  drawLetterbox(ctx, k) {
    if (k <= 0) return;
    const { W, H } = this;
    // bars are proportionally thinner on portrait screens
    const bh = Math.min(H * this.letter, W * 0.12) * k;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, bh); ctx.fillRect(0, H - bh, W, bh);
    this.barH = bh;
  }
  drawSubtitle(ctx) {
    const S = this.sub;
    if (!S || this.t < S.t0 || this.t > S.t1) return;
    const a = fadeIO(this.t, S.t0, S.t1, 0.25);
    const { W, H } = this;
    const size = clamp(Math.min(W, H * 1.6) * 0.028, 13, 54);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = `italic 600 ${size}px ${FONT_SERIF}`;
    const lines = wrap(ctx, `“${S.text}”`, W * 0.8);
    const lh = size * 1.3;
    const bottom = H - (this.barH || 0) - size * 1.1;
    const y0 = bottom - (lines.length - 1) * lh;
    // speaker name
    if (S.who) plainText(ctx, S.who, W / 2, y0 - lh * 0.95, size * 0.62, { weight: 800, color: S.color || '#ffd66b', spacing: 0.12, font: FONT_SANS });
    // typewriter reveal
    const shown = Math.floor(clamp((this.t - S.t0) / Math.max(0.3, (S.t1 - S.t0) * 0.45)) * lines.join(' ').length + 0.5);
    let used = 0;
    lines.forEach((ln, i) => {
      const vis = ln.slice(0, Math.max(0, shown - used)); used += ln.length + 1;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(0,0,0,.9)'; ctx.shadowBlur = size * 0.4; ctx.shadowOffsetY = size * 0.06;
      ctx.fillStyle = '#fffaf0';
      // keep centred on the full line width
      const fw = ctx.measureText(ln).width;
      ctx.textAlign = 'left';
      ctx.fillText(vis, W / 2 - fw / 2, y0 + i * lh);
    });
    ctx.restore();
  }
  say(walker, event, t0, t1, o = {}) {
    if (!walker) return;
    const text = o.text || getQuote(walker.id, event, this.lang) || '';
    const info = getInfo(walker.id);
    this.sub = { text, who: o.who ?? info?.name, t0, t1, color: o.color };
    walker.a.say(text, Math.min(t1 - t0, Math.max(1.2, text.length * 0.06)));
  }
  // ---- scene composite with actors
  drawStage(ctx, t, o = {}) {
    const sc = this.scene;
    this.applyCam(ctx);
    if (sc) sc.drawBack(ctx, t);
    if (o.behind) o.behind(ctx);
    for (const w of this.walkers) w.draw(ctx, t, o.actorOpts || {});
    if (o.afterActors) o.afterActors(ctx);
    if (sc && o.table !== false) sc.drawTable(ctx, t);
    if (o.onTable) o.onTable(ctx);
    if (sc) sc.drawFront(ctx, t);
  }
  // ---- main loop
  frame(dt) {
    this.size();
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none';
    if (this.transparent) ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    else { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, this.canvas.width, this.canvas.height); }
    this.render(ctx, this.t, dt);
    // global fade (skip)
    let fade = this.fade;
    if (this.skipAt != null) fade = Math.max(fade, clamp((this.t - this.skipAt) / 0.35));
    if (fade > 0) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (this.transparent) {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.fillStyle = `rgba(0,0,0,${fade})`;
      } else ctx.fillStyle = `rgba(0,0,0,${fade})`;
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
      ctx.globalCompositeOperation = 'source-over';
    }
  }
  step(dt) {
    this.t += dt;
    this.update(this.t, dt);
    for (const w of this.walkers) w.update(this.t, dt);
    this.fx.step(dt); this.fxFront.step(dt);
    for (const e of this.fx.events.splice(0)) if (!this.fastForward && e === 'firework') this._sfxRaw('pop');
    for (const e of this.fxFront.events.splice(0)) if (!this.fastForward && e === 'firework') this._sfxRaw('pop');
    this.cam.shake = Math.max(0, this.cam.shake - dt * 30);
    this.flash = Math.max(0, this.flash - dt * 2.5);
  }
  _sfxRaw(n) { try { this.opts.sfx && this.opts.sfx(n); } catch (_) { /* ignore */ } }
  setup() {}
  update() {}
  render() {}
}

// ================================================================== INTRO (~12 s)
class Intro extends Film {
  setup() {
    this.dur = 12;
    const ids = pickOpponents(this.opts, 3);
    const extra = ['lisa', 'kofi', 'greta', 'antoine', 'mei'];
    while (ids.length < 3) { const c = extra.find((x) => !ids.includes(x)); ids.push(c); }
    this.ids = ids;
    this.useScene(this.opts.sceneId || 'livingroom', { variant: 1 });
    const r = rng(42);
    // slow-motion hero dice
    this.hero = [0, 1, 2, 3, 4].map((i) => ({
      x0: (i - 2) * 0.22 + (r() - 0.5) * 0.05, y0: -0.6 - r() * 0.3, z: 0.6 + r() * 0.7, rx: r() * TAU, ry: r() * TAU, rz: r() * TAU,
      v: [(r() - 0.5) * 0.6, (r() - 0.5) * 0.9, (r() - 0.5) * 0.5], faces: dieFaces(1 + ((r() * 6) | 0)), delay: i * 0.12,
    }));
    this.bokeh = Array.from({ length: 34 }, () => ({ x: r(), y: r(), s: 0.02 + r() * 0.07, c: ['#ffb347', '#ff6b8b', '#ffd27a', '#8fd3ff'][(r() * 4) | 0], ph: r() * TAU, v: 0.01 + r() * 0.03 }));
    // table dice (land showing a Yatzy of sixes)
    this.tableDice = [0, 1, 2, 3, 4].map((i) => ({ i, spin: [TAU * (2 + i % 2), TAU * (3 - i % 2), TAU * (1 + (i % 3))], end: [-0.55, 0.25 * (i - 2) * 0.6 + 0.1, (i - 2) * 0.12], faces: dieFaces(6, 1 + i % 4 + (i % 4 >= 0 ? 1 : 0)) }));
  }
  layout() {
    const seats = this.seats(3);
    const W = this.W;
    if (!this.walkers.length) {
      this.walkers = this.ids.map((id, i) => new Walker(id, 0, seats[i], {
        from: i === 0 ? -W * 0.2 : i === 2 ? W * 1.2 : W * 1.25, start: 6.0 + i * 0.55, walkDur: i === 1 ? 2.3 : 1.7,
        light: this.scene.palette.light,
      }));
    } else this.walkers.forEach((w, i) => { w.seat = seats[i]; w.from = i === 0 ? -W * 0.2 : W * 1.2; });
  }
  update(t) {
    this.sfx('whoosh', 0.3);
    this.sfx('roll', 0.9);
    this.sfx('sparkle', 2.55);
    this.sfx('whoosh', 4.9);
    this.sfx('roll', 8.6);
    this.sfx('cheer', 9.9);
    this.once('logoburst', 2.55, () => {
      const { W, H } = this;
      this.fxFront.sparks(W / 2, H * 0.42, 90, { speed: Math.min(W, H) * 0.9, colors: ['#ffe28a', '#ffffff', '#ffb347'], life: 1.4, g: 80, size: 2.6 });
      for (let i = 0; i < 18; i++) this.fxFront.sparkle(W / 2 + (this.r() - 0.5) * W * 0.4, H * 0.42 + (this.r() - 0.5) * H * 0.25, { size: 8 + this.r() * 16 });
      this.flash = 0.7;
    });
    if (t > 2.6 && t < 5.2 && this.r() < 0.25) {
      const { W, H } = this; const ls = Math.min(W * 0.95, H * 0.62 * 1.5);
      this.fxFront.sparkle(W / 2 + (this.r() - 0.5) * ls, H * 0.42 + (this.r() - 0.5) * ls * 0.4);
    }
    this.once('dust', 5, () => { const { W, H } = this; this.fx.dust(0, 0, W, H, 60, { color: '#ffe8b0', alpha: 0.5 }); });
    // greetings
    const w = this.walkers;
    this.once('wave0', 7.9, () => w[0]?.a.setPose('wave', { duration: 1.8 }));
    this.once('wave2', 8.3, () => w[2]?.a.setPose('wave', { duration: 1.8 }));
    this.once('say1', 8.5, () => this.say(w[1], 'greet', 8.5, 10.6));
    this.once('cheer', 9.9, () => { w.forEach((x, i) => x.a.setPose(i === 1 ? 'yatzy' : 'cheer', { duration: 1.6 })); this.yatzyBurst = 9.9; });
    this.once('conf', 9.95, () => { const { W, H } = this; this.fxFront.confetti(W / 2, H * 0.62, 140, { speed: H * 1.3, spread: 1.6, size: Math.max(6, H * 0.012) }); });
    this.letterK = 1;
    this.fade = Math.max(1 - win(t, 0, 0.8), win(t, 11.3, 12));
  }
  render(ctx, t) {
    const { W, H, dpr } = this;
    // --- part 1: dark title space (0–5.6)
    const sceneIn = eIO(win(t, 4.6, 6.0));
    if (sceneIn < 1) {
      this.screen(ctx);
      const g = ctx.createRadialGradient(W / 2, H * 0.45, 0, W / 2, H * 0.45, Math.hypot(W, H) * 0.65);
      g.addColorStop(0, '#3a1a4a'); g.addColorStop(0.5, '#1a0c26'); g.addColorStop(1, '#05030a');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      // bokeh
      ctx.globalCompositeOperation = 'lighter';
      for (const b of this.bokeh) {
        const s = b.s * Math.min(W, H) * 1.6;
        const x = ((b.x + t * b.v) % 1.2 - 0.1) * W, y = (b.y + Math.sin(t * 0.4 + b.ph) * 0.02) * H;
        ctx.globalAlpha = 0.22 * (0.6 + 0.4 * Math.sin(t * 0.8 + b.ph));
        ctx.drawImage(glowSprite(b.c, 0.62), x - s, y - s, s * 2, s * 2);
      }
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
      // light rays behind logo
      const la = win(t, 2.3, 3.0) * (1 - win(t, 4.8, 5.6));
      if (la > 0) {
        ctx.save(); ctx.translate(W / 2, H * 0.42); ctx.rotate(t * 0.08);
        ctx.globalCompositeOperation = 'lighter';
        const R = Math.hypot(W, H);
        for (let i = 0; i < 14; i++) {
          ctx.rotate(TAU / 14);
          const gr = ctx.createLinearGradient(0, 0, R * 0.6, 0);
          gr.addColorStop(0, `rgba(255,200,110,${0.16 * la})`); gr.addColorStop(1, 'rgba(255,160,60,0)');
          ctx.fillStyle = gr;
          ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(R * 0.6, -R * 0.05); ctx.lineTo(R * 0.6, R * 0.05); ctx.closePath(); ctx.fill();
        }
        ctx.restore();
      }
      // slow-motion dice tumbling through depth
      const m = Math.min(W, H);
      const hs = this.hero.map((d) => {
        const tt = Math.max(0, t - d.delay);
        const z = d.z + tt * 0.12;
        return { d, tt, z };
      }).sort((a, b) => a.z - b.z);
      for (const { d, tt, z } of hs) {
        const x = W / 2 + (d.x0 + d.v[0] * tt * 0.12) * W * 0.9;
        const y = H * 0.5 + (d.y0 + 0.55 + d.v[1] * 0.06 * tt + Math.sin(tt * 0.6 + d.x0 * 5) * 0.03) * H * 0.7;
        const s = m * 0.05 * z * (1 + tt * 0.18);
        const a = win(t, 0.2 + d.delay, 1.0 + d.delay) * (1 - win(t, 4.2, 5.4)) * (t > 2.3 ? lerp(1, 0.35, win(t, 2.3, 2.8)) : 1);
        if (a <= 0) continue;
        drawDie(ctx, x, y, s, d.rx + tt * d.v[0] * 0.9, d.ry + tt * d.v[1] * 0.7, d.rz + tt * d.v[2] * 0.5, { faces: d.faces, alpha: a, glow: 'rgba(255,190,90,.25)' });
      }
      // logo
      const lt = win(t, 2.2, 3.0);
      if (lt > 0) {
        const size = Math.min(W * 0.27, H * 0.3);
        const out = win(t, 4.7, 5.6);
        const sc = lerp(1.6, 1, eBack(lt)) * lerp(1, 0.7, eIn(out));
        drawLogo(ctx, W / 2, H * 0.42 - out * H * 0.12, size, dpr, { alpha: clamp(lt * 1.6) * (1 - out), scale: sc, shine: win(t, 3.2, 4.4), rot: (1 - eOut(lt)) * -0.08 });
      }
      this.fxFront.draw(ctx, (q) => t < 5.6);
    }
    // --- part 2: scene with arriving characters (4.6–12)
    if (sceneIn > 0) {
      ctx.save();
      ctx.globalAlpha = sceneIn;
      const pan = eIO(win(t, 4.6, 10.5));
      this.cam.z = lerp(1.45, 1.02, pan);
      this.cam.x = lerp(-0.12, 0, pan);
      this.cam.y = lerp(-0.14, 0, pan);
      this.drawStage(ctx, t, { onTable: (c) => this.drawTableDice(c, t) });
      this.screen(ctx);
      this.fx.draw(ctx);
      ctx.restore();
      if (sceneIn >= 1) this.fxFront.draw(ctx);
      // small logo returns at the end
      const ea = win(t, 10.2, 10.9);
      if (ea > 0) {
        const size = Math.min(W * 0.11, H * 0.12);
        drawLogo(ctx, W / 2, (this.barH || H * 0.1) + size * 0.85, size, dpr, { alpha: ea, scale: lerp(0.6, 1, eBack(ea)), shine: win(t, 10.6, 11.4) });
      }
    }
    this.screen(ctx);
    if (this.flash > 0) { ctx.fillStyle = `rgba(255,240,210,${this.flash * 0.5})`; ctx.fillRect(0, 0, W, H); }
    this.drawVignette(ctx, 0.6);
    this.drawSubtitle(ctx);
    this.drawLetterbox(ctx, eOut(win(t, 0, 1.2)));
    this.drawGrain(ctx, this.grain);
  }
  drawTableDice(ctx, t) {
    const t0 = 8.6, T = 1.3;
    if (t < t0) return;
    const R = this.scene.tableRect();
    const k = eOut(clamp((t - t0) / T));
    const s = Math.min(R.w * 0.055, R.h * 0.2);
    for (const d of this.tableDice) {
      const tx = R.x + R.w * (0.26 + d.i * 0.12), ty = R.y + R.h * (0.5 + (d.i % 2 ? 0.1 : -0.06));
      const sx = R.x - R.w * 0.2, sy = R.y + R.h * 0.2;
      const kk = clamp(k * 1.05 - d.i * 0.02);
      const x = lerp(sx, tx, kk);
      const bounce = Math.abs(Math.sin(kk * Math.PI * 3)) * (1 - kk) * R.h * 0.5;
      const y = lerp(sy, ty, kk) - bounce;
      const e = 1 - eOut(kk);
      drawDie(ctx, x, y, s, d.end[0] + d.spin[0] * e, d.end[1] + d.spin[1] * e, d.end[2] + d.spin[2] * e, { faces: d.faces, shadow: true, glow: t > 9.9 ? `rgba(255,210,90,${0.6 * win(t, 9.9, 10.2)})` : null });
    }
  }
}

// ================================================================== LEVEL INTRO (~5 s)
class LevelIntro extends Film {
  setup() {
    this.dur = 5;
    const lv = clamp(this.opts.level | 0 || 1, 1, 99);
    this.level = lv;
    this.ids = pickOpponents(this.opts, 1);
    this.useScene(this.opts.sceneId || getInfo(this.ids[0])?.home || 'livingroom', { variant: (lv - 1) % 5 });
    this.dir = lv % 2 ? 1 : -1;
  }
  layout() {
    const n = this.ids.length;
    const seats = this.seats(n);
    const W = this.W;
    if (!this.walkers.length) {
      this.walkers = this.ids.map((id, i) => {
        const fromRight = n === 1 ? this.dir > 0 : i >= (n - 1) / 2;
        return new Walker(id, 0, seats[i], { from: fromRight ? W * 1.15 : -W * 0.15, start: 0.15 + i * 0.3, walkDur: 1.9, light: this.scene.palette.light });
      });
    } else this.walkers.forEach((w, i) => { w.seat = seats[i]; });
  }
  update(t) {
    this.sfx('whoosh', 0.1);
    this.sfx('page', 0.55);
    const w = this.walkers;
    this.once('greet', 2.6, () => { w[0].a.setPose('wave', { duration: 1.6 }); this.say(w[0], 'greet', 2.6, 4.85); });
    this.once('nod', 3.0, () => { for (let i = 1; i < w.length; i++) w[i].a.setPose(i % 2 ? 'laugh' : 'talk', { duration: 1.4 }); });
    this.once('dust', 0, () => { const { W, H } = this; this.fx.dust(0, H * 0.1, W, H * 0.7, 40, { color: this.scene.palette.light || '#fff2cc', alpha: 0.45 }); });
    this.fade = Math.max(1 - win(t, 0, 0.5), win(t, 4.55, 5));
    const pan = eIO(win(t, 0, 3.4));
    this.cam.z = lerp(1.2, 1.0, pan);
    this.cam.x = lerp(0.09 * this.dir, 0, pan);
    this.cam.y = lerp(-0.05, 0, pan);
  }
  render(ctx, t) {
    const { W, H, dpr } = this;
    this.drawStage(ctx, t);
    this.screen(ctx);
    this.fx.draw(ctx);
    this.drawVignette(ctx, 0.5);
    this.drawLetterbox(ctx, eOut(win(t, 0, 0.7)) * (1 - eIO(win(t, 4.3, 5))));
    // title card
    const a = fadeIO(t, 0.45, 3.0, 0.4);
    if (a > 0) {
      const big = clamp(Math.min(W * 0.12, H * 0.13), 28, 220);
      const top = this.cardY(big) - big * 0.25;
      // dark gradient strip behind the card
      const g = ctx.createLinearGradient(0, top - big, 0, top + big * 1.4);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, `rgba(0,0,0,${0.35 * a})`); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(0, top - big, W, big * 2.4);
      const T1 = makeTitle(`${tr(this.lang, 'level')} ${this.level}`, big * dpr, 'gold', { spacing: 0.04 });
      const slide = (1 - eOut(win(t, 0.45, 1.1))) * W * 0.05;
      drawTitle(ctx, T1, W / 2 - slide, top, t - 0.45, dpr, { alpha: a, stagger: 0.045, shine: win(t, 1.3, 2.3) });
      const sn = sceneName(this.sceneId, this.lang);
      const T2 = makeTitle(sn, big * 0.45 * dpr, 'cream', { italic: true });
      drawTitle(ctx, T2, W / 2 + slide, top + big * 0.82, t - 0.9, dpr, { alpha: a, stagger: 0.03, from: 'fade' });
      // ornament line
      const lw = Math.min(W * 0.5, T1.W / dpr * 1.1) * eOut(win(t, 0.8, 1.6));
      ctx.save(); ctx.globalAlpha = a;
      const og = ctx.createLinearGradient(W / 2 - lw / 2, 0, W / 2 + lw / 2, 0);
      og.addColorStop(0, 'rgba(255,214,107,0)'); og.addColorStop(0.5, 'rgba(255,214,107,.95)'); og.addColorStop(1, 'rgba(255,214,107,0)');
      ctx.fillStyle = og; ctx.fillRect(W / 2 - lw / 2, top + big * 0.42, lw, Math.max(1.5, big * 0.025));
      // little dice ornament
      if (lw > 10) drawDie(ctx, W / 2, top + big * 0.43, big * 0.07, 0.5, 0.6, t * 0.6, { faces: dieFaces(this.level % 6 + 1) });
      ctx.restore();
      const diff = this.opts.difficulty && TXT[this.lang].diff[String(this.opts.difficulty).toLowerCase().replace(/[\s_-]/g, '')];
      if (diff) plainText(ctx, diff.toUpperCase(), W / 2, top + big * 1.32, big * 0.17, { alpha: a * 0.85, weight: 800, spacing: 0.3, color: '#ffe3a8' });
    }
    this.drawSubtitle(ctx);
    this.drawGrain(ctx, this.grain);
  }
}

// ================================================================== BOSS INTRO (~7 s)
class BossIntro extends Film {
  setup() {
    this.dur = 7;
    this.boss = bossFor(this.opts);
    const info = getInfo(this.boss);
    this.info = info;
    this.useScene(this.opts.sceneId || info?.home || 'casino', { night: true, variant: 4 });
    this.aura = info?.aura || '#ff3a3a';
    this.bolts = [];
    this.letter = 0.13;
    this.grain = 0.09;
  }
  layout() {
    const seat = this.seats(1)[0];
    const { W, H } = this;
    const h = Math.min(seat.h * 0.98, H * 0.74);
    this.bseat = { x: W / 2, y: seat.y, h };
    if (!this.bw) {
      this.bw = new Walker(this.boss, 0, this.bseat, { seated: false });
      this.bw.state = 'stand';
      this.bw.a.setPose('idle');
    } else this.bw.seat = this.bseat;
  }
  strike(x, y) {
    const { W, H } = this;
    const r = this.r;
    const sx = x + (r() - 0.5) * W * 0.25;
    this.bolts.push({ B: makeBolt(r, sx, -H * 0.05, x, y, 7, 0.9), t0: this.t, life: 0.45 });
    this.flash = 1;
    this.cam.shake = Math.min(W, H) * 0.02;
  }
  update(t, dt) {
    const { W, H } = this;
    this.sfx('thunder', 0.75);
    this.sfx('thunder', 3.15);
    this.sfx('whoosh', 2.0);
    this.sfx('boo', 4.0);
    this.once('b1', 0.75, () => this.strike(W * 0.3, H * 0.75));
    this.once('b2', 3.15, () => this.strike(W * 0.72, H * 0.7));
    this.once('b3', 3.3, () => this.strike(W * 0.24, H * 0.72));
    this.once('smoke', 0.5, () => {
      const s = this.bseat;
      this.fx.smoke(W / 2, s.y + s.h * 0.02, 12, { w: W * 1.1, h: H * 0.1, size: Math.min(W, H) * 0.35, life: 6.5, alpha: 0.09, vy: -6, spread: 50, color: '#c8c0d8' });
    });
    this.once('poof', 1.9, () => {
      const s = this.bseat;
      this.fx.smoke(W / 2, s.y - s.h * 0.25, 16, { w: s.h * 0.3, h: s.h * 0.4, size: s.h * 0.4, life: 1.6, alpha: 0.42, vy: -50, spread: 200 });
      this.fxFront.sparks(W / 2, s.y - s.h * 0.35, 70, { speed: s.h * 1.2, color: this.aura, colors: [this.aura, '#ffffff', '#ffd27a'], life: 1.2, g: 60, size: 3 });
    });
    if (t > 2 && t < 6.5 && this.r() < 0.12) { const s = this.bseat; this.fx.sparks(W / 2 + (this.r() - 0.5) * s.h * 0.5, s.y - this.r() * s.h * 0.5, 2, { speed: 60, color: this.aura, g: -60, life: 1.5, size: 2.5, trail: false }); }
    const a = this.bw.a;
    this.once('pose1', 2.2, () => a.setPose('laugh', { duration: 1.6 }));
    this.once('pose2', 3.9, () => a.setPose('point', { duration: 2.6 }));
    this.once('quote', 4.0, () => this.say(this.bw, 'boss', 4.0, 6.85, { who: '' }));
    this.bw.a.update(dt);
    this.bolts = this.bolts.filter((b) => t - b.t0 < b.life);
    const z = eIO(win(t, 0.5, 7));
    this.cam.z = lerp(1.05, 1.28, z);
    this.cam.y = lerp(0.0, -0.12, z);
    this.fade = Math.max(win(t, 6.55, 7), 0);
  }
  render(ctx, t) {
    const { W, H, dpr } = this;
    const reveal = eIO(win(t, 0.7, 2.4));
    const s = this.bseat;
    this.applyCam(ctx);
    this.scene.drawBack(ctx, t);
    // dark grade over the room
    ctx.fillStyle = `rgba(6,2,12,${lerp(0.97, 0.6, reveal)})`;
    ctx.fillRect(-W, -H, W * 3, H * 3);
    // spotlights sweeping, converging on the boss
    const conv = eIO(win(t, 1.6, 3.0));
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) {
      const sx = W * (0.15 + i * 0.35), sy = -H * 0.05;
      const sweep = Math.sin(t * 1.3 + i * 2.1) * W * 0.25;
      const tx = lerp(W / 2 + sweep, W / 2 + (i - 1) * s.h * 0.05, conv);
      const ty = s.y - s.h * 0.15;
      const ang = Math.atan2(ty - sy, tx - sx);
      const len = Math.hypot(tx - sx, ty - sy) * 1.15;
      const wdt = s.h * 0.2;
      ctx.save(); ctx.translate(sx, sy); ctx.rotate(ang);
      const g = ctx.createLinearGradient(0, 0, len, 0);
      const col = i === 1 ? '#fff1d6' : this.aura;
      const al = 0.22 * win(t, 0.9, 1.4);
      g.addColorStop(0, rgba(col, al)); g.addColorStop(1, rgba(col, al * 0.15));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(0, -wdt * 0.06); ctx.lineTo(len, -wdt); ctx.lineTo(len, wdt); ctx.lineTo(0, wdt * 0.06); ctx.closePath(); ctx.fill();
      ctx.restore();
      ctx.globalAlpha = 0.35 * win(t, 0.9, 1.4);
      const ps = wdt * 1.6;
      ctx.drawImage(glowSprite(col, 0.2), tx - ps, ty - ps * 0.5, ps * 2, ps);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    // aura behind the boss
    const aa = win(t, 1.8, 2.8);
    if (aa > 0) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const R = s.h * (0.55 + 0.04 * Math.sin(t * 4));
      ctx.globalAlpha = 0.4 * aa;
      ctx.drawImage(glowSprite(this.aura, 0.05), s.x - R, s.y - s.h * 0.45 - R, R * 2, R * 2);
      ctx.restore();
    }
    this.fx.draw(ctx, (q) => q.type === 'smoke' && q.y < s.y - s.h * 0.3);
    // the boss: dark silhouette resolving into full colour
    const vis = win(t, 1.85, 2.3);
    if (vis > 0) {
      const leg = this.bw.a.legLength(s.h);
      const sil = 1 - win(t, 2.0, 3.0);
      this.bw.a.draw(ctx, s.x, s.y - s.h * 0.04 + leg, s.h, {
        framing: 'full', alpha: vis, light: this.aura, lightAmount: 0.12,
        tint: sil > 0 ? `rgba(4,0,10,${(Math.ceil(sil * 12) / 12 * 0.92).toFixed(3)})` : null,
      });
    }
    this.scene.drawTable(ctx, t);
    const tr2 = this.scene.tableRect();
    const da = lerp(0.9, 0.35, reveal);
    const dg = ctx.createLinearGradient(0, tr2.y - tr2.h * 0.5, 0, tr2.y + tr2.h * 0.2);
    dg.addColorStop(0, 'rgba(6,2,12,0)'); dg.addColorStop(1, `rgba(6,2,12,${da})`);
    ctx.fillStyle = dg;
    ctx.fillRect(-W, tr2.y - tr2.h * 0.5, W * 3, H * 2);
    this.fx.draw(ctx, (q) => !(q.type === 'smoke' && q.y < s.y - s.h * 0.3));
    this.scene.drawFront(ctx, t);
    // lightning
    for (const b of this.bolts) {
      const k = (t - b.t0) / b.life;
      const a = (1 - k) * (0.7 + 0.3 * Math.sin(k * 40));
      drawBolt(ctx, b.B, a, Math.max(1.5, Math.min(W, H) * 0.004));
    }
    this.screen(ctx);
    this.fxFront.draw(ctx);
    if (this.flash > 0) { ctx.fillStyle = `rgba(220,225,255,${this.flash * 0.75})`; ctx.fillRect(0, 0, W, H); }
    this.drawVignette(ctx, 0.75);
    this.drawLetterbox(ctx, eOut(win(t, 0, 0.6)));
    // name card
    const ca = fadeIO(t, 2.7, 6.8, 0.35);
    if (ca > 0) {
      const big = clamp(Math.min(W * 0.1, H * 0.12), 26, 200);
      const y = this.cardY(big) - big * 0.3;
      const lvl = this.info?.bossLevel || this.opts.level || 10;
      plainText(ctx, `${tr(this.lang, 'boss').toUpperCase()} · ${tr(this.lang, 'level').toUpperCase()} ${lvl}`, W / 2, y - big * 0.82, big * 0.2,
        { alpha: ca * win(t, 2.7, 3.1), weight: 800, spacing: 0.35, color: '#ff8a6a' });
      const bigName = this.info?.title?.[this.lang] || this.info?.title?.en || this.info?.name || this.boss;
      const T = makeTitle(bigName, big * dpr, 'boss', { spacing: 0.02 });
      const shake = t < 3.4 ? (Math.random() - 0.5) * big * 0.04 * (1 - win(t, 3.0, 3.4)) : 0;
      drawTitle(ctx, T, W / 2 + shake, y, (t - 2.8) * 1.4, dpr, { alpha: ca, stagger: 0.04, from: 'drop', shine: win(t, 4.0, 5.2) });
      const title = this.info?.name !== bigName ? this.info?.name : null;
      if (title) {
        const T2 = makeTitle(title, big * 0.36 * dpr, 'cream', { italic: true });
        drawTitle(ctx, T2, W / 2, y + big * 0.78, t - 3.4, dpr, { alpha: ca, stagger: 0.02, from: 'fade' });
      }
    }
    this.drawSubtitle(ctx);
    this.drawGrain(ctx, this.grain);
  }
}

// ================================================================== VICTORY (~5 s)
class Victory extends Film {
  setup() {
    this.dur = 5;
    this.ids = pickOpponents(this.opts, 1);
    this.useScene(this.opts.sceneId || getInfo(this.ids[0])?.home || 'livingroom', { variant: ((this.opts.level | 0) - 1) % 5 });
    this.letter = 0.08;
    this.xp = this.opts.xp ?? Math.round(50 + (this.opts.level | 0 || 1) * 12 + (this.opts.score | 0) * 0.1);
  }
  layout() {
    const seats = this.seats(this.ids.length);
    if (!this.walkers.length) this.walkers = this.ids.map((id, i) => new Walker(id, 0, seats[i], { seated: true, light: this.scene.palette.light }));
    else this.walkers.forEach((w, i) => { w.seat = seats[i]; });
  }
  update(t) {
    const { W, H } = this;
    this.sfx('victory', 0.05);
    this.sfx('applause', 0.6);
    this.sfx('coin', 1.3);
    this.once('poses', 0, () => this.walkers.forEach((w, i) => w.a.setPose(i % 2 ? 'clap' : 'sad', { duration: i % 2 ? 3.2 : 2.6, restart: true })));
    this.once('clap2', 2.7, () => this.walkers.forEach((w, i) => w.a.setPose(i % 2 ? 'bow' : 'clap', { duration: 2.0 })));
    this.once('quote', 2.9, () => this.say(this.walkers[0], 'lose', 2.9, 4.95));
    this.once('c0', 0.15, () => { this.fxFront.confetti(W * 0.05, H * 0.95, 120, { angle: -1.2, spread: 0.6, speed: H * 1.5, size: Math.max(6, H * 0.013) }); this.fxFront.confetti(W * 0.95, H * 0.95, 120, { angle: -1.94, spread: 0.6, speed: H * 1.5, size: Math.max(6, H * 0.013) }); });
    if (t < 3.6 && this.r() < 0.6) this.fxFront.confetti(this.r() * W, -20, 3, { angle: Math.PI / 2, spread: 0.6, speed: 60, size: Math.max(6, H * 0.012), life: 4 });
    for (const [at, x, y] of [[0.35, 0.22, 0.22], [0.9, 0.78, 0.18], [1.5, 0.5, 0.12], [2.1, 0.32, 0.2], [2.6, 0.68, 0.24], [3.2, 0.15, 0.15], [3.6, 0.85, 0.14]]) {
      this.once('fw' + at, at, () => this.fx.firework(W * x, H * 0.95, H * y, { size: Math.min(W, H) / 500 + 0.6 }));
    }
    this.fade = Math.max(1 - win(t, 0, 0.3), win(t, 4.55, 5));
    const z = eIO(win(t, 0, 5));
    this.cam.z = lerp(1.0, 1.12, z); this.cam.y = lerp(0, -0.04, z);
  }
  render(ctx, t) {
    const { W, H, dpr } = this;
    this.drawStage(ctx, t);
    this.screen(ctx);
    // warm celebratory grade
    ctx.fillStyle = 'rgba(20,10,30,.35)'; ctx.fillRect(0, 0, W, H);
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; this.fx.draw(ctx); ctx.restore();
    // rays behind the title
    const big = clamp(Math.min(W * 0.14, H * 0.15), 34, 280);
    const ty = this.cardY(big) - big * 0.2;
    const ra = fadeIO(t, 0.2, 4.6, 0.5);
    if (ra > 0) {
      ctx.save(); ctx.translate(W / 2, ty); ctx.rotate(t * 0.25);
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 16; i++) {
        ctx.rotate(TAU / 16);
        ctx.fillStyle = `rgba(255,210,110,${0.09 * ra})`;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(big * 4, -big * 0.35); ctx.lineTo(big * 4, big * 0.35); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }
    const T = makeTitle(tr(this.lang, 'victory'), big * dpr, 'victory', { spacing: 0.02 });
    drawTitle(ctx, T, W / 2, ty, t - 0.25, dpr, { alpha: 1 - win(t, 4.5, 5), stagger: 0.06, shine: win(t, 1.2, 2.2), wobble: 0.6, t });
    // XP counter + score
    const xa = fadeIO(t, 1.2, 3.05, 0.3);
    if (xa > 0) {
      const n = Math.round(this.xp * eOut(win(t, 1.3, 2.8)));
      const sz = big * 0.38;
      const T2 = makeTitle(`+${n} ${tr(this.lang, 'xp')}`, sz * dpr, 'neon');
      const pop = 1 + 0.08 * Math.sin(win(t, 2.8, 3.1) * Math.PI);
      drawTitle(ctx, T2, W / 2, ty + big * 0.95, 9, dpr, { alpha: xa, scale: lerp(0.6, 1, eBack(win(t, 1.2, 1.6))) * pop });
      if (this.opts.score != null) plainText(ctx, `${tr(this.lang, 'score')}: ${this.opts.score}`, W / 2, ty + big * 1.38, sz * 0.5, { alpha: xa, weight: 700, color: '#fff2cf' });
      if (this.opts.playerName) plainText(ctx, tr(this.lang, 'wellPlayed').replace('{name}', this.opts.playerName), W / 2, ty - big * 0.78, sz * 0.48, { alpha: xa, weight: 700, italic: true, font: FONT_SERIF, color: '#ffe8b0' });
      if (n === this.xp && this.r() < 0.3) this.fxFront.sparkle(W / 2 + (this.r() - 0.5) * T2.W / dpr, ty + big * 0.95 + (this.r() - 0.5) * sz * 0.6, { size: sz * 0.3 });
    }
    this.fxFront.draw(ctx);
    this.drawVignette(ctx, 0.45);
    this.drawSubtitle(ctx);
    this.drawLetterbox(ctx, eOut(win(t, 0, 0.5)));
    this.drawGrain(ctx, 0.05);
  }
}

// ================================================================== DEFEAT (~4 s)
class Defeat extends Film {
  setup() {
    this.dur = 4;
    this.ids = pickOpponents(this.opts, 1);
    this.useScene(this.opts.sceneId || getInfo(this.ids[0])?.home || 'livingroom', { variant: ((this.opts.level | 0) - 1) % 5 });
    this.grain = 0.1;
  }
  layout() {
    const seats = this.seats(this.ids.length);
    if (!this.walkers.length) this.walkers = this.ids.map((id, i) => new Walker(id, 0, seats[i], { seated: true, light: this.scene.palette.light }));
    else this.walkers.forEach((w, i) => { w.seat = seats[i]; });
  }
  update(t) {
    const { W, H } = this;
    this.sfx('defeat', 0.05);
    this.sfx('boo', 0.5);
    this.once('poses', 0, () => this.walkers.forEach((w, i) => w.a.setPose(i % 2 ? 'laugh' : 'cheer', { duration: 2.0, restart: true })));
    this.once('poses2', 2.0, () => this.walkers.forEach((w, i) => w.a.setPose(i % 2 ? 'clap' : 'laugh', { duration: 2.0 })));
    this.once('quote', 1.6, () => this.say(this.walkers[0], 'win', 1.6, 3.95));
    this.once('dust', 0, () => this.fx.dust(0, 0, W, H, 70, { color: '#bcd0ff', alpha: 0.35, size: 2 }));
    // a few drifting smoke wisps for a gloomy mood
    this.once('smoke', 0, () => this.fx.smoke(W / 2, H * 0.85, 10, { w: W, h: H * 0.2, size: Math.min(W, H) * 0.6, life: 5, alpha: 0.18, vy: -8, color: '#9aa6c0' }));
    this.fade = Math.max(1 - win(t, 0, 0.35), win(t, 3.55, 4));
    const z = eIO(win(t, 0, 4));
    this.cam.z = lerp(1.05, 1.32, z); this.cam.y = lerp(0, -0.1, z);
  }
  render(ctx, t) {
    const { W, H, dpr } = this;
    this.drawStage(ctx, t);
    this.screen(ctx);
    // cold desaturated grade
    ctx.save();
    ctx.globalCompositeOperation = 'saturation';
    ctx.fillStyle = `rgba(128,128,128,${0.75 * win(t, 0, 1)})`; ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = 'rgba(80,100,150,.55)'; ctx.fillRect(0, 0, W, H);
    ctx.restore();
    this.fx.draw(ctx);
    this.drawVignette(ctx, 0.8);
    const big = clamp(Math.min(W * 0.14, H * 0.16), 32, 260);
    const T = makeTitle(tr(this.lang, 'defeat'), big * dpr, 'defeat', { spacing: 0.08 });
    const ty = this.cardY(big) - big * 0.3 + eOut(win(t, 0.3, 1.6)) * big * 0.12;
    drawTitle(ctx, T, W / 2, ty, (t - 0.3) * 0.8, dpr, { alpha: 1 - win(t, 3.5, 4), stagger: 0.08, from: 'fade' });
    const line = [this.opts.playerName ? tr(this.lang, 'nextTime').replace('{name}', this.opts.playerName) : '',
      this.opts.score != null ? `${tr(this.lang, 'score')}: ${this.opts.score}` : ''].filter(Boolean).join('  ·  ');
    if (line) plainText(ctx, line, W / 2, ty - big * 0.72, clamp(big * 0.2, 11, 60), { alpha: fadeIO(t, 1.0, 3.9, 0.4), italic: true, font: FONT_SERIF, color: '#d6def0' });
    this.drawSubtitle(ctx);
    this.drawLetterbox(ctx, eOut(win(t, 0, 0.6)));
    this.drawGrain(ctx, this.grain);
  }
}

// ================================================================== YATZY overlay (~2.5 s, transparent)
class Yatzy extends Film {
  setup() {
    this.dur = 2.5;
    this.transparent = true;
  }
  update(t) {
    const { W, H } = this;
    const m = Math.min(W, H);
    this.sfx('yatzy', 0);
    this.once('boom', 0.05, () => {
      this.fx.dice(W / 2, H * 0.5, 10, { speed: m * 1.5, g: m * 1.6, size: m * 0.035, top: 6, life: 2.2, spread: TAU, drag: 0.6 });
      this.fxFront.sparks(W / 2, H * 0.45, 120, { speed: m * 1.4, colors: ['#fff27a', '#ffffff', '#ff7ad9', '#7ae0ff'], life: 1.3, g: m * 0.2, size: Math.max(2, m * 0.005) });
      this.fxFront.confetti(W / 2, H * 0.5, 160, { angle: -Math.PI / 2, spread: TAU, speed: m * 1.6, size: Math.max(6, m * 0.016), life: 2.3 });
      this.flash = 0.9;
    });
    this.once('boom2', 0.6, () => {
      this.fxFront.confetti(W * 0.1, H, 60, { angle: -1.1, spread: 0.5, speed: H * 1.6, size: Math.max(6, m * 0.016), life: 1.9 });
      this.fxFront.confetti(W * 0.9, H, 60, { angle: -2.04, spread: 0.5, speed: H * 1.6, size: Math.max(6, m * 0.016), life: 1.9 });
    });
    if (t > 0.3 && t < 1.9 && this.r() < 0.5) this.fxFront.sparkle(W / 2 + (this.r() - 0.5) * m * 1.1, H * 0.45 + (this.r() - 0.5) * m * 0.4, { size: m * (0.02 + this.r() * 0.03) });
    this.fade = win(t, 2.05, 2.5);
  }
  render(ctx, t) {
    const { W, H, dpr } = this;
    const m = Math.min(W, H);
    this.screen(ctx);
    const cy = H * 0.45;
    // soft darkening behind the burst so it reads on any background
    const da = fadeIO(t, 0, 2.5, 0.3) * 0.45;
    const dg = ctx.createRadialGradient(W / 2, cy, 0, W / 2, cy, Math.hypot(W, H) * 0.6);
    dg.addColorStop(0, `rgba(20,0,30,${da})`); dg.addColorStop(1, `rgba(0,0,0,${da * 0.5})`);
    ctx.fillStyle = dg; ctx.fillRect(0, 0, W, H);
    // rotating rays
    const ra = eOut(win(t, 0, 0.25)) * (1 - win(t, 1.8, 2.4));
    ctx.save(); ctx.translate(W / 2, cy); ctx.rotate(t * 0.6);
    ctx.globalCompositeOperation = 'lighter';
    const R = Math.hypot(W, H) * 0.7 * eOut(win(t, 0, 0.4));
    for (let i = 0; i < 20; i++) {
      ctx.rotate(TAU / 20);
      const g = ctx.createLinearGradient(0, 0, R, 0);
      const c = i % 2 ? '255,220,90' : '255,120,200';
      g.addColorStop(0, `rgba(${c},${0.32 * ra})`); g.addColorStop(1, `rgba(${c},0)`);
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(R, -R * 0.07); ctx.lineTo(R, R * 0.07); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    // shockwave rings
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (const [d, col] of [[0, '255,240,170'], [0.12, '255,140,220']]) {
      const k = win(t, d, d + 0.7);
      if (k > 0 && k < 1) {
        ctx.strokeStyle = `rgba(${col},${(1 - k) * 0.8})`; ctx.lineWidth = m * 0.03 * (1 - k) + 1;
        ctx.beginPath(); ctx.arc(W / 2, cy, m * 0.8 * eOut(k), 0, TAU); ctx.stroke();
      }
    }
    ctx.restore();
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    if (this.flash > 0) { ctx.globalAlpha = this.flash * 0.8; const s = m * 0.9; ctx.drawImage(glowSprite('#fff4c0', 0.1), W / 2 - s, cy - s, s * 2, s * 2); }
    ctx.restore();
    this.fx.draw(ctx);
    // title
    const big = clamp(Math.min(W * 0.17, H * 0.22), 40, 360);
    const T = makeTitle(tr(this.lang, 'yatzy'), big * dpr, 'yatzy', { spacing: 0.02 });
    const sc = lerp(2.2, 1, eElastic(win(t, 0.02, 0.9))) * (1 + 0.03 * Math.sin(t * 9));
    drawTitle(ctx, T, W / 2, cy, 9, dpr, { scale: sc, alpha: win(t, 0, 0.12), shine: win(t, 0.7, 1.5), wobble: 1, t });
    this.fxFront.draw(ctx);
  }
}

// ================================================================== FINALE (~15 s)
class Finale extends Film {
  setup() {
    this.dur = 15;
    this.useScene(this.opts.sceneId || 'casino', { night: true, variant: 4 });
    this.bossIds = BOSSES.slice(0, 4);
    this.actors = this.bossIds.map((id) => createActor(id, { seed: 1 }));
    this.grain = 0.06;
    const L = this.lang;
    const names = ROSTER.filter((r) => !r.boss).map((r) => r.name);
    this.credits = [
      { logo: true },
      { gap: 0.6 },
      { h: tr(L, 'credits') },
      { gap: 1 },
      { h: tr(L, 'bosses') },
      ...this.bossIds.map((id) => { const i = getInfo(id), ti = i.title[L] || i.title.en; return ti === i.name ? { row: [i.name], center: true } : { pair: [i.name, ti] }; }),
      { gap: 1 },
      { h: tr(L, 'starring') },
      ...chunk(names, 2).map((p) => ({ row: p })),
      { gap: 1 },
      { h: tr(L, 'scenes') },
      ...chunk(SCENES.map((s) => s.name[L] || s.name.en), 2).map((p) => ({ row: p })),
      { gap: 1 },
      { h: tr(L, 'code') },
      { line: tr(L, 'codeBy') },
      { gap: 1.2 },
      { big: tr(L, 'thanks') },
    ];
  }
  layout() {}
  update(t, dt) {
    const { W, H } = this;
    this.sfx('victory', 0.1);
    this.sfx('applause', 1.2);
    this.sfx('cheer', 4.4);
    this.actors.forEach((a, i) => {
      this.once('bow' + i, 1.6 + i * 0.45, () => a.setPose('bow', { duration: 2.2 }));
      this.once('clap' + i, 4.6 + i * 0.2, () => a.setPose(i % 2 ? 'clap' : 'cheer', { duration: 2.4 }));
      this.once('wave' + i, 8 + i * 0.6, () => a.setPose('wave', { duration: 2.2 }));
      a.update(dt);
    });
    const fws = [0.5, 1.1, 1.8, 2.4, 3.2, 3.9, 4.5, 5.3, 6.2, 7.4, 8.6, 9.8, 11.0, 12.2, 13.2];
    fws.forEach((at, i) => this.once('fw' + i, at, () => this.fx.firework(W * (0.1 + ((i * 0.37) % 0.8)), H, H * (0.1 + ((i * 0.13) % 0.25)), { size: Math.min(W, H) / 500 + 0.7 })));
    this.once('conf', 0.3, () => { this.fxFront.confetti(W * 0.5, H * 1.02, 220, { speed: H * 1.7, spread: 1.4, size: Math.max(6, H * 0.013), life: 4 }); });
    if (t < 4 && this.r() < 0.5) this.fxFront.confetti(this.r() * W, -20, 2, { angle: Math.PI / 2, spread: 0.5, speed: 50, size: Math.max(6, H * 0.012), life: 4.5 });
    this.fade = Math.max(1 - win(t, 0, 1), win(t, 14.2, 15));
    const z = eIO(win(t, 0, 5));
    this.cam.z = lerp(1.15, 1.0, z);
  }
  render(ctx, t) {
    const { W, H, dpr } = this;
    this.applyCam(ctx);
    this.scene.drawBack(ctx, t);
    // stage floor glow + spotlights
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 4; i++) {
      const x = W * (0.2 + i * 0.2) + Math.sin(t * 0.7 + i) * W * 0.03;
      const g = ctx.createLinearGradient(x, 0, x, H);
      g.addColorStop(0, 'rgba(255,230,180,.18)'); g.addColorStop(1, 'rgba(255,230,180,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(x - W * 0.01, 0); ctx.lineTo(x + W * 0.09, H); ctx.lineTo(x - W * 0.11, H); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = 'rgba(10,5,20,.25)'; ctx.fillRect(-W, -H, W * 3, H * 3);
    this.fx.draw(ctx, (q) => q.type !== 'confetti');
    // bosses on stage (full figures, feet on the floor)
    const n = this.actors.length;
    const h = Math.min(H * 0.7, W / (n * 0.42 + 0.2));
    const feet = H * 0.97;
    const credit = win(t, 4.8, 6.0);
    this.actors.forEach((a, i) => {
      const x = W / 2 + (i - (n - 1) / 2) * Math.min(h * 0.44, W / (n + 0.3));
      a.draw(ctx, x, feet, h, { framing: 'full', light: '#ffd9a0', lightAmount: 0.08, alpha: 1, tint: credit > 0 ? `rgba(8,4,18,${(Math.ceil(credit * 8) / 8 * 0.55).toFixed(3)})` : null });
    });
    this.screen(ctx);
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.restore();
    this.fxFront.draw(ctx);
    this.drawVignette(ctx, 0.6);
    // title (before credits)
    const ta = fadeIO(t, 0.6, 5.0, 0.5);
    if (ta > 0) {
      const big = clamp(Math.min(W * 0.1, H * 0.12), 28, 220);
      const T = makeTitle(tr(this.lang, 'complete'), big * dpr, 'gold');
      drawTitle(ctx, T, W / 2, H * 0.7, t - 0.6, dpr, { alpha: ta, stagger: 0.04, shine: win(t, 1.8, 3.0), wobble: 0.3, t });
      const nm = this.opts.playerName || tr(this.lang, 'you');
      const T2 = makeTitle(`${tr(this.lang, 'champion')}: ${nm}`, big * 0.4 * dpr, 'cream', { italic: true });
      drawTitle(ctx, T2, W / 2, H * 0.7 + big * 0.85, t - 1.4, dpr, { alpha: ta, stagger: 0.025, from: 'fade' });
    }
    // credits roll
    if (t > 4.8) {
      ctx.fillStyle = `rgba(0,0,0,${0.5 * credit})`; ctx.fillRect(0, 0, W, H);
      this.drawCredits(ctx, t);
    }
    this.drawLetterbox(ctx, eOut(win(t, 0, 1)));
    this.drawGrain(ctx, this.grain);
  }
  drawCredits(ctx, t) {
    const { W, H, dpr } = this;
    const u = clamp(Math.min(W * 0.03, H * 0.042), 12, 60);
    // total height
    let total = 0;
    const hs = this.credits.map((c) => {
      const h = c.logo ? u * 7 : c.gap ? u * c.gap * 1.6 : c.h ? u * 2.3 : c.big ? u * 3.2 : u * 1.45;
      total += h; return h;
    });
    const speed = (total + H) / 9.0; // finishes ~13.8 s
    let y = H + u * 2 - (t - 4.9) * speed;
    const fadeEdge = (yy) => clamp(Math.min((yy - (this.barH || 0)) / (H * 0.12), (H - (this.barH || 0) - yy) / (H * 0.12)));
    for (let i = 0; i < this.credits.length; i++) {
      const c = this.credits[i], h = hs[i];
      const cy = y + h / 2;
      y += h;
      if (cy < -h || cy > H + h) continue;
      const a = fadeEdge(cy);
      if (a <= 0) continue;
      if (c.logo) drawLogo(ctx, W / 2, cy, u * 2.8, dpr, { alpha: a });
      else if (c.h) plainText(ctx, c.h.toUpperCase(), W / 2, cy, u * 0.8, { cheap: true, alpha: a, weight: 800, spacing: 0.25, color: '#ffcf5a' });
      else if (c.pair) {
        plainText(ctx, c.pair[0], W / 2 - u * 0.5, cy, u, { cheap: true, alpha: a, weight: 700, align: 'right', color: '#fff' });
        plainText(ctx, c.pair[1], W / 2 + u * 0.5, cy, u * 0.85, { cheap: true, alpha: a, italic: true, align: 'left', font: FONT_SERIF, color: '#e8dcc0' });
      } else if (c.row && c.center) {
        plainText(ctx, c.row[0], W / 2, cy, u, { cheap: true, alpha: a, weight: 700, color: '#fff' });
      } else if (c.row) {
        plainText(ctx, c.row[0], W / 2 - u * 0.7, cy, u, { cheap: true, alpha: a, weight: 600, align: 'right', color: '#f4f0ff' });
        if (c.row[1]) plainText(ctx, c.row[1], W / 2 + u * 0.7, cy, u, { cheap: true, alpha: a, weight: 600, align: 'left', color: '#f4f0ff' });
      } else if (c.line) plainText(ctx, c.line, W / 2, cy, u * 0.85, { cheap: true, alpha: a, italic: true, font: FONT_SERIF, color: '#e8dcc0' });
      else if (c.big) {
        const T = makeTitle(c.big, u * 2 * dpr, 'gold');
        drawTitle(ctx, T, W / 2, cy, 9, dpr, { alpha: a });
      }
    }
    // the logo holds at the end
    const ea = win(t, 13.4, 14.0);
    if (ea > 0) drawLogo(ctx, W / 2, H * 0.45, Math.min(W * 0.2, H * 0.24), dpr, { alpha: ea, scale: lerp(0.8, 1, eBack(ea)), shine: win(t, 13.6, 14.6) });
  }
}
function chunk(a, n) { const o = []; for (let i = 0; i < a.length; i += n) o.push(a.slice(i, i + n)); return o; }

const KINDS = { intro: Intro, levelIntro: LevelIntro, bossIntro: BossIntro, victory: Victory, defeat: Defeat, yatzy: Yatzy, finale: Finale };
export const CINEMATIC_KINDS = Object.keys(KINDS);

/**
 * Play a cinematic on opts.canvas. Returns {skip(), done}. `done` resolves when the film ends or after skip()
 * (a quick fade-out). The canvas is cleared to transparent at the end.
 */
export function playCinematic(kind, opts = {}) {
  const Cls = KINDS[kind];
  const canvas = opts.canvas;
  if (!Cls || !canvas || !canvas.getContext) return { skip() {}, done: Promise.resolve() };
  const f = new Cls(kind, opts);
  let resolve;
  const done = new Promise((r) => { resolve = r; });
  let raf = 0, last = 0, finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    if (raf) cancelAnimationFrame(raf);
    try {
      const c = f.ctx; c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, canvas.width, canvas.height);
    } catch (_) { /* ignore */ }
    if (f.scene) try { f.scene.dispose(); } catch (_) { /* ignore */ }
    resolve();
  };
  try {
    f.size();
    f.setup();
    if (f.scene) f.scene.resize(f.W, f.H, f.dpr);
    f.layout();
  } catch (e) {
    console.error('cinematic setup failed', e);
    finish();
    return { skip() {}, done };
  }
  // optional seek (dev/testing): fast-forward the simulation
  const seek = Math.max(0, +opts.seek || 0);
  if (seek > 0) {
    f.fastForward = true;
    const dt = 1 / 30;
    while (f.t + dt <= seek) f.step(dt);
    f.fastForward = false;
  }
  const tick = (now) => {
    if (finished) return;
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
    last = now;
    try {
      if (!opts.freeze) f.step(dt);
      f.frame(dt);
    } catch (e) {
      console.error('cinematic error', e);
      finish();
      return;
    }
    const endAt = f.skipAt != null ? f.skipAt + 0.36 : f.dur;
    if (!opts.freeze && f.t >= endAt) { finish(); return; }
    if (opts.freeze && f.skipAt != null) { finish(); return; }
    raf = requestAnimationFrame(tick);
  };
  if (opts.freeze) { f.frame(0); }
  raf = requestAnimationFrame(tick);
  return {
    skip() { if (!finished && f.skipAt == null) f.skipAt = f.t; },
    done,
    get time() { return f.t; },
    duration: f.dur,
  };
}
