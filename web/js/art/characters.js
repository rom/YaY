// YaY – Yet another Yatzi: character system (public API).
// Procedural, data-driven, fully animated Canvas 2D characters. See docs/CONTRACTS.md §2.
// SPDX-License-Identifier: GPL-3.0-or-later
import { ROSTER_DATA } from './chars/roster.js';
import { buildLook } from './chars/look.js';
import { Rig, POSES } from './chars/rig.js';
import { solve, drawNeck, drawTorso, drawArm, drawHand, drawLegs } from './chars/body.js';
import { makeHeadFrame, headPath, drawEars, drawHeadSkin, drawEyes, drawBrows, drawNose, drawMouth, drawSkinDetails, drawFacialHair, drawScalpShine } from './chars/face.js';
import { drawHairBack, drawHairFront } from './chars/hair.js';
import { drawHatBack, drawHat, drawEyewear, drawEarrings, drawHeadphones, drawPipe, drawToothpick, drawNecklace, drawScarf, drawNeckHeadphones, drawDiceCup } from './chars/props.js';
import { pickQuote } from './chars/quotes.js';
import { makeCanvas, clamp, mix, rgba, hashStr } from './chars/util.js';

/** Public roster (look parameters included for reference; rendering uses chars/look.js). */
export const ROSTER = ROSTER_DATA.map((d) => ({ boss: false, ...d }));
const BY_ID = new Map(ROSTER.map((r) => [r.id, r]));
export const BOSSES = ROSTER.filter((r) => r.boss).sort((a, b) => a.bossLevel - b.bossLevel).map((r) => r.id);
export const PLAYER_AVATARS = ['lisa', 'kofi', 'mei', 'astrid', 'olu', 'jasmine', 'sofia', 'elias'];
export const POSE_NAMES = Object.keys(POSES);

export function getInfo(id) { return BY_ID.get(id) || null; }
export function getQuote(id, event, lang = 'en') { return pickQuote(getInfo(id), event, lang); }

// bounding boxes (in body units, relative to the anchor) for the off-screen buffer
const BOX = {
  seated: { x0: -46, x1: 46, y0: -92, y1: 14 },
  full: { x0: -46, x1: 46, y0: -140, y1: 6 },
  bust: { x0: -46, x1: 46, y0: -92, y1: 14 },
};
const MAX_BUF = 2400;

