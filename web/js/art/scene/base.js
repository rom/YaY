// YaY – scene runtime: layout (cover composition around a stage rect), cached layers, parallax camera drift.
import {
  makeRng, makeCanvas, makeView, clamp, lg, rg, rgba, shade, roundRect, rpoly, poly, blob, glow, vignette, TAU,
} from './common.js';

const MAX_PIXELS = 3840 * 2160 * 1.15; // cap per cached layer (4K TV with dpr 2 would otherwise be 33 Mpx)

// Draw a cached layer snapped to whole device pixels. When the layer's resolution matches the device
// resolution this becomes a plain copy (no resampling), which is ~10x cheaper on software rasterisers.
function blit(ctx, img, x, y, w, h) {
  const T = ctx.getTransform();
  if (T.b !== 0 || T.c !== 0) { ctx.drawImage(img, x, y, w, h); return; }
  const dx = Math.round(T.a * x + T.e), dy = Math.round(T.d * y + T.f);
  let dw = Math.round(T.a * w), dh = Math.round(T.d * h);
  if (Math.abs(dw - img.width) <= 2 && Math.abs(dh - img.height) <= 2) { dw = img.width; dh = img.height; }
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(img, dx, dy, dw, dh);
  ctx.restore();
}

export class Scene {
  constructor(id, mod, opts = {}) {
    this.id = id;
    this.mod = mod;
    this.variant = clamp(Math.floor(opts.variant || 0), 0, 4);
    this.night = !!opts.night;
    this.seed = (opts.seed ?? 0x5eed) >>> 0;
    this.opts = opts;
    this.S = {};
    this.A = {};
    this.w = 0; this.h = 0; this.dpr = 1;
    this.stageRect = null;
    this._lt = null;
    this.dt = 1 / 60;
    this.t = 0;
    this.rngInit = makeRng(this.seed ^ 0xa5a5);
    if (mod.setup) mod.setup(this);
    this.palette = mod.palette(this);
  }

  // ------------------------------------------------------------------ public API
  resize(w, h, dpr = 1) {
    this.w = Math.max(1, w); this.h = Math.max(1, h); this.dpr = dpr || 1;
    this._rebuild();
  }
  setStage(rect) {
    this.stageRect = rect ? { x: rect.x, y: rect.y, w: rect.w, h: rect.h } : null;
    if (this.w) this._rebuild();
  }
  seats(n) {
    const L = this.L;
    if (!L) return [];
    n = clamp(Math.floor(n || 1), 1, 8);
    const st = L.st;
    // full standing height; limited by the stage width so n characters fit side by side
    const hByW = (st.w * 0.94) / (0.42 * (n - 1) + 0.36);
    const h = Math.min(st.h * 0.68, hByW, L.hRef * (n === 1 ? 1.12 : 1));
    const sp = Math.min(h * 0.46, (st.w * 0.9 - h * 0.34) / Math.max(1, n - 1));
    const out = [];
    for (let i = 0; i < n; i++) {
      const k = i - (n - 1) / 2;
      out.push({ x: L.cx + k * sp, y: L.waistY + (n === 3 && i !== 1 ? -h * 0.006 : 0), h });
    }
    return out;
  }
  tableRect() { const r = this.L ? this.L.tray : { x: 0, y: 0, w: 0, h: 0 }; return { x: r.x, y: r.y, w: r.w, h: r.h }; }

