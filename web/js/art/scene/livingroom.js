// Scene: cosy Scandinavian living room – fireplace, bookshelves, window with snow/rain, cat.
import {
  TAU, clamp, lerp, rgba, mix, shade, lg, rg, poly, roundRect, glow, blob, noise1, flicker, makeRng,
  patternTex, planksTex, woodTex, fabricTex, feltTex, brickTex, skyGrad, stars, moon, cloud, spruce,
  painting, books, armchair, curtain, plant, candle, flame, box, floorTex, drink, makeCanvas, paintQuad,
} from './common.js';
import { roomShell, wallRect, sideQuad, stdTable } from './base.js';

const VAR = [
  { tod: 'snow', weather: 'snow', wall: '#a7b6a0', fire: true, amb: '#f4f1ee', rug: ['#e9e1d2', '#b5483c', '#2f4858'] },
  { tod: 'overcast', weather: 'rain', wall: '#9aabba', fire: true, amb: '#d9dbe2', rug: ['#d8d2c4', '#3c5a74', '#c48a3a'] },
  { tod: 'golden', weather: 'clear', wall: '#dcc8a6', fire: false, amb: '#fff1de', rug: ['#efe6d4', '#c46a3c', '#5f7d4a'], summer: true },
  { tod: 'night', weather: 'snow', wall: '#6f8a76', fire: true, amb: '#6a6680', rug: ['#e4dccb', '#8a2f2f', '#24384a'] },
  { tod: 'dusk', weather: 'snow', wall: '#b9948a', fire: true, amb: '#8f849c', rug: ['#efe6d6', '#a8282e', '#2e5a3a'], xmas: true },
];

function cfg(sc) {
  const v = VAR[sc.variant];
  const night = sc.night || v.tod === 'night';
  return Object.assign({}, v, { tod: sc.night ? 'night' : v.tod, night, amb: sc.night ? '#5e5a76' : v.amb, fire: v.fire || sc.night });
}

