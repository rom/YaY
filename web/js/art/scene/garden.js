// Scene: summer garden – lawn with mowing stripes, apple tree, flower beds, butterflies, birds, string lights.
import {
  TAU, clamp, lerp, rgba, mix, shade, lg, rg, poly, roundRect, glow, blob, noise1, makeRng, makeCanvas, makeNoise,
  pixelTex, patternTex, woodTex, planksTex, feltTex, fabricTex, skyGrad, stars, moon, cloud, floorTex, spruce, label,
} from './common.js';
import { stdTable } from './base.js';

const VAR = [
  { tod: 'morning', sun: [0.8, 0.3], amb: '#fbfaf4', lights: false, mist: 0.25 },
  { tod: 'day', sun: [0.7, 0.12], amb: '#ffffff', lights: false, mist: 0 },
  { tod: 'golden', sun: [0.15, 0.35], amb: '#fff0d8', lights: false, mist: 0.05, midsummer: true },
  { tod: 'sunset', sun: [0.3, 0.62], amb: '#f2c8b0', lights: true, mist: 0.1 },
  { tod: 'night', sun: [0.75, 0.15], amb: '#5a6080', lights: true, mist: 0.08 },
];
function cfg(sc) {
  const v = VAR[sc.variant];
  const night = sc.night || v.tod === 'night';
  return Object.assign({}, v, { tod: sc.night ? 'night' : v.tod, night, amb: sc.night ? '#565c7c' : v.amb, lights: v.lights || sc.night });
}

