// One route from the first day to the last. A run is plain JSON: save it after any call and carry on later.
// Every function that changes a run returns {ok, ...}; `ok: false` means nothing happened.

import { createRng, hashSeed } from './rng.js';
import { battleExtras, computeHeroStats, createBattle } from './battle.js';
import { STAMPS, STAMP_BY_ID, RARITIES } from '../data/stamps.js';
import { ENEMIES, makeEnemy } from '../data/enemies.js';
import { GEAR, MAX_STARS } from '../data/gear.js';
import { CARRIERS } from '../data/carriers.js';
import { COMPANIONS } from '../data/companions.js';
import {
  CHAPTER_BY_ID, ROUTE_PLAN, LAP_PLAN, DAY_LABELS, NIGHT_BACKGROUNDS, QUIET_LINES, FIRST_DAY_LINES, CLEAR_LINES,
} from '../data/chapters.js';
import {
  EVENTS, EVENT_BY_ID, FORKS, FORK_BY_ID, FORK_TEXTS,
  ENCOUNTER_LINES, GROUP_LINES, DEFEAT_LINES, ABANDON_LINES,
} from '../data/events.js';
import { TRAINING, trainingOffer } from '../data/training.js';

export const RUN_VERSION = 1;
export const PHASES = ['travel', 'event', 'fork', 'battle', 'draft', 'ended'];

// ---------------------------------------------------------------- numbers

const COINS = { day: 4, fight: 6, elite: 25, boss: 60, skippedDraft: 12, spareGear: 40 };
const TALLY_KEY = { fight: 'fights', elite: 'elites', boss: 'bosses' };
const XP = { fight: 20, elite: 45, boss: 60 };
const xpForLevel = (level) => 14 + level * 3;

const MAX_RANK = 3;
const DRAFT_SIZE = 3;
const GOLDEN_FROM_DAY = 8;
const OWNED_BIAS = 1.6;
const ELITE_GEAR_CHANCE = 0.5;

// How many commons share a fight: [weight, count], from the given day on.
const FIGHT_SIZES = [
  { from: 17, sizes: [[20, 1], [45, 2], [35, 3]] },
  { from: 9, sizes: [[35, 1], [45, 2], [20, 3]] },
  { from: 4, sizes: [[60, 1], [40, 2]] },
  { from: 1, sizes: [[1, 1]] },
];

// ---------------------------------------------------------------- small helpers

// Runs `fn` with the run's own randomness and stores where it got to.
function withRng(run, fn) {
  const rng = createRng(run.rngState);
  const result = fn(rng);
  run.rngState = rng.state;
  return result;
}

const no = (reason) => ({ ok: false, reason });
const chapterOf = (run) => CHAPTER_BY_ID[run.chapterId];
const dayInfo = (run, day) => run.route.find((d) => d.day === day);
const log = (run, text, icon = null) => {
  const entry = { day: run.day, icon, text };
  run.log.push(entry);
  return entry;
};

// Picks a line of text this route has not used yet. Used lines are remembered by their hash.
function say(run, rng, lines) {
  const { texts } = run.seen;
  const fresh = lines.filter((line) => !texts.includes(hashSeed(line)));
  const line = rng.pick(fresh.length ? fresh : lines);
  if (fresh.length) texts.push(hashSeed(line));
  return line;
}

function earn(run, amount, source = 'found') {
  run.coins += amount;
  run.tally.earned[source] += amount;
}

function heal(run, frac) {
  const { maxHp } = heroStats(run);
  const before = run.hp;
  run.hp = Math.min(maxHp, run.hp + Math.round(maxHp * frac));
  return run.hp - before;
}

// Any change that can move max HP: gains are also healed, losses only cap the current HP.
function changeStats(run, change) {
  const before = heroStats(run).maxHp;
  change();
  const after = heroStats(run).maxHp;
  run.hp = Math.min(after, run.hp + Math.max(0, after - before));
}

function boost(run, mods) {
  changeStats(run, () => {
    for (const [key, value] of Object.entries(mods)) run.mods[key] = (run.mods[key] ?? 0) + value;
  });
}

