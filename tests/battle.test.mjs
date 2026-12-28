import assert from 'node:assert/strict';
import { describe, it, test } from 'node:test';

import { battleExtras, computeHeroStats, createBattle, HERO_BASE } from '../src/core/battle.js';
import { createRng, hashSeed } from '../src/core/rng.js';
import { CARRIERS, CARRIER_POSES, forCarrier } from '../src/data/carriers.js';
import { COMPANIONS } from '../src/data/companions.js';
import { ENEMIES, makeEnemy } from '../src/data/enemies.js';
import { equippedGear, GEAR, GEAR_SLOTS, gearMods } from '../src/data/gear.js';
import { FAMILIES, familyCounts, RARITIES, STAMP_BY_ID, STAMPS } from '../src/data/stamps.js';

// ---------------------------------------------------------------- helpers

// Randomness with the dice taken out: variance is exactly 1, and a chance only succeeds if `lucky(p)` says so.
// `asked` records every chance that was rolled.
function calmRng(lucky = (p) => p >= 1) {
  const asked = [];
  return {
    asked,
    next: () => 0.5,
    chance(p) {
      asked.push(Math.round(p * 1e6) / 1e6);
      return lucky(p);
    },
    pick: (arr) => arr[0],
  };
}

// 100 ATK and no DEF make percentages easy to read as damage.
const BASE = { ...HERO_BASE, maxHp: 1000, atk: 100, def: 0 };
const PLAIN = { ...BASE, crit: 0, combo: 0, counter: 0 };

const dummy = (extra = {}) => ({
  id: 'dummy', name: 'Dummy', role: 'common', hp: 1e6, maxHp: 1e6, atk: 10, def: 0, heavyMult: 2.4, ...extra,
});

function fight({ base = PLAIN, stamps = [], enemies = [dummy()], rng = calmRng(), hp, ...rest } = {}) {
  const stats = computeHeroStats({ base, stamps });
  return createBattle({ hero: { ...stats, hp: hp ?? stats.maxHp }, stamps, enemies, rng, ...rest });
}

const own = (...ids) => ids.map((entry) => (Array.isArray(entry) ? { id: entry[0], rank: entry[1] } : { id: entry, rank: 1 }));

// Runs beats until one of them contains an event that fits, and returns all events so far.
function runUntil(battle, fits, limit = 400) {
  const all = [];
  for (let i = 0; i < limit && !battle.state.over; i++) {
    const events = battle.next();
    all.push(...events);
    if (events.some(fits)) return all;
  }
  assert.fail('the expected event never came');
}

// The first event tells whose beat it was. Chilling the companion is the enemy's doing.
const isEnemyBeat = ([first]) =>
  first.t !== 'round' && first.who !== 'hero' && (!/^c\d/.test(first.who) || first.t === 'stun');

// Plays full rounds, up to and including the last enemy's beat.
const playRounds = (battle, rounds) => {
  const all = [];
  while (!battle.state.over) {
    const events = battle.next();
    all.push(...events);
    const last = battle.state.enemies.findLast((e) => e.alive)?.uid;
    const lastActed = battle.state.enemies.length === 1 || events.some((e) => e.who === last);
    if (battle.state.round >= rounds && isEnemyBeat(events) && lastActed) break;
  }
  return all;
};

const finish = (battle) => {
  const all = [];
  while (!battle.state.over) all.push(...battle.next());
  return all;
};

const of = (events, t, extra = {}) =>
  events.filter((e) => e.t === t && Object.entries(extra).every(([key, value]) => e[key] === value));

const eachRank = (id, check) => STAMP_BY_ID[id].values.forEach((value, i) => check(value, i + 1));

const near = (actual, expected, message) =>
  assert.ok(Math.abs(actual - expected) < 1e-6, `${message ?? 'value'}: ${actual} should be ${expected}`);

// ---------------------------------------------------------------- replaying events

// Rebuilds the state from nothing but the starting state and the events, the way the UI does.
function applyEvent(state, e) {
  const unit = (who) =>
    (who === 'hero' ? state.hero : [...state.party, ...state.enemies].find((x) => x.uid === who));

  const setHealth = (to, source) => {
    const target = unit(to);
    const lost = target.hp + target.shield - e.hp - e.shield;
    target.hp = e.hp;
    target.shield = e.shield;
    if (to === 'hero') state.stats.taken += lost;
    else {
      state.stats.dealt += lost;
      state.stats.bySource[source] = (state.stats.bySource[source] ?? 0) + lost;
    }
  };

  const handlers = {
    round() {
      state.round = e.n;
      for (const [uid, intent] of Object.entries(e.intents)) unit(uid).intent = intent;
    },
    hit: () => setHealth(e.to, e.kind),
    reflect: () => setHealth(e.to, 'thorns'),
    blast: () => setHealth(e.to),
    stingTick() {
      setHealth(e.to);
      state.hero.sting = e.stacks;
    },
    sting: () => (state.hero.sting = e.stacks),
    guard: () => (unit(e.who).guard = e.on),
    crack: () => (unit(e.who).ice = e.left),
    trait: () => e.rage && (unit(e.who).rage = e.rage),
    explode: () => setHealth(e.to, 'explode'),
    burnTick() {
      setHealth(e.to, 'burn');
      unit(e.to).burn = e.stacks;
    },
    burn: () => (unit(e.to).burn = e.stacks),
    heal() {
      unit(e.to).hp = e.hp;
      if (e.to === 'hero') state.stats.healed += e.amount;
    },
    shield: () => (unit(e.to).shield = e.shield),
    zip: () => (state.hero.zip = e.value),
    charge: () => Object.assign(state.hero, { charges: e.value, maxCharges: e.max }),
    playdead: () => (state.hero.playingDead = e.on),
    fooled() {
      unit(e.who).fooled = true;
      state.stats.fooledCount++;
    },
    unfooled: () => (unit(e.who).fooled = false),
    stun: () => (unit(e.who).stunned = true),
    skip() {
      unit(e.who).stunned = false;
      if (unit(e.who).intent === 'heavy') unit(e.who).intent = 'normal';
    },
    confiscate: () => (state.confiscated = e.stampId),
    restore: () => (state.confiscated = null),
    debuff: () => (e.to === 'foes' ? (state.stink = e.stacks) : (state.hero.atkDebuff = e.stacks)),
    revive: () => (unit(e.who).hp = e.hp),
    death() {
      if (e.who !== 'hero') unit(e.who).alive = false;
    },
    end: () => Object.assign(state, { over: true, result: e.result }),
    act() {
      if (e.kind === 'heavy') unit(e.who).intent = 'normal';
    },
    miss() {},
    telegraph() {},
  };
  assert.ok(handlers[e.t], `unknown event ${e.t}`);
  handlers[e.t]();
}

function assertSane(state) {
  const numbers = (value, path) => {
    if (typeof value === 'number') assert.ok(Number.isFinite(value) && value >= 0, `${path} is ${value}`);
    else if (value && typeof value === 'object') for (const key in value) numbers(value[key], `${path}.${key}`);
  };
  numbers(state, 'state');
  const { hero } = state;
  assert.ok(hero.hp <= hero.maxHp && hero.shield <= hero.maxHp && hero.zip <= 100 && hero.charges <= hero.maxCharges);
  for (const e of state.enemies) {
    assert.ok(e.hp <= e.maxHp && e.shield <= e.maxHp && e.burn <= 20);
    assert.equal(e.alive, e.hp > 0);
  }
}

// A random but legal fight: any chapter, day, carrier, stamps, party and gear.
function randomSetup(seed) {
  const rng = createRng(hashSeed(`battle ${seed}`));
  const chapterId = rng.int(1, 4);
  const day = rng.int(1, chapterId === 4 ? 60 : 25);
  const role = rng.weighted([[6, 'common'], [2, 'elite'], [2, 'boss']]);
  const pool = Object.values(ENEMIES).filter((e) => e.role === role);
  const count = role === 'common' ? rng.int(1, 3) : 1;
  const enemies = Array.from({ length: count }, () => makeEnemy(rng.pick(pool).id, day, chapterId, { count }));
  const stamps = rng.shuffle(STAMPS).slice(0, rng.int(0, 14)).map(({ id }) => ({ id, rank: rng.int(1, 3) }));
  const gear = GEAR_SLOTS.map((slot) => ({
    id: rng.pick(Object.values(GEAR).filter((g) => g.slot === slot)).id,
    stars: rng.int(1, 5),
  }));
  const carrier = rng.pick(Object.keys(CARRIERS));
  const stats = computeHeroStats({ base: CARRIERS[carrier].base, level: rng.int(1, 10), upgrades: { boots: rng.int(0, 5), arm: rng.int(0, 5) }, gear, stamps });
  return {
    hero: { ...stats, hp: Math.ceil(stats.maxHp * (0.3 + rng.next() * 0.7)) },
    stamps,
    carrier,
    party: rng.shuffle(Object.keys(COMPANIONS)).slice(0, rng.int(0, 2)),
    extras: battleExtras({ carrier, gear }),
    enemies,
    isBoss: role === 'boss',
    autoPlayDead: rng.chance(0.4),
    reviveAvailable: rng.chance(0.5),
    bonusCharges: rng.int(0, 1),
    rng,
  };
}

