// The Locker: one hat, one bag, one charm, one companion.

import { h, fill } from '../dom.js';
import { GEAR, GEAR_SLOTS, MAX_STARS } from '../../data/gear.js';
import { COMPANIONS } from '../../data/companions.js';
import { equip, setCompanion } from '../../core/meta.js';
import { glyph, pic } from './parts.js';

const SLOT_LABEL = { hat: 'Hat', bag: 'Bag', charm: 'Lucky charm' };

const stars = (n) => h('span', { class: 'stars', 'aria-hidden': 'true' },
  Array.from({ length: MAX_STARS }, (_, i) => h('span', { class: i < n ? 'on' : '' }, glyph('elite'))));

export function lockerPage(app) {
  const { meta } = app;
  const body = h('div', { class: 'locker' });

  // One hook or shelf in the locker: the things that fit there, and a tag for the one in use.
  function shelf(title, things, inUse, note) {
    return h('section', { class: 'locker__shelf' },
      h('h3', {}, title),
      h('div', { class: 'locker__things' }, things),
      h('p', { class: 'locker__note' }, inUse ? [h('b', {}, inUse), ' ', note] : note));
  }

  function thing({ key, name, found, used, level, hint, use }) {
    return h('button', {
      class: `thing ${used ? 'thing--used' : ''} ${found ? '' : 'thing--missing'}`,
      disabled: !found, 'aria-pressed': String(Boolean(used)),
      'aria-label': found ? `${name}. ${hint}` : `Not found yet. ${hint}`,
      onclick: use,
    },
      h('span', { class: 'thing__pic' }, pic(key)),
      level !== undefined && found && stars(level),
      !found && h('span', { class: 'thing__hint' }, hint));
  }

  function gearShelf(slot) {
    const worn = meta.gear.equipped[slot];
    const things = Object.values(GEAR).filter((g) => g.slot === slot).map((g) => {
      const level = meta.gear.owned[g.id] ?? 0;
      return thing({
        key: g.img, name: g.name, found: level > 0, used: worn === g.id, level,
        hint: level ? g.desc(level) : 'Not found',
        use: () => change(() => equip(meta, slot, g.id), `${g.name}. ${g.desc(level)}.`),
      });
    });
    const g = GEAR[worn];
    return shelf(SLOT_LABEL[slot], things, g && `${g.name}.`,
      g ? `${g.desc(meta.gear.owned[worn])}.` : 'Nothing here. Elites and bosses drop these.');
  }

  function friendShelf() {
    const things = Object.values(COMPANIONS).map((c) => thing({
      key: c.img, name: c.name, found: meta.companions.includes(c.id), used: meta.companion === c.id,
      hint: meta.companions.includes(c.id) ? c.ability : c.unlock.text,
      use: () => change(() => setCompanion(meta, c.id), `${c.name} comes along.`),
    }));
    const c = COMPANIONS[meta.companion];
    return shelf('Company', things, c && `${c.name}.`, c ? c.ability : 'You walk alone.');
  }

  function change(action, message) {
    if (!action().ok) return;
    app.saveMeta();
    app.sound('stamp');
    const focused = [...body.querySelectorAll('.thing')].indexOf(document.activeElement);
    draw();
    body.querySelectorAll('.thing')[focused]?.focus({ preventScroll: true });
    app.say(message);
    app.home?.refresh();
  }

  function draw() {
    fill(body, GEAR_SLOTS.map(gearShelf), friendShelf());
  }

  draw();
  return { title: 'Gear', className: 'page--locker', body: [h('p', { class: 'page__intro' }, 'Elites and bosses drop gear. Only what you wear counts, one of each kind.'), body] };
}
