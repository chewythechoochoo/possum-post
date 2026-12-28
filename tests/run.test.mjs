import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRng, hashSeed } from '../src/core/rng.js';
import {
  newRun, travel, previewRoute, nextBoss, sceneOf, chooseEvent, chooseFork, startBattle, finishBattle,
  pickStamp, rerollDraft, skipDraft, abandonRun, heroStats, isValidRun,
} from '../src/core/run.js';
import {
  defaultMeta, loadMeta, saveMeta, loadRun, saveRun, clearRun, buyUpgrade, upgradeCost, equip, togglePartner, setCarrier, grantGoals, listGoals,
  applyRunResult, isChapterOpen,
} from '../src/core/meta.js';
import { STAMPS, STAMP_BY_ID } from '../src/data/stamps.js';
import { ENEMIES } from '../src/data/enemies.js';
import { GEAR } from '../src/data/gear.js';
import {
  CHAPTERS, ROUTE_PLAN, QUIET_LINES, FIRST_DAY_LINES, CLEAR_LINES,
} from '../src/data/chapters.js';
import {
  EVENTS, EVENT_BY_ID, FORKS, FORK_BY_ID, FORK_TEXTS, ENCOUNTER_LINES, GROUP_LINES, DEFEAT_LINES, ABANDON_LINES,
} from '../src/data/events.js';
import { UPGRADES } from '../src/data/upgrades.js';
import { createBot, playRoute, makeMeta } from '../tools/sim.mjs';

const start = (seed = 'test', chapterId = 1, meta = defaultMeta()) => newRun({ chapterId, meta, seed });
const reload = (value) => JSON.parse(JSON.stringify(value));

// A finished battle without the fighting.
const fought = (run, { win = true, hp = run.hp, fooled = 0, revived = false } = {}) => ({
  revived,
  state: {
    over: true,
    result: win ? 'win' : 'lose',
    hero: { hp: win ? hp : 0 },
    enemies: run.encounter.enemies.map((id) => ({ id, alive: !win })),
    stats: { fooledCount: fooled },
  },
});

// Puts the run on the day before a stop of the given kind, then walks into it.
function walkInto(run, kind, extra = {}) {
  Object.assign(run.route[run.day], { kind, event: undefined, enemy: undefined, ...extra });
  assert.equal(travel(run).ok, true);
  return run;
}
const meetEvent = (id, { seed = 'event', prepare = () => {} } = {}) => {
  const run = start(seed);
  run.coins = 100;
  run.stamps = [{ id: 'papercut', rank: 1 }, { id: 'soup', rank: 2 }];
  prepare(run);
  return walkInto(run, 'event', { event: id });
};

// ---------------------------------------------------------------- route

test('chapter routes keep every placement rule', () => {
  const totals = { fight: 0, event: 0, quiet: 0 };
  const seeds = 400;
  for (let i = 0; i < seeds; i++) {
    const { route, length } = start(`route ${i}`, 1 + (i % 3));
    const kinds = route.map((d) => d.kind);
    assert.equal(length, 25);
    assert.deepEqual(route.map((d) => d.day), Array.from({ length: 25 }, (_, n) => n + 1));
    for (const [day, kind] of Object.entries(ROUTE_PLAN.fixed)) assert.equal(kinds[day - 1], kind);
    const text = kinds.map((k) => (k === 'camp' ? 'e' : k === 'fork' ? 'y' : k === 'elite' ? 'E' : k[0])).join('');
    assert.doesNotMatch(text, /ee/, `two events in a row: ${text}`);
    assert.doesNotMatch(text, /qqq/, `three quiet days in a row: ${text}`);
    for (const kind of Object.keys(totals)) totals[kind] += kinds.filter((k) => k === kind).length / seeds;
  }
  assert.ok(totals.fight >= 8 && totals.fight <= 9.5, `fights ${totals.fight}`);
  assert.ok(totals.event >= 4 && totals.event <= 5, `events ${totals.event}`);
  assert.equal(Math.round(totals.quiet), 4);
});

test('the same seed gives the same route, another seed another one', () => {
  assert.deepEqual(start('same'), start('same'));
  assert.notDeepEqual(start('same').route, start('other').route);
});

test('Night Shift repeats laps with an elite on day 6 and a boss on day 12, and never ends', () => {
  const run = start('night', 4);
  const bot = createBot({ accuracy: 0.9, rng: createRng(5) });
  const scenes = new Set();
  while (run.day < 40) {
    if (run.phase === 'travel') travel(run);
    else if (run.phase === 'battle') finishBattle(run, fought(run));
    else bot[run.phase](run);
    scenes.add(sceneOf(run).bg);
    assert.equal(sceneOf(run).night, true);
    assert.equal(run.length % 12, 0);
    assert.ok(run.day <= run.length && run.route.length >= run.length);
    assert.equal(previewRoute(run, 5).length, 5);
  }
  for (const { day, kind, enemy } of run.route) {
    assert.equal(kind === 'elite', day % 12 === 6);
    assert.equal(kind === 'boss', day % 12 === 0);
    if (kind === 'boss') assert.equal(ENEMIES[enemy].role, 'boss');
  }
  assert.equal(scenes.size, 3);
  assert.ok(run.tally.bosses >= 3);
});