// ---------------------------------------------------------------- tests

describe('rng', () => {
  it('repeats exactly for the same seed, and continues from a saved state', () => {
    const a = createRng(42);
    const b = createRng(42);
    const first = Array.from({ length: 50 }, a.next);
    assert.deepEqual(first, Array.from({ length: 50 }, b.next));
    assert.ok(first.every((n) => n >= 0 && n < 1));
    assert.notDeepEqual(first, Array.from({ length: 50 }, createRng(43).next));

    const resumed = createRng(a.state);
    assert.equal(resumed.next(), a.next());
    b.state = a.state;
    assert.equal(b.next(), a.next());
  });

  it('int, weighted, pick and shuffle stay in range and are fair', () => {
    const rng = createRng(7);
    const rolls = Array.from({ length: 6000 }, () => rng.int(1, 6));
    for (let face = 1; face <= 6; face++) {
      const count = rolls.filter((n) => n === face).length;
      assert.ok(count > 850 && count < 1150, `${face} came up ${count} times`);
    }
    const heavy = Array.from({ length: 4000 }, () => rng.weighted([[3, 'a'], [1, 'b'], [0, 'c']]));
    assert.ok(Math.abs(heavy.filter((x) => x === 'a').length / 4000 - 0.75) < 0.04);
    assert.ok(!heavy.includes('c'));
    const list = [1, 2, 3, 4, 5];
    assert.deepEqual(rng.shuffle(list).toSorted(), list);
    assert.ok(list.includes(rng.pick(list)));
  });

  it('hashSeed gives different 32-bit seeds for different text', () => {
    const seeds = ['a', 'b', 'ab', 'ba', ''].map(hashSeed);
    assert.equal(new Set(seeds).size, 5);
    assert.ok(seeds.every((n) => Number.isInteger(n) && n >= 0 && n < 2 ** 32));
  });
});

describe('data', () => {
  it('has 36 stamps, six per family, one of them behind a goal, with the agreed rarities', () => {
    assert.equal(STAMPS.length, 36);
    assert.deepEqual(new Set(Object.values(familyCounts(STAMPS))), new Set([6]));
    assert.deepEqual(new Set(Object.values(familyCounts(STAMPS.filter((s) => s.unlock)))), new Set([1]));
    const byRarity = Object.groupBy(STAMPS, (s) => s.rarity);
    assert.equal(byRarity.golden.length, 6);
    assert.deepEqual(Object.values(RARITIES).map((r) => r.weight), [68, 27, 5]);
    for (const s of STAMPS) assert.equal(s.values.length, 3);
  });

  it('describes every stamp with the numbers from the design table', () => {
    const expected = {
      papercut: [['1 letter', '30%'], ['2 letters', '30%'], ['3 letters', '30%']],
      tailwind: ['+30%', '+60%', '+90%'],
      bulkmail: ['2 letters', '3 letters', '4 letters'],
      window: ['+10%', '+20%', '+30%'],
      mailstorm: [['3rd', '8 letters'], ['3rd', '10 letters'], ['3rd', '12 letters']],
      doubleknock: ['+16%', '+28%', '+40%'],
      rushhour: ['+40%', '+75%', '+110%'],
      seconddelivery: ['+60%', '+120%', '+180%'],
      signature: ['+70%', '+130%', '+190%'],
      sameday: ['35% full', '45% full', '55% full'],
      corners: ['+12%', '+20%', '+28%'],
      roughly: ['+50%', '+90%', '+130%'],
      glass: [['+30%', '-15%'], ['+50%', '-15%'], ['+70%', '-15%']],
      thissideup: ['+100%', '+175%', '+250%'],
      shatter: ['50%', '75%', '100%'],
      bubblewrap: ['8%', '13%', '18%'],
      soup: ['0.8%', '1.3%', '1.8%'],
      cardboard: [['+3 defence', '+5%'], ['+5 defence', '+8%'], ['+7 defence', '+11%']],
      moneyback: ['4%', '6.5%', '9%'],
      coverage: [['4th', '8%', '+25%'], ['4th', '12%', '+25%'], ['4th', '16%', '+25%']],
      drippy: ['1 burn', '2 burn', '3 burn'],
      wick: ['+35%', '+70%', '+105%'],
      museum: ['8%', '14%', '20%'],
      flammable: ['2 burn', '4 burn', '6 burn'],
      royalseal: ['150%', '225%', '300%'],
      stagefright: ['8%', '13%', '18%'],
      returned: ['+16%', '+28%', '+40%'],
      postmortem: ['+130%', '+210%', '+290%'],
      extrastiff: [['1 more', 'every 3 rounds'], ['2 more', 'every 3 rounds'], ['2 more', 'every 2 rounds']],
      certified: ['30%', '45%', '60%'],
      chainletter: ['20%', '32%', '44%'],
      tracked: ['extra 15%', 'extra 25%', 'extra 35%'],
      fingers: [['+40%', '35%'], ['+70%', '35%'], ['+100%', '35%']],
      postagedue: ['25%', '45%', '65%'],
      warmhands: ['1%', '1.5%', '2%'],
      ghostwriter: ['6 letters', '10 letters', '14 letters'],
    };
    assert.deepEqual(Object.keys(expected).toSorted(), STAMPS.map((s) => s.id).toSorted());
    for (const [id, ranks] of Object.entries(expected)) {
      ranks.forEach((parts, i) => {
        const text = STAMP_BY_ID[id].desc(i + 1);
        for (const part of [parts].flat()) assert.ok(text.includes(part), `${id} rank ${i + 1}: "${text}" lacks "${part}"`);
        assert.ok(text.length <= 140, `${id} is too long: ${text.length}`);
      });
    }
  });

  it('has 27 enemies, 8 companions, 3 carriers and 18 pieces of gear with texts', () => {
    assert.equal(Object.keys(ENEMIES).length, 27);
    for (const chapter of [1, 2, 3]) {
      const roles = Object.values(ENEMIES).filter((e) => e.chapter === chapter).map((e) => e.role);
      assert.deepEqual(roles.toSorted(), ['boss', 'boss', 'common', 'common', 'common', 'common', 'common', 'elite', 'elite']);
    }
    for (const e of Object.values(ENEMIES)) {
      assert.ok(e.traitText.length > 10 && !/undefined|NaN/.test(e.traitText), e.traitText);
      const early = makeEnemy(e.id, 1, 1);
      const late = makeEnemy(e.id, 25, 3);
      assert.ok(late.hp > early.hp && late.atk > early.atk);
      assert.ok(makeEnemy(e.id, 9, 1, { count: 3 }).hp < makeEnemy(e.id, 9, 1).hp);
      assert.ok(makeEnemy(e.id, 9, 1, { hp: 1.5, atk: 1.5 }).atk > makeEnemy(e.id, 9, 1).atk);
    }
    assert.equal(Object.keys(COMPANIONS).length, 8);
    for (const c of [...Object.values(COMPANIONS).map((x) => x.ability), ...Object.values(CARRIERS).flatMap((x) => [x.about, x.perk, x.trick.text])]) {
      assert.ok(c.length > 10 && c.length <= 150 && !/undefined|NaN|\d\.\d{3}/.test(c), c);
    }
    assert.deepEqual(Object.keys(CARRIERS), ['possum', 'armadillo', 'pigeon']);
    assert.equal(Object.keys(GEAR).length, 18);
    for (const slot of GEAR_SLOTS) assert.equal(Object.values(GEAR).filter((g) => g.slot === slot).length, 6);
    for (const g of Object.values(GEAR)) assert.ok(GEAR_SLOTS.includes(g.slot) && !/undefined|NaN/.test(g.desc(3)));
  });

  it('reads gear as a list or as stored in the save', () => {
    const saved = { owned: { cap: 2, bell: 3, cone: 5 }, equipped: { hat: 'cap', bag: null, charm: 'bell' } };
    assert.deepEqual(equippedGear(saved), [{ id: 'cap', stars: 2 }, { id: 'bell', stars: 3 }]);
    near(gearMods(saved).hpPct, 0.06);
    near(gearMods([{ id: 'bell', stars: 3 }]).crit, 0.06);
  });
});