  drawBack(ctx, t) {
    this._ensure(ctx);
    if (this._lt === null || t < this._lt) this._lt = t;
    this.dt = clamp(t - this._lt, 0, 0.1);
    this._lt = t;
    this.t = t;
    const cam = this._cam(t);
    this.cam = cam;
    const m = this.m;
    ctx.save();
    ctx.translate(cam.x * 0.45, cam.y * 0.45);
    blit(ctx, this.layers.back, -m, -m, this.w + 2 * m, this.h + 2 * m);
    if (this.mod.animBack) this.mod.animBack(ctx, t, this);
    ctx.restore();
    if (this.layers.mid || this.mod.animMid) {
      ctx.save();
      ctx.translate(cam.x, cam.y);
      if (this.layers.mid) blit(ctx, this.layers.mid, -m, -m, this.w + 2 * m, this.h + 2 * m);
      if (this.mod.animMid) this.mod.animMid(ctx, t, this);
      ctx.restore();
    }
  }
  drawTable(ctx, t) {
    this._ensure(ctx);
    blit(ctx, this.layers.table, 0, 0, this.w, this.h);
    if (this.mod.animTable) { ctx.save(); this.mod.animTable(ctx, t, this); ctx.restore(); }
  }
  drawFront(ctx, t) {
    this._ensure(ctx);
    const cam = this.cam || { x: 0, y: 0 };
    const m = this.m;
    if (this.layers.fore) {
      ctx.save(); ctx.translate(cam.x * 1.6, cam.y * 1.6);
      blit(ctx, this.layers.fore, -m, -m, this.w + 2 * m, this.h + 2 * m);
      ctx.restore();
    }
    if (this.mod.animFront) { ctx.save(); this.mod.animFront(ctx, t, this); ctx.restore(); }
    if (this.layers.front) blit(ctx, this.layers.front, 0, 0, this.w, this.h);
  }
  dispose() {
    if (this.layers) for (const k in this.layers) { const c = this.layers[k]; if (c) { c.width = 0; c.height = 0; } }
    this.layers = null;
    this.L = null;
  }

  // ------------------------------------------------------------------ internals
  _ensure(ctx) {
    if (this.layers) return;
    const tr = ctx.getTransform ? ctx.getTransform() : { a: 1 };
    const dpr = tr.a || 1;
    this.resize(ctx.canvas.width / dpr, ctx.canvas.height / dpr, dpr);
  }
  _cam(t) {
    const A = this.L.camAmp;
    return {
      x: (Math.sin(t * 0.13) * 0.65 + Math.sin(t * 0.051 + 1.3) * 0.35) * A,
      y: (Math.sin(t * 0.089 + 0.7) * 0.6 + Math.sin(t * 0.037) * 0.4) * A * 0.35,
    };
  }
  _layout() {
    const w = this.w, h = this.h;
    const st = this.stageRect && this.stageRect.w > 10 && this.stageRect.h > 10 ? this.stageRect : { x: 0, y: 0, w, h };
    const cx = st.x + st.w / 2;
    const hRef = Math.min(st.h * 0.66, st.w * 1.05);
    const waistY = st.y + st.h * 0.53;
    // play tray
    let trW = clamp(st.h * 1.3, st.w * 0.6, st.w * 0.9);
    trW = Math.min(trW, st.w * 0.9);
    const trTop = waistY + st.h * 0.05;
    const trBot = st.y + st.h * 0.945;
    const tray = { x: cx - trW / 2, y: trTop, w: trW, h: trBot - trTop };
    const unit = Math.min(st.w, st.h);
    const rimW = Math.max(4, unit * 0.022);
    const farY = waistY - hRef * 0.012;
    const nearY = st.y + st.h * 0.985;
    const fw = trW / 2 + Math.max(st.w * 0.035, unit * 0.05);
    const nw = fw * 1.12;
    const room = Object.assign({ W: 9, Hc: 2.7, D: 6.5, E: 1.15, kf: 0.2 }, this.mod.room ? this.mod.room(this) : {});
    const k = room.kf * hRef; // px per metre at the back wall
    const yH = waistY - hRef * 0.4;
    const f = k * room.D;
    const V = makeView(cx, yH, f, room.E);
    const W = Math.max(room.W, (w * 0.66) / k + 0.0);
    const L = {
      w, h, st, cx, hRef, waistY, tray, rimW, unit, farY, nearY, fw, nw, room, k, yH, f, W,
      D: room.D, Hc: room.Hc, E: room.E,
      yF: V.y(0, room.D), yC: V.y(room.Hc, room.D),
      xL: V.x(-W / 2, room.D), xR: V.x(W / 2, room.D),
      camAmp: Math.max(2, w * 0.006),
      thick: st.h * 0.045,
    };
    this.L = L;
    this.V = V;
    this.m = Math.ceil(L.camAmp * 2.2 + 4);
  }
  _layer(fn, withMargin = true, opaque = false) {
    const m = withMargin ? this.m : 0;
    const W = this.w + 2 * m, H = this.h + 2 * m;
    const res = Math.min(this.dpr, Math.sqrt(MAX_PIXELS / (W * H)));
    const c = makeCanvas(W * res, H * res);
    const g = c.getContext('2d', { alpha: !opaque });
    g.setTransform(res, 0, 0, res, m * res, m * res);
    g.imageSmoothingQuality = 'high';
    this.rng = makeRng(this.seed);
    fn(g, this);
    return c;
  }
  _rebuild() {
    if (this.layers) this.dispose();
    this._layout();
    this.A = {};
    const mod = this.mod;
    this.layers = {};
    this.layers.back = this._layer((g) => mod.paintBack(g, this), true, true);
    if (mod.paintMid) this.layers.mid = this._layer((g) => mod.paintMid(g, this));
    this.layers.table = this._layer((g) => mod.paintTable(g, this), false);
    if (mod.paintFore) this.layers.fore = this._layer((g) => mod.paintFore(g, this));
    this.layers.front = this._layer((g) => { if (mod.paintFront) mod.paintFront(g, this); else stdFront(g, this); }, false);
    if (mod.layout) mod.layout(this);
  }
}

