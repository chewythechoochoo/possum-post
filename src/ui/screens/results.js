// The end of a route: a delivery receipt that prints line by line.

import { h, animate, wait, reducedMotion, plural } from '../dom.js';
import { CARRIERS } from '../../data/carriers.js';
import { CHAPTER_BY_ID } from '../../data/chapters.js';
import { GEAR } from '../../data/gear.js';
import { TRAINING } from '../../data/training.js';
import { newsLine, pic, postmark, rubberStamp } from './parts.js';

const VERDICT = {
  win: { title: 'Delivered', mark: 'DELIVERED', tone: 'sage', pose: 'cheer' },
  lose: { title: 'Returned to sender', mark: 'RETURNED', tone: 'coral', pose: 'hurt', why: 'Your health ran out, so the route ends here. You keep your coins.' },
  abandoned: { title: 'Handed in early', mark: 'HANDED IN', tone: 'postal', pose: 'idle' },
};

const PARTY_KINDS = ['place', 'companion', 'carrier'];

const PRACTICE = { title: 'Practice complete', mark: 'HIRED', tone: 'sage', pose: 'cheer' };

// Only the possum looks the part lying down. The others are curled up or in the air.
const poseOf = ({ pose }, carrier) => `${CARRIERS[carrier].img}_${pose === 'hurt' && carrier === 'possum' ? 'dead' : pose}`;

export function createResultsView(app, run, result) {
  const chapter = CHAPTER_BY_ID[run.chapterId];
  const name = run.training ? TRAINING.name : chapter.name;
  const verdict = run.training ? PRACTICE : VERDICT[run.result];
  const { tally } = run;
  const item = (label, value, className = '') => h('li', { class: `receipt__item ${className}` },
    h('span', {}, label), h('i'), h('span', { class: 'num' }, value));

  const lines = [
    item('Days survived', tally.daysSurvived),
    item('Nuisances cleared', tally.kills),
    tally.fooled > 0 && item('Enemies fooled', tally.fooled),
    h('li', { class: 'receipt__rule' }),
    result.breakdown.map((b) => item(b.label, b.amount)),
    h('li', { class: 'receipt__item receipt__total' }, h('span', {}, 'Coins'), h('i'),
      h('span', { class: 'coins' }, pic('ic_coin'), h('span', { class: 'num' }, result.coins))),
    (result.gear.length > 0 || result.unlocks.length > 0 || result.newBest) && h('li', { class: 'receipt__rule' }),
    result.newBest && h('li', { class: 'receipt__note' }, pic('ic_letter'), `New record: day ${run.day}`),
    result.gear.map((g) => h('li', { class: 'receipt__note' }, pic(GEAR[g.id].img), g.stars > 1 ? `${GEAR[g.id].name}, now ${plural(g.stars, 'star')}` : `${GEAR[g.id].name}. Put it on under Gear`)),
    result.unlocks.map((u) => h('li', { class: 'receipt__note' }, newsLine(u))),
    result.unlocks.some((u) => PARTY_KINDS.includes(u.kind)) && h('li', { class: 'receipt__hint' }, 'You choose who walks at the post office, under Party.'),
  ].flat().filter(Boolean);

  const mark = postmark({ top: 'POSSUM POST', mid: `DAY ${run.day}`, bottom: verdict.mark, waves: true, className: `receipt__mark tone-${verdict.tone}` });
  const list = h('ul', { class: 'receipt__lines' }, lines);
  const paper = h('article', { class: 'receipt' },
    h('header', {}, h('p', { class: 'receipt__office' }, 'Possum Post, delivery receipt'),
      h('h1', {}, verdict.title), h('p', {}, `${name}, day ${run.day}`), verdict.why && h('p', { class: 'receipt__why' }, verdict.why)),
    list,
    h('p', { class: 'receipt__text' }, run.ending.line),
    mark);
  const done = rubberStamp('File it', () => app.showHome(), { className: 'rubber--wide' });
  const scroller = h('div', { class: 'results__scroll' }, paper);
  const el = h('main', { class: 'screen results', 'data-wrap': chapter.id },
    h('div', { class: 'results__slot' }, pic(poseOf(verdict, run.carrier), 'results__carrier')), scroller, h('div', { class: 'results__foot' }, done));

  let hurry = false;
  scroller.addEventListener('pointerdown', () => { hurry = true; });

  async function print() {
    mark.classList.add('hidden');
    if (!reducedMotion()) {
      lines.forEach((line) => line.classList.add('unprinted'));
      for (const line of lines) {
        if (!el.isConnected) return;
        line.classList.remove('unprinted');
        if (hurry) continue;
        app.sound('ui');
        scroller.scrollTop = Math.max(0, line.offsetTop - scroller.clientHeight + 90);
        await animate(line, [{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: 130, easing: 'steps(6)' });
        await wait(45);
      }
    }
    mark.classList.remove('hidden');
    if (!hurry) scroller.scrollTop = scroller.scrollHeight;
    app.sound('stamp');
    await animate(mark, [{ transform: 'scale(2.2) rotate(-30deg)', opacity: 0 }, { transform: 'scale(1) rotate(-14deg)', opacity: 1 }],
      { duration: 180, easing: 'ease-in' });
    if (!hurry) scroller.scrollTo({ top: 0, behavior: 'smooth' }); // back to what happened
  }

  app.say(`${verdict.title}. ${plural(tally.daysSurvived, 'day')} survived, ${plural(result.coins, 'coin')} earned.`);
  return { el, print, main: () => done.click() };
}
