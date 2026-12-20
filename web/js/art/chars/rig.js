// YaY – character rig: pose library, pose blending, procedural overlays (breathing, blinking, saccades, visemes).
// SPDX-License-Identifier: GPL-3.0-or-later
import { lerp, clamp, easeInOut, noise1, Spring, rng, win, easeOut, easeIn } from './util.js';

// Arm angles (radians): s = shoulder abduction in the frontal plane (0 = hanging down, + = outwards/up),
// f = shoulder flexion (forward swing towards the viewer), e = elbow bend (+ = forearm folds inwards/up),
// ff = forearm forward angle, w = wrist. L = screen-left arm, R = screen-right arm (the one holding the dice cup).
// Legs: hip forward swing + knee bend. Face: expression channels.
export const DEFAULT = {
  lean: 0, bob: 0, shrug: 0, twist: 0, bend: 0,
  headTilt: 0, headYaw: 0, headPitch: 0,
  Ls: 0.32, Lf: 0.55, Le: 1.75, Lff: 0.55, Lw: 0.1,
  Rs: 0.32, Rf: 0.55, Re: 1.75, Rff: 0.55, Rw: 0.1,
  Lhip: 0, Rhip: 0, Lknee: 0, Rknee: 0, stance: 0,
  smile: 0.25, open: 0, brow: 0, angry: 0, sad: 0, eye: 1, happy: 0, teeth: 0, tongue: 0,
  gx: 0, gy: 0.15, blush: 0, browAsym: 0, smirk: 0, squint: 0,
  cup: 0, cupTilt: 0, spill: 0,
  Lh: 'relaxed', Rh: 'relaxed',
};
const DISCRETE = ['Lh', 'Rh'];

/** Pose library. `base` is a partial param set; `anim(p, t, tp, rnd)` adds procedural motion (t = actor time,
 *  tp = time since pose start). `dur` = natural duration for one-shot poses (then returns to idle). */
