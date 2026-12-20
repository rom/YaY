// Dice looks, shared by the 2D and 3D renderers and the settings screen.

export const DICE_SKINS = {
  ivory: { name: { en: 'Ivory', sv: 'Elfenben' }, body: '#fbf5e6', shade: '#d8cbb0', pip: '#1d1a17', one: '#b8242c', gloss: 0.5 },
  snow: { name: { en: 'Classic white', sv: 'Klassisk vit' }, body: '#ffffff', shade: '#cfd5de', pip: '#111111', one: '#111111', gloss: 0.6 },
  ruby: { name: { en: 'Casino ruby', sv: 'Kasinorubin' }, body: '#d0182c', shade: '#6d0612', pip: '#fff8f0', one: '#fff8f0', gloss: 0.9, translucent: true },
  onyx: { name: { en: 'Onyx & gold', sv: 'Onyx och guld' }, body: '#24242a', shade: '#08080a', pip: '#e9c46a', one: '#e9c46a', gloss: 0.8 },
  sapphire: { name: { en: 'Sapphire', sv: 'Safir' }, body: '#1f5fbf', shade: '#0b2a5e', pip: '#ffffff', one: '#ffffff', gloss: 0.9, translucent: true },
  jade: { name: { en: 'Jade', sv: 'Jade' }, body: '#2f9e72', shade: '#0f4b33', pip: '#f4fff8', one: '#f4fff8', gloss: 0.7 },
  walnut: { name: { en: 'Walnut', sv: 'Valnöt' }, body: '#9a6a3f', shade: '#4e321b', pip: '#1f140b', one: '#1f140b', gloss: 0.3, wood: true },
  neon: { name: { en: 'Neon', sv: 'Neon' }, body: '#1a1030', shade: '#07030f', pip: '#3df5ff', one: '#ff3df2', gloss: 0.9, glow: true },
  gold: { name: { en: 'Boss gold', sv: 'Bossguld' }, body: '#e8b84a', shade: '#8a5a12', pip: '#2a1a05', one: '#7a0d12', gloss: 1 },
};

export function skin(id) { return DICE_SKINS[id] || DICE_SKINS.ivory; }

export function mix(a, b, t) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const r = Math.round(((pa >> 16) & 255) * (1 - t) + ((pb >> 16) & 255) * t);
  const g = Math.round(((pa >> 8) & 255) * (1 - t) + ((pb >> 8) & 255) * t);
  const bl = Math.round((pa & 255) * (1 - t) + (pb & 255) * t);
  return '#' + ((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1);
}