test('the road ahead and the boss are visible from day 1', () => {
  const run = start();
  assert.equal(run.day, 1);
  assert.deepEqual(previewRoute(run, 2), [
    { day: 2, kind: 'fight', label: 'Fight' }, { day: 3, kind: 'event', label: 'Something ahead' }]);
  assert.deepEqual(previewRoute(run, 30).at(-1), { day: 25, kind: 'boss', label: 'Boss: Inspector Binsworth' });
  assert.deepEqual(nextBoss(run), { day: 25, id: 'binsworth', name: 'Inspector Binsworth', traitText: ENEMIES.binsworth.traitText });
});

test('quiet days pass by themselves, pay, and never repeat a line', () => {
  for (let i = 0; i < 40; i++) {
    const run = start(`quiet ${i}`, 1 + (i % 4));
    const bot = createBot({ rng: createRng(i) });
    const lines = [];
    while (run.day < 24) {
      if (run.phase === 'travel') {
        const before = { day: run.day, coins: run.coins };
        const { ok, passed, day, kind } = travel(run);
        assert.ok(ok);
        assert.equal(day, run.day);
        assert.equal(passed.length, day - before.day - 1);
        assert.equal(run.coins, before.coins + 4 * (day - before.day));
        assert.notEqual(kind, 'quiet');
        lines.push(...passed.map((l) => l.text));
      } else if (run.phase === 'battle') finishBattle(run, fought(run));
      else bot[run.phase](run);
    }
    assert.equal(new Set(lines).size, lines.length);
  }
});

// ---------------------------------------------------------------- drafts

const FIGHT_XP = 20;
const gainLevel = (run) => {
  walkInto(run, 'fight');
  run.xp = run.xpNext - FIGHT_XP;
  finishBattle(run, fought(run));
  return run;
};

test('a level-up raises stats, heals the difference and opens a draft', () => {
  const run = start();
  run.hp = 50;
  const before = heroStats(run);
  gainLevel(run);
  assert.equal(run.level, 2);
  assert.equal(run.hp, 50 + heroStats(run).maxHp - before.maxHp);
  assert.ok(heroStats(run).atk > before.atk);
  assert.equal(run.phase, 'draft');
  assert.equal(run.draft.source, 'level');
  assert.equal(run.draft.options.length, 3);
  assert.equal(new Set(run.draft.options.map((o) => o.id)).size, 3);
});

test('several drafts queue up and the phase stays on draft until they are done', () => {
  const run = walkInto(start(), 'elite', { enemy: 'doghouse' });
  run.xp = run.xpNext;
  const { levelUps } = finishBattle(run, fought(run));
  assert.ok(levelUps >= 2);
  const sources = [];
  while (run.phase === 'draft') {
    sources.push(run.draft.source);
    pickStamp(run, 0);
  }
  assert.deepEqual(sources, [...Array(levelUps).fill('level'), 'elite']);
  assert.equal(run.phase, 'travel');
  assert.equal(run.draft, null);
  assert.equal(run.stamps.reduce((sum, s) => sum + s.rank, 0), levelUps + 1);
});

test('rarity weights, golden rules and the bias for owned stamps', () => {
  const seen = { early: {}, late: {} };
  let ownedDrawn = 0;
  let otherDrawn = 0;
  for (let i = 0; i < 1500; i++) {
    const late = i % 2 === 1;
    const run = start(`draft ${i}`);
    run.stamps = [{ id: 'papercut', rank: 1 }, { id: 'tailwind', rank: 3 }];
    if (late) run.day = 10;
    gainLevel(run);
    for (const { id, rank, isNew, rarity } of run.draft.options) {
      assert.notEqual(id, 'tailwind', 'rank 3 stamps leave the pool');
      assert.equal(rank, id === 'papercut' ? 2 : 1);
      assert.equal(isNew, id !== 'papercut');
      const bucket = seen[late ? 'late' : 'early'];
      bucket[rarity] = (bucket[rarity] ?? 0) + 1;
      if (id === 'papercut') ownedDrawn++;
      else if (rarity === 'standard') otherDrawn++;
    }
  }
  assert.equal(seen.early.golden, undefined);
  const total = Object.values(seen.late).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(seen.late.standard / total - 0.68) < 0.04);
  assert.ok(Math.abs(seen.late.golden / total - 0.05) < 0.02);
  // 11 other standard stamps are in the pool, so the average one is drawn otherDrawn / 11 times.
  const bias = ownedDrawn / (otherDrawn / 11);
  assert.ok(bias > 1.3 && bias < 1.8, `bias ${bias}`);
});

