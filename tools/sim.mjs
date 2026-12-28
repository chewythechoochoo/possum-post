// Balance simulator: bots walk complete routes without a screen.
//
//   node tools/sim.mjs                              the clear rates in docs/DESIGN.md section 3, next to their targets
//   node tools/sim.mjs --chapter 2 --upgrades half  one setup in detail
//   node tools/sim.mjs --families                   how strong each stamp family is
//   node tools/sim.mjs --enemies                    how much each enemy hurts, next to the others of its kind
//   node tools/sim.mjs --cast --chapter 2           clear rates per carrier and per companion
//
// Options (defaults in brackets):
//   --chapter 1..4 [1]           --upgrades none|half|full [none]     --accuracy 0..1 [0.75]  share of heavies answered
//   --policy family|careful|random|<family id> [family]              --runs N [500]          --seed text [sim]
//   --party id,id|none [by upgrade level]    --carrier possum|armadillo|pigeon [possum]

import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createRng, hashSeed } from '../src/core/rng.js';
import { computeHeroStats, createBattle } from '../src/core/battle.js';
import {
  newRun, travel, chooseEvent, chooseFork, startBattle, finishBattle, pickStamp, rerollDraft, heroStats, abandonRun,
} from '../src/core/run.js';
import { defaultMeta, applyRunResult } from '../src/core/meta.js';
import { UPGRADES } from '../src/data/upgrades.js';
import { STAMPS, STAMP_BY_ID, FAMILIES, familyCounts } from '../src/data/stamps.js';
import { CHAPTER_BY_ID } from '../src/data/chapters.js';
import { CARRIERS } from '../src/data/carriers.js';
import { COMPANIONS } from '../src/data/companions.js';
import { ENEMIES, makeEnemy } from '../src/data/enemies.js';

const ENDLESS_DAY_LIMIT = 200;
const THREADS = Math.min(8, availableParallelism());

// ---------------------------------------------------------------- the player between routes

const LOADOUTS = {
  none: { share: 0, stars: 1, equipped: { hat: 'cap', bag: 'satchel', charm: null }, party: ['snail', 'hedgehog'] },
  half: { share: 0.5, stars: 2, equipped: { hat: 'cap', bag: 'satchel', charm: 'bell' }, party: ['snail', 'hedgehog'] },
  full: { share: 1, stars: 5, equipped: { hat: 'cone', bag: 'satchel', charm: 'bell' }, party: ['snail', 'mole'] },
};

// `chapter` decides who can be there: the second place in the party opens after Sunny Lane.
export function makeMeta({ upgrades = 'none', party, carrier = 'possum', chapter = 1 } = {}) {
  const loadout = LOADOUTS[upgrades];
  const meta = defaultMeta();
  meta.stats.elites = loadout.share > 0 ? 1 : 0;
  // Half levels alternate between rounding up and down, so "half" really costs about half.
  UPGRADES.forEach(({ id, costs }, i) => {
    const level = costs.length * loadout.share;
    meta.upgrades[id] = i % 2 ? Math.floor(level) : Math.ceil(level);
  });
  meta.gear.equipped = { ...loadout.equipped };
  for (const id of Object.values(loadout.equipped)) if (id) meta.gear.owned[id] = loadout.stars;
  const friends = party ?? (chapter === 1 && upgrades !== 'full' ? ['snail'] : loadout.party);
  meta.party = [friends[0] ?? null, friends[1] ?? null];
  meta.carrier = carrier;
  meta.unlocked = {
    places: 2, companions: Object.keys(COMPANIONS), carriers: Object.keys(CARRIERS),
    stamps: loadout.share > 0 ? STAMPS.filter((s) => s.unlock).map((s) => s.id) : [],
  };
  return meta;
}

// ---------------------------------------------------------------- the bot

const RARITY_SCORE = { standard: 1, priority: 1.7, golden: 2.6 };
const REROLL_BELOW = 2.2;

