// Integration with the Arcade launcher (github.com/rom/arcadelauncher).
//
// The launcher shows the game in an iframe and injects /__arcade/bridge.js,
// which maps keys and gamepads, notices a submitted score (POST /api/scores)
// and lets the player hold Esc to leave. On top of that YaY offers an
// explicit "Exit to arcade" menu entry that posts the same `exit` message the
// bridge sends, so leaving is one click too. In arcade mode the long intro
// film is shortened and the title screen gets the exit button.

let mode = 'auto';

export function setArcadeMode(m) { mode = m || 'auto'; }

/** True inside the launcher (or forced with -arcade-mode on / ?arcade=1). */
export function inArcade() {
  if (mode === 'off') return false;
  if (mode === 'on') return true;
  if (new URLSearchParams(location.search).has('arcade')) return true;
  try { return window.parent !== window; } catch { return true; }
}

/** Ask the launcher to take over again. Returns false when not framed. */
export function exitToArcade() {
  if (window.parent === window) return false;
  // the launcher checks event.origin against the game's origin; the message
  // carries no secret, so the target origin can stay '*'
  window.parent.postMessage({ source: 'arcade-bridge', game: 'yay', type: 'exit', reason: 'menu' }, '*');
  return true;
}