describe('computeHeroStats', () => {
  it('starts from the base stats', () => {
    const stats = computeHeroStats();
    for (const [key, value] of Object.entries(HERO_BASE)) near(stats[key], value, key);
  });

  it('adds levels, upgrades and gear, then multiplies stamps and run effects', () => {
    const stats = computeHeroStats({
      level: 6,
      upgrades: { boots: 2, arm: 5, coat: 2, bigTips: 5 },
      gear: [{ id: 'cone', stars: 2 }, { id: 'satchel', stars: 3 }, { id: 'sparetail', stars: 1 }],
      stamps: own(['glass', 2], ['cardboard', 1]),
      runMods: { hpPct: -0.2, atkPct: 0.08, defPct: 0.1, napFights: 3 },
    });
    assert.equal(stats.maxHp, Math.round(120 * (1 + 0.3 + 0.1) * (1 - 0.15 + 0.05) * 0.8));
    near(stats.atk, Math.round(14 * (1 + 0.25 + 0.2 + 0.06) * 1.5 * 1.08 * 10) / 10);
    near(stats.def, Math.round((4 + 3 + 3 + 3) * 1.1 * 10) / 10);
    near(stats.playDeadHeal, 0.03);
  });
});

describe('damage and beats', () => {
  it('follows the damage formula, with DEF and shield', () => {
    const battle = fight({ base: { ...PLAIN, def: 10 }, enemies: [dummy({ atk: 65, def: 20, startShield: 0.00003 })] });
    const events = [...battle.next(), ...battle.next(), ...battle.next()];
    const [mine, theirs] = of(events, 'hit');
    assert.equal(mine.dmg, Math.round((100 * 100) / 160));
    assert.equal(mine.blocked, 30);
    assert.equal(mine.hp, 1e6 - (mine.dmg - 30));
    assert.equal(theirs.dmg, 50);
  });

  it('resolves round, hero, companion, enemies in order and skips the dead', () => {
    const battle = fight({ party: ['snail'], enemies: [dummy({ hp: 50, maxHp: 50 }), dummy(), dummy()] });
    const actors = [];
    for (let i = 0; i < 9; i++) {
      const events = battle.next();
      actors.push(events[0].t === 'round' ? 'round' : events[0].who);
    }
    assert.deepEqual(actors, ['round', 'hero', 'c0', 'e1', 'e2', 'round', 'hero', 'c0', 'e1']);
  });

  it('builds zip and spends it on a Special Delivery that reaches everyone', () => {
    const battle = fight({ enemies: [dummy(), dummy()] });
    const events = runUntil(battle, (e) => e.kind === 'special');
    // 25 per attack and 8 per hit from two enemies: 41, 82, 100.
    assert.deepEqual(of(events, 'zip').map((e) => e.value), [25, 33, 41, 66, 74, 82, 100, 0]);
    assert.deepEqual(of(events, 'hit', { kind: 'special' }).map((e) => [e.to, e.dmg]), [['e0', 300], ['e1', 100]]);
    assert.equal(battle.state.round, 4);
  });

  it('halves the combo chance after every hit and stops at four', () => {
    const rng = calmRng((p) => p > 0);
    const battle = fight({ base: { ...PLAIN, combo: 0.8 }, rng });
    const events = [...battle.next(), ...battle.next()];
    assert.equal(of(events, 'hit', { kind: 'combo' }).length, 4);
    assert.ok(of(events, 'hit', { kind: 'combo' }).every((e) => e.dmg === 60 || e.crit));
    for (const p of [0.8, 0.4, 0.2, 0.1]) assert.ok(rng.asked.includes(p));
    assert.equal(battle.state.hero.zip, 65);
  });

  it('counters at most once per enemy beat', () => {
    const battle = fight({
      base: { ...PLAIN, counter: 1 },
      enemies: [dummy({ hits: 3, hitMult: 0.4 })],
    });
    battle.next();
    battle.next();
    const events = battle.next();
    assert.equal(of(events, 'hit', { to: 'hero' }).length, 3);
    assert.deepEqual(of(events, 'hit', { kind: 'counter' }).map((e) => e.dmg), [70]);
  });

  it('starts overtime after round 15, or 25 for bosses', () => {
    for (const [isBoss, last] of [[false, 15], [true, 25]]) {
      const battle = fight({ base: { ...PLAIN, maxHp: 1e6 }, isBoss });
      const events = playRounds(battle, last + 3);
      const rounds = of(events, 'round');
      assert.equal(rounds.find((e) => e.overtime).n, last + 1);
      const hits = of(events, 'hit', { to: 'hero' }).map((e) => e.dmg);
      assert.deepEqual(hits.slice(last - 1, last + 3), [10, 12, 14, 16]);
    }
  });
});

