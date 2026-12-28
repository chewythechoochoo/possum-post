// The 36 stamps, the six families and their set bonuses. Six stamps have an `unlock` goal and join the draft once it is met.
//
// Every stamp has `values` (rank 1 to 3), `desc(rank)` for the player and `mods(rank)` for the engine.
// Both are built from the same value, so the text cannot drift from the rules.
// `stampMods(stamps)` adds everything up into one flat bag of numbers, which battle.js reads.

export const LETTER_DAMAGE = 0.3; // of hero ATK
export const STORM_EVERY = 3; // rounds
export const COVERAGE_EVERY = 4; // rounds
export const COVERAGE_DAMAGE = 0.25;
export const GLASS_HP = -0.15;
export const FINISH_BELOW = 0.35; // share of an enemy's health

export const RARITIES = {
  standard: { id: 'standard', label: 'Standard', weight: 68 },
  priority: { id: 'priority', label: 'Priority', weight: 27 },
  golden: { id: 'golden', label: 'Golden', weight: 5 },
};

const pct = (n) => `${Math.round(n * 1000) / 10}%`;
const letters = (n) => (n === 1 ? '1 letter' : `${n} letters`);

const EVERY_STAT = {
  // Hero stats, applied by computeHeroStats.
  hpPct: 0,
  atkPct: 0,
  def: 0,
  crit: 0,
  critDmg: 0,
  combo: 0,
  counter: 0,
  lifesteal: 0,
  zipGain: 0,
  letterDmg: 0,
  playDeadHeal: 0,
  // Everything else is read by the battle engine.
  letters: 0,
  bulkLetters: 0,
  stormLetters: 0,
  lettersCrit: 0,
  letterCrit: 0,
  comboDmg: 0,
  specialDmg: 0,
  zipRefund: 0,
  specialCombo: 0,
  firstHit: 0,
  critEcho: 0,
  startShield: 0,
  regen: 0,
  coverShield: 0,
  shieldedDmg: 0,
  burn: 0,
  burnDmg: 0,
  startBurn: 0,
  burnSpread: 0,
  burnWeaken: 0,
  burnBlast: 0,
  extraBurnTicks: 0,
  postmortem: 0,
  startCharges: 0,
  maxCharges: 0,
  chargeEvery: 0,
  reviveHp: 0,
  startZip: 0,
  dmgReduction: 0,
  fooledSkip: 0,
  letterChain: 0,
  comboZip: 0,
  finisher: 0,
  thorns: 0,
  burnHeal: 0,
  trickLetters: 0,
  friendDmg: 0, // gear only
};

const family = (id, label, color, two, four) => ({
  id,
  label,
  color,
  two: two.text,
  four: four.text,
  mods: { two: two.mods, four: four.mods },
});

const AIR_DMG = 0.5;
const EXPRESS_COMBO = 0.15;
const EXPRESS_ZIP = 50;
const FRAGILE_CRIT = 0.1;
const FRAGILE_DMG = 0.5;
const INSURED_HP = 0.06;
const INSURED_GUARD = 0.08;

export const FAMILIES = {
  airmail: family(
    'airmail', 'Air Mail', '#6FB3D9',
    { text: '+1 letter per attack', mods: { letters: 1 } },
    { text: `Letters deal +${pct(AIR_DMG)} damage`, mods: { letterDmg: AIR_DMG } },
  ),
  express: family(
    'express', 'Express', '#E4574C',
    { text: `+${pct(EXPRESS_COMBO)} combo chance`, mods: { combo: EXPRESS_COMBO } },
    { text: `Start fights with your zip ${EXPRESS_ZIP}% full`, mods: { startZip: EXPRESS_ZIP } },
  ),
  fragile: family(
    'fragile', 'Fragile', '#F09AAE',
    { text: `+${pct(FRAGILE_CRIT)} crit chance`, mods: { crit: FRAGILE_CRIT } },
    { text: `+${pct(FRAGILE_DMG)} crit damage`, mods: { critDmg: FRAGILE_DMG } },
  ),
  insured: family(
    'insured', 'Insured', '#7DB08A',
    { text: `+${pct(INSURED_HP)} max health`, mods: { hpPct: INSURED_HP } },
    { text: `Take ${pct(INSURED_GUARD)} less damage`, mods: { dmgReduction: INSURED_GUARD } },
  ),
  waxseal: family(
    'waxseal', 'Hot Wax', '#EE9B45',
    { text: '+1 burn per attack', mods: { burn: 1 } },
    { text: 'Burn hurts twice a round, but still fades by only one', mods: { extraBurnTicks: 1 } },
  ),
  deadletter: family(
    'deadletter', 'Dead Letter', '#9C8CC4',
    { text: '+1 Play Dead use at the start of a fight', mods: { startCharges: 1 } },
    { text: 'Fooled enemies also skip their next turn', mods: { fooledSkip: 1 } },
  ),
};

