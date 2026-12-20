// Dice physics shared by the 2D and the 3D view.
//
// Units are die edges: a die is a unit cube. The table surface spans
// x ∈ [0, W] (left → right), y ∈ [0, H] (far → near, i.e. towards the
// player) and z is height above the felt. Each die carries an orientation
// quaternion; while it tumbles the quaternion spins freely and when it comes
// to rest it is slerped to the orientation that shows the value the rules
// engine rolled (with the die's current yaw), so physics never has to agree
// with the dice the game decided on.

export const FACE_NORMAL = { 1: [0, 0, 1], 6: [0, 0, -1], 2: [1, 0, 0], 5: [-1, 0, 0], 3: [0, 1, 0], 4: [0, -1, 0] };
// faces of the cube in local coordinates with tangent axes (for drawing);
// u × v = n, so a face seen from outside is never mirrored
export const FACES = [
  { value: 1, n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] },
  { value: 6, n: [0, 0, -1], u: [1, 0, 0], v: [0, -1, 0] },
  { value: 2, n: [1, 0, 0], u: [0, -1, 0], v: [0, 0, -1] },
  { value: 5, n: [-1, 0, 0], u: [0, 1, 0], v: [0, 0, -1] },
  { value: 3, n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1] },
  { value: 4, n: [0, -1, 0], u: [-1, 0, 0], v: [0, 0, -1] },
];
// pip layouts in face coordinates [-0.5, 0.5]
const a = 0.27;
export const PIPS = {
  1: [[0, 0]],
  2: [[-a, -a], [a, a]],
  3: [[-a, -a], [0, 0], [a, a]],
  4: [[-a, -a], [a, -a], [-a, a], [a, a]],
  5: [[-a, -a], [a, -a], [0, 0], [-a, a], [a, a]],
  6: [[-a, -a], [a, -a], [-a, 0], [a, 0], [-a, a], [a, a]],
};

// --- quaternions [w, x, y, z] -------------------------------------------------
export const q = {
  mul(a, b) {
    return [
      a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
      a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
      a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
      a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
    ];
  },
  axisAngle(ax, ang) {
    const l = Math.hypot(ax[0], ax[1], ax[2]) || 1, s = Math.sin(ang / 2);
    return [Math.cos(ang / 2), ax[0] / l * s, ax[1] / l * s, ax[2] / l * s];
  },
  norm(a) { const l = Math.hypot(a[0], a[1], a[2], a[3]) || 1; return [a[0] / l, a[1] / l, a[2] / l, a[3] / l]; },
  rotate(qq, v) {
    const [w, x, y, z] = qq;
    const ix = w * v[0] + y * v[2] - z * v[1], iy = w * v[1] + z * v[0] - x * v[2];
    const iz = w * v[2] + x * v[1] - y * v[0], iw = -x * v[0] - y * v[1] - z * v[2];
    return [ix * w + iw * -x + iy * -z - iz * -y, iy * w + iw * -y + iz * -x - ix * -z, iz * w + iw * -z + ix * -y - iy * -x];
  },
  slerp(a, b, t) {
    let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
    if (d < 0) { b = b.map((x) => -x); d = -d; }
    if (d > 0.9995) return q.norm(a.map((x, i) => x + (b[i] - x) * t));
    const th = Math.acos(d), s = Math.sin(th);
    const wa = Math.sin((1 - t) * th) / s, wb = Math.sin(t * th) / s;
    return a.map((x, i) => x * wa + b[i] * wb);
  },
  random(rng) {
    const u1 = rng(), u2 = rng(), u3 = rng();
    const s1 = Math.sqrt(1 - u1), s2 = Math.sqrt(u1);
    return [s2 * Math.cos(2 * Math.PI * u3), s1 * Math.sin(2 * Math.PI * u2), s1 * Math.cos(2 * Math.PI * u2), s2 * Math.sin(2 * Math.PI * u3)];
  },
};

