// YaY – shared procedural painting helpers for scenes (Canvas 2D).
// Everything is deterministic from a seed; textures are tileable and generated once.

export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => t * t * (3 - 2 * t);

// ---------------------------------------------------------------- random
export function makeRng(seed) {
  let s = (seed >>> 0) || 0x9e3779b9;
  const r = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  r.range = (a, b) => a + (b - a) * r();
  r.int = (a, b) => Math.floor(a + (b - a + 1) * r());
  r.pick = (arr) => arr[Math.floor(r() * arr.length)];
  r.chance = (p) => r() < p;
  r.sign = () => (r() < 0.5 ? -1 : 1);
  r.gauss = () => (r() + r() + r() + r() - 2) / 2;
  return r;
}

export function hashStr(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// cheap deterministic 1D noise for animation (smooth, range 0..1)
export function noise1(x, seed = 0) {
  const i = Math.floor(x), f = x - i;
  const h = (n) => { let v = Math.sin((n + seed * 57.13) * 127.1) * 43758.5453; return v - Math.floor(v); };
  const u = f * f * (3 - 2 * f);
  return h(i) * (1 - u) + h(i + 1) * u;
}
export function flicker(t, seed = 0) {
  return 0.55 * noise1(t * 7.3, seed) + 0.3 * noise1(t * 17.1, seed + 3) + 0.15 * noise1(t * 31.7, seed + 9);
}

// periodic value noise -> tileable textures
export function makeNoise(seed, period = 8) {
  const r = makeRng(seed);
  const P = period;
  const g = new Float32Array(P * P);
  for (let i = 0; i < g.length; i++) g[i] = r();
  const n2 = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const x0 = ((xi % P) + P) % P, y0 = ((yi % P) + P) % P;
    const x1 = (x0 + 1) % P, y1 = (y0 + 1) % P;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = g[y0 * P + x0], b = g[y0 * P + x1], c = g[y1 * P + x0], d = g[y1 * P + x1];
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  };
  const fbm = (x, y, oct = 4) => {
    let s = 0, a = 0.5, f = 1, n = 0;
    for (let o = 0; o < oct; o++) { s += a * n2(x * f, y * f); n += a; a *= 0.5; f *= 2; }
    return s / n;
  };
  return { n2, fbm, P };
}

// ---------------------------------------------------------------- colour
const cache = new Map();
export function rgb(hex) {
  let c = cache.get(hex);
  if (c) return c;
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.split('').map((x) => x + x).join('');
  c = [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  cache.set(hex, c);
  return c;
}
const toHex = (v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0');
export const hexOf = (r, g, b) => '#' + toHex(r) + toHex(g) + toHex(b);
export function rgba(hex, a = 1) { const c = rgb(hex); return `rgba(${c[0]},${c[1]},${c[2]},${a})`; }
export function mix(h1, h2, t) {
  const a = rgb(h1), b = rgb(h2);
  return hexOf(lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t));
}
export function shade(hex, f) { return f >= 0 ? mix(hex, '#ffffff', f) : mix(hex, '#000000', -f); }
export function mul(h1, h2) {
  const a = rgb(h1), b = rgb(h2);
  return hexOf((a[0] * b[0]) / 255, (a[1] * b[1]) / 255, (a[2] * b[2]) / 255);
}

// ---------------------------------------------------------------- canvases
export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
}

// pixel texture generator, fn(x,y) -> [r,g,b,(a)] (0..255)
export function pixelTex(w, h, fn) {
  const c = makeCanvas(w, h);
  const g = c.getContext('2d');
  const id = g.createImageData(w, h);
  const d = id.data;
  let i = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i += 4) {
      const p = fn(x, y);
      d[i] = p[0]; d[i + 1] = p[1]; d[i + 2] = p[2]; d[i + 3] = p.length > 3 ? p[3] : 255;
    }
  }
  g.putImageData(id, 0, 0);
  return c;
}

// ---------------------------------------------------------------- textures
// Wood: grain runs along X (horizontal). rings = number of ring bands across tile height.
export function woodTex(seed, o = {}) {
  const w = o.w || 512, h = o.h || 128;
  const N = makeNoise(seed, 4);
  const c1 = rgb(o.base || '#8a5a32'), c2 = rgb(o.light || '#b07a45'), c3 = rgb(o.dark || '#4a2a14');
  const rings = o.rings || 6, knots = o.knots ?? 0.6;
  return pixelTex(w, h, (x, y) => {
    const u = x / w, v = y / h;
    const warp = N.fbm(u * 4, v * 4, 4);
    const ring = Math.sin((v * rings + warp * 2.2 + N.n2(u * 4, v * 8) * 0.25) * TAU);
    let t = 0.5 + 0.5 * ring;
    t = t * t * t;
    const streak = N.n2(u * 4, v * 64);
    const mott = N.fbm(u * 8, v * 8, 3);
    let k = clamp(0.25 + mott * 0.75 - t * 0.45 * knots, 0, 1);
    const r = lerp(c1[0], c2[0], k), g = lerp(c1[1], c2[1], k), b = lerp(c1[2], c2[2], k);
    const dk = t * 0.55 + (streak - 0.5) * 0.25;
    return [lerp(r, c3[0], clamp(dk, 0, 1)), lerp(g, c3[1], clamp(dk, 0, 1)), lerp(b, c3[2], clamp(dk, 0, 1))];
  });
}

// Plank floor/table tile: planks run along the tile's Y axis (depth) when vertical=true.
export function planksTex(seed, o = {}) {
  const S = o.size || 1024;
  const n = o.planks || 8; // planks across
  const r = makeRng(seed);
  const vertical = o.vertical !== false;
  const wood = woodTex(seed + 1, { w: 512, h: 128, base: o.base, light: o.light, dark: o.dark, rings: o.rings || 5 });
  const c = makeCanvas(S, S);
  const g = c.getContext('2d');
  if (vertical) { g.translate(S, 0); g.rotate(Math.PI / 2); }
  const pw = S / n;
  for (let i = 0; i < n; i++) {
    let x = -r.range(0, S);
    while (x < S) {
      const len = r.range(S * 0.35, S * 0.9);
      g.save();
      g.beginPath(); g.rect(x, i * pw, len, pw); g.clip();
      const sy = r.range(0, 128 - Math.min(127, pw));
      g.drawImage(wood, r.range(0, 256), sy, 256, Math.min(128, pw * 0.6 + 20), x, i * pw, len, pw);
      g.fillStyle = r.chance(0.5) ? `rgba(255,230,200,${r.range(0, 0.12)})` : `rgba(30,15,5,${r.range(0, 0.18)})`;
      g.fillRect(x, i * pw, len, pw);
      g.restore();
      g.fillStyle = o.seam || 'rgba(20,10,4,0.55)';
      g.fillRect(x - 1, i * pw, 2, pw);
      x += len;
    }
    g.fillStyle = o.seam || 'rgba(20,10,4,0.55)';
    g.fillRect(0, i * pw - 1, S, 2);
    const hg = g.createLinearGradient(0, i * pw, 0, (i + 1) * pw);
    hg.addColorStop(0, 'rgba(255,240,220,0.10)');
    hg.addColorStop(0.15, 'rgba(255,240,220,0)');
    hg.addColorStop(0.85, 'rgba(0,0,0,0)');
    hg.addColorStop(1, 'rgba(0,0,0,0.15)');
    g.fillStyle = hg;
    g.fillRect(0, i * pw, S, pw);
  }
  return c;
}

export function fabricTex(seed, base, o = {}) {
  const S = o.size || 128;
  const N = makeNoise(seed, 8);
  const c = rgb(base);
  const p = o.period || 4, contrast = o.contrast ?? 0.12;
  return pixelTex(S, S, (x, y) => {
    const wx = Math.sin((x / p) * TAU), wy = Math.sin((y / p) * TAU);
    const weave = ((Math.floor(x / (p / 2)) + Math.floor(y / (p / 2))) & 1) ? wx : wy;
    const n = N.fbm((x / S) * 8, (y / S) * 8, 3) - 0.5;
    const grain = (N.n2(x * 0.9, y * 0.9) - 0.5) * 0.08;
    const k = 1 + weave * contrast + n * 0.25 + grain;
    return [c[0] * k, c[1] * k, c[2] * k];
  });
}

export function feltTex(seed, base, o = {}) {
  const S = o.size || 256;
  const N = makeNoise(seed, 8);
  const r = makeRng(seed + 5);
  const c = rgb(base);
  return pixelTex(S, S, (x, y) => {
    const n = N.fbm((x / S) * 8, (y / S) * 8, 4) - 0.5;
    const k = 1 + n * (o.mottle ?? 0.18) + (r() - 0.5) * (o.fuzz ?? 0.14);
    return [c[0] * k, c[1] * k, c[2] * k];
  });
}

export function marbleTex(seed, base, vein, o = {}) {
  const S = o.size || 512;
  const N = makeNoise(seed, 4);
  const N2 = makeNoise(seed + 9, 8);
  const c = rgb(base), v = rgb(vein);
  return pixelTex(S, S, (x, y) => {
    const u = x / S, w = y / S;
    const turb = N.fbm(u * 4, w * 4, 5);
    const s = Math.abs(Math.sin((u * 2 + w * 3 + turb * 3.2) * Math.PI));
    const s2 = Math.abs(Math.sin((u * 5 - w * 2 + N2.fbm(u * 8, w * 8, 4) * 4) * Math.PI));
    let k = Math.pow(1 - s, 10) * 0.9 + Math.pow(1 - s2, 28) * 0.5;
    k = clamp(k, 0, 1);
    const cl = N2.fbm(u * 16, w * 16, 3) * 0.12 - 0.06;
    return [lerp(c[0], v[0], k) * (1 + cl), lerp(c[1], v[1], k) * (1 + cl), lerp(c[2], v[2], k) * (1 + cl)];
  });
}

