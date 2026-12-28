// The fight. Pure logic: battle.next() resolves one beat and returns what happened as a list of events.
// The rules are in docs/DESIGN.md section 3; the event shapes are in section 8.
//
// Words used here:
//   attack       a basic attack or a Special Delivery, once per hero beat. Tosses letters.
//   attack hit   any hit of an attack, combo or counter. Adds burn and feeds lifesteal.
//   letter       a small thrown hit. Adds no burn and feeds no lifesteal.
//
// The `hero` given to createBattle must already include its stamps (use computeHeroStats). The `stamps` list
// adds the effects that are not plain stats, and lets the engine take a confiscated stamp out of the stats.

import { CARRIERS } from '../data/carriers.js';
import { COMPANIONS } from '../data/companions.js';
import { gearMods } from '../data/gear.js';
import { COVERAGE_EVERY, FINISH_BELOW, LETTER_DAMAGE, STORM_EVERY, stampMods } from '../data/stamps.js';

export const HERO_BASE = CARRIERS.possum.base;

export const LEVEL_HP = 0.06;
export const LEVEL_ATK = 0.05;

const UPGRADE_STATS = {
  boots: { hpPct: 0.05 },
  arm: { atkPct: 0.04 },
  coat: { def: 1.5 },
};

// Stats that simply add up across base, upgrades, gear, stamps and run effects.
const ADDED_STATS = [
  'def', 'crit', 'critDmg', 'combo', 'counter', 'lifesteal',
  'zipGain', 'letterDmg', 'playDeadHeal', 'afterFightHeal',
];

const ZIP_FULL = 100;
const ZIP = { basic: 25, combo: 10, hurt: 8 };
const HIT = { special: 3, specialSplash: 1, combo: 0.6, counter: 0.7 };
const MAX_COMBO = 4;
const BURN = { damage: 0.09, max: 20 };
const FOOLED_DAMAGE = 1.5;
const OVERTIME = { after: 15, afterBoss: 25, atkPerRound: 0.2 };
const AUTO_SUCCESS = 0.65; // how often Auto Play Dead gets it right
const CHAIN_LIMIT = 3; // Chain Letter can at most triple a toss
// Overtime ends every real fight long before this. It only guards against impossible stat combinations.
const ROUND_CAP = 150;

const round1 = (n) => Math.round(n * 10) / 10;

/**
 * Final hero stats, the only place they are worked out.
 *
 * base      the carrier's own stats, CARRIERS[id].base
 * level     1 at the start of a route
 * upgrades  {boots, arm, coat} levels; other upgrades are ignored
 * gear      [{id, stars}] or meta.gear
 * stamps    [{id, rank}]
 * runMods   effects picked up on the route: hpPct, atkPct, defPct (shares, may be negative),
 *           and flat def, crit, critDmg, combo, counter, lifesteal, zipGain, letterDmg, playDeadHeal, afterFightHeal
 *
 * Levels, upgrades and gear add up as shares of the base. Stamps and run effects each multiply the result,
 * so "+30% ATK" on a stamp is 30% of what you have.
 */
export function computeHeroStats({
  base = HERO_BASE,
  level = 1,
  upgrades = {},
  gear = [],
  stamps = [],
  runMods = {},
} = {}) {
  const growth = { hpPct: LEVEL_HP * (level - 1), atkPct: LEVEL_ATK * (level - 1), ...zeroes(ADDED_STATS) };
  for (const [id, perLevel] of Object.entries(UPGRADE_STATS)) addInto(growth, perLevel, upgrades[id] ?? 0);
  addInto(growth, gearMods(gear));

  const fromStamps = stampMods(stamps);
  const share = (key) => (1 + growth[key]) * (1 + fromStamps[key]) * (1 + (runMods[key] ?? 0));

  const stats = {
    maxHp: Math.max(1, Math.round(base.maxHp * share('hpPct'))),
    atk: Math.max(1, round1(base.atk * share('atkPct'))),
  };
  for (const key of ADDED_STATS) {
    stats[key] = (base[key] ?? 0) + growth[key] + (fromStamps[key] ?? 0) + (runMods[key] ?? 0);
  }
  stats.def = round1(stats.def * (1 + (runMods.defPct ?? 0)));
  return stats;
}

