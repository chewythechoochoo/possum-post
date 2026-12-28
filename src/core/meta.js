// What lasts between routes: coins, upgrades, gear, characters, goals, the album, records and settings.

import { CHAPTERS, CHAPTER_BY_ID } from '../data/chapters.js';
import { UPGRADE_BY_ID, BIG_TIPS_PER_LEVEL } from '../data/upgrades.js';
import { CARRIERS } from '../data/carriers.js';
import { COMPANIONS, PARTY_PLACES } from '../data/companions.js';
import { GEAR, GEAR_SLOTS, MAX_STARS, gearMods } from '../data/gear.js';
import { GOALS } from '../data/goals.js';
import { STAMP_BY_ID } from '../data/stamps.js';
import { TRAINING } from '../data/training.js';
import { isValidRun, updateRun } from './run.js';

const META_KEY = 'possum-post/meta';
const RUN_KEY = 'possum-post/run';
const META_VERSION = 1;
const FIRST_CLEAR_COINS = 80;
const SPEEDS = [1, 2, 4];

export function defaultMeta() {
  return {
    v: META_VERSION,
    coins: 0,
    upgrades: {},
    gear: { owned: { cap: 1, satchel: 1 }, equipped: { hat: 'cap', bag: 'satchel', charm: null } },
    carrier: 'possum',
    party: ['snail', null], // who comes along; the second place has to be unlocked
    unlocked: { places: 1, companions: ['snail'], carriers: ['possum'], stamps: [] },
    goals: {}, // ids of the goals that have paid out
    cleared: {},
    best: {},
    album: {},
    stats: { runs: 0, clears: 0, days: 0, kills: 0, elites: 0, bosses: 0, fooled: 0, coins: 0 },
    settings: { sound: true, music: true, speed: 1, autoPlayDead: false, reducedMotion: false },
    seenTutorial: {},
  };
}

// ---------------------------------------------------------------- storage

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const count = (value, max = Infinity) => (Number.isFinite(value) && value > 0 ? Math.min(max, Math.floor(value)) : 0);

// Keeps the entries of a stored {id: number} record that still make sense.
function cleanCounts(stored, maxOf) {
  if (!isObject(stored)) return {};
  return Object.fromEntries(Object.entries(stored)
    .map(([id, value]) => [id, count(value, maxOf(id))])
    .filter(([, value]) => value > 0));
}

// Takes what is usable from stored data, whatever state it is in, and fills the rest with defaults.
function cleanMeta(stored) {
  const meta = defaultMeta();
  if (!isObject(stored)) return meta;

  meta.coins = count(stored.coins);
  meta.upgrades = cleanCounts(stored.upgrades, (id) => UPGRADE_BY_ID[id]?.costs.length ?? 0);
  Object.assign(meta.gear.owned, cleanCounts(stored.gear?.owned, (id) => (GEAR[id] ? MAX_STARS : 0)));
  for (const slot of GEAR_SLOTS) {
    const id = stored.gear?.equipped?.[slot];
    if (GEAR[id]?.slot === slot && meta.gear.owned[id]) meta.gear.equipped[slot] = id;
  }

  for (const { id } of CHAPTERS) {
    if (stored.cleared?.[id]) meta.cleared[id] = true;
  }
  meta.best = cleanCounts(stored.best, (id) => (CHAPTER_BY_ID[id] ? Infinity : 0));
  meta.album = cleanCounts(stored.album, (id) => (STAMP_BY_ID[id] ? 3 : 0));
  for (const key of Object.keys(meta.stats)) meta.stats[key] = count(stored.stats?.[key]);

  for (const [key, value] of Object.entries(meta.settings)) {
    if (typeof stored.settings?.[key] === typeof value) meta.settings[key] = stored.settings[key];
  }
  if (!SPEEDS.includes(meta.settings.speed)) meta.settings.speed = 1;
  if (isObject(stored.seenTutorial)) meta.seenTutorial = { ...stored.seenTutorial };

  for (const { id } of GOALS) if (stored.goals?.[id]) meta.goals[id] = true;
  const { unlocked } = meta;
  const known = (list, all) => (Array.isArray(list) ? list.filter((id) => Object.hasOwn(all, id)) : []);
  const add = (key, ids) => { unlocked[key] = [...new Set([...unlocked[key], ...ids])]; };
  add('companions', known(stored.unlocked?.companions ?? stored.companions, COMPANIONS)); // `companions` before goals existed
  add('carriers', known(stored.unlocked?.carriers, CARRIERS));
  add('stamps', known(stored.unlocked?.stamps, STAMP_BY_ID));
  unlocked.places = Math.min(PARTY_PLACES.length, Math.max(1, count(stored.unlocked?.places)));

  if (unlocked.carriers.includes(stored.carrier)) meta.carrier = stored.carrier;
  const party = Array.isArray(stored.party) ? stored.party : ['companion' in stored ? stored.companion : 'snail'];
  meta.party = PARTY_PLACES.map((_, i) => (
    i < unlocked.places && unlocked.companions.includes(party[i]) && party.indexOf(party[i]) === i ? party[i] : null));
  return meta;
}

