// YaY – Yet another Yatzi: application shell. Boots the configuration,
// language, art and audio, owns the screens and starts play sessions.

import { getConfig, submitScore } from './api.js';
import * as S from './settings.js';
import { loadLang, t, tr, applyDom, LANGS } from './i18n.js';
import { setArcadeMode, inArcade, exitToArcade } from './arcade.js';
import { Stage, loadArt, art } from './stage.js';
import { Scorecard } from './ui/scorecard.js';
import { h, $, $$, clear } from './ui/dom.js';
import * as Scr from './ui/screens.js';
import { mountFlags, showFlags } from './ui/langflags.js';
import { Session } from './play.js';
import { buildLevels, newProfile, applyLevelResult, starsFor, SCENE_ORDER, progressFor } from './engine/campaign.js';
import { RULESETS } from './engine/rules.js';
import { pushHandler, idleSeconds, touchInput } from './input.js';
import * as snd from './sound.js';

const PROFILE_KEY = 'yay.profile.v1';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class App {
  async boot() {
    this.cfg = await getConfig();
    S.initSettings(this.cfg);
    setArcadeMode(this.cfg.arcadeMode);
    document.body.classList.toggle('arcade', inArcade());
    await loadLang(S.get('lang'));
    this.applyTheme();
    applyDom();
    const [, ] = await Promise.all([loadArt(), snd.loadAudio()]);
    const { Chars, Scenes } = art();
    this.roster = (Chars && Chars.ROSTER) || [];
    this.levels = buildLevels(this.roster);
    this.profile = this.loadProfile();
    this.stage = new Stage();
    this.stage.layoutFn = (w, h) => this.layout(w, h);
    this.scorecard = new Scorecard($('#cardInner'), () => {});
    this.cfg.introAvailable = !!(await this.cineModule());
    await this.stage.setView(S.get('view'));
    this.stage.setDiceStyle(S.get('diceSkin'), S.get('numbers'));
    this.wireGameUi();
    mountFlags(LANGS, (code) => this.setLang(code));
    showFlags(true);
    this.screenStack = [];
    this.session = null;
    pushHandler((a) => this.menuAction(a));
    setInterval(() => this.attractTick(), 1000);
    document.body.classList.remove('booting');
    $('#loading').classList.add('hidden');
    this.titleBackdrop();
    const q = new URLSearchParams(location.search);
    if (this.cfg.demo || q.has('demo')) { this.startDemo(); return; }
    if (q.has('screen')) { this.show(q.get('screen')); return; }
    const seen = localStorage.getItem('yay.introSeen');
    this.show('title');
    if (!seen && S.get('cinematics') && this.cfg.introAvailable && !inArcade() && !q.has('nointro')) {
      localStorage.setItem('yay.introSeen', '1');
      this.playIntro();
    }
  }

  // --- profile -------------------------------------------------------------------------
  loadProfile() {
    try { const p = JSON.parse(localStorage.getItem(PROFILE_KEY)); if (p && p.v === 1) return p; } catch { /* new */ }
    return newProfile();
  }
  saveProfile() { try { localStorage.setItem(PROFILE_KEY, JSON.stringify(this.profile)); } catch { /* ignore */ } }

  // --- look & feel ----------------------------------------------------------------------
  applyTheme() {
    const b = document.body;
    for (const c of [...b.classList]) if (c.startsWith('theme-')) b.classList.remove(c);
    b.classList.add('theme-' + S.get('theme'));
    b.classList.toggle('reduced-motion', !!S.get('reducedMotion'));
  }

  sceneName(id) {
    const { Scenes } = art();
    const s = Scenes && Scenes.SCENES ? Scenes.SCENES.find((x) => x.id === id) : null;
    return s ? tr(s.name) : t('scene.' + id);
  }

  async setLang(code) {
    if (this.screenOpen()) document.activeElement?.blur(); // saves a name being typed
    S.set('lang', code);
    await loadLang(code);
    applyDom();
    if (this.session) { this.scorecard.build(); this.session.updateHud(); }
    const top = this.screenStack[this.screenStack.length - 1];
    if (top) this.show(top.name, top.opts, true);
  }

  layout(w, hh) {
    const portrait = hh > w * 1.05;
    document.body.classList.toggle('portrait', portrait);
    const inGame = document.body.classList.contains('in-game');
    const hud = inGame ? ($('#hud').offsetHeight || 0) : 0;
    const act = inGame ? ($('#actions').offsetHeight || 0) : 0;
    const card = $('#card');
    if (!inGame || document.body.classList.contains('demo')) {
      if (inGame && document.body.classList.contains('demo') && !portrait) return { x: 0, y: hud, w: w - (card.offsetWidth || 0), h: hh - hud };
      return { x: 0, y: 0, w, h: hh };
    }
    if (portrait) {
      const ch = document.body.classList.contains('card-collapsed') ? 0 : card.offsetHeight;
      return { x: 0, y: hud, w, h: Math.max(160, hh - hud - act - ch) };
    }
    const cw = document.body.classList.contains('card-collapsed') ? 0 : card.offsetWidth;
    return { x: 0, y: hud, w: w - cw, h: hh - hud - act };
  }

  // --- screens ----------------------------------------------------------------------------
  /** Shows a screen; again: the same one in another language, with the choices kept in opts.state. */
  show(name, opts = {}, again = false) {
    const st = opts.state || (opts.state = {});
    const host = clear($('#screens'));
    let el;
    switch (name) {
      case 'title': el = Scr.titleScreen(this); this.screenStack = []; if (!again) this.titleBackdrop(); break;
      case 'campaign': el = Scr.campaignScreen(this); break;
      case 'quick': el = Scr.quickScreen(this, st); break;
      case 'top10': el = Scr.top10Screen(this, st); break;
      case 'settings': el = Scr.settingsScreen(this, opts.back, st); break;
      case 'help': el = Scr.helpScreen(this, opts.back, st); break;
      case 'pause': el = Scr.pauseScreen(this); break;
      case 'level': el = Scr.levelScreen(this, opts.level, opts.diff); break;
      case 'result': el = Scr.resultScreen(this, opts.result); break;
      default: el = Scr.titleScreen(this); name = 'title';
    }
    host.appendChild(el);
    host.classList.remove('hidden');
    host.dataset.screen = name;
    this.screenStack = [{ name, opts }];
    snd.sfx('open');
    // keyboard focus on the first sensible element
    const first = el.querySelector('.menu-btn.primary, .menu-btn, .level.current, button:not([disabled])');
    if (first) first.focus({ preventScroll: true });
    if (name === 'title' || name === 'campaign' || name === 'quick' || name === 'top10' || name === 'level') {
      if (!this.session) snd.music(snd.TRACK.MENU);
    }
  }
  hideScreens() { clear($('#screens')).classList.add('hidden'); $('#screens').dataset.screen = ''; this.screenStack = []; }
  screenOpen() { return !$('#screens').classList.contains('hidden'); }

  showLevel(level, diff) { this.show('level', { level, diff }); }
  openHelp() { if (this.session) this.session.game && (this.pausedGame = true); this.show('help', { back: () => (this.session ? this.resume() : this.show('title')) }); }

  menuAction(a) {
    if (!this.screenOpen()) return false;
    touchInput();
    const items = $$('#screens button:not([disabled]), #screens input, #screens select').filter((e) => e.offsetParent !== null);
    const cur = items.indexOf(document.activeElement);
    const move = (d) => {
      if (!items.length) return;
      const n = cur < 0 ? 0 : (cur + d + items.length) % items.length;
      items[n].focus();
    };
    switch (a) {
      case 'down': case 'right': case 'switchFocus': move(1); return true;
      case 'up': case 'left': move(-1); return true;
      case 'confirm': case 'roll': if (document.activeElement && document.activeElement.click && cur >= 0) document.activeElement.click(); return true;
      case 'pause': {
        const back = $('#screens .back');
        if (back) back.click();
        else if (this.session) this.resume();
        return true;
      }
      case 'help': if ($('#screens').dataset.screen !== 'help') this.show('help', { back: () => (this.session ? this.pause() : this.show('title')) }); return true;
      case 'mute': S.set('muted', !S.get('muted')); return true;
      default: return true; // block game input while a menu is open
    }
  }

  toast(text) {
    const el = $('#toast');
    el.textContent = text;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
    clearTimeout(this._toastT);
    this._toastT = setTimeout(() => el.classList.remove('show'), 2200);
  }

  // --- title backdrop: a venue with a few regulars and occasional dice rolls -------------
  titleBackdrop() {
    if (this.session) return;
    document.body.classList.remove('in-game', 'demo');
    const scene = SCENE_ORDER[Math.floor(Math.random() * SCENE_ORDER.length)];
    const regs = this.roster.filter((r) => !r.boss);
    const pick = [];
    while (regs.length && pick.length < Math.min(3, regs.length)) {
      const r = regs[Math.floor(Math.random() * regs.length)];
      if (!pick.includes(r.id)) pick.push(r.id);
    }
    this.stage.setDiceCount(5);
    this.stage.setScene(scene, { seed: Math.floor(Math.random() * 1e6), variant: Math.floor(Math.random() * 5), night: Math.random() < 0.4 });
    this.stage.setActors(pick);
    this.stage.sim.setValues([1, 2, 3, 4, 5], null, false);
    clearInterval(this._titleRoll);
    this._titleRoll = setInterval(() => {
      if (this.session || document.hidden) return;
      const vals = Array.from({ length: 5 }, () => 1 + Math.floor(Math.random() * 6));
      const a = this.stage.actors[Math.floor(Math.random() * this.stage.actors.length)];
      if (a && a.actor) { try { a.actor.setPose('roll', { duration: 0.8 }); } catch (e) { /* ignore */ } }
      this.stage.sim.throw(vals, [0, 1, 2, 3, 4], 'far');
    }, 5200);
  }

  attractTick() {
    const secs = S.get('attract');
    if (!secs || this.session || this.cine) return;
    if ($('#screens').dataset.screen !== 'title') return;
    if (idleSeconds() > secs) this.startDemo();
  }

  // --- in-game UI wiring ---------------------------------------------------------------------
  wireGameUi() {
    $('#btnRoll').addEventListener('click', () => this.session && this.session.roll());
    $('#btnExtra').addEventListener('click', () => this.session && this.session.extraRoll());
    $('#btnNudge').addEventListener('click', () => this.session && this.session.setNudge(!this.session.nudgeMode));
    $('#btnMenu').addEventListener('click', () => (this.session && this.session.cfg.mode === 'demo' ? this.endDemo() : this.pause()));
    $('#btnHelp').addEventListener('click', () => this.openHelp());
    $('#btnView').addEventListener('click', () => this.toggleView());
    $('#btnMute').addEventListener('click', () => { S.set('muted', !S.get('muted')); this.syncMute(); });
    $('#btnHint').addEventListener('click', () => this.session && this.session.onAction('hint'));
    $('#btnCard').addEventListener('click', () => { document.body.classList.toggle('card-collapsed'); this.stage.resize(); });
    this.syncMute();
    S.onChange((k) => { if (k === 'muted' || k === '*') this.syncMute(); });
    const fx = $('#fx');
    const onTap = (e) => {
      if (this.cine || this.screenOpen()) return;
      if (this.session && this.session.cfg.mode === 'demo') { this.endDemo(); return; }
      if (this.session) this.session.clickTable(e.clientX, e.clientY);
    };
    // the fx canvas lies on top of the table; it forwards taps
    fx.addEventListener('pointerdown', onTap);
  }

  syncMute() { $('#btnMute').classList.toggle('off', !!S.get('muted')); $('#btnMute').setAttribute('aria-pressed', S.get('muted') ? 'true' : 'false'); }

  async toggleView() {
    const v = this.stage.view === '3d' ? '2d' : '3d';
    const got = await this.stage.setView(v);
    S.set('view', got);
    this.toast(got === '3d' ? t('toast.view3d') : t('toast.view2d'));
  }

  showGame(on, demo) {
    document.body.classList.toggle('in-game', on);
    document.body.classList.toggle('demo', !!demo);
    $('#game').classList.toggle('hidden', !on);
    $('#demoBadge').classList.toggle('hidden', !demo);
    if (on) this.hideScreens();
    requestAnimationFrame(() => this.stage.resize());
  }

  // --- cinematics -----------------------------------------------------------------------------
  async cineModule() {
    if (this._cineMod !== undefined) return this._cineMod;
    try { this._cineMod = await import('./art/cinematics.js'); } catch (e) { console.warn('cinematics unavailable', e); this._cineMod = null; }
    return this._cineMod;
  }

  async cinematic(kind, opts = {}) {
    const mod = await this.cineModule();
    if (!mod || !mod.playCinematic) return;
    const cv = $('#cine');
    const overlay = !!opts.overlay;
    if (this.cine && !overlay) this.cine.skip();
    cv.classList.remove('hidden');
    cv.classList.toggle('overlay', overlay);
    let handle;
    try {
      handle = mod.playCinematic(kind, { canvas: cv, lang: S.get('lang'), sfx: (n, o) => snd.sfx(n, o), playerName: S.get('name') || t('player.you'), ...opts, ...(this.cineDebug || {}) });
    } catch (e) { console.error(e); cv.classList.add('hidden'); return; }
    if (!overlay) {
      this.cine = handle;
      this.stage.hold = true;
      const skip = () => handle.skip();
      const off = pushHandler(() => { skip(); return true; });
      cv.addEventListener('pointerdown', skip);
      $('#skipHint').classList.remove('hidden');
      try { await Promise.race([handle.done, sleep(40000)]); } catch (e) { console.error(e); }
      off();
      cv.removeEventListener('pointerdown', skip);
      $('#skipHint').classList.add('hidden');
      this.cine = null;
      this.stage.hold = false;
      cv.classList.add('hidden');
    } else {
      this.overlayCine = handle;
      try { await Promise.race([handle.done, sleep(6000)]); } catch (e) { /* ignore */ }
      if (this.overlayCine === handle) { cv.classList.add('hidden'); cv.classList.remove('overlay'); this.overlayCine = null; }
    }
  }

  async playIntro() {
    snd.music(snd.TRACK.MENU);
    await this.cinematic('intro', { sceneId: 'club', characters: this.roster.filter((r) => !r.boss).slice(0, 3).map((r) => r.id) });
  }

  // --- sessions ---------------------------------------------------------------------------------
  stopSession() {
    if (this.session) { this.session.stop(); this.session = null; }
    clearInterval(this._titleRoll);
  }

  humanPlayer() { return { name: S.get('name') || t('player.you'), avatar: S.get('avatar') || ((art().Chars && art().Chars.PLAYER_AVATARS) || [])[0] }; }

  startCampaign(level, diff) {
    this.stopSession();
    S.set('difficulty', diff);
    const cfg = {
      mode: 'campaign', ruleset: level.ruleset, difficulty: diff, level,
      scene: level.scene, variant: level.variant, night: level.night,
      humans: [this.humanPlayer()], opponents: level.opponents,
      powers: { stamina: this.profile.stamina, strength: this.profile.strength },
      track: level.n - 1,
      diceSkin: level.boss ? 'gold' : undefined,
      onEnd: (res) => this.campaignEnd(level, diff, res),
    };
    this.lastStart = () => this.startCampaign(level, diff);
    this.session = new Session(this, cfg);
    this.session.start();
  }

  async campaignEnd(level, diff, res) {
    const me = res.humans[0];
    const myScore = res.standings.find((s) => s.player === me).total;
    const bestOther = Math.max(...res.standings.filter((s) => s.player !== me).map((s) => s.total));
    const won = res.winnerHuman && myScore > bestOther;
    const stars = starsFor(level, myScore, bestOther);
    const reward = applyLevelResult(this.profile, diff, level, { won, score: myScore, stars, yatzies: me.yatzies });
    this.saveProfile();
    const sub = await submitScore({ name: me.name, score: myScore, difficulty: diff, ruleset: level.ruleset, mode: 'campaign', level: level.n, rounds: RULESETS[level.ruleset].categories.length * RULESETS[level.ruleset].columns.length, yatzies: me.yatzies });
    this.session = null;
    if (S.get('cinematics')) {
      snd.music(won ? snd.TRACK.VICTORY : snd.TRACK.MENU);
      await this.cinematic(won ? (level.n === 40 ? 'finale' : 'victory') : 'defeat', { sceneId: level.scene, characters: level.opponents, level: level.n, score: myScore, xp: reward.xp, difficulty: diff });
    }
    this.showResult({ ...res, mode: 'campaign', level, difficulty: diff, reward: { ...reward, stars: won ? stars : 0 }, winnerHuman: won, top10: this.top10Text(sub) });
  }

  top10Text(sub) {
    if (!sub || !sub.accepted || !sub.rank || sub.rank > 10) return '';
    return t('result.top10', { n: sub.rank });
  }

  showResult(result) {
    document.body.classList.remove('in-game');
    $('#game').classList.add('hidden');
    this.show('result', { result });
    snd.music(snd.TRACK.MENU);
  }

  regulars() {
    const r = this.roster.filter((x) => !x.boss).map((x) => x.id);
    return r.length ? r : ['Ada', 'Bosse', 'Cleo', 'Dag']; // without the art modules
  }

  startQuick(q) {
    this.stopSession();
    const regs = this.regulars();
    const opps = [];
    while (opps.length < q.opponents && regs.length) { const id = regs.splice(Math.floor(Math.random() * regs.length), 1)[0]; opps.push(id); }
    const scene = q.scene === 'random' ? SCENE_ORDER[Math.floor(Math.random() * SCENE_ORDER.length)] : q.scene;
    const avatars = (art().Chars && art().Chars.PLAYER_AVATARS) || [];
    const humans = Array.from({ length: q.humans }, (_, i) => ({ name: (q.names[i] || '').trim() || t('player.n', { n: i + 1 }), avatar: i === 0 ? this.humanPlayer().avatar : avatars[(i + 2) % (avatars.length || 1)] }));
    const cfg = {
      mode: 'quick', ruleset: q.ruleset, difficulty: q.difficulty, scene, variant: Math.floor(Math.random() * 5), night: q.night,
      humans, opponents: opps, track: SCENE_ORDER.indexOf(scene) * 5 + Math.floor(Math.random() * 4),
      onEnd: async (res) => {
        this.session = null;
        let top10 = '';
        for (const p of res.humans) {
          const total = res.standings.find((s) => s.player === p).total;
          const sub = await submitScore({ name: p.name, score: total, difficulty: q.difficulty, ruleset: q.ruleset, mode: 'quick', level: 0, rounds: RULESETS[q.ruleset].categories.length * RULESETS[q.ruleset].columns.length, yatzies: p.yatzies });
          top10 = top10 || this.top10Text(sub);
        }
        this.showResult({ ...res, mode: 'quick', quick: q, top10 });
      },
    };
    this.lastStart = () => this.startQuick(q);
    this.session = new Session(this, cfg);
    this.session.start();
  }

  startDemo() {
    this.stopSession();
    const regs = this.regulars();
    const n = 2 + Math.floor(Math.random() * 2);
    const opps = [];
    while (opps.length < n && regs.length) opps.push(regs.splice(Math.floor(Math.random() * regs.length), 1)[0]);
    const scene = SCENE_ORDER[Math.floor(Math.random() * SCENE_ORDER.length)];
    const rulesets = ['yatzy', 'yahtzee', 'maxi', 'generala', 'yatzy', 'forced'];
    const cfg = {
      mode: 'demo', ruleset: rulesets[Math.floor(Math.random() * rulesets.length)], difficulty: 'hard', scene,
      variant: Math.floor(Math.random() * 5), night: Math.random() < 0.5, humans: [], opponents: opps,
      onEnd: () => { this.session = null; setTimeout(() => this.startDemo(), 2500); },
    };
    this.session = new Session(this, cfg);
    this.session.start();
    touchInput();
  }

  endDemo() {
    this.stopSession();
    this.showGame(false);
    this.show('title');
  }

  pause() {
    if (!this.session) return;
    this.show('pause');
  }
  resume() {
    this.hideScreens();
    if (this.session) { this.showGame(true, this.session.cfg.mode === 'demo'); this.session.refresh(); }
  }
  restart() { if (this.lastStart) this.lastStart(); }
  quitToMenu() { this.stopSession(); this.showGame(false); this.show('title'); }
  exitArcade() { this.stopSession(); if (!exitToArcade()) this.show('title'); }
}

const app = new App();
window.__yay = app; // for tests and screenshots
app.boot().catch((e) => {
  console.error(e);
  const l = document.getElementById('loading');
  if (l) l.textContent = 'YaY could not start: ' + e.message;
});