export const POSES = {
  idle: {
    base: {},
    anim(p, t) {
      p.lean += 0.025 * Math.sin(t * 0.47);
      p.headTilt += 0.05 * Math.sin(t * 0.31 + 1);
      p.headYaw += 0.12 * noise1(t * 0.18, 3);
      p.Lw += 0.15 * Math.sin(t * 0.7);
      p.Re += 0.04 * Math.sin(t * 0.6 + 2);
    },
  },
  sit: { base: { Lhip: 1.45, Rhip: 1.45, Lknee: 1.45, Rknee: 1.45 }, anim(p, t) { POSES.idle.anim(p, t); } },
  think: {
    base: {
      Rs: 0.42, Rf: 1.05, Re: 2.35, Rff: 0.15, Rw: -0.25, Rh: 'fist',
      Ls: 0.25, Lf: 0.6, Le: 1.95, Lff: 0.45,
      headTilt: -0.12, headYaw: -0.15, headPitch: -0.12, gx: -0.65, gy: -0.7, brow: 0.35, browAsym: 0.6, smile: -0.05, smirk: 0.3, lean: 0.04,
    },
    anim(p, t) {
      p.headTilt += 0.04 * Math.sin(t * 1.3);
      p.gx += 0.15 * Math.sin(t * 0.9);
      p.Lw += 0.25 * Math.max(0, Math.sin(t * 7)); // finger drumming
    },
  },
  shake: {
    base: {
      Rs: 0.55, Rf: 0.6, Re: 1.55, Rff: 0.35, Rh: 'cup', cup: 1, cupTilt: -0.15,
      Ls: 0.3, Lf: 0.5, Le: 1.6, Lff: 0.6,
      smile: 0.55, smirk: 0.4, eye: 1.05, gx: 0.35, gy: 0.35, brow: 0.2, headTilt: 0.06, headYaw: 0.15, lean: -0.03,
    },
    anim(p, t, tp) {
      const k = Math.min(1, tp * 4);
      const s = Math.sin(t * 24);
      p.Re += 0.32 * s * k; p.Rs += 0.12 * Math.sin(t * 24 + 1.2) * k;
      p.cupTilt += 0.35 * Math.sin(t * 24 + 0.6) * k;
      p.bob += 0.35 * Math.abs(s) * k;
      p.headTilt += 0.03 * s * k;
    },
  },
  roll: {
    dur: 0.95,
    base: {
      Rs: 0.35, Rf: 1.25, Re: 0.25, Rff: 1.2, Rh: 'cup', cup: 1, cupTilt: 2.2,
      Ls: 0.32, Lf: 0.5, Le: 1.7, Lff: 0.5, lean: 0.05, smile: 0.6, open: 0.35, teeth: 0.6, eye: 1.15, brow: 0.45, gy: 0.6,
    },
    anim(p, t, tp) {
      // wind up (0..0.28) then throw (0.28..0.45) then follow-through
      const wind = win(tp, 0, 0.28), thr = easeOut(win(tp, 0.28, 0.46));
      const back = 1 - thr;
      p.Rs = lerp(0.35, 1.25, wind * back);
      p.Rf = lerp(1.25, 0.4, wind * back);
      p.Re = lerp(0.25, 2.1, wind * back);
      p.Rff = lerp(1.2, -0.2, wind * back);
      p.cupTilt = lerp(2.2, -0.6, wind * back);
      p.spill = win(tp, 0.33, 0.8);
      p.lean += -0.06 * wind * back + 0.05 * thr;
      p.open = lerp(0.05, 0.4, thr);
    },
  },
  cheer: {
    base: {
      Rs: 2.55, Rf: 0.15, Re: 0.55, Rff: 0.1, Rh: 'fist', Ls: 2.55, Lf: 0.15, Le: 0.55, Lff: 0.1, Lh: 'fist',
      smile: 1, open: 0.6, teeth: 1, happy: 0.55, brow: 0.6, headPitch: -0.15, blush: 0.4,
    },
    anim(p, t) {
      const s = Math.sin(t * 9);
      p.bob -= 1.2 * Math.abs(s);
      p.Re += 0.3 * s; p.Le -= 0.3 * s;
      p.headTilt += 0.06 * s;
    },
  },
  yatzy: {
    base: {
      Rs: 2.75, Rf: 0.1, Re: 0.25, Rff: 0, Rh: 'open', Ls: 2.75, Lf: 0.1, Le: 0.25, Lff: 0, Lh: 'open',
      smile: 1, open: 1, teeth: 1, tongue: 0.6, happy: 0.85, brow: 0.9, headPitch: -0.3, blush: 0.7, shrug: 1.2,
    },
    anim(p, t) {
      const s = Math.sin(t * 13);
      p.bob -= 2.2 * Math.abs(Math.sin(t * 6.5));
      p.Rs += 0.18 * s; p.Ls += 0.18 * Math.sin(t * 13 + 1.5);
      p.Rw += 0.5 * Math.sin(t * 20); p.Lw += 0.5 * Math.sin(t * 20 + 1);
      p.headTilt += 0.12 * Math.sin(t * 6.5);
      p.open = 0.8 + 0.2 * Math.sin(t * 9);
    },
  },
  sad: {
    base: {
      Rs: 0.12, Rf: 0.35, Re: 1.2, Rff: 0.75, Ls: 0.12, Lf: 0.35, Le: 1.2, Lff: 0.75,
      shrug: -1.4, headPitch: 0.45, headTilt: 0.12, sad: 1, smile: -0.7, eye: 0.62, gy: 0.9, gx: -0.2, lean: 0.03,
    },
    anim(p, t) {
      p.headTilt += 0.03 * Math.sin(t * 0.6);
      p.shrug += 0.4 * Math.sin(t * 0.8); // sighing
    },
  },
  angry: {
    base: {
      Rs: 0.45, Rf: 0.7, Re: 1.5, Rff: 0.6, Rh: 'fist', Ls: 0.45, Lf: 0.7, Le: 1.5, Lff: 0.6, Lh: 'fist',
      angry: 1, smile: -0.6, open: 0.22, teeth: 1, eye: 1.05, squint: 0.3, lean: 0, headPitch: 0.15, blush: 0.75, shrug: 0.8, gy: 0.4,
    },
    anim(p, t) {
      const pound = Math.max(0, Math.sin(t * 7));
      p.Re -= 0.35 * pound; p.Le -= 0.35 * Math.max(0, Math.sin(t * 7 + Math.PI));
      p.headTilt += 0.04 * Math.sin(t * 14);
      p.bob += 0.3 * pound;
    },
  },
  laugh: {
    base: {
      Rs: 0.35, Rf: 0.5, Re: 1.95, Rff: 0.4, Rh: 'open', Ls: 0.6, Lf: 0.4, Le: 1.6, Lff: 0.45,
      smile: 1, open: 0.75, teeth: 1, tongue: 0.4, happy: 1, brow: 0.5, headPitch: -0.3, blush: 0.6,
    },
    anim(p, t) {
      const s = Math.sin(t * 15);
      p.bob += 0.6 * s; p.shrug += 0.6 * s;
      p.open = 0.55 + 0.3 * Math.abs(Math.sin(t * 7.5));
      p.headTilt += 0.08 * Math.sin(t * 2.1);
      p.lean += 0.03 * Math.sin(t * 2.1);
    },
  },
  wave: {
    dur: 2.2,
    base: {
      Rs: 2.05, Rf: 0.25, Re: 1.15, Rff: 0.1, Rh: 'open', Rw: 0,
      smile: 0.9, open: 0.3, teeth: 0.8, brow: 0.45, headTilt: 0.1, happy: 0.2, blush: 0.2,
    },
    anim(p, t) {
      p.Re += 0.45 * Math.sin(t * 10); p.Rw += 0.25 * Math.sin(t * 10 - 1);
      p.headTilt += 0.03 * Math.sin(t * 5);
    },
  },
  talk: {
    base: {
      Ls: 0.45, Lf: 0.6, Le: 1.25, Lff: 0.8, Lh: 'open', Lw: -0.4, smile: 0.4, brow: 0.25,
    },
    anim(p, t) {
      p.Le += 0.25 * noise1(t * 1.7, 1); p.Ls += 0.12 * noise1(t * 1.3, 2);
      p.Re += 0.15 * noise1(t * 1.1, 5);
      p.headYaw += 0.15 * noise1(t * 0.9, 4); p.headPitch += 0.06 * Math.sin(t * 3);
      p.brow += 0.3 * Math.max(0, noise1(t * 2.3, 6));
    },
  },
  point: {
    dur: 2,
    base: {
      Rs: 0.5, Rf: 1.25, Re: 0.25, Rff: 1.25, Rh: 'point', Rw: 0,
      smile: 0.55, smirk: 0.7, brow: 0.2, browAsym: 0.8, squint: 0.25, headTilt: -0.08, lean: 0.03, gy: 0.5,
    },
    anim(p, t, tp) {
      const jab = Math.max(0, Math.sin(tp * 9)) * Math.exp(-tp * 0.8);
      p.Rf += 0.12 * jab; p.Rff += 0.15 * jab;
    },
  },
  facepalm: {
    dur: 2.4,
    base: {
      Rs: 0.42, Rf: 1.0, Re: 2.45, Rff: 0.35, Rh: 'flat', Rw: -0.15,
      Ls: 0.2, Lf: 0.4, Le: 1.5, Lff: 0.6,
      headPitch: 0.4, headTilt: 0.2, eye: 0.0, sad: 0.6, smile: -0.4, shrug: -0.6,
    },
    anim(p, t) { p.headTilt += 0.05 * Math.sin(t * 2.4); p.Rw += 0.05 * Math.sin(t * 2.4); },
  },
  clap: {
    base: {
      Rs: 0.4, Rf: 0.95, Re: 1.85, Rff: 0.7, Rh: 'flat', Ls: 0.4, Lf: 0.95, Le: 1.85, Lff: 0.7, Lh: 'flat',
      smile: 0.85, open: 0.3, teeth: 0.8, happy: 0.35, brow: 0.4, blush: 0.3,
    },
    anim(p, t) {
      const c = 0.5 + 0.5 * Math.sin(t * 16);
      p.Re += 0.45 * c - 0.3; p.Le += 0.45 * c - 0.3;
      p.bob += 0.2 * c;
    },
  },
  walk: {
    base: { twist: 0.55, Ls: 0.12, Lf: 0, Le: 0.25, Lff: 0, Rs: 0.12, Rf: 0, Re: 0.25, Rff: 0, smile: 0.45, gy: 0, headYaw: 0.45 },
    anim(p, t) {
      const ph = t * 6.2;
      const s = Math.sin(ph);
      p.Lhip = 0.5 * s; p.Rhip = -0.5 * s;
      p.Lknee = Math.max(0, -Math.sin(ph + 0.9)) * 0.95 + 0.08;
      p.Rknee = Math.max(0, Math.sin(ph + 0.9)) * 0.95 + 0.08;
      p.Lf = -0.45 * s; p.Rf = 0.45 * s;
      p.Lff = p.Lf + 0.35; p.Rff = p.Rf + 0.35;
      p.Le = 0.25 + 0.15 * Math.max(0, s); p.Re = 0.25 + 0.15 * Math.max(0, -s);
      p.headTilt += 0.03 * s; p.lean += 0.02 * s;
      p.shrug += 0.3 * Math.cos(ph * 2);
    },
  },
  bow: {
    dur: 2.2,
    base: {
      bend: 0.75, Rs: 0.3, Rf: 1.1, Re: 2.2, Rff: 0.4, Rh: 'flat', Ls: 0.85, Lf: -0.2, Le: 0.25, Lff: -0.3, Lh: 'open',
      headPitch: 0.55, smile: 0.5, eye: 0.35, happy: 0.2, Lhip: 0, Rhip: 0,
    },
    anim(p, t, tp) {
      const k = Math.sin(clamp(tp / 1.8, 0, 1) * Math.PI);
      const e = easeInOut(Math.min(1, k * 1.6));
      for (const key of ['bend', 'headPitch']) p[key] *= e;
      p.eye = lerp(1, 0.35, e);
    },
  },
};
POSES.sit.base = { ...POSES.sit.base };

