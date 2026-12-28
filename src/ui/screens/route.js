// The route screen: the scene in its stamp frame, the route strip, and the delivery sheet below.

import { h, svg, fill, animate, plural } from '../dom.js';
import { previewRoute, heroStats, nextBoss } from '../../core/run.js';
import { CHAPTER_BY_ID } from '../../data/chapters.js';
import { TRAINING } from '../../data/training.js';
import {
  glyph, pic, postmark, stampEl, rubberStamp, tagButton, plainButton, typeOut, wordNotes, coins,
} from './parts.js';
import { createFightPanel } from './fight.js';

const STRIP_DAYS = 5;
const OUTCOME_MARK = {
  true: { word: 'GOOD', top: 'RECEIVED IN', bottom: 'CONDITION', tone: 'sage' },
  false: { word: 'BAD', top: 'RECEIVED IN', bottom: 'CONDITION', tone: 'coral' },
  null: { word: 'NOTED', top: 'POSSUM POST', bottom: 'ON FILE', tone: 'postal' },
};

export function createRouteView(app) {
  const { run } = app;
  const chapter = CHAPTER_BY_ID[run.chapterId];
  const name = run.training ? TRAINING.name : chapter.name;

  const dayNumber = h('span', { class: 'num' });
  const stageBox = h('div', { class: 'bigstamp__scene' });
  const cancel = h('div', { class: 'bigstamp__cancel', 'aria-hidden': 'true' });
  const frame = h('section', { class: 'bigstamp', 'aria-label': 'The road' },
    h('div', { class: 'bigstamp__cut' }, h('div', { class: 'bigstamp__paper perf' })),
    stageBox,
    h('p', { class: 'bigstamp__value' }, h('span', { class: 'bigstamp__unit' }, 'Day'), dayNumber),
    h('p', { class: 'bigstamp__print' }, h('span', {}, name), h('span', {}, 'Possum Post')),
    cancel,
    h('button', { class: 'bigstamp__pause', 'aria-label': 'Pause', onclick: () => app.openPause() }, glyph('pause')));

  const track = h('span', { class: 'strip__track' });
  const strip = h('button', { class: 'strip', onclick: () => app.openRouteNotice() }, track);
  const stripSlot = h('div', { class: 'route__strip' }, strip);

  const health = h('span', { class: 'num' });
  const healthMax = h('span', { class: 'num cell__of' });
  const level = h('span', { class: 'num' });
  const xpFill = h('i');
  const wallet = h('span', { class: 'num' });
  const healthCell = h('div', { class: 'cell cell--health' }, pic('ic_heart', '', 'Health'), health, healthMax);
  const levelCell = h('div', { class: 'cell cell--level' },
    h('span', { class: 'cell__word' }, 'Lv'), level, h('span', { class: 'cell__xp' }, xpFill));
  const coinCell = h('div', { class: 'cell cell--coins' }, pic('ic_coin', '', 'Coins'), wallet);

  const log = h('ol', { class: 'log' });
  const pack = h('button', { class: 'pack', onclick: () => app.openStampSheet() });
  const onward = rubberStamp('Onward', () => app.onward(), { className: 'rubber--wide' });
  const foot = h('div', { class: 'sheet__foot' }, pack, onward);
  const body = h('div', { class: 'sheet__body' }, log, foot);
  const sheet = h('section', { class: 'sheet', 'aria-label': 'Delivery sheet' },
    h('div', { class: 'cells' }, healthCell, levelCell, coinCell), body);

  const desk = h('div', { class: 'desk' });
  const el = h('main', { class: 'screen route', 'data-wrap': chapter.id },
    frame, h('div', { class: 'route__lower' }, stripSlot, sheet, desk));

  let logged = 0;

  // Numbers jump a little when they go up.
  function write(el, value) {
    const grew = value > Number(el.textContent) && el.textContent !== '';
    el.textContent = value;
    if (grew) {
      animate(el, [{ transform: 'none' }, { transform: 'translateY(-5px) scale(1.4)', offset: 0.35 }, { transform: 'none' }], { duration: 340, easing: 'ease-out' });
    }
  }

  function dayMark({ day, kind, label }, className = '') {
    return h('span', { class: `day day--${kind} ${className}`, title: `Day ${day}: ${label}` },
      h('span', { class: 'day__mark' }, glyph(kind)),
      h('span', { class: 'day__no num' }, day));
  }

  // Shows the days after `day`. During the walking montage `day` runs ahead of what the player saw last.
  function drawStrip(day) {
    const boss = nextBoss(run, day);
    const ahead = previewRoute({ ...run, day }, STRIP_DAYS).filter((d) => d.day < (boss?.day ?? Infinity));
    fill(track,
      h('span', { class: 'day day--today' },
        pic(`gear_${run.gear?.equipped?.hat ?? 'cap'}`, 'day__cap'),
        h('span', { class: 'day__no num' }, 'Today')),
      ahead.map((d) => dayMark(d)),
      boss && boss.day > day && [
        boss.day > (ahead.at(-1)?.day ?? day) + 1 && h('span', { class: 'strip__gap' }),
        h('span', { class: 'day day--boss' },
          h('span', { class: 'day__mark' }, pic(`en_${boss.id}`)),
          h('span', { class: 'day__no num' }, boss.day)),
      ]);
    const list = ahead.map((d) => `day ${d.day} ${d.label}`).join(', ');
    strip.setAttribute('aria-label',
      `Today is day ${day}. Ahead: ${list}. ${boss ? `Boss on day ${boss.day}: ${boss.name}. Press for details.` : ''}`);
  }

  function setDay(day) {
    dayNumber.textContent = day;
    drawStrip(day);
  }

  function logLine({ day, icon, text }) {
    return h('li', { class: 'log__line' },
      h('span', { class: 'log__day num' }, day),
      icon && pic(icon, 'log__icon'),
      h('span', { class: 'log__text' }, app.forCarrier(text)));
  }

  const view = {
    el,
    stageBox,
    onward,
    fight: null,

    setDay(day) {
      setDay(day);
    },

    // One notch forward on the strip while the carrier walks.
    async stepTo(day, ms) {
      const step = track.children[1]?.offsetLeft - track.children[0]?.offsetLeft || 0;
      setDay(day);
      await animate(track, [{ transform: `translateX(${step}px)` }, { transform: 'none' }],
        { duration: ms, easing: 'ease-in-out' });
    },

    sync() {
      const { maxHp } = heroStats(run);
      view.setHealth(run.hp, maxHp);
      write(level, run.level);
      xpFill.style.width = `${Math.min(100, (run.xp / run.xpNext) * 100)}%`;
      levelCell.title = `${run.xp} of ${run.xpNext} experience`;
      write(wallet, run.coins);
      const owned = run.stamps.length;
      pack.setAttribute('aria-label', `Your stamps: ${owned}`);
      pack.classList.toggle('pack--empty', owned === 0);
      fill(pack,
        h('span', { class: 'pack__pile' }, run.stamps.slice(-3).map((s) => stampEl(s.id, 0, { size: 'mini' }))),
        h('span', { class: 'pack__count' }, plural(owned, 'stamp')));
    },

    setHealth(hp, maxHp, shield = 0) {
      health.textContent = Math.max(0, Math.round(hp));
      healthMax.textContent = `/${Math.round(maxHp)}${shield > 0 ? ` +${Math.round(shield)}` : ''}`;
      healthCell.classList.toggle('cell--low', hp / maxHp < 0.3);
    },

    // Adds the log lines that are not on the sheet yet, up to and including `day`. Returns how many.
    async writeLog(day = Infinity, { typed = true } = {}) {
      const before = logged;
      while (logged < run.log.length && run.log[logged].day <= day) {
        const entry = run.log[logged++];
        const line = logLine(entry);
        log.append(line);
        log.scrollTop = log.scrollHeight;
        if (typed) {
          app.say(line.lastChild.textContent);
          app.sound('ui');
          await typeOut(line.lastChild, line.lastChild.textContent);
        }
      }
      return logged - before;
    },

    clearDesk() {
      fill(desk);
      desk.classList.remove('desk--busy');
    },

    async liftDesk() {
      const card = desk.firstElementChild;
      if (card) {
        await animate(card, [{ transform: 'none' }, { transform: 'translateY(-12px) rotate(-1deg)', offset: 0.3 },
          { transform: 'translateY(115%) rotate(3deg)' }], { duration: 260, easing: 'ease-in', fill: 'forwards' });
      }
      view.clearDesk();
    },

    layOnDesk(card) {
      fill(desk, card);
      desk.classList.add('desk--busy');
      app.sound('event');
      animate(card, [{ transform: 'translateY(110%) rotate(5deg)' }, { transform: 'none' }],
        { duration: 380, easing: 'cubic-bezier(0.2, 0.9, 0.25, 1.04)' });
    },

    showTravel() {
      onward.disabled = false;
      body.classList.remove('sheet__body--fight');
      fill(body, log, foot);
      fill(stripSlot, strip);
      view.fight = null;
      log.scrollTop = log.scrollHeight;
    },

    showEvent(choose) {
      const { event } = run;
      const shop = event.options.some((option) => option.stampId);
      const buttons = event.options.map((option, i) => tagButton({
        index: i + 1, label: option.label, detail: app.forCarrier(option.detail), disabled: option.disabled, stampId: option.stampId,
        onclick: () => choose(option.id),
      }));
      view.layOnDesk(h('article', { class: 'postcard', 'aria-label': event.title },
        h('header', { class: 'postcard__head' },
          h('h2', {}, event.title),
          h('span', { class: 'postcard__stamp', 'aria-hidden': 'true' },
            h('span', { class: 'st__cut' }, h('span', { class: 'perf postcard__paper' }, pic(event.img))),
            postmark({ top: chapter.name.toUpperCase(), mid: run.day, bottom: 'POSSUM POST', className: 'postcard__mark' }))),
        h('p', { class: 'postcard__text' }, event.text),
        event.options.some((option) => /\d+ coins/.test(option.label)) && h('p', { class: 'postcard__purse' }, 'You have', coins(run.coins)),
        h('div', { class: `postcard__options ${shop ? 'postcard__options--shop' : ''}` }, buttons),
        !shop && wordNotes(event.options.map((option) => option.detail).join(' '), run.carrier)));
      app.say(`${event.title}. ${event.text}`);
      return buttons;
    },

    showOutcome(outcome, next) {
      const card = desk.firstElementChild;
      const mark = OUTCOME_MARK[outcome.good];
      const go = plainButton('Right then', next, 'slip--main');
      fill(card,
        h('div', { class: 'postcard__outcome' },
          h('div', {},
            h('h2', {}, outcome.title),
            h('p', { class: 'postcard__text' }, app.forCarrier(outcome.text))),
          postmark({ top: mark.top, mid: mark.word, bottom: mark.bottom, className: `thump tone-${mark.tone}` })),
        go);
      app.say(`${outcome.title}. ${app.forCarrier(outcome.text)}`);
      return go;
    },

    showFork(choose) {
      const { fork } = run;
      const buttons = fork.options.map((option, i) => h('button', { class: 'envelope', onclick: () => choose(i) },
        svg('svg', { class: 'envelope__flap', viewBox: '0 0 100 100', preserveAspectRatio: 'none', 'aria-hidden': 'true' },
          svg('path', { d: 'M0 0C20 38 34 66 50 92 66 66 80 38 100 0' })),
        h('span', { class: 'envelope__seal' }, pic(option.icon)),
        h('span', { class: 'envelope__text' },
          h('span', { class: 'envelope__label' }, option.label),
          h('span', { class: 'envelope__detail' }, app.forCarrier(option.detail)))));
      view.layOnDesk(h('article', { class: 'forkcard', 'aria-label': 'Fork in the road' },
        h('h2', {}, fork.text),
        h('div', { class: 'forkcard__pair' }, buttons),
        wordNotes(fork.options.map((option) => option.detail).join(' '), run.carrier)));
      app.say(`${fork.text} Pick an envelope.`);
      return buttons;
    },

    showFight(battle) {
      view.fight = createFightPanel(app, battle);
      fill(stripSlot, view.fight.ticket);
      body.classList.add('sheet__body--fight');
      fill(body, view.fight.el);
      return view.fight;
    },

    // Thumps a cancellation mark across the corner of the big stamp.
    async cancelStamp(mid, tone) {
      const mark = postmark({ top: chapter.name.toUpperCase(), mid, bottom: `DAY ${run.day}`, waves: true, className: `tone-${tone}` });
      fill(cancel, mark);
      app.sound('stamp');
      await animate(mark, [
        { transform: 'scale(2.1) rotate(-22deg)', opacity: 0 },
        { transform: 'scale(0.94) rotate(-12deg)', opacity: 1, offset: 0.7 },
        { transform: 'scale(1) rotate(-12deg)', opacity: 1 },
      ], { duration: 260, easing: 'cubic-bezier(0.5, 0, 0.9, 0.6)' });
    },

    clearCancel() {
      fill(cancel);
    },
  };

  setDay(run.day);
  view.sync();
  return view;
}