test('elite drafts always hold a golden stamp while there is one left', () => {
  for (let i = 0; i < 60; i++) {
    const run = walkInto(start(`elite ${i}`), 'elite', { enemy: 'doghouse' });
    finishBattle(run, fought(run));
    while (run.draft.source !== 'elite') pickStamp(run, 0);
    assert.ok(run.draft.options.some((o) => o.rarity === 'golden'));
  }
});

test('reroll shows other stamps, skip pays, and both check the rules', () => {
  const meta = defaultMeta();
  meta.upgrades.secondLook = 1;
  const run = gainLevel(start('reroll', 1, meta));
  const first = run.draft.options.map((o) => o.id);
  assert.equal(run.draft.canReroll, true);
  assert.deepEqual(rerollDraft(run), { ok: true, rerolls: 0 });
  assert.ok(run.draft.options.every((o) => !first.includes(o.id)));
  assert.equal(run.draft.canReroll, false);
  assert.equal(rerollDraft(run).ok, false);
  assert.equal(pickStamp(run, 7).ok, false);
  const { coins } = run;
  assert.deepEqual(skipDraft(run), { ok: true, coins: 12 });
  assert.equal(run.coins, coins + 12);
  assert.equal(run.phase, 'travel');
  assert.equal(skipDraft(run).ok, false);
});

test('a draft with nothing left to offer turns into coins', () => {
  const run = start();
  run.stamps = STAMPS.map(({ id }) => ({ id, rank: 3 }));
  gainLevel(run);
  assert.equal(run.phase, 'travel');
  run.stamps = [...STAMPS.slice(1).map(({ id }) => ({ id, rank: 3 })), { id: STAMPS[0].id, rank: 2 }];
  gainLevel(run);
  assert.equal(run.draft.options.length, 1);
});

test('Early Bird opens the route with a draft', () => {
  const rarities = (level) => {
    const meta = defaultMeta();
    meta.upgrades.earlyBird = level;
    const run = start('early', 1, meta);
    assert.equal(run.phase, 'draft');
    return new Set(run.draft.options.map((o) => o.rarity));
  };
  assert.deepEqual(rarities(1), new Set(['standard']));
  assert.deepEqual(rarities(2), new Set(['priority']));
});

// ---------------------------------------------------------------- events

test('there are 14 events, and each option resolves into a valid phase', () => {
  assert.equal(EVENTS.length, 14);
  for (const { id } of [...EVENTS, EVENT_BY_ID.delivery]) {
    const count = meetEvent(id).event.options.length;
    for (let i = 0; i < count; i++) {
      for (let n = 0; n < 25; n++) {
        const run = meetEvent(id, { seed: `${id} ${n}`, prepare: (r) => { r.hp = n % 2 ? 9 : 100; } });
        const option = run.event.options[i];
        assert.ok(option.label && option.detail, `${id} ${option.id} explains itself`);
        const result = chooseEvent(run, option.id);
        assert.equal(result.ok, !option.disabled);
        if (!result.ok) continue;
        assert.ok(result.outcome.title && result.outcome.text);
        assert.ok([true, false, null].includes(result.outcome.good));
        assert.equal(run.event, null);
        assert.ok(['travel', 'draft', 'battle'].includes(run.phase));
        assert.ok(run.hp >= 1 && run.hp <= heroStats(run).maxHp);
        assert.ok(run.coins >= 0);
        assert.ok(isValidRun(reload(run)), `${id} ${option.id} leaves a valid run`);
      }
    }
  }
});

test('options that cannot be paid for are closed and say why', () => {
  const run = meetEvent('well', { prepare: (r) => { r.coins = 8; } });
  const [small, big, leave] = run.event.options;
  assert.equal(small.disabled, false);
  assert.equal(big.disabled, true);
  assert.match(big.detail, /You have 12\./);
  assert.equal(leave.disabled, false);
  assert.equal(chooseEvent(run, 'big').ok, false);
  assert.equal(chooseEvent(run, 'nonsense').ok, false);
  assert.equal(run.phase, 'event');
});

test('the odds are the ones on the card', () => {
  const share = (id, option, titles) => {
    const counts = Object.fromEntries(titles.map((t) => [t, 0]));
    const tries = 1200;
    for (let i = 0; i < tries; i++) counts[chooseEvent(meetEvent(id, { seed: `${id} ${i}` }), option).outcome.title]++;
    return titles.map((t) => counts[t] / tries);
  };
  const near = (actual, expected) => actual.forEach((x, i) => assert.ok(Math.abs(x - expected[i]) < 0.05, `${actual}`));
  near(share('vending', 'buy', ['A warm sandwich', 'A small tin', 'Thank you']), [0.5, 0.35, 0.15]);
  near(share('well', 'small', ['Granted, in part', 'Splash']), [0.6, 0.4]);
  near(share('well', 'big', ['Express wish', 'A larger splash']), [0.9, 0.1]);
  near(share('parcel', 'open', ['Contents: coins', 'Contents: soup', 'Contents: occupied']), [0.4, 0.3, 0.3]);
  near(share('signpost', 'explore', ['Lost property', 'Found something']), [0.5, 0.5]);
  near(share('mailbox', 'sneak', ['Undetected', 'Detected']), [0.7, 0.3]);
  near(share('form', 'creative', ['Approved', 'Audited']), [0.5, 0.5]);
});