function addStamp(run, id, ranks) {
  changeStats(run, () => {
    const owned = run.stamps.find((s) => s.id === id);
    const rank = Math.min(MAX_RANK, (owned?.rank ?? 0) + ranks);
    if (owned) owned.rank = rank;
    else run.stamps.push({ id, rank });
    run.collected[id] = Math.max(run.collected[id] ?? 0, rank);
  });
}

export function heroStats(run) {
  return computeHeroStats({
    base: CARRIERS[run.carrier].base,
    level: run.level,
    upgrades: run.upgrades,
    gear: run.gear,
    stamps: run.stamps,
    runMods: run.mods,
  });
}

// ---------------------------------------------------------------- route

const isPause = (kind) => kind === 'event' || kind === 'camp';
const isFight = (kind) => kind === 'fight' || kind === 'elite';

function followsRules(kinds) {
  return kinds.every((kind, i) => {
    if (isPause(kind) && isPause(kinds[i - 1])) return false;
    if (kind === 'quiet' && kinds[i - 1] === 'quiet' && kinds[i - 2] === 'quiet') return false;
    return !(isFight(kind) && [1, 2, 3].every((n) => isFight(kinds[i - n])));
  });
}

function planDays(plan, rng) {
  const fill = Object.entries(rng.pick(plan.fills)).flatMap(([kind, n]) => Array(n).fill(kind));
  for (;;) {
    const bag = rng.shuffle(fill);
    const kinds = Array.from({ length: plan.length }, (_, i) => plan.fixed[i + 1] ?? bag.pop());
    if (followsRules(kinds)) return kinds;
  }
}

// Adds the next stretch of road: the whole route, or one more lap of an endless one.
function extendRoute(run, rng) {
  const chapter = chapterOf(run);
  const start = run.route.length;
  const lastOf = (kind) => run.route.findLast((d) => d.kind === kind)?.enemy;
  const choose = (ids, last) => rng.pick(ids.length > 1 ? ids.filter((id) => id !== last) : ids);
  planDays(chapter.endless ? LAP_PLAN : ROUTE_PLAN, rng).forEach((kind, i) => {
    const day = { day: start + i + 1, kind };
    if (kind === 'elite') day.enemy = choose(chapter.elites, lastOf('elite'));
    if (kind === 'boss') day.enemy = run.firstBoss ? chapter.bosses[0] : choose(chapter.bosses, lastOf('boss'));
    run.route.push(day);
  });
}

function dayLabel({ kind, enemy, event }) {
  if (event) return EVENT_BY_ID[event].label ?? DAY_LABELS[kind];
  return enemy ? `${DAY_LABELS[kind]}: ${ENEMIES[enemy].name}` : DAY_LABELS[kind];
}

export function previewRoute(run, n) {
  return run.route
    .filter((d) => d.day > run.day)
    .slice(0, n)
    .map((d) => ({ day: d.day, kind: d.kind, label: dayLabel(d) }));
}

// The next boss after `day`, so its trait can be shown from day 1.
export function nextBoss(run, day = run.day) {
  const stop = run.route.find((d) => d.kind === 'boss' && d.day >= day);
  if (!stop) return null;
  const { id, name, traitText } = ENEMIES[stop.enemy];
  return { day: stop.day, id, name, traitText };
}

// Laps finished on an endless route; always 0 on the others.
const lapsDone = (run) => (chapterOf(run).endless ? Math.floor((run.day - 1) / LAP_PLAN.length) : 0);

// Night Shift changes scenery every lap.
export function sceneOf(run) {
  const { endless, bg, night } = chapterOf(run);
  return { bg: endless ? NIGHT_BACKGROUNDS[lapsDone(run) % NIGHT_BACKGROUNDS.length] : bg, night };
}

// ---------------------------------------------------------------- start

