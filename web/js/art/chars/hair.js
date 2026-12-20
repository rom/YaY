// YaY – hair styles. Each style has optional back layer (behind head/body) and front layer (over the face).
// All coordinates are head-local (origin = head centre, hw/hh = half width/height of the skull).
// SPDX-License-Identifier: GPL-3.0-or-later
import { TAU, clamp, lerp, rgba, shade } from './util.js';
import { spline } from './face.js';
import { fabric } from './patterns.js';

// ------------------------------------------------------------------ painting helpers
function hairFill(ctx, L, path, y0, y1) {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, L.hairHi); g.addColorStop(0.35, L.hair); g.addColorStop(1, L.hairLo);
  ctx.fillStyle = L.hairPattern || g;
  ctx.fill(path);
  if (L.hairPattern) { ctx.fillStyle = g; ctx.globalAlpha = 0.45; ctx.fill(path); ctx.globalAlpha = 1; }
}
function strokeStrands(ctx, L, list, width = 0.2) {
  // list of [x0,y0,cx,cy,x1,y1]
  ctx.lineCap = 'round';
  for (let pass = 0; pass < 2; pass++) {
    ctx.beginPath();
    for (let i = pass; i < list.length; i += 2) {
      const s = list[i];
      ctx.moveTo(s[0], s[1]); ctx.quadraticCurveTo(s[2], s[3], s[4], s[5]);
    }
    ctx.strokeStyle = pass ? rgba(L.hairHi, 0.42) : rgba(L.hairLo, 0.6);
    ctx.lineWidth = pass ? width * 0.75 : width;
    ctx.stroke();
  }
}
function sheen(ctx, L, F, cx, cy, rx, ry, a0 = -2.5, a1 = -1.25, k = 1) {
  // anisotropic highlight: soft band + many short bright strand strokes across it
  ctx.lineCap = 'round';
  ctx.strokeStyle = rgba(L.hairSheen, 0.1 * k); ctx.lineWidth = F.hh * 0.12;
  ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, a0, a1); ctx.stroke();
  const R = L.strandRand;
  ctx.strokeStyle = rgba(L.hairSheen, 0.42 * k); ctx.lineWidth = F.hh * 0.018;
  ctx.beginPath();
  const n = 16;
  for (let i = 0; i < n; i++) {
    const a = a0 + (a1 - a0) * (i + R[i % R.length] * 0.8) / n;
    const d = 1 + (R[(i * 5 + 2) % R.length] - 0.5) * 0.12;
    const l = F.hh * (0.08 + R[(i * 3 + 1) % R.length] * 0.12);
    const x = cx + Math.cos(a) * rx * d, y = cy + Math.sin(a) * ry * d;
    const nx = Math.cos(a), ny = Math.sin(a);
    ctx.moveTo(x - nx * l, y - ny * l); ctx.quadraticCurveTo(x - ny * l * 0.2, y + nx * l * 0.2, x + nx * l, y + ny * l);
  }
  ctx.stroke();
}
function outline(ctx, L, path, w = 0.3) { ctx.strokeStyle = rgba(L.hairLine, 0.85); ctx.lineWidth = w; ctx.stroke(path); }

/** Path: outer skull-hugging arc (expanded by v) + hairline points (normalized, projected) back. */
function capPath(F, v, sideY, hairline, shiftK = 0.12) {
  const { hw, hh, sy } = F;
  const rx = hw * (1 + v), ry = hh * (1 + v * 1.15);
  const cx = sy * hw * shiftK, cy = -hh * v * 0.4;
  const d = Math.asin(clamp((sideY * hh - cy) / ry, -0.99, 0.99));
  const p = new Path2D();
  p.ellipse(cx, cy, rx, ry, 0, Math.PI - d, TAU + d, false);
  spline(hairline.map(([x, y]) => F.P(x, y)), false, 0.5, p, false);
  p.closePath();
  return { p, rx, ry, cx, cy };
}
/** hairline helper from right temple across forehead to left temple. */
function hairline(F, top = -0.55, sideY = 0.15, part = 0, peak = 0, R = null) {
  const pts = [[0.95, sideY], [0.9, -0.15], [0.86, -0.38]];
  const n = 9;
  for (let i = 0; i <= n; i++) {
    const x = 0.75 - 1.5 * i / n;
    let y = top + 0.12 * x * x;
    y -= peak * Math.max(0, 1 - Math.abs(x) * 4) * 0.12;
    if (part && Math.abs(x - part) < 0.12) y -= 0.05;
    if (R) y += (R[i % R.length] - 0.5) * 0.04;
    pts.push([x, y]);
  }
  pts.push([-0.86, -0.38], [-0.9, -0.15], [-0.95, sideY]);
  return pts;
}
function radialStrands(F, L, ox, oy, cap, n, len = 1, curl = 0.25) {
  const out = [];
  const R = L.strandRand;
  for (let i = 0; i < n; i++) {
    const a = Math.PI + (i + R[i % R.length] * 0.6) / n * Math.PI;
    const ex = cap.cx + Math.cos(a) * cap.rx * (0.9 + R[(i * 5) % R.length] * 0.08);
    const ey = cap.cy + Math.sin(a) * cap.ry * (0.85 + R[(i * 3) % R.length] * 0.12);
    const sx = lerp(ox, ex, 0.08 + R[(i * 7) % R.length] * 0.25), sy = lerp(oy, ey, 0.08);
    const mx = lerp(sx, ex, 0.5) + Math.cos(a + Math.PI / 2) * curl * F.hw * 0.3, my = lerp(sy, ey, 0.5) - F.hh * 0.08;
    out.push([sx, sy, mx, my, lerp(sx, ex, len), lerp(sy, ey, len)]);
  }
  return out;
}
function fringeStrands(F, L, pts, n, dir = 1) {
  const out = [], R = L.strandRand;
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n;
    const k = Math.floor(u * (pts.length - 1)), f = u * (pts.length - 1) - k;
    const a = pts[k], b = pts[Math.min(k + 1, pts.length - 1)];
    const ex = lerp(a[0], b[0], f), ey = lerp(a[1], b[1], f);
    const sx = ex - dir * F.hw * (0.3 + R[i % R.length] * 0.3), sy = -F.hh * (0.95 + R[(i * 3) % R.length] * 0.1);
    out.push([sx, sy, lerp(sx, ex, 0.55) + dir * F.hw * 0.15, lerp(sy, ey, 0.4), ex, ey]);
  }
  return out;
}

/** leaf-shaped hair locks hanging over the forehead / framing the face. list: [x, y, len, angle, width, curl] (normalized) */
export function locks(ctx, L, F, p, list) {
  const { hw, hh } = F;
  const sw = (p.hairSway || 0) * 0.5;
  for (const [x, y, len, ang, w, curl = 0.2] of list) {
    const [bx, by] = F.P(x, y);
    const a = ang + sw;
    const tx = bx + Math.sin(a) * len * hh, ty = by + Math.cos(a) * len * hh;
    const nx = Math.cos(a), ny = -Math.sin(a);
    const W = w * hw;
    const cx = (bx + tx) / 2 + nx * curl * hw, cy = (by + ty) / 2 + ny * curl * hw;
    const path = new Path2D();
    path.moveTo(bx - nx * W, by - ny * W);
    path.quadraticCurveTo(cx - nx * W * 0.6, cy - ny * W * 0.6, tx, ty);
    path.quadraticCurveTo(cx + nx * W * 0.9, cy + ny * W * 0.9, bx + nx * W, by + ny * W);
    path.closePath();
    hairShadow(ctx, L, path, F, 0.7);
    hairFill(ctx, L, path, by - 1, ty);
    ctx.strokeStyle = rgba(L.hairLo, 0.55); ctx.lineWidth = 0.15;
    ctx.beginPath(); ctx.moveTo(bx, by); ctx.quadraticCurveTo(cx, cy, tx, ty); ctx.stroke();
    ctx.strokeStyle = rgba(L.hairSheen, 0.3); ctx.lineWidth = 0.12;
    ctx.beginPath(); ctx.moveTo(bx - nx * W * 0.4, by - ny * W * 0.4); ctx.quadraticCurveTo(cx - nx * W * 0.4, cy - ny * W * 0.4, tx, ty); ctx.stroke();
    outline(ctx, L, path, 0.22);
  }
}

