// Dev page for the dice renderers (2D and 3D).
import { DiceSim } from '../js/render/dicesim.js';
import { Dice2D } from '../js/render/dice2d.js';
import { DICE_SKINS } from '../js/render/diceskins.js';

const cv = document.getElementById('c');
const ctx = cv.getContext('2d');
let sim = new DiceSim(5);
let r2 = new Dice2D(sim);
let r3 = null;
const sel = document.getElementById('skin');
for (const id in DICE_SKINS) sel.add(new Option(DICE_SKINS[id].name.en, id));
sel.onchange = () => { r2.skinId = sel.value; if (r3) r3.setSkin(sel.value); };
document.getElementById('num').onchange = (e) => { r2.numbers = e.target.checked; if (r3) r3.setNumbers(e.target.checked); };
document.getElementById('n').onchange = (e) => { sim = new DiceSim(+e.target.value); r2 = new Dice2D(sim); if (r3) r3.setSim(sim); resize(); };
document.getElementById('three').onchange = async (e) => {
  if (e.target.checked && !r3) {
    const { Dice3D } = await import('../js/render/dice3d.js');
    const c3 = document.createElement('canvas');
    c3.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none';
    document.body.insertBefore(c3, document.getElementById('ui'));
    r3 = new Dice3D(c3, sim);
    resize();
  }
  if (r3) r3.canvas.style.display = e.target.checked ? '' : 'none';
};
function rect() { const w = innerWidth, h = innerHeight; return { x: w * 0.12, y: h * 0.35, w: w * 0.76, h: h * 0.5 }; }
function resize() {
  const dpr = Math.min(2, devicePixelRatio || 1);
  cv.width = innerWidth * dpr; cv.height = innerHeight * dpr;
  r2.setRect(rect());
  if (r3) r3.resize(innerWidth, innerHeight, dpr, rect());
}
addEventListener('resize', resize); resize();
const holds = Array(6).fill(false);
document.getElementById('roll').onclick = () => {
  const n = sim.dice.length;
  const vals = sim.dice.map((d, i) => (holds[i] ? d.value : 1 + Math.floor(Math.random() * 6)));
  const rolled = [...Array(n).keys()].filter((i) => !holds[i]);
  sim.gather(rolled);
  setTimeout(() => sim.throw(vals, rolled, Math.random() < 0.5 ? 'near' : 'far'), 230);
  r2.shake('near');
};
cv.onclick = (e) => { const i = r2.pick(e.clientX, e.clientY); if (i >= 0) { holds[i] = !holds[i]; sim.setHeld(i, holds[i]); } };
window.__roll = () => document.getElementById('roll').click();
window.__sim = () => sim;
let last = performance.now();
function frame(now) {
  const dt = (now - last) / 1000; last = now;
  sim.step(dt);
  const dpr = cv.width / innerWidth;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#123'; ctx.fillRect(0, 0, innerWidth, innerHeight);
  const r = rect();
  const g = ctx.createRadialGradient(r.x + r.w / 2, r.y + r.h / 2, 10, r.x + r.w / 2, r.y + r.h / 2, r.w * 0.7);
  g.addColorStop(0, '#2f8a4f'); g.addColorStop(1, '#14462a');
  ctx.fillStyle = g; ctx.fillRect(r.x, r.y, r.w, r.h);
  if (!r3 || r3.canvas.style.display === 'none') r2.draw(ctx, now / 1000, dt);
  if (r3 && r3.canvas.style.display !== 'none') r3.render(now / 1000, dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
sim.setValues([1, 2, 3, 4, 5, 6].slice(0, sim.dice.length));
if (location.search.includes('3d')) { const c = document.getElementById('three'); c.checked = true; c.onchange({ target: c }); }
