// The Sorting Room: permanent upgrades, filed as letters on wooden shelves.

import { h, fill, animate } from '../dom.js';
import { UPGRADES } from '../../data/upgrades.js';
import { buyUpgrade, upgradeCost } from '../../core/meta.js';
import { pic, coins } from './parts.js';

export function sortingPage(app) {
  const { meta } = app;
  const list = h('ul', { class: 'shelves' });

  function row(upgrade) {
    const level = meta.upgrades[upgrade.id] ?? 0;
    const max = upgrade.costs.length;
    const cost = level < max ? upgradeCost(meta, upgrade.id) : null;
    const slot = h('span', { class: 'shelf__slot', role: 'img', 'aria-label': `Level ${level} of ${max}` },
      upgrade.costs.map((_, i) => h('i', { class: i < level ? 'on' : '' })));
    const buy = cost === null
      ? h('span', { class: 'shelf__full' }, 'Full')
      : h('button', {
        class: 'price', disabled: meta.coins < cost,
        'aria-label': `${upgrade.name}, level ${level + 1}, ${cost} coins`,
        onclick: () => purchase(upgrade),
      }, coins(cost));
    return h('li', { class: 'shelf', 'data-id': upgrade.id },
      h('span', { class: 'shelf__icon' }, pic(upgrade.icon)),
      h('div', { class: 'shelf__text' },
        h('h3', {}, upgrade.name),
        h('p', { class: 'shelf__flavour' }, upgrade.flavour),
        h('p', { class: 'shelf__effect' }, level > 0 && h('span', {}, `Now: ${upgrade.effect(level)}`),
          cost !== null && h('b', {}, `Next: ${upgrade.effect(level + 1)}`))),
      h('div', { class: 'shelf__side' }, slot, buy));
  }

  function purchase(upgrade) {
    if (!buyUpgrade(meta, upgrade.id).ok) return;
    app.saveMeta();
    app.sound('coin');
    app.refreshPurses();
    draw();
    const level = meta.upgrades[upgrade.id];
    app.say(`${upgrade.name} is now level ${level}. ${upgrade.effect(level)}.`);
    const fresh = list.querySelector(`[data-id="${upgrade.id}"]`);
    fresh.querySelector('.price:enabled')?.focus({ preventScroll: true });
    animate(fresh.querySelectorAll('.shelf__slot i')[level - 1],
      [{ transform: 'translateY(-34px) rotate(-14deg)' }, { transform: 'translateY(3px) scaleY(0.85)', offset: 0.7 }, { transform: 'none' }],
      { duration: 300, easing: 'ease-in' });
  }

  function draw() {
    fill(list, UPGRADES.map(row));
  }

  draw();
  return { title: 'Upgrades', purse: true, className: 'page--wood', body: [h('p', { class: 'page__intro' }, 'These last for ever and count on every route.'), list] };
}