export default {
  room: () => ({ W: 30, Hc: 8, D: 11, E: 1.15, kf: 0.2 }),
  palette(sc) {
    const c = cfg(sc);
    return { felt: '#2f5a32', wood: '#9a7a54', light: c.night ? '#ffd090' : '#fff6e0', ambient: c.amb, accent: '#7fbf4d' };
  },
  setup(sc) {
    const r = makeRng(sc.seed + 3);
    sc.S.bflies = Array.from({ length: 5 }, () => ({ x: r(), y: r(), ph: r() * TAU, sp: r.range(0.5, 1), col: r.pick(['#ffffff', '#f8d020', '#e86a2a', '#6aa0f0', '#f0a0d0']) }));
    sc.S.birds = Array.from({ length: 5 }, (_, i) => ({ p: r(), y: r.range(0.05, 0.25), sp: r.range(0.02, 0.04), ph: r() * TAU, d: i }));
    sc.S.flies = Array.from({ length: 30 }, () => ({ x: r(), y: r(), ph: r() * TAU, sp: r.range(0.3, 1) }));
    sc.S.petals = Array.from({ length: 12 }, () => ({ x: r(), y: r(), ph: r() * TAU, sp: r.range(0.5, 1) }));
    sc.S.blades = Array.from({ length: 70 }, () => ({ x: r(), h: r.range(0.5, 1), ph: r() * TAU, c: r() }));
  },
  paintBack(g, sc) {
    const c = cfg(sc), L = sc.L, V = sc.V, r = sc.rng, A = sc.A, k = L.k;
    const x0 = -sc.m, x1 = sc.w + sc.m, y0 = -sc.m, y1 = sc.h + sc.m;
    const P = V.p;
    const hz = L.yH; // true horizon at eye level
    // ---------------- sky
    skyGrad(g, x0, y0, x1 - x0, hz - y0 + 2, c.tod);
    const sunX = lerp(x0, x1, c.sun[0]), sunY = lerp(y0, hz, c.sun[1]);
    if (c.night) {
      stars(g, x0, y0, x1 - x0, hz - y0, r, Math.round((sc.w * sc.h) / 5000));
      moon(g, sunX, sunY, k * 0.18);
    } else {
      const sc2 = c.tod === 'sunset' ? '#ff9a50' : c.tod === 'golden' ? '#ffd080' : '#fff8e0';
      glow(g, sunX, sunY, k * 6, sc2, c.tod === 'sunset' ? 0.7 : 0.45);
      glow(g, sunX, sunY, k * 1.2, '#ffffff', 0.8);
      g.fillStyle = '#fffbe8'; g.beginPath(); g.arc(sunX, sunY, k * 0.16, 0, TAU); g.fill();
      for (let i = 0; i < 7; i++) cloud(g, lerp(x0, x1, r()), lerp(y0, hz, r.range(0.05, 0.6)), k * r.range(1.5, 4), r, c.tod === 'sunset' ? '#ffc0a0' : '#ffffff', c.tod === 'sunset' ? 0.6 : 0.75);
    }
    // ---------------- distant landscape: hills, forest, a red barn
    const hill = (yb, amp, col, seed) => {
      const n = makeNoise(seed, 8);
      g.fillStyle = col;
      g.beginPath(); g.moveTo(x0, y1);
      for (let x = x0; x <= x1 + 8; x += 8) g.lineTo(x, yb - amp * n.fbm(x / (k * 8), 0.5, 3));
      g.lineTo(x1, y1); g.closePath(); g.fill();
    };
    const far = c.night ? '#1a2238' : c.tod === 'sunset' ? '#8a6a8a' : '#8fb0c0';
    hill(hz + k * 0.02, k * 1.2, mix(far, c.night ? '#000000' : '#ffffff', 0.15), sc.seed + 1);
    hill(hz + k * 0.05, k * 0.8, mix(far, c.night ? '#0a1018' : '#5a8a5a', 0.5), sc.seed + 2);
    // tree line
    for (let i = 0; i < 70; i++) {
      const x = lerp(x0, x1, r()), h = k * r.range(0.5, 1.1);
      const col = mix(c.night ? '#0a1410' : '#2e5a34', far, 0.35);
      if (r() < 0.5) spruce(g, x, hz + k * 0.1, h, col, 0);
      else for (let j = 0; j < 4; j++) blob(g, x + r.range(-h, h) * 0.25, hz + k * 0.1 - h * r.range(0.3, 0.6), h * 0.32, h * 0.3, col, 1, 0.4);
    }
    // ---------------- ground plane (lawn with mowing stripes)
    const N = makeNoise(sc.seed + 5, 16);
    const gb = c.night ? '#24402a' : c.tod === 'sunset' ? '#5a8a3a' : '#5e9a3e';
    const grass = pixelTex(256, 256, (x, y) => {
      const stripe = Math.floor(y / 128) % 2 ? 1.08 : 0.92;
      const n = N.fbm((x / 256) * 16, (y / 256) * 16, 4);
      const fine = N.n2(x * 0.9, y * 0.25);
      const base = [0x5e, 0x9a, 0x3e].map((v, i) => [parseInt(gb.slice(1 + i * 2, 3 + i * 2), 16)][0]);
      const kk = stripe * (0.82 + n * 0.35 + (fine - 0.5) * 0.25);
      return [base[0] * kk, base[1] * kk * 1.02, base[2] * kk];
    });
    g.save();
    g.beginPath(); g.rect(x0, hz + k * 0.08, x1 - x0, y1 - hz); g.clip();
    g.fillStyle = gb; g.fillRect(x0, hz, x1 - x0, y1 - hz);
    floorTex(g, V, grass, 2.4 / 256, { zFar: 40, yBot: y1, step: 1 });
    // haze toward the horizon
    g.fillStyle = lg(g, 0, hz, 0, hz + k * 1.2, [[0, rgba(far, 0.6)], [1, rgba(far, 0)]]);
    g.fillRect(x0, hz, x1 - x0, k * 1.2);
    g.restore();
    // ---------------- far fence + flower beds + hedge at Z = 9
    const zf = 9.2, sf = V.s(zf);
    const fy = V.y(0, zf);
    // hedge
    for (let x = x0; x < x1; x += sf * 0.18) blob(g, x, fy - sf * 0.7 + noise1(x * 0.05, 3) * sf * 0.2, sf * 0.28, sf * 0.5, mix('#2e5a2a', gb, 0.3 + noise1(x * 0.1, 7) * 0.3), 1, 0.35);
    // white picket fence
    g.fillStyle = c.night ? '#8a90a8' : '#f4f2ea';
    for (let x = x0; x < x1; x += sf * 0.14) {
      g.beginPath(); g.moveTo(x, fy); g.lineTo(x, fy - sf * 0.75); g.lineTo(x + sf * 0.04, fy - sf * 0.82); g.lineTo(x + sf * 0.08, fy - sf * 0.75); g.lineTo(x + sf * 0.08, fy); g.fill();
    }
    g.fillRect(x0, fy - sf * 0.6, x1 - x0, sf * 0.05); g.fillRect(x0, fy - sf * 0.25, x1 - x0, sf * 0.05);
    g.fillStyle = 'rgba(0,0,0,0.15)'; g.fillRect(x0, fy - sf * 0.55, x1 - x0, sf * 0.02);
    // flower bed in front of the fence
    flowerBed(g, sc, c, 8.6, x0, x1, r);
    // ---------------- midsummer maypole
    if (c.midsummer) {
      const mz = 8.0, ms = V.s(mz), mx = V.x(2.2, mz), my = V.y(0, mz);
      g.fillStyle = '#5a3a20'; g.fillRect(mx - ms * 0.04, my - ms * 4.2, ms * 0.08, ms * 4.2);
      g.fillRect(mx - ms * 0.9, my - ms * 3.4, ms * 1.8, ms * 0.07);
      for (const [cx, cy, rr] of [[mx - ms * 0.9, my - ms * 3.05, ms * 0.32], [mx + ms * 0.9, my - ms * 3.05, ms * 0.32]]) {
        g.strokeStyle = '#3a6a2a'; g.lineWidth = ms * 0.08; g.beginPath(); g.arc(cx, cy, rr, 0, TAU); g.stroke();
        for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU; g.fillStyle = r.pick(['#f4f0f8', '#f0d030', '#e06aa0', '#6a90e0']); g.beginPath(); g.arc(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, ms * 0.04, 0, TAU); g.fill(); }
      }
      g.strokeStyle = '#3a6a2a'; g.lineWidth = ms * 0.1; g.beginPath(); g.moveTo(mx, my - ms * 4.2); g.lineTo(mx, my - ms * 0.2); g.stroke();
      for (let i = 0; i < 26; i++) { g.fillStyle = r.pick(['#f4f0f8', '#f0d030', '#e06aa0', '#6a90e0']); g.beginPath(); g.arc(mx + r.range(-1, 1) * ms * 0.06, my - ms * r.range(0.3, 4.1), ms * 0.035, 0, TAU); g.fill(); }
      // ribbons
      for (const [d, col] of [[-1, '#2a5ab0'], [1, '#f0c020']]) { g.strokeStyle = col; g.lineWidth = ms * 0.03; g.beginPath(); g.moveTo(mx + d * ms * 0.9, my - ms * 3.4); g.quadraticCurveTo(mx + d * ms * 1.0, my - ms * 2.5, mx + d * ms * 0.85, my - ms * 2.2); g.stroke(); }
    }
    // ---------------- red house corner on the right with porch
    paintHouse(g, sc, c);
    // ---------------- apple tree (left)
    paintAppleTree(g, sc, c);
    // ---------------- garden furniture mid-ground: deck chairs & watering can
    const dz = 6.0, ds = V.s(dz), dx = V.x(-0.8, dz), dy = V.y(0, dz);
    blob(g, dx, dy, ds * 0.5, ds * 0.08, '#000000', 0.25);
    g.strokeStyle = '#8a6a40'; g.lineWidth = Math.max(1, ds * 0.03);
    g.beginPath(); g.moveTo(dx - ds * 0.3, dy); g.lineTo(dx + ds * 0.2, dy - ds * 0.8); g.moveTo(dx + ds * 0.3, dy); g.lineTo(dx - ds * 0.1, dy - ds * 0.5); g.stroke();
    g.fillStyle = lg(g, dx - ds * 0.25, 0, dx + ds * 0.25, 0, [[0, '#2a5ab0'], [0.2, '#f4f0e4'], [0.4, '#2a5ab0'], [0.6, '#f4f0e4'], [0.8, '#2a5ab0'], [1, '#f4f0e4']]);
    g.beginPath(); g.moveTo(dx - ds * 0.24, dy - ds * 0.85); g.lineTo(dx + ds * 0.24, dy - ds * 0.85); g.quadraticCurveTo(dx + ds * 0.22, dy - ds * 0.35, dx + ds * 0.27, dy - ds * 0.25); g.lineTo(dx - ds * 0.27, dy - ds * 0.25); g.quadraticCurveTo(dx - ds * 0.22, dy - ds * 0.35, dx - ds * 0.24, dy - ds * 0.85); g.fill();
    // watering can
    const wz = 5.2, ws = V.s(wz), wx = V.x(1.9, wz), wy = V.y(0, wz);
    blob(g, wx, wy, ws * 0.2, ws * 0.04, '#000000', 0.35);
    g.fillStyle = lg(g, wx - ws * 0.12, 0, wx + ws * 0.12, 0, [[0, '#3a6a5a'], [0.5, '#7ab0a0'], [1, '#2a4a40']]);
    g.fillRect(wx - ws * 0.11, wy - ws * 0.22, ws * 0.22, ws * 0.22);
    g.strokeStyle = '#3a6a5a'; g.lineWidth = ws * 0.025; g.beginPath(); g.moveTo(wx + ws * 0.1, wy - ws * 0.08); g.lineTo(wx + ws * 0.28, wy - ws * 0.3); g.stroke();
    g.beginPath(); g.arc(wx, wy - ws * 0.22, ws * 0.09, Math.PI, TAU); g.stroke();
    // ---------------- string lights anchors (from tree to house)
    const pts = [];
    const a = A.treeHook, b = A.houseHook;
    const sag = k * 0.9;
    for (let i = 0; i <= 28; i++) {
      const t = i / 28;
      pts.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t) + Math.sin(t * Math.PI) * sag]);
    }
    g.strokeStyle = 'rgba(30,30,30,0.8)'; g.lineWidth = Math.max(1, k * 0.008);
    g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.stroke();
    A.bulbs = pts.slice(1, -1).filter((_, i) => i % 1 === 0);
    for (const [bx, by] of A.bulbs) {
      g.fillStyle = c.lights ? '#fff2c8' : 'rgba(255,255,255,0.65)';
      g.beginPath(); g.ellipse(bx, by + k * 0.03, k * 0.018, k * 0.025, 0, 0, TAU); g.fill();
    }
    // ---------------- lighting
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = c.amb; g.fillRect(x0, y0, x1 - x0, y1 - y0);
    g.globalCompositeOperation = 'source-over';
    if (c.mist) { g.fillStyle = lg(g, 0, hz - k * 0.5, 0, hz + k * 1.5, [[0, 'rgba(255,255,255,0)'], [0.5, rgba(c.night ? '#8090b0' : '#ffffff', c.mist)], [1, 'rgba(255,255,255,0)']]); g.fillRect(x0, hz - k * 0.5, x1 - x0, k * 2); }
    if (c.lights) for (const [bx, by] of A.bulbs) glow(g, bx, by + k * 0.03, k * 0.35, '#ffcf70', 0.35);
    if (!c.night) { // sun shafts
      g.save(); g.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 5; i++) {
        const ang = 0.3 + i * 0.18 + r.range(-0.05, 0.05);
        g.fillStyle = lg(g, sunX, sunY, sunX + Math.cos(ang) * sc.h, sunY + Math.sin(ang) * sc.h, [[0, rgba(c.tod === 'sunset' ? '#ffa060' : '#fff4d0', 0.05)], [1, 'rgba(255,255,255,0)']]);
        const sp = 0.08;
        g.beginPath(); g.moveTo(sunX, sunY); g.lineTo(sunX + Math.cos(ang - sp) * sc.h * 1.5, sunY + Math.sin(ang - sp) * sc.h * 1.5); g.lineTo(sunX + Math.cos(ang + sp) * sc.h * 1.5, sunY + Math.sin(ang + sp) * sc.h * 1.5); g.closePath(); g.fill();
      }
      g.restore();
    }
  },
  animBack(ctx, t, sc) {
    const c = cfg(sc), A = sc.A, L = sc.L, k = L.k, S = sc.S;
    // birds in the sky
    if (!c.night) {
      ctx.strokeStyle = 'rgba(30,30,40,0.75)'; ctx.lineWidth = Math.max(1, k * 0.012); ctx.lineCap = 'round';
      for (const b of S.birds) {
        const p = (b.p + t * b.sp) % 1.3 - 0.15;
        const x = -sc.m + p * (sc.w + 2 * sc.m), y = L.yH * b.y + Math.sin(t * 0.7 + b.ph) * k * 0.1;
        const fl = Math.sin(t * 8 + b.ph) * k * 0.05, s = k * 0.09;
        ctx.beginPath(); ctx.moveTo(x - s, y - fl); ctx.quadraticCurveTo(x - s * 0.4, y - s * 0.5, x, y); ctx.quadraticCurveTo(x + s * 0.4, y - s * 0.5, x + s, y - fl); ctx.stroke();
      }
    }
    if (A.doorLamp && (c.lights || c.night)) { const [x, y] = A.doorLamp; glow(ctx, x, y, k * 1.0, '#ffc070', 0.5 + 0.05 * Math.sin(t * 3)); glow(ctx, x, y, k * 0.15, '#fff4d0', 0.9); }
    // string lights twinkle
    if (c.lights && A.bulbs) A.bulbs.forEach(([x, y], i) => glow(ctx, x, y + k * 0.03, k * 0.12, '#ffe0a0', 0.5 + 0.3 * Math.sin(t * 1.5 + i * 2.1)));
    // apples sway / petals falling from the tree
    if (A.tree) {
      const T = A.tree;
      for (const p of S.petals) {
        const yy = (p.y + t * 0.04 * p.sp) % 1;
        const x = T.x + (p.x - 0.5) * T.r * 2 + Math.sin(t * p.sp + p.ph) * T.r * 0.1;
        const y = T.y + yy * (L.yF + k * 3 - T.y);
        ctx.save(); ctx.translate(x, y); ctx.rotate(t * p.sp * 2 + p.ph);
        ctx.fillStyle = c.tod === 'golden' ? 'rgba(220,170,60,0.85)' : 'rgba(255,240,245,0.85)';
        ctx.beginPath(); ctx.ellipse(0, 0, k * 0.025, k * 0.012, 0, 0, TAU); ctx.fill(); ctx.restore();
      }
    }
  },
  paintMid(g, sc) {
    // foreground garden bits at the sides: bushes with flowers, closer to the camera
    const c = cfg(sc), L = sc.L, V = sc.V, r = sc.rng;
    const z = 3.2, s = V.s(z), y = V.y(0, z);
    for (const side of [-1, 1]) {
      const x = L.cx + side * (L.nw + s * 0.6);
      for (let i = 0; i < 26; i++) {
        blob(g, x + r.range(-1, 1) * s * 0.7, y - r.range(0, 1) * s * 0.7, s * 0.3, s * 0.26, mix(c.night ? '#1a3020' : '#2f6a30', c.night ? '#2a4030' : '#6aa040', r()), 1, 0.18);
      }
      for (let i = 0; i < 30; i++) {
        const fx = x + r.range(-1, 1) * s * 0.7, fy = y - r.range(0.1, 1) * s * 0.75;
        g.fillStyle = r.pick(c.night ? ['#c0a0c0', '#a0a0c0', '#e0d0e0'] : ['#f04a6a', '#f8f0f8', '#f8c030', '#e070c0', '#ff8050']);
        for (let j = 0; j < 5; j++) { const a = (j / 5) * TAU; g.beginPath(); g.arc(fx + Math.cos(a) * s * 0.018, fy + Math.sin(a) * s * 0.018, s * 0.016, 0, TAU); g.fill(); }
        g.fillStyle = '#f8e070'; g.beginPath(); g.arc(fx, fy, s * 0.01, 0, TAU); g.fill();
      }
    }
    // lanterns on the ground at night
    if (c.lights) {
      sc.A.lanterns = [];
      for (const X of [-2.5, 2.8]) {
        const lz = 4.2, ls = V.s(lz), lx = V.x(X, lz), ly = V.y(0, lz);
        g.fillStyle = '#2a2a2a'; g.fillRect(lx - ls * 0.07, ly - ls * 0.28, ls * 0.14, ls * 0.28);
        g.fillStyle = '#fff0c0'; g.fillRect(lx - ls * 0.05, ly - ls * 0.24, ls * 0.1, ls * 0.18);
        g.fillStyle = '#2a2a2a'; g.beginPath(); g.moveTo(lx - ls * 0.09, ly - ls * 0.28); g.lineTo(lx, ly - ls * 0.36); g.lineTo(lx + ls * 0.09, ly - ls * 0.28); g.fill();
        sc.A.lanterns.push([lx, ly - ls * 0.15, ls]);
      }
    }
  },
  animMid(ctx, t, sc) {
    const c = cfg(sc), S = sc.S, L = sc.L, k = L.k;
    if (sc.A.lanterns) for (const [x, y, s] of sc.A.lanterns) { const f = 0.8 + 0.2 * noise1(t * 6, x); glow(ctx, x, y, s * 0.9, '#ffb050', 0.5 * f); glow(ctx, x, y + s * 0.15, s * 0.7, '#ffb050', 0.25 * f, 2, 0.3); }
    if (!c.night) {
      // butterflies
      for (const b of S.bflies) {
        const x = L.cx + (noise1(t * 0.12 * b.sp, b.ph) - 0.5) * sc.w * 1.1;
        const y = L.yF + (noise1(t * 0.15 * b.sp, b.ph + 5) - 0.7) * k * 2.5;
        const s = k * 0.07;
        const fl = Math.abs(Math.sin(t * 14 * b.sp + b.ph));
        ctx.save(); ctx.translate(x, y);
        ctx.fillStyle = b.col; ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = Math.max(0.5, s * 0.06);
        for (const d of [-1, 1]) {
          ctx.beginPath(); ctx.ellipse(d * s * 0.5 * fl, -s * 0.2, s * 0.5 * fl + s * 0.05, s * 0.45, d * 0.3, 0, TAU); ctx.fill(); ctx.stroke();
          ctx.beginPath(); ctx.ellipse(d * s * 0.35 * fl, s * 0.3, s * 0.32 * fl + s * 0.04, s * 0.28, -d * 0.3, 0, TAU); ctx.fill(); ctx.stroke();
        }
        ctx.fillStyle = '#1a1a1a'; ctx.fillRect(-s * 0.05, -s * 0.5, s * 0.1, s * 1.0);
        ctx.restore();
      }
    } else {
      // fireflies
      for (const f of S.flies) {
        const x = L.cx + (noise1(t * 0.08 * f.sp, f.ph) - 0.5) * sc.w * 1.2;
        const y = L.yH + (noise1(t * 0.1 * f.sp, f.ph + 3)) * k * 2.5;
        const a = Math.max(0, Math.sin(t * 2 * f.sp + f.ph));
        glow(ctx, x, y, k * 0.12, '#d8ff70', a * 0.8);
      }
    }
  },
  paintTable(g, sc) {
    const c = cfg(sc);
    const top = planksTex(sc.seed + 31, { base: '#a88a64', light: '#c8a87c', dark: '#6a5038', planks: 5, size: 512, vertical: false, seam: 'rgba(30,20,10,0.6)' });
    const felt = feltTex(sc.seed + 32, '#2f5a32', { size: 256 });
    stdTable(g, sc, {
      top, topScale: 2.2, edge: '#7a6040', bevel: '#fff0d0', light: c.night ? '#ffd090' : '#fffaf0', corner: 0.4,
      tray: felt, rim: '#8a6a44', rimStyle: 'wood', rimTex: woodTex(sc.seed + 33, { w: 256, h: 64, base: '#8a6a44', light: '#a88a5c', dark: '#5a4028' }),
      trayLines: 'rgba(255,255,230,0.12)', gloss: 0,
    });
    // props: lemonade jug + glass, bowl of strawberries
    const L = sc.L, tr = L.tray, s = L.unit * 0.15, free = L.nw - tr.w / 2 - L.rimW;
    if (free > s * 0.5) {
      const x = tr.x - L.rimW - free * 0.5, y = tr.y + tr.h * 0.85;
      blob(g, x, y, s * 0.35, s * 0.08, '#000000', 0.4);
      g.fillStyle = 'rgba(230,240,200,0.35)'; roundRect(g, x - s * 0.18, y - s * 0.6, s * 0.36, s * 0.6, s * 0.06); g.fill();
      g.fillStyle = 'rgba(250,230,120,0.75)'; g.fillRect(x - s * 0.16, y - s * 0.45, s * 0.32, s * 0.43);
      g.fillStyle = '#f0e060'; g.beginPath(); g.arc(x - s * 0.05, y - s * 0.3, s * 0.07, 0, TAU); g.fill();
      g.fillStyle = '#5a9a3a'; g.fillRect(x + s * 0.02, y - s * 0.5, s * 0.04, s * 0.1);
      g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineWidth = s * 0.02; roundRect(g, x - s * 0.18, y - s * 0.6, s * 0.36, s * 0.6, s * 0.06); g.stroke();
      const bx = tr.x + tr.w + L.rimW + free * 0.5, by = y;
      blob(g, bx, by, s * 0.4, s * 0.08, '#000000', 0.4);
      g.fillStyle = lg(g, bx - s * 0.35, 0, bx + s * 0.35, 0, [[0, '#c8c0b0'], [0.5, '#ffffff'], [1, '#b8b0a0']]);
      g.beginPath(); g.moveTo(bx - s * 0.35, by - s * 0.2); g.quadraticCurveTo(bx, by + s * 0.08, bx + s * 0.35, by - s * 0.2); g.closePath(); g.fill();
      for (let i = 0; i < 9; i++) {
        const sx = bx + (i % 4 - 1.5) * s * 0.13 + (i > 3 ? s * 0.06 : 0), sy = by - s * 0.22 - (i > 3 ? s * 0.07 : 0) - (i > 7 ? s * 0.06 : 0);
        g.fillStyle = rg(g, sx - s * 0.02, sy - s * 0.02, 0, s * 0.08, [[0, '#ff6a5a'], [1, '#b0101a']]);
        g.beginPath(); g.moveTo(sx - s * 0.06, sy - s * 0.03); g.quadraticCurveTo(sx, sy + s * 0.1, sx + s * 0.06, sy - s * 0.03); g.quadraticCurveTo(sx, sy - s * 0.07, sx - s * 0.06, sy - s * 0.03); g.fill();
        g.fillStyle = '#3a8a2a'; g.fillRect(sx - s * 0.03, sy - s * 0.05, s * 0.06, s * 0.02);
      }
    }
  },
  paintFront(g, sc) {
    const c = cfg(sc);
    const vg = g.createRadialGradient(sc.L.cx, sc.h * 0.45, Math.min(sc.w, sc.h) * 0.35, sc.L.cx, sc.h * 0.5, Math.hypot(sc.w, sc.h) * 0.65);
    vg.addColorStop(0, 'rgba(0,10,0,0)'); vg.addColorStop(1, c.night ? 'rgba(0,5,15,0.6)' : 'rgba(10,25,5,0.3)');
    g.fillStyle = vg; g.fillRect(0, 0, sc.w, sc.h);
  },
  animFront(ctx, t, sc) {
    // swaying grass blades at the bottom corners
    const c = cfg(sc), L = sc.L, S = sc.S;
    const H = L.unit * 0.16;
    const base = sc.h + 2;
    for (const b of S.blades) {
      const side = b.x < 0.5 ? -1 : 1;
      const u = side < 0 ? b.x * 2 : (b.x - 0.5) * 2;
      const x = side < 0 ? u * sc.w * 0.12 : sc.w - u * sc.w * 0.12;
      const h = H * b.h * (1 - u * 0.5);
      const sw = Math.sin(t * 1.3 + b.ph + x * 0.01) * h * 0.18 + Math.sin(t * 0.4) * h * 0.08;
      ctx.fillStyle = c.night ? mix('#142818', '#24402a', b.c) : mix('#2e6a28', '#7ab84a', b.c);
      ctx.beginPath();
      ctx.moveTo(x - h * 0.03, base);
      ctx.quadraticCurveTo(x + sw * 0.3, base - h * 0.5, x + sw, base - h);
      ctx.quadraticCurveTo(x + sw * 0.3 + h * 0.02, base - h * 0.5, x + h * 0.03, base);
      ctx.fill();
    }
  },
};

