// YaY rules engine: rulesets, categories, scoring, scorecards.
//
// Pure functions and plain data only (no DOM), so the same code runs in the
// browser and in Node's test runner. A scorecard is a plain object that can
// be serialised with JSON:
//   { cols: [ { <catId>: points|null, ... }, ... ], bonusYatzy: 0, saved: 0 }

/** Count faces: returns an array c where c[v] = number of dice showing v (1..6). */
export function counts(dice) {
  const c = [0, 0, 0, 0, 0, 0, 0];
  for (const d of dice) c[d]++;
  return c;
}

export const sum = (dice) => dice.reduce((a, b) => a + b, 0);

// --- small helpers on counts ---------------------------------------------

function nKind(c, n) { // highest value with at least n dice -> value*n
  for (let v = 6; v >= 1; v--) if (c[v] >= n) return v * n;
  return 0;
}
function hasKind(c, n) { for (let v = 1; v <= 6; v++) if (c[v] >= n) return true; return false; }
function pairs(c) { // distinct values with >= 2, highest first
  const out = [];
  for (let v = 6; v >= 1; v--) if (c[v] >= 2) out.push(v);
  return out;
}
function runOf(c, from, to) { for (let v = from; v <= to; v++) if (!c[v]) return false; return true; }
function longestRun(c) {
  let best = 0, cur = 0;
  for (let v = 1; v <= 6; v++) { cur = c[v] ? cur + 1 : 0; best = Math.max(best, cur); }
  return best;
}
// best a*na + b*nb with a != b, c[a] >= na, c[b] >= nb
function combo(c, na, nb) {
  let best = 0;
  for (let a = 1; a <= 6; a++) {
    if (c[a] < na) continue;
    for (let b = 1; b <= 6; b++) {
      if (b === a || c[b] < nb) continue;
      best = Math.max(best, a * na + b * nb);
    }
  }
  return best;
}

// --- category library ----------------------------------------------------
// score(c, dice, ctx) -> points; ctx = { roll, card, col, rs, joker }

const UPPER_NAMES = {
  1: { en: 'Ones', sv: 'Ettor' }, 2: { en: 'Twos', sv: 'Tvåor' }, 3: { en: 'Threes', sv: 'Treor' },
  4: { en: 'Fours', sv: 'Fyror' }, 5: { en: 'Fives', sv: 'Femmor' }, 6: { en: 'Sixes', sv: 'Sexor' },
};
function upper(v) {
  return {
    id: 'u' + v, section: 'upper', face: v, name: UPPER_NAMES[v],
    desc: { en: `Sum of all ${UPPER_NAMES[v].en.toLowerCase()}.`, sv: `Summan av alla ${UPPER_NAMES[v].sv.toLowerCase()}.` },
    score: (c) => c[v] * v,
  };
}
const UPPER = [1, 2, 3, 4, 5, 6].map(upper);

const L = (id, en, sv, den, dsv, score, extra = {}) => ({ id, section: 'lower', name: { en, sv }, desc: { en: den, sv: dsv }, score, ...extra });

