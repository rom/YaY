// YaY – pre-rendered fabric pattern tiles (cached), used for clothing fills.
// SPDX-License-Identifier: GPL-3.0-or-later
import { makeCanvas, shade, rgba, rng, TAU, mix } from './util.js';

const TILE = 96;           // pixel size of a tile
const tiles = new Map();
const patterns = new Map();
let scratch = null;

function tile(type, c1, c2, c3) {
  const key = type + c1 + c2 + c3;
  let cv = tiles.get(key);
  if (cv) return cv;
  cv = makeCanvas(TILE, TILE);
  const g = cv.getContext('2d');
  const S = TILE;
  g.fillStyle = c1; g.fillRect(0, 0, S, S);
  const R = rng(type.length * 977 + S);
  switch (type) {
    case 'stripes': { // breton horizontal stripes
      g.fillStyle = c2;
      for (let y = 0; y < S; y += S / 4) g.fillRect(0, y, S, S / 9);
      break;
    }
    case 'vstripes': {
      g.fillStyle = c2;
      for (let x = 0; x < S; x += S / 4) g.fillRect(x, 0, S / 10, S);
      break;
    }
    case 'pinstripe': {
      g.strokeStyle = c2; g.lineWidth = 1.4;
      for (let x = S / 8; x < S; x += S / 4) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, S); g.stroke(); }
      break;
    }
    case 'plaid': {
      g.globalAlpha = 0.55; g.fillStyle = c2;
      g.fillRect(0, S * 0.1, S, S * 0.3); g.fillRect(S * 0.1, 0, S * 0.3, S);
      g.globalAlpha = 0.35; g.fillStyle = c3 || shade(c1, -0.5);
      g.fillRect(0, S * 0.6, S, S * 0.08); g.fillRect(S * 0.6, 0, S * 0.08, S);
      g.globalAlpha = 0.25; g.fillStyle = '#ffffff';
      g.fillRect(0, S * 0.83, S, S * 0.03); g.fillRect(S * 0.83, 0, S * 0.03, S);
      // twill diagonal texture
      g.globalAlpha = 0.08; g.strokeStyle = '#000'; g.lineWidth = 1;
      for (let i = -S; i < S * 2; i += 4) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + S, S); g.stroke(); }
      g.globalAlpha = 1;
      break;
    }
    case 'dots': {
      g.fillStyle = c2;
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
        g.beginPath(); g.arc(x * S / 4 + (y % 2 ? S / 8 : 0) + S / 16, y * S / 4 + S / 8, S / 22, 0, TAU); g.fill();
      }
      break;
    }
    case 'floral': case 'hawaii': {
      const big = type === 'hawaii';
      const n = big ? 3 : 7;
      const pos = [];
      for (let i = 0; i < n; i++) pos.push([R() * S, R() * S, (big ? 0.15 : 0.07) * S * (0.8 + R() * 0.4), R() * TAU]);
      const leaf = c3 || '#3f7a3a';
      for (const [x, y, r, a] of pos) {
        for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
          const X = x + ox, Y = y + oy;
          if (X < -r * 3 || X > S + r * 3 || Y < -r * 3 || Y > S + r * 3) continue;
          // leaves
          g.fillStyle = leaf;
          for (let k = 0; k < 2; k++) {
            const la = a + k * 2.6 + 0.7;
            g.beginPath();
            g.ellipse(X + Math.cos(la) * r * 1.5, Y + Math.sin(la) * r * 1.5, r * 0.9, r * 0.35, la, 0, TAU);
            g.fill();
          }
          // petals
          const petals = big ? 5 : 5;
          for (let k = 0; k < petals; k++) {
            const pa = a + k * TAU / petals;
            g.fillStyle = k % 2 ? c2 : shade(c2, 0.15);
            g.beginPath();
            g.ellipse(X + Math.cos(pa) * r * 0.55, Y + Math.sin(pa) * r * 0.55, r * 0.6, r * 0.38, pa, 0, TAU);
            g.fill();
          }
          g.fillStyle = '#ffd34a';
          g.beginPath(); g.arc(X, Y, r * 0.28, 0, TAU); g.fill();
        }
      }
      break;
    }
    case 'knit': { // cable/rib knit texture
      g.fillStyle = shade(c1, -0.12);
      for (let x = 0; x < S; x += 8) g.fillRect(x, 0, 2, S);
      g.strokeStyle = shade(c1, 0.12); g.lineWidth = 1.2;
      for (let x = 4; x < S; x += 8) for (let y = 0; y < S; y += 6) {
        g.beginPath(); g.moveTo(x - 2.5, y); g.lineTo(x, y + 3); g.lineTo(x + 2.5, y); g.stroke();
      }
      if (c2 && c2 !== c1) { // nordic band
        g.fillStyle = c2;
        for (let x = 0; x < S; x += 12) {
          g.beginPath(); g.moveTo(x + 6, S * 0.35); g.lineTo(x + 12, S * 0.45); g.lineTo(x + 6, S * 0.55); g.lineTo(x, S * 0.45); g.closePath(); g.fill();
        }
        g.fillRect(0, S * 0.28, S, 2); g.fillRect(0, S * 0.62, S, 2);
      }
      break;
    }
    case 'houndstooth': {
      g.fillStyle = c2;
      const q = S / 8;
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        if ((x + y) % 2) continue;
        g.beginPath(); g.moveTo(x * q, y * q); g.lineTo(x * q + q, y * q); g.lineTo(x * q + q * 1.5, y * q + q * 0.5);
        g.lineTo(x * q + q, y * q + q); g.lineTo(x * q, y * q + q); g.closePath(); g.fill();
      }
      break;
    }
    case 'sequin': {
      for (let y = 0; y < S; y += 6) for (let x = (y / 6) % 2 ? 3 : 0; x < S; x += 6) {
        const v = R();
        g.fillStyle = v > 0.8 ? '#ffffff' : v > 0.5 ? c2 : shade(c1, (v - 0.25) * 0.6);
        g.beginPath(); g.arc(x, y, 2.6, 0, TAU); g.fill();
      }
      break;
    }
    case 'denim': {
      g.globalAlpha = 0.18;
      for (let i = 0; i < 900; i++) {
        g.fillStyle = R() > 0.5 ? '#ffffff' : '#000000';
        g.fillRect(R() * S, R() * S, 1, 2);
      }
      g.globalAlpha = 0.1; g.strokeStyle = '#fff';
      for (let i = -S; i < S * 2; i += 3) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + S * 0.5, S); g.stroke(); }
      g.globalAlpha = 1;
      break;
    }
    case 'leopard': {
      for (let i = 0; i < 14; i++) {
        const x = R() * S, y = R() * S, r = 4 + R() * 4;
        for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
          g.fillStyle = c2; g.beginPath(); g.ellipse(x + ox, y + oy, r, r * 0.8, R(), 0, TAU); g.fill();
          g.fillStyle = c3 || '#2a1608'; g.lineWidth = 2;
          g.beginPath(); g.arc(x + ox, y + oy, r + 1.5, R() * 2, R() * 2 + 3.5); g.strokeStyle = c3 || '#2a1608'; g.stroke();
        }
      }
      break;
    }
    case 'dice': { // tiny dice print for the Yatzimaster
      const pip = (x, y) => { g.beginPath(); g.arc(x, y, 1.6, 0, TAU); g.fill(); };
      for (const [x, y, n] of [[14, 14, 5], [62, 30, 3], [30, 64, 6], [78, 78, 1], [6, 50, 2]]) {
        g.save(); g.translate(x, y); g.rotate(R());
        g.fillStyle = c2; g.beginPath(); g.roundRect(-8, -8, 16, 16, 4); g.fill();
        g.fillStyle = c3 || c1;
        const P = { 1: [[0, 0]], 2: [[-4, -4], [4, 4]], 3: [[-4, -4], [0, 0], [4, 4]], 5: [[-4, -4], [4, -4], [0, 0], [-4, 4], [4, 4]], 6: [[-4, -4], [4, -4], [-4, 0], [4, 0], [-4, 4], [4, 4]] }[n];
        for (const [px, py] of P) pip(px, py);
        g.restore();
      }
      // gold stars
      g.fillStyle = mix(c2, '#ffffff', 0.3);
      for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(R() * S, R() * S, 1, 0, TAU); g.fill(); }
      break;
    }
    case 'stubble': {
      g.clearRect(0, 0, S, S);
      g.fillStyle = c2;
      for (let i = 0; i < 520; i++) { g.globalAlpha = 0.3 + R() * 0.6; g.fillRect(R() * S, R() * S, 1.4, 1.4 + R()); }
      g.globalAlpha = 1;
      break;
    }
    case 'velvet': {
      const gr = g.createLinearGradient(0, 0, S, S);
      gr.addColorStop(0, shade(c1, 0.08)); gr.addColorStop(0.5, shade(c1, -0.08)); gr.addColorStop(1, shade(c1, 0.08));
      g.fillStyle = gr; g.fillRect(0, 0, S, S);
      g.globalAlpha = 0.06;
      for (let i = 0; i < 600; i++) { g.fillStyle = R() > 0.5 ? '#fff' : '#000'; g.fillRect(R() * S, R() * S, 1, 1); }
      g.globalAlpha = 1;
      break;
    }
    case 'paisley': {
      for (let i = 0; i < 5; i++) {
        const x = R() * S, y = R() * S, r = 7 + R() * 4, a = R() * TAU;
        for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
          g.save(); g.translate(x + ox, y + oy); g.rotate(a);
          g.fillStyle = c2; g.beginPath(); g.arc(0, 0, r, 0, TAU); g.quadraticCurveTo(r * 2, -r * 2, r * 2.2, -r * 2.6); g.quadraticCurveTo(r * 0.2, -r * 1.6, -r, 0); g.fill();
          g.fillStyle = c3 || c1; g.beginPath(); g.arc(0, 0, r * 0.45, 0, TAU); g.fill();
          g.restore();
        }
      }
      break;
    }
    case 'kente': {
      const cols = [c1, c2, c3 || '#1d6b3a', '#111111'];
      for (let y = 0; y < S; y += 12) {
        g.fillStyle = cols[(y / 12) % 4]; g.fillRect(0, y, S, 6);
        for (let x = (y / 12 % 2) * 12; x < S; x += 24) { g.fillStyle = cols[(y / 12 + 1) % 4]; g.fillRect(x, y, 12, 12); }
      }
      g.fillStyle = '#111'; for (let x = 0; x < S; x += 24) g.fillRect(x + 10, 0, 2, S);
      break;
    }
  }
  tiles.set(key, cv);
  return cv;
}