function flowerBed(g, sc, c, z, x0, x1, r) {
  const V = sc.V, s = V.s(z), y = V.y(0, z);
  // soil
  g.fillStyle = c.night ? '#1a120c' : '#4a3424'; g.fillRect(x0, y - s * 0.06, x1 - x0, s * 0.12);
  for (let x = x0; x < x1; x += s * 0.05) {
    const kind = noise1(x * 0.013, 11);
    const hgt = s * (0.25 + noise1(x * 0.03, 2) * 0.45);
    g.strokeStyle = c.night ? '#1a301a' : '#3a6a2a'; g.lineWidth = Math.max(0.8, s * 0.012);
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + r.range(-1, 1) * s * 0.03, y - hgt); g.stroke();
    blob(g, x, y - hgt * 0.4, s * 0.06, s * 0.1, c.night ? '#1a2a1a' : '#3a7a30', 0.9, 0.5);
    let col;
    if (kind < 0.3) col = c.night ? '#6a5a8a' : '#9a7ad8'; // lavender
    else if (kind < 0.55) col = c.night ? '#8a4050' : r.pick(['#e83a4a', '#f06a8a', '#f8d0d8']); // roses
    else if (kind < 0.75) col = c.night ? '#8a8a6a' : r.pick(['#f8d030', '#f8f4e8']); // daisies
    else col = c.night ? '#4a4a8a' : '#3a6ae8'; // cornflower
    g.fillStyle = col;
    if (kind < 0.3) { for (let j = 0; j < 5; j++) { g.beginPath(); g.ellipse(x, y - hgt + j * s * 0.03, s * 0.012, s * 0.02, 0, 0, TAU); g.fill(); } }
    else { g.beginPath(); g.arc(x, y - hgt, s * 0.03, 0, TAU); g.fill(); g.fillStyle = 'rgba(255,240,140,0.8)'; g.beginPath(); g.arc(x, y - hgt, s * 0.01, 0, TAU); g.fill(); }
  }
}