// Nordic Yatzy (Scandinavian scoring: combinations score the dice they use)
const NORDIC = {
  pair: L('pair', 'One pair', 'Ett par', 'Two dice showing the same number: their sum (best pair counts).', 'Två tärningar med samma värde: deras summa (bästa paret räknas).',
    (c) => nKind(c, 2)),
  twoPairs: L('twoPairs', 'Two pairs', 'Två par', 'Two different pairs: the sum of the four dice.', 'Två olika par: summan av de fyra tärningarna.',
    (c) => { const p = pairs(c); return p.length >= 2 ? 2 * p[0] + 2 * p[1] : 0; }),
  threePairs: L('threePairs', 'Three pairs', 'Tre par', 'Three different pairs: the sum of the six dice.', 'Tre olika par: summan av de sex tärningarna.',
    (c) => { const p = pairs(c); return p.length >= 3 ? 2 * (p[0] + p[1] + p[2]) : 0; }),
  threeKind: L('threeKind', 'Three of a kind', 'Tretal', 'Three dice with the same number: their sum.', 'Tre lika: summan av de tre tärningarna.',
    (c) => nKind(c, 3)),
  fourKind: L('fourKind', 'Four of a kind', 'Fyrtal', 'Four dice with the same number: their sum.', 'Fyra lika: summan av de fyra tärningarna.',
    (c) => nKind(c, 4)),
  fiveKind: L('fiveKind', 'Five of a kind', 'Femtal', 'Five dice with the same number: their sum.', 'Fem lika: summan av de fem tärningarna.',
    (c) => nKind(c, 5)),
  smallStraight: L('smallStraight', 'Small straight', 'Liten stege', '1-2-3-4-5: 15 points.', '1-2-3-4-5: 15 poäng.',
    (c) => (runOf(c, 1, 5) ? 15 : 0)),
  largeStraight: L('largeStraight', 'Large straight', 'Stor stege', '2-3-4-5-6: 20 points.', '2-3-4-5-6: 20 poäng.',
    (c) => (runOf(c, 2, 6) ? 20 : 0)),
  fullStraight: L('fullStraight', 'Full straight', 'Full stege', '1-2-3-4-5-6: 21 points.', '1-2-3-4-5-6: 21 poäng.',
    (c) => (runOf(c, 1, 6) ? 21 : 0)),
  fullHouse: L('fullHouse', 'Full house', 'Kåk', 'Three of one number and two of another: the sum of those five dice.', 'Tre av ett värde och två av ett annat: summan av de fem tärningarna.',
    (c) => combo(c, 3, 2)),
  castle: L('castle', 'Castle', 'Hus', 'Two different three of a kinds: the sum of the six dice.', 'Två olika tretal: summan av de sex tärningarna.',
    (c) => combo(c, 3, 3)),
  tower: L('tower', 'Tower', 'Torn', 'Four of one number and two of another: the sum of the six dice.', 'Fyra av ett värde och två av ett annat: summan av de sex tärningarna.',
    (c) => combo(c, 4, 2)),
  chance: L('chance', 'Chance', 'Chans', 'Any combination: the sum of all dice.', 'Valfri kombination: summan av alla tärningar.',
    (c, dice) => sum(dice)),
  yatzy: L('yatzy', 'Yatzy', 'Yatzy', 'All five dice the same: 50 points.', 'Alla fem tärningar lika: 50 poäng.',
    (c) => (hasKind(c, 5) ? 50 : 0), { yatzy: true }),
  maxiYatzy: L('maxiYatzy', 'Maxi Yatzy', 'Maxi-Yatzy', 'All six dice the same: 100 points.', 'Alla sex tärningar lika: 100 poäng.',
    (c) => (hasKind(c, 6) ? 100 : 0), { yatzy: true }),
};

// American Yahtzee
function yJoker(ctx) { return !!(ctx && ctx.joker); }
const US = {
  threeKind: L('threeKind', '3 of a kind', 'Tretal', 'At least three dice the same: the sum of all dice.', 'Minst tre lika: summan av alla tärningar.',
    (c, dice) => (hasKind(c, 3) ? sum(dice) : 0)),
  fourKind: L('fourKind', '4 of a kind', 'Fyrtal', 'At least four dice the same: the sum of all dice.', 'Minst fyra lika: summan av alla tärningar.',
    (c, dice) => (hasKind(c, 4) ? sum(dice) : 0)),
  fullHouse: L('fullHouse', 'Full house', 'Kåk', 'Three of one number and two of another: 25 points.', 'Tre av ett värde och två av ett annat: 25 poäng.',
    (c, d, ctx) => (yJoker(ctx) || (c.includes(3) && c.includes(2)) ? 25 : 0)),
  smallStraight: L('smallStraight', 'Sm. straight', 'Liten stege', 'Four in a row: 30 points.', 'Fyra i följd: 30 poäng.',
    (c, d, ctx) => (yJoker(ctx) || longestRun(c) >= 4 ? 30 : 0)),
  largeStraight: L('largeStraight', 'Lg. straight', 'Stor stege', 'Five in a row: 40 points.', 'Fem i följd: 40 poäng.',
    (c, d, ctx) => (yJoker(ctx) || longestRun(c) >= 5 ? 40 : 0)),
  yahtzee: L('yahtzee', 'Yahtzee', 'Yahtzee', 'All five dice the same: 50 points. Each further Yahtzee gives a 100 point bonus.', 'Alla fem tärningar lika: 50 poäng. Varje ytterligare Yahtzee ger 100 bonuspoäng.',
    (c) => (hasKind(c, 5) ? 50 : 0), { yatzy: true }),
  chance: NORDIC.chance,
};

