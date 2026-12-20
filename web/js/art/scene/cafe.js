// Scene: European café – espresso machine, chalkboard menu, pastry display, street window with passers-by.
import {
  TAU, clamp, lerp, rgba, mix, shade, lg, rg, poly, roundRect, glow, blob, noise1, makeRng, makeCanvas,
  patternTex, tileTex, brickTex, marbleTex, fabricTex, woodTex, planksTex, skyGrad, stars, moon, cloud,
  painting, plant, pendant, bistroChair, roundTable, label, walker, person, seated, box, drink, flame, candle, paintQuad, wallTex,
} from './common.js';
import { roomShell, wallRect, sideQuad, stdTable } from './base.js';

const VAR = [
  { tod: 'morning', weather: 'clear', wall: '#e6d8bc', amb: '#fffaf0', lamps: false },
  { tod: 'overcast', weather: 'rain', wall: '#7f9a86', amb: '#d2d6dc', lamps: true },
  { tod: 'golden', weather: 'leaves', wall: '#b9704e', amb: '#fff0dc', lamps: false },
  { tod: 'dusk', weather: 'clear', wall: '#2f4a3e', amb: '#a89aa0', lamps: true },
  { tod: 'night', weather: 'snow', wall: '#2a3a52', amb: '#6e6476', lamps: true, xmas: true },
];
function cfg(sc) {
  const v = VAR[sc.variant];
  const night = sc.night || v.tod === 'night';
  return Object.assign({}, v, { tod: sc.night ? 'night' : v.tod, night, amb: sc.night ? '#6a6274' : v.amb, lamps: v.lamps || sc.night });
}