// Effects of the carrier and the gear that are not hero stats. createBattle takes them as `extras`.
export function battleExtras({ carrier = 'possum', gear = [] } = {}) {
  const extras = { ...CARRIERS[carrier].mods };
  addInto(extras, gearMods(gear));
  for (const key of [...ADDED_STATS, 'hpPct', 'atkPct', 'coinPct']) delete extras[key];
  return extras;
}

const zeroes = (keys) => Object.fromEntries(keys.map((key) => [key, 0]));

function addInto(total, extra, times = 1) {
  for (const [key, value] of Object.entries(extra)) total[key] = (total[key] ?? 0) + value * times;
}

// The hero's stats after some stamps were taken away: `all` and `active` are stampMods of both lists.
function withoutTaken(hero, all, active) {
  const stats = { ...hero, atk: (hero.atk * (1 + active.atkPct)) / (1 + all.atkPct) };
  for (const key of ADDED_STATS) stats[key] = (hero[key] ?? 0) - (all[key] ?? 0) + (active[key] ?? 0);
  return stats;
}

export function createBattle({
  hero: heroStats,
  stamps = [],
  carrier = 'possum',
  party = [],
  extras = {},
  enemies,
  rng,
  isBoss = false,
  autoPlayDead = false,
  reviveAvailable = false,
  bonusCharges = 0,
}) {
  const modsOf = (list) => {
    const total = stampMods(list);
    addInto(total, extras);
    return total;
  };
  const allMods = modsOf(stamps);
  let mods = allMods;
  let stats = withoutTaken(heroStats, allMods, allMods);

  const { trick } = CARRIERS[carrier];
  const overtimeAfter = isBoss ? OVERTIME.afterBoss : OVERTIME.after;
  const startCharges = trick.charges + allMods.startCharges + bonusCharges;
  const maxCharges = Math.max(trick.max + allMods.maxCharges, startCharges);

  const state = {
    round: 0,
    over: false,
    result: null,
    hero: {
      hp: Math.min(heroStats.hp ?? heroStats.maxHp, heroStats.maxHp),
      maxHp: heroStats.maxHp,
      shield: 0,
      zip: Math.min(ZIP_FULL, allMods.startZip),
      charges: startCharges,
      maxCharges,
      playingDead: false,
      atkDebuff: 0,
      sting: 0,
    },
    carrier,
    party: party.map((id, i) => ({ uid: `c${i}`, id, name: COMPANIONS[id].name, stunned: false })),
    stink: 0, // how often Sid has lowered the enemies' attack
    enemies: enemies.map((spec, i) => ({
      uid: `e${i}`,
      id: spec.id,
      name: spec.name,
      role: spec.role,
      img: spec.img,
      hp: spec.hp,
      maxHp: spec.maxHp,
      shield: Math.round((spec.startShield ?? 0) * spec.maxHp),
      burn: 0,
      fooled: false,
      stunned: false,
      guard: false, // its shell is shut
      ice: spec.ice ?? 0, // hits until the ice breaks
      rage: 0, // how often its attack has gone up
      intent: 'normal',
      alive: true,
    })),
    confiscated: null,
    stats: { dealt: 0, taken: 0, healed: 0, fooledCount: 0, bySource: {} },
  };
  const { hero } = state;

  // Each foe pairs what the UI sees (`unit`) with its rules (`spec`) and private memory.
  const foes = state.enemies.map((unit, i) => ({
    unit,
    spec: enemies[i],
    blockedRound: -Infinity,
    fooledUntil: 0,
    returned: false,
  }));

  let events = [];
  let queue = [];
  let auto = autoPlayDead;
  let autoDecided = false;
  let revived = false;
  let firstHitDone = false;
  let postmortemReady = false;
  let confiscatedUntil = 0;
  let lifestealPool = 0;
  let stingPower = 0; // damage of one sting

  const emit = (t, data) => events.push({ t, ...data });
  const living = () => foes.filter((f) => f.unit.alive);
  const front = () => foes.find((f) => f.unit.alive);
  const settled = () => hero.hp <= 0 || !front();
  const isEvery = (n) => state.round % n === 0;

  // ------------------------------------------------------------ numbers

  const heroAtk = () => {
    const step = Math.max(0, ...enemies.map((spec) => spec.atkDebuff ?? 0));
    return stats.atk * (1 - step * hero.atkDebuff);
  };

  const foeAtk = (foe) => {
    const { spec, unit, returned } = foe;
    const overtime = Math.max(0, state.round - overtimeAfter) * OVERTIME.atkPerRound;
    const chorus = Math.max(0, ...living().map((other) => (other === foe ? 0 : other.spec.chorus ?? 0)));
    const stink = Math.max(0, ...party.map((id) => COMPANIONS[id].battle.stink ?? 0)) * state.stink;
    return spec.atk * (1 + (returned ? spec.returnAtk : 0)) * (1 + (spec.ramp ?? 0) * unit.rage)
      * (1 + overtime) * (1 + chorus) * (1 - stink);
  };

  const variance = () => 0.92 + rng.next() * 0.16;
  const afterDefence = (raw, def, takenMult) => Math.max(1, Math.round(((raw * 100) / (100 + def * 3)) * takenMult));
  const foeTakes = ({ unit, spec }) => (unit.fooled ? FOOLED_DAMAGE : 1) * (unit.guard ? spec.guardMult : 1);
  const burnTickDamage = (foe) =>
    Math.max(1, Math.round(foe.unit.burn * BURN.damage * heroAtk() * (1 + mods.burnDmg) * foeTakes(foe)));

  // ------------------------------------------------------------ changing values

  // Shield first, then HP. Returns what was really removed, without overkill.
  function wound(target, dmg) {
    const blocked = Math.min(target.shield, dmg);
    const hpLost = Math.min(target.hp, dmg - blocked);
    target.shield -= blocked;
    target.hp -= hpLost;
    return { blocked, lost: blocked + hpLost };
  }

  function woundFoe(foe, dmg, source) {
    const result = wound(foe.unit, dmg);
    state.stats.dealt += result.lost;
    state.stats.bySource[source] = (state.stats.bySource[source] ?? 0) + result.lost;
    return result;
  }

  function woundHero(dmg, throughShield = false) {
    const { shield } = hero;
    if (throughShield) hero.shield = 0;
    const result = wound(hero, dmg);
    if (throughShield) hero.shield = shield;
    state.stats.taken += result.lost;
    return result;
  }

  function healHero(amount, source) {
    const curse = Math.max(0, ...living().map((f) => f.spec.healCurse ?? 0));
    const healed = Math.min(hero.maxHp - hero.hp, Math.round(amount * (1 - curse)));
    if (healed <= 0) return;
    hero.hp += healed;
    state.stats.healed += healed;
    emit('heal', { to: 'hero', amount: healed, hp: hero.hp, source });
  }

  function healFoe({ unit }, amount) {
    const healed = Math.min(unit.maxHp - unit.hp, Math.round(amount));
    if (healed <= 0) return;
    unit.hp += healed;
    emit('heal', { to: unit.uid, amount: healed, hp: unit.hp, source: 'trait' });
  }

  // A word over an enemy whose trait has just done something.
  const announce = (unit, text) => emit('trait', { who: unit.uid, text });

  // `to` is 'hero' or an enemy uid. Shields add up to at most max HP.
  function addShield(target, to, share, source) {
    const amount = Math.min(target.maxHp - target.shield, Math.round(target.maxHp * share));
    if (amount <= 0) return;
    target.shield += amount;
    emit('shield', { to, amount, shield: target.shield, source });
  }

  function addBurn({ unit }, stacks) {
    const next = Math.min(BURN.max, unit.burn + stacks);
    if (!unit.alive || next === unit.burn) return;
    unit.burn = next;
    emit('burn', { to: unit.uid, stacks: next });
  }

  function setZip(value) {
    const next = Math.min(ZIP_FULL, value);
    if (next === hero.zip) return;
    hero.zip = next;
    emit('zip', { value: next });
  }

  const gainZip = (amount) => setZip(hero.zip + Math.round(amount * (1 + stats.zipGain)));

  function setCharges(value) {
    hero.charges = value;
    emit('charge', { value, max: hero.maxCharges });
  }

  function stun(unit, who) {
    unit.stunned = true;
    emit('stun', { who });
  }

  // True if the unit had to sit this turn out.
  function skipsTurn(unit, who, reason) {
    if (!unit.stunned) return false;
    unit.stunned = false;
    emit('skip', { who, reason });
    return true;
  }

  // ------------------------------------------------------------ falling

  function checkFoe(foe) {
    const { unit, spec } = foe;
    if (unit.hp > 0) return;
    if (spec.returnHp && !foe.returned) {
      foe.returned = true;
      unit.hp = Math.round(unit.maxHp * spec.returnHp);
      emit('revive', { who: unit.uid, hp: unit.hp });
      return;
    }
    unit.alive = false;
    emit('death', { who: unit.uid });
    if (mods.burnSpread) living().forEach((other) => addBurn(other, unit.burn));
    if (spec.burst) burst(foe);
  }

  // One last hit from something that has already lost. It never takes the last point of health.
  function burst(foe) {
    const share = hero.playingDead ? trick.normalDamage : 1;
    const full = afterDefence(foeAtk(foe) * foe.spec.burst * variance(), stats.def, (1 - mods.dmgReduction) * share);
    const dmg = Math.min(full, hero.shield + hero.hp - 1);
    if (share === 0 || dmg <= 0) return;
    woundHero(dmg);
    emit('blast', { who: foe.unit.uid, to: 'hero', dmg, hp: hero.hp, shield: hero.shield });
  }

  function checkHero() {
    if (hero.hp > 0) return;
    if (mods.reviveHp && reviveAvailable && !revived) {
      revived = true;
      hero.hp = Math.round(hero.maxHp * mods.reviveHp);
      emit('revive', { who: 'hero', hp: hero.hp });
      return;
    }
    emit('death', { who: 'hero' });
  }

  function end(result) {
    state.over = true;
    state.result = result;
    emit('end', { result });
  }

  // ------------------------------------------------------------ hits on enemies

  function avoids(foe) {
    const { spec } = foe;
    if (spec.blockEvery && state.round - foe.blockedRound >= spec.blockEvery) {
      foe.blockedRound = state.round;
      return 'block';
    }
    return spec.dodge && rng.chance(spec.dodge) ? 'dodge' : null;
  }

  // One hit by the hero or companion. Returns false if it was dodged or blocked.
  function strike(foe, { who = 'hero', kind, mult, bonus = 0, crit = 0, attackHit = false }) {
    const { unit, spec } = foe;
    const reason = avoids(foe);
    if (reason) {
      emit('miss', { who, to: unit.uid, reason });
      return false;
    }

    const opens = !firstHitDone && mods.firstHit > 0 && (kind === 'basic' || kind === 'special');
    if (opens) firstHitDone = true;
    const lucky = rng.chance(crit) || opens;
    const isCrit = lucky && !spec.critProof;
    if (lucky && spec.critProof) announce(unit, 'Objection');
    const own = who === 'hero'
      ? (hero.shield > 0 ? mods.shieldedDmg : 0) + (unit.hp < unit.maxHp * FINISH_BELOW ? mods.finisher : 0)
      : mods.friendDmg;
    const bonuses = bonus + (opens ? mods.firstHit : 0) + own;
    const raw = heroAtk() * mult * (1 + bonuses) * variance() * (isCrit ? stats.critDmg : 1);
    const dmg = afterDefence(raw, spec.def, foeTakes(foe) * (unit.ice > 0 ? spec.iceMult : 1));
    if (unit.ice > 0) {
      unit.ice--;
      emit('crack', { who: unit.uid, left: unit.ice });
    }

    let lost = land(foe, who, kind, dmg, isCrit);
    if (attackHit) addBurn(foe, mods.burn);
    if (isCrit && mods.critEcho && unit.alive) {
      lost += land(foe, who, kind, Math.max(1, Math.round(dmg * mods.critEcho)), false);
    }
    if (attackHit) lifestealPool += lost;
    if (spec.reflect && unit.alive && (kind === 'basic' || kind === 'combo')) reflect(spec, lost);
    return true;
  }

  function land(foe, who, kind, dmg, crit) {
    const { unit } = foe;
    const { blocked, lost } = woundFoe(foe, dmg, kind);
    emit('hit', { who, to: unit.uid, kind, dmg, crit, blocked, hp: unit.hp, shield: unit.shield });
    checkFoe(foe);
    return lost;
  }

  function reflect(spec, lost) {
    const dmg = Math.max(1, Math.round(lost * spec.reflect));
    woundHero(dmg);
    emit('reflect', { to: 'hero', dmg, hp: hero.hp, shield: hero.shield });
    checkHero();
  }

  function takeLifesteal() {
    if (lifestealPool > 0 && hero.hp > 0) healHero(lifestealPool * stats.lifesteal, 'lifesteal');
    lifestealPool = 0;
  }

  // Letters go to the front enemy, or each to a random one.
  function tossLetters(count, atRandom) {
    if (count <= 0 || settled()) return;
    let total = count;
    for (let i = 0; mods.letterChain && i < total && total < count * CHAIN_LIMIT; i++) {
      if (rng.chance(mods.letterChain)) total++;
    }
    const aim = () => (atRandom ? rng.pick(living()) : front());
    const targets = Array.from({ length: total }, aim);
    emit('act', { who: 'hero', kind: 'letter', to: targets[0].unit.uid, count: total });
    for (const target of targets) {
      if (settled()) return;
      strike(target.unit.alive ? target : aim(), {
        kind: 'letter',
        mult: LETTER_DAMAGE,
        bonus: stats.letterDmg,
        crit: mods.lettersCrit ? stats.crit + mods.letterCrit : 0,
      });
    }
  }

  function comboHit() {
    const target = front();
    emit('act', { who: 'hero', kind: 'combo', to: target.unit.uid, count: 1 });
    strike(target, { kind: 'combo', mult: HIT.combo, bonus: mods.comboDmg, crit: stats.crit, attackHit: true });
    gainZip(ZIP.combo + mods.comboZip);
  }

  function counter(foe) {
    emit('act', { who: 'hero', kind: 'counter', to: foe.unit.uid, count: 1 });
    strike(foe, { kind: 'counter', mult: HIT.counter, crit: stats.crit, attackHit: true });
    takeLifesteal();
  }

  // ------------------------------------------------------------ beats

  function roundBeat() {
    state.round++;
    autoDecided = false;
    const intents = {};
    for (const foe of living()) intents[foe.unit.uid] = foe.unit.intent = intentOf(foe);
    emit('round', { n: state.round, overtime: state.round > overtimeAfter, intents });

    if (state.round === 1) {
      addShield(hero, 'hero', mods.startShield, 'bubblewrap');
      foes.forEach((foe) => addBurn(foe, mods.startBurn));
    }
    for (const { unit, spec } of living()) {
      if (!spec.guardEvery) continue;
      unit.guard = isEvery(spec.guardEvery);
      emit('guard', { who: unit.uid, on: unit.guard });
    }
    tickSting();
    if (settled()) return;
    living().forEach(tickBurn);
    if (settled()) return;

    healHero(hero.maxHp * mods.regen, 'soup');
    healHero(hero.maxHp * mods.burnHeal * living().filter(({ unit }) => unit.burn > 0).length, 'warmhands');
    if (isEvery(COVERAGE_EVERY)) addShield(hero, 'hero', mods.coverShield, 'coverage');
    tossLetters(mods.bulkLetters, true);
    if (isEvery(STORM_EVERY)) tossLetters(mods.stormLetters, true);
    if (settled()) return;

    if (isEvery(mods.chargeEvery || trick.every) && hero.charges < hero.maxCharges) setCharges(hero.charges + 1);
    for (const { unit, spec } of living()) {
      if (unit.intent === 'heavy') emit('telegraph', { who: unit.uid, name: spec.heavyName });
    }
  }

  // Stings work like burn, but on the hero.
  function tickSting() {
    if (hero.sting === 0) return;
    const dmg = Math.max(1, Math.round(hero.sting * stingPower));
    hero.sting--;
    woundHero(dmg);
    emit('stingTick', { to: 'hero', dmg, hp: hero.hp, shield: hero.shield, stacks: hero.sting });
    checkHero();
  }

  function tickBurn(foe) {
    const { unit } = foe;
    const ticks = 1 + mods.extraBurnTicks;
    for (let i = 1; i <= ticks && unit.alive && unit.burn > 0; i++) {
      const dmg = burnTickDamage(foe);
      if (i === ticks) unit.burn--;
      woundFoe(foe, dmg, 'burn');
      emit('burnTick', { to: unit.uid, dmg, hp: unit.hp, shield: unit.shield, stacks: unit.burn });
      checkFoe(foe);
    }
  }

  function heroBeat() {
    const isSpecial = hero.zip >= ZIP_FULL;
    const bonus = postmortemReady ? mods.postmortem : 0;
    const landed = isSpecial ? specialDelivery(bonus) : basicAttack(bonus);
    if (landed) postmortemReady = false;
    tossLetters(mods.letters, false);

    if (isSpecial) {
      if (mods.specialCombo && !settled()) comboHit();
    } else {
      let chance = stats.combo;
      for (let i = 0; i < MAX_COMBO && !settled() && rng.chance(chance); i++) {
        comboHit();
        chance /= 2;
      }
    }
    takeLifesteal();
  }

  function basicAttack(bonus) {
    const target = front();
    emit('act', { who: 'hero', kind: 'basic', to: target.unit.uid, count: 1 });
    const landed = strike(target, { kind: 'basic', mult: 1, bonus, crit: stats.crit, attackHit: true });
    gainZip(ZIP.basic);
    return landed;
  }

  function specialDelivery(bonus) {
    const targets = living();
    emit('act', { who: 'hero', kind: 'special', to: targets[0].unit.uid, count: targets.length });
    setZip(mods.zipRefund);
    let landed = false;
    targets.forEach((target, i) => {
      const hit = strike(target, {
        kind: 'special',
        mult: i === 0 ? HIT.special : HIT.specialSplash,
        bonus: bonus + mods.specialDmg,
        crit: stats.crit,
        attackHit: true,
      });
      landed ||= hit;
    });
    if (mods.burnBlast) living().forEach(explodeBurn);
    return landed;
  }

  function explodeBurn(foe) {
    const { unit } = foe;
    if (unit.burn === 0) return;
    const dmg = Math.max(1, Math.round(burnTickDamage(foe) * mods.burnBlast));
    woundFoe(foe, dmg, 'explode');
    emit('explode', { to: unit.uid, dmg, hp: unit.hp, shield: unit.shield });
    checkFoe(foe);
  }

  function companionBeat(friend) {
    if (skipsTurn(friend, friend.uid, 'chill')) return;
    const { uid: who } = friend;
    const {
      hit, pins, pinHit, burn, shield, shieldEvery, stunEvery, stunEveryBoss, heal, healEvery, zip, slam, slamEvery, stinkMax,
    } = COMPANIONS[friend.id].battle;
    const lunge = (target, mult) => {
      emit('act', { who, kind: 'companion', to: target.unit.uid, count: 1 });
      return strike(target, { who, kind: 'companion', mult });
    };

    if (pins) {
      const targets = Array.from({ length: pins }, () => rng.pick(living()));
      emit('act', { who, kind: 'pin', to: targets[0].unit.uid, count: pins });
      for (const target of targets) {
        if (settled()) return;
        strike(target.unit.alive ? target : rng.pick(living()), { who, kind: 'pin', mult: pinHit });
      }
    }
    if (hit) {
      const target = front();
      if (lunge(target, hit) && burn) addBurn(target, burn);
    }
    if (slam && isEvery(slamEvery)) lunge(living().reduce((most, foe) => (foe.unit.hp > most.unit.hp ? foe : most)), slam);
    if (shield && isEvery(shieldEvery)) addShield(hero, 'hero', shield, 'companion');
    if (heal && isEvery(healEvery)) healHero(hero.maxHp * heal, 'companion');
    if (zip) gainZip(zip);
    if (settled()) return;
    if (stinkMax && state.stink < stinkMax) {
      state.stink++;
      emit('debuff', { to: 'foes', stat: 'atk', stacks: state.stink });
    }
    if (stunEvery && isEvery(isBoss ? stunEveryBoss : stunEvery)) {
      const target = living().find(({ unit }) => !unit.stunned && !(isBoss && unit.intent === 'heavy'));
      if (target) stun(target.unit, target.unit.uid);
    }
  }

  // ------------------------------------------------------------ enemy turns

  function traitReady({ spec: { trait } }) {
    if (!trait || state.round < trait.first || (state.round - trait.first) % trait.every !== 0) return false;
    if (trait.kind === 'confiscate') return stamps.length > 0 && !state.confiscated;
    if (trait.kind === 'chill') return state.party.some((friend) => !friend.stunned);
    if (trait.kind === 'complaint') return hero.zip > 0;
    if (trait.kind === 'ink') return hero.charges > 0;
    return true;
  }

  function intentOf(foe) {
    if (foe.unit.stunned) return 'normal';
    if (foe.spec.heavyEvery && isEvery(foe.spec.heavyEvery)) return 'heavy';
    return traitReady(foe) ? 'trait' : 'normal';
  }

  function enemyBeat(foe) {
    const { unit, spec } = foe;
    if (!unit.alive) return; // fell between turns
    decideAutoPlayDead();
    if (!unit.alive || settled()) return;
    const { intent } = unit;
    if (intent === 'heavy') unit.intent = 'normal'; // the warning is over once its turn has come
    if (skipsTurn(unit, unit.uid, unit.fooled && mods.fooledSkip ? 'fooled' : 'stun')) return;
    if (spec.slow && !isEvery(spec.slow)) {
      emit('skip', { who: unit.uid, reason: 'slow' });
      return;
    }
    if (spec.healPerTurn) healFoe(foe, unit.maxHp * spec.healPerTurn);

    // A trait takes the place of a normal attack, but never of a heavy one.
    const usesTrait = traitReady(foe);
    if (usesTrait) useTrait(foe);
    if (intent === 'heavy') heavyAttack(foe);
    else if (!usesTrait) normalAttack(foe);
    if (spec.chorus && unit.alive && hero.hp > 0 && living().length > 1) announce(unit, 'Others hit harder');
    if (spec.ramp && unit.alive && hero.hp > 0) {
      unit.rage++;
      emit('trait', { who: unit.uid, text: 'Attack up', rage: unit.rage });
    }
  }

  function useTrait({ unit, spec: { trait } }) {
    if (trait.kind === 'bath') addShield(unit, unit.uid, trait.shield, 'bath');
    if (trait.kind === 'chill') {
      const friend = rng.pick(state.party.filter(({ stunned }) => !stunned));
      stun(friend, friend.uid);
    }
    if (trait.kind === 'complaint') {
      announce(unit, 'Complaint filed');
      setZip(0);
    }
    if (trait.kind === 'ink') {
      announce(unit, 'Inked');
      setCharges(hero.charges - 1);
    }
    if (trait.kind === 'confiscate') {
      state.confiscated = rng.pick(stamps).id;
      confiscatedUntil = state.round + trait.rounds;
      emit('confiscate', { who: unit.uid, stampId: state.confiscated, rounds: trait.rounds });
      refreshStamps();
    }
  }

  // Max HP and max charges keep their value while a stamp is confiscated.
  function refreshStamps() {
    mods = modsOf(stamps.filter((s) => s.id !== state.confiscated));
    stats = withoutTaken(heroStats, allMods, mods);
  }

  function heavyAttack(foe) {
    const { unit, spec } = foe;
    emit('act', { who: unit.uid, kind: 'heavy', to: 'hero', count: 1 });
    if (!hero.playingDead) {
      hitHero(foe, 'heavy', spec.heavyMult);
      return;
    }
    emit('miss', { who: unit.uid, to: 'hero', reason: 'playdead' });
    if (spec.unfoolable) announce(unit, 'Seen it before');
    else {
      unit.fooled = true;
      foe.fooledUntil = state.round + 1;
      state.stats.fooledCount++;
      postmortemReady = true;
      emit('fooled', { who: unit.uid });
    }
    if (trick.bounce) strike(foe, { kind: 'bounce', mult: trick.bounce, crit: stats.crit });
    if (mods.fooledSkip && unit.fooled && unit.alive) stun(unit, unit.uid);
  }

  function normalAttack(foe) {
    const { unit, spec } = foe;
    const enraged = spec.enrageBelow && unit.hp < unit.maxHp * spec.enrageBelow;
    const hits = enraged ? spec.enrageHits : (spec.hits ?? 1);
    const kind = hits > 1 ? 'multi' : 'basic';
    emit('act', { who: unit.uid, kind, to: 'hero', count: hits });
    let countered = false;
    for (let i = 0; i < hits && unit.alive && hero.hp > 0; i++) {
      countered = hitHero(foe, kind, spec.hitMult ?? 1, !countered) || countered;
    }
  }

  // Returns true if the hero countered.
  function hitHero(foe, kind, mult, mayCounter = true) {
    const { unit, spec } = foe;
    if (hero.playingDead && trick.normalDamage === 0) {
      emit('miss', { who: unit.uid, to: 'hero', reason: 'playdead' });
      return false;
    }
    let takenMult = 1 - mods.dmgReduction;
    if (hero.playingDead) takenMult *= trick.normalDamage;
    if (unit.burn > 0) takenMult *= 1 - mods.burnWeaken;

    const dmg = afterDefence(foeAtk(foe) * mult * variance(), stats.def, takenMult);
    const { blocked, lost } = woundHero(dmg, spec.pierce);
    emit('hit', { who: unit.uid, to: 'hero', kind, dmg, crit: false, blocked, hp: hero.hp, shield: hero.shield });
    checkHero();
    if (hero.hp <= 0) return false;

    gainZip(ZIP.hurt);
    if (spec.sting && hero.sting < spec.stingMax) {
      stingPower = Math.max(stingPower, spec.atk * spec.stingDmg);
      hero.sting = Math.min(spec.stingMax, hero.sting + spec.sting);
      emit('sting', { stacks: hero.sting });
    }
    if (mods.thorns) {
      const back = Math.max(1, Math.round(dmg * mods.thorns * foeTakes(foe)));
      woundFoe(foe, back, 'thorns');
      emit('reflect', { to: unit.uid, dmg: back, hp: unit.hp, shield: unit.shield });
      checkFoe(foe);
      if (!unit.alive) return false;
    }
    if (spec.leech) healFoe(foe, lost * spec.leech);
    if (spec.atkDebuff && hero.atkDebuff < spec.atkDebuffMax) {
      hero.atkDebuff++;
      emit('debuff', { to: 'hero', stat: 'atk', stacks: hero.atkDebuff });
    }
    if (!mayCounter || !rng.chance(stats.counter)) return false;
    counter(foe);
    return true;
  }

  // ------------------------------------------------------------ Play Dead

  const canPlayDead = () => !state.over && !hero.playingDead && hero.charges > 0;

  function lieDown() {
    hero.playingDead = true;
    emit('playdead', { on: true });
    setCharges(hero.charges - 1);
    healHero(hero.maxHp * (trick.heal + stats.playDeadHeal), 'playdead');
    addShield(hero, 'hero', trick.shield, 'playdead');
    if (trick.zip) gainZip(trick.zip);
    tossLetters(mods.trickLetters, true);
  }

  // One try per round, just before the enemies move.
  function decideAutoPlayDead() {
    if (autoDecided) return;
    autoDecided = true;
    const heavyComing = living().some(({ unit }) => unit.intent === 'heavy' && !unit.stunned);
    if (auto && heavyComing && canPlayDead() && rng.chance(AUTO_SUCCESS)) lieDown();
  }

  // ------------------------------------------------------------ running the fight

  function closeRound() {
    if (hero.playingDead) {
      hero.playingDead = false;
      emit('playdead', { on: false });
    }
    for (const { unit, fooledUntil } of living()) {
      if (unit.fooled && fooledUntil <= state.round) {
        unit.fooled = false;
        emit('unfooled', { who: unit.uid });
      }
    }
    if (state.confiscated && confiscatedUntil <= state.round) {
      const stampId = state.confiscated;
      state.confiscated = null;
      refreshStamps();
      emit('restore', { stampId });
    }
    if (state.round >= ROUND_CAP) {
      const foeHp = living().reduce((sum, { unit }) => sum + unit.hp / unit.maxHp, 0) / living().length;
      end(hero.hp / hero.maxHp >= foeHp ? 'win' : 'lose');
    }
  }

  function runBeat() {
    const actor = queue.shift();
    if (!actor) {
      queue = [heroBeat, ...state.party.map((friend) => () => companionBeat(friend)), ...foes];
      roundBeat();
    } else if (typeof actor === 'function') actor();
    else enemyBeat(actor);

    if (hero.hp <= 0) return end('lose');
    if (!front()) return end('win');
    queue = queue.filter((next) => typeof next === 'function' || next.unit.alive);
    if (queue.length === 0) closeRound();
  }

  return {
    state,
    next() {
      events = [];
      while (events.length === 0 && !state.over) runBeat();
      return events;
    },
    canPlayDead,
    playDead() {
      events = [];
      if (canPlayDead()) {
        lieDown();
        if (!front()) end('win');
      }
      return events;
    },
    setAutoPlayDead(on) {
      auto = on;
    },
    get revived() {
      return revived;
    },
  };
}