// ------------------------------------------------------------------ rig state machine
export class Rig {
  constructor(seed = 1, temperament = 1) {
    this.R = rng(seed);
    this.t = this.R() * 100;
    this.temper = temperament;      // idle energy multiplier
    this.cur = 'idle'; this.curStart = this.t;
    this.prev = null; this.prevStart = 0; this.blendStart = 0; this.blendDur = 0.35;
    this.returnAt = Infinity; this.loop = true;
    this.blinkT = 1 + this.R() * 3; this.blink = 0;
    this.sacT = 0.5; this.sacX = 0; this.sacY = 0; this.sx = 0; this.sy = 0;
    this.sayUntil = 0; this.sayStart = 0;
    this.look = null; // {x,y} in head-relative normalized coords
    this.hairSpring = new Spring(55, 6);
    this.earSpring = new Spring(90, 5);
    this.lastHead = 0; this.headVel = 0;
    this.params = { ...DEFAULT };
    this.out = { ...DEFAULT };
  }
  setPose(pose, opts = {}) {
    if (!POSES[pose]) pose = 'idle';
    if (pose === this.cur && !opts.restart) { this._applyDur(pose, opts); return; }
    this.prev = this.cur; this.prevStart = this.curStart;
    this.cur = pose; this.curStart = this.t;
    this.blendStart = this.t; this.blendDur = opts.blend ?? (pose === 'roll' ? 0.12 : 0.35);
    this._applyDur(pose, opts);
  }
  _applyDur(pose, opts) {
    const dur = opts.duration ?? (opts.loop ? Infinity : POSES[pose].dur ?? Infinity);
    this.loop = !!opts.loop || dur === Infinity;
    this.returnAt = dur === Infinity ? Infinity : this.t + dur;
    this.returnTo = opts.then || 'idle';
  }
  say(seconds) { this.sayStart = this.t; this.sayUntil = this.t + seconds; }
  get talking() { return this.t < this.sayUntil; }

