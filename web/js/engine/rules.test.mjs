// Rules engine and AI tests: node --test web/js/engine/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from './rules.js';
import * as A from './ai.js';
import { Game, mulberry32 } from './game.js';
import { buildLevels, applyLevelResult, newProfile, starsFor } from './campaign.js';

const box = (rsId, cat, dice, roll = 2, card) => {
  const rs = R.getRuleset(rsId);
  card = card || R.newCard(rs);
  const c = rs.categories.find((k) => k.id === cat);
  return R.scoreBox(rs, card, 0, c, dice, roll);
};

test('nordic yatzy scoring', () => {
  assert.equal(box('yatzy', 'u3', [3, 3, 1, 3, 6]), 9);
  assert.equal(box('yatzy', 'pair', [5, 5, 6, 6, 1]), 12);
  assert.equal(box('yatzy', 'twoPairs', [5, 5, 6, 6, 1]), 22);
  assert.equal(box('yatzy', 'twoPairs', [5, 5, 5, 5, 1]), 0, 'four of a kind is not two pairs');
  assert.equal(box('yatzy', 'threeKind', [4, 4, 4, 2, 2]), 12);
  assert.equal(box('yatzy', 'fourKind', [4, 4, 4, 4, 2]), 16);
  assert.equal(box('yatzy', 'smallStraight', [5, 4, 3, 2, 1]), 15);
  assert.equal(box('yatzy', 'smallStraight', [6, 4, 3, 2, 1]), 0);
  assert.equal(box('yatzy', 'largeStraight', [6, 4, 3, 2, 5]), 20);
  assert.equal(box('yatzy', 'fullHouse', [2, 2, 6, 6, 6]), 22);
  assert.equal(box('yatzy', 'fullHouse', [6, 6, 6, 6, 6]), 0, 'yatzy is not a full house in Nordic rules');
  assert.equal(box('yatzy', 'chance', [1, 2, 3, 4, 6]), 16);
  assert.equal(box('yatzy', 'yatzy', [2, 2, 2, 2, 2]), 50);
});

test('yahtzee scoring, bonus and joker rules', () => {
  const rs = R.getRuleset('yahtzee');
  assert.equal(box('yahtzee', 'fullHouse', [3, 3, 2, 2, 2]), 25);
  assert.equal(box('yahtzee', 'smallStraight', [1, 2, 3, 4, 6]), 30);
  assert.equal(box('yahtzee', 'largeStraight', [2, 3, 4, 5, 6]), 40);
  assert.equal(box('yahtzee', 'threeKind', [3, 3, 3, 1, 6]), 16);
  const card = R.newCard(rs);
  R.applyScore(rs, card, 0, 'yahtzee', [4, 4, 4, 4, 4], 1);
  // second Yahtzee: must go into Fours while it is open
  let moves = R.legalMoves(rs, card, [4, 4, 4, 4, 4], 1);
  assert.deepEqual(moves.map((m) => m.cat.id), ['u4']);
  const r = R.applyScore(rs, card, 0, 'u4', [4, 4, 4, 4, 4], 1);
  assert.equal(r.points, 20);
  assert.equal(r.bonus, 100);
  // third: Fours used -> joker, full house scores 25
  moves = R.legalMoves(rs, card, [4, 4, 4, 4, 4], 1);
  assert.equal(moves.find((m) => m.cat.id === 'fullHouse').points, 25);
  assert.equal(moves.find((m) => m.cat.id === 'largeStraight').points, 40);
  for (let v = 1; v <= 6; v++) if (v !== 4) R.applyScore(rs, card, 0, 'u' + v, [v, v, v, 1, 2], 1);
  const t = R.totals(rs, card);
  assert.equal(t.cols[0].upper, 4 + 8 + 9 + 20 + 15 + 18);
  assert.equal(t.cols[0].bonus, 35);
});

test('maxi yatzy combinations', () => {
  assert.equal(box('maxi', 'threePairs', [1, 1, 3, 3, 6, 6]), 20);
  assert.equal(box('maxi', 'castle', [2, 2, 2, 5, 5, 5]), 21);
  assert.equal(box('maxi', 'tower', [6, 6, 6, 6, 1, 1]), 26);
  assert.equal(box('maxi', 'fullStraight', [6, 5, 4, 3, 2, 1]), 21);
  assert.equal(box('maxi', 'fullHouse', [6, 6, 6, 5, 5, 5]), 28, 'best full house out of six dice');
  assert.equal(box('maxi', 'maxiYatzy', [3, 3, 3, 3, 3, 3]), 100);
  assert.equal(box('maxi', 'chance', [6, 6, 6, 6, 6, 5]), 35);
});