export default {
  room: () => ({ W: 10, Hc: 3.2, D: 7, E: 1.15, kf: 0.19 }),
  palette(sc) {
    const c = cfg(sc);
    return { felt: '#6a3c22', wood: '#4a2c1a', light: c.lamps ? '#ffc888' : '#fff2dc', ambient: c.amb, accent: '#c9874a' };
  },
  setup(sc) {
    const r = makeRng(sc.seed + 7);
    sc.S.walkers = Array.from({ length: 7 }, (_, i) => ({ p: r(), sp: r.range(0.018, 0.035) * r.sign(), s: r.range(0.85, 1.1), d: r.range(0, 1), col: r.pick(['#1a1a22', '#2a2028', '#20262e', '#302420']), hat: r.chance(0.3), coat: r.chance(0.6), bag: r.chance(0.3), umb: r.pick(['#c03030', '#203a6a', '#1a1a1a', '#e0b030']) }));
    sc.S.cars = Array.from({ length: 2 }, (_, i) => ({ p: r(), sp: r.range(0.05, 0.08) * (i ? -1 : 1), col: r.pick(['#b02a2a', '#2a4a8a', '#e8e0d0', '#1a1a1a', '#3a6a4a']) }));
    sc.S.fx = Array.from({ length: 80 }, () => ({ x: r(), y: r(), z: r.range(0.4, 1), ph: r() * TAU }));
  },
  paintBack(g, sc) {
    const c = cfg(sc), L = sc.L, V = sc.V, r = sc.rng, A = sc.A;
    const { W, D, Hc, k } = L;
    const P = V.p;
    const checker = patternTex(128, '#ece8de', (q, S) => {
      q.fillStyle = '#1c1c1e'; q.fillRect(0, 0, S / 2, S / 2); q.fillRect(S / 2, S / 2, S / 2, S / 2);
      q.strokeStyle = 'rgba(120,110,100,0.5)'; q.lineWidth = 1; q.strokeRect(0, 0, S / 2, S / 2); q.strokeRect(S / 2, S / 2, S / 2, S / 2);
    });
    const tiles = tileTex(sc.seed + 2, { nx: 4, ny: 12, brick: true, color: c.xmas ? '#f0ece4' : '#f2efe8', grout: '#c8c2b6', size: 256 });
    const brick = brickTex(sc.seed + 3, { size: 512 });
    const ceil = planksTex(sc.seed + 4, { base: '#5a3a22', light: '#7a5230', dark: '#3a2414', planks: 6, size: 512 });
    roomShell(g, sc, {
      wall: c.wall, floor: '#8a8478', floorTex: checker, floorMpp: 0.32 / 64, sideTex: null,
      ceil: '#4a3020', ceilTex: ceil, ceilMpp: 1.6 / 512, crown: shade(c.wall, 0.2), crownH: 0.1, ao: 0.35,
    });
    // exposed brick on the right side wall
    const XR = W / 2;
    g.save();
    const zE = (XR * V.f) / (sc.w + sc.m - V.cx);
    poly(g, [P(XR, Hc, D), P(XR, 0, D), P(XR, 0, Math.max(0.1, zE)), P(XR, Hc, Math.max(0.1, zE))]); g.clip();
    // re-paint the right wall with brick in perspective (strip mapping)
    const pat = g.createPattern(brick, 'repeat');
    const xb = V.x(XR, D);
    for (let x = xb; x < sc.w + sc.m; x += 1) {
      const Z = (XR * V.f) / (x + 0.5 - V.cx);
      const s = (V.f / Z) * (2.2 / 512);
      pat.setTransform(new DOMMatrix([s, 0, 0, s, x - V.f, V.yH + (V.E * V.f) / Z]));
      g.fillStyle = pat; g.fillRect(x, -sc.m, 1.6, sc.h + 2 * sc.m);
    }
    g.fillStyle = lg(g, xb, 0, sc.w, 0, [[0, 'rgba(0,0,0,0.2)'], [1, 'rgba(0,0,0,0.45)']]);
    g.fillRect(xb, -sc.m, sc.w, sc.h + 2 * sc.m);
    g.restore();
    for (const side of [-1, 1]) {
      const X = side * W / 2, xe = side < 0 ? -sc.m : sc.w + sc.m;
      const zE2 = Math.max(0.1, (X * V.f) / (xe - V.cx));
      g.save(); poly(g, [P(X, 1.15, D), P(X, 0, D), P(X, 0, zE2), P(X, 1.15, zE2)]); g.clip();
      wallTex(g, V, tiles, 0.9 / 256, { X, zFar: D, xEnd: xe });
      g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(-sc.m, -sc.m, sc.w + 2 * sc.m, sc.h + 2 * sc.m);
      g.restore();
      g.strokeStyle = '#2a2a2a'; g.lineWidth = Math.max(1, k * 0.04);
      g.beginPath(); g.moveTo(...P(X, 1.15, D)); g.lineTo(...P(X, 1.15, zE2)); g.stroke();
    }
    // tiles on lower back wall & left wall
    const tH = 1.15;
    const tr = wallRect(V, -W / 2, 0, W / 2, tH, D);
    const tp = g.createPattern(tiles, 'repeat');
    tp.setTransform(new DOMMatrix([k * 0.9 / 256, 0, 0, k * 0.9 / 256, tr.x, tr.y]));
    g.fillStyle = tp; g.fillRect(tr.x, tr.y, tr.w, tr.h);
    g.fillStyle = 'rgba(0,0,0,0.06)'; g.fillRect(tr.x, tr.y, tr.w, tr.h);
    g.fillStyle = '#2a2a2a'; g.fillRect(tr.x, tr.y - k * 0.04, tr.w, k * 0.04);
    g.fillStyle = 'rgba(255,255,255,0.3)'; g.fillRect(tr.x, tr.y - k * 0.04, tr.w, k * 0.008);
    // ---------------- big street window (back wall, left)
    const win = wallRect(V, -4.75, 0.38, -1.85, 2.9, D);
    A.win = win;
    paintStreet(g, sc, c, win);
    const fT = k * 0.09;
    g.fillStyle = '#1e2a24';
    g.fillRect(win.x - fT, win.y - fT, win.w + 2 * fT, fT); g.fillRect(win.x - fT, win.y + win.h, win.w + 2 * fT, fT);
    g.fillRect(win.x - fT, win.y, fT, win.h); g.fillRect(win.x + win.w, win.y, fT, win.h);
    g.fillRect(win.x, win.y + win.h * 0.2, win.w, fT * 0.5);
    g.fillRect(win.x + win.w * 0.5 - fT * 0.25, win.y + win.h * 0.2, fT * 0.5, win.h * 0.8);
    // gold leaf lettering on the glass
    const ly = win.y + win.h * 0.38;
    label(g, 'Café YaY', win.x + win.w / 2 + k * 0.012, ly + k * 0.012, win.h * 0.1, { color: '#1a1208', font: 'Georgia, serif', italic: true, weight: 'bold' });
    label(g, 'Café YaY', win.x + win.w / 2, ly, win.h * 0.1, { color: '#e8c060', font: 'Georgia, serif', italic: true, weight: 'bold', glow: c.lamps ? 'rgba(255,200,80,0.6)' : null, blur: 0.3 });
    label(g, c.night ? 'ÖPPET · OPEN' : 'KAFFE · BAKVERK', win.x + win.w / 2, ly + win.h * 0.075, win.h * 0.03, { color: '#e8c060', font: 'Georgia, serif', alpha: 0.9 });
    // café curtain rod (lower half café curtains)
    const cy = win.y + win.h * 0.62;
    g.fillStyle = '#b8903a'; g.fillRect(win.x, cy - k * 0.012, win.w, k * 0.024);
    for (const [x0, x1] of [[win.x, win.x + win.w * 0.5], [win.x + win.w * 0.5, win.x + win.w]]) {
      const cw = x1 - x0;
      g.fillStyle = rgba('#f4efe4', 0.88);
      g.beginPath(); g.moveTo(x0, cy);
      for (let i = 0; i <= 10; i++) g.lineTo(x0 + (cw * i) / 10, cy + (i % 2 ? k * 0.01 : 0));
      g.lineTo(x1, win.y + win.h); g.lineTo(x0, win.y + win.h); g.closePath(); g.fill();
      for (let i = 0; i < 10; i++) { g.fillStyle = lg(g, x0 + (cw * i) / 10, 0, x0 + (cw * (i + 1)) / 10, 0, [[0, 'rgba(0,0,0,0.12)'], [0.5, 'rgba(255,255,255,0.1)'], [1, 'rgba(0,0,0,0.12)']]); g.fillRect(x0 + (cw * i) / 10, cy, cw / 10, win.y + win.h - cy); }
      // lace edge
      g.fillStyle = rgba('#ffffff', 0.7);
      for (let x = x0; x < x1; x += k * 0.05) { g.beginPath(); g.arc(x + k * 0.025, cy + k * 0.012, k * 0.012, 0, TAU); g.fill(); }
    }
    if (c.xmas) A.fairy = Array.from({ length: 24 }, (_, i) => [win.x + (win.w * (i + 0.5)) / 24, win.y + win.h * 0.06 + Math.sin((i / 23) * Math.PI * 3) * win.h * 0.025]);
    // ---------------- chalkboard menu
    const cb = wallRect(V, -1.2, 1.55, 1.2, 2.75, D);
    blob(g, cb.x + cb.w / 2, cb.y + cb.h / 2 + k * 0.06, cb.w * 0.6, cb.h * 0.6, '#000000', 0.35);
    g.fillStyle = '#6a4424'; g.fillRect(cb.x - k * 0.05, cb.y - k * 0.05, cb.w + k * 0.1, cb.h + k * 0.1);
    g.fillStyle = lg(g, cb.x, cb.y, cb.x + cb.w, cb.y + cb.h, [[0, '#2c3430'], [1, '#1c2220']]);
    g.fillRect(cb.x, cb.y, cb.w, cb.h);
    // chalk dust smudges
    for (let i = 0; i < 12; i++) blob(g, cb.x + r() * cb.w, cb.y + r() * cb.h, cb.w * 0.15, cb.h * 0.08, '#ffffff', 0.04);
    const ch = cb.h / 9;
    const chalk = { color: '#f2f0e8', font: '"Comic Sans MS", "Segoe Print", "Bradley Hand", cursive' };
    label(g, 'Meny · Menu', cb.x + cb.w / 2, cb.y + ch * 0.9, ch * 0.85, Object.assign({ italic: true }, chalk));
    const items = [['Espresso', '28'], ['Cappuccino', '38'], ['Caffè Latte', '42'], ['Kanelbulle', '35'], ['Kardemummabulle', '35'], ['Prinsesstårta', '55']];
    items.forEach(([n, p], i) => {
      const yy = cb.y + ch * (2.2 + i * 1.0);
      label(g, n, cb.x + cb.w * 0.08, yy, ch * 0.62, Object.assign({ align: 'left', maxW: cb.w * 0.62 }, chalk));
      label(g, p + ':-', cb.x + cb.w * 0.92, yy, ch * 0.62, Object.assign({ align: 'right', color: '#f4d06a' }, chalk));
      g.strokeStyle = 'rgba(240,240,230,0.2)'; g.setLineDash([2, 4]); g.beginPath(); g.moveTo(cb.x + cb.w * 0.6, yy + ch * 0.18); g.lineTo(cb.x + cb.w * 0.8, yy + ch * 0.18); g.stroke(); g.setLineDash([]);
    });
    // chalk drawing: coffee cup
    g.strokeStyle = '#f2f0e8'; g.lineWidth = Math.max(1, ch * 0.05);
    const ccx = cb.x + cb.w * 0.86, ccy = cb.y + ch * 0.9;
    g.beginPath(); g.moveTo(ccx - ch * 0.3, ccy - ch * 0.2); g.lineTo(ccx - ch * 0.22, ccy + ch * 0.25); g.lineTo(ccx + ch * 0.22, ccy + ch * 0.25); g.lineTo(ccx + ch * 0.3, ccy - ch * 0.2); g.stroke();
    g.beginPath(); g.arc(ccx + ch * 0.33, ccy, ch * 0.1, -1.4, 1.4); g.stroke();
    // ---------------- shelves behind the counter (right)
    for (const Y of [1.75, 2.3]) {
      box(g, V, 2.4, 4.7, Y, Y + 0.04, D - 0.28, D, { front: '#5a3a22', bottom: '#3a2414', top: '#7a5232' });
      const zs = D - 0.14, ss = V.s(zs), sy = V.y(Y + 0.04, zs);
      let x = V.x(2.5, zs);
      while (x < V.x(4.6, zs)) {
        const kind = r();
        if (kind < 0.4) { // jar with coffee beans
          const jw = ss * 0.07, jh = ss * 0.18;
          g.fillStyle = 'rgba(220,235,240,0.35)'; g.fillRect(x, sy - jh, jw * 2, jh);
          g.fillStyle = r.pick(['#3a2414', '#5a3a1a', '#c8a060']); g.fillRect(x + jw * 0.1, sy - jh * 0.75, jw * 1.8, jh * 0.75);
          g.fillStyle = '#c0c0c0'; g.fillRect(x - jw * 0.05, sy - jh - ss * 0.02, jw * 2.1, ss * 0.025);
          g.fillStyle = 'rgba(255,255,255,0.4)'; g.fillRect(x + jw * 0.2, sy - jh * 0.9, jw * 0.2, jh * 0.7);
          x += jw * 2 + ss * 0.04;
        } else if (kind < 0.75) { // stacked cups
          const cw = ss * 0.06;
          for (let j = 0; j < 3; j++) {
            g.fillStyle = lg(g, x, 0, x + cw * 2, 0, [[0, '#c8c4bc'], [0.4, '#ffffff'], [1, '#b0aca4']]);
            g.beginPath(); g.moveTo(x, sy - j * ss * 0.05 - ss * 0.05); g.lineTo(x + cw * 2, sy - j * ss * 0.05 - ss * 0.05); g.lineTo(x + cw * 1.7, sy - j * ss * 0.05); g.lineTo(x + cw * 0.3, sy - j * ss * 0.05); g.fill();
          }
          x += cw * 2 + ss * 0.05;
        } else { // coffee bag
          const bw = ss * 0.12, bh = ss * 0.22;
          const col = r.pick(['#c8a878', '#2a2a2a', '#a83a2a', '#3a5a4a']);
          g.fillStyle = lg(g, x, 0, x + bw, 0, [[0, shade(col, -0.2)], [0.5, shade(col, 0.15)], [1, shade(col, -0.3)]]);
          g.fillRect(x, sy - bh, bw, bh);
          g.fillStyle = rgba('#f4efe4', 0.8); g.fillRect(x + bw * 0.15, sy - bh * 0.65, bw * 0.7, bh * 0.25);
          x += bw + ss * 0.03;
        }
      }
    }
    // clock on the brick wall
    const cq = sideQuad(V, XR, 4.6, 5.4, 1.9, 2.7);
    paintQuad(g, cq, (q, w, h) => {
      q.fillStyle = '#1a1a1a'; q.beginPath(); q.arc(w / 2, h / 2, w * 0.48, 0, TAU); q.fill();
      q.fillStyle = '#f4f0e6'; q.beginPath(); q.arc(w / 2, h / 2, w * 0.42, 0, TAU); q.fill();
      q.strokeStyle = '#1a1a1a'; q.lineWidth = w * 0.02;
      for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; q.beginPath(); q.moveTo(w / 2 + Math.cos(a) * w * 0.34, h / 2 + Math.sin(a) * w * 0.34); q.lineTo(w / 2 + Math.cos(a) * w * 0.39, h / 2 + Math.sin(a) * w * 0.39); q.stroke(); }
      q.lineWidth = w * 0.03; q.beginPath(); q.moveTo(w / 2, h / 2); q.lineTo(w / 2 + w * 0.2, h / 2 - w * 0.08); q.moveTo(w / 2, h / 2); q.lineTo(w / 2 - w * 0.05, h / 2 - w * 0.3); q.stroke();
    });
    // posters on the left wall
    const XL = -W / 2;
    const pq = sideQuad(V, XL, 5.7, 6.7, 1.45, 2.65);
    if (pq[0][0] > -sc.m - 400) paintQuad(g, pq, (q, w, h) => {
      q.fillStyle = '#e8d8b0'; q.fillRect(0, 0, w, h);
      q.fillStyle = '#a83a2a'; q.fillRect(w * 0.08, h * 0.06, w * 0.84, h * 0.6);
      q.fillStyle = '#f4e8c8'; q.beginPath(); q.ellipse(w / 2, h * 0.4, w * 0.25, w * 0.12, 0, 0, TAU); q.fill();
      q.fillStyle = '#3a2010'; q.beginPath(); q.ellipse(w / 2, h * 0.4, w * 0.2, w * 0.08, 0, 0, TAU); q.fill();
      label(q, 'CAFFÈ', w / 2, h * 0.78, h * 0.1, { color: '#2a1a10', weight: 'bold' });
      label(q, 'ROMA 1952', w / 2, h * 0.88, h * 0.05, { color: '#2a1a10' });
      q.strokeStyle = '#1a1a1a'; q.lineWidth = w * 0.04; q.strokeRect(0, 0, w, h);
    });
    // light & ambience
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = rg(g, L.cx, L.yF - k * 0.8, k * 0.5, Math.hypot(sc.w, sc.h) * 0.62, [[0, '#ffffff'], [0.5, '#e6ded6'], [1, '#7a706a']]);
    g.fillRect(-sc.m, -sc.m, sc.w + 2 * sc.m, sc.h + 2 * sc.m);
    g.fillStyle = c.amb; g.fillRect(-sc.m, -sc.m, sc.w + 2 * sc.m, sc.h + 2 * sc.m);
    g.globalCompositeOperation = 'source-over';
    // window light & re-brighten outside
    g.save(); g.globalCompositeOperation = 'screen'; g.globalAlpha = c.night ? 0.2 : 0.5;
    g.drawImage(A.street, win.x, win.y + win.h * 0.2, win.w, win.h * 0.42); g.restore();
    if (!c.night) {
      g.save(); g.globalCompositeOperation = 'lighter';
      const col = c.tod === 'golden' ? '#ffcf8a' : '#dfe8ff';
      const q = [P(-4.75, 0, D), P(-1.85, 0, D), P(0.2, 0, 3.0), P(-3.2, 0, 2.6)];
      g.fillStyle = lg(g, 0, q[0][1], 0, q[2][1], [[0, rgba(col, c.tod === 'overcast' ? 0.05 : 0.14)], [1, rgba(col, 0)]]);
      poly(g, q); g.fill(); g.restore();
    }
    // glossy floor reflection of the window
    g.save(); g.globalCompositeOperation = 'lighter';
    g.fillStyle = lg(g, 0, L.yF, 0, L.yF + k * 1.2, [[0, rgba(c.night ? '#ffc070' : '#c8d8f0', 0.16)], [1, 'rgba(0,0,0,0)']]);
    g.fillRect(win.x + win.w * 0.05, L.yF, win.w * 0.9, k * 1.2);
    g.restore();
  },
  animBack(ctx, t, sc) {
    const c = cfg(sc), A = sc.A, S = sc.S;
    const win = A.win, st = A.streetGeo;
    ctx.save();
    ctx.beginPath(); ctx.rect(win.x, win.y, win.w, win.h); ctx.clip();
    // cars
    for (const car of S.cars) {
      const p = ((car.p + t * car.sp) % 1.6 + 1.6) % 1.6 - 0.3;
      const x = win.x + p * win.w, y = st.road + (car.sp < 0 ? -st.s * 0.06 : 0);
      drawCar(ctx, x, y, st.s * 1.45, car.col, car.sp > 0 ? 1 : -1, c.lamps);
    }
    // passers-by (two sidewalk depths)
    for (const w of S.walkers) {
      const p = ((w.p + t * w.sp) % 1.4 + 1.4) % 1.4 - 0.2;
      const x = win.x + p * win.w, y = st.walk + w.d * st.s * 0.18;
      const s = st.s * w.s * (0.9 + w.d * 0.15);
      walker(ctx, x, y, s, t * 1.6 * Math.abs(w.sp) * 40 + w.p * 7, { color: w.col, hat: w.hat, coat: w.coat, bag: w.bag, umbrella: c.weather === 'rain' ? w.umb : null });
    }
    // weather
    if (c.weather === 'rain') {
      ctx.strokeStyle = 'rgba(210,220,235,0.45)'; ctx.lineWidth = Math.max(0.6, win.w * 0.0012);
      ctx.beginPath();
      for (const f of S.fx) { const y = (f.y + t * 1.1 * f.z) % 1; ctx.moveTo(win.x + f.x * win.w, win.y + y * win.h); ctx.lineTo(win.x + f.x * win.w - win.w * 0.004, win.y + y * win.h + win.h * 0.04 * f.z); }
      ctx.stroke();
    } else if (c.weather === 'snow') {
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      for (const f of S.fx) { const y = (f.y + t * 0.06 * f.z) % 1, x = (f.x + Math.sin(t + f.ph) * 0.01 + 1) % 1; ctx.beginPath(); ctx.arc(win.x + x * win.w, win.y + y * win.h, Math.max(0.7, win.w * 0.004 * f.z), 0, TAU); ctx.fill(); }
    } else if (c.weather === 'leaves') {
      for (let i = 0; i < 14; i++) {
        const f = S.fx[i];
        const y = (f.y + t * 0.07 * f.z) % 1, x = (f.x + Math.sin(t * 0.8 + f.ph) * 0.04 + t * 0.02) % 1;
        ctx.save(); ctx.translate(win.x + x * win.w, win.y + y * win.h); ctx.rotate(t * 2 * f.z + f.ph);
        ctx.fillStyle = ['#d8892a', '#c84a20', '#e8b030'][i % 3];
        ctx.beginPath(); ctx.ellipse(0, 0, win.w * 0.008, win.w * 0.004, 0, 0, TAU); ctx.fill(); ctx.restore();
      }
    }
    ctx.restore();
    if (A.fairy) A.fairy.forEach(([x, y], i) => glow(ctx, x, y, sc.L.k * 0.08, ['#ffd27a', '#ffb0a0', '#a0d0ff'][i % 3], 0.6 + 0.4 * Math.sin(t * 2 + i * 1.7)));
    // barista behind the counter (moves along the counter)
    const B = A.barista;
    if (B) {
      const ph = t * 0.25;
      const x = B.x0 + (B.x1 - B.x0) * (0.5 + 0.5 * Math.sin(ph) * Math.abs(Math.sin(ph * 0.5)));
      const bob = Math.sin(t * 3) * B.s * 0.004;
      drawBarista(ctx, x, B.y + bob, B.s, c);
    }
  },
  paintMid(g, sc) {
    const c = cfg(sc), L = sc.L, V = sc.V, r = sc.rng, A = sc.A, D = L.D, k = L.k;
    const P = V.p;
    // barista anchor (drawn animated in back layer, behind the counter)
    A.barista = { x0: V.x(0.3, D - 0.4), x1: V.x(2.0, D - 0.4), y: V.y(0, D - 0.4), s: V.s(D - 0.4) };
    // ---------------- counter
    const z0 = D - 0.85, z1 = D - 0.1;
    const wood = woodTex(sc.seed + 21, { w: 256, h: 128, base: '#4a2a18', light: '#6a3e22', dark: '#2a160a' });
    box(g, V, -1.6, 4.8, 0, 1.05, z0, z1, {
      front: (gg, pts) => {
        poly(gg, pts);
        const p = gg.createPattern(wood, 'repeat'); p.setTransform(new DOMMatrix([0, 1, 1, 0, 0, 0]));
        gg.fillStyle = p; gg.fill();
        // tongue & groove panels
        const x0 = pts[0][0], x1 = pts[1][0], y0 = pts[0][1], y1 = pts[2][1];
        gg.strokeStyle = 'rgba(0,0,0,0.35)'; gg.lineWidth = Math.max(1, k * 0.006);
        for (let x = x0; x < x1; x += k * 0.12) { gg.beginPath(); gg.moveTo(x, y0); gg.lineTo(x, y1); gg.stroke(); }
        gg.fillStyle = lg(gg, 0, y0, 0, y1, [[0, 'rgba(0,0,0,0.5)'], [0.15, 'rgba(0,0,0,0.1)'], [0.85, 'rgba(0,0,0,0.15)'], [1, 'rgba(0,0,0,0.5)']]);
        gg.fillRect(x0, y0, x1 - x0, y1 - y0);
      },
      side: '#2a1a10', top: '#2a1a10',
    });
    // marble counter top
    const marble = marbleTex(sc.seed + 22, '#eeeae4', '#8a8680', { size: 256 });
    box(g, V, -1.7, 4.9, 1.05, 1.11, z0 - 0.06, z1, {
      front: (gg, pts) => { poly(gg, pts); gg.fillStyle = '#d8d4cc'; gg.fill(); gg.fillStyle = lg(gg, 0, pts[0][1], 0, pts[2][1], [[0, 'rgba(255,255,255,0.5)'], [1, 'rgba(0,0,0,0.2)']]); gg.fill(); },
      top: (gg, pts) => { poly(gg, pts); gg.fillStyle = gg.createPattern(marble, 'repeat'); gg.fill(); },
      side: '#b8b4ac', bottom: '#8a8680',
    });
    // brass foot rail
    const fr = V.y(0.18, z0 - 0.15), frx0 = V.x(-1.6, z0 - 0.15), frx1 = V.x(4.8, z0 - 0.15);
    g.fillStyle = lg(g, 0, fr - k * 0.03, 0, fr + k * 0.03, [[0, '#fff0b0'], [0.4, '#c8983a'], [1, '#6a4a1a']]);
    g.fillRect(frx0, fr - k * 0.025, frx1 - frx0, k * 0.05);
    // pastry display case
    const pz = z0 + 0.25, ps = V.s(pz);
    const pdx0 = V.x(-0.3, pz), pdx1 = V.x(1.5, pz), pdy = V.y(1.11, pz), pdh = ps * 0.45;
    g.fillStyle = 'rgba(210,230,240,0.18)'; g.fillRect(pdx0, pdy - pdh, pdx1 - pdx0, pdh);
    for (const tier of [0, 1]) {
      const ty = pdy - tier * pdh * 0.48 - ps * 0.02;
      g.fillStyle = '#d8d4cc'; g.fillRect(pdx0 + ps * 0.02, ty - ps * 0.01, pdx1 - pdx0 - ps * 0.04, ps * 0.012);
      let x = pdx0 + ps * 0.06;
      while (x < pdx1 - ps * 0.12) {
        const kind = r.int(0, 3), pw = ps * 0.11;
        if (kind === 0) { // cinnamon bun
          g.fillStyle = rg(g, x + pw / 2, ty - pw * 0.3, 0, pw * 0.6, [[0, '#e8b070'], [0.7, '#b8702a'], [1, '#7a4010']]);
          g.beginPath(); g.ellipse(x + pw / 2, ty - pw * 0.25, pw * 0.5, pw * 0.3, 0, 0, TAU); g.fill();
          g.strokeStyle = '#7a4010'; g.lineWidth = Math.max(0.6, pw * 0.05); g.beginPath(); g.ellipse(x + pw / 2, ty - pw * 0.3, pw * 0.25, pw * 0.13, 0, 0, TAU * 0.8); g.stroke();
          g.fillStyle = '#ffffff'; for (let i = 0; i < 5; i++) g.fillRect(x + pw * (0.2 + 0.13 * i), ty - pw * 0.45 + (i % 2) * pw * 0.06, pw * 0.05, pw * 0.04);
        } else if (kind === 1) { // croissant
          g.fillStyle = lg(g, 0, ty - pw * 0.4, 0, ty, [[0, '#e8a850'], [1, '#a8621a']]);
          g.beginPath(); g.moveTo(x, ty - pw * 0.05); g.quadraticCurveTo(x + pw / 2, ty - pw * 0.7, x + pw, ty - pw * 0.05); g.quadraticCurveTo(x + pw / 2, ty - pw * 0.25, x, ty - pw * 0.05); g.fill();
        } else if (kind === 2) { // princess cake slice (green marzipan)
          g.fillStyle = '#8ac870'; g.beginPath(); g.moveTo(x, ty); g.lineTo(x + pw, ty); g.lineTo(x + pw * 0.8, ty - pw * 0.5); g.quadraticCurveTo(x + pw * 0.3, ty - pw * 0.75, x, ty - pw * 0.45); g.fill();
          g.fillStyle = '#f0e8d8'; g.fillRect(x + pw * 0.05, ty - pw * 0.18, pw * 0.9, pw * 0.08);
          g.fillStyle = '#e06a8a'; g.beginPath(); g.arc(x + pw * 0.45, ty - pw * 0.68, pw * 0.08, 0, TAU); g.fill();
        } else { // macarons
          for (let i = 0; i < 3; i++) { g.fillStyle = r.pick(['#f0a0c0', '#a0d8a0', '#f8e080', '#c0a0e0']); g.beginPath(); g.ellipse(x + pw * (0.2 + i * 0.3), ty - pw * 0.12, pw * 0.14, pw * 0.1, 0, 0, TAU); g.fill(); }
        }
        x += pw * 1.25;
      }
    }
    g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = Math.max(1, k * 0.008); g.strokeRect(pdx0, pdy - pdh, pdx1 - pdx0, pdh);
    g.fillStyle = lg(g, pdx0, pdy - pdh, pdx1, pdy, [[0, 'rgba(255,255,255,0.25)'], [0.3, 'rgba(255,255,255,0)'], [0.6, 'rgba(255,255,255,0.12)'], [0.7, 'rgba(255,255,255,0)']]);
    g.fillRect(pdx0, pdy - pdh, pdx1 - pdx0, pdh);
    g.fillStyle = '#b8903a'; g.fillRect(pdx0, pdy - pdh - ps * 0.015, pdx1 - pdx0, ps * 0.015);
    // espresso machine
    const ez = z0 + 0.3, es = V.s(ez), ex = V.x(2.9, ez), ey = V.y(1.11, ez);
    paintEspresso(g, ex, ey, es, c);
    A.steam = [[ex - es * 0.32, ey - es * 0.12, es], [ex + es * 0.1, ey - es * 0.56, es * 0.6]];
    // grinder
    const gx = V.x(4.15, ez);
    g.fillStyle = lg(g, gx - es * 0.08, 0, gx + es * 0.08, 0, [[0, '#2a2a2a'], [0.4, '#5a5a5a'], [1, '#1a1a1a']]);
    g.fillRect(gx - es * 0.07, ey - es * 0.32, es * 0.14, es * 0.32);
    g.fillStyle = 'rgba(120,70,30,0.8)';
    g.beginPath(); g.moveTo(gx - es * 0.08, ey - es * 0.55); g.lineTo(gx + es * 0.08, ey - es * 0.55); g.lineTo(gx + es * 0.04, ey - es * 0.32); g.lineTo(gx - es * 0.04, ey - es * 0.32); g.fill();
    // cups on counter near left end + register
    for (let i = 0; i < 3; i++) drink(g, V.x(-1.2 + i * 0.18, z0 + 0.15), V.y(1.11, z0 + 0.15), V.s(z0 + 0.15) * 0.14, 'coffee');
    // ---------------- patrons by the window (back-lit silhouettes)
    const tz = 4.3, ts = V.s(tz);
    const tx = V.x(-3.35, tz), ty = V.y(0, tz);
    const sil = c.night ? '#141018' : '#1e1a20';
    bistroChair(g, tx - ts * 0.42, ty, ts, '#1a120c');
    bistroChair(g, tx + ts * 0.42, ty, ts, '#1a120c');
    seated(g, tx - ts * 0.42, ty - ts * 0.47, ts, { color: sil, hair: 1, wide: 0.17, lean: 0.6, rim: c.lamps ? 'rgba(255,190,120,0.5)' : 'rgba(255,255,255,0.35)' });
    seated(g, tx + ts * 0.42, ty - ts * 0.47, ts, { color: shade(sil, 0.05), hair: 0, wide: 0.2, lean: -0.5, arm: 'cup', rim: c.lamps ? 'rgba(255,190,120,0.5)' : 'rgba(255,255,255,0.35)' });
    roundTable(g, tx, ty + ts * 0.02, ts, '#ece8e0', { r: 0.3 });
    drink(g, tx - ts * 0.1, ty + ts * 0.02 - ts * 0.74, ts * 0.12, 'coffee');
    drink(g, tx + ts * 0.12, ty + ts * 0.02 - ts * 0.74, ts * 0.16, 'tumbler', '#e8d0a0');
    // right side: reader at a table
    const rz = 3.9, rs = V.s(rz), rx = V.x(3.7, rz), ry = V.y(0, rz);
    if (rx < sc.w + rs) {
      bistroChair(g, rx, ry, rs, '#1a120c');
      const hd = seated(g, rx, ry - rs * 0.47, rs, { color: '#2a2226', hair: 3, wide: 0.2 });
      // newspaper held up in front
      g.save(); g.translate(hd.headX - rs * 0.02, hd.headY + rs * 0.16); g.rotate(-0.06);
      g.fillStyle = lg(g, -rs * 0.25, 0, rs * 0.25, 0, [[0, '#d8d4c6'], [0.5, '#f2eee2'], [0.52, '#d0ccbe'], [1, '#e8e4d8']]);
      g.fillRect(-rs * 0.25, -rs * 0.17, rs * 0.5, rs * 0.32);
      g.fillStyle = 'rgba(40,40,40,0.55)';
      g.fillRect(-rs * 0.22, -rs * 0.14, rs * 0.2, rs * 0.035);
      for (let i = 0; i < 6; i++) { g.fillRect(-rs * 0.22, -rs * 0.08 + i * rs * 0.035, rs * 0.19, rs * 0.01); g.fillRect(rs * 0.03, -rs * 0.14 + i * rs * 0.045, rs * 0.19, rs * 0.01); }
      g.fillStyle = 'rgba(60,60,60,0.35)'; g.fillRect(rs * 0.03, rs * 0.08, rs * 0.12, rs * 0.06);
      g.restore();
      g.fillStyle = '#2a2226'; for (const d of [-1, 1]) { g.beginPath(); g.ellipse(hd.headX + d * rs * 0.25, hd.headY + rs * 0.12, rs * 0.03, rs * 0.04, 0, 0, TAU); g.fill(); }
      roundTable(g, rx - rs * 0.05, ry + rs * 0.05, rs, '#ece8e0', { r: 0.28 });
      drink(g, rx - rs * 0.05, ry + rs * 0.05 - rs * 0.74, rs * 0.12, 'coffee');
    }
    // plants on the floor near counter end
    plant(g, V.x(-1.75, 6.2), V.y(0, 6.2), V.s(6.2) * 1.75, r, { kind: 'tall', leaf: '#2e5e34', leaf2: '#5e9246', pot: '#2a2a2a', n: 18, potH: 0.16 });
    // ---------------- pendant lamps
    const pl = [[-2.6, 4.6], [-0.4, 5.2], [1.8, 5.2], [3.9, 4.6], [-1.7, 3.0], [1.7, 3.0]];
    A.pend = [];
    for (const [X, Z] of pl) {
      const s = V.s(Z), x = V.x(X, Z), y = V.y(2.35 + (Z < 3.5 ? 0.25 : 0), Z);
      pendant(g, x, y, s, { style: 'dome', color: c.xmas ? '#8a2a2a' : '#2a5a46', on: c.lamps, top: V.y(L.Hc, Z), w: 0.2, glowA: 0.35 });
      A.pend.push([x, y, s]);
    }
    // warm pools of light on the counter from pendants
    if (c.lamps) for (const [x, y, s] of A.pend.slice(1, 3)) glow(g, x, V.y(1.11, D - 0.5), s * 0.6, '#ffc070', 0.25, 2, 0.3);
  },
  animMid(ctx, t, sc) {
    const A = sc.A;
    for (const [x, y, s] of A.steam) steam(ctx, x, y, s * 0.25, t);
    if (sc.A.pend && cfg(sc).lamps) for (const [x, y, s] of A.pend) glow(ctx, x, y + s * 0.03, s * 0.35, '#fff2c8', 0.15 + 0.05 * Math.sin(t * 2 + x));
  },
  paintTable(g, sc) {
    const c = cfg(sc);
    const top = marbleTex(sc.seed + 31, '#f2efe9', '#9a948c', { size: 512 });
    const leather = fabricTex(sc.seed + 32, c.xmas ? '#5a1a1e' : '#2e4a3c', { size: 128, period: 2, contrast: 0.05 });
    stdTable(g, sc, {
      top, topScale: 1.5, edge: '#b8903a', bevel: '#ffffff', light: c.lamps ? '#ffd8a0' : '#fff6e8', corner: 0.8, gloss: 0.8,
      tray: leather, rim: '#c8983a', rimStyle: 'metal', trayLines: 'rgba(240,210,140,0.18)',
    });
    // props
    const L = sc.L, tr = L.tray, s = L.unit * 0.14, free = L.nw - tr.w / 2 - L.rimW;
    if (free > s * 0.5) {
      const x = tr.x - L.rimW - free * 0.5, y = tr.y + tr.h * 0.8;
      drink(g, x, y, s, 'coffee');
      // latte art heart
      g.fillStyle = 'rgba(255,245,230,0.9)';
      g.beginPath(); const hx = x, hy = y - s * 0.32; g.moveTo(hx, hy + s * 0.03); g.bezierCurveTo(hx - s * 0.12, hy - s * 0.02, hx - s * 0.04, hy - s * 0.06, hx, hy - s * 0.02); g.bezierCurveTo(hx + s * 0.04, hy - s * 0.06, hx + s * 0.12, hy - s * 0.02, hx, hy + s * 0.03); g.fill();
      sc.A.cup = [x, y - s * 0.34, s];
      // cinnamon bun on plate
      const bx = tr.x + tr.w + L.rimW + free * 0.5, by = tr.y + tr.h * 0.82;
      blob(g, bx, by, s * 0.55, s * 0.14, '#000000', 0.45);
      g.fillStyle = lg(g, bx - s * 0.5, 0, bx + s * 0.5, 0, [[0, '#d8d4cc'], [0.5, '#ffffff'], [1, '#c8c4bc']]);
      g.beginPath(); g.ellipse(bx, by - s * 0.02, s * 0.5, s * 0.13, 0, 0, TAU); g.fill();
      g.fillStyle = rg(g, bx, by - s * 0.15, 0, s * 0.3, [[0, '#f0b878'], [0.7, '#c07a32'], [1, '#7a4214']]);
      g.beginPath(); g.ellipse(bx, by - s * 0.1, s * 0.28, s * 0.14, 0, 0, TAU); g.fill();
      g.strokeStyle = '#8a4a14'; g.lineWidth = s * 0.02; g.beginPath(); g.ellipse(bx, by - s * 0.13, s * 0.14, s * 0.06, 0, 0, TAU * 0.85); g.stroke();
      g.fillStyle = '#ffffff'; for (let i = 0; i < 7; i++) g.fillRect(bx - s * 0.2 + i * s * 0.06, by - s * 0.2 + (i % 2) * s * 0.03, s * 0.025, s * 0.02);
    }
  },
  animTable(ctx, t, sc) { if (sc.A.cup) { const [x, y, s] = sc.A.cup; steam(ctx, x, y, s * 0.9, t); } },
  paintFront(g, sc) {
    const c = cfg(sc);
    const vg = g.createRadialGradient(sc.L.cx, sc.h * 0.45, Math.min(sc.w, sc.h) * 0.3, sc.L.cx, sc.h * 0.5, Math.hypot(sc.w, sc.h) * 0.62);
    vg.addColorStop(0, 'rgba(20,10,0,0)'); vg.addColorStop(1, c.night ? 'rgba(10,5,10,0.6)' : 'rgba(30,15,5,0.4)');
    g.fillStyle = vg; g.fillRect(0, 0, sc.w, sc.h);
  },
};