const STAMP_SCORES = {
  random: (_option, _run, rng) => rng.next(),
  // A decent player: likes rarity and rank-ups, and builds towards the 2 and 4 stamp bonuses.
  family(option, run, rng) {
    const count = familyCounts(run.stamps)[STAMP_BY_ID[option.id].family];
    const set = option.isNew && (count === 1 || count === 3) ? 0.9 : 0;
    return RARITY_SCORE[option.rarity] + (option.isNew ? 0 : 0.5) + Math.min(count, 4) * 0.4 + set + rng.next() * 0.2;
  },
  // The same player, who also reaches for Insured stamps when hurt.
  careful(option, run, rng) {
    const hurt = 1 - run.hp / heroStats(run).maxHp;
    return STAMP_SCORES.family(option, run, rng) + (STAMP_BY_ID[option.id].family === 'insured' ? 1.5 * hurt : 0);
  },
};
const oneFamily = (family) => (option, run, rng) =>
  STAMP_SCORES.family(option, run, rng) + (STAMP_BY_ID[option.id].family === family ? 10 : 0);

// What to pick first at each event. The first option that is open is taken.
const EVENT_PLANS = {
  campfire: ({ health }) => (health < 0.75 ? ['rest'] : ['sharpen', 'rest']),
  vending: ({ health }) => (health < 0.8 ? ['buy'] : ['leave']),
  tortoise: () => ['blessing1'],
  fox: ({ health }) => (health > 0.5 ? ['sign', 'decline'] : ['decline']),
  well: () => ['big', 'small', 'leave'],
  parcel: () => ['carry'],
  beetle: ({ health }) => (health < 0.5 ? ['sandwich', 'leave'] : ['stamp1', 'stamp2', 'stamp3', 'leave']),
  badger: () => ['trade', 'appraise'],
  signpost: ({ health }) => (health < 0.4 ? ['shortcut'] : ['explore']),
  mailbox: ({ health }) => (health < 0.5 ? ['sneak'] : ['fight']),
  rain: ({ health }) => (health > 0.55 ? ['push', 'shelter'] : ['shelter']),
  form: () => ['honest'],
  help: () => ['carry'],
  picnic: ({ health }) => (health < 0.75 ? ['eat'] : ['nap']),
  delivery: () => ['collect'],
};
const CALM_FORKS = ['longway', 'orchard', 'hut'];

export function createBot({ policy = 'family', accuracy = 0.75, rng }) {
  const score = STAMP_SCORES[policy] ?? oneFamily(policy);
  const health = (run) => run.hp / heroStats(run).maxHp;

  return {
    event(run) {
      const open = run.event.options.filter((o) => !o.disabled).map((o) => o.id);
      const wanted = EVENT_PLANS[run.event.id]({ health: health(run) }).find((id) => open.includes(id));
      return chooseEvent(run, wanted ?? open[0]);
    },
    fork(run) {
      const calm = health(run) < 0.6;
      return chooseFork(run, run.fork.options.findIndex((o) => CALM_FORKS.includes(o.id) === calm));
    },
    draft(run) {
      const scores = run.draft.options.map((option) => score(option, run, rng));
      const best = Math.max(...scores);
      if (policy !== 'random' && run.draft.canReroll && best < REROLL_BELOW) return rerollDraft(run);
      return pickStamp(run, scores.indexOf(best));
    },
    // Answers each round with a heavy at most once, and correctly `accuracy` of the time.
    fight(battle) {
      while (!battle.state.over) {
        const heavy = battle.next().some((e) => e.t === 'telegraph');
        if (heavy && rng.chance(accuracy)) battle.playDead();
      }
    },
  };
}

