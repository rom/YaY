// Tiny i18n: JSON dictionaries in /i18n/<lang>.json, `t(key, vars)` with
// {name} placeholders and English fallback. Data objects that carry their
// own translations ({en, sv}) are resolved with `tr(obj)`.

export const LANGS = { en: 'English', sv: 'Svenska' };
const dicts = { en: {}, sv: {} };
let lang = 'en';
const listeners = [];

export async function loadLang(l) {
  if (!LANGS[l]) l = 'en';
  for (const code of new Set(['en', l])) {
    if (Object.keys(dicts[code]).length) continue;
    try {
      const r = await fetch(`i18n/${code}.json`, { cache: 'no-cache' });
      if (r.ok) dicts[code] = await r.json();
    } catch (e) { console.warn('i18n: could not load', code, e); }
  }
  lang = l;
  document.documentElement.lang = l;
  for (const fn of listeners) fn(l);
}

export function getLang() { return lang; }
export function onLang(fn) { listeners.push(fn); }

export function t(key, vars) {
  let s = dicts[lang][key];
  if (s === undefined) s = dicts.en[key];
  if (s === undefined) return key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? vars[k] : m));
  return s;
}

/** Resolve a {en, sv} object (or plain string). */
export function tr(obj) {
  if (obj == null) return '';
  if (typeof obj === 'string') return obj;
  return obj[lang] || obj.en || '';
}

/** Apply translations to elements with data-i18n / data-i18n-title / data-i18n-aria. */
export function applyDom(root = document) {
  for (const el of root.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const el of root.querySelectorAll('[data-i18n-title]')) el.title = t(el.dataset.i18nTitle);
  for (const el of root.querySelectorAll('[data-i18n-aria]')) el.setAttribute('aria-label', t(el.dataset.i18nAria));
}
