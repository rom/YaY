// A play session: one game of YaY (campaign level, quick game or demo)
// wiring the rules engine to the stage, the score pad, sound, characters,
// speech bubbles and cinematics.

import { Game } from './engine/game.js';
import { getRuleset, totals, catName } from './engine/rules.js';
import { skillFor, hint as aiHint } from './engine/ai.js';
import { STAMINA_COST, STRENGTH_COST } from './engine/campaign.js';
import { t, tr, getLang } from './i18n.js';
import * as S from './settings.js';
import * as snd from './sound.js';
import { art } from './stage.js';
import { h, $, clear } from './ui/dom.js';
import { pushHandler } from './input.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class Session {
  /**
   * cfg: { mode: 'campaign'|'quick'|'demo', ruleset, difficulty, level (campaign level object),
   *        scene, variant, night, humans: [{name, avatar}], opponents: [charIds], powers: {stamina, strength},
   *        onEnd(result) }
   */
  constructor(app, cfg) {
    this.app = app;
    this.cfg = cfg;
    this.stage = app.stage;
    this.card = app.scorecard;
    this.zone = 'dice';
    this.focus = 0;
    this.keyboard = false;
    this.nudgeMode = false;
    this.hintShown = null;
    this.ended = false;
    this.bubbleTimers = [];
  }

  speed() { return this.cfg.mode === 'demo' ? 1.15 : S.get('speed') || 1; }
  wait(ms) { return sleep(ms / this.speed()); }

  async start() {
    const cfg = this.cfg;
    const rs = getRuleset(cfg.ruleset);
    this.rs = rs;
    const { Chars } = art();
    const info = (id) => (Chars && Chars.getInfo ? Chars.getInfo(id) : null) || { id, name: id };
    const lvl = cfg.level ? cfg.level.n : 0;
    const players = [];
    for (const hu of cfg.humans || []) {
      players.push({ name: hu.name || t('player.you'), kind: 'human', charId: hu.avatar, stamina: cfg.powers ? cfg.powers.stamina : 0, strength: cfg.powers ? cfg.powers.strength : 0 });
    }
    cfg.opponents.forEach((id) => {
      const inf = info(id);
      players.push({ name: inf.name, kind: 'ai', charId: id, skill: skillFor(cfg.difficulty, lvl, !!inf.boss), boss: !!inf.boss });
    });
    this.actorIndex = new Map(); // player index -> actor index
    let ai = 0;
    players.forEach((p, i) => { if (p.kind === 'ai') this.actorIndex.set(i, ai++); });

    this.stage.setDiceCount(rs.dice);
    this.stage.setScene(cfg.scene, { seed: (lvl || 1) * 7919, variant: cfg.variant || 0, night: !!cfg.night });
    this.stage.setActors(cfg.opponents);
    this.stage.sim.setValues(Array.from({ length: rs.dice }, (_, i) => 1 + (i % 6)), null, false);
    this.stage.setDiceStyle(cfg.diceSkin || S.get('diceSkin'), S.get('numbers'));
    this.stage.onLand = (d, k) => snd.sfx('land', { intensity: k, pan: (d.x / this.stage.sim.W) * 2 - 1 });

    this.game = new Game({
      rs, players, speed: this.speed(),
      hooks: {
        // computer players freeze while a menu (pause, help, settings) is open
        wait: async (ms) => { await sleep(ms); while (!this.ended && this.app.screenOpen()) await sleep(120); },
        turn: (p) => this.onTurn(p),
        roll: (r) => this.onRoll(r),
        score: (s) => this.onScore(s),
      },
    });
    const g = this.game;
    g.on('hold', ({ index, held }) => { this.stage.sim.setHeld(index, held); snd.sfx(held ? 'hold' : 'release'); this.refresh(); });
    g.on('rolled', (e) => this.onRolled(e));
    g.on('power', (e) => this.onPower(e));
    g.on('over', (e) => this.onOver(e));
    g.on('aiChoose', ({ player, move }) => this.say(player, move.points === 0 ? 'scratch' : null));

    this.card.portraitFn = (p) => this.portrait(p);
    this.card.onPick = (m) => this.pick(m);
    this.card.bind(g);
    this.app.showGame(true, cfg.mode === 'demo');
    this.updateHud();
    this.offKeys = pushHandler((a) => this.onAction(a));
    this.stage.onFrame = () => this.frame();

    // music
    if (cfg.mode === 'demo') snd.music(snd.TRACK.DEMO);
    else snd.music(cfg.track !== undefined ? cfg.track : 0);

    // cinematics before the first turn
    if (cfg.mode === 'campaign' && S.get('cinematics')) {
      await this.app.cinematic(cfg.level.boss ? 'bossIntro' : 'levelIntro', { sceneId: cfg.scene, characters: cfg.opponents, level: lvl, difficulty: cfg.difficulty });
    }
    if (this.ended) return;
    this.greet();
    await this.wait(600);
    if (this.ended) return;
    g.start();
  }

  portrait(p) {
    const { Chars } = art();
    const id = p.charId;
    if (!id || !Chars || !Chars.portrait) return h('span.sc-avatar.sc-avatar-none', { text: (p.name || '?').slice(0, 1) });
    try {
      const c = Chars.portrait(id, 44);
      const img = h('img.sc-avatar', { alt: '', src: c.toDataURL() });
      return img;
    } catch (e) { return null; }
  }

  stop() {
    this.ended = true;
    if (this.game) this.game.abort();
    if (this.offKeys) this.offKeys();
    this.stage.onFrame = null;
    this.stage.active = -1;
    this.setNudge(false);
    for (const tm of this.bubbleTimers) clearTimeout(tm);
    clear($('#bubbles'));
  }

  // --- HUD ------------------------------------------------------------------------
  updateHud() {
    const g = this.game, cfg = this.cfg;
    const venue = this.app.sceneName(cfg.scene);
    $('#hudVenue').textContent = cfg.mode === 'campaign' ? t('hud.level', { n: cfg.level.n, venue }) : cfg.mode === 'demo' ? t('hud.demo', { venue }) : venue;
    $('#hudRules').textContent = `${tr(this.rs.short)} · ${t('diff.' + cfg.difficulty)}`;
    $('#hudRound').textContent = t('hud.round', { n: Math.min(g.totalTurns, g.round), of: g.totalTurns });
    this.refresh();
  }

  refresh() {
    const g = this.game;
    if (!g) return;
    const p = g.player;
    const human = p && p.kind === 'human' && g.phase !== 'over' && this.cfg.mode !== 'demo';
    const rollBtn = $('#btnRoll');
    rollBtn.disabled = !(human && g.canRoll());
    $('#rollLabel').textContent = g.roll === 0 ? t('act.roll') : t('act.reroll');
    const pips = clear($('#rollPips'));
    for (let i = 0; i < Math.min(8, g.rollsMax); i++) pips.appendChild(h('span.pip' + (i < g.roll ? '.used' : '')));
    const powers = human && (p.stamina > 0 || p.strength > 0);
    $('#powers').classList.toggle('hidden', !powers);
    if (powers) {
      $('#btnExtra').disabled = !g.canExtraRoll();
      $('#btnNudge').disabled = !g.canNudge();
      $('#btnNudge').classList.toggle('on', this.nudgeMode);
      $('#staminaVal').textContent = p.stamina;
      $('#strengthVal').textContent = p.strength;
      $('#staminaBar').style.setProperty('--fill', Math.min(1, p.stamina / Math.max(STAMINA_COST, (this.cfg.powers && this.cfg.powers.stamina) || 1)));
      $('#strengthBar').style.setProperty('--fill', Math.min(1, p.strength / Math.max(STRENGTH_COST, (this.cfg.powers && this.cfg.powers.strength) || 1)));
    }
    const status = $('#status');
    if (g.phase === 'over') status.textContent = '';
    else if (!human) status.textContent = t('status.thinking', { name: p.name });
    else if (g.roll === 0) status.textContent = t('status.yourTurn');
    else if (g.rollsLeft > 0) status.textContent = t('status.holdOrScore', { n: g.rollsLeft });
    else status.textContent = t('status.pickBox');
    let hintData = null;
    if (human && this.hintsOn() && g.roll > 0) hintData = this.computeHint();
    this.stage.setHint(hintData && g.rollsLeft > 0 ? hintData.hold : null);
    this.card.update({ keyboard: this.keyboard && this.zone === 'card', hint: hintData ? hintData.box : null });
    this.stage.setFocus(human && this.keyboard && this.zone === 'dice' && g.roll > 0 ? this.focus : -1);
    $('#hudRound').textContent = t('hud.round', { n: Math.min(g.totalTurns, g.round), of: g.totalTurns });
  }

  hintsOn() {
    const hs = S.get('hints');
    if (this.hintShown && this.hintShown.turn === this.game.turnNo && this.hintShown.roll === this.game.roll) return true;
    return hs === 'on' || (hs === 'auto' && (this.cfg.difficulty === 'super-easy' || this.cfg.difficulty === 'easy'));
  }

  computeHint() {
    const g = this.game;
    const key = g.turnNo + ':' + g.roll + ':' + g.dice.join('');
    if (this._hintKey !== key) {
      this._hintKey = key;
      try { this._hint = aiHint(g.rs, g.player.card, g.dice, g.rollsLeft, g.roll); } catch (e) { this._hint = null; }
    }
    return this._hint;
  }

  // --- game hooks -------------------------------------------------------------------
  async onTurn(p) {
    const ai = this.actorIndex.get(p.index);
    this.stage.active = ai === undefined ? -1 : ai;
    this.zone = 'dice'; this.focus = 0;
    this.setNudge(false);
    // sweep the previous dice off the table
    const all = this.stage.sim.dice.map((d) => d.i);
    this.stage.sim.dice.forEach((d) => { d.held = false; });
    this.stage.sim.gather(all, p.kind === 'human' ? 'near' : 'far');
    this.updateHud();
    if (p.kind === 'human' && this.cfg.mode !== 'demo') {
      snd.sfx('tick');
      this.toast(this.game.players.filter((x) => x.kind === 'human').length > 1 ? t('status.turnOf', { name: p.name }) : t('status.yourTurn'));
    } else {
      this.pose(p, 'think');
    }
    if (this.cfg.mode === 'demo' && !this.game.aborted) await this.wait(150);
  }

  async onRoll({ dice, rolled, player }) {
    const side = player.kind === 'human' && this.cfg.mode !== 'demo' ? 'near' : 'far';
    const sim = this.stage.sim;
    snd.sfx('shake');
    if (side === 'near') this.stage.d2.shake('near', 0.5 / this.speed());
    else this.pose(player, 'shake', 0.6);
    sim.gather(rolled, side);
    await this.wait(480);
    if (this.ended) return;
    if (side === 'far') this.pose(player, 'roll', 0.6);
    sim.throw(dice, rolled, side, 1);
    snd.sfx('roll', { intensity: Math.min(1, rolled.length / 5) });
    const t0 = performance.now();
    while (sim.busy() && performance.now() - t0 < 3000) await sleep(40);
    this.stage.sim.dice.forEach((d, i) => { if (this.game.held[i] && !d.held) sim.setHeld(i, true); });
  }

  onRolled(e) {
    const g = this.game;
    this.hintShown = null;
    const counts = [0, 0, 0, 0, 0, 0, 0];
    for (const d of g.dice) counts[d]++;
    const max = Math.max(...counts);
    const c = this.stage.diceCenter();
    if (max === g.rs.dice && !e.nudge) {
      this.stage.popup(t(g.rs.id === 'yahtzee' ? 'fx.yahtzee' : g.rs.id === 'generala' ? 'fx.generala' : 'fx.yatzy') + '!', c.x, c.y - 40, { color: '#ffcf3f', size: 1.4 });
      snd.sfx('sparkle');
    } else if (max >= 4 && !e.nudge) {
      this.stage.popup(t('fx.fourKind'), c.x, c.y - 30, { color: '#9dff6a', size: 0.8 });
    }
    if (e.player.kind === 'ai') {
      if (max >= 4) { this.pose(e.player, 'cheer', 1.2); this.say(e.player, 'goodRoll'); }
      else if (e.roll >= 2 && Math.random() < 0.18) this.say(e.player, 'badRoll');
    }
    this.refresh();
  }

  onPower(e) {
    snd.sfx(e.kind === 'stamina' ? 'stamina' : 'strength');
    const c = e.kind === 'strength' ? this.stage.dieScreenPos(e.index) : [this.stage.diceCenter().x, this.stage.diceCenter().y];
    if (e.kind === 'strength') {
      this.stage.sim.setValue(e.index, e.value);
      this.stage.popup(t('fx.nudge'), c[0], c[1] - 40, { color: '#ff9b5c', size: 0.7 });
    } else this.stage.popup(t('fx.extraRoll'), c[0], c[1] - 40, { color: '#5cd2ff', size: 0.8 });
    this.refresh();
  }

  async onScore(info) {
    const { player, col, cat, points, bonus } = info;
    const g = this.game;
    const mult = g.rs.columns[col];
    const c = this.stage.diceCenter();
    const total = points * mult + bonus;
    const rect = this.card.flash(player.index, col, cat.id);
    this.card.update();
    const big = cat.yatzy && points > 0;
    if (big) snd.sfx('yatzy');
    else if (bonus) snd.sfx('bonus');
    else if (points === 0) snd.sfx('zero');
    else snd.sfx(total >= 25 ? 'scoreBig' : 'score', { intensity: Math.min(1, total / 50) });
    this.stage.popup(points === 0 ? t('fx.scratch', { box: catName(cat, getLang()) }) : `+${total}  ${catName(cat, getLang())}`, c.x, c.y, { color: points === 0 ? '#ff8080' : '#ffe08a', size: points === 0 ? 0.7 : 0.9 });
    if (rect) this.stage.burst(rect.x + rect.width / 2, rect.y + rect.height / 2, points ? 14 : 0);
    // upper bonus reached?
    const t2 = totals(g.rs, player.card).cols[col];
    if (cat.section === 'upper' && t2.bonus && t2.upper - points < g.rs.bonus.threshold) {
      snd.sfx('bonus');
      this.stage.popup(t('fx.bonus', { n: g.rs.bonus.value }), c.x, c.y - 70, { color: '#9dff6a', size: 1 });
    }
    if (big) {
      this.stage.burst(c.x, c.y, 90);
      if (player.kind === 'human') this.reactAll('angry', 'yatzy');
      else { this.pose(player, 'yatzy', 2); this.say(player, 'yatzy'); }
      if (S.get('cinematics') && !S.get('reducedMotion')) this.app.cinematic('yatzy', { overlay: true, characters: player.charId ? [player.charId] : [], playerName: player.name });
      await this.wait(1600);
    } else if (player.kind === 'ai') {
      if (points === 0) this.pose(player, Math.random() < 0.5 ? 'facepalm' : 'sad', 1.4);
      else if (total >= 25) this.pose(player, 'laugh', 1.2);
      else this.pose(player, 'idle');
    } else if (points >= 25 && Math.random() < 0.5) {
      this.reactAll(Math.random() < 0.5 ? 'clap' : 'think', Math.random() < 0.4 ? 'taunt' : null);
    }
    this.updateHud();
    await this.wait(player.kind === 'human' ? 650 : 900);
  }

  async onOver({ standings }) {
    this.stage.active = -1;
    const g = this.game;
    const humans = g.players.filter((p) => p.kind === 'human');
    const best = standings[0];
    const winnerHuman = best.player.kind === 'human';
    standings.forEach((s, i) => { if (s.player.kind === 'ai') this.pose(s.player, i === 0 ? 'cheer' : 'sad', 3); });
    if (winnerHuman) { snd.sfx('victory'); if (this.cfg.mode !== 'demo') snd.sfx('applause'); }
    else snd.sfx(this.cfg.mode === 'demo' ? 'applause' : 'defeat');
    if (best.player.kind === 'ai') this.say(best.player, 'win');
    for (const s of standings.slice(1)) if (s.player.kind === 'ai') { this.say(s.player, 'lose'); break; }
    await this.wait(1400);
    if (this.ended) return;
    const result = {
      standings, humans, winnerHuman,
      rs: g.rs,
      yatzies: humans.reduce((a, p) => a + p.yatzies, 0),
    };
    this.stop();
    if (this.cfg.onEnd) this.cfg.onEnd(result, this);
  }

  // --- characters -------------------------------------------------------------------
  actorFor(player) {
    const i = this.actorIndex.get(player.index);
    return i === undefined ? null : this.stage.actors[i];
  }
  pose(player, pose, duration) {
    const a = this.actorFor(player);
    if (a && a.actor) { try { a.actor.setPose(pose, duration ? { duration } : {}); } catch (e) { /* ignore */ } }
  }
  reactAll(pose, event) {
    this.game.players.forEach((p) => {
      if (p.kind !== 'ai') return;
      this.pose(p, pose, 1.5);
    });
    if (event) { const ais = this.game.players.filter((p) => p.kind === 'ai'); if (ais.length) this.say(ais[Math.floor(Math.random() * ais.length)], event); }
  }
  greet() {
    const ais = this.game.players.filter((p) => p.kind === 'ai');
    ais.forEach((p, i) => setTimeout(() => { if (!this.ended) { this.pose(p, 'wave', 1.2); if (i === 0) this.say(p, p.boss ? 'boss' : 'greet'); } }, 250 + i * 500));
  }

  say(player, event) {
    if (!event || !S.get('bubbles') || this.ended) return;
    const { Chars } = art();
    const a = this.actorFor(player);
    if (!a || !Chars || !Chars.getQuote) return;
    let text = null;
    try { text = Chars.getQuote(player.charId, event, getLang()); } catch (e) { text = null; }
    if (!text) return;
    const secs = Math.min(4.5, 1.6 + text.length * 0.045);
    try { a.actor.say(text, secs); } catch (e) { /* ignore */ }
    const host = $('#bubbles');
    for (const old of host.querySelectorAll(`[data-a="${this.actorIndex.get(player.index)}"]`)) old.remove();
    const el = h('div.bubble', { dataset: { a: this.actorIndex.get(player.index) } }, h('span.bubble-name', { text: player.name }), h('span', { text }));
    host.appendChild(el);
    this.placeBubble(el);
    this.bubbleTimers.push(setTimeout(() => { el.classList.add('bye'); setTimeout(() => el.remove(), 400); }, secs * 1000));
  }

  placeBubble(el) {
    const a = this.stage.actors[+el.dataset.a];
    if (!a || !a.seat) return;
    const x = a.seat.x, y = a.seat.y - a.seat.h * 0.62;
    el.style.left = `${Math.max(8, Math.min(window.innerWidth - el.offsetWidth - 8, x - el.offsetWidth * 0.2))}px`;
    el.style.top = `${Math.max(56, y - el.offsetHeight)}px`;
  }

  frame() {
    for (const el of document.querySelectorAll('#bubbles .bubble')) this.placeBubble(el);
    if (this.nudgeMode) this.placeNudges();
  }

  toast(text) { this.app.toast(text); }

  // --- human input --------------------------------------------------------------------
  isHumanTurn() { const g = this.game; return g && g.phase === 'ready' && g.player.kind === 'human' && this.cfg.mode !== 'demo'; }

  roll() { if (this.isHumanTurn() && this.game.canRoll()) { this.setNudge(false); this.game.doRoll().then(() => this.refresh()); this.refresh(); } }

  pick(m) {
    if (!this.isHumanTurn() || !m) return;
    // scratching a box (0 points) needs a second click/press on the same box
    const same = this._confirmZero && this._confirmZero.col === m.col && this._confirmZero.cat.id === m.cat.id;
    if (m.points === 0 && !same) {
      this._confirmZero = m;
      this.toast(t('status.confirmZero', { box: catName(m.cat, getLang()) }));
      return;
    }
    this._confirmZero = null;
    this.setNudge(false);
    this.game.score(m.col, m.cat.id);
  }

  clickTable(px, py) {
    if (!this.isHumanTurn()) return false;
    const g = this.game;
    if (g.roll === 0) { this.roll(); return true; }
    const i = this.stage.pickDie(px, py);
    if (i < 0) return false;
    if (this.nudgeMode) return true;
    g.toggleHold(i);
    this.focus = i;
    return true;
  }

  extraRoll() { if (this.isHumanTurn() && this.game.extraRoll()) this.refresh(); }

  setNudge(on) {
    this.nudgeMode = !!on && this.isHumanTurn() && this.game.canNudge();
    const host = $('#nudges');
    clear(host);
    host.classList.toggle('hidden', !this.nudgeMode);
    if (this.nudgeMode) {
      this.game.dice.forEach((v, i) => {
        const wrap = h('div.nudge', { dataset: { i } },
          h('button.nudge-up', { type: 'button', 'aria-label': t('act.nudgeUp'), onclick: () => this.nudge(i, 1) }, '▲'),
          h('button.nudge-down', { type: 'button', 'aria-label': t('act.nudgeDown'), onclick: () => this.nudge(i, -1) }, '▼'));
        host.appendChild(wrap);
      });
      this.placeNudges();
    }
    const b = $('#btnNudge');
    if (b) b.classList.toggle('on', this.nudgeMode);
  }
  placeNudges() {
    for (const el of document.querySelectorAll('#nudges .nudge')) {
      const [x, y] = this.stage.dieScreenPos(+el.dataset.i);
      el.style.left = `${x}px`; el.style.top = `${y}px`;
      el.classList.toggle('disabled', !this.game.canNudge());
    }
  }
  nudge(i, d) {
    if (!this.isHumanTurn()) return;
    if (this.game.nudge(i, d)) { if (!this.game.canNudge()) this.setNudge(false); this.refresh(); }
    else snd.sfx('error');
  }

  onAction(a) {
    if (this.cfg.mode === 'demo') { this.app.endDemo(); return true; }
    const g = this.game;
    switch (a) {
      case 'pause': this.app.pause(); return true;
      case 'help': this.app.openHelp(); return true;
      case 'view': this.app.toggleView(); return true;
      case 'mute': S.set('muted', !S.get('muted')); this.app.toast(S.get('muted') ? t('toast.muted') : t('toast.unmuted')); return true;
      case 'scorecard': document.body.classList.toggle('card-collapsed'); this.stage.resize(); return true;
      default: break;
    }
    if (!this.isHumanTurn()) return true;
    this.keyboard = true;
    const n = g.dice.length;
    switch (a) {
      case 'roll': this.roll(); break;
      case 'hold1': case 'hold2': case 'hold3': case 'hold4': case 'hold5': case 'hold6': {
        const i = +a.slice(4) - 1;
        if (i < n) { g.toggleHold(i); this.focus = i; this.zone = 'dice'; }
        break;
      }
      case 'left': case 'right':
        if (this.zone === 'card') { this.card.moveCursor(a === 'left' ? -1 : 1); }
        else this.focus = (this.focus + (a === 'left' ? -1 : 1) + n) % n;
        break;
      case 'up': case 'down':
        if (g.roll > 0) { this.zone = 'card'; this.card.moveCursor(a === 'up' ? -1 : 1); }
        break;
      case 'switchFocus': this.zone = this.zone === 'dice' ? 'card' : 'dice'; break;
      case 'hold': if (g.roll > 0) g.toggleHold(this.focus); break;
      case 'confirm':
        if (g.roll === 0) this.roll();
        else if (this.zone === 'card') this.pick(this.card.cursorMove());
        else g.toggleHold(this.focus);
        break;
      case 'extraRoll': this.extraRoll(); break;
      case 'nudgeUp': case 'nudgeDown': this.nudge(this.focus, a === 'nudgeUp' ? 1 : -1); break;
      case 'hint':
        if (g.roll > 0) { this.hintShown = { turn: g.turnNo, roll: g.roll }; snd.sfx('sparkle'); }
        break;
      default: return false;
    }
    this.refresh();
    return true;
  }
}
