// YaY – accessories & props: hats, glasses, eye patch, monocle, earrings, necklaces, headphones, pipe, scarf,
// crowns and the leather dice cup (with spilling dice).
// SPDX-License-Identifier: GPL-3.0-or-later
import { TAU, clamp, lerp, rgba, shade, deep, mix } from './util.js';
import { spline } from './face.js';

const gold = (ctx, x0, y0, x1, y1) => {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, '#fff3b0'); g.addColorStop(0.3, '#e9c45a'); g.addColorStop(0.6, '#b8862a'); g.addColorStop(1, '#f6d77a');
  return g;
};
function grad3(ctx, x0, y0, x1, y1, col, k = 0.3) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, shade(col, k)); g.addColorStop(0.5, col); g.addColorStop(1, deep(col, 0.45));
  return g;
}
function line(ctx, col, w) { ctx.strokeStyle = col; ctx.lineWidth = w; }

// ------------------------------------------------------------------ hats (head-local)
export function drawHatBack(ctx, L, F, p) {
  const H = L.hat; if (!H) return;
  const { hw, hh } = F;
  const sx = F.sy * hw * 0.12;
  if (H.type === 'cowboy' || H.type === 'sunhat' || H.type === 'fedora' || H.type === 'panama') {
    const rx = hw * (H.type === 'sunhat' ? 2.3 : H.type === 'cowboy' ? 1.95 : 1.6), ry = hh * 0.3;
    const y = -hh * (H.type === 'sunhat' ? 0.55 : 0.58);
    ctx.fillStyle = deep(H.color || '#888888', 0.35);
    ctx.beginPath(); ctx.ellipse(sx, y, rx, ry, 0, Math.PI, TAU); ctx.fill();
  }
}