/** Orientation showing `value` on top with yaw `psi` around the table normal. */
export function restQuat(value, psi) {
  const n = FACE_NORMAL[value];
  let align;
  if (n[2] > 0.99) align = [1, 0, 0, 0];
  else if (n[2] < -0.99) align = q.axisAngle([1, 0, 0], Math.PI);
  else align = q.axisAngle([n[1], -n[0], 0], Math.acos(n[2])); // axis = n × z
  return q.norm(q.mul(q.axisAngle([0, 0, 1], psi), align));
}

/** Current yaw of a die (angle of its local x axis projected on the table). */
function yawOf(qq) {
  const x = q.rotate(qq, [1, 0, 0]);
  const y = q.rotate(qq, [0, 1, 0]);
  const v = Math.abs(x[2]) < 0.7 ? x : y;
  return Math.atan2(v[1], v[0]);
}

const easeOut = (t) => 1 - Math.pow(1 - t, 3);

export class DiceSim {
  constructor(n, rng = Math.random) {
    this.rng = rng;
    this.W = 12; this.H = 6;
    this.dice = [];
    this.setCount(n);
    this.onLand = null; // (die, intensity) callback for sounds
  }

  setCount(n) {
    this.dice = Array.from({ length: n }, (_, i) => ({
      i, value: 1 + (i % 6), x: 2 + i * 1.6, y: this.H * 0.4, z: 0.5,
      vx: 0, vy: 0, vz: 0, w: [0, 0, 0], q: restQuat(1 + (i % 6), 0.1 * i),
      state: 'rest', alpha: 1, held: false, t: 0, from: null, to: null, visible: false,
    }));
    this.layoutRest();
  }

  setSize(W, H) {
    const sx = W / this.W, sy = H / this.H;
    this.W = W; this.H = H;
    for (const d of this.dice) { d.x *= sx; d.y *= sy; }
    this.layoutRest(true);
  }

  // the held row along the near edge, centred
  holdSlot(i) {
    const n = this.dice.length, gap = Math.min(1.5, (this.W - 1) / n);
    return { x: this.W / 2 + (i - (n - 1) / 2) * gap, y: this.H - 0.75 };
  }
  playArea() { return { x0: 0.8, x1: this.W - 0.8, y0: 0.8, y1: Math.max(1.6, this.H - 2.1) }; }

  /** Place all dice instantly in a tidy arrangement (used on start/resize). */
  layoutRest(keepX) {
    const pa = this.playArea();
    const n = this.dice.length;
    this.dice.forEach((d, i) => {
      if (d.held) { const s = this.holdSlot(i); d.x = s.x; d.y = s.y; d.q = restQuat(d.value, 0); }
      else if (!keepX) { d.x = pa.x0 + (pa.x1 - pa.x0) * (i + 0.5) / n; d.y = (pa.y0 + pa.y1) / 2; }
      d.x = Math.max(pa.x0, Math.min(this.W - 0.6, d.x));
      if (!d.held) d.y = Math.max(pa.y0, Math.min(pa.y1, d.y));
      d.z = 0.5; d.state = 'rest'; d.vx = d.vy = d.vz = 0;
    });
  }

  setValues(values, held, visible = true) {
    values.forEach((v, i) => {
      const d = this.dice[i];
      d.value = v; d.held = !!(held && held[i]); d.visible = visible; d.alpha = 1;
      d.q = restQuat(v, d.held ? 0 : (this.rng() - 0.5) * 0.8);
    });
    this.layoutRest(true);
  }

  setHeld(i, held) {
    const d = this.dice[i];
    if (!d || d.held === held) return;
    d.held = held;
    d.from = { x: d.x, y: d.y, q: d.q };
    if (held) {
      const s = this.holdSlot(i);
      d.to = { x: s.x, y: s.y, q: restQuat(d.value, 0) };
    } else {
      const pa = this.playArea();
      d.to = { x: Math.max(pa.x0, Math.min(pa.x1, d.x + (this.rng() - 0.5) * 2)), y: pa.y1 - this.rng() * 1.2, q: restQuat(d.value, (this.rng() - 0.5) * 0.9) };
    }
    d.state = 'move'; d.t = 0; d.dur = 0.28;
  }

