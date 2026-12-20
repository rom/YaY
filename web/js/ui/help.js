// Online help: generated from the rules data and the current key bindings, so
// it always matches the game.

import { h } from './dom.js';
import { t, tr } from '../i18n.js';
import { RULESETS, RULESET_IDS, maxScore, totalTurns } from '../engine/rules.js';
import { DIFFICULTIES } from '../engine/ai.js';
import { STAMINA_COST, STRENGTH_COST, RANKS } from '../engine/campaign.js';
import * as S from '../settings.js';

const para = (key, vars) => h('p', { text: t(key, vars) });

export function helpTabs() {
  return [
    { id: 'basics', label: t('help.tab.basics'), build: basics },
    { id: 'rules', label: t('help.tab.rules'), build: rules },
    { id: 'controls', label: t('help.tab.controls'), build: controls },
    { id: 'campaign', label: t('help.tab.campaign'), build: campaign },
    { id: 'difficulty', label: t('help.tab.difficulty'), build: difficulty },
    { id: 'about', label: t('help.tab.about'), build: about },
  ];
}

function basics() {
  return h('div.help-body',
    h('h3', { text: t('help.basics.title') }),
    para('help.basics.p1'), para('help.basics.p2'), para('help.basics.p3'), para('help.basics.p4'),
    h('h3', { text: t('help.basics.tipsTitle') }),
    h('ul', {}, ['help.tip1', 'help.tip2', 'help.tip3', 'help.tip4', 'help.tip5'].map((k) => h('li', { text: t(k) }))));
}

function rules() {
  const wrap = h('div.help-body');
  for (const id of RULESET_IDS) {
    const rs = RULESETS[id];
    wrap.appendChild(h('h3', { text: tr(rs.name) }));
    wrap.appendChild(h('p', { text: tr(rs.blurb) }));
    const facts = [
      t('help.rules.dice', { n: rs.dice }),
      t('help.rules.rolls', { n: rs.rolls }),
      t('help.rules.turns', { n: totalTurns(rs) }),
      t('help.rules.max', { n: maxScore(rs) }),
    ];
    if (rs.bonus) facts.push(t('help.rules.bonus', { n: rs.bonus.value, at: rs.bonus.threshold }));
    if (rs.savedRolls) facts.push(t('help.rules.saved'));
    if (rs.forced) facts.push(t('help.rules.forced'));
    if (rs.joker) facts.push(t('help.rules.joker'));
    if (rs.columns.length > 1) facts.push(t('help.rules.columns'));
    wrap.appendChild(h('p.help-facts', { text: facts.join(' · ') }));
    const tb = h('tbody');
    for (const c of rs.categories) tb.appendChild(h('tr', {}, h('th', { scope: 'row', text: tr(c.name) }), h('td', { text: tr(c.desc) })));
    wrap.appendChild(h('table.help-table', {}, tb));
  }
  return wrap;
}

function controls() {
  const rows = ['roll', 'hold1', 'hold', 'left', 'up', 'switchFocus', 'confirm', 'extraRoll', 'nudgeUp', 'nudgeDown', 'hint', 'view', 'scorecard', 'mute', 'help', 'pause'];
  const tb = h('tbody');
  for (const a of rows) {
    let keys = S.keysFor(a).map(S.keyLabel).join(' / ');
    if (a === 'hold1') keys = '1 – 6';
    tb.appendChild(h('tr', {}, h('th', { scope: 'row', text: keys }), h('td', { text: t('action.' + a) })));
  }
  return h('div.help-body',
    h('h3', { text: t('help.controls.keyboard') }), h('table.help-table', {}, tb),
    h('h3', { text: t('help.controls.touch') }), para('help.controls.touchText'),
    h('h3', { text: t('help.controls.pad') }), para('help.controls.padText'),
    para('help.controls.rebind'));
}

function campaign() {
  return h('div.help-body',
    h('h3', { text: t('help.campaign.title') }), para('help.campaign.p1'), para('help.campaign.p2'),
    h('h3', { text: t('help.powers.title') }),
    para('help.powers.stamina', { n: STAMINA_COST }), para('help.powers.strength', { n: STRENGTH_COST }), para('help.powers.grow'),
    h('h3', { text: t('help.ranks.title') }),
    h('ul', {}, RANKS.map((r) => h('li', { text: `${tr(r)} – ${r.xp} XP` }))),
    para('help.campaign.stars'));
}

function difficulty() {
  return h('div.help-body', para('help.diff.intro'),
    h('ul', {}, DIFFICULTIES.map((d) => h('li', {}, h('strong', { text: t('diff.' + d) + ': ' }), t('help.diff.' + d)))));
}

function about() {
  return h('div.help-body',
    h('h3', { text: 'YaY – Yet another Yatzi' }), para('help.about.p1'), para('help.about.p2'), para('help.about.p3'));
}