/** forehead ambient occlusion under hair */
function hairShadow(ctx, L, path, F, dy = 0.9) {
  ctx.save();
  ctx.clip(L._headPath);
  ctx.translate(F.hw * 0.03, dy);
  ctx.fillStyle = rgba(L.skinShadow, 0.38);
  ctx.fill(path);
  ctx.restore();
}

/** wavy/long hanging back mass */
function longBack(ctx, L, F, p, len, width, wave = 0, opts = {}) {
  const { hw, hh } = F;
  const sw = (p.hairSway || 0) * hw * 0.9 - (p.headTilt || 0) * len * hh * 0.6;
  const bot = hh * (0.6 + len);
  const pts = [];
  const N = 14;
  // left side down
  pts.push([-hw * 1.05, -hh * 0.4]);
  for (let i = 1; i <= N; i++) {
    const u = i / N;
    const y = lerp(-hh * 0.2, bot, u);
    const x = -hw * lerp(1.12, width, Math.pow(u, 0.8)) + sw * u * u + Math.sin(u * 9 + 1) * wave * hw * 0.12 * u;
    pts.push([x, y]);
  }
  // bottom edge with tips
  const tips = 7;
  for (let i = 1; i < tips; i++) {
    const u = i / tips;
    const x = lerp(-hw * width, hw * width, u) + sw;
    pts.push([x, bot + (i % 2 ? -hh * 0.25 : hh * 0.08) * (1 + wave * 0.5)]);
  }
  for (let i = N; i >= 1; i--) {
    const u = i / N;
    const y = lerp(-hh * 0.2, bot, u);
    const x = hw * lerp(1.12, width, Math.pow(u, 0.8)) + sw * u * u + Math.sin(u * 9 + 2.5) * wave * hw * 0.12 * u;
    pts.push([x, y]);
  }
  pts.push([hw * 1.05, -hh * 0.4], [hw * 0.7, -hh * 1.05], [0, -hh * 1.18], [-hw * 0.7, -hh * 1.05]);
  const path = spline(pts, true, 0.5);
  hairFill(ctx, L, path, -hh, bot);
  ctx.save(); ctx.clip(path);
  // inner shadow near the head (depth)
  const sg = ctx.createRadialGradient(0, hh * 0.3, hw * 0.4, 0, hh * 0.6, hw * 1.6);
  sg.addColorStop(0, rgba(L.hairLo, 0.7)); sg.addColorStop(1, rgba(L.hairLo, 0));
  ctx.fillStyle = sg; ctx.fillRect(-hw * 3, -hh * 2, hw * 6, hh * 6);
  // strands
  const R = L.strandRand, list = [];
  for (let i = 0; i < 26; i++) {
    const x = (R[i] - 0.5) * 2 * hw * width;
    const y0 = -hh * 0.6 + R[i + 30] * hh * 0.6;
    const y1 = bot - R[i + 60] * hh * 0.5;
    const u = 1;
    list.push([x * 0.7, y0, x + Math.sin(i) * wave * hw * 0.3, (y0 + y1) / 2, x * 1.05 + sw * u, y1]);
  }
  strokeStrands(ctx, L, list, 0.24);
  ctx.restore();
  outline(ctx, L, path);
  return path;
}

/** curtain locks framing the face, falling onto the shoulders (front layer). */
function curtains(ctx, L, F, p, len, wave = 0, part = 0, width = 1) {
  const { hw, hh } = F;
  const sw = (p.hairSway || 0) * hw * 0.9 - (p.headTilt || 0) * len * hh * 0.6;
  const sx = F.sy * hw * 0.2;
  for (const s of [-1, 1]) {
    const bot = hh * (0.4 + len) * (s === 1 ? 1 : 0.97);
    const pts = [
      [part * hw + sx, -hh * 1.05],
      [s * hw * 0.55 + sx, -hh * 0.92],
      [s * hw * 1.08, -hh * 0.35],
      [s * hw * 1.18 * width, hh * 0.4],
    ];
    const N = 6;
    for (let i = 1; i <= N; i++) {
      const u = i / N;
      pts.push([s * hw * lerp(1.2 * width, 1.35 * width, u) + sw * u * u + Math.sin(u * 7 + s) * wave * hw * 0.15, lerp(hh * 0.4, bot, u)]);
    }
    pts.push([s * hw * 0.98 + sw * 0.9 + s * hw * 0.1, bot + hh * 0.15]);
    for (let i = N; i >= 1; i--) {
      const u = i / N;
      pts.push([s * hw * lerp(0.86, 0.9, u) + sw * u * u + Math.sin(u * 7 + s + 1) * wave * hw * 0.12, lerp(hh * 0.25, bot - hh * 0.1, u)]);
    }
    pts.push([s * hw * 0.82, -hh * 0.15], [s * hw * 0.55 + sx, -hh * 0.55], [part * hw + sx + s * hw * 0.08, -hh * 0.72]);
    const path = spline(pts, true, 0.45);
    hairShadow(ctx, L, path, F, 1.0);
    hairFill(ctx, L, path, -hh, bot);
    ctx.save(); ctx.clip(path);
    const R = L.strandRand, list = [];
    for (let i = 0; i < 14; i++) {
      const u = i / 13;
      const x0 = part * hw + sx + s * hw * 0.1, y0 = -hh * 1.0;
      const x1 = s * hw * lerp(0.85, 1.3, u) + sw, y1 = lerp(hh * 0.3, bot, R[i + s + 5] * 0.5 + 0.5);
      list.push([x0, y0, s * hw * (1.2 + u * 0.2), -hh * 0.2, x1, y1]);
    }
    strokeStrands(ctx, L, list, 0.22);
    sheen(ctx, L, F, s * hw * 0.25, -hh * 0.15, hw * 0.95, hh * 0.95, s < 0 ? -2.7 : -1.2, s < 0 ? -1.9 : -0.45, 0.9);
    ctx.restore();
    outline(ctx, L, path);
  }
}