// Generala (Latin American). "Servida" = made with the first roll of the turn.
function isEscalera(c) { return runOf(c, 1, 5) || runOf(c, 2, 6) || (runOf(c, 3, 6) && c[1] > 0); }
const servida = (ctx) => ctx && ctx.roll === 1;
const GEN = {
  escalera: L('escalera', 'Straight', 'Stege', 'Five in a row (1-5, 2-6 or 3-4-5-6-1): 20 points, 25 if made with the first roll.', 'Fem i följd (1-5, 2-6 eller 3-4-5-6-1): 20 poäng, 25 om den slogs med första slaget.',
    (c, d, ctx) => (isEscalera(c) ? (servida(ctx) ? 25 : 20) : 0)),
  full: L('full', 'Full house', 'Kåk', 'Three of one number and two of another: 30 points, 35 with the first roll.', 'Tre av ett värde och två av ett annat: 30 poäng, 35 med första slaget.',
    (c, d, ctx) => (c.includes(3) && c.includes(2) ? (servida(ctx) ? 35 : 30) : 0)),
  poker: L('poker', 'Poker', 'Poker', 'Four of a kind: 40 points, 45 with the first roll.', 'Fyra lika: 40 poäng, 45 med första slaget.',
    (c, d, ctx) => (hasKind(c, 4) ? (servida(ctx) ? 45 : 40) : 0)),
  generala: L('generala', 'Generala', 'Generala', 'Five of a kind: 50 points, 60 with the first roll.', 'Fem lika: 50 poäng, 60 med första slaget.',
    (c, d, ctx) => (hasKind(c, 5) ? (servida(ctx) ? 60 : 50) : 0), { yatzy: true }),
  doble: L('doble', 'Double Generala', 'Dubbel generala', 'A second five of a kind, only after scoring Generala: 100 points.', 'En andra femtal, bara efter att Generala har fått poäng: 100 poäng.',
    (c, d, ctx) => {
      if (!hasKind(c, 5)) return 0;
      const col = ctx && ctx.card ? ctx.card.cols[ctx.col || 0] : null;
      return col && col.generala > 0 ? 100 : 0;
    }),
};

// --- rulesets --------------------------------------------------------------

const NORDIC_LIST = [...UPPER, NORDIC.pair, NORDIC.twoPairs, NORDIC.threeKind, NORDIC.fourKind,
  NORDIC.smallStraight, NORDIC.largeStraight, NORDIC.fullHouse, NORDIC.chance, NORDIC.yatzy];

