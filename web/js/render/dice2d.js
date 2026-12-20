// 2D dice renderer: draws the dice of a DiceSim on a canvas as shaded,
// rounded cubes seen from slightly above the table (a small "2.5D" tilt so
// tumbling dice show their sides), with contact shadows, hold glow, focus
// ring and hints. Also draws the leather dice cup while the player shakes.

import { FACES, PIPS, q } from './dicesim.js';
import { skin, mix } from './diceskins.js';

const TILT = 0.36; // radians the camera looks "forward"
const CT = Math.cos(TILT), ST = Math.sin(TILT);
const LIGHT = (() => { const l = [-0.45, -0.55, 0.75]; const n = Math.hypot(...l); return l.map((x) => x / n); })();

function proj(v) { return [v[0], v[1] * CT - v[2] * ST]; }

export class Dice2D {
  constructor(sim) {
    this.sim = sim;
    this.rect = { x: 0, y: 0, w: 100, h: 100 };
    this.s = 40; // px per die edge
    this.skinId = 'ivory';
    this.numbers = false;
    this.focus = -1;
    this.hint = null; // bool[] dice to hold
    this.cup = null; // {t, dur, side}
    this.enabled = true;
  }

  setRect(r) {
    this.rect = r;
    // choose die size so that 7 dice fit across and 4 rows deep
    const n = Math.max(5, this.sim.dice.length);
    this.s = Math.max(14, Math.min(r.w / (n * 1.55 + 1.4), r.h / 4.3));
    this.sim.setSize(r.w / this.s, r.h / this.s / CT);
  }

  toTable(px, py) { return [(px - this.rect.x) / this.s, (py - this.rect.y) / this.s / CT]; }
  toScreen(x, y, z = 0) { return [this.rect.x + x * this.s, this.rect.y + (y * CT - (z - 0.5) * ST * 1.6) * this.s]; }

  shake(side = 'near', dur = 0.45) { this.cup = { t: 0, dur, side }; }

  draw(ctx, t, dt) {
    const sk = skin(this.skinId);
    const dice = this.sim.dice.filter((d) => d.visible).slice().sort((a, b) => a.y - b.y || a.z - b.z);
    // shadows first (all of them, below every die)
    for (const d of dice) this.drawShadow(ctx, d);
    for (const d of dice) this.drawDie(ctx, d, sk, t);
    if (this.cup) this.drawCup(ctx, t);
  }