// ------------------------------------------------------------------ shared table painter
// o: {top: canvas texture, topScale, topColor, gloss (0..1), edge:'#hex' front edge colour, edgeTex,
//     tray: canvas, trayScale, trayColor, rim: '#hex' rim colour, rimStyle:'wood'|'metal'|'leather'|'neon', light:'#hex',
//     corner (0..1), cloth: {color, tex} (tablecloth hanging), under:'#hex'}
export function stdTable(g, sc, o) {
  const L = sc.L;
  const { cx, farY, nearY, fw, nw, tray, rimW } = L;
  const th = L.thick;
  const cr = (o.corner ?? 0.5) * L.unit * 0.08;
  const top = [[cx - fw, farY], [cx + fw, farY], [cx + nw, nearY], [cx - nw, nearY]];
  // soft contact shadow under table onto floor/whatever is below
  g.save();
  // dark under the table close to the edge, fading out further down (stage may end well above the canvas bottom)
  const uc = o.under || '#000000', uEnd = Math.max(nearY + 2, Math.min(sc.h, nearY + L.st.h * 0.22));
  const ug = lg(g, 0, nearY, 0, uEnd, [[0, rgba(uc, 0.85)], [0.5, rgba(uc, 0.6)], [1, rgba(uc, 0.18)]]);
  g.fillStyle = ug;
  poly(g, [[cx - nw * 1.02, nearY], [cx + nw * 1.02, nearY], [cx + nw * 1.08, uEnd], [cx - nw * 1.08, uEnd]]);
  g.fill();
  g.fillStyle = rgba(uc, 0.18);
  poly(g, [[cx - nw * 1.08, uEnd - 0.5], [cx + nw * 1.08, uEnd - 0.5], [cx + nw * 1.12, sc.h + 2], [cx - nw * 1.12, sc.h + 2]]);
  g.fill();
  // apron / front edge
  const ap = [[cx - nw, nearY - cr * 0.3], [cx + nw, nearY - cr * 0.3], [cx + nw * 1.004, nearY + th], [cx - nw * 1.004, nearY + th]];
  if (o.cloth) {
    const cl = o.cloth;
    const ch = th * 4.5;
    g.fillStyle = cl.tex ? g.createPattern(cl.tex, 'repeat') : cl.color;
    rpoly(g, [[cx - nw * 1.01, nearY - 2], [cx + nw * 1.01, nearY - 2], [cx + nw * 1.03, nearY + ch], [cx - nw * 1.03, nearY + ch]], cr * 0.3);
    g.fill();
    // folds
    for (let i = 0; i < 18; i++) {
      const x = cx - nw + (i + 0.5) * (2 * nw / 18);
      g.fillStyle = lg(g, x - nw / 18, 0, x + nw / 18, 0, [[0, 'rgba(0,0,0,0.18)'], [0.5, 'rgba(255,255,255,0.06)'], [1, 'rgba(0,0,0,0.18)']]);
      g.fillRect(x - nw / 18, nearY, nw / 9, ch);
    }
    g.fillStyle = lg(g, 0, nearY, 0, nearY + ch, [[0, 'rgba(0,0,0,0.05)'], [1, 'rgba(0,0,0,0.5)']]);
    g.fillRect(cx - nw * 1.03, nearY, nw * 2.06, ch);
  } else {
    const ec = o.edge || '#3a2414';
    if (o.edgeTex) { g.fillStyle = g.createPattern(o.edgeTex, 'repeat'); poly(g, ap); g.fill(); }
    else { g.fillStyle = ec; poly(g, ap); g.fill(); }
    g.fillStyle = lg(g, 0, nearY - cr * 0.3, 0, nearY + th, [[0, 'rgba(255,240,220,0.22)'], [0.12, 'rgba(255,255,255,0.0)'], [0.6, 'rgba(0,0,0,0.25)'], [1, 'rgba(0,0,0,0.6)']]);
    poly(g, ap); g.fill();
    g.fillStyle = lg(g, cx - nw, 0, cx + nw, 0, [[0, 'rgba(0,0,0,0.45)'], [0.25, 'rgba(0,0,0,0)'], [0.75, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0.45)']]);
    poly(g, ap); g.fill();
  }
  // table top
  g.save();
  rpoly(g, top, cr);
  g.clip();
  if (o.top) {
    const p = g.createPattern(o.top, 'repeat');
    const s = (o.topScale || 1) * L.unit / 900;
    p.setTransform(new DOMMatrix([s, 0, 0, s, cx, farY]));
    g.fillStyle = p;
  } else g.fillStyle = o.topColor || '#6b4426';
  g.fillRect(cx - nw - 5, farY - 5, nw * 2 + 10, nearY - farY + 10);
  if (o.topTint) { g.fillStyle = o.topTint; g.fillRect(cx - nw - 5, farY - 5, nw * 2 + 10, nearY - farY + 10); }
  // lighting on the top: pool of light in the middle, darker far edge and corners
  const light = o.light || '#ffe6c0';
  g.globalCompositeOperation = 'multiply';
  g.fillStyle = rg(g, cx, (farY + nearY) / 2, 0, nw * 1.1, [[0, '#ffffff'], [0.55, '#d8d0c8'], [1, '#6d6460']]);
  g.fillRect(cx - nw - 5, farY - 5, nw * 2 + 10, nearY - farY + 10);
  g.fillStyle = lg(g, 0, farY, 0, nearY, [[0, '#8a8480'], [0.18, '#ffffff'], [1, '#e6e0da']]);
  g.fillRect(cx - nw - 5, farY - 5, nw * 2 + 10, nearY - farY + 10);
  g.globalCompositeOperation = 'source-over';
  glow(g, cx, (farY + tray.y + tray.h * 0.4) / 2 + tray.h * 0.2, nw * 0.9, light, 0.12 + (o.gloss || 0) * 0.08, 2, 0.45);
  if (o.gloss) {
    // glossy reflection streak of the room lights
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = lg(g, 0, farY, 0, farY + (nearY - farY) * 0.35, [[0, rgba(light, 0.18 * o.gloss)], [1, rgba(light, 0)]]);
    g.fillRect(cx - nw, farY, nw * 2, (nearY - farY) * 0.35);
    g.globalCompositeOperation = 'source-over';
  }
  g.restore();
  // top edge highlight (bevel)
  g.strokeStyle = rgba(o.bevel || '#fff2dc', 0.35);
  g.lineWidth = Math.max(1, L.unit * 0.003);
  rpoly(g, top, cr); g.stroke();
  g.restore();

  // tray / play surface
  stdTray(g, sc, o);
}

export function stdTray(g, sc, o) {
  const L = sc.L, r = L.tray, rimW = L.rimW * (o.rimScale || 1);
  const rr = Math.min(r.w, r.h) * (o.trayRadius ?? 0.07);
  // drop shadow of the tray rim on the table
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.55)';
  g.shadowBlur = rimW * 2.2;
  g.shadowOffsetY = rimW * 0.6;
  roundRect(g, r.x - rimW, r.y - rimW, r.w + rimW * 2, r.h + rimW * 2, rr + rimW);
  g.fillStyle = o.rim || '#5a3a22';
  g.fill();
  g.restore();
  // rim body with bevel
  const rim = o.rim || '#5a3a22';
  roundRect(g, r.x - rimW, r.y - rimW, r.w + rimW * 2, r.h + rimW * 2, rr + rimW);
  if (o.rimTex) { const p = g.createPattern(o.rimTex, 'repeat'); g.fillStyle = p; g.fill(); }
  const style = o.rimStyle || 'wood';
  const hi = style === 'metal' ? 0.6 : style === 'leather' ? 0.18 : 0.3;
  g.fillStyle = lg(g, 0, r.y - rimW, 0, r.y + r.h + rimW, [
    [0, rgba(shade(rim, hi), o.rimTex ? 0.55 : 1)], [0.03, rgba(rim, o.rimTex ? 0.3 : 1)], [0.5, rgba(shade(rim, -0.1), o.rimTex ? 0.2 : 1)],
    [0.97, rgba(shade(rim, -0.25), o.rimTex ? 0.35 : 1)], [1, rgba(shade(rim, -0.5), o.rimTex ? 0.5 : 1)]]);
  g.fill();
  if (style === 'metal') {
    g.strokeStyle = 'rgba(255,255,240,0.55)'; g.lineWidth = Math.max(1, rimW * 0.12);
    roundRect(g, r.x - rimW * 0.55, r.y - rimW * 0.55, r.w + rimW * 1.1, r.h + rimW * 1.1, rr + rimW * 0.55); g.stroke();
  }
  if (style === 'leather') { // stitching
    g.setLineDash([rimW * 0.35, rimW * 0.3]);
    g.strokeStyle = 'rgba(255,230,190,0.45)'; g.lineWidth = Math.max(0.7, rimW * 0.07);
    roundRect(g, r.x - rimW * 0.5, r.y - rimW * 0.5, r.w + rimW, r.h + rimW, rr + rimW * 0.5); g.stroke();
    g.setLineDash([]);
  }
  g.strokeStyle = rgba(shade(rim, 0.45), 0.6); g.lineWidth = Math.max(1, rimW * 0.08);
  roundRect(g, r.x - rimW + 0.5, r.y - rimW + 0.5, r.w + rimW * 2 - 1, r.h + rimW * 2 - 1, rr + rimW); g.stroke();
  // surface
  g.save();
  roundRect(g, r.x, r.y, r.w, r.h, rr);
  g.clip();
  if (o.tray) {
    const p = g.createPattern(o.tray, 'repeat');
    const s = (o.trayScale || 1) * L.unit / 900;
    p.setTransform(new DOMMatrix([s, 0, 0, s, r.x, r.y]));
    g.fillStyle = p;
  } else g.fillStyle = o.trayColor || '#1f6b3a';
  g.fillRect(r.x, r.y, r.w, r.h);
  // light pool + falloff
  const light = o.light || '#fff0d8';
  g.globalCompositeOperation = 'multiply';
  g.fillStyle = rg(g, r.x + r.w / 2, r.y + r.h * 0.45, 0, Math.hypot(r.w, r.h) * 0.62, [[0, '#ffffff'], [0.6, '#dcd6d0'], [1, '#77706c']]);
  g.fillRect(r.x, r.y, r.w, r.h);
  g.globalCompositeOperation = 'source-over';
  glow(g, r.x + r.w / 2, r.y + r.h * 0.45, r.w * 0.55, light, o.trayGlow ?? 0.1, 2, (r.h / r.w) * 1.4);
  // inner shadow from the rim (stronger at the far edge)
  const sh = rimW * 1.6;
  g.fillStyle = lg(g, 0, r.y, 0, r.y + sh * 1.6, [[0, 'rgba(0,0,0,0.55)'], [1, 'rgba(0,0,0,0)']]);
  g.fillRect(r.x, r.y, r.w, sh * 1.6);
  g.fillStyle = lg(g, r.x, 0, r.x + sh, 0, [[0, 'rgba(0,0,0,0.35)'], [1, 'rgba(0,0,0,0)']]);
  g.fillRect(r.x, r.y, sh, r.h);
  g.fillStyle = lg(g, r.x + r.w, 0, r.x + r.w - sh, 0, [[0, 'rgba(0,0,0,0.35)'], [1, 'rgba(0,0,0,0)']]);
  g.fillRect(r.x + r.w - sh, r.y, sh, r.h);
  g.fillStyle = lg(g, 0, r.y + r.h, 0, r.y + r.h - sh * 0.6, [[0, 'rgba(255,255,255,0.08)'], [1, 'rgba(255,255,255,0)']]);
  g.fillRect(r.x, r.y + r.h - sh * 0.6, r.w, sh * 0.6);
  if (o.trayLines) { // subtle inner border line (printed on felt)
    g.strokeStyle = o.trayLines; g.lineWidth = Math.max(1, rimW * 0.1);
    roundRect(g, r.x + rimW * 0.9, r.y + rimW * 0.9, r.w - rimW * 1.8, r.h - rimW * 1.8, Math.max(2, rr - rimW * 0.9)); g.stroke();
  }
  g.restore();
}

// default foreground: vignette
export function stdFront(g, sc, a = 0.5, col = '#000000') {
  vignette(g, sc.w, sc.h, a, col);
}

// ------------------------------------------------------------------ shared room shell
// Paints back wall, side walls, ceiling and floor with textures. o: {wall, wallTex, wallMpp, side, sideTex, floorTex, floorMpp,
// ceil, ceilTex, ceilMpp, skirting, crown, light:'#hex' ambient tint}
export function roomShell(g, sc, o) {
  const L = sc.L, V = sc.V, m = sc.m;
  const { W, D, Hc } = L;
  const x0 = -m, x1 = sc.w + m, y0 = -m, y1 = sc.h + m;
  const BL = V.p(-W / 2, 0, D), BR = V.p(W / 2, 0, D), TL = V.p(-W / 2, Hc, D), TR = V.p(W / 2, Hc, D);
  const zN = 0.35;
  const far = (X, Y) => V.p(X, Y, zN);
  // ceiling
  g.save();
  poly(g, [[x0, y0], [x1, y0], TR, TL]);
  g.clip();
  g.fillStyle = o.ceil || '#d8d0c4';
  g.fillRect(x0, y0, x1 - x0, TL[1] - y0 + 1);
  if (o.ceilTex) ceilTex(g, V, o.ceilTex, o.ceilMpp || 0.01, { Y: Hc, zFar: D, yTop: y0 });
  g.fillStyle = lg(g, 0, y0, 0, TL[1], [[0, 'rgba(0,0,0,0.35)'], [1, 'rgba(0,0,0,0.05)']]);
  g.fillRect(x0, y0, x1 - x0, TL[1] - y0 + 1);
  g.restore();
  // floor (extends under the side walls' bottom edges to the screen edges)
  const edgeZ = (X, xe) => Math.max(0.05, (X * V.f) / (xe - V.cx));
  const EL = V.p(-W / 2, 0, edgeZ(-W / 2, x0)), ER = V.p(W / 2, 0, edgeZ(W / 2, x1));
  const floorPoly = [BL, BR, ER, [x1, Math.max(y1, ER[1])], [x0, Math.max(y1, EL[1])], EL];
  g.save();
  poly(g, floorPoly);
  g.clip();
  g.fillStyle = o.floor || '#7a5634';
  g.fillRect(x0, BL[1], x1 - x0, y1 - BL[1]);
  if (o.floorTex) floorTex(g, V, o.floorTex, o.floorMpp || 0.004, { zFar: D, yBot: y1, offX: o.floorOffX || 0 });
  // distance darkening & reflections
  g.fillStyle = lg(g, 0, BL[1], 0, y1, [[0, 'rgba(0,0,0,0.35)'], [0.25, 'rgba(0,0,0,0.08)'], [1, 'rgba(0,0,0,0.2)']]);
  g.fillRect(x0, BL[1], x1 - x0, y1 - BL[1]);
  g.restore();
  // side walls
  for (const side of [-1, 1]) {
    const X = (side * W) / 2;
    const B0 = V.p(X, 0, D), B1 = V.p(X, Hc, D);
    const xe = side < 0 ? x0 : x1;
    g.save();
    // wall polygon: from back edge to screen edge
    const zE = (X * V.f) / (xe - V.cx);
    const E0 = V.p(X, 0, Math.max(0.05, zE)), E1 = V.p(X, Hc, Math.max(0.05, zE));
    poly(g, [B1, B0, E0, E1]);
    g.clip();
    g.fillStyle = o.side || o.wall || '#cfc6b8';
    g.fillRect(Math.min(xe, B0[0]) - 2, y0, Math.abs(B0[0] - xe) + 4, y1 - y0);
    if (o.sideTex || o.wallTex) wallTex(g, V, o.sideTex || o.wallTex, o.sideMpp || o.wallMpp || 0.004, { X, zFar: D, xEnd: xe });
    // shading: side walls darker, darker towards camera edge
    g.fillStyle = lg(g, B0[0], 0, xe, 0, [[0, 'rgba(0,0,0,0.18)'], [1, 'rgba(0,0,0,0.42)']]);
    g.fillRect(Math.min(xe, B0[0]) - 2, y0, Math.abs(B0[0] - xe) + 4, y1 - y0);
    g.restore();
  }
  // back wall
  g.save();
  poly(g, [TL, TR, BR, BL]);
  g.clip();
  g.fillStyle = o.wall || '#e6ddd0';
  g.fillRect(TL[0], TL[1], BR[0] - TL[0], BR[1] - TL[1]);
  if (o.wallTex) {
    const p = g.createPattern(o.wallTex, 'repeat');
    const s = L.k * (o.wallMpp || 0.004);
    p.setTransform(new DOMMatrix([s, 0, 0, s, BL[0], BL[1]]));
    g.fillStyle = p;
    g.fillRect(TL[0], TL[1], BR[0] - TL[0], BR[1] - TL[1]);
  }
  g.restore();
  // skirting boards & crown moulding along back + side walls
  if (o.skirting) {
    const sk = o.skirting, hgt = o.skirtH || 0.1;
    g.fillStyle = sk;
    poly(g, [V.p(-W / 2, hgt, D), V.p(W / 2, hgt, D), BR, BL]); g.fill();
    for (const side of [-1, 1]) {
      const X = side * W / 2;
      poly(g, [V.p(X, hgt, D), V.p(X, hgt, zN), V.p(X, 0, zN), V.p(X, 0, D)]);
      g.fillStyle = shade(sk, -0.25); g.fill();
    }
    g.strokeStyle = shade(sk, 0.3); g.lineWidth = Math.max(1, L.k * 0.012);
    g.beginPath(); g.moveTo(...V.p(-W / 2, hgt, D)); g.lineTo(...V.p(W / 2, hgt, D)); g.stroke();
  }
  if (o.crown) {
    const c = o.crown, hgt = o.crownH || 0.08;
    g.fillStyle = c;
    poly(g, [TL, TR, V.p(W / 2, Hc - hgt, D), V.p(-W / 2, Hc - hgt, D)]); g.fill();
    g.fillStyle = 'rgba(0,0,0,0.15)';
    poly(g, [V.p(-W / 2, Hc - hgt, D), V.p(W / 2, Hc - hgt, D), V.p(W / 2, Hc - hgt * 1.3, D), V.p(-W / 2, Hc - hgt * 1.3, D)]); g.fill();
    for (const side of [-1, 1]) {
      const X = side * W / 2;
      poly(g, [V.p(X, Hc, D), V.p(X, Hc, zN), V.p(X, Hc - hgt, zN), V.p(X, Hc - hgt, D)]);
      g.fillStyle = shade(c, -0.2); g.fill();
    }
  }
  // corner ambient occlusion (wall-wall, wall-floor, wall-ceiling)
  const ao = o.ao ?? 0.35;
  const aoW = L.k * 0.35;
  g.save();
  poly(g, [TL, TR, BR, BL]); g.clip();
  g.fillStyle = lg(g, 0, BL[1], 0, BL[1] - aoW, [[0, `rgba(0,0,0,${ao})`], [1, 'rgba(0,0,0,0)']]); g.fillRect(TL[0], BL[1] - aoW, BR[0] - TL[0], aoW);
  g.fillStyle = lg(g, 0, TL[1], 0, TL[1] + aoW, [[0, `rgba(0,0,0,${ao * 0.8})`], [1, 'rgba(0,0,0,0)']]); g.fillRect(TL[0], TL[1], BR[0] - TL[0], aoW);
  g.fillStyle = lg(g, TL[0], 0, TL[0] + aoW, 0, [[0, `rgba(0,0,0,${ao})`], [1, 'rgba(0,0,0,0)']]); g.fillRect(TL[0], TL[1], aoW, BL[1] - TL[1]);
  g.fillStyle = lg(g, TR[0], 0, TR[0] - aoW, 0, [[0, `rgba(0,0,0,${ao})`], [1, 'rgba(0,0,0,0)']]); g.fillRect(TR[0] - aoW, TL[1], aoW, BL[1] - TL[1]);
  g.restore();
  g.save();
  poly(g, floorPoly); g.clip();
  g.fillStyle = lg(g, 0, BL[1], 0, BL[1] + aoW * 0.6, [[0, `rgba(0,0,0,${ao})`], [1, 'rgba(0,0,0,0)']]);
  g.fillRect(x0, BL[1], x1 - x0, aoW * 0.6);
  g.restore();
  return { BL, BR, TL, TR };
}

// projected quad on the back wall (X0..X1, Y0..Y1 at depth Z)
export function wallRect(V, X0, Y0, X1, Y1, Z) {
  const a = V.p(X0, Y1, Z), b = V.p(X1, Y0, Z);
  return { x: a[0], y: a[1], w: b[0] - a[0], h: b[1] - a[1] };
}
// quad on a side wall
export function sideQuad(V, X, Z0, Z1, Y0, Y1) {
  // returned in screen order: top-left, top-right, bottom-right, bottom-left (so content is not mirrored)
  if (X < 0) return [V.p(X, Y1, Z0), V.p(X, Y1, Z1), V.p(X, Y0, Z1), V.p(X, Y0, Z0)];
  return [V.p(X, Y1, Z1), V.p(X, Y1, Z0), V.p(X, Y0, Z0), V.p(X, Y0, Z1)];
}

import { floorTex, ceilTex, wallTex } from './common.js';
export { TAU, blob, glow };