export const RULESETS = {
  yatzy: {
    id: 'yatzy', dice: 5, rolls: 3, columns: [1],
    name: { en: 'Yatzy (Nordic)', sv: 'Yatzy (nordisk)' },
    short: { en: 'Yatzy', sv: 'Yatzy' },
    blurb: { en: 'The classic Scandinavian game: 15 boxes, combinations score the dice you use, 50 point bonus at 63 in the upper section.',
      sv: 'Det klassiska skandinaviska spelet: 15 rutor, kombinationer ger summan av tärningarna, 50 poängs bonus vid 63 i övre delen.' },
    categories: NORDIC_LIST,
    bonus: { threshold: 63, value: 50 },
  },
  yahtzee: {
    id: 'yahtzee', dice: 5, rolls: 3, columns: [1],
    name: { en: 'Yahtzee (American)', sv: 'Yahtzee (amerikansk)' },
    short: { en: 'Yahtzee', sv: 'Yahtzee' },
    blurb: { en: '13 boxes with fixed scores for full house and straights, 35 point bonus at 63, 100 point bonus for every extra Yahtzee and the Joker rules.',
      sv: '13 rutor med fasta poäng för kåk och stegar, 35 poängs bonus vid 63, 100 bonuspoäng för varje extra Yahtzee och jokerregler.' },
    categories: [...UPPER, US.threeKind, US.fourKind, US.fullHouse, US.smallStraight, US.largeStraight, US.yahtzee, US.chance],
    bonus: { threshold: 63, value: 35 },
    yatzyBonus: 100, joker: true,
  },
  maxi: {
    id: 'maxi', dice: 6, rolls: 3, columns: [1], savedRolls: true,
    name: { en: 'Maxi Yatzy', sv: 'Maxi-Yatzy' },
    short: { en: 'Maxi', sv: 'Maxi' },
    blurb: { en: 'Six dice and 20 boxes with three pairs, castle, tower and the full straight. Unused rolls are saved for later turns. 100 point bonus at 84.',
      sv: 'Sex tärningar och 20 rutor med tre par, hus, torn och full stege. Oanvända slag sparas till senare. 100 poängs bonus vid 84.' },
    categories: [...UPPER, NORDIC.pair, NORDIC.twoPairs, NORDIC.threePairs, NORDIC.threeKind, NORDIC.fourKind, NORDIC.fiveKind,
      NORDIC.smallStraight, NORDIC.largeStraight, NORDIC.fullStraight, NORDIC.fullHouse, NORDIC.castle, NORDIC.tower,
      NORDIC.chance, NORDIC.maxiYatzy],
    bonus: { threshold: 84, value: 100 },
  },
  forced: {
    id: 'forced', dice: 5, rolls: 3, columns: [1], forced: true,
    name: { en: 'Forced Yatzy', sv: 'Tvångsyatzy' },
    short: { en: 'Forced', sv: 'Tvång' },
    blurb: { en: 'Nordic Yatzy, but every turn must be scored in the next box from the top. Pure nerve and luck.',
      sv: 'Nordisk Yatzy, men varje omgång måste föras in i nästa ruta uppifrån. Ren nerv och tur.' },
    categories: NORDIC_LIST,
    bonus: { threshold: 63, value: 50 },
  },
  triple: {
    id: 'triple', dice: 5, rolls: 3, columns: [1, 2, 3],
    name: { en: 'Triple Yatzy', sv: 'Trippelyatzy' },
    short: { en: 'Triple', sv: 'Trippel' },
    blurb: { en: 'Three Nordic Yatzy columns worth ×1, ×2 and ×3. Choose both the box and the column: 45 turns of strategy.',
      sv: 'Tre kolumner nordisk Yatzy värda ×1, ×2 och ×3. Välj både ruta och kolumn: 45 omgångar strategi.' },
    categories: NORDIC_LIST,
    bonus: { threshold: 63, value: 50 },
  },
  generala: {
    id: 'generala', dice: 5, rolls: 3, columns: [1],
    name: { en: 'Generala', sv: 'Generala' },
    short: { en: 'Generala', sv: 'Generala' },
    blurb: { en: 'The Latin American cousin: straight, full house, poker and generala score fixed points, with a bonus when made on the first roll ("servida").',
      sv: 'Den latinamerikanska kusinen: stege, kåk, poker och generala ger fasta poäng, med bonus om de slås på första slaget ("servida").' },
    categories: [...UPPER, GEN.escalera, GEN.full, GEN.poker, GEN.generala, GEN.doble],
  },
};

export const RULESET_IDS = Object.keys(RULESETS);

export function getRuleset(id) { return RULESETS[id] || RULESETS.yatzy; }

// --- scorecards ------------------------------------------------------------

export function newCard(rs) {
  return {
    cols: rs.columns.map(() => Object.fromEntries(rs.categories.map((c) => [c.id, null]))),
    bonusYatzy: 0,
    saved: 0,
  };
}

export function totalTurns(rs) { return rs.categories.length * rs.columns.length; }

export function turnsTaken(rs, card) {
  let n = 0;
  for (const col of card.cols) for (const k in col) if (col[k] !== null) n++;
  return n;
}

export function isComplete(rs, card) { return turnsTaken(rs, card) >= totalTurns(rs); }

function yatzyCat(rs) { return rs.categories.find((c) => c.yatzy); }

/** Joker state for American rules: returns null or {forcedUpper} */
function jokerInfo(rs, dice, card, col) {
  if (!rs.joker) return null;
  const c = counts(dice);
  if (!hasKind(c, rs.dice)) return null;
  const yc = yatzyCat(rs);
  if (card.cols[col][yc.id] === null) return null; // first Yahtzee: normal scoring
  return { face: dice[0], forcedUpper: card.cols[col]['u' + dice[0]] === null };
}

/**
 * Which (col, cat) boxes may be chosen now. Returns [{col, cat}] where cat is
 * the category object.
 */
export function openBoxes(rs, card) {
  const out = [];
  card.cols.forEach((colCard, col) => {
    if (rs.forced) {
      const next = rs.categories.find((c) => colCard[c.id] === null);
      if (next) out.push({ col, cat: next });
      return;
    }
    for (const cat of rs.categories) if (colCard[cat.id] === null) out.push({ col, cat });
  });
  return out;
}