export default {
  room: () => ({ W: 9, Hc: 2.7, D: 6.5, E: 1.15, kf: 0.2 }),
  palette(sc) {
    const c = cfg(sc);
    return { felt: '#2d5a5a', wood: '#8a5a32', light: c.night ? '#ffb46a' : '#ffe2b8', ambient: c.amb, accent: '#e8a25a' };
  },
  setup(sc) {
    const r = makeRng(sc.seed + 17);
    sc.S.flakes = Array.from({ length: 140 }, () => ({ x: r(), y: r(), z: r.range(0.3, 1), ph: r() * TAU }));
    sc.S.drops = Array.from({ length: 90 }, () => ({ x: r(), y: r(), z: r.range(0.4, 1), l: r.range(0.5, 1) }));
    sc.S.sparks = Array.from({ length: 16 }, () => ({ x: r(), age: r(), sp: r.range(0.6, 1.4), dr: r.range(-1, 1) }));
    sc.S.motes = Array.from({ length: 40 }, () => ({ x: r(), y: r(), ph: r() * TAU, sp: r.range(0.2, 0.6) }));
    sc.S.xl = Array.from({ length: 46 }, () => ({ u: r(), v: r(), c: r.pick(['#ffcf6a', '#ff5a4a', '#6ab0ff', '#7dff8a', '#ffd9a0']), ph: r() * TAU, sp: r.range(0.6, 2) }));
  },
  paintBack(g, sc) {
    const c = cfg(sc), L = sc.L, V = sc.V, r = sc.rng, A = sc.A;
    const { W, D, Hc, k } = L;
    // ---------------- textures
    const wp = patternTex(160, c.wall, (q, S) => { // subtle Scandinavian leaf wallpaper
      q.fillStyle = rgba(shade(c.wall, 0.16), 0.55);
      for (const [x, y] of [[0, 0], [S / 2, S / 2]]) {
        for (let i = 0; i < 5; i++) {
          const a = -Math.PI / 2 + (i - 2) * 0.5;
          q.save(); q.translate(x, y + S * 0.12); q.rotate(a + Math.PI / 2);
          q.beginPath(); q.ellipse(0, -S * 0.11, S * 0.035, S * 0.1, 0, 0, TAU); q.fill(); q.restore();
        }
        q.fillRect(x - 1, y + S * 0.12, 2, S * 0.12);
      }
      q.fillStyle = rgba(shade(c.wall, -0.1), 0.35);
      for (const [x, y] of [[S / 2, 0], [0, S / 2]]) { q.beginPath(); q.arc(x, y, S * 0.02, 0, TAU); q.fill(); }
    });
    const floor = planksTex(sc.seed + 3, { base: '#b98a5a', light: '#d9ae7c', dark: '#7a5230', planks: 6, size: 768 });
    roomShell(g, sc, {
      wall: c.wall, wallTex: wp, wallMpp: 0.0045, floor: '#a87a4c', floorTex: floor, floorMpp: 1.6 / 768 * 1.0,
      ceil: '#ece6dc', ceilTex: planksTex(sc.seed + 8, { base: '#e9e2d6', light: '#f6f1e8', dark: '#cfc6b6', planks: 8, size: 512, vertical: true, seam: 'rgba(90,70,50,0.35)' }), ceilMpp: 1.4 / 512, skirting: '#f3efe6', skirtH: 0.12, crown: '#f6f2ea', crownH: 0.07, ao: 0.3,
    });
    const P = V.p;
    // ---------------- wainscoting (lower panels)
    const wy = 0.92;
    const wr = wallRect(V, -W / 2, 0.12, W / 2, wy, D);
    g.fillStyle = lg(g, 0, wr.y, 0, wr.y + wr.h, [[0, '#f4f0e8'], [1, '#e2dccf']]);
    g.fillRect(wr.x, wr.y, wr.w, wr.h);
    g.fillStyle = '#fbf8f2'; g.fillRect(wr.x, wr.y - k * 0.04, wr.w, k * 0.05);
    g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(wr.x, wr.y + k * 0.01, wr.w, k * 0.02);
    const pw = 0.8;
    g.save(); g.beginPath(); g.rect(wr.x, wr.y - k, wr.w, wr.h + k * 2); g.clip();
    for (let X = -Math.ceil(W / 2 / pw) * pw; X < W / 2; X += pw) {
      const pr = wallRect(V, X + 0.1, 0.24, X + pw - 0.1, wy - 0.12, D);
      g.strokeStyle = 'rgba(0,0,0,0.12)'; g.lineWidth = Math.max(1, k * 0.012); g.strokeRect(pr.x, pr.y, pr.w, pr.h);
      g.strokeStyle = 'rgba(255,255,255,0.7)'; g.strokeRect(pr.x + k * 0.012, pr.y + k * 0.012, pr.w, pr.h);
    }
    g.restore();
    // ---------------- window (left)
    const win = wallRect(V, -3.45, 0.95, -1.35, 2.32, D);
    A.win = win;
    paintOutside(g, sc, c, win);
    // frame + mullions
    const fT = k * 0.07;
    g.fillStyle = '#f7f4ee';
    g.fillRect(win.x - fT, win.y - fT, win.w + fT * 2, fT); g.fillRect(win.x - fT, win.y + win.h, win.w + fT * 2, fT * 0.6);
    g.fillRect(win.x - fT, win.y, fT, win.h); g.fillRect(win.x + win.w, win.y, fT, win.h);
    g.fillRect(win.x + win.w / 2 - fT * 0.5, win.y, fT, win.h);
    g.fillRect(win.x, win.y + win.h * 0.36 - fT * 0.35, win.w, fT * 0.7);
    g.strokeStyle = 'rgba(0,0,0,0.18)'; g.lineWidth = Math.max(1, k * 0.008);
    g.strokeRect(win.x, win.y, win.w, win.h);
    // sill (deep)
    const sl = [P(-3.6, 0.95, D), P(-1.2, 0.95, D), P(-1.2, 0.95, D - 0.22), P(-3.6, 0.95, D - 0.22)];
    poly(g, sl); g.fillStyle = '#f2eee6'; g.fill();
    const sf = [P(-3.6, 0.95, D - 0.22), P(-1.2, 0.95, D - 0.22), P(-1.2, 0.9, D - 0.22), P(-3.6, 0.9, D - 0.22)];
    poly(g, sf); g.fillStyle = '#d8d2c6'; g.fill();
    // sill decor
    const s1 = V.s(D - 0.12);
    if (c.xmas) { // Swedish advent candlestick (electric)
      const ax = V.x(-2.4, D - 0.12), ay = V.y(0.95, D - 0.12);
      g.fillStyle = '#2b1a10';
      g.beginPath(); g.moveTo(ax - s1 * 0.32, ay); g.lineTo(ax + s1 * 0.32, ay); g.lineTo(ax, ay - s1 * 0.22); g.closePath(); g.fill();
      A.advent = [];
      for (let i = 0; i < 7; i++) {
        const t = (i - 3) / 3;
        const bx = ax + t * s1 * 0.28, by = ay - s1 * (0.22 - Math.abs(t) * 0.15) - s1 * 0.02;
        g.fillStyle = '#f2ead6'; g.fillRect(bx - s1 * 0.008, by - s1 * 0.05, s1 * 0.016, s1 * 0.05);
        A.advent.push([bx, by - s1 * 0.06]);
      }
    } else {
      plant(g, V.x(-3.1, D - 0.12), V.y(0.95, D - 0.12), s1 * 0.4, r, { kind: 'monstera', leaf: '#3f7a3e', leaf2: '#6aa04a', pot: '#e9e3d6', n: 7 });
      candle(g, V.x(-1.75, D - 0.1), V.y(0.95, D - 0.1), s1 * 0.12, '#f4ecd8');
      A.sillCandle = [V.x(-1.75, D - 0.1), V.y(0.95, D - 0.1) - s1 * 0.14, s1 * 0.03];
    }
    // curtains
    const cw = win.w * 0.24;
    curtain(g, win.x - fT - cw * 0.65, win.y - fT * 2.2, cw, (V.y(0.15, D) - win.y), c.summer ? '#efe3cf' : '#e4d9c4', r, { folds: 6, tie: 0.55, side: -1 });
    curtain(g, win.x + win.w + fT - cw * 0.35, win.y - fT * 2.2, cw, (V.y(0.15, D) - win.y), c.summer ? '#efe3cf' : '#e4d9c4', r, { folds: 6, tie: 0.55, side: 1 });
    g.fillStyle = '#8a6a4a'; g.fillRect(win.x - cw * 0.9, win.y - fT * 2.6, win.w + cw * 1.8, k * 0.03);
    // ---------------- fireplace (right)
    paintFireplace(g, sc, c);
    // ---------------- central shelving unit
    paintShelves(g, sc, c);
    // ---------------- side walls: frames left, sideboard right
    sideGallery(g, sc, c);
    // ---------------- rug
    const rugTex = patternTex(200, c.rug[0], (q, S) => {
      q.strokeStyle = c.rug[1]; q.lineWidth = S * 0.05;
      q.beginPath(); q.moveTo(S / 2, S * 0.1); q.lineTo(S * 0.9, S / 2); q.lineTo(S / 2, S * 0.9); q.lineTo(S * 0.1, S / 2); q.closePath(); q.stroke();
      q.fillStyle = c.rug[2];
      q.beginPath(); q.moveTo(S / 2, S * 0.32); q.lineTo(S * 0.68, S / 2); q.lineTo(S / 2, S * 0.68); q.lineTo(S * 0.32, S / 2); q.closePath(); q.fill();
      q.fillStyle = c.rug[1];
      for (const [x, y] of [[0, 0], [S, 0], [0, S], [S, S]]) { q.beginPath(); q.arc(x, y, S * 0.08, 0, TAU); q.fill(); }
    });
    const rq = [P(-2.3, 0, D - 0.9), P(2.3, 0, D - 0.9), P(2.3, 0, 2.2), P(-2.3, 0, 2.2)];
    g.save(); poly(g, rq); g.clip();
    floorTex(g, V, rugTex, 0.75 / 200, { zFar: D - 0.9, yBot: sc.h + sc.m });
    const fz = feltTex(sc.seed + 4, '#808080', { size: 128, fuzz: 0.4, mottle: 0.3 });
    g.globalCompositeOperation = 'overlay'; g.globalAlpha = 0.5;
    floorTex(g, V, fz, 0.004, { zFar: D - 0.9, yBot: sc.h + sc.m });
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    g.restore();
    g.strokeStyle = rgba(c.rug[1], 0.9); g.lineWidth = Math.max(1, V.s(D - 1) * 0.04);
    g.beginPath(); g.moveTo(...rq[0]); g.lineTo(...rq[1]); g.stroke();
    // fringe
    g.strokeStyle = rgba('#f4ecdc', 0.8); g.lineWidth = Math.max(0.5, k * 0.006);
    for (let X = -2.3; X <= 2.3; X += 0.05) { const a = P(X, 0, D - 0.9), b = P(X, 0, D - 0.98); g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); }
    // ---------------- furniture in the room
    // armchair in front of window
    const zA = 5.25, sA = V.s(zA);
    const chairTex = fabricTex(sc.seed + 5, c.summer ? '#c8a26a' : '#c06a46', { size: 96, period: 3 });
    armchair(g, V.x(-2.5, zA), V.y(0, zA), sA, c.summer ? '#c8a26a' : '#c06a46', { tex: chairTex, width: 0.95, backH: 1.0 });
    A.cat = { x: V.x(-2.5, zA), y: V.y(0.5, zA), s: sA };
    // throw blanket over arm
    g.fillStyle = lg(g, 0, V.y(0.7, zA), 0, V.y(0.2, zA), [[0, '#e9e2d0'], [1, '#c9bfa8']]);
    g.beginPath();
    const bx = V.x(-2.05, zA);
    g.moveTo(bx - sA * 0.1, V.y(0.72, zA)); g.quadraticCurveTo(bx + sA * 0.05, V.y(0.75, zA), bx + sA * 0.08, V.y(0.66, zA));
    g.lineTo(bx + sA * 0.1, V.y(0.2, zA)); g.lineTo(bx - sA * 0.12, V.y(0.24, zA)); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(160,140,110,0.5)'; g.lineWidth = Math.max(1, sA * 0.008);
    for (let i = 1; i < 6; i++) { g.beginPath(); g.moveTo(bx - sA * 0.1 + i * sA * 0.035, V.y(0.7, zA)); g.lineTo(bx - sA * 0.12 + i * sA * 0.04, V.y(0.24, zA)); g.stroke(); }
    // floor lamp
    const zl = 5.6, sl2 = V.s(zl), lx = V.x(-1.05, zl), ly = V.y(0, zl);
    blob(g, lx, ly, sl2 * 0.2, sl2 * 0.04, '#000000', 0.5);
    g.fillStyle = '#2a2a2a'; g.beginPath(); g.ellipse(lx, ly, sl2 * 0.16, sl2 * 0.03, 0, 0, TAU); g.fill();
    g.strokeStyle = '#3a3a3a'; g.lineWidth = Math.max(1, sl2 * 0.02);
    g.beginPath(); g.moveTo(lx, ly); g.lineTo(lx, ly - sl2 * 1.42); g.stroke();
    const shy = ly - sl2 * 1.62;
    g.fillStyle = lg(g, lx - sl2 * 0.2, 0, lx + sl2 * 0.2, 0, [[0, '#d9c9a8'], [0.5, '#fff3d6'], [1, '#c9b48e']]);
    g.beginPath(); g.moveTo(lx - sl2 * 0.12, shy); g.lineTo(lx + sl2 * 0.12, shy); g.lineTo(lx + sl2 * 0.2, shy + sl2 * 0.28); g.lineTo(lx - sl2 * 0.2, shy + sl2 * 0.28); g.closePath(); g.fill();
    A.lamp = [lx, shy + sl2 * 0.16, sl2];
    // plant in right corner
    const zp = 5.7;
    plant(g, V.x(3.95, zp), V.y(0, zp), V.s(zp) * 1.7, r, { kind: 'tall', leaf: '#2e5e34', leaf2: '#5e9246', pot: '#d8cfc0', n: 16, potH: 0.18, potW: 0.2 });
    // Christmas tree
    if (c.xmas) {
      const zt = 5.3, st = V.s(zt), tx = V.x(-4.0, zt), ty = V.y(0, zt);
      blob(g, tx, ty, st * 0.6, st * 0.08, '#000000', 0.5);
      g.fillStyle = '#b03030'; g.fillRect(tx - st * 0.15, ty - st * 0.25, st * 0.3, st * 0.25);
      spruce(g, tx, ty - st * 0.2, st * 1.95, '#1f4a2c', 0);
      A.tree = { x: tx, y: ty - st * 0.2, h: st * 1.95 };
      // baubles
      for (let i = 0; i < 18; i++) {
        const v = r.range(0.1, 0.85), u = r.range(-1, 1) * (1 - v) * 0.36;
        const bx2 = tx + u * st * 1.95, by2 = ty - st * 0.2 - st * 0.1 - v * st * 1.65;
        const col = r.pick(['#c8202a', '#e8c040', '#d8d8e0']);
        g.fillStyle = rg(g, bx2 - st * 0.01, by2 - st * 0.01, 0, st * 0.035, [[0, shade(col, 0.6)], [0.5, col], [1, shade(col, -0.5)]]);
        g.beginPath(); g.arc(bx2, by2, st * 0.03, 0, TAU); g.fill();
      }
      // star
      g.fillStyle = '#ffd860';
      const sx = tx, sy = ty - st * 0.2 - st * 1.95 - st * 0.02;
      g.beginPath();
      for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i & 1 ? st * 0.04 : st * 0.09; g.lineTo(sx + Math.cos(a) * rr, sy + Math.sin(a) * rr); }
      g.fill();
      A.star = [sx, sy, st];
      // presents
      for (let i = 0; i < 3; i++) {
        const px = tx + (i - 1) * st * 0.3 + st * 0.2, pw = st * r.range(0.18, 0.28), ph = st * r.range(0.14, 0.24);
        const col = r.pick(['#c8202a', '#2a6a3a', '#e8d8b0', '#2a4a8a']);
        g.fillStyle = lg(g, px - pw / 2, 0, px + pw / 2, 0, [[0, shade(col, -0.2)], [1, shade(col, 0.15)]]);
        g.fillRect(px - pw / 2, ty - ph, pw, ph);
        g.fillStyle = '#f0d060'; g.fillRect(px - pw * 0.06, ty - ph, pw * 0.12, ph); g.fillRect(px - pw / 2, ty - ph * 0.6, pw, ph * 0.1);
      }
    }
    // ---------------- lighting
    // window light shaft on floor (daylight)
    if (!c.night && c.tod !== 'dusk') {
      g.save();
      g.globalCompositeOperation = 'lighter';
      const col = c.tod === 'golden' ? '#ffcf8a' : '#cfe0ff';
      const a = c.tod === 'golden' ? 0.22 : c.tod === 'overcast' ? 0.06 : 0.1;
      const q = [P(-3.45, 0.02, D - 0.05), P(-1.35, 0.02, D - 0.05), P(-0.3, 0, 3.2), P(-2.4, 0, 2.8)];
      g.fillStyle = lg(g, 0, q[0][1], 0, q[2][1], [[0, rgba(col, a)], [1, rgba(col, 0)]]);
      poly(g, q); g.fill();
      g.restore();
    }
    // room shading: light falls off towards the corners & ceiling
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = rg(g, L.cx + k * 0.8, L.yF - k * 0.6, k * 0.5, Math.hypot(sc.w, sc.h) * 0.6, [[0, '#ffffff'], [0.45, '#ece6e0'], [1, '#8f8580']]);
    g.fillRect(-sc.m, -sc.m, sc.w + sc.m * 2, sc.h + sc.m * 2);
    // ambient darkening
    g.fillStyle = c.amb;
    g.fillRect(-sc.m, -sc.m, sc.w + sc.m * 2, sc.h + sc.m * 2);
    // keep the window bright
    g.globalCompositeOperation = 'source-over';
    // light pools (after multiply → they really light the scene)
    const lampOn = c.night || c.tod === 'dusk' || c.tod === 'overcast';
    if (lampOn) {
      const [lx2, ly2, s2] = A.lamp;
      glow(g, lx2, ly2 + s2 * 0.1, s2 * 2.4, '#ffb766', c.night ? 0.55 : 0.35);
      glow(g, lx2, ly2 + s2 * 1.6, s2 * 1.4, '#ffb766', 0.3, 2, 0.25);
      g.fillStyle = rg(g, lx2, ly2, 0, s2 * 0.25, [[0, 'rgba(255,240,200,1)'], [1, 'rgba(255,200,120,0.6)']]);
      g.beginPath(); g.moveTo(lx2 - s2 * 0.12, ly2 - s2 * 0.16); g.lineTo(lx2 + s2 * 0.12, ly2 - s2 * 0.16); g.lineTo(lx2 + s2 * 0.2, ly2 + s2 * 0.12); g.lineTo(lx2 - s2 * 0.2, ly2 + s2 * 0.12); g.closePath(); g.fill();
    }
    if (A.shelfLamp) { const [a1, a2, a3] = A.shelfLamp; glow(g, a1, a2, a3 * 1.6, '#ffc078', lampOn ? 0.5 : 0.22); }
    if (A.sideLamp) { const [a1, a2, a3] = A.sideLamp; glow(g, a1, a2, a3 * 1.8, '#ffc078', lampOn ? 0.5 : 0.25); }
    // re-light the window (outside not affected by the room ambient)
    g.save();
    g.globalCompositeOperation = 'screen';
    g.globalAlpha = c.night ? 0.15 : 0.55;
    g.drawImage(A.outside, win.x, win.y, win.w, win.h);
    g.restore();
    // window glazing frame re-draw thin
    g.fillStyle = mix('#f7f4ee', c.amb, 0.5);
    g.fillRect(win.x + win.w / 2 - fT * 0.5, win.y, fT, win.h);
    g.fillRect(win.x, win.y + win.h * 0.36 - fT * 0.35, win.w, fT * 0.7);
    if (c.fire) glow(g, A.fire.x + A.fire.w / 2, A.fire.y + A.fire.h * 0.8, k * 3.5, '#ff8a3a', 0.25);
    // glossy floor: soft reflections of the window and lamps
    g.save();
    g.globalCompositeOperation = 'lighter';
    const fy = L.yF;
    const wcol = c.night ? '#3a4a70' : c.tod === 'golden' ? '#ffd090' : '#c8d8f0';
    g.fillStyle = lg(g, 0, fy, 0, fy + k * 1.4, [[0, rgba(wcol, c.night ? 0.12 : 0.16)], [1, rgba(wcol, 0)]]);
    g.fillRect(win.x + win.w * 0.1, fy, win.w * 0.8, k * 1.4);
    if (lampOn && A.lamp) glow(g, A.lamp[0], V.y(0, 5.3) + k * 0.25, k * 0.5, '#ffb060', 0.25, 2, 2.2);
    g.restore();
    // ceiling pendant glow at top (paper lantern near the camera)
    const pz = 3.4, ps = V.s(pz), plx = V.x(0.0, pz), ply = V.y(2.3, pz);
    if (ply > -ps * 0.3) {
      glow(g, plx, ply + ps * 0.2, ps * 1.2, lampOn ? '#ffb060' : '#fff4e0', lampOn ? 0.25 : 0.08);
      g.strokeStyle = '#222'; g.lineWidth = Math.max(1, ps * 0.008); g.beginPath(); g.moveTo(plx, -sc.m); g.lineTo(plx, ply); g.stroke();
      g.fillStyle = rg(g, plx - ps * 0.06, ply + ps * 0.12, 0, ps * 0.27, [[0, lampOn ? '#fffaf0' : '#ffffff'], [0.6, lampOn ? '#ffe2b0' : '#f2eee8'], [1, lampOn ? '#e8a868' : '#c8c0b4']]);
      g.beginPath(); g.ellipse(plx, ply + ps * 0.17, ps * 0.24, ps * 0.2, 0, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(120,100,80,0.25)';
      for (let i = -3; i <= 3; i++) { g.beginPath(); g.ellipse(plx, ply + ps * 0.17 + i * ps * 0.045, ps * 0.24 * Math.sqrt(1 - (i / 4.3) ** 2), ps * 0.02, 0, 0, Math.PI); g.stroke(); }
      if (lampOn) glow(g, plx, ply + ps * 0.17, ps * 1.3, '#ffc070', 0.45);
    }
  },
  animBack(ctx, t, sc) {
    const c = cfg(sc), A = sc.A, L = sc.L, dt = sc.dt;
    // weather outside
    const win = A.win;
    ctx.save();
    ctx.beginPath(); ctx.rect(win.x, win.y, win.w, win.h); ctx.clip();
    if (c.weather === 'snow') {
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      for (const f of sc.S.flakes) {
        const y = ((f.y + t * 0.05 * f.z) % 1);
        const x = ((f.x + Math.sin(t * 0.7 + f.ph) * 0.015 * f.z + t * 0.01) % 1 + 1) % 1;
        ctx.globalAlpha = 0.4 + f.z * 0.6;
        ctx.beginPath(); ctx.arc(win.x + x * win.w, win.y + y * win.h, Math.max(0.7, win.w * 0.004 * f.z), 0, TAU); ctx.fill();
      }
    } else if (c.weather === 'rain') {
      ctx.strokeStyle = 'rgba(210,225,240,0.5)'; ctx.lineWidth = Math.max(0.6, win.w * 0.0015);
      ctx.beginPath();
      for (const d of sc.S.drops) {
        const y = ((d.y + t * 0.9 * d.z) % 1);
        const x = d.x;
        ctx.moveTo(win.x + x * win.w, win.y + y * win.h);
        ctx.lineTo(win.x + x * win.w - win.w * 0.006, win.y + y * win.h + win.h * 0.05 * d.l);
      }
      ctx.stroke();
      // droplets running on glass
      ctx.fillStyle = 'rgba(220,235,255,0.35)';
      for (let i = 0; i < 14; i++) {
        const x = noise1(i * 3.3, 4), y = ((i * 0.137 + t * 0.03 * (1 + (i % 3))) % 1);
        ctx.beginPath(); ctx.ellipse(win.x + x * win.w, win.y + y * win.h, win.w * 0.004, win.w * 0.007, 0, 0, TAU); ctx.fill();
      }
    } else if (!c.night) {
      // summer: drifting pollen/birds
      ctx.strokeStyle = 'rgba(40,40,50,0.7)'; ctx.lineWidth = Math.max(0.8, win.w * 0.003);
      for (let i = 0; i < 2; i++) {
        const p = ((t * 0.03 + i * 0.5) % 1.3) - 0.15;
        const x = win.x + p * win.w, y = win.y + win.h * (0.2 + i * 0.12) + Math.sin(t + i) * win.h * 0.02;
        const fl = Math.sin(t * 9 + i) * win.w * 0.008, s = win.w * 0.018;
        ctx.beginPath(); ctx.moveTo(x - s, y - fl); ctx.quadraticCurveTo(x - s * 0.4, y - s * 0.4, x, y); ctx.quadraticCurveTo(x + s * 0.4, y - s * 0.4, x + s, y - fl); ctx.stroke();
      }
    }
    ctx.restore();
    // fire
    if (c.fire) drawFire(ctx, t, sc);
    // candles
    if (A.mantelCandles) for (let i = 0; i < A.mantelCandles.length; i++) { const [x, y, s] = A.mantelCandles[i]; flame(ctx, x, y, s, t, i + 2); }
    if (A.sillCandle && (c.night || c.tod !== 'golden')) { const [x, y, s] = A.sillCandle; flame(ctx, x, y, s, t, 7); }
    if (A.advent) for (const [x, y] of A.advent) { glow(ctx, x, y, L.k * 0.09, '#ffd27a', 0.9); ctx.fillStyle = '#fff6da'; ctx.beginPath(); ctx.ellipse(x, y, L.k * 0.008, L.k * 0.014, 0, 0, TAU); ctx.fill(); }
    if (A.tree) {
      const T = A.tree;
      for (const l of sc.S.xl) {
        const v = 0.08 + l.v * 0.84, u = (l.u * 2 - 1) * (1 - v) * 0.38;
        const x = T.x + u * T.h, y = T.y - T.h * 0.08 - v * T.h * 0.85;
        const a = 0.55 + 0.45 * Math.sin(t * l.sp + l.ph);
        glow(ctx, x, y, T.h * 0.035, l.c, a);
        ctx.fillStyle = rgba('#ffffff', a * 0.9); ctx.beginPath(); ctx.arc(x, y, Math.max(0.8, T.h * 0.004), 0, TAU); ctx.fill();
      }
      const [sx, sy, st] = A.star;
      glow(ctx, sx, sy, st * 0.35, '#ffd860', 0.5 + 0.2 * Math.sin(t * 2));
    }
    // cat (breathing, tail swish)
    drawCat(ctx, t, A.cat, c);
  },
  paintTable(g, sc) {
    const c = cfg(sc);
    const top = woodTex(sc.seed + 31, { w: 512, h: 256, base: '#a8743f', light: '#c99558', dark: '#6a4220', rings: 7 });
    const felt = feltTex(sc.seed + 32, c.xmas ? '#7a1f26' : '#2d5a5a', { size: 256 });
    stdTable(g, sc, {
      top, topScale: 1.6, edge: '#7a4c26', bevel: '#ffe6c0', light: c.night ? '#ffc080' : '#fff0d8', corner: 0.6,
      tray: felt, trayScale: 1, rim: '#5a3418', rimStyle: 'wood', rimTex: woodTex(sc.seed + 33, { w: 256, h: 64, base: '#6a3e1e', light: '#8a5630', dark: '#3a200e' }),
      trayLines: 'rgba(255,240,200,0.10)', gloss: 0.4,
    });
    tableProps(g, sc, c);
  },
  animTable(ctx, t, sc) {
    const A = sc.A;
    if (A.mug) { // steam from cocoa
      const [x, y, s] = A.mug;
      steam(ctx, x, y, s, t);
    }
    if (A.tCandle) { const [x, y, s] = A.tCandle; flame(ctx, x, y, s, t, 11); }
  },
  paintFront(g, sc) {
    const c = cfg(sc);
    const vg = g.createRadialGradient(sc.L.cx, sc.h * 0.45, Math.min(sc.w, sc.h) * 0.3, sc.L.cx, sc.h * 0.5, Math.hypot(sc.w, sc.h) * 0.62);
    vg.addColorStop(0, 'rgba(20,10,0,0)');
    vg.addColorStop(1, c.night ? 'rgba(10,5,15,0.6)' : 'rgba(30,15,5,0.42)');
    g.fillStyle = vg; g.fillRect(0, 0, sc.w, sc.h);
  },
  animFront(ctx, t, sc) {
    const c = cfg(sc);
    if (c.night) return;
    const A = sc.A, L = sc.L;
    const cam = sc.cam || { x: 0, y: 0 };
    // dust motes in the window light
    const w = A.win;
    for (const m of sc.S.motes) {
      const x = w.x + w.w * 0.2 + ((m.x + t * 0.004 * m.sp) % 1) * w.w * 1.6 + cam.x * 0.5;
      const y = w.y + w.h * 0.5 + ((m.y + Math.sin(t * m.sp + m.ph) * 0.03) % 1) * L.k * 2.5;
      const a = 0.25 + 0.25 * Math.sin(t * 0.8 + m.ph);
      glow(ctx, x, y, L.k * 0.015, c.tod === 'golden' ? '#ffe0a0' : '#ffffff', a);
    }
  },
};