/** Draw a character in body-local units (origin = pelvis). */
export function drawFigure(ctx, L, p, framing = 'seated') {
  const sk = solve(L, p);
  const full = framing === 'full';
  const F = makeHeadFrame(L, p);
  const hp = headPath(L, F);
  L._headPath = hp;
  const nearFar = (s) => (Math.abs(sk.st) > 0.25 && s * sk.st > 0 ? 'far' : 'near');
  const inUpper = (fn) => { ctx.save(); ctx.rotate(p.lean); fn(); ctx.restore(); };
  const inHead = (fn) => inUpper(() => { ctx.save(); ctx.translate(sk.head[0], sk.head[1]); ctx.rotate(p.headTilt); fn(); ctx.restore(); });
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (full && p.groundShadow !== false) {
    const g = ctx.createRadialGradient(0, sk.footY, 0, 0, sk.footY, 22);
    g.addColorStop(0, 'rgba(0,0,0,0.38)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.save(); ctx.scale(1, 0.22); ctx.beginPath(); ctx.arc(0, sk.footY / 0.22, 22, 0, Math.PI * 2); ctx.restore(); ctx.fill();
  }
  // 1. back layers
  inHead(() => { drawHatBack(ctx, L, F, p); drawHairBack(ctx, L, F, p); });
  // 2. far arm (3/4 view) and upper arms (tucked behind the torso silhouette)
  inUpper(() => {
    for (const s of [-1, 1]) if (nearFar(s) === 'far') armWithHand(ctx, L, sk, sk.arms[s], p);
    for (const s of [-1, 1]) if (nearFar(s) === 'near') drawArm(ctx, L, sk, sk.arms[s], p, 'upper');
  });
  // 3. legs
  if (full) drawLegs(ctx, L, sk, p);
  // 4. torso
  inUpper(() => {
    drawNeck(ctx, L, sk, p, sk.head);
    drawTorso(ctx, L, sk, p);
    drawNecklace(ctx, L, sk);
    drawNeckHeadphones(ctx, L, sk);
    drawScarf(ctx, L, sk, p);
  });
  // 5. head
  inHead(() => {
    drawHeadSkin(ctx, L, F, p, hp);
    if (L.hairStyle === 'bald' || L.hairStyle === 'horseshoe' || L.hairStyle === 'buzz') drawScalpShine(ctx, L, F);
    const ears = drawEars(ctx, L, F, p);
    drawSkinDetails(ctx, L, F, p);
    drawEyes(ctx, L, F, p);
    drawBrows(ctx, L, F, p);
    drawNose(ctx, L, F, p);
    drawMouth(ctx, L, F, p);
    drawFacialHair(ctx, L, F, p);
    drawToothpick(ctx, L, F, p);
    drawHairFront(ctx, L, F, p);
    drawEarrings(ctx, L, ears, p);
    drawEyewear(ctx, L, F, p);
    drawHat(ctx, L, F, p);
    drawHeadphones(ctx, L, F, p, ears);
    drawPipe(ctx, L, F, p);
  });
  // 6. near arms + hands + props
  inUpper(() => {
    const order = [-1, 1].filter((s) => nearFar(s) === 'near').sort((a, b) => sk.arms[a].z - sk.arms[b].z);
    for (const s of order) armWithHand(ctx, L, sk, sk.arms[s], p, 'fore');
  });
  return sk;
}

function armWithHand(ctx, L, sk, arm, p, part = 'all') {
  drawArm(ctx, L, sk, arm, p, part);
  if (arm.hand === 'cup' && p.cup > 0.5) {
    const { E, W } = arm;
    let dx = W[0] - E[0], dy = W[1] - E[1]; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
    const gx = W[0] + dx * 2.4 * L.handS, gy = W[1] + dy * 2.4 * L.handS;
    drawDiceCup(ctx, gx, gy - 1.6, p.cupTilt, p.cupRot || 0, p.spill || 0, p.t || 0, 1.3 + clamp(arm.z, -1, 1) * 0.2);
  }
  drawHand(ctx, L, sk, arm, p);
}

class Actor {
  constructor(id, opts = {}) {
    this.id = id;
    this.info = getInfo(id) || ROSTER[0];
    this.seed = opts.seed ?? 0;
    this.L = buildLook(this.info, this.seed);
    this.rig = new Rig(hashStr(this.info.id) + this.seed * 31, this.L.temper);
    this.p = this.rig.update(0);
    this.buf = null; this.bctx = null;
    this.lastHead = null;
    this.lookTarget = null;
    // the figure is re-rendered into its buffer at most `maxFps` times per second (composited every frame);
    // actors are staggered so several of them do not all re-render on the same frame.
    this.minInterval = 1 / Math.max(1, opts.maxFps ?? 30) - 0.002;
    this._since = 1e9;
    this._phase = (hashStr(this.info.id) % 2) / 60;
    this._key = '';
  }
  get pose() { return this.rig.cur; }
  setPose(pose, opts = {}) { this.rig.setPose(pose, opts); return this; }
  say(text, seconds) {
    const s = seconds ?? clamp(String(text || '').length * 0.065, 1.0, 6);
    this.rig.say(s); return this;
  }
  lookAt(x, y) {
    if (x == null) { this.lookTarget = null; this.rig.look = null; return this; }
    this.lookTarget = [x, y]; return this;
  }
  update(dt) {
    if (this.lookTarget && this.lastHead) {
      const [hx, hy, hs] = this.lastHead;
      this.rig.look = { x: clamp((this.lookTarget[0] - hx) / (hs * 2.5), -1, 1), y: clamp((this.lookTarget[1] - hy) / (hs * 2.5), -1, 1) };
    }
    this.p = this.rig.update(dt);
    this._since += dt;
    return this;
  }
  /** distance (css px) from the pelvis down to the soles for a figure drawn at standing height h. */
  legLength(h) {
    const k = (h / 100) * this.L.stature;
    return solve(this.L, this.p).footY * k;
  }
  /** draw into ctx (css px coords). */
  draw(ctx, x, y, h, opts = {}) {
    const framing = opts.framing || 'seated';
    const facing = opts.facing === -1 ? -1 : 1;
    const k = (h / 100) * this.L.stature;
    const tr = ctx.getTransform();
    let px = Math.hypot(tr.a, tr.b) || 1;
    const B = BOX[framing] || BOX.seated;
    let bw = (B.x1 - B.x0) * k * px, bh = (B.y1 - B.y0) * k * px;
    const lim = Math.min(1, MAX_BUF / Math.max(bw, bh));
    px *= lim; bw *= lim; bh *= lim;
    const W = Math.ceil(bw), H = Math.ceil(bh);
    if (!(W >= 2 && H >= 2)) return;
    const key = `${framing}|${facing}|${W}|${H}|${opts.light || ''}|${opts.lightAmount ?? ''}|${opts.tint || ''}`;
    const fresh = this.buf && key === this._key && this._since < this.minInterval && !opts.force;
    if (!fresh) {
      this._key = key;
      this._since = -this._phase; this._phase = 0;
      if (!this.buf) { this.buf = makeCanvas(W, H); this.bctx = this.buf.getContext('2d'); }
      if (this.buf.width < W || this.buf.height < H || this.buf.width > W * 1.6 || this.buf.height > H * 1.6) { this.buf.width = W; this.buf.height = H; }
      const b = this.bctx;
      b.setTransform(1, 0, 0, 1, 0, 0);
      b.clearRect(0, 0, W + 2, H + 2);
      b.globalAlpha = 1; b.globalCompositeOperation = 'source-over';
      const s = k * px;
      b.setTransform(s * facing, 0, 0, s, -B.x0 * s, -B.y0 * s);
      if (facing < 0) b.setTransform(-s, 0, 0, s, B.x1 * s, -B.y0 * s);
      const p = this.p;
      if (opts.light) this.L.rim = mix(opts.light, '#ffffff', 0.55);
      const off = framing === 'full' ? null : 2 + (p.bob || 0);
      if (framing === 'full') {
        const sk = solve(this.L, p);
        b.translate(0, -sk.footY + (p.bob || 0) * 0.5);
      } else b.translate(0, off);
      const sk = drawFigure(b, this.L, p, framing);
      // remember head position (css px) for lookAt
      const headY = framing === 'full' ? y + (sk.head[1] - sk.footY) * k : y + (sk.head[1] + off) * k;
      this._head = [sk.head[0] * k * facing, headY - y];
      // scene light tint
      b.setTransform(1, 0, 0, 1, 0, 0);
      if (opts.light) {
        b.globalCompositeOperation = 'source-atop';
        b.fillStyle = rgba(opts.light, opts.lightAmount ?? 0.1);
        b.fillRect(0, 0, W, H);
        b.globalCompositeOperation = 'source-over';
      }
      if (opts.tint) {
        b.globalCompositeOperation = 'source-atop';
        b.fillStyle = opts.tint; b.fillRect(0, 0, W, H);
        b.globalCompositeOperation = 'source-over';
      }
    }
    if (this._head) this.lastHead = [x + this._head[0], y + this._head[1], h * 0.1];
    // composite
    const dx = x + B.x0 * k, dy = y + B.y0 * k, dw = W / px, dh = H / px;
    ctx.save();
    ctx.globalAlpha *= opts.alpha ?? 1;
    if (opts.highlight) {
      const pulse = 0.65 + 0.35 * Math.sin((this.p.t || 0) * 3);
      ctx.shadowColor = rgba(opts.highlightColor || '#ffe27a', 0.85 * pulse);
      ctx.shadowBlur = h * 0.06 * px;
    }
    if (opts.blur) ctx.filter = `blur(${opts.blur}px)`;
    ctx.drawImage(this.buf, 0, 0, W, H, dx, dy, dw, dh);
    ctx.restore();
  }
}

export function createActor(id, opts = {}) { return new Actor(id, opts); }

// ------------------------------------------------------------------ portraits
const portraitCache = new Map();
export function portrait(id, size = 96, opts = {}) {
  const dpr = Math.min(3, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
  const key = `${id}|${size}|${dpr}|${opts.shape || 'circle'}|${opts.frame !== false}|${opts.bg || ''}|${opts.pose || ''}`;
  let c = portraitCache.get(key);
  if (c) return c;
  const info = getInfo(id) || ROSTER[0];
  c = makeCanvas(size * dpr, size * dpr);
  c.style.width = size + 'px'; c.style.height = size + 'px';
  const g = c.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const S = size;
  const shape = new Path2D();
  if (opts.shape === 'square') shape.roundRect(S * 0.04, S * 0.04, S * 0.92, S * 0.92, S * 0.16); else shape.arc(S / 2, S / 2, S * 0.46, 0, Math.PI * 2);
  g.save();
  g.clip(shape);
  const accent = opts.bg || (info.boss ? info.aura : SCENE_TINT[info.home] || '#4a6a9a');
  const bg = g.createRadialGradient(S * 0.45, S * 0.35, S * 0.05, S / 2, S / 2, S * 0.7);
  bg.addColorStop(0, mix(accent, '#ffffff', 0.45)); bg.addColorStop(0.6, accent); bg.addColorStop(1, mix(accent, '#000000', 0.55));
  g.fillStyle = bg; g.fillRect(0, 0, S, S);
  // subtle rays
  g.globalAlpha = 0.12; g.fillStyle = '#ffffff';
  for (let i = 0; i < 12; i++) { g.beginPath(); g.moveTo(S / 2, S * 0.4); const a = i / 12 * Math.PI * 2; g.arc(S / 2, S * 0.4, S, a, a + 0.12); g.closePath(); g.fill(); }
  g.globalAlpha = 1;
  const a = createActor(id, { seed: opts.seed || 0 });
  a.rig.blinkT = 99; a.rig.sacT = 99; a.rig.sx = 0; a.rig.sy = 0;
  if (opts.pose) a.setPose(opts.pose, { blend: 0 });
  a.rig.t = 0.3; a.p = a.rig.update(0.0001);
  a.p.gx = 0; a.p.gy = 0.05; a.p.eye = Math.max(a.p.eye, 0.95); a.p.headYaw = 0.12; a.p.headTilt = 0.03;
  const h = S * 2.15;
  a.draw(g, S / 2, S * 1.2, h, { framing: 'bust' });
  // inner vignette
  const vg = g.createRadialGradient(S / 2, S / 2, S * 0.3, S / 2, S / 2, S * 0.5);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.35)');
  g.fillStyle = vg; g.fillRect(0, 0, S, S);
  g.restore();
  if (opts.frame !== false) {
    const rg = g.createLinearGradient(0, 0, S, S);
    if (info.boss) { rg.addColorStop(0, '#fff3b0'); rg.addColorStop(0.35, '#e0b040'); rg.addColorStop(0.7, '#8a5a10'); rg.addColorStop(1, '#ffe08a'); }
    else { rg.addColorStop(0, '#ffffff'); rg.addColorStop(0.4, '#c8ccd8'); rg.addColorStop(0.75, '#6a7088'); rg.addColorStop(1, '#e8ecf4'); }
    g.strokeStyle = rg; g.lineWidth = S * (info.boss ? 0.055 : 0.04); g.stroke(shape);
    g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = S * 0.008; g.stroke(shape);
    if (info.boss) { // little star crest
      g.fillStyle = '#ffd84a'; g.beginPath();
      for (let i = 0; i < 10; i++) { const an = i / 10 * Math.PI * 2 - Math.PI / 2, r = i % 2 ? S * 0.03 : S * 0.075; g.lineTo(S / 2 + Math.cos(an) * r, S * 0.06 + Math.sin(an) * r); }
      g.closePath(); g.fill(); g.strokeStyle = '#7a5410'; g.lineWidth = S * 0.006; g.stroke();
    }
  }
  portraitCache.set(key, c);
  return c;
}
const SCENE_TINT = { livingroom: '#c0703a', cafe: '#8a5a3a', garden: '#4a8a4a', bar: '#8a3a2a', lounge: '#5a3a7a', club: '#7a2a9a', terrace: '#2a8ab0', casino: '#1a6a3a' };
