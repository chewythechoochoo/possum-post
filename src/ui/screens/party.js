// The party: who carries the mail, and who comes along. The line-up stays in view while you choose.

import { h, fill, reducedMotion } from '../dom.js';
import { CARRIERS } from '../../data/carriers.js';
import { COMPANIONS, PARTY_PLACES } from '../../data/companions.js';
import { ruleProgress, setCarrier, togglePartner } from '../../core/meta.js';
import { meter, pic, pickCard } from './parts.js';

const shortName = ({ name }) => name.split(' the ')[0];

export function partyPage(app) {
  const { meta } = app;
  const fresh = app.takeFresh('party');
  const lineup = h('div', { class: 'lineup' });
  const body = h('div', { class: 'party' });

  // Pressing somebody in the line-up goes to where they are chosen.
  function spot(label, key, name, part, className = '') {
    return h('button', { class: `spot ${className}`, onclick: () => body.querySelector(part).scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth' }) },
      h('span', { class: 'spot__label' }, label),
      h('span', { class: 'spot__pic' }, key && pic(key)),
      h('span', { class: 'spot__name' }, name));
  }

  function drawLineup() {
    const carrier = CARRIERS[meta.carrier];
    fill(lineup,
      spot('Mail carrier', `${carrier.img}_idle`, shortName(carrier), '.party__carriers'),
      PARTY_PLACES.map((rule, i) => {
        const friend = COMPANIONS[meta.party[i]];
        if (i >= meta.unlocked.places) return spot('Locked place', 'ic_lock', rule.text, '.party__friends', 'spot--locked');
        return friend
          ? spot('Companion', friend.img, shortName(friend), '.party__friends')
          : spot('Free place', null, 'Nobody yet', '.party__friends', 'spot--free');
      }));
  }

  const howToEarn = (rule) => {
    const { have, need } = ruleProgress(meta, rule);
    return [h('span', { class: 'pick__rule' }, 'To unlock: ', h('b', {}, rule.text)), meter(have, need)];
  };

  function carrierCard({ id, name, img, about, perk, trick, unlock }) {
    const open = meta.unlocked.carriers.includes(id);
    const chosen = meta.carrier === id;
    return pickCard({
      key: `${img}_idle`, name, chosen, fresh: fresh.includes(`carrier:${id}`), explain: perk, toEarn: !open && howToEarn(unlock),
      action: open && (chosen ? 'Carries the mail' : 'Let them carry the mail'),
      onclick: open && (() => change(() => setCarrier(meta, id), `${name} carries the mail.`)),
    },
      h('span', {}, `${about} ${perk}`),
      h('span', {}, h('span', { class: 'pick__button' }, trick.name), ' ', trick.text));
  }

  function friendCard({ id, name, img, role, ability, unlock }) {
    const open = meta.unlocked.companions.includes(id);
    const chosen = meta.party.includes(id);
    const friends = meta.party.filter(Boolean);
    const full = friends.length >= meta.unlocked.places;
    const join = full ? `Take along. ${shortName(COMPANIONS[friends[0]])} stays home` : 'Take along';
    return pickCard({
      key: img, name, tag: role, chosen, fresh: fresh.includes(`companion:${id}`), explain: role, toEarn: !open && howToEarn(unlock),
      action: open && (chosen ? 'Comes along' : join),
      onclick: open && (() => change(() => togglePartner(meta, id), `${name} ${chosen ? 'stays home' : 'comes along'}.`)),
    },
      h('span', {}, ability));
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

  // Everybody you can choose, then everybody you cannot choose yet.
  const openFirst = (list, unlocked) => [...list.filter((x) => unlocked.includes(x.id)), ...list.filter((x) => !unlocked.includes(x.id))];

  function draw() {
    const { places, companions, carriers } = meta.unlocked;
    drawLineup();
    fill(body,
      app.run && h('p', { class: 'page__small' }, 'Your unfinished route keeps the party it started with. This is for the next one.'),
      h('h3', { class: 'party__carriers' }, 'Who carries the mail'),
      h('p', {}, 'This is who you play as. Each one has a different button for heavy hits.'),
      openFirst(Object.values(CARRIERS), carriers).map(carrierCard),
      h('h3', { class: 'party__friends' }, 'Who comes along'),
      h('p', {}, places > 1
        ? 'There is room for two. When both places are taken, the one who joined first stays home. Tap somebody who comes along to send them home.'
        : 'There is room for one. A second place opens when you clear Sunny Lane.'),
      openFirst(Object.values(COMPANIONS), companions).map(friendCard));
  }

  draw();
  return { title: 'Party', className: 'page--party', body: [lineup, body] };
}