export function brickTex(seed, o = {}) {
  const S = o.size || 512;
  const rows = o.rows || 16, cols = o.cols || 6;
  const r = makeRng(seed);
  const c = makeCanvas(S, S);
  const g = c.getContext('2d');
  g.fillStyle = o.mortar || '#8c8072';
  g.fillRect(0, 0, S, S);
  const bh = S / rows, bw = S / cols;
  const cols3 = o.colors || ['#8e4a32', '#9c5638', '#7c3f2a', '#a8623f', '#86452f'];
  for (let j = 0; j < rows; j++) {
    const off = (j & 1) ? bw / 2 : 0;
    for (let i = -1; i <= cols; i++) {
      const x = i * bw + off, y = j * bh;
      const col = shade(r.pick(cols3), r.range(-0.12, 0.08));
      const gr = g.createLinearGradient(x, y, x, y + bh);
      gr.addColorStop(0, shade(col, 0.08));
      gr.addColorStop(1, shade(col, -0.12));
      g.fillStyle = gr;
      g.fillRect(x + bw * 0.03, y + bh * 0.07, bw * 0.94, bh * 0.86);
    }
  }
  const N = makeNoise(seed + 3, 16);
  const id = g.getImageData(0, 0, S, S);
  const d = id.data;
  for (let y = 0, i = 0; y < S; y++) for (let x = 0; x < S; x++, i += 4) {
    const k = 1 + (N.fbm((x / S) * 16, (y / S) * 16, 3) - 0.5) * 0.35 + (r() - 0.5) * 0.12;
    d[i] *= k; d[i + 1] *= k; d[i + 2] *= k;
  }
  g.putImageData(id, 0, 0);
  return c;
}

export function tileTex(seed, o = {}) {
  const S = o.size || 256;
  const nx = o.nx || 4, ny = o.ny || 8;
  const r = makeRng(seed);
  const c = makeCanvas(S, S);
  const g = c.getContext('2d');
  g.fillStyle = o.grout || '#bfb8ad';
  g.fillRect(0, 0, S, S);
  const tw = S / nx, th = S / ny;
  for (let j = 0; j < ny; j++) for (let i = -1; i <= nx; i++) {
    const off = o.brick && (j & 1) ? tw / 2 : 0;
    const x = i * tw + off, y = j * th, gap = Math.max(1, S / 200);
    const base = o.colors ? r.pick(o.colors) : o.color || '#f2efe8';
    const col = shade(base, r.range(-0.05, 0.03));
    const gr = g.createLinearGradient(x, y, x + tw * 0.3, y + th);
    gr.addColorStop(0, shade(col, 0.12));
    gr.addColorStop(0.5, col);
    gr.addColorStop(1, shade(col, -0.08));
    g.fillStyle = gr;
    roundRect(g, x + gap, y + gap, tw - gap * 2, th - gap * 2, gap * 2);
    g.fill();
  }
  return c;
}

// generic shape-based repeating pattern helper
export function patternTex(S, bg, draw) {
  const c = makeCanvas(S, S);
  const g = c.getContext('2d');
  g.fillStyle = bg;
  g.fillRect(0, 0, S, S);
  // draw 3x3 wrap so motifs crossing edges tile
  for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
    g.save(); g.translate(ox * S, oy * S); draw(g, S); g.restore();
  }
  return c;
}

// add fine noise to a canvas (texture grit)
export function grain(c, seed, amt = 0.08, scale = 0) {
  const g = c.getContext('2d');
  const id = g.getImageData(0, 0, c.width, c.height);
  const d = id.data;
  const r = makeRng(seed);
  const N = scale ? makeNoise(seed, 8) : null;
  for (let y = 0, i = 0; y < c.height; y++) for (let x = 0; x < c.width; x++, i += 4) {
    let k = 1 + (r() - 0.5) * amt;
    if (N) k += (N.fbm((x / c.width) * 8, (y / c.height) * 8, 3) - 0.5) * scale;
    d[i] *= k; d[i + 1] *= k; d[i + 2] *= k;
  }
  g.putImageData(id, 0, 0);
  return c;
}

// ---------------------------------------------------------------- shapes
export function roundRect(g, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
export function poly(g, pts) {
  g.beginPath();
  g.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
  g.closePath();
}
// rounded polygon
export function rpoly(g, pts, r) {
  const n = pts.length;
  g.beginPath();
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i + n - 1) % n], p1 = pts[i], p2 = pts[(i + 1) % n];
    const m0 = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2];
    if (i === 0) g.moveTo(m0[0], m0[1]);
    g.arcTo(p1[0], p1[1], (p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2, r);
  }
  g.closePath();
}
export function lg(g, x0, y0, x1, y1, stops) {
  const gr = g.createLinearGradient(x0, y0, x1, y1);
  for (const [o, c] of stops) gr.addColorStop(o, c);
  return gr;
}
export function rg(g, x, y, r0, r1, stops, x1 = x, y1 = y) {
  const gr = g.createRadialGradient(x, y, r0, x1, y1, r1);
  for (const [o, c] of stops) gr.addColorStop(o, c);
  return gr;
}

// ---------------------------------------------------------------- light
const glowCache = new Map();
export function glowSprite(color, falloff = 2) {
  const key = color + '|' + falloff;
  let c = glowCache.get(key);
  if (c) return c;
  const S = 128;
  c = makeCanvas(S, S);
  const g = c.getContext('2d');
  const col = rgb(color);
  const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  for (let i = 0; i <= 12; i++) {
    const o = i / 12;
    const a = Math.pow(1 - o, falloff) * (falloff > 2.5 ? 1 : 0.95);
    gr.addColorStop(o, `rgba(${col[0]},${col[1]},${col[2]},${a.toFixed(4)})`);
  }
  g.fillStyle = gr;
  g.fillRect(0, 0, S, S);
  glowCache.set(key, c);
  return c;
}
// additive glow (bloom)
export function glow(g, x, y, r, color, a = 1, falloff = 2, sy = 1) {
  if (a <= 0.003 || r <= 0) return;
  const op = g.globalCompositeOperation, ga = g.globalAlpha;
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha = ga * Math.min(1, a);
  g.drawImage(glowSprite(color, falloff), x - r, y - r * sy, r * 2, r * 2 * sy);
  g.globalCompositeOperation = op;
  g.globalAlpha = ga;
}
// normal-blend soft blob (shadows, haze)
export function blob(g, x, y, rx, ry, color, a = 1, falloff = 1.6) {
  if (a <= 0.003) return;
  const ga = g.globalAlpha;
  g.globalAlpha = ga * a;
  g.drawImage(glowSprite(color, falloff), x - rx, y - ry, rx * 2, ry * 2);
  g.globalAlpha = ga;
}
export function vignette(g, w, h, a = 0.55, color = '#000000', inner = 0.45) {
  const gr = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * inner * 0.6, w / 2, h / 2, Math.hypot(w, h) * 0.62);
  gr.addColorStop(0, rgba(color, 0));
  gr.addColorStop(0.55, rgba(color, a * 0.35));
  gr.addColorStop(1, rgba(color, a));
  g.fillStyle = gr;
  g.fillRect(0, 0, w, h);
}

// ---------------------------------------------------------------- perspective
// View: camera at origin looking +Z, eye height E. Back wall at Z=D.
export function makeView(cx, yH, f, E) {
  const V = { cx, yH, f, E };
  V.x = (X, Z) => cx + (X * f) / Z;
  V.y = (Y, Z) => yH - ((Y - E) * f) / Z;
  V.p = (X, Y, Z) => [cx + (X * f) / Z, yH - ((Y - E) * f) / Z];
  V.s = (Z) => f / Z;
  return V;
}

// Draw a pattern in perspective on the floor (Y=y0) from depth zNear..zFar, clipped to current clip.
// tex: canvas, mpp: meters per texel. offX/offZ shift texture in meters.
export function floorTex(g, V, tex, mpp, o = {}) {
  const pat = g.createPattern(tex, 'repeat');
  const Y = o.Y || 0;
  const yTop = V.y(Y, o.zFar);
  const yBot = o.yBot;
  const step = o.step || 1;
  const hgt = V.E - Y; // camera above plane
  for (let y = yTop; y < yBot; y += step) {
    const yc = y + step / 2;
    const Z = (hgt * V.f) / (yc - V.yH);
    const sc = (V.f / Z) * mpp;
    // texel row = Z/mpp must land on yc: yc = sc*(Z/mpp) + ty -> ty = yc - f
    pat.setTransform(new DOMMatrix([sc, 0, 0, sc, V.cx + ((o.offX || 0) * V.f) / Z, yc - V.f - ((o.offZ || 0) * V.f) / Z]));
    g.fillStyle = pat;
    g.fillRect(o.x0 ?? -1e4, y, (o.x1 ?? 1e4) - (o.x0 ?? -1e4), step + 0.6);
  }
}
// ceiling (plane Y=Hc) from y=yTop (screen) to yBottom at zFar
export function ceilTex(g, V, tex, mpp, o = {}) {
  const pat = g.createPattern(tex, 'repeat');
  const Y = o.Y;
  const yBot = V.y(Y, o.zFar);
  const step = o.step || 1;
  const hgt = Y - V.E;
  for (let y = o.yTop; y < yBot; y += step) {
    const yc = y + step / 2;
    const Z = (hgt * V.f) / (V.yH - yc);
    const sc = (V.f / Z) * mpp;
    pat.setTransform(new DOMMatrix([sc, 0, 0, sc, V.cx, yc - V.f]));
    g.fillStyle = pat;
    g.fillRect(-1e4, y, 2e4, step + 0.6);
  }
}
// side wall (plane X=X0) between screen x range; texture u along depth, v up (Y).
export function wallTex(g, V, tex, mpp, o = {}) {
  const pat = g.createPattern(tex, 'repeat');
  const X0 = o.X;
  const xb = V.x(X0, o.zFar); // where the wall meets the back
  const step = o.step || 1;
  const left = X0 < 0;
  const xEnd = o.xEnd;
  const a = left ? xEnd : xb, b = left ? xb : xEnd;
  for (let x = a; x < b; x += step) {
    const xc = x + step / 2;
    const Z = (X0 * V.f) / (xc - V.cx);
    if (Z <= 0.05) continue;
    const sc = (V.f / Z) * mpp;
    // texel v = Y/mpp -> y = yH - (Y-E) f/Z = yH + E f/Z - sc*v  (flip)
    pat.setTransform(new DOMMatrix([sc, 0, 0, -sc, xc - V.f + ((o.offZ || 0) * V.f) / Z, V.yH + (V.E * V.f) / Z]));
    g.fillStyle = pat;
    g.fillRect(x, -1e4, step + 0.6, 2e4);
  }
}

