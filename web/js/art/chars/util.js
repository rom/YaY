// YaY – character art utilities: colours, easing, seeded RNG, geometry helpers.
// SPDX-License-Identifier: GPL-3.0-or-later

export const TAU = Math.PI * 2;

export function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function smooth(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
export function easeInOut(t) { t = clamp(t, 0, 1); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
export function easeOut(t) { t = clamp(t, 0, 1); return 1 - Math.pow(1 - t, 3); }
export function easeIn(t) { t = clamp(t, 0, 1); return t * t * t; }
export function easeOutBack(t, s = 1.70158) { t = clamp(t, 0, 1) - 1; return t * t * ((s + 1) * t + s) + 1; }
export function easeOutElastic(t) {
  t = clamp(t, 0, 1);
  if (t === 0 || t === 1) return t;
  return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * (TAU / 3)) + 1;
}
/** 0..1 window helper: progress of t inside [a,b] */
export function win(t, a, b) { return clamp((t - a) / (b - a), 0, 1); }

/** Deterministic PRNG (mulberry32). */
export function rng(seed) {
  let s = (seed >>> 0) || 0x9e3779b9;
  return function () {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hashStr(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// ---------------------------------------------------------------- colours
const cache = new Map();
export function hexToRgb(hex) {
  let c = cache.get(hex);
  if (c) return c;
  let h = hex.replace('#', '');
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  const n = parseInt(h.slice(0, 6), 16);
  c = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  cache.set(hex, c);
  return c;
}
function toHex(r, g, b) {
  const f = (v) => { v = Math.round(clamp(v, 0, 255)); return (v < 16 ? '0' : '') + v.toString(16); };
  return '#' + f(r) + f(g) + f(b);
}
/** mix two hex colours */
export function mix(a, b, t) {
  const A = hexToRgb(a), B = hexToRgb(b);
  return toHex(lerp(A[0], B[0], t), lerp(A[1], B[1], t), lerp(A[2], B[2], t));
}
/** amt -1..1 : negative darkens (towards a warm-ish black), positive lightens */
export function shade(hex, amt) {
  if (amt < 0) return mix(hex, '#140a10', -amt);
  return mix(hex, '#fffaf2', amt);
}
/** saturation-preserving darker shade, shifts hue slightly towards red/purple for richer shadows */
export function deep(hex, amt) {
  const [r, g, b] = hexToRgb(hex);
  const k = 1 - amt;
  return toHex(r * k * 1.02 + 6 * amt, g * k * 0.92, b * k * 0.98 + 10 * amt);
}
export function rgba(hex, a) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}
export function lum(hex) {
  const [r, g, b] = hexToRgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

// ---------------------------------------------------------------- geometry
/** Build a capsule-ish tapered limb path from p0 (radius r0) to p1 (radius r1). */
export function limbPath(x0, y0, r0, x1, y1, r1, bulge = 0) {
  const dx = x1 - x0, dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 0.0001;
  const nx = -dy / len, ny = dx / len;
  const ux = dx / len, uy = dy / len;
  const p = new Path2D();
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, rm = (r0 + r1) / 2 + bulge;
  p.moveTo(x0 + nx * r0, y0 + ny * r0);
  p.quadraticCurveTo(mx + nx * rm, my + ny * rm, x1 + nx * r1, y1 + ny * r1);
  // rounded end at p1
  p.bezierCurveTo(x1 + nx * r1 + ux * r1 * 1.33, y1 + ny * r1 + uy * r1 * 1.33,
    x1 - nx * r1 + ux * r1 * 1.33, y1 - ny * r1 + uy * r1 * 1.33, x1 - nx * r1, y1 - ny * r1);
  p.quadraticCurveTo(mx - nx * rm, my - ny * rm, x0 - nx * r0, y0 - ny * r0);
  p.bezierCurveTo(x0 - nx * r0 - ux * r0 * 1.33, y0 - ny * r0 - uy * r0 * 1.33,
    x0 + nx * r0 - ux * r0 * 1.33, y0 + ny * r0 - uy * r0 * 1.33, x0 + nx * r0, y0 + ny * r0);
  p.closePath();
  return p;
}

/** Linear gradient across a segment (perpendicular), light on the "left" side relative to light direction. */
export function crossGrad(ctx, x0, y0, x1, y1, r, light, mid, dark) {
  const dx = x1 - x0, dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  let nx = -dy / len, ny = dx / len;
  // make normal point towards the upper-left light
  if (nx * -0.7 + ny * -0.7 < 0) { nx = -nx; ny = -ny; }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const g = ctx.createLinearGradient(cx + nx * r, cy + ny * r, cx - nx * r, cy - ny * r);
  g.addColorStop(0, light);
  g.addColorStop(0.45, mid);
  g.addColorStop(1, dark);
  return g;
}

/** Ellipse path helper */
export function ell(p, x, y, rx, ry, rot = 0) { p.moveTo(x + rx * Math.cos(rot), y + rx * Math.sin(rot)); p.ellipse(x, y, Math.abs(rx), Math.abs(ry), rot, 0, TAU); }

/** Small offscreen canvas factory (works in workers-less browsers; OffscreenCanvas not needed). */
export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
}

/** Simple 1D value noise for organic motion. */
export function noise1(x, seed = 0) {
  const i = Math.floor(x), f = x - i;
  const h = (n) => { const s = Math.sin((n + seed * 57.13) * 127.1) * 43758.5453; return s - Math.floor(s); };
  const u = f * f * (3 - 2 * f);
  return lerp(h(i), h(i + 1), u) * 2 - 1;
}

/** Damped spring for secondary motion. */
export class Spring {
  constructor(k = 60, d = 8) { this.k = k; this.d = d; this.x = 0; this.v = 0; }
  step(target, dt) {
    const a = this.k * (target - this.x) - this.d * this.v;
    this.v += a * dt; this.x += this.v * dt; return this.x;
  }
}