// ------------------------------------------------------------------------------------------------
function paintOutside(g, sc, c, win) {
  const r = makeRng(sc.seed + 99);
  const cv = makeCanvas(Math.max(8, win.w * 1.5), Math.max(8, win.h * 1.5));
  const q = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  skyGrad(q, 0, 0, W, H, c.tod);
  if (c.night) { stars(q, 0, 0, W, H * 0.6, r, 120); moon(q, W * 0.75, H * 0.18, W * 0.045); }
  if (c.tod === 'golden') glow(q, W * 0.2, H * 0.5, W * 0.6, '#ffd08a', 0.7);
  if (c.tod === 'dusk') glow(q, W * 0.3, H * 0.75, W * 0.7, '#ff9a6a', 0.45);
  if (!c.night) for (let i = 0; i < 4; i++) cloud(q, r() * W, H * r.range(0.08, 0.35), W * r.range(0.25, 0.5), r, c.tod === 'golden' ? '#ffe2c0' : '#ffffff', c.weather === 'clear' ? 0.5 : 0.85);
  const snowy = c.weather === 'snow';
  const hz = H * 0.62;
  // far forest
  for (let i = 0; i < 40; i++) {
    const x = r() * W, h = H * r.range(0.12, 0.24);
    spruce(q, x, hz + H * 0.02, h, mix(c.night ? '#0e1a1a' : '#2a4a3c', c.night ? '#1a2a3a' : '#9aabb8', 0.45), snowy ? 0.5 : 0, r);
  }
  // ground
  const gc = snowy ? (c.night ? '#4a5a78' : '#e8eef4') : c.weather === 'rain' ? '#4a6a4a' : '#6f9a4a';
  q.fillStyle = lg(q, 0, hz, 0, H, [[0, gc], [1, shade(gc, -0.2)]]);
  q.fillRect(0, hz, W, H - hz);
  // red cottage (falu red) with white trim
  const hx = W * 0.55, hy = hz + H * 0.08, hw = W * 0.3, hh = H * 0.16;
  q.fillStyle = c.night ? '#4a1a18' : '#8e2a22'; q.fillRect(hx, hy - hh, hw, hh);
  q.fillStyle = c.night ? '#1a1a22' : '#2a2a30';
  q.beginPath(); q.moveTo(hx - hw * 0.06, hy - hh); q.lineTo(hx + hw / 2, hy - hh * 1.8); q.lineTo(hx + hw * 1.06, hy - hh); q.fill();
  if (snowy) { q.fillStyle = c.night ? '#8a9ab8' : '#f4f8fc'; q.beginPath(); q.moveTo(hx - hw * 0.06, hy - hh); q.lineTo(hx + hw / 2, hy - hh * 1.8); q.lineTo(hx + hw * 1.06, hy - hh); q.lineTo(hx + hw / 2, hy - hh * 1.6); q.fill(); }
  const lit = c.night || c.tod === 'dusk' || c.tod === 'overcast';
  for (let i = 0; i < 3; i++) {
    const wx = hx + hw * (0.12 + i * 0.3), wy = hy - hh * 0.75;
    q.fillStyle = '#f4f0e8'; q.fillRect(wx - 2, wy - 2, hw * 0.16 + 4, hh * 0.4 + 4);
    q.fillStyle = lit ? '#ffcf70' : '#3a4a5a'; q.fillRect(wx, wy, hw * 0.16, hh * 0.4);
    if (lit) glow(q, wx + hw * 0.08, wy + hh * 0.2, hw * 0.25, '#ffb050', 0.6);
  }
  // near trees
  for (let i = 0; i < 3; i++) {
    const x = r.pick([W * 0.08, W * 0.3, W * 0.95]) + r.range(-W, W) * 0.03, h = H * r.range(0.35, 0.5);
    if (c.summer) {
      q.fillStyle = '#4a3020'; q.fillRect(x - W * 0.008, hz + H * 0.1 - h * 0.4, W * 0.016, h * 0.4);
      for (let j = 0; j < 9; j++) blob(q, x + r.range(-1, 1) * h * 0.2, hz + H * 0.1 - h * 0.5 + r.range(-1, 1) * h * 0.18, h * 0.2, h * 0.18, r.pick(['#3f6a2e', '#5a8a3a', '#7aa84a']), 0.95, 0.5);
    } else spruce(q, x, hz + H * 0.12, h, c.night ? '#0a1612' : '#1f3a2c', snowy ? 0.8 : 0, r);
  }
  if (c.weather === 'rain' || c.weather === 'snow') { q.fillStyle = rgba(c.night ? '#1a2030' : '#dfe6ee', 0.18); q.fillRect(0, 0, W, H); }
  // glass reflection
  q.fillStyle = lg(q, 0, 0, W, H, [[0, 'rgba(255,255,255,0.12)'], [0.35, 'rgba(255,255,255,0.0)'], [0.5, 'rgba(255,255,255,0.08)'], [0.6, 'rgba(255,255,255,0)']]);
  q.fillRect(0, 0, W, H);
  g.drawImage(cv, win.x, win.y, win.w, win.h);
  sc.A.outside = cv;
}