function paintHouse(g, sc, c) {
  const V = sc.V, L = sc.L, r = sc.rng, A = sc.A;
  const P = V.p;
  // house facade along the right side, running from Z=9 to Z=4 at X=5
  const X = 3.9, z0 = 5.2, z1 = 13, Hh = 3.4;
  const wall = c.night ? '#4a1a18' : '#9a2a22';
  const q = [P(X, Hh, z1), P(X, Hh, z0), P(X, 0, z0), P(X, 0, z1)];
  // clapboard: horizontal boards in perspective
  poly(g, q); g.fillStyle = wall; g.fill();
  g.save(); poly(g, q); g.clip();
  for (let y = 0; y < Hh; y += 0.18) {
    const a = P(X, y, z1), b = P(X, y, z0);
    g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = Math.max(1, V.s(z0) * 0.008);
    g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke();
    const a2 = P(X, y + 0.02, z1), b2 = P(X, y + 0.02, z0);
    g.strokeStyle = 'rgba(255,200,180,0.12)'; g.beginPath(); g.moveTo(...a2); g.lineTo(...b2); g.stroke();
  }
  g.fillStyle = lg(g, q[0][0], 0, q[1][0], 0, [[0, 'rgba(0,0,0,0.25)'], [1, 'rgba(0,0,0,0)']]); g.fillRect(q[0][0], -sc.m, q[1][0] - q[0][0] + 2, sc.h + 2 * sc.m);
  g.restore();
  // white corner boards & window
  const wq = [P(X, 2.2, 10.2), P(X, 2.2, 8.9), P(X, 1.0, 8.9), P(X, 1.0, 10.2)];
  poly(g, [P(X, 2.32, 10.32), P(X, 2.32, 8.78), P(X, 0.88, 8.78), P(X, 0.88, 10.32)]); g.fillStyle = '#f4f0e8'; g.fill();
  poly(g, wq); g.fillStyle = c.night || c.tod === 'sunset' ? '#ffcf70' : '#5a6a7a'; g.fill();
  if (c.night || c.tod === 'sunset') glow(g, (wq[0][0] + wq[1][0]) / 2, (wq[0][1] + wq[2][1]) / 2, V.s(9.5) * 1.2, '#ffb050', 0.5);
  else { poly(g, [wq[0], P(X, 2.2, 9.8), P(X, 1.0, 9.6), wq[3]]); g.fillStyle = 'rgba(255,255,255,0.25)'; g.fill(); }
  g.strokeStyle = '#f4f0e8'; g.lineWidth = Math.max(1, V.s(9.5) * 0.05);
  g.beginPath(); g.moveTo(...P(X, 1.6, 10.2)); g.lineTo(...P(X, 1.6, 8.9)); g.moveTo(...P(X, 2.2, 9.55)); g.lineTo(...P(X, 1.0, 9.55)); g.stroke();
  // corner board & foundation
  poly(g, [P(X, Hh, z1), P(X, Hh, z1 - 0.15), P(X, 0, z1 - 0.15), P(X, 0, z1)]); g.fillStyle = '#f4f0e8'; g.fill();
  poly(g, [P(X, 0.3, z1), P(X, 0.3, z0), P(X, 0, z0), P(X, 0, z1)]); g.fillStyle = c.night ? '#2a2a30' : '#7a7470'; g.fill();
  // door with steps
  const dq = [P(X, 2.1, 7.6), P(X, 2.1, 6.7), P(X, 0.3, 6.7), P(X, 0.3, 7.6)];
  poly(g, [P(X, 2.2, 7.7), P(X, 2.2, 6.6), P(X, 0.3, 6.6), P(X, 0.3, 7.7)]); g.fillStyle = '#f4f0e8'; g.fill();
  poly(g, dq); g.fillStyle = c.night ? '#1a2a3a' : '#3a5a7a'; g.fill();
  const dl = V.p(X, 2.15, 7.15);
  A.doorLamp = dl;
  // roof overhang
  poly(g, [P(X - 0.6, Hh + 0.05, z1), P(X - 0.6, Hh + 0.05, z0), P(X, Hh + 0.6, z0), P(X, Hh + 0.6, z1)]); g.fillStyle = '#2a2628'; g.fill();
  poly(g, [P(X - 0.6, Hh + 0.05, z1), P(X - 0.6, Hh + 0.05, z0), P(X - 0.6, Hh - 0.05, z0), P(X - 0.6, Hh - 0.05, z1)]); g.fillStyle = '#f4f0e8'; g.fill();
  A.houseHook = P(X - 0.5, Hh - 0.1, 6.2);
  // climbing roses next to the window
  for (let i = 0; i < 60; i++) {
    const z = lerp(10.4, 11.2, r()), y = r() * 2.6;
    const p = P(X - 0.02, y, z), s = V.s(z);
    blob(g, p[0], p[1], s * 0.08, s * 0.08, c.night ? '#1a2a1a' : '#2e5a28', 0.9, 0.5);
    if (r() < 0.4) { g.fillStyle = c.night ? '#6a3040' : r.pick(['#f04a6a', '#f8a0b0']); g.beginPath(); g.arc(p[0], p[1], s * 0.03, 0, TAU); g.fill(); }
  }
  // bench by the house
  const bz = 8.3, bs = V.s(bz);
  const bx = V.x(X - 0.35, bz), by = V.y(0, bz);
  g.fillStyle = '#e8e0d0';
  g.fillRect(bx - bs * 0.25, by - bs * 0.45, bs * 0.25, bs * 0.05);
  g.fillRect(bx - bs * 0.22, by - bs * 0.45, bs * 0.04, bs * 0.45);
}

