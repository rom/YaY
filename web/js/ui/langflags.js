// The language flags in the top right corner (css/flags.css): one button per
// language, in the same place as in the other arcade games.

const box = document.createElement('div');
box.id = 'lang-flags';
box.hidden = true;

/** Adds the flags. names: { en: 'English', ... }; pick(code) switches the language. */
export function mountFlags(names, pick) {
  box.setAttribute('role', 'radiogroup');
  box.setAttribute('aria-label', 'Language · Språk');
  for (const [code, name] of Object.entries(names)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.lang = code;
    b.title = name;
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-label', name);
    b.append(Object.assign(new Image(), { src: `img/flags/${code}.svg`, alt: '', draggable: false }));
    b.addEventListener('click', () => pick(code));
    box.append(b);
  }
  // The game must not see these presses, and a mouse press must not take the
  // focus from where the game needs it.
  for (const type of ['pointerdown', 'mousedown', 'touchstart', 'click', 'keydown']) {
    box.addEventListener(type, (e) => {
      if (type === 'keydown' && e.code !== 'Enter' && e.code !== 'Space') return;
      e.stopPropagation();
      if (type === 'mousedown') e.preventDefault();
    }, { passive: type === 'touchstart' });
  }
  // <html lang> always holds the language in use, whoever changed it.
  const mark = () => {
    for (const b of box.children) b.setAttribute('aria-checked', String(b.lang === document.documentElement.lang));
  };
  new MutationObserver(mark).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  mark();
  document.body.append(box);
}

/** Shown on menus and other screens, hidden during play. */
export function showFlags(on) { box.hidden = !on; }
