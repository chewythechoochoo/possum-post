// The mail carriers you can play as. Each has its own base stats, a standing perk and its own version of the
// one button. To add a carrier: add an entry here and five pictures, `<img>_idle|throw|dead|hurt|cheer`.
//
// `trick` is that button. Every trick lasts until the enemies have moved and makes heavy hits miss:
//   heal, shield    shares of max health gained at once
//   normalDamage    what is left of normal hits meanwhile (0: they miss as well)
//   bounce          damage to an enemy whose heavy hit missed, times your attack
//   zip             zip gained at once
//   charges, max, every    uses at the start of a fight, the most you can hold, rounds until one comes back

const pct = (n) => `${Math.round(n * 1000) / 10}%`;

const possum = {
  base: { maxHp: 120, atk: 14, def: 4, crit: 0.05, critDmg: 1.6, combo: 0.05, counter: 0.05, lifesteal: 0 },
  trick: { heal: 0.04, shield: 0, normalDamage: 0.5, bounce: 0, zip: 0, charges: 1, max: 2, every: 4 },
};
const armadillo = {
  base: { maxHp: 130, atk: 12.6, def: 6, crit: 0.05, critDmg: 1.6, combo: 0, counter: 0.12, lifesteal: 0 },
  trick: { heal: 0, shield: 0.06, normalDamage: 0.5, bounce: 1, zip: 0, charges: 1, max: 2, every: 4 },
};
const pigeon = {
  base: { maxHp: 112, atk: 14.6, def: 4, crit: 0.05, critDmg: 1.6, combo: 0.1, counter: 0, lifesteal: 0 },
  mods: { letters: 1 },
  trick: { heal: 0, shield: 0, normalDamage: 0, bounce: 0, zip: 35, charges: 1, max: 2, every: 4 },
};

export const CARRIERS = {
  possum: {
    id: 'possum',
    name: 'The Possum',
    img: 'hero',
    about: 'Balanced. Good at everything, including lying down.',
    perk: 'No weak spots.',
    ...possum,
    mods: {},
    trick: {
      ...possum.trick,
      name: 'Play Dead',
      on: 'Very dead',
      during: 'Do not blink.',
      now: 'Lie down.',
      text: `Heavy hits miss you and other hits do half damage. Heals ${pct(possum.trick.heal)} max health.`,
    },
    unlock: { kind: 'start', value: 0, text: 'With you from the start' },
  },
  armadillo: {
    id: 'armadillo',
    name: 'Roland the Armadillo',
    img: 'arma',
    about: 'Tough and slow. Hits softer and lasts longer.',
    perk: `Often hits back: ${pct(armadillo.base.counter)} counter chance.`,
    ...armadillo,
    mods: {},
    trick: {
      ...armadillo.trick,
      name: 'Curl Up',
      on: 'Very round',
      during: 'Nobody is in.',
      now: 'Roll into a ball.',
      text: `Heavy hits miss you and bounce back at the attacker. Other hits do half damage. Gives a shield of ${pct(armadillo.trick.shield)} max health.`,
    },
    unlock: { kind: 'kills', value: 60, text: 'Defeat 60 enemies in total' },
  },
  pigeon: {
    id: 'pigeon',
    name: 'Coolidge the Pigeon',
    img: 'pigeon',
    about: 'Quick and fragile. Lives on letters.',
    perk: 'Tosses 1 letter with every attack.',
    ...pigeon,
    trick: {
      ...pigeon.trick,
      name: 'Fly Up',
      on: 'Not here',
      during: 'Lovely view.',
      now: 'Take off.',
      text: `Nothing can hit you, not even normal hits. Fills your zip by ${pigeon.trick.zip}%.`,
    },
    unlock: { kind: 'chapter', value: 2, text: 'Clear Soggy Marsh' },
  },
};

export const CARRIER_POSES = ['idle', 'throw', 'dead', 'hurt', 'cheer'];

// Texts are written for the possum. This puts in the name of the carrier's own trick.
export function forCarrier(text, id = 'possum') {
  return id === 'possum' ? text : text.replaceAll('Play Dead', CARRIERS[id].trick.name);
}