function paintStreet(g, sc, c, win) {
  const r = makeRng(sc.seed + 77);
  const W = Math.ceil(Math.max(16, win.w * 1.4)), H = Math.ceil(Math.max(16, win.h * 1.4));
  const cv = makeCanvas(W, H); const q = cv.getContext('2d');
  skyGrad(q, 0, 0, W, H * 0.4, c.tod);
  if (c.night) stars(q, 0, 0, W, H * 0.2, r, 30);
  // facades across the street
  const base = H * 0.68;
  let x = -r() * W * 0.1;
  const cols = ['#d8b88a', '#c8705a', '#e8d8b0', '#8aa0a8', '#d89a6a', '#b8c0a0', '#e0c8c0'];
  while (x < W) {
    const bw = W * r.range(0.22, 0.34), bh = H * r.range(0.6, 0.85);
    const col = mix(r.pick(cols), c.night ? '#1a2030' : '#ffffff', c.night ? 0.55 : 0.0);
    q.fillStyle = col; q.fillRect(x, base - bh, bw, bh);
    q.fillStyle = 'rgba(0,0,0,0.12)'; q.fillRect(x + bw - W * 0.01, base - bh, W * 0.01, bh);
    q.fillStyle = shade(col, -0.2); q.fillRect(x - W * 0.005, base - bh - H * 0.015, bw + W * 0.01, H * 0.02);
    const fl = 4, wcols = 3;
    for (let j = 0; j < fl; j++) for (let i = 0; i < wcols; i++) {
      const wx = x + bw * (0.12 + i * 0.29), wy = base - bh + H * 0.06 + j * (bh - H * 0.2) / fl, ww = bw * 0.17, wh = (bh - H * 0.2) / fl * 0.6;
      if (wy + wh > base - H * 0.16) continue;
      const lit = (c.night || c.tod === 'dusk') && r() < 0.5;
      q.fillStyle = shade(col, 0.3); q.fillRect(wx - ww * 0.12, wy - wh * 0.08, ww * 1.24, wh * 1.16);
      q.fillStyle = lit ? r.pick(['#ffd78a', '#ffe8b0', '#ffc070']) : (c.night ? '#1a2030' : '#4a5a6a');
      q.fillRect(wx, wy, ww, wh);
      if (!lit) { q.fillStyle = 'rgba(255,255,255,0.25)'; q.fillRect(wx, wy, ww * 0.3, wh); }
      if (lit) glow(q, wx + ww / 2, wy + wh / 2, ww * 1.3, '#ffb050', 0.35);
      q.fillStyle = 'rgba(30,20,10,0.5)'; q.fillRect(wx - ww * 0.15, wy + wh, ww * 1.3, wh * 0.08);
    }
    // ground floor shop with awning
    const sy = base - H * 0.15;
    q.fillStyle = c.night ? '#ffcf80' : '#3a4048'; q.fillRect(x + bw * 0.1, sy, bw * 0.8, H * 0.15);
    if (c.night) glow(q, x + bw / 2, sy + H * 0.08, bw * 0.5, '#ffb050', 0.4);
    const aw = r.pick(['#a83a2a', '#2a5a3a', '#2a3a6a', '#c8a030']);
    for (let i = 0; i < 8; i++) { q.fillStyle = i % 2 ? '#f4efe4' : aw; q.fillRect(x + bw * 0.06 + (bw * 0.88 * i) / 8, sy - H * 0.04, bw * 0.88 / 8 + 0.5, H * 0.04); }
    x += bw;
  }
  // street lamp
  const lx = W * 0.2;
  q.fillStyle = '#1a1a1a'; q.fillRect(lx - W * 0.005, base - H * 0.42, W * 0.01, H * 0.5);
  q.fillRect(lx - W * 0.02, base - H * 0.45, W * 0.04, H * 0.04);
  if (c.night || c.tod === 'dusk') glow(q, lx, base - H * 0.43, W * 0.18, '#ffd28a', 0.8);
  // sidewalk & road
  q.fillStyle = c.night ? '#3a3a44' : '#9a948a'; q.fillRect(0, base, W, H * 0.06);
  const wet = c.weather === 'rain';
  q.fillStyle = lg(q, 0, base + H * 0.06, 0, H, [[0, c.night ? '#1a1c22' : wet ? '#3a3e44' : '#5a5a5e'], [1, c.night ? '#24262c' : '#6a6a6e']]);
  q.fillRect(0, base + H * 0.06, W, H);
  q.fillStyle = 'rgba(255,255,255,0.5)';
  for (let i = 0; i < 6; i++) q.fillRect(i * W * 0.2, base + H * 0.18, W * 0.1, H * 0.006);
  if (wet || c.night) { // reflections
    q.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 10; i++) q.fillStyle = 'rgba(255,200,120,0.06)', q.fillRect(r() * W, base + H * 0.08, W * 0.02, H * 0.2);
    q.globalCompositeOperation = 'source-over';
  }
  if (c.weather === 'snow') { q.fillStyle = 'rgba(240,245,255,0.8)'; q.fillRect(0, base - H * 0.004, W, H * 0.03); }
  if (c.weather === 'leaves') for (let i = 0; i < 40; i++) { q.fillStyle = r.pick(['#d8892a', '#c84a20', '#e8b030']); q.fillRect(r() * W, base + r() * H * 0.05, W * 0.006, H * 0.003); }
  // trees on sidewalk (autumn / summer)
  if (!c.night && c.weather !== 'snow') {
    const tx = W * 0.75;
    q.fillStyle = '#3a2a1a'; q.fillRect(tx - W * 0.008, base - H * 0.3, W * 0.016, H * 0.32);
    for (let i = 0; i < 14; i++) blob(q, tx + r.range(-1, 1) * W * 0.08, base - H * 0.38 + r.range(-1, 1) * H * 0.08, W * 0.06, W * 0.05, c.weather === 'leaves' ? r.pick(['#d8892a', '#c8602a', '#e8b030']) : r.pick(['#4a7a3a', '#6a9a4a']), 0.95, 0.6);
  }
  // awning of the café itself at the top of the window
  for (let i = 0; i < 14; i++) { q.fillStyle = i % 2 ? '#f4efe4' : '#2a5a46'; q.fillRect((W * i) / 14, 0, W / 14 + 0.5, H * 0.07); }
  q.fillStyle = 'rgba(0,0,0,0.25)'; q.fillRect(0, H * 0.07, W, H * 0.02);
  q.fillStyle = lg(q, 0, 0, W, H, [[0, 'rgba(255,255,255,0.1)'], [0.4, 'rgba(255,255,255,0)'], [0.55, 'rgba(255,255,255,0.07)'], [0.62, 'rgba(255,255,255,0)']]);
  q.fillRect(0, 0, W, H);
  g.drawImage(cv, win.x, win.y, win.w, win.h);
  sc.A.street = cv;
  sc.A.streetGeo = { walk: win.y + win.h * 0.7, road: win.y + win.h * 0.9, s: win.h * 0.21 };
}

