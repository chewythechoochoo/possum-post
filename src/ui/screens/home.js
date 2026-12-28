// The post office: chapter picker (or the unfinished route) pinned to the wall, and five pigeonholes.

import { h, fill, animate, plural } from '../dom.js';
import { CHAPTERS, CHAPTER_BY_ID } from '../../data/chapters.js';
import { ENEMIES } from '../../data/enemies.js';
import { CARRIERS } from '../../data/carriers.js';
import { COMPANIONS } from '../../data/companions.js';
import { heroStats } from '../../core/run.js';
import { isChapterOpen } from '../../core/meta.js';
import {
  glyph, pic, postmark, stampEl, rubberStamp, plainButton, coins,
} from './parts.js';

function chapterStamp(chapter, done = false) {
  return h('span', { class: 'viewstamp', 'data-night': chapter.night },
    h('span', { class: 'st__cut' },
      h('span', { class: 'perf viewstamp__paper' }, pic(chapter.bg), h('span', { class: 'viewstamp__value num' }, chapter.id))),
    done && postmark({ top: 'POSSUM POST', mid: 'DONE', bottom: 'DELIVERED', className: 'viewstamp__mark tone-sage' }));
}

export function createHomeView(app) {
  const { meta } = app;
  const card = h('section', { class: 'routecard' });
  const cardSlot = h('div', { class: 'home__card' }, card);
  let chapterId = app.lastChapter;

  function progressText(chapter) {
    if (!isChapterOpen(meta, chapter.id)) return `Locked. Clear ${CHAPTER_BY_ID[chapter.id - 1].name} first.`;
    const best = meta.best[chapter.id] ?? 0;
    if (chapter.endless) return best ? `Longest shift: day ${best}.` : 'Not worked yet.';
    if (meta.cleared[chapter.id]) return 'Delivered.';
    return best ? `Furthest: day ${best} of 25.` : 'Not delivered yet.';
  }

  // The first boss guards a route until it is delivered. After that any of them may turn up.
  function bossText({ id, endless, bosses }) {
    if (endless) return 'Goes on until you drop. A boss every 12 days.';
    const names = bosses.map((boss) => ENEMIES[boss].name);
    return `25 days. The boss is ${meta.cleared[id] ? names.join(' or ') : names[0]}.`;
  }

  function pinned(...children) {
    fill(card, h('span', { class: 'pin', 'aria-hidden': 'true' }), children);
  }

  function showChapter(direction = 0) {
    const chapter = CHAPTER_BY_ID[chapterId];
    const open = isChapterOpen(meta, chapterId);
    const turn = (by) => {
      chapterId += by;
      app.lastChapter = chapterId;
      app.sound('letter');
      showChapter(by);
      card.querySelector(by > 0 ? '.arrow--next:enabled' : '.arrow--back:enabled')?.focus({ preventScroll: true });
    };
    pinned(
      h('header', { class: 'routecard__head' },
        h('button', { class: 'arrow arrow--back', 'aria-label': 'Previous route', disabled: chapterId === CHAPTERS[0].id, onclick: () => turn(-1) }, glyph('back')),
        h('h2', {}, chapter.name),
        h('button', { class: 'arrow arrow--next', 'aria-label': 'Next route', disabled: chapterId === CHAPTERS.at(-1).id, onclick: () => turn(1) }, glyph('next'))),
      h('div', { class: 'routecard__row' },
        chapterStamp(chapter, meta.cleared[chapterId]),
        h('div', { class: 'routecard__facts' },
          h('p', {}, chapter.tagline),
          h('p', { class: 'routecard__boss' }, bossText(chapter)),
          h('p', { class: 'routecard__best' }, progressText(chapter)))),
      open
        ? rubberStamp('Start route', () => app.beginRoute(chapter.id), { className: 'rubber--wide' })
        : h('p', { class: 'routecard__locked' }, glyph('lock'), 'Not on your schedule yet'));
    if (direction) {
      animate(card, [{ transform: `translateX(${direction * 60}px) rotate(${direction * 3}deg)`, opacity: 0.2 }, { transform: 'none', opacity: 1 }],
        { duration: 240, easing: 'cubic-bezier(0.2, 1.2, 0.4, 1)' });
    }
  }

  function showResume() {
    const { run } = app;
    const chapter = CHAPTER_BY_ID[run.chapterId];
    pinned(
      h('header', { class: 'routecard__head routecard__head--plain' }, h('h2', {}, 'Unfinished route')),
      h('div', { class: 'routecard__row' },
        chapterStamp(chapter),
        h('div', { class: 'routecard__facts' },
          h('p', {}, h('b', {}, `${chapter.name}, day ${run.day}`)),
          h('p', {}, `Level ${run.level}. Health ${Math.round(run.hp)} of ${Math.round(heroStats(run).maxHp)}.`),
          run.stamps.length > 0
            ? h('p', { class: 'routecard__stamps', 'aria-label': plural(run.stamps.length, 'stamp') }, run.stamps.map((s) => stampEl(s.id, 0, { size: 'mini' })))
            : h('p', {}, 'No stamps yet.'))),
      h('div', { class: 'routecard__pair' },
        plainButton('Hand it in', () => app.confirmAbandon()),
        rubberStamp('Carry on', () => app.resumeRoute())));
  }

  // Somebody who has never played starts with the practice walk. The rest of the office can wait.
  function showFirstDay() {
    pinned(
      h('header', { class: 'routecard__head routecard__head--plain' }, h('h2', {}, 'Your first day')),
      h('p', { class: 'routecard__intro' }, 'You are a possum, and you deliver the mail. Some of it fights back. Rush the Snail will show you how it all works on a short practice walk.'),
      rubberStamp('Start practice', () => app.beginTraining(), { className: 'rubber--wide' }),
      h('button', { class: 'routecard__skip', onclick: () => app.skipTraining() }, 'Skip, I know how to play'));
  }

  const untrained = !app.run && !meta.seenTutorial.training;
  const locked = untrained && !meta.stats.runs;
  const hole = (label, icon, page) => h('button', { class: `hole hole--${page}`, disabled: locked, onclick: () => app.openPage(page) },
    h('span', { class: 'hole__box' }, icon), h('span', { class: 'hole__plate' }, label));
  const party = hole('Party', pic('ic_party'), 'party');
  const goals = hole('Goals', pic('ic_goal'), 'goals');
  const floor = h('div', { class: 'home__floor', 'aria-hidden': 'true' });

  const firstStamp = Object.keys(meta.album)[0];
  const purse = coins(meta.coins, 'coins--tag');
  const el = h('main', { class: 'screen home' },
    pic('bg_office', 'home__room'),
    h('header', { class: 'home__top' }, h('h1', {}, pic('logo', 'home__logo', 'Possum Post')), purse,
      h('div', { class: 'home__tools' },
        h('button', { class: 'home__tool', 'aria-label': 'Settings', onclick: () => app.openPage('settings') }, glyph('settings')),
        !locked && h('button', { class: 'home__tool', 'aria-label': 'How to play', onclick: () => app.openPage('howto') }, '?'))),
    cardSlot,
    floor,
    h('nav', { class: 'cubby', 'aria-label': 'Post office' },
      hole('Upgrades', pic('ic_letter'), 'sorting'),
      hole('Gear', pic(`gear_${meta.gear.equipped.bag ?? 'satchel'}`), 'locker'),
      party,
      hole('Album', stampEl(firstStamp ?? 'papercut', 0, { size: 'mini' }), 'album'),
      goals));

  // What the pages can change: coins, who is standing here, and the marks on things that are new.
  function refresh() {
    purse.lastChild.textContent = meta.coins;
    fill(floor,
      meta.party.filter(Boolean).map((id) => pic(COMPANIONS[id].img, 'home__friend')),
      pic(`${CARRIERS[meta.carrier].img}_idle`, 'home__carrier'));
    for (const [button, page] of [[party, 'party'], [goals, 'goals']]) {
      button.querySelector('.newflag')?.remove();
      if (app.hasFresh(page)) button.append(h('span', { class: 'newflag' }, 'New'));
    }
  }
  refresh();

  if (app.run) showResume();
  else if (untrained) showFirstDay();
  else showChapter();

  return {
    el,
    refresh,
    main: () => card.querySelector('.rubber')?.click(),
  };
}
