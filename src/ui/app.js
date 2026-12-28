// Holds the game together: saved data, screens, overlays, keyboard, and the loop that walks and fights.

import { h, fill, animate, wait } from './dom.js';
import { createStage } from './stage.js';
import { preload } from '../data/assets.js';
import { CARRIERS, CARRIER_POSES, forCarrier } from '../data/carriers.js';
import { CHAPTER_BY_ID, CHAPTERS } from '../data/chapters.js';
import { COMPANIONS } from '../data/companions.js';
import { STAMPS } from '../data/stamps.js';
import {
  newRun, newTrainingRun, heroStats, travel, chooseEvent, chooseFork, startBattle, finishBattle,
  pickStamp, rerollDraft, skipDraft, abandonRun, sceneOf,
} from '../core/run.js';
import {
  defaultMeta, loadMeta, saveMeta, loadRun, saveRun, clearRun, applyRunResult, applyTraining, grantGoals, isChapterOpen,
} from '../core/meta.js';
import { glyph, coins } from './screens/parts.js';
import { createHomeView } from './screens/home.js';
import { createRouteView } from './screens/route.js';
import { createDraftView } from './screens/draft.js';
import { createResultsView } from './screens/results.js';
import { SPEEDS } from './screens/fight.js';
import { sortingPage } from './screens/sorting.js';
import { lockerPage } from './screens/locker.js';
import { partyPage } from './screens/party.js';
import { goalsPage } from './screens/goals.js';
import { albumPage } from './screens/album.js';
import { settingsPage } from './screens/settings.js';
import { stampSheetPage } from './screens/stampsheet.js';
import { howToPage } from './screens/howto.js';
import { createGuide } from './guide.js';
import { createTutor } from './tutor.js';
import {
  pauseNotice, abandonNotice, routeNotice, foesNotice, gearNotice, newsNotice,
} from './screens/notices.js';

const PAGES = {
  sorting: sortingPage, locker: lockerPage, party: partyPage, album: albumPage, goals: goalsPage,
  settings: settingsPage, stamps: stampSheetPage, howto: howToPage,
};
// The page that shows what was unlocked.
const PAGE_OF = { place: 'party', companion: 'party', carrier: 'party', stamp: 'goals', coins: 'goals' };
const WALK_MS = { 1: 760, 2: 560, 4: 400 };
// The red mark is up for about 1.65 s at normal speed. Faster fights hold there, so there is always time to react.
const HOLD_MS = { 1: 0, 2: 450, 4: 900 };
// The same, for a player who has just come back from a notice.
const BACK_MS = 1200;

const posesOf = (carrier) => CARRIER_POSES.map((pose) => `${CARRIERS[carrier].img}_${pose}`);

export class App {
  constructor(root, { storage, audio }) {
    this.root = root;
    this.storage = storage;
    this.audio = audio;
    this.meta = loadMeta(storage);
    this.run = loadRun(storage);
    this.battle = null;
    this.stage = null;
    this.route = null;
    this.home = null;
    this.layers = [];
    this.keys = {};
    this.busy = false;
    this.news = []; // unlocked at start, not shown yet
    this.lastChapter = CHAPTERS.filter((c) => !c.endless && isChapterOpen(this.meta, c.id)).at(-1).id;

    this.live = h('div', { class: 'live', 'aria-live': 'polite' });
    this.screenBox = h('div', { class: 'column__screen' });
    this.layerBox = h('div', { class: 'column__layers' });
    const column = h('div', { class: 'column' }, this.screenBox, this.layerBox);
    fill(root, column, this.live);
    this.guide = createGuide(this, column);
    this.tutor = createTutor(this);

    this.calmQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.calmQuery.addEventListener('change', () => this.applySettings());
    document.addEventListener('keydown', (e) => this.onKey(e));
    // Phones only allow sound once the finger lifts, and can take it away again later, so every press asks.
    for (const type of ['pointerup', 'click', 'keydown']) {
      document.addEventListener(type, () => this.audio.unlock(), true);
    }
    this.applySettings();
    // Nobody can play dead with the phone locked, in another app or on its side.
    this.sideways = window.matchMedia('(orientation: landscape) and (min-width: 500px) and (max-height: 480px) and (pointer: coarse)');
    this.sideways.addEventListener('change', () => this.stepAway());
    document.addEventListener('visibilitychange', () => this.stepAway());
  }

