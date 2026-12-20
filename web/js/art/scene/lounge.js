// Scene: chic jazz lounge – velvet armchairs, grand piano, panoramic city window, candles and smoke haze.
import {
  TAU, clamp, lerp, rgba, mix, shade, lg, rg, poly, roundRect, glow, blob, noise1, flicker, makeRng, makeCanvas,
  patternTex, planksTex, woodTex, fabricTex, feltTex, marbleTex, box, skyGrad, stars, moon, skyline, armchair,
  roundTable, candle, flame, drink, seated, plant, label, paintQuad, floorTex,
} from './common.js';
import { roomShell, wallRect, sideQuad, stdTable } from './base.js';

const VAR = [
  { tod: 'dusk', wall: '#3a1e34', velvet: '#7a1e3a', amb: '#b8a0b0', weather: 'clear' },
  { tod: 'night', wall: '#14303a', velvet: '#1e5a5a', amb: '#8a8aa0', weather: 'clear' },
  { tod: 'night', wall: '#2a2238', velvet: '#5a2a6a', amb: '#8a84a0', weather: 'rain' },
  { tod: 'night', wall: '#1e2a24', velvet: '#2a5a3a', amb: '#8a9a94', weather: 'moon' },
  { tod: 'night', wall: '#2a1a14', velvet: '#8a5a1a', amb: '#a89888', weather: 'fireworks', tray: '#1a2a4a' },
];
function cfg(sc) { const v = VAR[sc.variant]; return Object.assign({}, v, { night: true, tod: sc.night ? 'night' : v.tod, amb: sc.night ? mix(v.amb, '#404060', 0.3) : v.amb }); }