function paintFireplace(g, sc, c) {
  const L = sc.L, V = sc.V, r = sc.rng, A = sc.A, D = L.D, k = L.k;
  const P = V.p;
  const X0 = 1.55, X1 = 3.45, Hm = 1.25, dz = 0.35;
  // chimney breast (protruding)
  const brick = brickTex(sc.seed + 41, { colors: ['#e8e2d8', '#ddd6ca', '#f0ebe2', '#d6cfc2'], mortar: '#c8c0b2', rows: 18, cols: 5, size: 384 });
  const front = (gg, pts) => {
    poly(gg, pts);
    const p = gg.createPattern(brick, 'repeat');
    const s = V.s(D - dz) * 0.0035;
    p.setTransform(new DOMMatrix([s, 0, 0, s, pts[0][0], pts[0][1]]));
    gg.fillStyle = p; gg.fill();
  };
  box(g, V, X0, X1, 0, L.Hc, D - dz, D, {
    front, side: (gg, pts) => { poly(gg, pts); gg.fillStyle = '#b8b0a2'; gg.fill(); },
  });
  // shading on breast sides
  const bL = wallRect(V, X0, 0, X1, L.Hc, D - dz);
  g.fillStyle = lg(g, bL.x, 0, bL.x + bL.w, 0, [[0, 'rgba(0,0,0,0.12)'], [0.2, 'rgba(0,0,0,0)'], [0.85, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0.2)']]);
  g.fillRect(bL.x, bL.y, bL.w, bL.h);
  // hearth slab
  box(g, V, X0 - 0.12, X1 + 0.12, 0, 0.08, D - dz - 0.35, D - dz, { front: '#5a5550', top: '#7a7570', side: '#4a4540' });
  // firebox opening
  const z = D - dz;
  const fb = wallRect(V, 2.05, 0.1, 2.95, 0.86, z);
  A.fire = fb;
  g.fillStyle = '#efe9df';
  roundRect(g, fb.x - k * 0.1, fb.y - k * 0.1, fb.w + k * 0.2, fb.h + k * 0.1, k * 0.02); g.fill();
  g.fillStyle = lg(g, 0, fb.y, 0, fb.y + fb.h, [[0, '#120a06'], [0.6, '#2a1810'], [1, '#3a2014']]);
  g.beginPath(); g.moveTo(fb.x, fb.y + fb.h); g.lineTo(fb.x, fb.y + fb.h * 0.25); g.quadraticCurveTo(fb.x + fb.w / 2, fb.y - fb.h * 0.1, fb.x + fb.w, fb.y + fb.h * 0.25); g.lineTo(fb.x + fb.w, fb.y + fb.h); g.closePath(); g.fill();
  // inner firebrick (perspective back)
  g.save(); g.clip();
  const ib = brickTex(sc.seed + 42, { colors: ['#4a2418', '#5a2c1c', '#3a1c12'], mortar: '#1a0e08', rows: 8, cols: 4, size: 128 });
  g.globalAlpha = 0.6; g.fillStyle = g.createPattern(ib, 'repeat'); g.fillRect(fb.x + fb.w * 0.15, fb.y, fb.w * 0.7, fb.h * 0.8); g.globalAlpha = 1;
  g.fillStyle = lg(g, fb.x, 0, fb.x + fb.w, 0, [[0, 'rgba(0,0,0,0.7)'], [0.18, 'rgba(0,0,0,0.1)'], [0.82, 'rgba(0,0,0,0.1)'], [1, 'rgba(0,0,0,0.7)']]);
  g.fillRect(fb.x, fb.y, fb.w, fb.h);
  g.restore();
  // logs
  const ly = fb.y + fb.h * 0.92;
  const logs = [[0.22, 0.78, 0.08, -0.06], [0.3, 0.86, 0.06, 0.05], [0.42, 0.62, 0.15, 0]];
  for (const [a, b, h, tilt] of logs) {
    const x0 = fb.x + fb.w * a, x1 = fb.x + fb.w * b, yy = ly - fb.h * h;
    g.save(); g.translate((x0 + x1) / 2, yy); g.rotate(tilt);
    const lw = (x1 - x0) / 2, lh = fb.h * 0.075;
    g.fillStyle = lg(g, 0, -lh, 0, lh, [[0, '#5a3a22'], [0.5, '#3a2414'], [1, '#1a0e06']]);
    roundRect(g, -lw, -lh, lw * 2, lh * 2, lh); g.fill();
    g.fillStyle = '#b89060'; g.beginPath(); g.ellipse(lw - lh * 0.2, 0, lh * 0.5, lh * 0.95, 0, 0, TAU); g.fill();
    g.strokeStyle = '#8a6a40'; g.lineWidth = 0.8; g.beginPath(); g.ellipse(lw - lh * 0.2, 0, lh * 0.25, lh * 0.5, 0, 0, TAU); g.stroke();
    g.restore();
  }
  A.logs = { x: fb.x + fb.w * 0.5, y: ly - fb.h * 0.1, w: fb.w * 0.6 };
  // mantel shelf
  box(g, V, X0 - 0.12, X1 + 0.12, Hm, Hm + 0.08, z - 0.22, z, {
    front: (gg, pts) => { poly(gg, pts); gg.fillStyle = lg(gg, 0, pts[0][1], 0, pts[2][1], [[0, '#a87848'], [1, '#6a4222']]); gg.fill(); },
    top: '#b88a58', bottom: '#4a2c14', side: '#5a3a1c',
  });
  // painting above mantel
  const pr = wallRect(V, 1.95, 1.58, 3.05, 2.3, z);
  painting(g, pr.x, pr.y, pr.w, pr.h, r, { kind: c.summer ? 'sea' : 'landscape', frameColor: '#c9a050', mat: '#f2ede0', pal: c.summer ? ['#f6e6c0', '#7ab0d0', '#6a9a5a', '#3a5a3a', '#e0a060'] : ['#e8ecf0', '#9ab0c8', '#8a9aa8', '#3a4a5a', '#c0a080'] });
  // mantel decor: candles, clock, vase
  const mz = z - 0.11, ms = V.s(mz), my = V.y(Hm + 0.08, mz);
  A.mantelCandles = [];
  for (const [X, hh] of [[1.65, 0.24], [1.78, 0.17]]) {
    candle(g, V.x(X, mz), my, ms * hh, '#f4ead2');
    A.mantelCandles.push([V.x(X, mz), my - ms * hh - ms * 0.02, ms * 0.035]);
  }
  // clock
  const cx2 = V.x(2.5, mz);
  g.fillStyle = lg(g, cx2 - ms * 0.12, 0, cx2 + ms * 0.12, 0, [[0, '#5a3a1a'], [0.5, '#8a5a2a'], [1, '#4a2a10']]);
  roundRect(g, cx2 - ms * 0.11, my - ms * 0.3, ms * 0.22, ms * 0.3, ms * 0.08); g.fill();
  g.fillStyle = '#f6f0e0'; g.beginPath(); g.arc(cx2, my - ms * 0.19, ms * 0.075, 0, TAU); g.fill();
  g.strokeStyle = '#222'; g.lineWidth = Math.max(0.6, ms * 0.008);
  g.beginPath(); g.moveTo(cx2, my - ms * 0.19); g.lineTo(cx2 + ms * 0.03, my - ms * 0.23); g.moveTo(cx2, my - ms * 0.19); g.lineTo(cx2 - ms * 0.01, my - ms * 0.14); g.stroke();
  // vase with branches
  const vx = V.x(3.25, mz);
  g.fillStyle = lg(g, vx - ms * 0.06, 0, vx + ms * 0.06, 0, [[0, '#2a4a5a'], [0.4, '#5a8aa0'], [1, '#1a3040']]);
  g.beginPath(); g.moveTo(vx - ms * 0.03, my - ms * 0.22); g.quadraticCurveTo(vx - ms * 0.09, my - ms * 0.08, vx - ms * 0.05, my); g.lineTo(vx + ms * 0.05, my); g.quadraticCurveTo(vx + ms * 0.09, my - ms * 0.08, vx + ms * 0.03, my - ms * 0.22); g.fill();
  g.strokeStyle = '#4a3020'; g.lineWidth = Math.max(0.8, ms * 0.008);
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i - 2) * 0.25;
    const ex = vx + Math.cos(a) * ms * 0.45, ey = my - ms * 0.22 + Math.sin(a) * ms * 0.45;
    g.beginPath(); g.moveTo(vx, my - ms * 0.22); g.quadraticCurveTo(vx + (ex - vx) * 0.3, ey + ms * 0.1, ex, ey); g.stroke();
    if (c.xmas || c.summer) { g.fillStyle = c.xmas ? '#c82a2a' : '#f0e0f0'; for (let j = 0; j < 4; j++) { g.beginPath(); g.arc(lerp(vx, ex, 0.5 + j * 0.15), lerp(my - ms * 0.22, ey, 0.5 + j * 0.15), ms * 0.012, 0, TAU); g.fill(); } }
  }
  // log basket next to hearth
  const bz = D - 0.75, bs = V.s(bz), bx = V.x(3.85, bz), by = V.y(0, bz);
  blob(g, bx, by, bs * 0.32, bs * 0.05, '#000000', 0.5);
  g.fillStyle = '#2a2a2a';
  for (let i = 0; i < 6; i++) { g.fillStyle = r.pick(['#6a4a2a', '#7a5a3a', '#5a3a20']); roundRect(g, bx - bs * 0.22 + (i % 3) * bs * 0.14, by - bs * 0.4 - Math.floor(i / 3) * bs * 0.1, bs * 0.13, bs * 0.13, bs * 0.06); g.fill(); g.fillStyle = '#c8a070'; g.beginPath(); g.arc(bx - bs * 0.155 + (i % 3) * bs * 0.14, by - bs * 0.335 - Math.floor(i / 3) * bs * 0.1, bs * 0.045, 0, TAU); g.fill(); }
  g.fillStyle = lg(g, bx - bs * 0.25, 0, bx + bs * 0.25, 0, [[0, '#4a3a2a'], [0.5, '#8a7050'], [1, '#3a2a1a']]);
  roundRect(g, bx - bs * 0.25, by - bs * 0.32, bs * 0.5, bs * 0.32, bs * 0.04); g.fill();
  g.strokeStyle = 'rgba(30,20,10,0.5)'; g.lineWidth = Math.max(0.6, bs * 0.006);
  for (let i = 1; i < 8; i++) { g.beginPath(); g.moveTo(bx - bs * 0.25 + i * bs * 0.0625, by - bs * 0.32); g.lineTo(bx - bs * 0.25 + i * bs * 0.0625, by); g.stroke(); }
}

