// Menu screens: title, campaign map, quick game, top 10, settings, help,
// pause and results. Each builder returns a DOM element; the app shows one
// at a time in #screens and handles keyboard/gamepad navigation generically
// (arrow keys move between focusable elements, Enter activates).

import { h, clear } from './dom.js';
import { t, tr, LANGS, getLang } from '../i18n.js';
import { RULESETS, RULESET_IDS } from '../engine/rules.js';
import { DIFFICULTIES } from '../engine/ai.js';
import { rankFor, progressFor, SCENE_ORDER } from '../engine/campaign.js';
import * as S from '../settings.js';
import { DICE_SKINS } from '../render/diceskins.js';
import { getScores } from '../api.js';
import { helpTabs } from './help.js';
import { captureNextKey } from '../input.js';
import { inArcade } from '../arcade.js';
import { art } from '../stage.js';

const btn = (cls, label, onclick, attrs = {}) => h('button.' + cls, { type: 'button', onclick, ...attrs }, label);

function panel(title, onBack, ...body) {
  return h('section.panel', { role: 'dialog', 'aria-label': title },
    h('header.panel-head', {},
      onBack ? btn('icon-btn.back', '‹', onBack, { 'aria-label': t('ui.back'), title: t('ui.back') }) : null,
      h('h2', { text: title })),
    h('div.panel-body', {}, ...body));
}

function chips(options, value, onChange, cls = '') {
  const wrap = h('div.chips' + (cls ? '.' + cls : ''), { role: 'radiogroup' });
  for (const o of options) {
    const b = btn('chip' + (o.value === value ? '.on' : ''), o.label, () => {
      for (const c of wrap.children) c.classList.remove('on');
      b.classList.add('on');
      onChange(o.value);
    }, { role: 'radio', 'aria-checked': o.value === value ? 'true' : 'false', title: o.title || '' });
    wrap.appendChild(b);
  }
  return wrap;
}

export function portraitImg(id, size = 64, cls = 'portrait') {
  const { Chars } = art();
  if (!id || !Chars || !Chars.portrait) return h('span.' + cls + '.portrait-none', { text: '?' });
  try { return h('img.' + cls, { alt: '', src: Chars.portrait(id, size).toDataURL(), width: size, height: size }); } catch (e) { return h('span.' + cls + '.portrait-none', { text: '?' }); }
}

// --- title ------------------------------------------------------------------------
export function titleScreen(app) {
  const prof = app.profile;
  const p = progressFor(prof, S.get('difficulty'));
  const items = [
    btn('menu-btn.primary', p.unlocked > 1 ? t('menu.continue', { n: p.unlocked }) : t('menu.campaign'), () => app.show('campaign')),
    btn('menu-btn', t('menu.quick'), () => app.show('quick')),
    btn('menu-btn', t('menu.demo'), () => app.startDemo()),
    btn('menu-btn', t('menu.top10'), () => app.show('top10')),
    btn('menu-btn', t('menu.settings'), () => app.show('settings')),
    btn('menu-btn', t('menu.help'), () => app.show('help')),
  ];
  if (app.cfg.introAvailable) items.push(btn('menu-btn.small', t('menu.intro'), () => app.playIntro()));
  if (inArcade()) items.push(btn('menu-btn.exit', t('menu.exitArcade'), () => app.exitArcade()));
  return h('section.title-screen', {},
    h('div.logo', { 'aria-label': 'YaY – Yet another Yatzi' },
      h('span.logo-y', { text: 'Y' }), h('span.logo-a', { text: 'a' }), h('span.logo-y2', { text: 'Y' })),
    h('p.tagline', { text: t('title.tagline') }),
    h('nav.menu', {}, items),
    h('footer.title-foot', {}, h('span.version', { text: 'v' + (app.cfg.version || 'dev') })));
}

// Language picker in Settings: one flag button per language, with its name.
function langFlags(app) {
  const cur = getLang();
  return h('div.lang-flags', { role: 'radiogroup', 'aria-label': t('set.lang') },
    Object.entries(LANGS).map(([code, name]) => {
      const b = h('button.flag-btn' + (code === cur ? '.on' : ''), { type: 'button', role: 'radio', 'aria-checked': String(code === cur), lang: code, title: name },
        h('img', { src: `img/flags/${code}.svg`, alt: '', width: '30', height: '20', draggable: 'false' }),
        h('span', { text: name }));
      b.addEventListener('click', () => { if (code !== getLang()) app.setLang(code); });
      return b;
    }));
}

