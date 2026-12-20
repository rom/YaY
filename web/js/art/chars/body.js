// YaY – body rendering: skeleton solve, torso + garments, neck, arms, hands, legs, shoes.
// Coordinates: body-local units (1 unit = 1/100 of standing height), origin = pelvis, y down.
// SPDX-License-Identifier: GPL-3.0-or-later
import { TAU, clamp, lerp, rgba, shade, mix, deep, limbPath, crossGrad } from './util.js';
import { spline } from './face.js';

// ------------------------------------------------------------------ skeleton
export function solve(L, p) {
  const tw = clamp(p.twist, -1, 1) * 0.9;
  const ct = Math.cos(tw), st = Math.sin(tw);
  const bend = clamp(p.bend, 0, 1);
  const T = L.torsoH * (1 - 0.32 * bend);
  const wk = 0.78 + 0.22 * ct;
  const shrug = p.shrug;
  const sk = {
    tw, ct, st, T, wk, bend,
    neck: [st * 1.6, -T],
    shY: -T + 3.0 - shrug * 0.7,
  };
  sk.head = [sk.neck[0] + st * 1.2, -T - L.neckLen * (1 - 0.35 * bend) - L.hh * 0.86 + p.headPitch * 1.2 + bend * 3];
  sk.shoulders = {};
  for (const s of [-1, 1]) sk.shoulders[s] = [s * (L.sw * wk - 1.3) + st * 0.6, sk.shY + 2.8 + (s * st > 0 ? 0.6 : 0)];
  // arms
  sk.arms = {};
  for (const s of [-1, 1]) {
    const k = s < 0 ? 'L' : 'R';
    const a = p[k + 's'], f = p[k + 'f'], e = p[k + 'e'], ff = p[k + 'ff'];
    const proj = (dx, dy, dz) => [dx * ct + dz * st, dy, -dx * st + dz * ct];
    const u = proj(s * Math.sin(a) * Math.cos(f), Math.cos(a) * Math.cos(f), Math.sin(f));
    const th = a - e;
    const v = proj(s * Math.sin(th) * Math.cos(ff), Math.cos(th) * Math.cos(ff), Math.sin(ff));
    const S = sk.shoulders[s];
    const E = [S[0] + u[0] * L.upperArm, S[1] + u[1] * L.upperArm];
    const W = [E[0] + v[0] * L.foreArm, E[1] + v[1] * L.foreArm];
    sk.arms[s] = { S, E, W, u, v, z: (u[2] * 0.4 + v[2] * 0.6), side: s, key: k, hand: p[k + 'h'], wrist: p[k + 'w'] };
  }
  // legs
  sk.legs = {};
  let maxY = 0;
  for (const s of [-1, 1]) {
    const k = s < 0 ? 'L' : 'R';
    const h = p[k + 'hip'], kn = p[k + 'knee'];
    const H = [s * L.hipW * 0.52 * wk, 2];
    const t1 = [Math.sin(h) * st + s * (p.stance || 0) * 0.08, Math.cos(h)];
    const t2 = [Math.sin(h - kn) * st, Math.cos(h - kn)];
    const K = [H[0] + t1[0] * L.thigh, H[1] + t1[1] * L.thigh];
    const A = [K[0] + t2[0] * L.shin, K[1] + t2[1] * L.shin];
    sk.legs[s] = { H, K, A, side: s, z: Math.sin(h) * ct };
    maxY = Math.max(maxY, A[1]);
  }
  sk.footY = maxY + L.footH;   // from pelvis down to sole
  return sk;
}

// ------------------------------------------------------------------ torso silhouette
function torsoPoints(L, sk, p) {
  const { T, wk, st } = sk;
  const breath = (p.breath || 0) * 0.25;
  const sw = L.sw * wk, cw = (L.cw + breath) * wk, ww = L.ww * wk, hw = L.hipW * wk, nw = L.neckW * 1.15;
  const nx = sk.neck[0];
  const shL = sk.shoulders[-1], shR = sk.shoulders[1];
  const bellyOut = L.belly * 1.6;
  return [
    [nx - nw, -T + 0.1],
    [-sw * 0.55 + st, -T + 1.3 - p.shrug * 0.5],
    [shL[0] - 0.1, shL[1] - 2.6],
    [shL[0] - 1.7, shL[1] - 0.6],
    [shL[0] - 2.0, shL[1] + 2.7],
    [-cw - 0.2, -T + 11.5],
    [-ww - bellyOut, -T + 18 + L.belly * 2],
    [-hw, -1],
    [-hw - 0.2, 6],
    [hw + 0.2, 6],
    [hw, -1],
    [ww + bellyOut, -T + 18 + L.belly * 2],
    [cw + 0.2, -T + 11.5],
    [shR[0] + 2.0, shR[1] + 2.7],
    [shR[0] + 1.7, shR[1] - 0.6],
    [shR[0] + 0.1, shR[1] - 2.6],
    [sw * 0.55 + st, -T + 1.3 - p.shrug * 0.5],
    [nx + nw, -T + 0.1],
  ];
}

function necklinePath(L, sk, type, depth = 1) {
  const { T } = sk;
  const nx = sk.neck[0] + sk.st * 1.4;
  const nw = L.neckW * 1.15;
  const p = new Path2D();
  switch (type) {
    case 'v': p.moveTo(nx - nw, -T); p.lineTo(nx, -T + 7 * depth); p.lineTo(nx + nw, -T); break;
    case 'deepv': p.moveTo(nx - nw * 1.4, -T); p.quadraticCurveTo(nx - nw * 0.4, -T + 8, nx, -T + 12 * depth); p.quadraticCurveTo(nx + nw * 0.4, -T + 8, nx + nw * 1.4, -T); break;
    case 'scoop': p.moveTo(nx - nw * 1.9, -T + 0.6); p.bezierCurveTo(nx - nw * 1.6, -T + 6.5 * depth, nx + nw * 1.6, -T + 6.5 * depth, nx + nw * 1.9, -T + 0.6); break;
    case 'off': p.moveTo(-L.sw * 0.98, sk.shY + 1.8); p.bezierCurveTo(-L.sw * 0.4, -T + 5.5, -nw, -T + 7.5 * depth, nx, -T + 8 * depth); p.bezierCurveTo(nw, -T + 7.5 * depth, L.sw * 0.4, -T + 5.5, L.sw * 0.98, sk.shY + 1.8); break;
    case 'tank': p.moveTo(nx - nw * 2.2, -T + 0.4); p.bezierCurveTo(nx - nw * 1.8, -T + 8 * depth, nx + nw * 1.8, -T + 8 * depth, nx + nw * 2.2, -T + 0.4); break;
    case 'collar': p.moveTo(nx - nw, -T); p.lineTo(nx, -T + 4.2 * depth); p.lineTo(nx + nw, -T); break;
    default: p.moveTo(nx - nw, -T); p.quadraticCurveTo(nx, -T + 2.6, nx + nw, -T); break; // crew
  }
  p.closePath();
  return p;
}

