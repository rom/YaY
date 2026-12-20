// YaY – Yet another Yatzi · procedural composer
//
// Turns a track description (style template + hand-picked key, tempo, chord
// progressions, instrumentation) into an endless sequence of song sections
// (intro, A, B, solo, break …). Every section is generated on demand from a
// seeded RNG so a track sounds the same every time it starts, yet melodies,
// fills and comping keep varying from pass to pass.
//
// Output: section = { kind, beats, bpb, events: [{b, d, i, n, v, r, ...}] }
//   b  start (beats from section start)   d  duration (beats)
//   i  instrument ('drum' for kit pieces) n  midi note or drum name
//   v  velocity 0..1                      r  role (drums|perc|bass|comp|pad|lead|fx)

import { mulberry32, clamp } from './engine.js';

// ---------------------------------------------------------------------------
// Harmony

const ION = [0, 2, 4, 5, 7, 9, 11], DOR = [0, 2, 3, 5, 7, 9, 10], MIX = [0, 2, 4, 5, 7, 9, 10];
const AEO = [0, 2, 3, 5, 7, 8, 10], LOC = [0, 1, 3, 5, 6, 8, 10], PHD = [0, 1, 4, 5, 7, 8, 10];
const DIMS = [0, 2, 3, 5, 6, 8, 9, 11], WHL = [0, 2, 4, 6, 8, 10], MEL = [0, 2, 3, 5, 7, 9, 11], LYD = [0, 2, 4, 6, 7, 9, 11];
export const BLUES = [0, 3, 5, 6, 7, 10];
const MAJPENT = [0, 2, 4, 7, 9];

