// Gear. Each piece adds its bonus once per star. Bonuses are hero stats (see computeHeroStats), the same
// engine effects stamps use (see EVERY_STAT in stamps.js), or `coinPct`, which counts when a route is paid.

export const GEAR_SLOTS = ['hat', 'bag', 'charm'];
export const MAX_STARS = 5;

const pct = (n) => `${Math.round(n * 1000) / 10}%`;

const piece = (id, name, slot, stat, perStar, describe, starter = false) => ({
  id,
  name,
  slot,
  img: `gear_${id}`,
  stat,
  perStar,
  starter,
  desc: (stars = 1) => describe(perStar * stars),
});

export const GEAR = Object.fromEntries([
  piece('cap', 'Regulation Cap', 'hat', 'hpPct', 0.03, (v) => `+${pct(v)} max health`, true),
  piece('cone', 'Traffic Cone', 'hat', 'atkPct', 0.03, (v) => `+${pct(v)} attack`),
  piece('beanie', 'Propeller Beanie', 'hat', 'zipGain', 0.06, (v) => `+${pct(v)} zip gain`),
  piece('helmet', 'Pith Helmet', 'hat', 'dmgReduction', 0.02, (v) => `Take ${pct(v)} less damage`),
  piece('partyhat', 'Party Hat', 'hat', 'friendDmg', 0.12, (v) => `Your companions hit ${pct(v)} harder`),
  piece('nightcap', 'Nightcap', 'hat', 'startShield', 0.03, (v) => `Start each fight with a shield of ${pct(v)} max health`),

  piece('satchel', 'Standard Satchel', 'bag', 'def', 1, (v) => `+${v} defence`, true),
  piece('cart', 'Wheelie Cart', 'bag', 'letterDmg', 0.08, (v) => `+${pct(v)} letter damage`),
  piece('lunchbox', 'Lunchbox', 'bag', 'afterFightHeal', 0.02, (v) => `Heal ${pct(v)} max health after each fight`),
  piece('thermos', 'Thermos Flask', 'bag', 'regen', 0.005, (v) => `Heal ${pct(v)} max health every round`),
  piece('toolbox', 'Toolbox', 'bag', 'specialDmg', 0.1, (v) => `Special Delivery deals +${pct(v)} damage`),
  piece('strongbox', 'Strongbox', 'bag', 'coinPct', 0.06, (v) => `+${pct(v)} coins at the end of a route`),

  piece('rubberband', 'Lucky Rubber Band', 'charm', 'combo', 0.02, (v) => `+${pct(v)} combo chance`),
  piece('bell', 'Bicycle Bell', 'charm', 'crit', 0.02, (v) => `+${pct(v)} crit chance`),
  piece('sparetail', 'Spare Tail', 'charm', 'playDeadHeal', 0.03, (v) => `Play Dead heals an extra ${pct(v)} max health`),
  piece('matchbox', 'Matchbox', 'charm', 'burnDmg', 0.1, (v) => `Burn deals +${pct(v)} damage`),
  piece('stopwatch', 'Pocket Watch', 'charm', 'startZip', 8, (v) => `Start each fight with your zip ${v}% full`),
  piece('magnet', 'Fridge Magnet', 'charm', 'counter', 0.025, (v) => `+${pct(v)} counter chance`),
].map((g) => [g.id, g]));

// Accepts [{id, stars}] or the shape stored in meta.gear: {owned: {id: stars}, equipped: {hat, bag, charm}}.
export function equippedGear(gear = []) {
  if (Array.isArray(gear)) return gear;
  return Object.values(gear.equipped ?? {})
    .filter(Boolean)
    .map((id) => ({ id, stars: gear.owned?.[id] ?? 1 }));
}

// Total bonuses of the equipped pieces.
export function gearMods(gear) {
  const total = {};
  for (const { id, stars } of equippedGear(gear)) {
    const { stat, perStar } = GEAR[id];
    total[stat] = (total[stat] ?? 0) + perStar * stars;
  }
  return total;
}
