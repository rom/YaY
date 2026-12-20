// Thin wrapper around the procedural audio modules: loads them lazily, starts
// the AudioContext on the first user gesture and keeps volumes in sync with
// the settings. Every call is safe before init and if audio is unavailable.

import * as S from './settings.js';

let A = null, M = null, X = null, started = false, wanted = null;

export async function loadAudio() {
  try {
    [A, M, X] = await Promise.all([import('./audio/engine.js'), import('./audio/music.js'), import('./audio/sfx.js')]);
  } catch (e) { console.warn('audio unavailable', e); }
}

export function unlock() {
  if (started || !A) return;
  try {
    A.audio.init();
    started = true;
    applyVolumes();
    if (wanted !== null) M.playTrack(wanted);
  } catch (e) { console.warn(e); }
}

export function applyVolumes() {
  if (!A || !started) return;
  try {
    A.audio.setVolume('music', S.get('music'));
    A.audio.setVolume('sfx', S.get('sfx'));
    A.audio.mute(!!S.get('muted'));
  } catch (e) { console.warn(e); }
}

export function sfx(name, opts) { if (X && started) { try { X.sfx(name, opts); } catch (e) { /* ignore */ } } }
export function music(index) {
  wanted = index;
  if (M && started) { try { M.playTrack(index); } catch (e) { console.warn(e); } }
}
export function stopMusic() { wanted = null; if (M && started) { try { M.stopMusic(); } catch (e) { /* ignore */ } } }
export function intensity(x) { if (M && started && M.setIntensity) { try { M.setIntensity(x); } catch (e) { /* ignore */ } } }
export function suspend(on) { if (A && started) { try { on ? A.audio.suspend() : A.audio.resume(); } catch (e) { /* ignore */ } } }
export function trackName(i) { try { return M && M.TRACKS[i] ? M.TRACKS[i].name : null; } catch { return null; } }

export const TRACK = { MENU: 40, DEMO: 41, VICTORY: 42, FINALE: 43 };
for (const ev of ['pointerdown', 'keydown', 'touchend']) window.addEventListener(ev, unlock, { capture: true });
document.addEventListener('visibilitychange', () => suspend(document.hidden));
S.onChange((k) => { if (k === 'music' || k === 'sfx' || k === 'muted' || k === '*') applyVolumes(); });