test('events do what they say', () => {
  let run = meetEvent('campfire', { prepare: (r) => { r.hp = 40; } });
  const { maxHp } = heroStats(run);
  chooseEvent(run, 'rest');
  assert.equal(run.hp, 40 + Math.round(maxHp * 0.35));

  run = meetEvent('campfire');
  chooseEvent(run, 'sharpen');
  assert.equal(run.stamps.reduce((sum, s) => sum + s.rank, 0), 4);

  run = meetEvent('fox');
  run.hp = heroStats(run).maxHp;
  const before = heroStats(run).maxHp;
  chooseEvent(run, 'sign');
  assert.equal(heroStats(run).maxHp, Math.round(before * 0.8));
  assert.equal(run.hp, heroStats(run).maxHp);
  assert.ok(run.draft.options.every((o) => o.rarity === 'golden'));

  run = meetEvent('badger');
  chooseEvent(run, 'trade');
  assert.equal(run.stamps.filter((s) => STAMP_BY_ID[s.id].rarity === 'priority').length, 1);
  assert.equal(run.stamps.reduce((sum, s) => sum + s.rank, 0), 3);

  run = meetEvent('beetle');
  const { stock } = run.event.data;
  const { coins } = run;
  chooseEvent(run, 'stamp2');
  assert.equal(run.coins, coins - stock[1].price);
  assert.equal(run.stamps.find((s) => s.id === stock[1].id).rank, stock[1].rank);

  run = meetEvent('rain');
  chooseEvent(run, 'push');
  assert.equal(run.level, 2);
  assert.equal(run.phase, 'draft');

  run = meetEvent('mailbox');
  chooseEvent(run, 'fight');
  assert.deepEqual(run.encounter.enemies, ['chompbox']);
  assert.equal(finishBattle(run, fought(run)).xp, 40);

  run = meetEvent('form');
  const stats = heroStats(run);
  chooseEvent(run, 'honest');
  assert.ok(heroStats(run).def > stats.def && heroStats(run).maxHp > stats.maxHp);

  run = meetEvent('picnic');
  chooseEvent(run, 'pack');
  assert.equal(run.rerolls, 1);
});

test('a nap gives one more charge in exactly three fights', () => {
  const run = meetEvent('picnic');
  const normal = 1;
  chooseEvent(run, 'nap');
  const charges = [];
  for (let i = 0; i < 4; i++) {
    walkInto(run, 'fight');
    charges.push(startBattle(run).state.hero.charges);
    finishBattle(run, fought(run));
    while (run.phase === 'draft') skipDraft(run);
  }
  assert.deepEqual(charges, [normal + 1, normal + 1, normal + 1, normal]);
});

test('a carried parcel arrives 4 to 7 days later, shows on the strip, and pays a draft', () => {
  for (let i = 0; i < 60; i++) {
    const run = meetEvent('parcel', { seed: `parcel ${i}` });
    const { dueDay } = run.event.data;
    assert.ok(dueDay >= run.day + 4 && dueDay <= run.day + 7);
    assert.match(run.event.options[1].detail, new RegExp(`day ${dueDay}`));
    chooseEvent(run, 'carry');
    assert.equal(previewRoute(run, 10).find((d) => d.day === dueDay).label, 'Parcel delivery');
    run.day = dueDay - 1;
    travel(run);
    assert.equal(run.event.id, 'delivery');
    chooseEvent(run, 'collect');
    assert.equal(run.draft.source, 'event');
  }
});

test('the shortcut skips tomorrow without paying for it', () => {
  const run = start();
  run.route[2].kind = 'fight';
  walkInto(run, 'event', { event: 'signpost' });
  assert.match(run.event.options[0].detail, /Skip day 3 \(fight\)/);
  const { day, coins } = run;
  chooseEvent(run, 'shortcut');
  assert.equal(run.day, day + 1);
  run.route[run.day].kind = 'fight';
  travel(run);
  assert.equal(run.day, day + 2);
  assert.equal(run.coins, coins + 4);
});

test('events do not repeat within a chapter, and only appear when they make sense', () => {
  for (let i = 0; i < 80; i++) {
    const run = start(`fresh ${i}`, 1 + (i % 3));
    const bot = createBot({ rng: createRng(i) });
    const met = [];
    while (run.phase !== 'ended') {
      if (run.phase === 'travel') travel(run);
      else if (run.phase === 'battle') finishBattle(run, fought(run));
      else {
        if (run.phase === 'event') {
          assert.ok(run.event.options.some((o) => !o.disabled));
          if (run.route[run.day - 1].kind === 'event') met.push(run.event.id);
          if (run.event.id === 'vending') assert.ok(run.coins >= 15);
        }
        bot[run.phase](run);
      }
    }
    assert.equal(new Set(met).size, met.length, met.join());
    assert.equal(run.result, 'win');
  }
});

