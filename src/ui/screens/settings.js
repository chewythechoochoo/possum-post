// Settings, as a form with boxes to tick. Erasing progress asks first.

import { h, fill } from '../dom.js';
import { glyph, plainButton, postmark } from './parts.js';

const BOXES = [
  { key: 'sound', label: 'Sound', text: 'Thumps, paper, small regrets.' },
  { key: 'music', label: 'Music', text: 'A modest tune for walking.' },
  { key: 'autoPlayDead', label: 'Auto Play Dead', text: 'Uses your fight button for you. It misjudges about one heavy hit in three.' },
  { key: 'reducedMotion', label: 'Less motion', text: 'Fewer slides, hops and shakes.' },
];

export function settingsPage(app) {
  const { settings } = app.meta;
  const shred = h('div', { class: 'form__shred' });

  const boxes = BOXES.map(({ key, label, text }) => {
    const box = h('button', { class: 'tick', role: 'switch', 'aria-checked': String(Boolean(settings[key])) },
      h('span', { class: 'tick__box' }, glyph('check')),
      h('span', { class: 'tick__text' }, h('b', {}, app.forCarrier(label)), h('span', {}, text)));
    box.addEventListener('click', () => {
      app.setSetting(key, !settings[key]);
      box.setAttribute('aria-checked', String(Boolean(settings[key])));
      app.sound('ui');
    });
    return box;
  });

  function askFirst() {
    const keep = plainButton('Keep everything', offer);
    fill(shred,
      h('p', {}, h('b', {}, 'Shred all records?'), ' Coins, upgrades, gear, goals, everybody who joined you, the album and any route in progress are gone for good.'),
      h('div', { class: 'form__pair' }, keep, plainButton('Shred it all', () => app.eraseAll(), 'slip--danger')));
    keep.focus();
  }

  function offer() {
    fill(shred, plainButton('Erase progress', askFirst));
  }

  offer();
  return {
    title: 'Settings',
    className: 'page--form',
    body: h('div', { class: 'form' },
      h('p', { class: 'form__no' }, 'Form 3-A: how you would like things'),
      boxes, shred,
      postmark({ top: 'POSSUM POST', mid: '3-A', bottom: 'ON FILE', waves: true, className: 'form__mark tone-postal' })),
  };
}
