// The end of a route: a delivery receipt that prints line by line.

import { h, animate, wait, reducedMotion, plural } from '../dom.js';
import { CHAPTER_BY_ID } from '../../data/chapters.js';
import { COMPANIONS } from '../../data/companions.js';
import { GEAR } from '../../data/gear.js';
import { TRAINING } from '../../data/training.js';
import { pic, postmark, rubberStamp } from './parts.js';

const VERDICT = {
  win: { title: 'Delivered', mark: 'DELIVERED', tone: 'sage', pose: 'hero_cheer' },
  lose: { title: 'Returned to sender', mark: 'RETURNED', tone: 'coral', pose: 'hero_dead' },
  abandoned: { title: 'Handed in early', mark: 'HANDED IN', tone: 'postal', pose: 'hero_idle' },
};

const PRACTICE = { title: 'Practice complete', mark: 'HIRED', tone: 'sage', pose: 'hero_cheer' };

function unlockLine({ kind, id, name }) {
  if (kind === 'companion') return [pic(COMPANIONS[id].img), `${name} joins you`];
  if (kind === 'chapter') return [pic(CHAPTER_BY_ID[id].bg, 'receipt__view'), `New route: ${name}`];
  return [pic('ic_letter'), name];
}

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
    tally.fooled > 0 && item('Fooled by lying down', tally.fooled),
    h('li', { class: 'receipt__rule' }),
    result.breakdown.map((b) => item(b.label, b.amount)),
    h('li', { class: 'receipt__item receipt__total' }, h('span', {}, 'Coins'), h('i'),
      h('span', { class: 'coins' }, pic('ic_coin'), h('span', { class: 'num' }, result.coins))),
    (result.gear.length > 0 || result.unlocks.length > 0 || result.newBest) && h('li', { class: 'receipt__rule' }),
    result.newBest && h('li', { class: 'receipt__note' }, pic('ic_letter'), `New record: day ${run.day}`),
    result.gear.map((g) => h('li', { class: 'receipt__note' }, pic(GEAR[g.id].img), g.stars > 1 ? `${GEAR[g.id].name}, now ${plural(g.stars, 'star')}` : `${GEAR[g.id].name}. Put it on under Gear`)),
    result.unlocks.map((u) => h('li', { class: 'receipt__note' }, unlockLine(u))),
  ].flat().filter(Boolean);

  const mark = postmark({ top: 'POSSUM POST', mid: `DAY ${run.day}`, bottom: verdict.mark, waves: true, className: `receipt__mark tone-${verdict.tone}` });
  const list = h('ul', { class: 'receipt__lines' }, lines);
  const paper = h('article', { class: 'receipt' },
    h('header', {}, h('p', { class: 'receipt__office' }, 'Possum Post, delivery receipt'),
      h('h1', {}, verdict.title), h('p', {}, `${name}, day ${run.day}`)),
    list,
    h('p', { class: 'receipt__text' }, run.ending.line),
    mark);
  const done = rubberStamp('File it', () => app.showHome(), { className: 'rubber--wide' });
  const scroller = h('div', { class: 'results__scroll' }, paper);
  const el = h('main', { class: 'screen results', 'data-wrap': chapter.id },
    h('div', { class: 'results__slot' }, pic(verdict.pose, 'results__possum')), scroller, h('div', { class: 'results__foot' }, done));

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
  }

  app.say(`${verdict.title}. ${plural(tally.daysSurvived, 'day')} survived, ${plural(result.coins, 'coin')} earned.`);
  return { el, print, main: () => done.click() };
}