// ---------------------------------------------------------------- forks

test('forks offer one calm and one bold path, and every path works', () => {
  const offered = new Set();
  for (let i = 0; i < 200; i++) {
    const run = start(`fork ${i}`);
    run.coins = 50;
    run.hp = 60;
    walkInto(run, 'fork');
    assert.equal(run.fork.options.length, 2);
    assert.deepEqual(run.fork.options.map((o) => FORK_BY_ID[o.id].mood).sort(), ['bold', 'calm']);
    const { id, label, detail, icon } = run.fork.options[i % 2];
    assert.ok(label && detail && icon);
    offered.add(id);
    assert.equal(chooseFork(run, 5).ok, false);
    assert.equal(chooseFork(run, i % 2).ok, true);
    assert.equal(run.fork, null);
    assert.equal(run.phase, { bramble: 'battle', toll: 'draft' }[id] ?? 'travel');
    if (id !== 'bramble') continue;
    const maxHp = startBattle(run).state.enemies[0].maxHp;
    run.encounter.hard = null;
    assert.ok(Math.abs(maxHp / startBattle(run).state.enemies[0].maxHp - 1.25) < 0.03);
    finishBattle(run, fought(run));
    const sources = [];
    while (run.phase === 'draft') {
      sources.push(run.draft.source);
      pickStamp(run, 0);
    }
    assert.equal(sources.at(-1), 'fork');
  }
  assert.equal(offered.size, FORKS.length);
});

// ---------------------------------------------------------------- fights

test('an interrupted fight starts over unchanged', () => {
  const run = walkInto(start(), 'fight');
  const play = (r) => {
    const battle = startBattle(r);
    const events = [];
    while (!battle.state.over) events.push(...battle.next());
    return events;
  };
  const saved = JSON.stringify(run);
  const first = play(run);
  assert.equal(JSON.stringify(run), saved);
  assert.deepEqual(play(JSON.parse(saved)), first);
});

test('rewards, tallies and the revive are carried over', () => {
  const run = walkInto(start(), 'fight');
  const { coins } = run;
  assert.equal(finishBattle(run, { state: { over: false } }).ok, false);
  const enemies = run.encounter.enemies.length;
  const result = finishBattle(run, fought(run, { hp: 33.4, fooled: 2, revived: true }));
  assert.equal(result.xp, 20);
  assert.ok(result.coins >= 6);
  assert.equal(run.coins, coins + result.coins);
  assert.equal(run.tally.kills, enemies);
  assert.equal(run.tally.fooled, 2);
  assert.equal(run.reviveUsed, true);
  assert.equal(run.encounter, null);
});

test('the first elite ever always drops gear, later ones half of the time, bosses always', () => {
  const veteran = defaultMeta();
  veteran.stats.elites = 3;
  const drops = (meta, kind, enemy) => {
    let count = 0;
    for (let i = 0; i < 300; i++) {
      const run = walkInto(start(`gear ${i}`, 1, meta), kind, { enemy });
      const { gearDrop } = finishBattle(run, fought(run));
      if (!gearDrop) continue;
      count++;
      assert.deepEqual(run.gearDrops, [gearDrop.id]);
      assert.equal(gearDrop.stars, (meta.gear.owned[gearDrop.id] ?? 0) + 1);
    }
    return count / 300;
  };
  assert.equal(drops(defaultMeta(), 'elite', 'doghouse'), 1);
  assert.equal(drops(veteran, 'boss', 'binsworth'), 1);
  assert.ok(Math.abs(drops(veteran, 'elite', 'doghouse') - 0.5) < 0.1);
});

test('losing ends the route, says who did it, and keeps the coins', () => {
  const meta = defaultMeta();
  const run = walkInto(start(), 'fight');
  const killer = run.encounter.enemies[0];
  assert.equal(finishBattle(run, fought(run, { win: false })).won, false);
  assert.equal(run.phase, 'ended');
  assert.equal(run.result, 'lose');
  assert.deepEqual(run.ending, { cause: killer, line: DEFEAT_LINES[killer] });
  const { coins } = applyRunResult(meta, run);
  assert.equal(coins, 4);
  assert.equal(meta.coins, 4);
});

// ---------------------------------------------------------------- the post office

const finish = (run, meta) => {
  run.day = 24;
  walkInto(run, 'boss', { enemy: 'binsworth' });
  finishBattle(run, fought(run));
  assert.equal(run.result, 'win');
  return applyRunResult(meta, run);
};