// perspective box (furniture). faces: {front, side, top, bottom} fill styles or fns(g, pts)
export function box(g, V, X0, X1, Y0, Y1, Z0, Z1, f) {
  const P = V.p;
  const fr = [P(X0, Y1, Z0), P(X1, Y1, Z0), P(X1, Y0, Z0), P(X0, Y0, Z0)];
  const fill = (style, pts) => {
    if (!style) return;
    if (typeof style === 'function') { style(g, pts); return; }
    poly(g, pts); g.fillStyle = style; g.fill();
  };
  // top visible if below eye
  if (Y1 < V.E) fill(f.top, [P(X0, Y1, Z1), P(X1, Y1, Z1), P(X1, Y1, Z0), P(X0, Y1, Z0)]);
  else if (Y0 > V.E) fill(f.bottom, [P(X0, Y0, Z1), P(X1, Y0, Z1), P(X1, Y0, Z0), P(X0, Y0, Z0)]);
  // side visible: right side if X1 < 0, left side if X0 > 0
  if (X1 < 0) fill(f.side, [P(X1, Y1, Z0), P(X1, Y1, Z1), P(X1, Y0, Z1), P(X1, Y0, Z0)]);
  else if (X0 > 0) fill(f.side, [P(X0, Y1, Z0), P(X0, Y1, Z1), P(X0, Y0, Z1), P(X0, Y0, Z0)]);
  fill(f.front, fr);
  return fr;
}

// ---------------------------------------------------------------- sky & outdoors
export const SKIES = {
  day: ['#5d9be0', '#8fc0ee', '#cfe6f7'],
  morning: ['#6fa5dc', '#a9cde9', '#f3e2c8'],
  golden: ['#4f7fc2', '#e7b787', '#ffd59a'],
  sunset: ['#2d3a78', '#c8607a', '#ffad5c'],
  dusk: ['#141c44', '#3c3f7a', '#d47b6a'],
  night: ['#03060f', '#0b1530', '#1d2a4f'],
  overcast: ['#7f8a96', '#a6afb8', '#c9cdd1'],
  storm: ['#2a3038', '#4a525c', '#6a7078'],
  snow: ['#9aa6b4', '#c3cbd4', '#e3e7eb'],
};
export function skyGrad(g, x, y, w, h, tod) {
  const s = SKIES[tod] || SKIES.day;
  g.fillStyle = lg(g, 0, y, 0, y + h, [[0, s[0]], [0.6, s[1]], [1, s[2]]]);
  g.fillRect(x, y, w, h);
}
export function stars(g, x, y, w, h, rng, n, a = 1) {
  for (let i = 0; i < n; i++) {
    const sx = x + rng() * w, sy = y + Math.pow(rng(), 1.4) * h;
    const r = rng() < 0.08 ? rng.range(1.2, 2) : rng.range(0.4, 1.1);
    g.fillStyle = `rgba(255,${240 + rng.int(0, 15)},${220 + rng.int(0, 35)},${a * rng.range(0.4, 1)})`;
    g.beginPath(); g.arc(sx, sy, r * Math.max(0.6, w / 1200), 0, TAU); g.fill();
  }
}
export function moon(g, x, y, r, a = 1) {
  glow(g, x, y, r * 6, '#a8c0ff', 0.25 * a);
  g.fillStyle = lg(g, x - r, y - r, x + r, y + r, [[0, '#fffdf2'], [1, '#d9dccc']]);
  g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  g.fillStyle = 'rgba(150,150,140,0.25)';
  for (const [dx, dy, rr] of [[-0.3, -0.2, 0.22], [0.25, 0.1, 0.16], [-0.05, 0.35, 0.12], [0.3, -0.35, 0.1]]) {
    g.beginPath(); g.arc(x + dx * r, y + dy * r, rr * r, 0, TAU); g.fill();
  }
}
export function cloud(g, x, y, w, rng, col = '#ffffff', a = 0.9) {
  const n = 7 + Math.floor(rng() * 5);
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const px = x + (t - 0.5) * w * 0.85 + rng.range(-w, w) * 0.05;
    const r = w * (0.12 + 0.16 * Math.sin(t * Math.PI)) * rng.range(0.8, 1.2);
    blob(g, px, y - r * 0.3 * Math.sin(t * Math.PI), r * 1.25, r, col, a * 0.9, 1.1);
  }
}

// city skyline silhouette with optional lit windows. Returns list of building rects.
export function skyline(g, x0, x1, baseY, scale, rng, o = {}) {
  const bld = [];
  let x = x0 - rng() * scale;
  const night = o.night;
  while (x < x1) {
    const bw = scale * rng.range(0.5, 1.6);
    const bh = scale * (o.minH ?? 0.8) + Math.pow(rng(), 1.6) * scale * (o.varH ?? 4);
    bld.push({ x, w: bw, h: bh });
    x += bw * rng.range(0.85, 1.05);
  }
  for (const b of bld) {
    const top = baseY - b.h;
    g.fillStyle = o.color || '#1a2130';
    g.fillRect(b.x, top, b.w, b.h + 2);
    if (rng() < 0.25) { // spire / roof detail
      g.fillRect(b.x + b.w * 0.45, top - scale * 0.5, b.w * 0.1, scale * 0.5);
      if (night) glow(g, b.x + b.w * 0.5, top - scale * 0.5, scale * 0.25, '#ff4040', 0.9);
    }
    if (o.edge) {
      g.fillStyle = o.edge;
      g.fillRect(b.x, top, b.w * 0.08, b.h);
    }
    if (o.windows !== false) {
      const ws = scale * 0.11, gap = scale * 0.07;
      const cols = Math.max(1, Math.floor((b.w - gap) / (ws + gap)));
      const rows = Math.floor((b.h - gap) / (ws * 1.4 + gap));
      const lit = night ? rng.range(0.2, 0.55) : 0;
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        const wx = b.x + gap + i * (ws + gap), wy = top + gap + j * (ws * 1.4 + gap);
        if (night && rng() < lit) {
          g.fillStyle = rng.pick(o.litColors || ['#ffd98a', '#ffe7b0', '#fff1d0', '#bfe0ff', '#ffc070']);
          g.globalAlpha = rng.range(0.6, 1);
        } else {
          g.fillStyle = o.winColor || 'rgba(180,200,220,0.18)';
          g.globalAlpha = rng.range(0.3, 0.9);
        }
        g.fillRect(wx, wy, ws, ws * 1.3);
      }
      g.globalAlpha = 1;
    }
  }
  return bld;
}