export default {
  room: () => ({ W: 10, Hc: 3.4, D: 7.2, E: 1.15, kf: 0.19 }),
  palette(sc) { const c = cfg(sc); return { felt: c.velvet, wood: '#121014', light: '#ffc890', ambient: c.amb, accent: '#d8b060' }; },
  setup(sc) {
    const r = makeRng(sc.seed + 9);
    sc.S.tw = Array.from({ length: 60 }, () => ({ u: r(), v: r(), ph: r() * TAU, sp: r.range(0.2, 1.2), c: r.pick(['#ffd890', '#fff0d0', '#a0d0ff', '#ff9a60']) }));
    sc.S.smoke = Array.from({ length: 9 }, () => ({ x: r(), y: r(), ph: r() * TAU, sp: r.range(0.02, 0.05), s: r.range(0.8, 1.6) }));
    sc.S.fw = Array.from({ length: 4 }, (_, i) => ({ x: r.range(0.15, 0.85), y: r.range(0.15, 0.45), t0: r.range(0, 4) + i * 1.1, c: r.pick(['#ff5a8a', '#ffd040', '#60c0ff', '#a0ff70', '#ff8040']) }));
    sc.S.drops = Array.from({ length: 50 }, () => ({ x: r(), y: r(), sp: r.range(0.02, 0.08), s: r.range(0.5, 1) }));
    sc.S.cars = Array.from({ length: 6 }, () => ({ p: r(), sp: r.range(0.03, 0.06) * r.sign(), lane: r.int(0, 1) }));
  },
  paintBack(g, sc) {
    const c = cfg(sc), L = sc.L, V = sc.V, r = sc.rng, A = sc.A;
    const { W, D, Hc, k } = L;
    const P = V.p;
    // herringbone parquet
    const herr = patternTex(256, '#3a2416', (q, S) => { // chevron parquet
      const rh = S / 8, half = S / 2, rise = S / 4;
      for (let j = -6; j < 12; j++) {
        const y = j * rh;
        const c1 = mix('#4a2c18', '#6e4426', ((j * 7) % 5 + 5) % 5 / 5), c2 = shade(c1, -0.14);
        q.fillStyle = c1; q.beginPath(); q.moveTo(0, y + rise); q.lineTo(half, y); q.lineTo(half, y + rh); q.lineTo(0, y + rise + rh); q.closePath(); q.fill();
        q.fillStyle = c2; q.beginPath(); q.moveTo(half, y); q.lineTo(S, y + rise); q.lineTo(S, y + rise + rh); q.lineTo(half, y + rh); q.closePath(); q.fill();
        q.strokeStyle = 'rgba(20,10,4,0.6)'; q.lineWidth = 1.5;
        q.beginPath(); q.moveTo(0, y + rise); q.lineTo(half, y); q.lineTo(S, y + rise); q.stroke();
      }
    });
    const wallTexC = patternTex(200, c.wall, (q, S) => { // art deco fan pattern
      q.strokeStyle = rgba('#d8b060', 0.18); q.lineWidth = S * 0.012;
      for (const [x, y] of [[0, S / 2], [S / 2, 0], [S, S / 2], [S / 2, S]]) for (let i = 1; i <= 4; i++) { q.beginPath(); q.arc(x, y, (S / 2) * (i / 4), Math.PI, TAU); q.stroke(); }
    });
    roomShell(g, sc, { wall: c.wall, wallTex: wallTexC, wallMpp: 0.9 / 200, floor: '#2a1a10', floorTex: herr, floorMpp: 1.4 / 256, ceil: '#100c10', ao: 0.5, crown: '#b8903a', crownH: 0.06 });
    // ---------------- panoramic window
    const win = wallRect(V, -3.4, 0.25, 3.4, Hc - 0.25, D);
    A.win = win;
    const cv = makeCanvas(Math.max(16, win.w), Math.max(16, win.h)), q = cv.getContext('2d');
    skyGrad(q, 0, 0, cv.width, cv.height, c.tod === 'dusk' ? 'dusk' : 'night');
    if (c.tod !== 'dusk') stars(q, 0, 0, cv.width, cv.height * 0.5, r, 90);
    if (c.weather === 'moon') moon(q, cv.width * 0.78, cv.height * 0.18, cv.height * 0.07);
    if (c.tod === 'dusk') glow(q, cv.width * 0.3, cv.height * 0.85, cv.width * 0.6, '#ff8a6a', 0.5);
    const base = cv.height * 0.92;
    skyline(q, 0, cv.width, base, cv.height * 0.07, r, { night: true, color: '#0e1220', minH: 2.5, varH: 7, windows: true });
    skyline(q, 0, cv.width, base + cv.height * 0.04, cv.height * 0.09, r, { night: true, color: '#06080e', minH: 1, varH: 4 });
    q.fillStyle = lg(q, 0, base - cv.height * 0.2, 0, cv.height, [[0, 'rgba(255,170,100,0)'], [1, 'rgba(255,170,100,0.25)']]);
    q.fillRect(0, base - cv.height * 0.2, cv.width, cv.height);
    if (c.weather === 'rain') { q.fillStyle = 'rgba(40,50,70,0.35)'; q.fillRect(0, 0, cv.width, cv.height); }
    g.drawImage(cv, win.x, win.y, win.w, win.h);
    A.city = { base: win.y + win.h * 0.92 };
    // art deco mullions & frame
    g.fillStyle = '#18141a';
    const fT = k * 0.06;
    g.fillRect(win.x - fT, win.y - fT, win.w + 2 * fT, fT); g.fillRect(win.x - fT, win.y + win.h, win.w + 2 * fT, fT);
    for (let i = 0; i <= 4; i++) g.fillRect(win.x + (win.w * i) / 4 - fT / 2, win.y, fT, win.h);
    g.fillRect(win.x, win.y + win.h * 0.28, win.w, fT * 0.6);
    g.strokeStyle = '#b8903a'; g.lineWidth = Math.max(1, k * 0.01);
    for (let i = 0; i <= 4; i++) g.strokeRect(win.x + (win.w * i) / 4 - fT / 2, win.y, fT, win.h);
    // sunburst detail in the upper panes
    for (let i = 0; i < 4; i++) {
      const cx = win.x + (win.w * (i + 0.5)) / 4, cy = win.y + win.h * 0.28;
      g.beginPath();
      for (let j = 0; j <= 6; j++) { const a = Math.PI + (j / 6) * Math.PI; g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * win.w * 0.1, cy + Math.sin(a) * win.h * 0.2); }
      g.stroke();
    }
    // heavy velvet drapes
    const dr = shade(c.velvet, -0.15);
    for (const side of [-1, 1]) {
      const dw = k * 1.0, x0 = side < 0 ? win.x - dw * 0.7 : win.x + win.w - dw * 0.3;
      g.fillStyle = dr; g.fillRect(x0, V.y(Hc, D), dw, V.y(0, D) - V.y(Hc, D));
      for (let i = 0; i < 7; i++) {
        const fx = x0 + (dw * i) / 7;
        g.fillStyle = lg(g, fx, 0, fx + dw / 7, 0, [[0, 'rgba(0,0,0,0.45)'], [0.45, rgba(shade(c.velvet, 0.5), 0.35)], [1, 'rgba(0,0,0,0.45)']]);
        g.fillRect(fx, V.y(Hc, D), dw / 7 + 0.5, V.y(0, D) - V.y(Hc, D));
      }
    }
    // gold deco wall sconces between pilasters on side walls
    A.sconces = [];
    for (const side of [-1, 1]) for (const Z of [3.6, 5.4]) {
      const X = side * W / 2;
      const p = P(X, 2.1, Z);
      if (p[0] < -sc.m || p[0] > sc.w + sc.m) continue;
      A.sconces.push([p[0], p[1], V.s(Z)]);
      const s = V.s(Z);
      g.fillStyle = lg(g, p[0] - s * 0.08, 0, p[0] + s * 0.08, 0, [[0, '#8a6a2a'], [0.5, '#f0d080'], [1, '#6a4a1a']]);
      g.beginPath(); g.moveTo(p[0] - s * 0.1, p[1] - s * 0.14); g.lineTo(p[0] + s * 0.1, p[1] - s * 0.14); g.lineTo(p[0], p[1] + s * 0.08); g.closePath(); g.fill();
    }
    // abstract deco paintings on side walls
    for (const side of [-1, 1]) {
      const q2 = sideQuad(V, side * W / 2, 4.2, 5.0, 1.2, 2.1);
      paintQuad(g, q2, (qq, w, h) => {
        qq.fillStyle = '#b8903a'; qq.fillRect(0, 0, w, h);
        qq.fillStyle = '#1a1418'; qq.fillRect(w * 0.06, h * 0.06, w * 0.88, h * 0.88);
        const pal = ['#d8b060', c.velvet, '#e8e0d0', '#3a6a7a'];
        for (let i = 0; i < 6; i++) { qq.fillStyle = rgba(pal[i % 4], 0.85); qq.beginPath(); qq.arc(w * (0.2 + 0.6 * ((i * 37) % 10) / 10), h * (0.2 + 0.6 * ((i * 53) % 10) / 10), w * 0.12 * (1 + (i % 3) * 0.3), 0, TAU); qq.fill(); }
      });
    }
    // lighting
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = rg(g, L.cx, V.y(1.4, D), k, Math.hypot(sc.w, sc.h) * 0.55, [[0, '#ffffff'], [0.4, '#c8b8c0'], [1, '#4a4048']]);
    g.fillRect(-sc.m, -sc.m, sc.w + 2 * sc.m, sc.h + 2 * sc.m);
    g.fillStyle = c.amb; g.fillRect(-sc.m, -sc.m, sc.w + 2 * sc.m, sc.h + 2 * sc.m);
    g.globalCompositeOperation = 'source-over';
    g.save(); g.beginPath(); g.rect(win.x + k * 0.32, win.y, win.w - k * 0.64, win.h); g.clip();
    g.globalCompositeOperation = 'screen'; g.globalAlpha = 0.55; g.drawImage(cv, win.x, win.y, win.w, win.h); g.restore();
    for (const [x, y, s] of A.sconces) { glow(g, x, y - s * 0.2, s * 0.9, '#ffb060', 0.4, 2, 1.5); glow(g, x, y - s * 0.12, s * 0.15, '#fff2d0', 0.8); }
    // city light reflected on the floor
    g.save(); g.globalCompositeOperation = 'lighter';
    glow(g, win.x + win.w / 2, L.yF + k * 0.2, win.w * 0.55, '#96a8ff', 0.16, 2, (k * 1.6) / (win.w * 0.55));
    g.restore();
  },
  animBack(ctx, t, sc) {
    const c = cfg(sc), A = sc.A, S = sc.S, win = A.win, k = sc.L.k;
    ctx.save(); ctx.beginPath(); ctx.rect(win.x, win.y, win.w, win.h); ctx.clip();
    // twinkling windows / beacons
    for (const w of S.tw) {
      const a = 0.5 + 0.5 * Math.sin(t * w.sp + w.ph);
      glow(ctx, win.x + w.u * win.w, A.city.base - w.v * win.h * 0.45, k * 0.05, w.c, a * 0.8);
    }
    // aircraft
    const ap = (t * 0.02) % 1.2 - 0.1;
    const ax = win.x + ap * win.w, ay = win.y + win.h * 0.15 + ap * win.h * 0.05;
    if (Math.sin(t * 6) > 0.6) glow(ctx, ax, ay, k * 0.06, '#ff4040', 1);
    glow(ctx, ax + k * 0.04, ay, k * 0.03, '#ffffff', 0.8);
    // traffic far below
    for (const car of S.cars) {
      const p = ((car.p + t * car.sp) % 1 + 1) % 1;
      glow(ctx, win.x + p * win.w, A.city.base + win.h * (0.03 + car.lane * 0.02), k * 0.04, car.sp > 0 ? '#fff0c0' : '#ff4030', 0.9);
    }
    if (c.weather === 'fireworks') {
      for (const f of S.fw) {
        const T = ((t - f.t0) % 4.5 + 4.5) % 4.5;
        const fx = win.x + f.x * win.w, fy = win.y + f.y * win.h;
        if (T < 0.7) { glow(ctx, fx, A.city.base - (A.city.base - fy) * (T / 0.7), k * 0.03, '#ffe0a0', 0.9); continue; }
        const p = (T - 0.7) / 2.2;
        if (p > 1) continue;
        const R = win.h * 0.12 * Math.sqrt(p);
        ctx.fillStyle = rgba(f.c, (1 - p) * 0.9);
        for (let i = 0; i < 26; i++) { const a = (i / 26) * TAU; ctx.beginPath(); ctx.arc(fx + Math.cos(a) * R, fy + Math.sin(a) * R + p * p * win.h * 0.04, Math.max(1, k * 0.012), 0, TAU); ctx.fill(); }
        glow(ctx, fx, fy, R * 1.5, f.c, (1 - p) * 0.35);
      }
    }
    if (c.weather === 'rain') {
      ctx.fillStyle = 'rgba(200,220,255,0.35)';
      for (const d of S.drops) { const y = (d.y + t * d.sp) % 1; ctx.beginPath(); ctx.ellipse(win.x + d.x * win.w, win.y + y * win.h, k * 0.012 * d.s, k * 0.02 * d.s, 0, 0, TAU); ctx.fill(); }
    }
    ctx.restore();
  },
  paintMid(g, sc) {
    const c = cfg(sc), L = sc.L, V = sc.V, r = sc.rng, A = sc.A, k = L.k;
    const vel = fabricTex(sc.seed + 5, c.velvet, { size: 96, period: 2, contrast: 0.06 });
    // grand piano (left)
    const pz = 5.6, ps = V.s(pz), px = V.x(-3.4, pz), py = V.y(0, pz);
    blob(g, px, py, ps * 1.1, ps * 0.15, '#000000', 0.6);
    paintPiano(g, px, py, ps);
    A.pianist = [px + ps * 0.55, py - ps * 0.5, ps];
    // armchairs & side tables with candles
    A.candles = [];
    const chairs = [[-1.5, 5.4, 0], [1.6, 5.3, 1], [3.6, 4.4, 0]];
    for (const [X, Z, who] of chairs) {
      const s = V.s(Z), x = V.x(X, Z), y = V.y(0, Z);
      if (x > sc.w + s || x < -s) continue;
      armchair(g, x, y, s, c.velvet, { tex: vel, width: 0.85, backH: 1.05, round: true, tufted: true, leg: '#b8903a' });
      if (who) seated(g, x, y - s * 0.48, s, { color: '#141018', hair: r.int(0, 2), wide: 0.19, rim: 'rgba(255,190,130,0.5)' });
      const tx = x + s * 0.65, ty = y;
      roundTable(g, tx, ty, s, '#1a1a1e', { r: 0.2, h: 0.55, leg: '#b8903a' });
      candle(g, tx - s * 0.05, ty - s * 0.55, s * 0.1, '#f4ead2');
      A.candles.push([tx - s * 0.05, ty - s * 0.55 - s * 0.11, s * 0.025]);
      drink(g, tx + s * 0.08, ty - s * 0.55, s * 0.2, r.pick(['cocktail', 'wine', 'champagne']), r.pick(['#c8202a', '#e8c040', '#f0e0a0']));
    }
    // tall plant right
    plant(g, V.x(4.3, 6.1), V.y(0, 6.1), V.s(6.1) * 1.8, r, { kind: 'palm', leaf: '#1e4a2a', leaf2: '#3a6a3a', pot: '#b8903a', potH: 0.15 });
  },
  animMid(ctx, t, sc) {
    const A = sc.A, S = sc.S, L = sc.L, k = L.k;
    // pianist sways
    const [x, y, s] = A.pianist;
    const sw = Math.sin(t * 1.4) * 0.5;
    seated(ctx, x, y, s, { color: '#100c10', hair: 0, wide: 0.2, lean: sw, rim: 'rgba(255,190,130,0.55)' });
    // hands moving on keys
    ctx.strokeStyle = '#100c10'; ctx.lineWidth = s * 0.05; ctx.lineCap = 'round';
    for (const d of [-1, 1]) { ctx.beginPath(); ctx.moveTo(x + d * s * 0.15, y - s * 0.45); ctx.lineTo(x - s * 0.4 + d * s * 0.12 + Math.sin(t * 6 + d) * s * 0.04, y - s * 0.25); ctx.stroke(); }
    for (let i = 0; i < A.candles.length; i++) { const [cx, cy, cs] = A.candles[i]; flame(ctx, cx, cy, cs * 1.4, t, i + 3); }
    // smoke haze
    for (const p of S.smoke) {
      const xx = ((p.x + t * p.sp) % 1.4 - 0.2) * sc.w, yy = L.yF - k * (0.5 + p.y * 1.8) + Math.sin(t * 0.2 + p.ph) * k * 0.2;
      ctx.globalAlpha = 1;
      glow(ctx, xx, yy, k * 1.6 * p.s, '#a8a0c0', 0.05, 1.4, 0.45);
    }
  },
  paintTable(g, sc) {
    const c = cfg(sc);
    const top = marbleTex(sc.seed + 31, '#16141a', '#6a6070', { size: 512 });
    const vel = fabricTex(sc.seed + 32, c.tray || shade(c.velvet, -0.1), { size: 128, period: 2, contrast: 0.05 });
    stdTable(g, sc, { top, topScale: 1.3, edge: '#0a080c', bevel: '#f0d080', light: '#ffd0a0', corner: 0.9, gloss: 1, tray: vel, rim: '#b8903a', rimStyle: 'metal', trayLines: 'rgba(240,200,120,0.18)' });
    const L = sc.L, tr = L.tray, s = L.unit * 0.17, free = L.nw - tr.w / 2 - L.rimW;
    if (free > s * 0.45) {
      const x = tr.x - L.rimW - free * 0.5, y = tr.y + tr.h * 0.86;
      drink(g, x, y, s, 'cocktail', '#e8a020', '#ffe0b0');
      const bx = tr.x + tr.w + L.rimW + free * 0.5;
      blob(g, bx, y, s * 0.3, s * 0.07, '#000000', 0.5);
      g.fillStyle = 'rgba(230,220,255,0.25)'; roundRect(g, bx - s * 0.14, y - s * 0.32, s * 0.28, s * 0.32, s * 0.04); g.fill();
      candle(g, bx, y, s * 0.22, '#f4ead2');
      sc.A.tc = [bx, y - s * 0.24, s * 0.05];
    }
  },
  animTable(ctx, t, sc) { if (sc.A.tc) { const [x, y, s] = sc.A.tc; flame(ctx, x, y, s, t, 21); } },
  paintFront(g, sc) {
    const vg = g.createRadialGradient(sc.L.cx, sc.h * 0.45, Math.min(sc.w, sc.h) * 0.28, sc.L.cx, sc.h * 0.5, Math.hypot(sc.w, sc.h) * 0.6);
    vg.addColorStop(0, 'rgba(10,0,10,0)'); vg.addColorStop(1, 'rgba(6,0,8,0.68)');
    g.fillStyle = vg; g.fillRect(0, 0, sc.w, sc.h);
  },
};

