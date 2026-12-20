// Server API: client configuration and the top-10 lists. Everything works
// offline too (the game can be opened from any static host): scores then
// live in localStorage only.

const LOCAL_KEY = 'yay.localScores.v1';

export async function getConfig() {
  try {
    const r = await fetch('api/config', { cache: 'no-store' });
    if (r.ok) return await r.json();
  } catch (e) { /* static hosting */ }
  return {};
}

function localScores() {
  try { return JSON.parse(localStorage.getItem(LOCAL_KEY)) || []; } catch { return []; }
}

function filterSort(list, { difficulty = 'all', ruleset = 'all', mode = 'all', limit = 10 }) {
  return list
    .filter((e) => (difficulty === 'all' || e.difficulty === difficulty) && (ruleset === 'all' || e.ruleset === ruleset) && (mode === 'all' || e.mode === mode))
    .sort((a, b) => b.score - a.score || String(a.date).localeCompare(String(b.date)))
    .slice(0, limit);
}

export async function getScores(q = {}) {
  const p = new URLSearchParams({ difficulty: q.difficulty || 'all', ruleset: q.ruleset || 'all', mode: q.mode || 'all', limit: String(q.limit || 10) });
  try {
    const r = await fetch('api/scores?' + p, { cache: 'no-store' });
    if (r.ok) { const j = await r.json(); return { entries: j.entries || [], online: true }; }
  } catch (e) { /* offline */ }
  return { entries: filterSort(localScores(), q), online: false };
}

/** Submit a finished game. Returns {accepted, rank, online}. */
export async function submitScore(entry) {
  const e = { ...entry, date: new Date().toISOString() };
  const local = localScores();
  local.push(e);
  local.sort((a, b) => b.score - a.score);
  try { localStorage.setItem(LOCAL_KEY, JSON.stringify(local.slice(0, 300))); } catch { /* full */ }
  const localRank = filterSort(local, { difficulty: e.difficulty, ruleset: e.ruleset, limit: 1000 }).indexOf(e) + 1;
  try {
    const r = await fetch('api/scores', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(entry) });
    if (r.ok) { const j = await r.json(); return { ...j, online: true }; }
  } catch (err) { /* offline */ }
  return { accepted: true, rank: localRank, online: false };
}