// ---------------------------------------------------------------- figures
// Generic silhouette person (head + shoulders + torso). x,y = feet/base; s = standing height px.
// o: {color, rim, hair:0..4, sit (only to waist), lean, arm}
export function person(g, x, y, s, o = {}) {
  const col = o.color || '#0d0b10';
  const top = y - s;
  const hr = s * 0.065;
  const hx = x + (o.lean || 0) * s * 0.05;
  const hy = top + hr * 1.1 + (o.bob || 0);
  const sw = s * (o.wide || 0.13);
  g.fillStyle = col;
  // torso & legs
  g.beginPath();
  g.moveTo(hx - hr * 0.45, hy + hr * 0.9);
  g.quadraticCurveTo(x - sw * 1.05, hy + hr * 1.2, x - sw, hy + s * 0.12);
  g.lineTo(x - sw * 0.82, y - s * 0.47);
  if (o.dress) { g.lineTo(x - sw * 1.1, y - s * 0.12); g.lineTo(x - sw * 0.35, y - s * 0.12); }
  g.lineTo(x - sw * 0.55, y);
  g.lineTo(x - sw * 0.1, y);
  g.lineTo(x, y - s * 0.42);
  g.lineTo(x + sw * 0.1, y);
  g.lineTo(x + sw * 0.55, y);
  if (o.dress) { g.lineTo(x + sw * 0.35, y - s * 0.12); g.lineTo(x + sw * 1.1, y - s * 0.12); }
  g.lineTo(x + sw * 0.82, y - s * 0.47);
  g.lineTo(x + sw, hy + s * 0.12);
  g.quadraticCurveTo(x + sw * 1.05, hy + hr * 1.2, hx + hr * 0.45, hy + hr * 0.9);
  g.closePath();
  g.fill();
  // arm raised?
  if (o.arm) {
    g.lineWidth = s * 0.045; g.lineCap = 'round'; g.strokeStyle = col;
    g.beginPath(); g.moveTo(x + sw * 0.85, hy + s * 0.1);
    g.quadraticCurveTo(x + sw * 1.6, hy + s * 0.05 - o.arm * s * 0.1, x + sw * 1.3 * (1 + o.arm * 0.2), hy - o.arm * s * 0.18);
    g.stroke();
  }
  // head
  g.beginPath(); g.ellipse(hx, hy, hr * 0.85, hr, 0, 0, TAU); g.fill();
  const hair = o.hair || 0;
  if (hair === 1) { g.beginPath(); g.ellipse(hx, hy - hr * 0.2, hr * 1.05, hr * 0.95, 0, Math.PI, TAU); g.fill(); g.fillRect(hx - hr * 1.05, hy - hr * 0.2, hr * 0.5, hr * 1.6); g.fillRect(hx + hr * 0.55, hy - hr * 0.2, hr * 0.5, hr * 1.6); }
  if (hair === 2) { g.beginPath(); g.arc(hx + hr * 0.2, hy - hr * 1.0, hr * 0.5, 0, TAU); g.fill(); }
  if (hair === 3) { g.beginPath(); g.ellipse(hx, hy - hr * 0.75, hr * 1.5, hr * 0.18, 0, 0, TAU); g.fill(); g.fillRect(hx - hr * 0.8, hy - hr * 1.5, hr * 1.6, hr * 0.8); }
  if (hair === 4) { g.beginPath(); g.ellipse(hx, hy - hr * 0.1, hr * 1.3, hr * 1.25, 0, 0, TAU); g.fill(); }
  if (o.rim) {
    g.strokeStyle = o.rim; g.lineWidth = Math.max(1, s * 0.008);
    g.beginPath(); g.ellipse(hx, hy, hr * 0.85, hr, 0, -Math.PI * 0.75, -Math.PI * 0.05); g.stroke();
    g.beginPath(); g.moveTo(hx + hr * 0.5, hy + hr * 0.9); g.quadraticCurveTo(x + sw * 1.05, hy + hr * 1.2, x + sw, hy + s * 0.12); g.stroke();
  }
}

// leafy plant (pot + foliage). x,y = pot base centre, s = total height px
export function plant(g, x, y, s, rng, o = {}) {
  const potH = s * (o.potH || 0.22), potW = s * (o.potW || 0.2);
  const leaf = o.leaf || '#2f6b3a', leaf2 = o.leaf2 || '#5d9c4a';
  const kind = o.kind || 'monstera';
  // stems & leaves
  const n = o.n || (kind === 'palm' ? 9 : kind === 'fern' ? 16 : 11);
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (i / (n - 1) - 0.5) * (kind === 'tall' ? 1.4 : 2.6) + rng.range(-0.15, 0.15);
    const L = s * (kind === 'tall' ? rng.range(0.55, 0.78) : rng.range(0.45, 0.75));
    const bx = x + rng.range(-potW * 0.2, potW * 0.2), by = y - potH * 0.95;
    const ex = bx + Math.cos(a) * L, ey = by + Math.sin(a) * L * (kind === 'fern' ? 0.8 : 1);
    g.strokeStyle = shade(leaf, -0.25); g.lineWidth = Math.max(1, s * 0.008);
    g.beginPath(); g.moveTo(bx, by); g.quadraticCurveTo(bx + (ex - bx) * 0.2, ey + (by - ey) * 0.3, ex, ey); g.stroke();
    const ls = s * (kind === 'palm' ? 0.28 : kind === 'fern' ? 0.2 : 0.17) * rng.range(0.75, 1.15);
    const col = mix(leaf, leaf2, rng());
    if (kind === 'palm' || kind === 'fern') {
      const segs = kind === 'palm' ? 16 : 14;
      const sag = s * (kind === 'palm' ? 0.12 : 0.05);
      const midx = bx + (ex - bx) * 0.5, midy = by + (ey - by) * 0.5 - sag;
      const P2 = (t) => [ (1 - t) * (1 - t) * bx + 2 * (1 - t) * t * midx + t * t * ex, (1 - t) * (1 - t) * by + 2 * (1 - t) * t * midy + t * t * ey ];
      for (let k = 2; k < segs; k++) {
        const t = k / segs;
        const [px, py] = P2(t), [qx, qy] = P2(Math.min(1, t + 0.05));
        const da = Math.atan2(qy - py, qx - px);
        const ll = ls * (kind === 'palm' ? 1.25 : 1) * Math.sin(Math.min(1, t * 1.15) * Math.PI) * (0.85 + rng() * 0.3);
        for (const sd of [-1, 1]) {
          const la = da + sd * (kind === 'palm' ? 1.05 : 0.95) + (kind === 'palm' ? 0.35 : 0.2);
          const tx = px + Math.cos(la) * ll, ty = py + Math.sin(la) * ll * 0.8 + ll * (kind === 'palm' ? 0.35 : 0.15);
          const nx = -Math.sin(la) * ll * 0.09, ny = Math.cos(la) * ll * 0.09;
          g.fillStyle = mix(shade(col, -0.25), shade(col, 0.2), (sd > 0 ? 0.6 : 0.3) + rng() * 0.3);
          g.beginPath(); g.moveTo(px, py);
          g.quadraticCurveTo((px + tx) / 2 + nx, (py + ty) / 2 + ny, tx, ty);
          g.quadraticCurveTo((px + tx) / 2 - nx, (py + ty) / 2 - ny, px, py);
          g.fill();
        }
      }
      g.strokeStyle = shade(col, -0.3); g.lineWidth = Math.max(1, s * 0.01);
      g.beginPath(); g.moveTo(bx, by); g.quadraticCurveTo(midx, midy, ex, ey); g.stroke();
    } else {
      g.save(); g.translate(ex, ey); g.rotate(a + Math.PI / 2 + rng.range(-0.5, 0.5));
      const gr = lg(g, -ls * 0.6, 0, ls * 0.6, 0, [[0, shade(col, -0.25)], [0.5, col], [1, shade(col, 0.15)]]);
      g.fillStyle = gr;
      g.beginPath(); g.moveTo(0, ls * 0.1);
      g.bezierCurveTo(-ls * 0.75, -ls * 0.1, -ls * 0.5, -ls * 0.95, 0, -ls * 1.05);
      g.bezierCurveTo(ls * 0.5, -ls * 0.95, ls * 0.75, -ls * 0.1, 0, ls * 0.1);
      g.fill();
      if (kind === 'monstera') { // fenestrations
        g.strokeStyle = shade(col, -0.35); g.lineWidth = Math.max(0.8, ls * 0.035);
        for (let k = 1; k <= 3; k++) for (const sd of [-1, 1]) {
          g.beginPath(); g.moveTo(sd * ls * 0.08, -ls * 0.22 * k); g.lineTo(sd * ls * 0.48, -ls * 0.22 * k + ls * 0.12); g.stroke();
        }
      }
      g.strokeStyle = shade(col, 0.25); g.lineWidth = Math.max(0.8, ls * 0.025);
      g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -ls * 0.95); g.stroke();
      g.restore();
    }
  }
  // pot
  if (potH > 0) {
    const pc = o.pot || '#c96f4a';
    const gr = lg(g, x - potW / 2, 0, x + potW / 2, 0, [[0, shade(pc, -0.35)], [0.35, shade(pc, 0.12)], [0.7, pc], [1, shade(pc, -0.45)]]);
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(x - potW / 2, y - potH); g.lineTo(x + potW / 2, y - potH);
    g.lineTo(x + potW * 0.38, y); g.lineTo(x - potW * 0.38, y); g.closePath(); g.fill();
    g.fillStyle = shade(pc, 0.1);
    g.fillRect(x - potW * 0.54, y - potH, potW * 1.08, potH * 0.14);
  }
}

// small candle with animated flame (drawn per frame)
export function flame(g, x, y, s, t, seed = 0, col = '#ffb347') {
  const f = flicker(t, seed);
  const sway = (noise1(t * 3.1, seed + 1) - 0.5) * s * 0.25;
  const hgt = s * (0.85 + f * 0.35);
  glow(g, x, y - hgt * 0.4, s * 5.5 * (0.85 + f * 0.25), col, 0.35 + f * 0.15);
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.fillStyle = rg(g, x, y - hgt * 0.3, 0, hgt * 0.7, [[0, 'rgba(255,250,220,1)'], [0.35, 'rgba(255,200,90,0.95)'], [1, 'rgba(255,90,20,0)']]);
  g.beginPath();
  g.moveTo(x - s * 0.22, y);
  g.quadraticCurveTo(x - s * 0.3, y - hgt * 0.45, x + sway, y - hgt);
  g.quadraticCurveTo(x + s * 0.3, y - hgt * 0.45, x + s * 0.22, y);
  g.quadraticCurveTo(x, y + s * 0.12, x - s * 0.22, y);
  g.fill();
  g.restore();
  g.fillStyle = 'rgba(70,110,255,0.55)';
  g.beginPath(); g.ellipse(x, y - s * 0.05, s * 0.1, s * 0.12, 0, 0, TAU); g.fill();
}

export function candle(g, x, y, s, col = '#f4ead2') {
  const w = s * 0.32;
  g.fillStyle = lg(g, x - w, 0, x + w, 0, [[0, shade(col, -0.3)], [0.4, shade(col, 0.15)], [1, shade(col, -0.4)]]);
  g.fillRect(x - w, y - s, w * 2, s);
  g.fillStyle = shade(col, 0.2);
  g.beginPath(); g.ellipse(x, y - s, w, w * 0.3, 0, 0, TAU); g.fill();
  g.strokeStyle = '#2a2018'; g.lineWidth = Math.max(0.6, s * 0.04);
  g.beginPath(); g.moveTo(x, y - s); g.lineTo(x, y - s - s * 0.12); g.stroke();
}

