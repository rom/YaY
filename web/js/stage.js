// The stage: composes the venue (scene), the opponents (actors), the dice
// (2D canvas or 3D WebGL) and effects into layered canvases, and keeps them
// laid out around the HTML UI.
//
//   #scene  (2D)  scene back · actors · table · dice (2D view) · scene front
//   #gl     (3D)  the dice tray in three.js (3D view only)
//   #fx     (2D)  dice cup, score pop-ups, particles; cinematics use #cine

import { DiceSim } from './render/dicesim.js';
import { Dice2D } from './render/dice2d.js';
import * as S from './settings.js';

let Scenes = null, Chars = null;
export async function loadArt() {
  try { Scenes = await import('./art/scenes.js'); } catch (e) { console.warn('scenes unavailable', e); }
  try { Chars = await import('./art/characters.js'); } catch (e) { console.warn('characters unavailable', e); }
  return { Scenes, Chars };
}
export const art = () => ({ Scenes, Chars });

function fallbackScene() {
  let w = 1, h = 1, stage = null;
  return {
    palette: { felt: '#1f6b3f', wood: '#5a3520', light: '#fff1d6', ambient: '#2a2030', accent: '#e9c46a' },
    resize(W, H) { w = W; h = H; },
    setStage(r) { stage = r; },
    drawBack(ctx) {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#2b1d2e'); g.addColorStop(1, '#120c14');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    },
    seats(n) { const r = stage || { x: 0, y: 0, w, h }; return Array.from({ length: n }, (_, i) => ({ x: r.x + r.w * (i + 1) / (n + 1), y: r.y + r.h * 0.5, h: r.h * 0.6 })); },
    drawTable() {},
    tableRect() { const r = stage || { x: 0, y: 0, w, h }; return { x: r.x + r.w * 0.08, y: r.y + r.h * 0.52, w: r.w * 0.84, h: r.h * 0.44 }; },
    drawFront() {},
    dispose() {},
  };
}

export class Stage {
  constructor() {
    this.cv = document.getElementById('scene');
    this.ctx = this.cv.getContext('2d');
    this.fxCv = document.getElementById('fx');
    this.fx = this.fxCv.getContext('2d');
    this.glCv = document.getElementById('gl');
    this.sim = new DiceSim(5);
    this.d2 = new Dice2D(this.sim);
    this.d3 = null;
    this.view = '2d';
    this.scene = fallbackScene();
    this.sceneId = null;
    this.actors = []; // {id, actor, seat}
    this.active = -1; // index of the actor whose turn it is
    this.popups = [];
    this.particles = [];
    this.bubbles = [];
    this.t = 0;
    this.last = performance.now();
    this.w = 1; this.h = 1;
    this.stageRect = { x: 0, y: 0, w: 1, h: 1 };
    this.tableRect = { x: 0, y: 0, w: 1, h: 1 };
    this.onLand = null;
    this.sim.onLand = (d, k) => this.onLand && this.onLand(d, k);
    this.paused = false;
    this.layoutFn = null;
    window.addEventListener('resize', () => this.resize());
    requestAnimationFrame((n) => this.frame(n));
  }

  setScene(id, opts = {}) {
    if (this.scene && this.scene.dispose) this.scene.dispose();
    this.sceneId = id;
    try { this.scene = Scenes ? Scenes.createScene(id, opts) : fallbackScene(); } catch (e) { console.error(e); this.scene = fallbackScene(); }
    this.resize();
    this.applyColors();
  }

  applyColors() {
    const pal = this.scene.palette || {};
    const felt = S.get('felt');
    const colors = { felt: felt !== 'scene' && S.FELT_COLORS[felt] ? S.FELT_COLORS[felt] : pal.felt || '#1f6b3f', wood: pal.wood || '#5a3520', light: pal.light || '#ffffff' };
    if (this.d3) this.d3.setColors(colors);
    document.documentElement.style.setProperty('--venue-accent', pal.accent || '#e9c46a');
  }

  setActors(ids) {
    this.actors = ids.map((id) => {
      let actor = null;
      try { actor = Chars ? Chars.createActor(id, {}) : null; } catch (e) { console.error(e); }
      return { id, actor };
    });
    this.layoutActors();
  }

  setDiceCount(n) {
    if (this.sim.dice.length === n) return;
    this.sim.setCount(n);
    this.d2.setRect(this.tableRect);
    if (this.d3) this.d3.setSim(this.sim);
    this.resize();
  }

  async setView(view) {
    this.view = view;
    if (view === '3d' && !this.d3) {
      try {
        const { Dice3D } = await import('./render/dice3d.js');
        this.d3 = new Dice3D(this.glCv, this.sim);
        this.d3.setSkin(this.d2.skinId);
        this.d3.setNumbers(this.d2.numbers);
        this.applyColors();
      } catch (e) {
        console.error('3D view unavailable', e);
        this.view = '2d';
      }
    }
    this.glCv.classList.toggle('hidden', this.view !== '3d');
    this.resize();
    return this.view;
  }

  setDiceStyle(skinId, numbers) {
    this.d2.skinId = skinId; this.d2.numbers = numbers;
    if (this.d3) { this.d3.setSkin(skinId); this.d3.setNumbers(numbers); }
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.w = w; this.h = h;
    const dpr = S.renderScale(w, h);
    this.dpr = dpr;
    for (const c of [this.cv, this.fxCv]) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    this.stageRect = this.layoutFn ? this.layoutFn(w, h) : { x: 0, y: 0, w, h };
    try {
      this.scene.resize(w, h, dpr);
      if (this.scene.setStage) this.scene.setStage(this.stageRect);
      this.tableRect = this.scene.tableRect();
    } catch (e) { console.error(e); }
    // make sure the dice area is usable on small screens
    const tr = this.tableRect;
    const minH = Math.min(this.stageRect.h * 0.5, 150);
    if (tr.h < minH) { tr.y -= (minH - tr.h); tr.h = minH; }
    this.d2.setRect(tr);
    if (this.d3) this.d3.resize(w, h, Math.min(dpr, 2), tr);
    this.layoutActors();
  }

  layoutActors() {
    if (!this.actors.length) return;
    let seats = [];
    try { seats = this.scene.seats(this.actors.length) || []; } catch (e) { console.error(e); }
    this.actors.forEach((a, i) => { a.seat = seats[i] || { x: this.w / 2, y: this.h / 2, h: this.h / 2 }; });
  }

  // --- effects -------------------------------------------------------------------
  popup(text, x, y, opts = {}) {
    this.popups.push({ text, x, y, t: 0, dur: opts.dur || 1.6, color: opts.color || '#ffe08a', size: opts.size || 1 });
  }
  burst(x, y, n = 40, colors = ['#ffd23f', '#ff5d8f', '#3df5ff', '#9dff6a', '#ffffff']) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = 120 + Math.random() * 380;
      this.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 200, t: 0, dur: 1 + Math.random() * 0.8, c: colors[i % colors.length], r: 2 + Math.random() * 4, spin: Math.random() * 10 });
    }
  }
  diceCenter() {
    const r = this.tableRect;
    return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
  }
  seatOf(i) { const a = this.actors[i]; return a && a.seat; }

  pickDie(px, py) { return this.view === '3d' && this.d3 ? this.d3.pick(px, py) : this.d2.pick(px, py); }
  dieScreenPos(i) {
    const d = this.sim.dice[i];
    return d ? this.d2.toScreen(d.x, d.y, d.z) : [0, 0];
  }
  setFocus(i) { this.d2.focus = i; if (this.d3) this.d3.focus = i; }
  setHint(mask) { this.d2.hint = mask; if (this.d3) this.d3.hint = mask; }

  // --- frame loop ----------------------------------------------------------------
  frame(now) {
    requestAnimationFrame((n) => this.frame(n));
    let dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    if (document.hidden) return;
    if (this.hold) return; // a cinematic covers everything
    this.t += dt;
    const t = this.t;
    this.sim.step(dt);
    const ctx = this.ctx, w = this.w, h = this.h, dpr = this.dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    try { this.scene.drawBack(ctx, t); } catch (e) { this.fail(e); }
    this.actors.forEach((a, i) => {
      if (!a.actor || !a.seat) return;
      try {
        a.actor.update(dt);
        const dc = this.diceCenter();
        if (a.actor.lookAt) a.actor.lookAt(dc.x, dc.y);
        a.actor.draw(ctx, a.seat.x, a.seat.y, a.seat.h, { framing: 'seated', highlight: i === this.active, light: this.scene.palette && this.scene.palette.light });
      } catch (e) { this.fail(e); }
    });
    try { this.scene.drawTable(ctx, t); } catch (e) { this.fail(e); }
    const cup = this.d2.cup;
    if (cup) { cup.t += dt; if (cup.t > cup.dur) this.d2.cup = null; }
    if (this.view === '2d') this.d2.draw(ctx, t, dt);
    try { this.scene.drawFront(ctx, t); } catch (e) { this.fail(e); }
    if (this.view === '3d' && this.d3) this.d3.render(t, dt);

    // fx layer
    const fx = this.fx;
    fx.setTransform(dpr, 0, 0, dpr, 0, 0);
    fx.clearRect(0, 0, w, h);
    if (this.view === '3d' && this.d2.cup) { this.d2.drawCup(fx, t); }
    this.drawParticles(fx, dt);
    this.drawPopups(fx, dt);
    if (this.onFrame) this.onFrame(dt, t);
  }

  fail(e) { if (!this._failed) { this._failed = true; console.error(e); } }

  drawParticles(ctx, dt) {
    this.particles = this.particles.filter((p) => (p.t += dt) < p.dur);
    for (const p of this.particles) {
      p.vy += 700 * dt; p.vx *= 0.99;
      p.x += p.vx * dt; p.y += p.vy * dt;
      ctx.save();
      ctx.globalAlpha = 1 - p.t / p.dur;
      ctx.translate(p.x, p.y); ctx.rotate(p.t * p.spin);
      ctx.fillStyle = p.c;
      ctx.fillRect(-p.r, -p.r * 0.5, p.r * 2, p.r);
      ctx.restore();
    }
  }

  drawPopups(ctx, dt) {
    this.popups = this.popups.filter((p) => (p.t += dt) < p.dur);
    const base = Math.max(18, Math.min(this.w, this.h) * 0.05);
    for (const p of this.popups) {
      const k = p.t / p.dur;
      const sc = k < 0.15 ? 0.6 + k / 0.15 * 0.5 : 1.1 - Math.min(0.1, (k - 0.15));
      ctx.save();
      ctx.globalAlpha = k > 0.75 ? (1 - k) / 0.25 : 1;
      ctx.translate(p.x, p.y - k * base * 1.5);
      ctx.scale(sc * p.size, sc * p.size);
      ctx.font = `900 ${base}px "Trebuchet MS", "Segoe UI", system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = base * 0.16; ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(20,10,30,0.85)';
      ctx.strokeText(p.text, 0, 0);
      const g = ctx.createLinearGradient(0, -base / 2, 0, base / 2);
      g.addColorStop(0, '#ffffff'); g.addColorStop(1, p.color);
      ctx.fillStyle = g;
      ctx.fillText(p.text, 0, 0);
      ctx.restore();
    }
  }
}