/** Boxes allowed for these dice (applies the Joker rules), with their points. */
export function legalMoves(rs, card, dice, roll) {
  const moves = [];
  for (const { col, cat } of openBoxes(rs, card)) {
    const j = jokerInfo(rs, dice, card, col);
    if (j && j.forcedUpper && cat.id !== 'u' + j.face) continue; // must use the matching upper box
    moves.push({ col, cat, points: scoreBox(rs, card, col, cat, dice, roll) });
  }
  return moves;
}

/** Points a box would give right now (without the Yahtzee bonus). */
export function scoreBox(rs, card, col, cat, dice, roll) {
  const c = counts(dice);
  const j = jokerInfo(rs, dice, card, col);
  return cat.score(c, dice, { roll, card, col, rs, joker: !!(j && !j.forcedUpper && cat.section === 'lower') });
}

/** Extra Yahtzee bonus this box choice would award (American rules). */
export function yatzyBonusFor(rs, card, col, dice) {
  if (!rs.yatzyBonus) return 0;
  const c = counts(dice);
  if (!hasKind(c, rs.dice)) return 0;
  const yc = yatzyCat(rs);
  return card.cols[col][yc.id] > 0 ? rs.yatzyBonus : 0;
}

/** Record a score; returns {points, bonus}. Mutates the card. */
export function applyScore(rs, card, col, catId, dice, roll) {
  const cat = rs.categories.find((c) => c.id === catId);
  if (!cat) throw new Error('unknown category ' + catId);
  if (card.cols[col][catId] !== null) throw new Error('box already used');
  const legal = legalMoves(rs, card, dice, roll).some((m) => m.col === col && m.cat.id === catId);
  if (!legal) throw new Error('box not allowed now');
  const bonus = yatzyBonusFor(rs, card, col, dice);
  const points = scoreBox(rs, card, col, cat, dice, roll);
  card.cols[col][catId] = points;
  if (bonus) card.bonusYatzy += bonus;
  return { points, bonus };
}

export function colTotals(rs, card, col) {
  const cc = card.cols[col];
  let up = 0, low = 0, upFilled = 0;
  for (const cat of rs.categories) {
    const v = cc[cat.id];
    if (cat.section === 'upper') { if (v !== null) { up += v; upFilled++; } } else if (v !== null) low += v;
  }
  const b = rs.bonus;
  const bonus = b && up >= b.threshold ? b.value : 0;
  // can the bonus still be reached? (max of remaining upper boxes)
  let maxUp = up;
  for (const cat of rs.categories) if (cat.section === 'upper' && cc[cat.id] === null) maxUp += cat.face * rs.dice;
  return { upper: up, bonus, lower: low, total: up + bonus + low, bonusPossible: !!b && maxUp >= b.threshold, upperDone: upFilled === 6 };
}

export function totals(rs, card) {
  let total = 0;
  const cols = rs.columns.map((mult, i) => {
    const t = colTotals(rs, card, i);
    total += t.total * mult;
    return t;
  });
  total += card.bonusYatzy || 0;
  return { cols, total };
}

/** Theoretical maximum score of a ruleset (used for score validation). */
export function maxScore(rs) {
  const best = Object.fromEntries(rs.categories.map((c) => [c.id, 0]));
  // enumerate every dice multiset once
  const n = rs.dice;
  const rec = (face, left, dice) => {
    if (face > 6) {
      if (left) return;
      const c = counts(dice);
      for (const cat of rs.categories) {
        const fakeCard = { cols: [Object.fromEntries(rs.categories.map((k) => [k.id, k.yatzy ? 50 : null]))] };
        const p = cat.score(c, dice, { roll: 1, card: fakeCard, col: 0, rs, joker: false });
        if (p > best[cat.id]) best[cat.id] = p;
      }
      return;
    }
    for (let k = 0; k <= left; k++) rec(face + 1, left - k, dice.concat(Array(k).fill(face)));
  };
  rec(1, n, []);
  let col = 0;
  for (const id in best) col += best[id];
  if (rs.bonus) col += rs.bonus.value;
  let total = rs.columns.reduce((a, m) => a + col * m, 0);
  if (rs.yatzyBonus) total += rs.yatzyBonus * (totalTurns(rs) - 1);
  return total;
}

/** Name helper. */
export function catName(cat, lang) { return (cat.name && (cat.name[lang] || cat.name.en)) || cat.id; }
