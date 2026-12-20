// Keyboard and gamepad input mapped to game actions through the configurable
// bindings in settings.js. Handlers are a stack: the topmost screen (menu,
// dialog, game) gets the action first.

import { actionFor } from './settings.js';

const stack = [];
let capture = null; // key-binding capture callback
let lastInput = performance.now();

export function pushHandler(fn) { stack.push(fn); return () => { const i = stack.indexOf(fn); if (i >= 0) stack.splice(i, 1); }; }
export function captureNextKey(fn) { capture = fn; }
export function idleSeconds() { return (performance.now() - lastInput) / 1000; }
export function touchInput() { lastInput = performance.now(); }

function dispatch(action, ev) {
  for (let i = stack.length - 1; i >= 0; i--) {
    const r = stack[i](action, ev);
    if (r !== false) return true; // handled (or blocked) by this layer
  }
  return false;
}

window.addEventListener('keydown', (e) => {
  lastInput = performance.now();
  if (capture) {
    e.preventDefault();
    const fn = capture; capture = null;
    fn(e.code === 'Escape' ? null : e.code);
    return;
  }
  const t = e.target;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT') && e.code !== 'Escape' && e.code !== 'Tab') return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const action = actionFor(e.code);
  if (!action) return;
  if (dispatch(action, e)) e.preventDefault();
});
for (const ev of ['pointerdown', 'wheel', 'touchstart']) window.addEventListener(ev, () => { lastInput = performance.now(); }, { passive: true });

// --- gamepad (standard mapping) ------------------------------------------------
const PAD = { 0: 'roll', 1: 'hold', 2: 'extraRoll', 3: 'view', 9: 'pause', 8: 'scorecard', 12: 'up', 13: 'down', 14: 'left', 15: 'right', 4: 'nudgeDown', 5: 'nudgeUp', 6: 'switchFocus', 7: 'confirm' };
const prev = {};
let repeatAt = {};
export let gamepadEnabled = true;
export function setGamepad(on) { gamepadEnabled = on; }

function pollPads() {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  const now = performance.now();
  for (const p of pads) {
    if (!p || p.mapping !== 'standard' || !gamepadEnabled) continue;
    const ax = p.axes[0] || 0, ay = p.axes[1] || 0;
    const virt = { 14: ax < -0.5, 15: ax > 0.5, 12: ay < -0.5, 13: ay > 0.5 };
    for (const b in PAD) {
      const down = (p.buttons[b] && p.buttons[b].pressed) || virt[b];
      const k = p.index + ':' + b;
      if (down && !prev[k]) { lastInput = now; dispatch(PAD[b], null); repeatAt[k] = now + 380; }
      else if (down && b >= 12 && now > repeatAt[k]) { dispatch(PAD[b], null); repeatAt[k] = now + 120; }
      prev[k] = down;
    }
  }
  requestAnimationFrame(pollPads);
}
requestAnimationFrame(pollPads);