function shadeTorso(ctx, L, sk, path, col, rimPath = path) {
  const { T } = sk;
  ctx.save();
  ctx.clip(path);
  // cylindrical shading
  const g = ctx.createLinearGradient(-L.sw * 1.1, 0, L.sw * 1.1, 0);
  g.addColorStop(0, 'rgba(255,248,235,0.16)'); g.addColorStop(0.3, 'rgba(255,255,255,0.05)');
  g.addColorStop(0.62, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(20,5,25,0.42)');
  ctx.fillStyle = g; ctx.fillRect(-L.sw * 1.5, -T - 4, L.sw * 3, T + 12);
  // shadow cast by the head / chin
  const hg = ctx.createRadialGradient(sk.neck[0] + 1, -T + 1, 0, sk.neck[0] + 1, -T + 1, L.sw * 0.9);
  hg.addColorStop(0, 'rgba(20,5,20,0.4)'); hg.addColorStop(1, 'rgba(20,5,20,0)');
  ctx.fillStyle = hg; ctx.fillRect(-L.sw * 1.5, -T - 4, L.sw * 3, L.sw * 2);
  // lower shading (table contact / belt line)
  const bg = ctx.createLinearGradient(0, -6, 0, 4);
  bg.addColorStop(0, 'rgba(10,0,10,0)'); bg.addColorStop(1, 'rgba(10,0,10,0.4)');
  ctx.fillStyle = bg; ctx.fillRect(-L.sw * 1.5, -6, L.sw * 3, 12);
  // rim light on the right
  ctx.translate(-0.8, 0.2);
  ctx.strokeStyle = rgba(mix(L.rim, col, 0.4), 0.22); ctx.lineWidth = 1.0; ctx.stroke(rimPath);
  ctx.restore();
}

function folds(ctx, L, sk, col, strength = 1) {
  const { T } = sk;
  const dk = rgba(deep(col, 0.55), 0.26 * strength), lt = rgba(shade(col, 0.4), 0.1 * strength);
  ctx.lineCap = 'round';
  ctx.lineWidth = 0.32;
  const fx = sk.st * 1.2;
  const lines = [
    // armpit pull folds
    [-L.cw + 0.3, -T + 11, -L.cw * 0.7 + fx, -T + 12.5, -L.cw * 0.55 + fx, -T + 15],
    [L.cw - 0.3, -T + 11, L.cw * 0.72 + fx, -T + 12.2, L.cw * 0.6 + fx, -T + 14.5],
    // waist compression folds
    [-L.ww * 0.8, -5, -L.ww * 0.2 + fx, -6.5, L.ww * 0.2 + fx, -4.5],
    [-L.ww * 0.5, -2.5, fx, -3.8, L.ww * 0.7, -2.2],
    [L.ww * 0.9, -7, L.ww * 0.5 + fx, -8.5, L.ww * 0.1 + fx, -7.5],
  ];
  ctx.strokeStyle = dk;
  ctx.beginPath();
  for (const l of lines) { ctx.moveTo(l[0], l[1]); ctx.quadraticCurveTo(l[2], l[3], l[4], l[5]); }
  ctx.stroke();
  ctx.strokeStyle = lt; ctx.lineWidth = 0.25;
  ctx.beginPath();
  for (const l of lines) { ctx.moveTo(l[0] - 0.3, l[1] - 0.4); ctx.quadraticCurveTo(l[2] - 0.3, l[3] - 0.4, l[4] - 0.3, l[5] - 0.4); }
  ctx.stroke();
}

function bustShading(ctx, L, sk, col) {
  if (!L.bust) return;
  const { T } = sk;
  const fx = sk.st * 1.5;
  ctx.save();
  for (const s of [-1, 1]) {
    const cx = s * L.cw * 0.45 + fx, cy = -T + 10.5;
    const g = ctx.createRadialGradient(cx - 0.8, cy - 1.2, 0.3, cx, cy, L.cw * 0.42);
    g.addColorStop(0, rgba(shade(col, 0.4), 0.16 * L.bust)); g.addColorStop(1, rgba(shade(col, 0.4), 0));
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, L.cw * 0.42, 0, TAU); ctx.fill();
    const sg = ctx.createLinearGradient(0, cy + 1.2, 0, cy + 3.6);
    sg.addColorStop(0, rgba(deep(col, 0.6), 0)); sg.addColorStop(1, rgba(deep(col, 0.6), 0.22 * L.bust));
    ctx.fillStyle = sg; ctx.beginPath(); ctx.ellipse(cx, cy + 2.4, L.cw * 0.4, 1.3 * L.bust + 0.4, 0, 0, Math.PI); ctx.fill();
  }
  ctx.restore();
}

function buttons(ctx, x0, y0, y1, n, col, r = 0.55) {
  for (let i = 0; i < n; i++) {
    const y = lerp(y0, y1, n > 1 ? i / (n - 1) : 0);
    const g = ctx.createRadialGradient(x0 - r * 0.3, y - r * 0.3, 0, x0, y, r);
    g.addColorStop(0, shade(col, 0.5)); g.addColorStop(1, shade(col, -0.3));
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x0, y, r, 0, TAU); ctx.fill();
    ctx.strokeStyle = rgba(shade(col, -0.6), 0.7); ctx.lineWidth = 0.12; ctx.stroke();
    if (r < 0.8) { ctx.fillStyle = rgba(shade(col, -0.6), 0.6); ctx.fillRect(x0 - r * 0.35, y - 0.08, r * 0.7, 0.16); }
  }
}

// ------------------------------------------------------------------ neck
export function drawNeck(ctx, L, sk, p, headPos) {
  const nw = L.neckW;
  const [nx, ny] = sk.neck;
  const top = headPos[1] + L.hh * 0.45;
  const path = new Path2D();
  path.moveTo(nx - nw * 1.1, ny + 1);
  path.quadraticCurveTo(nx - nw * 0.92, (ny + top) / 2, headPos[0] - nw * 0.95, top);
  path.lineTo(headPos[0] + nw * 0.95, top);
  path.quadraticCurveTo(nx + nw * 0.92, (ny + top) / 2, nx + nw * 1.1, ny + 1);
  path.closePath();
  const g = ctx.createLinearGradient(nx - nw, 0, nx + nw, 0);
  g.addColorStop(0, L.skin); g.addColorStop(0.6, L.skinLo); g.addColorStop(1, L.skinShadow);
  ctx.fillStyle = g; ctx.fill(path);
  ctx.save(); ctx.clip(path);
  const sg = ctx.createLinearGradient(0, top, 0, top + 4);
  sg.addColorStop(0, rgba(L.skinShadow, 0.75)); sg.addColorStop(1, rgba(L.skinShadow, 0));
  ctx.fillStyle = sg; ctx.fillRect(nx - nw * 2, top - 1, nw * 4, 6);
  if (L.sex === 'm' && L.age > 18) { ctx.strokeStyle = rgba(L.skinShadow, 0.35); ctx.lineWidth = 0.25; ctx.beginPath(); ctx.moveTo(nx + 0.1, top + 3); ctx.quadraticCurveTo(nx + 0.4, top + 3.8, nx, top + 4.4); ctx.stroke(); }
  if (L.age > 55) { ctx.strokeStyle = rgba(L.skinShadow, 0.3); ctx.lineWidth = 0.18; ctx.beginPath(); ctx.moveTo(nx - nw * 0.7, ny - 1.2); ctx.quadraticCurveTo(nx, ny - 0.4, nx + nw * 0.7, ny - 1.2); ctx.moveTo(nx - nw * 0.5, ny - 2.4); ctx.quadraticCurveTo(nx, ny - 1.8, nx + nw * 0.5, ny - 2.4); ctx.stroke(); }
  if (L.neckTattoo) { ctx.strokeStyle = rgba('#24304a', 0.7); ctx.lineWidth = 0.3; ctx.beginPath(); for (let k = 0; k < 3; k++) { ctx.moveTo(nx + nw * 0.2, ny - 1 - k); ctx.quadraticCurveTo(nx + nw * 0.8, ny - 2 - k, nx + nw * 0.9, ny - 3.5 - k * 0.6); } ctx.stroke(); }
  ctx.restore();
  ctx.strokeStyle = L.skinLine; ctx.lineWidth = 0.3; ctx.stroke(path);
}