describe('stamps, at every rank', () => {
  // Damage of the first hero beat of a fight, by hit kind.
  const firstBeat = (setup) => {
    const battle = fight(setup);
    battle.next();
    return { battle, events: battle.next() };
  };
  const statOf = (id, rank, key) => computeHeroStats({ base: BASE, stamps: own([id, rank]) })[key];

  // Runs until the first Special Delivery and returns that beat's events.
  const specialBeat = (setup) => {
    const battle = fight(setup);
    const before = runUntil(battle, (e) => e.kind === 'special');
    return { battle, events: before.slice(before.findIndex((e) => e.kind === 'special' && e.t === 'act')) };
  };

  test('Paper Cut', () => {
    eachRank('papercut', (letters, rank) => {
      const { events } = firstBeat({ stamps: own(['papercut', rank]) });
      assert.deepEqual(of(events, 'hit', { kind: 'letter' }).map((e) => e.dmg), Array(letters).fill(30));
      assert.equal(of(events, 'act', { kind: 'letter' })[0].count, letters);
    });
  });

  test('Tailwind', () => {
    eachRank('tailwind', (bonus, rank) => {
      const { events } = firstBeat({ stamps: own('papercut', ['tailwind', rank]) });
      assert.equal(of(events, 'hit', { kind: 'letter' })[0].dmg, Math.round(30 * (1 + bonus)));
    });
  });

  test('Bulk Mail', () => {
    eachRank('bulkmail', (letters, rank) => {
      const battle = fight({ stamps: own(['bulkmail', rank]) });
      const events = playRounds(battle, 3);
      assert.equal(of(events, 'hit', { kind: 'letter' }).length, letters * 3);
    });
  });

  test('Window Envelope', () => {
    const chances = (stamps) => {
      const rng = calmRng();
      firstBeat({ base: { ...PLAIN, crit: 0.05 }, stamps, rng });
      return rng.asked;
    };
    assert.ok(chances(own('papercut')).includes(0), 'letters never crit without it');
    eachRank('window', (bonus, rank) => near(chances(own('papercut', ['window', rank])).at(-2), 0.05 + bonus));
  });

  test('Mail Storm', () => {
    eachRank('mailstorm', (letters, rank) => {
      const events = playRounds(fight({ stamps: own(['mailstorm', rank]) }), 6);
      const rounds = events.reduce((acc, e) => {
        if (e.t === 'round') acc.push(0);
        if (e.kind === 'letter' && e.t === 'hit') acc[acc.length - 1]++;
        return acc;
      }, []);
      assert.deepEqual(rounds, [0, 0, letters, 0, 0, letters]);
    });
  });

  test('Double Knock', () => {
    eachRank('doubleknock', (bonus, rank) => {
      near(statOf('doubleknock', rank, 'combo'), 0.05 + bonus);
      const rng = calmRng();
      firstBeat({ base: BASE, stamps: own(['doubleknock', rank]), rng });
      near(rng.asked.at(-1), 0.05 + bonus);
    });
  });

  test('Rush Hour', () => {
    eachRank('rushhour', (bonus, rank) => {
      const { battle } = firstBeat({ stamps: own(['rushhour', rank]) });
      assert.equal(battle.state.hero.zip, Math.round(25 * (1 + bonus)));
    });
  });

  test('Second Delivery', () => {
    eachRank('seconddelivery', (bonus, rank) => {
      const { events } = firstBeat({ base: { ...PLAIN, combo: 1 }, stamps: own(['seconddelivery', rank]) });
      assert.equal(of(events, 'hit', { kind: 'combo' })[0].dmg, Math.round(60 * (1 + bonus)));
    });
  });

  test('Signature Required', () => {
    eachRank('signature', (bonus, rank) => {
      const { events } = specialBeat({ stamps: own(['signature', rank]) });
      assert.equal(of(events, 'hit', { kind: 'special' })[0].dmg, Math.round(300 * (1 + bonus)));
    });
  });

  test('Same-Day Service', () => {
    eachRank('sameday', (refund, rank) => {
      const { events } = specialBeat({ stamps: own(['sameday', rank]) });
      assert.equal(of(events, 'zip')[0].value, refund);
      assert.equal(of(events, 'hit', { kind: 'combo' }).length, 1);
    });
  });

  test('Sharp Corners', () => {
    eachRank('corners', (bonus, rank) => {
      const rng = calmRng();
      firstBeat({ base: BASE, stamps: own(['corners', rank]), rng });
      near(rng.asked[0], 0.05 + bonus);
    });
  });

  test('Handle Roughly', () => {
    eachRank('roughly', (bonus, rank) => {
      const { events } = firstBeat({ base: { ...PLAIN, crit: 1 }, stamps: own(['roughly', rank]) });
      assert.equal(of(events, 'hit')[0].dmg, Math.round(100 * (1.6 + bonus)));
    });
  });

  test('Glass Envelope', () => {
    eachRank('glass', (bonus, rank) => {
      const { battle, events } = firstBeat({ stamps: own(['glass', rank]) });
      assert.equal(of(events, 'hit')[0].dmg, Math.round(100 * (1 + bonus)));
      assert.equal(battle.state.hero.maxHp, 850);
    });
  });

  test('This Side Up', () => {
    eachRank('thissideup', (bonus, rank) => {
      const battle = fight({ stamps: own(['thissideup', rank], 'papercut') });
      const [first, second] = of(playRounds(battle, 2), 'hit', { kind: 'basic', who: 'hero' });
      assert.equal(first.dmg, Math.round(100 * (1 + bonus) * 1.6));
      assert.ok(first.crit && !second.crit);
      assert.equal(second.dmg, 100);
    });
  });

  test('Shatterproof, Allegedly', () => {
    eachRank('shatter', (share, rank) => {
      const { events } = firstBeat({ base: { ...PLAIN, crit: 1 }, stamps: own(['shatter', rank]) });
      assert.deepEqual(of(events, 'hit').map((e) => e.dmg), [160, Math.round(160 * share)]);
    });
  });

  test('Bubble Wrap', () => {
    eachRank('bubblewrap', (share, rank) => {
      const battle = fight({ stamps: own(['bubblewrap', rank]) });
      battle.next();
      assert.equal(battle.state.hero.shield, Math.round(1000 * share));
    });
  });

  test('Soup Voucher', () => {
    eachRank('soup', (share, rank) => {
      const battle = fight({ stamps: own(['soup', rank]), hp: 500 });
      const events = playRounds(battle, 3);
      assert.deepEqual(of(events, 'heal').map((e) => e.amount), Array(3).fill(Math.round(1000 * share)));
    });
  });

  test('Reinforced Cardboard', () => {
    eachRank('cardboard', ({ def, hp }, rank) => {
      const battle = fight({ stamps: own(['cardboard', rank]), enemies: [dummy({ atk: 100 })] });
      const events = playRounds(battle, 1);
      assert.equal(battle.state.hero.maxHp, Math.round(1000 * (1 + hp)));
      assert.equal(of(events, 'hit', { to: 'hero' })[0].dmg, Math.round(10000 / (100 + def * 3)));
    });
  });

  test('Money-Back Guarantee', () => {
    eachRank('moneyback', (share, rank) => {
      const { events } = firstBeat({ stamps: own(['moneyback', rank], 'papercut'), hp: 500 });
      assert.deepEqual(of(events, 'heal').map((e) => e.amount), [Math.round(100 * share)]);
    });
  });

  test('Full Coverage', () => {
    eachRank('coverage', (share, rank) => {
      const battle = fight({ stamps: own(['coverage', rank]), enemies: [dummy({ atk: 1 })] });
      const events = playRounds(battle, 5);
      assert.deepEqual(of(events, 'shield').map((e) => e.amount), [1000 * share]);
      const hits = of(events, 'hit', { who: 'hero' });
      assert.deepEqual(hits.map((e) => e.dmg), [100, 100, 100, 125, 375]);
    });
  });

  test('Drippy Seal', () => {
    eachRank('drippy', (stacks, rank) => {
      const { battle } = firstBeat({ stamps: own(['drippy', rank]) });
      assert.equal(battle.state.enemies[0].burn, stacks);
      const tick = of(playRounds(battle, 2), 'burnTick')[0];
      assert.equal(tick.dmg, stacks * 9);
      assert.equal(tick.stacks, stacks - 1);
    });
  });

  test('Extra Wick', () => {
    eachRank('wick', (bonus, rank) => {
      const battle = fight({ stamps: own('flammable', ['wick', rank]) });
      assert.equal(of(battle.next(), 'burnTick')[0].dmg, Math.round(3 * 9 * (1 + bonus) * (2 / 3)));
    });
  });

  test('Wax Museum', () => {
    eachRank('museum', (share, rank) => {
      const battle = fight({ stamps: own('drippy', ['museum', rank]), enemies: [dummy({ atk: 100 })] });
      const events = playRounds(battle, 1);
      assert.equal(of(events, 'hit', { to: 'hero' })[0].dmg, Math.round(100 * (1 - share)));
    });
  });

  test('Flammable Contents', () => {
    eachRank('flammable', (stacks, rank) => {
      const battle = fight({ stamps: own(['flammable', rank]), enemies: [dummy({ hp: 90, maxHp: 90 }), dummy(), dummy()] });
      const start = battle.next();
      assert.deepEqual(of(start, 'burn').map((e) => e.stacks), [stacks, stacks, stacks]);
      const events = battle.next();
      assert.equal(of(events, 'death').length, 1);
      assert.deepEqual(battle.state.enemies.slice(1).map((e) => e.burn), [2 * (stacks - 1), 2 * (stacks - 1)]);
    });
  });

  test('Royal Seal', () => {
    eachRank('royalseal', (share, rank) => {
      const battle = fight({ stamps: own('flammable', ['royalseal', rank]), enemies: [dummy(), dummy()] });
      const events = runUntil(battle, (e) => e.t === 'explode');
      battle.state.enemies.forEach((foe) => {
        const [boom] = of(events, 'explode', { to: foe.uid });
        assert.equal(boom.dmg, Math.round(foe.burn * 9 * share));
        assert.ok(foe.burn > 0);
      });
    });
  });

  test('Stage Fright', () => {
    eachRank('stagefright', (share, rank) => {
      const battle = fight({ stamps: own(['stagefright', rank]), hp: 100 });
      assert.equal(of(battle.playDead(), 'heal')[0].amount, Math.round(1000 * (0.04 + share)));
    });
  });

  test('Return to Sender', () => {
    eachRank('returned', (bonus, rank) => {
      const rng = calmRng();
      playRounds(fight({ base: BASE, stamps: own(['returned', rank]), rng }), 1);
      near(rng.asked.at(-1), 0.05 + bonus);
    });
  });

  test('Post-Mortem', () => {
    eachRank('postmortem', (bonus, rank) => {
      const battle = fight({ stamps: own(['postmortem', rank]), enemies: [dummy({ heavyEvery: 1 })] });
      battle.playDead();
      const hits = of(playRounds(battle, 3), 'hit', { who: 'hero' });
      // Fooled in round 1, so round 2 gets the bonus on top of the 50% that fooled enemies take.
      assert.deepEqual(hits.map((e) => e.dmg), [100, Math.round(100 * (1 + bonus) * 1.5), 100]);
    });
  });

  test('Extra Stiff', () => {
    eachRank('extrastiff', ({ more, every }, rank) => {
      const battle = fight({ stamps: own(['extrastiff', rank]) });
      assert.equal(battle.state.hero.charges, 1 + more);
      assert.equal(battle.state.hero.maxCharges, 2 + more);
      battle.playDead();
      const events = runUntil(battle, (e) => e.t === 'charge');
      assert.equal(of(events, 'round').at(-1).n, every);
    });
  });

  test('Certified Deceased, once', () => {
    eachRank('certified', (share, rank) => {
      const setup = { stamps: own(['certified', rank]), enemies: [dummy({ atk: 5000 })] };
      const battle = fight({ ...setup, reviveAvailable: true });
      const events = finish(battle);
      assert.deepEqual(of(events, 'revive'), [{ t: 'revive', who: 'hero', hp: Math.round(1000 * share) }]);
      assert.equal(battle.revived, true);
      assert.equal(battle.state.result, 'lose');

      const used = fight({ ...setup, reviveAvailable: false });
      assert.equal(of(finish(used), 'revive').length, 0);
      assert.equal(used.revived, false);
    });
  });
});