function paintEspresso(g, x, y, s, c) {
  const w = s * 0.45, h = s * 0.48;
  blob(g, x, y, w * 1.2, s * 0.05, '#000000', 0.5);
  // body
  g.fillStyle = lg(g, x - w, 0, x + w, 0, [[0, '#6a6a6e'], [0.12, '#e8e8ec'], [0.3, '#9a9aa0'], [0.55, '#f4f4f8'], [0.75, '#8a8a90'], [1, '#4a4a50']]);
  roundRect(g, x - w, y - h, w * 2, h, s * 0.02); g.fill();
  // red side panels
  g.fillStyle = lg(g, 0, y - h, 0, y, [[0, '#c8302a'], [1, '#7a1a14']]);
  g.fillRect(x - w, y - h * 0.72, w * 0.18, h * 0.6); g.fillRect(x + w * 0.82, y - h * 0.72, w * 0.18, h * 0.6);
  // top rail with cups
  g.fillStyle = '#b8b8c0'; g.fillRect(x - w * 1.02, y - h - s * 0.02, w * 2.04, s * 0.02);
  for (let i = 0; i < 5; i++) {
    const cx = x - w * 0.75 + i * w * 0.37;
    g.fillStyle = lg(g, cx - s * 0.04, 0, cx + s * 0.04, 0, [[0, '#c8c4bc'], [0.5, '#ffffff'], [1, '#a8a49c']]);
    g.beginPath(); g.moveTo(cx - s * 0.04, y - h - s * 0.075); g.lineTo(cx + s * 0.04, y - h - s * 0.075); g.lineTo(cx + s * 0.03, y - h - s * 0.02); g.lineTo(cx - s * 0.03, y - h - s * 0.02); g.fill();
  }
  // gauges
  for (const gx of [x + w * 0.55]) {
    g.fillStyle = '#2a2a2a'; g.beginPath(); g.arc(gx, y - h * 0.72, s * 0.045, 0, TAU); g.fill();
    g.fillStyle = '#f4f0e6'; g.beginPath(); g.arc(gx, y - h * 0.72, s * 0.037, 0, TAU); g.fill();
    g.strokeStyle = '#c82a2a'; g.lineWidth = Math.max(0.6, s * 0.005); g.beginPath(); g.moveTo(gx, y - h * 0.72); g.lineTo(gx + s * 0.025, y - h * 0.74); g.stroke();
  }
  // brand plate
  g.fillStyle = '#c8983a'; g.fillRect(x - w * 0.45, y - h * 0.8, w * 0.7, h * 0.12); g.fillStyle = '#5a1a10'; g.fillRect(x - w * 0.4, y - h * 0.77, w * 0.6, h * 0.06);
  // group heads & portafilters
  for (const gx of [x - w * 0.42, x + w * 0.42]) {
    g.fillStyle = lg(g, gx - s * 0.06, 0, gx + s * 0.06, 0, [[0, '#6a6a70'], [0.5, '#f0f0f4'], [1, '#5a5a60']]);
    g.fillRect(gx - s * 0.05, y - h * 0.38, s * 0.1, s * 0.07);
    g.fillStyle = '#1a1a1a'; g.save(); g.translate(gx, y - h * 0.3); g.rotate(0.15); g.fillRect(0, -s * 0.012, s * 0.16, s * 0.024); g.restore();
    // cup under group
    g.fillStyle = '#f4f0ea'; g.fillRect(gx - s * 0.03, y - s * 0.12, s * 0.06, s * 0.05);
  }
  // drip tray
  g.fillStyle = '#3a3a3e'; g.fillRect(x - w * 0.95, y - s * 0.07, w * 1.9, s * 0.03);
  g.fillStyle = 'rgba(255,255,255,0.3)'; for (let i = 0; i < 18; i++) g.fillRect(x - w * 0.9 + i * w * 0.1, y - s * 0.065, w * 0.04, s * 0.004);
  // steam wand
  g.strokeStyle = '#d8d8dc'; g.lineWidth = Math.max(1, s * 0.012);
  g.beginPath(); g.moveTo(x - w * 0.85, y - h * 0.5); g.quadraticCurveTo(x - w * 1.1, y - h * 0.4, x - w * 0.72, y - s * 0.12); g.stroke();
  // specular
  g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillRect(x - w * 0.55, y - h * 0.95, w * 0.05, h * 0.4);
  void c;
}

