// YaY dev preview: every roster character in every pose + cinematic player.
// URL params: ?mode=poses|chars&id=<id>&pose=<pose>&framing=seated|full&cine=<kind>&t=<seek seconds>&lang=sv&portraits=1&nogrid=1
// SPDX-License-Identifier: GPL-3.0-or-later
import { ROSTER, POSE_NAMES, createActor, portrait, getQuote, getInfo, PLAYER_AVATARS } from '../js/art/characters.js';
import { playCinematic } from '../js/art/cinematics.js';

const Q = new URLSearchParams(location.search);
const $ = (s) => document.querySelector(s);
const mode = $('#mode'), charSel = $('#charSel'), poseSel = $('#poseSel'), framingSel = $('#framing');
for (const r of ROSTER) charSel.add(new Option(`${r.boss ? '★ ' : ''}${r.name}`, r.id));
for (const p of POSE_NAMES) poseSel.add(new Option(p, p));
mode.value = Q.get('mode') || 'poses';
charSel.value = Q.get('id') || 'lisa';
poseSel.value = Q.get('pose') || 'idle';
framingSel.value = Q.get('framing') || 'seated';
const lang = Q.get('lang') || 'en';

// ---------------------------------------------------------------- live stage
const stage = $('#stage');
const sctx = stage.getContext('2d');
let stageActors = [];
function setupStage() {
  const id = charSel.value;
  const fr = framingSel.value;
  stageActors = [createActor(id)];
  if (Q.get('trio')) stageActors = Q.get('trio').split(',').map((x) => createActor(x));
  for (const a of stageActors) a.setPose(poseSel.value, { loop: true });
  const info = getInfo(id);
  $('#info').innerHTML = '';
  const h2 = document.createElement('h2'); h2.textContent = info.name; $('#info').append(h2);
  const t = document.createElement('p'); t.innerHTML = `<b>${info.title[lang]}</b><br>${info.bio[lang]}<br><i>home: ${info.home}</i>`; $('#info').append(t);
  for (const ev of ['greet', 'win', 'lose', 'yatzy', 'goodRoll', 'badRoll', 'taunt', 'scratch', 'boss']) {
    const q = document.createElement('div'); q.textContent = `${ev}: ${getQuote(id, ev, lang)}`; $('#info').append(q);
  }
  for (const s of [48, 96, 160]) $('#info').append(portrait(id, s));
  stage.dataset.framing = fr;
}
function resizeStage() {
  const dpr = Math.min(2, devicePixelRatio || 1);
  stage.width = stage.clientWidth * dpr; stage.height = stage.clientHeight * dpr;
}
let last = performance.now();
const seekT = Q.get('t') ? parseFloat(Q.get('t')) : null;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const dpr = stage.width / stage.clientWidth;
  const W = stage.clientWidth, H = stage.clientHeight;
  sctx.setTransform(1, 0, 0, 1, 0, 0); sctx.clearRect(0, 0, stage.width, stage.height);
  sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const fr = framingSel.value;
  const n = stageActors.length;
  stageActors.forEach((a, i) => {
    a.update(dt);
    const x = W * (i + 0.5) / n;
    if (fr === 'full') a.draw(sctx, x, H * 0.97, H * 0.62, { framing: 'full', facing: Q.get('facing') === '-1' ? -1 : 1 });
    else a.draw(sctx, x, (Q.get('scale') ? H * 0.42 + 0.36 * H * (n > 1 ? 0.95 : 1.05) * +Q.get('scale') : H * 0.85), H * (n > 1 ? 0.95 : 1.05) * (+Q.get('scale') || 1), { framing: 'seated', highlight: i === 0 && n > 1 });
  });
  if (fr === 'seated' && !Q.get('scale')) { // fake table edge
    const g = sctx.createLinearGradient(0, H * 0.83, 0, H);
    g.addColorStop(0, '#6a3a1e'); g.addColorStop(0.08, '#2a6a3a'); g.addColorStop(1, '#14402a');
    sctx.fillStyle = g; sctx.fillRect(0, H * 0.83, W, H * 0.17);
  }
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- static grid
function buildGrid() {
  const grid = $('#grid');
  grid.innerHTML = '';
  if (Q.get('nogrid')) return;
  const fr = framingSel.value;
  const items = mode.value === 'poses' ? POSE_NAMES.map((p) => [charSel.value, p]) : ROSTER.map((r) => [r.id, poseSel.value]);
  const cw = Q.get('cell') ? +Q.get('cell') : 170;
  grid.style.gridTemplateColumns = `repeat(auto-fill, minmax(${cw}px, 1fr))`;
  const dpr = Math.min(2, devicePixelRatio || 1);
  for (const [id, pose] of items) {
    const cell = document.createElement('div'); cell.className = 'cell';
    const c = document.createElement('canvas');
    const w = cw, h = Math.round(cw * (fr === 'full' ? 1.6 : 1.1));
    c.width = w * dpr; c.height = h * dpr; c.style.aspectRatio = `${w}/${h}`;
    const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const a = createActor(id);
    a.setPose(pose, { loop: true, blend: 0 });
    a.rig.blinkT = 99;
    for (let i = 0; i < 18; i++) a.update(1 / 30);
    if (fr === 'full') a.draw(g, w / 2, h * 0.97, h * 0.66, { framing: 'full' });
    else a.draw(g, w / 2, h * 0.97, h * 1.25, { framing: 'seated' });
    const lab = document.createElement('span'); lab.textContent = mode.value === 'poses' ? pose : getInfo(id).name;
    cell.append(c, lab);
    cell.addEventListener('click', () => { charSel.value = id; poseSel.value = pose; setupStage(); });
    grid.append(cell);
  }
}
function buildPortraits() {
  const box = $('#portraits'); box.innerHTML = '';
  if (!Q.get('portraits')) return;
  for (const r of ROSTER) box.append(portrait(r.id, +(Q.get('psize') || 88)));
}