describe('set bonuses', () => {
  it('counts distinct stamps', () => {
    assert.equal(familyCounts(own(['papercut', 3], 'tailwind', 'wick')).airmail, 2);
    assert.deepEqual(Object.keys(FAMILIES), Object.keys(familyCounts([])));
  });

  it('gives the plain stat bonuses', () => {
    const stats = (...ids) => computeHeroStats({ stamps: own(...ids) });
    near(stats('rushhour', 'signature').combo, 0.2);
    near(stats('thissideup', 'roughly').crit, 0.15);
    near(stats('thissideup', 'roughly', 'shatter', 'corners').critDmg, 1.6 + 0.5 + 0.5);
    assert.equal(stats('soup', 'moneyback').maxHp, 127);
    near(stats('papercut', 'tailwind', 'window', 'bulkmail').letterDmg, 0.3 + 0.5);
  });

  it('Air Mail 2 tosses one more letter per attack', () => {
    const battle = fight({ stamps: own('tailwind', 'window') });
    battle.next();
    assert.equal(of(battle.next(), 'hit', { kind: 'letter' }).length, 1);
  });

  it('Express 4 starts with 50 zip', () => {
    assert.equal(fight({ stamps: own('rushhour', 'signature', 'doubleknock') }).state.hero.zip, 0);
    assert.equal(fight({ stamps: own('rushhour', 'signature', 'doubleknock', 'seconddelivery') }).state.hero.zip, 50);
  });

  it('Insured 4 cuts damage taken by 8%', () => {
    const battle = fight({ stamps: own('soup', 'moneyback', 'bubblewrap', 'coverage'), enemies: [dummy({ atk: 100 })] });
    assert.equal(of(playRounds(battle, 1), 'hit', { to: 'hero' })[0].dmg, 92);
  });

  it('Hot Wax 2 adds burn, Hot Wax 4 ticks twice for one stack', () => {
    const two = fight({ stamps: own('wick', 'museum') });
    two.next();
    two.next();
    assert.equal(two.state.enemies[0].burn, 1);

    const four = fight({ stamps: own('drippy', 'museum', 'royalseal', 'flammable') });
    const ticks = of(four.next(), 'burnTick');
    assert.deepEqual(ticks.map((e) => [e.dmg, e.stacks]), [[18, 2], [18, 1]]);
  });

  it('Dead Letter 2 adds a charge, Dead Letter 4 makes fooled enemies skip a turn', () => {
    assert.equal(fight({ stamps: own('stagefright', 'returned') }).state.hero.charges, 2);
    const battle = fight({ stamps: own('stagefright', 'returned', 'postmortem', 'certified'), enemies: [dummy({ heavyEvery: 2 })] });
    runUntil(battle, (e) => e.t === 'telegraph');
    battle.playDead();
    const events = playRounds(battle, 4);
    assert.equal(of(events, 'fooled').length, 1);
    assert.deepEqual(of(events, 'skip'), [{ t: 'skip', who: 'e0', reason: 'fooled' }]);
    assert.equal(of(events, 'round').find((e) => e.n === 3).intents.e0, 'normal');
  });
});

describe('Play Dead', () => {
  const heavyFoe = (extra) => dummy({ atk: 100, heavyEvery: 2, heavyName: 'Test', ...extra });

  it('makes heavies miss and fools the attacker until the end of the next round', () => {
    const battle = fight({ enemies: [heavyFoe({ heavyEvery: 3 })] });
    runUntil(battle, (e) => e.t === 'telegraph');
    assert.equal(battle.state.enemies[0].intent, 'heavy');
    const start = battle.playDead();
    assert.deepEqual(of(start, 'playdead'), [{ t: 'playdead', on: true }]);
    assert.deepEqual(of(start, 'charge'), [{ t: 'charge', value: 0, max: 2 }]);

    assert.equal(of(battle.next(), 'hit', { who: 'hero' })[0].dmg, 100, 'the hero still attacks');
    const enemy = battle.next();
    assert.deepEqual(of(enemy, 'miss'), [{ t: 'miss', who: 'e0', to: 'hero', reason: 'playdead' }]);
    assert.equal(of(enemy, 'hit').length, 0);
    assert.equal(of(enemy, 'fooled').length, 1);
    assert.deepEqual(enemy.at(-1), { t: 'playdead', on: false });
    assert.equal(battle.state.enemies[0].intent, 'normal', 'the warning is over');

    const later = playRounds(battle, 5);
    assert.ok(later.findIndex((e) => e.t === 'unfooled') < later.findIndex((e) => e.t === 'round' && e.n === 5));
    // Round 4 is a basic attack on a fooled enemy, round 5 a Special Delivery on one that is not.
    assert.deepEqual(of(later, 'hit', { who: 'hero' }).map((e) => e.dmg), [150, 300]);
    assert.equal(battle.state.stats.fooledCount, 1);
  });

  it('halves normal attacks and heals 4%', () => {
    const battle = fight({ enemies: [dummy({ atk: 100 })], hp: 500 });
    battle.next();
    assert.equal(of(battle.playDead(), 'heal')[0].amount, 40);
    assert.equal(battle.canPlayDead(), false);
    assert.deepEqual(battle.playDead(), []);
    const events = playRounds(battle, 2);
    assert.deepEqual(of(events, 'hit', { to: 'hero' }).map((e) => e.dmg), [50, 100]);
  });

  it('used after the enemy phase, lasts until the end of the next one', () => {
    const battle = fight({ enemies: [heavyFoe()] });
    playRounds(battle, 1);
    battle.playDead();
    const events = playRounds(battle, 2);
    assert.equal(of(events, 'fooled').length, 1);
    assert.equal(of(events, 'playdead', { on: false }).length, 1);
    assert.equal(battle.state.hero.playingDead, false);
  });

  it('used between two enemies, only covers those still to act', () => {
    const battle = fight({ enemies: [heavyFoe(), heavyFoe()] });
    runUntil(battle, (e) => e.kind === 'heavy' && e.who === 'e0');
    battle.playDead();
    assert.deepEqual(of(battle.next(), 'fooled'), [{ t: 'fooled', who: 'e1' }]);
    assert.deepEqual(battle.state.enemies.map((e) => e.fooled), [false, true]);
  });

  it('gets a charge back every 4 rounds, up to 2', () => {
    const battle = fight();
    const charges = of(playRounds(battle, 13), 'charge');
    assert.deepEqual(charges, [{ t: 'charge', value: 2, max: 2 }]);
    assert.equal(fight({ bonusCharges: 1 }).state.hero.charges, 2);
    const packed = fight({ bonusCharges: 1, stamps: own('stagefright', 'returned') }).state.hero;
    assert.deepEqual([packed.charges, packed.maxCharges], [3, 3], 'a nap always gives something');
    battle.playDead();
    assert.equal(of(playRounds(battle, 16), 'charge').at(-1).value, 2);
  });

  it('auto mode uses it on about 65% of heavies, and never on normal rounds', () => {
    let fooled = 0;
    const fights = 800;
    for (let seed = 0; seed < fights; seed++) {
      const battle = fight({ enemies: [heavyFoe({ heavyEvery: 3 })], rng: createRng(seed), autoPlayDead: true });
      while (battle.state.round < 3) {
        assert.equal(of(battle.next(), 'playdead').length, 0);
      }
      battle.next();
      fooled += of(battle.next(), 'fooled').length;
    }
    assert.ok(Math.abs(fooled / fights - 0.65) < 0.05, `fooled ${fooled} of ${fights}`);

    const off = fight({ enemies: [heavyFoe()], rng: createRng(1), autoPlayDead: true });
    off.setAutoPlayDead(false);
    assert.equal(of(playRounds(off, 9), 'playdead').length, 0);
  });
});