function drawCar(ctx, x, y, s, col, dir, lights) {
  const w = s * 1.4, h = s * 0.3;
  ctx.save(); ctx.translate(x, y); ctx.scale(dir, 1);
  ctx.fillStyle = col;
  roundRect(ctx, -w / 2, -h, w, h * 0.65, h * 0.2); ctx.fill();
  ctx.beginPath(); ctx.moveTo(-w * 0.3, -h); ctx.lineTo(-w * 0.18, -h * 1.6); ctx.lineTo(w * 0.2, -h * 1.6); ctx.lineTo(w * 0.33, -h); ctx.fill();
  ctx.fillStyle = 'rgba(160,190,220,0.7)';
  ctx.beginPath(); ctx.moveTo(-w * 0.25, -h * 1.02); ctx.lineTo(-w * 0.16, -h * 1.5); ctx.lineTo(w * 0.17, -h * 1.5); ctx.lineTo(w * 0.27, -h * 1.02); ctx.fill();
  ctx.fillStyle = '#111';
  for (const wx of [-w * 0.3, w * 0.3]) { ctx.beginPath(); ctx.arc(wx, -h * 0.32, h * 0.3, 0, TAU); ctx.fill(); }
  ctx.fillStyle = 'rgba(255,255,255,0.3)'; ctx.fillRect(-w * 0.45, -h * 0.85, w * 0.9, h * 0.06);
  if (lights) { glow(ctx, w * 0.5, -h * 0.6, s * 0.4, '#fff4d0', 0.8); glow(ctx, -w * 0.5, -h * 0.6, s * 0.2, '#ff3020', 0.7); }
  ctx.restore();
}

