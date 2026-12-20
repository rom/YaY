#!/usr/bin/env node
// Takes the README / docs screenshots: starts bin/yay on a free port with a
// throw-away data directory, drives the game with Playwright (Chromium) and
// writes docs/images/*.png (and .webp when ImageMagick can convert).
//
//   make build && node scripts/screenshots.mjs
//
// Needs Node 18+ and Playwright with Chromium (npm i -g playwright &&
// npx playwright install chromium).

import { spawn, execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtempSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch {
  pw = require(join(execSync('npm root -g').toString().trim(), 'playwright'));
}

const out = join(root, 'docs', 'images');
mkdirSync(out, { recursive: true });
const data = mkdtempSync(join(tmpdir(), 'yay-shots-'));
const port = 18000 + Math.floor(Math.random() * 1000);
const server = spawn(join(root, 'bin', 'yay'), ['-port', String(port), '-data-dir', data, '-log-level', 'warn', '-sandbox=false'], { stdio: 'inherit' });
const base = `http://127.0.0.1:${port}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitUp() {
  for (let i = 0; i < 50; i++) {
    try { const r = await fetch(base + '/healthz'); if (r.ok) return; } catch { /* starting */ }
    await sleep(100);
  }
  throw new Error('server did not start');
}

// some scores so the top-10 list has content
async function seedScores() {
  const names = ['Astrid', 'Bosse', 'Chen', 'Dolores', 'Erik', 'Fatima', 'Gunnar', 'Hanna', 'Ibrahim', 'Jo'];
  for (let i = 0; i < names.length; i++) {
    await fetch(base + '/api/scores', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base },
      body: JSON.stringify({ name: names[i], score: 312 - i * 17, difficulty: ['normal', 'hard', 'insane'][i % 3], ruleset: ['yatzy', 'yahtzee', 'forced'][i % 3], mode: i % 2 ? 'quick' : 'campaign', level: i % 2 ? 0 : 3 + i * 3, rounds: 15, yatzies: i % 3 === 0 ? 1 : 0 }),
    });
  }
}

const SETTINGS = (extra = {}) => JSON.stringify({ speed: 2.5, cinematics: true, attract: 0, name: 'Rom', ...extra });

async function shot(browser, name, { w = 1920, h = 1080, settings = {}, url = '/?nointro', before, wait = 2500, mobile = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.error(`[${name}]`, e.message));
  await page.addInitScript((s) => { localStorage.setItem('yay.settings.v1', s); localStorage.setItem('yay.introSeen', '1'); }, SETTINGS(settings));
  await page.goto(base + url);
  await page.waitForFunction(() => window.__yay && window.__yay.stage, null, { timeout: 15000 });
  await sleep(800);
  if (before) await before(page);
  await sleep(wait);
  const file = join(out, name + '.png');
  await page.screenshot({ path: file });
  try { execSync(`convert "${file}" -quality 82 "${join(out, name + '.webp')}"`, { stdio: 'ignore' }); rmSync(file); } catch { /* keep png */ }
  console.log('wrote', name);
  await ctx.close();
}

// play the human's turns automatically until `turns` boxes are filled
async function playTurns(page, turns) {
  await page.evaluate(async (n) => {
    const s = window.__yay.session;
    const g = s.game;
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    let done = 0;
    while (done < n && s.game === g) {
      if (g.phase === 'ready' && g.player.kind === 'human') {
        if (g.roll === 0 || (g.roll < 2 && g.canRoll())) { s.roll(); await sleep(300); continue; }
        const best = g.moves().reduce((a, m) => (!a || m.points > a.points ? m : a), null);
        s.pick(best); s.pick(best); done++;
      }
      await sleep(250);
    }
  }, turns);
}

const quick = (rs, scene, night, opps = 2) => (page) => page.evaluate(([r, sc, ni, o]) => window.__yay.startQuick({ ruleset: r, difficulty: 'normal', opponents: o, humans: 1, scene: sc, night: ni, names: ['Rom'] }), [rs, scene, night, opps]);

(async () => {
  try {
    await waitUp();
    await seedScores();
    const browser = await pw.chromium.launch();
    await shot(browser, 'title', { wait: 3000 });
    await shot(browser, 'game-2d', { settings: { view: '2d' }, before: async (p) => { await quick('yatzy', 'cafe', false)(p); await sleep(2500); await playTurns(p, 3); await p.evaluate(() => window.__yay.session.roll()); }, wait: 3500 });
    await shot(browser, 'game-3d', { settings: { view: '3d', diceSkin: 'ruby' }, before: async (p) => { await quick('yahtzee', 'lounge', true)(p); await sleep(2500); await playTurns(p, 2); await p.evaluate(() => window.__yay.session.roll()); }, wait: 3500 });
    await shot(browser, 'game-club', { settings: { view: '3d', diceSkin: 'neon', theme: 'neon' }, before: async (p) => { await quick('maxi', 'club', true, 3)(p); await sleep(2500); await playTurns(p, 2); await p.evaluate(() => window.__yay.session.roll()); }, wait: 3500 });
    await shot(browser, 'game-garden', { settings: { view: '2d', theme: 'wood' }, before: async (p) => { await quick('forced', 'garden', false, 2)(p); await sleep(2500); await playTurns(p, 2); }, wait: 3000 });
    await shot(browser, 'level-intro', { settings: { view: '2d' }, before: (p) => p.evaluate(() => { const a = window.__yay; a.cineDebug = { seek: 2.6, freeze: true }; a.startCampaign(a.levels[0], 'normal'); }), wait: 2500 });
    await shot(browser, 'boss-intro', { settings: { view: '2d' }, before: (p) => p.evaluate(() => { const a = window.__yay; a.cineDebug = { seek: 5.2, freeze: true }; a.startCampaign(a.levels[9], 'hard'); }), wait: 2500 });
    await shot(browser, 'campaign', { url: '/?nointro&screen=campaign' });
    await shot(browser, 'top10', { url: '/?nointro&screen=top10' });
    await shot(browser, 'help', { url: '/?nointro&screen=help' });
    await shot(browser, 'settings', { url: '/?nointro&screen=settings', settings: { theme: 'midnight' } });
    await shot(browser, 'demo', { url: '/?nointro&demo', wait: 9000 });
    await shot(browser, 'phone', { w: 390, h: 844, mobile: true, settings: { view: '2d' }, before: async (p) => { await quick('yatzy', 'bar', true, 1)(p); await sleep(2500); await playTurns(p, 2); await p.evaluate(() => window.__yay.session.roll()); }, wait: 3500 });
    await shot(browser, 'tv-4k', { w: 3840, h: 2160, settings: { view: '3d', lang: 'sv' }, before: async (p) => { await quick('yatzy', 'casino', true, 3)(p); await sleep(3000); await playTurns(p, 1); await p.evaluate(() => window.__yay.session.roll()); }, wait: 4000 });
    await shot(browser, 'swedish', { settings: { lang: 'sv', theme: 'pastel' }, url: '/?nointro&screen=quick' });
    await browser.close();
  } catch (e) {
    console.error(e);
    process.exitCode = 1;
  } finally {
    server.kill('SIGTERM');
    rmSync(data, { recursive: true, force: true });
  }
})();
