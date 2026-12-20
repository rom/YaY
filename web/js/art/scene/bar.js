// Scene: pub – wood panelling, back bar with bottles, beer taps, neon signs, dartboard, patrons at the bar.
import {
  TAU, clamp, lerp, rgba, mix, shade, lg, rg, poly, roundRect, glow, blob, noise1, flicker, makeRng, makeCanvas,
  patternTex, planksTex, woodTex, brickTex, feltTex, fabricTex, box, pendant, seated, drink, bottle, neonSign,
  label, paintQuad, wallTex,
} from './common.js';
import { roomShell, wallRect, sideQuad, stdTable } from './base.js';

const VAR = [
  { mood: 'evening', wall: '#6a2a22', neon: ['#ff4a6a', '#40e0ff'], amb: '#b8a49a', patrons: 3 },
  { mood: 'busy', wall: '#2a4a3a', neon: ['#ffb030', '#ff4a8a'], amb: '#a89890', patrons: 6 },
  { mood: 'sports', wall: '#3a3048', neon: ['#40ff80', '#ffe040'], amb: '#9a96a8', patrons: 5, tv: true },
  { mood: 'rainy', wall: '#4a3a2a', neon: ['#ff6a30', '#a060ff'], amb: '#9a9aa8', patrons: 4, rain: true },
  { mood: 'late', wall: '#1e2a3a', neon: ['#ff40c0', '#40a0ff'], amb: '#6a6a88', patrons: 2 },
];
function cfg(sc) {
  const v = VAR[sc.variant];
  return Object.assign({}, v, { night: true, amb: sc.night ? mix(v.amb, '#404060', 0.4) : v.amb });
}