// drinking glass with liquid; drawn static. kind: 'wine','beer','cocktail','tumbler','coffee','champagne'
export function drink(g, x, y, s, kind = 'tumbler', liq = '#c98a2b', light = '#ffffff') {
  g.save();
  const glass = 'rgba(220,235,255,0.22)';
  const edge = 'rgba(255,255,255,0.55)';
  blob(g, x, y, s * 0.42, s * 0.08, '#000000', 0.45);
  if (kind === 'coffee') {
    const w = s * 0.34, h = s * 0.32;
    g.fillStyle = lg(g, x - s * 0.5, 0, x + s * 0.5, 0, [[0, '#d8d4cc'], [0.4, '#ffffff'], [1, '#b8b2a8']]);
    g.beginPath(); g.ellipse(x, y, s * 0.5, s * 0.12, 0, 0, TAU); g.fill(); // saucer
    g.beginPath(); g.moveTo(x - w, y - h); g.lineTo(x + w, y - h); g.quadraticCurveTo(x + w * 0.95, y - s * 0.02, x, y - s * 0.02); g.quadraticCurveTo(x - w * 0.95, y - s * 0.02, x - w, y - h); g.fill();
    g.strokeStyle = '#d8d4cc'; g.lineWidth = s * 0.05;
    g.beginPath(); g.ellipse(x + w * 1.1, y - h * 0.55, s * 0.1, s * 0.09, 0, -1.6, 1.6); g.stroke();
    g.fillStyle = '#3a2014';
    g.beginPath(); g.ellipse(x, y - h, w * 0.92, s * 0.07, 0, 0, TAU); g.fill();
    g.fillStyle = 'rgba(210,160,110,0.9)';
    g.beginPath(); g.ellipse(x, y - h, w * 0.55, s * 0.04, 0, 0, TAU); g.fill();
    g.restore();
    return;
  }
  let w = s * 0.2, h = s * 0.55, stem = 0, bowl = 'straight';
  if (kind === 'beer') { w = s * 0.24; h = s * 0.8; }
  if (kind === 'wine') { w = s * 0.2; h = s * 0.35; stem = s * 0.45; bowl = 'round'; }
  if (kind === 'champagne') { w = s * 0.11; h = s * 0.5; stem = s * 0.35; }
  if (kind === 'cocktail') { w = s * 0.3; h = s * 0.25; stem = s * 0.45; bowl = 'v'; }
  const by = y - stem;
  if (stem) {
    g.strokeStyle = edge; g.lineWidth = Math.max(1, s * 0.025);
    g.beginPath(); g.moveTo(x, y); g.lineTo(x, by); g.stroke();
    g.fillStyle = glass; g.beginPath(); g.ellipse(x, y, w * 0.9, s * 0.04, 0, 0, TAU); g.fill();
  }
  const path = () => {
    g.beginPath();
    if (bowl === 'v') { g.moveTo(x - w, by - h); g.lineTo(x + w, by - h); g.lineTo(x, by); }
    else if (bowl === 'round') { g.moveTo(x - w * 0.85, by - h); g.lineTo(x + w * 0.85, by - h); g.bezierCurveTo(x + w * 1.2, by - h * 0.3, x + w * 0.6, by, x, by); g.bezierCurveTo(x - w * 0.6, by, x - w * 1.2, by - h * 0.3, x - w * 0.85, by - h); }
    else { g.moveTo(x - w, by - h); g.lineTo(x + w, by - h); g.lineTo(x + w * 0.85, by); g.lineTo(x - w * 0.85, by); }
    g.closePath();
  };
  path(); g.fillStyle = glass; g.fill();
  g.save(); path(); g.clip();
  const lv = kind === 'beer' ? 0.85 : kind === 'wine' ? 0.5 : kind === 'cocktail' ? 0.8 : 0.45;
  g.fillStyle = lg(g, x - w, 0, x + w, 0, [[0, shade(liq, -0.35)], [0.5, liq], [1, shade(liq, -0.2)]]);
  g.fillRect(x - w * 1.5, by - h * lv, w * 3, h * lv + 2);
  if (kind === 'beer') { g.fillStyle = '#f7f0dc'; g.fillRect(x - w * 1.5, by - h, w * 3, h * 0.16); }
  if (kind === 'tumbler') { g.fillStyle = 'rgba(230,245,255,0.45)'; g.fillRect(x - w * 0.6, by - h * 0.5, w * 0.5, w * 0.5); g.fillRect(x + w * 0.1, by - h * 0.42, w * 0.45, w * 0.45); }
  g.restore();
  path(); g.strokeStyle = edge; g.lineWidth = Math.max(0.8, s * 0.018); g.stroke();
  g.fillStyle = rgba(light, 0.6);
  g.fillRect(x - w * 0.62, by - h * 0.9, Math.max(1, w * 0.12), h * 0.7);
  if (kind === 'cocktail') { g.fillStyle = '#c21d3a'; g.beginPath(); g.arc(x + w * 0.4, by - h * 1.05, s * 0.045, 0, TAU); g.fill(); }
  g.restore();
}

// ---------------------------------------------------------------- particles (animated)
export function makeParticles(rng, n, init) {
  const arr = [];
  for (let i = 0; i < n; i++) arr.push(init(rng, i));
  return arr;
}

// ---------------------------------------------------------------- props shared by scenes
// framed painting with a procedural landscape / abstract. kind: 'landscape','sea','abstract','portrait','city'
export function painting(g, x, y, w, h, rng, o = {}) {
  const fr = Math.min(w, h) * (o.frame ?? 0.07);
  const fc = o.frameColor || '#b8893a';
  blob(g, x + w / 2 + fr * 0.3, y + h / 2 + fr * 0.9, w * 0.62, h * 0.62, '#000000', 0.35, 1.3);
  g.fillStyle = lg(g, x, y, x + w, y + h, [[0, shade(fc, 0.35)], [0.5, fc], [1, shade(fc, -0.4)]]);
  g.fillRect(x, y, w, h);
  g.strokeStyle = rgba(shade(fc, 0.5), 0.7); g.lineWidth = Math.max(0.6, fr * 0.15);
  g.strokeRect(x + fr * 0.2, y + fr * 0.2, w - fr * 0.4, h - fr * 0.4);
  let ix = x + fr, iy = y + fr, iw = w - fr * 2, ih = h - fr * 2;
  if (o.mat) { g.fillStyle = o.mat; g.fillRect(ix, iy, iw, ih); const mm = Math.min(iw, ih) * 0.12; ix += mm; iy += mm; iw -= mm * 2; ih -= mm * 2; }
  g.save(); g.beginPath(); g.rect(ix, iy, iw, ih); g.clip();
  const kind = o.kind || 'landscape';
  const pal = o.pal || ['#e9d6b0', '#8fb3c9', '#4f7a5a', '#2f4a3a', '#c9804a'];
  if (kind === 'abstract') {
    g.fillStyle = pal[0]; g.fillRect(ix, iy, iw, ih);
    for (let i = 0; i < 9; i++) {
      g.fillStyle = rgba(rng.pick(pal), rng.range(0.6, 0.95));
      const cxp = ix + rng() * iw, cyp = iy + rng() * ih, r = Math.min(iw, ih) * rng.range(0.12, 0.45);
      if (rng() < 0.5) { g.beginPath(); g.arc(cxp, cyp, r, 0, TAU); g.fill(); }
      else g.fillRect(cxp - r, cyp - r * 0.3, r * 2, r * 0.6);
    }
  } else if (kind === 'portrait') {
    g.fillStyle = lg(g, 0, iy, 0, iy + ih, [[0, '#3a2a1e'], [1, '#1a120c']]); g.fillRect(ix, iy, iw, ih);
    const px = ix + iw / 2, py = iy + ih * 0.42, r = iw * 0.2;
    g.fillStyle = rgba(pal[4], 1); g.beginPath(); g.ellipse(px, py, r * 0.8, r, 0, 0, TAU); g.fill();
    g.fillStyle = pal[3]; g.beginPath(); g.ellipse(px, iy + ih * 1.02, iw * 0.42, ih * 0.38, 0, 0, TAU); g.fill();
    g.fillStyle = 'rgba(30,20,10,0.8)'; g.beginPath(); g.ellipse(px, py - r * 0.55, r * 0.9, r * 0.6, 0, Math.PI, TAU); g.fill();
  } else {
    const hz = iy + ih * rng.range(0.45, 0.6);
    g.fillStyle = lg(g, 0, iy, 0, hz, [[0, pal[1]], [1, pal[0]]]); g.fillRect(ix, iy, iw, hz - iy + 1);
    if (rng() < 0.6) { g.fillStyle = rgba('#fff4d8', 0.9); g.beginPath(); g.arc(ix + iw * rng.range(0.2, 0.8), iy + ih * 0.25, iw * 0.06, 0, TAU); g.fill(); }
    for (let l = 0; l < 3; l++) {
      g.fillStyle = mix(pal[2], pal[3], l / 2);
      g.beginPath(); g.moveTo(ix, hz + l * ih * 0.08);
      for (let i = 0; i <= 10; i++) g.lineTo(ix + (iw * i) / 10, hz + l * ih * 0.08 - Math.sin(i * 0.9 + l * 2 + rng() * 0.5) * ih * 0.06 - rng() * ih * 0.03);
      g.lineTo(ix + iw, iy + ih); g.lineTo(ix, iy + ih); g.closePath(); g.fill();
    }
    if (kind === 'sea') { g.fillStyle = lg(g, 0, hz, 0, iy + ih, [[0, pal[1]], [1, shade(pal[1], -0.4)]]); g.fillRect(ix, hz + ih * 0.12, iw, ih); }
    for (let i = 0; i < 5; i++) { // trees
      const tx = ix + rng() * iw, ty = hz + ih * rng.range(0.1, 0.3), th = ih * rng.range(0.1, 0.25);
      g.fillStyle = shade(pal[3], -0.2); g.beginPath(); g.moveTo(tx, ty - th); g.lineTo(tx + th * 0.25, ty); g.lineTo(tx - th * 0.25, ty); g.fill();
    }
  }
  // varnish sheen
  g.fillStyle = lg(g, ix, iy, ix + iw, iy + ih, [[0, 'rgba(255,255,255,0.12)'], [0.4, 'rgba(255,255,255,0)'], [1, 'rgba(0,0,0,0.15)']]);
  g.fillRect(ix, iy, iw, ih);
  g.restore();
}

