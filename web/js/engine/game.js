// YaY game controller: turns, rolls, holds, powers and scoring for 1–4
// players, human or computer. No DOM: the UI and the renderers plug in via
// `hooks` (async functions the controller awaits, e.g. to let the dice finish
// tumbling) and `on(event, fn)` listeners.

import { newCard, legalMoves, applyScore, isComplete, totals, totalTurns, turnsTaken } from './rules.js';
import { chooseHold, chooseBox } from './ai.js';
import { STAMINA_COST, STRENGTH_COST } from './campaign.js';

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const noop = async () => {};

export class Game {
  /**
   * opts: { rs, players: [{name, kind:'human'|'ai', charId, skill, stamina, strength}],
   *         rng, speed (1 = normal; AI think time scales with 1/speed), hooks }
   */
  constructor(opts) {
    this.rs = opts.rs;
    this.rng = opts.rng || Math.random;
    this.speed = opts.speed || 1;
    this.hooks = Object.assign({ roll: noop, hold: noop, score: noop, turn: noop, wait: (ms) => new Promise((r) => setTimeout(r, ms)) }, opts.hooks || {});
    this.players = opts.players.map((p, i) => ({
      ...p, index: i, card: newCard(this.rs), yatzies: 0,
      stamina: p.stamina || 0, strength: p.strength || 0,
    }));
    this.current = 0;
    this.turnNo = 0; // turns started in total
    this.dice = Array(this.rs.dice).fill(1);
    this.held = Array(this.rs.dice).fill(false);
    this.roll = 0;
    this.rollsMax = this.rs.rolls;
    this.phase = 'idle'; // idle | ready | busy | over
    this.listeners = {};
    this.aborted = false;
  }

  on(ev, fn) { (this.listeners[ev] = this.listeners[ev] || []).push(fn); return this; }
  emit(ev, data) { for (const fn of this.listeners[ev] || []) { try { fn(data, this); } catch (e) { console.error(e); } } }

  get player() { return this.players[this.current]; }
  get rollsLeft() { return Math.max(0, this.rollsMax - this.roll); }
  get totalTurns() { return totalTurns(this.rs); }
  get round() { return Math.min(this.totalTurns, turnsTaken(this.rs, this.players[0].card) + (this.current === 0 || this.phase === 'over' ? 1 : 0)); }

  abort() { this.aborted = true; this.phase = 'over'; }

  start() {
    this.current = 0;
    return this.startTurn();
  }

  async startTurn() {
    if (this.aborted) return;
    const p = this.player;
    this.turnNo++;
    this.roll = 0;
    this.held = Array(this.rs.dice).fill(false);
    this.cheat = p.kind === 'ai' && p.skill && p.skill.cheatRolls && this.turnNo % 3 === 0 ? p.skill.cheatRolls : 0;
    this.savedAtStart = this.rs.savedRolls ? p.card.saved : 0;
    this.extraRolls = 0;
    this.rollsMax = this.rs.rolls + this.savedAtStart + this.cheat;
    this.phase = 'ready';
    this.emit('turn', { player: p });
    await this.hooks.turn(p);
    if (p.kind === 'ai') this.aiTurn();
  }

  canRoll() { return this.phase === 'ready' && this.rollsLeft > 0 && !this.held.every(Boolean); }

  async doRoll() {
    if (!this.canRoll()) return false;
    this.phase = 'busy';
    const before = this.dice.slice();
    const rolled = [];
    this.dice = this.dice.map((d, i) => {
      if (this.roll > 0 && this.held[i]) return d;
      rolled.push(i);
      return 1 + Math.floor(this.rng() * 6);
    });
    this.roll++;
    this.player.rollsTotal = (this.player.rollsTotal || 0) + 1;
    this.emit('roll', { dice: this.dice, before, rolled, held: this.held.slice(), roll: this.roll, player: this.player });
    await this.hooks.roll({ dice: this.dice, rolled, held: this.held.slice(), player: this.player });
    if (this.aborted) return false;
    this.phase = 'ready';
    this.emit('rolled', { dice: this.dice, roll: this.roll, player: this.player });
    return true;
  }