export function newRun({ chapterId, meta, seed = 1 }) {
  const { upgrades, gear, party, carrier, stats, cleared, unlocked } = structuredClone(meta);
  const run = {
    v: RUN_VERSION,
    seed,
    rngState: hashSeed(seed),
    chapterId,
    day: 1,
    length: 0,
    route: [],
    phase: 'travel',
    coins: 0,
    rerolls: upgrades.secondLook ?? 0,
    level: 1,
    xp: 0,
    xpNext: xpForLevel(1),
    hp: 0,
    stamps: [],
    mods: {},
    carrier,
    party: party.filter(Boolean),
    gear,
    upgrades,
    reviveUsed: false,
    event: null,
    fork: null,
    draft: null,
    draftQueue: [],
    encounter: null,
    log: [],
    tally: {
      kills: 0, fights: 0, elites: 0, bosses: 0, fooled: 0, daysSurvived: 0,
      earned: { days: 0, fights: 0, elites: 0, bosses: 0, found: 0, spent: 0 },
    },
    collected: {},
    gearDrops: [],
    gearPromised: !stats.elites,
    locked: STAMPS.filter((s) => s.unlock && !unlocked.stamps.includes(s.id)).map((s) => s.id),
    firstBoss: !CHAPTER_BY_ID[chapterId].endless && !cleared[chapterId],
    seen: { events: [], forks: [], texts: [] },
    result: null,
    ending: null,
  };
  withRng(run, (rng) => {
    extendRoute(run, rng);
    run.length = run.route.length;
    if (chapterOf(run).endless) extendRoute(run, rng);
    run.hp = heroStats(run).maxHp;
    log(run, FIRST_DAY_LINES[chapterId]);
    if (upgrades.earlyBird) queueDraft(run, 'early', upgrades.earlyBird > 1 ? 'priority' : 'standard');
    settle(run, rng);
  });
  return run;
}

// The practice walk for new players: a few fixed days that cannot go badly wrong. It is never saved.
export function newTrainingRun({ meta, seed = 3 }) {
  const run = newRun({ chapterId: 1, meta, seed });
  run.training = true;
  run.route = TRAINING.days.map((day, i) => ({ day: i + 1, ...day }));
  run.length = run.route.length;
  run.log = [];
  log(run, TRAINING.firstLine);
  return run;
}

// ---------------------------------------------------------------- travel

export function travel(run) {
  if (run.phase !== 'travel') return no('The road is closed for now.');
  return withRng(run, (rng) => {
    const passed = [];
    let today;
    do {
      today = nextDay(run, rng);
      if (today.kind === 'quiet') {
        passed.push(log(run, say(run, rng, [...QUIET_LINES.any, ...QUIET_LINES[run.chapterId]])));
      }
    } while (today.kind === 'quiet');
    arrive(run, rng, today);
    return { ok: true, passed, day: run.day, kind: today.kind };
  });
}

function nextDay(run, rng) {
  finishDay(run);
  run.day++;
  if (run.day > run.length) {
    run.length += LAP_PLAN.length;
    extendRoute(run, rng);
  }
  return dayInfo(run, run.day);
}

function finishDay(run) {
  run.tally.daysSurvived++;
  earn(run, COINS.day, 'days');
}

function arrive(run, rng, today) {
  switch (today.kind) {
    case 'event':
      return openEvent(run, rng, today.event ?? pickEvent(run, rng), today.data);
    case 'camp':
      return openEvent(run, rng, 'campfire');
    case 'fork':
      return openFork(run, rng);
    case 'fight':
      return meet(run, rng, { kind: 'fight', enemies: today.enemies, hard: today.hard });
    default:
      return meet(run, rng, { kind: today.kind, enemies: [today.enemy] });
  }
}

// ---------------------------------------------------------------- events and forks

