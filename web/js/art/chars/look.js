// YaY – resolves a roster entry into a fully specified "look" (proportions, derived colours, patterns, seeded detail).
// SPDX-License-Identifier: GPL-3.0-or-later
import { shade, deep, mix, rng, hashStr, lum } from './util.js';
import { fabric } from './patterns.js';
import { SKIN } from './roster.js';

const FACE = {
  oval: { jaw: 0.8, chin: 0.36, cheek: 0.97, chinLen: 0 },
  round: { jaw: 0.9, chin: 0.5, cheek: 1.0, chinLen: -0.03 },
  square: { jaw: 0.93, chin: 0.56, cheek: 0.98, chinLen: 0.02 },
  heart: { jaw: 0.72, chin: 0.28, cheek: 1.0, chinLen: 0.02 },
  long: { jaw: 0.8, chin: 0.4, cheek: 0.95, chinLen: 0.07 },
};
const BUILD = {
  slim: { sw: 10.6, cw: 9.0, ww: 7.6, hipW: 8.2, armR: 2.2, legR: 3.0, neckW: 2.7, belly: 0 },
  average: { sw: 11.3, cw: 9.8, ww: 8.8, hipW: 9.0, armR: 2.45, legR: 3.3, neckW: 3.0, belly: 0.1 },
  athletic: { sw: 12.6, cw: 10.8, ww: 8.8, hipW: 9.0, armR: 2.85, legR: 3.5, neckW: 3.4, belly: 0 },
  heavy: { sw: 12.6, cw: 11.8, ww: 11.4, hipW: 11.2, armR: 3.1, legR: 4.0, neckW: 3.6, belly: 1 },
  petite: { sw: 9.7, cw: 8.6, ww: 7.2, hipW: 8.4, armR: 2.05, legR: 2.9, neckW: 2.5, belly: 0 },
  broad: { sw: 13.6, cw: 12.0, ww: 10.8, hipW: 10.4, armR: 3.2, legR: 4.0, neckW: 3.9, belly: 0.45 },
};

