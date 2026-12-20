// YaY – head & face rendering: skull/jaw silhouette with pseudo-3D feature projection, eyes, brows, nose, mouth,
// ears, wrinkles, freckles, make-up, beards and moustaches.
// SPDX-License-Identifier: GPL-3.0-or-later
import { TAU, clamp, lerp, rgba, shade, mix, deep } from './util.js';
import { fabric } from './patterns.js';

/** Catmull-Rom closed spline through points -> Path2D */
export function spline(points, closed = true, tension = 0.5, path = new Path2D(), move = true) {
  const n = points.length;
  const P = (i) => closed ? points[(i + n) % n] : points[clamp(i, 0, n - 1)];
  if (move) path.moveTo(points[0][0], points[0][1]); else path.lineTo(points[0][0], points[0][1]);
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    const k = tension / 3 * 2;
    path.bezierCurveTo(p1[0] + (p2[0] - p0[0]) * k / 2, p1[1] + (p2[1] - p0[1]) * k / 2,
      p2[0] - (p3[0] - p1[0]) * k / 2, p2[1] - (p3[1] - p1[1]) * k / 2, p2[0], p2[1]);
  }
  if (closed) path.closePath();
  return path;
}

/** Head projection context: maps normalized face coords (x,y in -1..1) to head-local px with yaw/pitch. */
export function makeHeadFrame(L, p) {
  const hw = L.hw, hh = L.hh;
  const yaw = clamp(p.headYaw, -1, 1) * 0.55;
  const pitch = clamp(p.headPitch, -1, 1) * 0.5;
  const sy = Math.sin(yaw), cy = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch);
  const F = {
    hw, hh, yaw, pitch, sy, cy, sp, cp,
    /** project normalized face point; zb = extra depth (nose tip etc.) */
    P(x, y, zb = 0) {
      const z = Math.sqrt(Math.max(0, 1 - x * x * 0.72 - y * y * 0.42)) + zb;
      const X = x * cy + z * sy * 0.85;
      const Y = y * cp + z * sp * 0.55 - 0.08 * (1 - cp);
      return [X * hw, Y * hh];
    },
    /** horizontal foreshortening of a surface element at normalized x */
    fx(x) {
      const z = Math.sqrt(Math.max(0.05, 1 - x * x * 0.72));
      return clamp((z * cy - x * sy * 0.85) / Math.max(z, 0.2), 0.15, 1.08);
    },
  };
  return F;
}

/** Head silhouette Path2D (skull + jaw) */
export function headPath(L, F) {
  const { hw, hh, sy, sp } = F;
  const j = L.jaw, c = L.chin, ck = L.cheek;
  const pts = [
    [0, -1, 0], [0.62, -0.86, 0], [0.98, -0.42, 0], [ck, 0.08, 0.1], [j + 0.06, 0.5, 0.3],
    [c + 0.12, 0.84, 0.55], [0, 1.0 + L.chinLen, 0.8], [-(c + 0.12), 0.84, 0.55], [-(j + 0.06), 0.5, 0.3],
    [-ck, 0.08, 0.1], [-0.98, -0.42, 0], [-0.62, -0.86, 0],
  ];
  const out = pts.map(([x, y, z]) => [x * hw + z * sy * hw * 0.8, y * hh + z * sp * hh * 0.35]);
  return spline(out, true, 0.55);
}

function earShape(ctx, L, F, side, p) {
  const { hw, hh, sy } = F;
  // near ear (side opposite to the turn) stays put, far ear tucks behind
  const vis = clamp(1 - side * sy * 2.2, 0, 1.25);
  if (vis <= 0.02) return null;
  const ex = side * hw * (0.93 - Math.max(0, -side * sy) * 0.55) + sy * hw * 0.25 * (side < 0 ? 1 : 1);
  const ey = hh * 0.1;
  const ew = hw * 0.2 * L.earSize, eh = hh * 0.26 * L.earSize;
  ctx.save();
  ctx.translate(ex, ey);
  ctx.scale(side * Math.min(1, vis), 1);
  const ear = new Path2D();
  ear.moveTo(-ew * 0.2, -eh * 0.85);
  ear.bezierCurveTo(ew * 1.0, -eh * 1.25, ew * 1.35, -eh * 0.1, ew * 0.75, eh * 0.45);
  ear.bezierCurveTo(ew * 0.5, eh * 0.85, ew * 0.45, eh * 1.15, -ew * 0.05, eh * 1.0);
  ear.lineTo(-ew * 0.3, eh * 0.2);
  ear.closePath();
  const g = ctx.createLinearGradient(0, -eh, ew, eh);
  g.addColorStop(0, L.skinHi); g.addColorStop(0.5, L.skin); g.addColorStop(1, L.skinLo);
  ctx.fillStyle = g; ctx.fill(ear);
  ctx.strokeStyle = L.skinLine; ctx.lineWidth = 0.3; ctx.stroke(ear);
  // inner helix / concha
  ctx.beginPath();
  ctx.moveTo(ew * 0.1, -eh * 0.6);
  ctx.bezierCurveTo(ew * 0.8, -eh * 0.85, ew * 0.95, -eh * 0.05, ew * 0.45, eh * 0.35);
  ctx.strokeStyle = rgba(L.skinShadow, 0.6); ctx.lineWidth = 0.35; ctx.stroke();
  ctx.beginPath(); ctx.ellipse(ew * 0.28, eh * 0.05, ew * 0.22, eh * 0.3, 0.2, 0, TAU);
  ctx.fillStyle = rgba(L.skinShadow, 0.35); ctx.fill();
  ctx.restore();
  return [ex + side * ew * 0.3 * Math.min(1, vis), ey + eh * 0.95, vis];
}

/** draw ears (returns earlobe anchor points for earrings) */
export function drawEars(ctx, L, F, p) {
  return { L: earShape(ctx, L, F, -1, p), R: earShape(ctx, L, F, 1, p) };
}