// --- campaign ----------------------------------------------------------------------
export function campaignScreen(app) {
  const prof = app.profile;
  let diff = S.get('difficulty');
  const body = h('div.campaign');
  const render = () => {
    clear(body);
    const rk = rankFor(prof.xp);
    const prog = progressFor(prof, diff);
    const nameIn = h('input.name-input', { type: 'text', maxlength: String(app.cfg.maxNameLength || 16), value: S.get('name'), placeholder: t('campaign.namePh'), 'aria-label': t('campaign.name') });
    nameIn.addEventListener('change', () => S.set('name', nameIn.value.trim().slice(0, 16)));
    const avatars = h('div.avatars');
    const { Chars } = art();
    const ids = (Chars && Chars.PLAYER_AVATARS) || [];
    for (const id of ids) {
      const b = btn('avatar' + (S.get('avatar') === id ? '.on' : ''), portraitImg(id, 48, 'portrait-sm'), () => {
        S.set('avatar', id);
        for (const c of avatars.children) c.classList.remove('on');
        b.classList.add('on');
      }, { title: (Chars.getInfo(id) || {}).name || id });
      avatars.appendChild(b);
    }
    body.appendChild(h('div.profile-card', {},
      h('div.profile-row', {}, h('label', {}, h('span', { text: t('campaign.name') }), nameIn)),
      h('div.profile-row', {}, h('span.label', { text: t('campaign.avatar') }), avatars),
      h('div.stats', {},
        stat(t('stat.rank'), tr(rk), rk.progress, rk.next ? `${prof.xp} / ${rk.next} XP` : `${prof.xp} XP`),
        stat(t('stat.stamina'), String(prof.stamina), Math.min(1, prof.stamina / 150), t('stat.staminaHint')),
        stat(t('stat.strength'), String(prof.strength), Math.min(1, prof.strength / 150), t('stat.strengthHint')),
        stat(t('stat.record'), `${prof.stats.wins} / ${prof.stats.games}`, prof.stats.games ? prof.stats.wins / prof.stats.games : 0, t('stat.best', { n: prof.stats.best })))));
    body.appendChild(h('div.row', {}, h('span.label', { text: t('ui.difficulty') }),
      chips(DIFFICULTIES.map((d) => ({ value: d, label: t('diff.' + d) })), diff, (d) => { diff = d; S.set('difficulty', d); render(); })));
    const map = h('div.level-map');
    SCENE_ORDER.forEach((scene, vi) => {
      const row = h('div.venue', { dataset: { scene } }, h('div.venue-name', {}, h('strong', { text: app.sceneName(scene) }), h('span', { text: t('campaign.levels', { a: vi * 5 + 1, b: vi * 5 + 5 }) })));
      const lv = h('div.venue-levels');
      for (let i = 0; i < 5; i++) {
        const level = app.levels[vi * 5 + i];
        const locked = level.n > prog.unlocked;
        const stars = prog.stars[level.n] || 0;
        const b = btn('level' + (level.boss ? '.boss' : '') + (locked ? '.locked' : '') + (stars ? '.won' : '') + (level.n === prog.unlocked ? '.current' : ''),
          [h('span.level-n', { text: level.n }), h('span.level-stars', { text: '★'.repeat(stars) + '☆'.repeat(level.boss || stars ? 3 - stars : 0) }), level.boss ? h('span.level-boss', { text: t('campaign.boss') }) : null],
          () => { if (!locked) app.showLevel(level, diff); },
          { disabled: locked, 'aria-label': t('campaign.levelAria', { n: level.n }) + (locked ? ' – ' + t('campaign.locked') : '') });
        lv.appendChild(b);
      }
      row.appendChild(lv);
      map.appendChild(row);
    });
    body.appendChild(map);
  };
  render();
  return panel(t('menu.campaign'), () => app.show('title'), body);
}