function paintShelves(g, sc, c) {
  const L = sc.L, V = sc.V, r = sc.rng, A = sc.A, D = L.D;
  const X0 = -1.15, X1 = 1.15, Y1 = 2.15, dz = 0.34;
  const z = D - dz;
  const wood = woodTex(sc.seed + 51, { w: 256, h: 64, base: '#e8dcc6', light: '#f4ead8', dark: '#c8b490', rings: 3, knots: 0.2 });
  const wpat = g.createPattern(wood, 'repeat');
  // back panel inside shelves
  const br = wallRect(V, X0, 0, X1, Y1, D);
  g.fillStyle = shade(c.wall, -0.18); g.fillRect(br.x, br.y, br.w, br.h);
  // sides (posts) in perspective + shelves
  const shelves = [0.0, 0.42, 0.84, 1.26, 1.7, 2.12];
  for (let i = 0; i < shelves.length - 1; i++) {
    const y0 = shelves[i] + 0.03, y1 = shelves[i + 1];
    // books / decor on this shelf (drawn at mid depth)
    const zm = D - dz * 0.45;
    const sx0 = V.x(X0 + 0.05, zm), sx1 = V.x(X1 - 0.05, zm), sy = V.y(y0, zm), sh = (V.y(y0, zm) - V.y(y1 - 0.04, zm));
    const ss = V.s(zm);
    // interior shadow
    const inr = wallRect(V, X0, y0, X1, y1, D);
    g.fillStyle = lg(g, 0, inr.y, 0, inr.y + inr.h, [[0, 'rgba(0,0,0,0.35)'], [0.4, 'rgba(0,0,0,0.08)'], [1, 'rgba(0,0,0,0.12)']]);
    g.fillRect(inr.x, inr.y, inr.w, inr.h);
    if (i === 0) { // cabinet doors at bottom
      const dr = wallRect(V, X0, 0.02, X1, y1 - 0.02, z);
      g.fillStyle = wpat; g.fillRect(dr.x, dr.y, dr.w, dr.h);
      g.fillStyle = 'rgba(0,0,0,0.06)'; g.fillRect(dr.x, dr.y, dr.w, dr.h);
      for (let d = 0; d < 3; d++) {
        const dx = dr.x + (dr.w / 3) * d;
        g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = Math.max(1, ss * 0.006); g.strokeRect(dx + 1, dr.y + 1, dr.w / 3 - 2, dr.h - 2);
        g.fillStyle = '#b89a6a'; g.beginPath(); g.arc(dx + dr.w / 6, dr.y + dr.h * 0.25, ss * 0.012, 0, TAU); g.fill();
      }
      continue;
    }
    let x = sx0;
    const segs = r.int(2, 3);
    const segW = (sx1 - sx0) / segs;
    for (let s = 0; s < segs; s++) {
      const kind = r();
      const x0 = sx0 + s * segW + ss * 0.02, w0 = segW - ss * 0.04;
      if (kind < 0.62) books(g, x0, sy, w0, sh * 0.92, r);
      else if (kind < 0.8) { // vase / ceramics
        for (let j = 0; j < 3; j++) {
          const vx = x0 + w0 * (0.2 + j * 0.3), vh = sh * r.range(0.35, 0.7), vw = vh * r.range(0.3, 0.5);
          const col = r.pick(['#d8cfc0', '#3a5a6a', '#c86a4a', '#e8e0d0', '#6a7a5a']);
          g.fillStyle = lg(g, vx - vw, 0, vx + vw, 0, [[0, shade(col, -0.35)], [0.4, shade(col, 0.2)], [1, shade(col, -0.45)]]);
          g.beginPath(); g.moveTo(vx - vw * 0.3, sy - vh); g.quadraticCurveTo(vx - vw * 1.1, sy - vh * 0.4, vx - vw * 0.6, sy); g.lineTo(vx + vw * 0.6, sy); g.quadraticCurveTo(vx + vw * 1.1, sy - vh * 0.4, vx + vw * 0.3, sy - vh); g.fill();
        }
      } else if (kind < 0.9) { // trailing plant
        plant(g, x0 + w0 / 2, sy, sh * 1.1, r, { kind: 'fern', leaf: '#3a6a34', leaf2: '#6a9a48', pot: '#e8e2d6', potH: 0.3, potW: 0.3, n: 10 });
      } else { // framed photo + small lamp
        const fw2 = sh * 0.55, fh = sh * 0.7;
        g.fillStyle = '#222'; g.fillRect(x0 + w0 * 0.15, sy - fh, fw2, fh);
        g.fillStyle = r.pick(['#c8b8a0', '#a0b8c8', '#c0c8a8']); g.fillRect(x0 + w0 * 0.15 + fw2 * 0.1, sy - fh * 0.9, fw2 * 0.8, fh * 0.8);
        if (!A.shelfLamp) {
          const lx = x0 + w0 * 0.72;
          g.fillStyle = '#d0c0a0'; g.fillRect(lx - ss * 0.005, sy - sh * 0.45, ss * 0.01, sh * 0.45);
          g.fillStyle = '#f4e6c8'; g.beginPath(); g.moveTo(lx - sh * 0.18, sy - sh * 0.45); g.lineTo(lx + sh * 0.18, sy - sh * 0.45); g.lineTo(lx + sh * 0.12, sy - sh * 0.75); g.lineTo(lx - sh * 0.12, sy - sh * 0.75); g.fill();
          A.shelfLamp = [lx, sy - sh * 0.55, sh];
        }
      }
    }
    x += 0;
  }
  // shelf boards
  for (const y of shelves) {
    box(g, V, X0, X1, y, y + 0.035, z, D, {
      front: (gg, pts) => { poly(gg, pts); gg.fillStyle = '#efe6d4'; gg.fill(); gg.fillStyle = 'rgba(0,0,0,0.08)'; gg.fill(); },
      top: '#e4d8c0', bottom: '#b8a888',
    });
  }
  // posts
  for (const X of [X0, X1 - 0.035]) {
    box(g, V, X, X + 0.035, 0, Y1, z, D, { front: '#f2eadb', side: '#d8ccb4' });
  }
  // cabinet top shadow line on the wall
  const sh = wallRect(V, X0 - 0.05, Y1 + 0.03, X1 + 0.05, Y1 + 0.12, D);
  blob(g, sh.x + sh.w / 2, sh.y + sh.h, sh.w * 0.55, sh.h * 0.8, '#000000', 0.15);
  // plants & objects on top
  const tz = D - dz / 2, ts = V.s(tz);
  plant(g, V.x(-0.85, tz), V.y(Y1 + 0.035, tz), ts * 0.55, r, { kind: 'fern', leaf: '#2e5e30', leaf2: '#5e8e40', pot: '#c86a4a', n: 12 });
  // record crate / globe
  const gx = V.x(0.7, tz), gy = V.y(Y1 + 0.035, tz);
  g.fillStyle = '#6a4a2a'; g.fillRect(gx - ts * 0.04, gy - ts * 0.06, ts * 0.08, ts * 0.06);
  g.fillStyle = rg(g, gx - ts * 0.05, gy - ts * 0.24, 0, ts * 0.16, [[0, '#e8d8a0'], [0.6, '#5a8ab0'], [1, '#1a3a5a']]);
  g.beginPath(); g.arc(gx, gy - ts * 0.2, ts * 0.13, 0, TAU); g.fill();
  g.strokeStyle = '#b8903a'; g.lineWidth = Math.max(1, ts * 0.01); g.beginPath(); g.arc(gx, gy - ts * 0.2, ts * 0.15, -2.3, 0.9); g.stroke();
}

