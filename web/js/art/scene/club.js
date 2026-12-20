// Scene: night club – LED wall, DJ booth, light-up dance floor, lasers, moving-head beams, dancing crowd, VIP table.
import {
  TAU, clamp, lerp, rgba, mix, shade, lg, rg, poly, roundRect, glow, blob, noise1, makeRng, makeCanvas,
  patternTex, feltTex, fabricTex, box, person, seated, drink, neonSign, label, paintQuad, floorTex,
} from './common.js';
import { roomShell, wallRect, sideQuad, stdTable } from './base.js';

const VAR = [
  { cols: ['#ff2a9a', '#2ae0ff', '#8a40ff'], name: 'Neon Nights' },
  { cols: ['#7aff3a', '#a040ff', '#30ffd0'], name: 'UV Rave' },
  { cols: ['#ffb020', '#ff3a2a', '#ffe080'], name: 'Gold Fever' },
  { cols: ['#40a0ff', '#e0f0ff', '#2a50ff'], name: 'Ice Palace' },
  { cols: ['#ff3a3a', '#ffe030', '#30ff80', '#30a0ff', '#c040ff'], name: 'Rainbow' },
];
const BPM = 124;

export default {
  room: () => ({ W: 14, Hc: 5, D: 12, E: 1.15, kf: 0.12 }),
  palette(sc) { const v = VAR[sc.variant]; return { felt: '#16141c', wood: '#0a0a0e', light: v.cols[0], ambient: '#40384c', accent: v.cols[0] }; },
  setup(sc) {
    const r = makeRng(sc.seed + 13);
    sc.S.crowd = Array.from({ length: 34 }, () => ({ X: r.range(-4.6, 4.6), Z: r.range(7.0, 10.2), h: r.range(1.6, 1.9), ph: r() * TAU, hair: r.int(0, 4), arm: r.chance(0.35), dress: r.chance(0.35), wide: r.range(0.11, 0.15) }));
    sc.S.crowd.sort((a, b) => b.Z - a.Z);
    sc.S.heads = Array.from({ length: 6 }, (_, i) => ({ X: -4.5 + i * 1.8, ph: r() * TAU, sp: r.range(0.3, 0.6) }));
  },
  paintBack(g, sc) {
    const v = VAR[sc.variant], L = sc.L, V = sc.V, r = sc.rng, A = sc.A;
    const { W, D, Hc, k } = L;
    const P = V.p;
    const panel = patternTex(128, '#121018', (q, S) => {
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
        q.fillStyle = lg(q, i * S / 4, j * S / 4, (i + 1) * S / 4, (j + 1) * S / 4, [[0, '#1c1a24'], [1, '#0a0910']]);
        q.fillRect(i * S / 4 + 1, j * S / 4 + 1, S / 4 - 2, S / 4 - 2);
      }
    });
    const floorT = patternTex(128, '#0c0b10', (q, S) => { q.fillStyle = '#141218'; q.fillRect(0, 0, S / 2 - 1, S / 2 - 1); q.fillRect(S / 2, S / 2, S / 2 - 1, S / 2 - 1); });
    roomShell(g, sc, { wall: '#121018', wallTex: panel, wallMpp: 1.2 / 128, floor: '#0c0b10', floorTex: floorT, floorMpp: 1.2 / 128, ceil: '#050408', ao: 0.6 });
    // LED wall behind the DJ
    const led = wallRect(V, -3.6, 1.55, 3.6, 3.75, D);
    A.led = led;
    g.fillStyle = '#020204'; g.fillRect(led.x - k * 0.06, led.y - k * 0.06, led.w + k * 0.12, led.h + k * 0.12);
    // DJ riser + booth
    box(g, V, -2.6, 2.6, 0, 0.6, D - 2.2, D - 0.2, {
      front: (gg, pts) => { poly(gg, pts); gg.fillStyle = '#0a090e'; gg.fill(); gg.strokeStyle = rgba(v.cols[0], 0.8); gg.lineWidth = Math.max(1, k * 0.02); gg.beginPath(); gg.moveTo(...pts[0]); gg.lineTo(...pts[1]); gg.stroke(); },
      top: '#141218',
    });
    box(g, V, -1.3, 1.3, 0.6, 1.65, D - 1.9, D - 1.3, {
      front: (gg, pts) => {
        poly(gg, pts); gg.fillStyle = lg(gg, 0, pts[0][1], 0, pts[2][1], [[0, '#1a1822'], [1, '#08070c']]); gg.fill();
        A.booth = pts;
      },
      top: '#2a2830', side: '#0a090e',
    });
    // decks on the booth
    const bz = D - 1.6, bs = V.s(bz), by = V.y(1.65, bz);
    for (const X of [-0.8, 0.8]) { const x = V.x(X, bz); g.fillStyle = '#2a2a30'; g.beginPath(); g.ellipse(x, by - bs * 0.01, bs * 0.18, bs * 0.04, 0, 0, TAU); g.fill(); g.fillStyle = '#0a0a0a'; g.beginPath(); g.ellipse(x, by - bs * 0.02, bs * 0.14, bs * 0.03, 0, 0, TAU); g.fill(); }
    A.dj = { x: V.x(0, D - 1.0), y: V.y(1.65, D - 1.0), s: V.s(D - 1.0) };
    // speaker stacks
    for (const X of [-4.2, 4.2]) {
      const z0 = D - 1.2;
      box(g, V, X - 0.6, X + 0.6, 0, 2.6, z0, z0 + 0.8, { front: '#0c0b10', side: '#08070a', top: '#16141a' });
      const s = V.s(z0);
      for (const Y of [0.5, 1.3, 2.05]) {
        const p = P(X, Y, z0);
        g.fillStyle = rg(g, p[0], p[1], 0, s * 0.35, [[0, '#2a2830'], [0.6, '#0a090c'], [0.7, '#3a3840'], [1, '#121016']]);
        g.beginPath(); g.arc(p[0], p[1], s * (Y > 2 ? 0.2 : 0.33), 0, TAU); g.fill();
      }
    }
    // truss on the ceiling
    for (const Z of [6.5, 9.5]) {
      const a = P(-W / 2, Hc - 0.3, Z), b = P(W / 2, Hc - 0.3, Z), s = V.s(Z);
      g.strokeStyle = '#3a3a44'; g.lineWidth = Math.max(1, s * 0.03);
      g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.moveTo(a[0], a[1] + s * 0.25); g.lineTo(b[0], b[1] + s * 0.25); g.stroke();
      g.lineWidth = Math.max(1, s * 0.01); g.beginPath();
      for (let x = a[0]; x < b[0]; x += s * 0.25) { g.moveTo(x, a[1]); g.lineTo(x + s * 0.125, a[1] + s * 0.25); g.lineTo(x + s * 0.25, a[1]); }
      g.stroke();
    }
    // VIP neon on the left wall + club name over LED wall
    const n1 = neonSign('VIP', v.cols[1], Math.round(k * 0.45), { font: 'Arial Black, Arial, sans-serif' });
    const vq = sideQuad(V, -W / 2, 3.4, 5.2, 1.6, 2.6);
    A.vip = vq; A.vipSign = n1;
    paintQuad(g, vq, (q, w, h) => { q.fillStyle = 'rgba(0,0,0,0)'; q.clearRect(0, 0, w, h); q.globalCompositeOperation = 'lighter'; q.drawImage(n1.canvas, 0, 0, w, h); });
    const nm = neonSign('CLUB YaY', v.cols[0], Math.round(k * 0.35), { font: 'Arial Black, Arial, sans-serif' });
    A.clubSign = { c: nm, x: led.x + led.w / 2, y: led.y - k * 0.3, w: led.w * 0.42 };
    // haze base
    g.globalCompositeOperation = 'source-over';
    glow(g, L.cx, L.yF, sc.w * 0.6, v.cols[2] || v.cols[0], 0.1, 1.5, 0.4);
    // dance floor geometry
    A.floor = { X0: -5, X1: 5, Z0: 6.0, Z1: 10.4, nx: 10, nz: 7 };
  },
  animBack(ctx, t, sc) {
    const v = VAR[sc.variant], A = sc.A, L = sc.L, V = sc.V, k = L.k, S = sc.S;
    const beatF = (t * BPM) / 60, beat = Math.floor(beatF), ph = beatF - beat;
    const pulse = Math.exp(-ph * 4);
    const cols = v.cols;
    // LED wall animation (cells)
    const led = A.led, nx = 24, ny = 8, cw = led.w / nx, ch = led.h / ny;
    const mode = Math.floor(beat / 16) % 3;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      let a;
      if (mode === 0) a = 0.5 + 0.5 * Math.sin(i * 0.5 - t * 3 + Math.sin(j * 0.6 + t));
      else if (mode === 1) a = (Math.abs(j - ny / 2 + 0.5) < (pulse * ny) / 2 + 0.5) ? 1 : 0.1;
      else a = noise1(i * 0.7 + t * 2, j * 3) > 0.55 ? 1 : 0.12;
      const col = cols[(i + j + (beat >> 2)) % cols.length];
      ctx.fillStyle = rgba(col, 0.15 + a * 0.75);
      ctx.fillRect(led.x + i * cw + 1, led.y + j * ch + 1, cw - 2, ch - 2);
    }
    glow(ctx, led.x + led.w / 2, led.y + led.h / 2, led.w * 0.7, cols[beat % cols.length], 0.15 + pulse * 0.1, 2, 0.5);
    // club sign
    const cs = A.clubSign, s = cs.w / cs.c.w;
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.8 + 0.2 * pulse;
    ctx.drawImage(cs.c.canvas, cs.x - cs.w / 2, cs.y - cs.c.h * s / 2, cs.w, cs.c.h * s); ctx.restore();
    // dance floor tiles
    const F = A.floor;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let j = 0; j < F.nz; j++) for (let i = 0; i < F.nx; i++) {
      const X0 = lerp(F.X0, F.X1, i / F.nx), X1 = lerp(F.X0, F.X1, (i + 1) / F.nx);
      const Z0 = lerp(F.Z0, F.Z1, j / F.nz), Z1 = lerp(F.Z0, F.Z1, (j + 1) / F.nz);
      const on = ((i * 7 + j * 13 + beat * 5) % 9) < 3 || (mode === 1 && (i + j + beat) % 2 === 0);
      const a = on ? 0.55 * (0.5 + 0.5 * pulse) : 0.06;
      const col = cols[(i + j * 2 + beat) % cols.length];
      const g2 = 0.08;
      poly(ctx, [V.p(X0 + g2, 0, Z1 - g2), V.p(X1 - g2, 0, Z1 - g2), V.p(X1 - g2, 0, Z0 + g2), V.p(X0 + g2, 0, Z0 + g2)]);
      ctx.fillStyle = rgba(col, a); ctx.fill();
    }
    ctx.restore();
    // DJ (behind the booth front -> drawn before booth? booth is static in back layer; draw the DJ upper body above it)
    const dj = A.dj;
    const bob = Math.abs(Math.sin(beatF * Math.PI)) * dj.s * 0.03;
    ctx.save();
    ctx.beginPath(); ctx.rect(-1e4, -1e4, 2e4, A.booth[0][1] + 1e4); ctx.clip();
    person(ctx, dj.x, dj.y + dj.s * 0.9 + bob, dj.s * 1.78, { color: '#08070a', hair: 2, arm: ph < 0.5 && (beat % 8) < 4 ? 1 : 0, rim: rgba(cols[1], 0.8) });
    // headphones
    ctx.strokeStyle = '#2a2a30'; ctx.lineWidth = dj.s * 0.02;
    const hy = dj.y + dj.s * 0.9 + bob - dj.s * 1.78 + dj.s * 0.13;
    ctx.beginPath(); ctx.arc(dj.x, hy, dj.s * 0.07, Math.PI, TAU); ctx.stroke();
    ctx.restore();
    // booth front logo glow
    const b = A.booth;
    const bx = (b[0][0] + b[1][0]) / 2, byy = (b[0][1] + b[2][1]) / 2;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    ctx.font = `bold ${Math.round((b[2][1] - b[0][1]) * 0.45)}px Arial Black, Arial, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = rgba(cols[0], 0.5 + 0.5 * pulse); ctx.fillText('YaY', bx, byy);
    ctx.restore();
    glow(ctx, bx, byy, (b[1][0] - b[0][0]) * 0.4, cols[0], 0.12 + pulse * 0.15, 2, 0.4);
    // crowd (back to front), bobbing to the beat
    for (const p of S.crowd) {
      const s = V.s(p.Z), x = V.x(p.X + Math.sin(t * 0.3 + p.ph) * 0.15, p.Z), y = V.y(0, p.Z);
      const bob = -Math.abs(Math.sin(beatF * Math.PI + p.ph * 0.3)) * s * 0.05;
      const rim = rgba(cols[(Math.floor(p.ph * 3) + beat) % cols.length], 0.7);
      person(ctx, x, y + bob * 0.3, s * p.h, { color: '#07060a', hair: p.hair, dress: p.dress, wide: p.wide, arm: p.arm ? 0.6 + 0.4 * Math.sin(beatF * Math.PI + p.ph) : 0, bob, rim });
    }
    // VIP sign flicker
    const vq = A.vip;
    glow(ctx, (vq[0][0] + vq[2][0]) / 2, (vq[0][1] + vq[2][1]) / 2, k * 1.2, cols[1], 0.18 + 0.05 * Math.sin(t * 9));
  },
  paintMid(g, sc) {
    const v = VAR[sc.variant], L = sc.L, V = sc.V, r = sc.rng, A = sc.A, k = L.k;
    // VIP booths (curved sofas) at the sides near the camera
    A.vipPeople = [];
    for (const side of [-1, 1]) {
      const z = 4.6, s = V.s(z), x = V.x(side * 3.9, z), y = V.y(0, z);
      if (x < -s * 2 || x > sc.w + s * 2) continue;
      g.fillStyle = lg(g, 0, y - s * 0.9, 0, y, [[0, '#2a1830'], [1, '#0a060c']]);
      roundRect(g, x - s * 1.0, y - s * 0.95, s * 2.0, s * 0.95, s * 0.25); g.fill();
      g.fillStyle = '#1a0e20'; roundRect(g, x - s * 0.95, y - s * 0.5, s * 1.9, s * 0.5, s * 0.1); g.fill();
      g.strokeStyle = rgba(v.cols[0], 0.7); g.lineWidth = Math.max(1, s * 0.01); roundRect(g, x - s * 1.0, y - s * 0.95, s * 2.0, s * 0.95, s * 0.25); g.stroke();
      A.vipPeople.push({ x: x - side * s * 0.3, y: y - s * 0.5, s, c: v.cols[side < 0 ? 1 : 0] });
      // ice bucket with champagne
      const tx = x + side * s * 0.55;
      g.fillStyle = '#c8c8d0'; g.fillRect(tx - s * 0.1, y - s * 0.75, s * 0.2, s * 0.16);
      g.fillStyle = '#103020'; g.save(); g.translate(tx, y - s * 0.8); g.rotate(side * 0.3); g.fillRect(-s * 0.03, -s * 0.25, s * 0.06, s * 0.25); g.fillStyle = '#e0c040'; g.fillRect(-s * 0.03, -s * 0.3, s * 0.06, s * 0.06); g.restore();
    }
    // velvet rope posts
    for (const side of [-1, 1]) {
      const z = 3.6, s = V.s(z);
      const p1 = V.p(side * 2.5, 0, z), p2 = V.p(side * 3.4, 0, z + 0.4);
      for (const p of [p1, p2]) {
        g.fillStyle = lg(g, p[0] - s * 0.03, 0, p[0] + s * 0.03, 0, [[0, '#6a4a1a'], [0.5, '#fff0a0'], [1, '#6a4a1a']]);
        g.fillRect(p[0] - s * 0.025, p[1] - s * 0.95, s * 0.05, s * 0.95);
        g.beginPath(); g.arc(p[0], p[1] - s * 0.97, s * 0.045, 0, TAU); g.fill();
        g.beginPath(); g.ellipse(p[0], p[1], s * 0.12, s * 0.03, 0, 0, TAU); g.fill();
      }
      g.strokeStyle = '#8a1030'; g.lineWidth = s * 0.04;
      g.beginPath(); g.moveTo(p1[0], p1[1] - s * 0.88); g.quadraticCurveTo((p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2 - s * 0.6, p2[0], p2[1] - s * 0.88); g.stroke();
    }
  },
  animMid(ctx, t, sc) {
    const v = VAR[sc.variant], A = sc.A, L = sc.L, V = sc.V, S = sc.S, k = L.k;
    const beatF = (t * BPM) / 60, beat = Math.floor(beatF), ph = beatF - beat;
    const pulse = Math.exp(-ph * 4);
    const cols = v.cols;
    // VIP guests
    for (const p of A.vipPeople) seated(ctx, p.x, p.y, p.s, { color: '#0a080c', hair: 1, wide: 0.2, bob: Math.sin(beatF * Math.PI) * p.s * 0.01, rim: rgba(p.c, 0.7) });
    // moving-head beams from the truss
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    S.heads.forEach((h, i) => {
      const src = V.p(h.X * 1.2, L.Hc - 0.5, 9.5);
      const ang = Math.PI / 2 + Math.sin(t * h.sp + h.ph) * 0.6;
      const len = sc.h * 1.1, spread = 0.07;
      const col = cols[(i + (beat >> 3)) % cols.length];
      const gr = ctx.createLinearGradient(src[0], src[1], src[0] + Math.cos(ang) * len, src[1] + Math.sin(ang) * len);
      gr.addColorStop(0, rgba(col, 0.32)); gr.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = gr;
      ctx.beginPath(); ctx.moveTo(src[0], src[1]);
      ctx.lineTo(src[0] + Math.cos(ang - spread) * len, src[1] + Math.sin(ang - spread) * len);
      ctx.lineTo(src[0] + Math.cos(ang + spread) * len, src[1] + Math.sin(ang + spread) * len);
      ctx.closePath(); ctx.fill();
      glow(ctx, src[0], src[1], V.s(9.5) * 0.15, col, 0.9);
    });
    // lasers from the DJ booth
    const o = V.p(0, 2.3, A.floor.Z1 + 0.6);
    const n = 9;
    ctx.lineWidth = Math.max(1, k * 0.012);
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (i - (n - 1) / 2) * 0.16 + Math.sin(t * 0.9) * 0.6 + Math.sin(t * 2.3 + i) * 0.05;
      const col = cols[(i + beat) % 2 ? 1 : 0];
      const L2 = sc.w * 1.5;
      ctx.strokeStyle = rgba(col, 0.55);
      ctx.beginPath(); ctx.moveTo(o[0], o[1]); ctx.lineTo(o[0] + Math.cos(a + Math.PI) * L2 * 0.0 + Math.cos(a) * L2, o[1] + Math.sin(a) * L2 * 0.35); ctx.stroke();
    }
    glow(ctx, o[0], o[1], k * 0.3, cols[0], 0.8);
    ctx.restore();
    // strobe flash occasionally
    if (beat % 32 >= 28 && ph < 0.08) { ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(-sc.m, -sc.m, sc.w + 2 * sc.m, sc.h + 2 * sc.m); }
    // haze
    for (let i = 0; i < 2; i++) glow(ctx, L.cx + Math.sin(t * 0.07 + i * 1.7) * sc.w * 0.45, L.yF - k * (0.3 + i * 0.5), k * 2.4, cols[(i * 2) % cols.length], 0.07 + pulse * 0.03, 1.4, 0.5);
  },
  paintTable(g, sc) {
    const v = VAR[sc.variant];
    const felt = feltTex(sc.seed + 32, '#16141c', { size: 256, mottle: 0.25 });
    const top = patternTex(64, '#0a0a0e', (q, S) => { q.fillStyle = '#0e0e14'; q.fillRect(0, 0, S, S / 2); });
    stdTable(g, sc, { top, topScale: 0.4, edge: '#050508', bevel: v.cols[0], light: v.cols[1], corner: 0.9, gloss: 1.2, tray: felt, rim: '#1a1a22', rimStyle: 'metal', trayLines: rgba(v.cols[0], 0.25) });
    const L = sc.L, tr = L.tray, s = L.unit * 0.17, free = L.nw - tr.w / 2 - L.rimW;
    if (free > s * 0.45) {
      const y = tr.y + tr.h * 0.86;
      drink(g, tr.x - L.rimW - free * 0.5, y, s, 'champagne', '#f0e0a0', '#ffffff');
      drink(g, tr.x + tr.w + L.rimW + free * 0.5, y, s, 'cocktail', v.cols[0], '#ffffff');
    }
  },
  animTable(ctx, t, sc) {
    // LED strip along the table edge & tray rim pulsing to the beat
    const v = VAR[sc.variant], L = sc.L, r = L.tray;
    const beatF = (t * BPM) / 60, ph = beatF - Math.floor(beatF), pulse = Math.exp(-ph * 4);
    const col = v.cols[Math.floor(beatF / 4) % v.cols.length];
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = rgba(col, 0.35 + pulse * 0.4); ctx.lineWidth = Math.max(1, L.rimW * 0.15);
    roundRect(ctx, r.x - L.rimW * 0.5, r.y - L.rimW * 0.5, r.w + L.rimW, r.h + L.rimW, Math.min(r.w, r.h) * 0.07 + L.rimW * 0.5); ctx.stroke();
    ctx.strokeStyle = rgba(col, 0.25 + pulse * 0.3); ctx.lineWidth = Math.max(1, L.unit * 0.004);
    ctx.beginPath(); ctx.moveTo(L.cx - L.nw, L.nearY + 1); ctx.lineTo(L.cx + L.nw, L.nearY + 1); ctx.stroke();
    ctx.restore();
  },
  paintFront(g, sc) {
    const vg = g.createRadialGradient(sc.L.cx, sc.h * 0.45, Math.min(sc.w, sc.h) * 0.25, sc.L.cx, sc.h * 0.5, Math.hypot(sc.w, sc.h) * 0.6);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.7)');
    g.fillStyle = vg; g.fillRect(0, 0, sc.w, sc.h);
  },
};