// What the options in data/events.js can see and do.
function context(run, rng, data) {
  const { maxHp } = heroStats(run);
  const rarityLeft = (rarity) => draftable(run).filter((s) => s.rarity === rarity).map((s) => s.id);
  return {
    run,
    rng,
    data,
    coins: run.coins,
    endless: chapterOf(run).endless,
    tomorrow: previewRoute(run, 1)[0],

    hp: (frac) => Math.round(maxHp * frac),
    healing: (frac) => Math.min(maxHp - run.hp, Math.round(maxHp * frac)),
    heal: (frac) => heal(run, frac),
    hurt(frac) {
      const before = run.hp;
      run.hp = Math.max(1, run.hp - Math.round(maxHp * frac));
      return before - run.hp;
    },
    earn: (n) => earn(run, n),
    pay(n) {
      run.coins -= n;
      run.tally.earned.spent -= n;
    },
    boost: (mods) => boost(run, mods),
    xp: (n) => gainXp(run, n),
    addReroll(n) {
      run.rerolls += n;
    },

    stampName: (id) => STAMP_BY_ID[id].name,
    stampOffer: () => rollOptions(run, rng, 'normal').map(({ id, rank, rarity }) => (
      { id, rank, rarity, text: STAMP_BY_ID[id].desc(rank) })),
    addStamp: (id, ranks) => addStamp(run, id, ranks),
    removeStamp: (id) => changeStats(run, () => {
      run.stamps = run.stamps.filter((s) => s.id !== id);
    }),
    rankableStamps: () => run.stamps.filter((s) => s.rank < MAX_RANK),
    standardStamps: () => run.stamps.filter((s) => STAMP_BY_ID[s.id].rarity === 'standard'),
    priorityStamps: () => rarityLeft('priority'),
    goldenStamps: () => rarityLeft('golden'),
    draft: (pool) => queueDraft(run, 'event', pool),
    fight: (options = {}) => meet(run, rng, { kind: 'fight', ...options }),

    deliveryDays: () => deliveryDays(run),
    pickDeliveryDay: () => pickDeliveryDay(run, rng),
    scheduleDelivery(day) {
      Object.assign(dayInfo(run, day), { kind: 'event', event: 'delivery' });
    },
    skipTomorrow() {
      run.day++;
    },
  };
}

const call = (value, c) => (typeof value === 'function' ? value(c) : value);
const optionsOf = (event, data) => (typeof event.options === 'function' ? event.options(data) : event.options);

function pickEvent(run, rng) {
  const c = context(run, rng, null);
  const campNearby = run.route.some((d) => d.kind === 'camp' && Math.abs(d.day - run.day) < 5);
  const possible = EVENTS.filter((e) => (!e.available || e.available(c)) && !(e.id === 'campfire' && campNearby));
  let fresh = possible.filter((e) => !run.seen.events.includes(e.id));
  if (!fresh.length) {
    run.seen.events = [];
    fresh = possible;
  }
  const { id } = rng.pick(fresh);
  run.seen.events.push(id);
  return id;
}

function openEvent(run, rng, id, fixed = null) {
  const event = EVENT_BY_ID[id];
  const data = fixed ?? event.roll?.(context(run, rng, null)) ?? null;
  const c = context(run, rng, data);
  run.phase = 'event';
  run.event = {
    id,
    title: event.title,
    img: event.img,
    text: say(run, rng, event.texts),
    data,
    options: optionsOf(event, data).map((option) => {
      const blocked = option.blocked?.(c);
      const detail = call(option.detail, c);
      return {
        id: option.id,
        label: call(option.label, c),
        detail: blocked ? `${detail} ${blocked}` : detail,
        disabled: Boolean(blocked),
        ...(option.stampId && { stampId: option.stampId(c) }),
      };
    }),
  };
}

export function chooseEvent(run, optionId) {
  if (run.phase !== 'event') return no('There is nothing to decide.');
  const { id, data } = run.event;
  const shown = run.event.options.find((o) => o.id === optionId);
  if (!shown) return no('That box is not on the form.');
  if (shown.disabled) return no(shown.detail);
  return withRng(run, (rng) => {
    const { title, img } = EVENT_BY_ID[id];
    const option = optionsOf(EVENT_BY_ID[id], data).find((o) => o.id === optionId);
    run.event = null;
    const outcome = option.resolve(context(run, rng, data));
    log(run, `${title}: ${shown.label}.${outcome.title === shown.label ? '' : ` ${outcome.title}.`}`, img);
    settle(run, rng);
    return { ok: true, outcome };
  });
}

function openFork(run, rng) {
  const c = context(run, rng, null);
  const offer = (mood) => {
    const all = FORKS.filter((f) => f.mood === mood && (!f.available || f.available(c)));
    const fresh = all.filter((f) => !run.seen.forks.includes(f.id));
    return rng.pick(fresh.length ? fresh : all);
  };
  const paths = rng.shuffle([offer('calm'), offer('bold')]);
  run.seen.forks.push(...paths.map((f) => f.id));
  run.phase = 'fork';
  run.fork = {
    text: say(run, rng, FORK_TEXTS),
    options: paths.map((f) => ({ id: f.id, label: f.label, detail: call(f.detail, c), icon: f.icon })),
  };
}