// ------------------------------------------------------------------ torso & garments
export function drawTorso(ctx, L, sk, p) {
  const O = L.outfit;
  const { T } = sk;
  const pts = torsoPoints(L, sk, p);
  const sil = spline(pts, true, 0.42);
  // skin underneath (visible through necklines)
  ctx.fillStyle = L.skin; ctx.fill(sil);
  {
    const g = ctx.createRadialGradient(sk.neck[0] - 2, -T + 3, 1, sk.neck[0], -T + 5, L.sw);
    g.addColorStop(0, L.skinHi); g.addColorStop(0.6, L.skin); g.addColorStop(1, L.skinLo);
    ctx.fillStyle = g; ctx.fill(sil);
    // collarbones
    ctx.strokeStyle = rgba(L.skinShadow, 0.35); ctx.lineWidth = 0.28; ctx.beginPath();
    for (const s of [-1, 1]) { ctx.moveTo(sk.neck[0] + s * L.neckW * 0.6, -T + 2.4); ctx.quadraticCurveTo(sk.neck[0] + s * L.sw * 0.4, -T + 2.0, sk.neck[0] + s * L.sw * 0.7, -T + 1.8); }
    ctx.stroke();
    const ag = ctx.createRadialGradient(sk.neck[0], -T + 0.5, 0, sk.neck[0], -T + 0.5, 4);
    ag.addColorStop(0, rgba(L.skinShadow, 0.5)); ag.addColorStop(1, rgba(L.skinShadow, 0));
    ctx.fillStyle = ag; ctx.beginPath(); ctx.arc(sk.neck[0], -T + 0.5, 4, 0, TAU); ctx.fill();
    if (L.chestTattoo) drawTattoo(ctx, L.chestTattoo, sk.neck[0] + 3, -T + 5, 1.2);
  }
  // ---- base top garment
  const top = O.top;
  const col = O.color;
  const neckType = O.neck || ({ tshirt: 'crew', shirt: 'collar', polo: 'collar', blouse: 'v', sweater: 'crew', tank: 'tank', dress: 'scoop', gown: 'off', hoodie: 'crew', robe: 'v', turtleneck: 'none', dashiki: 'v', qipao: 'none', overalls: 'crew', tunic: 'v' }[top] || 'crew');
  const garment = new Path2D(sil);
  if (neckType !== 'none') garment.addPath(necklinePath(L, sk, neckType, O.neckDepth || 1));
  ctx.save(); ctx.translate(0.35, 0.5); ctx.fillStyle = 'rgba(20,0,20,0.18)'; ctx.fill(necklinePath(L, sk, neckType === 'none' ? 'crew' : neckType, O.neckDepth || 1)); ctx.restore();
  ctx.fillStyle = col; ctx.fill(garment, 'evenodd');
  if (O.pattern) { ctx.fillStyle = L.topPattern; ctx.fill(garment, 'evenodd'); }
  ctx.save();
  const clipG = new Path2D(); clipG.addPath(garment);
  ctx.clip(garment, 'evenodd');
  bustShading(ctx, L, sk, col);
  folds(ctx, L, sk, col, O.pattern ? 0.7 : 1);
  // belly
  if (L.belly > 0.2) {
    const g = ctx.createRadialGradient(-2, -7, 1, 0, -5, L.ww * 1.2);
    g.addColorStop(0, rgba(shade(col, 0.3), 0.3 * L.belly)); g.addColorStop(1, rgba(shade(col, 0.3), 0));
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, -5, L.ww * 1.2, 0, TAU); ctx.fill();
  }
  ctx.restore();
  // garment-specific details
  const fx = sk.neck[0] + sk.st * 1.4;
  const dark = deep(col, 0.45), light = shade(col, 0.35);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (top === 'shirt' || top === 'polo' || top === 'overalls') {
    // placket + buttons
    const n = top === 'polo' ? 2 : 6;
    const y1 = top === 'polo' ? -T + 8 : 2;
    ctx.strokeStyle = rgba(dark, 0.5); ctx.lineWidth = 0.22;
    ctx.beginPath(); ctx.moveTo(fx - 0.9, -T + 4.2); ctx.lineTo(fx - 0.9 + sk.st, y1); ctx.moveTo(fx + 0.9, -T + 4.2); ctx.lineTo(fx + 0.9 + sk.st, y1); ctx.stroke();
    if (!O.tie) buttons(ctx, fx + sk.st * 0.5, -T + 5.5, y1 - 1, n, O.buttonCol || shade(col, 0.6), 0.42);
  }
  if (top === 'tshirt' && O.print) drawPrint(ctx, O.print, fx, -T + 11, O.printCol || '#fff', col);
  if (top === 'sweater' || top === 'turtleneck') {
    ctx.fillStyle = rgba(dark, 0.25); ctx.fillRect(-L.hipW * 1.2, 0.5, L.hipW * 2.4, 4);
    ctx.strokeStyle = rgba(dark, 0.4); ctx.lineWidth = 0.15; ctx.beginPath();
    for (let x = -L.hipW; x < L.hipW; x += 0.8) { ctx.moveTo(x, 0.8); ctx.lineTo(x, 4); }
    ctx.stroke();
  }
  if (top === 'dashiki') { // embroidered V border
    ctx.strokeStyle = O.color2 || '#f2c14e'; ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.moveTo(fx - L.neckW * 1.6, -T + 0.4); ctx.lineTo(fx, -T + 8.8); ctx.lineTo(fx + L.neckW * 1.6, -T + 0.4); ctx.stroke();
    ctx.strokeStyle = O.color3 || '#1d6b3a'; ctx.lineWidth = 0.4; ctx.setLineDash([0.6, 0.6]); ctx.stroke(); ctx.setLineDash([]);
  }
  if (top === 'qipao') { // diagonal closure + frog buttons + mandarin collar
    ctx.strokeStyle = O.color2 || '#f3cf6b'; ctx.lineWidth = 0.45;
    ctx.beginPath(); ctx.moveTo(fx, -T + 1.5); ctx.quadraticCurveTo(fx + L.cw * 0.4, -T + 4, fx + L.cw * 0.75, -T + 9); ctx.stroke();
    for (let k = 0; k < 3; k++) { const x = fx + L.cw * (0.15 + k * 0.25), y = -T + 2.2 + k * 2.4; ctx.beginPath(); ctx.ellipse(x, y, 0.9, 0.35, 0.4, 0, TAU); ctx.stroke(); }
  }
  if (top === 'gown') drawGownBodice(ctx, L, sk, col);
  if (top === 'robe') {
    ctx.strokeStyle = O.color2 || '#e8c055'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(fx - L.neckW * 1.15, -T); ctx.lineTo(fx - 0.5, -2); ctx.moveTo(fx + L.neckW * 1.15, -T); ctx.lineTo(fx + 0.5, -2); ctx.stroke();
    ctx.strokeStyle = rgba('#fff8d0', 0.5); ctx.lineWidth = 0.3; ctx.stroke();
    // belt
    ctx.fillStyle = O.color2 || '#e8c055'; ctx.fillRect(-L.ww * 1.1, -4.5, L.ww * 2.2, 1.8);
    ctx.fillStyle = '#b8323a'; ctx.beginPath(); ctx.roundRect(fx - 1.2, -5, 2.4, 2.8, 0.5); ctx.fill();
  }
  // collars for shirts/polo (over neckline)
  if (top === 'shirt' || top === 'polo') drawShirtCollar(ctx, L, sk, O.collarCol || col);
  if (top === 'turtleneck' || O.turtle) {
    const nw = L.neckW * 1.2; const [nx, ny] = sk.neck;
    const path = new Path2D(); path.roundRect(nx - nw, ny - 4.2, nw * 2, 5, 1.6);
    const g = ctx.createLinearGradient(nx - nw, 0, nx + nw, 0); g.addColorStop(0, light); g.addColorStop(0.6, col); g.addColorStop(1, dark);
    ctx.fillStyle = g; ctx.fill(path);
    ctx.strokeStyle = rgba(dark, 0.45); ctx.lineWidth = 0.2; ctx.beginPath();
    for (let k = 1; k < 4; k++) { ctx.moveTo(nx - nw + 0.4, ny - 4.2 + k * 1.2); ctx.quadraticCurveTo(nx, ny - 3.6 + k * 1.2, nx + nw - 0.4, ny - 4.2 + k * 1.2); }
    ctx.stroke(); ctx.strokeStyle = rgba(dark, 0.8); ctx.lineWidth = 0.25; ctx.stroke(path);
  }
  if (top === 'hoodie') drawHood(ctx, L, sk, col);
  if (top === 'tank' || top === 'dress') { // straps
    ctx.strokeStyle = col; ctx.lineWidth = 1.6;
    if (top === 'tank') { ctx.beginPath(); for (const s of [-1, 1]) { ctx.moveTo(fx + s * L.neckW * 2.0, -T + 1.2); ctx.lineTo(fx + s * L.sw * 0.62, -T + 0.9); } ctx.stroke(); }
  }
  if (top === 'overalls') drawOveralls(ctx, L, sk, O);
  shadeTorso(ctx, L, sk, garment, col, sil);
  // outline of the garment
  ctx.strokeStyle = rgba(deep(col, 0.7), 0.9); ctx.lineWidth = 0.32; ctx.stroke(sil);
  // ---- jacket / vest layer
  if (O.jacket) drawJacket(ctx, L, sk, p, O);
  // ---- belt for trousers in full framing is drawn by legs
  // ---- neckwear
  if (O.tie) drawTie(ctx, L, sk, O);
  if (O.bowtie) drawBowtie(ctx, L, sk, O.bowtie);
  if (O.jabot) drawJabot(ctx, L, sk);
  return sil;
}