function stat(label, value, frac, note) {
  const bar = h('div.bar', {}, h('div.bar-fill'));
  bar.firstChild.style.setProperty('--fill', String(Math.max(0, Math.min(1, frac))));
  return h('div.stat', {}, h('span.stat-label', { text: label }), h('span.stat-value', { text: value }), bar, h('span.stat-note', { text: note }));
}

export function levelScreen(app, level, diff) {
  const { Chars } = art();
  const rs = RULESETS[level.ruleset];
  const opps = h('div.opponents');
  for (const id of level.opponents) {
    const info = (Chars && Chars.getInfo && Chars.getInfo(id)) || { name: id };
    opps.appendChild(h('div.opponent' + (info.boss ? '.boss' : ''), {}, portraitImg(id, 120, 'portrait-lg'),
      h('strong', { text: info.name }), h('span.opp-title', { text: tr(info.title) }), h('p.opp-bio', { text: tr(info.bio) })));
  }
  return panel(t('hud.level', { n: level.n, venue: app.sceneName(level.scene) }), () => app.show('campaign'),
    h('div.level-info', {},
      h('p.level-rules', {}, h('strong', { text: tr(rs.name) }), ' – ', tr(rs.blurb)),
      h('p', { text: t('level.goal') + (level.boss ? ' ' + t('level.bossNote') : '') }),
      opps,
      h('div.actions-row', {}, btn('menu-btn.primary', t('level.play'), () => app.startCampaign(level, diff)))));
}

// --- quick game ----------------------------------------------------------------------
export function quickScreen(app, st = {}) {
  const names0 = [S.get('name') || t('player.you'), t('player.n', { n: 2 }), t('player.n', { n: 3 }), t('player.n', { n: 4 })]; // the default names, which follow the language
  const cfg = st.cfg || (st.cfg = { ruleset: S.get('ruleset'), difficulty: S.get('difficulty'), opponents: 2, humans: 1, scene: 'random', night: false, names: [...names0] });
  if (st.names0) cfg.names = cfg.names.map((n, i) => (n === st.names0[i] ? names0[i] : n));
  st.names0 = names0;
  const rules = h('div.rules-grid');
  for (const id of RULESET_IDS) {
    const rs = RULESETS[id];
    const b = btn('rule-card' + (cfg.ruleset === id ? '.on' : ''), [h('strong', { text: tr(rs.name) }), h('span', { text: tr(rs.blurb) })], () => {
      cfg.ruleset = id; S.set('ruleset', id);
      for (const c of rules.children) c.classList.remove('on');
      b.classList.add('on');
    });
    rules.appendChild(b);
  }
  const names = h('div.names');
  const renderNames = () => {
    clear(names);
    for (let i = 0; i < cfg.humans; i++) {
      const inp = h('input.name-input', { type: 'text', maxlength: '16', value: cfg.names[i], 'aria-label': t('player.n', { n: i + 1 }) });
      inp.addEventListener('input', () => { cfg.names[i] = inp.value; if (i === 0) S.set('name', inp.value.trim()); });
      names.appendChild(inp);
    }
  };
  renderNames();
  const scenes = [{ value: 'random', label: t('quick.random') }, ...SCENE_ORDER.map((s) => ({ value: s, label: app.sceneName(s) }))];
  return panel(t('menu.quick'), () => app.show('title'),
    h('h3', { text: t('quick.rules') }), rules,
    h('div.row', {}, h('span.label', { text: t('ui.difficulty') }), chips(DIFFICULTIES.map((d) => ({ value: d, label: t('diff.' + d) })), cfg.difficulty, (d) => { cfg.difficulty = d; })),
    h('div.row', {}, h('span.label', { text: t('quick.humans') }), chips([1, 2, 3, 4].map((n) => ({ value: n, label: String(n) })), cfg.humans, (n) => { cfg.humans = n; renderNames(); })),
    h('div.row', {}, h('span.label', { text: t('quick.names') }), names),
    h('div.row', {}, h('span.label', { text: t('quick.opponents') }), chips([0, 1, 2, 3].map((n) => ({ value: n, label: String(n) })), cfg.opponents, (n) => { cfg.opponents = n; })),
    h('div.row', {}, h('span.label', { text: t('quick.venue') }), chips(scenes, cfg.scene, (s) => { cfg.scene = s; }, 'wrap')),
    h('div.row', {}, h('span.label', { text: t('quick.time') }), chips([{ value: false, label: t('quick.day') }, { value: true, label: t('quick.night') }], cfg.night, (v) => { cfg.night = v; })),
    h('div.actions-row', {}, btn('menu-btn.primary', t('quick.start'), () => {
      if (cfg.humans + cfg.opponents < 1) return;
      app.startQuick(cfg);
    })));
}

