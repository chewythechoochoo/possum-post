// Small notices: pause, boss and enemy traits, found gear, and what the office owes you.

import { h } from '../dom.js';
import { ENEMIES } from '../../data/enemies.js';
import { GEAR } from '../../data/gear.js';
import { previewRoute, nextBoss } from '../../core/run.js';
import { glyph, newsLine, pic, plainButton, rubberStamp } from './parts.js';

export function pauseNotice(app, close) {
  const act = (action) => () => { close(); action(); };
  return {
    title: 'On a break',
    className: 'notice--pause',
    body: [
      h('p', {}, 'The mail can wait a moment.'),
      rubberStamp('Carry on', close, { className: 'rubber--wide' }),
      h('div', { class: 'notice__stack' },
        plainButton('Your stamps', () => app.openStampSheet()),
        plainButton('How to play', () => app.openPage('howto')),
        plainButton('Settings', () => app.openPage('settings')),
        app.run.training
          ? plainButton('Skip the practice walk', act(() => app.skipTraining()))
          : [
            plainButton('Back to the post office', act(() => app.leaveRoute())),
            plainButton('Give up this route', act(() => app.confirmAbandon()), 'slip--danger'),
          ]),
      !app.run.training && h('p', { class: 'notice__small' }, 'Leaving saves the route. An unfinished fight starts again from the top.'),
    ],
  };
}

export function abandonNotice(app, close) {
  return {
    title: 'Hand in the bag?',
    body: [
      h('p', {}, 'The route ends here. You keep every coin you earned and lose the stamps.'),
      h('div', { class: 'form__pair' },
        plainButton('Keep walking', close),
        plainButton('Hand it in', () => { close(); app.abandon(); }, 'slip--danger')),
    ],
  };
}

export function routeNotice(app, close) {
  const boss = nextBoss(app.run);
  return {
    title: 'The road ahead',
    body: [
      boss && h('div', { class: 'foe foe--boss' },
        h('span', { class: 'foe__pic' }, pic(ENEMIES[boss.id].img)),
        h('div', {}, h('h3', {}, boss.name), h('p', { class: 'foe__when' }, `Boss, day ${boss.day}`), h('p', {}, app.forCarrier(boss.traitText)))),
      h('ol', { class: 'ahead' }, previewRoute(app.run, 5).map((d) => h('li', { class: `day--${d.kind}` },
        h('span', { class: 'day__mark' }, glyph(d.kind)), h('span', { class: 'num' }, `Day ${d.day}`), h('span', {}, d.label)))),
      plainButton('Fold it up', close, 'slip--main'),
    ],
  };
}

export function foesNotice(app, close) {
  const ids = [...new Set(app.battle.state.enemies.map((e) => e.id))];
  return {
    title: 'In your way',
    body: [
      ids.map((id) => h('div', { class: 'foe' },
        h('span', { class: 'foe__pic' }, pic(ENEMIES[id].img)),
        h('div', {}, h('h3', {}, ENEMIES[id].name), h('p', {}, app.forCarrier(ENEMIES[id].traitText))))),
      plainButton('Noted', close, 'slip--main'),
    ],
  };
}

export function gearNotice(app, close, { id, stars }) {
  const gear = GEAR[id];
  return {
    title: 'A parcel for you',
    className: 'notice--gear',
    body: [
      h('div', { class: 'found' }, pic('ic_bigparcel', 'found__box'), pic(gear.img, 'found__thing')),
      h('h3', {}, gear.name),
      h('p', {}, `${app.forCarrier(gear.desc(stars))}.`),
      h('p', { class: 'notice__small' }, stars > 1 ? 'You had one already, so it gains a star.' : 'When the route ends you can put it on, under Gear.'),
      rubberStamp('Keep it', close, { className: 'rubber--wide' }),
    ],
  };
}

// Goals that were already met before the game knew about them, for example in an older save.
export function newsNotice(app, close, unlocks) {
  return {
    title: 'News for you',
    className: 'notice--news',
    body: [
      h('p', {}, 'The office has caught up on its paperwork. You had already earned all of this. Look under Party and Goals for more.'),
      h('ul', { class: 'news' }, unlocks.map((u) => h('li', {}, newsLine(u)))),
      rubberStamp('Thank you', close, { className: 'rubber--wide' }),
    ],
  };
}