function sideGallery(g, sc, c) {
  const L = sc.L, V = sc.V, r = sc.rng, A = sc.A, W = L.W;
  // left wall: gallery of frames
  const XL = -W / 2;
  const frames = [[5.6, 4.9, 1.35, 1.85], [4.7, 4.1, 1.5, 2.05], [5.5, 5.05, 0.95, 1.25], [4.6, 4.2, 1.0, 1.35], [3.9, 3.0, 1.1, 1.9]];
  for (const [z0, z1, y0, y1] of frames) {
    const q = sideQuad(V, XL, z1, z0, y0, y1);
    if (q[1][0] < -sc.m - 50) continue;
    paintQuad(g, q, (gg, w, h) => painting(gg, 0, 0, w, h, r, { kind: r.pick(['abstract', 'landscape', 'portrait']), frameColor: r.pick(['#1a1a1a', '#c9a050', '#e8e0d0', '#6a4a2a']), mat: r.chance(0.6) ? '#f4efe4' : null }));
  }
  // right wall: sideboard with lamp & record player
  const XR = W / 2;
  const z0 = 3.4, z1 = 5.2;
  const front = (gg, pts) => { poly(gg, pts); gg.fillStyle = '#6a4226'; gg.fill(); };
  // sideboard as a box against the right wall: X from XR-0.45 to XR
  box(g, V, XR - 0.45, XR, 0.15, 0.75, z0, z1, {
    front: (gg, pts) => { poly(gg, pts); gg.fillStyle = '#7a4c2a'; gg.fill(); },
    top: (gg, pts) => { poly(gg, pts); gg.fillStyle = '#9a6a40'; gg.fill(); },
    side: (gg, pts) => { poly(gg, pts); gg.fillStyle = lg(gg, pts[0][0], 0, pts[1][0], 0, [[0, '#5a3418'], [1, '#6a4020']]); gg.fill();
      // drawer lines
      gg.strokeStyle = 'rgba(0,0,0,0.35)'; gg.lineWidth = 1;
      for (let i = 1; i < 3; i++) { const a = V.p(XR - 0.45, 0.15 + 0.6 * i / 3, z0), b = V.p(XR - 0.45, 0.15 + 0.6 * i / 3, z1); gg.beginPath(); gg.moveTo(...a); gg.lineTo(...b); gg.stroke(); }
    },
  });
  void front;
  // legs
  for (const z of [z0 + 0.05, z1 - 0.05]) { const a = V.p(XR - 0.42, 0.15, z), b = V.p(XR - 0.42, 0, z); g.strokeStyle = '#3a2410'; g.lineWidth = Math.max(1, V.s(z) * 0.025); g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); }
  // lamp on sideboard
  const lz = z1 - 0.3, ls = V.s(lz), lx = V.x(XR - 0.25, lz), ly = V.y(0.75, lz);
  g.fillStyle = '#c8b898'; g.beginPath(); g.ellipse(lx, ly - ls * 0.12, ls * 0.07, ls * 0.12, 0, 0, TAU); g.fill();
  g.fillStyle = '#f2e2c0'; g.beginPath(); g.moveTo(lx - ls * 0.12, ly - ls * 0.24); g.lineTo(lx + ls * 0.12, ly - ls * 0.24); g.lineTo(lx + ls * 0.08, ly - ls * 0.44); g.lineTo(lx - ls * 0.08, ly - ls * 0.44); g.fill();
  A.sideLamp = [lx, ly - ls * 0.34, ls * 0.6];
  // stacked books + plant
  const pz = z0 + 0.35;
  books(g, V.x(XR - 0.4, pz), V.y(0.75, pz), V.s(pz) * 0.3, V.s(pz) * 0.25, r);
  // picture above sideboard
  const q = sideQuad(V, XR, 3.8, 4.9, 1.2, 1.9);
  if (q[0][0] < sc.w + sc.m + 50) paintQuad(g, q, (gg, w, h) => painting(gg, 0, 0, w, h, r, { kind: 'landscape', frameColor: '#c9a050', mat: '#f4efe4' }));
  // wall sconce glow
}