// Plays one run to its end. `persist` is called before every step and may swap the run for a reloaded copy.
export function playRoute(run, bot, { persist = (r) => r, onFight = () => {} } = {}) {
  while (run.phase !== 'ended') {
    run = persist(run);
    if (run.phase === 'travel') {
      if (run.day >= ENDLESS_DAY_LIMIT) abandonRun(run);
      else travel(run);
    } else if (run.phase === 'battle') {
      const { kind } = run.encounter;
      const battle = startBattle(run);
      bot.fight(battle);
      finishBattle(run, battle);
      onFight(kind, battle.state);
    } else {
      bot[run.phase](run);
    }
  }
  return run;
}

// ---------------------------------------------------------------- many routes

function simulate({ chapter, upgrades, party, carrier, policy, accuracy, seed, from, to }) {
  const meta = makeMeta({ upgrades, party, carrier, chapter });
  const results = [];
  for (let i = from; i < to; i++) {
    const bot = createBot({ policy, accuracy, rng: createRng(hashSeed(`${seed}/bot/${i}`)) });
    const rounds = { fight: [], elite: [], boss: [] };
    const run = playRoute(newRun({ chapterId: chapter, meta, seed: `${seed}/${i}` }), bot, {
      onFight: (kind, state) => rounds[kind].push(state.round),
    });
    results.push({
      won: run.result === 'win',
      day: run.day,
      cause: run.ending.cause,
      level: run.level,
      rounds,
      stamps: run.stamps.length,
      ranks: run.stamps.reduce((sum, s) => sum + s.rank, 0),
      coins: applyRunResult(structuredClone(meta), run).coins,
    });
  }
  return results;
}

const DEFAULTS = {
  chapter: 1, upgrades: 'none', party: undefined, carrier: 'possum', policy: 'family', accuracy: 0.75, runs: 500, seed: 'sim',
};

// Hands the jobs to a pool of threads and returns their results in the same order.
async function runJobs(jobs) {
  const results = Array(jobs.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(THREADS, jobs.length) }, () => new Promise((resolve, reject) => {
    const worker = new Worker(fileURLToPath(import.meta.url), { workerData: 'sim' });
    let current;
    const feed = () => {
      current = next++;
      if (current < jobs.length) worker.postMessage(jobs[current]);
      else worker.terminate();
    };
    worker.on('message', (result) => {
      results[current] = result;
      feed();
    });
    worker.on('error', reject);
    worker.on('exit', resolve);
    feed();
  })));
  return results;
}

// Plays every setup in slices, so that all threads stay busy, and puts the slices back together.
async function simulateAll(setups) {
  const jobs = setups.flatMap((setup, index) => {
    const full = { ...DEFAULTS, ...setup };
    const slice = Math.max(25, Math.ceil(full.runs / THREADS));
    return Array.from({ length: Math.ceil(full.runs / slice) }, (_, i) => (
      { ...full, task: 'routes', index, from: i * slice, to: Math.min(full.runs, (i + 1) * slice) }));
  });
  const parts = await runJobs(jobs);
  return setups.map((_, index) => parts.filter((_part, i) => jobs[i].index === index).flat());
}

// ---------------------------------------------------------------- family strength

const STRETCH = { day: 15, level: 7, rank: 2, stamps: 4, tries: 80, steps: 9 };

