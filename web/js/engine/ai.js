// YaY computer players.
//
// The planner works on dice *multisets* (face counts), not ordered dice: five
// dice have only 252 different multisets and six dice 462. With the reroll
// probability tables below, the expected value of every possible keep can be
// computed exactly by dynamic programming over the rolls left in the turn:
//
//   V0(s)  = best box value for the dice s (relative to the box's "par")
//   Vr(s)  = max over keeps k ⊆ s of  Σ_o P(o) · V(r-1)(k + o)
//
// Difficulty is modelled with lookahead depth, noise on the valuations and
// occasional blunders, so weaker players make human-looking mistakes.

import { legalMoves, colTotals, yatzyBonusFor, totalTurns, turnsTaken } from './rules.js';

// --- multisets ---------------------------------------------------------------

const keyOf = (c) => c[1] + 7 * c[2] + 49 * c[3] + 343 * c[4] + 2401 * c[5] + 16807 * c[6];

function diceOf(c) {
  const d = [];
  for (let v = 1; v <= 6; v++) for (let i = 0; i < c[v]; i++) d.push(v);
  return d;
}
function countsOf(dice) { const c = [0, 0, 0, 0, 0, 0, 0]; for (const d of dice) c[d]++; return c; }

const FACT = [1, 1, 2, 6, 24, 120, 720];
const OUTCOMES = []; // OUTCOMES[k] = [{c, p}] for rolling k dice
for (let k = 0; k <= 6; k++) {
  const list = [];
  const rec = (face, left, c) => {
    if (face > 6) {
      if (left) return;
      let m = FACT[k];
      for (let v = 1; v <= 6; v++) m /= FACT[c[v]];
      list.push({ c: c.slice(), p: m / Math.pow(6, k) });
      return;
    }
    for (let n = 0; n <= left; n++) { c[face] = n; rec(face + 1, left - n, c); }
    c[face] = 0;
  };
  rec(1, k, [0, 0, 0, 0, 0, 0, 0]);
  OUTCOMES.push(list);
}

function subKeeps(c) {
  const out = [];
  const k = [0, 0, 0, 0, 0, 0, 0];
  const rec = (v) => {
    if (v > 6) { out.push(k.slice()); return; }
    for (let n = 0; n <= c[v]; n++) { k[v] = n; rec(v + 1); }
    k[v] = 0;
  };
  rec(1);
  return out;
}

// --- box "par" values: what a box is worth on average --------------------------

const PAR = {
  nordic: { u1: 2, u2: 4.5, u3: 7.5, u4: 10.5, u5: 13, u6: 16, pair: 9, twoPairs: 15, threeKind: 11, fourKind: 6.5,
    smallStraight: 4.5, largeStraight: 5, fullHouse: 13, chance: 21, yatzy: 12 },
  yahtzee: { u1: 2, u2: 4.5, u3: 7.5, u4: 10.5, u5: 13, u6: 16, threeKind: 15, fourKind: 9, fullHouse: 18,
    smallStraight: 22, largeStraight: 18, yahtzee: 14, chance: 22 },
  maxi: { u1: 2.6, u2: 5.6, u3: 9, u4: 12.5, u5: 16, u6: 19.5, pair: 10.5, twoPairs: 18, threePairs: 12, threeKind: 13,
    fourKind: 9, fiveKind: 6, smallStraight: 9, largeStraight: 10, fullStraight: 9, fullHouse: 20, castle: 12, tower: 12,
    chance: 26, maxiYatzy: 10 },
  generala: { u1: 2, u2: 4.5, u3: 7.5, u4: 10.5, u5: 13, u6: 16, escalera: 12, full: 18, poker: 14, generala: 12, doble: 3 },
};
function parTable(rs) {
  if (rs.id === 'yahtzee') return PAR.yahtzee;
  if (rs.id === 'maxi') return PAR.maxi;
  if (rs.id === 'generala') return PAR.generala;
  return PAR.nordic;
}

// --- difficulty -------------------------------------------------------------------

export const DIFFICULTIES = ['super-easy', 'easy', 'normal', 'hard', 'super-hard', 'insane'];

const SKILL_TABLE = [
  // depth, noise (points), blunder probability
  { depth: 1, noise: 5, blunder: 0.25 },
  { depth: 1, noise: 3, blunder: 0.12 },
  { depth: 2, noise: 1.5, blunder: 0.05 },
  { depth: 2, noise: 1, blunder: 0.02 },
  { depth: 3, noise: 0.3, blunder: 0 },
  { depth: 3, noise: 0, blunder: 0 },
];

/**
 * Skill parameters for a difficulty, optionally ramped by campaign level
 * (1..40): later levels play up to 1.5 steps stronger. Bosses one more step.
 */
export function skillFor(difficulty, level = 0, boss = false) {
  let s = Math.max(0, DIFFICULTIES.indexOf(difficulty));
  if (level) s += (Math.min(40, level) - 1) / 39 * 1.5 - 0.5;
  if (boss) s += 0.75;
  s = Math.max(0, Math.min(SKILL_TABLE.length - 1, s));
  const i = Math.floor(s), f = s - i;
  const a = SKILL_TABLE[i], b = SKILL_TABLE[Math.min(SKILL_TABLE.length - 1, i + 1)];
  return {
    level: s,
    depth: f > 0.5 ? b.depth : a.depth,
    noise: a.noise + (b.noise - a.noise) * f,
    blunder: a.blunder + (b.blunder - a.blunder) * f,
    // insane computer players get an extra roll every third turn
    cheatRolls: difficulty === 'insane' ? 1 : 0,
  };
}