test('clearing a chapter pays, unlocks and is only paid once', () => {
  const meta = defaultMeta();
  meta.upgrades.bigTips = 5;
  const run = start('clear', 1, meta);
  run.mods.loan = 70;
  const receipt = finish(run, meta);
  assert.equal(receipt.firstClear, true);
  assert.equal(receipt.newBest, true);
  // Wages: two days, the boss and the first clear, plus half of that in tips, plus the loan.
  assert.equal(receipt.coins, (8 + 60 + 80) * 1.5 + 70);
  assert.equal(receipt.coins, receipt.breakdown.reduce((sum, l) => sum + l.amount, 0));
  assert.equal(meta.coins, receipt.coins);
  assert.deepEqual(receipt.unlocks.map((u) => `${u.kind} ${u.id}`), ['chapter 2', 'place 2', 'companion hedgehog']);
  assert.equal(receipt.gear.length, 1);
  assert.equal(meta.gear.owned[receipt.gear[0].id], receipt.gear[0].stars);
  assert.equal(isChapterOpen(meta, 2), true);
  assert.equal(isChapterOpen(meta, 3), false);
  assert.equal(meta.best[1], 25);

  assert.equal(applyRunResult(meta, reload(run)).coins, receipt.coins);
  assert.equal(meta.coins, receipt.coins, 'the same route is not paid twice');

  const again = finish(start('again', 1, meta), meta);
  assert.equal(again.firstClear, false);
  assert.equal(again.newBest, false);
  assert.deepEqual(again.unlocks, []);
});

test('Digsby joins after five elites in total', () => {
  const meta = defaultMeta();
  meta.stats.elites = 4;
  const run = walkInto(start('mole', 1, meta), 'elite', { enemy: 'doghouse' });
  finishBattle(run, fought(run));
  abandonRun(run);
  assert.deepEqual(applyRunResult(meta, run).unlocks, [{ kind: 'companion', id: 'mole', name: 'Digsby the Mole' }]);
  assert.equal(togglePartner(meta, 'mole').ok, true);
  assert.equal(togglePartner(meta, 'moth').ok, false);
});

test('upgrades and gear follow the rules', () => {
  const meta = defaultMeta();
  assert.equal(upgradeCost(meta, 'boots'), 60);
  assert.equal(buyUpgrade(meta, 'boots').ok, false);
  meta.coins = 100000;
  for (const { id, costs } of UPGRADES) {
    for (const cost of costs) assert.equal(buyUpgrade(meta, id).cost, cost);
    assert.equal(upgradeCost(meta, id), null);
    assert.equal(buyUpgrade(meta, id).ok, false);
  }
  assert.equal(buyUpgrade(meta, 'jetpack').ok, false);
  assert.equal(equip(meta, 'hat', 'cone').ok, false);
  meta.gear.owned.cone = 2;
  assert.equal(equip(meta, 'bag', 'cone').ok, false);
  assert.equal(equip(meta, 'hat', 'cone').ok, true);
  assert.equal(meta.gear.equipped.hat, 'cone');
  const run = start('gear', 1, meta);
  meta.gear.equipped.hat = 'cap';
  assert.equal(run.gear.equipped.hat, 'cone', 'a route keeps the gear it started with');
});

const storageWith = (entries = {}) => {
  const data = { ...entries };
  return {
    data,
    getItem: (key) => data[key] ?? null,
    setItem: (key, value) => { data[key] = String(value); },
    removeItem: (key) => { delete data[key]; },
  };
};

test('saves survive a round trip', () => {
  const storage = storageWith();
  const meta = makeMeta({ upgrades: 'half' });
  meta.settings.speed = 4;
  meta.seenTutorial = { draft: true };
  assert.equal(saveMeta(storage, meta), true);
  assert.deepEqual(loadMeta(storage), meta);
  assert.equal(loadRun(storage), null);
  const run = walkInto(start(), 'fight');
  saveRun(storage, run);
  assert.deepEqual(loadRun(storage), reload(run));
  clearRun(storage);
  assert.equal(loadRun(storage), null);
});

test('damaged saves fall back to defaults and never throw', () => {
  const [metaKey, runKey] = (() => {
    const storage = storageWith();
    saveMeta(storage, defaultMeta());
    saveRun(storage, start());
    return Object.keys(storage.data);
  })();
  const garbage = ['', 'null', '[]', '7', '"x"', '{', '{}', '{"v":1}', '{"gear":5,"coins":"many","companions":{"a":1},"best":[1]}',
    '{"v":1,"phase":"battle","chapterId":1,"stamps":[{"id":"nope","rank":1}]}'];
  for (const text of garbage) {
    const storage = storageWith({ [metaKey]: text, [runKey]: text });
    assert.deepEqual(loadMeta(storage), defaultMeta(), text);
    assert.equal(loadRun(storage), null, text);
  }
  const broken = { getItem() { throw new Error('no'); }, setItem() { throw new Error('no'); }, removeItem() { throw new Error('no'); } };
  assert.deepEqual(loadMeta(broken), defaultMeta());
  assert.equal(loadRun(broken), null);
  assert.equal(saveMeta(broken, defaultMeta()), false);
  assert.equal(saveRun(broken, start()), false);
  assert.equal(clearRun(broken), false);

  const mixed = storageWith({ [metaKey]: JSON.stringify({
    coins: 50, upgrades: { boots: 99, jetpack: 1 }, gear: { owned: { cone: 9 }, equipped: { hat: 'cone', bag: 'cone' } },
    companion: 'moth', party: ['moth', 'nobody'], carrier: 'pigeon', goals: { nope: 1 }, unlocked: { places: 'x', companions: ['nobody'], carriers: 5 }, settings: { speed: 3, sound: false, music: 'loud' },
  }) });
  const meta = loadMeta(mixed);
  assert.equal(meta.coins, 50);
  assert.deepEqual(meta.upgrades, { boots: 5 });
  assert.deepEqual(meta.gear, { owned: { cap: 1, satchel: 1, cone: 5 }, equipped: { hat: 'cone', bag: 'satchel', charm: null } });
  assert.deepEqual([meta.carrier, meta.party, meta.goals], ['possum', [null, null], {}]);
  assert.deepEqual(meta.unlocked, defaultMeta().unlocked);
  assert.deepEqual([meta.settings.speed, meta.settings.sound, meta.settings.music], [1, false, true]);
});