// How tough the enemies can get (HP x ATK, 1 = as designed) before a hero with four stamps of one family gets through
// a stretch of road only half of the time: a fight, an elite, another fight and the boss, without a rest in between.
// This compares families without the luck of the draft.
function toughnessBeaten({ family, chapter, accuracy, seed }) {
  const { commons, elites, bosses } = CHAPTER_BY_ID[chapter];
  const stretch = [commons.slice(0, 2), [elites[0]], commons.slice(1, 3), [bosses[0]]];
  // Every way to leave stamps out, so no single stamp decides the family.
  const owned = STAMPS.filter((s) => s.family === family).map(({ id }) => ({ id, rank: STRETCH.rank }));
  const hands = family ? owned.map((_, i) => owned.filter((_s, n) => n !== i)) : [[]];

  const survives = (stamps, scale, rng, bot) => {
    const hero = computeHeroStats({ level: STRETCH.level, stamps });
    let hp = hero.maxHp;
    let reviveAvailable = true;
    return stretch.every((ids) => {
      const mods = { count: ids.length, hp: scale, atk: scale };
      const battle = createBattle({
        hero: { ...hero, hp },
        stamps,
        party: ['snail'],
        enemies: ids.map((id) => makeEnemy(id, STRETCH.day, chapter, mods)),
        rng,
        isBoss: ids[0] === bosses[0],
        reviveAvailable,
      });
      bot.fight(battle);
      hp = battle.state.hero.hp;
      reviveAvailable &&= !battle.revived;
      return battle.state.result === 'win';
    });
  };

  let low = 0.05;
  let high = 20;
  for (let step = 0; step < STRETCH.steps; step++) {
    const middle = Math.sqrt(low * high);
    const rng = createRng(hashSeed(`${seed}/${family}`));
    const bot = createBot({ accuracy, rng });
    let survived = 0;
    for (let i = 0; i < STRETCH.tries; i++) {
      if (survives(hands[i % hands.length], Math.sqrt(middle), rng, bot)) survived++;
    }
    if (survived >= STRETCH.tries / 2) low = middle;
    else high = middle;
  }
  return Math.sqrt(low * high);
}

// ---------------------------------------------------------------- reports

const pct = (x) => `${(x * 100).toFixed(0)}%`;
const mean = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0);
const bar = (share) => '#'.repeat(Math.round(share * 60));
const cell = (value, width) => String(value).padEnd(width);

function report(setup, results) {
  const wins = results.filter((r) => r.won).length;
  const { chapter, upgrades, policy, accuracy, seed } = setup;
  console.log(`${CHAPTER_BY_ID[chapter].name}: ${results.length} routes, upgrades ${upgrades}, policy ${policy}, `
    + `Play Dead ${pct(accuracy)}, seed ${seed}`);
  if (!CHAPTER_BY_ID[chapter].endless) console.log(`\nClear rate       ${pct(wins / results.length)}`);
  console.log(`Coins per run    ${mean(results.map((r) => r.coins)).toFixed(0)}`);
  console.log(`Stamps per run   ${mean(results.map((r) => r.stamps)).toFixed(1)} different, `
    + `${mean(results.map((r) => r.ranks)).toFixed(1)} ranks`);
  const finished = wins ? results.filter((r) => r.won) : results;
  console.log(`Level at the end ${mean(finished.map((r) => r.level)).toFixed(1)}, `
    + `${mean(finished.map((r) => r.ranks)).toFixed(1)} ranks${wins ? ' (cleared routes)' : ''}`);

  console.log('\nRounds per fight');
  for (const kind of ['fight', 'elite', 'boss']) {
    const rounds = results.flatMap((r) => r.rounds[kind]).sort((a, b) => a - b);
    if (!rounds.length) continue;
    const at = (q) => rounds[Math.floor(q * (rounds.length - 1))];
    console.log(`  ${cell(kind, 7)}${mean(rounds).toFixed(1)} on average, ${at(0.1)} to ${at(0.9)} for most (${rounds.length} fights)`);
  }

  const lost = results.filter((r) => !r.won);
  if (!lost.length) return;
  console.log('\nDay of defeat');
  const byDay = Object.groupBy(lost, (r) => r.day);
  for (const [day, list] of Object.entries(byDay)) {
    const causes = Object.entries(Object.groupBy(list, (r) => r.cause)).map(([id, l]) => `${id} ${l.length}`).join(', ');
    console.log(`  ${cell(day, 5)}${cell(pct(list.length / results.length), 5)}${bar(list.length / results.length)} ${causes}`);
  }
  console.log(`\nDefeats after day 9: ${pct(lost.filter((r) => r.day > 9).length / lost.length)}`);
}

