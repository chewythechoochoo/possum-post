// Battle controls on the delivery sheet: zip meter, speed, the carrier's button (Play Dead), and the stamps in use.

import { h, fill, plural } from '../dom.js';
import { CARRIERS } from '../../data/carriers.js';
import { ENEMIES } from '../../data/enemies.js';
import { pic, stampEl, stampLabel } from './parts.js';

export const SPEEDS = [1, 2, 4];

function foesLine(enemies) {
  const counts = new Map();
  for (const { id } of enemies) counts.set(id, (counts.get(id) ?? 0) + 1);
  return [...counts].map(([id, n]) => (n > 1 ? `${ENEMIES[id].name} x${n}` : ENEMIES[id].name)).join(', ');
}

export function createFightPanel(app, battle) {
  const { run } = app;
  const { img, trick } = CARRIERS[run.carrier];

  const round = h('span', { class: 'ticket__round num' }, 'Round 1');
  const names = h('span', { class: 'ticket__names' });
  const trait = h('span', { class: 'ticket__trait' });
  const ticket = h('button', { class: 'ticket', onclick: () => app.openFoes() },
    round, h('span', { class: 'ticket__foe' }, names, trait));

  const zipFill = h('span', { class: 'zip__closed' });
  const zipPull = h('span', { class: 'zip__pull' });
  const zipWord = h('span', { class: 'zip__word' }, h('b', {}, 'Zip'), ' full = Special Delivery');
  const zip = h('div', { class: 'zip', role: 'meter', 'aria-label': 'Zip. When it is full you throw a Special Delivery.', 'aria-valuemin': 0, 'aria-valuemax': 100 },
    zipWord, h('span', { class: 'zip__track' }, zipFill, zipPull));

  const speedButtons = SPEEDS.map((n) => h('button', { class: 'speed__step num', 'aria-label': `Speed ${n} times`, onclick: () => app.setSpeed(n) }, `${n}x`));
  const speed = h('div', { class: 'speed', role: 'group', 'aria-label': 'Speed' }, speedButtons);

  const deadLabel = h('span', { class: 'dead__label' }, trick.name);
  const deadHint = h('span', { class: 'dead__hint' });
  const charges = h('span', { class: 'dead__charges' });
  const uses = h('span', { class: 'dead__uses' });
  const dead = h('button', { class: 'dead', onclick: () => app.playDead() },
    pic(`${img}_dead`, 'dead__pic'),
    h('span', { class: 'dead__words' }, deadLabel, deadHint, h('span', { class: 'dead__row' }, charges, uses)));
  const deadSpot = h('div', { class: 'fight__dead' }, dead);
  const nothing = h('p', { class: 'fight__nothing' }, 'Nothing for you to press yet.');

  const minis = new Map(run.stamps.map((s) => [s.id, h('span', { class: 'mini' }, stampEl(s.id, s.rank, { size: 'mini' }))]));
  const sheet = h('button', {
    class: 'ministamps', onclick: () => app.openStampSheet(),
    'aria-label': `Your stamps: ${run.stamps.map(stampLabel).join(', ') || 'none yet'}`,
  }, minis.size ? [...minis.values()] : h('span', { class: 'ministamps__none' }, 'No stamps yet. Just you and your arm.'));

  const el = h('div', { class: 'fight' }, h('div', { class: 'fight__top' }, zip, speed), deadSpot, sheet);

  let heavy = false;

  const panel = {
    el,
    ticket,
    dead,

    // Practice fights leave out the controls that have not been explained yet.
    showControls({ dead: withDead = true, speed: withSpeed }) {
      fill(deadSpot, withDead ? dead : nothing);
      if (withSpeed !== undefined) speed.hidden = !withSpeed;
    },

    canPress: () => dead.isConnected,

    setSpeed(n) {
      speedButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(SPEEDS[i] === n)));
    },

    // Reads the live state. Called after every beat and after every press of Play Dead.
    sync() {
      const { state } = battle;
      const { hero } = state;
      round.textContent = state.round ? `Round ${state.round}` : 'Fight';
      const front = state.enemies.find((e) => e.alive) ?? state.enemies[0];
      names.textContent = foesLine(state.enemies.filter((e) => e.alive).length ? state.enemies.filter((e) => e.alive) : state.enemies);
      trait.textContent = app.forCarrier(ENEMIES[front.id].traitText);

      const value = Math.min(100, Math.round(hero.zip));
      zip.style.setProperty('--zip', value / 100);
      zip.setAttribute('aria-valuenow', value);
      zip.classList.toggle('zip--full', value >= 100);

      heavy = state.enemies.some((e) => e.alive && e.intent === 'heavy' && !e.stunned);
      panel.syncDead();
    },

    syncDead() {
      const { hero, over } = battle.state;
      const danger = heavy && !hero.playingDead && !over;
      dead.disabled = !battle.canPlayDead();
      dead.classList.toggle('dead--down', hero.playingDead);
      dead.classList.toggle('dead--now', danger && !dead.disabled);
      deadLabel.textContent = hero.playingDead ? trick.on : trick.name;
      if (hero.playingDead) deadHint.textContent = trick.during;
      else if (hero.charges < 1) deadHint.textContent = 'One comes back every few rounds.';
      else if (danger) deadHint.textContent = `Heavy hit coming. ${trick.now}`;
      else deadHint.textContent = 'Save it for the red mark.';
      fill(charges, Array.from({ length: hero.maxCharges }, (_, i) => h('i', { class: i < hero.charges ? 'on' : '' })));
      uses.textContent = hero.charges ? `${plural(hero.charges, 'use')} left` : 'No uses left';
      dead.setAttribute('aria-label', `${deadLabel.textContent}. ${plural(hero.charges, 'use')} left. ${deadHint.textContent}`);
    },

    // The parts that change on a single event rather than at the end of a beat.
    onEvents(events) {
      for (const event of events) {
        if (event.t === 'confiscate') minis.get(event.stampId)?.classList.add('mini--taken');
        if (event.t === 'restore') minis.get(event.stampId)?.classList.remove('mini--taken');
        if (event.t === 'telegraph') app.say(`${event.name}. Heavy attack coming.`);
      }
    },
  };

  panel.sync();
  return panel;
}