// a row of books on a shelf: x..x+w, bottom y, max height h
export function books(g, x, y, w, h, rng, o = {}) {
  const cols = o.colors || ['#7a2e2a', '#2e4a6b', '#c9a24a', '#3d6b4f', '#e8dcc0', '#5a3a5e', '#b85c38', '#20303f', '#8a8f6a', '#d6c6a0'];
  let cx = x;
  while (cx < x + w) {
    const r = rng();
    if (r < 0.06 && cx + h * 0.9 < x + w) { // lying stack
      let sy = y;
      const sw = h * rng.range(0.6, 0.85);
      for (let i = 0; i < rng.int(2, 4); i++) {
        const bh = h * rng.range(0.07, 0.12);
        const c = rng.pick(cols);
        g.fillStyle = lg(g, 0, sy - bh, 0, sy, [[0, shade(c, 0.2)], [1, shade(c, -0.3)]]);
        g.fillRect(cx, sy - bh, sw * rng.range(0.85, 1), bh);
        sy -= bh;
      }
      cx += sw + h * 0.04;
      continue;
    }
    if (r < 0.1) { cx += h * rng.range(0.15, 0.4); continue; } // gap
    const bw = h * rng.range(0.08, 0.17), bh = h * rng.range(0.66, 0.98);
    if (cx + bw > x + w) break;
    const c = shade(rng.pick(cols), rng.range(-0.15, 0.1));
    g.fillStyle = lg(g, cx, 0, cx + bw, 0, [[0, shade(c, -0.35)], [0.3, shade(c, 0.12)], [0.7, c], [1, shade(c, -0.45)]]);
    g.fillRect(cx, y - bh, bw, bh);
    // spine bands
    if (rng() < 0.7) {
      g.fillStyle = rgba(rng.pick(['#e6c66a', '#f0e6cc', '#1a1a1a']), 0.7);
      const b1 = rng.range(0.1, 0.2);
      g.fillRect(cx + bw * 0.1, y - bh * (1 - b1), bw * 0.8, Math.max(0.6, bh * 0.025));
      g.fillRect(cx + bw * 0.1, y - bh * 0.18, bw * 0.8, Math.max(0.6, bh * 0.025));
      if (rng() < 0.5) g.fillRect(cx + bw * 0.25, y - bh * 0.6, bw * 0.5, bh * 0.18);
    }
    cx += bw + (rng() < 0.2 ? h * 0.01 : 0);
  }
  // shelf shadow at top of books
  g.fillStyle = lg(g, 0, y - h, 0, y - h * 0.6, [[0, 'rgba(0,0,0,0.45)'], [1, 'rgba(0,0,0,0)']]);
  g.fillRect(x, y - h, w, h * 0.4);
}

// front-facing upholstered armchair / sofa at pixel scale s (px per metre). x = centre, y = floor
export function armchair(g, x, y, s, col, o = {}) {
  const w = (o.width || 0.9) * s, sh = (o.seatH || 0.45) * s, bh = (o.backH || 0.95) * s;
  const aw = w * 0.16, ah = (o.armH || 0.65) * s;
  const fab = o.tex ? g.createPattern(o.tex, 'repeat') : null;
  const fill = (path, grad) => { path(); if (fab) { g.fillStyle = fab; g.fill(); g.fillStyle = grad; g.fill(); } else { g.fillStyle = grad; g.fill(); } };
  blob(g, x, y, w * 0.65, s * 0.08, '#000000', 0.6, 1.2);
  // legs
  g.fillStyle = o.leg || '#3a2614';
  for (const sx of [-1, 1]) { g.beginPath(); g.moveTo(x + sx * w * 0.42, y - s * 0.12); g.lineTo(x + sx * w * 0.45, y); g.lineTo(x + sx * w * 0.41, y); g.lineTo(x + sx * w * 0.38, y - s * 0.12); g.fill(); }
  const tufted = o.tufted;
  // back
  fill(() => { roundRect(g, x - w / 2 + aw * 0.4, y - bh - s * 0.12, w - aw * 0.8, bh, w * (o.round ? 0.3 : 0.08)); },
    lg(g, 0, y - bh, 0, y - sh, [[0, rgba(shade(col, 0.18), fab ? 0.45 : 1)], [1, rgba(shade(col, -0.35), fab ? 0.6 : 1)]]));
  if (tufted) {
    for (let j = 0; j < 3; j++) for (let i = 0; i < 4; i++) {
      const bx = x - w * 0.27 + i * w * 0.18 + (j & 1) * w * 0.09, by = y - bh + j * bh * 0.16 + bh * 0.02;
      if (bx > x + w * 0.3) continue;
      blob(g, bx, by, s * 0.035, s * 0.035, '#000000', 0.5, 1.5);
      g.fillStyle = shade(col, 0.3); g.beginPath(); g.arc(bx, by, s * 0.008, 0, TAU); g.fill();
    }
  }
  // seat cushion
  fill(() => roundRect(g, x - w / 2 + aw * 0.6, y - sh - s * 0.1, w - aw * 1.2, s * 0.2, s * 0.05),
    lg(g, 0, y - sh - s * 0.1, 0, y - sh + s * 0.1, [[0, rgba(shade(col, 0.28), fab ? 0.4 : 1)], [1, rgba(shade(col, -0.25), fab ? 0.6 : 1)]]));
  // base
  fill(() => roundRect(g, x - w / 2 + aw * 0.3, y - sh + s * 0.08, w - aw * 0.6, sh - s * 0.18, s * 0.04),
    lg(g, 0, y - sh, 0, y - s * 0.1, [[0, rgba(shade(col, -0.2), fab ? 0.5 : 1)], [1, rgba(shade(col, -0.5), fab ? 0.7 : 1)]]));
  // arms
  for (const sd of [-1, 1]) {
    const ax = x + sd * (w / 2 - aw / 2);
    fill(() => roundRect(g, ax - aw / 2, y - ah - s * 0.08, aw, ah, aw * 0.45),
      lg(g, ax - aw / 2, 0, ax + aw / 2, 0, [[0, rgba(shade(col, sd < 0 ? -0.1 : -0.35), fab ? 0.5 : 1)], [0.5, rgba(shade(col, 0.15), fab ? 0.35 : 1)], [1, rgba(shade(col, sd < 0 ? -0.35 : -0.1), fab ? 0.5 : 1)]]));
    g.fillStyle = rgba(shade(col, 0.4), 0.4);
    g.beginPath(); g.ellipse(ax, y - ah - s * 0.05, aw * 0.38, aw * 0.15, 0, 0, TAU); g.fill();
  }
}