  /** Nudge: turn a resting die to a new value with a little hop. */
  setValue(i, v) {
    const d = this.dice[i];
    d.value = v;
    d.from = { x: d.x, y: d.y, q: d.q };
    d.to = { x: d.x, y: d.y, q: restQuat(v, d.held ? 0 : yawOf(d.q)) };
    d.state = 'move'; d.t = 0; d.dur = 0.35; d.hop = true;
  }

  /**
   * Throw dice. values = final values of all dice; rolled = indices thrown;
   * side = 'near' (player, from the bottom edge) or 'far' (opponent, top).
   * Returns the expected duration in seconds.
   */
  throw(values, rolled, side = 'near', power = 1) {
    const pa = this.playArea();
    const rng = this.rng;
    const originX = this.W * (0.35 + rng() * 0.3);
    rolled.forEach((i, k) => {
      const d = this.dice[i];
      d.value = values[i];
      d.held = false;
      d.visible = true;
      d.alpha = 1;
      d.state = 'fly'; d.t = -k * 0.035; d.bounces = 0;
      d.x = originX + (k - rolled.length / 2) * 0.55 + (rng() - 0.5) * 0.4;
      d.y = side === 'near' ? this.H + 0.6 : -0.6;
      d.z = 1.6 + rng() * 0.8;
      const tx = pa.x0 + (pa.x1 - pa.x0) * (0.15 + 0.7 * rng());
      const ty = pa.y0 + (pa.y1 - pa.y0) * (0.2 + 0.6 * rng());
      const T = 0.55 + rng() * 0.15;
      d.vx = (tx - d.x) / T * power;
      d.vy = (ty - d.y) / T * power;
      d.vz = 3 + rng() * 2;
      const spin = 14 + rng() * 10;
      d.w = [(rng() - 0.5) * spin, (rng() - 0.5) * spin, (rng() - 0.5) * spin * 0.6];
      d.q = q.random(rng);
    });
    return 1.25;
  }

  /** Dice that are about to be rerolled get scooped up towards the thrower. */
  gather(rolled, side = 'near') {
    for (const i of rolled) {
      const d = this.dice[i];
      if (!d.visible) continue;
      d.from = { x: d.x, y: d.y, q: d.q };
      d.to = { x: this.W / 2 + (d.x - this.W / 2) * 0.3, y: side === 'near' ? this.H + 1 : -1, q: d.q };
      d.state = 'gather'; d.t = 0; d.dur = 0.22;
    }
  }

  busy() { return this.dice.some((d) => d.state !== 'rest'); }

  step(dt) {
    dt = Math.min(dt, 1 / 30);
    const sub = 3;
    for (let s = 0; s < sub; s++) this._step(dt / sub);
  }

