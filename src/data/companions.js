// Companions fight on their own beat. All hits scale with hero ATK.
// `battle` holds the numbers the engine uses; the ability text is built from them.

const pct = (n) => `${Math.round(n * 100)}%`;

const companion = (id, name, battle, ability, unlock) => ({
  id,
  name,
  img: `comp_${id}`,
  ability,
  unlock,
  coinPct: battle.coinPct ?? 0,
  battle,
});

const snail = { hit: 0.25, shield: 0.1, shieldEvery: 3 };
const hedgehog = { pins: 3, pinHit: 0.16 };
const moth = { hit: 0.2, burn: 1 };
const mole = { hit: 0.25, stunEvery: 4, stunEveryBoss: 5, coinPct: 0.15 };

export const COMPANIONS = {
  snail: companion('snail', 'Rush the Snail', snail,
    `Hits for ${pct(snail.hit)} of your attack. Every ${snail.shieldEvery}rd round, gives you a shield of ${pct(snail.shield)} max health.`,
    { kind: 'start', value: 0, text: 'With you from the start' }),
  hedgehog: companion('hedgehog', 'Pins the Hedgehog', hedgehog,
    `Throws ${hedgehog.pins} pins at random enemies, ${pct(hedgehog.pinHit)} of your attack each.`,
    { kind: 'chapter', value: 1, text: 'Clear Sunny Lane' }),
  moth: companion('moth', 'Wick the Moth', moth,
    `Hits for ${pct(moth.hit)} of your attack and adds ${moth.burn} burn.`,
    { kind: 'chapter', value: 2, text: 'Clear Soggy Marsh' }),
  mole: companion('mole', 'Digsby the Mole', mole,
    `Hits for ${pct(mole.hit)} of your attack. Stuns an enemy every ${mole.stunEvery}th round (bosses every ${mole.stunEveryBoss}th, never on a heavy turn). +${pct(mole.coinPct)} coins.`,
    { kind: 'elites', value: 5, text: 'Defeat 5 elites in total' }),
};