export function drawHat(ctx, L, F, p) {
  const H = L.hat; if (!H) return;
  const { hw, hh } = F;
  const sx = F.sy * hw * 0.12;
  const col = H.color || '#e8c45a';
  const dk = deep(col, 0.6);
  ctx.save();
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const shadowOnFace = (path) => { ctx.save(); ctx.clip(L._headPath); ctx.translate(0, hh * 0.12); ctx.fillStyle = 'rgba(15,0,10,0.3)'; ctx.fill(path); ctx.restore(); };
  switch (H.type) {
    case 'fedora': case 'panama': {
      const by = -hh * 0.58, rx = hw * 1.6, ry = hh * 0.3;
      const brim = new Path2D(); brim.ellipse(sx, by, rx, ry, 0, 0, Math.PI);
      brim.bezierCurveTo(-rx * 0.7 + sx, by + ry * 0.1, rx * 0.7 + sx, by + ry * 0.1, rx + sx, by);
      shadowOnFace(brim);
      const crown = new Path2D();
      crown.moveTo(-hw * 1.02 + sx, by + 0.4);
      crown.bezierCurveTo(-hw * 1.05 + sx, -hh * 1.3, -hw * 0.6 + sx, -hh * 1.62, -hw * 0.1 + sx, -hh * 1.48);
      crown.quadraticCurveTo(sx, -hh * 1.38, hw * 0.1 + sx, -hh * 1.48);
      crown.bezierCurveTo(hw * 0.6 + sx, -hh * 1.62, hw * 1.05 + sx, -hh * 1.3, hw * 1.02 + sx, by + 0.4);
      crown.closePath();
      ctx.fillStyle = grad3(ctx, -hw + sx, 0, hw + sx, 0, col, 0.25); ctx.fill(crown);
      if (H.type === 'panama') { ctx.save(); ctx.clip(crown); line(ctx, rgba(dk, 0.25), 0.12); ctx.beginPath(); for (let y = -hh * 1.7; y < by; y += 0.6) { ctx.moveTo(-hw * 1.2, y); ctx.lineTo(hw * 1.2, y + 0.3); } ctx.stroke(); ctx.restore(); }
      // pinch dents
      line(ctx, rgba(dk, 0.5), 0.3); ctx.beginPath(); ctx.moveTo(-hw * 0.3 + sx, -hh * 1.45); ctx.quadraticCurveTo(-hw * 0.4 + sx, -hh * 1.15, -hw * 0.25 + sx, -hh * 0.95); ctx.moveTo(hw * 0.3 + sx, -hh * 1.45); ctx.quadraticCurveTo(hw * 0.4 + sx, -hh * 1.15, hw * 0.25 + sx, -hh * 0.95); ctx.stroke();
      line(ctx, rgba(dk, 0.9), 0.3); ctx.stroke(crown);
      // band
      const band = new Path2D(); band.moveTo(-hw * 1.03 + sx, by - hh * 0.22); band.quadraticCurveTo(sx, by - hh * 0.12, hw * 1.03 + sx, by - hh * 0.22); band.lineTo(hw * 1.03 + sx, by + 0.3); band.quadraticCurveTo(sx, by + hh * 0.12, -hw * 1.03 + sx, by + 0.3); band.closePath();
      ctx.fillStyle = H.band || '#2a1a16'; ctx.fill(band);
      if (H.feather) { ctx.fillStyle = H.feather; ctx.beginPath(); ctx.moveTo(hw * 0.7 + sx, by - 0.5); ctx.quadraticCurveTo(hw * 1.4 + sx, -hh * 1.4, hw * 1.1 + sx, -hh * 1.6); ctx.quadraticCurveTo(hw * 0.95 + sx, -hh * 1.0, hw * 0.6 + sx, by - 0.5); ctx.fill(); }
      // brim front
      ctx.fillStyle = grad3(ctx, sx, by - ry, sx, by + ry, col, 0.15); ctx.fill(brim);
      line(ctx, rgba(dk, 0.9), 0.3); ctx.stroke(brim);
      line(ctx, rgba('#ffffff', 0.25), 0.25); ctx.beginPath(); ctx.ellipse(sx, by, rx * 0.97, ry * 0.85, 0, 0.3, 2.8); ctx.stroke();
      break;
    }
    case 'cowboy': {
      const by = -hh * 0.6, rx = hw * 1.95, ry = hh * 0.32;
      const brim = new Path2D();
      brim.moveTo(-rx + sx, by - hh * 0.35);
      brim.quadraticCurveTo(-rx * 0.9 + sx, by + ry * 0.9, sx, by + ry);
      brim.quadraticCurveTo(rx * 0.9 + sx, by + ry * 0.9, rx + sx, by - hh * 0.35);
      brim.quadraticCurveTo(rx * 0.7 + sx, by + ry * 0.2, sx, by + ry * 0.3);
      brim.quadraticCurveTo(-rx * 0.7 + sx, by + ry * 0.2, -rx + sx, by - hh * 0.35);
      shadowOnFace(brim);
      const crown = new Path2D();
      crown.moveTo(-hw * 0.98 + sx, by + 0.3);
      crown.bezierCurveTo(-hw * 1.1 + sx, -hh * 1.4, -hw * 0.6 + sx, -hh * 1.55, sx, -hh * 1.35);
      crown.bezierCurveTo(hw * 0.6 + sx, -hh * 1.55, hw * 1.1 + sx, -hh * 1.4, hw * 0.98 + sx, by + 0.3);
      crown.closePath();
      ctx.fillStyle = grad3(ctx, -hw + sx, 0, hw + sx, 0, col, 0.25); ctx.fill(crown); line(ctx, rgba(dk, 0.9), 0.3); ctx.stroke(crown);
      ctx.fillStyle = H.band || '#3a2216'; ctx.fillRect(-hw * 1.0 + sx, by - hh * 0.2, hw * 2.0, hh * 0.18);
      ctx.fillStyle = '#d8d8d8'; ctx.beginPath(); ctx.arc(sx + hw * 0.3, by - hh * 0.11, 0.5, 0, TAU); ctx.fill();
      ctx.fillStyle = grad3(ctx, sx, by - ry, sx, by + ry, col, 0.15); ctx.fill(brim); line(ctx, rgba(dk, 0.9), 0.3); ctx.stroke(brim);
      break;
    }
    case 'tophat': {
      const by = -hh * 0.62;
      const crown = new Path2D(); crown.moveTo(-hw * 0.9 + sx, by); crown.lineTo(-hw * 1.0 + sx, -hh * 2.35); crown.quadraticCurveTo(sx, -hh * 2.5, hw * 1.0 + sx, -hh * 2.35); crown.lineTo(hw * 0.9 + sx, by); crown.closePath();
      ctx.fillStyle = grad3(ctx, -hw + sx, 0, hw + sx, 0, col, 0.35); ctx.fill(crown); line(ctx, rgba(dk, 0.9), 0.3); ctx.stroke(crown);
      ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(-hw * 0.6 + sx, -hh * 2.2, hw * 0.25, hh * 1.4);
      ctx.fillStyle = H.band || '#7a1c2a'; ctx.fillRect(-hw * 0.92 + sx, by - hh * 0.35, hw * 1.84, hh * 0.25);
      if (H.dice) drawMiniDie(ctx, hw * 0.55 + sx, by - hh * 0.23, 1.0, 5, '#fffaf0', '#111');
      const brim = new Path2D(); brim.ellipse(sx, by, hw * 1.4, hh * 0.16, 0, 0, TAU);
      shadowOnFace(brim);
      ctx.fillStyle = grad3(ctx, sx, by - 1, sx, by + 1, col, 0.2); ctx.fill(brim); line(ctx, rgba(dk, 0.9), 0.3); ctx.stroke(brim);
      ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.beginPath(); ctx.ellipse(sx, by - 0.2, hw * 0.9, hh * 0.06, 0, Math.PI, TAU); ctx.fill();
      break;
    }
    case 'beret': {
      const path = new Path2D(); path.ellipse(sx + hw * 0.25, -hh * 0.92, hw * 1.25, hh * 0.42, -0.18, 0, TAU);
      shadowOnFace(path);
      ctx.fillStyle = grad3(ctx, -hw, -hh * 1.3, hw, -hh * 0.6, col, 0.25); ctx.fill(path); line(ctx, rgba(dk, 0.9), 0.3); ctx.stroke(path);
      ctx.fillStyle = deep(col, 0.2); ctx.beginPath(); ctx.ellipse(sx, -hh * 0.62, hw * 0.98, hh * 0.08, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(sx + hw * 0.15, -hh * 1.42, 0.8, 1.2, 0.3); ctx.fill();
      break;
    }
    case 'cap': case 'capback': {
      const dome = new Path2D();
      dome.moveTo(-hw * 1.02 + sx, -hh * 0.42);
      dome.bezierCurveTo(-hw * 1.1 + sx, -hh * 1.35, hw * 1.1 + sx, -hh * 1.35, hw * 1.02 + sx, -hh * 0.42);
      dome.quadraticCurveTo(sx, -hh * 0.6, -hw * 1.02 + sx, -hh * 0.42);
      shadowOnFace(dome);
      ctx.fillStyle = grad3(ctx, -hw + sx, -hh, hw + sx, 0, col, 0.3); ctx.fill(dome);
      line(ctx, rgba(dk, 0.5), 0.2); ctx.beginPath(); ctx.moveTo(sx, -hh * 1.12); ctx.quadraticCurveTo(-hw * 0.45 + sx, -hh * 0.85, -hw * 0.6 + sx, -hh * 0.5); ctx.moveTo(sx, -hh * 1.12); ctx.quadraticCurveTo(hw * 0.45 + sx, -hh * 0.85, hw * 0.6 + sx, -hh * 0.5); ctx.stroke();
      line(ctx, rgba(dk, 0.9), 0.3); ctx.stroke(dome);
      ctx.fillStyle = shade(col, 0.2); ctx.beginPath(); ctx.arc(sx, -hh * 1.12, 0.5, 0, TAU); ctx.fill();
      if (H.type === 'cap') {
        const vis = new Path2D(); vis.moveTo(-hw * 0.9 + sx * 2, -hh * 0.5); vis.quadraticCurveTo(sx * 2, -hh * 0.15, hw * 0.9 + sx * 2, -hh * 0.5); vis.quadraticCurveTo(sx * 2, -hh * 0.62, -hw * 0.9 + sx * 2, -hh * 0.5);
        shadowOnFace(vis);
        ctx.fillStyle = H.visor || deep(col, 0.15); ctx.fill(vis); line(ctx, rgba(dk, 0.9), 0.3); ctx.stroke(vis);
        if (H.logo) { ctx.fillStyle = H.logo; ctx.font = `bold ${hh * 0.3}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.fillText(H.text || 'Y', sx, -hh * 0.72); }
      } else {
        ctx.fillStyle = deep(col, 0.3); ctx.beginPath(); ctx.roundRect(-hw * 0.3 + sx, -hh * 0.72, hw * 0.6, hh * 0.18, 0.5); ctx.fill();
        ctx.fillStyle = '#ddd'; ctx.fillRect(sx - 0.4, -hh * 0.7, 0.8, hh * 0.12);
      }
      break;
    }
    case 'beanie': {
      const dome = new Path2D(); dome.moveTo(-hw * 1.08 + sx, -hh * 0.3); dome.bezierCurveTo(-hw * 1.15 + sx, -hh * 1.6, hw * 1.15 + sx, -hh * 1.6, hw * 1.08 + sx, -hh * 0.3); dome.closePath();
      shadowOnFace(dome);
      ctx.fillStyle = grad3(ctx, -hw + sx, -hh, hw + sx, 0, col, 0.25); ctx.fill(dome);
      ctx.save(); ctx.clip(dome); line(ctx, rgba(dk, 0.35), 0.25); ctx.beginPath(); for (let x = -hw * 1.2; x < hw * 1.2; x += 0.9) { ctx.moveTo(x + sx, -hh * 0.3); ctx.quadraticCurveTo(x * 0.7 + sx, -hh * 1.0, x * 0.2 + sx, -hh * 1.45); } ctx.stroke(); ctx.restore();
      line(ctx, rgba(dk, 0.9), 0.3); ctx.stroke(dome);
      const cuff = new Path2D(); cuff.roundRect(-hw * 1.12 + sx, -hh * 0.58, hw * 2.24, hh * 0.34, 1.2);
      ctx.fillStyle = grad3(ctx, sx, -hh * 0.6, sx, -hh * 0.25, shade(col, -0.05), 0.2); ctx.fill(cuff); line(ctx, rgba(dk, 0.8), 0.25); ctx.stroke(cuff);
      if (H.pom) { ctx.fillStyle = H.pom; ctx.beginPath(); ctx.arc(sx, -hh * 1.45, hw * 0.33, 0, TAU); ctx.fill(); line(ctx, rgba(deep(H.pom, 0.5), 0.6), 0.2); ctx.stroke(); }
      break;
    }
    case 'sunhat': {
      const by = -hh * 0.55, rx = hw * 2.3, ry = hh * 0.42;
      const brim = new Path2D(); brim.ellipse(sx, by, rx, ry, 0, 0, Math.PI); brim.bezierCurveTo(-rx * 0.6 + sx, by + ry * 0.2, rx * 0.6 + sx, by + ry * 0.2, rx + sx, by);
      shadowOnFace(brim);
      const crown = new Path2D(); crown.moveTo(-hw * 1.02 + sx, by + 0.3); crown.bezierCurveTo(-hw * 1.05 + sx, -hh * 1.45, hw * 1.05 + sx, -hh * 1.45, hw * 1.02 + sx, by + 0.3); crown.closePath();
      ctx.fillStyle = grad3(ctx, -hw, 0, hw, 0, col, 0.25); ctx.fill(crown);
      ctx.save(); ctx.clip(crown); line(ctx, rgba(dk, 0.25), 0.12); ctx.beginPath(); for (let y = -hh * 1.5; y < by; y += 0.55) { ctx.moveTo(-hw * 1.2, y); ctx.lineTo(hw * 1.2, y); } ctx.stroke(); ctx.restore();
      line(ctx, rgba(dk, 0.8), 0.3); ctx.stroke(crown);
      ctx.fillStyle = H.band || '#e0607a'; ctx.fillRect(-hw * 1.02 + sx, by - hh * 0.22, hw * 2.04, hh * 0.2);
      if (H.flower) { for (let k = 0; k < 5; k++) { const a = k / 5 * TAU; ctx.fillStyle = H.flower; ctx.beginPath(); ctx.ellipse(hw * 0.75 + sx + Math.cos(a) * 0.9, by - hh * 0.15 + Math.sin(a) * 0.9, 0.8, 0.5, a, 0, TAU); ctx.fill(); } ctx.fillStyle = '#ffd84a'; ctx.beginPath(); ctx.arc(hw * 0.75 + sx, by - hh * 0.15, 0.45, 0, TAU); ctx.fill(); }
      ctx.fillStyle = grad3(ctx, sx, by - ry, sx, by + ry, col, 0.15); ctx.fill(brim);
      ctx.save(); ctx.clip(brim); line(ctx, rgba(dk, 0.2), 0.12); ctx.beginPath(); for (let k = 0; k < 6; k++) ctx.ellipse(sx, by, rx * (0.55 + k * 0.08), ry * (0.55 + k * 0.08), 0, 0, Math.PI); ctx.stroke(); ctx.restore();
      line(ctx, rgba(dk, 0.8), 0.3); ctx.stroke(brim);
      break;
    }
    case 'tricorn': {
      const by = -hh * 0.6;
      const path = new Path2D();
      path.moveTo(-hw * 2.0 + sx, by - hh * 0.55);
      path.quadraticCurveTo(-hw * 1.0 + sx, -hh * 1.9, sx, -hh * 1.65);
      path.quadraticCurveTo(hw * 1.0 + sx, -hh * 1.9, hw * 2.0 + sx, by - hh * 0.55);
      path.quadraticCurveTo(hw * 1.2 + sx, by + hh * 0.05, sx, by + hh * 0.28);
      path.quadraticCurveTo(-hw * 1.2 + sx, by + hh * 0.05, -hw * 2.0 + sx, by - hh * 0.55);
      path.closePath();
      shadowOnFace(path);
      ctx.fillStyle = grad3(ctx, -hw * 2, -hh * 1.6, hw * 2, by, col, 0.2); ctx.fill(path);
      ctx.save(); ctx.clip(path); ctx.translate(0, 0.8); line(ctx, gold(ctx, -hw * 2, 0, hw * 2, 0), 0.9); ctx.stroke(path); ctx.restore();
      line(ctx, rgba(dk, 0.9), 0.3); ctx.stroke(path);
      // emblem: die skull
      ctx.save(); ctx.translate(sx, -hh * 1.0);
      ctx.fillStyle = '#f5efe2'; ctx.beginPath(); ctx.roundRect(-1.4, -1.4, 2.8, 2.8, 0.6); ctx.fill();
      ctx.fillStyle = '#b01e28'; for (const [a, b] of [[-0.7, -0.7], [0.7, 0.7]]) { ctx.beginPath(); ctx.arc(a, b, 0.42, 0, TAU); ctx.fill(); }
      line(ctx, '#f5efe2', 0.35); ctx.beginPath(); ctx.moveTo(-2.4, -2.0); ctx.lineTo(2.4, 2.0); ctx.moveTo(2.4, -2.0); ctx.lineTo(-2.4, 2.0); ctx.stroke();
      ctx.restore();
      if (H.feather) { ctx.fillStyle = H.feather; ctx.beginPath(); ctx.moveTo(hw * 1.0 + sx, -hh * 1.3); ctx.bezierCurveTo(hw * 2.3 + sx, -hh * 2.6, hw * 3.0 + sx, -hh * 1.6, hw * 2.6 + sx, -hh * 1.2); ctx.bezierCurveTo(hw * 2.2 + sx, -hh * 1.7, hw * 1.6 + sx, -hh * 1.6, hw * 1.0 + sx, -hh * 1.3); ctx.fill(); line(ctx, rgba('#000', 0.3), 0.15); ctx.beginPath(); ctx.moveTo(hw * 1.0 + sx, -hh * 1.3); ctx.quadraticCurveTo(hw * 2.2 + sx, -hh * 2.1, hw * 2.75 + sx, -hh * 1.45); ctx.stroke(); }
      break;
    }
    case 'crown': case 'tiara': {
      const big = H.type === 'crown';
      const by = -hh * (big ? 0.72 : 0.78), top = -hh * (big ? 1.55 : 1.15), w = hw * (big ? 1.05 : 0.8);
      const path = new Path2D();
      path.moveTo(-w + sx, by);
      const pts = big ? 5 : 5;
      for (let i = 0; i <= pts * 2; i++) {
        const u = i / (pts * 2);
        const x = lerp(-w, w, u) + sx;
        const y = i % 2 === 0 ? top + (big ? 0 : Math.abs(u - 0.5) * hh * 0.5) : by - hh * (big ? 0.3 : 0.12);
        path.lineTo(x, y);
      }
      path.lineTo(w + sx, by); path.quadraticCurveTo(sx, by + hh * 0.12, -w + sx, by); path.closePath();
      ctx.fillStyle = gold(ctx, -w, top, w, by); ctx.fill(path); line(ctx, '#7a5410', 0.25); ctx.stroke(path);
      if (big) {
        ctx.fillStyle = '#6a1530'; ctx.beginPath(); ctx.moveTo(-w * 0.9 + sx, by - hh * 0.15); ctx.quadraticCurveTo(sx, -hh * 1.25, w * 0.9 + sx, by - hh * 0.15); ctx.lineTo(w * 0.9 + sx, by - hh * 0.3); ctx.quadraticCurveTo(sx, -hh * 1.45, -w * 0.9 + sx, by - hh * 0.3); ctx.fill();
        ctx.fillStyle = gold(ctx, -w, by - 1, w, by + 1); ctx.fillRect(-w + sx, by - hh * 0.2, w * 2, hh * 0.18);
        drawMiniDie(ctx, sx, top - 1.6, 1.8, 6, '#ffffff', '#c01a2a', 0.2);
      }
      for (let i = 0; i < 5; i++) { const x = lerp(-w * 0.7, w * 0.7, i / 4) + sx; ctx.fillStyle = ['#d01e3a', '#2a7ae0', '#22b07a', '#2a7ae0', '#d01e3a'][i]; ctx.beginPath(); ctx.arc(x, by - hh * 0.11, big ? 0.55 : 0.35, 0, TAU); ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.beginPath(); ctx.arc(x - 0.15, by - hh * 0.13, 0.15, 0, TAU); ctx.fill(); }
      break;
    }
    case 'flowers': {
      const cols = H.colors || ['#f3f0ff', '#ffd94a', '#ff8fb1', '#b38cff'];
      for (let i = 0; i < 11; i++) {
        const u = i / 10, a = Math.PI + u * Math.PI;
        const x = Math.cos(a) * hw * 1.08 + sx, y = Math.sin(a) * hh * 0.75 - hh * 0.38;
        ctx.fillStyle = '#4f8a3a'; ctx.beginPath(); ctx.ellipse(x + 0.8, y + 0.5, 1.1, 0.45, a, 0, TAU); ctx.fill();
        const c = cols[i % cols.length];
        for (let k = 0; k < 5; k++) { const b = k / 5 * TAU + i; ctx.fillStyle = k % 2 ? c : shade(c, 0.15); ctx.beginPath(); ctx.ellipse(x + Math.cos(b) * 0.75, y + Math.sin(b) * 0.75, 0.8, 0.5, b, 0, TAU); ctx.fill(); }
        ctx.fillStyle = '#ffcc33'; ctx.beginPath(); ctx.arc(x, y, 0.38, 0, TAU); ctx.fill();
      }
      break;
    }
    case 'headband': {
      const path = new Path2D(); path.moveTo(-hw * 1.03 + sx, -hh * 0.35); path.bezierCurveTo(-hw * 0.9 + sx, -hh * 1.12, hw * 0.9 + sx, -hh * 1.12, hw * 1.03 + sx, -hh * 0.35);
      line(ctx, col, hh * 0.15); ctx.stroke(path); line(ctx, rgba('#fff', 0.3), hh * 0.04); ctx.stroke(path);
      break;
    }
  }
  ctx.restore();
}

export function drawMiniDie(ctx, x, y, s, n, face = '#fffdf6', pip = '#151515', rot = 0) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
  const g = ctx.createLinearGradient(-s, -s, s, s); g.addColorStop(0, '#ffffff'); g.addColorStop(1, mix(face, '#a0a0b0', 0.3));
  ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(-s, -s, s * 2, s * 2, s * 0.35); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = s * 0.08; ctx.stroke();
  ctx.fillStyle = pip;
  const P = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] }[n] || [[0, 0]];
  ctx.beginPath(); for (const [a, b] of P) { ctx.moveTo(a * s * 0.5 + s * 0.18, b * s * 0.5); ctx.arc(a * s * 0.5, b * s * 0.5, s * 0.18, 0, TAU); } ctx.fill();
  ctx.restore();
}

// ------------------------------------------------------------------ eyewear
export function drawEyewear(ctx, L, F, p) {
  const G = L.glasses;
  if (L.eyepatch) drawEyepatch(ctx, L, F, p);
  if (L.monocle) drawMonocle(ctx, L, F, p);
  if (!G) return;
  const [lx, ly] = F.P(-L.eyeX, L.eyeY);
  const [rx, ry] = F.P(L.eyeX, L.eyeY);
  const fl = F.fx(-0.42), fr = F.fx(0.42);
  const w = L.ew * 1.55, h = L.ew * (G.type === 'sun' || G.type === 'aviator' ? 1.25 : G.type === 'visor' ? 1.0 : 1.12);
  const col = G.color || '#222';
  ctx.save();
  ctx.lineJoin = 'round';
  const lens = (cx, cy, fx, side) => {
    const path = new Path2D();
    const W = w * fx;
    switch (G.type) {
      case 'round': path.ellipse(cx, cy + 0.15, W * 0.92, h * 0.95, 0, 0, TAU); break;
      case 'cat':
        path.moveTo(cx - side * W, cy - h * 0.1);
        path.quadraticCurveTo(cx - side * W * 0.2, cy - h * 1.0, cx + side * W * 1.15, cy - h * 1.05);
        path.quadraticCurveTo(cx + side * W * 1.0, cy + h * 0.9, cx, cy + h * 0.85);
        path.quadraticCurveTo(cx - side * W * 0.9, cy + h * 0.8, cx - side * W, cy - h * 0.1);
        break;
      case 'aviator':
        path.moveTo(cx - side * W * 0.95, cy - h * 0.75);
        path.lineTo(cx + side * W * 1.0, cy - h * 0.8);
        path.quadraticCurveTo(cx + side * W * 1.1, cy + h * 0.6, cx + side * W * 0.2, cy + h * 1.0);
        path.quadraticCurveTo(cx - side * W * 0.9, cy + h * 1.0, cx - side * W * 0.95, cy - h * 0.75);
        break;
      default: path.roundRect(cx - W, cy - h * 0.85, W * 2, h * 1.75, h * (G.type === 'sun' ? 0.5 : 0.35));
    }
    return path;
  };
  const LP = lens(lx, ly, fl, 1), RP = lens(rx, ry, fr, -1);
  const dark = G.type === 'sun' || G.type === 'aviator' || G.type === 'visor';
  if (G.type === 'visor') {
    // neon LED visor (Kingpin)
    const path = new Path2D(); path.roundRect(lx - w * fl * 1.2, ly - h * 0.8, (rx - lx) + w * (fl + fr) * 1.2, h * 1.5, h * 0.7);
    const g = ctx.createLinearGradient(lx - w, 0, rx + w, 0);
    g.addColorStop(0, '#10001a'); g.addColorStop(0.5, '#1a0530'); g.addColorStop(1, '#10001a');
    ctx.fillStyle = g; ctx.fill(path);
    ctx.save(); ctx.clip(path);
    const t = p.t || 0; const pos = (Math.sin(t * 2.2) * 0.5 + 0.5);
    const sg = ctx.createLinearGradient(lerp(lx - w, rx + w, pos) - w, 0, lerp(lx - w, rx + w, pos) + w, 0);
    sg.addColorStop(0, 'rgba(255,40,200,0)'); sg.addColorStop(0.5, 'rgba(255,60,220,0.95)'); sg.addColorStop(1, 'rgba(255,40,200,0)');
    ctx.fillStyle = sg; ctx.fillRect(lx - w * 2, ly - h * 0.25, (rx - lx) + w * 4, h * 0.5);
    ctx.restore();
    ctx.strokeStyle = '#ff3cd2'; ctx.lineWidth = 0.35; ctx.stroke(path);
    ctx.strokeStyle = 'rgba(255,120,240,0.35)'; ctx.lineWidth = 1.0; ctx.stroke(path);
    ctx.restore();
    return;
  }
  for (const [P, cx, cy] of [[LP, lx, ly], [RP, rx, ry]]) {
    if (dark) {
      const g = ctx.createLinearGradient(cx, cy - h, cx, cy + h);
      g.addColorStop(0, G.lens || '#141018'); g.addColorStop(1, shade(G.lens || '#3a2a40', 0.15));
      ctx.fillStyle = g; ctx.globalAlpha = 0.93; ctx.fill(P); ctx.globalAlpha = 1;
    } else {
      ctx.fillStyle = 'rgba(200,230,255,0.12)'; ctx.fill(P);
    }
    ctx.save(); ctx.clip(P);
    ctx.fillStyle = dark ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.28)';
    ctx.beginPath(); ctx.moveTo(cx - w * 0.9, cy - h * 0.2); ctx.lineTo(cx - w * 0.3, cy - h); ctx.lineTo(cx, cy - h); ctx.lineTo(cx - w * 0.6, cy + h * 0.1); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(cx + w * 0.1, cy + h * 0.6); ctx.lineTo(cx + w * 0.6, cy - h * 0.1); ctx.lineTo(cx + w * 0.75, cy); ctx.lineTo(cx + w * 0.3, cy + h * 0.7); ctx.closePath(); ctx.globalAlpha = 0.5; ctx.fill(); ctx.globalAlpha = 1;
    ctx.restore();
  }
  // frames
  const fw = G.thin ? 0.22 : G.type === 'aviator' ? 0.25 : 0.42;
  ctx.strokeStyle = typeof col === 'string' && col.startsWith('gold') ? gold(ctx, lx - w, ly - h, rx + w, ry + h) : col;
  ctx.lineWidth = fw;
  ctx.stroke(LP); ctx.stroke(RP);
  // bridge
  ctx.beginPath(); ctx.moveTo(lx + w * fl * 0.8, ly - h * 0.3); ctx.quadraticCurveTo((lx + rx) / 2, ly - h * 0.75, rx - w * fr * 0.8, ry - h * 0.3); ctx.stroke();
  if (G.type === 'aviator') { ctx.beginPath(); ctx.moveTo(lx + w * fl * 0.9, ly - h * 0.75); ctx.lineTo(rx - w * fr * 0.9, ry - h * 0.75); ctx.stroke(); }
  // temples towards the ears
  ctx.beginPath();
  if (F.sy < 0.3) { ctx.moveTo(lx - w * fl * 0.95, ly - h * 0.4); ctx.lineTo(-F.hw * 0.98 + F.sy * F.hw * 0.25, ly - h * 0.1); }
  if (F.sy > -0.3) { ctx.moveTo(rx + w * fr * 0.95, ry - h * 0.4); ctx.lineTo(F.hw * 0.98 + F.sy * F.hw * 0.25, ry - h * 0.1); }
  ctx.stroke();
  // frame highlight
  ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = fw * 0.3;
  ctx.beginPath(); ctx.ellipse(lx, ly, w * fl * 0.8, h * 0.8, 0, 3.5, 4.4); ctx.stroke();
  if (G.chain) { ctx.strokeStyle = '#d8b55a'; ctx.lineWidth = 0.15; ctx.setLineDash([0.3, 0.25]); ctx.beginPath(); ctx.moveTo(lx - w * fl, ly); ctx.quadraticCurveTo(-F.hw * 1.2, F.hh * 1.2, -F.hw * 1.1, F.hh * 2.0); ctx.moveTo(rx + w * fr, ry); ctx.quadraticCurveTo(F.hw * 1.2, F.hh * 1.2, F.hw * 1.1, F.hh * 2.0); ctx.stroke(); ctx.setLineDash([]); }
  ctx.restore();
}

function drawEyepatch(ctx, L, F, p) {
  const [x, y] = F.P(-L.eyeX, L.eyeY);
  ctx.save();
  ctx.strokeStyle = '#1a1414'; ctx.lineWidth = 0.55;
  ctx.beginPath(); ctx.moveTo(x - L.ew * 1.2, y - 0.6); ctx.lineTo(-F.hw * 1.0, -F.hh * 0.05);
  ctx.moveTo(x + L.ew * 1.1, y - 1.2); ctx.quadraticCurveTo(F.hw * 0.4, -F.hh * 0.8, F.hw * 0.98, -F.hh * 0.6); ctx.stroke();
  const path = new Path2D(); path.moveTo(x - L.ew * 1.35, y - L.eh * 1.2); path.quadraticCurveTo(x, y - L.eh * 2.1, x + L.ew * 1.35, y - L.eh * 1.3); path.quadraticCurveTo(x + L.ew * 1.4, y + L.eh * 2.2, x, y + L.eh * 2.0); path.quadraticCurveTo(x - L.ew * 1.5, y + L.eh * 1.6, x - L.ew * 1.35, y - L.eh * 1.2);
  const g = ctx.createRadialGradient(x - 0.6, y - 0.8, 0.2, x, y, L.ew * 1.6); g.addColorStop(0, '#3a3030'); g.addColorStop(1, '#0e0a0a');
  ctx.fillStyle = g; ctx.fill(path); ctx.strokeStyle = '#000'; ctx.lineWidth = 0.2; ctx.stroke(path);
  if (L.patchDie) { ctx.fillStyle = '#e8d8a0'; for (const [a, b] of [[-0.8, -0.6], [0, 0.2], [0.8, 1.0]]) { ctx.beginPath(); ctx.arc(x + a, y + b, 0.35, 0, TAU); ctx.fill(); } }
  ctx.restore();
}
function drawMonocle(ctx, L, F, p) {
  const [x, y] = F.P(L.eyeX, L.eyeY);
  const r = L.ew * 1.35;
  ctx.save();
  ctx.fillStyle = 'rgba(210,235,255,0.15)'; ctx.beginPath(); ctx.arc(x, y + 0.1, r, 0, TAU); ctx.fill();
  ctx.strokeStyle = gold(ctx, x - r, y - r, x + r, y + r); ctx.lineWidth = 0.45; ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 0.25; ctx.beginPath(); ctx.arc(x, y + 0.1, r * 0.7, 3.6, 4.3); ctx.stroke();
  ctx.strokeStyle = '#d6b25a'; ctx.lineWidth = 0.15; ctx.setLineDash([0.35, 0.25]);
  ctx.beginPath(); ctx.moveTo(x + r * 0.7, y + r * 0.7); ctx.bezierCurveTo(x + r * 1.5, y + F.hh * 1.0, F.hw * 0.9, F.hh * 1.6, F.hw * 0.6, F.hh * 2.4); ctx.stroke(); ctx.setLineDash([]);
  ctx.restore();
}

// ------------------------------------------------------------------ jewellery & extras (head-local)
export function drawEarrings(ctx, L, ears, p) {
  const E = L.earrings; if (!E) return;
  const sway = (p.earSway || 0) * 0.6;
  for (const k of ['L', 'R']) {
    const a = ears[k]; if (!a || a[2] < 0.3) continue;
    const [x, y] = a;
    ctx.save(); ctx.translate(x, y - 0.3); ctx.rotate(sway);
    const col = E.color || '#e8c45a';
    if (E.type === 'stud' || E.type === 'pearl') {
      const r = E.type === 'pearl' ? 0.55 : 0.4;
      const g = ctx.createRadialGradient(-0.15, -0.15, 0, 0, 0, r); g.addColorStop(0, '#ffffff'); g.addColorStop(1, E.type === 'pearl' ? '#d8cfc8' : col);
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0.2, r, 0, TAU); ctx.fill();
    } else if (E.type === 'hoop' || E.type === 'bighoop') {
      const r = E.type === 'bighoop' ? 2.2 : 1.1;
      ctx.strokeStyle = gold(ctx, -r, 0, r, r * 2); ctx.lineWidth = E.type === 'bighoop' ? 0.35 : 0.28;
      ctx.beginPath(); ctx.ellipse(0, r, r * 0.75, r, 0, 0, TAU); ctx.stroke();
    } else if (E.type === 'drop' || E.type === 'gem') {
      ctx.strokeStyle = '#d8b55a'; ctx.lineWidth = 0.15; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 1.4); ctx.stroke();
      const g = ctx.createRadialGradient(-0.2, 1.8, 0, 0, 2.1, 0.9); g.addColorStop(0, '#ffffff'); g.addColorStop(0.4, col); g.addColorStop(1, deep(col, 0.5));
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(0, 1.2); ctx.quadraticCurveTo(0.85, 2.2, 0, 2.9); ctx.quadraticCurveTo(-0.85, 2.2, 0, 1.2); ctx.fill();
    } else if (E.type === 'dice') {
      ctx.strokeStyle = '#d8b55a'; ctx.lineWidth = 0.15; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 1.0); ctx.stroke();
      drawMiniDie(ctx, 0, 1.9, 0.85, 3, '#fff', col);
    } else if (E.type === 'feather') {
      ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, 0.3); ctx.quadraticCurveTo(1.0, 2.0, 0, 4.0); ctx.quadraticCurveTo(-1.0, 2.0, 0, 0.3); ctx.fill();
      ctx.strokeStyle = rgba('#000', 0.3); ctx.lineWidth = 0.1; ctx.beginPath(); ctx.moveTo(0, 0.3); ctx.lineTo(0, 4.0); ctx.stroke();
    }
    ctx.restore();
  }
}

export function drawHeadphones(ctx, L, F, p, ears) {
  const H = L.headphones; if (!H || H.where !== 'head') return;
  const { hw, hh } = F; const col = H.color || '#222';
  ctx.save();
  const band = new Path2D(); band.moveTo(-hw * 1.08, -hh * 0.05); band.bezierCurveTo(-hw * 1.3, -hh * 1.55, hw * 1.3, -hh * 1.55, hw * 1.08, -hh * 0.05);
  ctx.strokeStyle = deep(col, 0.3); ctx.lineWidth = 1.5; ctx.stroke(band);
  ctx.strokeStyle = shade(col, 0.4); ctx.lineWidth = 0.4; ctx.stroke(band);
  for (const s of [-1, 1]) {
    if (s * F.sy > 0.35) continue;
    const x = s * hw * (1.02 - Math.max(0, -s * F.sy) * 0.3) + F.sy * hw * 0.2, y = hh * 0.1;
    const g = ctx.createLinearGradient(x - 1.5, y - 2, x + 1.5, y + 2); g.addColorStop(0, shade(col, 0.3)); g.addColorStop(1, deep(col, 0.5));
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y, hw * 0.28, hh * 0.32, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = H.accent || '#ff3c78'; ctx.beginPath(); ctx.ellipse(x + s * 0.4, y, hw * 0.14, hh * 0.18, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 0.2; ctx.beginPath(); ctx.ellipse(x, y, hw * 0.28, hh * 0.32, 0, 0, TAU); ctx.stroke();
  }
  ctx.restore();
}

export function drawPipe(ctx, L, F, p) {
  const P = L.pipe; if (!P) return;
  const [mx, my] = F.P(0.25, L.mouthY + 0.02, 0.1);
  ctx.save(); ctx.translate(mx, my + p.open * 1.5);
  ctx.strokeStyle = '#1a1210'; ctx.lineWidth = 0.7; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(2.5, 1.5, 4.2, 1.6); ctx.stroke();
  const g = ctx.createLinearGradient(3.5, 0, 6.5, 0); g.addColorStop(0, '#8a4a22'); g.addColorStop(0.5, '#5a2c12'); g.addColorStop(1, '#2a1208');
  ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(3.6, -1.2); ctx.lineTo(6.4, -1.2); ctx.quadraticCurveTo(6.6, 2.8, 5.0, 3.0); ctx.quadraticCurveTo(3.4, 2.8, 3.6, -1.2); ctx.fill();
  ctx.fillStyle = '#1a0a04'; ctx.beginPath(); ctx.ellipse(5.0, -1.2, 1.4, 0.4, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(255,120,40,0.7)'; ctx.beginPath(); ctx.ellipse(5.0, -1.15, 0.8, 0.2, 0, 0, TAU); ctx.fill();
  // smoke wisps
  const t = p.t || 0;
  for (let k = 0; k < 4; k++) {
    const ph = (t * 0.35 + k / 4) % 1;
    const x = 5 + Math.sin(ph * 6 + k) * 1.2 * ph, y = -1.8 - ph * 9;
    ctx.fillStyle = `rgba(230,230,235,${0.28 * (1 - ph)})`;
    ctx.beginPath(); ctx.arc(x, y, 0.6 + ph * 1.8, 0, TAU); ctx.fill();
  }
  ctx.restore();
}
export function drawToothpick(ctx, L, F, p) {
  if (!L.toothpick) return;
  const [mx, my] = F.P(-0.22, L.mouthY + 0.02, 0.1);
  ctx.strokeStyle = '#e3c58a'; ctx.lineWidth = 0.28; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(mx - 3.4, my + 1.2 + Math.sin((p.t || 0) * 1.5) * 0.4); ctx.stroke();
}

// ------------------------------------------------------------------ body-local accessories
export function drawNecklace(ctx, L, sk) {
  const N = L.necklace; if (!N) return;
  const { T } = sk; const nx = sk.neck[0] + sk.st * 1.4;
  const depth = N.type === 'choker' ? 0.6 : N.type === 'medallion' ? 9 : N.type === 'pendant' ? 6.5 : 4.5;
  const w = N.type === 'choker' ? L.neckW * 1.0 : L.neckW * 1.25;
  const y0 = N.type === 'choker' ? -T - 2.0 : -T + 0.2;
  const pt = (u) => { const a = Math.PI * u; return [nx - Math.cos(a) * w * (N.type === 'choker' ? 1 : 1.25), y0 + Math.sin(a) * depth]; };
  ctx.save();
  if (N.type === 'pearls' || N.type === 'beads') {
    const n = N.type === 'pearls' ? 17 : 13;
    for (let i = 0; i <= n; i++) {
      const [x, y] = pt(i / n);
      const r = N.type === 'pearls' ? 0.42 : 0.55;
      const c = N.type === 'pearls' ? '#f6efe6' : (N.colors || ['#d23a3a', '#f2c14e', '#2a8a5a'])[i % 3];
      const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, 0, x, y, r); g.addColorStop(0, '#ffffff'); g.addColorStop(0.5, c); g.addColorStop(1, deep(c, 0.35));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    }
  } else {
    ctx.strokeStyle = N.color === 'silver' ? '#d0d4dc' : gold(ctx, nx - w, y0, nx + w, y0 + depth);
    ctx.lineWidth = N.type === 'medallion' ? 0.5 : N.type === 'choker' ? 0.7 : 0.22;
    if (N.type === 'medallion') ctx.setLineDash([0.55, 0.2]);
    ctx.beginPath(); for (let i = 0; i <= 16; i++) { const [x, y] = pt(i / 16); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } ctx.stroke(); ctx.setLineDash([]);
    if (N.type === 'pendant') {
      const [x, y] = pt(0.5);
      if (N.die) drawMiniDie(ctx, x, y + 1.2, 0.95, 5, '#fff', '#b01e28', 0.3);
      else { const g = ctx.createRadialGradient(x - 0.3, y + 0.6, 0, x, y + 1, 1); g.addColorStop(0, '#fff'); g.addColorStop(0.4, N.gem || '#2a7ae0'); g.addColorStop(1, deep(N.gem || '#2a7ae0', 0.5)); ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 0.8, y + 1.1); ctx.lineTo(x, y + 2.3); ctx.lineTo(x - 0.8, y + 1.1); ctx.closePath(); ctx.fill(); }
    }
    if (N.type === 'medallion') {
      const [x, y] = pt(0.5);
      ctx.fillStyle = gold(ctx, x - 2, y, x + 2, y + 4); ctx.beginPath(); ctx.arc(x, y + 2, 2.1, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#7a5410'; ctx.lineWidth = 0.2; ctx.stroke();
      drawMiniDie(ctx, x, y + 2, 1.1, 6, '#1a0a2a', '#ff40d0', 0.2);
    }
    if (N.type === 'choker' && N.gem) { const [x, y] = pt(0.5); ctx.fillStyle = N.gem; ctx.beginPath(); ctx.arc(x, y + 0.3, 0.55, 0, TAU); ctx.fill(); }
  }
  ctx.restore();
}

export function drawScarf(ctx, L, sk, p) {
  const S = L.scarf; if (!S) return;
  const { T } = sk; const [nx] = sk.neck; const col = S.color;
  const sw = (p.hairSway || 0) * 2;
  ctx.save();
  const wrap = new Path2D(); wrap.moveTo(nx - L.neckW * 1.6, -T - 3.2); wrap.quadraticCurveTo(nx, -T - 1.8, nx + L.neckW * 1.6, -T - 3.2); wrap.lineTo(nx + L.neckW * 2.0, -T + 0.8); wrap.quadraticCurveTo(nx, -T + 3.2, nx - L.neckW * 2.0, -T + 0.8); wrap.closePath();
  const tail = new Path2D(); tail.moveTo(nx + 0.6, -T + 0.4); tail.quadraticCurveTo(nx + 2.8 + sw, -T + 6, nx + 2.0 + sw, -T + 13); tail.lineTo(nx + 5.2 + sw, -T + 12.5); tail.quadraticCurveTo(nx + 5.0 + sw, -T + 5, nx + 3.6, -T + 0.4); tail.closePath();
  for (const path of [tail, wrap]) {
    ctx.save(); ctx.translate(0.3, 0.5); ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fill(path); ctx.restore();
    ctx.fillStyle = grad3(ctx, nx - 5, -T, nx + 5, -T + 4, col, 0.3); ctx.fill(path);
    if (L.scarfPattern) { ctx.fillStyle = L.scarfPattern; ctx.globalAlpha = 0.8; ctx.fill(path); ctx.globalAlpha = 1; }
    ctx.strokeStyle = rgba(deep(col, 0.6), 0.9); ctx.lineWidth = 0.25; ctx.stroke(path);
  }
  ctx.strokeStyle = rgba(deep(col, 0.5), 0.5); ctx.lineWidth = 0.25; ctx.beginPath(); ctx.moveTo(nx - L.neckW * 1.4, -T - 1.5); ctx.quadraticCurveTo(nx, -T + 0.5, nx + L.neckW * 1.4, -T - 1.5); ctx.stroke();
  // fringe
  ctx.strokeStyle = col; ctx.lineWidth = 0.22; ctx.beginPath(); for (let k = 0; k < 6; k++) { const x = nx + 2.1 + k * 0.55 + sw; ctx.moveTo(x, -T + 12.8); ctx.lineTo(x + 0.1, -T + 14); } ctx.stroke();
  ctx.restore();
}
export function drawNeckHeadphones(ctx, L, sk) {
  const H = L.headphones; if (!H || H.where !== 'neck') return;
  const { T } = sk; const [nx] = sk.neck; const col = H.color || '#222';
  ctx.save();
  ctx.strokeStyle = deep(col, 0.3); ctx.lineWidth = 1.1; ctx.beginPath(); ctx.moveTo(nx - L.neckW * 2.1, -T + 0.5); ctx.quadraticCurveTo(nx, -T - 4.5, nx + L.neckW * 2.1, -T + 0.5); ctx.stroke();
  for (const s of [-1, 1]) {
    const x = nx + s * L.neckW * 2.0, y = -T + 1.2;
    const g = ctx.createLinearGradient(x - 2, y - 2, x + 2, y + 2); g.addColorStop(0, shade(col, 0.35)); g.addColorStop(1, deep(col, 0.5));
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y, 2.0, 2.4, s * 0.5, 0, TAU); ctx.fill();
    ctx.fillStyle = H.accent || '#3cf0ff'; ctx.beginPath(); ctx.ellipse(x + s * 0.3, y, 1.0, 1.3, s * 0.5, 0, TAU); ctx.fill();
  }
  ctx.restore();
}

// ------------------------------------------------------------------ dice cup
/** Leather dice cup centred on (x,y) in body units. tilt: 0 = opening up, PI/2 = opening facing the viewer. */
export function drawDiceCup(ctx, x, y, tilt, wob, spill, t, scale = 1) {
  const H = 7.2 * scale, rt = 2.75 * scale, rb = 2.2 * scale;
  const ax = Math.sin(wob) * Math.cos(tilt), ay = -Math.cos(wob) * Math.cos(tilt), az = Math.sin(tilt);
  // base centre & top centre (projected)
  const bx = x - ax * H * 0.45, by = y - ay * H * 0.45;
  const tx = x + ax * H * 0.55, ty = y + ay * H * 0.55;
  const rot = Math.atan2(ay, ax) + Math.PI / 2; // perpendicular rotation for ellipses
  const open = Math.abs(az) * 0.85 + 0.22;
  ctx.save();
  // body silhouette (between the two ellipses)
  const nx = Math.cos(rot), ny = Math.sin(rot);
  const body = new Path2D();
  body.moveTo(bx - nx * rb, by - ny * rb);
  body.lineTo(tx - nx * rt, ty - ny * rt);
  body.ellipse(tx, ty, rt, rt * open, rot, Math.PI, TAU, az < 0);
  body.lineTo(bx + nx * rb, by + ny * rb);
  body.ellipse(bx, by, rb, rb * open, rot, 0, Math.PI, false);
  body.closePath();
  ctx.save(); ctx.translate(0.5, 0.8); ctx.fillStyle = 'rgba(10,0,0,0.25)'; ctx.fill(body); ctx.restore();
  const g = ctx.createLinearGradient(x - nx * rt, y - ny * rt, x + nx * rt, y + ny * rt);
  g.addColorStop(0, '#c07a44'); g.addColorStop(0.25, '#9a5428'); g.addColorStop(0.6, '#6e3416'); g.addColorStop(1, '#3a1608');
  ctx.fillStyle = g; ctx.fill(body);
  ctx.save(); ctx.clip(body);
  // leather grain
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  for (let k = 0; k < 18; k++) { const u = (k * 0.618) % 1, v = (k * 0.381) % 1; ctx.fillRect(lerp(bx, tx, v) + nx * (u - 0.5) * rt * 1.6, lerp(by, ty, v) + ny * (u - 0.5) * rt * 1.6, 0.25, 0.25); }
  // embossed band & stitching
  for (const u of [0.18, 0.86]) {
    const cx = lerp(bx, tx, u), cy = lerp(by, ty, u), r = lerp(rb, rt, u);
    ctx.strokeStyle = 'rgba(30,10,0,0.55)'; ctx.lineWidth = 0.5 * scale;
    ctx.beginPath(); ctx.ellipse(cx, cy, r, r * open, rot, 0, Math.PI, false); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,220,160,0.75)'; ctx.lineWidth = 0.14 * scale; ctx.setLineDash([0.45 * scale, 0.35 * scale]);
    ctx.beginPath(); ctx.ellipse(cx - ax * 0.6, cy - ay * 0.6, r * 0.98, r * open * 0.98, rot, 0, Math.PI, false); ctx.stroke(); ctx.setLineDash([]);
  }
  // pip emblem
  const ex = lerp(bx, tx, 0.52) + ny * 0, ey = lerp(by, ty, 0.52);
  ctx.fillStyle = 'rgba(255,215,140,0.65)';
  ctx.beginPath(); for (const [a, b] of [[-0.8, -0.8], [0.8, -0.8], [0, 0], [-0.8, 0.8], [0.8, 0.8]]) { const px = ex + (nx * a + ax * b) * scale * 0.9, py = ey + (ny * a + ay * b) * scale * 0.9; ctx.moveTo(px + 0.3 * scale, py); ctx.arc(px, py, 0.3 * scale, 0, TAU); } ctx.fill();
  // specular streak
  ctx.strokeStyle = 'rgba(255,230,200,0.35)'; ctx.lineWidth = 0.6 * scale;
  ctx.beginPath(); ctx.moveTo(bx - nx * rb * 0.55, by - ny * rb * 0.55); ctx.lineTo(tx - nx * rt * 0.55, ty - ny * rt * 0.55); ctx.stroke();
  ctx.restore();
  // opening
  if (az > -0.2) {
    const og = ctx.createRadialGradient(tx, ty, 0, tx, ty, rt);
    og.addColorStop(0, '#1a0804'); og.addColorStop(1, '#3a1a0c');
    ctx.fillStyle = og; ctx.beginPath(); ctx.ellipse(tx, ty, rt * 0.92, rt * open * 0.92, rot, 0, TAU); ctx.fill();
    // dice glimpse inside
    if (spill < 0.2 && az > 0.25) { drawMiniDie(ctx, tx - nx * 0.6, ty - ny * 0.6, 0.75 * scale, 5, '#fff', '#c01a2a', t * 3); drawMiniDie(ctx, tx + nx * 0.8, ty + ny * 0.5, 0.7 * scale, 3, '#fff', '#111', -t * 2); }
  }
  ctx.strokeStyle = '#2a1006'; ctx.lineWidth = 0.6 * scale; ctx.beginPath(); ctx.ellipse(tx, ty, rt, rt * open, rot, 0, TAU); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,200,140,0.6)'; ctx.lineWidth = 0.2 * scale; ctx.beginPath(); ctx.ellipse(tx, ty, rt, rt * open, rot, Math.PI * 1.1, Math.PI * 1.7); ctx.stroke();
  // spilling dice fly towards the viewer / table
  if (spill > 0 && spill < 1) {
    for (let k = 0; k < 5; k++) {
      const u = clamp(spill * 1.3 - k * 0.06, 0, 1);
      if (u <= 0) continue;
      const dx = tx + (k - 2) * 2.2 * u + ax * 6 * u, dy = ty + ay * 4 * u + 18 * u * u;
      const s = (0.9 + u * 1.6) * scale;
      ctx.globalAlpha = 1 - Math.max(0, u - 0.7) / 0.3;
      drawMiniDie(ctx, dx, dy, s, [5, 2, 6, 1, 4][k], '#fffdf6', k % 2 ? '#111' : '#c01a2a', t * 9 + k);
    }
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}