// --- planner --------------------------------------------------------------------------

function gauss(rng) {
  let u = 0, v = 0;
  while (!u) u = rng();
  while (!v) v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/** Value of putting dice into a move's box, relative to the box's par. */
function moveValue(rs, card, move, dice, par, progress) {
  const mult = rs.columns[move.col];
  let v = move.points + yatzyBonusFor(rs, card, move.col, dice);
  const cat = move.cat;
  if (cat.section === 'upper' && rs.bonus) {
    const t = colTotals(rs, card, move.col);
    if (t.upper < rs.bonus.threshold && t.bonusPossible) {
      const pace = rs.bonus.threshold / 21; // "on pace" dice per face (3 for 63, 4 for 84)
      const diff = move.points - pace * cat.face;
      v += diff * 0.55 * (rs.bonus.value / 50);
      if (t.upper + move.points >= rs.bonus.threshold) v += rs.bonus.value * 0.6;
    }
  }
  // par matters less as the game nears its end (fewer chances left)
  const p = (par[cat.id] || 0) * (0.35 + 0.65 * (1 - progress));
  return (v - p) * mult;
}

export class Planner {
  constructor(rs, card, opts = {}) {
    this.rs = rs;
    this.card = card;
    this.par = parTable(rs);
    this.progress = turnsTaken(rs, card) / totalTurns(rs);
    this.memo = new Map(); // key*10 + r -> value
    this.n = rs.dice;
    this.noise = opts.noise || 0;
    this.rng = opts.rng || Math.random;
  }

  bestMove(dice, roll) {
    const moves = legalMoves(this.rs, this.card, dice, roll);
    let best = null, bestV = -Infinity;
    for (const m of moves) {
      const v = moveValue(this.rs, this.card, m, dice, this.par, this.progress);
      if (v > bestV) { bestV = v; best = m; }
    }
    return { move: best, value: bestV, moves };
  }

  V(c, r) {
    const key = keyOf(c) * 10 + r;
    const hit = this.memo.get(key);
    if (hit !== undefined) return hit;
    let val;
    if (r <= 0) val = this.bestMove(diceOf(c), 2).value;
    else {
      val = -Infinity;
      for (const k of subKeeps(c)) val = Math.max(val, this.E(k, r - 1));
    }
    this.memo.set(key, val);
    return val;
  }

  /** expected value of keeping multiset k, rerolling the rest, then r rolls left */
  E(k, r) {
    let kept = 0;
    for (let v = 1; v <= 6; v++) kept += k[v];
    const roll = this.n - kept;
    let e = 0;
    const t = [0, 0, 0, 0, 0, 0, 0];
    for (const o of OUTCOMES[roll]) {
      for (let v = 1; v <= 6; v++) t[v] = k[v] + o.c[v];
      e += o.p * this.V(t, r);
    }
    return e;
  }

  /** Rank all keeps for these dice with `rollsLeft` rolls still available. */
  rankKeeps(dice, rollsLeft, depth) {
    const c = countsOf(dice);
    const r = Math.max(0, Math.min(depth, rollsLeft) - 1);
    return subKeeps(c).map((k) => ({ k, v: this.E(k, r) })).sort((a, b) => b.v - a.v);
  }
}

/** Turn a kept multiset back into a hold mask over the actual dice. */
function maskFor(dice, k) {
  const need = k.slice();
  return dice.map((d) => (need[d] > 0 ? (need[d]--, true) : false));
}

/**
 * Decide which dice to hold. Returns {hold: bool[], stop: bool} – stop means
 * keep everything (score now).
 */
export function chooseHold(rs, card, dice, rollsLeft, skill, rng = Math.random) {
  const pl = new Planner(rs, card, { rng });
  const ranked = pl.rankKeeps(dice, rollsLeft, skill.depth);
  for (const r of ranked) r.v += skill.noise * gauss(rng);
  ranked.sort((a, b) => b.v - a.v);
  let pick = ranked[0];
  if (skill.blunder && rng() < skill.blunder && ranked.length > 2) pick = ranked[1 + Math.floor(rng() * Math.min(3, ranked.length - 1))];
  const hold = maskFor(dice, pick.k);
  return { hold, stop: hold.every(Boolean) };
}

/** Choose the box to score. Returns a legal move {col, cat, points}. */
export function chooseBox(rs, card, dice, roll, skill, rng = Math.random) {
  const pl = new Planner(rs, card, { rng });
  const { moves } = pl.bestMove(dice, roll);
  const scored = moves.map((m) => ({ m, v: moveValue(rs, card, m, dice, pl.par, pl.progress) + skill.noise * gauss(rng) }));
  scored.sort((a, b) => b.v - a.v);
  let pick = scored[0];
  if (skill.blunder && rng() < skill.blunder * 0.5 && scored.length > 1) pick = scored[1 + Math.floor(rng() * Math.min(2, scored.length - 1))];
  return pick.m;
}

/** Hints for a human: the best hold and the best box (perfect play, no noise). */
export function hint(rs, card, dice, rollsLeft, roll) {
  const pl = new Planner(rs, card);
  const box = pl.bestMove(dice, roll).move;
  if (rollsLeft <= 0) return { hold: dice.map(() => true), box, stop: true };
  const ranked = pl.rankKeeps(dice, rollsLeft, 2);
  const hold = maskFor(dice, ranked[0].k);
  return { hold, box, stop: hold.every(Boolean) };
}