function drawBarista(ctx, x, y, s, c) {
  // only upper body is visible above the counter (counter is in the mid layer)
  const col = '#2a2a2e';
  ctx.save();
  ctx.fillStyle = col;
  const top = y - s * 1.72;
  ctx.beginPath();
  ctx.moveTo(x - s * 0.2, y - s * 0.9); ctx.lineTo(x - s * 0.21, top + s * 0.3); ctx.quadraticCurveTo(x - s * 0.2, top + s * 0.22, x - s * 0.08, top + s * 0.2);
  ctx.lineTo(x + s * 0.08, top + s * 0.2); ctx.quadraticCurveTo(x + s * 0.2, top + s * 0.22, x + s * 0.21, top + s * 0.3); ctx.lineTo(x + s * 0.2, y - s * 0.9); ctx.closePath(); ctx.fill();
  // apron
  ctx.fillStyle = '#7a4a2a'; ctx.fillRect(x - s * 0.13, top + s * 0.4, s * 0.26, s * 0.45);
  ctx.strokeStyle = '#7a4a2a'; ctx.lineWidth = s * 0.012; ctx.beginPath(); ctx.moveTo(x - s * 0.1, top + s * 0.4); ctx.lineTo(x - s * 0.05, top + s * 0.22); ctx.moveTo(x + s * 0.1, top + s * 0.4); ctx.lineTo(x + s * 0.05, top + s * 0.22); ctx.stroke();
  // head (skin) + hair
  ctx.fillStyle = '#c89070'; ctx.fillRect(x - s * 0.03, top + s * 0.12, s * 0.06, s * 0.1);
  ctx.fillStyle = rg(ctx, x - s * 0.02, top + s * 0.06, 0, s * 0.1, [[0, '#e0a888'], [1, '#a87050']]);
  ctx.beginPath(); ctx.ellipse(x, top + s * 0.07, s * 0.065, s * 0.08, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#3a2418'; ctx.beginPath(); ctx.ellipse(x, top + s * 0.03, s * 0.07, s * 0.055, 0, Math.PI, TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(x + s * 0.02, top - s * 0.02, s * 0.03, 0, TAU); ctx.fill();
  ctx.restore();
  void c;
}

function steam(ctx, x, y, s, t) {
  for (let i = 0; i < 5; i++) {
    const p = ((t * 0.3 + i / 5) % 1);
    const yy = y - p * s * 1.6;
    const xx = x + Math.sin(t * 1.3 + i * 2 + p * 4) * s * 0.14 * p;
    blob(ctx, xx, yy, s * (0.1 + p * 0.25), s * (0.1 + p * 0.25), '#ffffff', 0.2 * Math.sin(p * Math.PI));
  }
}
