// The Sorting Room: permanent upgrades. `costs[n]` is the price of going from level n to n + 1.
// The stat effects are applied by computeHeroStats in core/battle.js; the rest by core/run.js and core/meta.js.

const STANDARD_COSTS = [60, 110, 180, 270, 380];

export const UPGRADES = [
  {
    id: 'boots',
    name: 'Sturdy Boots',
    icon: 'ic_heart',
    costs: STANDARD_COSTS,
    flavour: 'Resoled twice. Regulation squeak.',
    effect: (level) => `+${level * 5}% max health`,
  },
  {
    id: 'arm',
    name: 'Stronger Arm',
    icon: 'ic_atk',
    costs: STANDARD_COSTS,
    flavour: 'The other arm has been informed.',
    effect: (level) => `+${level * 4}% attack`,
  },
  {
    id: 'coat',
    name: 'Thicker Coat',
    icon: 'ic_def',
    costs: STANDARD_COSTS,
    flavour: 'Your own fur, but filed correctly.',
    effect: (level) => `+${level * 1.5} defence`,
  },
  {
    id: 'secondLook',
    name: 'Second Look',
    icon: 'ic_reroll',
    costs: [100, 220, 400],
    flavour: 'You may ask to see the other stamps. Politely.',
    effect: (level) => `${level} stamp ${level === 1 ? 'swap' : 'swaps'} per route`,
  },
  {
    id: 'earlyBird',
    name: 'Early Bird',
    icon: 'ic_letter',
    costs: [150, 400],
    flavour: 'Clock in before the clock does.',
    effect: (level) =>
      ['No early stamp', 'Start each route with a standard stamp', 'Start each route with a priority stamp'][level],
  },
  {
    id: 'bigTips',
    name: 'Big Tips',
    icon: 'ic_coin',
    costs: STANDARD_COSTS,
    flavour: 'You have learned to linger at the door.',
    effect: (level) => `+${level * 10}% coins at the end of a route`,
  },
];

export const UPGRADE_BY_ID = Object.fromEntries(UPGRADES.map((u) => [u.id, u]));

export const BIG_TIPS_PER_LEVEL = 0.1;