/**
 * Returns a CanvasPattern for the fabric type. `unit` = how many local drawing units one tile spans.
 * The pattern's transform is set so it looks the same regardless of drawing scale.
 */
export function fabric(type, c1, c2, c3, unit = 12) {
  const key = type + c1 + c2 + c3 + unit;
  let p = patterns.get(key);
  if (p) return p;
  if (!scratch) scratch = makeCanvas(2, 2).getContext('2d');
  p = scratch.createPattern(tile(type, c1, c2 || shade(c1, -0.3), c3 || ''), 'repeat');
  if (p.setTransform && typeof DOMMatrix !== 'undefined') p.setTransform(new DOMMatrix().scale(unit / TILE));
  patterns.set(key, p);
  return p;
}

/** soft round sprite (for smoke, bokeh, glow) cached by colour. */
const sprites = new Map();
export function softSprite(color, size = 128, hard = 0) {
  const key = color + size + hard;
  let c = sprites.get(key);
  if (c) return c;
  c = makeCanvas(size, size);
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gr.addColorStop(0, rgba(color, 1));
  gr.addColorStop(hard, rgba(color, 0.9));
  gr.addColorStop(Math.min(1, hard + 0.35), rgba(color, 0.35));
  gr.addColorStop(1, rgba(color, 0));
  g.fillStyle = gr; g.fillRect(0, 0, size, size);
  sprites.set(key, c);
  return c;
}