export function chooseFork(run, index) {
  const chosen = run.phase === 'fork' && run.fork.options[index];
  if (!chosen) return no('That is not one of the paths.');
  return withRng(run, (rng) => {
    run.fork = null;
    const outcome = FORK_BY_ID[chosen.id].resolve(context(run, rng, null));
    log(run, `${chosen.label}. ${chosen.detail}`, chosen.icon);
    settle(run, rng);
    return { ok: true, outcome };
  });
}

const DELIVERY_PREFERENCE = ['quiet', 'event', 'fight'];

// Days 4 to 7 ahead that a parcel can take over without putting two events in a row.
function deliveryDays(run) {
  const pauses = (day) => isPause(dayInfo(run, day)?.kind);
  return run.route.filter((d) => (
    d.day >= run.day + 4 && d.day <= run.day + 7 && !d.event && DELIVERY_PREFERENCE.includes(d.kind)
    && !pauses(d.day - 1) && !pauses(d.day + 1)));
}

function pickDeliveryDay(run, rng) {
  const days = deliveryDays(run);
  const kind = DELIVERY_PREFERENCE.find((k) => days.some((d) => d.kind === k));
  return rng.pick(days.filter((d) => d.kind === kind)).day;
}

// ---------------------------------------------------------------- fights

function meet(run, rng, { kind, enemies, xpMult = 1, hard = null, reward = null }) {
  let ids = enemies;
  if (!ids) {
    const { sizes } = FIGHT_SIZES.find((s) => run.day >= s.from);
    ids = Array.from({ length: rng.weighted(sizes) }, () => rng.pick(chapterOf(run).commons));
  }
  const group = GROUP_LINES[ids.length];
  const line = [say(run, rng, ENCOUNTER_LINES[ids[0]]), group && say(run, rng, group)].filter(Boolean).join(' ');
  run.encounter = { kind, enemies: ids, line, xpMult, hard, reward };
  log(run, line, `en_${ids[0]}`);
  run.phase = 'battle';
}

// Does not change the run, so a fight that was interrupted by closing the page starts over unchanged.
export function startBattle(run, { autoPlayDead = false } = {}) {
  if (run.phase !== 'battle') return null;
  const { kind, enemies, hard } = run.encounter;
  const growth = (stat) => LAP_PLAN.growth[stat] ** lapsDone(run);
  const mods = { count: enemies.length, hp: growth('hp') * (hard?.hp ?? 1), atk: growth('atk') * (hard?.atk ?? 1) };
  return createBattle({
    hero: { ...heroStats(run), hp: run.hp },
    stamps: structuredClone(run.stamps),
    carrier: run.carrier,
    party: run.party,
    extras: battleExtras(run),
    enemies: enemies.map((id) => makeEnemy(id, run.day, run.chapterId, mods)),
    rng: createRng(hashSeed(`${run.seed}/${run.day}/battle`)),
    isBoss: kind === 'boss',
    autoPlayDead,
    reviveAvailable: !run.reviveUsed,
    bonusCharges: run.mods.napFights > 0 ? 1 : 0,
  });
}

export function finishBattle(run, battle) {
  if (run.phase !== 'battle' || !battle?.state.over) return no('The fight is not finished.');
  return withRng(run, (rng) => {
    const { state } = battle;
    const { kind, enemies, xpMult, reward } = run.encounter;
    const won = state.result === 'win';
    const { tally } = run;
    run.encounter = null;
    run.reviveUsed ||= battle.revived;
    run.mods.napFights = Math.max(0, (run.mods.napFights ?? 0) - 1);
    tally.fooled += state.stats.fooledCount;
    tally.kills += state.enemies.filter((e) => !e.alive).length;

    if (!won) {
      const killer = (state.enemies.find((e) => e.alive) ?? state.enemies[0]).id;
      run.hp = 0;
      endRun(run, 'lose', DEFEAT_LINES[killer], killer);
      return { ok: true, won, xp: 0, coins: 0, levelUps: 0, gearDrop: null };
    }

    run.hp = Math.max(1, Math.round(state.hero.hp));
    heal(run, heroStats(run).afterFightHeal);
    tally[TALLY_KEY[kind]]++;
    const extra = enemies.reduce((sum, id) => sum + (makeEnemy(id, run.day, run.chapterId).coinMult ?? 1) - 1, 0);
    const coins = Math.round(COINS[kind] * (1 + extra));
    earn(run, coins, TALLY_KEY[kind]);
    const gearDrop = kind === 'fight' ? null : dropGear(run, rng, kind);

    if (kind === 'boss' && !chapterOf(run).endless) {
      finishDay(run);
      endRun(run, 'win', CLEAR_LINES[run.chapterId]);
      return { ok: true, won, xp: 0, coins, levelUps: 0, gearDrop };
    }
    if (run.training && run.day === run.length) {
      finishDay(run);
      endRun(run, 'win', TRAINING.lastLine);
      return { ok: true, won, xp: 0, coins, levelUps: 0, gearDrop };
    }

    const xp = XP[kind] * xpMult;
    const levelUps = gainXp(run, xp);
    if (kind !== 'fight') queueDraft(run, 'elite', 'elite');
    if (reward) queueDraft(run, 'fork', reward);
    settle(run, rng);
    return { ok: true, won, xp, coins, levelUps, gearDrop };
  });
}

