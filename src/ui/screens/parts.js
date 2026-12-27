// Paper goods shared by the screens: icons, stamps, postmarks, rubber-stamp buttons, tags.

import { h, svg, animate, reducedMotion } from '../dom.js';
import { img } from '../../data/assets.js';
import { STAMP_BY_ID, FAMILIES } from '../../data/stamps.js';
import { wordsIn } from '../../data/words.js';

// 24 x 24 line icons. `solid` paths are filled with ink.
const GLYPHS = {
  fight: { line: 'M5 4.5 17.5 17M19 4.5 6.5 17M14.5 19.5l5-5M4.5 14.5l5 5' },
  elite: { solid: 'm12 3 2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 16.9l-5.4 2.9 1.1-6.1-4.5-4.3 6.1-.8z' },
  boss: { solid: 'M4 18.5 3 7.5l5 4 4-7 4 7 5-4-1 11z' },
  event: { line: 'M8.2 8.7c.2-4.6 7.8-4.4 7.7.1-.1 3.2-3.8 2.9-3.9 6.2M12 19.2v.1' },
  quiet: { line: 'M5 19.5C4.5 10.5 10 4.5 19.5 4.5 19.8 14 14 19.5 5 19.5ZM5 19.5l8.5-8.5' },
  camp: { line: 'M3.5 19.5 12 4.5l8.5 15zM12 12.5l-3 7h6z' },
  fork: { line: 'M12 20.5V15c0-4.5-5.5-3.5-5.5-10M12 15c0-4.5 5.5-3.5 5.5-10M3.8 7.8 6.5 4.5l2.7 3.3M14.8 7.8l2.7-3.3 2.7 3.3' },
  pause: { line: 'M8.5 6v12M15.5 6v12' },
  close: { line: 'm6.5 6.5 11 11M17.5 6.5l-11 11' },
  back: { line: 'M14.5 5.5 8 12l6.5 6.5' },
  next: { line: 'M9.5 5.5 16 12l-6.5 6.5' },
  check: { line: 'm4.5 12.5 5 5.5L20 5.5' },
  lock: { line: 'M8 11V8c0-5 8-5 8 0v3M12 14.8v2', box: 'M5.5 11h13v9h-13z' },
};

export function glyph(name) {
  const { line, solid, box } = GLYPHS[name];
  return svg('svg', { viewBox: '0 0 24 24', class: `glyph glyph--${name}`, 'aria-hidden': 'true' },
    solid && svg('path', { d: solid, class: 'glyph__solid' }),
    box && svg('path', { d: box, class: 'glyph__line' }),
    line && svg('path', { d: line, class: 'glyph__line' }));
}

export function pic(key, className = '', alt = '') {
  return h('img', { src: img(key), alt, class: `pic ${className}`, draggable: 'false' });
}

let arcCount = 0;

// A round cancellation mark. With `waves` it gets the usual wavy lines on the right.
export function postmark({ top = '', mid = '', bottom = '', waves = false, className = '' }) {
  const id = `arc-${++arcCount}`;
  const wave = (y) => `M96 ${y}q8-7 16 0t16 0 16 0 16 0`;
  return svg('svg', {
    viewBox: waves ? '0 0 164 100' : '0 0 100 100',
    class: `postmark ${className}`, 'aria-hidden': 'true',
  },
    svg('path', { id: `${id}-t`, d: 'M15.5 50a34.5 34.5 0 0 1 69 0', class: 'postmark__guide' }),
    svg('path', { id: `${id}-b`, d: 'M8.5 50a41.5 41.5 0 0 0 83 0', class: 'postmark__guide' }),
    svg('circle', { cx: 50, cy: 50, r: 47 }),
    svg('circle', { cx: 50, cy: 50, r: 29.5 }),
    svg('text', { class: 'postmark__arc' },
      svg('textPath', { href: `#${id}-t`, startOffset: '50%' }, top)),
    svg('text', { class: 'postmark__arc' },
      svg('textPath', { href: `#${id}-b`, startOffset: '50%' }, bottom)),
    svg('text', { x: 50, y: 51, class: `postmark__mid ${String(mid).length > 4 ? 'postmark__mid--long' : ''}` }, mid),
    waves && [30, 43, 56, 69].map((y) => svg('path', { d: wave(y) })));
}

// A postage stamp: perforated paper, family colour, art, and one small postmark per rank.
export function stampEl(id, rank = 1, { size = 'mid', name = false, collected = true } = {}) {
  const stamp = STAMP_BY_ID[id];
  const family = FAMILIES[stamp.family];
  return h('span', {
    class: `st st--${size} st--${stamp.rarity} ${collected ? '' : 'st--missing'}`,
    style: { '--fam': family.color },
  },
    h('span', { class: 'st__cut' },
      h('span', { class: 'st__paper perf' },
        h('span', { class: 'st__face' }, pic(`st_${id}`)),
        name && h('span', { class: 'st__name' }, stamp.name))),
    rank > 0 && h('span', { class: 'st__marks', 'aria-hidden': 'true' },
      Array.from({ length: rank }, () => h('i'))));
}

