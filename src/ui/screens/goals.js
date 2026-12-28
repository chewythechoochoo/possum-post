// Goals: everything there is to earn, how, and how far along it is. The nearest ones come first.

import { h } from '../dom.js';
import { listGoals } from '../../core/meta.js';
import { glyph, meter, rewardOf } from './parts.js';

function row({ name, rule, reward, have, need, done }) {
  const { icon, tag } = rewardOf({ ...reward, name });
  return h('li', { class: `goal ${done ? 'goal--done' : ''}` },
    h('span', { class: 'goal__pic' }, icon),
    h('div', { class: 'goal__text' },
      h('p', { class: 'goal__name' }, h('b', {}, name), h('span', { class: 'goal__gives' }, tag)),
      h('p', { class: 'goal__rule' }, rule.text),
      !done && meter(have, need)),
    done && h('span', { class: 'goal__got' }, glyph('check'), 'Done'));
}

export function goalsPage(app) {
  app.takeFresh('goals');
  const goals = listGoals(app.meta);
  const open = goals.filter((g) => !g.done).sort((a, b) => b.have / b.need - a.have / a.need);
  const done = goals.filter((g) => g.done);
  const part = (title, list) => list.length > 0 && [h('h3', {}, title), h('ul', {}, list.map(row))];

  return {
    title: 'Goals',
    className: 'page--goals',
    body: h('div', { class: 'goals' },
      h('p', { class: 'page__intro' }, 'These fill up while you play, delivered or not. When one is full, you get what is on the tag at the end of that route.'),
      part('Nearest first', open),
      part(`Done, ${done.length} of ${goals.length}`, done)),
  };
}
