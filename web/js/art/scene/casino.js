// Scene: grand casino – chandeliers, damask walls with gold pilasters, roulette & card tables, slot machines.
import {
  TAU, clamp, lerp, rgba, mix, shade, lg, rg, poly, roundRect, glow, blob, noise1, makeRng, makeCanvas,
  patternTex, woodTex, feltTex, fabricTex, box, seated, person, drink, label, paintQuad, wallTex, floorTex, ceilTex, neonSign, plant,
} from './common.js';
import { roomShell, wallRect, sideQuad, stdTable } from './base.js';

const VAR = [
  { name: 'Classic', wall: '#7a1420', damask: '#a82a34', carpet: ['#5a0c14', '#c8a040', '#1a3a3a'], felt: '#1a6a3a', gold: '#d8b050', amb: '#c8b0a0' },
  { name: 'Royal', wall: '#142a5a', damask: '#24408a', carpet: ['#0c1a3a', '#c8c8d8', '#7a1a2a'], felt: '#1a4a7a', gold: '#d8d0c0', amb: '#a8b0c8' },
  { name: 'Emerald', wall: '#0e3a2a', damask: '#1a5a40', carpet: ['#0a2a1e', '#d8b050', '#6a1a1a'], felt: '#1a6a3a', gold: '#e0c060', amb: '#a8c0a8' },
  { name: 'Deco', wall: '#141210', damask: '#2a2418', carpet: ['#141210', '#c8a040', '#3a2a1a'], felt: '#7a1a24', gold: '#e8c060', amb: '#b0a490' },
  { name: 'High Roller', wall: '#3a1440', damask: '#5a2464', carpet: ['#24082a', '#e0b050', '#0a3a4a'], felt: '#2a1a5a', gold: '#f0c860', amb: '#b0a0b8', busy: true },
];