const stamp = (id, name, familyId, rarity, values, describe, toMods, unlock = null) => ({
  id,
  name,
  family: familyId,
  rarity,
  values,
  desc: (rank) => describe(values[rank - 1]),
  mods: (rank) => toMods(values[rank - 1]),
  unlock,
});

export const STAMPS = [
  // Air Mail
  stamp('papercut', 'Paper Cut', 'airmail', 'standard', [1, 2, 3],
    (n) => `Each time you attack, you also toss ${letters(n)}, worth ${pct(LETTER_DAMAGE)} of a normal hit${n === 1 ? '' : ' each'}.`,
    (n) => ({ letters: n })),
  stamp('tailwind', 'Tailwind', 'airmail', 'standard', [0.3, 0.6, 0.9],
    (v) => `Letters deal +${pct(v)} damage.`,
    (v) => ({ letterDmg: v })),
  stamp('bulkmail', 'Bulk Mail', 'airmail', 'priority', [2, 3, 4],
    (n) => `Every round, toss ${letters(n)} at random enemies.`,
    (n) => ({ bulkLetters: n })),
  stamp('window', 'Window Envelope', 'airmail', 'priority', [0.1, 0.2, 0.3],
    (v) => `Letters can crit, with +${pct(v)} crit chance.`,
    (v) => ({ lettersCrit: 1, letterCrit: v })),
  stamp('mailstorm', 'Mail Storm', 'airmail', 'golden', [8, 10, 12],
    (n) => `Every ${STORM_EVERY}rd round, ${letters(n)} rain on random enemies.`,
    (n) => ({ stormLetters: n })),
  stamp('chainletter', 'Chain Letter', 'airmail', 'priority', [0.2, 0.32, 0.44],
    (v) => `Each letter has a ${pct(v)} chance to bring another one.`,
    (v) => ({ letterChain: v }),
    { kind: 'album', value: 24, text: 'Collect 24 different stamps' }),

  // Express
  stamp('doubleknock', 'Double Knock', 'express', 'standard', [0.16, 0.28, 0.4],
    (v) => `+${pct(v)} combo chance.`,
    (v) => ({ combo: v })),
  stamp('rushhour', 'Rush Hour', 'express', 'standard', [0.4, 0.75, 1.1],
    (v) => `Gain +${pct(v)} zip.`,
    (v) => ({ zipGain: v })),
  stamp('seconddelivery', 'Second Delivery', 'express', 'priority', [0.6, 1.2, 1.8],
    (v) => `Combo hits deal +${pct(v)} damage.`,
    (v) => ({ comboDmg: v })),
  stamp('signature', 'Signature Required', 'express', 'priority', [0.7, 1.3, 1.9],
    (v) => `Special Delivery deals +${pct(v)} damage.`,
    (v) => ({ specialDmg: v })),
  stamp('sameday', 'Same-Day Service', 'express', 'golden', [35, 45, 55],
    (v) => `Special Delivery leaves your zip ${v}% full and is always followed by a combo hit.`,
    (v) => ({ zipRefund: v, specialCombo: 1 })),
  stamp('tracked', 'Tracked Parcel', 'express', 'standard', [15, 25, 35],
    (v) => `Each combo hit fills your zip by an extra ${v}%.`,
    (v) => ({ comboZip: v }),
    { kind: 'runs', value: 3, text: 'Finish 3 routes, won or lost' }),

  // Fragile
  stamp('corners', 'Sharp Corners', 'fragile', 'standard', [0.12, 0.2, 0.28],
    (v) => `+${pct(v)} crit chance.`,
    (v) => ({ crit: v })),
  stamp('roughly', 'Handle Roughly', 'fragile', 'standard', [0.5, 0.9, 1.3],
    (v) => `+${pct(v)} crit damage.`,
    (v) => ({ critDmg: v })),
  stamp('glass', 'Glass Envelope', 'fragile', 'priority', [0.3, 0.5, 0.7],
    (v) => `+${pct(v)} attack, but ${pct(GLASS_HP)} max health.`,
    (v) => ({ atkPct: v, hpPct: GLASS_HP })),
  stamp('thissideup', 'This Side Up', 'fragile', 'priority', [1, 1.75, 2.5],
    (v) => `The first attack to land each fight always crits and deals +${pct(v)} damage.`,
    (v) => ({ firstHit: v })),
  stamp('shatter', 'Shatterproof, Allegedly', 'fragile', 'golden', [0.5, 0.75, 1],
    (v) => `Crits strike again for ${pct(v)} of their damage.`,
    (v) => ({ critEcho: v })),
  stamp('fingers', 'Mind Your Fingers', 'fragile', 'standard', [0.4, 0.7, 1],
    (v) => `Your hits deal +${pct(v)} damage to enemies below ${pct(FINISH_BELOW)} health.`,
    (v) => ({ finisher: v }),
    { kind: 'kills', value: 25, text: 'Defeat 25 enemies in total' }),

  // Insured
  stamp('bubblewrap', 'Bubble Wrap', 'insured', 'standard', [0.08, 0.13, 0.18],
    (v) => `Start each fight with a shield of ${pct(v)} max health.`,
    (v) => ({ startShield: v })),
  stamp('soup', 'Soup Voucher', 'insured', 'standard', [0.008, 0.013, 0.018],
    (v) => `Heal ${pct(v)} max health every round.`,
    (v) => ({ regen: v })),
  stamp('cardboard', 'Reinforced Cardboard', 'insured', 'standard',
    [{ def: 3, hp: 0.05 }, { def: 5, hp: 0.08 }, { def: 7, hp: 0.11 }],
    (v) => `+${v.def} defence and +${pct(v.hp)} max health.`,
    (v) => ({ def: v.def, hpPct: v.hp })),
  stamp('moneyback', 'Money-Back Guarantee', 'insured', 'priority', [0.04, 0.065, 0.09],
    (v) => `Heal for ${pct(v)} of the damage your attacks deal. Letters and burn do not count.`,
    (v) => ({ lifesteal: v })),
  stamp('coverage', 'Full Coverage', 'insured', 'golden', [0.08, 0.12, 0.16],
    (v) => `Every ${COVERAGE_EVERY}th round, gain a shield of ${pct(v)} max health. While shielded, your hits deal +${pct(COVERAGE_DAMAGE)} damage.`,
    (v) => ({ coverShield: v, shieldedDmg: COVERAGE_DAMAGE })),
  stamp('postagedue', 'Postage Due', 'insured', 'priority', [0.25, 0.45, 0.65],
    (v) => `Enemies that hit you take ${pct(v)} of the damage back.`,
    (v) => ({ thorns: v }),
    { kind: 'elites', value: 8, text: 'Defeat 8 elites in total' }),

  // Hot Wax
  stamp('drippy', 'Drippy Seal', 'waxseal', 'standard', [1, 2, 3],
    (n) => `Each attack hit adds ${n} burn.`,
    (n) => ({ burn: n })),
  stamp('wick', 'Extra Wick', 'waxseal', 'standard', [0.35, 0.7, 1.05],
    (v) => `Burn deals +${pct(v)} damage.`,
    (v) => ({ burnDmg: v })),
  stamp('museum', 'Wax Museum', 'waxseal', 'priority', [0.08, 0.14, 0.2],
    (v) => `Burning enemies deal ${pct(v)} less damage.`,
    (v) => ({ burnWeaken: v })),
  stamp('flammable', 'Flammable Contents', 'waxseal', 'priority', [2, 4, 6],
    (n) => `Every enemy starts the fight with ${n} burn. When a burning enemy falls, its burn spreads to the others.`,
    (n) => ({ startBurn: n, burnSpread: 1 })),
  stamp('royalseal', 'Royal Seal', 'waxseal', 'golden', [1.5, 2.25, 3],
    (v) => `Special Delivery makes all burn explode for ${pct(v)} of what it does in a round. The burn stays.`,
    (v) => ({ burnBlast: v })),
  stamp('warmhands', 'Warm Hands', 'waxseal', 'standard', [0.01, 0.015, 0.02],
    (v) => `Every round, heal ${pct(v)} max health for each burning enemy.`,
    (v) => ({ burnHeal: v }),
    { kind: 'album', value: 12, text: 'Collect 12 different stamps' }),

  // Dead Letter
  stamp('stagefright', 'Stage Fright', 'deadletter', 'standard', [0.08, 0.13, 0.18],
    (v) => `Play Dead heals an extra ${pct(v)} max health.`,
    (v) => ({ playDeadHeal: v })),
  stamp('returned', 'Return to Sender', 'deadletter', 'standard', [0.16, 0.28, 0.4],
    (v) => `+${pct(v)} counter chance.`,
    (v) => ({ counter: v })),
  stamp('postmortem', 'Post-Mortem', 'deadletter', 'priority', [1.3, 2.1, 2.9],
    (v) => `After you fool an enemy, your next attack deals +${pct(v)} damage.`,
    (v) => ({ postmortem: v })),
  stamp('extrastiff', 'Extra Stiff', 'deadletter', 'priority', [{ more: 1, every: 3 }, { more: 2, every: 3 }, { more: 2, every: 2 }],
    ({ more, every }) => `Hold ${more} more Play Dead ${more === 1 ? 'use' : 'uses'}, and start each fight with ${more} more. One comes back every ${every} rounds.`,
    ({ more, every }) => ({ maxCharges: more, startCharges: more, chargeEvery: every })),
  stamp('certified', 'Certified Deceased', 'deadletter', 'golden', [0.3, 0.45, 0.6],
    (v) => `Once per route, survive a killing blow with ${pct(v)} health.`,
    (v) => ({ reviveHp: v })),
  stamp('ghostwriter', 'Ghost Writer', 'deadletter', 'priority', [6, 10, 14],
    (n) => `Each time you Play Dead, toss ${letters(n)} at random enemies.`,
    (n) => ({ trickLetters: n }),
    { kind: 'fooled', value: 30, text: 'Fool 30 enemies in total' }),
];

export const STAMP_BY_ID = Object.fromEntries(STAMPS.map((s) => [s.id, s]));

// Distinct stamps owned per family. Ranks do not count.
export function familyCounts(ownedStamps) {
  const counts = Object.fromEntries(Object.keys(FAMILIES).map((id) => [id, 0]));
  for (const id of new Set(ownedStamps.map((s) => s.id))) counts[STAMP_BY_ID[id].family]++;
  return counts;
}

// Total effect of a set of stamps, set bonuses included.
export function stampMods(ownedStamps) {
  const total = { ...EVERY_STAT };
  const add = (mods) => {
    for (const [key, value] of Object.entries(mods)) total[key] += value;
  };
  for (const { id, rank } of ownedStamps) add(STAMP_BY_ID[id].mods(rank));
  for (const [id, count] of Object.entries(familyCounts(ownedStamps))) {
    if (count >= 2) add(FAMILIES[id].mods.two);
    if (count >= 4) add(FAMILIES[id].mods.four);
  }
  return total;
}