function bumpyCircle(cx, cy, r, n, amp, seed = 0, ry = r) {
  const pts = [];
  for (let i = 0; i < n * 2; i++) {
    const a = i / (n * 2) * TAU;
    const k = i % 2 ? 1 + amp : 1 - amp * 0.2;
    pts.push([cx + Math.cos(a) * r * k * (1 + 0.04 * Math.sin(i * 1.7 + seed)), cy + Math.sin(a) * ry * k]);
  }
  return spline(pts, true, 0.6);
}
function curlTexture(ctx, L, cx, cy, rx, ry, n, size) {
  // tight curls rendered as little shaded spheres: shadow pass, body pass, highlight arcs
  const R = L.strandRand;
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = R[i % R.length] * TAU, d = Math.sqrt(R[(i * 7 + 3) % R.length]);
    pts.push([cx + Math.cos(a) * rx * d, cy + Math.sin(a) * ry * d, size * (0.75 + R[(i * 11) % R.length] * 0.5)]);
  }
  ctx.fillStyle = rgba(L.hairLo, 0.55);
  ctx.beginPath(); for (const [x, y, s] of pts) { ctx.moveTo(x + s * 1.25, y + s * 0.3); ctx.arc(x + s * 0.25, y + s * 0.3, s, 0, TAU); } ctx.fill();
  ctx.fillStyle = rgba(L.hair, 0.9);
  ctx.beginPath(); for (const [x, y, s] of pts) { ctx.moveTo(x + s, y); ctx.arc(x, y, s, 0, TAU); } ctx.fill();
  ctx.strokeStyle = rgba(L.hairHi, 0.55); ctx.lineWidth = size * 0.28; ctx.lineCap = 'round';
  ctx.beginPath(); for (const [x, y, s] of pts) { ctx.moveTo(x - s * 0.65 * 0.7, y - s * 0.65 * 0.7); ctx.arc(x, y, s * 0.65, Math.PI * 1.15, Math.PI * 1.6); } ctx.stroke();
  ctx.strokeStyle = rgba(L.hairLine, 0.35); ctx.lineWidth = size * 0.15;
  ctx.beginPath(); for (const [x, y, s] of pts) { ctx.moveTo(x + s * 0.9, y + s * 0.4); ctx.arc(x, y, s * 0.98, 0.4, 1.9); } ctx.stroke();
}

function braidChain(ctx, L, x0, y0, x1, y1, w, n, sway) {
  // underlying strand
  ctx.strokeStyle = L.hairLo; ctx.lineWidth = w * 1.3; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(lerp(x0, x1, 0.5) + sway * 0.3, lerp(y0, y1, 0.5), x1 + sway, y1); ctx.stroke();
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1);
    const x = lerp(x0, x1, u) + sway * u * u, y = lerp(y0, y1, u);
    const ww = w * (1 - u * 0.3);
    const side = i % 2 ? 1 : -1;
    ctx.save(); ctx.translate(x + side * ww * 0.22, y); ctx.rotate(side * 0.55);
    const g = ctx.createLinearGradient(0, -ww * 0.6, 0, ww * 0.6);
    g.addColorStop(0, L.hairHi); g.addColorStop(0.55, L.hair); g.addColorStop(1, L.hairLo);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(0, 0, ww * 0.72, ww * 0.46, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = rgba(L.hairLine, 0.5); ctx.lineWidth = 0.12; ctx.stroke();
    ctx.strokeStyle = rgba(L.hairLo, 0.5); ctx.lineWidth = 0.08; ctx.beginPath(); ctx.moveTo(-ww * 0.5, 0); ctx.quadraticCurveTo(0, -ww * 0.15, ww * 0.55, 0.05); ctx.stroke();
    ctx.restore();
  }
  // tie + tuft
  const ex = x1 + sway, ey = y1;
  ctx.fillStyle = L.hair;
  ctx.beginPath(); ctx.moveTo(ex - w * 0.4, ey + w * 0.5); ctx.quadraticCurveTo(ex - w * 0.3, ey + w * 2.0, ex + w * 0.1, ey + w * 2.3); ctx.quadraticCurveTo(ex + w * 0.3, ey + w * 1.6, ex + w * 0.45, ey + w * 0.5); ctx.fill();
  ctx.strokeStyle = rgba(L.hairLo, 0.6); ctx.lineWidth = 0.1; ctx.stroke();
  ctx.fillStyle = L.hairTie || '#d33f5c';
  ctx.beginPath(); ctx.roundRect(ex - w * 0.45, ey + w * 0.2, w * 0.9, w * 0.4, w * 0.2); ctx.fill();
}

// ------------------------------------------------------------------ styles
const S = {};

S.bald = { front(ctx, L, F) { } };

S.horseshoe = {
  front(ctx, L, F, p) {
    const { hw, hh } = F;
    for (const s of [-1, 1]) {
      const path = new Path2D();
      path.moveTo(s * hw * 0.98, -hh * 0.35);
      path.bezierCurveTo(s * hw * 1.12, -hh * 0.2, s * hw * 1.12, hh * 0.3, s * hw * 0.98, hh * 0.38);
      path.lineTo(s * hw * 0.88, hh * 0.15);
      path.bezierCurveTo(s * hw * 0.92, -hh * 0.05, s * hw * 0.9, -hh * 0.25, s * hw * 0.85, -hh * 0.3);
      path.closePath();
      hairFill(ctx, L, path, -hh * 0.4, hh * 0.4);
      ctx.save(); ctx.clip(path);
      const list = [];
      for (let i = 0; i < 8; i++) { const y = -hh * 0.3 + i * hh * 0.08; list.push([s * hw * 0.88, y, s * hw * 1.05, y + 0.3, s * hw * 1.0, y + hh * 0.12]); }
      strokeStrands(ctx, L, list, 0.18);
      ctx.restore();
      outline(ctx, L, path, 0.22);
    }
    // a few comb-over wisps
    ctx.strokeStyle = rgba(L.hair, 0.5); ctx.lineWidth = 0.15; ctx.beginPath();
    for (let i = 0; i < 4; i++) { ctx.moveTo(-hw * 0.7, -hh * (0.62 + i * 0.06)); ctx.quadraticCurveTo(0, -hh * (0.95 + i * 0.03), hw * 0.65, -hh * (0.6 + i * 0.07)); }
    ctx.stroke();
  },
};

function capStyle(opts) {
  return {
    back: opts.back,
    front(ctx, L, F, p) {
      const { hw, hh } = F;
      const hl = opts.hairline ? opts.hairline(F, L) : hairline(F, opts.top ?? -0.55, opts.sideY ?? 0.15, opts.part ?? 0, opts.peak ?? 0, L.strandRand);
      const cap = capPath(F, opts.v ?? 0.1, opts.sideY ?? 0.15, hl, opts.shift ?? 0.12);
      if (opts.pre) opts.pre(ctx, L, F, p, cap);
      hairShadow(ctx, L, cap.p, F);
      if (opts.fade) {
        const g = ctx.createLinearGradient(0, -hh * 0.6, 0, hh * 0.2);
        g.addColorStop(0, L.hair); g.addColorStop(1, rgba(L.hair, 0.15));
        ctx.fillStyle = g; ctx.fill(cap.p);
      } else hairFill(ctx, L, cap.p, -hh * 1.2, hh * 0.3);
      ctx.save(); ctx.clip(cap.p);
      if (opts.texture === 'kinky') {
        curlTexture(ctx, L, 0, -hh * 0.55, hw * 1.05, hh * 0.6, 70, 0.45);
      } else if (opts.texture === 'buzz') {
        ctx.fillStyle = fabric('stubble', 'rgba(0,0,0,0)', L.hairLo, '', 3); ctx.fill(cap.p);
      } else {
        const ox = (opts.originX ?? -0.3) * hw + F.sy * hw * 0.2, oy = (opts.originY ?? -1.0) * hh;
        strokeStrands(ctx, L, radialStrands(F, L, ox, oy, cap, opts.strands ?? 34, 1, opts.curl ?? 0.25), opts.sw ?? 0.2);
      }
      if (!opts.noSheen) sheen(ctx, L, F, cap.cx - hw * 0.1, cap.cy + hh * 0.05, cap.rx * 0.82, cap.ry * 0.82, -2.6, -1.3, opts.sheenK ?? 1);
      ctx.restore();
      outline(ctx, L, cap.p);
      if (opts.locks) locks(ctx, L, F, p, typeof opts.locks === 'function' ? opts.locks(L) : opts.locks);
      if (opts.post) opts.post(ctx, L, F, p, cap);
    },
  };
}

