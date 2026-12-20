// The score pad: one row per box, one column per player (×3 columns per
// player in Triple Yatzy). Shows what the current dice would score in each
// open box, lets the human pick a box by click/tap or keyboard cursor, and
// animates new entries.

import { h, clear } from './dom.js';
import { t, tr } from '../i18n.js';
import { totals, colTotals, legalMoves } from '../engine/rules.js';

export class Scorecard {
  constructor(root, onPick) {
    this.root = root;
    this.onPick = onPick;
    this.cursor = 0; // index into this.moves while choosing
    this.moves = [];
    this.game = null;
    this.portraitFn = null;
  }

  bind(game) { this.game = game; this.cursor = 0; this.build(); }

  build() {
    const g = this.game;
    if (!g) return;
    const rs = g.rs;
    document.documentElement.style.setProperty('--card-cols', String(g.players.length * rs.columns.length));
    requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
    clear(this.root);
    const multi = rs.columns.length > 1;
    const head = h('tr', {}, h('th.sc-cat', { scope: 'col' }, h('span.sc-title', { text: tr(rs.short) })));
    g.players.forEach((p) => {
      const th = h('th.sc-player', { scope: 'col', colspan: multi ? rs.columns.length : 1, dataset: { p: p.index } });
      if (this.portraitFn) { const c = this.portraitFn(p); if (c) th.appendChild(c); }
      th.appendChild(h('span.sc-name', { text: p.name }));
      head.appendChild(th);
    });
    const thead = h('thead', {}, head);
    if (multi) {
      const r2 = h('tr.sc-mults', {}, h('th'));
      g.players.forEach(() => rs.columns.forEach((m) => r2.appendChild(h('th', { text: '×' + m }))));
      thead.appendChild(r2);
    }
    const body = h('tbody');
    const row = (cat) => {
      const tr_ = h('tr.sc-row', { dataset: { cat: cat.id } }, h('th.sc-cat', { scope: 'row', title: tr(cat.desc) }, tr(cat.name)));
      g.players.forEach((p) => rs.columns.forEach((m, col) => {
        const td = h('td.sc-cell', { dataset: { p: p.index, col, cat: cat.id } });
        td.addEventListener('click', () => this.click(p.index, col, cat.id));
        tr_.appendChild(td);
      }));
      return tr_;
    };
    const sumRow = (key, cls) => {
      const r = h('tr.' + cls, {}, h('th.sc-cat', { scope: 'row', text: t(key) }));
      g.players.forEach((p) => rs.columns.forEach((m, col) => r.appendChild(h('td.sc-cell', { dataset: { p: p.index, col, sum: cls } }))));
      return r;
    };
    for (const cat of rs.categories.filter((c) => c.section === 'upper')) body.appendChild(row(cat));
    if (rs.bonus) {
      body.appendChild(sumRow('sc.upper', 'sc-upper'));
      body.appendChild(sumRow('sc.bonus', 'sc-bonus'));
    }
    for (const cat of rs.categories.filter((c) => c.section === 'lower')) body.appendChild(row(cat));
    if (rs.yatzyBonus) body.appendChild(sumRow('sc.yatzyBonus', 'sc-ybonus'));
    if (rs.savedRolls) body.appendChild(sumRow('sc.saved', 'sc-saved'));
    const total = h('tr.sc-total', {}, h('th.sc-cat', { scope: 'row', text: t('sc.total') }));
    g.players.forEach((p) => total.appendChild(h('td.sc-cell', { colspan: rs.columns.length, dataset: { p: p.index, sum: 'total' } })));
    body.appendChild(total);
    this.root.appendChild(h('table.sc-table', {}, thead, body));
    this.update();
  }

  click(pi, col, catId) {
    const g = this.game;
    if (!g || pi !== g.current) return;
    const m = this.moves.find((x) => x.col === col && x.cat.id === catId);
    if (m) this.onPick(m);
  }

  /** Refresh numbers, previews, active column, cursor. */
  update(opts = {}) {
    const g = this.game;
    if (!g) return;
    const rs = g.rs;
    const human = g.player && g.player.kind === 'human' && g.phase !== 'over';
    this.moves = human && g.roll > 0 ? legalMoves(rs, g.player.card, g.dice, g.roll) : [];
    if (this.cursor >= this.moves.length) this.cursor = Math.max(0, this.moves.length - 1);
    const best = this.moves.reduce((b, m) => (b && b.points * rs.columns[b.col] >= m.points * rs.columns[m.col] ? b : m), null);
    for (const td of this.root.querySelectorAll('td.sc-cell')) {
      const pi = +td.dataset.p, col = +td.dataset.col, p = g.players[pi];
      td.classList.toggle('sc-active', pi === g.current && g.phase !== 'over');
      if (td.dataset.sum) {
        const ct = colTotals(rs, p.card, col || 0);
        let v = '';
        if (td.dataset.sum === 'sc-upper') v = ct.upper;
        else if (td.dataset.sum === 'sc-bonus') { v = ct.bonus ? ct.bonus : ct.bonusPossible ? `${ct.upper}/${rs.bonus.threshold}` : '—'; td.classList.toggle('sc-got', !!ct.bonus); td.classList.toggle('sc-progress', !ct.bonus && ct.bonusPossible); }
        else if (td.dataset.sum === 'sc-ybonus') v = p.card.bonusYatzy || '';
        else if (td.dataset.sum === 'sc-saved') v = p.card.saved || '';
        else if (td.dataset.sum === 'total') v = totals(rs, p.card).total;
        td.textContent = v;
        continue;
      }
      const cat = td.dataset.cat;
      const val = p.card.cols[col][cat];
      td.classList.remove('sc-preview', 'sc-zero', 'sc-cursor', 'sc-best', 'sc-legal', 'sc-hint');
      if (val !== null) {
        td.textContent = val === 0 ? '–' : String(val);
        td.classList.toggle('sc-filled', true);
        td.classList.toggle('sc-scratched', val === 0);
        continue;
      }
      td.classList.remove('sc-filled', 'sc-scratched');
      td.textContent = '';
      if (pi === g.current) {
        const mi = this.moves.findIndex((m) => m.col === col && m.cat.id === cat);
        if (mi >= 0) {
          const m = this.moves[mi];
          td.textContent = String(m.points);
          td.classList.add('sc-preview', 'sc-legal');
          if (!m.points) td.classList.add('sc-zero');
          if (best && m === best && m.points > 0) td.classList.add('sc-best');
          if (opts.hint && opts.hint.col === col && opts.hint.cat.id === cat) td.classList.add('sc-hint');
          if (opts.keyboard && mi === this.cursor) td.classList.add('sc-cursor');
        }
      }
    }
    for (const th of this.root.querySelectorAll('th.sc-player')) th.classList.toggle('sc-active', +th.dataset.p === g.current && g.phase !== 'over');
  }

  moveCursor(delta) {
    if (!this.moves.length) return;
    this.cursor = (this.cursor + delta + this.moves.length) % this.moves.length;
  }
  cursorMove() { return this.moves[this.cursor]; }

  /** Flash a newly written box. */
  flash(pi, col, catId) {
    const td = this.root.querySelector(`td[data-p="${pi}"][data-col="${col}"][data-cat="${catId}"]`);
    if (!td) return null;
    td.classList.remove('sc-new');
    void td.offsetWidth;
    td.classList.add('sc-new');
    td.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    return td.getBoundingClientRect();
  }
}