  start() {
    preload(['bg_office', 'logo', 'ic_coin', ...this.friendsOf(this.meta), ...posesOf(this.meta.carrier)]);
    // Older saves have often met goals already that are new to the game.
    this.news = grantGoals(this.meta);
    this.addFresh(this.news);
    this.saveMeta();
    if (this.run?.phase === 'ended') this.finish();
    else this.showHome();
  }

  // ---------------------------------------------------------------- saving, settings, small services

  // The practice walk is not saved. A real route that is waiting stays in storage until it is over.
  save() {
    if (this.run && !this.run.training) saveRun(this.storage, this.run);
  }

  saveMeta() {
    saveMeta(this.storage, this.meta);
  }

  // Who carries the mail: on this route, or on the next one. Texts are written for the possum.
  get carrier() {
    return this.route ? this.run.carrier : this.meta.carrier;
  }

  forCarrier(text) {
    return forCarrier(text, this.carrier);
  }

  friendsOf({ party }) {
    return party.filter(Boolean).map((id) => COMPANIONS[id].img);
  }

  // Marks what was just unlocked as new, until the page that shows it has been opened.
  addFresh(unlocks) {
    const { seenTutorial } = this.meta;
    const fresh = { party: [], goals: [], ...seenTutorial.fresh };
    for (const { kind, id, name } of unlocks) if (PAGE_OF[kind]) fresh[PAGE_OF[kind]].push(`${kind}:${id ?? name}`);
    seenTutorial.fresh = fresh;
  }

  hasFresh(page) {
    return Boolean(this.meta.seenTutorial.fresh?.[page].length);
  }

  // What is new on `page`. It is only new once.
  takeFresh(page) {
    const { fresh } = this.meta.seenTutorial;
    const found = fresh?.[page] ?? [];
    if (found.length) {
      fresh[page] = [];
      this.saveMeta();
      this.home?.refresh();
    }
    return found;
  }

  sound(name) {
    this.audio.play(name);
  }

  say(text) {
    this.live.textContent = text;
  }

  get calm() {
    return this.meta.settings.reducedMotion || this.calmQuery.matches;
  }

  // The practice walk teaches the button, so nobody else presses it there.
  get autoPlayDead() {
    return this.meta.settings.autoPlayDead && !this.run?.training;
  }

  applySettings() {
    const { settings } = this.meta;
    document.documentElement.classList.toggle('calm', this.calm);
    this.audio.setSound(settings.sound);
    this.audio.setMusic(settings.music);
    this.battle?.setAutoPlayDead(this.autoPlayDead);
  }

  setSetting(key, value) {
    this.meta.settings[key] = value;
    this.applySettings();
    this.saveMeta();
  }

  setSpeed(n) {
    this.setSetting('speed', n);
    this.stage?.setSpeed(n);
    this.route?.fight?.setSpeed(n);
  }

  eraseAll() {
    clearRun(this.storage);
    this.run = null;
    this.meta = defaultMeta();
    this.news = [];
    this.saveMeta();
    this.applySettings();
    this.lastChapter = CHAPTERS[0].id;
    this.showHome();
    this.say('All records shredded.');
  }

  health() {
    return { hp: this.run.hp, maxHp: heroStats(this.run).maxHp };
  }

  // ---------------------------------------------------------------- screens and overlays

  showScreen(el, keys = {}) {
    this.keys = keys;
    const old = [...this.screenBox.children];
    this.screenBox.append(el);
    old.forEach((screen) => {
      screen.inert = true;
      animate(screen, [{ transform: 'none' }, { transform: 'translateX(-30%)', opacity: 0 }], { duration: 220, easing: 'ease-in', fill: 'forwards' })
        .then(() => screen.remove());
    });
    if (old.length) {
      animate(el, [{ transform: 'translateX(104%) rotate(2deg)' }, { transform: 'none' }], { duration: 340, easing: 'cubic-bezier(0.2, 0.9, 0.25, 1.03)' });
    }
  }