export default {
  room: () => ({ W: 14, Hc: 5.2, D: 14, E: 1.15, kf: 0.1 }),
  palette(sc) { const v = VAR[sc.variant]; return { felt: v.felt, wood: '#3a1a0e', light: '#ffd8a0', ambient: v.amb, accent: v.gold }; },
  setup(sc) {
    const r = makeRng(sc.seed + 31);
    sc.S.sparks = Array.from({ length: 50 }, () => ({ i: r.int(0, 2), a: r() * TAU, d: r(), ph: r() * TAU, sp: r.range(1, 3) }));
    sc.S.slotPh = Array.from({ length: 8 }, () => r() * TAU);
    sc.S.crowd = Array.from({ length: 10 }, () => ({ ph: r() * TAU, sp: r.range(0.3, 0.7) }));
  },
  paintBack(g, sc) {
    const v = VAR[sc.variant], L = sc.L, V = sc.V, r = sc.rng, A = sc.A;
    const { W, D, Hc, k } = L;
    const P = V.p;
    const damask = patternTex(160, v.wall, (q, S) => {
      q.fillStyle = rgba(v.damask, 0.9);
      for (const [x, y] of [[S / 2, S / 2], [0, 0], [S, 0], [0, S], [S, S]]) {
        q.save(); q.translate(x, y);
        q.beginPath(); q.moveTo(0, -S * 0.32); q.bezierCurveTo(S * 0.22, -S * 0.2, S * 0.18, S * 0.12, 0, S * 0.32); q.bezierCurveTo(-S * 0.18, S * 0.12, -S * 0.22, -S * 0.2, 0, -S * 0.32); q.fill();
        q.fillStyle = rgba(v.wall, 1); q.beginPath(); q.ellipse(0, 0, S * 0.06, S * 0.14, 0, 0, TAU); q.fill();
        q.fillStyle = rgba(v.damask, 0.9);
        for (const sd of [-1, 1]) { q.beginPath(); q.ellipse(sd * S * 0.2, -S * 0.05, S * 0.05, S * 0.1, sd * 0.6, 0, TAU); q.fill(); }
        q.restore();
      }
    });
    const carpet = patternTex(200, v.carpet[0], (q, S) => {
      q.strokeStyle = v.carpet[1]; q.lineWidth = S * 0.025;
      for (const [x, y] of [[S / 2, S / 2], [0, 0], [S, 0], [0, S], [S, S]]) {
        q.beginPath(); q.arc(x, y, S * 0.22, 0, TAU); q.stroke();
        q.fillStyle = v.carpet[2]; q.beginPath();
        for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU, rr = i % 2 ? S * 0.08 : S * 0.17; q.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
        q.fill();
        q.fillStyle = v.carpet[1]; q.beginPath(); q.arc(x, y, S * 0.035, 0, TAU); q.fill();
      }
      q.fillStyle = rgba(v.carpet[1], 0.6);
      for (const [x, y] of [[S / 2, 0], [0, S / 2], [S / 2, S], [S, S / 2]]) { q.save(); q.translate(x, y); q.rotate(Math.PI / 4); q.fillRect(-S * 0.04, -S * 0.04, S * 0.08, S * 0.08); q.restore(); }
    });
    const coffer = patternTex(128, '#e8dcc0', (q, S) => {
      q.fillStyle = '#c8b890'; q.fillRect(S * 0.1, S * 0.1, S * 0.8, S * 0.8);
      q.fillStyle = '#f0e6cc'; q.fillRect(S * 0.18, S * 0.18, S * 0.64, S * 0.64);
      q.strokeStyle = v.gold; q.lineWidth = S * 0.03; q.strokeRect(S * 0.14, S * 0.14, S * 0.72, S * 0.72);
    });
    roomShell(g, sc, { wall: v.wall, wallTex: damask, wallMpp: 0.7 / 160, floor: v.carpet[0], floorTex: carpet, floorMpp: 1.4 / 200, ceil: '#d8ccb0', ceilTex: coffer, ceilMpp: 1.6 / 128, crown: v.gold, crownH: 0.18, skirting: '#2a140a', skirtH: 0.15, ao: 0.4 });
    // dark wood wainscot
    const wy = 1.0, wr = wallRect(V, -W / 2, 0.15, W / 2, wy, D);
    const ww = woodTex(sc.seed + 2, { w: 256, h: 128, base: '#3a1a0c', light: '#5a2a14', dark: '#1a0a04' });
    const wp = g.createPattern(ww, 'repeat'); g.fillStyle = wp; g.fillRect(wr.x, wr.y, wr.w, wr.h);
    g.fillStyle = v.gold; g.fillRect(wr.x, wr.y - k * 0.03, wr.w, k * 0.03);
    // gold pilasters + arched mirrors on the back wall
    A.mirrors = [];
    for (let X = -7.5; X <= 7.5; X += 2.5) {
      box(g, V, X - 0.16, X + 0.16, 0, Hc - 0.18, D - 0.15, D, {
        front: (gg, pts) => { poly(gg, pts); gg.fillStyle = lg(gg, pts[0][0], 0, pts[1][0], 0, [[0, shade(v.gold, -0.4)], [0.35, shade(v.gold, 0.35)], [0.6, v.gold], [1, shade(v.gold, -0.5)]]); gg.fill();
          gg.strokeStyle = 'rgba(0,0,0,0.25)'; gg.lineWidth = 1; for (let i = 1; i < 4; i++) { const x = lerp(pts[0][0], pts[1][0], i / 4); gg.beginPath(); gg.moveTo(x, pts[0][1] + k * 0.3); gg.lineTo(x, pts[2][1] - k * 0.3); gg.stroke(); } },
        side: shade(v.gold, -0.5),
      });
      if (X < 7.5) {
        const m = wallRect(V, X + 0.5, 1.35, X + 2.0, 3.6, D);
        A.mirrors.push(m);
        g.save();
        g.beginPath(); g.moveTo(m.x, m.y + m.h); g.lineTo(m.x, m.y + m.w / 2); g.arc(m.x + m.w / 2, m.y + m.w / 2, m.w / 2, Math.PI, TAU); g.lineTo(m.x + m.w, m.y + m.h); g.closePath();
        g.fillStyle = lg(g, m.x, m.y, m.x + m.w, m.y + m.h, [[0, '#4a4440'], [0.5, '#2a2624'], [1, '#141210']]); g.fill();
        g.clip();
        g.fillStyle = 'rgba(255,230,190,0.08)'; g.fillRect(m.x + m.w * 0.2, m.y, m.w * 0.15, m.h);
        g.restore();
        g.strokeStyle = v.gold; g.lineWidth = Math.max(1, k * 0.05);
        g.beginPath(); g.moveTo(m.x, m.y + m.h); g.lineTo(m.x, m.y + m.w / 2); g.arc(m.x + m.w / 2, m.y + m.w / 2, m.w / 2, Math.PI, TAU); g.lineTo(m.x + m.w, m.y + m.h); g.closePath(); g.stroke();
      }
    }
    // casino name on a framed plaque (covers the centre pilaster)
    { const pq = wallRect(V, -2.1, 3.82, 2.1, 4.42, D);
      g.fillStyle = lg(g, 0, pq.y, 0, pq.y + pq.h, [[0, '#1a0c08'], [1, '#2e140c']]); roundRect(g, pq.x, pq.y, pq.w, pq.h, pq.h * 0.18); g.fill();
      g.strokeStyle = v.gold; g.lineWidth = Math.max(1, k * 0.035); g.stroke();
      g.strokeStyle = rgba(v.gold, 0.45); g.lineWidth = Math.max(1, k * 0.015); roundRect(g, pq.x + pq.h * 0.1, pq.y + pq.h * 0.1, pq.w - pq.h * 0.2, pq.h * 0.8, pq.h * 0.12); g.stroke(); }
    label(g, 'GRAND CASINO YaY', L.cx, V.y(4.1, D), k * 0.34, { color: v.gold, font: 'Georgia, serif', weight: 'bold', glow: rgba(v.gold, 0.6), blur: 0.3 });
    // slot machines along the left wall
    A.slots = [];
    for (let i = 0; i < 7; i++) {
      const Z = 6.6 + i * 1.15, X = -W / 2 + 0.45;
      const s = V.s(Z), p = V.p(X + 0.3, 0, Z);
      if (p[0] < -s * 0.8) continue;
      // cabinet (front face turned towards the room ≈ facing camera-right)
      const w = s * 0.55, h = s * 1.75;
      const x = p[0], y = p[1];
      blob(g, x, y, w * 0.7, s * 0.05, '#000000', 0.5);
      g.fillStyle = lg(g, x - w / 2, 0, x + w / 2, 0, [[0, '#1a1a20'], [0.5, '#4a4a54'], [1, '#121216']]);
      roundRect(g, x - w / 2, y - h, w, h, w * 0.12); g.fill();
      g.fillStyle = shade(v.damask, 0.2); roundRect(g, x - w * 0.45, y - h * 1.04, w * 0.9, h * 0.16, w * 0.2); g.fill();
      g.fillStyle = '#0a0a10'; g.fillRect(x - w * 0.38, y - h * 0.72, w * 0.76, h * 0.26);
      g.fillStyle = '#c8a040'; g.fillRect(x - w * 0.42, y - h * 0.4, w * 0.84, h * 0.04);
      g.fillStyle = '#2a2a30'; g.fillRect(x + w * 0.42, y - h * 0.65, w * 0.05, h * 0.2);
      g.fillStyle = '#d02020'; g.beginPath(); g.arc(x + w * 0.445, y - h * 0.66, w * 0.06, 0, TAU); g.fill();
      A.slots.push({ x, y, w, h, i });
    }
    // lighting base
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = rg(g, L.cx, V.y(2, D), k, Math.hypot(sc.w, sc.h) * 0.6, [[0, '#ffffff'], [0.5, '#d8c8b8'], [1, '#6a5a50']]);
    g.fillRect(-sc.m, -sc.m, sc.w + 2 * sc.m, sc.h + 2 * sc.m);
    g.fillStyle = v.amb; g.fillRect(-sc.m, -sc.m, sc.w + 2 * sc.m, sc.h + 2 * sc.m);
    g.globalCompositeOperation = 'source-over';
    // wall sconces between mirrors
    for (let X = -7.5; X <= 7.5; X += 2.5) { const p = P(X, 2.7, D - 0.2); glow(g, p[0], p[1], k * 0.9, '#ffc070', 0.35, 2, 1.3); glow(g, p[0], p[1], k * 0.12, '#fff4d0', 0.9); }
    // chandeliers (static parts)
    A.chand = [];
    for (const [X, Z] of [[-3.6, 11.0], [3.6, 11.0], [0, 8.4]]) {
      const s = V.s(Z), p = V.p(X, Hc - 1.6, Z);
      paintChandelier(g, p[0], p[1], s, V.y(Hc, Z), v);
      A.chand.push([p[0], p[1], s]);
      glow(g, p[0], p[1], s * 2.2, '#ffd890', 0.3);
    }
  },
  animBack(ctx, t, sc) {
    const v = VAR[sc.variant], A = sc.A, S = sc.S;
    // chandelier sparkles
    for (const sp of S.sparks) {
      const [x, y, s] = A.chand[sp.i];
      const a = Math.max(0, Math.sin(t * sp.sp + sp.ph)) ** 6;
      if (a < 0.05) continue;
      const px = x + Math.cos(sp.a) * sp.d * s * 0.7, py = y + Math.sin(sp.a) * sp.d * s * 0.25 + s * 0.15;
      glow(ctx, px, py, s * 0.08, '#ffffff', a);
      ctx.strokeStyle = rgba('#ffffff', a * 0.8); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(px - s * 0.06 * a, py); ctx.lineTo(px + s * 0.06 * a, py); ctx.moveTo(px, py - s * 0.06 * a); ctx.lineTo(px, py + s * 0.06 * a); ctx.stroke();
    }
    // slot machine screens & bulbs
    for (const sl of A.slots) {
      const ph = S.slotPh[sl.i % S.slotPh.length];
      const { x, y, w, h } = sl;
      // reels
      for (let j = 0; j < 3; j++) {
        const rx = x - w * 0.36 + j * w * 0.25, ry = y - h * 0.71;
        ctx.fillStyle = '#f4f0e6'; ctx.fillRect(rx, ry, w * 0.22, h * 0.24);
        const sym = Math.floor(t * (Math.sin(t * 0.3 + ph) > 0.5 ? 12 : 0) + j * 3 + ph * 5) % 4;
        ctx.fillStyle = ['#d02020', '#e8b020', '#2060d0', '#20a040'][sym];
        ctx.beginPath(); ctx.arc(rx + w * 0.11, ry + h * 0.12, w * 0.07, 0, TAU); ctx.fill();
      }
      glow(ctx, x, y - h * 0.6, w * 0.8, '#ffe0a0', 0.15);
      for (let b = 0; b < 6; b++) {
        const on = Math.floor(t * 6 + b + ph) % 3 === 0;
        const bx = x - w * 0.38 + b * w * 0.15, by = y - h * 0.97;
        ctx.fillStyle = on ? '#fff4c0' : '#6a5030'; ctx.beginPath(); ctx.arc(bx, by, w * 0.035, 0, TAU); ctx.fill();
        if (on) glow(ctx, bx, by, w * 0.12, '#ffc040', 0.8);
      }
    }
  },
  paintMid(g, sc) {
    const v = VAR[sc.variant], L = sc.L, V = sc.V, r = sc.rng, A = sc.A, k = L.k;
    // roulette table (centre back)
    const rz = 11.4, rs = V.s(rz), rx = V.x(0.5, rz), ry = V.y(0.8, rz);
    A.croupier = { x: rx, y: ry - rs * 0.02, s: rs };
    paintGameTable(g, rx, ry, rs, v, 'roulette');
    A.wheel = { x: rx - rs * 0.75, y: ry - rs * 0.02, r: rs * 0.32 };
    // blackjack table (right)
    const bz = 9.4, bs = V.s(bz), bx = V.x(4.4, bz), by = V.y(0.8, bz);
    paintGameTable(g, bx, by, bs, v, 'cards');
    A.dealer = { x: bx, y: by - bs * 0.02, s: bs };
    // players silhouettes (static) around tables, gamblers standing by roulette
    A.players = [];
    for (const [X, Z, sit] of [[-1.8, 10.6, 0], [2.4, 10.4, 0], [3.3, 8.6, 1], [5.5, 8.6, 1], [-3.6, 9.4, 0], [-5.4, 8.2, 0]].concat(v.busy ? [[-0.7, 9.8, 0], [1.2, 9.6, 0], [-2.6, 8.4, 0], [0.4, 8.0, 0]] : [])) {
      const s = V.s(Z), x = V.x(X, Z), y = V.y(0, Z);
      A.players.push({ x, y, s, sit, hair: r.int(0, 4), dress: r.chance(0.4) });
    }
    // velvet rope & stanchions near the camera, palms in gold pots
    for (const side of [-1, 1]) {
      const z = 3.6, s = V.s(z), x = L.cx + side * (L.nw + s * 0.4), y = V.y(0, z);
      g.fillStyle = lg(g, x - s * 0.15, 0, x + s * 0.15, 0, [[0, shade(v.gold, -0.4)], [0.5, shade(v.gold, 0.3)], [1, shade(v.gold, -0.5)]]);
      g.beginPath(); g.moveTo(x - s * 0.2, y - s * 0.45); g.lineTo(x + s * 0.2, y - s * 0.45); g.lineTo(x + s * 0.15, y); g.lineTo(x - s * 0.15, y); g.fill();
      plant(g, x, y - s * 0.42, s * 1.5, r, { kind: 'palm', leaf: '#1e4a2a', leaf2: '#3e7a3a', potH: 0.0001, n: 10 });
    }
  },
  animMid(ctx, t, sc) {
    const v = VAR[sc.variant], A = sc.A, S = sc.S;
    // roulette wheel spinning + ball
    const W2 = A.wheel;
    const rot = t * 2.2;
    ctx.save(); ctx.translate(W2.x, W2.y); ctx.scale(1, 0.32);
    ctx.fillStyle = '#3a1a0a'; ctx.beginPath(); ctx.arc(0, 0, W2.r * 1.15, 0, TAU); ctx.fill();
    for (let i = 0; i < 37; i++) {
      ctx.fillStyle = i === 0 ? '#1a8a3a' : i % 2 ? '#c81e1e' : '#141414';
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, W2.r, rot + (i / 37) * TAU, rot + ((i + 1) / 37) * TAU); ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = v.gold; ctx.beginPath(); ctx.arc(0, 0, W2.r * 0.45, 0, TAU); ctx.fill();
    ctx.fillStyle = '#5a3a1a'; ctx.beginPath(); ctx.arc(0, 0, W2.r * 0.3, 0, TAU); ctx.fill();
    ctx.strokeStyle = v.gold; ctx.lineWidth = W2.r * 0.04;
    ctx.beginPath(); ctx.moveTo(-W2.r * 0.25, 0); ctx.lineTo(W2.r * 0.25, 0); ctx.moveTo(0, -W2.r * 0.25); ctx.lineTo(0, W2.r * 0.25); ctx.stroke();
    const ba = -t * 3.7;
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(Math.cos(ba) * W2.r * 0.9, Math.sin(ba) * W2.r * 0.9, W2.r * 0.06, 0, TAU); ctx.fill();
    ctx.restore();
    // croupier & dealer
    for (const d of [A.croupier, A.dealer]) {
      seated(ctx, d.x, d.y - d.s * 0.05, d.s, { color: '#0e0c10', hair: 0, wide: 0.2, lean: Math.sin(t * 0.5 + d.x) * 0.3, rim: rgba(v.gold, 0.5) });
      ctx.fillStyle = '#f0ece4'; ctx.beginPath(); ctx.moveTo(d.x - d.s * 0.05, d.y - d.s * 0.6); ctx.lineTo(d.x + d.s * 0.05, d.y - d.s * 0.6); ctx.lineTo(d.x, d.y - d.s * 0.4); ctx.fill();
      ctx.fillStyle = '#c81e1e'; ctx.fillRect(d.x - d.s * 0.04, d.y - d.s * 0.62, d.s * 0.08, d.s * 0.025);
    }
    // players
    A.players.forEach((p, i) => {
      const st = S.crowd[i % S.crowd.length];
      const bob = Math.sin(t * st.sp + st.ph) * p.s * 0.01;
      if (p.sit) seated(ctx, p.x, p.y - p.s * 0.45, p.s, { color: '#0c0a10', hair: p.hair, wide: 0.19, bob, rim: rgba(v.gold, 0.45) });
      else person(ctx, p.x, p.y, p.s * 1.72, { color: '#0c0a10', hair: p.hair, dress: p.dress, bob, lean: Math.sin(t * 0.4 + st.ph), rim: rgba(v.gold, 0.45), arm: Math.sin(t * 0.25 + st.ph) > 0.85 ? 0.8 : 0 });
    });
  },
  paintTable(g, sc) {
    const v = VAR[sc.variant];
    const top = woodTex(sc.seed + 31, { w: 512, h: 256, base: '#4a1a0a', light: '#6a2a14', dark: '#200802', rings: 8 });
    const felt = feltTex(sc.seed + 32, v.felt, { size: 256 });
    stdTable(g, sc, { top, topScale: 1.3, edge: '#2a0e04', bevel: v.gold, light: '#ffe0b0', corner: 1, gloss: 0.9, tray: felt, rim: '#2a120a', rimStyle: 'leather', rimScale: 1.5, trayLines: rgba(v.gold, 0.4) });
    // printed felt marking
    const L = sc.L, tr = L.tray;
    g.save();
    g.font = `italic bold ${Math.round(tr.h * 0.09)}px Georgia, serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = rgba(v.gold, 0.16); g.fillText('YaY · Yet another Yatzi', tr.x + tr.w / 2, tr.y + tr.h * 0.12);
    g.restore();
    const s = L.unit * 0.17, free = L.nw - tr.w / 2 - L.rimW * 1.5;
    if (free > s * 0.45) {
      const x = tr.x - L.rimW * 1.5 - free * 0.5, y = tr.y + tr.h * 0.86;
      // chip stacks
      const cols = ['#c81e1e', '#1a4ac8', '#141414', '#e8e4dc', '#1a8a3a'];
      for (let st = 0; st < 3; st++) {
        const cx = x + (st - 1) * s * 0.22, cy = y - (st === 1 ? s * 0.06 : 0);
        const n = 4 + st * 2;
        for (let i = 0; i < n; i++) {
          const col = cols[(st + i) % cols.length], yy = cy - i * s * 0.035;
          g.fillStyle = shade(col, -0.3); g.beginPath(); g.ellipse(cx, yy, s * 0.1, s * 0.035, 0, 0, TAU); g.fill();
          g.fillStyle = col; g.beginPath(); g.ellipse(cx, yy - s * 0.01, s * 0.1, s * 0.035, 0, 0, TAU); g.fill();
          g.strokeStyle = 'rgba(255,255,255,0.7)'; g.setLineDash([s * 0.02, s * 0.03]); g.lineWidth = s * 0.01; g.beginPath(); g.ellipse(cx, yy - s * 0.01, s * 0.08, s * 0.026, 0, 0, TAU); g.stroke(); g.setLineDash([]);
        }
      }
      drink(g, tr.x + tr.w + L.rimW * 1.5 + free * 0.5, y, s, 'tumbler', '#c87a2a', '#ffffff');
    }
  },
  paintFront(g, sc) {
    const vg = g.createRadialGradient(sc.L.cx, sc.h * 0.45, Math.min(sc.w, sc.h) * 0.3, sc.L.cx, sc.h * 0.5, Math.hypot(sc.w, sc.h) * 0.62);
    vg.addColorStop(0, 'rgba(20,10,0,0)'); vg.addColorStop(1, 'rgba(15,5,0,0.6)');
    g.fillStyle = vg; g.fillRect(0, 0, sc.w, sc.h);
  },
};

function paintChandelier(g, x, y, s, topY, v) {
  g.strokeStyle = shade(v.gold, -0.3); g.lineWidth = Math.max(1, s * 0.015);
  g.beginPath(); g.moveTo(x, topY); g.lineTo(x, y - s * 0.3); g.stroke();
  // tiers
  for (const [ty, rw, n] of [[-0.2, 0.35, 8], [0.0, 0.6, 12], [0.18, 0.45, 10]]) {
    const yy = y + ty * s;
    g.strokeStyle = v.gold; g.lineWidth = Math.max(1, s * 0.02);
    g.beginPath(); g.ellipse(x, yy, rw * s, rw * s * 0.18, 0, 0, TAU); g.stroke();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU, px = x + Math.cos(a) * rw * s, py = yy + Math.sin(a) * rw * s * 0.18;
      // crystal drops
      g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(px, py); g.lineTo(px, py + s * 0.12); g.stroke();
      g.fillStyle = 'rgba(230,240,255,0.8)'; g.beginPath(); g.moveTo(px, py + s * 0.1); g.lineTo(px + s * 0.015, py + s * 0.14); g.lineTo(px, py + s * 0.18); g.lineTo(px - s * 0.015, py + s * 0.14); g.closePath(); g.fill();
      // candle bulbs
      if (Math.sin(a) < 0.2) { g.fillStyle = '#fff4d8'; g.beginPath(); g.ellipse(px, py - s * 0.03, s * 0.012, s * 0.02, 0, 0, TAU); g.fill(); glow(g, px, py - s * 0.03, s * 0.07, '#ffd890', 0.7); }
    }
  }
  // central body
  g.fillStyle = lg(g, x - s * 0.06, 0, x + s * 0.06, 0, [[0, shade(v.gold, -0.4)], [0.5, shade(v.gold, 0.4)], [1, shade(v.gold, -0.4)]]);
  g.beginPath(); g.ellipse(x, y, s * 0.06, s * 0.22, 0, 0, TAU); g.fill();
  g.fillStyle = 'rgba(230,240,255,0.85)'; g.beginPath(); g.moveTo(x, y + s * 0.2); g.lineTo(x + s * 0.03, y + s * 0.3); g.lineTo(x, y + s * 0.4); g.lineTo(x - s * 0.03, y + s * 0.3); g.closePath(); g.fill();
}

function paintGameTable(g, x, y, s, v, kind) {
  // oval/kidney table: felt top seen in perspective + wooden rail + pedestal
  const w = s * (kind === 'roulette' ? 1.4 : 1.0), d = s * 0.22;
  blob(g, x, y + s * 0.8, w * 1.1, s * 0.12, '#000000', 0.5);
  g.fillStyle = '#1a0a04'; g.fillRect(x - w * 0.5, y, w, s * 0.8);
  g.fillStyle = lg(g, x - w, 0, x + w, 0, [[0, '#2a1008'], [0.5, '#5a2a14'], [1, '#1a0804']]);
  g.beginPath(); g.ellipse(x, y + s * 0.04, w * 1.02, d * 1.1, 0, 0, Math.PI); g.lineTo(x - w * 1.02, y); g.fill();
  g.fillRect(x - w * 1.02, y - s * 0.02, w * 2.04, s * 0.06);
  g.fillStyle = '#4a1e0c'; g.beginPath(); g.ellipse(x, y - s * 0.02, w * 1.02, d * 1.1, 0, 0, TAU); g.fill();
  g.fillStyle = rg(g, x, y - s * 0.02, 0, w, [[0, shade(v.felt, 0.15)], [1, shade(v.felt, -0.3)]]);
  g.beginPath(); g.ellipse(x, y - s * 0.02, w * 0.92, d * 0.92, 0, 0, TAU); g.fill();
  // printed layout
  g.strokeStyle = rgba(v.gold, 0.6); g.lineWidth = Math.max(0.7, s * 0.006);
  if (kind === 'roulette') {
    for (let i = 0; i < 12; i++) { const xx = x - w * 0.2 + i * w * 0.08; g.strokeRect(xx, y - d * 0.45, w * 0.08, d * 0.6); }
    for (let i = 0; i < 12; i++) if (i % 2) { g.fillStyle = 'rgba(200,30,30,0.5)'; g.fillRect(x - w * 0.2 + i * w * 0.08 + 1, y - d * 0.45 + 1, w * 0.08 - 2, d * 0.2); }
  } else {
    for (let i = 0; i < 5; i++) { const a = Math.PI * (0.15 + i * 0.175); g.beginPath(); g.ellipse(x + Math.cos(a) * w * 0.65, y - s * 0.02 + Math.sin(a) * d * 0.6, w * 0.06, d * 0.12, 0, 0, TAU); g.stroke(); }
    // cards
    for (let i = 0; i < 4; i++) { g.save(); g.translate(x - w * 0.3 + i * w * 0.2, y + d * 0.25); g.rotate(-0.2 + i * 0.12); g.fillStyle = '#f8f4ec'; g.fillRect(-s * 0.03, -s * 0.02, s * 0.06, s * 0.04); g.fillStyle = i % 2 ? '#c81e1e' : '#141414'; g.fillRect(-s * 0.01, -s * 0.01, s * 0.015, s * 0.015); g.restore(); }
    // chip tray
    g.fillStyle = '#2a2a30'; g.fillRect(x - w * 0.2, y - d * 0.75, w * 0.4, d * 0.2);
    for (let i = 0; i < 10; i++) { g.fillStyle = ['#c81e1e', '#1a4ac8', '#141414', '#e8e4dc', '#1a8a3a'][i % 5]; g.fillRect(x - w * 0.19 + i * w * 0.039, y - d * 0.73, w * 0.03, d * 0.16); }
  }
  // lamp above the table
  glow(g, x, y - s * 0.02, w * 0.9, '#ffe8b0', 0.18, 2, d / w * 1.6);
}
