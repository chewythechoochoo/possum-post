// The stamp album: every stamp by family, with the set bonuses, and a caption for the one you look at.

import { h, fill } from '../dom.js';
import { STAMPS, FAMILIES, RARITIES } from '../../data/stamps.js';
import { ruleProgress } from '../../core/meta.js';
import { meter, stampEl } from './parts.js';

export function albumPage(app) {
  const { album, unlocked } = app.meta;
  const caption = h('div', { class: 'album__caption', 'aria-live': 'polite' });
  const buttons = new Map();
  const isLocked = (stamp) => Boolean(stamp.unlock) && !album[stamp.id] && !unlocked.stamps.includes(stamp.id);

  function about(stamp) {
    if (album[stamp.id]) {
      return h('ol', { class: 'album__ranks' }, [1, 2, 3].map((rank) => h('li', {}, app.forCarrier(stamp.desc(rank)))));
    }
    if (isLocked(stamp)) {
      const { have, need } = ruleProgress(app.meta, stamp.unlock);
      return [h('p', {}, 'Locked, so it does not turn up on routes yet. To unlock: ', h('b', {}, `${stamp.unlock.text}.`)), meter(have, need)];
    }
    return h('p', {}, `Not collected yet. Draw this ${FAMILIES[stamp.family].label} stamp on a route to read what it does.`);
  }

  function look(stamp) {
    for (const [id, button] of buttons) button.setAttribute('aria-pressed', String(id === stamp.id));
    fill(caption,
      h('p', { class: 'album__name' }, h('b', {}, stamp.name),
        h('span', { class: `rarity rarity--${stamp.rarity}` }, RARITIES[stamp.rarity].label)),
      about(stamp));
  }

  function tile(stamp) {
    const collected = Boolean(album[stamp.id]);
    const locked = isLocked(stamp);
    const state = collected ? '' : locked ? ', locked' : ', not collected yet';
    const button = h('button', { class: 'album__stamp', 'aria-label': `${stamp.name}${state}`, onclick: () => look(stamp) },
      stampEl(stamp.id, 0, { collected, locked }));
    buttons.set(stamp.id, button);
    return button;
  }

  const pages = Object.values(FAMILIES).map((family) => h('section', { class: 'album__page', style: { '--fam': family.color } },
    h('header', {}, h('h3', {}, family.label),
      h('p', {}, h('b', {}, 'Any 2:'), app.forCarrier(family.two)), h('p', {}, h('b', {}, 'Any 4:'), app.forCarrier(family.four))),
    h('div', { class: 'album__row' }, STAMPS.filter((s) => s.family === family.id).map(tile))));

  const found = STAMPS.filter((s) => album[s.id]).length;
  const locked = STAMPS.filter(isLocked).length;
  fill(caption, h('p', { class: 'album__name' }, h('b', {}, `${found} of ${STAMPS.length} stamps collected`)),
    h('p', {}, `Every stamp you have ever found. This is only to look at: each new route starts with none.${locked ? ' A stamp with a lock has to be earned first. Tap it to see how.' : ''}`));

  return { title: 'Stamp album', className: 'page--album', body: h('div', { class: 'album' }, pages), foot: caption };
}
