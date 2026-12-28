// The stamp draft: an envelope addressed to whoever carries the mail, with three stamps along its top edge.

import { h, fill, animate, wait, reducedMotion } from '../dom.js';
import { STAMP_BY_ID, FAMILIES, RARITIES, familyCounts } from '../../data/stamps.js';
import { CARRIERS, forCarrier } from '../../data/carriers.js';
import { CHAPTER_BY_ID } from '../../data/chapters.js';
import {
  postmark, stampEl, setPips, rankChange, plainButton, rubberStamp, wordNotes,
} from './parts.js';

const SOURCE_TEXT = {
  level: (run) => `You are now level ${run.level}. Pick one stamp.`,
  early: () => 'Early Bird: a free stamp to start with. Pick one.',
  elite: () => 'You beat a tough one, so you get an extra stamp. Pick one.',
  event: () => 'It came with the paperwork. Pick one stamp.',
  shop: () => 'Paid for. No refunds. Pick one stamp.',
  fork: () => 'Found on the harder road. Pick one stamp.',
};

export const SKIP_COINS = 12;

// What the player needs to know about one offered stamp.
function details(run, option) {
  const stamp = STAMP_BY_ID[option.id];
  const family = FAMILIES[stamp.family];
  const owned = run.stamps.find((s) => s.id === option.id);
  const before = familyCounts(run.stamps)[stamp.family];
  const after = owned ? before : before + 1;
  const goal = after <= 2 ? 2 : 4;
  const bonus = goal === 2 ? family.two : family.four;
  const reached = !owned && after === goal;
  const setLine = after > 4
    ? 'You have the whole set.'
    : `${reached ? `Makes ${goal}, so you also get` : `Own ${goal} different ones for`}: ${bonus}.`;
  return {
    stamp, family, owned, after, reached,
    effect: rankChange(stamp, owned?.rank ?? 0, option.rank, run.carrier),
    rankText: owned ? `Rank ${owned.rank} to ${option.rank}` : 'New',
    setText: `${family.label} family`,
    setLine: forCarrier(setLine, run.carrier),
    // The common rarity needs no note under every other stamp.
    notes: `${stamp.desc(option.rank)} ${setLine} ${stamp.rarity === 'standard' ? '' : RARITIES[stamp.rarity].label}`,
  };
}