  _step(dt) {
    const G = 38, pa = this.playArea();
    for (const d of this.dice) {
      d.t += dt;
      if (d.state === 'move' || d.state === 'gather') {
        const k = Math.min(1, d.t / d.dur), e = easeOut(k);
        d.x = d.from.x + (d.to.x - d.from.x) * e;
        d.y = d.from.y + (d.to.y - d.from.y) * e;
        d.q = q.slerp(d.from.q, d.to.q, e);
        d.z = 0.5 + (d.hop || d.state === 'move' ? Math.sin(k * Math.PI) * (d.hop ? 0.9 : 0.5) : 0);
        if (d.state === 'gather') d.alpha = 1 - e;
        if (k >= 1) {
          if (d.state === 'gather') d.visible = false;
          d.state = 'rest'; d.hop = false; d.z = 0.5;
        }
        continue;
      }
      if (d.state === 'settle') {
        const k = Math.min(1, d.t / d.dur), e = easeOut(k);
        d.q = q.slerp(d.from.q, d.to.q, e);
        d.x += d.vx * dt; d.y += d.vy * dt;
        d.vx *= 0.86; d.vy *= 0.86;
        d.z = 0.5 + (d.from.z - 0.5) * (1 - e);
        if (k >= 1) { d.state = 'rest'; d.z = 0.5; d.vx = d.vy = 0; }
        continue;
      }
      if (d.state !== 'fly' || d.t < 0) continue;
      // free flight
      d.vz -= G * dt;
      d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
      const wl = Math.hypot(d.w[0], d.w[1], d.w[2]);
      if (wl > 1e-4) d.q = q.norm(q.mul(q.axisAngle(d.w, wl * dt), d.q));
      if (d.z < 0.5) {
        d.z = 0.5;
        if (d.vz < -1.2) {
          const intensity = Math.min(1, -d.vz / 9);
          d.vz = -d.vz * 0.38;
          d.vx *= 0.72; d.vy *= 0.72;
          d.w = d.w.map((x) => x * 0.62);
          d.bounces++;
          if (this.onLand) this.onLand(d, intensity);
        } else {
          d.vz = 0;
          d.vx *= 0.9; d.vy *= 0.9;
          d.w = d.w.map((x) => x * 0.86);
        }
      }
      // rim of the tray (only once inside the table)
      if (d.t > 0.12) {
        if (d.x < pa.x0) { d.x = pa.x0; d.vx = Math.abs(d.vx) * 0.5; }
        if (d.x > pa.x1) { d.x = pa.x1; d.vx = -Math.abs(d.vx) * 0.5; }
        if (d.y < pa.y0) { d.y = pa.y0; d.vy = Math.abs(d.vy) * 0.5; }
        if (d.y > pa.y1) { d.y = pa.y1; d.vy = -Math.abs(d.vy) * 0.5; }
      }
      const speed = Math.hypot(d.vx, d.vy);
      if ((d.t > 0.7 && d.z < 0.55 && speed < 2.6) || d.t > 1.3) {
        d.state = 'settle'; d.t = 0; d.dur = 0.32;
        d.from = { q: d.q, z: d.z };
        d.to = { q: restQuat(d.value, yawOf(d.q)) };
      }
    }
    // keep dice apart (circles in the table plane)
    const live = this.dice.filter((d) => d.visible && !d.held && d.state !== 'gather');
    for (let i = 0; i < live.length; i++) {
      for (let j = i + 1; j < live.length; j++) {
        const A = live[i], B = live[j];
        if (Math.abs(A.z - B.z) > 0.9) continue;
        let dx = B.x - A.x, dy = B.y - A.y, dist = Math.hypot(dx, dy);
        const min = 1.45;
        if (dist < min) {
          if (dist < 1e-3) { dx = 1; dy = 0; dist = 1; }
          const push = (min - dist) / 2, nx = dx / dist, ny = dy / dist;
          const am = A.state === 'rest' ? 0.3 : 1, bm = B.state === 'rest' ? 0.3 : 1;
          A.x -= nx * push * am; A.y -= ny * push * am;
          B.x += nx * push * bm; B.y += ny * push * bm;
          if (A.state === 'fly' || B.state === 'fly') {
            const rv = (B.vx - A.vx) * nx + (B.vy - A.vy) * ny;
            if (rv < 0) {
              A.vx += nx * rv * 0.8; A.vy += ny * rv * 0.8;
              B.vx -= nx * rv * 0.8; B.vy -= ny * rv * 0.8;
              if (this.onLand && -rv > 2) this.onLand(A, Math.min(0.6, -rv / 12));
            }
          }
          for (const D of [A, B]) {
            D.x = Math.max(pa.x0, Math.min(pa.x1, D.x));
            D.y = Math.max(pa.y0, Math.min(pa.y1, D.y));
          }
        }
      }
    }
  }

  /** Index of the die at table point (x, y), or -1. */
  pick(x, y) {
    let best = -1, bd = 0.85;
    for (const d of this.dice) {
      if (!d.visible) continue;
      const dist = Math.hypot(d.x - x, d.y - y);
      if (dist < bd) { bd = dist; best = d.i; }
    }
    return best;
  }
}