// ---------------------------------------------------------------- characters and goals

test('the party has one place at first, and the longest there makes room', () => {
  const meta = defaultMeta();
  meta.unlocked.companions.push('mole', 'moth');
  togglePartner(meta, 'mole');
  assert.deepEqual(meta.party, ['mole', null]);
  meta.unlocked.places = 2;
  togglePartner(meta, 'snail');
  assert.deepEqual(meta.party, ['mole', 'snail']);
  togglePartner(meta, 'moth');
  assert.deepEqual(meta.party, ['snail', 'moth']);
  togglePartner(meta, 'snail');
  assert.deepEqual(meta.party, ['moth', null]);
  togglePartner(meta, 'moth');
  assert.deepEqual(meta.party, [null, null]);
  assert.deepEqual(start('alone', 1, meta).party, []);
});

test('a carrier has to be unlocked, and changes the stats of the next route', () => {
  const meta = defaultMeta();
  assert.equal(setCarrier(meta, 'armadillo').ok, false);
  const before = heroStats(start('a', 1, meta));
  meta.unlocked.carriers.push('armadillo');
  assert.equal(setCarrier(meta, 'armadillo').ok, true);
  const run = start('a', 1, meta);
  assert.equal(run.carrier, 'armadillo');
  assert.ok(heroStats(run).maxHp > before.maxHp && heroStats(run).atk < before.atk);
});

test('goals measure progress, pay once and never ask for something impossible', () => {
  const meta = defaultMeta();
  assert.deepEqual(grantGoals(meta), []);
  const all = listGoals(meta);
  assert.equal(new Set(all.map((g) => g.id)).size, all.length);
  assert.ok(all.every((g) => !g.done && g.need > 0 && (g.have === 0 || g.rule.kind === 'gear')));

  meta.stats.kills = 150;
  const news = grantGoals(meta);
  assert.deepEqual(news.map((n) => `${n.kind} ${n.id ?? n.amount}`), ['carrier armadillo', 'stamp fingers', 'coins 150']);
  assert.equal(meta.coins, 150);
  assert.deepEqual(grantGoals(meta), []);
  assert.equal(listGoals(meta).find((g) => g.id === 'coins:kills').done, true);

  // Somebody who has done everything has everything.
  Object.assign(meta, { cleared: { 1: true, 2: true, 3: true }, best: { 4: 60 }, album: Object.fromEntries(STAMPS.map((s) => [s.id, 1])) });
  meta.gear.owned = Object.fromEntries(Object.keys(GEAR).map((id) => [id, 1]));
  for (const key of Object.keys(meta.stats)) meta.stats[key] = 1000;
  grantGoals(meta);
  assert.ok(listGoals(meta).every((g) => g.done));
  assert.equal(meta.unlocked.places, 2);
});

test('stamps behind a goal are not offered until it is met', () => {
  const offered = (meta) => {
    const ids = new Set();
    for (let i = 0; i < 60; i++) {
      const run = playRoute(start(`offers ${i}`, 1, meta), createBot({ policy: 'random', rng: createRng(i) }));
      for (const id of Object.keys(run.collected)) ids.add(id);
    }
    return STAMPS.filter((s) => s.unlock && ids.has(s.id)).length;
  };
  const meta = defaultMeta();
  assert.equal(offered(meta), 0);
  meta.unlocked.stamps = STAMPS.filter((s) => s.unlock).map((s) => s.id);
  assert.ok(offered(meta) >= 4);
});

test('the first boss guards a chapter until it is delivered, then any of them may', () => {
  const bosses = (meta) => new Set(Array.from({ length: 40 }, (_, i) => start(`boss ${i}`, 1, meta).route.at(-1).enemy));
  const meta = defaultMeta();
  assert.deepEqual([...bosses(meta)], ['binsworth']);
  meta.cleared[1] = true;
  assert.deepEqual([...bosses(meta)].toSorted(), ['binsworth', 'tibbs']);
});