function drawFire(ctx, t, sc) {
  const fb = sc.A.fire, lg2 = sc.A.logs;
  const s = fb.w;
  const f = flicker(t, 3);
  // room flicker light
  glow(ctx, fb.x + fb.w / 2, fb.y + fb.h * 0.6, s * 2.6, '#ff8a30', 0.12 + f * 0.12);
  glow(ctx, fb.x + fb.w / 2, fb.y + fb.h * 1.25, s * 1.6, '#ff9a40', 0.18 + f * 0.1, 2, 0.3);
  glow(ctx, fb.x + fb.w / 2, fb.y + fb.h * 1.9, s * 0.45, '#ff9a40', 0.2 + f * 0.15, 2, 2.4);
  ctx.save();
  ctx.beginPath(); ctx.rect(fb.x, fb.y, fb.w, fb.h); ctx.clip();
  glow(ctx, lg2.x, lg2.y, s * 0.6, '#ff6a20', 0.6 + f * 0.3);
  ctx.globalCompositeOperation = 'lighter';
  const n = 9;
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n;
    const x = lg2.x + (u - 0.5) * lg2.w * 0.95;
    const hh = fb.h * (0.35 + 0.45 * Math.sin(u * Math.PI)) * (0.6 + 0.5 * noise1(t * 2.3 + i * 3.1, i));
    const sway = (noise1(t * 1.7 + i, i + 9) - 0.5) * s * 0.12;
    const wd = lg2.w / n * 1.4;
    const y = lg2.y;
    const gr = ctx.createLinearGradient(0, y, 0, y - hh);
    gr.addColorStop(0, 'rgba(255,240,180,0.9)');
    gr.addColorStop(0.25, 'rgba(255,170,50,0.8)');
    gr.addColorStop(0.65, 'rgba(240,80,20,0.45)');
    gr.addColorStop(1, 'rgba(120,20,5,0)');
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.moveTo(x - wd, y);
    ctx.bezierCurveTo(x - wd * 0.9, y - hh * 0.5, x + sway - wd * 0.3, y - hh * 0.75, x + sway * 1.6, y - hh);
    ctx.bezierCurveTo(x + sway + wd * 0.3, y - hh * 0.7, x + wd * 0.9, y - hh * 0.45, x + wd, y);
    ctx.closePath(); ctx.fill();
  }
  // embers glowing
  for (let i = 0; i < 6; i++) {
    const x = lg2.x + (noise1(i * 7.7, 1) - 0.5) * lg2.w, y = lg2.y + fb.h * 0.08;
    glow(ctx, x, y, s * 0.05, '#ff5a10', 0.5 + 0.5 * Math.sin(t * 3 + i));
  }
  // sparks
  ctx.fillStyle = '#ffd080';
  for (const sp of sc.S.sparks) {
    const age = (sp.age + t * 0.35 * sp.sp) % 1;
    const x = lg2.x + (sp.x - 0.5) * lg2.w + Math.sin(t * 3 + sp.dr * 5) * s * 0.02 + sp.dr * age * s * 0.1;
    const y = lg2.y - age * fb.h * 0.95;
    ctx.globalAlpha = (1 - age) * 0.9;
    ctx.fillRect(x, y, Math.max(1, s * 0.006), Math.max(1, s * 0.006));
  }
  ctx.restore();
}

