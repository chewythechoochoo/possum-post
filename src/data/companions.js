// Companions fight on their own beat. All hits scale with hero ATK.
// `battle` holds the numbers the engine uses; the ability text is built from them.

const pct = (n) => `${Math.round(n * 100)}%`;
const nth = (n) => `${n}${{ 1: 'st', 2: 'nd', 3: 'rd' }[n] ?? 'th'}`;

const companion = (id, name, role, battle, ability, unlock) => ({
  id,
  name,
  role,
  img: `comp_${id}`,
  ability,
  unlock,
  coinPct: battle.coinPct ?? 0,
  battle,
});

const snail = { hit: 0.25, shield: 0.1, shieldEvery: 3 };
const hedgehog = { pins: 3, pinHit: 0.16 };
const moth = { hit: 0.2, burn: 1 };
const mole = { hit: 0.25, stunEvery: 5, stunEveryBoss: 7, coinPct: 0.15 };
const frog = { hit: 0.15, heal: 0.05, healEvery: 4 };
const ladybird = { hit: 0.2, zip: 12 };
const crab = { slam: 0.95, slamEvery: 2 };
const skunk = { hit: 0.2, stink: 0.03, stinkMax: 5 };

export const COMPANIONS = {
  snail: companion('snail', 'Rush the Snail', 'Shield', snail,
    `Hits for ${pct(snail.hit)} of your attack. Every ${nth(snail.shieldEvery)} round, gives you a shield of ${pct(snail.shield)} max health.`,
    { kind: 'start', value: 0, text: 'With you from the start' }),
  frog: companion('frog', 'Poppy the Frog', 'Healing', frog,
    `Hits for ${pct(frog.hit)} of your attack. Every ${nth(frog.healEvery)} round, heals you for ${frog.heal * 100}% max health.`,
    { kind: 'days', value: 30, text: 'Walk 30 days in total' }),
  hedgehog: companion('hedgehog', 'Pins the Hedgehog', 'Many hits', hedgehog,
    `Throws ${hedgehog.pins} pins at random enemies, ${pct(hedgehog.pinHit)} of your attack each.`,
    { kind: 'chapter', value: 1, text: 'Clear Sunny Lane' }),
  ladybird: companion('ladybird', 'Dot the Ladybird', 'Zip', ladybird,
    `Hits for ${pct(ladybird.hit)} of your attack. Fills your zip by ${ladybird.zip}% every round.`,
    { kind: 'fooled', value: 12, text: 'Fool 12 enemies in total' }),
  mole: companion('mole', 'Digsby the Mole', 'Stuns, coins', mole,
    `Hits for ${pct(mole.hit)} of your attack. Stuns an enemy every ${nth(mole.stunEvery)} round (bosses every ${nth(mole.stunEveryBoss)}, never on a heavy turn). +${pct(mole.coinPct)} coins.`,
    { kind: 'elites', value: 5, text: 'Defeat 5 elites in total' }),
  skunk: companion('skunk', 'Sid the Skunk', 'Weakens', skunk,
    `Hits for ${pct(skunk.hit)} of your attack. The smell lowers every enemy's attack by ${pct(skunk.stink)} each round, up to ${pct(skunk.stink * skunk.stinkMax)}.`,
    { kind: 'album', value: 18, text: 'Collect 18 different stamps' }),
  moth: companion('moth', 'Wick the Moth', 'Burn', moth,
    `Hits for ${pct(moth.hit)} of your attack and adds ${moth.burn} burn.`,
    { kind: 'chapter', value: 2, text: 'Clear Soggy Marsh' }),
  crab: companion('crab', 'Clawdia the Crab', 'Big hits', crab,
    `Every ${nth(crab.slamEvery)} round, slams the enemy with the most health for ${pct(crab.slam)} of your attack.`,
    { kind: 'bosses', value: 3, text: 'Defeat 3 bosses in total' }),
};

// The second place in the party has to be earned.
export const PARTY_PLACES = [
  { kind: 'start', value: 0, text: 'With you from the start' },
  { kind: 'chapter', value: 1, text: 'Clear Sunny Lane' },
];