const TARGETS = {
  1: { none: '35-50%', half: '65-80%', full: '90%+' },
  2: { none: '8-20%', half: '40-55%', full: '70-85%' },
  3: { none: 'under 8%', half: '20-35%', full: '50-65%' },
};

async function reportTargets({ runs, seed, accuracy, policy }) {
  const rows = [1, 2, 3].flatMap((chapter) => ['none', 'half', 'full'].map((upgrades) => ({ chapter, upgrades })));
  const setups = rows.flatMap((row) => [accuracy, 0].map((a) => ({ ...row, runs, seed, policy, accuracy: a })));
  const all = await simulateAll(setups);
  const rate = (results) => results.filter((r) => r.won).length / results.length;
  console.log(`${runs} routes per setup, policy ${policy}, seed ${seed}\n`);
  console.log(`Chapter  Upgrades  Clear rate  Target     Never Play Dead  Median defeat  Coins`);
  rows.forEach(({ chapter, upgrades }, i) => {
    const played = all[i * 2];
    const defeats = played.filter((r) => !r.won).map((r) => r.day).sort((a, b) => a - b);
    console.log(cell(chapter, 9) + cell(upgrades, 10) + cell(pct(rate(played)), 12) + cell(TARGETS[chapter][upgrades], 11)
      + cell(pct(rate(all[i * 2 + 1])), 17) + cell(defeats.length ? `day ${defeats[defeats.length >> 1]}` : 'none', 15)
      + mean(played.map((r) => r.coins)).toFixed(0));
  });
}

async function reportFamilies({ chapter, upgrades, runs, seed, accuracy, party, carrier }) {
  const ids = Object.keys(FAMILIES);
  const all = await simulateAll(ids.map((policy) => ({ chapter, upgrades, runs, seed, accuracy, party, carrier, policy })));
  const [none, ...beaten] = await runJobs([null, ...ids].map((family) => (
    { task: 'toughness', family, chapter, accuracy, seed })));
  const rows = ids.map((id, i) => ({
    id,
    clear: all[i].filter((r) => r.won).length / runs,
    beaten: beaten[i],
  })).sort((a, b) => b.beaten - a.beaten);
  console.log(`${CHAPTER_BY_ID[chapter].name}, upgrades ${upgrades}, Play Dead ${pct(accuracy)}\n`);
  console.log(`Toughness: how strong (HP x ATK) enemies can be before ${STRETCH.stamps} rank ${STRETCH.rank} stamps of the family fail to get`);
  console.log(`through a fight, an elite, a fight and the boss without a rest. Day ${STRETCH.day}, level ${STRETCH.level}. No stamps: ${none.toFixed(2)}`);
  console.log('Clear rate: drafting only this family when possible.\n');
  console.log('Family      Toughness  Gain over none  Clear rate');
  for (const { id, clear, beaten } of rows) {
    console.log(cell(id, 12) + cell(beaten.toFixed(2), 11) + cell(`x${(beaten / none).toFixed(2)}`, 16) + pct(clear));
  }
  console.log(`\nStrongest against weakest: x${(rows[0].beaten / rows.at(-1).beaten).toFixed(2)} (target: 1.6 at most)`);
}

// One enemy against a typical hero of that day, many times over: how much health it costs and how often it wins.
function duel({ id, day, accuracy, seed, tries = 400 }) {
  const { role, chapter } = ENEMIES[id];
  const rng = createRng(hashSeed(`${seed}/duel/${id}`));
  const bot = createBot({ accuracy, rng });
  const loadout = makeMeta({ upgrades: chapter === 1 ? 'none' : 'half', chapter });
  let cost = 0;
  let lost = 0;
  let rounds = 0;
  for (let i = 0; i < tries; i++) {
    const stamps = rng.shuffle(STAMPS.filter((s) => s.rarity !== 'golden')).slice(0, 2 + Math.floor(day / 3)).map((s) => ({ id: s.id, rank: rng.chance(0.35) ? 2 : 1 }));
    const hero = computeHeroStats({ level: 1 + Math.floor(day / 2.8), upgrades: loadout.upgrades, gear: loadout.gear, stamps });
    const battle = createBattle({
      hero: { ...hero, hp: hero.maxHp }, stamps, party: loadout.party.filter(Boolean), rng, isBoss: role === 'boss',
      enemies: [makeEnemy(id, day, chapter, role === 'common' ? { hp: 1.5, atk: 1.2 } : {})],
    });
    bot.fight(battle);
    cost += 1 - battle.state.hero.hp / hero.maxHp;
    lost += battle.state.result === 'lose' ? 1 : 0;
    rounds += battle.state.round;
  }
  return { id, role, chapter, day, cost: cost / tries, lost: lost / tries, rounds: rounds / tries };
}