test('generala servida and doble', () => {
  assert.equal(box('generala', 'escalera', [3, 4, 5, 6, 1], 2), 20);
  assert.equal(box('generala', 'escalera', [3, 4, 5, 6, 1], 1), 25);
  assert.equal(box('generala', 'poker', [2, 2, 2, 2, 5], 1), 45);
  assert.equal(box('generala', 'doble', [2, 2, 2, 2, 2], 2), 0, 'doble needs a scored generala');
  const rs = R.getRuleset('generala');
  const card = R.newCard(rs);
  R.applyScore(rs, card, 0, 'generala', [1, 1, 1, 1, 1], 3);
  assert.equal(box('generala', 'doble', [2, 2, 2, 2, 2], 2, card), 100);
});

test('forced yatzy only allows the next box', () => {
  const rs = R.getRuleset('forced');
  const card = R.newCard(rs);
  assert.deepEqual(R.legalMoves(rs, card, [6, 6, 6, 6, 6], 1).map((m) => m.cat.id), ['u1']);
  R.applyScore(rs, card, 0, 'u1', [6, 6, 6, 6, 6], 1);
  assert.throws(() => R.applyScore(rs, card, 0, 'yatzy', [6, 6, 6, 6, 6], 1));
});

test('theoretical maxima', () => {
  const max = Object.fromEntries(R.RULESET_IDS.map((id) => [id, R.maxScore(R.RULESETS[id])]));
  assert.deepEqual(max, { yatzy: 374, yahtzee: 1575, maxi: 649, forced: 374, triple: 2244, generala: 370 });
});

test('AI plays complete games and stronger AI scores more', async () => {
  const play = (diff, seed) => {
    const rs = R.getRuleset('yatzy');
    const rng = mulberry32(seed);
    const sk = A.skillFor(diff);
    const card = R.newCard(rs);
    while (!R.isComplete(rs, card)) {
      let dice = Array.from({ length: 5 }, () => 1 + Math.floor(rng() * 6));
      let roll = 1;
      while (roll < 3) {
        const { hold, stop } = A.chooseHold(rs, card, dice, 3 - roll, sk, rng);
        if (stop) break;
        dice = dice.map((d, i) => (hold[i] ? d : 1 + Math.floor(rng() * 6)));
        roll++;
      }
      const m = A.chooseBox(rs, card, dice, roll, sk, rng);
      R.applyScore(rs, card, m.col, m.cat.id, dice, roll);
    }
    return R.totals(rs, card).total;
  };
  let weak = 0, strong = 0;
  for (let s = 1; s <= 12; s++) { weak += play('super-easy', s); strong += play('super-hard', s + 100); }
  assert.ok(strong > weak + 12 * 30, `strong ${strong / 12} vs weak ${weak / 12}`);
});

test('game controller runs an all-AI game to the end', async () => {
  for (const id of R.RULESET_IDS) {
    const rs = R.getRuleset(id);
    const g = new Game({
      rs, rng: mulberry32(7), speed: 1e9,
      hooks: { wait: async () => {} },
      players: [0, 1].map((i) => ({ name: 'P' + i, kind: 'ai', skill: A.skillFor('easy') })),
    });
    const over = new Promise((res) => g.on('over', res));
    g.start();
    const { standings } = await over;
    assert.equal(standings.length, 2);
    for (const p of g.players) assert.ok(R.isComplete(rs, p.card));
  }
});

test('campaign has 40 levels, bosses, and progression grows', () => {
  const roster = [];
  for (let i = 0; i < 32; i++) roster.push({ id: 'c' + i, home: ['livingroom', 'cafe', 'garden', 'bar', 'lounge', 'club', 'terrace', 'casino'][i % 8] });
  for (let i = 0; i < 4; i++) roster.push({ id: 'b' + i, boss: true });
  const levels = buildLevels(roster);
  assert.equal(levels.length, 40);
  assert.deepEqual(levels.filter((l) => l.boss).map((l) => l.n), [10, 20, 30, 40]);
  assert.equal(levels[9].opponents[0], 'b0');
  for (const l of levels) assert.ok(l.opponents.length >= 1 && l.opponents.length <= 3);
  const p = newProfile();
  const st = p.stamina, sg = p.strength;
  const r = applyLevelResult(p, 'normal', levels[0], { won: true, score: 220, stars: starsFor(levels[0], 220, 180), yatzies: 1 });
  assert.ok(r.xp > 0 && p.stamina > st && p.strength > sg);
  assert.equal(p.progress.normal.unlocked, 2);
});
