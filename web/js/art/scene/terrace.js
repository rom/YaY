// Scene: rooftop terrace – city panorama, glass railing, pool with glints, palms, lanterns, sunset / night sky.
import {
  TAU, clamp, lerp, rgba, mix, shade, lg, rg, poly, roundRect, glow, blob, noise1, makeRng, makeCanvas, makeNoise,
  planksTex, woodTex, feltTex, fabricTex, skyGrad, stars, moon, cloud, skyline, plant, drink, candle, flame, floorTex, box, label,
} from './common.js';
import { stdTable } from './base.js';

const VAR = [
  { tod: 'day', amb: '#ffffff', sun: [0.78, 0.18], lights: false },
  { tod: 'golden', amb: '#ffefd8', sun: [0.2, 0.42], lights: false },
  { tod: 'sunset', amb: '#f0c0b0', sun: [0.62, 0.78], lights: true },
  { tod: 'dusk', amb: '#a09ab8', sun: [0.3, 0.95], lights: true },
  { tod: 'night', amb: '#6a6a90', sun: [0.25, 0.2], lights: true },
];
function cfg(sc) { const v = VAR[sc.variant]; const night = sc.night || v.tod === 'night'; return Object.assign({}, v, { tod: sc.night ? 'night' : v.tod, night, amb: sc.night ? '#646690' : v.amb, lights: v.lights || sc.night }); }

