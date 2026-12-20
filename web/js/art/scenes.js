// YaY – Yet another Yatzi: scene catalogue and factory (see docs/CONTRACTS.md §1).
import { Scene } from './scene/base.js';
import livingroom from './scene/livingroom.js';
import cafe from './scene/cafe.js';
import garden from './scene/garden.js';
import bar from './scene/bar.js';
import lounge from './scene/lounge.js';
import club from './scene/club.js';
import terrace from './scene/terrace.js';
import casino from './scene/casino.js';
import { hashStr } from './scene/common.js';

export const SCENES = [
  { id: 'livingroom', name: { en: 'Living Room', sv: 'Vardagsrummet' },
    desc: { en: 'A cosy Scandinavian living room with a crackling fireplace.', sv: 'Ett mysigt skandinaviskt vardagsrum med sprakande brasa.' },
    mood: 'warm', accent: '#e8a25a' },
  { id: 'cafe', name: { en: 'Café', sv: 'Kaféet' },
    desc: { en: 'A bustling European café that smells of espresso and cinnamon buns.', sv: 'Ett livligt europeiskt kafé som doftar espresso och kanelbullar.' },
    mood: 'cosy', accent: '#c9874a' },
  { id: 'garden', name: { en: 'Garden', sv: 'Trädgården' },
    desc: { en: 'A summer garden with apple trees, butterflies and a picnic table.', sv: 'En sommarträdgård med äppelträd, fjärilar och ett picknickbord.' },
    mood: 'fresh', accent: '#7fbf4d' },
  { id: 'bar', name: { en: 'Pub', sv: 'Puben' },
    desc: { en: 'A wood-panelled pub with neon signs, beer taps and a dartboard.', sv: 'En träpanelad pub med neonskyltar, ölkranar och darttavla.' },
    mood: 'warm', accent: '#d9a03b' },
  { id: 'lounge', name: { en: 'Jazz Lounge', sv: 'Jazzloungen' },
    desc: { en: 'A chic jazz lounge with velvet armchairs and a city view.', sv: 'En elegant jazzlounge med sammetsfåtöljer och stadsutsikt.' },
    mood: 'cool', accent: '#b8506e' },
  { id: 'club', name: { en: 'Night Club', sv: 'Nattklubben' },
    desc: { en: 'Lasers, a pumping dance floor and the VIP table.', sv: 'Lasrar, ett pulserande dansgolv och VIP-bordet.' },
    mood: 'neon', accent: '#e040c0' },
  { id: 'terrace', name: { en: 'Rooftop Terrace', sv: 'Takterrassen' },
    desc: { en: 'A rooftop terrace above the city lights.', sv: 'En takterrass högt över stadens ljus.' },
    mood: 'dreamy', accent: '#ff9a5a' },
  { id: 'casino', name: { en: 'Grand Casino', sv: 'Grand Casino' },
    desc: { en: 'Chandeliers, roulette wheels and high stakes.', sv: 'Kristallkronor, roulettehjul och höga insatser.' },
    mood: 'luxurious', accent: '#e0b84a' },
];

const MODULES = { livingroom, cafe, garden, bar, lounge, club, terrace, casino };

export function createScene(id, opts = {}) {
  const mod = MODULES[id] || MODULES.livingroom;
  const sid = MODULES[id] ? id : 'livingroom';
  const o = Object.assign({}, opts);
  if (o.seed === undefined || o.seed === null) o.seed = hashStr(sid) ^ (((o.variant | 0) + 1) * 0x9e3779b1);
  else o.seed = (typeof o.seed === 'string' ? hashStr(o.seed) : o.seed >>> 0) ^ hashStr(sid);
  return new Scene(sid, mod, o);
}