  drawShadow(ctx, d) {
    const [x, y] = this.toScreen(d.x, d.y, 0.5);
    const h = Math.max(0, d.z - 0.5);
    const r = this.s * (0.72 + h * 0.25);
    const a = (0.42 - Math.min(0.3, h * 0.12)) * d.alpha;
    ctx.save();
    ctx.translate(x + this.s * (0.12 + h * 0.25), y + this.s * (0.28 + h * 0.15));
    ctx.scale(1, 0.62);
    const g = ctx.createRadialGradient(0, 0, r * 0.15, 0, 0, r);
    g.addColorStop(0, `rgba(0,0,0,${a})`);
    g.addColorStop(0.6, `rgba(0,0,0,${a * 0.45})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  drawDie(ctx, d, sk, t) {
    const s = this.s * (1 + Math.max(0, d.z - 0.5) * 0.09);
    const [cx, cy] = this.toScreen(d.x, d.y, d.z);
    ctx.save();
    ctx.globalAlpha = d.alpha;
    // highlight rings under the die
    if (d.held || d.i === this.focus || (this.hint && this.hint[d.i])) this.drawRing(ctx, d, cx, cy, s, t);

    // body silhouette: projected corners, rounded with a thick round stroke
    const corners = [];
    for (const sx of [-0.5, 0.5]) for (const sy of [-0.5, 0.5]) for (const sz of [-0.5, 0.5]) corners.push(proj(q.rotate(d.q, [sx, sy, sz])));
    const hull = convexHull(corners);
    ctx.beginPath();
    hull.forEach(([x, y], i) => (i ? ctx.lineTo(cx + x * s * 0.94, cy + y * s * 0.94) : ctx.moveTo(cx + x * s * 0.94, cy + y * s * 0.94)));
    ctx.closePath();
    ctx.lineJoin = 'round';
    ctx.lineWidth = s * 0.14;
    ctx.strokeStyle = sk.shade;
    ctx.fillStyle = sk.shade;
    ctx.fill(); ctx.stroke();

    // visible faces
    const view = [0, ST, CT];
    for (const f of FACES) {
      const n = q.rotate(d.q, f.n);
      const facing = n[0] * view[0] + n[1] * view[1] + n[2] * view[2];
      if (facing <= 0.02) continue;
      const u = proj(q.rotate(d.q, f.u)), v = proj(q.rotate(d.q, f.v));
      const c = proj(n.map((x) => x * 0.5));
      const lit = Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
      const shadeK = 0.5 + 0.5 * lit;
      ctx.save();
      ctx.transform(u[0] * s, u[1] * s, v[0] * s, v[1] * s, cx + c[0] * s, cy + c[1] * s);
      this.drawFace(ctx, f.value, sk, shadeK, facing, s);
      ctx.restore();
    }
    ctx.restore();
  }

  drawFace(ctx, value, sk, light, facing, s) {
    const r = 0.17, e = 0.47;
    // face plate with a soft radial "pillow" gradient
    const g = ctx.createRadialGradient(-0.18, -0.22, 0.05, 0, 0, 0.75);
    const base = mix(sk.shade, sk.body, Math.min(1, 0.35 + light * 0.75));
    g.addColorStop(0, mix(base, '#ffffff', 0.18 * sk.gloss * light));
    g.addColorStop(0.65, base);
    g.addColorStop(1, mix(base, sk.shade, 0.35));
    ctx.fillStyle = g;
    roundRect(ctx, -e, -e, e * 2, e * 2, r);
    ctx.fill();
    if (sk.wood) {
      ctx.globalAlpha *= 0.25;
      ctx.strokeStyle = sk.shade;
      ctx.lineWidth = 0.02;
      for (let i = -4; i <= 4; i++) { ctx.beginPath(); ctx.moveTo(-e, i * 0.1); ctx.bezierCurveTo(-0.1, i * 0.1 + 0.05, 0.1, i * 0.1 - 0.05, e, i * 0.1 + 0.02); ctx.stroke(); }
      ctx.globalAlpha /= 0.25;
    }
    if (facing < 0.25) return; // too oblique for detail
    if (this.numbers) {
      ctx.fillStyle = value === 1 ? sk.one : sk.pip;
      ctx.font = 'bold 0.62px Georgia, "Times New Roman", serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(value), 0, 0.04);
      if (value === 6 || value === 9) { ctx.fillRect(-0.14, 0.31, 0.28, 0.035); }
      return;
    }
    const pr = value === 1 ? 0.12 : 0.085;
    const col = value === 1 || (value === 4 && sk.one !== sk.pip && this.skinId === 'ivory') ? sk.one : sk.pip;
    for (const [px, py] of PIPS[value]) {
      // recessed pip: dark rim + inner gradient + tiny highlight
      const pg = ctx.createRadialGradient(px + pr * 0.25, py + pr * 0.3, pr * 0.1, px, py, pr);
      pg.addColorStop(0, mix(col, '#000000', 0.35));
      pg.addColorStop(0.8, col);
      pg.addColorStop(1, mix(col, sk.shade, 0.5));
      ctx.fillStyle = pg;
      ctx.beginPath(); ctx.arc(px, py, pr, 0, Math.PI * 2); ctx.fill();
      if (sk.glow) {
        ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha *= 0.35;
        ctx.beginPath(); ctx.arc(px, py, pr * 1.8, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      }
    }
    // specular sheen
    if (sk.gloss > 0.4 && light > 0.7) {
      const hg = ctx.createLinearGradient(-e, -e, e * 0.2, e * 0.2);
      hg.addColorStop(0, `rgba(255,255,255,${0.32 * sk.gloss * (light - 0.6)})`);
      hg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = hg;
      roundRect(ctx, -e, -e, e * 2, e * 2, r);
      ctx.fill();
    }
  }

  drawRing(ctx, d, cx, cy, s, t) {
    ctx.save();
    const hinted = this.hint && this.hint[d.i];
    const focused = d.i === this.focus;
    ctx.translate(cx, cy + s * 0.18);
    ctx.scale(1, 0.62);
    const pulse = 0.5 + 0.5 * Math.sin(t * 5);
    if (d.held) {
      const g = ctx.createRadialGradient(0, 0, s * 0.4, 0, 0, s * 1.05);
      g.addColorStop(0, 'rgba(255,210,90,0.55)');
      g.addColorStop(1, 'rgba(255,170,40,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(0, 0, s * 1.05, 0, Math.PI * 2); ctx.fill();
    }
    if (hinted && !d.held) {
      ctx.strokeStyle = `rgba(120,255,170,${0.45 + 0.4 * pulse})`;
      ctx.lineWidth = s * 0.07;
      ctx.setLineDash([s * 0.18, s * 0.12]);
      ctx.beginPath(); ctx.arc(0, 0, s * 0.88, 0, Math.PI * 2); ctx.stroke();
    }
    if (focused) {
      ctx.setLineDash([]);
      ctx.strokeStyle = `rgba(255,255,255,${0.7 + 0.3 * pulse})`;
      ctx.lineWidth = s * 0.06;
      ctx.beginPath(); ctx.arc(0, 0, s * 0.98, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
  }

  drawCup(ctx, t) {
    const c = this.cup;
    const k = c.t / c.dur;
    const r = this.rect;
    const s = this.s * 2.1;
    const near = c.side === 'near';
    const x = r.x + r.w * 0.5 + Math.sin(c.t * 38) * s * 0.12;
    const y = near ? r.y + r.h - s * 0.2 + Math.cos(c.t * 31) * s * 0.06 : r.y + s * 0.4;
    const tilt = Math.sin(c.t * 38) * 0.18 + (k > 0.8 ? (k - 0.8) * 4 * (near ? -0.9 : 0.9) : 0);
    ctx.save();
    ctx.globalAlpha = Math.min(1, (1 - k) * 4, k * 8);
    ctx.translate(x, y);
    ctx.rotate(tilt);
    if (!near) ctx.scale(0.7, 0.7);
    // body: tapered leather cup
    const w0 = s * 0.55, w1 = s * 0.45, h = s * 1.1;
    const g = ctx.createLinearGradient(-w0, 0, w0, 0);
    g.addColorStop(0, '#2b1309'); g.addColorStop(0.3, '#7a3a1c'); g.addColorStop(0.45, '#9c5228');
    g.addColorStop(0.7, '#5c2a12'); g.addColorStop(1, '#1d0b05');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-w0, -h); ctx.lineTo(w0, -h); ctx.lineTo(w1, 0);
    ctx.quadraticCurveTo(0, s * 0.12, -w1, 0); ctx.closePath(); ctx.fill();
    // stitching
    ctx.strokeStyle = 'rgba(240,210,160,0.7)';
    ctx.lineWidth = s * 0.018;
    ctx.setLineDash([s * 0.05, s * 0.04]);
    for (const yy of [-h * 0.88, -h * 0.12]) {
      const ww = w0 + (w1 - w0) * (1 + yy / h);
      ctx.beginPath(); ctx.moveTo(-ww * 0.95, yy); ctx.lineTo(ww * 0.95, yy); ctx.stroke();
    }
    ctx.setLineDash([]);
    // rim
    const rg = ctx.createLinearGradient(-w0, -h, w0, -h);
    rg.addColorStop(0, '#3a1a0b'); rg.addColorStop(0.5, '#b86a36'); rg.addColorStop(1, '#2a1208');
    ctx.fillStyle = rg;
    ctx.beginPath(); ctx.ellipse(0, -h, w0, s * 0.12, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#120603';
    ctx.beginPath(); ctx.ellipse(0, -h, w0 * 0.86, s * 0.08, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  pick(px, py) {
    // test against raised screen positions
    let best = -1, bd = this.s * 0.75;
    for (const d of this.sim.dice) {
      if (!d.visible) continue;
      const [x, y] = this.toScreen(d.x, d.y, d.z);
      const dist = Math.hypot(px - x, py - y);
      if (dist < bd) { bd = dist; best = d.i; }
    }
    return best;
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function convexHull(pts) {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [], upper = [];
  for (const pt of p) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], pt) <= 0) lower.pop(); lower.push(pt); }
  for (let i = p.length - 1; i >= 0; i--) { const pt = p[i]; while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], pt) <= 0) upper.pop(); upper.push(pt); }
  upper.pop(); lower.pop();
  return lower.concat(upper);
}