test('saves and routes from before the party keep everything', () => {
  const storage = storageWith();
  saveMeta(storage, defaultMeta());
  saveRun(storage, start());
  const [metaKey, runKey] = Object.keys(storage.data);
  const { carrier, party, unlocked, goals, ...old } = defaultMeta();
  Object.assign(old, { companion: 'mole', companions: ['snail', 'mole'], coins: 86, cleared: { 1: true } });
  const { carrier: c, party: p, locked, firstBoss, ...oldRun } = start('old', 1);
  storage.data[metaKey] = JSON.stringify(old);
  storage.data[runKey] = JSON.stringify({ ...oldRun, companion: 'mole' });

  const meta = loadMeta(storage);
  assert.deepEqual([meta.party, meta.coins, meta.carrier], [['mole', null], 86, 'possum']);
  assert.deepEqual(grantGoals(meta).map((n) => n.id), [2, 'hedgehog']);
  const run = loadRun(storage);
  assert.deepEqual([run.party, run.carrier, run.locked.length], [['mole'], 'possum', 6]);
  assert.ok(!('companion' in run) && isValidRun(run));

  // And what is saved now comes back unchanged.
  togglePartner(meta, 'hedgehog');
  saveMeta(storage, meta);
  assert.deepEqual(loadMeta(storage), meta);
});

// ---------------------------------------------------------------- the whole thing

test('100 complete routes, saved and reloaded at every step, match the same routes without reloading', () => {
  const presets = ['none', 'half', 'full'];
  let wins = 0;
  for (let i = 0; i < 100; i++) {
    const meta = makeMeta({ upgrades: presets[i % 3], carrier: ['possum', 'armadillo', 'pigeon'][i % 3], party: [['snail'], ['hedgehog', 'frog'], ['moth', 'crab'], ['mole', 'skunk'], [], ['ladybird']][i % 6] });
    const play = (persist) => playRoute(
      start(`whole ${i}`, 1 + (i % 4), meta),
      createBot({ policy: i % 2 ? 'family' : 'random', rng: createRng(hashSeed(`bot ${i}`)) }),
      { persist },
    );
    const straight = play((run) => run);
    const reloaded = play((run) => {
      const copy = reload(run);
      assert.deepEqual(copy, run, 'a run is plain JSON');
      assert.ok(isValidRun(copy), `day ${run.day}, ${run.phase}`);
      return copy;
    });
    assert.deepEqual(reloaded, straight);
    assert.equal(reloaded.phase, 'ended');
    const receipt = applyRunResult(meta, reloaded);
    assert.equal(receipt.coins, receipt.breakdown.reduce((sum, l) => sum + l.amount, 0));
    assert.ok(receipt.coins >= 4 * reloaded.tally.daysSurvived - Math.abs(reloaded.tally.earned.spent));
    wins += reloaded.result === 'win' ? 1 : 0;
  }
  assert.ok(wins > 5, `${wins} wins`);
});

// ---------------------------------------------------------------- words

test('the writing follows the house style', () => {
  const quiet = Object.values(QUIET_LINES).flat();
  assert.ok(new Set(quiet).size === quiet.length && quiet.length >= 45, `${quiet.length} quiet lines`);
  for (const { id } of CHAPTERS) assert.ok(QUIET_LINES[id].length >= 10 && FIRST_DAY_LINES[id]);
  for (const { id } of CHAPTERS.filter((c) => !c.endless)) assert.ok(CLEAR_LINES[id]);
  for (const id of Object.keys(ENEMIES)) assert.ok(ENCOUNTER_LINES[id].length >= 2 && DEFEAT_LINES[id], id);

  const groups = Object.entries(ENCOUNTER_LINES).flatMap(([, lines]) => (
    lines.flatMap((line) => Object.values(GROUP_LINES).flat().map((extra) => `${line} ${extra}`))));
  const outcomes = [];
  for (const { id } of [...EVENTS, EVENT_BY_ID.delivery]) {
    for (let i = 0; i < 30; i++) {
      const { event } = meetEvent(id, { seed: `words ${i}`, prepare: (r) => { r.hp = 60; } });
      for (const option of event.options) {
        outcomes.push(option.label, option.detail);
        const run = meetEvent(id, { seed: `words ${i}`, prepare: (r) => { r.hp = 60; } });
        const { outcome } = chooseEvent(run, option.id);
        if (outcome) outcomes.push(outcome.title, outcome.text);
      }
    }
  }
  const lines = [
    ...quiet, ...Object.values(FIRST_DAY_LINES), ...Object.values(CLEAR_LINES), ...groups, ...Object.values(DEFEAT_LINES),
    ...ABANDON_LINES, ...FORK_TEXTS, ...EVENTS.flatMap((e) => e.texts), ...EVENT_BY_ID.delivery.texts, ...outcomes,
  ];
  for (const line of lines) {
    assert.ok(line.length <= 145, `${line.length}: ${line}`);
    assert.doesNotMatch(line, /[!\p{Extended_Pictographic}]|undefined|NaN|  /u, line);
  }
});