describe('enemy traits', () => {
  const real = (id, setup = {}) => {
    const spec = { ...makeEnemy(id, 1, 1), hp: 1e5, maxHp: 1e5, atk: 10, def: 0, ...setup.spec };
    return fight({ isBoss: spec.role === 'boss', ...setup, enemies: [spec] });
  };
  const roundsWith = (events, fits) => {
    let n = 0;
    const rounds = new Set();
    for (const e of events) {
      if (e.t === 'round') n = e.n;
      if (fits(e)) rounds.add(n);
    }
    return [...rounds];
  };

  it('heavies come on schedule, are telegraphed and hit for the right multiple', () => {
    const schedule = {
      chompbox: 3, hedgefund: 4, doghouse: 3, binsworth: 3, puddle: 4,
      luggage: 3, bathilda: 4, sledgoat: 4, yak: 2, undeliverable: 3,
      gnome: 4, bin: 4, mower: 3, tibbs: 3, clam: 3, heron: 3, inkwell: 3, coldcase: 4, caroler: 4, walrus: 3, glacier: 2,
    };
    for (const id of Object.keys(ENEMIES)) {
      const battle = real(id);
      const events = playRounds(battle, 12);
      const every = schedule[id];
      const expected = every ? [1, 2, 3, 4, 5, 6].map((n) => n * every).filter((n) => n <= 12) : [];
      assert.deepEqual(roundsWith(events, (e) => e.t === 'act' && e.kind === 'heavy'), expected, id);
      assert.deepEqual(roundsWith(events, (e) => e.t === 'telegraph'), expected, id);
      for (const hit of of(events, 'hit', { kind: 'heavy' })) {
        const usual = { boss: 28, elite: 24, common: 24 }[ENEMIES[id].role];
        if (id !== 'gnome') assert.equal(hit.dmg, { bathilda: 34, glacier: 25 }[id] ?? usual, id);
      }
    }
  });

  it('Hedge Fund heals 6% on its turns', () => {
    const events = playRounds(real('hedgefund', { spec: { hp: 5000, maxHp: 10000 } }), 2);
    assert.deepEqual(of(events, 'heal', { to: 'e0' }).map((e) => e.amount), [600, 600]);
  });

  it('Lawn Sprinkler hits three times', () => {
    const events = playRounds(real('sprinkler'), 1);
    assert.deepEqual(of(events, 'act', { who: 'e0' })[0], { t: 'act', who: 'e0', kind: 'multi', to: 'hero', count: 3 });
    assert.equal(of(events, 'hit', { to: 'hero' }).length, 3);
  });

  it('Doghouse Doug starts in a 30% shell', () => {
    assert.equal(real('doghouse').state.enemies[0].shield, 30000);
  });

  it('Inspector Binsworth confiscates a stamp for two rounds, every four rounds', () => {
    const stamps = own(['papercut', 2]);
    const battle = real('binsworth', { stamps });
    const events = playRounds(battle, 10);
    assert.deepEqual(roundsWith(events, (e) => e.t === 'confiscate'), [2, 6, 10]);
    assert.deepEqual(roundsWith(events, (e) => e.t === 'restore'), [4, 8]);
    assert.deepEqual(roundsWith(events, (e) => e.kind === 'letter'), [1, 2, 5, 6, 9, 10]);
    assert.deepEqual(of(events, 'confiscate')[0], { t: 'confiscate', who: 'e0', stampId: 'papercut', rounds: 2 });
  });

  it('takes a confiscated stamp out of the stats and its set, and puts it back', () => {
    const stamps = own('glass', 'corners');
    const rng = calmRng();
    const battle = real('binsworth', { base: { ...PLAIN, crit: 0.05 }, stamps, rng });
    const events = playRounds(battle, 5);
    const hits = of(events, 'hit', { who: 'hero' }).map((e) => e.dmg);
    // Taken in round 2, missing in rounds 3 and 4, back for the Special Delivery in round 5.
    assert.deepEqual(hits, [130, 130, 100, 100, 390]);
    assert.ok(battle.state.hero.maxHp === 850, 'max HP never jumps mid-fight');
    // Crit chance: 5% + 12% stamp + 10% set, then 5% + 12% while the set is broken.
    assert.ok(rng.asked.includes(0.27) && rng.asked.includes(0.17));
  });

  it('Inspector Binsworth just attacks if there is nothing to confiscate', () => {
    const events = playRounds(real('binsworth'), 2);
    assert.equal(of(events, 'hit', { to: 'hero' }).length, 2);
  });

  it('Brolly Bat blocks the first hit each round', () => {
    const events = playRounds(real('brollybat', { stamps: own(['papercut', 2]) }), 3);
    assert.equal(of(events, 'miss', { reason: 'block' }).length, 3);
    assert.equal(of(events, 'hit', { who: 'hero' }).length, 6);
  });

  it('Newtspaper lowers hero ATK by 4% per hit, five times at most', () => {
    const events = playRounds(real('newtspaper', { base: { ...PLAIN, maxHp: 1e5 } }), 8);
    assert.deepEqual(of(events, 'debuff').map((e) => e.stacks), [1, 2, 3, 4, 5]);
    assert.deepEqual(of(events, 'hit', { who: 'hero', kind: 'basic' }).map((e) => e.dmg).slice(0, 3), [100, 96, 92]);
    assert.equal(of(events, 'hit', { who: 'hero', kind: 'basic' }).at(-1).dmg, 80);
  });

  it('Puddle Fiend dodges about 20% of hits', () => {
    const battle = real('puddle', { base: { ...PLAIN, maxHp: 1e9 }, stamps: own(['bulkmail', 3]), rng: createRng(5) });
    const events = playRounds(battle, 140);
    const dodged = of(events, 'miss', { reason: 'dodge' }).length;
    const share = dodged / (dodged + of(events, 'hit', { to: 'e0' }).length);
    assert.ok(Math.abs(share - 0.2) < 0.05, `dodged ${share}`);
  });

  it('Lost Luggage heals for 35% of the damage it deals', () => {
    const events = playRounds(real('luggage', { spec: { hp: 5e4, atk: 100 } }), 1);
    assert.equal(of(events, 'heal', { to: 'e0' })[0].amount, 35);
  });

  it('Duchess Bathilda takes a bath every 3 rounds', () => {
    const events = playRounds(real('bathilda'), 12);
    assert.deepEqual(roundsWith(events, (e) => e.t === 'shield'), [3, 6, 9, 12]);
    assert.equal(of(events, 'shield')[0].amount, 12000);
  });

  it('Snow Grump chills a companion every other turn', () => {
    const events = playRounds(real('snowgrump', { party: ['snail'] }), 6);
    assert.deepEqual(roundsWith(events, (e) => e.t === 'stun' && e.who === 'c0'), [2, 4, 6]);
    assert.deepEqual(roundsWith(events, (e) => e.t === 'skip' && e.who === 'c0'), [3, 5]);
    assert.equal(of(events, 'skip')[0].reason, 'chill');
    assert.equal(of(playRounds(real('snowgrump'), 4), 'hit', { to: 'hero' }).length, 4, 'attacks if there is no companion');
  });

  it('Prickicle reflects 12% of basic and combo damage, nothing else', () => {
    const events = playRounds(real('prickicle', { base: { ...PLAIN, combo: 1 }, stamps: own('papercut') }), 1);
    const reflected = of(events, 'reflect').map((e) => e.dmg);
    const hits = of(events, 'hit', { who: 'hero' });
    assert.ok(hits.some((e) => e.kind === 'letter'));
    assert.deepEqual(reflected, hits.filter((e) => e.kind !== 'letter').map((e) => Math.round(e.dmg * 0.12)));
  });

  it('Sled Goat attacks twice below half health', () => {
    assert.equal(of(playRounds(real('sledgoat'), 1), 'hit', { to: 'hero' }).length, 1);
    assert.equal(of(playRounds(real('sledgoat', { spec: { hp: 4e4 } }), 1), 'hit', { to: 'hero' }).length, 2);
  });

  it('The Undeliverable returns once, stronger, and curses healing', () => {
    const battle = real('undeliverable', { stamps: own('soup'), hp: 500, spec: { hp: 50, maxHp: 1000, atk: 100 } });
    const events = [battle.next(), battle.next(), battle.next()].flat();
    assert.equal(of(events, 'heal', { to: 'hero' })[0].amount, 5, '0.8% of 1000, less 40%');
    assert.deepEqual(of(events, 'revive'), [{ t: 'revive', who: 'e0', hp: 400 }]);
    assert.equal(of(events, 'death').length, 0);
    assert.equal(of(events, 'hit', { to: 'hero' })[0].dmg, 125);
    const rest = finish(battle);
    assert.equal(of(rest, 'revive').length, 0);
  });
});

describe('companions', () => {
  const withCompanion = (id, extra) => fight({ party: [id], ...extra });

  it('snail hits and shields every 3rd round', () => {
    const events = playRounds(withCompanion('snail'), 6);
    assert.ok(of(events, 'hit', { who: 'c0' }).every((e) => e.dmg === 25));
    assert.deepEqual(of(events, 'shield').map((e) => e.amount), [100, 100]);
  });

  it('hedgehog throws three pins', () => {
    const events = playRounds(withCompanion('hedgehog'), 1);
    assert.deepEqual(of(events, 'hit', { kind: 'pin' }).map((e) => e.dmg), [16, 16, 16]);
  });

  it('moth adds one burn', () => {
    const battle = withCompanion('moth');
    const events = playRounds(battle, 1);
    assert.equal(of(events, 'hit', { who: 'c0' })[0].dmg, 20);
    assert.equal(battle.state.enemies[0].burn, 1);
  });

  it('mole stuns every 5th round, bosses every 7th and never on a heavy turn', () => {
    const stunsIn = (setup) => {
      const rounds = [];
      const battle = withCompanion('mole', setup);
      while (battle.state.round <= 15) if (of(battle.next(), 'stun').length) rounds.push(battle.state.round);
      return rounds;
    };
    const base = { ...PLAIN, maxHp: 1e6 };
    assert.deepEqual(stunsIn({ base }), [5, 10, 15]);
    assert.deepEqual(stunsIn({ base, isBoss: true, enemies: [dummy({ role: 'boss', heavyEvery: 4 })] }), [7, 14]);
    assert.equal(COMPANIONS.mole.coinPct, 0.15);
  });

  it('a stunned enemy loses its turn', () => {
    const battle = withCompanion('mole');
    const events = playRounds(battle, 5);
    assert.equal(of(events, 'hit', { to: 'hero' }).length, 4);
  });
});