  toggleHold(i, value) {
    if (this.phase !== 'ready' || this.roll === 0 || i < 0 || i >= this.dice.length) return;
    this.held[i] = value === undefined ? !this.held[i] : !!value;
    this.emit('hold', { index: i, held: this.held[i], player: this.player });
  }

  // --- powers --------------------------------------------------------------------
  canExtraRoll() { const p = this.player; return this.phase === 'ready' && this.roll > 0 && this.rollsLeft === 0 && p.stamina >= STAMINA_COST; }
  extraRoll() {
    if (!this.canExtraRoll()) return false;
    this.player.stamina -= STAMINA_COST;
    this.rollsMax++;
    this.extraRolls++;
    this.emit('power', { kind: 'stamina', player: this.player });
    return true;
  }
  canNudge() { const p = this.player; return this.phase === 'ready' && this.roll > 0 && p.strength >= STRENGTH_COST; }
  nudge(i, delta) {
    if (!this.canNudge()) return false;
    const v = this.dice[i] + delta;
    if (v < 1 || v > 6) return false;
    this.player.strength -= STRENGTH_COST;
    this.dice[i] = v;
    this.emit('power', { kind: 'strength', index: i, value: v, player: this.player });
    this.emit('rolled', { dice: this.dice, roll: this.roll, player: this.player, nudge: true });
    return true;
  }

  // --- scoring ---------------------------------------------------------------------
  moves() { return this.roll ? legalMoves(this.rs, this.player.card, this.dice, this.roll) : []; }

  async score(col, catId) {
    if (this.phase !== 'ready' || this.roll === 0) return false;
    const p = this.player;
    let res;
    try { res = applyScore(this.rs, p.card, col, catId, this.dice, this.roll); } catch (e) { return false; }
    this.phase = 'busy';
    const cat = this.rs.categories.find((c) => c.id === catId);
    if (cat.yatzy && res.points > 0) p.yatzies++;
    if (res.bonus) p.yatzies++;
    if (this.rs.savedRolls) {
      const base = this.rs.rolls + this.savedAtStart;
      p.card.saved = Math.max(0, base - Math.min(this.roll, base));
    }
    const info = { player: p, col, cat, points: res.points, bonus: res.bonus, dice: this.dice.slice(), totals: totals(this.rs, p.card) };
    this.emit('scored', info);
    await this.hooks.score(info);
    if (this.aborted) return true;
    this.next();
    return true;
  }

  next() {
    if (this.players.every((pl) => isComplete(this.rs, pl.card))) return this.finish();
    do { this.current = (this.current + 1) % this.players.length; } while (isComplete(this.rs, this.player.card));
    this.startTurn();
  }

  standings() {
    return this.players
      .map((p) => ({ player: p, total: totals(this.rs, p.card).total }))
      .sort((a, b) => b.total - a.total);
  }

  finish() {
    this.phase = 'over';
    this.emit('over', { standings: this.standings() });
  }

  // --- computer player ---------------------------------------------------------------
  async aiTurn() {
    const p = this.player;
    const sk = p.skill;
    const rs = this.rs;
    const w = (ms) => this.hooks.wait(ms / this.speed);
    await w(350 + this.rng() * 300);
    while (!this.aborted && this.canRoll()) {
      await this.doRoll();
      if (this.aborted) return;
      if (this.rollsLeft <= 0) break;
      await w(450 + this.rng() * 500);
      const { hold, stop } = chooseHold(rs, p.card, this.dice, this.rollsLeft, sk, this.rng);
      if (stop) { this.emit('aiStop', { player: p }); break; }
      // pick up / put down dice one by one, like a person
      for (let i = 0; i < hold.length; i++) {
        if (this.aborted) return;
        if (hold[i] !== this.held[i]) { this.toggleHold(i, hold[i]); await w(140 + this.rng() * 120); }
      }
      await w(250);
    }
    if (this.aborted) return;
    await w(500 + this.rng() * 400);
    const m = chooseBox(rs, p.card, this.dice, this.roll, sk, this.rng);
    this.emit('aiChoose', { player: p, move: m });
    await w(450);
    if (!this.aborted) await this.score(m.col, m.cat.id);
  }
}
