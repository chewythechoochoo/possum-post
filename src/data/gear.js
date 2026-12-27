// Gear for the Locker. Each piece adds its bonus once per star.

export const GEAR_SLOTS = ['hat', 'bag', 'charm'];
export const MAX_STARS = 5;

const pct = (n) => `${Math.round(n * 100)}%`;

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

export const GEAR = {
  cap: piece('cap', 'Regulation Cap', 'hat', 'hpPct', 0.03, (v) => `+${pct(v)} max health`, true),
  cone: piece('cone', 'Traffic Cone', 'hat', 'atkPct', 0.03, (v) => `+${pct(v)} attack`),
  beanie: piece('beanie', 'Propeller Beanie', 'hat', 'zipGain', 0.06, (v) => `+${pct(v)} zip gain`),
  satchel: piece('satchel', 'Standard Satchel', 'bag', 'def', 1, (v) => `+${v} defence`, true),
  cart: piece('cart', 'Wheelie Cart', 'bag', 'letterDmg', 0.08, (v) => `+${pct(v)} letter damage`),
  lunchbox: piece('lunchbox', 'Lunchbox', 'bag', 'afterFightHeal', 0.02, (v) => `Heal ${pct(v)} max health after each fight`),
  rubberband: piece('rubberband', 'Lucky Rubber Band', 'charm', 'combo', 0.02, (v) => `+${pct(v)} combo chance`),
  bell: piece('bell', 'Bicycle Bell', 'charm', 'crit', 0.02, (v) => `+${pct(v)} crit chance`),
  sparetail: piece('sparetail', 'Spare Tail', 'charm', 'playDeadHeal', 0.03, (v) => `Play Dead heals an extra ${pct(v)} max health`),
};

// Accepts [{id, stars}] or the shape stored in meta.gear: {owned: {id: stars}, equipped: {hat, bag, charm}}.
export function equippedGear(gear = []) {
  if (Array.isArray(gear)) return gear;
  return Object.values(gear.equipped ?? {})
    .filter(Boolean)
    .map((id) => ({ id, stars: gear.owned?.[id] ?? 1 }));
}

// Total stat bonuses of the equipped pieces.
export function gearMods(gear) {
  const total = {};
  for (const { id, stars } of equippedGear(gear)) {
    const { stat, perStar } = GEAR[id];
    total[stat] = (total[stat] ?? 0) + perStar * stars;
  }
  return total;
}