describe('the newer companions', () => {
  const roundsOf = (events, fits) => {
    let n = 0;
    return [...new Set(events.flatMap((e) => { if (e.t === 'round') n = e.n; return fits(e) ? [n] : []; }))];
  };

  it('two of them act in order, each on its own beat', () => {
    const battle = fight({ party: ['hedgehog', 'snail'] });
    const actors = [];
    for (let i = 0; i < 5; i++) actors.push(battle.next().find((e) => e.t === 'act' || e.t === 'round').who ?? 'round');
    assert.deepEqual(actors, ['round', 'hero', 'c0', 'c1', 'e0']);
  });

  it('Snow Grump chills only one of two', () => {
    const spec = { ...makeEnemy('snowgrump', 1, 1), hp: 1e5, maxHp: 1e5 };
    const events = playRounds(fight({ party: ['snail', 'moth'], enemies: [spec] }), 3);
    assert.equal(of(events, 'stun').length, 1);
    assert.equal(of(events, 'skip', { reason: 'chill' }).length, 1);
  });

  it('Poppy heals every 4th round', () => {
    const events = playRounds(fight({ party: ['frog'], hp: 100, enemies: [dummy({ atk: 1 })] }), 4);
    assert.deepEqual(of(events, 'heal', { source: 'companion' }).map((e) => e.amount), [50]);
  });

  it('Dot fills the zip', () => {
    const alone = playRounds(fight(), 1);
    const events = playRounds(fight({ party: ['ladybird'] }), 1);
    assert.equal(of(events, 'zip').at(-1).value - of(alone, 'zip').at(-1).value, 12);
  });

  it('Clawdia slams the healthiest enemy every 2nd round', () => {
    const events = playRounds(fight({ party: ['crab'], enemies: [dummy({ hp: 5e5 }), dummy()] }), 4);
    assert.deepEqual(roundsOf(events, (e) => e.t === 'hit' && e.who === 'c0'), [2, 4]);
    assert.ok(of(events, 'hit', { who: 'c0' }).every((e) => e.to === 'e1' && e.dmg === 95));
  });

  it('Sid lowers every enemy attack step by step, up to 15%', () => {
    const events = playRounds(fight({ party: ['skunk'], enemies: [dummy({ atk: 100 })] }), 8);
    assert.deepEqual(of(events, 'hit', { to: 'hero' }).map((e) => e.dmg), [97, 94, 91, 88, 85, 85, 85, 85]);
    assert.equal(of(events, 'debuff', { to: 'foes' }).length, 5);
  });
});

describe('the newer enemies', () => {
  const real = (id, setup = {}) => {
    const spec = { ...makeEnemy(id, 1, 1), hp: 1e5, maxHp: 1e5, atk: 100, def: 0, ...setup.spec };
    return fight({ base: { ...PLAIN, maxHp: 1e5 }, isBoss: spec.role === 'boss', ...setup, enemies: [spec, ...(setup.others ?? [])] });
  };
  const taken = (events) => of(events, 'hit', { to: 'hero' }).map((e) => e.dmg);

  it('Gnome Owner hits 10% harder after each turn', () => {
    assert.deepEqual(taken(playRounds(real('gnome'), 3)), [100, 110, 120]);
  });

  it('Wheelie Ben bursts once when he falls, and never kills', () => {
    const events = finish(real('bin', { spec: { hp: 50 } }));
    assert.deepEqual(events.map((e) => e.t).filter((t) => ['death', 'blast', 'end'].includes(t)), ['death', 'blast', 'end']);
    assert.equal(of(events, 'blast')[0].dmg, 100);
    const weak = finish(real('bin', { hp: 5, spec: { hp: 50 } }));
    assert.equal(of(weak, 'blast')[0].hp, 1);
    assert.equal(weak.at(-1).result, 'win');
  });

  it('Morris cuts through shields, others do not', () => {
    const [round] = [playRounds(real('mower', { stamps: own('bubblewrap') }), 1)];
    const hit = of(round, 'hit', { to: 'hero' })[0];
    assert.equal(hit.blocked, 0);
    assert.ok(hit.shield > 0);
    assert.ok(of(playRounds(real('gnome', { stamps: own('bubblewrap') }), 1), 'hit', { to: 'hero' })[0].blocked > 0);
  });

  it('Chairwoman Tibbs empties the zip, Postmistress Inkwell takes a use', () => {
    const battle = real('tibbs');
    playRounds(battle, 2);
    assert.equal(battle.state.hero.zip, 0);
    const ink = real('inkwell');
    const events = playRounds(ink, 2);
    assert.equal(of(events, 'trait')[0].text, 'Inked');
    assert.equal(ink.state.hero.charges, 0);
    assert.equal(of(playRounds(ink, 3), 'hit', { kind: 'multi' }).length, 0, 'round 3 is a heavy');
  });

  it('Aunt Nettle leaves stings that hurt and fade', () => {
    const events = playRounds(real('nettle'), 4);
    assert.deepEqual(of(events, 'sting').map((e) => e.stacks), [2, 3, 4, 5]);
    assert.deepEqual(of(events, 'stingTick').map((e) => [e.dmg, e.stacks]), [[18, 1], [27, 2], [36, 3]]);
  });

  it('stings can finish you, and then nothing else happens', () => {
    const battle = real('nettle', { hp: 105, stamps: own('flammable'), spec: { hp: 130 } });
    const events = finish(battle);
    assert.deepEqual(events.slice(-3).map((e) => e.t), ['stingTick', 'death', 'end']);
    assert.equal(events.at(-1).result, 'lose');
    assert.ok(battle.state.enemies[0].alive);
  });

  it('Registered Clam takes 60% less damage every 2nd round', () => {
    const events = playRounds(real('clam'), 4);
    assert.deepEqual(of(events, 'hit', { who: 'hero' }).map((e) => e.dmg), [100, 40, 100, 40]);
  });

  it('Heron, Esquire ignores crits', () => {
    const events = playRounds(real('heron', { base: { ...PLAIN, crit: 1, maxHp: 1e5 } }), 1);
    assert.deepEqual(of(events, 'hit', { who: 'hero' }).map((e) => [e.dmg, e.crit]), [[100, false]]);
    assert.equal(of(events, 'trait')[0].text, 'Objection');
  });

  it('Cold Case halves the first four hits', () => {
    const events = playRounds(real('coldcase', { stamps: own('papercut') }), 3);
    assert.deepEqual(of(events, 'hit', { who: 'hero' }).map((e) => e.dmg), [50, 15, 50, 15, 100, 30]);
    assert.deepEqual(of(events, 'crack').map((e) => e.left), [3, 2, 1, 0]);
  });

  it('Carol makes the others hit harder while she stands', () => {
    const events = playRounds(real('caroler', { others: [dummy({ atk: 100 })] }), 1);
    assert.deepEqual(taken(events), [100, 125]);
    assert.equal(of(events, 'trait').length, 1);
    assert.equal(of(playRounds(real('caroler'), 1), 'trait').length, 0, 'nobody to sing for');
    const alone = real('caroler', { spec: { hp: 50 }, others: [dummy({ atk: 100 })] });
    assert.deepEqual(taken(playRounds(alone, 1)), [100]);
  });

  it('Major Tusk misses but is never fooled', () => {
    const battle = real('walrus', { autoPlayDead: true, rng: calmRng((p) => p >= 0.65) });
    const events = playRounds(battle, 3);
    assert.equal(of(events, 'miss', { reason: 'playdead' }).length, 1);
    assert.equal(of(events, 'fooled').length, 0);
    assert.equal(battle.state.stats.fooledCount, 0);
  });

  it('Grandfather Glacier moves every 2nd round, always heavily', () => {
    const events = playRounds(real('glacier'), 4);
    assert.deepEqual(of(events, 'hit', { to: 'hero' }).map((e) => e.kind), ['heavy', 'heavy']);
    assert.equal(of(events, 'skip', { reason: 'slow' }).length, 2);
  });
});