// ---------------------------------------------------------------- cinematics
const cineCanvas = $('#cine');
let current = null;
function play(kind) {
  cineCanvas.classList.add('on');
  const info = getInfo(charSel.value);
  const boss = { 10: 'baroness', 20: 'snakeeyes', 30: 'kingpin', 40: 'yatzimaster' };
  const level = +(Q.get('level') || (kind === 'bossIntro' ? 20 : 7));
  const opts = {
    canvas: cineCanvas, lang, level, difficulty: 'normal', score: 287, xp: 120, playerName: 'Player',
    sceneId: Q.get('scene') || (kind === 'bossIntro' ? getInfo(boss[level] || 'snakeeyes').home : info.home),
    characters: Q.get('chars') ? Q.get('chars').split(',') : kind === 'bossIntro' ? [boss[level] || 'snakeeyes'] : [charSel.value],
    sfx: (n) => console.log('sfx', n),
  };
  if (seekT != null) { opts.seek = seekT; opts.freeze = !!Q.get('freeze'); }
  current = playCinematic(kind, opts);
  current.done.then(() => { cineCanvas.classList.remove('on'); current = null; });
}
for (const k of ['intro', 'levelIntro', 'bossIntro', 'victory', 'defeat', 'yatzy', 'finale']) {
  const b = document.createElement('button'); b.textContent = k; b.addEventListener('click', () => play(k));
  $('#cineBtns').append(b);
}
cineCanvas.addEventListener('pointerdown', () => current && current.skip());
addEventListener('keydown', () => current && current.skip());

mode.addEventListener('change', buildGrid);
charSel.addEventListener('change', () => { setupStage(); buildGrid(); });
poseSel.addEventListener('change', () => { setupStage(); if (mode.value === 'chars') buildGrid(); });
framingSel.addEventListener('change', () => { setupStage(); buildGrid(); });
addEventListener('resize', resizeStage);
resizeStage(); setupStage(); buildGrid(); buildPortraits();
requestAnimationFrame(frame);
if (Q.get('cine')) play(Q.get('cine'));
window.__ready = true;
console.log('avatars', PLAYER_AVATARS.join(','));