function paintAppleTree(g, sc, c) {
  const V = sc.V, L = sc.L, r = sc.rng, A = sc.A, k = L.k;
  const z = 6.5, s = V.s(z);
  const tx = V.x(-3.6, z), ty = V.y(0, z);
  blob(g, tx + s * 0.3, ty, s * 1.6, s * 0.25, '#000000', 0.25);
  // trunk & branches
  const bark = c.night ? '#2a2018' : '#5a4030';
  g.fillStyle = lg(g, tx - s * 0.15, 0, tx + s * 0.15, 0, [[0, shade(bark, -0.3)], [0.4, shade(bark, 0.2)], [1, shade(bark, -0.4)]]);
  g.beginPath(); g.moveTo(tx - s * 0.16, ty); g.quadraticCurveTo(tx - s * 0.05, ty - s * 1.0, tx - s * 0.12, ty - s * 1.8); g.lineTo(tx + s * 0.1, ty - s * 1.8); g.quadraticCurveTo(tx + s * 0.06, ty - s * 1.0, tx + s * 0.18, ty); g.fill();
  g.strokeStyle = bark; g.lineCap = 'round';
  for (const [ax, ay, w] of [[-1.3, -3.0, 0.1], [1.4, -3.1, 0.09], [0.2, -3.6, 0.08], [-0.6, -3.4, 0.06], [2.2, -2.6, 0.06]]) {
    g.lineWidth = s * w; g.beginPath(); g.moveTo(tx, ty - s * 1.7); g.quadraticCurveTo(tx + ax * s * 0.3, ty - s * 2.2, tx + ax * s, ty + ay * s * 0.9); g.stroke();
  }
  // canopy: many leaf clusters with light from the sun side
  const cx = tx + s * 0.2, cy = ty - s * 3.1, R = s * 2.1;
  A.tree = { x: cx, y: cy, r: R };
  const leafD = c.night ? '#0e2014' : '#2a5224', leafL = c.night ? '#2a4030' : c.tod === 'golden' || c.tod === 'sunset' ? '#9ab040' : '#78b048';
  for (let i = 0; i < 160; i++) {
    const a = r() * TAU, d = Math.sqrt(r());
    const x = cx + Math.cos(a) * d * R * 1.25, y = cy + Math.sin(a) * d * R * 0.75;
    const lit = clamp(0.5 - (x - cx) / (R * 2.5) * (c.sun[0] < 0.5 ? 1 : -1) - (y - cy) / (R * 2), 0, 1);
    blob(g, x, y, s * r.range(0.25, 0.45), s * r.range(0.2, 0.36), mix(leafD, leafL, lit * r.range(0.6, 1.1)), 1, 0.2);
  }
  // leaf texture detail
  for (let i = 0; i < 1400; i++) {
    const a = r() * TAU, d = Math.sqrt(r());
    const x = cx + Math.cos(a) * d * R * 1.22, y = cy + Math.sin(a) * d * R * 0.74;
    const lit = clamp(0.5 - (x - cx) / (R * 2.5) * (c.sun[0] < 0.5 ? 1 : -1) - (y - cy) / (R * 2), 0, 1);
    g.fillStyle = rgba(mix(shade(leafD, -0.2), shade(leafL, 0.25), lit * r.range(0.5, 1.2)), 0.75);
    const a2 = r() * TAU, ls = s * r.range(0.03, 0.05);
    g.beginPath(); g.ellipse(x, y, ls, ls * 0.45, a2, 0, TAU); g.fill();
  }
  // apples
  for (let i = 0; i < 26; i++) {
    const a = r() * TAU, d = Math.sqrt(r()) * 0.9;
    const x = cx + Math.cos(a) * d * R * 1.15, y = cy + Math.sin(a) * d * R * 0.7 + s * 0.2;
    const ar = s * 0.07;
    g.fillStyle = rg(g, x - ar * 0.3, y - ar * 0.3, 0, ar * 1.2, [[0, c.night ? '#8a4040' : '#ff8a6a'], [0.5, c.night ? '#5a1a1a' : '#d8282a'], [1, c.night ? '#2a0a0a' : '#7a1010']]);
    g.beginPath(); g.arc(x, y, ar, 0, TAU); g.fill();
  }
  A.treeHook = [cx + R * 0.7, cy + R * 0.45];
  // apples on the grass
  for (let i = 0; i < 5; i++) { const p = V.p(-3.6 + r.range(-1, 1.5), 0, z + r.range(-0.8, 0.5)); g.fillStyle = c.night ? '#5a1a1a' : '#c82020'; g.beginPath(); g.arc(p[0], p[1] - s * 0.04, s * 0.05, 0, TAU); g.fill(); }
  void k;
}