describe('carriers', () => {
  const heavy = dummy({ atk: 100, heavyEvery: 1 });
  const play = (carrier, setup = {}) => {
    const battle = fight({ carrier, enemies: [heavy], ...setup });
    battle.next();
    const events = battle.playDead();
    return { battle, events: [...events, ...playRounds(battle, 1)] };
  };

  it('every trick makes a heavy hit miss and fools the enemy', () => {
    for (const id of Object.keys(CARRIERS)) {
      const { events } = play(id);
      assert.equal(of(events, 'fooled').length, 1, id);
      assert.equal(of(events, 'hit', { to: 'hero' }).length, 0, id);
    }
  });

  it('the possum heals, Roland gets a shield and hits back, Coolidge fills the zip', () => {
    assert.equal(of(play('possum', { hp: 500 }).events, 'heal')[0].amount, 40);
    const curled = play('armadillo').events;
    assert.equal(of(curled, 'shield')[0].amount, 60);
    assert.equal(of(curled, 'hit', { kind: 'bounce' })[0].dmg, 150, 'your attack, on a fooled enemy');
    assert.equal(of(play('pigeon').events, 'zip')[0].value, 35);
  });

  it('normal hits do half, or miss Coolidge completely', () => {
    const enemies = [dummy({ atk: 100 })];
    assert.deepEqual(of(play('possum', { enemies }).events, 'hit', { to: 'hero' }).map((e) => e.dmg), [50]);
    const { events } = play('pigeon', { enemies });
    assert.equal(of(events, 'hit', { to: 'hero' }).length, 0);
    assert.equal(of(events, 'fooled').length, 0, 'only heavy hits fool');
  });

  it('Coolidge tosses a letter with every attack', () => {
    const events = playRounds(fight({ carrier: 'pigeon', extras: battleExtras({ carrier: 'pigeon' }) }), 1);
    assert.equal(of(events, 'hit', { kind: 'letter' }).length, 1);
  });

  it('has a full set of poses, and texts with the right name for the button', () => {
    assert.equal(CARRIER_POSES.length, 5);
    assert.equal(forCarrier('Press Play Dead.', 'pigeon'), 'Press Fly Up.');
    assert.equal(forCarrier('Press Play Dead.'), 'Press Play Dead.');
  });
});

describe('the newer stamps and gear', () => {
  it('Chain Letter brings more letters, three times as many at most', () => {
    const count = (rng) => of(playRounds(fight({ stamps: own('bulkmail', 'chainletter'), rng }), 1), 'act', { kind: 'letter' })
      .map((e) => e.count);
    assert.deepEqual(count(calmRng()), [2, 1]); // and one from owning two of the family
    assert.deepEqual(count(calmRng((p) => p > 0)), [6, 3]);
  });

  it('Tracked Parcel fills the zip on combos', () => {
    const base = { ...PLAIN, combo: 1 };
    const zip = (stamps) => of(playRounds(fight({ base, stamps }), 1), 'zip').map((e) => e.value);
    assert.equal(zip(own('tracked'))[1] - zip([])[1], 15);
  });

  it('Mind Your Fingers works below 35% health', () => {
    eachRank('fingers', (value, rank) => {
      const hit = (hp) => of(playRounds(fight({ stamps: own(['fingers', rank]), enemies: [dummy({ hp })] }), 1), 'hit', { who: 'hero' })[0].dmg;
      assert.equal(hit(3.4e5), Math.round(100 * (1 + value)));
      assert.equal(hit(3.6e5), 100);
    });
  });

  it('Postage Due returns damage and can win the fight', () => {
    const events = playRounds(fight({ stamps: own('postagedue'), enemies: [dummy({ atk: 100 })] }), 1);
    assert.deepEqual(of(events, 'reflect').map((e) => [e.to, e.dmg]), [['e0', 25]]);
    const last = finish(fight({ stamps: own('postagedue'), enemies: [dummy({ atk: 100, hp: 110 })] }));
    assert.equal(last.at(-1).result, 'win');
  });

  it('Warm Hands heals per burning enemy', () => {
    const events = playRounds(fight({ stamps: own('warmhands', 'flammable'), hp: 500, enemies: [dummy(), dummy(), dummy()] }), 1);
    assert.equal(of(events, 'heal', { source: 'warmhands' })[0].amount, 30);
  });

  it('Ghost Writer tosses letters when you play dead, which can end the fight', () => {
    const battle = fight({ stamps: own('ghostwriter') });
    battle.next();
    assert.equal(of(battle.playDead(), 'hit', { kind: 'letter' }).length, 6);
    const won = fight({ stamps: own('ghostwriter'), enemies: [dummy({ hp: 60 })] });
    won.next();
    assert.equal(won.playDead().at(-1).t, 'end');
    assert.deepEqual(won.next(), []);
  });

  it('gear effects outside the stats reach the fight', () => {
    const extras = (id, stars = 5) => battleExtras({ gear: [{ id, stars }] });
    const run = (id, setup = {}) => playRounds(fight({ extras: extras(id), enemies: [dummy({ atk: 100 })], ...setup }), 1);
    assert.equal(of(run('helmet'), 'hit', { to: 'hero' })[0].dmg, 90);
    assert.equal(of(run('partyhat', { party: ['snail'] }), 'hit', { who: 'c0' })[0].dmg, 40);
    assert.equal(of(run('nightcap'), 'shield')[0].amount, 150);
    assert.equal(of(run('thermos', { hp: 500 }), 'heal')[0].amount, 25);
    assert.equal(of(run('stopwatch'), 'zip')[0].value, 65);
    assert.deepEqual(extras('cone'), {}, 'plain stats are not counted twice');
    assert.deepEqual(extras('strongbox'), {});
  });
});

describe('any battle', () => {
  it('can be rebuilt exactly from its events, stays sane and ends', () => {
    const seen = new Set();
    for (let seed = 0; seed < 600; seed++) {
      const setup = randomSetup(seed);
      const presses = createRng(seed + 1);
      const battle = createBattle(setup);
      const copy = structuredClone(battle.state);
      let beats = 0;
      while (!battle.state.over) {
        const events = [...(presses.chance(0.06) ? battle.playDead() : []), ...battle.next()];
        assert.ok(events.length > 0);
        for (const e of events) {
          seen.add(e.t);
          applyEvent(copy, e);
        }
        assert.deepStrictEqual(copy, battle.state, `seed ${seed}, round ${battle.state.round}`);
        assertSane(battle.state);
        assert.ok(++beats < 1000, `seed ${seed} does not end`);
      }
      assert.deepEqual(battle.next(), []);
      assert.deepEqual(battle.playDead(), []);
      assert.equal(battle.state.result === 'win', battle.state.enemies.every((e) => !e.alive));
      assert.equal(battle.state.result === 'lose', battle.state.hero.hp === 0);
    }
    const everyEvent = [
      'round', 'telegraph', 'act', 'hit', 'miss', 'burn', 'burnTick', 'explode', 'heal', 'shield', 'zip', 'charge',
      'trait', 'blast', 'sting', 'stingTick', 'guard', 'crack', 'playdead', 'fooled', 'unfooled', 'stun', 'skip', 'confiscate', 'restore', 'debuff', 'reflect', 'revive', 'death', 'end',
    ];
    assert.deepEqual([...seen].toSorted(), everyEvent.toSorted());
  });

  it('is the same every time for the same seed', () => {
    for (let seed = 0; seed < 60; seed++) {
      assert.deepEqual(finish(createBattle(randomSetup(seed))), finish(createBattle(randomSetup(seed))));
    }
    assert.notDeepEqual(finish(createBattle(randomSetup(1))), finish(createBattle(randomSetup(2))));
  });

  it('reports deaths before the end, and nothing after it', () => {
    for (let seed = 0; seed < 100; seed++) {
      const events = finish(createBattle(randomSetup(seed)));
      assert.equal(events.at(-1).t, 'end');
      assert.equal(of(events, 'end').length, 1);
      assert.ok(of(events, 'death').length > 0);
    }
  });

  it('ends even when neither side can win', () => {
    const battle = fight({
      base: { ...PLAIN, maxHp: 1e12, atk: 1 },
      enemies: [dummy({ hp: 1e12, maxHp: 1e12, atk: 1 })],
    });
    finish(battle);
    assert.ok(battle.state.round <= 150);
    assert.ok(['win', 'lose'].includes(battle.state.result));
  });

  it('does not change the stamps or stats it was given', () => {
    const setup = randomSetup(3);
    const before = structuredClone({ hero: setup.hero, stamps: setup.stamps, enemies: setup.enemies });
    finish(createBattle(setup));
    assert.deepEqual({ hero: setup.hero, stamps: setup.stamps, enemies: setup.enemies }, before);
  });
});