  openLayer(el, { keys = {}, className = '', onClose } = {}) {
    const from = document.activeElement;
    const below = this.layers.at(-1)?.box ?? this.screenBox;
    let open = true;
    const close = () => {
      if (!open) return;
      open = false;
      this.layers = this.layers.filter((l) => l !== layer);
      if (!this.layers.length) this.screenBox.inert = false;
      else this.layers.at(-1).box.inert = false;
      layer.box.inert = true;
      layer.box.classList.add('layer--closing');
      if (from?.isConnected && !from.disabled) from.focus({ preventScroll: true });
      onClose?.();
      animate(el, [{ transform: 'none' }, { transform: 'translateY(105%)' }], { duration: 200, easing: 'ease-in', fill: 'forwards' })
        .then(() => layer.box.remove());
      this.resume?.();
    };
    const shade = h('div', { class: 'layer__shade', onclick: () => keys.back?.() });
    const layer = { box: h('div', { class: `layer ${className}` }, shade, el), keys, close };
    this.layers.push(layer);
    below.inert = true;
    this.layerBox.append(layer.box);
    el.tabIndex = -1;
    el.focus({ preventScroll: true });
    animate(el, [{ transform: 'translateY(100%) rotate(2deg)' }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(0.2, 0.9, 0.25, 1.04)' });
    return close;
  }

  closeLayers() {
    [...this.layers].reverse().forEach((layer) => layer.close());
  }

  openPage(name) {
    this.sound('letter');
    let close = () => {};
    const { title, body, foot, purse, className = '' } = PAGES[name](this);
    const el = h('section', { class: `page ${className}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('header', { class: 'page__head' },
        h('button', { class: 'page__back', 'aria-label': 'Back', onclick: () => close() }, glyph('back')),
        h('h2', {}, title),
        purse && coins(this.meta.coins, 'coins--tag')),
      h('div', { class: 'page__body' }, body),
      foot && h('footer', { class: 'page__foot' }, foot));
    close = this.openLayer(el, { keys: { back: () => close() }, className: 'layer--page' });
  }

  openStampSheet() {
    this.openPage('stamps');
  }

  // `build(app, close, ...args)` returns {title, body, className}. Resolves when the notice is closed.
  openNotice(build, ...args) {
    this.sound('letter');
    return new Promise((resolve) => {
      let close = () => {};
      const { title, body, className = '' } = build(this, () => close(), ...args);
      const el = h('section', { class: `notice ${className}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
        h('h2', {}, title), body);
      const main = () => el.querySelector('.rubber, .slip--main')?.click();
      close = this.openLayer(el, { keys: { back: () => close(), main }, onClose: resolve });
    });
  }

  openPause() {
    return this.openNotice(pauseNotice);
  }

  // Pauses a fight when the player can no longer see it.
  stepAway() {
    if (!document.hidden && !this.sideways.matches) return;
    if (this.battle && !this.layers.length && !this.guide.active) this.openPause();
  }

  openRouteNotice() {
    return this.openNotice(routeNotice);
  }

  openFoes() {
    if (this.battle) this.openNotice(foesNotice);
  }

  confirmAbandon() {
    return this.openNotice(abandonNotice);
  }

  refreshPurses() {
    this.home?.refresh();
    this.layerBox.querySelectorAll('.coins--tag .num').forEach((el) => { el.textContent = this.meta.coins; });
  }

  // ---------------------------------------------------------------- keyboard

  onKey(event) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const keys = this.layers.at(-1)?.keys ?? this.keys;
    const key = event.key.toLowerCase();
    const onButton = document.activeElement?.closest('button');
    if (this.guide.active) {
      if (!event.repeat && (key === 'd' || ((key === ' ' || key === 'enter') && !onButton))) {
        event.preventDefault();
        this.guide.press();
      }
      return;
    }
    let action = null;
    if (key === 'escape') action = keys.back;
    else if (key === ' ' || key === 'enter') action = onButton ? null : keys.main;
    else if (key === 'd') action = keys.dead;
    else if (key === 's') action = keys.speed;
    else if (/^[1-9]$/.test(key)) action = keys.choose && (() => keys.choose(Number(key) - 1));
    if (!action) return;
    event.preventDefault();
    if (!event.repeat) action();
  }