// --- top 10 ---------------------------------------------------------------------------
export function top10Screen(app, st = {}) {
  const q = st.q || (st.q = { difficulty: 'all', ruleset: 'all', mode: 'all' });
  const table = h('div.top10-table');
  const note = h('p.note');
  const load = async () => {
    clear(table).appendChild(h('p.loading', { text: t('ui.loading') }));
    const { entries, online } = await getScores({ ...q, limit: 10 });
    note.textContent = online ? '' : t('top10.offline');
    clear(table);
    if (!entries.length) { table.appendChild(h('p.empty', { text: t('top10.empty') })); return; }
    const tb = h('tbody');
    entries.forEach((e, i) => tb.appendChild(h('tr' + (i < 3 ? '.medal' + (i + 1) : ''), {},
      h('td.rank', { text: String(i + 1) }), h('td.name', { text: e.name }), h('td.score', { text: String(e.score) }),
      h('td', { text: RULESETS[e.ruleset] ? tr(RULESETS[e.ruleset].short) : e.ruleset }),
      h('td', { text: t('diff.' + e.difficulty) }),
      h('td', { text: e.mode === 'campaign' ? t('top10.levelN', { n: e.level }) : t('top10.quick') }),
      h('td.date', { text: e.date ? new Date(e.date).toLocaleDateString(getLang() === 'sv' ? 'sv-SE' : 'en-GB') : '' }))));
    table.appendChild(h('table.scores', {},
      h('thead', {}, h('tr', {}, ['#', t('top10.name'), t('top10.score'), t('top10.rules'), t('ui.difficulty'), t('top10.mode'), t('top10.date')].map((x) => h('th', { scope: 'col', text: x })))), tb));
  };
  load();
  return panel(t('menu.top10'), () => app.show('title'),
    chips([{ value: 'all', label: t('top10.all') }, ...DIFFICULTIES.map((d) => ({ value: d, label: t('diff.' + d) }))], q.difficulty, (d) => { q.difficulty = d; load(); }, 'wrap'),
    chips([{ value: 'all', label: t('top10.allRules') }, ...RULESET_IDS.map((id) => ({ value: id, label: tr(RULESETS[id].short) }))], q.ruleset, (r) => { q.ruleset = r; load(); }, 'wrap'),
    table, note);
}

// --- settings ----------------------------------------------------------------------------
export function settingsScreen(app, back, st = {}) {
  const tabs = [
    { id: 'general', label: t('set.tab.general'), build: () => general(app) },
    { id: 'display', label: t('set.tab.display'), build: () => display(app) },
    { id: 'audio', label: t('set.tab.audio'), build: () => audio() },
    { id: 'controls', label: t('set.tab.controls'), build: () => controls() },
  ];
  return panel(t('menu.settings'), back || (() => app.show('title')), tabbed(tabs, st),
    h('div.actions-row', {}, btn('menu-btn.small', t('set.reset'), () => { S.reset(); app.show('settings'); })));
}

export function tabbed(tabs, st = {}) {
  const bar = h('div.tabs', { role: 'tablist' });
  const content = h('div.tab-content', { role: 'tabpanel' });
  const sel = (i) => {
    [...bar.children].forEach((b, j) => { b.classList.toggle('on', i === j); b.setAttribute('aria-selected', i === j ? 'true' : 'false'); });
    st.tab = i;
    clear(content).appendChild(tabs[i].build());
  };
  tabs.forEach((tb, i) => bar.appendChild(btn('tab', tb.label, () => sel(i), { role: 'tab' })));
  sel(st.tab || 0);
  return h('div.tabbed', {}, bar, content);
}