export default {
  room: () => ({ W: 30, Hc: 8, D: 30, E: 1.15, kf: 0.06 }),
  palette(sc) { const c = cfg(sc); return { felt: '#1e3a5a', wood: '#a0703e', light: c.night ? '#ffd090' : '#fff2dc', ambient: c.amb, accent: '#ff9a5a' }; },
  setup(sc) {
    const r = makeRng(sc.seed + 21);
    sc.S.tw = Array.from({ length: 80 }, () => ({ u: r(), v: r(), ph: r() * TAU, sp: r.range(0.3, 1.5), c: r.pick(['#ffd890', '#fff0d0', '#a0d0ff', '#ff9a60']) }));
    sc.S.glints = Array.from({ length: 40 }, () => ({ u: r(), v: r(), ph: r() * TAU, sp: r.range(1, 3) }));
    sc.S.clouds = Array.from({ length: 4 }, () => ({ x: r(), y: r.range(0.08, 0.4), w: r.range(0.15, 0.3), sp: r.range(0.004, 0.01), seed: r.int(1, 1e6) }));
    sc.S.birds = Array.from({ length: 4 }, () => ({ p: r(), y: r.range(0.1, 0.35), sp: r.range(0.015, 0.03), ph: r() * TAU }));
  },
  paintBack(g, sc) {
    const c = cfg(sc), L = sc.L, V = sc.V, r = sc.rng, A = sc.A, hR = L.hRef;
    const x0 = -sc.m, x1 = sc.w + sc.m, y0 = -sc.m, y1 = sc.h + sc.m;
    const hz = L.yH;
    const u = hR * 0.1; // scale unit for distant things
    skyGrad(g, x0, y0, x1 - x0, hz - y0 + u * 2, c.tod);
    const sunX = lerp(x0, x1, c.sun[0]), sunY = lerp(y0, hz, c.sun[1]);
    if (c.night || c.tod === 'dusk') stars(g, x0, y0, x1 - x0, (hz - y0) * 0.8, r, Math.round((sc.w * sc.h) / (c.night ? 4000 : 12000)), c.night ? 1 : 0.6);
    if (c.night) moon(g, sunX, sunY, u * 0.45);
    else if (c.tod !== 'dusk') {
      const col = c.tod === 'sunset' ? '#ff8a40' : c.tod === 'golden' ? '#ffcf70' : '#fff6e0';
      glow(g, sunX, sunY, u * 14, col, 0.6);
      glow(g, sunX, sunY, u * 3, '#ffffff', 0.7);
      g.fillStyle = c.tod === 'sunset' ? '#ffd8a0' : '#fffbe8'; g.beginPath(); g.arc(sunX, sunY, u * 0.55, 0, TAU); g.fill();
    } else glow(g, lerp(x0, x1, 0.3), hz, u * 18, '#ff7a5a', 0.45, 2, 0.4);
    // far hazy skyline
    const hazeCol = c.night ? '#141a30' : c.tod === 'sunset' ? '#9a6a80' : c.tod === 'dusk' ? '#3a3a60' : c.tod === 'golden' ? '#b8a090' : '#9ab0c8';
    skyline(g, x0, x1, hz + u * 0.5, u * 0.42, r, { night: c.night || c.tod === 'dusk', color: hazeCol, minH: 0.8, varH: 4, windows: c.night || c.tod === 'dusk' });
    g.fillStyle = lg(g, 0, hz - u * 3, 0, hz + u, [[0, rgba(hazeCol, 0)], [1, rgba(mix(hazeCol, '#ffffff', 0.2), 0.6)]]);
    g.fillRect(x0, hz - u * 3, x1 - x0, u * 4);
    // landmark tower
    const tx = lerp(x0, x1, 0.72);
    const tc = mix(hazeCol, '#000000', 0.25);
    g.fillStyle = tc;
    g.beginPath(); g.moveTo(tx - u * 0.5, hz + u); g.lineTo(tx - u * 0.12, hz - u * 9); g.lineTo(tx + u * 0.12, hz - u * 9); g.lineTo(tx + u * 0.5, hz + u); g.fill();
    roundRect(g, tx - u * 0.45, hz - u * 9.6, u * 0.9, u * 0.9, u * 0.2); g.fill();
    g.fillRect(tx - u * 0.04, hz - u * 12, u * 0.08, u * 2.5);
    A.tower = [tx, hz - u * 12];
    // mid skyline (bigger, darker)
    const midCol = c.night ? '#0a0e1a' : c.tod === 'sunset' ? '#4a3040' : c.tod === 'dusk' ? '#1e2038' : c.tod === 'golden' ? '#6a5a5a' : '#6a7a90';
    skyline(g, x0, x1, hz + u * 1.0, u * 0.75, r, { night: c.night || c.tod === 'dusk' || c.tod === 'sunset', color: midCol, minH: 0.6, varH: 3.6, edge: c.tod === 'sunset' || c.tod === 'golden' ? 'rgba(255,170,90,0.35)' : null });
    A.cityY = hz + u * 1.0;
    // ---------------- deck (teak planks) from railing to camera
    const deck = planksTex(sc.seed + 4, { base: '#9a6a3a', light: '#c08a50', dark: '#5a3a1a', planks: 6, size: 768 });
    const zR = 7.5; // railing depth
    const yR = V.y(0, zR);
    g.save(); g.beginPath(); g.rect(x0, yR, x1 - x0, y1 - yR); g.clip();
    g.fillStyle = '#8a5a30'; g.fillRect(x0, yR, x1 - x0, y1 - yR);
    floorTex(g, V, deck, 1.6 / 768, { zFar: zR, yBot: y1 });
    g.fillStyle = lg(g, 0, yR, 0, y1, [[0, 'rgba(0,0,0,0.25)'], [0.3, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0.25)']]);
    g.fillRect(x0, yR, x1 - x0, y1 - yR);
    g.restore();
    // ---------------- pool (left) with tiled edge
    const pool = [[-9, 3.8], [-2.6, 7.2]];
    const pq = [V.p(pool[0][0], 0, pool[1][1]), V.p(pool[1][0], 0, pool[1][1]), V.p(pool[1][0], 0, pool[0][1]), V.p(pool[0][0], 0, pool[0][1])];
    A.pool = pq;
    // coping
    const cp = [V.p(pool[0][0] - 0.25, 0, pool[1][1] + 0.25), V.p(pool[1][0] + 0.25, 0, pool[1][1] + 0.25), V.p(pool[1][0] + 0.25, 0, pool[0][1] - 0.25), V.p(pool[0][0] - 0.25, 0, pool[0][1] - 0.25)];
    poly(g, cp); g.fillStyle = '#e8e2d6'; g.fill();
    poly(g, pq);
    const wc = c.night ? ['#0a5a7a', '#2ad0ff'] : c.tod === 'sunset' ? ['#1a6a8a', '#ffb080'] : ['#1a8ab0', '#7ae0f0'];
    g.fillStyle = lg(g, 0, pq[0][1], 0, pq[2][1], [[0, wc[1]], [1, wc[0]]]); g.fill();
    // sky reflection in pool
    g.save(); poly(g, pq); g.clip();
    g.globalAlpha = 0.25; g.fillStyle = lg(g, 0, pq[0][1], 0, pq[2][1], [[0, SKY(c)], [1, 'rgba(255,255,255,0)']]); g.fillRect(x0, pq[0][1], x1 - x0, pq[2][1] - pq[0][1]); g.globalAlpha = 1;
    if (c.night) glow(g, (pq[2][0] + pq[3][0]) / 2, pq[2][1] - (pq[2][1] - pq[0][1]) * 0.3, (pq[2][0] - pq[3][0]) * 0.5, '#40e0ff', 0.5, 2, 0.4);
    g.restore();
    // ---------------- railing: glass panels + steel posts + handrail
    const rp = (X, Y) => V.p(X, Y, zR);
    const panelTop = 1.05;
    g.fillStyle = rgba(c.night ? '#3a5a7a' : '#c8e0f0', 0.14);
    poly(g, [rp(-30, panelTop), rp(30, panelTop), rp(30, 0.05), rp(-30, 0.05)]); g.fill();
    for (let X = -30; X <= 30; X += 1.6) {
      const a = rp(X, panelTop), b = rp(X, 0);
      g.fillStyle = lg(g, a[0] - 2, 0, a[0] + 2, 0, [[0, '#6a7078'], [0.5, '#e8eef4'], [1, '#5a6068']]);
      g.fillRect(a[0] - L.k * 0.02, a[1], L.k * 0.04, b[1] - a[1]);
      // glass reflection streak
      const c2 = rp(X + 0.4, panelTop), d2 = rp(X + 0.7, 0.1);
      g.fillStyle = 'rgba(255,255,255,0.08)'; poly(g, [c2, rp(X + 0.55, panelTop), d2, rp(X + 0.25, 0.1)]); g.fill();
    }
    const h0 = rp(-30, panelTop + 0.04), h1 = rp(30, panelTop + 0.04);
    g.fillStyle = lg(g, 0, h0[1] - L.k * 0.03, 0, h0[1] + L.k * 0.03, [[0, '#f4f8fc'], [0.5, '#9aa4ae'], [1, '#4a5058']]);
    g.fillRect(h0[0], h0[1] - L.k * 0.025, h1[0] - h0[0], L.k * 0.05);
    // lantern string along the railing
    A.lanterns = [];
    for (let X = -12; X <= 12; X += 1.2) {
      const p = rp(X, 2.3 - 0.25 * Math.cos(((X % 2.4) / 2.4) * TAU));
      A.lanterns.push(p);
    }
    g.strokeStyle = 'rgba(30,30,30,0.7)'; g.lineWidth = 1;
    g.beginPath(); A.lanterns.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.stroke();
    // posts for the lantern string
    for (const X of [-12, 12]) { const a = rp(X, 2.6), b = rp(X, 0); g.fillStyle = '#2a2a2e'; g.fillRect(a[0] - 2, a[1], 4, b[1] - a[1]); }
    // ---------------- sun loungers by the pool
    for (const [X, Z] of [[-3.6, 3.2], [-5.2, 3.2]]) {
      const s = V.s(Z), p = V.p(X, 0, Z);
      if (p[0] < -s * 2) continue;
      blob(g, p[0], p[1], s * 0.5, s * 0.06, '#000000', 0.3);
      g.fillStyle = '#e8e2d8';
      g.beginPath(); g.moveTo(p[0] - s * 0.4, p[1] - s * 0.3); g.lineTo(p[0] + s * 0.25, p[1] - s * 0.3); g.lineTo(p[0] + s * 0.45, p[1] - s * 0.7); g.lineTo(p[0] + s * 0.38, p[1] - s * 0.72); g.lineTo(p[0] + s * 0.2, p[1] - s * 0.38); g.lineTo(p[0] - s * 0.4, p[1] - s * 0.38); g.closePath(); g.fill();
      g.fillStyle = '#2a4a6a'; g.fillRect(p[0] - s * 0.38, p[1] - s * 0.4, s * 0.58, s * 0.05);
      g.fillStyle = '#5a5a60'; g.fillRect(p[0] - s * 0.38, p[1] - s * 0.3, s * 0.02, s * 0.3); g.fillRect(p[0] + s * 0.2, p[1] - s * 0.3, s * 0.02, s * 0.3);
    }
    // ---------------- lighting
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = c.amb; g.fillRect(x0, yR - L.k * 3, x1 - x0, y1 - yR + L.k * 3);
    g.globalCompositeOperation = 'source-over';
    if (c.tod === 'sunset' || c.tod === 'golden') { // warm rim light across the deck
      g.save(); g.globalCompositeOperation = 'lighter';
      g.fillStyle = lg(g, sunX, 0, sunX > L.cx ? x0 : x1, 0, [[0, 'rgba(255,150,70,0.18)'], [1, 'rgba(255,150,70,0)']]);
      g.fillRect(x0, yR, x1 - x0, y1 - yR); g.restore();
    }
    if (c.lights) for (const [x, y] of A.lanterns) glow(g, x, y + L.k * 0.1, L.k * 0.8, '#ffb060', 0.12, 2, 0.6);
  },
  animBack(ctx, t, sc) {
    const c = cfg(sc), A = sc.A, S = sc.S, L = sc.L, k = L.k, hR = L.hRef;
    const u = hR * 0.1;
    // drifting clouds
    if (!c.night) for (const cl of S.clouds) {
      const x = ((cl.x + t * cl.sp) % 1.4 - 0.2) * sc.w, y = L.yH * cl.y;
      const w = sc.w * cl.w;
      for (let i = 0; i < 5; i++) blob(ctx, x + (i - 2) * w * 0.18, y + Math.sin(i * 1.7 + cl.seed) * w * 0.03, w * 0.2, w * 0.1, c.tod === 'sunset' ? '#ffb8a0' : c.tod === 'golden' ? '#ffe0c0' : c.tod === 'dusk' ? '#8a80b0' : '#ffffff', 0.45, 1.2);
    }
    // birds
    if (!c.night) {
      ctx.strokeStyle = 'rgba(30,30,40,0.7)'; ctx.lineWidth = Math.max(1, u * 0.06); ctx.lineCap = 'round';
      for (const b of S.birds) {
        const p = (b.p + t * b.sp) % 1.3 - 0.15, x = p * sc.w, y = L.yH * b.y + Math.sin(t * 0.5 + b.ph) * u;
        const fl = Math.sin(t * 7 + b.ph) * u * 0.25, s = u * 0.4;
        ctx.beginPath(); ctx.moveTo(x - s, y - fl); ctx.quadraticCurveTo(x - s * 0.4, y - s * 0.5, x, y); ctx.quadraticCurveTo(x + s * 0.4, y - s * 0.5, x + s, y - fl); ctx.stroke();
      }
    }
    // city twinkle
    if (c.night || c.tod === 'dusk' || c.tod === 'sunset') for (const w of S.tw) {
      const a = 0.4 + 0.6 * Math.abs(Math.sin(t * w.sp + w.ph));
      glow(ctx, w.u * sc.w, A.cityY - w.v * u * 2.2, u * 0.12, w.c, a * 0.6);
    }
    // tower beacon & a plane
    if (Math.sin(t * 3) > 0.3) glow(ctx, A.tower[0], A.tower[1], u * 0.6, '#ff3030', 0.9);
    const ap = (t * 0.015) % 1.3 - 0.15;
    const ax = ap * sc.w, ay = L.yH * 0.2 - ap * L.yH * 0.1;
    if (Math.sin(t * 5) > 0.5) glow(ctx, ax, ay, u * 0.25, '#ff4040', 1);
    glow(ctx, ax + u * 0.2, ay, u * 0.15, '#ffffff', 0.9);
    // pool glints / caustic lines
    const pq = A.pool;
    ctx.save(); poly(ctx, pq); ctx.clip();
    ctx.globalCompositeOperation = 'lighter';
    for (const gl of S.glints) {
      const tx = lerp(lerp(pq[3][0], pq[2][0], gl.u), lerp(pq[0][0], pq[1][0], gl.u), gl.v);
      const ty = lerp(pq[3][1], pq[0][1], gl.v);
      const a = Math.max(0, Math.sin(t * gl.sp + gl.ph));
      const s = (1 - gl.v * 0.7) * k * 0.12;
      ctx.fillStyle = rgba(c.night ? '#80f0ff' : '#ffffff', a * 0.6);
      ctx.beginPath(); ctx.ellipse(tx + Math.sin(t + gl.ph) * s, ty, s, s * 0.15, 0, 0, TAU); ctx.fill();
    }
    ctx.restore();
    // lanterns
    if (c.lights) A.lanterns.forEach(([x, y], i) => {
      const f = 0.75 + 0.25 * noise1(t * 4 + i * 3, i);
      glow(ctx, x, y + k * 0.1, k * 0.25, '#ffc070', 0.6 * f);
      ctx.fillStyle = rgba('#fff0c8', 0.9); ctx.beginPath(); ctx.ellipse(x, y + k * 0.1, k * 0.035, k * 0.045, 0, 0, TAU); ctx.fill();
    });
    else A.lanterns.forEach(([x, y]) => { ctx.fillStyle = 'rgba(255,250,240,0.8)'; ctx.beginPath(); ctx.ellipse(x, y + k * 0.1, k * 0.035, k * 0.045, 0, 0, TAU); ctx.fill(); });
  },
  paintMid(g, sc) {
    // big potted palms at the sides (closer → more parallax)
    const c = cfg(sc), L = sc.L, V = sc.V, r = sc.rng;
    for (const side of [-1, 1]) {
      const z = 3.4, s = V.s(z);
      const x = L.cx + side * (L.nw + s * 0.35), y = V.y(0, z);
      plant(g, x, y, s * 2.1, r, { kind: 'palm', leaf: c.night ? '#14281c' : '#2a5a2a', leaf2: c.night ? '#1e3a28' : '#5a9a3a', pot: c.night ? '#5a5a60' : '#e8e2d6', potH: 0.22, potW: 0.22, n: 11 });
    }
  },
  paintTable(g, sc) {
    const c = cfg(sc);
    const top = planksTex(sc.seed + 31, { base: '#a0703e', light: '#c8925a', dark: '#6a4420', planks: 6, size: 512, vertical: false });
    const felt = feltTex(sc.seed + 32, '#1e3a5a', { size: 256 });
    stdTable(g, sc, { top, topScale: 2, edge: '#7a5028', bevel: '#ffe8c8', light: c.night ? '#ffc890' : '#fff4e0', corner: 0.6, gloss: 0.2, tray: felt, rim: '#e8e2d6', rimStyle: 'leather', trayLines: 'rgba(255,255,255,0.12)' });
    const L = sc.L, tr = L.tray, s = L.unit * 0.17, free = L.nw - tr.w / 2 - L.rimW;
    if (free > s * 0.45) {
      const y = tr.y + tr.h * 0.86;
      drink(g, tr.x - L.rimW - free * 0.5, y, s, 'cocktail', '#ff7a40', '#ffffff');
      drink(g, tr.x + tr.w + L.rimW + free * 0.5, y, s * 0.9, 'tumbler', '#f0e8c0', '#ffffff');
    }
  },
  paintFront(g, sc) {
    const c = cfg(sc);
    const vg = g.createRadialGradient(sc.L.cx, sc.h * 0.45, Math.min(sc.w, sc.h) * 0.35, sc.L.cx, sc.h * 0.5, Math.hypot(sc.w, sc.h) * 0.65);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, c.night ? 'rgba(0,0,15,0.6)' : 'rgba(20,10,0,0.3)');
    g.fillStyle = vg; g.fillRect(0, 0, sc.w, sc.h);
  },
};

function SKY(c) { return { day: '#bfe0f8', golden: '#ffd8a0', sunset: '#ff9a70', dusk: '#6a60a0', night: '#1a2a5a' }[c.tod] || '#bfe0f8'; }