export default {
  room: () => ({ W: 9, Hc: 2.9, D: 6.8, E: 1.15, kf: 0.2 }),
  palette(sc) {
    const c = cfg(sc);
    return { felt: '#5a1c1c', wood: '#3a2010', light: '#ffb870', ambient: c.amb, accent: c.neon[0] };
  },
  setup(sc) {
    const r = makeRng(sc.seed + 5);
    sc.S.glints = Array.from({ length: 10 }, () => ({ p: r(), sp: r.range(0.05, 0.12), row: r.int(0, 2), ph: r() * TAU }));
    sc.S.pat = Array.from({ length: 6 }, () => ({ ph: r() * TAU, sp: r.range(0.6, 1.4), drink: r.range(5, 14) }));
  },
  paintBack(g, sc) {
    const c = cfg(sc), L = sc.L, V = sc.V, r = sc.rng, A = sc.A;
    const { W, D, Hc, k } = L;
    const P = V.p;
    const floor = planksTex(sc.seed + 1, { base: '#4a2c18', light: '#6a4224', dark: '#24140a', planks: 7, size: 768 });
    const brick = brickTex(sc.seed + 2, { size: 512, colors: ['#6a3424', '#7a3c28', '#5a2c1e', '#844430'], mortar: '#4a3a30' });
    const ceil = planksTex(sc.seed + 3, { base: '#2a1a10', light: '#3a2414', dark: '#140a04', planks: 5, size: 512 });
    roomShell(g, sc, {
      wall: c.wall, wallTex: brick, wallMpp: 2.2 / 512, sideTex: brick, sideMpp: 2.2 / 512, floor: '#3a2414', floorTex: floor, floorMpp: 1.8 / 768,
      ceil: '#2a1a10', ceilTex: ceil, ceilMpp: 1.4 / 512, ao: 0.5,
    });
    // ceiling beams
    for (const Z of [2.2, 3.4, 4.6, 5.8]) {
      const a = P(-W / 2, Hc, Z), b = P(W / 2, Hc, Z), a2 = P(-W / 2, Hc - 0.18, Z), b2 = P(W / 2, Hc - 0.18, Z);
      poly(g, [a, b, b2, a2]); g.fillStyle = '#24140a'; g.fill();
      g.fillStyle = 'rgba(255,200,140,0.08)'; g.fillRect(a2[0], a2[1] - 2, b2[0] - a2[0], 2);
    }
    // wood panelling (lower 1.25 m) on all walls
    const panelH = 1.25;
    const pw = woodTex(sc.seed + 4, { w: 256, h: 256, base: '#4a2812', light: '#6a3a1c', dark: '#2a1408', rings: 4 });
    const pr = wallRect(V, -W / 2, 0, W / 2, panelH, D);
    const pp = g.createPattern(pw, 'repeat'); pp.setTransform(new DOMMatrix([0, k / 256, k / 256, 0, pr.x, pr.y]));
    g.fillStyle = pp; g.fillRect(pr.x, pr.y, pr.w, pr.h);
    for (let X = -W / 2; X < W / 2; X += 0.6) {
      const q = wallRect(V, X + 0.07, 0.15, X + 0.53, panelH - 0.15, D);
      g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(q.x, q.y, q.w, k * 0.015); g.fillRect(q.x, q.y, k * 0.015, q.h);
      g.fillStyle = 'rgba(255,220,180,0.1)'; g.fillRect(q.x, q.y + q.h - k * 0.012, q.w, k * 0.012); g.fillRect(q.x + q.w - k * 0.012, q.y, k * 0.012, q.h);
    }
    g.fillStyle = '#2a160a'; g.fillRect(pr.x, pr.y - k * 0.05, pr.w, k * 0.06);
    for (const side of [-1, 1]) {
      const X = side * W / 2, xe = side < 0 ? -sc.m : sc.w + sc.m;
      const zE = Math.max(0.1, (X * V.f) / (xe - V.cx));
      g.save(); poly(g, [P(X, panelH, D), P(X, 0, D), P(X, 0, zE), P(X, panelH, zE)]); g.clip();
      wallTex(g, V, pw, 1 / 256, { X, zFar: D, xEnd: xe });
      g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(-sc.m, -sc.m, sc.w + 2 * sc.m, sc.h + 2 * sc.m);
      g.restore();
      g.strokeStyle = '#1a0c04'; g.lineWidth = Math.max(1, k * 0.05);
      g.beginPath(); g.moveTo(...P(X, panelH, D)); g.lineTo(...P(X, panelH, zE)); g.stroke();
    }
    // ---------------- back bar: mirror + bottle shelves
    const bb = wallRect(V, -3.3, 1.05, 3.3, 2.55, D - 0.05);
    g.fillStyle = '#1a120c'; g.fillRect(bb.x - k * 0.08, bb.y - k * 0.12, bb.w + k * 0.16, bb.h + k * 0.12);
    g.fillStyle = lg(g, 0, bb.y, 0, bb.y + bb.h, [[0, '#2a2a30'], [0.5, '#3a3840'], [1, '#18161a']]);
    g.fillRect(bb.x, bb.y, bb.w, bb.h);
    // mirror reflections (soft vertical streaks)
    g.fillStyle = lg(g, bb.x, 0, bb.x + bb.w, 0, [[0, 'rgba(255,255,255,0.0)'], [0.3, 'rgba(255,255,255,0.08)'], [0.32, 'rgba(255,255,255,0.0)'], [0.7, 'rgba(255,255,255,0.05)'], [0.73, 'rgba(255,255,255,0)']]);
    g.fillRect(bb.x, bb.y, bb.w, bb.h);
    // name over the bar
    label(g, 'The Rolling Dice', bb.x + bb.w / 2, bb.y - k * 0.32, k * 0.22, { color: '#e8c060', font: 'Georgia, serif', italic: true, weight: 'bold', glow: 'rgba(255,190,80,0.5)', blur: 0.25 });
    const shelves = [1.32, 1.72, 2.12];
    A.shelfY = [];
    shelves.forEach((Y, si) => {
      const z = D - 0.2, s = V.s(z);
      const y = V.y(Y, z);
      A.shelfY.push([y, V.x(-3.2, z), V.x(3.2, z), s]);
      // LED glow under shelf
      glow(g, V.x(0, z), y - s * 0.02, bb.w * 0.6, '#ffb060', 0.12, 2, 0.08);
      let x = V.x(-3.15, z);
      while (x < V.x(3.15, z)) {
        const h = s * r.range(0.26, 0.36);
        const col = r.pick(['#3a6a2a', '#6a3a12', '#c8a050', '#2a2a6a', '#8a1a1a', '#d8d8d0', '#4a2a10', '#a8d0e0', '#2a4a2a', '#e8b030']);
        bottle(g, x + h * 0.14, y, h, col, { labelColor: r.pick(['#e8dcc0', '#1a1a1a', '#c8302a', '#f0e8d0']), cap: r.pick(['#c8a040', '#2a2a2a', '#8a1a1a', '#d8d8d8']) });
        // backlight rim
        g.fillStyle = 'rgba(255,190,110,0.25)'; g.fillRect(x + h * 0.14 - h * 0.12, y - h * 0.6, h * 0.02, h * 0.55);
        x += h * r.range(0.3, 0.38);
      }
      box(g, V, -3.25, 3.25, Y - 0.03, Y, z - 0.12, D - 0.05, { front: '#5a3a1e', top: '#6a4422', bottom: '#2a1a0c' });
    });
    // ---------------- neon signs on the back wall (left & right above panelling)
    A.neon = [];
    const n1 = neonSign('Yatzy', c.neon[0], Math.round(k * 0.3));
    const n2 = neonSign(c.mood === 'sports' ? 'GOAL!' : 'Open', c.neon[1], Math.round(k * 0.22), { font: 'Arial, sans-serif' });
    const s1 = wallRect(V, -4.3, 1.7, -3.45, 2.45, D), s2 = wallRect(V, 3.45, 1.75, 4.3, 2.35, D);
    A.neon.push({ c: n1, x: s1.x + s1.w / 2, y: s1.y + s1.h / 2, w: s1.w * 1.25, col: c.neon[0], seed: 1 });
    A.neon.push({ c: n2, x: s2.x + s2.w / 2, y: s2.y + s2.h / 2, w: s2.w * 1.1, col: c.neon[1], seed: 2 });
    // neon backing board
    for (const n of A.neon) { g.fillStyle = 'rgba(0,0,0,0.35)'; roundRect(g, n.x - n.w * 0.45, n.y - n.w * 0.22, n.w * 0.9, n.w * 0.44, k * 0.03); g.fill(); }
    // ---------------- dartboard on the right wall
    const dq = sideQuad(V, W / 2, 4.3, 5.1, 1.45, 2.2);
    paintQuad(g, dq, (q, w, h) => {
      const cx = w / 2, cy = h / 2, R = Math.min(w, h) * 0.46;
      q.fillStyle = '#1a1a1a'; q.beginPath(); q.arc(cx, cy, R, 0, TAU); q.fill();
      for (let i = 0; i < 20; i++) {
        const a0 = ((i - 0.5) / 20) * TAU, a1 = ((i + 0.5) / 20) * TAU;
        for (const [r0, r1, cA, cB] of [[0.1, 0.62, '#f0e6c8', '#1a1a1a'], [0.62, 0.68, '#c82020', '#208a30'], [0.68, 0.95, '#f0e6c8', '#1a1a1a'], [0.95, 1.0, '#c82020', '#208a30']]) {
          q.fillStyle = i % 2 ? cA : cB;
          q.beginPath(); q.arc(cx, cy, R * r1 * 0.85, a0, a1); q.arc(cx, cy, R * r0 * 0.85, a1, a0, true); q.closePath(); q.fill();
        }
      }
      q.fillStyle = '#208a30'; q.beginPath(); q.arc(cx, cy, R * 0.09, 0, TAU); q.fill();
      q.fillStyle = '#c82020'; q.beginPath(); q.arc(cx, cy, R * 0.045, 0, TAU); q.fill();
      q.strokeStyle = '#c8c8c8'; q.lineWidth = 1;
      for (let i = 0; i < 3; i++) { const a = i * 2.1 + 0.4, d = R * (0.2 + i * 0.2); q.beginPath(); q.moveTo(cx + Math.cos(a) * d, cy + Math.sin(a) * d); q.lineTo(cx + Math.cos(a) * d - R * 0.25, cy + Math.sin(a) * d - R * 0.05); q.stroke(); q.fillStyle = ['#e03030', '#3060e0', '#e0c030'][i]; q.fillRect(cx + Math.cos(a) * d - R * 0.3, cy + Math.sin(a) * d - R * 0.08, R * 0.08, R * 0.06); }
    });
    // framed old photos & a chalk board on the left wall
    const cq = sideQuad(V, -W / 2, 4.6, 5.9, 1.4, 2.4);
    paintQuad(g, cq, (q, w, h) => {
      q.fillStyle = '#5a3a1e'; q.fillRect(0, 0, w, h);
      q.fillStyle = '#1e2422'; q.fillRect(w * 0.06, h * 0.06, w * 0.88, h * 0.88);
      const ch = { color: '#f0eee6', font: '"Comic Sans MS", "Segoe Print", cursive' };
      label(q, 'QUIZ NIGHT', w / 2, h * 0.22, h * 0.13, ch);
      label(q, 'Thursday 8pm', w / 2, h * 0.42, h * 0.09, ch);
      label(q, 'Dice league', w / 2, h * 0.62, h * 0.09, Object.assign({}, ch, { color: '#f4d06a' }));
      label(q, 'Yatzy · Fri', w / 2, h * 0.8, h * 0.09, ch);
    });
    // TV for sports night
    if (c.tv) {
      const tq = sideQuad(V, -W / 2, 3.0, 4.1, 1.8, 2.45);
      A.tv = tq;
      paintQuad(g, tq, (q, w, h) => { q.fillStyle = '#111'; q.fillRect(0, 0, w, h); });
    }
    // rainy window on the left wall
    if (c.rain) {
      const wq = sideQuad(V, -W / 2, 2.6, 3.9, 1.35, 2.5);
      A.rainWin = wq;
      paintQuad(g, wq, (q, w, h) => {
        q.fillStyle = lg(q, 0, 0, 0, h, [[0, '#0a1020'], [1, '#1a2438']]); q.fillRect(0, 0, w, h);
        for (let i = 0; i < 14; i++) glow(q, (i / 14) * w, h * (0.5 + 0.4 * ((i * 7) % 5) / 5), w * 0.08, ['#ffb050', '#ff5050', '#80c0ff'][i % 3], 0.5);
        q.strokeStyle = '#2a160a'; q.lineWidth = w * 0.04; q.strokeRect(0, 0, w, h); q.beginPath(); q.moveTo(w / 2, 0); q.lineTo(w / 2, h); q.stroke();
      });
    }
    // lighting
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = rg(g, L.cx, V.y(1.6, D), k, Math.hypot(sc.w, sc.h) * 0.6, [[0, '#ffffff'], [0.45, '#d8ccc4'], [1, '#6a5a54']]);
    g.fillRect(-sc.m, -sc.m, sc.w + 2 * sc.m, sc.h + 2 * sc.m);
    g.fillStyle = c.amb; g.fillRect(-sc.m, -sc.m, sc.w + 2 * sc.m, sc.h + 2 * sc.m);
    g.globalCompositeOperation = 'source-over';
    // warm back-bar glow & bottles re-lit
    glow(g, bb.x + bb.w / 2, bb.y + bb.h * 0.6, bb.w * 0.7, '#ff9a40', 0.28, 2, 0.4);
    // neon glow spill on walls
    for (const n of A.neon) glow(g, n.x, n.y, n.w * 1.1, n.col, 0.22);
    // wall sconces
    for (const X of [-4.0, 4.0]) {
      const p = P(X, 2.55, D); glow(g, p[0], p[1], k * 1.0, '#ffb060', 0.35, 2, 1.4);
      g.fillStyle = '#c8903a'; g.fillRect(p[0] - k * 0.05, p[1] - k * 0.02, k * 0.1, k * 0.06);
      g.fillStyle = '#fff0c8'; g.beginPath(); g.ellipse(p[0], p[1] - k * 0.06, k * 0.06, k * 0.08, 0, 0, TAU); g.fill();
    }
    // floor reflections of the back bar
    g.save(); g.globalCompositeOperation = 'lighter';
    g.fillStyle = lg(g, 0, L.yF, 0, L.yF + k * 1.6, [[0, 'rgba(255,160,80,0.14)'], [1, 'rgba(255,160,80,0)']]);
    g.fillRect(bb.x, L.yF, bb.w, k * 1.6);
    g.restore();
  },
  animBack(ctx, t, sc) {
    const c = cfg(sc), A = sc.A, L = sc.L, k = L.k;
    // neon flicker
    A.neon.forEach((n, i) => {
      let a = 0.85 + 0.15 * Math.sin(t * 50 + i);
      const fl = noise1(t * 3 + i * 10, i);
      if (i === 1 && fl > 0.82) a *= 0.25 + 0.5 * noise1(t * 40, 3); // a buzzy flickering sign
      const s = n.w / n.c.w;
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = a;
      ctx.drawImage(n.c.canvas, n.x - n.w / 2, n.y - n.c.h * s / 2, n.w, n.c.h * s);
      ctx.restore();
      glow(ctx, n.x, n.y, n.w * 0.7, n.col, 0.12 * a);
    });
    // bottle glints travelling along shelves
    for (const gl of sc.S.glints) {
      const [y, x0, x1, s] = A.shelfY[gl.row];
      const p = (gl.p + t * gl.sp) % 1;
      const x = lerp(x0, x1, p);
      const a = Math.max(0, Math.sin(t * 1.3 + gl.ph)) * 0.8;
      glow(ctx, x, y - s * 0.2, s * 0.05, '#fff6e0', a);
      ctx.fillStyle = rgba('#ffffff', a * 0.8); ctx.fillRect(x - 0.5, y - s * 0.28, 1.2, s * 0.15);
    }
    // TV
    if (A.tv) {
      const q = A.tv;
      ctx.save();
      poly(ctx, q); ctx.clip();
      const minX = Math.min(q[0][0], q[3][0]), maxX = Math.max(q[1][0], q[2][0]);
      const minY = Math.min(q[0][1], q[1][1]), maxY = Math.max(q[2][1], q[3][1]);
      const w = maxX - minX, h = maxY - minY;
      ctx.fillStyle = '#2a8a3a'; ctx.fillRect(minX, minY, w, h);
      ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 1;
      ctx.strokeRect(minX + w * 0.1, minY + h * 0.2, w * 0.8, h * 0.6);
      ctx.beginPath(); ctx.moveTo(minX + w * 0.5, minY + h * 0.2); ctx.lineTo(minX + w * 0.5, minY + h * 0.8); ctx.stroke();
      for (let i = 0; i < 8; i++) { ctx.fillStyle = i < 4 ? '#e03030' : '#f0f0f0'; ctx.fillRect(minX + w * noise1(t * 0.4 + i * 9, i), minY + h * (0.25 + 0.5 * noise1(t * 0.3 + i * 5, i + 3)), 2, 3); }
      ctx.restore();
      glow(ctx, (q[0][0] + q[2][0]) / 2, (q[0][1] + q[2][1]) / 2, k * 0.9, '#60c0ff', 0.2 + 0.05 * Math.sin(t * 7));
    }
    if (A.rainWin) {
      const q = A.rainWin;
      ctx.save(); poly(ctx, q); ctx.clip();
      ctx.strokeStyle = 'rgba(180,200,230,0.4)'; ctx.lineWidth = 1; ctx.beginPath();
      const minX = Math.min(q[0][0], q[3][0]), maxX = Math.max(q[1][0], q[2][0]);
      for (let i = 0; i < 30; i++) { const x = lerp(minX, maxX, noise1(i * 3.7, 2)), y = lerp(q[0][1], q[3][1], (i * 0.13 + t * 0.8) % 1); ctx.moveTo(x, y); ctx.lineTo(x - 1, y + k * 0.1); }
      ctx.stroke(); ctx.restore();
    }
  },
  paintMid(g, sc) {
    const c = cfg(sc), L = sc.L, V = sc.V, r = sc.rng, A = sc.A, D = L.D, k = L.k;
    const P = V.p;
    // ---------------- the bar counter
    const z0 = D - 1.75, z1 = D - 1.05;
    const wood = woodTex(sc.seed + 11, { w: 512, h: 128, base: '#4a2410', light: '#6a3418', dark: '#200c04', rings: 5 });
    box(g, V, -3.4, 3.4, 0, 1.08, z0, z1, {
      front: (gg, pts) => {
        poly(gg, pts);
        const p = gg.createPattern(wood, 'repeat'); gg.fillStyle = p; gg.fill();
        const x0 = pts[0][0], x1 = pts[1][0], y0 = pts[0][1], y1 = pts[2][1];
        // raised panels
        const n = 8;
        for (let i = 0; i < n; i++) {
          const px = lerp(x0, x1, (i + 0.12) / n), pw = (x1 - x0) / n * 0.76;
          gg.fillStyle = 'rgba(0,0,0,0.3)'; gg.fillRect(px, y0 + (y1 - y0) * 0.18, pw, (y1 - y0) * 0.6);
          gg.fillStyle = 'rgba(255,210,160,0.08)'; gg.fillRect(px + 2, y0 + (y1 - y0) * 0.18 + 2, pw - 4, (y1 - y0) * 0.6 - 4);
        }
        gg.fillStyle = lg(gg, 0, y0, 0, y1, [[0, 'rgba(0,0,0,0.5)'], [0.2, 'rgba(0,0,0,0)'], [0.85, 'rgba(0,0,0,0.25)'], [1, 'rgba(0,0,0,0.6)']]);
        gg.fillRect(x0, y0, x1 - x0, y1 - y0);
      },
      side: '#1a0a04', top: '#2a1408',
    });
    // counter top (glossy, thick)
    box(g, V, -3.5, 3.5, 1.08, 1.14, z0 - 0.08, z1, {
      front: (gg, pts) => { poly(gg, pts); gg.fillStyle = lg(gg, 0, pts[0][1], 0, pts[2][1], [[0, '#a8683a'], [1, '#4a2410']]); gg.fill(); },
      top: (gg, pts) => { poly(gg, pts); gg.fillStyle = lg(gg, 0, pts[0][1], 0, pts[2][1], [[0, '#3a1c0c'], [1, '#6a3a1c']]); gg.fill(); },
      side: '#2a1408',
    });
    // brass foot rail
    const fy = V.y(0.2, z0 - 0.15), fx0 = V.x(-3.4, z0 - 0.15), fx1 = V.x(3.4, z0 - 0.15);
    g.fillStyle = lg(g, 0, fy - k * 0.03, 0, fy + k * 0.03, [[0, '#fff0b0'], [0.4, '#c8983a'], [1, '#5a3a10']]);
    g.fillRect(fx0, fy - k * 0.025, fx1 - fx0, k * 0.05);
    // beer taps
    const tz = z0 + 0.2, ts = V.s(tz), ty = V.y(1.14, tz);
    const tapX = [-0.6, -0.3, 0.0, 0.3, 0.6];
    g.fillStyle = lg(g, 0, ty - ts * 0.3, 0, ty, [[0, '#f8e8a0'], [0.5, '#c89838'], [1, '#6a4a14']]);
    g.fillRect(V.x(-0.75, tz), ty - ts * 0.32, V.x(0.75, tz) - V.x(-0.75, tz), ts * 0.06);
    tapX.forEach((X, i) => {
      const x = V.x(X, tz);
      g.fillStyle = lg(g, x - ts * 0.03, 0, x + ts * 0.03, 0, [[0, '#6a4a14'], [0.5, '#fff0b0'], [1, '#6a4a14']]);
      g.fillRect(x - ts * 0.025, ty - ts * 0.32, ts * 0.05, ts * 0.32);
      const hc = ['#c82020', '#1a1a1a', '#2a6a3a', '#e8c040', '#2a4a8a'][i];
      g.fillStyle = lg(g, x - ts * 0.03, 0, x + ts * 0.03, 0, [[0, shade(hc, -0.4)], [0.5, shade(hc, 0.3)], [1, shade(hc, -0.4)]]);
      roundRect(g, x - ts * 0.03, ty - ts * 0.62, ts * 0.06, ts * 0.28, ts * 0.02); g.fill();
      g.fillStyle = '#f0e8d0'; g.fillRect(x - ts * 0.025, ty - ts * 0.56, ts * 0.05, ts * 0.07);
    });
    // glasses on the counter
    for (const X of [-2.6, -2.2, 1.6, 2.5]) drink(g, V.x(X, z0 + 0.1), V.y(1.14, z0 + 0.1), V.s(z0 + 0.1) * 0.2, r.pick(['beer', 'tumbler', 'wine']), r.pick(['#d89a2a', '#3a1a0a', '#8a1a2a', '#c8a050']));
    // stools + patrons (patrons are animated in animMid)
    A.patrons = [];
    const n = c.patrons;
    const slots = [-2.7, -1.6, -0.5, 0.6, 1.7, 2.8];
    const pick = slots.slice().sort(() => r() - 0.5).slice(0, n).sort((a, b) => a - b);
    const sz = z0 - 0.45, ss = V.s(sz);
    for (const X of slots) {
      const x = V.x(X, sz), y = V.y(0, sz);
      blob(g, x, y, ss * 0.25, ss * 0.04, '#000000', 0.5);
      g.strokeStyle = '#1a1a1a'; g.lineWidth = Math.max(1, ss * 0.02);
      g.beginPath(); g.moveTo(x - ss * 0.15, y); g.lineTo(x - ss * 0.1, y - ss * 0.72); g.moveTo(x + ss * 0.15, y); g.lineTo(x + ss * 0.1, y - ss * 0.72); g.stroke();
      g.beginPath(); g.moveTo(x - ss * 0.13, y - ss * 0.3); g.lineTo(x + ss * 0.13, y - ss * 0.3); g.stroke();
      g.fillStyle = lg(g, x - ss * 0.18, 0, x + ss * 0.18, 0, [[0, '#4a1a12'], [0.5, '#8a3a24'], [1, '#3a120a']]);
      g.beginPath(); g.ellipse(x, y - ss * 0.74, ss * 0.18, ss * 0.05, 0, 0, TAU); g.fill();
      g.fillRect(x - ss * 0.18, y - ss * 0.74, ss * 0.36, ss * 0.04);
      if (pick.includes(X)) A.patrons.push({ x, y: y - ss * 0.76, s: ss, hair: r.int(0, 3), col: r.pick(['#1a1418', '#141a20', '#201814', '#18141c']) });
    }
    // pendant lamps above the bar
    A.pend = [];
    for (const X of [-2.4, -0.8, 0.8, 2.4]) {
      const z = z0 + 0.3, s = V.s(z), x = V.x(X, z), y = V.y(2.15, z);
      pendant(g, x, y, s, { style: 'industrial', color: '#2a5a3a', on: true, top: V.y(L.Hc, z), glowA: 0.4, w: 0.18 });
      glow(g, x, V.y(1.14, z), s * 0.7, '#ffb060', 0.3, 2, 0.3);
      A.pend.push([x, y, s]);
    }
  },
  animMid(ctx, t, sc) {
    const S = sc.S, A = sc.A;
    A.patrons.forEach((p, i) => {
      const st = S.pat[i % S.pat.length];
      const bob = Math.sin(t * st.sp + st.ph) * p.s * 0.012;
      const lean = Math.sin(t * 0.3 * st.sp + st.ph) * 0.5;
      seated(ctx, p.x, p.y, p.s, { color: p.col, hair: p.hair, bob, lean, wide: 0.21, rim: 'rgba(255,170,90,0.55)' });
      // occasional sip: arm raised with a glass
      const cyc = (t + st.ph * 3) % st.drink;
      if (cyc < 1.6) {
        const a = Math.sin((cyc / 1.6) * Math.PI);
        ctx.strokeStyle = p.col; ctx.lineWidth = p.s * 0.06; ctx.lineCap = 'round';
        const sx = p.x + p.s * 0.17, sy = p.y - p.s * 0.52 + bob;
        const hx = sx + p.s * 0.05, hy = sy + p.s * 0.25 - a * p.s * 0.45;
        ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(hx, hy); ctx.stroke();
        ctx.fillStyle = 'rgba(220,160,60,0.8)'; ctx.fillRect(hx - p.s * 0.03, hy - p.s * 0.1, p.s * 0.06, p.s * 0.1);
      }
    });
    for (const [x, y, s] of A.pend) glow(ctx, x, y + s * 0.02, s * 0.25, '#fff0c0', 0.2 + 0.04 * Math.sin(t * 3 + x));
  },
  paintTable(g, sc) {
    const c = cfg(sc);
    const top = woodTex(sc.seed + 31, { w: 512, h: 256, base: '#4a2410', light: '#6a3818', dark: '#1a0a02', rings: 9 });
    const felt = feltTex(sc.seed + 32, sc.variant === 2 ? '#1e4a2a' : '#5a1c1c', { size: 256 });
    stdTable(g, sc, {
      top, topScale: 1.4, edge: '#2a1206', bevel: '#ffc890', light: '#ffc888', corner: 0.5, gloss: 1,
      tray: felt, rim: '#2a1408', rimStyle: 'leather', trayLines: 'rgba(255,220,160,0.12)',
    });
    const L = sc.L, tr = L.tray, s = L.unit * 0.17, free = L.nw - tr.w / 2 - L.rimW;
    if (free > s * 0.45) {
      const x = tr.x - L.rimW - free * 0.5, y = tr.y + tr.h * 0.85;
      // beer mat + pint
      g.fillStyle = '#e8dcc0'; g.beginPath(); g.ellipse(x, y, s * 0.32, s * 0.1, 0, 0, TAU); g.fill();
      g.strokeStyle = '#a83a2a'; g.lineWidth = s * 0.015; g.beginPath(); g.ellipse(x, y, s * 0.26, s * 0.075, 0, 0, TAU); g.stroke();
      drink(g, x, y, s * 0.9, 'beer', '#c8781a', '#ffe0b0');
      // peanuts bowl
      const bx = tr.x + tr.w + L.rimW + free * 0.5;
      blob(g, bx, y, s * 0.4, s * 0.09, '#000000', 0.45);
      g.fillStyle = lg(g, bx - s * 0.3, 0, bx + s * 0.3, 0, [[0, '#6a3a1a'], [0.5, '#a86a3a'], [1, '#4a2a10']]);
      g.beginPath(); g.moveTo(bx - s * 0.3, y - s * 0.12); g.quadraticCurveTo(bx, y + s * 0.1, bx + s * 0.3, y - s * 0.12); g.closePath(); g.fill();
      for (let i = 0; i < 14; i++) { g.fillStyle = i % 2 ? '#d8a868' : '#c89050'; g.beginPath(); g.ellipse(bx + (noise1(i * 3.1, 1) - 0.5) * s * 0.45, y - s * 0.13 - noise1(i * 1.7, 2) * s * 0.06, s * 0.035, s * 0.022, i, 0, TAU); g.fill(); }
    }
  },
  paintFront(g, sc) {
    const vg = g.createRadialGradient(sc.L.cx, sc.h * 0.45, Math.min(sc.w, sc.h) * 0.3, sc.L.cx, sc.h * 0.5, Math.hypot(sc.w, sc.h) * 0.62);
    vg.addColorStop(0, 'rgba(20,8,0,0)'); vg.addColorStop(1, 'rgba(12,4,0,0.62)');
    g.fillStyle = vg; g.fillRect(0, 0, sc.w, sc.h);
  },
  animFront(ctx, t, sc) {
    // drifting haze in the warm light
    const L = sc.L, k = L.k;
    for (let i = 0; i < 4; i++) {
      const x = L.cx + Math.sin(t * 0.05 + i * 2) * sc.w * 0.4, y = L.yF - k * (0.6 + i * 0.3) + Math.sin(t * 0.07 + i) * k * 0.2;
      glow(ctx, x, y, k * 2.2, '#ffb080', 0.035, 1.5);
    }
  },
};