const QUAL = {
  maj: { i: [0, 4, 7], s: ION }, min: { i: [0, 3, 7], s: AEO }, '5': { i: [0, 7], s: AEO },
  maj7: { i: [0, 4, 7, 11], s: ION }, maj9: { i: [0, 4, 7, 11, 14], s: ION }, 'maj7#11': { i: [0, 4, 7, 11, 18], s: LYD },
  '6': { i: [0, 4, 7, 9], s: ION }, '69': { i: [0, 4, 7, 9, 14], s: ION }, add9: { i: [0, 4, 7, 14], s: ION },
  '7': { i: [0, 4, 7, 10], s: MIX }, '9': { i: [0, 4, 7, 10, 14], s: MIX }, '13': { i: [0, 4, 7, 10, 14, 21], s: MIX },
  '7b9': { i: [0, 4, 7, 10, 13], s: PHD }, '7#9': { i: [0, 4, 7, 10, 15], s: MIX }, '7sus4': { i: [0, 5, 7, 10], s: MIX },
  sus4: { i: [0, 5, 7], s: ION }, sus2: { i: [0, 2, 7], s: ION }, aug: { i: [0, 4, 8], s: WHL },
  m7: { i: [0, 3, 7, 10], s: DOR }, m9: { i: [0, 3, 7, 10, 14], s: DOR }, m11: { i: [0, 3, 7, 10, 14, 17], s: DOR },
  m6: { i: [0, 3, 7, 9], s: DOR }, mMaj7: { i: [0, 3, 7, 11], s: MEL }, madd9: { i: [0, 3, 7, 14], s: AEO },
  m7b5: { i: [0, 3, 6, 10], s: LOC }, dim: { i: [0, 3, 6], s: DIMS }, dim7: { i: [0, 3, 6, 9], s: DIMS },
};
const UPPER = { '': 'maj', '7': '7', maj7: 'maj7', maj9: 'maj9', '6': '6', '69': '69', add9: 'add9', '9': '9', '13': '13', '7b9': '7b9', '7#9': '7#9', '7sus4': '7sus4', sus4: 'sus4', sus2: 'sus2', '+': 'aug', '5': '5', 'maj7#11': 'maj7#11', o: 'dim', o7: 'dim7' };
const LOWER = { '': 'min', '7': 'm7', '9': 'm9', '11': 'm11', '6': 'm6', maj7: 'mMaj7', add9: 'madd9', 'ø': 'm7b5', m7b5: 'm7b5', o: 'dim', o7: 'dim7', '5': '5' };
const DEG = { I: 0, II: 2, III: 4, IV: 5, V: 7, VI: 9, VII: 11 };
const ROMAN = /^([b#]?)(VII|VI|IV|V|III|II|I|vii|vi|iv|v|iii|ii|i)([^:]*)(?::([\d.]+))?$/;

function parseChord(tok, keyPc) {
  const m = ROMAN.exec(tok);
  if (!m) throw new Error('bad chord ' + tok);
  const lower = m[2] === m[2].toLowerCase();
  let root = DEG[m[2].toUpperCase()] + (m[1] === 'b' ? -1 : m[1] === '#' ? 1 : 0);
  const q = (lower ? LOWER : UPPER)[m[3]];
  if (!q) throw new Error('bad quality ' + tok);
  root = (((root + keyPc) % 12) + 12) % 12;
  const Q = QUAL[q];
  return { root, q, ints: Q.i, scale: Q.s.map((x) => (x + root) % 12), tones: Q.i.map((x) => (x + root) % 12), beats: m[4] ? +m[4] : null };
}

/** "Imaj7 vi7 | ii7 V7 | I:3 V7:1" -> chords with absolute beat positions. */
export function buildHarmony(prog, keyPc, bpb, reps = 1, keyScale = null) {
  const bars = prog.split('|').map((s) => s.trim()).filter(Boolean);
  const chords = [];
  let b = 0;
  for (let r = 0; r < reps; r++) {
    for (const bar of bars) {
      const toks = bar.split(/\s+/);
      const parsed = toks.map((t) => (t === '%' ? Object.assign({}, chords[chords.length - 1] || parseChord('I', keyPc), { beats: null }) : parseChord(t, keyPc)));
      const fixed = parsed.reduce((s, c) => s + (c.beats || 0), 0);
      const free = parsed.filter((c) => !c.beats).length;
      const each = free ? (bpb - fixed) / free : 0;
      for (const c of parsed) {
        const d = c.beats || each;
        const prev = chords[chords.length - 1];
        if (keyScale) { // diatonic chords use the key's scale for passing notes
          const ks = keyScale.map((x) => (x + keyPc) % 12);
          if (c.tones.every((t) => ks.includes(t))) c.scale = ks;
        }
        if (prev && prev.root === c.root && prev.q === c.q && prev.b + prev.d === b) prev.d += d; // merge ties
        else chords.push({ ...c, b, d });
        b += d;
      }
    }
  }
  return { chords, beats: b, bars: bars.length * reps };
}

function chordAtFn(chords) {
  return (b) => {
    for (let k = chords.length - 1; k >= 0; k--) if (b >= chords[k].b - 1e-6) return chords[k];
    return chords[0];
  };
}

// pitch helpers
const pcOf = (m) => ((m % 12) + 12) % 12;
function nearestPc(target, pc, lo = -1e9, hi = 1e9) {
  let best = null, bd = 1e9;
  for (let o = -2; o <= 10; o++) {
    const m = o * 12 + pc;
    if (m < lo || m > hi) continue;
    const dd = Math.abs(m - target);
    if (dd < bd) { bd = dd; best = m; }
  }
  if (best == null) { best = pc + 12 * Math.round((target - pc) / 12); }
  return best;
}
function nearestOf(target, pcs, lo, hi, dir = 0) {
  let best = null, bd = 1e9;
  for (let m = Math.max(lo, target - 13); m <= Math.min(hi, target + 13); m++) {
    if (!pcs.includes(pcOf(m))) continue;
    if (dir > 0 && m <= target) continue;
    if (dir < 0 && m >= target) continue;
    const dd = Math.abs(m - target) + (m === target ? 0 : 0.01 * (m > target ? 1 : 0));
    if (dd < bd) { bd = dd; best = m; }
  }
  return best == null ? clamp(target, lo, hi) : best;
}
function scaleStep(m, steps, scale) {
  if (!steps) return m;
  let cur = m;
  const dir = steps > 0 ? 1 : -1;
  let n = Math.abs(steps);
  while (n > 0) { cur += dir; if (scale.includes(pcOf(cur))) n--; }
  return cur;
}

/** Voice-led chord voicing inside [lo,hi]. style: close|shell|open|triad|power */
function chordPcs(ch, style) {
  const i = ch.ints;
  const has = (x) => i.includes(x);
  const third = has(4) ? 4 : has(3) ? 3 : has(5) ? 5 : has(2) ? 2 : null;
  const sev = has(11) ? 11 : has(10) ? 10 : has(9) && ch.q !== '69' ? 9 : null;
  const fifth = has(7) ? 7 : has(6) ? 6 : has(8) ? 8 : 7;
  const ext = has(14) ? 14 : has(13) ? 13 : has(15) ? 15 : null;
  let rel;
  switch (style) {
    case 'power': rel = [0, 7]; break;
    case 'triad': rel = [0, third ?? 7, fifth]; break;
    case 'shell': // rootless jazz voicings (3-7-9-5 / 7-3-13)
      rel = [third ?? 0, sev ?? (has(9) ? 9 : 0), ext ?? fifth];
      if (has(21)) rel.push(21);
      else if (i.length >= 4 && ext != null) rel.push(fifth);
      break;
    default: // close: up to 4 notes, add colour tone
      rel = [0, third ?? 7, fifth];
      if (sev != null) rel.push(sev);
      if (ext != null) { rel.push(ext); if (rel.length > 4) rel.splice(rel.indexOf(fifth), 1); }
  }
  rel = rel.map((x) => x % 12).sort((a, b) => a - b); // stack in pitch order -> close voicings
  return [...new Set(rel.map((x) => (x + ch.root) % 12))];
}

export function voice(ch, prev, lo, hi, style = 'close') {
  const pcs = chordPcs(ch, style);
  if (style === 'power') {
    const r = nearestPc(prev && prev.length ? prev[0] : lo + 4, ch.root, lo, hi);
    return [r, r + 7, r + 12];
  }
  const k = pcs.length;
  let best = null, bs = 1e9;
  for (let r = 0; r < k; r++) {
    for (let base = lo; base < lo + 12; base++) {
      if (pcOf(base) !== pcs[r]) continue;
      const notes = [base];
      for (let j = 1; j < k; j++) { let m = notes[j - 1] + 1; while (pcOf(m) !== pcs[(r + j) % k]) m++; notes.push(m); }
      for (const shift of [0, 12]) {
        const cand = notes.map((x) => x + shift);
        if (cand[cand.length - 1] > hi) continue;
        let s;
        if (prev && prev.length) {
          s = 0;
          for (let j = 0; j < cand.length; j++) s += Math.abs(cand[j] - prev[Math.min(j, prev.length - 1)]);
          s += Math.abs(cand[cand.length - 1] - prev[prev.length - 1]) * 0.5; // keep top voice smooth
        } else s = Math.abs((cand[0] + cand[cand.length - 1]) / 2 - (lo + hi) / 2);
        if (s < bs) { bs = s; best = cand; }
      }
    }
  }
  return best || pcs.map((p) => nearestPc((lo + hi) / 2, p));
}

/** Guitar-like strum voicing: low root (+fifth) then close voicing above. */
function guitarVoice(ch, prev, lo = 40, hi = 71) {
  const r = nearestPc(lo + 5, ch.root, lo, lo + 11);
  const upper = voice(ch, prev && prev.slice(2), r + 10, hi, 'close');
  const fifthPc = ch.ints.includes(7) ? (ch.root + 7) % 12 : ch.ints.includes(6) ? (ch.root + 6) % 12 : (ch.root + 7) % 12;
  let f5 = r + 1; while (pcOf(f5) !== fifthPc) f5++;
  const out = [r, f5, ...upper.filter((x) => x > f5)];
  return out.slice(0, 6);
}

// ---------------------------------------------------------------------------
// Drum patterns.  'X' accent, 'x' normal, 'o' ghost, '-' very soft, '.' rest.
// Bars separated with '|'. Steps per bar = string length.
const VEL = { X: 1, x: 0.8, o: 0.45, '-': 0.25 };

export const DRUMSETS = {
  ballad: { main: { kickSoft: 'x.......x.......', brushTap: '....x.......x...', shaker: 'x-o-x-o-x-o-x-o-' }, busy: { kickSoft: 'x.......x.x.....', brushTap: '....x.......x..o', brushSweep: 'x.......x.......', shaker: 'x-o-x-o-x-o-x-o-' }, intro: {}, brk: { shaker: 'x...x...x...x...' }, fill: 'soft' },
  folk: { main: { cajon: 'x.....x.x.......', cajonSlap: '....x.......x...', shaker: 'x-o-x-o-x-o-x-o-' }, busy: { cajon: 'x.....x.x.....x.', cajonSlap: '....x..o....x.o.', shaker: 'x-o-x-o-x-o-x-o-', tamb: '....x.......x...' }, intro: { shaker: 'x-o-x-o-x-o-x-o-' }, brk: { shaker: 'x...x...x...x...' }, fill: 'soft' },
  waltz: { main: { kickSoft: 'x...........', brushTap: '....o...o...', shaker: 'x-o-x-o-x-o-' }, busy: { kickSoft: 'x...........', brushTap: '....x...x...', brushSweep: 'x...........', shaker: 'x-o-x-o-x-o-' }, intro: { shaker: 'x-o-x-o-x-o-' }, brk: { brushSweep: 'x...........' }, fill: 'soft' },
  train: { main: { kickSoft: 'x.......x.......', brushTap: 'o.o.X.o.o.o.X.o.', hatPedal: '..x...x...x...x.' }, busy: { kickSoft: 'x.......x.x.....', brushTap: 'ooo.Xoo.oooxXo.o', tamb: '..x...x...x...x.' }, intro: { brushTap: 'o.o.x.o.o.o.x.o.' }, brk: { hatPedal: '....x.......x...' }, fill: 'jazz', crash: true },
  polka: { main: { kickSoft: 'x...x...', brushTap: '..x...x.' }, busy: { kickSoft: 'x...x...', snare: '..o...o.', tamb: '..x...x.' }, intro: { brushTap: '..o...o.' }, brk: {}, fill: 'soft' },
  polska: { main: { kickSoft: 'x.......x...', brushTap: '....o.......', shaker: 'x-o-x-o-x-o-' }, busy: { kickSoft: 'x.......x...', brushTap: '....x...o...', tamb: 'x...x...x...' }, intro: { shaker: 'x-o-x-o-x-o-' }, brk: {}, fill: 'soft' },
  sixeight: { main: { kickSoft: 'x.....', brushTap: '...o..', shaker: 'x-oxo-' }, busy: { kickSoft: 'x....o', brushTap: '...x..', shaker: 'xooxoo', tamb: '...x..' }, intro: { shaker: 'x-ox--' }, brk: {}, fill: 'soft' },
  gardenpop: { main: { kickSoft: 'x.......x.x.....', clap: '....x.......x...', shaker: 'xoxoxoxoxoxoxoxo' }, busy: { kickSoft: 'x.......x.x.....', clap: '....x.......x...', tamb: '..x...x...x...x.', shaker: 'xoxoxoxoxoxoxoxo' }, intro: { shaker: 'xoxoxoxoxoxoxoxo' }, brk: { clap: '....x.......x...' }, fill: 'soft' },
  bossa: { main: { kickSoft: 'x..xx..xx..xx..x', rim: 'x..x..x...x..x..', shaker: 'xoxoxoxoxoxoxoxo' }, busy: { kickSoft: 'x..xx..xx..xx..x', rim: 'x..x..x...x..x..', hat: '-.x.-.x.-.x.-.x.', shaker: 'xoxoxoxoxoxoxoxo' }, intro: { rim: 'x..x..x...x..x..', shaker: 'xoxoxoxoxoxoxoxo' }, brk: { shaker: 'x-o-x-o-x-o-x-o-' }, fill: 'none' },
  samba: { main: { surdo: '....x.......x...', kickSoft: 'x.......x.......', shaker: 'XoxoXoxoXoxoXoxo', rim: '..x..x....x..x..' }, busy: { surdo: '....X.......X...', kickSoft: 'x.......x.......', shaker: 'XoxoXoxoXoxoXoxo', tamb: 'x.xx.xx.x.xx.xx.', rim: '..x..x....x..x..' }, intro: { shaker: 'XoxoXoxoXoxoXoxo' }, brk: { surdo: '....x.......x...' }, fill: 'latin' },
  gypsy: { main: { brushTap: '....X.......X...', kickSoft: 'o...o...o...o...', brushSweep: 'x.......x.......' }, busy: { brushTap: '..o.X.o...o.X.o.', kickSoft: 'o...o...o...o...', brushSweep: 'x...x...x...x...' }, intro: { brushSweep: 'x.......x.......' }, brk: {}, fill: 'jazz' },
  jazzBrush: { main: { brushSweep: 'x.....x.....', brushTap: 'x..x.xx..x.x', kickSoft: '-.....-.....', hatPedal: '...x.....x..' }, busy: { brushSweep: 'x.....x.....', brushTap: 'x..x.xx..xox', kickSoft: 'o.....o..o..', hatPedal: '...x.....x..' }, intro: { brushSweep: 'x.....x.....' }, brk: { hatPedal: '...x.....x..' }, fill: 'jazz', comp: 'brushTap' },
  blues12: { main: { kick: 'x.....x..x..', snareRock: '...x.....x..', hat: 'x-ox-ox-ox-o' }, busy: { kick: 'x.....x..x..', snareRock: '...x.....x.o', ride: 'x-ox-ox-ox-o' }, intro: { hat: 'x-ox-ox-ox-o' }, brk: { hat: 'x.....x.....' }, fill: 'rock', crash: true },
  shuffle: { main: { kick: 'x.....x..x..', snareRock: '...X.....X..', hat: 'x.xx.xx.xx.x' }, busy: { kick: 'x..x..x..x..', snareRock: '...X.....X.o', ride: 'x.xx.xx.xx.x' }, intro: { hat: 'x.xx.xx.xx.x' }, brk: { kick: 'x.....x.....' }, fill: 'rock', crash: true },
  rocknroll: { main: { kick: 'x...x...x...x...', snareRock: '....X.......X...', hat: 'x.x.x.x.x.x.x.x.' }, busy: { kick: 'x...x...x...x...', snareRock: '....X.......X...', ride: 'x.x.x.x.x.x.x.x.', tamb: '..x...x...x...x.' }, intro: { hat: 'x.x.x.x.x.x.x.x.' }, brk: { kick: 'x...x...x...x...' }, fill: 'rock', crash: true },
  minorblues: { main: { kick: 'x.....x.....', snareRock: '...x.....x..', ride: 'x.xx.xx.xx.x', hatPedal: '...x.....x..' }, busy: { kick: 'x.....x..x..', snareRock: '...x.....x.o', ride: 'x.xx.xx.xx.x', hatPedal: '...x.....x..' }, intro: { ride: 'x.xx.xx.xx.x' }, brk: { hatPedal: '...x.....x..' }, fill: 'jazz', crash: true },
  rockBoss: { main: { kick: 'x.x...x.x.x...x.', snareRock: '....X.......X...', ride: 'x.x.x.x.x.x.x.x.' }, busy: { kick: 'x.x...x.x.x.x.x.', snareRock: '....X.......X.o.', hat: 'xxxxxxxxxxxxxxxx', tomLo: '..............x.' }, intro: { tomLo: 'x..x..x.x..x..x.' }, brk: { tomLo: 'x.......x.......', timp: 'x...............' }, fill: 'rock', crash: true },
  downtempo: { main: { kickDeep: 'x.....x...x.....', snare: '....x.......x...', hat: 'x.xox.xox.xox.xo' }, busy: { kickDeep: 'x.....x...x..x..', snare: '....x.......x..o', hat: 'x.xox.xox.xox.xo', shaker: '.x.x.x.x.x.x.x.x' }, intro: { hat: 'x.xox.xox.xox.xo' }, brk: { snare: '....o.......o...' }, fill: 'none' },
  smooth: { main: { kick: 'x......x..x.....', rim: '....x.......x...', hat: 'x-x-x-x-x-x-x-x-' }, busy: { kick: 'x......x..x.....', snare: '....x.......x...', hat: 'x-x-x-x-x-x-x-x-', shaker: 'xoxoxoxoxoxoxoxo' }, intro: { hat: 'x-x-x-x-x-x-x-x-' }, brk: { rim: '....x.......x...' }, fill: 'soft' },
  triphop: { main: { kickDeep: 'x......x.x......', snare: '....X.......X...', hat: 'x.x.x.x.x.x.x.x.' }, busy: { kickDeep: 'x......x.x....x.', snare: '....X.......X...', hat: 'x.xox.xox.xox.xo', shaker: '..x...x...x...x.' }, intro: { hat: 'x...x...x...x...' }, brk: {}, fill: 'none' },
  chacha: { main: { guiro: 'x.......x.......', cowbell: 'x...x...x...x...', congaHi: '..x...x...x.x...', congaLo: '..............x.', rim: '....x.......x...' }, busy: { guiro: 'x...x...x...x...', cowbell: 'x...x.x.x...x.x.', congaHi: '..x...x...x.x...', congaLo: '.......x......xx', bongoHi: 'xoxoxoxoxoxoxoxo' }, intro: { guiro: 'x.......x.......' }, brk: { congaHi: '..x...x.........' }, fill: 'latin' },
  brokenbeat: { main: { kick: 'x..x......x..x..', snare: '....x..o.o..x...', hat: 'x-x-xx-xx-x-x-xx' }, busy: { kick: 'x..x......x..x..', snare: '....x..o.o..x..o', hat: 'x-x-xx-xx-x-x-xx', shaker: 'xoxoxoxoxoxoxoxo' }, intro: { hat: 'x-x-x-x-x-x-x-x-' }, brk: {}, fill: 'soft' },
  house: { main: { kickHouse: 'x...x...x...x...', clap: '....x.......x...', hatOpen: '..x...x...x...x.', hat: 'xx-xxx-xxx-xxx-x' }, busy: { kickHouse: 'x...x...x...x...', clap: '....x.......x...', hatOpen: '..x...x...x...x.', hat: 'xx-xxx-xxx-xxx-x', shaker: 'xoxoxoxoxoxoxoxo', tamb: '....x.......x...' }, intro: { kickHouse: 'x...x...x...x...', hat: '..x...x...x...x.' }, brk: { hat: 'xx-xxx-xxx-xxx-x', clap: '....x.......x...' }, fill: 'house', crash: true },
  disco: { main: { kickHouse: 'x...x...x...x...', snare: '....x.......x...', clap: '....x.......x...', hatOpen: '..x...x...x...x.', hat: 'x.x.x.x.x.x.x.x.' }, busy: { kickHouse: 'x...x...x...x...', snare: '....x.......x...', clap: '....x.......x...', hatOpen: '..x...x...x...x.', hat: 'xxxxxxxxxxxxxxxx', tamb: 'x-x-x-x-x-x-x-x-' }, intro: { hatOpen: '..x...x...x...x.', kickHouse: 'x...x...x...x...' }, brk: { hatOpen: '..x...x...x...x.' }, fill: 'house', crash: true },
  deephouse: { main: { kickHouse: 'x...x...x...x...', clap: '....x.......x...', rim: '...x..x....x..x.', hat: '..x...x...x...x.', shaker: 'xoxoxoxoxoxoxoxo' }, busy: { kickHouse: 'x...x...x...x...', clap: '....x.......x...', rim: '...x..x....x..x.', hatOpen: '..x...x...x...x.', shaker: 'xoxoxoxoxoxoxoxo' }, intro: { kickHouse: 'x...x...x...x...', shaker: 'xoxoxoxoxoxoxoxo' }, brk: { shaker: 'xoxoxoxoxoxoxoxo' }, fill: 'house', crash: true },
  techno: { main: { kickHouse: 'x...x...x...x...', hatOpen: '..x...x...x...x.', clap: '....x.......x...', rim: '...x..x...x..x..', hat: 'x-xxx-xxx-xxx-xx' }, busy: { kickHouse: 'x...x...x...x...', hatOpen: '..x...x...x...x.', clap: '....x.......x.x.', rim: '...x..x...x..x..', hat: 'xxxxxxxxxxxxxxxx', ride: 'x.x.x.x.x.x.x.x.' }, intro: { kickHouse: 'x...x...x...x...', rim: '...x..x...x..x..' }, brk: { hatOpen: '..x...x...x...x.', timp: 'x...............' }, fill: 'house', crash: true },
  salsa: { main: { claves: 'x..x..x.|..x.x...', cowbell: 'x.x.x.x.', congaSlap: '..x.....', congaLo: '......xx', congaHi: 'o..o....', timbaleShell: 'x.xx.xx.|x.x.xx.x', kickSoft: '......x.' }, busy: { claves: 'x..x..x.|..x.x...', cowbell: 'X.x.X.x.', congaSlap: '..x...x.', congaLo: '......xx', congaHi: 'o.oo.o..', timbaleShell: 'x.xx.xx.|x.x.xx.x', kickSoft: '...x..x.', guiro: 'x...x...' }, intro: { claves: 'x..x..x.|..x.x...' }, brk: { claves: 'x..x..x.|..x.x...', congaLo: '......xx' }, fill: 'latin' },
  cumbia: { main: { shaker: 'x.xxx.xxx.xxx.xx', kickSoft: 'x.......x.......', congaHi: '..x...x...x...x.', congaLo: '.........x.....x' }, busy: { guiro: 'x.......x.......', shaker: 'x.xxx.xxx.xxx.xx', kickSoft: 'x.......x.......', congaHi: '..x...x...x...x.', congaLo: '.........x.....x', cowbell: '..x...x...x...x.' }, intro: { shaker: 'x.xxx.xxx.xxx.xx' }, brk: { shaker: 'x.xxx.xxx.xxx.xx' }, fill: 'latin' },
  mambo: { main: { cowbell: 'x...x.x.x...x.x.', claves: 'x..x..x...x.x...', congaSlap: '....x.......x...', congaLo: '......x.x.....x.', kickSoft: 'x.......x.......', timbaleShell: 'x.xx.xx.x.x.xx.x' }, busy: { cowbell: 'X...x.x.X...x.x.', claves: 'x..x..x...x.x...', congaSlap: '....x.......x...', congaLo: '......x.x.....xx', bongoHi: 'xoxoxoxoxoxoxoxo', kickSoft: 'x.......x.......', timbaleShell: 'x.xx.xx.x.x.xx.x' }, intro: { claves: 'x..x..x...x.x...' }, brk: { congaLo: '......x.x.....x.' }, fill: 'latin', crash: true },
  calypso: { main: { kick: 'x...x...x...x...', snare: '...x..x....x..x.', hatOpen: '..x...x...x...x.', congaHi: 'x..x..x.x..x..x.' }, busy: { kick: 'x...x...x...x...', snare: '...x..x....x..x.', hatOpen: '..x...x...x...x.', tamb: 'x-x-x-x-x-x-x-x-', congaHi: 'x..x..x.x..x..x.', cowbell: 'x...x...x...x...' }, intro: { congaHi: 'x..x..x.x..x..x.' }, brk: { congaHi: 'x..x..x.x..x..x.' }, fill: 'latin', crash: true },
  swing: { main: { ride: 'x..x.xx..x.x', hatPedal: '...x.....x..', kickSoft: '-..-..-..-..' }, busy: { ride: 'x..x.xx..x.x', hatPedal: '...x.....x..', kickSoft: 'o..o..o..o..' }, intro: { hatPedal: '...x.....x..', ride: 'x..x.xx..x.x' }, brk: { hatPedal: '...x.....x..' }, fill: 'jazz', comp: 'snare', crash: true },
  bigbandBoss: { main: { tomLo: 'X..x.xX..x.x', kickSoft: 'x..x..x..x..', ride: 'x..x.xx..x.x' }, busy: { tomLo: 'X..x.xX..x.x', tomMid: '.....x.....x', kickSoft: 'x..x..x..x..', ride: 'x..x.xx..x.x', hatPedal: '...x.....x..' }, intro: { tomLo: 'X..x.xX..x.x' }, brk: { tomLo: 'X.....X.....' }, fill: 'jazz', crash: true },
  tango: { main: { timp: 'x.......x.......', brushTap: '....o.......o...' }, busy: { timp: 'x.....x.x.......', brushTap: '....x.......x...', snare: '..............o.' }, intro: { timp: 'x...............' }, brk: { timp: 'x...............' }, fill: 'none' },
  orchestral: { main: { timp: 'x.......x.......', kickSoft: 'x...............', snare: '..........o.o...' }, busy: { timp: 'x.....x.x.......', kickSoft: 'x.......x.......', snare: '....o.....o.o.o.' }, intro: { timp: 'x...............' }, brk: {}, fill: 'timp', crash: true },
  victory: { main: { kickHouse: 'x...x...x...x...', clap: '....x.......x...', tamb: 'x-x-x-x-x-x-x-x-', hatOpen: '..x...x...x...x.' }, busy: { kickHouse: 'x...x...x...x...', clap: '....x.......x...', tamb: 'xxxxxxxxxxxxxxxx', hatOpen: '..x...x...x...x.' }, intro: { tamb: 'x-x-x-x-x-x-x-x-' }, brk: { clap: '....x.......x...' }, fill: 'rock', crash: true },
  menu: { main: { kickSoft: 'x......x..x.....', rim: '....x.......x...', hat: 'x-o-x-o-x-o-x-ox', shaker: '.x.x.x.x.x.x.x.x' }, busy: { kickSoft: 'x......x..x.....', snare: '....x.......x...', hat: 'x-o-x-o-x-o-x-ox', shaker: 'xoxoxoxoxoxoxoxo' }, intro: { shaker: '.x.x.x.x.x.x.x.x' }, brk: { rim: '....x.......x...' }, fill: 'soft' },
  funk: { main: { kick: 'x..x...x.xx.....', snare: '....X..o.o..X..o', hat: 'xoxoxoxoxoxoxoxo' }, busy: { kick: 'x..x...x.xx...x.', snare: '....X..o.o..X..o', hat: 'xoxoxoxoxoxoxoxo', tamb: '....x.......x...' }, intro: { hat: 'xoxoxoxoxoxoxoxo' }, brk: { kick: 'x..x...x.xx.....' }, fill: 'rock', crash: true },
};

// intensity layer (role 'perc'), faded in with setIntensity()
export const PERCSETS = {
  shaker: { shaker: 'xoxoxoxoxoxoxoxo' },
  tamb: { tamb: '..x...x...x...x.' },
  congas: { congaHi: '..x...x...x.x...', congaLo: '.......x......x.' },
  bongos: { bongoHi: 'xoxo.oxoxoxo.oxo', bongoLo: '....x.......x...' },
  cowbell: { cowbell: 'x...x...x...x...' },
  ride8: { ride: 'x.x.x.x.x.x.x.x.' },
  ride12: { ride: 'x.xx.xx.xx.x' },
  hat16: { hat: 'xoxoxoxoxoxoxoxo' },
  claps: { clap: '....x.......x...', snap: '....x.......x...' },
  snaps12: { snap: '...x.....x..' },
  shaker12: { shaker: 'xoxxoxxoxxox' },
  shaker3: { shaker: 'x-o-x-o-x-o-' },
  shaker6: { shaker: 'x-ox-o' },
  tamb2: { tamb: '..x...x.' },
  timpRoll: { timp: '..............xx' },
  toms: { tomMid: '.......x......x.', tomHi: '..............x.' },
  guiro: { guiro: 'x.......x.......' },
};

// ---------------------------------------------------------------------------
// Bass patterns: [pos, dur, sel, vel]. sel: R root, 5 fifth, 3 third, 6, b7, 7 (chord 7th),
// 8 octave, 4, b3, b5, N next chord root, A chromatic approach to next root, R- root an octave lower.
const BASSPAT = {
  folk: [[[0, 1.8, 'R', 0.9], [2, 1.8, '5', 0.75]], [[0, 1, 'R', 0.9], [1, 1, '5', 0.6], [2, 1.5, 'R', 0.8], [3.5, 0.5, 'A', 0.6]]],
  pedal: [[[0, 3.9, 'R', 0.8]]],
  waltz: [[[0, 0.95, 'R', 0.9]], [[0, 0.95, 'R', 0.9], [2, 0.9, '5', 0.5]]],
  polka: [[[0, 0.45, 'R', 0.95], [1, 0.45, '5', 0.8]]],
  polska: [[[0, 1, 'R', 0.9], [2, 0.9, '5', 0.7]], [[0, 1.9, 'R', 0.9], [2, 0.9, '3', 0.6]]],
  sixeight: [[[0, 1, 'R', 0.9], [1, 0.9, '5', 0.7]], [[0, 1.6, 'R', 0.9], [1 + 2 / 3, 1 / 3, 'A', 0.5]]],
  bossa: [[[0, 1.4, 'R', 0.85], [1.5, 0.45, '5', 0.65], [2, 1.4, '5', 0.8], [3.5, 0.45, 'R', 0.6]]],
  samba: [[[0, 0.7, 'R', 0.75], [0.75, 0.2, 'R', 0.45], [1, 0.7, '5', 0.9], [1.75, 0.2, '5', 0.45], [2, 0.7, 'R', 0.75], [2.75, 0.2, 'R', 0.45], [3, 0.7, '5', 0.9], [3.75, 0.2, 'A', 0.45]]],
  ballad: [[[0, 1.9, 'R', 0.8], [2, 1.4, '5', 0.65], [3.5, 0.45, 'A', 0.5]], [[0, 3.8, 'R', 0.8]]],
  boogie: [[[0, 0.45, 'R', 0.9], [0.5, 0.45, '3', 0.6], [1, 0.45, '5', 0.8], [1.5, 0.45, '6', 0.6], [2, 0.45, 'b7', 0.85], [2.5, 0.45, '6', 0.6], [3, 0.45, '5', 0.8], [3.5, 0.45, '3', 0.6]]],
  shuffleRoot: [[[0, 0.45, 'R', 0.9], [0.5, 0.4, 'R', 0.6], [1, 0.45, '5', 0.8], [1.5, 0.4, '5', 0.55], [2, 0.45, '6', 0.85], [2.5, 0.4, '6', 0.55], [3, 0.45, '5', 0.8], [3.5, 0.4, '5', 0.55]]],
  slowblues: [[[0, 0.95, 'R', 0.9], [1, 0.45, '3', 0.6], [1.5, 0.45, '5', 0.7], [2, 0.95, '6', 0.8], [3, 0.45, '5', 0.6], [3.5, 0.45, '3', 0.55]]],
  rock8: [[[0, 0.4, 'R', 0.95], [0.5, 0.4, 'R', 0.6], [1, 0.4, 'R', 0.8], [1.5, 0.4, 'R', 0.6], [2, 0.4, 'R', 0.9], [2.5, 0.4, 'R', 0.6], [3, 0.4, '5', 0.8], [3.5, 0.4, 'A', 0.6]]],
  downtempo: [[[0, 1.4, 'R', 0.9], [1.75, 0.25, 'R', 0.5], [2.5, 0.9, '5', 0.7], [3.5, 0.45, '8', 0.55]], [[0, 2.4, 'R', 0.9], [2.75, 0.25, '5', 0.5], [3, 0.9, 'b7', 0.6]]],
  smooth: [[[0, 0.7, 'R', 0.85], [0.75, 0.6, 'R', 0.55], [1.5, 0.45, '5', 0.6], [2.5, 0.45, '8', 0.65], [3, 0.45, '7', 0.6], [3.5, 0.45, '5', 0.5]]],
  house: [[[0.5, 0.35, 'R', 0.85], [1.5, 0.35, 'R', 0.85], [2.5, 0.35, 'R', 0.85], [3.5, 0.35, '8', 0.8]], [[0.5, 0.35, 'R', 0.85], [1.5, 0.35, 'R', 0.8], [1.75, 0.2, '8', 0.6], [2.5, 0.35, 'R', 0.85], [3.25, 0.2, '5', 0.6], [3.5, 0.35, '8', 0.8]]],
  disco: [[[0, 0.4, 'R', 0.9], [0.5, 0.4, '8', 0.7], [1, 0.4, 'R', 0.85], [1.5, 0.4, '8', 0.7], [2, 0.4, 'R', 0.9], [2.5, 0.4, '8', 0.7], [3, 0.4, 'R', 0.85], [3.5, 0.4, '8', 0.7]]],
  deep: [[[0, 0.7, 'R', 0.9], [0.75, 0.2, 'R', 0.5], [1.5, 0.4, '5', 0.7], [2.5, 0.4, 'R', 0.8], [3.25, 0.5, '8', 0.6]], [[0, 1.4, 'R', 0.9], [1.75, 0.2, 'R', 0.6], [2.5, 0.4, 'b7', 0.7], [3, 0.9, '8', 0.6]]],
  tumbao: [[[1.5, 1.4, '5', 0.8], [3, 0.95, 'N', 0.95]]],
  cumbia: [[[0, 0.9, 'R', 0.9], [1.5, 0.45, '5', 0.6], [2, 0.9, '5', 0.85], [3, 0.45, 'R', 0.6], [3.5, 0.45, '3', 0.55]]],
  calypso: [[[0, 0.7, 'R', 0.9], [0.75, 0.7, 'R', 0.6], [1.5, 0.9, '5', 0.8], [2.5, 0.45, '5', 0.55], [3, 0.9, '3', 0.75]]],
  chacha: [[[0, 0.9, 'R', 0.9], [1, 0.9, '5', 0.7], [2, 0.9, 'R', 0.8], [3, 0.45, '5', 0.7], [3.5, 0.45, '5', 0.7]]],
  tango: [[[0, 0.45, 'R', 1], [1, 0.45, '5', 0.7], [2, 0.45, '8', 0.85], [3, 0.45, '5', 0.7]], [[0, 0.7, 'R', 1], [0.75, 0.2, '5', 0.7], [1, 0.45, '8', 0.8], [2, 0.7, 'R', 0.95], [2.75, 0.2, '5', 0.7], [3, 0.45, '8', 0.8]]],
  rockRiff: [[[0, 0.45, 'R', 1], [0.5, 0.2, 'R', 0.6], [0.75, 0.2, 'R', 0.6], [1, 0.45, 'b3', 0.85], [1.5, 0.45, 'R', 0.7], [2, 0.45, '4', 0.85], [2.5, 0.45, 'b5', 0.7], [3, 0.45, '5', 0.9], [3.5, 0.45, 'b7', 0.7]]],
  orchestral: [[[0, 1.9, 'R', 0.85], [2, 1.9, '5', 0.7]], [[0, 3.9, 'R', 0.85]]],
  march: [[[0, 0.9, 'R', 0.9], [1, 0.9, '5', 0.7], [2, 0.9, 'R', 0.85], [3, 0.9, '5', 0.7]]],
  funk: [[[0, 0.45, 'R', 1], [0.75, 0.2, '8', 0.6], [1.25, 0.2, 'R', 0.5], [1.5, 0.45, '7', 0.7], [2.5, 0.2, 'R', 0.85], [2.75, 0.2, '5', 0.6], [3, 0.45, '8', 0.75], [3.75, 0.2, 'A', 0.6]]],
  pop8: [[[0, 0.45, 'R', 0.9], [0.5, 0.45, 'R', 0.55], [1, 0.45, 'R', 0.75], [1.5, 0.45, 'R', 0.55], [2, 0.45, 'R', 0.85], [2.5, 0.45, 'R', 0.55], [3, 0.45, '5', 0.75], [3.5, 0.45, 'R', 0.55]]],
};

// ---------------------------------------------------------------------------
// Melody rhythm vocabularies (2-beat cells) – [pos, dur]
const CELLS = {
  straight: [
    [[0, 1], [1, 1]], [[0, 0.5], [0.5, 0.5], [1, 1]], [[0, 1.5], [1.5, 0.5]], [[0.5, 0.5], [1, 1]],
    [[0, 0.5], [0.5, 1], [1.5, 0.5]], [[0, 2]], [[0, 0.5], [0.5, 0.5], [1, 0.5], [1.5, 0.5]], [[0.5, 1.5]],
    [[0, 0.75], [0.75, 0.25], [1, 1]], [[0, 1], [1.5, 0.5]],
  ],
  lyrical: [[[0, 2]], [[0, 1.5], [1.5, 0.5]], [[0, 1], [1, 1]], [[0.5, 1.5]], [[0, 1], [1, 0.5], [1.5, 0.5]], [[0, 3 / 2], [1.5, 0.5]]],
  sixteenth: [
    [[0, 0.5], [0.75, 0.25], [1, 0.5], [1.5, 0.5]], [[0, 0.25], [0.25, 0.25], [0.5, 0.5], [1, 1]], [[0.25, 0.25], [0.5, 0.75], [1.5, 0.5]],
    [[0, 0.75], [0.75, 0.75], [1.5, 0.5]], [[0, 1], [1.25, 0.25], [1.5, 0.5]], [[0, 0.5], [0.5, 0.5], [1, 1]], [[0.5, 1], [1.5, 0.5]], [[0, 2]],
  ],
  swing: [ // swing 8ths are generated straight and swung later
    [[0, 1], [1, 1]], [[0, 0.5], [0.5, 0.5], [1, 1]], [[0, 1.5], [1.5, 0.5]], [[0.5, 0.5], [1, 0.5], [1.5, 0.5]],
    [[0, 0.5], [0.5, 1], [1.5, 0.5]], [[0, 2]], [[0, 0.5], [0.5, 0.5], [1, 0.5], [1.5, 0.5]], [[0, 1], [1.5, 0.5]], [[0, 1 / 3], [1 / 3, 1 / 3], [2 / 3, 1 / 3], [1, 1]],
  ],
  triplet: [ // compound (6/8 or 12/8) feel: beats divided in 3
    [[0, 1], [1, 1]], [[0, 2 / 3], [2 / 3, 1 / 3], [1, 1]], [[0, 1 / 3], [1 / 3, 1 / 3], [2 / 3, 1 / 3], [1, 1]], [[0, 2]],
    [[0, 1], [1, 2 / 3], [5 / 3, 1 / 3]], [[1 / 3, 2 / 3], [1, 1]], [[0, 2 / 3], [2 / 3, 1 / 3], [1, 2 / 3], [5 / 3, 1 / 3]],
  ],
};

export const RANGE = {
  flute: [67, 91], piccolo: [74, 96], whistle: [72, 93], clarinet: [57, 82], oboe: [62, 86], sax: [55, 79], trumpet: [58, 82], muted: [60, 82],
  trombone: [48, 70], violin: [62, 88], accordion: [60, 84], bandoneon: [57, 81], harmonica: [60, 84], vibes: [62, 86], ep: [62, 84],
  piano: [64, 88], musicbox: [74, 96], glock: [76, 98], celesta: [72, 94], steelpan: [62, 86], synthlead: [62, 86], synthpluck: [64, 86],
  nylon: [57, 79], jazzgtr: [57, 79], distgtr: [55, 81], steel: [60, 81], marimba: [62, 86], kalimba: [62, 84], banjo: [62, 84],
  harp: [62, 88], clav: [62, 84], brass: [60, 82], saxsect: [57, 79], acid: [36, 55], organ: [60, 84], organRock: [60, 84], choir: [60, 79],
  strings: [62, 86],
};

// ---------------------------------------------------------------------------

export class Composer {
  constructor(spec, seed) {
    this.spec = spec;
    this.seed = seed;
    this.rng = mulberry32(seed);
    this.bpb = spec.meter || 4;
    this.keyPc = spec.key;
    this.form = spec.form || ['intro', 'A', 'A', 'B', 'A', 'solo', 'B', 'A', 'break'];
    this.formLoopFrom = spec.formLoopFrom ?? 1;
    this.pos = 0;
    this.loop = 0;
    this.count = 0;
    this.prevVoicing = {};
    this.lastBass = null;
    this.lastLead = null;
    this.intensity = 0.5;
    this.motifs = this._makeMotifs(mulberry32(seed * 31 + 7));
  }

  // ------------------------------------------------------------ motifs
  _cells() {
    return CELLS[this.spec.cells || 'straight'];
  }
  _motifBeats() { return this.bpb >= 3 ? this.bpb : this.bpb * 2; }

  _makeRhythm(r, beats, density) {
    const cells = this._cells();
    const out = [];
    for (let b = 0; b < beats - 1e-6; b += 2) {
      const span = Math.min(2, beats - b);
      // prefer busier cells for higher density
      let pick = null;
      for (let tries = 0; tries < 6; tries++) {
        const c = cells[Math.floor(r() * cells.length)];
        const n = c.length;
        const want = density * span;
        if (Math.abs(n - want) <= 1.5 || tries === 5) { pick = c; break; }
      }
      for (const [p, d] of pick) if (p < span - 1e-6) out.push({ p: b + p, d: Math.min(d, span - p) });
    }
    if (out.length === 0) out.push({ p: 0, d: Math.min(2, beats) });
    return out;
  }

  _makeMotif(r, density) {
    const beats = this._motifBeats();
    const rhythm = this._makeRhythm(r, beats, density);
    // contour: small steps, occasional leap, tendency to change direction after a leap
    let dir = r() < 0.5 ? 1 : -1;
    const steps = rhythm.map((_, k) => {
      if (k === 0) return 0;
      if (r() < 0.3) dir = -dir;
      const leap = r() < 0.18;
      const s = leap ? dir * (2 + Math.floor(r() * 2)) : dir * (r() < 0.2 ? 0 : 1);
      if (leap) dir = -dir;
      return s;
    });
    return { rhythm, steps, start: Math.floor(r() * 3) - 1 /* chord-tone offset */ };
  }

  _makeMotifs(r) {
    const dens = this.spec.density || 1.2;
    return {
      a: this._makeMotif(r, dens),
      b: this._makeMotif(r, dens * 1.25),
      c: this._makeMotif(r, dens * 0.8),
    };
  }

  _mutate(m, r, amount) {
    // rhythmic & melodic variation of a motif
    const rhythm = m.rhythm.map((x) => ({ ...x }));
    const steps = m.steps.slice();
    for (let k = 1; k < steps.length; k++) {
      if (r() < amount) steps[k] += r() < 0.5 ? 1 : -1;
      if (r() < amount * 0.4) steps[k] = -steps[k];
    }
    if (r() < amount && rhythm.length > 2) { // merge two notes
      const k = 1 + Math.floor(r() * (rhythm.length - 2));
      rhythm[k - 1].d += rhythm[k].d; rhythm.splice(k, 1); steps.splice(k, 1);
    } else if (r() < amount && rhythm.length < 7) { // split a long note
      const k = Math.floor(r() * rhythm.length);
      if (rhythm[k].d >= 1) { const h = rhythm[k].d / 2; rhythm.splice(k + 1, 0, { p: rhythm[k].p + h, d: h }); rhythm[k].d = h; steps.splice(k + 1, 0, r() < 0.5 ? 1 : -1); }
    }
    return { rhythm, steps, start: m.start };
  }

  // ------------------------------------------------------------ section
  next(intensity = this.intensity) {
    this.intensity = intensity;
    if (this.pos >= this.form.length) { this.pos = this.formLoopFrom; this.loop++; }
    const kind = this.form[this.pos++];
    const r = mulberry32(this.seed * 7919 + this.count * 104729 + 13);
    this.count++;
    return this._section(kind, r);
  }

  _section(kind, r) {
    const S = this.spec, bpb = this.bpb;
    const base = kind === 'B' ? (S.progB || S.progA) : kind === 'intro' ? (S.progI || S.progA) : kind === 'break' ? (S.progBreak || S.progB || S.progA) : kind === 'solo' ? (S.progS || S.progA) : S.progA;
    const progBars = base.split('|').filter((s) => s.trim()).length;
    const minBars = kind === 'intro' || kind === 'break' ? 4 : 8;
    let reps = Math.max(1, Math.ceil(minBars / progBars));
    if (kind === 'intro' || kind === 'break') reps = Math.max(1, Math.round(minBars / progBars));
    let key = this.keyPc;
    if (kind === 'B' && S.bKey) key = (key + S.bKey + 12) % 12;
    if (kind === 'A' && S.lift && this.loop % 2 === 1 && this.pos > 4) key = (key + S.lift) % 12;
    const minor = /^[b#]?(i|iv|vi|v)[^iIvV]/.test(S.progA.trim() + ' ') && S.progA.trim()[0] === 'i';
    const H = buildHarmony(base, key, bpb, reps, S.keyScale || (minor ? (S.dorian ? DOR : AEO) : ION));
    // intros/breaks may be shorter than prog: cut to 4 bars if progression is long
    let beats = H.beats;
    if ((kind === 'intro' || kind === 'break') && H.bars > 4 && !S.longIntro) {
      beats = 4 * bpb;
      H.chords = H.chords.filter((c) => c.b < beats);
      const last = H.chords[H.chords.length - 1];
      last.d = Math.min(last.d, beats - last.b);
    }
    const ctx = {
      kind, r, bpb, beats, bars: beats / bpb, H, chords: H.chords, chordAt: chordAtFn(H.chords),
      events: [], intensity: this.intensity, key,
    };
    ctx.push = (b, d, i, n, v, role, extra) => this._push(ctx, b, d, i, n, v, role, extra);

    const busy = kind === 'B' || kind === 'solo' || this.intensity > 0.72;
    // drums
    const ds = DRUMSETS[S.drums];
    if (ds) {
      let pat = kind === 'intro' ? ds.intro : kind === 'break' ? ds.brk : busy ? ds.busy : ds.main;
      if (kind === 'intro' && S.introDrums === 'main') pat = ds.main;
      this._drums(ctx, pat || {}, 'drums', ds, kind !== 'intro' && kind !== 'break');
      if (ds.crash && kind !== 'intro' && this.count > 1) ctx.push(0, 1, 'drum', 'crash', 0.75, 'drums');
    }
    if (S.boss && (kind === 'intro' || (kind === 'B' && this.loop === 0))) ctx.push(0, 4, 'drum', 'gong', 0.8, 'drums');
    if (S.perc && kind !== 'intro') this._drums(ctx, PERCSETS[S.perc] || {}, 'perc', null, false);
    // bass
    if (S.bass && !(kind === 'intro' && S.introBass === false)) this._bass(ctx, S.bass[0], kind === 'break' ? (S.breakBass || 'pedal') : (kind === 'B' && S.bassB) || S.bass[1]);
    // comping
    if (S.comp) this._comp(ctx, S.comp[0], kind === 'break' && S.comp[2] ? S.comp[2] : S.comp[1], 'comp');
    if (S.comp2 && (kind !== 'intro' || S.comp2Intro) && (kind !== 'A' || this.loop > 0 || this.pos > 3 || S.comp2Always)) this._comp(ctx, S.comp2[0], S.comp2[1], 'comp2');
    if (S.pad && (kind !== 'A' || S.padAlways || this.pos > 3)) this._comp(ctx, S.pad[0], S.pad[1] || 'pad', 'pad');
    // melody
    const leadInst = (this.loop % 2 === 1 && S.lead2 && kind === 'A' && S.swapLead) ? S.lead2 : S.lead;
    if (kind === 'A') this._melody(ctx, leadInst, 'lead', { final: true });
    else if (kind === 'B') { this._melody(ctx, S.leadB || S.lead2 || S.lead, 'lead', { motif: 'b', up: S.bUp ?? 2, final: false }); if (S.answer) this._answers(ctx, S.answer); }
    else if (kind === 'solo') this._solo(ctx, S.lead2 || S.lead);
    else if (kind === 'break' && S.breakLead !== false) this._melody(ctx, S.breakLead || S.lead2 || S.lead, 'lead', { motif: 'c', sparse: true });
    else if (kind === 'intro' && S.introLead) this._melody(ctx, S.introLead, 'lead', { motif: 'c', sparse: true });
    // ambience
    if (S.fx) this._fx(ctx, S.fx);
    if (S.extra) S.extra(ctx, this);

    ctx.events.sort((a, b) => a.b - b.b);
    return { kind, beats, bpb, events: ctx.events, key };
  }

  _push(ctx, b, d, i, n, v, role, extra) {
    const S = this.spec;
    const fr = b - Math.floor(b);
    let bb = b;
    const sw8 = S.swing || 0, sw16 = S.swing16 || 0;
    if (sw8 && Math.abs(fr - 0.5) < 1e-6) bb += sw8 / 6;
    if (sw16 && (Math.abs(fr - 0.25) < 1e-6 || Math.abs(fr - 0.75) < 1e-6)) bb += sw16 / 12;
    const human = (role === 'drums' || role === 'perc' ? 0.004 : role === 'lead' ? 0.014 : 0.009) * (S.bpm / 60);
    if (bb > 0) bb += (ctx.r() - 0.5) * 2 * human;
    if (role === 'lead' && S.layback) bb += S.layback * (S.bpm / 60);
    const vel = clamp(v * (1 + (ctx.r() - 0.5) * 0.14), 0.05, 1.1);
    const ev = { b: Math.max(0, bb), d, i, n, v: vel, r: role };
    if (extra) Object.assign(ev, extra);
    ctx.events.push(ev);
    return ev;
  }

  // ------------------------------------------------------------ drums
  _drums(ctx, pat, role, ds, fills) {
    const { bars, bpb, r } = ctx;
    const pieces = Object.keys(pat);
    for (let bar = 0; bar < bars; bar++) {
      const isLast = bar === bars - 1;
      const fillNow = fills && ds && ds.fill !== 'none' && isLast && ctx.kind !== 'break';
      for (const piece of pieces) {
        const segs = pat[piece].split('|');
        const s = segs[bar % segs.length];
        const steps = s.length;
        const sb = bpb / steps;
        for (let k = 0; k < steps; k++) {
          const ch = s[k];
          if (ch === '.') continue;
          const pos = k * sb;
          if (fillNow && pos >= bpb - (ds.fill === 'house' ? bpb : ds.fill === 'rock' ? 1 : 2) && piece !== 'kick' && piece !== 'kickHouse' && piece !== 'ride' && piece !== 'hatPedal') {
            if (ds.fill !== 'soft' && ds.fill !== 'timp') continue;
          }
          let v = VEL[ch] || 0.7;
          if (ch === 'o' && r() < 0.25) continue;
          if (ch === '-' && r() < 0.15) continue;
          if (piece === 'timp') {
            const c = ctx.chordAt(bar * bpb + pos);
            this._push(ctx, bar * bpb + pos, 1, 'drum', 'timp', v * 0.9, role, { m: nearestPc(43, c.root, 38, 50) });
            continue;
          }
          this._push(ctx, bar * bpb + pos, sb, 'drum', piece, v, role);
        }
      }
      // random comping (jazz snare / brush accents)
      if (ds && ds.comp && ctx.kind !== 'intro' && !fillNow) {
        const n = Math.floor(r() * (1 + ctx.intensity * 2.5));
        for (let j = 0; j < n; j++) {
          const pos = Math.floor(r() * bpb * 3) / 3;
          this._push(ctx, bar * bpb + pos, 0.3, 'drum', ds.comp === 'snare' ? 'snare' : 'brushTap', 0.3 + r() * 0.35, role);
        }
        if (r() < 0.25) this._push(ctx, bar * bpb + (bpb - 1) + 2 / 3, 0.3, 'drum', 'kickSoft', 0.6, role);
      }
      if (fillNow) this._fill(ctx, ds.fill, bar * bpb);
    }
  }

  _fill(ctx, type, b0) {
    const { bpb, r } = ctx;
    const end = b0 + bpb;
    const P = (b, n, v) => this._push(ctx, b, 0.25, 'drum', n, v, 'drums');
    if (type === 'rock') {
      const toms = ['snareRock', 'snareRock', 'tomHi', 'tomHi', 'tomMid', 'tomMid', 'tomLo', 'tomLo'];
      const n = r() < 0.5 ? 4 : 8;
      for (let k = 0; k < n; k++) P(end - n * 0.25 + k * 0.25, n === 4 ? toms[k * 2] : toms[k], 0.6 + 0.05 * k);
    } else if (type === 'jazz') {
      const n = 3 + Math.floor(r() * 3);
      for (let k = 0; k < n; k++) P(end - n / 3 + k / 3, r() < 0.7 ? 'snare' : 'tomMid', 0.35 + k * 0.08);
      P(end - 1 / 3, 'kickSoft', 0.7);
    } else if (type === 'house') {
      const n = r() < 0.5 ? 8 : 16;
      for (let k = 0; k < n; k++) P(end - 2 + k * (2 / n), 'clap', 0.25 + 0.6 * (k / n));
      this._push(ctx, b0, bpb, 'drum', 'swell', 0.8, 'drums');
    } else if (type === 'latin') {
      for (let k = 0; k < 4; k++) P(end - 1 + k * 0.25, k % 2 ? 'timbale' : 'congaHi', 0.6 + 0.1 * k);
      if (r() < 0.5) P(end - 1.5, 'timbale', 0.6);
    } else if (type === 'soft') {
      if (r() < 0.6) P(end - 0.5, 'tamb', 0.5);
    } else if (type === 'timp') {
      const c = ctx.chordAt(b0);
      for (let k = 0; k < 8; k++) this._push(ctx, end - 1 + k / 8, 0.2, 'drum', 'timp', 0.3 + k * 0.08, 'drums', { m: nearestPc(43, c.root, 38, 50) });
    }
  }

  // ------------------------------------------------------------ bass
  _bass(ctx, inst, patName) {
    if (patName === 'walking' || patName === 'walk2') return this._walking(ctx, inst, patName === 'walk2');
    if (patName === 'acid') return this._acid(ctx, inst);
    const S = this.spec;
    const lo = S.bassLo || (inst === 'subbass' || inst === 'synthbass' ? 28 : 31);
    const hi = lo + 19;
    const pats = BASSPAT[patName] || BASSPAT.folk;
    const { bars, bpb, r, chordAt } = ctx;
    let prevRoot = this.lastBass ?? lo + 7;
    for (let bar = 0; bar < bars; bar++) {
      const pat = pats[(bar + (r() < 0.25 ? 1 : 0)) % pats.length];
      for (const [p, d, sel, v] of pat) {
        if (p >= bpb - 1e-6) continue;
        const b = bar * bpb + p;
        if (b >= ctx.beats) continue;
        const c = chordAt(b);
        // root octave: stay near previous root but inside range
        const root = nearestPc(prevRoot, c.root, lo, lo + 12);
        const nextC = chordAt(c.b + c.d + 0.001);
        let m;
        switch (sel) {
          case 'R': m = root; prevRoot = root; break;
          case 'R-': m = root - 12 >= lo - 5 ? root - 12 : root; break;
          case '5': m = root + (c.ints.includes(6) && !c.ints.includes(7) ? 6 : c.ints.includes(8) ? 8 : 7); break;
          case '3': m = root + (c.ints.includes(3) ? 3 : c.ints.includes(5) && !c.ints.includes(4) ? 5 : 4); break;
          case 'b3': m = root + 3; break;
          case '4': m = root + 5; break;
          case 'b5': m = root + 6; break;
          case '6': m = root + (c.ints.includes(3) ? 9 : 9); break;
          case 'b7': m = root + 10; break;
          case '7': m = root + (c.ints.includes(11) ? 11 : c.ints.includes(10) ? 10 : 12); break;
          case '8': m = root + 12; break;
          case 'N': m = nearestPc(prevRoot, nextC.root, lo, lo + 12); break;
          case 'A': { const nr = nearestPc(prevRoot, nextC.root, lo, lo + 12); m = nr + (r() < 0.5 ? -1 : 1); if (m < lo) m = nr + 1; break; }
          default: m = root;
        }
        while (m > hi) m -= 12;
        while (m < lo) m += 12;
        ctx.push(b, Math.min(d, ctx.beats - b), inst, m, v * (S.bassVel || 1), 'bass');
      }
    }
    this.lastBass = prevRoot;
  }

  _walking(ctx, inst, twoFeel) {
    const { bars, bpb, r, chordAt } = ctx;
    const lo = 28, hi = 50;
    let prev = this.lastBass ?? 36;
    let dir = 1;
    const total = bars * bpb;
    const two = twoFeel && ctx.kind !== 'solo' && ctx.kind !== 'B';
    for (let b = 0; b < total; b += two ? 2 : 1) {
      const c = chordAt(b);
      const nextStart = c.b + c.d;
      const nextC = chordAt(nextStart + 0.001);
      let m;
      if (Math.abs(b - c.b) < 1e-6) {
        m = nearestPc(prev + dir * 2, c.root, lo, hi);
        if (m === prev && r() < 0.6) m = nearestPc(prev + dir * 7, c.root, lo, hi);
      } else if (Math.abs(b + (two ? 2 : 1) - nextStart) < 1e-6 && nextStart < total + 1e-6) {
        const tgt = nearestPc(prev, nextC.root, lo + 1, hi - 1);
        const opts = [tgt - 1, tgt + 1, scaleStep(tgt, -1, c.scale), scaleStep(tgt, 1, c.scale)];
        m = opts.sort((a, bq) => Math.abs(a - prev) - Math.abs(bq - prev))[r() < 0.7 ? 0 : 1];
        if (m === prev) m = opts[2];
      } else {
        const pool = r() < 0.6 ? c.tones : c.scale;
        m = nearestOf(prev + dir * 2, pool, lo, hi, dir);
        if (m === prev) m = scaleStep(prev, dir, c.scale);
      }
      if (m >= hi - 2) dir = -1; else if (m <= lo + 3) dir = 1; else if (r() < 0.2) dir = -dir;
      m = clamp(m, lo, hi);
      ctx.push(b, two ? 1.8 : 0.92, inst, m, (Math.abs(b % bpb) < 1e-6 ? 0.9 : 0.75), 'bass');
      // swing "skip" ghost note
      if (!two && r() < 0.08) ctx.push(b + 2 / 3, 0.3, inst, m, 0.4, 'bass');
      prev = m;
    }
    this.lastBass = prev;
  }

  _acid(ctx, inst) {
    const { bars, bpb, r, chordAt } = ctx;
    // a 16-step acid line regenerated per section, repeated per bar with mutations
    const steps = [];
    const notes = [0, 0, 12, 0, 7, 0, 10, 12, 0, 3, 0, 15, 7, 0, 5, 12];
    for (let k = 0; k < 16; k++) steps.push({ on: r() < 0.72 || k % 4 === 0, n: notes[Math.floor(r() * notes.length)], acc: r() < 0.3, slide: r() < 0.22 });
    for (let bar = 0; bar < bars; bar++) {
      let prevN = null;
      for (let k = 0; k < 16; k++) {
        const s = steps[k];
        if (!s.on) { prevN = null; continue; }
        const b = bar * bpb + k * 0.25;
        const c = chordAt(b);
        const m = nearestPc(36, c.root, 31, 42) + s.n;
        ctx.push(b, s.slide ? 0.3 : 0.18, inst, m, s.acc ? 1 : 0.65, 'bass', s.slide && prevN ? { from: prevN } : null);
        prevN = m;
      }
      if (r() < 0.3) { const k = Math.floor(r() * 16); steps[k].on = !steps[k].on; }
    }
  }

  // ------------------------------------------------------------ comping
  _comp(ctx, inst, pat, slot) {
    const { bars, bpb, r, chordAt, chords } = ctx;
    const S = this.spec;
    const role = slot === 'pad' ? 'pad' : slot === 'comp2' ? 'comp2' : 'comp';
    const vk = slot + inst;
    const R = RANGE;
    const lohi = {
      piano: [50, 74], ep: [50, 72], nylon: [48, 72], steel: [48, 72], jazzgtr: [48, 67], vibes: [55, 79], organ: [50, 74], organGospel: [50, 76],
      organSoft: [50, 74], organRock: [48, 72], strings: [55, 79], stringsMarc: [55, 79], synthpad: [50, 74], choir: [55, 74], brass: [58, 79],
      saxsect: [53, 74], accordion: [55, 76], bandoneon: [52, 74], harp: [48, 84], marimba: [55, 79], synthpluck: [57, 81], mutegtr: [62, 79],
      clav: [57, 76], distgtr: [40, 60], banjo: [55, 76], musicbox: [67, 88], celesta: [64, 86], steelpan: [60, 79], kalimba: [60, 79], glock: [72, 91],
    }[inst] || [52, 74];
    const style = (S.voicing && S.voicing[inst]) || (['ep', 'piano', 'vibes', 'jazzgtr'].includes(inst) && S.jazzy ? 'shell' : 'close');
    const V = (c) => {
      const prev = this.prevVoicing[vk];
      const v = pat === 'strum' || pat === 'pick' || pat === 'calypsoStrum' || pat === 'samba' ? guitarVoice(c, prev, 40, 71) : voice(c, prev, lohi[0], lohi[1], pat === 'power' ? 'power' : style);
      this.prevVoicing[vk] = v;
      return v;
    };
    const vel = S.compVel || 1;
    const P = (b, d, n, v, extra) => { if (b < ctx.beats - 1e-6) ctx.push(b, Math.min(d, ctx.beats - b + 0.5), inst, n, v * vel, role, extra); };
    const block = (b, d, notes, v, roll = 0, up = false) => {
      const arr = up ? notes.slice().reverse() : notes;
      arr.forEach((n, k) => P(b + k * roll, d - k * roll, n, v * (up ? 0.8 : 1) * (1 - k * 0.03)));
    };
    const vcache = new Map();
    const VC = (c) => { if (!vcache.has(c)) vcache.set(c, V(c)); return vcache.get(c); };

    if (pat === 'pad' || pat === 'organHold' || pat === 'epHold') {
      for (const c of chords) {
        if (c.b >= ctx.beats) break;
        const notes = VC(c);
        const v = pat === 'pad' ? 0.55 : 0.6;
        notes.forEach((n) => P(c.b, c.d - 0.05, n, v));
        if (pat === 'epHold' && c.d >= bpb) notes.slice(-2).forEach((n) => P(c.b + 2.5, 1.3, n, 0.35));
      }
      return;
    }
    for (let bar = 0; bar < bars; bar++) {
      const b0 = bar * bpb;
      const at = (p) => chordAt(b0 + p);
      switch (pat) {
        case 'pick': {
          const seq = bpb === 3 ? [0, 2, 3, 4, 3, 2] : [0, 3, 2, 4, 1, 3, 2, 4];
          seq.forEach((idx, k) => {
            const p = k * 0.5; const c = at(p); const notes = VC(c);
            const altBass = k === 4 && notes.length > 1 ? 1 : idx;
            const n = notes[Math.min(altBass, notes.length - 1)];
            P(b0 + p, k % 2 ? 1 : 1.6, n, k % 2 ? 0.5 : 0.65);
          });
          break;
        }
        case 'strum': {
          const rh = bpb === 3 ? [[0, 'D', 0.8], [1, 'D', 0.6], [1.5, 'U', 0.45], [2, 'D', 0.6], [2.5, 'U', 0.45]]
            : (bar % 2 ? [[0, 'D', 0.8], [1, 'D', 0.55], [1.5, 'U', 0.45], [2.5, 'U', 0.5], [3, 'D', 0.6], [3.5, 'U', 0.45]]
              : [[0, 'D', 0.8], [1, 'D', 0.55], [1.5, 'U', 0.45], [2, 'D', 0.65], [2.5, 'U', 0.45], [3, 'D', 0.6], [3.5, 'U', 0.45]]);
          rh.forEach(([p, dirn, v], k) => {
            const c = at(p); const notes = VC(c);
            const nxt = k + 1 < rh.length ? rh[k + 1][0] : bpb;
            const strings = dirn === 'D' ? notes : notes.slice(2);
            block(b0 + p, nxt - p + 0.1, strings, v, 0.022, dirn === 'U');
          });
          break;
        }
        case 'calypsoStrum': case 'samba': {
          const rh = pat === 'samba' ? [[0, 0.6], [0.75, 0.45], [1.5, 0.6], [2, 0.5], [2.75, 0.5], [3.5, 0.6]] : [[0, 0.8], [0.75, 0.5], [1.5, 0.65], [2, 0.5], [2.75, 0.6], [3.5, 0.55]];
          rh.forEach(([p, v], k) => { const c = at(p); const notes = VC(c).slice(2); block(b0 + p, 0.35, notes, v, 0.012, k % 2 === 1); });
          break;
        }
        case 'waltz': {
          for (const p of [1, 2]) { const c = at(p); block(b0 + p, 0.7, VC(c), p === 1 ? 0.55 : 0.45, 0.004); }
          break;
        }
        case 'polka': {
          for (let p = 0.5; p < bpb; p += 1) { const c = at(p); block(b0 + p, 0.35, VC(c), 0.55); }
          break;
        }
        case 'polska': {
          for (const p of [1, 2]) { const c = at(p); block(b0 + p, 0.8, VC(c), p === 2 ? 0.5 : 0.6); }
          break;
        }
        case 'arp6': { // compound-time arpeggio (triplet 8ths)
          const c0 = at(0); const notes = VC(c0); const ext = [...notes, notes[1] + 12, notes[2] + 12];
          const seq = [0, 1, 2, 3, 2, 1];
          for (let k = 0; k < bpb * 3; k++) { const c = at(k / 3); const nn = c === c0 ? ext : VC(c); P(b0 + k / 3, 1.2, nn[seq[k % 6] % nn.length], k % 3 ? 0.42 : 0.6); }
          break;
        }
        case 'harpArp': {
          const c = at(0); const notes = VC(c); const ext = [...notes, ...notes.map((n) => n + 12)];
          const n = bpb * 2;
          for (let k = 0; k < n; k++) { const cc = at(k * 0.5); const ns = cc === c ? ext : VC(cc).concat(VC(cc).map((x) => x + 12)); const idx = bar % 2 ? (ns.length - 1 - (k % ns.length)) : k % ns.length; P(b0 + k * 0.5, 2.5, ns[idx], 0.4 + (k === 0 ? 0.2 : 0)); }
          break;
        }
        case 'bossa': {
          const rh = bar % 2 === 0 ? [0, 1.5, 3] : [1, 2.5];
          rh.forEach((p) => { const c = at(p); block(b0 + p, 0.8, VC(c), 0.55, 0.006); });
          break;
        }
        case 'pompe': {
          for (let p = 0; p < bpb; p++) {
            const c = at(p); const notes = VC(c);
            const acc = p % 2 === 1;
            block(b0 + p, acc ? 0.32 : 0.22, notes, acc ? 0.75 : 0.45, 0.008);
            if (acc && r() < 0.8) block(b0 + p - 1 / 6, 0.1, notes.slice(1), 0.25, 0.005, true);
          }
          break;
        }
        case 'jazzComp': {
          const RH = [[[0, 1.4], [2.5, 1]], [[1.5, 2]], [[0, 0.45], [1.5, 1.5]], [[0, 2.8]], [[2.5, 1.4]], [[0.5, 1], [2, 1]], [[1, 0.45], [2.5, 0.4], [3.5, 0.5]]];
          const rh = bpb === 4 ? RH[Math.floor(r() * RH.length)] : [[0, bpb - 0.2]];
          for (const [p, d] of rh) { const c = at(p + (p === 3.5 ? 0.6 : 0)); block(b0 + p, d, VC(c), 0.45 + r() * 0.2, 0.005); }
          break;
        }
        case 'balladComp': {
          const c = at(0); const notes = VC(c);
          block(b0, bpb, notes, 0.5, 0.03);
          const top = [...notes.slice(1), notes[0] + 12];
          for (let k = 1; k < bpb * 2; k++) { if (r() < 0.55) { const cc = at(k * 0.5); const nn = cc === c ? top : VC(cc); P(b0 + k * 0.5, 1.2, nn[(k * 2) % nn.length], 0.32); } }
          if (bpb === 4 && at(2) !== c) block(b0 + 2, 2, VC(at(2)), 0.45, 0.02);
          break;
        }
        case 'popPiano': {
          for (let p = 0; p < bpb; p += 0.5) { const c = at(p); block(b0 + p, 0.45, VC(c), p % 1 ? 0.35 : (p === 0 ? 0.6 : 0.45)); }
          break;
        }
        case 'freddie': {
          for (let p = 0; p < bpb; p++) { const c = at(p); block(b0 + p, 0.35, VC(c).slice(0, 3), p % 2 ? 0.55 : 0.45, 0.004); }
          break;
        }
        case 'bluesPiano': { // shuffle piano stabs
          const rh = bar % 2 ? [[0, 0.4], [1.5, 0.4], [2.5, 0.4], [3.5, 0.6]] : [[0, 0.6], [1.5, 0.4], [3, 0.4]];
          for (const [p, d] of rh) { const c = at(p); block(b0 + p, d, VC(c), 0.55, 0.004); }
          if (r() < 0.3) { const c = at(2); const nn = VC(c); for (let k = 0; k < 6; k++) P(b0 + 2 + k / 6, 0.15, nn[nn.length - 1 - (k % 2)], 0.4); } // tremolo
          break;
        }
        case 'organShuffle': {
          const c = at(0);
          block(b0, 1.4, VC(c), 0.55);
          block(b0 + 2 - 0.0, 0.4, VC(at(2)), 0.45);
          block(b0 + 3.5, 0.45, VC(at(3.5)), 0.5);
          break;
        }
        case 'power': {
          const sustain = ctx.kind === 'B' && bar % 2 === 0;
          if (sustain) { const c = at(0); block(b0, bpb, VC(c), 0.85, 0.01); break; }
          for (let p = 0; p < bpb; p += 0.5) { const c = at(p); block(b0 + p, 0.3, VC(c), (p % 2 === 0 ? 0.85 : 0.55), 0.004); }
          break;
        }
        case 'boogiePiano': {
          for (let p = 0.5; p < bpb; p += 1) { const c = at(p); block(b0 + p, 0.35, VC(c), 0.5); }
          break;
        }
        case 'stabs': {
          const RH = [[0.5, 1.5, 2.5, 3.5], [0, 0.75, 1.5, 2.5, 3.25], [0.5, 1.25, 2, 2.75, 3.5], [0, 0.75, 1.5, 2.25, 3]];
          const rh = RH[(bar + (r() < 0.3 ? 1 : 0)) % RH.length];
          for (const p of rh) { const c = at(p); block(b0 + p, 0.28, VC(c), 0.55 + (p % 1 === 0 ? 0.1 : 0)); }
          break;
        }
        case 'chordHits': { // sparse syncopated synth/organ chords
          const rh = bar % 2 ? [[1.5, 0.4], [3, 0.9]] : [[0, 1.4], [2.5, 0.4]];
          for (const [p, d] of rh) { const c = at(p); block(b0 + p, d, VC(c), 0.6); }
          break;
        }
        case 'discoGtr': {
          const acc = 'x.xx.xx.x.xxx.x.';
          for (let k = 0; k < 16; k++) { if (acc[k] === '.') continue; const p = k * 0.25; const c = at(p); const nn = VC(c); block(b0 + p, 0.12, nn.slice(-2), k % 4 === 2 ? 0.65 : 0.4, 0.004, k % 2 === 1); }
          break;
        }
        case 'funkClav': {
          const acc = '..x.x.x...x.x..x';
          for (let k = 0; k < 16; k++) { if (acc[k] === '.') continue; const p = k * 0.25; const c = at(p); block(b0 + p, 0.18, VC(c).slice(-3), 0.55 + (k % 4 === 0 ? 0.15 : 0)); }
          break;
        }
        case 'arpSynth': {
          const c0 = at(0); const nn = VC(c0); const ext = [...nn, ...nn.map((x) => x + 12)];
          const order = bar % 2 ? ext.slice().reverse() : ext;
          for (let k = 0; k < bpb * 4; k++) { const c = at(k * 0.25); const ns = c === c0 ? order : VC(c); P(b0 + k * 0.25, 0.22, ns[k % ns.length], k % 4 === 0 ? 0.65 : 0.4); }
          break;
        }
        case 'montuno': {
          const rh = bar % 2 === 0 ? [0, 1, 1.5, 2.5, 3.5] : [0.5, 1.5, 2, 3, 3.5];
          rh.forEach((p, k) => {
            const ant = p === 3.5 ? 0.6 : 0; // anticipate the next chord
            const c = at(p + ant); const nn = VC(c);
            const top = nn[(k + bar) % nn.length];
            const t = top < lohi[0] + 7 ? top + 12 : top;
            P(b0 + p, 0.4, t, 0.6); P(b0 + p, 0.4, t - 12, 0.5);
            if (k % 2 === 0) P(b0 + p, 0.4, nn[(k + 2) % nn.length], 0.45);
          });
          break;
        }
        case 'offbeat': {
          for (let p = 0.5; p < bpb; p += 1) { const c = at(p); block(b0 + p, 0.3, VC(c), 0.5, 0.006); }
          break;
        }
        case 'chacha': {
          for (const p of [1, 2, 3, 3.5]) { const c = at(p); block(b0 + p, 0.3, VC(c), p === 1 ? 0.6 : 0.5); }
          break;
        }
        case 'brassHits': {
          const RH = [[[1.5, 0.4], [3.5, 0.6]], [[0, 0.3], [2.5, 0.8]], [[3.5, 0.5]], [[1, 0.3], [1.5, 0.3], [3, 0.8]]];
          const rh = RH[Math.floor(r() * RH.length)];
          for (const [p, d] of rh) { const c = at(Math.min(bpb - 0.01, p + (p === 3.5 ? 0.6 : 0))); block(b0 + p, d, VC(c), 0.7 + r() * 0.2); }
          break;
        }
        case 'marcato': {
          const rh = bar % 4 === 3 ? [[0, 0.3, 1], [0.75, 0.2, 0.7], [1, 0.3, 0.8], [2, 0.3, 1], [3, 0.3, 0.8]] : [[0, 0.3, 1], [1, 0.3, 0.75], [2, 0.3, 0.9], [3, 0.3, 0.75]];
          for (const [p, d, v] of rh) { const c = at(p); block(b0 + p, d, VC(c), v * 0.75); }
          if (bar % 2 === 1) { const c = at(3.5); const nn = VC(c); P(b0 + 3.5, 0.2, nn[nn.length - 1], 0.6); P(b0 + 3.75, 0.2, nn[nn.length - 2], 0.6); }
          break;
        }
        case 'tremolo': {
          const c = at(0); const nn = VC(c);
          for (let k = 0; k < bpb * 4; k++) { const cc = at(k * 0.25); const ns = cc === c ? nn : VC(cc); ns.forEach((n) => P(b0 + k * 0.25, 0.2, n, 0.3 + 0.25 * ((k % 4) === 0))); }
          break;
        }
        case 'epPulse': {
          for (let p = 0; p < bpb; p += 1) { const c = at(p); block(b0 + p, 0.9, VC(c), p ? 0.38 : 0.5); }
          break;
        }
        default: { const c = at(0); block(b0, bpb, VC(c), 0.5); }
      }
    }
  }

  // ------------------------------------------------------------ melody
  _range(inst) {
    const rg = this.spec.leadRange || RANGE[inst] || [60, 84];
    return rg;
  }

  _melody(ctx, inst, role, { motif = 'a', up = 0, final = true, sparse = false } = {}) {
    const { bars, bpb, r, chordAt } = ctx;
    const S = this.spec;
    const [lo0, hi0] = this._range(inst);
    const mid = Math.round((lo0 + hi0) / 2) + (up || 0);
    const lo = Math.max(lo0, mid - 9), hi = Math.min(hi0, mid + 10); // comfortable singing register
    const mb = this._motifBeats();
    const units = Math.floor((bars * bpb) / mb);
    const M = this.motifs;
    const varAmt = 0.15 + 0.1 * Math.min(3, this.loop) + (ctx.kind === 'B' ? 0.1 : 0);
    const plans = [['a', 'a2', 'b', 'c'], ['a', 'b', 'a', 'c'], ['a', 'a2', 'a', 'c'], ['a', 'b', 'b2', 'c']];
    const plan = plans[(this.count + (S.seed || 0)) % plans.length];
    const center = mid;
    let cur = this.lastLead && ctx.kind !== 'intro' ? clamp(this.lastLead, lo + 3, hi - 3) : center;
    const scaleOverride = S.scale === 'blues' ? BLUES.map((x) => (x + ctx.key) % 12) : S.scale === 'pent' ? MAJPENT.map((x) => (x + ctx.key) % 12) : null;
    const primary = motif === 'b' ? M.b : motif === 'c' ? M.c : M.a;
    const secondary = motif === 'b' ? M.a : M.b;
    let seqShift = 0;
    let repeats = 0;
    let lastEnd = 0;
    for (let u = 0; u < units; u++) {
      const slot = plan[u % 4];
      const phraseEnd = u % 4 === 3;
      const sectionEnd = u === units - 1;
      if (sparse && u % 2 === 1) continue;
      let m;
      if (slot === 'a') m = this._mutate(primary, r, varAmt * 0.6);
      else if (slot === 'a2') { m = this._mutate(primary, r, varAmt); seqShift = r() < 0.5 ? 1 : -1; }
      else if (slot === 'b') m = this._mutate(secondary, r, varAmt);
      else if (slot === 'b2') m = this._mutate(secondary, r, varAmt * 1.5);
      else m = primary;
      const ub = u * mb;
      const notes = [];
      if (slot === 'c') {
        // cadence: first part of the motif, then a long resolving note
        const half = mb / 2;
        for (const n of m.rhythm) if (n.p < half - 0.01) notes.push({ p: n.p, d: Math.min(n.d, half - n.p), s: m.steps[m.rhythm.indexOf(n)] });
        notes.push({ p: half, d: half - 0.15, s: 0, cad: true });
      } else m.rhythm.forEach((n, k) => notes.push({ p: n.p, d: n.d, s: m.steps[k] }));
      notes.forEach((n, k) => {
        const b = ub + n.p;
        if (b >= ctx.beats - 0.01) return;
        const c = chordAt(b);
        const tones = c.tones;
        const scale = scaleOverride || c.scale;
        const strong = Math.abs(n.p - Math.round(n.p)) < 1e-6 && (Math.round(n.p) % (bpb >= 4 ? 2 : 1) === 0 || n.d >= 1);
        let m2;
        if (n.cad) {
          const tgt = (final && phraseEnd && (sectionEnd || r() < 0.5)) ? [c.root] : [tones[1] ?? c.root, tones[2] ?? c.root];
          m2 = nearestOf(cur, tgt, lo, hi);
        } else if (k === 0) {
          const t0 = cur + (m.start + seqShift * (slot === 'a2' ? 1 : 0)) * 2;
          m2 = nearestOf(t0, tones, lo, hi);
        } else {
          // register gravity: drift back towards the middle of the range
          if ((cur < center - 6 && n.s < 0) || (cur > center + 6 && n.s > 0)) { if (r() < 0.65) n.s = -n.s; }
          m2 = scaleStep(cur, n.s, scale);
          if (strong) m2 = nearestOf(m2, tones, lo, hi, n.s > 0 && m2 > cur ? 1 : n.s < 0 && m2 < cur ? -1 : 0) ?? m2;
          if (strong && n.s !== 0 && m2 === cur) m2 = nearestOf(cur + n.s, tones, lo, hi, n.s > 0 ? 1 : -1);
          if (m2 === cur && repeats >= 1 && n.s === 0) m2 = scaleStep(cur, ctx.r() < 0.5 ? 1 : -1, scale);
        }
        // keep inside range by reflecting
        if (m2 > hi) m2 = nearestOf(m2 - 12 < lo ? hi - 2 : m2 - 12, tones, lo, hi);
        if (m2 < lo) m2 = nearestOf(m2 + 12 > hi ? lo + 2 : m2 + 12, tones, lo, hi);
        // ornaments
        const extra = {};
        if (S.bends && !strong && r() < 0.25) extra.bend = 1;
        if (S.grace && n.d >= 0.75 && r() < 0.18 && b > 0.2 && b - 0.1 >= lastEnd - 0.02) ctx.push(b - 0.08, 0.08, inst, scaleStep(m2, 1, scale), 0.45, role);
        if (S.chromatic && strong && n.d >= 0.5 && r() < 0.3 && b > 0.5 && b - 0.5 >= lastEnd - 0.01) ctx.push(b - 0.5, 0.45, inst, m2 + (r() < 0.7 ? -1 : 1), 0.55, role);
        const prevN = cur;
        repeats = m2 === cur ? repeats + 1 : 0;
        const art = S.legato ? 0.98 : 0.9;
        const vel = (strong ? 0.78 : 0.64) + (n.cad ? 0.05 : 0) + (ctx.kind === 'B' ? 0.05 : 0);
        ctx.push(b, n.d * art, inst, m2, vel * (S.leadVel || 1), role, (S.glide ? { from: prevN, ...extra } : extra));
        lastEnd = b + n.d;
        cur = m2;
      });
    }
    this.lastLead = cur;
  }

  /** Improvised solo: chord-tone targeted lines with approach notes, phrases and rests. */
  _solo(ctx, inst) {
    const { bars, bpb, r, chordAt } = ctx;
    const S = this.spec;
    const [lo, hi] = this._range(inst);
    let cur = this.lastLead ? clamp(this.lastLead, lo + 4, hi - 4) : Math.round((lo + hi) / 2);
    const total = bars * bpb;
    const grid = S.cells === 'sixteenth' ? 0.25 : S.cells === 'triplet' ? 1 / 3 : 0.5;
    const scaleOverride = S.scale === 'blues' ? BLUES.map((x) => (x + ctx.key) % 12) : null;
    let b = 0;
    let dir = r() < 0.5 ? 1 : -1;
    while (b < total - 0.5) {
      // phrase: 1–3 beats of rest, then a run of 4–12 notes, ends on a longer chord tone
      const rest = (r() < 0.5 ? 1 : 2) * (r() < 0.3 ? 0.5 : 1);
      b += rest;
      const len = 4 + Math.floor(r() * (6 + 6 * ctx.intensity));
      for (let k = 0; k < len && b < total - 0.25; k++) {
        const c = chordAt(b);
        const scale = scaleOverride || c.scale;
        const onBeat = Math.abs(b - Math.round(b)) < 1e-6;
        let m;
        if (onBeat) m = nearestOf(cur + dir, c.tones, lo, hi);
        else if (r() < 0.12) m = cur + (r() < 0.5 ? 3 : 4) * dir;
        else m = scaleStep(cur, dir, scale);
        if (m >= hi - 1) dir = -1; else if (m <= lo + 1) dir = 1; else if (r() < 0.22) dir = -dir;
        m = clamp(m, lo, hi);
        const last = k === len - 1;
        const d = last ? Math.min(1 + Math.floor(r() * 2), total - b) : grid;
        const extra = S.bends && r() < 0.15 ? { bend: 1 } : null;
        ctx.push(b, d * (last ? 0.95 : 0.9), inst, last ? nearestOf(m, c.tones, lo, hi) : m, onBeat ? 0.78 : 0.62, 'lead', extra);
        cur = m;
        b += d;
      }
    }
    this.lastLead = cur;
  }

  /** call & response fills from a second instrument while the lead holds. */
  _answers(ctx, inst) {
    const { bars, bpb, r, chordAt } = ctx;
    const [lo, hi] = this._range(inst);
    for (let bar = 3; bar < bars; bar += 4) {
      const b0 = bar * bpb + bpb / 2;
      let cur = Math.round((lo + hi) / 2);
      const n = 3 + Math.floor(r() * 2);
      for (let k = 0; k < n; k++) {
        const b = b0 + k * 0.5;
        if (b >= ctx.beats - 0.2) break;
        const c = chordAt(b);
        cur = k === 0 ? nearestOf(cur, c.tones, lo, hi) : scaleStep(cur, r() < 0.6 ? 1 : -1, c.scale);
        ctx.push(b, 0.45, inst, cur, 0.6, 'lead');
      }
    }
  }

  // ------------------------------------------------------------ ambience
  _fx(ctx, fx) {
    const { beats, r } = ctx;
    const spb = 60 / this.spec.bpm;
    if (fx === 'birds') {
      let b = r() * 4;
      while (b < beats) {
        this._push(ctx, b, 2, 'drum', 'bird' + (1 + Math.floor(r() * 5)), 0.35 + r() * 0.4, 'fx', { pr: 0.9 + r() * 0.25, pan: r() * 1.6 - 0.8 });
        b += (2.5 + r() * 6) / spb / 1.6;
      }
    } else if (fx === 'vinyl') {
      for (let b = 0; b < beats; b += Math.max(1, Math.round(3.8 / spb))) this._push(ctx, b, 4, 'drum', 'vinyl', 0.8, 'fx');
    } else if (fx === 'rain') {
      for (let b = 0; b < beats; b += Math.max(1, Math.round(4.5 / spb))) this._push(ctx, b, 4, 'drum', 'rain', 0.8, 'fx');
    } else if (fx === 'crowd') {
      for (let b = 0; b < beats; b += Math.max(1, Math.round(4.5 / spb))) this._push(ctx, b, 4, 'drum', 'crowd', 0.6, 'fx');
    } else if (fx === 'waves') {
      for (let b = 0; b < beats; b += Math.max(1, Math.round(5.5 / spb))) this._push(ctx, b, 6, 'drum', 'waves', 0.7, 'fx');
    }
  }
}
