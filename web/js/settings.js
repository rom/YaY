// Settings: defaults (from the server's /api/config), stored per browser in
// localStorage. Also the action → key bindings and the UI colour themes.

import { LANGS } from './i18n.js';

const KEY = 'yay.settings.v1';

export const ACTIONS = [
  'roll', 'confirm', 'hold', 'left', 'right', 'up', 'down', 'switchFocus',
  'hold1', 'hold2', 'hold3', 'hold4', 'hold5', 'hold6',
  'extraRoll', 'nudgeUp', 'nudgeDown', 'hint', 'view', 'help', 'mute', 'pause', 'scorecard',
];

export const DEFAULT_KEYS = {
  roll: ['Space', 'KeyR'],
  confirm: ['Enter', 'NumpadEnter'],
  hold: ['KeyH'],
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  up: ['ArrowUp', 'KeyW'],
  down: ['ArrowDown', 'KeyS'],
  switchFocus: ['Tab'],
  hold1: ['Digit1', 'Numpad1'], hold2: ['Digit2', 'Numpad2'], hold3: ['Digit3', 'Numpad3'],
  hold4: ['Digit4', 'Numpad4'], hold5: ['Digit5', 'Numpad5'], hold6: ['Digit6', 'Numpad6'],
  extraRoll: ['KeyE'],
  nudgeUp: ['Equal', 'NumpadAdd'],
  nudgeDown: ['Minus', 'NumpadSubtract'],
  hint: ['KeyQ'],
  view: ['KeyV'],
  help: ['F1', 'Slash'],
  mute: ['KeyM'],
  pause: ['Escape', 'KeyP'],
  scorecard: ['KeyC'],
};

export const THEMES = {
  classic: { name: { en: 'Classic score pad', sv: 'Klassiskt protokoll' } },
  midnight: { name: { en: 'Midnight', sv: 'Midnatt' } },
  neon: { name: { en: 'Neon', sv: 'Neon' } },
  wood: { name: { en: 'Oak & brass', sv: 'Ek och mässing' } },
  pastel: { name: { en: 'Pastel', sv: 'Pastell' } },
  contrast: { name: { en: 'High contrast', sv: 'Hög kontrast' } },
};

export const FELTS = {
  scene: { en: 'Match the venue', sv: 'Som lokalen' },
  green: { en: 'Casino green', sv: 'Kasinogrön' },
  blue: { en: 'Royal blue', sv: 'Kungsblå' },
  red: { en: 'Burgundy', sv: 'Vinröd' },
  black: { en: 'Black', sv: 'Svart' },
  purple: { en: 'Purple', sv: 'Lila' },
};
export const FELT_COLORS = { green: '#1f6b3f', blue: '#1d3f86', red: '#6e1426', black: '#1c1c22', purple: '#4a2470' };

export const DEFAULTS = {
  lang: '',
  name: '',
  avatar: '',
  difficulty: 'normal',
  ruleset: 'yatzy',
  view: '2d',
  theme: 'classic',
  diceSkin: 'ivory',
  numbers: false,
  felt: 'scene',
  speed: 1,
  hints: 'auto', // auto = on for super easy and easy
  music: 0.6,
  sfx: 0.85,
  muted: false,
  reducedMotion: false,
  quality: 'high',
  cinematics: true,
  attract: 60,
  bubbles: true,
  keys: {},
};

let state = { ...DEFAULTS };
let autoLang = false; // true while the language follows the browser; it is then not saved
const listeners = [];

export function initSettings(serverCfg = {}) {
  const fromServer = {};
  if (serverCfg.difficulty) fromServer.difficulty = serverCfg.difficulty;
  if (serverCfg.ruleset) fromServer.ruleset = serverCfg.ruleset;
  if (serverCfg.view) fromServer.view = serverCfg.view;
  if (serverCfg.theme) fromServer.theme = serverCfg.theme;
  const vol = (v) => (v > 1 ? v / 100 : v);
  if (typeof serverCfg.musicVolume === 'number') fromServer.music = vol(serverCfg.musicVolume);
  if (typeof serverCfg.sfxVolume === 'number') fromServer.sfx = vol(serverCfg.sfxVolume);
  if (typeof serverCfg.attractSeconds === 'number') fromServer.attract = serverCfg.attractSeconds;
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { saved = {}; }
  state = { ...DEFAULTS, ...fromServer, ...saved };
  autoLang = !LANGS[state.lang];
  if (autoLang) {
    const nav = (navigator.languages || [navigator.language || '']).map((l) => l.slice(0, 2).toLowerCase());
    state.lang = nav.find((l) => LANGS[l]) || serverCfg.lang || 'en';
  }
  if (!THEMES[state.theme]) state.theme = 'classic';
  return state;
}

export function get(k) { return state[k]; }
export function all() { return state; }

function save() {
  localStorage.setItem(KEY, JSON.stringify(autoLang ? { ...state, lang: '' } : state));
}

export function set(k, v) {
  state[k] = v;
  if (k === 'lang') autoLang = false;
  try { save(); } catch { /* private mode */ }
  for (const fn of listeners) fn(k, v);
}

export function onChange(fn) { listeners.push(fn); }

export function reset() {
  const keep = { name: state.name, avatar: state.avatar };
  state = { ...DEFAULTS, ...keep, lang: state.lang };
  try { save(); } catch { /* ignore */ }
  for (const fn of listeners) fn('*', null);
}

export function keysFor(action) { return (state.keys && state.keys[action]) || DEFAULT_KEYS[action] || []; }

export function bindKey(action, slot, code) {
  const keys = { ...(state.keys || {}) };
  // a key can only do one thing: remove it elsewhere
  for (const a of ACTIONS) {
    const list = (keys[a] || DEFAULT_KEYS[a] || []).slice();
    const i = list.indexOf(code);
    if (i >= 0 && !(a === action && i === slot)) { list.splice(i, 1); keys[a] = list; }
  }
  const mine = (keys[action] || DEFAULT_KEYS[action] || []).slice();
  mine[slot] = code;
  keys[action] = mine.filter(Boolean);
  set('keys', keys);
}

export function actionFor(code) {
  for (const a of ACTIONS) if (keysFor(a).includes(code)) return a;
  return null;
}

export function keyLabel(code) {
  if (!code) return '—';
  const m = { Space: 'Space', ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Escape: 'Esc', Equal: '+', Minus: '−',
    Slash: '?', NumpadAdd: 'Num +', NumpadSubtract: 'Num −', NumpadEnter: 'Num Enter', Enter: 'Enter', Tab: 'Tab' };
  if (m[code]) return m[code];
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (/^Numpad\d$/.test(code)) return 'Num ' + code.slice(6);
  return code;
}

/** Pixel ratio for canvases, by quality and screen size (4K TVs stay fast). */
export function renderScale(w, h) {
  const dpr = window.devicePixelRatio || 1;
  const q = state.quality;
  const cap = q === 'low' ? 1 : q === 'medium' ? 1.5 : 2;
  const maxPixels = q === 'low' ? 1920 * 1080 : q === 'medium' ? 2560 * 1440 : 3840 * 2160;
  let s = Math.min(dpr, cap);
  if (w * h * s * s > maxPixels) s = Math.sqrt(maxPixels / (w * h));
  return Math.max(0.5, s);
}