function field(label, control, note) {
  return h('label.field', {}, h('span.field-label', { text: label }), control, note ? h('span.field-note', { text: note }) : null);
}
function select(options, value, onChange) {
  const s = h('select');
  for (const o of options) s.appendChild(h('option', { value: o.value, text: o.label }));
  s.value = String(value);
  s.addEventListener('change', () => onChange(s.value));
  return s;
}
function toggle(value, onChange) {
  const c = h('input', { type: 'checkbox', checked: value });
  c.addEventListener('change', () => onChange(c.checked));
  return c;
}
function slider(value, onChange, min = 0, max = 1, step = 0.05) {
  const r = h('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(value) });
  r.addEventListener('input', () => onChange(parseFloat(r.value)));
  return r;
}

function general(app) {
  return h('div.form',
    field(t('set.lang'), langFlags(app)),
    field(t('set.name'), (() => { const i = h('input', { type: 'text', maxlength: '16', value: S.get('name') }); i.addEventListener('change', () => S.set('name', i.value.trim())); return i; })()),
    field(t('ui.difficulty'), select(DIFFICULTIES.map((d) => ({ value: d, label: t('diff.' + d) })), S.get('difficulty'), (v) => S.set('difficulty', v))),
    field(t('set.ruleset'), select(RULESET_IDS.map((id) => ({ value: id, label: tr(RULESETS[id].name) })), S.get('ruleset'), (v) => S.set('ruleset', v))),
    field(t('set.hints'), select(['auto', 'on', 'off'].map((v) => ({ value: v, label: t('set.hints.' + v) })), S.get('hints'), (v) => S.set('hints', v))),
    field(t('set.speed'), select([0.6, 1, 1.5, 2.5].map((v) => ({ value: String(v), label: t('set.speed.' + String(v).replace('.', '_')) })), String(S.get('speed')), (v) => S.set('speed', parseFloat(v)))),
    field(t('set.cinematics'), toggle(S.get('cinematics'), (v) => S.set('cinematics', v))),
    field(t('set.bubbles'), toggle(S.get('bubbles'), (v) => S.set('bubbles', v))),
    field(t('set.attract'), select([0, 30, 60, 120, 300].map((v) => ({ value: String(v), label: v ? t('set.seconds', { n: v }) : t('set.off') })), String(S.get('attract')), (v) => S.set('attract', parseInt(v, 10)))));
}

function display(app) {
  return h('div.form',
    field(t('set.view'), select([{ value: '2d', label: t('set.view.2d') }, { value: '3d', label: t('set.view.3d') }], S.get('view'), (v) => { S.set('view', v); app.stage.setView(v); })),
    field(t('set.theme'), select(Object.entries(S.THEMES).map(([v, o]) => ({ value: v, label: tr(o.name) })), S.get('theme'), (v) => { S.set('theme', v); app.applyTheme(); })),
    field(t('set.dice'), select(Object.entries(DICE_SKINS).map(([v, o]) => ({ value: v, label: tr(o.name) })), S.get('diceSkin'), (v) => { S.set('diceSkin', v); app.stage.setDiceStyle(v, S.get('numbers')); })),
    field(t('set.numbers'), toggle(S.get('numbers'), (v) => { S.set('numbers', v); app.stage.setDiceStyle(S.get('diceSkin'), v); })),
    field(t('set.felt'), select(Object.entries(S.FELTS).map(([v, o]) => ({ value: v, label: tr(o) })), S.get('felt'), (v) => { S.set('felt', v); app.stage.applyColors(); })),
    field(t('set.quality'), select(['high', 'medium', 'low'].map((v) => ({ value: v, label: t('set.quality.' + v) })), S.get('quality'), (v) => { S.set('quality', v); app.stage.resize(); }), t('set.qualityNote')),
    field(t('set.reducedMotion'), toggle(S.get('reducedMotion'), (v) => { S.set('reducedMotion', v); app.applyTheme(); })));
}

function audio() {
  return h('div.form',
    field(t('set.music'), slider(S.get('music'), (v) => S.set('music', v))),
    field(t('set.sfx'), slider(S.get('sfx'), (v) => S.set('sfx', v))),
    field(t('set.mute'), toggle(S.get('muted'), (v) => S.set('muted', v))));
}

function controls() {
  const wrap = h('div.form.keys');
  const render = () => {
    clear(wrap);
    for (const a of S.ACTIONS) {
      const keys = S.keysFor(a);
      const row = h('div.key-row', {}, h('span.key-action', { text: t('action.' + a) }));
      for (let slot = 0; slot < 2; slot++) {
        const b = btn('key-btn', S.keyLabel(keys[slot]), () => {
          b.textContent = t('set.pressKey');
          b.classList.add('wait');
          captureNextKey((code) => { if (code) S.bindKey(a, slot, code); render(); });
        });
        row.appendChild(b);
      }
      wrap.appendChild(row);
    }
    wrap.appendChild(h('p.note', { text: t('set.keysNote') }));
  };
  render();
  return wrap;
}

// --- help ---------------------------------------------------------------------------------
export function helpScreen(app, back, st = {}) {
  return panel(t('menu.help'), back || (() => app.show('title')), tabbed(helpTabs(), st));
}

// --- pause ------------------------------------------------------------------------------
export function pauseScreen(app) {
  return h('section.panel.small', { role: 'dialog', 'aria-label': t('pause.title') },
    h('h2', { text: t('pause.title') }),
    h('nav.menu', {},
      btn('menu-btn.primary', t('pause.resume'), () => app.resume()),
      btn('menu-btn', t('menu.help'), () => app.show('help', { back: () => app.pause() })),
      btn('menu-btn', t('menu.settings'), () => app.show('settings', { back: () => app.pause() })),
      btn('menu-btn', t('pause.restart'), () => app.restart()),
      btn('menu-btn', t('pause.quit'), () => app.quitToMenu()),
      inArcade() ? btn('menu-btn.exit', t('menu.exitArcade'), () => app.exitArcade()) : null));
}

// --- results ------------------------------------------------------------------------------
export function resultScreen(app, res) {
  const list = h('ol.standings');
  res.standings.forEach((s, i) => list.appendChild(h('li' + (i === 0 ? '.winner' : '') + (s.player.kind === 'human' ? '.me' : ''), {},
    portraitImg(s.player.charId, 56, 'portrait-sm'), h('span.st-name', { text: s.player.name }), h('span.st-score', { text: String(s.total) }))));
  const title = res.mode === 'demo' ? t('result.demo') : res.winnerHuman ? t('result.win') : t('result.lose');
  const extra = h('div.rewards');
  if (res.reward) {
    const r = res.reward;
    if (r.stars) extra.appendChild(h('p.stars', { text: '★'.repeat(r.stars) + '☆'.repeat(3 - r.stars) }));
    extra.appendChild(h('p', { text: t('result.xp', { n: r.xp }) }));
    if (r.stamina) extra.appendChild(h('p', { text: t('result.stamina', { n: r.stamina }) }));
    if (r.strength) extra.appendChild(h('p', { text: t('result.strength', { n: r.strength }) }));
    if (r.rankUp) extra.appendChild(h('p.rankup', { text: t('result.rankUp', { rank: tr(rankFor(app.profile.xp)) }) }));
  }
  if (res.top10) extra.appendChild(h('p.top10-rank', { text: res.top10 }));
  const actions = h('div.actions-row');
  if (res.mode === 'campaign') {
    if (res.winnerHuman && res.level.n < 40) actions.appendChild(btn('menu-btn.primary', t('result.next'), () => app.showLevel(app.levels[res.level.n], res.difficulty)));
    actions.appendChild(btn('menu-btn', t('result.retry'), () => app.startCampaign(res.level, res.difficulty)));
    actions.appendChild(btn('menu-btn', t('result.map'), () => app.show('campaign')));
  } else if (res.mode === 'quick') {
    actions.appendChild(btn('menu-btn.primary', t('result.again'), () => app.startQuick(res.quick)));
  }
  actions.appendChild(btn('menu-btn', t('result.menu'), () => app.show('title')));
  return h('section.panel.result' + (res.winnerHuman ? '.won' : ''), { role: 'dialog', 'aria-label': title }, h('h2', { text: title }), list, extra, actions);
}