export function buildLook(d, seed = 0) {
  const R = rng(hashStr(d.id) + seed * 7919);
  const f = d.face || {};
  const fem = d.sex === 'f';
  const L = { id: d.id, sex: d.sex, age: d.age || 30, boss: !!d.boss, aura: d.aura };
  // ---- skin
  const skin = SKIN[d.skin] || d.skin || SKIN.light;
  const dark = lum(skin) < 0.45;
  L.skin = skin;
  L.skinHi = shade(skin, dark ? 0.16 : 0.22);
  L.skinLo = deep(skin, 0.18);
  L.skinShadow = deep(skin, dark ? 0.42 : 0.36);
  L.skinLine = deep(skin, 0.62);
  L.rim = '#fff2dc';
  L.blush = f.blush ?? (fem ? 0.3 : 0.15);
  L.blushCol = dark ? mix(skin, '#c0405a', 0.45) : mix(skin, '#ff5a72', 0.55);
  // ---- head proportions
  const fs = FACE[f.shape] || FACE.oval;
  L.hw = fem ? 7.4 : 7.8;
  L.hh = (fem ? 9.2 : 9.5) * (f.shape === 'long' ? 1.05 : 1);
  if (d.build === 'heavy' || d.build === 'broad') L.hw *= 1.04;
  Object.assign(L, fs);
  if (d.age > 60) L.jaw += 0.04;
  L.earSize = fem ? 0.92 : 1.0 + (d.age > 60 ? 0.12 : 0);
  // eyes
  L.eyeX = 0.4; L.eyeY = 0.1;
  L.ew = (fem ? 1.95 : 1.82);
  L.eh = (fem ? 1.12 : 0.98);
  L.irisSize = 1.12;
  L.eyeTilt = 0.05;
  switch (f.eyes) {
    case 'big': L.ew *= 1.1; L.eh *= 1.18; L.irisSize = 1.0; break;
    case 'round': L.eh *= 1.12; break;
    case 'narrow': L.eh *= 0.78; L.irisSize = 1.12; break;
    case 'almond': L.eyeTilt = 0.22; L.eh *= 0.92; break;
  }
  if (d.age > 65) L.eh *= 0.88;
  L.iris = f.iris || '#5a3a20';
  L.irisHi = shade(L.iris, 0.45);
  L.irisLo = deep(L.iris, 0.5);
  L.lashes = f.lashes ?? fem;
  L.liner = !!f.liner;
  L.shadowCol = f.shadow || null;
  L.lashCol = '#1d1214';
  // brows
  L.browY = -0.2; L.browCol = f.browCol || (d.hair ? deep(d.hair.color, 0.25) : '#3a2a20');
  L.browThick = { thin: 0.55, arched: 0.68, thick: 0.95, bushy: 1.15 }[f.brows] || 0.75;
  L.browArch = { arched: 0.65, thin: 0.35 }[f.brows] ?? 0.25;
  L.browTilt = 0.15;
  L.bushy = f.brows === 'bushy';
  // nose
  L.noseType = f.nose || 'straight';
  L.noseSize = { button: 0.85, straight: 1.0, broad: 1.05, long: 1.15, hooked: 1.12 }[L.noseType] || 1;
  L.noseW = { button: 0.95, straight: 1.0, broad: 1.4, long: 0.95, hooked: 1.05 }[L.noseType] || 1;
  L.noseY = 0.38 + (L.noseType === 'long' ? 0.03 : 0);
  L.noseRing = !!f.noseRing; L.noseStud = !!f.noseStud;
  // mouth
  L.mouthY = 0.66;
  L.mouthW = { thin: 0.95, full: 1.05 }[f.lips] || 1;
  L.lipFull = { thin: 0.75, full: 1.25 }[f.lips] || 1;
  if (!fem) L.lipFull *= 0.85;
  const natLip = dark ? mix(skin, '#5a1a24', 0.35) : mix(skin, fem ? '#c24a5a' : '#a85656', fem ? 0.5 : 0.32);
  L.lip = f.lipCol || natLip;
  L.lipLo = deep(L.lip, 0.3);
  L.gloss = f.gloss ?? (f.lipCol ? 0.3 : 0.15);
  L.mouthLine = deep(L.lip, 0.6);
  L.teeth = d.age > 65 ? '#efe6d2' : '#fbf8f2';
  L.smirkSide = R() < 0.5 ? -1 : 1;
  // marks
  L.freckles = [];
  if (f.freckles) {
    const n = Math.round(34 * f.freckles);
    for (let i = 0; i < n; i++) {
      const x = (R() - 0.5) * 1.3, y = 0.2 + (R() - 0.5) * 0.3 + Math.abs(x) * 0.1;
      L.freckles.push([x * (0.6 + Math.abs(x) * 0.4), y + 0.08, 0.07 + R() * 0.08]);
    }
  }
  L.freckleCol = mix(deep(skin, 0.35), '#a0502a', 0.35);
  L.mole = f.mole || null;
  L.scar = f.scar || null;
  L.faceTattoo = f.faceTattoo || null;
  // facial hair
  L.beard = d.beard || null; L.beardLen = d.beardLen ?? 0.2;
  L.mustache = d.mustache || null;
  L.stubble = d.stubble || 0;
  L.beardCol = d.beardCol || (d.hair ? d.hair.color : '#3a2a20');
  // ---- hair
  const h = d.hair || { style: 'short', color: '#3a2a20' };
  L.hairStyle = h.style;
  L.hair = h.color;
  L.hairHi = h.hi || shade(h.color, lum(h.color) > 0.6 ? 0.25 : 0.32);
  L.hairLo = deep(h.color, lum(h.color) > 0.6 ? 0.3 : 0.5);
  L.hairSheen = lum(h.color) > 0.6 ? '#ffffff' : shade(h.color, 0.75);
  L.hairLine = deep(h.color, 0.7);
  L.hairTie = h.tie; L.hairShaved = h.shaved; L.chopsticks = h.chopsticks;
  L.wrapCol = h.wrap || '#2a6a8a';
  L.wrapPattern = h.wrapPattern ? fabric(h.wrapPattern, h.wrap, h.wp2, h.wp3, 7) : null;
  L.strandRand = Array.from({ length: 220 }, () => R());
  // ---- body
  const b = { ...(BUILD[d.build] || BUILD.average) };
  if (fem) { b.sw *= 0.93; b.hipW *= 1.08; b.neckW *= 0.85; b.armR *= 0.9; }
  Object.assign(L, b);
  L.bust = fem ? (d.build === 'heavy' ? 1 : d.build === 'petite' ? 0.5 : 0.7) : 0;
  L.torsoH = 27; L.neckLen = fem ? 4.6 : 4.0;
  L.upperArm = 12.5; L.foreArm = 11.5; L.thigh = 21.5; L.shin = 21; L.footH = 2.2;
  L.handS = fem ? 1.25 : 1.38;
  L.stature = d.height || 1;
  // ---- outfit
  const o = { sleeve: 1, ...(d.outfit || {}) };
  L.outfit = o;
  if (o.legType === 'jeans' || o.legPattern === 'denim') L.legPattern = fabric('denim', o.legs, o.legs, '', 10);
  if (o.legPattern && o.legPattern !== 'denim') L.legPattern = fabric(o.legPattern, o.legs, o.lp2, '', o.legPattern === 'pinstripe' ? 6 : 8);
  if (o.pattern) L.topPattern = fabric(o.pattern, o.color, o.pat2, o.pat3, { stripes: 8, plaid: 9, floral: 8, hawaii: 14, knit: 7, sequin: 5, denim: 10, dice: 10, kente: 9, paisley: 9, velvet: 10, dots: 6 }[o.pattern] || 8);
  if (o.jacketPattern) L.jacketPattern = fabric(o.jacketPattern, o.jacketCol, o.jp2, '', o.jacketPattern === 'pinstripe' ? 6 : 7);
  if (o.top === 'overalls') L.denim = fabric('denim', o.color2 || '#4a6c98', '', '', 10);
  if (o.legType === 'skirt' || o.legType === 'gown') { L.skirtPattern = (o.top === 'dress' || o.top === 'gown' || o.top === 'robe' || o.top === 'qipao') && o.pattern ? L.topPattern : null; if (!o.skirtCol && (o.top === 'dress' || o.top === 'gown' || o.top === 'robe' || o.top === 'qipao')) o.skirtCol = o.color; }
  // ---- accessories
  const a = d.acc || {};
  L.glasses = a.glasses || null;
  L.hat = a.hat || null;
  if (L.hat && L.hat.type === 'tiara') L.hat.color = '#e8c45a';
  if (L.hat && L.hat.type === 'crown') L.hat.color = '#e8c45a';
  L.earrings = a.earrings || null;
  L.necklace = a.necklace || null;
  L.headphones = a.headphones || null;
  L.pipe = !!a.pipe; L.toothpick = !!a.toothpick;
  L.eyepatch = !!a.eyepatch; L.patchDie = !!a.patchDie; L.monocle = !!a.monocle;
  L.scarf = a.scarf || null;
  if (L.scarf && L.scarf.pattern) L.scarfPattern = fabric(L.scarf.pattern, L.scarf.color, L.scarf.pat2, '', 5);
  L.watch = a.watch || null; L.bracelet = a.bracelet || null; L.ring = a.ring || null; L.nails = a.nails || null;
  L.armTattoo = a.armTattoo || null; L.chestTattoo = a.chestTattoo || null; L.neckTattoo = !!a.neckTattoo;
  if (o.top === 'dress' || o.top === 'tank' || o.top === 'gown') { if (o.sleeve === undefined || d.outfit.sleeve === undefined) o.sleeve = 0; }
  L.temper = d.tone === 'wild' ? 1.3 : d.tone === 'grumpy' ? 0.8 : 1;
  return L;
}