S.short = capStyle({
  v: 0.12, part: -0.35, originX: -0.35, strands: 40, curl: 0.3,
  hairline() { return [[0.97, 0.18], [0.9, -0.12], [0.84, -0.42], [0.62, -0.55], [0.3, -0.6], [0, -0.64], [-0.3, -0.62], [-0.62, -0.56], [-0.85, -0.42], [-0.9, -0.12], [-0.97, 0.18]]; },
  locks: [[0.2, -0.72, 0.22, 0.5, 0.2, 0.15], [0.45, -0.68, 0.18, 0.75, 0.16, 0.1], [-0.05, -0.74, 0.2, 0.35, 0.18, 0.12], [0.62, -0.6, 0.12, 0.9, 0.12, 0.05]],
});
S.buzz = capStyle({ v: 0.03, top: -0.6, texture: 'buzz', sheenK: 0.4, sideY: 0.05 });
S.fade = capStyle({
  v: 0.14, top: -0.6, sideY: 0.12, texture: 'kinky', fade: true, sheenK: 0.35,
  hairline(F) { const pts = [[0.95, 0.12], [0.92, -0.2], [0.85, -0.48], [0.55, -0.6], [0, -0.62], [-0.55, -0.6], [-0.85, -0.48], [-0.92, -0.2], [-0.95, 0.12]]; return pts; },
  post(ctx, L, F) { // crisp line-up
    ctx.strokeStyle = rgba(L.hairLo, 0.8); ctx.lineWidth = 0.25; ctx.beginPath();
    const a = F.P(-0.85, -0.48), b = F.P(0, -0.62), c = F.P(0.85, -0.48);
    ctx.moveTo(a[0], a[1]); ctx.quadraticCurveTo(b[0], b[1] - 0.5, c[0], c[1]); ctx.stroke();
  },
});
S.slick = capStyle({
  v: 0.1, top: -0.66, peak: 1, originX: 0, originY: -0.7, strands: 40, curl: 0.05, sheenK: 1.6,
  pre(ctx, L, F, p, cap) { cap.slick = true; },
});
S.sidepart = capStyle({
  v: 0.16, top: -0.5, part: -0.45, originX: -0.45, originY: -1.05, strands: 38, curl: 0.35,
  locks: [[0.1, -0.72, 0.35, 1.25, 0.22, 0.25], [0.35, -0.66, 0.25, 1.1, 0.16, 0.2]],
  hairline(F, L) {
    const pts = [[0.95, 0.12], [0.92, -0.2], [0.82, -0.42], [0.6, -0.36], [0.3, -0.46], [0, -0.55], [-0.3, -0.62], [-0.6, -0.6], [-0.86, -0.42], [-0.92, -0.15], [-0.95, 0.12]];
    return pts;
  },
});
S.messy = capStyle({
  v: 0.2, strands: 40, curl: 0.5, originX: 0, originY: -1.05,
  locks: [[-0.4, -0.62, 0.3, 0.3, 0.16, 0.2], [-0.1, -0.66, 0.34, -0.2, 0.16, -0.15], [0.25, -0.64, 0.3, 0.35, 0.15, 0.2], [0.55, -0.55, 0.22, 0.5, 0.12, 0.1]],
  hairline(F, L) {
    const R = L.strandRand; const pts = [[0.97, 0.2], [0.93, -0.1], [0.85, -0.35]];
    for (let i = 0; i <= 8; i++) { const x = 0.7 - i * 0.175; pts.push([x, -0.42 + (i % 2 ? 0.12 : -0.02) + R[i] * 0.06]); }
    pts.push([-0.85, -0.35], [-0.93, -0.1], [-0.97, 0.2]); return pts;
  },
  pre(ctx, L, F, p, cap) { // spiky top tufts
    const { hw, hh } = F; const R = L.strandRand;
    const pts = [];
    for (let i = 0; i <= 12; i++) { const a = Math.PI + i / 12 * Math.PI; const r = i % 2 ? 1.0 : 1.18 + R[i] * 0.1; pts.push([cap.cx + Math.cos(a) * cap.rx * r, cap.cy + Math.sin(a) * cap.ry * r]); }
    pts.push([hw * 0.9, 0], [-hw * 0.9, 0]);
    const path = spline(pts, true, 0.3);
    hairFill(ctx, L, path, -hh * 1.4, 0); outline(ctx, L, path);
  },
});
S.pompadour = capStyle({
  v: 0.12, top: -0.6, originX: 0.1, originY: -0.6, strands: 34, curl: 0.1, sheenK: 1.3,
  post(ctx, L, F, p) {
    const { hw, hh } = F; const sx = F.sy * hw * 0.2;
    const path = new Path2D();
    path.moveTo(-hw * 0.85 + sx, -hh * 0.55);
    path.bezierCurveTo(-hw * 0.95 + sx, -hh * 1.45, -hw * 0.1 + sx, -hh * 1.75, hw * 0.55 + sx, -hh * 1.5);
    path.bezierCurveTo(hw * 1.05 + sx, -hh * 1.35, hw * 0.95 + sx, -hh * 0.85, hw * 0.6 + sx, -hh * 0.72);
    path.bezierCurveTo(hw * 0.3 + sx, -hh * 0.95, -hw * 0.3 + sx, -hh * 0.75, -hw * 0.85 + sx, -hh * 0.55);
    path.closePath();
    hairFill(ctx, L, path, -hh * 1.7, -hh * 0.5);
    ctx.save(); ctx.clip(path);
    const list = [];
    for (let i = 0; i < 16; i++) { const u = i / 15; list.push([lerp(-hw * 0.8, hw * 0.5, u) + sx, -hh * 0.62, lerp(-hw * 0.6, hw * 0.3, u) + sx, -hh * 1.7, lerp(hw * 0.2, hw * 0.95, u) + sx, -hh * (1.45 - u * 0.4)]); }
    strokeStrands(ctx, L, list, 0.22);
    sheen(ctx, L, F, sx, -hh * 0.85, hw * 0.7, hh * 0.65, -2.7, -1.1, 1.4);
    ctx.restore(); outline(ctx, L, path);
  },
});
S.pixie = capStyle({
  v: 0.14, sideY: 0.25, originX: -0.4, originY: -1.0, strands: 36, curl: 0.3,
  locks: [[-0.3, -0.62, 0.38, 0.9, 0.2, 0.2], [0.0, -0.55, 0.3, 0.8, 0.16, 0.15], [0.85, -0.1, 0.4, -0.05, 0.08, 0.1], [-0.85, -0.1, 0.4, 0.05, 0.08, -0.1]],
  hairline(F) { return [[0.95, 0.25], [0.88, -0.1], [0.78, -0.3], [0.6, -0.32], [0.35, -0.25], [0.05, -0.32], [-0.3, -0.45], [-0.6, -0.55], [-0.82, -0.42], [-0.92, 0.0], [-0.9, 0.3], [-0.97, 0.25]]; },
});
S.bob = capStyle({
  v: 0.2, sideY: 0.15, originX: 0, originY: -1.05, strands: 40, curl: 0.1,
  hairline(F) { // blunt fringe
    return [[0.98, 0.15], [0.9, -0.1], [0.78, -0.22], [0.4, -0.26], [0, -0.27], [-0.4, -0.26], [-0.78, -0.22], [-0.9, -0.1], [-0.98, 0.15]];
  },
  back(ctx, L, F, p) {
    const { hw, hh } = F; const sw = (p.hairSway || 0) * hw * 0.4;
    const path = spline([[-hw * 1.2, -hh * 0.5], [-hw * 1.3, hh * 0.4], [-hw * 1.15 + sw, hh * 0.92], [-hw * 0.6, hh * 0.98], [hw * 0.6, hh * 0.98], [hw * 1.15 + sw, hh * 0.92], [hw * 1.3, hh * 0.4], [hw * 1.2, -hh * 0.5], [0, -hh * 1.2]], true, 0.5);
    hairFill(ctx, L, path, -hh, hh); ctx.fillStyle = rgba(L.hairLo, 0.35); ctx.fill(path); outline(ctx, L, path);
  },
  post(ctx, L, F, p) { // side panels to the jaw
    const { hw, hh } = F; const sw = (p.hairSway || 0) * hw * 0.4;
    for (const s of [-1, 1]) {
      const path = spline([[s * hw * 0.98, -hh * 0.3], [s * hw * 1.25, hh * 0.1], [s * hw * 1.22 + sw, hh * 0.8], [s * hw * 0.85 + sw, hh * 0.95], [s * hw * 0.82, hh * 0.55], [s * hw * 0.85, -hh * 0.1]], true, 0.45);
      hairShadow(ctx, L, path, F, 0.8);
      hairFill(ctx, L, path, -hh * 0.4, hh);
      ctx.save(); ctx.clip(path);
      const list = []; for (let i = 0; i < 9; i++) { const u = i / 8; list.push([s * hw * lerp(0.85, 1.2, u), -hh * 0.3, s * hw * lerp(0.9, 1.3, u), hh * 0.3, s * hw * lerp(0.85, 1.15, u) + sw, hh * 0.92]); }
      strokeStrands(ctx, L, list, 0.2);
      ctx.restore(); outline(ctx, L, path);
    }
  },
});
function longStyle(len, wave, width, part = 0, v = 0.14) {
  return {
    back(ctx, L, F, p) { longBack(ctx, L, F, p, len, width, wave); },
    front(ctx, L, F, p) {
      const { hw, hh } = F;
      const hl = [[0.95, 0.1], [0.85, -0.38], [0.5, -0.56], [part + 0.05, -0.68], [part - 0.05, -0.68], [-0.5, -0.56], [-0.85, -0.38], [-0.95, 0.1]];
      const cap = capPath(F, v, 0.1, hl, 0.12);
      hairShadow(ctx, L, cap.p, F);
      hairFill(ctx, L, cap.p, -hh * 1.2, hh * 0.2);
      ctx.save(); ctx.clip(cap.p);
      strokeStrands(ctx, L, radialStrands(F, L, part * hw + F.sy * hw * 0.2, -hh * 0.75, cap, 34, 1, wave * 0.6 + 0.1), 0.2);
      sheen(ctx, L, F, cap.cx - hw * 0.05, cap.cy + hh * 0.05, cap.rx * 0.82, cap.ry * 0.82, -2.6, -1.3);
      ctx.restore(); outline(ctx, L, cap.p);
      curtains(ctx, L, F, p, len * 0.92, wave, part, width * 0.85);
    },
  };
}
S.long = longStyle(2.4, 0, 1.45, 0);
S.longside = longStyle(2.2, 0.2, 1.45, -0.35);
S.wavy = longStyle(2.5, 1, 1.6, -0.3, 0.2);
S.shoulder = longStyle(1.2, 0.35, 1.35, -0.3, 0.15);

