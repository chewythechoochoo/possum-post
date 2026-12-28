// How to play: everything Rush explains, in one place, plus what the game's words mean.

import { h } from '../dom.js';
import { DAY_LABELS } from '../../data/chapters.js';
import { CARRIERS } from '../../data/carriers.js';
import { FAMILIES } from '../../data/stamps.js';
import { wordsFor } from '../../data/words.js';
import { glyph, pic, plainButton } from './parts.js';

const DAYS = {
  fight: 'Something is in your way. Win to earn coins and experience.',
  elite: 'Much tougher. Always leaves an extra stamp.',
  event: 'Somebody or something to meet. You choose what to do.',
  camp: 'Heal, or make one of your stamps stronger.',
  fork: 'Two ways on. Pick one.',
  quiet: 'Nothing happens. It passes by itself.',
  boss: 'The last fight of the route.',
};

const section = (title, ...body) => h('section', { class: 'howto__part' }, h('h3', {}, title), body);

export function howToPage(app) {
  const { img, trick } = CARRIERS[app.carrier];
  const step = (key, title, text) => h('li', {}, h('span', { class: 'howto__pic' }, pic(key)), h('p', {}, h('b', {}, title), ' ', text));
  const again = plainButton(app.meta.seenTutorial.training ? 'Do the practice walk again' : 'Do the practice walk', () => app.beginTraining(), 'slip--main');

  return {
    title: 'How to play',
    className: 'page--howto',
    body: h('div', { class: 'howto' },
      section('In short', h('ol', { class: 'howto__steps' },
        step(`${img}_idle`, 'Walk.', 'Press Onward to move to the next day. Reach the last one to deliver the route.'),
        step(`${img}_throw`, 'Fight.', 'You hit by yourself. Hits fill your zip, and a full zip throws a Special Delivery.'),
        step(`${img}_dead`, `${trick.name}.`, `When a red mark shows over an enemy, a heavy hit is coming. Press ${trick.name} and it misses. Each fight starts with one use.`),
        step('st_papercut', 'Collect stamps.', 'Every level gives you one. They make you stronger until the route ends.'),
        step('ic_coin', 'Spend coins.', 'You keep them when a route ends, even a bad one. Upgrades last for ever.'),
        step('ic_party', 'Pick your party.', 'Choose who carries the mail and who comes along. Each carrier has a different fight button.'),
        step('ic_goal', 'Meet goals.', 'They fill up while you play and bring you companions, carriers, stamps and coins.'))),
      section('Signs on the road', h('ul', { class: 'howto__days' }, Object.entries(DAYS).map(([kind, text]) => h('li', { class: `day--${kind}` },
        h('span', { class: 'day__mark' }, glyph(kind)), h('p', {}, h('b', {}, `${DAY_LABELS[kind]}.`), ' ', text))))),
      section('Stamp families',
        h('p', {}, 'Stamps with the same colour are a family. Two different ones unlock a bonus, and four unlock a better one. Taking a stamp you already have makes it stronger instead.'),
        h('ul', { class: 'howto__families' }, Object.values(FAMILIES).map((f) => h('li', { style: { '--fam': f.color } },
          h('span', { class: 'setname' }, f.label), h('span', {}, app.forCarrier(`2: ${f.two}. 4: ${f.four}.`)))))),
      section('What the words mean', h('dl', { class: 'howto__words' }, wordsFor(app.carrier).map((w) => h('div', {}, h('dt', {}, w.word), h('dd', {}, w.text))))),
      again,
      app.run && !app.run.training && h('p', { class: 'howto__small' }, 'Your route is saved. You can carry on with it afterwards.')),
  };
}