function gainXp(run, amount) {
  let levelUps = 0;
  run.xp += amount;
  while (run.xp >= run.xpNext) {
    run.xp -= run.xpNext;
    changeStats(run, () => {
      run.level++;
    });
    run.xpNext = xpForLevel(run.level);
    queueDraft(run, 'level', 'normal');
    levelUps++;
  }
  return levelUps;
}

function starsOf(run, id) {
  return (run.gear.owned[id] ?? 0) + run.gearDrops.filter((g) => g === id).length;
}

// Drops are worn from the next route on. Pieces you do not have yet are twice as likely.
function dropGear(run, rng, kind) {
  if (kind === 'elite' && !run.gearPromised && !rng.chance(ELITE_GEAR_CHANCE)) return null;
  run.gearPromised = false;
  const wanted = Object.keys(GEAR).filter((id) => starsOf(run, id) < MAX_STARS);
  if (!wanted.length) {
    earn(run, COINS.spareGear);
    return null;
  }
  const id = rng.weighted(wanted.map((g) => [starsOf(run, g) ? 1 : 2, g]));
  run.gearDrops.push(id);
  const { name, slot } = GEAR[id];
  const stars = starsOf(run, id);
  log(run, stars > 1 ? `Found another ${name}. It is now ${stars} stars.` : `Found: ${name}. Put it on under Gear when you are back.`, `gear_${id}`);
  return { id, name, slot, stars };
}

// `ending` says who did it and closes the story in one line.
function endRun(run, result, line, cause = null) {
  Object.assign(run, { phase: 'ended', event: null, fork: null, draft: null, draftQueue: [], encounter: null });
  run.result = result;
  run.ending = { cause, line };
  log(run, line, cause && `en_${cause}`);
}

export function abandonRun(run) {
  if (run.phase === 'ended') return no('This route is already over.');
  const line = withRng(run, (rng) => rng.pick(ABANDON_LINES));
  endRun(run, 'abandoned', line);
  return { ok: true };
}

// ---------------------------------------------------------------- drafts

function queueDraft(run, source, pool) {
  run.draftQueue.push({ source, pool });
}

// Decides what comes next once a stop has been dealt with. Fights go first; drafts wait for them.
function settle(run, rng) {
  if (run.encounter) {
    run.phase = 'battle';
    return;
  }
  while (run.draftQueue.length) {
    const { source, pool } = run.draftQueue.shift();
    const options = run.training ? trainingOffer(run.stamps) : rollOptions(run, rng, pool);
    if (options.length) {
      run.draft = { source, pool, options, canReroll: run.rerolls > 0 };
      run.phase = 'draft';
      return;
    }
    earn(run, COINS.skippedDraft);
  }
  run.draft = null;
  run.phase = 'travel';
}

const rankOf = (run, id) => run.stamps.find((s) => s.id === id)?.rank ?? 0;
const draftable = (run) => STAMPS.filter((s) => rankOf(run, s.id) < MAX_RANK && !run.locked.includes(s.id));