/** Base skin of the head with shading, blush and rim light. */
export function drawHeadSkin(ctx, L, F, p, hp) {
  const { hw, hh, sy } = F;
  const g = ctx.createRadialGradient(-hw * 0.3 + sy * hw * 0.4, -hh * 0.35, hw * 0.1, 0, 0, hw * 1.55);
  g.addColorStop(0, L.skinHi); g.addColorStop(0.45, L.skin); g.addColorStop(0.85, L.skinLo); g.addColorStop(1, L.skinShadow);
  ctx.fillStyle = g; ctx.fill(hp);
  ctx.save();
  ctx.clip(hp);
  // shadow side + jaw underside
  const sg = ctx.createLinearGradient(hw * 0.05 + sy * hw * 0.5, 0, hw * 1.05, 0);
  sg.addColorStop(0, rgba(L.skinShadow, 0)); sg.addColorStop(0.6, rgba(L.skinShadow, 0.22)); sg.addColorStop(1, rgba(L.skinShadow, 0.55));
  ctx.fillStyle = sg; ctx.fillRect(-hw * 1.2, -hh * 1.2, hw * 2.4, hh * 2.6);
  const jg = ctx.createLinearGradient(0, hh * 0.55, 0, hh * 1.05);
  jg.addColorStop(0, rgba(L.skinShadow, 0)); jg.addColorStop(1, rgba(L.skinShadow, 0.35));
  ctx.fillStyle = jg; ctx.fillRect(-hw * 1.2, hh * 0.5, hw * 2.4, hh * 0.7);
  // cheeks blush
  const bl = clamp(L.blush + p.blush * 0.6, 0, 1.2);
  if (bl > 0.02) {
    for (const s of [-1, 1]) {
      const [cx, cy] = F.P(s * 0.55, 0.38 - p.smile * 0.05);
      const rg = ctx.createRadialGradient(cx, cy, 0, cx, cy, hw * 0.38);
      rg.addColorStop(0, rgba(L.blushCol, 0.42 * bl)); rg.addColorStop(1, rgba(L.blushCol, 0));
      ctx.fillStyle = rg; ctx.fillRect(cx - hw * 0.4, cy - hw * 0.4, hw * 0.8, hw * 0.8);
    }
  }
  // eye sockets + temples, cheekbone & forehead highlights
  for (const s of [-1, 1]) {
    const [ex, ey] = F.P(s * 0.4, 0.02);
    const og = ctx.createRadialGradient(ex, ey, 0, ex, ey, hw * 0.5);
    og.addColorStop(0, rgba(L.skinShadow, 0.16)); og.addColorStop(1, rgba(L.skinShadow, 0));
    ctx.fillStyle = og; ctx.fillRect(ex - hw * 0.5, ey - hw * 0.5, hw, hw);
    const [cx, cy] = F.P(s * 0.5, 0.3);
    const cg = ctx.createRadialGradient(cx - hw * 0.05, cy - hh * 0.05, 0, cx, cy, hw * 0.3);
    cg.addColorStop(0, `rgba(255,248,235,${s < 0 ? 0.22 : 0.1})`); cg.addColorStop(1, 'rgba(255,248,235,0)');
    ctx.fillStyle = cg; ctx.fillRect(cx - hw * 0.35, cy - hw * 0.35, hw * 0.7, hw * 0.7);
  }
  {
    const [fx, fy] = F.P(-0.15, -0.55);
    const fg = ctx.createRadialGradient(fx, fy, 0, fx, fy, hw * 0.55);
    fg.addColorStop(0, 'rgba(255,250,240,0.22)'); fg.addColorStop(1, 'rgba(255,250,240,0)');
    ctx.fillStyle = fg; ctx.fillRect(fx - hw * 0.6, fy - hw * 0.6, hw * 1.2, hw * 1.2);
  }
  // stubble / beard shadow
  if (L.stubble > 0) {
    const sp = new Path2D();
    const pts = [[-0.98, 0.0], [-0.7, 0.3], [-0.55, 0.48], [-0.25, 0.42], [0, 0.4], [0.25, 0.42], [0.55, 0.48], [0.7, 0.3], [0.98, 0.0], [0.95, 0.6], [0.55, 0.95], [0, 1.1], [-0.55, 0.95], [-0.95, 0.6]];
    spline(pts.map(([x, y]) => F.P(x, y)), true, 0.4, sp);
    ctx.fillStyle = rgba(L.beardCol, 0.18 * L.stubble); ctx.fill(sp);
    ctx.fillStyle = fabric('stubble', 'rgba(0,0,0,0)', L.beardCol, '', 3); ctx.globalAlpha = 0.5 * L.stubble; ctx.fill(sp); ctx.globalAlpha = 1;
  }
  // rim light (back light from the right)
  ctx.translate(-hw * 0.045, hh * 0.015);
  ctx.strokeStyle = rgba(mix(L.rim, L.skinHi, 0.35), 0.3); ctx.lineWidth = hw * 0.07; ctx.stroke(hp);
  ctx.restore();
  ctx.strokeStyle = L.skinLine; ctx.lineWidth = 0.32; ctx.stroke(hp);
}

// ---------------------------------------------------------------------------- eyes
function eyePaths(w, h, sgn, upper, lower, tilt) {
  // inner corner at -sgn side, outer at +sgn
  const ix = -w * sgn, ox = w * sgn;
  const iy = h * 0.12, oy = -h * 0.1 - tilt * h;
  const up = new Path2D();
  up.moveTo(ix, iy);
  up.bezierCurveTo(-w * 0.45 * sgn, upper * 1.08, w * 0.42 * sgn, upper, ox, oy);
  const lo = new Path2D();
  lo.moveTo(ox, oy);
  lo.bezierCurveTo(w * 0.45 * sgn, lower, -w * 0.45 * sgn, lower * 1.05, ix, iy);
  const all = new Path2D();
  all.moveTo(ix, iy);
  all.bezierCurveTo(-w * 0.45 * sgn, upper * 1.08, w * 0.42 * sgn, upper, ox, oy);
  all.bezierCurveTo(w * 0.45 * sgn, lower, -w * 0.45 * sgn, lower * 1.05, ix, iy);
  all.closePath();
  return { up, lo, all, ix, iy, ox, oy };
}