function drawShirtCollar(ctx, L, sk, col) {
  const { T } = sk;
  const nx = sk.neck[0] + sk.st * 1.4, nw = L.neckW * 1.15;
  for (const s of [-1, 1]) {
    const path = new Path2D();
    path.moveTo(nx + s * nw * 1.05, -T - 1.6);
    path.lineTo(nx + s * nw * 1.5, -T + 0.6);
    path.lineTo(nx + s * nw * 1.1, -T + 4.4);
    path.lineTo(nx + s * 0.25, -T + 3.4);
    path.quadraticCurveTo(nx + s * nw * 0.6, -T + 0.5, nx + s * nw * 0.85, -T - 1.4);
    path.closePath();
    ctx.save(); ctx.translate(0.25, 0.55); ctx.fillStyle = 'rgba(20,0,20,0.25)'; ctx.fill(path); ctx.restore();
    const g = ctx.createLinearGradient(nx, -T - 1, nx + s * nw * 1.5, -T + 4);
    g.addColorStop(0, shade(col, 0.15)); g.addColorStop(1, shade(col, -0.12));
    ctx.fillStyle = g; ctx.fill(path);
    ctx.strokeStyle = rgba(deep(col, 0.6), 0.9); ctx.lineWidth = 0.25; ctx.stroke(path);
  }
}
function drawHood(ctx, L, sk, col) {
  const { T } = sk; const nx = sk.neck[0];
  const path = new Path2D();
  path.moveTo(nx - L.neckW * 2.6, -T + 1.2);
  path.bezierCurveTo(nx - L.neckW * 2.8, -T - 2.8, nx + L.neckW * 2.8, -T - 2.8, nx + L.neckW * 2.6, -T + 1.2);
  path.bezierCurveTo(nx + L.neckW * 1.6, -T + 4.2, nx - L.neckW * 1.6, -T + 4.2, nx - L.neckW * 2.6, -T + 1.2);
  path.closePath();
  const g = ctx.createLinearGradient(0, -T - 3, 0, -T + 4); g.addColorStop(0, deep(col, 0.35)); g.addColorStop(1, shade(col, 0.1));
  ctx.fillStyle = g; ctx.fill(path); ctx.strokeStyle = rgba(deep(col, 0.7), 0.9); ctx.lineWidth = 0.3; ctx.stroke(path);
  // strings
  ctx.strokeStyle = '#f2f2f2'; ctx.lineWidth = 0.35;
  ctx.beginPath();
  for (const s of [-1, 1]) { ctx.moveTo(nx + s * 1.2, -T + 3.4); ctx.quadraticCurveTo(nx + s * 1.5, -T + 7, nx + s * 1.1, -T + 10); }
  ctx.stroke();
  ctx.fillStyle = '#cfcfcf'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.roundRect(nx + s * 1.1 - 0.3, -T + 9.8, 0.6, 1.0, 0.2); ctx.fill(); }
}
function drawOveralls(ctx, L, sk, O) {
  const { T } = sk; const c = O.color2 || '#3b5f93';
  const bib = new Path2D(); bib.moveTo(-L.cw * 0.6, -T + 11); bib.lineTo(L.cw * 0.6, -T + 11); bib.lineTo(L.ww * 0.95, 6); bib.lineTo(-L.ww * 0.95, 6); bib.closePath();
  ctx.fillStyle = c; ctx.fill(bib); ctx.fillStyle = L.denim; ctx.fill(bib);
  ctx.strokeStyle = '#e0a640'; ctx.lineWidth = 0.18; ctx.setLineDash([0.5, 0.4]);
  ctx.beginPath(); ctx.roundRect(-L.cw * 0.4, -T + 13, L.cw * 0.8, 4.5, 0.4); ctx.stroke(); ctx.setLineDash([]);
  ctx.strokeStyle = shade(c, -0.4); ctx.lineWidth = 0.25; ctx.stroke(bib);
  for (const s of [-1, 1]) {
    ctx.strokeStyle = c; ctx.lineWidth = 2.0; ctx.beginPath(); ctx.moveTo(s * L.cw * 0.5, -T + 11.5); ctx.lineTo(s * L.sw * 0.55, -T + 0.6); ctx.stroke();
    ctx.strokeStyle = rgba('#000', 0.25); ctx.lineWidth = 0.2; ctx.stroke();
    buttons(ctx, s * L.cw * 0.5, -T + 11.4, 0, 1, '#d9b45a', 0.75);
  }
}
function drawGownBodice(ctx, L, sk, col) {
  const { T } = sk;
  // lace trim along the off-shoulder neckline
  ctx.save();
  const p = new Path2D();
  p.moveTo(-L.sw * 0.98, sk.shY + 1.8); p.bezierCurveTo(-L.sw * 0.4, -T + 5.5, -L.neckW, -T + 7.5, sk.neck[0], -T + 8); p.bezierCurveTo(L.neckW, -T + 7.5, L.sw * 0.4, -T + 5.5, L.sw * 0.98, sk.shY + 1.8);
  ctx.strokeStyle = '#fbf3ea'; ctx.lineWidth = 1.5; ctx.stroke(p);
  ctx.setLineDash([0.4, 0.5]); ctx.strokeStyle = '#d8c8b8'; ctx.lineWidth = 0.9; ctx.stroke(p); ctx.setLineDash([]);
  // corset lacing
  ctx.strokeStyle = '#f4d77a'; ctx.lineWidth = 0.25; ctx.beginPath();
  for (let k = 0; k < 6; k++) { const y = -T + 10 + k * 2.2; ctx.moveTo(-1, y); ctx.lineTo(1, y + 1.1); ctx.moveTo(1, y); ctx.lineTo(-1, y + 1.1); }
  ctx.stroke();
  // jewel
  ctx.fillStyle = '#8c1f4a'; ctx.beginPath(); ctx.arc(sk.neck[0], -T + 8.8, 0.9, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.beginPath(); ctx.arc(sk.neck[0] - 0.3, -T + 8.5, 0.3, 0, TAU); ctx.fill();
  ctx.restore();
}
function drawJacket(ctx, L, sk, p, O) {
  const J = O.jacket, col = O.jacketCol || '#333';
  const { T } = sk;
  const fx = sk.neck[0] + sk.st * 1.4;
  const pts = torsoPoints(L, sk, p).map(([x, y]) => [x * 1.04, y]);
  const sil = spline(pts, true, 0.42);
  const btnY = J === 'vest' ? -T + 13 : J === 'leather' ? -T + 20 : -T + 16;
  const open = new Path2D();
  const nw = L.neckW * 1.2;
  const openW = J === 'cardigan' ? 2.2 : J === 'leather' ? 3.2 : 0.2;
  open.moveTo(fx - nw, -T - 1);
  open.lineTo(fx - nw * (J === 'vest' ? 0.9 : 1.05), -T + 1);
  open.lineTo(fx - openW, btnY);
  open.lineTo(fx - openW * 0.6, 8);
  open.lineTo(fx + openW * 0.6, 8);
  open.lineTo(fx + openW, btnY);
  open.lineTo(fx + nw * (J === 'vest' ? 0.9 : 1.05), -T + 1);
  open.lineTo(fx + nw, -T - 1);
  open.closePath();
  if (J === 'vest' || J === 'smoking' || J === 'blazer' || J === 'suit' || J === 'coat') {
    // below the button the jacket is closed: remove the lower part of the opening
  }
  const path = new Path2D(sil);
  path.addPath(open);
  // drop shadow on the shirt
  ctx.save(); ctx.clip(open); ctx.translate(-0.4, 0.3); ctx.strokeStyle = 'rgba(10,0,10,0.35)'; ctx.lineWidth = 1.4; ctx.stroke(open); ctx.restore();
  ctx.fillStyle = col; ctx.fill(path, 'evenodd');
  if (O.jacketPattern) { ctx.fillStyle = L.jacketPattern; ctx.fill(path, 'evenodd'); }
  ctx.save(); ctx.clip(path, 'evenodd');
  folds(ctx, L, sk, col, 0.9);
  if (J === 'leather') {
    ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 0.6;
    ctx.beginPath(); ctx.moveTo(-L.cw * 0.8, -T + 6); ctx.quadraticCurveTo(-L.cw * 0.5, -T + 12, -L.ww * 0.7, -2); ctx.stroke();
  }
  ctx.restore();
  shadeTorso(ctx, L, sk, path, col, sil);
  // lapels
  const lap = J === 'smoking' ? 'shawl' : J === 'vest' || J === 'cardigan' ? null : J === 'leather' ? 'biker' : 'notch';
  const lapCol = O.lapelCol || (J === 'smoking' ? shade(col, -0.25) : shade(col, -0.08));
  if (lap) {
    for (const s of [-1, 1]) {
      const lp = new Path2D();
      if (lap === 'notch' || lap === 'biker') {
        lp.moveTo(fx + s * nw * 1.0, -T - 0.8);
        lp.lineTo(fx + s * nw * 1.9, -T + 1.0);
        lp.lineTo(fx + s * nw * 2.2, -T + 3.3);
        lp.lineTo(fx + s * nw * 1.7, -T + 4.0);
        lp.lineTo(fx + s * nw * 2.5, -T + 5.0);
        lp.lineTo(fx + s * openW * 1.05, btnY);
        lp.lineTo(fx + s * openW, btnY - 0.4);
        lp.lineTo(fx + s * nw * 1.05, -T + 1);
      } else {
        lp.moveTo(fx + s * nw * 1.0, -T - 0.8);
        lp.bezierCurveTo(fx + s * nw * 2.4, -T + 1.5, fx + s * nw * 2.3, -T + 9, fx + s * openW * 1.05, btnY);
        lp.lineTo(fx + s * openW, btnY - 0.4);
        lp.lineTo(fx + s * nw * 1.05, -T + 1);
      }
      lp.closePath();
      ctx.save(); ctx.translate(s * 0.3 + 0.2, 0.5); ctx.fillStyle = 'rgba(10,0,10,0.3)'; ctx.fill(lp); ctx.restore();
      const g = ctx.createLinearGradient(fx, -T, fx + s * nw * 2.5, btnY);
      g.addColorStop(0, shade(lapCol, J === 'smoking' ? 0.35 : 0.12)); g.addColorStop(1, shade(lapCol, -0.15));
      ctx.fillStyle = g; ctx.fill(lp);
      ctx.strokeStyle = rgba(deep(col, 0.7), 0.9); ctx.lineWidth = 0.25; ctx.stroke(lp);
      if (J === 'smoking') { ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 0.3; ctx.beginPath(); ctx.moveTo(fx + s * nw * 1.3, -T + 0.4); ctx.bezierCurveTo(fx + s * nw * 2.0, -T + 3, fx + s * nw * 1.9, -T + 8, fx + s * openW * 1.3, btnY - 1); ctx.stroke(); }
    }
  }
  // zip for leather / cardigan buttons / jacket buttons
  if (J === 'leather') {
    ctx.strokeStyle = '#c9c9d1'; ctx.lineWidth = 0.3; ctx.setLineDash([0.3, 0.3]);
    ctx.beginPath(); ctx.moveTo(fx - openW, btnY); ctx.lineTo(fx - openW * 0.6, 6); ctx.stroke(); ctx.setLineDash([]);
    for (const s of [-1, 1]) { ctx.strokeStyle = '#d8d8de'; ctx.lineWidth = 0.25; ctx.beginPath(); ctx.moveTo(s * L.cw * 0.55, -T + 9); ctx.lineTo(s * L.cw * 0.85, -T + 11); ctx.stroke(); }
  } else if (J === 'cardigan') {
    buttons(ctx, fx - openW - 0.6, -T + 9, 0, 4, O.buttonCol || '#c8a46a', 0.6);
  } else if (J === 'vest') {
    buttons(ctx, fx + 0.2, btnY + 1, 1, 4, O.buttonCol || shade(col, 0.5), 0.5);
    // watch chain
    if (O.watchChain) { ctx.strokeStyle = '#e8c55a'; ctx.lineWidth = 0.3; ctx.beginPath(); ctx.moveTo(fx + 0.4, btnY + 4); ctx.quadraticCurveTo(fx + L.cw * 0.4, btnY + 8, fx + L.cw * 0.7, btnY + 5); ctx.stroke(); }
  } else if (J === 'coat') {
    for (const s of [-1, 1]) buttons(ctx, fx + s * (openW + 2.5), -T + 9, -1, 4, O.buttonCol || '#e8c35a', 0.65);
  } else {
    buttons(ctx, fx + 0.3, btnY + 1.5, btnY + 5.5, 2, O.buttonCol || shade(col, -0.35), 0.62);
    // breast pocket + square
    const bx = fx + L.cw * 0.55, by = -T + 9;
    ctx.strokeStyle = rgba(deep(col, 0.6), 0.8); ctx.lineWidth = 0.25; ctx.beginPath(); ctx.moveTo(bx - 1.8, by); ctx.lineTo(bx + 1.8, by - 0.3); ctx.stroke();
    if (O.pocketSquare) {
      ctx.fillStyle = O.pocketSquare; ctx.beginPath(); ctx.moveTo(bx - 1.4, by); ctx.lineTo(bx - 0.9, by - 1.4); ctx.lineTo(bx - 0.1, by - 0.6); ctx.lineTo(bx + 0.6, by - 1.6); ctx.lineTo(bx + 1.4, by - 0.25); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = rgba('#000', 0.25); ctx.lineWidth = 0.12; ctx.stroke();
    }
    if (O.flower) drawFlower(ctx, fx - L.cw * 0.62, -T + 5.5, 1.2, O.flower);
  }
  ctx.strokeStyle = rgba(deep(col, 0.75), 0.95); ctx.lineWidth = 0.32; ctx.stroke(sil);
  ctx.beginPath(); ctx.stroke(open);
}
function drawTie(ctx, L, sk, O) {
  const { T } = sk; const fx = sk.neck[0] + sk.st * 1.4; const col = O.tie;
  const knot = new Path2D(); knot.moveTo(fx - 1.1, -T + 0.4); knot.lineTo(fx + 1.1, -T + 0.4); knot.lineTo(fx + 0.7, -T + 2.4); knot.lineTo(fx - 0.7, -T + 2.4); knot.closePath();
  const blade = new Path2D(); blade.moveTo(fx - 0.7, -T + 2.3); blade.lineTo(fx + 0.7, -T + 2.3); blade.lineTo(fx + 1.6 + sk.st, -T + 17); blade.lineTo(fx + sk.st, -T + 19); blade.lineTo(fx - 1.6 + sk.st, -T + 17); blade.closePath();
  ctx.save(); ctx.translate(0.4, 0.5); ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fill(blade); ctx.restore();
  for (const path of [blade, knot]) {
    const g = ctx.createLinearGradient(fx - 1.5, 0, fx + 1.5, 0); g.addColorStop(0, shade(col, 0.25)); g.addColorStop(0.5, col); g.addColorStop(1, deep(col, 0.4));
    ctx.fillStyle = g; ctx.fill(path);
    if (O.tieStripe) { ctx.save(); ctx.clip(path); ctx.strokeStyle = O.tieStripe; ctx.lineWidth = 0.4; ctx.beginPath(); for (let y = -T; y < -T + 20; y += 1.6) { ctx.moveTo(fx - 3, y); ctx.lineTo(fx + 3, y + 2.2); } ctx.stroke(); ctx.restore(); }
    ctx.strokeStyle = rgba(deep(col, 0.7), 0.9); ctx.lineWidth = 0.2; ctx.stroke(path);
  }
}
function drawBowtie(ctx, L, sk, col) {
  const { T } = sk; const fx = sk.neck[0] + sk.st * 1.4, y = -T + 1.1;
  ctx.save(); ctx.translate(fx, y);
  const p = new Path2D(); p.moveTo(0, 0); p.bezierCurveTo(-1.2, -1.6, -2.9, -1.5, -3.0, -0.2); p.bezierCurveTo(-3.0, 1.3, -1.2, 1.5, 0, 0);
  p.bezierCurveTo(1.2, -1.6, 2.9, -1.5, 3.0, -0.2); p.bezierCurveTo(3.0, 1.3, 1.2, 1.5, 0, 0);
  ctx.translate(0.3, 0.4); ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fill(p); ctx.translate(-0.3, -0.4);
  const g = ctx.createLinearGradient(-3, -1.5, 3, 1.5); g.addColorStop(0, shade(col, 0.3)); g.addColorStop(1, deep(col, 0.45));
  ctx.fillStyle = g; ctx.fill(p); ctx.strokeStyle = rgba(deep(col, 0.7), 0.9); ctx.lineWidth = 0.18; ctx.stroke(p);
  ctx.fillStyle = deep(col, 0.2); ctx.beginPath(); ctx.roundRect(-0.65, -0.8, 1.3, 1.6, 0.4); ctx.fill(); ctx.stroke();
  ctx.restore();
}
function drawJabot(ctx, L, sk) {
  const { T } = sk; const fx = sk.neck[0];
  for (let k = 0; k < 4; k++) {
    const y = -T + 0.8 + k * 1.7, w = 1.6 + k * 0.35;
    ctx.fillStyle = k % 2 ? '#f7f1e8' : '#ffffff';
    ctx.beginPath(); ctx.moveTo(fx - w, y); ctx.bezierCurveTo(fx - w * 0.6, y + 2.6, fx + w * 0.6, y + 2.6, fx + w, y);
    for (let i = 0; i < 4; i++) ctx.quadraticCurveTo(fx + w - (i + 0.5) * w * 0.5, y + 0.8, fx + w - (i + 1) * w * 0.5, y);
    ctx.fill(); ctx.strokeStyle = 'rgba(120,100,90,0.5)'; ctx.lineWidth = 0.15; ctx.stroke();
  }
}
function drawFlower(ctx, x, y, r, col) {
  for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; ctx.fillStyle = k % 2 ? col : shade(col, 0.2); ctx.beginPath(); ctx.ellipse(x + Math.cos(a) * r * 0.6, y + Math.sin(a) * r * 0.6, r * 0.6, r * 0.38, a, 0, TAU); ctx.fill(); }
  ctx.fillStyle = '#ffd84a'; ctx.beginPath(); ctx.arc(x, y, r * 0.3, 0, TAU); ctx.fill();
}
function drawPrint(ctx, kind, x, y, col, bg) {
  ctx.save(); ctx.translate(x, y);
  if (kind === 'die') {
    ctx.rotate(-0.15);
    ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(-3, -3, 6, 6, 1.2); ctx.fill();
    ctx.fillStyle = bg; for (const [a, b] of [[-1.6, -1.6], [1.6, -1.6], [0, 0], [-1.6, 1.6], [1.6, 1.6]]) { ctx.beginPath(); ctx.arc(a, b, 0.55, 0, TAU); ctx.fill(); }
  } else if (kind === 'heart') {
    ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, 2.5); ctx.bezierCurveTo(-4, -0.5, -2, -3.5, 0, -1.2); ctx.bezierCurveTo(2, -3.5, 4, -0.5, 0, 2.5); ctx.fill();
  } else if (kind === 'bolt') {
    ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0.8, -3.5); ctx.lineTo(-2, 0.4); ctx.lineTo(-0.2, 0.4); ctx.lineTo(-0.9, 3.5); ctx.lineTo(2.1, -0.6); ctx.lineTo(0.3, -0.6); ctx.closePath(); ctx.fill();
  } else if (kind === 'skull') {
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(0, -0.6, 2.4, 0, TAU); ctx.fill(); ctx.fillRect(-1.4, 0.8, 2.8, 1.8);
    ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(-0.9, -0.6, 0.7, 0, TAU); ctx.arc(0.9, -0.6, 0.7, 0, TAU); ctx.fill();
  } else if (kind === 'rings') {
    ctx.strokeStyle = col; ctx.lineWidth = 0.5; for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.arc(-2 + k * 2, 0, 1.4, 0, TAU); ctx.stroke(); }
  }
  ctx.restore();
}
export function drawTattoo(ctx, kind, x, y, s) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.strokeStyle = 'rgba(30,40,70,0.75)'; ctx.fillStyle = 'rgba(30,40,70,0.55)'; ctx.lineWidth = 0.25; ctx.lineCap = 'round';
  if (kind === 'anchor') {
    ctx.beginPath(); ctx.moveTo(0, -1.8); ctx.lineTo(0, 1.6); ctx.moveTo(-1, -1); ctx.lineTo(1, -1); ctx.moveTo(-1.4, 0.6); ctx.quadraticCurveTo(0, 2.6, 1.4, 0.6); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, -2.2, 0.4, 0, TAU); ctx.stroke();
  } else if (kind === 'rose') {
    ctx.fillStyle = 'rgba(170,30,50,0.65)'; ctx.beginPath(); ctx.arc(0, 0, 1.1, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(0, 0, 0.6, 0, 4.5); ctx.stroke();
    ctx.fillStyle = 'rgba(30,90,50,0.6)'; ctx.beginPath(); ctx.ellipse(-1.4, 0.9, 0.8, 0.35, 0.6, 0, TAU); ctx.ellipse(1.3, 1.0, 0.8, 0.35, -0.6, 0, TAU); ctx.fill();
  } else if (kind === 'die') {
    ctx.beginPath(); ctx.roundRect(-1.2, -1.2, 2.4, 2.4, 0.5); ctx.stroke();
    ctx.beginPath(); for (const [a, b] of [[-0.55, -0.55], [0, 0], [0.55, 0.55]]) { ctx.moveTo(a + 0.25, b); ctx.arc(a, b, 0.25, 0, TAU); } ctx.fill();
  } else if (kind === 'tribal') {
    ctx.lineWidth = 0.45; ctx.beginPath(); ctx.moveTo(-1.5, 2); ctx.quadraticCurveTo(-0.5, 0, -1.2, -2); ctx.moveTo(0, 2.2); ctx.quadraticCurveTo(1, 0, 0.2, -2.2); ctx.moveTo(1.4, 1.6); ctx.quadraticCurveTo(2, 0, 1.3, -1.4); ctx.stroke();
  } else if (kind === 'star') {
    ctx.beginPath(); for (let k = 0; k < 10; k++) { const a = k / 10 * TAU - Math.PI / 2; const r = k % 2 ? 0.6 : 1.5; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath(); ctx.fill();
  } else if (kind === 'swallow') {
    ctx.beginPath(); ctx.moveTo(-2, -0.5); ctx.quadraticCurveTo(0, 0.2, 0.5, -1.4); ctx.quadraticCurveTo(0.6, 0.2, 2, 0.6); ctx.quadraticCurveTo(0.3, 0.6, -0.4, 1.6); ctx.quadraticCurveTo(-0.4, 0.4, -2, -0.5); ctx.fill();
  }
  ctx.restore();
}

// ------------------------------------------------------------------ arms & hands
export function drawArm(ctx, L, sk, arm, p, part = 'all') {
  const doUp = part !== 'fore', doFo = part !== 'upper';
  const O = L.outfit;
  const { S, E, W, side } = arm;
  const r0 = L.armR, r1 = L.armR * 0.8, r2 = L.armR * 0.6;
  const sleeveLen = O.jacket && O.jacket !== 'vest' ? 1 : O.sleeve;  // 0 none, 0.5 short, 0.75 three-quarter, 1 long
  const sleeveCol = O.jacket && O.jacket !== 'vest' ? O.jacketCol : O.color;
  const sleevePat = O.jacket && O.jacket !== 'vest' ? L.jacketPattern : L.topPattern;
  const loose = O.wideSleeve ? 1.4 : 0.55;
  // drop shadow onto the torso
  if (doFo) {
    ctx.save();
    ctx.translate(0.6, 0.9);
    ctx.fillStyle = 'rgba(15,0,15,0.16)';
    ctx.fill(limbPath(E[0], E[1], r1 + 0.4, W[0], W[1], r2 + 0.4));
    ctx.restore();
  }
  const skinUp = limbPath(S[0], S[1], r0, E[0], E[1], r1, 0.25);
  const skinFo = limbPath(E[0], E[1], r1 * 0.95, W[0], W[1], r2, 0.35);
  // puff sleeves (gown)
  if (O.puff && doUp) {
    const g = ctx.createRadialGradient(S[0] - 1, S[1] - 1, 0.5, S[0], S[1] + 1, r0 * 2.2);
    g.addColorStop(0, shade(O.color, 0.35)); g.addColorStop(1, deep(O.color, 0.3));
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(S[0] + side * 0.6, S[1] + 1.5, r0 * 1.8, r0 * 1.6, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = rgba(deep(O.color, 0.6), 0.6); ctx.lineWidth = 0.25; ctx.stroke();
  }
  const paintSkin = (path, a, b, r) => {
    ctx.fillStyle = crossGrad(ctx, a[0], a[1], b[0], b[1], r, L.skinHi, L.skin, L.skinShadow);
    ctx.fill(path); ctx.strokeStyle = L.skinLine; ctx.lineWidth = 0.28; ctx.stroke(path);
  };
  const paintCloth = (path, a, b, r) => {
    ctx.fillStyle = crossGrad(ctx, a[0], a[1], b[0], b[1], r, shade(sleeveCol, 0.18), sleeveCol, deep(sleeveCol, 0.42));
    ctx.fill(path);
    if (sleevePat) { ctx.fillStyle = sleevePat; ctx.globalAlpha = 0.85; ctx.fill(path); ctx.globalAlpha = 1; ctx.fillStyle = crossGrad(ctx, a[0], a[1], b[0], b[1], r, 'rgba(255,255,255,0.15)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0.35)'); ctx.fill(path); }
    ctx.strokeStyle = rgba(deep(sleeveCol, 0.7), 0.9); ctx.lineWidth = 0.3; ctx.stroke(path);
  };
  // --- upper arm
  if (doUp) {
  paintSkin(skinUp, S, E, r0);
  if (L.armTattoo && sleeveLen < 0.6) drawTattoo(ctx, L.armTattoo, lerp(S[0], E[0], 0.62), lerp(S[1], E[1], 0.62), 0.8);
  if (sleeveLen > 0) {
    const k = Math.min(1, sleeveLen * 2) * (sleeveLen >= 0.75 ? 1 : 0.62);
    const e = [lerp(S[0], E[0], k), lerp(S[1], E[1], k)];
    const sl = limbPath(S[0], S[1], r0 + loose, e[0], e[1], lerp(r0, r1, k) + loose * (sleeveLen < 0.75 ? 1.3 : 0.9), 0.4);
    paintCloth(sl, S, e, r0 + loose);
    if (sleeveLen < 0.75) { // hem
      ctx.strokeStyle = rgba(deep(sleeveCol, 0.6), 0.7); ctx.lineWidth = 0.25;
      const dx = E[0] - S[0], dy = E[1] - S[1], l = Math.hypot(dx, dy) || 1;
      const nx = -dy / l, ny = dx / l, rr = lerp(r0, r1, k) + loose * 1.2;
      ctx.beginPath(); ctx.moveTo(e[0] + nx * rr - dx / l * 0.6, e[1] + ny * rr - dy / l * 0.6); ctx.lineTo(e[0] - nx * rr - dx / l * 0.6, e[1] - ny * rr - dy / l * 0.6); ctx.stroke();
    }
  }
  }
  if (!doFo) return;
  // --- forearm
  const foreCovered = sleeveLen >= 0.75;
  if (!foreCovered || sleeveLen < 1) paintSkin(skinFo, E, W, r1);
  if (L.armTattoo && !foreCovered && side === 1) drawTattoo(ctx, L.armTattoo === 'sleeve' ? 'rose' : L.armTattoo, lerp(E[0], W[0], 0.5), lerp(E[1], W[1], 0.5), 0.7);
  if (L.armTattoo === 'sleeve' && !foreCovered && side === -1) drawTattoo(ctx, 'swallow', lerp(E[0], W[0], 0.45), lerp(E[1], W[1], 0.45), 0.8);
  if (foreCovered) {
    const k = sleeveLen >= 1 ? 0.97 : 0.55;
    const w = [lerp(E[0], W[0], k), lerp(E[1], W[1], k)];
    const sl = limbPath(E[0], E[1], r1 + loose * 0.9, w[0], w[1], r2 + loose * (O.wideSleeve ? 2.2 : 0.75), 0.3);
    paintCloth(sl, E, w, r1 + loose);
    // elbow folds
    const bendAmt = Math.abs(Math.atan2(E[1] - S[1], E[0] - S[0]) - Math.atan2(W[1] - E[1], W[0] - E[0]));
    if (bendAmt > 0.5) {
      ctx.strokeStyle = rgba(deep(sleeveCol, 0.6), 0.55); ctx.lineWidth = 0.25; ctx.beginPath();
      for (let i = 0; i < 2; i++) { const u = 0.1 + i * 0.12; const x = lerp(E[0], W[0], u), y = lerp(E[1], W[1], u); ctx.moveTo(x - 0.9, y - 0.4); ctx.quadraticCurveTo(x, y + 0.6, x + 0.9, y - 0.2); }
      ctx.stroke();
    }
    // cuff
    if (sleeveLen >= 1) {
      const dx = W[0] - E[0], dy = W[1] - E[1], l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l;
      const c = [lerp(E[0], W[0], 0.9), lerp(E[1], W[1], 0.9)];
      const cr = r2 + loose * (O.wideSleeve ? 2.2 : 0.75);
      ctx.fillStyle = O.cuffCol || deep(sleeveCol, 0.15);
      ctx.beginPath(); ctx.moveTo(c[0] - uy * cr, c[1] + ux * cr); ctx.lineTo(c[0] + uy * cr, c[1] - ux * cr); ctx.lineTo(c[0] + uy * cr + ux * 1.3, c[1] - ux * cr + uy * 1.3); ctx.lineTo(c[0] - uy * cr + ux * 1.3, c[1] + ux * cr + uy * 1.3); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = rgba(deep(sleeveCol, 0.7), 0.8); ctx.lineWidth = 0.22; ctx.stroke();
      if (O.shirtCuff) { ctx.fillStyle = '#f4f1ea'; ctx.beginPath(); ctx.moveTo(W[0] - uy * r2 * 1.1, W[1] + ux * r2 * 1.1); ctx.lineTo(W[0] + uy * r2 * 1.1, W[1] - ux * r2 * 1.1); ctx.lineTo(W[0] + uy * r2 * 1.1 + ux * 0.9, W[1] - ux * r2 * 1.1 + uy * 0.9); ctx.lineTo(W[0] - uy * r2 * 1.1 + ux * 0.9, W[1] + ux * r2 * 1.1 + uy * 0.9); ctx.fill(); }
    }
  }
  // bracelet / watch
  if (L.watch && side === -1) drawWatch(ctx, E, W, r2, L.watch);
  if (L.bracelet && side === 1) drawBangle(ctx, E, W, r2, L.bracelet);
}

function drawWatch(ctx, E, W, r, col) {
  const dx = W[0] - E[0], dy = W[1] - E[1], l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l;
  const cx = W[0] - ux * 1.4, cy = W[1] - uy * 1.4;
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(Math.atan2(uy, ux));
  ctx.fillStyle = '#2a2a30'; ctx.fillRect(-0.7, -r * 1.05, 1.4, r * 2.1);
  ctx.fillStyle = col; ctx.beginPath(); ctx.arc(0, 0, r * 0.75, 0, TAU); ctx.fill();
  ctx.fillStyle = '#f4f6f8'; ctx.beginPath(); ctx.arc(0, 0, r * 0.55, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#333'; ctx.lineWidth = 0.1; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(r * 0.4, 0); ctx.moveTo(0, 0); ctx.lineTo(0, -r * 0.3); ctx.stroke();
  ctx.restore();
}
function drawBangle(ctx, E, W, r, col) {
  const dx = W[0] - E[0], dy = W[1] - E[1], l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l;
  for (let k = 0; k < 2; k++) {
    const cx = W[0] - ux * (1.0 + k * 0.7), cy = W[1] - uy * (1.0 + k * 0.7);
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(Math.atan2(uy, ux));
    ctx.strokeStyle = col; ctx.lineWidth = 0.45; ctx.beginPath(); ctx.ellipse(0, 0, 0.35, r * 1.1, 0, 0, TAU); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 0.12; ctx.beginPath(); ctx.ellipse(0, 0, 0.35, r * 1.1, 0, -2, -0.6); ctx.stroke();
    ctx.restore();
  }
}

/** Hand. Draws in a local frame: +y from wrist towards fingertips. Returns the grip point (for props). */
export function drawHand(ctx, L, sk, arm, p, drawCup) {
  const { E, W, side } = arm;
  let dx = W[0] - E[0], dy = W[1] - E[1];
  const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
  const ang = Math.atan2(dy, dx) + arm.wrist * side;
  const type = arm.hand || 'relaxed';
  const persp = 1 + clamp(arm.z, -1, 1) * 0.16;
  const s = L.handS * persp;
  const m = -side * (dy < -0.35 ? -1 : 1);
  ctx.save();
  ctx.translate(W[0], W[1]);
  ctx.rotate(ang - Math.PI / 2);
  ctx.scale(s * m, s);
  const skin = L.skin, hi = L.skinHi, lo = L.skinShadow;
  const fill = (path) => {
    const g = ctx.createLinearGradient(-1.6 * m, -1, 1.6 * m, 1);
    g.addColorStop(0, hi); g.addColorStop(0.5, skin); g.addColorStop(1, lo);
    ctx.fillStyle = g; ctx.fill(path); ctx.strokeStyle = L.skinLine; ctx.lineWidth = 0.22 / s; ctx.stroke(path);
  };
  const finger = (x, y, a, len, w, curl = 0) => {
    const ex = x + Math.sin(a) * len, ey = y + Math.cos(a) * len;
    const path = new Path2D();
    const mx = (x + ex) / 2 + Math.cos(a) * curl, my = (y + ey) / 2 - Math.sin(a) * curl;
    const nx = Math.cos(a) * w, ny = -Math.sin(a) * w;
    path.moveTo(x + nx, y + ny);
    path.quadraticCurveTo(mx + nx, my + ny, ex + nx * 0.85, ey + ny * 0.85);
    path.arc(ex, ey, w * 0.85, -a, -a + Math.PI, false);
    path.quadraticCurveTo(mx - nx, my - ny, x - nx, y - ny);
    path.closePath();
    fill(path);
    // nail
    ctx.fillStyle = L.nails || rgba(shade(skin, 0.4), 0.8);
    ctx.beginPath(); ctx.ellipse(ex - Math.sin(a) * w * 0.35, ey - Math.cos(a) * w * 0.35, w * 0.55, w * 0.7, -a, 0, TAU); ctx.fill();
    // knuckle crease
    ctx.strokeStyle = rgba(lo, 0.4); ctx.lineWidth = 0.1;
    ctx.beginPath(); const kx = x + Math.sin(a) * len * 0.5, ky = y + Math.cos(a) * len * 0.5; ctx.moveTo(kx - nx * 0.6, ky - ny * 0.6); ctx.lineTo(kx + nx * 0.6, ky + ny * 0.6); ctx.stroke();
  };
  const palm = (w = 1.55, len = 3.0) => {
    const path = new Path2D();
    path.moveTo(-w * 0.85, 0);
    path.bezierCurveTo(-w * 1.05, len * 0.4, -w * 1.05, len * 0.85, -w * 0.8, len);
    path.lineTo(w * 0.85, len);
    path.bezierCurveTo(w * 1.1, len * 0.8, w * 1.0, len * 0.35, w * 0.8, 0);
    path.closePath();
    fill(path);
  };
  const thumb = (a, len = 2.4, curl = 0.3) => finger(1.3, 0.9, a, len, 0.55, curl);
  let grip = [W[0], W[1]];
  switch (type) {
    case 'open':
      palm();
      [-0.35, -0.12, 0.1, 0.3].forEach((a, i) => finger(-1.1 + i * 0.73, 2.8, a, [2.6, 3.1, 3.0, 2.4][i], 0.43));
      thumb(1.05, 2.4, -0.2);
      ctx.strokeStyle = rgba(lo, 0.35); ctx.lineWidth = 0.1; ctx.beginPath(); ctx.moveTo(-1, 1.6); ctx.quadraticCurveTo(0, 1.2, 1.1, 2.2); ctx.moveTo(-1.1, 2.2); ctx.quadraticCurveTo(0, 2.0, 1.1, 2.6); ctx.stroke();
      break;
    case 'flat':
      palm();
      [-0.03, 0, 0.02, 0.05].forEach((a, i) => finger(-1.1 + i * 0.73, 2.8, a, [2.6, 3.0, 2.9, 2.3][i], 0.42));
      thumb(0.4, 2.2, 0);
      break;
    case 'fist': case 'point': case 'thumb': {
      const path = new Path2D(); path.roundRect(-1.55, 0, 3.1, 3.6, 1.1); fill(path);
      ctx.strokeStyle = rgba(lo, 0.55); ctx.lineWidth = 0.12; ctx.beginPath();
      for (let i = 0; i < (type === 'point' ? 3 : 4); i++) { const x = -1.1 + (i + (type === 'point' ? 1 : 0)) * 0.73; ctx.moveTo(x - 0.33, 3.0); ctx.quadraticCurveTo(x, 3.5, x + 0.33, 3.0); ctx.moveTo(x + 0.36, 2.0); ctx.lineTo(x + 0.36, 3.4); }
      ctx.stroke();
      if (type === 'point') finger(-1.1, 2.9, -0.05, 3.4, 0.44);
      if (type === 'thumb') finger(0.9, 0.9, Math.PI, 2.6, 0.55, 0.2);
      else thumb(2.4, 1.9, 0.5);
      break;
    }
    case 'cup':
      if (drawCup) grip = drawCup(ctx, s, m);
      { const path = new Path2D(); path.roundRect(-1.5, 0, 3.0, 2.4, 1.0); fill(path); }
      [0, 1, 2, 3].forEach((i) => finger(-1.15 + i * 0.75, 2.0, -0.6, 2.0 - Math.abs(i - 1.5) * 0.2, 0.42, -0.3));
      thumb(-0.9, 2.0, 0.2);
      break;
    default: // relaxed
      palm();
      [-0.12, -0.04, 0.04, 0.14].forEach((a, i) => finger(-1.1 + i * 0.73, 2.8, a, [2.2, 2.6, 2.5, 2.0][i], 0.43, 0.25));
      thumb(0.75, 2.2, 0.3);
  }
  if (L.ring && side === -1) { ctx.fillStyle = L.ring; ctx.fillRect(0.05, 3.4, 0.7, 0.45); }
  ctx.restore();
  return grip;
}

// ------------------------------------------------------------------ legs
export function drawLegs(ctx, L, sk, p) {
  const O = L.outfit;
  const legCol = O.legs || '#3a3f55';
  const isSkirt = O.legType === 'skirt' || O.legType === 'gown';
  const order = [-1, 1].sort((a, b) => sk.legs[a].z - sk.legs[b].z);
  for (const s of order) {
    const { H, K, A } = sk.legs[s];
    const rT = L.legR, rK = L.legR * 0.72, rA = L.legR * 0.5;
    const skinLeg = isSkirt || O.legType === 'shorts';
    // shin + thigh
    const paint = (path, a, b, r, cloth) => {
      if (cloth) ctx.fillStyle = crossGrad(ctx, a[0], a[1], b[0], b[1], r, shade(legCol, 0.15), legCol, deep(legCol, 0.45));
      else ctx.fillStyle = crossGrad(ctx, a[0], a[1], b[0], b[1], r, L.legHi || L.skinHi, L.legSkin || L.skin, L.legLo || L.skinShadow);
      ctx.fill(path);
      if (cloth && L.legPattern) { ctx.fillStyle = L.legPattern; ctx.globalAlpha = 0.9; ctx.fill(path); ctx.globalAlpha = 1; }
      ctx.strokeStyle = cloth ? rgba(deep(legCol, 0.7), 0.9) : L.skinLine; ctx.lineWidth = 0.3; ctx.stroke(path);
    };
    const thigh = limbPath(H[0], H[1], rT + (skinLeg ? 0 : 0.4), K[0], K[1], rK + (skinLeg ? 0 : 0.5), 0.3);
    const shin = limbPath(K[0], K[1], rK + (skinLeg ? 0 : 0.5), A[0], A[1], rA + (skinLeg ? 0 : 0.8), 0.4);
    const shortsCloth = O.legType === 'shorts';
    paint(thigh, H, K, rT, !skinLeg || shortsCloth);
    paint(shin, K, A, rK, !skinLeg);
    if (shortsCloth) { const kk = [lerp(H[0], K[0], 0.7), lerp(H[1], K[1], 0.7)]; ctx.strokeStyle = rgba(deep(legCol, 0.5), 0.8); ctx.lineWidth = 0.3; ctx.beginPath(); ctx.moveTo(kk[0] - rT, kk[1]); ctx.lineTo(kk[0] + rT, kk[1]); ctx.stroke(); }
    if (!skinLeg) { // crease line
      ctx.strokeStyle = rgba(shade(legCol, 0.3), 0.35); ctx.lineWidth = 0.2;
      ctx.beginPath(); ctx.moveTo(K[0], K[1] + 1); ctx.lineTo(A[0], A[1] - 0.5); ctx.stroke();
    }
    drawShoe(ctx, L, sk, A, s);
  }
  if (isSkirt) {
    const len = O.legType === 'gown' ? sk.footY - 1 : (O.skirtLen || 22);
    const sw = 0.3 * Math.sin((p.t || 0) * 6.2) * (p.twist ? 1 : 0);
    const flare = O.legType === 'gown' ? 2.1 : 1.45;
    const path = new Path2D();
    path.moveTo(-L.hipW * 1.05, -2);
    path.bezierCurveTo(-L.hipW * 1.3, len * 0.4, -L.hipW * flare + sw, len * 0.8, -L.hipW * flare * 1.05 + sw, len);
    const N = O.legType === 'gown' ? 8 : 5;
    for (let i = 1; i <= N; i++) { const u = i / N; path.quadraticCurveTo(lerp(-L.hipW * flare, L.hipW * flare, u - 0.5 / N) + sw, len + 1.2, lerp(-L.hipW * flare, L.hipW * flare, u) * 1.05 + sw, len); }
    path.bezierCurveTo(L.hipW * flare + sw, len * 0.8, L.hipW * 1.3, len * 0.4, L.hipW * 1.05, -2);
    path.closePath();
    const sc = O.skirtCol || legCol;
    const g = ctx.createLinearGradient(-L.hipW * 2, 0, L.hipW * 2, 0);
    g.addColorStop(0, shade(sc, 0.15)); g.addColorStop(0.5, sc); g.addColorStop(1, deep(sc, 0.45));
    ctx.fillStyle = g; ctx.fill(path);
    if (L.skirtPattern) { ctx.fillStyle = L.skirtPattern; ctx.fill(path); ctx.fillStyle = g; ctx.globalAlpha = 0.35; ctx.fill(path); ctx.globalAlpha = 1; }
    ctx.strokeStyle = rgba(deep(sc, 0.6), 0.5); ctx.lineWidth = 0.3; ctx.beginPath();
    for (let i = 1; i < N; i++) { const u = i / N; ctx.moveTo(lerp(-L.hipW, L.hipW, u) * 0.9, 2); ctx.quadraticCurveTo(lerp(-L.hipW, L.hipW, u) * 1.2, len * 0.5, lerp(-L.hipW * flare, L.hipW * flare, u) + sw, len); }
    ctx.stroke();
    ctx.strokeStyle = rgba(deep(sc, 0.7), 0.9); ctx.stroke(path);
  } else {
    // belt
    ctx.fillStyle = O.belt || '#2a1d18'; ctx.fillRect(-L.hipW * 1.05, -1.5, L.hipW * 2.1, 2);
    ctx.fillStyle = '#d8b86a'; ctx.fillRect(-1, -1.6, 2, 2.2);
    ctx.fillStyle = deep(legCol, 0.2); ctx.beginPath(); ctx.moveTo(-L.hipW * 1.05, 0.5); ctx.lineTo(L.hipW * 1.05, 0.5); ctx.lineTo(L.hipW * 0.9, 5); ctx.lineTo(0, 6); ctx.lineTo(-L.hipW * 0.9, 5); ctx.closePath();
    ctx.fill();
    ctx.fillStyle = crossGrad(ctx, -L.hipW, 0, L.hipW, 0, L.hipW, shade(legCol, 0.12), legCol, deep(legCol, 0.4)); ctx.fill();
    if (L.legPattern) { ctx.fillStyle = L.legPattern; ctx.fill(); }
  }
}

function drawShoe(ctx, L, sk, A, s) {
  const col = L.outfit.shoes || '#2a1b14';
  const side = Math.abs(sk.st) > 0.25 ? Math.sign(sk.st) : 0;
  ctx.save();
  ctx.translate(A[0], A[1]);
  const path = new Path2D();
  if (side) {
    const len = 4.6;
    path.moveTo(-side * 1.6, -1.4);
    path.bezierCurveTo(side * 0.5, -1.8, side * len * 0.6, -0.8, side * len, 0.6);
    path.quadraticCurveTo(side * len * 1.05, 1.8, side * len * 0.6, 1.8);
    path.lineTo(-side * 1.7, 1.8);
    path.quadraticCurveTo(-side * 2.1, 0.2, -side * 1.6, -1.4);
  } else {
    path.moveTo(-1.6, -1.2);
    path.bezierCurveTo(-2.3, 0, -2.2 - s * 0.3, 1.6, -1.2 + s * 0.4, 2.0);
    path.lineTo(1.2 + s * 0.4, 2.0);
    path.bezierCurveTo(2.2 + s * 0.3, 1.6, 2.3, 0, 1.6, -1.2);
    path.closePath();
  }
  const g = ctx.createLinearGradient(0, -1.5, 0, 2);
  g.addColorStop(0, shade(col, 0.25)); g.addColorStop(0.6, col); g.addColorStop(1, deep(col, 0.5));
  ctx.fillStyle = g; ctx.fill(path);
  ctx.strokeStyle = rgba(deep(col, 0.8), 0.9); ctx.lineWidth = 0.25; ctx.stroke(path);
  // sole
  ctx.fillStyle = L.outfit.sole || deep(col, 0.6);
  ctx.fillRect(side ? -2 : -2.1, 1.6, side ? 6.8 * (side > 0 ? 1 : -1) + (side < 0 ? 4 : 0) : 4.2, 0.55);
  // shine
  ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.ellipse(side * 2 - 0.3, -0.2, 0.9, 0.35, -0.3, 0, TAU); ctx.fill();
  ctx.restore();
}