// `pool` is a rarity, 'normal' for the usual weights, or 'elite' for a guaranteed golden stamp plus two usual ones.
function rollOptions(run, rng, pool, exclude = []) {
  const taken = [];
  const draw = (allowed) => {
    const left = draftable(run).filter((s) => !taken.includes(s.id));
    const fresh = left.filter((s) => !exclude.includes(s.id));
    const usual = (s) => s.rarity !== 'golden' || run.day >= GOLDEN_FROM_DAY;
    const candidates = [
      fresh.filter((s) => s.rarity === allowed), left.filter((s) => s.rarity === allowed),
      fresh.filter(usual), left.filter(usual),
    ].slice(allowed ? 0 : 2).find((list) => list.length);
    if (!candidates) return;
    const rarities = [...new Set(candidates.map((s) => s.rarity))];
    const rarity = rng.weighted(rarities.map((r) => [RARITIES[r].weight, r]));
    taken.push(rng.weighted(candidates
      .filter((s) => s.rarity === rarity)
      .map((s) => [rankOf(run, s.id) ? OWNED_BIAS : 1, s.id])));
  };
  for (let i = 0; i < DRAFT_SIZE; i++) {
    if (pool === 'normal') draw();
    else if (pool === 'elite') draw(i === 0 ? 'golden' : undefined);
    else draw(pool);
  }
  return rng.shuffle(taken).map((id) => {
    const rank = rankOf(run, id) + 1;
    return { id, rank, isNew: rank === 1, rarity: STAMP_BY_ID[id].rarity };
  });
}

export function pickStamp(run, index) {
  const chosen = run.phase === 'draft' && run.draft.options[index];
  if (!chosen) return no('That stamp is not on the envelope.');
  addStamp(run, chosen.id, 1);
  withRng(run, (rng) => settle(run, rng));
  return { ok: true, id: chosen.id, rank: chosen.rank, isNew: chosen.isNew };
}

export function rerollDraft(run) {
  if (run.phase !== 'draft') return no('There is nothing to look at twice.');
  if (run.rerolls < 1) return no('You have no rerolls left.');
  run.rerolls--;
  withRng(run, (rng) => {
    const { pool, options } = run.draft;
    run.draft.options = rollOptions(run, rng, pool, options.map((o) => o.id));
    run.draft.canReroll = run.rerolls > 0;
  });
  return { ok: true, rerolls: run.rerolls };
}

export function skipDraft(run) {
  if (run.phase !== 'draft') return no('There is nothing to skip.');
  earn(run, COINS.skippedDraft);
  withRng(run, (rng) => settle(run, rng));
  return { ok: true, coins: COINS.skippedDraft };
}

// ---------------------------------------------------------------- loading

// Routes saved before the party and the other carriers existed.
export function updateRun(run) {
  if (run?.v !== RUN_VERSION || run.party) return run;
  const { companion, ...rest } = run;
  return {
    ...rest,
    carrier: 'possum',
    party: companion ? [companion] : [],
    locked: STAMPS.filter((s) => s.unlock).map((s) => s.id),
    firstBoss: false,
  };
}

// A saved run is only trusted if its parts fit together.
export function isValidRun(run) {
  try {
    if (run.v !== RUN_VERSION || !CHAPTER_BY_ID[run.chapterId] || !PHASES.includes(run.phase)) return false;
    if (!CARRIERS[run.carrier] || !run.party.every((id) => COMPANIONS[id]) || !Array.isArray(run.locked)) return false;
    if (!run.stamps.every((s) => STAMP_BY_ID[s.id] && s.rank >= 1 && s.rank <= MAX_RANK)) return false;
    if (!run.route.every((d, i) => d.day === i + 1 && DAY_LABELS[d.kind]) || !dayInfo(run, run.day)) return false;
    const numbers = [run.coins, run.hp, run.level, run.xp, run.xpNext, run.rngState, run.rerolls];
    if (!numbers.every(Number.isFinite)) return false;
    const needed = { event: run.event, fork: run.fork, battle: run.encounter, draft: run.draft, ended: run.result };
    if (run.phase in needed && !needed[run.phase]) return false;
    if (run.phase === 'battle') startBattle(run);
    return heroStats(run).maxHp > 0 && Array.isArray(run.log) && Array.isArray(run.draftQueue);
  } catch {
    return false;
  }
}