function drawCat(ctx, t, a, c) {
  if (!a) return;
  const s = a.s, x = a.x, y = a.y;
  const br = 1 + Math.sin(t * 1.6) * 0.025;
  const col = c.summer ? '#d8893a' : '#e0954a';
  const dk = shade(col, -0.35);
  ctx.save();
  blob(ctx, x, y + s * 0.02, s * 0.22, s * 0.04, '#000000', 0.4);
  // tail
  const tw = Math.sin(t * 0.9) * 0.4 + Math.sin(t * 2.3) * 0.1;
  ctx.strokeStyle = dk; ctx.lineWidth = s * 0.035; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x + s * 0.14, y - s * 0.02);
  ctx.quadraticCurveTo(x + s * 0.26, y + s * 0.0, x + s * 0.22 + Math.cos(tw) * s * 0.05, y - s * 0.06 - Math.sin(tw) * s * 0.05);
  ctx.stroke();
  // body (curled)
  ctx.fillStyle = rg(ctx, x - s * 0.02, y - s * 0.12, 0, s * 0.2, [[0, shade(col, 0.2)], [0.7, col], [1, dk]]);
  ctx.beginPath(); ctx.ellipse(x, y - s * 0.07 * br, s * 0.17, s * 0.09 * br, 0, 0, TAU); ctx.fill();
  // stripes
  ctx.strokeStyle = rgba(dk, 0.55); ctx.lineWidth = s * 0.012;
  for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.arc(x + i * s * 0.05, y - s * 0.03, s * 0.08, -2.3, -1.2); ctx.stroke(); }
  // head
  const hx = x - s * 0.13, hy = y - s * 0.09;
  ctx.fillStyle = rg(ctx, hx, hy - s * 0.02, 0, s * 0.08, [[0, shade(col, 0.25)], [1, col]]);
  ctx.beginPath(); ctx.ellipse(hx, hy, s * 0.07, s * 0.055, -0.2, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.moveTo(hx - s * 0.06, hy - s * 0.02); ctx.lineTo(hx - s * 0.055, hy - s * 0.09); ctx.lineTo(hx - s * 0.02, hy - s * 0.045); ctx.fill();
  ctx.beginPath(); ctx.moveTo(hx + s * 0.01, hy - s * 0.05); ctx.lineTo(hx + s * 0.04, hy - s * 0.1); ctx.lineTo(hx + s * 0.055, hy - s * 0.03); ctx.fill();
  ctx.fillStyle = '#f0b8a0'; ctx.beginPath(); ctx.moveTo(hx - s * 0.05, hy - s * 0.035); ctx.lineTo(hx - s * 0.05, hy - s * 0.07); ctx.lineTo(hx - s * 0.032, hy - s * 0.045); ctx.fill();
  // closed eyes
  ctx.strokeStyle = '#3a2010'; ctx.lineWidth = Math.max(0.6, s * 0.005);
  ctx.beginPath(); ctx.arc(hx - s * 0.03, hy, s * 0.012, 0.2, Math.PI - 0.2); ctx.stroke();
  ctx.beginPath(); ctx.arc(hx + s * 0.01, hy - s * 0.005, s * 0.012, 0.2, Math.PI - 0.2); ctx.stroke();
  // paw
  ctx.fillStyle = shade(col, 0.3); ctx.beginPath(); ctx.ellipse(hx + s * 0.02, hy + s * 0.05, s * 0.035, s * 0.018, 0, 0, TAU); ctx.fill();
  ctx.restore();
}

function steam(ctx, x, y, s, t) {
  for (let i = 0; i < 5; i++) {
    const p = ((t * 0.35 + i / 5) % 1);
    const yy = y - p * s * 1.6;
    const xx = x + Math.sin(t * 1.3 + i * 2 + p * 4) * s * 0.12 * p;
    blob(ctx, xx, yy, s * (0.12 + p * 0.25), s * (0.12 + p * 0.25), '#ffffff', 0.16 * Math.sin(p * Math.PI));
  }
}

function tableProps(g, sc, c) {
  const L = sc.L, tr = L.tray, A = sc.A;
  const s = L.unit * 0.13;
  const free = L.nw - tr.w / 2 - L.rimW;
  if (free < s * 0.55) return;
  // mug of cocoa (left, near)
  const mx = tr.x - L.rimW - free * 0.5, my = tr.y + tr.h * 0.82;
  blob(g, mx, my, s * 0.4, s * 0.1, '#000000', 0.5);
  const mw = s * 0.26, mh = s * 0.4;
  g.fillStyle = lg(g, mx - mw, 0, mx + mw, 0, [[0, '#8a2a20'], [0.35, '#d0503a'], [0.7, '#b03a2a'], [1, '#6a1a12']]);
  roundRect(g, mx - mw, my - mh, mw * 2, mh, mw * 0.25); g.fill();
  g.strokeStyle = '#a83a2a'; g.lineWidth = s * 0.06;
  g.beginPath(); g.arc(mx + mw * 1.05, my - mh * 0.55, s * 0.1, -1.3, 1.3); g.stroke();
  g.fillStyle = '#5a2a14'; g.beginPath(); g.ellipse(mx, my - mh, mw * 0.92, mw * 0.25, 0, 0, TAU); g.fill();
  g.fillStyle = '#f4ece0'; g.beginPath(); g.ellipse(mx - mw * 0.2, my - mh, mw * 0.35, mw * 0.12, 0, 0, TAU); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.8)'; for (const sx of [-0.5, 0, 0.5]) g.fillRect(mx + sx * mw - s * 0.02, my - mh * 0.6, s * 0.04, s * 0.04);
  A.mug = [mx, my - mh, s];
  // candle in glass holder (right)
  const cx = tr.x + tr.w + L.rimW + free * 0.5, cy = tr.y + tr.h * 0.8;
  blob(g, cx, cy, s * 0.35, s * 0.08, '#000000', 0.5);
  candle(g, cx, cy, s * 0.35, c.xmas ? '#c8303a' : '#f4ecd8');
  g.fillStyle = 'rgba(220,235,255,0.15)'; roundRect(g, cx - s * 0.18, cy - s * 0.5, s * 0.36, s * 0.5, s * 0.05); g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.4)'; g.lineWidth = 1; g.stroke();
  A.tCandle = [cx, cy - s * 0.38, s * 0.07];
  void drink; void clamp;
}