function read(storage, key) {
  try {
    return JSON.parse(storage.getItem(key));
  } catch {
    return null;
  }
}

// False if the browser refused, for example in a private window. The game goes on without saving.
function write(storage, key, value) {
  try {
    storage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export const loadMeta = (storage) => cleanMeta(read(storage, META_KEY));
export const saveMeta = (storage, meta) => write(storage, META_KEY, meta);
export const saveRun = (storage, run) => write(storage, RUN_KEY, run);

export function loadRun(storage) {
  const run = updateRun(read(storage, RUN_KEY));
  return run && isValidRun(run) ? run : null;
}

export function clearRun(storage) {
  try {
    storage.removeItem(RUN_KEY);
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- the post office

// The price of the next level, or null when there is none.
export function upgradeCost(meta, id) {
  return UPGRADE_BY_ID[id]?.costs[meta.upgrades[id] ?? 0] ?? null;
}

export function buyUpgrade(meta, id) {
  const cost = upgradeCost(meta, id);
  if (cost === null) return { ok: false, reason: 'There is nothing left to improve here.' };
  if (meta.coins < cost) return { ok: false, reason: `This costs ${cost} coins. You have ${meta.coins}.` };
  meta.coins -= cost;
  meta.upgrades[id] = (meta.upgrades[id] ?? 0) + 1;
  return { ok: true, cost, level: meta.upgrades[id] };
}

// `id` may be null to leave the slot empty.
export function equip(meta, slot, id) {
  if (!GEAR_SLOTS.includes(slot)) return { ok: false, reason: 'There is no such hook in the locker.' };
  if (id !== null && (GEAR[id]?.slot !== slot || !meta.gear.owned[id])) {
    return { ok: false, reason: 'You do not have that.' };
  }
  meta.gear.equipped[slot] = id;
  return { ok: true };
}

// Takes a companion along or sends them home. When every place is taken, the one who joined first makes room.
export function togglePartner(meta, id) {
  if (!meta.unlocked.companions.includes(id)) return { ok: false, reason: 'They have not joined yet.' };
  const { places } = meta.unlocked;
  const others = meta.party.filter((friend) => friend && friend !== id);
  const joins = !meta.party.includes(id);
  const friends = joins ? [...others, id].slice(-places) : others;
  meta.party = PARTY_PLACES.map((_, i) => friends[i] ?? null);
  return { ok: true, joins };
}

export function setCarrier(meta, id) {
  if (!meta.unlocked.carriers.includes(id)) return { ok: false, reason: 'They do not work here yet.' };
  meta.carrier = id;
  return { ok: true };
}

export function isChapterOpen(meta, id) {
  return id === CHAPTERS[0].id || Boolean(meta.cleared[id - 1]);
}

// ---------------------------------------------------------------- goals

const NIGHT = CHAPTERS.find((c) => c.endless).id;

// How far along a rule is.
const MEASURES = {
  start: () => 0,
  chapter: (meta, value) => (meta.cleared[value] ? value : 0),
  album: (meta) => Object.keys(meta.album).length,
  gear: (meta) => Object.keys(meta.gear.owned).length,
  night: (meta) => meta.best[NIGHT] ?? 0,
};
for (const key of ['runs', 'clears', 'days', 'kills', 'elites', 'bosses', 'fooled']) MEASURES[key] = (meta) => meta.stats[key];

export function ruleProgress(meta, { kind, value }) {
  const have = Math.min(value, MEASURES[kind](meta, value));
  const steps = kind === 'chapter' ? { have: have ? 1 : 0, need: 1 } : { have, need: value };
  return { ...steps, done: have >= value };
}

const LISTS = { companion: 'companions', carrier: 'carriers', stamp: 'stamps' };

const isGranted = (meta, { id, reward }) => {
  if (reward.kind === 'coins') return Boolean(meta.goals[id]);
  if (reward.kind === 'place') return meta.unlocked.places >= reward.id;
  return meta.unlocked[LISTS[reward.kind]].includes(reward.id);
};

// Every goal with its progress, for the Goals page.
export const listGoals = (meta) => GOALS.map((goal) => {
  const done = isGranted(meta, goal);
  const progress = ruleProgress(meta, goal.rule);
  return { ...goal, ...progress, have: done ? progress.need : progress.have, done };
});

// Hands out the reward of every goal that has been met. Returns what is new as [{kind, id, name, amount}].
export function grantGoals(meta) {
  return GOALS.filter((goal) => !isGranted(meta, goal) && ruleProgress(meta, goal.rule).done).map((goal) => {
    const { name, reward } = goal;
    meta.goals[goal.id] = true;
    if (reward.kind === 'coins') meta.coins += reward.amount;
    else if (reward.kind === 'place') meta.unlocked.places = reward.id;
    else meta.unlocked[LISTS[reward.kind]].push(reward.id);
    return { ...reward, name };
  });
}

// ---------------------------------------------------------------- the end of a route

// Pays out a finished route. A run is only ever paid once: asking again returns the same receipt.
export function applyRunResult(meta, run) {
  if (run.receipt) return run.receipt;
  const won = run.result === 'win';
  const { chapterId, tally } = run;
  const firstClear = won && !meta.cleared[chapterId];
  const newBest = run.day > (meta.best[chapterId] ?? 0);

  const breakdown = payout(run, firstClear);
  const coins = breakdown.reduce((sum, line) => sum + line.amount, 0);
  meta.coins += coins;

  if (newBest) meta.best[chapterId] = run.day;
  for (const [id, rank] of Object.entries(run.collected)) {
    meta.album[id] = Math.max(meta.album[id] ?? 0, rank);
  }
  const { stats } = meta;
  stats.runs++;
  stats.clears += won ? 1 : 0;
  stats.days += tally.daysSurvived;
  stats.coins += coins;
  for (const key of ['kills', 'elites', 'bosses', 'fooled']) stats[key] += tally[key];

  const gear = run.gearDrops.map((id) => {
    meta.gear.owned[id] = Math.min(MAX_STARS, (meta.gear.owned[id] ?? 0) + 1);
    return { id, stars: meta.gear.owned[id] };
  });
  const unlocks = unlock(meta, firstClear ? chapterId : null);

  run.receipt = { coins, breakdown, unlocks, gear, newBest, firstClear };
  return run.receipt;
}

// The practice walk pays once, enough for a first upgrade. It leaves records and the album alone.
export function applyTraining(meta, run) {
  const breakdown = [];
  if (!meta.seenTutorial.paid) {
    const wages = payout(run, false).filter((line) => line.amount > 0);
    const earned = wages.reduce((sum, line) => sum + line.amount, 0);
    breakdown.push(...wages, { label: 'Training bonus', amount: TRAINING.pay - earned });
    meta.coins += TRAINING.pay;
    meta.seenTutorial.paid = true;
  }
  const coins = breakdown.length ? TRAINING.pay : 0;
  return { coins, breakdown, unlocks: [], gear: [], newBest: false, firstClear: false };
}

// Every line of the receipt. Tips and Digsby's share count for wages, not for coins found on the road.
function payout(run, firstClear) {
  const { earned } = run.tally;
  const first = firstClear ? FIRST_CLEAR_COINS : 0;
  const wages = earned.days + earned.fights + earned.elites + earned.bosses + first;
  const tips = (run.upgrades.bigTips ?? 0) * BIG_TIPS_PER_LEVEL;
  const share = run.party.reduce((sum, id) => sum + COMPANIONS[id].coinPct, 0);
  const box = gearMods(run.gear).coinPct ?? 0;
  const loan = run.result === 'win' ? (run.mods.loan ?? 0) : 0;
  return [
    { label: 'Daily wage', amount: earned.days },
    { label: 'Fight pay', amount: earned.fights },
    { label: 'Elite pay', amount: earned.elites },
    { label: 'Boss pay', amount: earned.bosses },
    { label: 'First delivery bonus', amount: first },
    { label: 'Big Tips', amount: Math.round(wages * tips) },
    { label: "Digsby's find", amount: Math.round(wages * share) },
    { label: 'From the strongbox', amount: Math.round(wages * box) },
    { label: 'Found on the way', amount: earned.found },
    { label: 'Spent on the way', amount: earned.spent },
    { label: 'Repaid by the tortoise', amount: loan },
  ].filter((line) => line.amount !== 0);
}

function unlock(meta, clearedChapter) {
  const unlocks = [];
  if (clearedChapter !== null) {
    meta.cleared[clearedChapter] = true;
    const next = CHAPTER_BY_ID[clearedChapter + 1];
    if (next) unlocks.push({ kind: 'chapter', id: next.id, name: next.name });
  }
  return [...unlocks, ...grantGoals(meta)];
}