function drawEye(ctx, L, F, p, sgn) {
  const fxp = F.fx(sgn * 0.42);
  const [ex, ey] = F.P(sgn * L.eyeX, L.eyeY);
  const w = L.ew * fxp, h = L.eh;
  const happy = clamp(p.happy, 0, 1);
  const sq = clamp(p.squint + p.smile * 0.18 + happy * 0.2, 0, 0.9);
  let open = clamp(p.eye, 0, 1.35) * (1 - happy);
  const sadDroop = p.sad * 0.35;
  ctx.save();
  ctx.translate(ex, ey);
  // socket shading + eyeshadow
  const sock = ctx.createRadialGradient(0, -h * 0.3, h * 0.3, 0, -h * 0.2, w * 1.5);
  sock.addColorStop(0, rgba(L.shadowCol || L.skinShadow, L.shadowCol ? 0.4 : 0.18));
  sock.addColorStop(1, rgba(L.shadowCol || L.skinShadow, 0));
  ctx.fillStyle = sock;
  ctx.beginPath(); ctx.ellipse(0, -h * 0.35, w * 1.45, h * 1.9, 0, 0, TAU); ctx.fill();

  const upperY = lerp(h * 0.75, -h * 1.3, clamp(open, 0, 1.35)) + sadDroop * h * 0.4;
  const lowerY = h * (0.95 - sq * 0.6);
  const tilt = L.eyeTilt - sadDroop * 0.6 + p.angry * 0.15;
  const E = eyePaths(w, h, sgn, upperY, lowerY, tilt);
  if (happy > 0.5) {
    // closed happy eye: ∩ arc
    ctx.beginPath();
    ctx.moveTo(-w * sgn, h * 0.25);
    ctx.quadraticCurveTo(0, -h * 1.25, w * sgn, h * 0.1);
    ctx.strokeStyle = L.lashCol; ctx.lineWidth = 0.62; ctx.lineCap = 'round'; ctx.stroke();
    if (L.lashes) { ctx.beginPath(); ctx.moveTo(w * sgn * 0.95, h * 0.05); ctx.lineTo(w * sgn * 1.35, -h * 0.35); ctx.lineWidth = 0.4; ctx.stroke(); }
    ctx.restore();
    return;
  }
  if (open > 0.1) {
    // sclera
    const sg = ctx.createLinearGradient(0, -h, 0, h);
    sg.addColorStop(0, '#d9d4d4'); sg.addColorStop(0.45, '#fbf8f5'); sg.addColorStop(1, '#ece4e0');
    ctx.fillStyle = sg; ctx.fill(E.all);
    ctx.save(); ctx.clip(E.all);
    // iris
    const ir = h * L.irisSize;
    const ix = p.gx * w * 0.42, iy = p.gy * h * 0.32 + h * 0.05;
    const ig = ctx.createRadialGradient(ix - ir * 0.2, iy + ir * 0.25, ir * 0.1, ix, iy, ir);
    ig.addColorStop(0, L.irisHi); ig.addColorStop(0.55, L.iris); ig.addColorStop(0.9, L.irisLo); ig.addColorStop(1, '#130b08');
    ctx.fillStyle = ig;
    ctx.beginPath(); ctx.ellipse(ix, iy, ir * fxp, ir, 0, 0, TAU); ctx.fill();
    // iris fibres
    ctx.strokeStyle = rgba(L.irisHi, 0.35); ctx.lineWidth = 0.08;
    ctx.beginPath();
    for (let k = 0; k < 12; k++) {
      const a = k / 12 * TAU;
      ctx.moveTo(ix + Math.cos(a) * ir * 0.45 * fxp, iy + Math.sin(a) * ir * 0.45);
      ctx.lineTo(ix + Math.cos(a) * ir * 0.88 * fxp, iy + Math.sin(a) * ir * 0.88);
    }
    ctx.stroke();
    // pupil
    const pr = ir * (0.36 + 0.04 * Math.sin(p.t * 0.7));
    ctx.fillStyle = '#07050a';
    ctx.beginPath(); ctx.ellipse(ix, iy, pr * fxp, pr, 0, 0, TAU); ctx.fill();
    // upper lid shadow on the eyeball
    const lg = ctx.createLinearGradient(0, upperY * 0.8, 0, upperY * 0.8 + h * 1.1);
    lg.addColorStop(0, 'rgba(40,20,20,0.45)'); lg.addColorStop(1, 'rgba(40,20,20,0)');
    ctx.fillStyle = lg; ctx.fillRect(-w * 1.2, -h * 2, w * 2.4, h * 4);
    // speculars
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath(); ctx.ellipse(ix - ir * 0.35 * fxp, iy - ir * 0.38, ir * 0.27, ir * 0.22, -0.5, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.beginPath(); ctx.arc(ix + ir * 0.35 * fxp, iy + ir * 0.35, ir * 0.11, 0, TAU); ctx.fill();
    ctx.restore();
    // upper lid line (lash line) – thicker towards outer corner
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = L.lashCol; ctx.lineWidth = L.lashes ? 0.62 : 0.42; ctx.stroke(E.up);
    if (L.liner) {
      ctx.beginPath(); ctx.moveTo(E.ox - w * 0.35 * sgn, E.oy - h * 0.12 + upperY * 0.12);
      ctx.quadraticCurveTo(E.ox + w * 0.15 * sgn, E.oy - h * 0.2, E.ox + w * 0.45 * sgn, E.oy - h * 0.75);
      ctx.lineWidth = 0.5; ctx.stroke();
    }
    if (L.lashes) {
      ctx.lineWidth = 0.22;
      ctx.beginPath();
      for (let k = 0; k < 4; k++) {
        const u = 0.45 + k * 0.17;
        const bx = lerp(E.ix, E.ox, u), by = lerp(upperY * 0.85, E.oy, u * u) ;
        ctx.moveTo(bx, by);
        ctx.quadraticCurveTo(bx + sgn * w * 0.12, by - h * 0.4, bx + sgn * w * (0.18 + k * 0.05), by - h * 0.55);
      }
      ctx.stroke();
    }
    // lower lid
    ctx.strokeStyle = rgba(L.skinShadow, 0.55); ctx.lineWidth = 0.2; ctx.stroke(E.lo);
    // waterline highlight
    ctx.save(); ctx.translate(0, -0.12); ctx.strokeStyle = 'rgba(255,230,225,0.35)'; ctx.lineWidth = 0.12; ctx.stroke(E.lo); ctx.restore();
  } else {
    // closed eye (blink / content)
    ctx.beginPath();
    ctx.moveTo(E.ix, E.iy);
    ctx.quadraticCurveTo(0, h * 0.55, E.ox, E.oy + h * 0.15);
    ctx.strokeStyle = L.lashCol; ctx.lineWidth = 0.5; ctx.lineCap = 'round'; ctx.stroke();
    if (L.lashes) {
      ctx.lineWidth = 0.2; ctx.beginPath();
      for (let k = 0; k < 3; k++) { const u = 0.55 + k * 0.17; const bx = lerp(E.ix, E.ox, u); const by = h * 0.45 * (1 - (u - 0.5) * 1.4); ctx.moveTo(bx, by); ctx.lineTo(bx + sgn * w * 0.15, by + h * 0.4); }
      ctx.stroke();
    }
  }
  // crease
  ctx.beginPath();
  ctx.moveTo(-w * 0.75 * sgn, -h * 0.55 + Math.min(0, upperY) * 0.35);
  ctx.quadraticCurveTo(0, -h * 1.75 + Math.min(0, upperY) * 0.15, w * 0.95 * sgn, -h * 0.75 - tilt * h);
  ctx.strokeStyle = rgba(L.skinShadow, 0.42); ctx.lineWidth = 0.22; ctx.stroke();
  // age: bags & crow's feet
  if (L.age > 45) {
    const a = clamp((L.age - 45) / 35, 0, 1);
    ctx.beginPath();
    ctx.moveTo(-w * 0.7 * sgn, h * 1.25); ctx.quadraticCurveTo(0, h * 1.95, w * 0.85 * sgn, h * 1.1);
    ctx.strokeStyle = rgba(L.skinShadow, 0.3 * a + 0.1); ctx.lineWidth = 0.2; ctx.stroke();
    ctx.beginPath();
    for (let k = -1; k <= 1; k++) {
      ctx.moveTo(w * 1.2 * sgn, k * h * 0.5);
      ctx.lineTo(w * (1.7 + Math.abs(k) * 0.05) * sgn, k * h * 0.9 - h * 0.1);
    }
    ctx.strokeStyle = rgba(L.skinShadow, 0.38 * a + p.smile * 0.15); ctx.lineWidth = 0.16; ctx.stroke();
  }
  ctx.restore();
}

export function drawEyes(ctx, L, F, p) {
  drawEye(ctx, L, F, p, -1);
  drawEye(ctx, L, F, p, 1);
}

// ---------------------------------------------------------------------------- brows
export function drawBrows(ctx, L, F, p) {
  for (const sgn of [-1, 1]) {
    const fxp = F.fx(sgn * 0.42);
    const asym = sgn > 0 ? p.browAsym : 0;
    const raise = (p.brow + asym * 0.5) * F.hh * 0.11;
    const [bx, by] = F.P(sgn * L.eyeX, L.browY);
    const bw = L.ew * 1.35 * fxp;
    const ang = p.angry * F.hh * 0.1, sad = p.sad * F.hh * 0.11;
    const inner = [bx - sgn * bw * 0.62, by - raise + ang - sad + 0.0];
    const outer = [bx + sgn * bw * 0.68, by - raise * 0.75 - ang * 0.3 + sad * 0.45 + L.browTilt];
    const mid = [bx + sgn * bw * 0.12, by - raise * 1.05 - L.browArch - sad * 0.25 - ang * 0.1];
    const th = L.browThick;
    const path = new Path2D();
    path.moveTo(inner[0], inner[1] + th * 0.55);
    path.quadraticCurveTo(inner[0] - sgn * th * 0.1, inner[1] - th * 0.5, inner[0] + sgn * th * 0.4, inner[1] - th * 0.55);
    path.quadraticCurveTo(mid[0], mid[1] - th * 0.6, outer[0], outer[1]);
    path.quadraticCurveTo(mid[0], mid[1] + th * 0.5, inner[0], inner[1] + th * 0.55);
    path.closePath();
    const g = ctx.createLinearGradient(inner[0], 0, outer[0], 0);
    g.addColorStop(0, rgba(L.browCol, 0.95)); g.addColorStop(1, rgba(L.browCol, 0.75));
    ctx.fillStyle = g; ctx.fill(path);
    if (L.bushy) {
      ctx.strokeStyle = rgba(L.browCol, 0.8); ctx.lineWidth = 0.15; ctx.beginPath();
      for (let k = 0; k < 9; k++) {
        const u = k / 8;
        const x = lerp(inner[0], outer[0], u), y = lerp(inner[1], outer[1], u) - Math.sin(u * Math.PI) * (L.browArch + raise * 0.2);
        ctx.moveTo(x, y + th * 0.6); ctx.lineTo(x + sgn * th * 0.9, y - th * 0.9 - (k % 2) * 0.3);
      }
      ctx.stroke();
    }
  }
}

// ---------------------------------------------------------------------------- nose
export function drawNose(ctx, L, F, p) {
  const s = L.noseSize;
  const [tx, ty] = F.P(0, L.noseY, 0.28 * s);
  const [bx, by] = F.P(0, L.browY + 0.12, 0.05);
  const w = F.hw * 0.17 * L.noseW * s;
  const side = F.sy > 0.05 ? -1 : 1; // shadow side
  // bridge shadow
  ctx.save();
  const sh = new Path2D();
  sh.moveTo(bx + side * w * 0.45, by);
  sh.quadraticCurveTo(tx + side * w * 0.9, (by + ty) / 2, tx + side * w * 0.85, ty - w * 0.25);
  sh.quadraticCurveTo(tx + side * w * 0.35, ty - w * 0.6, bx + side * w * 0.15, by + w * 0.2);
  sh.closePath();
  ctx.fillStyle = rgba(L.skinShadow, 0.22); ctx.fill(sh);
  // hook / long nose bridge line
  {
    ctx.beginPath();
    ctx.moveTo(bx + side * w * 0.2, by + w * 0.3);
    ctx.quadraticCurveTo(tx + side * w * (L.noseType === 'hooked' ? 0.9 : 0.5), (by + ty) / 2, tx + side * w * 0.55, ty - w * 0.35);
    ctx.strokeStyle = rgba(L.skinShadow, L.noseType === 'hooked' || L.noseType === 'long' || Math.abs(F.sy) > 0.15 ? 0.4 : 0.22); ctx.lineWidth = 0.22; ctx.stroke();
  }
  // tip shading
  const tg = ctx.createRadialGradient(tx - w * 0.25, ty - w * 0.35, 0, tx, ty, w * 1.1);
  tg.addColorStop(0, rgba(L.skinHi, 0.65)); tg.addColorStop(0.6, rgba(L.skin, 0)); tg.addColorStop(1, rgba(L.skinShadow, 0));
  ctx.fillStyle = tg; ctx.beginPath(); ctx.arc(tx, ty, w * 1.1, 0, TAU); ctx.fill();
  // under-nose shadow
  ctx.fillStyle = rgba(L.skinShadow, 0.25);
  ctx.beginPath(); ctx.ellipse(tx + side * w * 0.1, ty + w * 0.62, w * 0.9, w * 0.32, 0, 0, TAU); ctx.fill();
  // alar wings
  ctx.strokeStyle = rgba(L.skinShadow, 0.65); ctx.lineWidth = 0.27; ctx.lineCap = 'round';
  for (const sg of [-1, 1]) {
    const fx = F.fx(sg * 0.1);
    ctx.beginPath();
    ctx.moveTo(tx + sg * w * 0.55 * fx, ty - w * 0.45);
    ctx.bezierCurveTo(tx + sg * w * 1.2 * fx, ty - w * 0.25, tx + sg * w * 1.1 * fx, ty + w * 0.45, tx + sg * w * 0.5 * fx, ty + w * 0.42);
    ctx.stroke();
  }
  // nostrils
  ctx.fillStyle = rgba(deep(L.skinShadow, 0.3), 0.75);
  for (const sg of [-1, 1]) {
    ctx.beginPath(); ctx.ellipse(tx + sg * w * 0.42 * F.fx(sg * 0.1), ty + w * 0.38, w * 0.24, w * 0.13, sg * 0.35, 0, TAU); ctx.fill();
  }
  // specular on tip
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath(); ctx.ellipse(tx - w * 0.2, ty - w * 0.25, w * 0.2, w * 0.13, -0.4, 0, TAU); ctx.fill();
  if (L.noseRing) {
    ctx.strokeStyle = '#e8c766'; ctx.lineWidth = 0.22;
    ctx.beginPath(); ctx.arc(tx + w * 0.62, ty + w * 0.35, w * 0.28, -0.5, 3.6); ctx.stroke();
  }
  if (L.noseStud) { ctx.fillStyle = '#f5f2ff'; ctx.beginPath(); ctx.arc(tx - w * 0.75, ty + w * 0.05, 0.22, 0, TAU); ctx.fill(); }
  ctx.restore();
}

// ---------------------------------------------------------------------------- mouth
export function drawMouth(ctx, L, F, p) {
  const [mx, my] = F.P(L.smirkSide * p.smirk * 0.04, L.mouthY, 0.08);
  const fxp = F.fx(0);
  const smile = clamp(p.smile, -1, 1);
  const w = F.hw * 0.33 * L.mouthW * (1 + 0.13 * smile + (p.vw || 0) - p.open * 0.08) * fxp;
  const open = clamp(p.open, 0, 1);
  const oh = open * F.hh * 0.3;
  const cy = -smile * F.hh * 0.07;                            // corner lift
  const smk = p.smirk * F.hh * 0.06;
  const cL = [-w, cy + smk * L.smirkSide * 0.6], cR = [w, cy - smk * L.smirkSide * 0.6];
  const lipU = F.hh * 0.055 * L.lipFull, lipL = F.hh * 0.085 * L.lipFull;
  const curve = smile * F.hh * 0.06;
  ctx.save();
  ctx.translate(mx, my);
  const topEdgeY = -oh * 0.18;          // upper lip lifts a little when open
  const botEdgeY = oh;
  const topEdge = (path, rev) => {
    if (!rev) { path.moveTo(cL[0], cL[1]); path.bezierCurveTo(-w * 0.45, topEdgeY + curve * 0.6, w * 0.45, topEdgeY + curve * 0.6, cR[0], cR[1]); }
    else { path.lineTo(cR[0], cR[1]); path.bezierCurveTo(w * 0.45, topEdgeY + curve * 0.6, -w * 0.45, topEdgeY + curve * 0.6, cL[0], cL[1]); }
  };
  const botEdge = (path) => { path.bezierCurveTo(w * 0.55, botEdgeY + curve * 1.2, -w * 0.55, botEdgeY + curve * 1.2, cL[0], cL[1]); };
  // shadow below lower lip
  ctx.fillStyle = rgba(L.skinShadow, 0.22);
  ctx.beginPath(); ctx.ellipse(0, botEdgeY + lipL * 1.55 + curve * 0.8, w * 0.5, lipL * 0.5, 0, 0, TAU); ctx.fill();
  if (open > 0.04) {
    const hole = new Path2D();
    topEdge(hole);
    botEdge(hole);
    hole.closePath();
    const ig = ctx.createLinearGradient(0, topEdgeY, 0, botEdgeY);
    ig.addColorStop(0, '#2a0a0e'); ig.addColorStop(1, '#5a1a22');
    ctx.fillStyle = ig; ctx.fill(hole);
    ctx.save(); ctx.clip(hole);
    // tongue
    if (p.tongue > 0 || open > 0.35) {
      const ty = botEdgeY + curve - oh * 0.1;
      const tg = ctx.createRadialGradient(0, ty - oh * 0.3, 0, 0, ty, w * 0.8);
      tg.addColorStop(0, '#f08a96'); tg.addColorStop(1, '#b8435a');
      ctx.fillStyle = tg; ctx.beginPath(); ctx.ellipse(0, ty, w * 0.62, oh * (0.35 + p.tongue * 0.25), 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(120,20,40,0.4)'; ctx.lineWidth = 0.12;
      ctx.beginPath(); ctx.moveTo(0, ty - oh * 0.3); ctx.lineTo(0, ty); ctx.stroke();
    }
    // teeth
    if (p.teeth > 0.05) {
      const th = Math.min(oh * 0.42, F.hh * 0.085) * clamp(p.teeth, 0, 1) + 0.2;
      const tgr = ctx.createLinearGradient(0, topEdgeY - 1, 0, topEdgeY + th);
      tgr.addColorStop(0, '#d8d2ca'); tgr.addColorStop(0.5, L.teeth); tgr.addColorStop(1, '#e2dbd2');
      ctx.fillStyle = tgr;
      ctx.beginPath();
      ctx.moveTo(-w, cy - 2); ctx.lineTo(w, cy - 2); ctx.lineTo(w, topEdgeY + curve * 0.6 + th);
      ctx.bezierCurveTo(w * 0.4, topEdgeY + curve * 0.6 + th * 1.1, -w * 0.4, topEdgeY + curve * 0.6 + th * 1.1, -w, topEdgeY + curve * 0.6 + th);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(120,100,90,0.35)'; ctx.lineWidth = 0.1; ctx.beginPath();
      for (let k = -2; k <= 2; k++) { const x = k * w * 0.22; ctx.moveTo(x, topEdgeY + curve * 0.55 * (1 - Math.abs(k) * 0.2)); ctx.lineTo(x, topEdgeY + curve * 0.6 + th * 0.95); }
      ctx.stroke();
      if (open > 0.45) {
        ctx.fillStyle = '#e9e2d8';
        const by = botEdgeY + curve * 1.0;
        ctx.beginPath(); ctx.moveTo(-w * 0.6, by + 1); ctx.bezierCurveTo(-w * 0.3, by - th * 0.7, w * 0.3, by - th * 0.7, w * 0.6, by + 1); ctx.fill();
      }
    }
    // inner shadow at top
    const ish = ctx.createLinearGradient(0, topEdgeY, 0, topEdgeY + oh * 0.5);
    ish.addColorStop(0, 'rgba(0,0,0,0.25)'); ish.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = ish; ctx.fillRect(-w, topEdgeY - 1, w * 2, oh);
    ctx.restore();
  }
  // upper lip
  const up = new Path2D();
  up.moveTo(cL[0], cL[1]);
  up.bezierCurveTo(-w * 0.55, -lipU * 0.8 + curve * 0.2 + topEdgeY, -w * 0.22, -lipU * 1.25 + topEdgeY, 0, -lipU * 0.85 + topEdgeY);
  up.bezierCurveTo(w * 0.22, -lipU * 1.25 + topEdgeY, w * 0.55, -lipU * 0.8 + curve * 0.2 + topEdgeY, cR[0], cR[1]);
  up.bezierCurveTo(w * 0.45, topEdgeY + curve * 0.6, -w * 0.45, topEdgeY + curve * 0.6, cL[0], cL[1]);
  up.closePath();
  const ug = ctx.createLinearGradient(0, -lipU * 1.3 + topEdgeY, 0, topEdgeY);
  ug.addColorStop(0, L.lipLo); ug.addColorStop(1, deep(L.lip, 0.12));
  ctx.fillStyle = ug; ctx.fill(up);
  // lower lip
  const lo = new Path2D();
  lo.moveTo(cL[0], cL[1]);
  lo.bezierCurveTo(-w * 0.55, botEdgeY + curve * 1.2, w * 0.55, botEdgeY + curve * 1.2, cR[0], cR[1]);
  lo.bezierCurveTo(w * 0.6, botEdgeY + lipL * 1.25 + curve * 1.1, -w * 0.6, botEdgeY + lipL * 1.25 + curve * 1.1, cL[0], cL[1]);
  lo.closePath();
  const lg = ctx.createLinearGradient(0, botEdgeY, 0, botEdgeY + lipL * 1.3);
  lg.addColorStop(0, deep(L.lip, 0.1)); lg.addColorStop(0.5, L.lip); lg.addColorStop(1, L.lipLo);
  ctx.fillStyle = lg; ctx.fill(lo);
  // lip gloss
  ctx.fillStyle = `rgba(255,255,255,${L.gloss})`;
  ctx.beginPath(); ctx.ellipse(-w * 0.18, botEdgeY + lipL * 0.55 + curve * 0.9, w * 0.2, lipL * 0.18, -0.1, 0, TAU); ctx.fill();
  // mouth line / corners
  ctx.lineCap = 'round';
  if (open <= 0.04) {
    ctx.beginPath(); topEdge(ctx); ctx.strokeStyle = L.mouthLine; ctx.lineWidth = 0.34; ctx.stroke();
  }
  ctx.strokeStyle = rgba(L.skinShadow, 0.55); ctx.lineWidth = 0.22;
  for (const s of [-1, 1]) {
    const c = s < 0 ? cL : cR;
    ctx.beginPath();
    ctx.moveTo(c[0] + s * 0.15, c[1]);
    ctx.quadraticCurveTo(c[0] + s * 0.7, c[1] - 0.2 - Math.max(0, smile) * 0.5, c[0] + s * 0.55, c[1] - 0.6 - Math.max(0, smile) * 0.6 + Math.max(0, -smile) * 1.2);
    ctx.stroke();
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------- age, freckles, marks
export function drawSkinDetails(ctx, L, F, p) {
  ctx.save();
  ctx.lineCap = 'round';
  // nasolabial folds (smile lines) – stronger with age and smile
  const nl = clamp((L.age - 28) / 40, 0, 1) * 0.5 + Math.max(0, p.smile) * 0.35;
  if (nl > 0.05) {
    ctx.strokeStyle = rgba(L.skinShadow, 0.45 * nl); ctx.lineWidth = 0.3;
    for (const s of [-1, 1]) {
      const a = F.P(s * 0.28, L.noseY - 0.02), b = F.P(s * 0.42, L.mouthY - 0.02), c = F.P(s * 0.38, L.mouthY + 0.15);
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.quadraticCurveTo(b[0], b[1], c[0], c[1]); ctx.stroke();
    }
  }
  if (L.age > 40) {
    const a = clamp((L.age - 40) / 40, 0, 1);
    ctx.strokeStyle = rgba(L.skinShadow, 0.18 + 0.25 * a + p.brow * 0.12); ctx.lineWidth = 0.18;
    for (let k = 0; k < (a > 0.5 ? 3 : 2); k++) {
      const y = -0.55 - k * 0.1;
      const l = F.P(-0.42 + k * 0.04, y + 0.02), m = F.P(0, y - 0.03), r = F.P(0.42 - k * 0.04, y + 0.02);
      ctx.beginPath(); ctx.moveTo(l[0], l[1]); ctx.quadraticCurveTo(m[0], m[1] - 0.4, r[0], r[1]); ctx.stroke();
    }
    if (L.age > 62) { // marionette + jowl lines
      ctx.strokeStyle = rgba(L.skinShadow, 0.3 * a);
      for (const s of [-1, 1]) {
        const a1 = F.P(s * 0.36, L.mouthY + 0.1), b1 = F.P(s * 0.42, L.mouthY + 0.35);
        ctx.beginPath(); ctx.moveTo(a1[0], a1[1]); ctx.lineTo(b1[0], b1[1]); ctx.stroke();
      }
    }
  }
  // frown lines between brows when angry
  if (p.angry > 0.2 || (L.age > 55 && p.sad > 0.3)) {
    ctx.strokeStyle = rgba(L.skinShadow, 0.4 * Math.max(p.angry, p.sad * 0.6)); ctx.lineWidth = 0.2;
    for (const s of [-1, 1]) { const a1 = F.P(s * 0.08, L.browY - 0.05), b1 = F.P(s * 0.12, L.browY + 0.12); ctx.beginPath(); ctx.moveTo(a1[0], a1[1]); ctx.lineTo(b1[0], b1[1]); ctx.stroke(); }
  }
  // freckles
  if (L.freckles.length) {
    ctx.fillStyle = rgba(L.freckleCol, 0.45);
    ctx.beginPath();
    for (const [x, y, r] of L.freckles) { const [fx, fy] = F.P(x, y); ctx.moveTo(fx + r, fy); ctx.arc(fx, fy, r, 0, TAU); }
    ctx.fill();
  }
  if (L.mole) { const [x, y] = F.P(L.mole[0], L.mole[1]); ctx.fillStyle = rgba('#3a2018', 0.8); ctx.beginPath(); ctx.arc(x, y, 0.28, 0, TAU); ctx.fill(); }
  if (L.scar) {
    const a1 = F.P(L.scar[0], L.scar[1]), b1 = F.P(L.scar[2], L.scar[3]);
    ctx.strokeStyle = rgba(mix(L.skin, '#c0606a', 0.4), 0.8); ctx.lineWidth = 0.35;
    ctx.beginPath(); ctx.moveTo(a1[0], a1[1]); ctx.lineTo(b1[0], b1[1]); ctx.stroke();
    ctx.strokeStyle = rgba(L.skinHi, 0.6); ctx.lineWidth = 0.12; ctx.stroke();
    ctx.lineWidth = 0.15; ctx.strokeStyle = rgba(mix(L.skin, '#c0606a', 0.4), 0.7);
    ctx.beginPath();
    for (let k = 1; k < 4; k++) { const u = k / 4; const x = lerp(a1[0], b1[0], u), y = lerp(a1[1], b1[1], u); ctx.moveTo(x - 0.4, y - 0.3); ctx.lineTo(x + 0.4, y + 0.3); }
    ctx.stroke();
  }
  if (L.faceTattoo) { // small star/tear under the eye
    const [x, y] = F.P(0.5, 0.3);
    ctx.fillStyle = L.faceTattoo; ctx.beginPath();
    for (let k = 0; k < 10; k++) { const a = k / 10 * TAU - Math.PI / 2; const r = k % 2 ? 0.25 : 0.6; ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
    ctx.fill();
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------- facial hair
export function drawFacialHair(ctx, L, F, p) {
  if (!L.beard && !L.mustache) return;
  const col = L.beardCol, hi = shade(col, 0.35), lo = shade(col, -0.45);
  const mouthOpen = clamp(p.open, 0, 1) * 0.3;
  ctx.save();
  ctx.lineCap = 'round';
  if (L.beard) {
    const len = L.beardLen;
    let pts;
    const jaw = L.jaw;
    if (L.beard === 'full' || L.beard === 'viking' || L.beard === 'wizard') {
      pts = [[-0.97, -0.1], [-0.99, 0.3], [-(jaw + 0.1), 0.65], [-0.5, 0.98 + len * 0.5], [-0.15, 1.08 + len], [0, 1.12 + len], [0.15, 1.08 + len], [0.5, 0.98 + len * 0.5], [jaw + 0.1, 0.65], [0.99, 0.3], [0.97, -0.1],
        [0.82, 0.1], [0.66, 0.38], [0.42, L.mouthY - 0.02], [0.25, L.mouthY + 0.17 + mouthOpen], [0, L.mouthY + 0.21 + mouthOpen], [-0.25, L.mouthY + 0.17 + mouthOpen], [-0.42, L.mouthY - 0.02], [-0.66, 0.38], [-0.82, 0.1]];
    } else if (L.beard === 'goatee') {
      pts = [[-0.32, L.mouthY + 0.12], [-0.3, 0.95 + len * 0.5], [0, 1.08 + len], [0.3, 0.95 + len * 0.5], [0.32, L.mouthY + 0.12], [0.18, L.mouthY + 0.2 + mouthOpen], [-0.18, L.mouthY + 0.2 + mouthOpen]];
    } else if (L.beard === 'chinstrap') {
      pts = [[-0.98, -0.05], [-0.98, 0.35], [-(jaw + 0.05), 0.7], [-0.4, 0.98], [0, 1.06], [0.4, 0.98], [jaw + 0.05, 0.7], [0.98, 0.35], [0.98, -0.05], [0.88, 0.25], [0.6, 0.7], [0.3, 0.88], [0, 0.92], [-0.3, 0.88], [-0.6, 0.7], [-0.88, 0.25]];
    } else if (L.beard === 'mutton') {
      pts = [[-0.98, -0.1], [-0.99, 0.35], [-(jaw + 0.08), 0.7], [-0.55, 0.65], [-0.45, L.mouthY], [-0.62, 0.3], [-0.85, 0.05]];
      const m = pts.map(([x, y]) => [-x, y]);
      drawBeardShape(ctx, L, F, m, col, hi, lo, p);
    }
    if (pts) drawBeardShape(ctx, L, F, pts, col, hi, lo, p);
  }
  if (L.mustache) drawMustache(ctx, L, F, p, col, hi, lo);
  ctx.restore();
}

function drawBeardShape(ctx, L, F, pts, col, hi, lo, p) {
  const sway = (p.hairSway || 0) * 0.6;
  const pp = pts.map(([x, y]) => { const q = F.P(x, Math.min(y, 1.05)); if (y > 1.0) q[1] += (y - 1.0) * F.hh; if (y > 1.05) q[0] += sway * (y - 1.0) * F.hw; return q; });
  const path = spline(pp, true, 0.45);
  const g = ctx.createLinearGradient(-F.hw, 0, F.hw, F.hh * 1.6);
  g.addColorStop(0, hi); g.addColorStop(0.45, col); g.addColorStop(1, lo);
  ctx.fillStyle = g; ctx.fill(path);
  ctx.save(); ctx.clip(path);
  // strands
  const R = L.strandRand;
  ctx.lineWidth = 0.16;
  for (let pass = 0; pass < 2; pass++) {
    ctx.strokeStyle = rgba(pass ? hi : lo, pass ? 0.4 : 0.55);
    ctx.beginPath();
    for (let k = 0; k < 40; k++) {
      const x = (R[(k * 3 + pass) % R.length] - 0.5) * 2.1, y = 0.15 + R[(k * 7 + 1 + pass) % R.length] * (1.1 + L.beardLen);
      const [sx, sy] = F.P(clamp(x, -0.98, 0.98), Math.min(y, 1.05));
      const ex = sx + (x * 0.25 + sway) * 1.5, ey = sy + 1.8 + (y > 1 ? (y - 1) * F.hh : 0);
      ctx.moveTo(sx, sy + (y > 1 ? (y - 1) * F.hh : 0)); ctx.quadraticCurveTo(sx + x * 0.4, sy + 1, ex, ey);
    }
    ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = rgba(lo, 0.7); ctx.lineWidth = 0.25; ctx.stroke(path);
  if (L.beard === 'viking') { // braided tips with beads
    const [bx, by] = F.P(0, 1.0);
    const yy = by + L.beardLen * F.hh * 0.8;
    for (const s of [-1, 1]) {
      const x0 = bx + s * F.hw * 0.18 + sway * 2;
      for (let k = 0; k < 5; k++) {
        ctx.fillStyle = k % 2 ? col : shade(col, 0.15);
        ctx.beginPath(); ctx.ellipse(x0 + (k % 2 ? 0.2 : -0.2), yy + k * 0.95, 0.6, 0.45, (k % 2 ? 0.5 : -0.5), 0, TAU); ctx.fill();
        ctx.strokeStyle = lo; ctx.lineWidth = 0.1; ctx.stroke();
      }
      const bg = ctx.createLinearGradient(x0 - 0.6, 0, x0 + 0.6, 0); bg.addColorStop(0, '#fff0a0'); bg.addColorStop(0.5, '#d8a840'); bg.addColorStop(1, '#8a6010');
      ctx.fillStyle = bg; ctx.beginPath(); ctx.roundRect(x0 - 0.55, yy + 4.6, 1.1, 1.1, 0.3); ctx.fill();
    }
  }
}

function drawMustache(ctx, L, F, p, col, hi, lo) {
  const [mx, my] = F.P(0, L.mouthY - 0.12, 0.1);
  const w = F.hw * 0.4 * F.fx(0);
  const lift = -p.smile * 0.4;
  const path = new Path2D();
  const type = L.mustache;
  if (type === 'handlebar') {
    path.moveTo(0, -0.9);
    path.bezierCurveTo(w * 0.5, -1.5, w * 1.0, -0.6, w * 1.1, 0.2 + lift);
    path.bezierCurveTo(w * 1.3, 0.6, w * 1.55, 0.1, w * 1.5, -0.8);
    path.bezierCurveTo(w * 1.7, 0.5, w * 1.2, 1.4, w * 0.85, 0.75);
    path.bezierCurveTo(w * 0.5, 0.4, w * 0.2, 0.5, 0, 0.35);
    path.bezierCurveTo(-w * 0.2, 0.5, -w * 0.5, 0.4, -w * 0.85, 0.75);
    path.bezierCurveTo(-w * 1.2, 1.4, -w * 1.7, 0.5, -w * 1.5, -0.8);
    path.bezierCurveTo(-w * 1.55, 0.1, -w * 1.3, 0.6, -w * 1.1, 0.2 + lift);
    path.bezierCurveTo(-w * 1.0, -0.6, -w * 0.5, -1.5, 0, -0.9);
  } else if (type === 'pencil') {
    path.moveTo(-w * 0.85, 0.45 + lift); path.quadraticCurveTo(-w * 0.4, -0.5, 0, -0.35); path.quadraticCurveTo(w * 0.4, -0.5, w * 0.85, 0.45 + lift);
    path.quadraticCurveTo(w * 0.4, 0.05, 0, 0.15); path.quadraticCurveTo(-w * 0.4, 0.05, -w * 0.85, 0.45 + lift);
  } else if (type === 'walrus') {
    path.moveTo(0, -1.4);
    path.bezierCurveTo(w * 0.7, -1.9, w * 1.2, -0.6, w * 1.15, 1.6 + lift);
    path.bezierCurveTo(w * 0.8, 1.9, w * 0.5, 1.3, w * 0.3, 1.7);
    path.bezierCurveTo(w * 0.15, 1.2, -w * 0.15, 1.2, -w * 0.3, 1.7);
    path.bezierCurveTo(-w * 0.5, 1.3, -w * 0.8, 1.9, -w * 1.15, 1.6 + lift);
    path.bezierCurveTo(-w * 1.2, -0.6, -w * 0.7, -1.9, 0, -1.4);
  } else { // chevron
    path.moveTo(0, -1.0);
    path.bezierCurveTo(w * 0.6, -1.4, w * 1.0, -0.4, w * 1.0, 0.9 + lift);
    path.bezierCurveTo(w * 0.6, 0.55, w * 0.3, 0.6, 0, 0.5);
    path.bezierCurveTo(-w * 0.3, 0.6, -w * 0.6, 0.55, -w * 1.0, 0.9 + lift);
    path.bezierCurveTo(-w * 1.0, -0.4, -w * 0.6, -1.4, 0, -1.0);
  }
  ctx.save();
  ctx.translate(mx, my);
  ctx.fillStyle = rgba('#000000', 0.18); ctx.save(); ctx.translate(0.25, 0.45); ctx.fill(path); ctx.restore();
  const g = ctx.createLinearGradient(0, -1.5, 0, 1.5);
  g.addColorStop(0, hi); g.addColorStop(0.5, col); g.addColorStop(1, lo);
  ctx.fillStyle = g; ctx.fill(path);
  ctx.save(); ctx.clip(path);
  ctx.strokeStyle = rgba(lo, 0.6); ctx.lineWidth = 0.14; ctx.beginPath();
  for (let k = -7; k <= 7; k++) { const x = k / 7 * w * 1.3; ctx.moveTo(x * 0.6, -1.5); ctx.quadraticCurveTo(x * 0.9, 0, x * 1.05, 1.8); }
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = rgba(lo, 0.8); ctx.lineWidth = 0.2; ctx.stroke(path);
  ctx.restore();
}

/** Shine on bald heads */
export function drawScalpShine(ctx, L, F) {
  const g = ctx.createRadialGradient(-F.hw * 0.3, -F.hh * 0.78, 0, -F.hw * 0.3, -F.hh * 0.78, F.hw * 0.5);
  g.addColorStop(0, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(-F.hw * 0.3, -F.hh * 0.78, F.hw * 0.45, F.hh * 0.2, -0.4, 0, TAU); ctx.fill();
}
