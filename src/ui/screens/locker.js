// The Locker: one hat, one bag, one lucky charm.

import { h, fill } from '../dom.js';
import { GEAR, GEAR_SLOTS, MAX_STARS } from '../../data/gear.js';
import { equip } from '../../core/meta.js';
import { glyph, pickCard } from './parts.js';

const SLOT_LABEL = { hat: 'Hat', bag: 'Bag', charm: 'Lucky charm' };

const stars = (n) => h('span', { class: 'stars', role: 'img', 'aria-label': `${n} of ${MAX_STARS} stars` },
  Array.from({ length: MAX_STARS }, (_, i) => h('span', { class: i < n ? 'on' : '' }, glyph('elite'))));

export function lockerPage(app) {
  const { meta } = app;
  const body = h('div', { class: 'locker' });

  function shelf(slot) {
    const worn = meta.gear.equipped[slot];
    const level = (g) => meta.gear.owned[g.id] ?? 0;
    const things = Object.values(GEAR).filter((g) => g.slot === slot).sort((a, b) => Boolean(level(b)) - Boolean(level(a)));
    return h('section', { class: 'locker__shelf' },
      h('h3', {}, SLOT_LABEL[slot]),
      things.map((g) => {
        const found = level(g) > 0;
        const effect = app.forCarrier(g.desc(level(g) || 1));
        return pickCard({
          key: g.img, name: g.name, chosen: worn === g.id, explain: g.desc(1), carrier: meta.carrier,
          stars: found && stars(level(g)),
          action: found ? (worn === g.id ? 'In use' : 'Use this one') : 'Not found yet',
          onclick: found && (() => change(() => equip(meta, slot, g.id), `${g.name}. ${effect}.`)),
        },
          h('span', {}, `${effect}.`));
      }));
  }

  function change(action, message) {
    if (!action().ok) return;
    app.saveMeta();
    app.sound('stamp');
    const focused = [...body.querySelectorAll('.pick')].indexOf(document.activeElement);
    draw();
    body.querySelectorAll('.pick')[focused]?.focus({ preventScroll: true });
    app.say(message);
    app.home?.refresh();
  }

  function draw() {
    fill(body, GEAR_SLOTS.map(shelf));
  }

  draw();
  return {
    title: 'Gear',
    className: 'page--locker',
    body: [
      h('div', { class: 'page__intro' },
        h('p', {}, 'Elites and bosses drop gear. Only what you use counts, one of each kind. Finding a piece again adds a star, which makes it stronger.'),
        app.run && h('p', { class: 'page__small' }, 'Your unfinished route keeps the gear it started with. This is for the next one.')),
      body],
  };
}
