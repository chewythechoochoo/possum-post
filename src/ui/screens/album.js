// The stamp album: every stamp by family, with the set bonuses, and a caption for the one you look at.

import { h, fill } from '../dom.js';
import { STAMPS, FAMILIES, RARITIES } from '../../data/stamps.js';
import { stampEl } from './parts.js';

export function albumPage(app) {
  const { album } = app.meta;
  const caption = h('div', { class: 'album__caption', 'aria-live': 'polite' });
  const buttons = new Map();

  function look(stamp) {
    const seen = Boolean(album[stamp.id]);
    for (const [id, button] of buttons) button.setAttribute('aria-pressed', String(id === stamp.id));
    fill(caption,
      h('p', { class: 'album__name' }, h('b', {}, stamp.name),
        h('span', { class: `rarity rarity--${stamp.rarity}` }, RARITIES[stamp.rarity].label)),
      seen
        ? h('ol', { class: 'album__ranks' }, [1, 2, 3].map((rank) => h('li', {}, stamp.desc(rank))))
        : h('p', {}, `Not collected yet. Draw this ${FAMILIES[stamp.family].label} stamp on a route to read what it does.`));
  }

  const pages = Object.values(FAMILIES).map((family) => h('section', { class: 'album__page', style: { '--fam': family.color } },
    h('header', {}, h('h3', {}, family.label),
      h('p', {}, h('b', {}, '2'), family.two), h('p', {}, h('b', {}, '4'), family.four)),
    h('div', { class: 'album__row' }, STAMPS.filter((s) => s.family === family.id).map((stamp) => {
      const seen = Boolean(album[stamp.id]);
      const button = h('button', { class: 'album__stamp', 'aria-label': seen ? stamp.name : `${stamp.name}, not collected yet`, onclick: () => look(stamp) },
        stampEl(stamp.id, 0, { collected: seen }));
      buttons.set(stamp.id, button);
      return button;
    }))));

  const found = STAMPS.filter((s) => album[s.id]).length;
  fill(caption, h('p', { class: 'album__name' }, h('b', {}, `${found} of ${STAMPS.length} stamps collected`)),
    h('p', {}, 'Every stamp you have ever found on a route. This is a collection to look at: each new route starts with none.'));

  return { title: 'Stamp album', className: 'page--album', body: h('div', { class: 'album' }, pages), foot: caption };
}