async function reportEnemies({ accuracy, seed }) {
  const day = { common: 12, elite: 17, boss: 25 };
  const rows = await runJobs(Object.values(ENEMIES).map(({ id, role }) => ({ task: 'duel', id, day: day[role], accuracy, seed })));
  console.log('Enemy          Ch  Kind    Health it costs  Wins  Rounds');
  for (const r of rows.sort((a, b) => a.role.localeCompare(b.role) || a.chapter - b.chapter || b.cost - a.cost)) {
    console.log(cell(r.id, 15) + cell(r.chapter, 4) + cell(r.role, 8) + cell(pct(r.cost), 17) + cell(pct(r.lost), 6) + r.rounds.toFixed(1));
  }
}

async function reportCast({ chapter, runs, seed, accuracy, upgrades }) {
  const friends = Object.keys(COMPANIONS);
  const setups = [
    ...Object.keys(CARRIERS).map((carrier) => ({ name: carrier, carrier })),
    ...friends.map((id) => ({ name: `snail + ${id}`, party: id === 'snail' ? ['snail'] : ['snail', id] })),
    { name: 'nobody', party: [] },
  ];
  const all = await simulateAll(setups.map((s) => ({ ...s, chapter, runs, seed, accuracy, upgrades })));
  console.log(`${CHAPTER_BY_ID[chapter].name}, upgrades ${upgrades}, ${runs} routes each\n`);
  setups.forEach(({ name }, i) => console.log(cell(name, 20) + pct(all[i].filter((r) => r.won).length / runs)));
}

async function main() {
  const text = { type: 'string' };
  const { values } = parseArgs({
    options: {
      chapter: text, upgrades: text, accuracy: text, policy: text, runs: text, seed: text, party: text, carrier: text,
      families: { type: 'boolean' }, enemies: { type: 'boolean' }, cast: { type: 'boolean' },
    },
  });
  const setup = { ...DEFAULTS, ...values };
  if (setup.party) setup.party = setup.party === 'none' ? [] : setup.party.split(',');
  for (const key of ['chapter', 'accuracy', 'runs']) setup[key] = Number(setup[key]);
  if (!CHAPTER_BY_ID[setup.chapter] || !LOADOUTS[setup.upgrades] || !(setup.runs > 0)
    || !(STAMP_SCORES[setup.policy] || FAMILIES[setup.policy])) {
    console.error('Unknown option value. The options are listed at the top of tools/sim.mjs.');
    process.exitCode = 1;
    return;
  }

  const started = performance.now();
  if (values.families) await reportFamilies(setup);
  else if (values.enemies) await reportEnemies(setup);
  else if (values.cast) await reportCast(setup);
  else if (values.chapter || values.upgrades) report(setup, (await simulateAll([setup]))[0]);
  else await reportTargets(setup);
  console.log(`\n${((performance.now() - started) / 1000).toFixed(1)} s`);
}

if (!isMainThread && workerData === 'sim') {
  const tasks = { routes: simulate, toughness: toughnessBeaten, duel };
  parentPort.on('message', (job) => parentPort.postMessage(tasks[job.task](job)));
} else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main();
}