S.curly = {
  back(ctx, L, F, p) {
    const { hw, hh } = F; const sw = (p.hairSway || 0) * hw * 0.5;
    const path = bumpyCircle(sw * 0.3, hh * 0.1, hw * 1.65, 16, 0.09, 1, hh * 1.45);
    hairFill(ctx, L, path, -hh * 1.4, hh * 1.5);
    ctx.save(); ctx.clip(path); ctx.fillStyle = rgba(L.hairLo, 0.35); ctx.fill(path);
    curlTexture(ctx, L, 0, hh * 0.1, hw * 1.6, hh * 1.4, 70, 0.7);
    ctx.restore(); outline(ctx, L, path);
  },
  front(ctx, L, F, p) {
    const { hw, hh } = F;
    const hl = [[1.0, 0.25], [0.9, -0.2], [0.6, -0.42], [0.3, -0.35], [0, -0.48], [-0.35, -0.38], [-0.65, -0.45], [-0.9, -0.2], [-1.0, 0.25]];
    const cap = capPath(F, 0.3, 0.25, hl, 0.12);
    hairShadow(ctx, L, cap.p, F);
    hairFill(ctx, L, cap.p, -hh * 1.3, hh * 0.3);
    ctx.save(); ctx.clip(cap.p);
    curlTexture(ctx, L, 0, -hh * 0.55, hw * 1.25, hh * 0.75, 55, 0.65);
    sheen(ctx, L, F, -hw * 0.1, -hh * 0.05, hw, hh * 1.0, -2.6, -1.4, 0.6);
    ctx.restore(); outline(ctx, L, cap.p);
    // loose curls on the fringe
    ctx.lineCap = 'round';
    for (let i = 0; i < 5; i++) {
      const [x, y] = F.P(-0.6 + i * 0.3, -0.42 + (i % 2) * 0.06);
      ctx.strokeStyle = L.hair; ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.arc(x, y + 0.6, 0.8, -1, 2.6); ctx.stroke();
      ctx.strokeStyle = rgba(L.hairLo, 0.7); ctx.lineWidth = 0.2; ctx.stroke();
    }
  },
};
S.afro = {
  back(ctx, L, F, p) {
    const { hw, hh } = F; const sw = (p.hairSway || 0) * hw * 0.25;
    const r = hw * 1.75 * (L.hairVol || 1);
    const path = bumpyCircle(sw, -hh * 0.35, r, 22, 0.035, 2, r * 0.98);
    hairFill(ctx, L, path, -hh * 2, hh * 0.9);
    ctx.save(); ctx.clip(path);
    const g = ctx.createRadialGradient(0, -hh * 0.1, r * 0.3, 0, -hh * 0.35, r);
    g.addColorStop(0, rgba(L.hairLo, 0.6)); g.addColorStop(0.7, rgba(L.hairLo, 0)); g.addColorStop(1, rgba(L.hairLo, 0.35));
    ctx.fillStyle = g; ctx.fillRect(-r * 1.2, -hh * 2.5, r * 2.4, r * 2.4);
    curlTexture(ctx, L, sw, -hh * 0.35, r * 0.95, r * 0.95, 150, 0.55);
    sheen(ctx, L, F, -hw * 0.15, -hh * 0.4, r * 0.8, r * 0.8, -2.5, -1.5, 0.5);
    ctx.restore(); outline(ctx, L, path, 0.25);
  },
  front(ctx, L, F, p) {
    const { hw, hh } = F;
    const hl = [[1.0, 0.05], [0.92, -0.3], [0.6, -0.55], [0, -0.62], [-0.6, -0.55], [-0.92, -0.3], [-1.0, 0.05]];
    const cap = capPath(F, 0.3, 0.05, hl, 0.1);
    hairShadow(ctx, L, cap.p, F);
    hairFill(ctx, L, cap.p, -hh * 1.4, 0);
    ctx.save(); ctx.clip(cap.p); curlTexture(ctx, L, 0, -hh * 0.7, hw * 1.3, hh * 0.7, 50, 0.5); ctx.restore();
  },
};
S.puffs = capStyle({
  v: 0.08, top: -0.6, originX: 0, originY: -0.95, strands: 30, curl: 0,
  pre(ctx, L, F, p) {
    const { hw, hh } = F; const sw = (p.hairSway || 0) * hw * 0.3;
    for (const s of [-1, 1]) {
      const cx = s * hw * 0.85 + sw, cy = -hh * 0.95, r = hw * 0.62;
      const path = bumpyCircle(cx, cy, r, 12, 0.06, s);
      hairFill(ctx, L, path, cy - r, cy + r);
      ctx.save(); ctx.clip(path); curlTexture(ctx, L, cx, cy, r, r, 40, 0.45); sheen(ctx, L, F, cx - r * 0.1, cy, r * 0.7, r * 0.7, -2.6, -1.4, 0.6); ctx.restore();
      outline(ctx, L, path, 0.25);
      ctx.fillStyle = L.hairTie || '#ffcc33'; ctx.beginPath(); ctx.ellipse(cx - s * r * 0.45, cy + r * 0.55, r * 0.35, r * 0.15, s * -0.7, 0, TAU); ctx.fill();
    }
  },
});
S.bun = capStyle({
  v: 0.08, top: -0.6, originX: 0, originY: -1.2, strands: 40, curl: 0.02,
  locks: (L) => L.age > 60 ? [[-0.7, -0.45, 0.4, -0.1, 0.08, -0.2], [0.72, -0.42, 0.3, 0.15, 0.07, 0.15]] : [[-0.66, -0.48, 0.6, -0.05, 0.1, -0.25], [0.68, -0.46, 0.55, 0.1, 0.09, 0.2]],
  pre(ctx, L, F, p) {
    const { hw, hh } = F;
    const cx = F.sy * hw * 0.1, cy = -hh * (L.bunLow ? 0.75 : 1.12), r = hw * 0.5;
    if (L.bunLow) return;
    const path = new Path2D(); path.ellipse(cx, cy, r, r * 0.88, 0, 0, TAU);
    hairFill(ctx, L, path, cy - r, cy + r);
    ctx.save(); ctx.clip(path);
    ctx.strokeStyle = rgba(L.hairLo, 0.6); ctx.lineWidth = 0.22; ctx.beginPath();
    for (let k = 0; k < 4; k++) { ctx.ellipse(cx, cy, r * (0.25 + k * 0.22), r * (0.2 + k * 0.2), 0.3 * k, 0.3, 4.5); }
    ctx.stroke(); sheen(ctx, L, F, cx - r * 0.1, cy, r * 0.7, r * 0.6, -2.6, -1.3, 0.8);
    ctx.restore(); outline(ctx, L, path);
    if (L.chopsticks) {
      ctx.lineCap = 'round';
      for (const [a, c] of [[-0.5, '#a0302a'], [0.45, '#2a1a10']]) {
        ctx.strokeStyle = c; ctx.lineWidth = 0.55; ctx.beginPath();
        ctx.moveTo(cx - Math.cos(a) * r * 1.9, cy + Math.sin(a) * r * 1.4); ctx.lineTo(cx + Math.cos(a) * r * 1.7, cy - Math.sin(a) * r * 1.2 - 1); ctx.stroke();
        ctx.fillStyle = '#e8c44a'; ctx.beginPath(); ctx.arc(cx - Math.cos(a) * r * 1.9, cy + Math.sin(a) * r * 1.4, 0.45, 0, TAU); ctx.fill();
      }
    }
  },
});
S.ponytail = capStyle({
  v: 0.09, top: -0.6, originX: 0.2, originY: -0.9, strands: 40, curl: 0.05,
  locks: [[-0.64, -0.5, 0.75, -0.06, 0.09, -0.25], [0.62, -0.52, 0.55, 0.1, 0.08, 0.2]],
  back(ctx, L, F, p) {
    const { hw, hh } = F;
    const sw = (p.hairSway || 0) * hw * 1.4 - (p.headTilt || 0) * hh * 1.5;
    const path = new Path2D();
    const bx = hw * 0.6, by = -hh * 0.75;
    path.moveTo(bx - hw * 0.25, by);
    path.bezierCurveTo(hw * 1.7 + sw * 0.3, by - hh * 0.2, hw * 1.6 + sw * 0.6, hh * 0.8, hw * 1.15 + sw, hh * 2.0);
    path.bezierCurveTo(hw * 1.0 + sw, hh * 1.4, hw * 0.9 + sw * 0.3, hh * 0.2, bx - hw * 0.05, by + hh * 0.3);
    path.closePath();
    hairFill(ctx, L, path, by, hh * 2);
    ctx.save(); ctx.clip(path);
    const list = []; for (let i = 0; i < 10; i++) { const u = i / 9; list.push([bx, by, hw * (1.3 + u * 0.3) + sw * 0.4, hh * 0.3, hw * (1.0 + u * 0.3) + sw, hh * (1.6 + u * 0.3)]); }
    strokeStrands(ctx, L, list, 0.2); ctx.restore(); outline(ctx, L, path);
  },
  post(ctx, L, F) {
    const { hw, hh } = F;
    ctx.fillStyle = L.hairTie || '#e2475f';
    ctx.beginPath(); ctx.ellipse(hw * 0.92, -hh * 0.72, hw * 0.12, hh * 0.1, 0.6, 0, TAU); ctx.fill();
  },
});
S.braids = {
  back(ctx, L, F, p) { longBack(ctx, L, F, p, 0.2, 1.1, 0); },
  front(ctx, L, F, p) {
    const { hw, hh } = F;
    const hl = [[0.95, 0.2], [0.85, -0.38], [0.5, -0.56], [0.03, -0.68], [-0.03, -0.68], [-0.5, -0.56], [-0.85, -0.38], [-0.95, 0.2]];
    const cap = capPath(F, 0.1, 0.2, hl, 0.12);
    hairShadow(ctx, L, cap.p, F);
    hairFill(ctx, L, cap.p, -hh * 1.2, hh * 0.2);
    ctx.save(); ctx.clip(cap.p);
    strokeStrands(ctx, L, radialStrands(F, L, F.sy * hw * 0.2, -hh * 0.8, cap, 36, 1, -0.2), 0.2);
    sheen(ctx, L, F, cap.cx, cap.cy + hh * 0.05, cap.rx * 0.82, cap.ry * 0.82, -2.6, -1.3);
    ctx.restore(); outline(ctx, L, cap.p);
    const sw = (p.hairSway || 0) * hw * 1.0 - (p.headTilt || 0) * hh * 1.5;
    for (const s of [-1, 1]) braidChain(ctx, L, s * hw * 1.0, hh * 0.25, s * hw * 1.2, hh * 2.6, hw * 0.27, 14, sw);
  },
};
S.locs = {
  back(ctx, L, F, p) {
    const { hw, hh } = F; const sw = (p.hairSway || 0) * hw;
    ctx.lineCap = 'round';
    for (let i = 0; i < 22; i++) {
      const u = i / 21; const x0 = lerp(-hw * 1.1, hw * 1.1, u), len = hh * (1.9 + Math.sin(i * 2.3) * 0.25);
      const g = ctx.createLinearGradient(x0 - 1, 0, x0 + 1, 0); g.addColorStop(0, L.hairHi); g.addColorStop(1, L.hairLo);
      ctx.strokeStyle = L.hairLo; ctx.lineWidth = hw * 0.2;
      ctx.beginPath(); ctx.moveTo(x0 * 0.8, -hh * 0.6); ctx.quadraticCurveTo(x0 * 1.3, hh * 0.3, x0 * 1.35 + sw, len); ctx.stroke();
      ctx.strokeStyle = g; ctx.lineWidth = hw * 0.15; ctx.stroke();
    }
  },
  front(ctx, L, F, p) {
    S.fade.front(ctx, L, F, p);
    const { hw, hh } = F; const sw = (p.hairSway || 0) * hw;
    ctx.lineCap = 'round';
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
      const x0 = s * hw * (0.55 + i * 0.18);
      ctx.strokeStyle = L.hairLo; ctx.lineWidth = hw * 0.2;
      ctx.beginPath(); ctx.moveTo(x0, -hh * 0.75); ctx.quadraticCurveTo(s * hw * 1.2, hh * 0.1, s * hw * (1.15 + i * 0.1) + sw, hh * (1.5 + i * 0.2)); ctx.stroke();
      ctx.strokeStyle = L.hair; ctx.lineWidth = hw * 0.14; ctx.stroke();
      ctx.strokeStyle = rgba(L.hairHi, 0.5); ctx.lineWidth = 0.15; ctx.setLineDash([0.5, 0.7]); ctx.stroke(); ctx.setLineDash([]);
    }
  },
};
S.mohawk = {
  front(ctx, L, F, p) {
    const { hw, hh } = F;
    // shaved sides
    const cap = capPath(F, 0.03, 0.05, hairline(F, -0.6, 0.05), 0.1);
    ctx.fillStyle = rgba(L.hairShaved || L.hairLo, 0.45); ctx.fill(cap.p);
    ctx.fillStyle = fabric('stubble', 'rgba(0,0,0,0)', L.hairShaved || L.hairLo, '', 3); ctx.fill(cap.p);
    // crest
    const sw = (p.hairSway || 0) * hw * 0.6;
    const sx = F.sy * hw * 0.25;
    const path = new Path2D();
    path.moveTo(-hw * 0.28 + sx, -hh * 0.62);
    const spikes = 6;
    for (let i = 0; i < spikes; i++) {
      const u = i / (spikes - 1);
      const x = lerp(-hw * 0.3, hw * 0.3, u) + sx;
      const top = -hh * (1.55 + Math.sin(u * Math.PI) * 0.35);
      path.lineTo(x - hw * 0.06 + sw * 0.3, top + hh * 0.35);
      path.lineTo(x + sw, top);
    }
    path.lineTo(hw * 0.28 + sx, -hh * 0.62);
    path.quadraticCurveTo(sx, -hh * 0.75, -hw * 0.28 + sx, -hh * 0.62);
    path.closePath();
    hairFill(ctx, L, path, -hh * 1.9, -hh * 0.6);
    ctx.save(); ctx.clip(path);
    const list = []; for (let i = 0; i < 14; i++) { const u = i / 13; list.push([lerp(-hw * 0.25, hw * 0.25, u) + sx, -hh * 0.7, lerp(-hw * 0.3, hw * 0.3, u) + sx, -hh * 1.2, lerp(-hw * 0.32, hw * 0.32, u) + sx + sw, -hh * 1.8]); }
    strokeStrands(ctx, L, list, 0.22); ctx.restore(); outline(ctx, L, path);
  },
};
S.hijab = {
  back(ctx, L, F, p) {
    const { hw, hh } = F;
    const path = spline([[0, -hh * 1.22], [hw * 1.2, -hh * 0.75], [hw * 1.32, hh * 0.3], [hw * 1.4, hh * 1.3], [hw * 1.6, hh * 2.2], [0, hh * 2.6], [-hw * 1.6, hh * 2.2], [-hw * 1.4, hh * 1.3], [-hw * 1.32, hh * 0.3], [-hw * 1.2, -hh * 0.75]], true, 0.5);
    const g = ctx.createLinearGradient(-hw, -hh, hw, hh * 3);
    g.addColorStop(0, shade(L.wrapCol, 0.2)); g.addColorStop(0.5, L.wrapCol); g.addColorStop(1, shade(L.wrapCol, -0.4));
    ctx.fillStyle = g; ctx.fill(path);
    ctx.strokeStyle = rgba(shade(L.wrapCol, -0.5), 0.8); ctx.lineWidth = 0.3; ctx.stroke(path);
  },
  front(ctx, L, F, p) {
    const { hw, hh, sy } = F;
    const sx = sy * hw * 0.15;
    const outer = [[0, -hh * 1.2], [hw * 1.2, -hh * 0.72], [hw * 1.3, hh * 0.3], [hw * 1.42, hh * 1.25], [hw * 1.75, hh * 2.15], [hw * 1.3, hh * 2.75], [0, hh * 2.95], [-hw * 1.3, hh * 2.75], [-hw * 1.75, hh * 2.15], [-hw * 1.42, hh * 1.25], [-hw * 1.3, hh * 0.3], [-hw * 1.2, -hh * 0.72]];
    const path = spline(outer, true, 0.5);
    const face = [[sx, -hh * 0.66], [hw * 0.78 + sx, -hh * 0.45], [hw * 0.93 + sx, hh * 0.25], [hw * 0.62 + sx * 1.5, hh * 0.85], [sx * 2, hh * 1.06], [-hw * 0.62 + sx * 1.5, hh * 0.85], [-hw * 0.93 + sx, hh * 0.25], [-hw * 0.78 + sx, -hh * 0.45]];
    spline(face, true, 0.5, path);
    ctx.save();
    ctx.save(); ctx.translate(0, 0.6); ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fill(path, 'evenodd'); ctx.restore();
    const g = ctx.createRadialGradient(-hw * 0.4, -hh * 0.8, hw * 0.2, 0, 0, hw * 2.6);
    g.addColorStop(0, shade(L.wrapCol, 0.25)); g.addColorStop(0.5, L.wrapCol); g.addColorStop(1, shade(L.wrapCol, -0.35));
    ctx.fillStyle = g; ctx.fill(path, 'evenodd');
    ctx.clip(path, 'evenodd');
    if (L.wrapPattern) { ctx.fillStyle = L.wrapPattern; ctx.globalAlpha = 0.35; ctx.fill(path, 'evenodd'); ctx.globalAlpha = 1; }
    // folds
    ctx.strokeStyle = rgba(shade(L.wrapCol, -0.5), 0.45); ctx.lineWidth = 0.35; ctx.lineCap = 'round';
    ctx.beginPath();
    for (const s of [-1, 1]) {
      ctx.moveTo(s * hw * 1.0, -hh * 0.5); ctx.quadraticCurveTo(s * hw * 1.25, hh * 0.5, s * hw * 0.9, hh * 1.2);
      ctx.moveTo(s * hw * 0.7, hh * 1.1); ctx.quadraticCurveTo(s * hw * 0.3, hh * 1.6, s * hw * 1.4, hh * 1.9);
    }
    ctx.moveTo(-hw * 0.8, -hh * 0.9); ctx.quadraticCurveTo(0, -hh * 0.75, hw * 0.8, -hh * 0.9);
    ctx.stroke();
    ctx.strokeStyle = rgba(shade(L.wrapCol, 0.45), 0.4);
    ctx.beginPath(); ctx.moveTo(-hw * 0.9, -hh * 0.9); ctx.quadraticCurveTo(-hw * 0.2, -hh * 1.15, hw * 0.5, -hh * 1.1); ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = rgba(shade(L.wrapCol, -0.55), 0.7); ctx.lineWidth = 0.28; ctx.stroke(path);
    // brooch pin
    ctx.fillStyle = '#e9d27a'; ctx.beginPath(); ctx.arc(hw * 0.9, hh * 1.15, 0.6, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(hw * 0.75, hh * 1.05, 0.2, 0, TAU); ctx.fill();
  },
};
S.gele = {
  front(ctx, L, F, p) {
    const { hw, hh } = F; const sx = F.sy * hw * 0.15;
    // short hair at the sides
    const path = new Path2D();
    path.moveTo(-hw * 1.05 + sx, -hh * 0.35);
    path.bezierCurveTo(-hw * 1.6 + sx, -hh * 1.0, -hw * 1.3 + sx, -hh * 2.0, -hw * 0.2 + sx, -hh * 2.05);
    path.bezierCurveTo(hw * 0.6 + sx, -hh * 2.3, hw * 1.9 + sx, -hh * 1.6, hw * 1.55 + sx, -hh * 0.8);
    path.bezierCurveTo(hw * 1.4 + sx, -hh * 0.45, hw * 1.15 + sx, -hh * 0.3, hw * 1.0 + sx, -hh * 0.3);
    path.bezierCurveTo(hw * 0.5, -hh * 0.62, -hw * 0.5, -hh * 0.62, -hw * 1.05 + sx, -hh * 0.35);
    path.closePath();
    hairShadow(ctx, L, path, F, 1);
    const g = ctx.createLinearGradient(-hw, -hh * 2, hw, -hh * 0.3);
    g.addColorStop(0, shade(L.wrapCol, 0.3)); g.addColorStop(0.5, L.wrapCol); g.addColorStop(1, shade(L.wrapCol, -0.35));
    ctx.fillStyle = g; ctx.fill(path);
    ctx.save(); ctx.clip(path);
    if (L.wrapPattern) { ctx.fillStyle = L.wrapPattern; ctx.globalAlpha = 0.5; ctx.fill(path); ctx.globalAlpha = 1; }
    // pleats
    ctx.lineCap = 'round';
    for (let i = 0; i < 7; i++) {
      const y = -hh * (0.6 + i * 0.2);
      ctx.strokeStyle = rgba(shade(L.wrapCol, -0.6), 0.45); ctx.lineWidth = 0.4;
      ctx.beginPath(); ctx.moveTo(-hw * 1.4 + sx, y + hh * 0.1); ctx.bezierCurveTo(-hw * 0.4 + sx, y - hh * 0.4, hw * 0.6 + sx, y + hh * 0.3, hw * 1.6 + sx, y - hh * 0.25); ctx.stroke();
      ctx.strokeStyle = rgba(shade(L.wrapCol, 0.5), 0.4); ctx.lineWidth = 0.25;
      ctx.save(); ctx.translate(0, -0.5); ctx.stroke(); ctx.restore();
    }
    ctx.restore();
    ctx.strokeStyle = rgba(shade(L.wrapCol, -0.6), 0.8); ctx.lineWidth = 0.3; ctx.stroke(path);
  },
};
S.beehive = {
  back(ctx, L, F, p) {
    const { hw, hh } = F;
    const path = bumpyCircle(0, -hh * 0.2, hw * 1.45, 10, 0.06, 3, hh * 1.1);
    hairFill(ctx, L, path, -hh * 1.4, hh); outline(ctx, L, path);
  },
  front(ctx, L, F, p) {
    const { hw, hh } = F; const sx = F.sy * hw * 0.15;
    // the tower
    const lobes = [[0, -1.0, 1.05, 0.55], [-0.35, -1.55, 0.75, 0.5], [0.4, -1.6, 0.7, 0.48], [0, -2.1, 0.75, 0.5], [0.05, -2.6, 0.5, 0.4]];
    for (const [x, y, rx, ry] of lobes) {
      const path = new Path2D(); path.ellipse(x * hw + sx, y * hh, rx * hw, ry * hh, 0, 0, TAU);
      hairFill(ctx, L, path, (y - ry) * hh, (y + ry) * hh);
      ctx.save(); ctx.clip(path);
      ctx.strokeStyle = rgba(L.hairLo, 0.55); ctx.lineWidth = 0.25; ctx.beginPath();
      for (let k = 0; k < 4; k++) ctx.ellipse(x * hw + sx, y * hh + k * 0.3, rx * hw * (0.4 + k * 0.17), ry * hh * (0.35 + k * 0.17), 0, 3.6, 6.0);
      ctx.stroke();
      sheen(ctx, L, F, x * hw + sx, y * hh, rx * hw * 0.7, ry * hh * 0.7, -2.6, -1.4, 0.8);
      ctx.restore(); outline(ctx, L, path, 0.25);
    }
    // pearl strings
    ctx.fillStyle = '#fbf6ee';
    for (let k = 0; k < 14; k++) {
      const u = k / 13; const x = lerp(-hw * 0.8, hw * 0.8, u) + sx, y = -hh * 1.45 + Math.sin(u * Math.PI) * hh * 0.3;
      ctx.beginPath(); ctx.arc(x, y, 0.42, 0, TAU); ctx.fill();
    }
    // side roll curls
    for (const s of [-1, 1]) for (let k = 0; k < 2; k++) {
      const cx = s * hw * 1.12, cy = -hh * 0.35 + k * hh * 0.42;
      const path = new Path2D(); path.ellipse(cx, cy, hw * 0.3, hh * 0.2, 0, 0, TAU);
      hairFill(ctx, L, path, cy - hh * 0.2, cy + hh * 0.2);
      ctx.strokeStyle = rgba(L.hairLo, 0.7); ctx.lineWidth = 0.2; ctx.beginPath(); ctx.ellipse(cx, cy, hw * 0.15, hh * 0.1, 0, 0, 5); ctx.stroke();
      outline(ctx, L, path, 0.2);
    }
    // forehead sweep
    const hl = [[0.95, -0.1], [0.6, -0.6], [0, -0.68], [-0.6, -0.6], [-0.95, -0.1]];
    const cap = capPath(F, 0.12, -0.1, hl, 0.1);
    hairShadow(ctx, L, cap.p, F);
    hairFill(ctx, L, cap.p, -hh * 1.2, 0);
    ctx.save(); ctx.clip(cap.p); strokeStrands(ctx, L, radialStrands(F, L, 0, -hh * 0.62, cap, 30, 1, 0), 0.2); ctx.restore();
    outline(ctx, L, cap.p);
  },
};

export const HAIR_STYLES = Object.keys(S);

export function drawHairBack(ctx, L, F, p) {
  const st = S[L.hairStyle];
  if (st && st.back) st.back(ctx, L, F, p);
}
export function drawHairFront(ctx, L, F, p) {
  const st = S[L.hairStyle];
  if (st && st.front) st.front(ctx, L, F, p);
}