  _eval(name, start, out) {
    const P = POSES[name];
    Object.assign(out, DEFAULT, P.base);
    if (P.anim) P.anim(out, this.t, this.t - start, this.R);
    return out;
  }

  update(dt) {
    dt = Math.min(dt, 0.1);
    this.t += dt;
    const t = this.t;
    if (t >= this.returnAt) { this.setPose(this.returnTo); }
    const A = this._eval(this.cur, this.curStart, this._a || (this._a = {}));
    let o = this.out;
    const w = this.prev ? easeInOut((t - this.blendStart) / this.blendDur) : 1;
    if (this.prev && w < 1) {
      const B = this._eval(this.prev, this.prevStart, this._b || (this._b = {}));
      for (const k in A) {
        if (DISCRETE.includes(k)) o[k] = w > 0.5 ? A[k] : B[k];
        else o[k] = lerp(B[k], A[k], w);
      }
    } else {
      Object.assign(o, A);
      if (this.prev && w >= 1) this.prev = null;
    }
    // --- breathing
    const br = Math.sin(t * 1.7);
    o.breath = br;
    o.shrug += 0.25 * br;
    // --- blinking
    this.blinkT -= dt;
    if (this.blinkT <= 0) { this.blink = 0.16; this.blinkT = 1.6 + this.R() * 4 + (this.R() < 0.15 ? -1.4 : 0); }
    let lid = 1;
    if (this.blink > 0) { this.blink -= dt; const b = 1 - Math.abs(this.blink / 0.16 * 2 - 1); lid = 1 - b; }
    o.eye *= lid;
    // --- saccades
    this.sacT -= dt;
    if (this.sacT <= 0) {
      this.sacT = 0.4 + this.R() * 2.2;
      this.sacX = (this.R() - 0.5) * 0.5; this.sacY = (this.R() - 0.5) * 0.3;
    }
    this.sx += (this.sacX - this.sx) * Math.min(1, dt * 25);
    this.sy += (this.sacY - this.sy) * Math.min(1, dt * 25);
    let gx = o.gx + this.sx * (1 - Math.abs(o.gx)), gy = o.gy + this.sy;
    if (this.look && (this.cur === 'idle' || this.cur === 'talk' || this.cur === 'think')) {
      gx = lerp(gx, this.look.x, 0.8); gy = lerp(gy, this.look.y, 0.8);
      o.headYaw += this.look.x * 0.25; o.headPitch += this.look.y * 0.1;
    }
    o.gx = clamp(gx, -1, 1); o.gy = clamp(gy, -1, 1);
    // --- talking visemes
    if (this.talking) {
      const st = t - this.sayStart;
      const fade = Math.min(1, st * 8, (this.sayUntil - t) * 8);
      const syl = Math.abs(Math.sin(st * 11.3)) * (0.55 + 0.45 * noise1(st * 3.1, 9));
      const v = clamp(syl, 0, 1) * fade;
      o.open = Math.max(o.open, v * 0.62);
      o.vw = 0.25 * noise1(st * 4.7, 2) * fade;     // width variation: "oo" vs "ee"
      o.teeth = Math.max(o.teeth, 0.6 * fade);
      o.brow += 0.18 * Math.max(0, noise1(st * 1.9, 7)) * fade;
      o.headPitch += 0.04 * Math.sin(st * 5.3) * fade;
    } else o.vw = 0;
    // --- secondary motion: hair / earrings follow head angular velocity + bob
    const headAng = o.headTilt + o.lean;
    this.headVel = (headAng - this.lastHead) / Math.max(dt, 1e-3);
    this.lastHead = headAng;
    o.hairSway = this.hairSpring.step(clamp(-this.headVel * 0.12 - o.bob * 0.03, -0.6, 0.6), dt);
    o.earSway = this.earSpring.step(clamp(-this.headVel * 0.25 - o.bob * 0.06, -1, 1), dt);
    o.t = t;
    return o;
  }
}
export { easeIn };