function paintPiano(g, x, y, s) {
  // stylised grand piano seen from the keyboard side, lid open
  const w = s * 1.5, bodyH = s * 0.3, legH = s * 0.62;
  g.fillStyle = '#060608';
  for (const lx of [x - w * 0.45, x + w * 0.4]) { g.fillRect(lx - s * 0.04, y - legH, s * 0.08, legH); g.fillStyle = '#b8903a'; g.fillRect(lx - s * 0.04, y - s * 0.04, s * 0.08, s * 0.04); g.fillStyle = '#060608'; }
  // body
  g.fillStyle = lg(g, 0, y - legH - bodyH, 0, y - legH, [[0, '#2a2a30'], [0.3, '#08080a'], [1, '#000000']]);
  g.beginPath();
  g.moveTo(x - w / 2, y - legH); g.lineTo(x - w / 2, y - legH - bodyH);
  g.lineTo(x + w * 0.2, y - legH - bodyH); g.bezierCurveTo(x + w * 0.45, y - legH - bodyH, x + w * 0.55, y - legH - bodyH * 0.7, x + w / 2, y - legH);
  g.closePath(); g.fill();
  // open lid
  g.fillStyle = lg(g, x - w / 2, 0, x + w / 2, 0, [[0, '#1a1a20'], [0.5, '#3a3a44'], [1, '#0a0a0e']]);
  g.beginPath(); g.moveTo(x - w / 2, y - legH - bodyH); g.lineTo(x + w * 0.35, y - legH - bodyH - s * 0.75); g.lineTo(x + w * 0.45, y - legH - bodyH * 0.9); g.closePath(); g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = Math.max(1, s * 0.006);
  g.beginPath(); g.moveTo(x - w / 2, y - legH - bodyH); g.lineTo(x + w * 0.35, y - legH - bodyH - s * 0.75); g.stroke();
  g.beginPath(); g.moveTo(x + w * 0.35, y - legH - bodyH); g.lineTo(x + w * 0.35, y - legH - bodyH - s * 0.75); g.strokeStyle = '#b8903a'; g.stroke();
  // keyboard
  const ky = y - legH - bodyH * 0.25;
  g.fillStyle = '#f4f0e6'; g.fillRect(x - w * 0.48, ky, w * 0.6, s * 0.05);
  g.fillStyle = '#111'; for (let i = 0; i < 36; i++) if ([1, 2, 4, 5, 6].includes(i % 7)) g.fillRect(x - w * 0.48 + (i / 36) * w * 0.6 - s * 0.005, ky, s * 0.01, s * 0.03);
  // highlights
  g.fillStyle = 'rgba(255,220,180,0.25)'; g.fillRect(x - w * 0.5, y - legH - bodyH, w * 0.7, s * 0.008);
}