  choiceKeys(buttons) {
    return { choose: (i) => buttons[i]?.click(), back: () => this.openPause() };
  }

  // ---------------------------------------------------------------- home and routes

  async showHome() {
    this.leaveStage();
    const home = createHomeView(this);
    this.home = home;
    this.audio.music('home');
    this.showScreen(home.el, { main: home.main });
    if (this.news.length) await this.openNotice(newsNotice, this.news.splice(0));
    if (this.home === home) this.tutor.home();
  }

  leaveStage() {
    this.guide.cancel();
    this.fightToken = null;
    this.battle = null;
    this.stage?.destroy();
    this.stage = null;
    this.route = null;
    this.closeLayers();
  }

  leaveRoute() {
    if (this.run.phase === 'ended') { // lost a moment ago, and the receipt is on its way
      this.finish();
      return;
    }
    this.save();
    if (this.run.training) this.run = loadRun(this.storage);
    this.showHome();
  }

  // The practice walk. A real route that was left halfway waits in storage and comes back afterwards.
  beginTraining() {
    this.save();
    this.leaveStage();
    this.run = newTrainingRun({ meta: defaultMeta() });
    this.tutor.startTraining();
    this.enterRoute();
  }

  skipTraining() {
    this.meta.seenTutorial.training = true;
    this.saveMeta();
    this.run = loadRun(this.storage);
    this.showHome();
  }

  beginRoute(chapterId) {
    const seed = crypto.getRandomValues(new Uint32Array(1))[0];
    this.run = newRun({ chapterId, meta: this.meta, seed });
    this.save();
    this.enterRoute();
  }

  resumeRoute() {
    this.enterRoute();
  }

  enterRoute() {
    const { run } = this;
    const chapter = CHAPTER_BY_ID[run.chapterId];
    // What is needed first loads first, for slow connections.
    preload([chapter.bg, ...posesOf(run.carrier), ...this.friendsOf(run)])
      .then(() => preload([...chapter.commons, ...chapter.elites, ...chapter.bosses].map((id) => `en_${id}`)))
      .then(() => preload(STAMPS.map((s) => `st_${s.id}`)));
    this.home = null;
    this.route = createRouteView(this);
    this.showScreen(this.route.el);
    this.stage = createStage(this.route.stageBox, {
      audio: this.audio,
      getSettings: () => ({ ...this.meta.settings, reducedMotion: this.calm }),
    });
    this.stage.setSpeed(this.meta.settings.speed);
    this.scene = null;
    this.setScene();
    this.route.writeLog(Infinity, { typed: false });
    this.step();
  }

  // Night Shift changes scenery every lap, so this is called again as days go by.
  setScene() {
    const { bg, night } = sceneOf(this.run);
    if (this.scene !== bg) this.stage.setScene({ bg, night, party: this.run.party, carrier: this.run.carrier });
    this.scene = bg;
  }

  syncHero() {
    const { run } = this;
    this.stage.setHero({ hp: run.hp, maxHp: heroStats(run).maxHp });
    this.route.sync();
  }

  // Shows whatever the run is waiting for.
  async step() {
    const { run, route, stage } = this;
    this.save();
    this.busy = false;
    this.syncHero();
    if (run.phase !== 'event') stage.hideNpc();
    switch (run.phase) {
      case 'travel': {
        this.audio.music(CHAPTER_BY_ID[run.chapterId].night ? 'night' : 'route');
        route.showTravel();
        this.keys = { main: () => route.onward.click(), back: () => this.openPause() };
        await this.tutor.travel();
        break;
      }
      case 'event': {
        stage.showNpc(run.event.img);
        this.keys = this.choiceKeys(route.showEvent((id) => this.answer(id)));
        await this.tutor.event();
        break;
      }
      case 'fork':
        this.keys = this.choiceKeys(route.showFork((i) => this.takeFork(i)));
        await this.tutor.fork();
        break;
      case 'battle':
        await this.fight();
        break;
      case 'draft':
        this.draft();
        break;
      default:
        this.finish();
    }
  }

