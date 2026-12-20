// YaY campaign: 40 levels in eight venues, a boss every tenth level, and the
// player's progression (XP, stamina, strength).
//
// Stamina and strength are spendable powers during a game:
//   * stamina buys an extra roll ("second wind") – one roll costs STAMINA_COST
//   * strength nudges one die one pip up or down – costs STRENGTH_COST
// The pools refill at the start of every game; winning levels raises them.

export const SCENE_ORDER = ['livingroom', 'cafe', 'garden', 'bar', 'lounge', 'club', 'terrace', 'casino'];

// ruleset theme of each venue: [regular levels..., boss level ruleset]
const VENUE_RULES = {
  livingroom: ['yatzy', 'yatzy', 'yatzy', 'yatzy', 'yatzy'],
  cafe: ['yatzy', 'yahtzee', 'yahtzee', 'yatzy', 'yahtzee'],
  garden: ['forced', 'yatzy', 'forced', 'yahtzee', 'yatzy'],
  bar: ['generala', 'yatzy', 'generala', 'yahtzee', 'generala'],
  lounge: ['yahtzee', 'maxi', 'yatzy', 'maxi', 'yahtzee'],
  club: ['maxi', 'yatzy', 'maxi', 'generala', 'maxi'],
  terrace: ['yahtzee', 'triple', 'forced', 'yatzy', 'triple'],
  casino: ['generala', 'maxi', 'yahtzee', 'triple', 'yatzy'],
};

export const STAMINA_COST = 10;
export const STRENGTH_COST = 10;

/** Opponents are chosen from the roster: regulars by home venue, then fill. */
export function buildLevels(roster) {
  const regulars = roster.filter((r) => !r.boss);
  const bosses = roster.filter((r) => r.boss);
  const byHome = {};
  for (const r of regulars) (byHome[r.home] = byHome[r.home] || []).push(r.id);
  const used = new Map();
  let cursor = 0;
  const pick = (scene, n, avoid) => {
    const out = [];
    const pool = (byHome[scene] || []).slice();
    // prefer locals that were used least
    pool.sort((a, b) => (used.get(a) || 0) - (used.get(b) || 0));
    for (const id of pool) { if (out.length >= n) break; if (!avoid.includes(id) && !out.includes(id)) out.push(id); }
    while (out.length < n && regulars.length) {
      const id = regulars[cursor++ % regulars.length].id;
      if (!out.includes(id) && !avoid.includes(id) && (used.get(id) || 0) < 3) out.push(id);
      if (cursor > regulars.length * 8) break;
    }
    for (const id of out) used.set(id, (used.get(id) || 0) + 1);
    return out;
  };
  const levels = [];
  let prev = [];
  for (let i = 0; i < 40; i++) {
    const n = i + 1;
    const block = Math.floor(i / 5);
    const scene = SCENE_ORDER[block];
    const variant = i % 5;
    const boss = n % 10 === 0;
    const ruleset = VENUE_RULES[scene][variant];
    let opponents;
    if (boss) {
      const b = bosses[n / 10 - 1] || bosses[bosses.length - 1];
      opponents = [b ? b.id : null, ...(n >= 30 ? pick(scene, 1, prev) : [])].filter(Boolean);
    } else {
      const count = n <= 3 ? 1 : n <= 14 ? 2 : n % 3 === 0 ? 3 : 2;
      opponents = pick(scene, count, prev);
    }
    prev = opponents;
    levels.push({
      n, scene, variant, boss, ruleset, opponents,
      night: variant >= 3 || boss,
      // the very last venue goes all-out
      finale: n === 40,
    });
  }
  return levels;
}

// --- the player's progression ------------------------------------------------------

export const RANKS = [
  { xp: 0, en: 'Rookie roller', sv: 'Nybörjare' },
  { xp: 400, en: 'Kitchen-table champ', sv: 'Köksbordsmästare' },
  { xp: 1200, en: 'Café regular', sv: 'Stamgäst' },
  { xp: 2500, en: 'Garden-party hustler', sv: 'Trädgårdsfestens hajen' },
  { xp: 4500, en: 'Bar-room shark', sv: 'Barhaj' },
  { xp: 7000, en: 'Lounge virtuoso', sv: 'Loungevirtuos' },
  { xp: 10000, en: 'Club legend', sv: 'Klubblegend' },
  { xp: 14000, en: 'High roller', sv: 'Storspelare' },
  { xp: 19000, en: 'Yatzimaster', sv: 'Yatzimästare' },
];

export function rankFor(xp) {
  let r = RANKS[0], idx = 0;
  RANKS.forEach((k, i) => { if (xp >= k.xp) { r = k; idx = i; } });
  const next = RANKS[idx + 1];
  return { ...r, index: idx, next: next ? next.xp : null, progress: next ? (xp - r.xp) / (next.xp - r.xp) : 1 };
}

export function newProfile() {
  return {
    v: 1, xp: 0, stamina: 20, strength: 10, levelsWon: 0,
    // per difficulty: highest unlocked level and stars per level
    progress: {},
    stats: { games: 0, wins: 0, yatzies: 0, best: 0, rolls: 0 },
  };
}

export function progressFor(profile, difficulty) {
  if (!profile.progress[difficulty]) profile.progress[difficulty] = { unlocked: 1, stars: {} };
  return profile.progress[difficulty];
}

const DIFF_XP = { 'super-easy': 0.5, easy: 0.75, normal: 1, hard: 1.3, 'super-hard': 1.6, insane: 2 };

/** Stars: 1 for a win, 2 if winning by 25+, 3 if also scoring the level's "great" target. */
export const GREAT_SCORE = { yatzy: 250, forced: 200, yahtzee: 280, maxi: 380, triple: 1450, generala: 230 };

export function starsFor(level, myScore, bestOther) {
  if (myScore <= bestOther) return 0;
  let s = 1;
  if (myScore - bestOther >= 25) s++;
  if (myScore >= (GREAT_SCORE[level.ruleset] || 250)) s++;
  return s;
}

/**
 * Apply the result of a campaign level. Returns the reward summary
 * {won, xp, stamina, strength, rankUp, unlocked}.
 */
export function applyLevelResult(profile, difficulty, level, { won, score, stars, yatzies }) {
  const p = progressFor(profile, difficulty);
  const mult = DIFF_XP[difficulty] || 1;
  const before = rankFor(profile.xp).index;
  let xp = Math.round((score * 0.6 + (won ? 100 + level.n * 12 : 15) + (level.boss && won ? 250 : 0) + yatzies * 40) * mult);
  const reward = { won, xp, stamina: 0, strength: 0, rankUp: false, unlocked: null, stars };
  profile.xp += xp;
  profile.stats.games++;
  profile.stats.yatzies += yatzies;
  profile.stats.best = Math.max(profile.stats.best, score);
  if (won) {
    profile.stats.wins++;
    const firstWin = !p.stars[level.n];
    // every won level makes you stronger; first wins and bosses more so
    reward.stamina = firstWin ? 4 + (level.boss ? 6 : 0) : 1;
    reward.strength = firstWin ? 3 + (level.boss ? 5 : 0) : 1;
    profile.stamina = Math.min(300, profile.stamina + reward.stamina);
    profile.strength = Math.min(300, profile.strength + reward.strength);
    if (firstWin) profile.levelsWon++;
    p.stars[level.n] = Math.max(p.stars[level.n] || 0, stars);
    if (p.unlocked < Math.min(40, level.n + 1)) { p.unlocked = Math.min(40, level.n + 1); reward.unlocked = p.unlocked; }
  }
  reward.rankUp = rankFor(profile.xp).index > before;
  return reward;
}
