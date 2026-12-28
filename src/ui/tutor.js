// What Rush the Snail says, and when. The practice walk (core/run.js, newTrainingRun) is told step by step.
// After that, each new thing on a real route gets one short tip, once per save.

import { CARRIERS } from '../data/carriers.js';
import { partnerOf } from '../data/training.js';
import { UPGRADES } from '../data/upgrades.js';
import { upgradeCost } from '../core/meta.js';

const STARTER_GEAR = ['cap', 'satchel'];
const HOME_TIPS = 2; // at most this many in one visit to the post office

export function createTutor(app) {
  const { guide } = app;
  let told = new Set(); // what this practice walk has covered

  const $ = (selector) => () => app.root.querySelector(selector);
  const $$ = (selector) => () => [...app.root.querySelectorAll(selector)];
  const enemies = $$(':is(.st-common, .st-elite, .st-boss) .st-body');
  const attacker = () => [...app.root.querySelectorAll('.st-mark-alarm')].flatMap((mark) => [mark, mark.closest('.st-unit').querySelector('.st-body')]);
  const training = () => Boolean(app.run?.training);

  const say = (text, target, options) => guide.show({ text: app.forCarrier(text), target, ...options });

  // Runs steps in order and stops when one is cancelled, for example by skipping the training.
  async function tell(...steps) {
    for (const [text, target, options] of steps) {
      if (!await say(text, target, options)) return false;
    }
    return true;
  }

  // Part of the practice walk: once per walk.
  async function lesson(key, ...steps) {
    if (!training() || told.has(key)) return;
    told.add(key);
    await tell(...steps);
  }

  // A tip on a real route: once per save. False if it was cancelled.
  async function tip(key, text, target, options) {
    const { seenTutorial } = app.meta;
    if (training() || seenTutorial[key]) return true;
    seenTutorial[key] = true;
    app.saveMeta();
    return say(text, target, options);
  }

  return {
    startTraining() {
      told = new Set();
    },

    // ------------------------------------------------------------ on the road

    async travel() {
      const { run } = app;
      if (!training()) {
        if (run.day === 1) await tip('road', 'These are the days ahead. Some signs are new. Tap the road to see what they mean.', $('.strip'));
        const { hp, maxHp } = app.health();
        if (hp < maxHp * 0.5) {
          await tip('low', 'Health does not come back by itself. Camps heal you, and so do some stamps and some strangers. Tap the road to see what is coming.', $('.strip'));
        }
        return;
      }
      if (run.day === 1) {
        await lesson('welcome',
          ['Morning. I am Rush. One delivery walk is called a route. Get to the last day and it is delivered.', null, { button: 'Morning' }],
          ['This is your health. If it runs out, the route ends early.', $('.cell--health')],
          ['These are the days ahead. Crossed swords are a fight. A question mark is somebody to meet.', $('.strip')],
          ['Press Onward to walk to the next day.', $('.sheet__foot .rubber'), { tap: true }]);
      } else if (run.day === 2) {
        await lesson('pack', ['Your stamps are kept here. Tap them any time to read what they do.', $('.pack')]);
      }
    },

    async event() {
      await lesson('event', ['Somebody to meet. Each answer says what it gives you. Pick the one you like.', $('.postcard'), { tap: true }]);
    },

    async fork() {
      await tip('fork', 'The road splits. Read both envelopes first. One is safer, and the other asks for more and pays better.', $('.forkcard__pair'));
    },

    // ------------------------------------------------------------ stamps

    async draft() {
      const { run } = app;
      const offers = $$('.offer');
      if (training()) {
        await lesson('stamps',
          ['You won, so you went up a level. Every level gives you one stamp, and it makes you stronger until the route ends. Tap one to read it.', offers, { tap: true }],
          ['This is what it does. Look at all three, then press Stick it on.', () => [...offers(), $('.draft__letter')()]]);
        const partner = partnerOf(run.stamps);
        if (partner) {
          const card = () => offers()[run.draft?.options.findIndex((o) => o.id === partner)];
          await lesson('family', ['Same colour, same family. This one matches the stamp you have. Two different ones from a family unlock a bonus.', card]);
        }
        return;
      }
      const owned = run.draft.options.findIndex((o) => !o.isNew);
      if (owned >= 0) {
        await tip('rank', 'You already have this one. Taking it again makes it stronger, up to rank 3. The blue dots show the rank.', () => offers()[owned]);
      }
    },

    // ------------------------------------------------------------ fights

    // Buttons a new player cannot use yet stay away until Rush has explained them.
    fightControls() {
      return { dead: !training() || told.has('heavy'), speed: !training() || app.run.day === app.run.length };
    },

    async fightStart(battle) {
      if (training()) {
        if (app.run.day === 2) {
          await lesson('fight', ['A lawn sprinkler, in a mood. You take turns hitting each other, all by yourselves. You can just watch.', enemies]);
        } else if (app.run.day === app.run.length) {
          await lesson('alone',
            ['Last fight, and I will not pause this one. When you see the red mark, be quick. Every fight starts with one Play Dead, and another comes back every 4 rounds.', $('.dead')],
            ['You can make fights faster here. Slow is fine too. I should know.', $('.speed')]);
        }
        return;
      }
      const { carrier } = app.run;
      if (carrier !== 'possum') {
        const { name, trick } = CARRIERS[carrier];
        if (!await tip(`trick:${carrier}`, `You are ${name} today, with a different button: ${trick.name}. ${trick.text}`, $('.dead'))) return;
      }
      const { role } = battle.state.enemies[0];
      if (role === 'boss') await tip('boss', 'This is the boss. Up here it says what it does. Tap it to read more.', $('.ticket'));
      else if (role === 'elite') await tip('elite', 'This one is an elite. It is much tougher than usual, but beating it always gives you an extra stamp.', enemies);
      else if (battle.state.enemies.length > 1) await tip('group', 'More than one this time. You hit the one in front first.', enemies);
    },

    async fightBeat(events, battle, panel) {
      const has = (t, test = () => true) => events.find((e) => e.t === t && test(e));
      const { run } = app;
      const { day } = run;
      const left = () => app.run !== run; // skipped or gave up while a bubble was open
      if (battle.state.over) return;

      if (training() && day === 2 && has('act', (e) => e.who.startsWith('e'))) {
        await lesson('zip', ['Every hit fills your zip. When it is full, you throw a Special Delivery, which hits three times as hard.', $('.zip')]);
      }

      if (left()) return;
      if (training() && day === 2 && has('shield', (e) => e.source === 'companion')) {
        await lesson('shield', ['I just gave you a shield. It takes damage before your health does. You are welcome.', $('.cell--health')]);
      }

      if (left()) return;
      const heavy = has('telegraph');
      if (heavy && battle.canPlayDead() && !app.autoPlayDead) {
        const known = training() ? told.has('heavy') : app.meta.seenTutorial.heavy;
        if (!known) {
          told.add('heavy');
          if (!training()) {
            app.meta.seenTutorial.heavy = true;
            app.saveMeta();
          }
          panel.showControls({ dead: true });
          await tell(
            ['See the red mark? A heavy hit is coming, and those really hurt.', attacker, { button: 'Oh no' }],
            [`${run.carrier === 'possum' ? 'You are a possum. ' : ''}Press Play Dead and it will miss you.`, $('.dead'), { tap: true }]);
        }
      }

      if (left()) return;
      if (has('fooled')) {
        await lesson('fooled',
          ['It missed. You fooled it, so it takes 50% more damage until it recovers.', enemies]);
      }

      if (left()) return;
      const hurt = has('hit', (e) => e.kind === 'heavy' && e.to === 'hero');
      if (hurt && battle.canPlayDead()) {
        const text = 'That was a heavy hit. Next time you see the red mark, press Play Dead and it will miss.';
        if (training()) await lesson('missed', [text, $('.dead')]);
        else await tip('missed', text, $('.dead'));
      }

      if (left()) return;
      const taken = has('confiscate');
      if (taken) await tip('taken', `The Inspector took one of your stamps. You get it back in ${taken.rounds} rounds.`, $('.ministamps'));

      if (left()) return;
      if (has('sting')) {
        await tip('sting', 'That is a sting. Stings hurt you at the start of every round, and one fades each time. The fewer hits you take, the better.', $('.cell--health'));
      }
    },

    // ------------------------------------------------------------ the post office

    async home() {
      const { meta } = app;
      const { seenTutorial } = meta;
      const cheapest = Math.min(...UPGRADES.map((u) => upgradeCost(meta, u.id) ?? Infinity));
      const canBuy = meta.coins >= cheapest;

      // Set at the end of the walk and kept in the save, so closing the page does not lose it.
      if (seenTutorial.homework) {
        seenTutorial.homework = false;
        app.saveMeta();
        if (canBuy && !Object.keys(meta.upgrades).length) {
          if (!await say(`You earned ${meta.coins} coins. Spend them in here.`, $('.hole--sorting'), { tap: true, later: true })) return;
          const bought = await tell(
            ['Upgrades last for ever, even when a route goes badly. Start with these boots. They give you more health.', $('.shelf:has(.price:enabled)'), { tap: true, later: true }],
            ['That is yours for good now. Go back and we can start.', $('.page__back'), { tap: true }]);
          if (!bought) return;
        }
        if (!app.run) await tell(['Now a real one: 25 days, with a boss at the end. Most first tries end early. You keep your coins and go again, a bit stronger.', $('.routecard'), { button: 'Right then' }]);
        return;
      }
      if (app.run || !seenTutorial.training) return; // the practice walk comes first
      const { places, companions, carriers } = meta.unlocked;
      const due = [
        [meta.stats.runs && canBuy && !meta.stats.clears, 'lost', '.hole--sorting',
          'That happens to everyone. You kept your coins, so buy something that lasts and go again.'],
        [Object.keys(meta.gear.owned).some((id) => !STARTER_GEAR.includes(id)), 'gear', '.hole--locker',
          'You found something to wear. Put it on in here. It only helps while you wear it.'],
        [places > 1, 'place', '.hole--party',
          'There is room for two companions now. Choose a second one in here. I will move over.'],
        [companions.length > 1 && places < 2, 'friend', '.hole--party',
          'Somebody new wants to walk with you. In here you can choose who comes along. I will not be offended.'],
        [carriers.length > 1, 'carrier', '.hole--party',
          'Somebody else can carry the mail now. You would play as them, with a different button in fights. Choose in here.'],
        [meta.stats.runs, 'goals', '.hole--goals',
          'In here is a list of things to earn, and how close you are. It fills up by itself while you play.'],
      ];
      for (const [, key, hole, text] of due.filter(([now, name]) => now && !seenTutorial[name]).slice(0, HOME_TIPS)) {
        if (!await tip(key, text, $(hole))) return;
      }
    },
  };
}