  async onward() {
    const { run, route, stage } = this;
    if (this.busy || run.phase !== 'travel') return;
    this.busy = true;
    this.sound('onward');
    route.onward.disabled = true;
    route.clearCancel();
    stage.clearEnemies();
    const result = travel(run);
    this.save();
    const ms = WALK_MS[this.meta.settings.speed];
    const stops = [...result.passed.map((line) => line.day), run.day];
    for (const day of new Set(stops)) {
      await Promise.all([stage.walk(ms), route.stepTo(day, ms)]);
      if (this.route !== route) return;
      if (day < run.day) await route.writeLog(day);
    }
    if (this.route !== route) return;
    this.setScene();
    this.step();
  }

  answer(optionId) {
    if (this.busy) return;
    this.busy = true;
    this.sound('ui');
    this.reveal(chooseEvent(this.run, optionId).outcome);
  }

  takeFork(index) {
    if (this.busy) return;
    this.busy = true;
    this.sound('letter');
    this.reveal(chooseFork(this.run, index).outcome);
  }

  // Shows what came of a choice, then clears the desk and carries on.
  reveal(outcome) {
    const { route, stage } = this;
    this.save();
    this.syncHero();
    if (outcome.good !== null) stage.setPose(outcome.good ? 'cheer' : 'hurt');
    this.sound('stamp');
    let read = false;
    const shown = performance.now();
    const button = route.showOutcome(outcome, async () => {
      if (read || performance.now() - shown < 400) return; // the second half of a double tap
      read = true;
      this.keys = {};
      stage.setPose('idle');
      await route.liftDesk();
      if (this.route !== route) return;
      await route.writeLog();
      if (this.route === route) this.step();
    });
    this.keys = { main: () => button.click(), choose: () => button.click(), back: () => this.openPause() };
  }

  async draft() {
    const { route } = this;
    const after = async () => {
      this.save();
      this.syncHero();
      if (this.run.phase === 'draft') {
        view.show();
        this.tutor.draft();
        return;
      }
      close();
      await route.writeLog();
      if (this.route === route) this.step();
    };
    const view = createDraftView(this, {
      onPick: (i) => { pickStamp(this.run, i); return after(); },
      onReroll: () => { if (rerollDraft(this.run).ok) { this.sound('letter'); this.save(); view.show(); } },
      onSkip: () => { skipDraft(this.run); this.sound('coin'); return after(); },
    });
    this.sound(this.run.draft.source === 'level' ? 'level' : 'draft');
    const close = this.openLayer(view.el, {
      className: 'layer--draft',
      keys: { main: view.confirm, choose: view.select, back: () => this.openPause() },
    });
    this.tutor.draft();
  }

  // ---------------------------------------------------------------- fights

