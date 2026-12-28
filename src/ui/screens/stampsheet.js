// Everything you carry on this route: stamps with their text, set progress, and final stats.

import { h } from '../dom.js';
import { heroStats } from '../../core/run.js';
import { STAMP_BY_ID, FAMILIES, familyCounts } from '../../data/stamps.js';
import { stampEl, setPips } from './parts.js';

const pct = (v) => `${Math.round(v * 100)}%`;

const STATS = [
  ['Health', (s) => Math.round(s.maxHp), 'the most you can have'],
  ['Attack', (s) => Math.round(s.atk * 10) / 10, 'how hard you hit'],
  ['Defence', (s) => Math.round(s.def * 10) / 10, 'makes hits on you smaller'],
  ['Crit', (s) => pct(s.crit), 'chance of a much harder hit'],
  ['Crit damage', (s) => pct(s.critDmg), 'how hard a crit hits'],
  ['Combo', (s) => pct(s.combo), 'chance to hit again at once'],
  ['Counter', (s) => pct(s.counter), 'chance to hit back when hit'],
  ['Lifesteal', (s) => pct(s.lifesteal), 'share of your damage that heals you'],
];

export function stampSheetPage(app) {
  const { run } = app;
  const counts = familyCounts(run.stamps);
  const stats = heroStats(run);

  const sets = Object.values(FAMILIES).filter((f) => counts[f.id] > 0).map((family) => {
    const count = counts[family.id];
    const bonus = (at, text) => h('p', { class: `set__bonus ${count >= at ? 'set__bonus--on' : ''}`, 'aria-label': `With ${at} different ones: ${app.forCarrier(text)}` }, h('b', { class: 'num' }, at), app.forCarrier(text));
    return h('section', { class: 'set', style: { '--fam': family.color } },
      h('header', { class: 'set__head' }, h('h3', {}, family.label), h('span', { class: 'num' }, `${Math.min(count, 4)}/4`), setPips(count)),
      h('div', { class: 'set__bonuses' }, bonus(2, family.two), bonus(4, family.four)),
      h('ul', { class: 'set__stamps' }, run.stamps.filter((s) => STAMP_BY_ID[s.id].family === family.id).map((s) => h('li', {},
        stampEl(s.id, s.rank, { size: 'small' }),
        h('div', {}, h('p', {}, h('b', {}, STAMP_BY_ID[s.id].name), h('span', { class: 'set__rank' }, `Rank ${s.rank}`)),
          h('p', {}, app.forCarrier(STAMP_BY_ID[s.id].desc(s.rank))))))));
  });

  return {
    title: 'Your stamps',
    className: 'page--sheet',
    body: h('div', { class: 'carried' },
      sets.length ? sets : h('p', { class: 'carried__none' }, 'Nothing stuck on yet. Level up, or be kind to strangers.'),
      h('section', { class: 'numbers' }, h('h3', {}, 'Your numbers'),
        h('dl', {}, STATS.map(([label, value, meaning]) => h('div', {}, h('dt', {}, label, h('small', {}, meaning)), h('dd', { class: 'num' }, value(stats))))))),
  };
}