// curtain panel with folds: rect x,y,w,h
export function curtain(g, x, y, w, h, col, rng, o = {}) {
  const n = Math.max(3, Math.round(o.folds || 7));
  const fw = w / n;
  const tex = o.tex ? g.createPattern(o.tex, 'repeat') : null;
  g.save();
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x + w, y);
  const tie = o.tie; // tie-back: curtain gathered at height tie (0..1) toward side o.side
  if (tie) {
    const ty = y + h * tie, sd = o.side || 1;
    const nx = sd > 0 ? x + w : x;
    g.quadraticCurveTo(x + w - (sd > 0 ? 0 : w * 0.55), ty - h * 0.15, sd > 0 ? nx : x + w * 0.45, ty);
    g.quadraticCurveTo(x + w - (sd > 0 ? 0 : w * 0.4), y + h * 0.85, x + w + (sd > 0 ? w * 0.08 : 0), y + h);
    g.lineTo(x - (sd < 0 ? w * 0.08 : 0), y + h);
    g.quadraticCurveTo(x + (sd < 0 ? 0 : w * 0.4), y + h * 0.85, sd < 0 ? x : x + w * 0.55, ty);
    g.quadraticCurveTo(x + (sd < 0 ? 0 : w * 0.55), ty - h * 0.15, x, y);
  } else { g.lineTo(x + w, y + h); g.lineTo(x, y + h); }
  g.closePath();
  g.clip();
  g.fillStyle = col; g.fillRect(x - w, y, w * 3, h);
  if (tex) { g.fillStyle = tex; g.globalAlpha = 0.6; g.fillRect(x - w, y, w * 3, h); g.globalAlpha = 1; }
  for (let i = 0; i < n; i++) {
    const fx = x + i * fw + rng.range(-fw, fw) * 0.1;
    g.fillStyle = lg(g, fx, 0, fx + fw, 0, [[0, 'rgba(0,0,0,0.32)'], [0.3, 'rgba(255,255,255,0.10)'], [0.55, 'rgba(255,255,255,0.18)'], [1, 'rgba(0,0,0,0.3)']]);
    g.fillRect(fx, y, fw * 1.02, h);
  }
  g.fillStyle = lg(g, 0, y, 0, y + h, [[0, 'rgba(0,0,0,0.25)'], [0.1, 'rgba(0,0,0,0)'], [0.9, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0.25)']]);
  g.fillRect(x - w, y, w * 3, h);
  g.restore();
}

// spruce/fir tree silhouette (snowy optional)
export function spruce(g, x, y, h, col, snow = 0, rng = null) {
  const w = h * 0.42;
  g.fillStyle = shade(col, -0.3);
  g.fillRect(x - h * 0.02, y - h * 0.1, h * 0.04, h * 0.1);
  const tiers = 6;
  for (let i = 0; i < tiers; i++) {
    const t0 = i / tiers;
    const ty = y - h * 0.08 - t0 * h * 0.85, tw = w * (1 - t0 * 0.85);
    const tierH = h * 0.26;
    g.fillStyle = mix(shade(col, -0.15), shade(col, 0.1), t0);
    g.beginPath(); g.moveTo(x, ty - tierH);
    g.quadraticCurveTo(x + tw * 0.4, ty - tierH * 0.4, x + tw, ty);
    g.quadraticCurveTo(x, ty - tierH * 0.15, x - tw, ty);
    g.quadraticCurveTo(x - tw * 0.4, ty - tierH * 0.4, x, ty - tierH);
    g.fill();
    if (snow) {
      g.fillStyle = rgba('#f4f8ff', snow);
      g.beginPath(); g.moveTo(x, ty - tierH);
      g.quadraticCurveTo(x + tw * 0.35, ty - tierH * 0.45, x + tw * 0.8, ty - tierH * 0.12);
      g.quadraticCurveTo(x, ty - tierH * 0.42, x - tw * 0.8, ty - tierH * 0.12);
      g.quadraticCurveTo(x - tw * 0.35, ty - tierH * 0.45, x, ty - tierH);
      g.fill();
    }
  }
}

// hanging pendant lamp: x = centre, y = bottom of shade, s = px per metre. style 'dome'|'globe'|'cone'|'industrial'
export function pendant(g, x, y, s, o = {}) {
  const style = o.style || 'dome';
  const col = o.color || '#2a4a3a';
  const top = o.top ?? -1e4;
  g.strokeStyle = o.cord || '#1a1a1a'; g.lineWidth = Math.max(1, s * 0.008);
  g.beginPath(); g.moveTo(x, top); g.lineTo(x, y - s * 0.2); g.stroke();
  const w = s * (o.w || 0.22);
  if (o.on) glow(g, x, y + s * 0.05, s * (o.glowR || 1.4), o.light || '#ffc070', o.glowA ?? 0.45);
  if (style === 'globe') {
    g.fillStyle = rg(g, x - w * 0.3, y - w * 0.9, 0, w * 1.1, [[0, o.on ? '#fffbea' : '#f4f2ee'], [0.7, o.on ? '#ffe2a8' : '#dcd8d0'], [1, o.on ? '#e8a860' : '#a8a49c']]);
    g.beginPath(); g.arc(x, y - w * 0.8, w * 0.9, 0, TAU); g.fill();
    return;
  }
  g.fillStyle = lg(g, x - w, 0, x + w, 0, [[0, shade(col, -0.4)], [0.3, shade(col, 0.25)], [0.55, col], [1, shade(col, -0.5)]]);
  g.beginPath();
  if (style === 'cone') { g.moveTo(x - w * 0.2, y - s * 0.22); g.lineTo(x + w * 0.2, y - s * 0.22); g.lineTo(x + w, y); g.lineTo(x - w, y); }
  else if (style === 'industrial') { g.moveTo(x - w * 0.15, y - s * 0.24); g.lineTo(x + w * 0.15, y - s * 0.24); g.lineTo(x + w * 0.2, y - s * 0.15); g.quadraticCurveTo(x + w, y - s * 0.12, x + w, y); g.lineTo(x - w, y); g.quadraticCurveTo(x - w, y - s * 0.12, x - w * 0.2, y - s * 0.15); }
  else { g.moveTo(x - w, y); g.bezierCurveTo(x - w, y - s * 0.22, x + w, y - s * 0.22, x + w, y); }
  g.closePath(); g.fill();
  // rim + bulb
  g.fillStyle = o.on ? rg(g, x, y, 0, w, [[0, '#fffbe8'], [0.5, '#ffd890'], [1, rgba('#ffb050', 0.6)]]) : shade(col, -0.6);
  g.beginPath(); g.ellipse(x, y, w, w * 0.16, 0, 0, TAU); g.fill();
  if (o.on) { glow(g, x, y + w * 0.05, w * 1.2, '#fff2d0', 0.7); }
  g.strokeStyle = rgba(shade(col, 0.6), 0.6); g.lineWidth = Math.max(0.6, s * 0.004);
  g.beginPath(); g.ellipse(x, y, w, w * 0.16, 0, Math.PI, TAU); g.stroke();
}

// bentwood bistro chair seen from the front at scale s (px/m); x centre, y floor
export function bistroChair(g, x, y, s, col = '#2a1a10', back = true) {
  g.strokeStyle = col; g.lineCap = 'round';
  g.lineWidth = Math.max(1, s * 0.025);
  const sw = s * 0.21, sh = s * 0.46;
  for (const d of [-1, 1]) {
    g.beginPath(); g.moveTo(x + d * sw * 0.8, y - sh); g.lineTo(x + d * sw * 1.05, y); g.stroke();
    g.beginPath(); g.moveTo(x + d * sw * 0.5, y - sh); g.lineTo(x + d * sw * 0.55, y - s * 0.02); g.stroke();
  }
  g.lineWidth = Math.max(0.8, s * 0.012);
  g.beginPath(); g.ellipse(x, y - sh * 0.35, sw * 0.85, s * 0.04, 0, 0, TAU); g.stroke();
  g.fillStyle = shade(col, 0.15);
  g.beginPath(); g.ellipse(x, y - sh, sw * 1.05, s * 0.07, 0, 0, TAU); g.fill();
  if (back) {
    g.lineWidth = Math.max(1, s * 0.025);
    g.beginPath(); g.moveTo(x - sw * 0.85, y - sh); g.bezierCurveTo(x - sw * 1.1, y - sh - s * 0.5, x + sw * 1.1, y - sh - s * 0.5, x + sw * 0.85, y - sh); g.stroke();
    g.lineWidth = Math.max(0.8, s * 0.012);
    g.beginPath(); g.ellipse(x, y - sh - s * 0.22, sw * 0.6, s * 0.12, 0, 0, TAU); g.stroke();
  }
}

// small round café/bar table (front view) with optional props
export function roundTable(g, x, y, s, top = '#e8e4dc', o = {}) {
  const tw = s * (o.r || 0.32), th = s * (o.h || 0.74);
  blob(g, x, y, tw * 1.2, s * 0.05, '#000000', 0.5);
  g.fillStyle = o.leg || '#2a2420';
  g.fillRect(x - s * 0.02, y - th, s * 0.04, th);
  g.beginPath(); g.ellipse(x, y, tw * 0.6, s * 0.035, 0, 0, TAU); g.fill();
  g.fillStyle = lg(g, x - tw, 0, x + tw, 0, [[0, shade(top, -0.3)], [0.4, shade(top, 0.15)], [1, shade(top, -0.35)]]);
  g.beginPath(); g.ellipse(x, y - th, tw, tw * 0.16, 0, 0, TAU); g.fill();
  g.fillStyle = shade(top, -0.45); g.fillRect(x - tw, y - th, tw * 2, s * 0.025);
  g.beginPath(); g.ellipse(x, y - th + s * 0.025, tw, tw * 0.16, 0, 0, Math.PI); g.fill();
}

// soft text helper (chalk / neon / gold leaf)
export function label(g, text, x, y, size, o = {}) {
  g.save();
  g.font = `${o.weight || 'normal'} ${o.italic ? 'italic ' : ''}${size}px ${o.font || 'Georgia, "Times New Roman", serif'}`;
  g.textAlign = o.align || 'center';
  g.textBaseline = 'middle';
  if (o.glow) { g.shadowColor = o.glow; g.shadowBlur = size * (o.blur || 0.6); }
  g.fillStyle = o.color || '#ffffff';
  g.globalAlpha *= o.alpha ?? 1;
  if (o.maxW) g.fillText(text, x, y, o.maxW); else g.fillText(text, x, y);
  g.restore();
}

// walking silhouette for street scenes (animated). x,y feet, s height; phase 0..1
export function walker(g, x, y, s, phase, o = {}) {
  const col = o.color || '#1a1a22';
  const sw = Math.sin(phase * TAU);
  g.fillStyle = col; g.strokeStyle = col; g.lineCap = 'round';
  const hipY = y - s * 0.48;
  g.lineWidth = s * 0.075;
  g.beginPath(); g.moveTo(x, hipY); g.lineTo(x + sw * s * 0.12, y); g.moveTo(x, hipY); g.lineTo(x - sw * s * 0.12, y); g.stroke();
  // torso / coat
  g.beginPath();
  g.moveTo(x - s * 0.09, y - s * 0.82); g.lineTo(x + s * 0.09, y - s * 0.82);
  g.lineTo(x + s * (o.coat ? 0.12 : 0.08), hipY + (o.coat ? s * 0.18 : s * 0.02)); g.lineTo(x - s * (o.coat ? 0.12 : 0.08), hipY + (o.coat ? s * 0.18 : s * 0.02));
  g.closePath(); g.fill();
  g.lineWidth = s * 0.055;
  g.beginPath(); g.moveTo(x, y - s * 0.78); g.lineTo(x - sw * s * 0.1, y - s * 0.5); g.stroke();
  g.beginPath(); g.arc(x, y - s * 0.9, s * 0.065, 0, TAU); g.fill();
  if (o.hat) { g.fillRect(x - s * 0.08, y - s * 0.97, s * 0.16, s * 0.02); g.fillRect(x - s * 0.05, y - s * 1.02, s * 0.1, s * 0.06); }
  if (o.umbrella) {
    g.fillStyle = o.umbrella;
    g.beginPath(); g.moveTo(x - s * 0.28, y - s * 1.0); g.quadraticCurveTo(x, y - s * 1.35, x + s * 0.28, y - s * 1.0); g.closePath(); g.fill();
    g.lineWidth = s * 0.015; g.beginPath(); g.moveTo(x, y - s * 1.0); g.lineTo(x, y - s * 0.7); g.stroke();
  }
  if (o.bag) { g.fillRect(x + s * 0.08, y - s * 0.55, s * 0.1, s * 0.12); }
}

// draw content into a perspective quad (approximation via affine of a mid-strip subdivision)
export function paintQuad(g, q, draw, cols = 10) {
  // q: [topNear?] we accept [TL, TR, BR, BL] (screen order irrelevant as long as TL-TR is the top edge)
  const [a, b, c2, d] = q;
  const w = 200, h = Math.max(20, 200 * Math.hypot(d[0] - a[0], d[1] - a[1]) / Math.max(1, Math.hypot(b[0] - a[0], b[1] - a[1])));
  const cv = makeCanvas(w, h);
  draw(cv.getContext('2d'), w, h);
  for (let i = 0; i < cols; i++) {
    const t0 = i / cols, t1 = (i + 1) / cols;
    const T0 = [lerp(a[0], b[0], t0), lerp(a[1], b[1], t0)], T1 = [lerp(a[0], b[0], t1), lerp(a[1], b[1], t1)];
    const B0 = [lerp(d[0], c2[0], t0), lerp(d[1], c2[1], t0)];
    g.save();
    g.beginPath(); g.moveTo(T0[0] - 0.3, T0[1]); g.lineTo(T1[0] + 0.3, T1[1]); g.lineTo(lerp(d[0], c2[0], t1) + 0.3, lerp(d[1], c2[1], t1)); g.lineTo(B0[0] - 0.3, B0[1]); g.closePath(); g.clip();
    const sx = w * t0, sw = w / cols;
    // affine: (u,v) -> T0 + (u-sx)/sw*(T1-T0) + v/h*(B0-T0)
    g.setTransform(g.getTransform().multiply(new DOMMatrix([(T1[0] - T0[0]) / sw, (T1[1] - T0[1]) / sw, (B0[0] - T0[0]) / h, (B0[1] - T0[1]) / h, T0[0] - sx * (T1[0] - T0[0]) / sw, T0[1] - sx * (T1[1] - T0[1]) / sw])));
    g.drawImage(cv, 0, 0);
    g.restore();
  }
}


// seated silhouette person seen from the front: x centre, y = seat height line, s = px per metre.
// o: {color, rim, hair, lean, bob, arm:'up'|'cup'|'paper', facing}
export function seated(g, x, y, s, o = {}) {
  const col = o.color || '#15121a';
  const bob = o.bob || 0;
  const tw = s * (o.wide || 0.2);
  const top = y - s * 0.62 + bob;
  const lean = (o.lean || 0) * s * 0.05;
  g.fillStyle = col;
  // lower legs to the floor (feet ~0.45 m below the seat)
  g.fillRect(x - tw * 0.7, y, tw * 0.42, s * 0.45);
  g.fillRect(x + tw * 0.28, y, tw * 0.42, s * 0.45);
  g.beginPath(); g.ellipse(x - tw * 0.48, y + s * 0.45, tw * 0.32, s * 0.03, 0, 0, TAU); g.ellipse(x + tw * 0.5, y + s * 0.45, tw * 0.32, s * 0.03, 0, 0, TAU); g.fill();
  // thighs/lap
  roundRect(g, x - tw * 0.85, y - s * 0.06, tw * 1.7, s * 0.14, s * 0.05); g.fill();
  // torso
  g.beginPath();
  g.moveTo(x - tw * 0.8, y);
  g.lineTo(x - tw * 0.95 + lean, top + s * 0.12);
  g.quadraticCurveTo(x - tw * 0.95 + lean, top + s * 0.04, x - tw * 0.35 + lean, top + s * 0.02);
  g.lineTo(x + tw * 0.35 + lean, top + s * 0.02);
  g.quadraticCurveTo(x + tw * 0.95 + lean, top + s * 0.04, x + tw * 0.95 + lean, top + s * 0.12);
  g.lineTo(x + tw * 0.8, y);
  g.closePath(); g.fill();
  // neck + head
  const hx = x + lean * 1.3, hy = top - s * 0.1;
  g.fillRect(hx - s * 0.03, hy, s * 0.06, s * 0.12);
  g.beginPath(); g.ellipse(hx, hy, s * 0.075, s * 0.095, 0, 0, TAU); g.fill();
  const hair = o.hair || 0;
  if (hair === 1) { g.beginPath(); g.ellipse(hx, hy + s * 0.02, s * 0.1, s * 0.13, 0, 0, TAU); g.fill(); }
  if (hair === 2) { g.beginPath(); g.arc(hx, hy - s * 0.1, s * 0.045, 0, TAU); g.fill(); }
  if (hair === 3) { g.beginPath(); g.ellipse(hx, hy - s * 0.07, s * 0.14, s * 0.02, 0, 0, TAU); g.fill(); g.fillRect(hx - s * 0.075, hy - s * 0.16, s * 0.15, s * 0.1); }
  if (o.arm === 'cup') {
    g.lineWidth = s * 0.07; g.lineCap = 'round'; g.strokeStyle = col;
    g.beginPath(); g.moveTo(x + tw * 0.85, top + s * 0.12); g.quadraticCurveTo(x + tw * 1.25, top + s * 0.4, x + tw * 0.45, top + s * 0.1); g.stroke();
  }
  if (o.rim) {
    g.strokeStyle = o.rim; g.lineWidth = Math.max(1, s * 0.012);
    g.beginPath(); g.ellipse(hx, hy, s * 0.075, s * 0.095, 0, -Math.PI * 0.9, -Math.PI * 0.2); g.stroke();
    g.beginPath(); g.moveTo(x - tw * 0.35 + lean, top + s * 0.02); g.quadraticCurveTo(x - tw * 0.95 + lean, top + s * 0.04, x - tw * 0.95 + lean, top + s * 0.12); g.lineTo(x - tw * 0.85, y - s * 0.1); g.stroke();
  }
  return { headX: hx, headY: hy };
}

// pre-rendered neon sign (tube text with glow); returns {canvas, w, h} – draw per frame with alpha for flicker
export function neonSign(text, color, size, o = {}) {
  const font = `${o.weight || 'bold'} ${o.italic ? 'italic ' : ''}${size}px ${o.font || '"Brush Script MT", "Segoe Script", cursive'}`;
  const m = makeCanvas(4, 4).getContext('2d');
  m.font = font;
  const tw = m.measureText(text).width;
  const pad = size * 0.9;
  const c = makeCanvas(tw + pad * 2, size * 1.4 + pad * 2);
  const g = c.getContext('2d');
  g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
  const x = c.width / 2, y = c.height / 2;
  g.shadowColor = color; g.shadowBlur = size * 0.6;
  g.lineJoin = 'round';
  g.strokeStyle = color; g.lineWidth = size * 0.12;
  g.strokeText(text, x, y); g.strokeText(text, x, y);
  g.shadowBlur = size * 0.2;
  g.strokeStyle = mix(color, '#ffffff', 0.7); g.lineWidth = size * 0.045;
  g.strokeText(text, x, y);
  return { canvas: c, w: c.width, h: c.height };
}

// a bottle (front view) x centre, y bottom, h height
export function bottle(g, x, y, h, col, o = {}) {
  const w = h * (o.wide || 0.26);
  const neck = h * (o.neck || 0.38);
  const body = h - neck;
  g.fillStyle = lg(g, x - w / 2, 0, x + w / 2, 0, [[0, shade(col, -0.55)], [0.25, shade(col, 0.1)], [0.4, shade(col, 0.45)], [0.6, col], [1, shade(col, -0.6)]]);
  g.beginPath();
  g.moveTo(x - w / 2, y);
  g.lineTo(x - w / 2, y - body + w * 0.25);
  g.quadraticCurveTo(x - w / 2, y - body - w * 0.15, x - w * 0.16, y - body - neck * 0.25);
  g.lineTo(x - w * 0.15, y - h);
  g.lineTo(x + w * 0.15, y - h);
  g.lineTo(x + w * 0.16, y - body - neck * 0.25);
  g.quadraticCurveTo(x + w / 2, y - body - w * 0.15, x + w / 2, y - body + w * 0.25);
  g.lineTo(x + w / 2, y);
  g.closePath(); g.fill();
  if (o.label !== false) {
    g.fillStyle = o.labelColor || '#e8dcc0';
    g.fillRect(x - w * 0.45, y - body * 0.62, w * 0.9, body * 0.38);
    g.fillStyle = rgba('#000000', 0.25); g.fillRect(x - w * 0.45, y - body * 0.62, w * 0.9, body * 0.06);
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x - w * 0.45, y - body * 0.62, w * 0.15, body * 0.38);
  }
  g.fillStyle = o.cap || '#2a2a2a'; g.fillRect(x - w * 0.17, y - h - h * 0.03, w * 0.34, h * 0.06);
  g.fillStyle = 'rgba(255,255,255,0.55)'; g.fillRect(x - w * 0.28, y - body * 0.95, Math.max(0.6, w * 0.07), body * 0.8);
}