export const stampLabel = ({ id, rank }) => `${STAMP_BY_ID[id].name}, rank ${rank}`;

// Pips for a stamp family: how many distinct stamps are owned, with the 2 and 4 marks emphasised.
export function setPips(count) {
  return h('span', { class: 'pips', 'aria-hidden': 'true' },
    [1, 2, 3, 4].map((n) => h('i', { class: `${n <= count ? 'on' : ''} ${n % 2 ? '' : 'goal'}` }, n % 2 ? null : n)));
}

// A stamp's text at rank `to`, with the numbers that change from rank `from` shown as "old new".
export function rankChange(stamp, from, to) {
  const next = stamp.desc(to);
  if (!from) return next;
  const isNumber = (word) => /\d/.test(word);
  const before = stamp.desc(from).split(' ').filter(isNumber);
  return next.split(' ').flatMap((word) => {
    if (!isNumber(word)) return [word, ' '];
    const old = before.shift();
    return old === word ? [word, ' '] : [h('s', {}, old.replace(/[.,]$/, '')), ' ', h('b', {}, word), ' '];
  });
}

// The main button. It is a rubber stamp: it squashes when used and leaves its label on the paper.
export function rubberStamp(label, onPress, { tone = 'postal', className = '' } = {}) {
  const text = h('span', { class: 'rubber__label' }, label);
  const tool = h('span', { class: 'rubber__tool' },
    h('span', { class: 'rubber__grip' }),
    h('span', { class: 'rubber__block' }, text),
    h('span', { class: 'rubber__foot' }));
  const button = h('button', { class: `rubber rubber--${tone} ${className}` }, tool);
  button.addEventListener('click', async () => {
    if (button.dataset.busy) return;
    button.dataset.busy = '1';
    const spot = button.parentElement;
    if (spot && !reducedMotion()) {
      const mark = h('span', { class: `inkmark inkmark--${tone}`, 'aria-hidden': 'true' }, text.textContent);
      mark.style.left = `${button.offsetLeft + button.offsetWidth / 2}px`;
      mark.style.top = `${button.offsetTop + button.offsetHeight / 2}px`;
      button.before(mark);
      mark.addEventListener('animationend', () => mark.remove());
    }
    await animate(tool, [
      { transform: 'translateY(0) scale(1, 1)' },
      { transform: 'translateY(9px) scale(1.05, 0.82)', offset: 0.4 },
      { transform: 'translateY(-7px) scale(0.98, 1.05)', offset: 0.75 },
      { transform: 'translateY(0) scale(1, 1)' },
    ], { duration: 190, easing: 'ease-out' });
    delete button.dataset.busy;
    onPress();
  });
  button.setLabel = (value) => { text.textContent = value; };
  return button;
}

// A luggage tag you can press: number punched in the hole, label, and what it does.
export function tagButton({ index, label, detail, disabled, stampId, onclick }) {
  return h('button', { class: 'tag', disabled, onclick },
    h('span', { class: 'tag__hole', 'aria-hidden': 'true' }, index),
    h('span', { class: 'tag__text' },
      h('span', { class: 'tag__label' }, label),
      h('span', { class: 'tag__detail' }, detail)),
    stampId && stampEl(stampId, 0, { size: 'mini' }));
}

// Small print that says what the game words in `text` mean.
export function wordNotes(text, max) {
  const words = wordsIn(text, max);
  return words.length > 0 && h('dl', { class: 'wordnotes' },
    words.map((w) => h('div', {}, h('dt', {}, `${w.word}:`), ' ', h('dd', {}, w.text))));
}

export function plainButton(label, onclick, className = '') {
  return h('button', { class: `slip ${className}`, onclick }, label);
}

export function coins(amount, className = '') {
  return h('span', { class: `coins ${className}` }, pic('ic_coin'), h('span', { class: 'num' }, amount));
}

// Reveals text letter by letter without moving the layout.
export async function typeOut(el, text) {
  if (reducedMotion()) {
    el.textContent = text;
    return;
  }
  const shown = h('span');
  const rest = h('span', { class: 'untyped' }, text);
  el.replaceChildren(shown, rest);
  const step = Math.max(1, Math.round(text.length / 28));
  for (let i = step; i < text.length + step && el.isConnected; i += step) {
    shown.textContent = text.slice(0, i);
    rest.textContent = text.slice(i);
    await new Promise(requestAnimationFrame);
  }
  el.textContent = text;
}