export function createDraftView(app, { onPick, onReroll, onSkip }) {
  const { run } = app;
  const row = h('div', { class: 'draft__row' });
  const letter = h('div', { class: 'draft__letter', 'aria-live': 'polite' });
  const pick = rubberStamp('Stick it on', () => take(selected), { className: 'draft__pick' });
  const reroll = h('button', { class: 'slip', onclick: () => onReroll() }, h('span', { class: 'num' }));
  const skip = plainButton(`Skip, get ${SKIP_COINS} coins`, () => onSkip());
  const el = h('section', { class: 'draft', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Choose a stamp' },
    row,
    h('div', { class: 'draft__envelope' },
      letter,
      h('div', { class: 'draft__actions' }, reroll, pick, skip)));

  let cards = [];
  let selected = -1;
  let taken = false;

  function address() {
    return h('div', { class: 'draft__address' },
      h('p', { class: 'draft__source' }, (SOURCE_TEXT[run.draft.source] ?? SOURCE_TEXT.event)(run)),
      h('p', {}, h('b', {}, `To: ${CARRIERS[run.carrier].name}`), h('span', {}, `Day ${run.day}, ${CHAPTER_BY_ID[run.chapterId].name}`),
        h('span', {}, 'Tap a stamp to read it')));
  }

  function select(i) {
    if (taken || !cards[i]) return;
    if (i === selected) {
      take(i);
      return;
    }
    selected = i;
    app.sound('ui');
    cards.forEach((card, n) => {
      card.classList.toggle('offer--up', n === i);
      card.setAttribute('aria-pressed', String(n === i));
    });
    pick.disabled = false;
    describe(i);
  }

  // Writes stamp `i` on the envelope, or the address when there is none.
  function describe(i) {
    if (i < 0) {
      fill(letter, address());
      return;
    }
    const option = run.draft.options[i];
    const d = details(run, option);
    fill(letter, h('div', { class: 'draft__detail', style: { '--fam': d.family.color } },
      h('div', { class: 'draft__name' },
        h('h3', {}, d.stamp.name),
        h('span', { class: `rarity rarity--${d.stamp.rarity}` }, RARITIES[d.stamp.rarity].label),
        h('span', { class: 'draft__rank' }, d.rankText)),
      h('p', { class: 'draft__effect' }, d.effect),
      h('p', { class: `draft__set ${d.reached ? 'draft__set--reached' : ''}` },
        h('span', { class: 'setname' }, d.setText), setPips(d.after), h('span', {}, d.setLine)),
      wordNotes(d.notes, run.carrier)));
  }

  async function take(i) {
    if (taken || i < 0) return;
    taken = true;
    pick.disabled = true;
    const card = cards[i];
    const mark = postmark({ top: 'POSSUM POST', mid: `DAY ${run.day}`, bottom: 'CANCELLED', waves: true, className: 'offer__cancel' });
    card.append(mark);
    app.sound('stamp');
    cards.forEach((other, n) => n !== i && other.classList.add('offer--left'));
    await animate(mark, [
      { transform: 'scale(2.4) rotate(-20deg)', opacity: 0 },
      { transform: 'scale(1) rotate(-9deg)', opacity: 1 },
    ], { duration: 170, easing: 'ease-in' });
    await animate(card, [
      { transform: 'translateY(0) scale(1.08, 0.94)' }, { transform: 'translateY(-10px) scale(1)' },
    ], { duration: 130, easing: 'ease-out' });
    if (!reducedMotion()) await wait(260);
    await onPick(i);
  }

  function show() {
    const { draft } = run;
    selected = -1;
    taken = false;
    pick.disabled = true;
    cards = draft.options.map((option, i) => {
      const d = details(run, option);
      const label = `${d.stamp.name}. ${RARITIES[d.stamp.rarity].label} ${d.family.label} stamp, ${d.rankText}. ${forCarrier(d.stamp.desc(option.rank), run.carrier)} ${d.setText}. ${d.setLine}`;
      return h('button', {
        class: 'offer', 'aria-label': label, 'aria-pressed': 'false',
        onclick: () => select(i),
        onpointerenter: (e) => e.pointerType === 'mouse' && !taken && describe(i),
        onpointerleave: (e) => e.pointerType === 'mouse' && !taken && describe(selected),
      },
        stampEl(option.id, option.rank, { size: 'big', name: true }),
        h('span', { class: `offer__flag ${d.owned ? 'offer__flag--up' : ''}` }, d.rankText),
        h('span', { class: 'offer__effect' }, d.effect));
    });
    fill(row, cards);
    fill(letter, address());
    // The practice walk has one lesson per draft, so there is nothing to swap or skip.
    reroll.hidden = !draft.canReroll;
    skip.hidden = Boolean(run.training) || run.draft.source === 'early';
    reroll.lastChild.textContent = `Swap all (${run.rerolls})`;
    reroll.setAttribute('aria-label', `Ask for other stamps. ${run.rerolls} left.`);
    app.say(`Choose a stamp. ${cards.map((c, i) => `${i + 1}: ${STAMP_BY_ID[draft.options[i].id].name}`).join('. ')}`);
    cards.forEach((card, i) => animate(card, [
      { transform: 'translateY(60px) rotate(8deg)', opacity: 0 }, { transform: 'none', opacity: 1 },
    ], { duration: 260, delay: 90 + i * 70, easing: 'cubic-bezier(0.3, 1.5, 0.5, 1)' }));
  }

  show();
  return {
    el, show, select,
    confirm: () => (selected < 0 ? select(0) : pick.click()),
  };
}