  async fight() {
    const { run, route, stage } = this;
    const { settings } = this.meta;
    const battle = startBattle(run, { autoPlayDead: this.autoPlayDead });
    const token = {};
    this.fightToken = token;
    this.battle = battle;
    this.presses = [];
    this.audio.music(battle.state.enemies.some((e) => e.role === 'boss') ? 'boss' : 'battle');
    stage.setHero(battle.state.hero);
    stage.setEnemies(battle.state.enemies);
    // The log says who is in the way. Leave a moment to read it before the controls cover it.
    const speed = Math.sqrt(settings.speed);
    if (await route.writeLog()) await wait(900 / speed);
    if (this.fightToken !== token) return;
    const panel = route.showFight(battle);
    panel.setSpeed(settings.speed);
    panel.showControls(this.tutor.fightControls());
    this.keys = {
      main: () => this.playDead(),
      dead: () => this.playDead(),
      speed: () => this.setSpeed(SPEEDS[(SPEEDS.indexOf(this.meta.settings.speed) + 1) % SPEEDS.length]),
      back: () => this.openPause(),
    };
    await wait(450 / speed);
    this.stepAway(); // the phone may have been turned or put away on the way here
    await this.whileOpen();
    if (this.fightToken === token) await this.tutor.fightStart(battle);

    const show = async (events) => {
      panel.onEvents(events);
      await stage.play(events);
      if (this.fightToken !== token) return;
      const { hero } = battle.state;
      panel.sync();
      route.setHealth(hero.hp, hero.maxHp, hero.shield);
    };
    while (this.fightToken === token && this.presses.length) await show(this.presses.shift()); // pressed before round 1
    while (this.fightToken === token && !battle.state.over) {
      const events = battle.next();
      const heavy = events.some((e) => e.t === 'telegraph');
      await show(events);
      const back = await this.whileOpen(); // a notice would sit on top of what the tutor points at
      if (this.fightToken === token) await this.tutor.fightBeat(events, battle, panel);
      if (this.fightToken === token && heavy) await this.holdForHeavy(back ? BACK_MS : undefined);
      if (await this.whileOpen() && this.fightToken === token && heavy) await this.holdForHeavy(BACK_MS);
      while (this.fightToken === token && this.presses.length) await show(this.presses.shift());
      await this.whileOpen();
    }
    if (this.fightToken === token) await this.afterFight(battle);
  }

  // Can be pressed at any moment. The result is animated right after the beat that is playing now.
  playDead() {
    if (!this.battle?.canPlayDead() || this.layers.length || !this.route.fight.canPress()) return;
    this.presses.push(this.battle.playDead());
    this.sound('ui');
    this.route.fight.syncDead();
    this.onPress?.();
  }

  async holdForHeavy(ms = HOLD_MS[this.meta.settings.speed]) {
    if (this.autoPlayDead || !this.battle?.canPlayDead()) return;
    await Promise.race([wait(ms), new Promise((resolve) => { this.onPress = resolve; })]);
    this.onPress = null;
  }

  // Holds the fight while a page or notice is open. Says whether there was one.
  async whileOpen() {
    const held = this.layers.length > 0;
    while (this.layers.length) await new Promise((resolve) => { this.resume = resolve; });
    this.resume = null;
    return held;
  }

  async afterFight(battle) {
    const { run, route, stage } = this;
    const result = finishBattle(run, battle);
    this.save();
    this.keys = {};
    this.battle = null;
    this.fightToken = null;
    const { speed } = this.meta.settings;
    this.say(result.won ? `The way is clear. ${result.coins} coins earned.` : run.ending.line);
    if (result.won) {
      stage.celebrate();
      await route.cancelStamp('CLEARED', 'postal');
      await wait(this.calm ? 200 : 520 / Math.sqrt(speed));
    } else {
      stage.defeat();
      await route.cancelStamp('RETURNED', 'coral');
      await wait(1100);
    }
    if (this.route !== route) return;
    if (result.gearDrop) await this.openNotice(gearNotice, result.gearDrop);
    if (this.route !== route) return;
    route.showTravel();
    route.onward.disabled = true;
    route.sync();
    if (result.won) await route.writeLog();
    if (this.route === route) this.step();
  }

  // ---------------------------------------------------------------- the end of a route

  abandon() {
    abandonRun(this.run);
    this.finish();
  }

  finish() {
    const { run } = this;
    let result;
    if (run.training) {
      result = applyTraining(this.meta, run);
      Object.assign(this.meta.seenTutorial, { training: true, heavy: true, homework: true });
      this.run = loadRun(this.storage);
    } else {
      result = applyRunResult(this.meta, run);
      this.addFresh(result.unlocks);
      clearRun(this.storage);
      this.run = null;
    }
    this.saveMeta();
    this.leaveStage();
    this.home = null;
    this.audio.music('home');
    const view = createResultsView(this, run, result);
    this.showScreen(view.el, { main: view.main });
    view.print();
  }
}
