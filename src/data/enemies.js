// Enemies and their scaling.
//
// makeEnemy(id, day, chapterId, mods) -> a battle-ready spec for createBattle.
//   mods.hp, mods.atk   multipliers for this encounter (default 1), e.g. 1.25 for a harder fork fight
//   mods.count          how many enemies share the fight (default 1); each one gets weaker so groups stay fair

// ---------------------------------------------------------------- tuning: every balance number lives here

export const HEAVY_MULT = { common: 2.4, elite: 2.4, boss: 2.8 };

// Value of a day: chapter * (1 + linear * (day - 1) + square * (day - 1)^2)
const CURVE = {
  hp: { linear: 0.085, square: 0.0064, chapter: { 1: 1, 2: 1.32, 3: 1.5, 4: 1.4 } },
  atk: { linear: 0.036, square: 0.0009, chapter: { 1: 1.07, 2: 1.26, 3: 1.38, 4: 1.27 } },
  def: { perDay: 0.12, chapter: { 1: 0, 2: 1, 3: 2, 4: 1 } },
};

// Per enemy, by the number of enemies in the fight.
const GROUP = {
  hp: { 1: 1, 2: 0.62, 3: 0.46 },
  atk: { 1: 1, 2: 0.62, 3: 0.46 },
};

// Day 1 values of an enemy that fights alone.
const BASE = {
  chompbox: { hp: 46, atk: 9.5, def: 2 },
  hedgefund: { hp: 50, atk: 8.5, def: 5 },
  sprinkler: { hp: 40, atk: 10, def: 1 },
  brollybat: { hp: 12, atk: 9.5, def: 0 }, // low HP, because the brolly eats most basic attacks
  newtspaper: { hp: 45, atk: 10, def: 2 },
  puddle: { hp: 42, atk: 10, def: 1 },
  snowgrump: { hp: 48, atk: 13, def: 3 },
  prickicle: { hp: 44, atk: 9.5, def: 4 },
  sledgoat: { hp: 48, atk: 8, def: 2 },
  gnome: { hp: 47, atk: 8.3, def: 2 },
  bin: { hp: 46, atk: 8.6, def: 2 },
  nettle: { hp: 42, atk: 8.2, def: 1 },
  clam: { hp: 36, atk: 9.5, def: 3 },
  coldcase: { hp: 38, atk: 10, def: 3 },
  caroler: { hp: 46, atk: 10, def: 2 },

  doghouse: { hp: 72, atk: 11, def: 4 },
  luggage: { hp: 80, atk: 11.5, def: 3 },
  yak: { hp: 86, atk: 8.8, def: 3 },
  mower: { hp: 76, atk: 10.4, def: 4 },
  heron: { hp: 90, atk: 11.8, def: 2 },
  walrus: { hp: 86, atk: 9.8, def: 4 },

  binsworth: { hp: 126, atk: 14.5, def: 4 },
  bathilda: { hp: 116, atk: 14.5, def: 3 },
  undeliverable: { hp: 96, atk: 13.5, def: 3 },
  tibbs: { hp: 126, atk: 13.9, def: 3 },
  inkwell: { hp: 126, atk: 14.3, def: 3 },
  glacier: { hp: 150, atk: 25, def: 5 },
};

// How each trait works. `heavyEvery` counts rounds; `trait.every` and `trait.first` are round numbers.
const MOVES = {
  chompbox: { heavyEvery: 3, heavyName: 'Big Bite' },
  hedgefund: { heavyEvery: 4, heavyName: 'Hostile Takeover', healPerTurn: 0.06, coinMult: 1.5 },
  sprinkler: { hits: 3, hitMult: 0.36 },
  doghouse: { heavyEvery: 3, heavyName: 'Slobber Slam', startShield: 0.3 },
  binsworth: { heavyEvery: 3, heavyName: 'DENIED', trait: { kind: 'confiscate', every: 4, first: 2, rounds: 2 } },
  brollybat: { blockEvery: 1 },
  newtspaper: { atkDebuff: 0.04, atkDebuffMax: 5 },
  puddle: { heavyEvery: 4, heavyName: 'Big Splash', dodge: 0.2 },
  luggage: { heavyEvery: 3, heavyName: 'Overweight Fee', leech: 0.35 },
  bathilda: {
    heavyEvery: 4,
    heavyName: 'Cannonball',
    heavyMult: 3.4,
    trait: { kind: 'bath', every: 3, first: 3, shield: 0.12 },
  },
  snowgrump: { trait: { kind: 'chill', every: 2, first: 2 } },
  prickicle: { reflect: 0.12 },
  sledgoat: { heavyEvery: 4, heavyName: 'Downhill Ram', enrageBelow: 0.5, enrageHits: 2 },
  yak: { heavyEvery: 2, heavyName: 'Long Story' },
  undeliverable: {
    heavyEvery: 3,
    heavyName: 'Return Trip',
    returnHp: 0.4,
    returnAtk: 0.25,
    healCurse: 0.4,
  },

  gnome: { heavyEvery: 4, heavyName: 'Rake Trick', ramp: 0.1 },
  bin: { heavyEvery: 4, heavyName: 'Collection Day', burst: 1 },
  mower: { heavyEvery: 3, heavyName: 'Full Throttle', pierce: true },
  tibbs: { heavyEvery: 3, heavyName: 'Strong Letter', trait: { kind: 'complaint', every: 4, first: 2 } },
  nettle: { sting: 2, stingMax: 8, stingDmg: 0.09 },
  clam: { heavyEvery: 3, heavyName: 'Snap', guardEvery: 2, guardMult: 0.4 },
  heron: { heavyEvery: 3, heavyName: 'Final Verdict', critProof: true },
  inkwell: { heavyEvery: 3, heavyName: 'Last Reminder', hits: 2, hitMult: 0.55, trait: { kind: 'ink', every: 4, first: 2 } },
  coldcase: { heavyEvery: 4, heavyName: 'Cold Shoulder', ice: 4, iceMult: 0.5 },
  caroler: { heavyEvery: 4, heavyName: 'High Note', chorus: 0.25 },
  walrus: { heavyEvery: 3, heavyName: 'Broadside', unfoolable: true },
  glacier: { heavyEvery: 2, heavyName: 'Avalanche', heavyMult: 2.5, slow: 2 },
};

// ---------------------------------------------------------------- who they are

const pct = (n) => `${Math.round(n * 100)}%`;
const heavy = ({ heavyEvery: n }) => (n === 2 ? 'Heavy attack every 2nd turn.' : `Heavy attack every ${n}${n === 3 ? 'rd' : 'th'} turn.`);

const describe = (id, text) => {
  const m = MOVES[id];
  return [text(m), !m.slow && (m.heavyEvery ? heavy(m) : 'No heavy attack.')].filter(Boolean).join(' ');
};

const enemy = (id, name, role, chapter, text) => ({
  id,
  name,
  role,
  chapter,
  traitText: describe(id, text),
  img: `en_${id}`,
});

export const ENEMIES = Object.fromEntries(
  [
    enemy('chompbox', 'Chompbox', 'common', 1, () => 'Bites the hand that posts.'),
    enemy('hedgefund', 'Hedge Fund', 'common', 1, (m) => `Heals ${pct(m.healPerTurn)} health on each of its turns. Drops extra coins.`),
    enemy('sprinkler', 'Lawn Sprinkler', 'common', 1, (m) => `Hits ${m.hits} times per turn, weakly.`),
    enemy('doghouse', 'Doghouse Doug', 'elite', 1, (m) => `Starts inside a shell worth ${pct(m.startShield)} of his health.`),
    enemy('binsworth', 'Inspector Binsworth', 'boss', 1, (m) => `Every ${m.trait.every} rounds he confiscates one of your stamps for ${m.trait.rounds} rounds.`),
    enemy('brollybat', 'Brolly Bat', 'common', 2, (m) => `Blocks the first hit against it ${m.blockEvery === 1 ? 'each round' : `every ${m.blockEvery} rounds`}.`),
    enemy('newtspaper', 'Newtspaper', 'common', 2, (m) => `Bad News: each hit lowers your attack by ${pct(m.atkDebuff)} for this fight, up to ${m.atkDebuffMax} times.`),
    enemy('puddle', 'Puddle Fiend', 'common', 2, (m) => `Dodges ${pct(m.dodge)} of hits.`),
    enemy('luggage', 'Lost Luggage', 'elite', 2, (m) => `Heals for ${pct(m.leech)} of the damage it deals.`),
    enemy('bathilda', 'Duchess Bathilda', 'boss', 2, (m) => `Runs a bubble bath every ${m.trait.every} rounds: a shield of ${pct(m.trait.shield)} health. Her cannonball hits very hard.`),
    enemy('snowgrump', 'Snow Grump', 'common', 3, () => 'Every other turn it chills one of your companions, who then misses a turn.'),
    enemy('prickicle', 'Prickicle', 'common', 3, (m) => `Reflects ${pct(m.reflect)} of basic attack and combo damage.`),
    enemy('sledgoat', 'Sled Goat', 'common', 3, (m) => `Below ${pct(m.enrageBelow)} health it attacks twice per turn.`),
    enemy('yak', 'Yakety Yak', 'elite', 3, () => 'Will not stop.'),
    enemy('undeliverable', 'The Undeliverable', 'boss', 3, (m) => `Its curse lowers your healing by ${pct(m.healCurse)}. The first time it falls, it returns with ${pct(m.returnHp)} health and +${pct(m.returnAtk)} attack.`),

    enemy('gnome', 'Gnome Owner', 'common', 1, (m) => `Works himself up: +${pct(m.ramp)} attack after each of his turns.`),
    enemy('bin', 'Wheelie Ben', 'common', 1, () => 'Bursts when it falls, which hurts you one last time.'),
    enemy('mower', 'Morris the Mower', 'elite', 1, () => 'Cuts straight through shields.'),
    enemy('tibbs', 'Chairwoman Tibbs', 'boss', 1, (m) => `Files a complaint every ${m.trait.every} rounds, which empties your zip.`),
    enemy('nettle', 'Aunt Nettle', 'common', 2, (m) => `Each hit leaves ${m.sting} stings. Stings hurt you every round and fade by one.`),
    enemy('clam', 'Registered Clam', 'common', 2, (m) => `Shuts its shell every ${m.guardEvery}nd round and takes ${pct(1 - m.guardMult)} less damage.`),
    enemy('heron', 'Heron, Esquire', 'elite', 2, () => 'Objects to every crit. Crits count as normal hits.'),
    enemy('inkwell', 'Postmistress Inkwell', 'boss', 2, (m) => `Hits ${m.hits} times per turn. Every ${m.trait.every} rounds she inks out one of your Play Dead uses.`),
    enemy('coldcase', 'Cold Case', 'common', 3, (m) => `Frozen: the first ${m.ice} hits on it do half damage. Then the ice breaks.`),
    enemy('caroler', 'Carol the Singer', 'common', 3, (m) => `While she stands, everyone with her hits ${pct(m.chorus)} harder.`),
    enemy('walrus', 'Major Tusk', 'elite', 3, () => 'Has seen it all. Play Dead makes him miss, but never fools him.'),
    enemy('glacier', 'Grandfather Glacier', 'boss', 3, (m) => `Very slow. Moves only every ${m.slow}nd round, and it is always a heavy attack.`),
  ].map((e) => [e.id, e]),
);

function curve(stat, day, chapterId) {
  const { linear, square, chapter } = CURVE[stat];
  const d = Math.max(0, day - 1);
  return chapter[chapterId] * (1 + linear * d + square * d * d);
}

export function makeEnemy(id, day, chapterId, mods = {}) {
  const { hp = 1, atk = 1, count = 1 } = mods;
  const { name, role, img, traitText } = ENEMIES[id];
  const base = BASE[id];
  const moves = MOVES[id];
  const maxHp = Math.max(1, Math.round(base.hp * curve('hp', day, chapterId) * GROUP.hp[count] * hp));
  return {
    id,
    name,
    role,
    img,
    traitText,
    maxHp,
    hp: maxHp,
    atk: Math.round(base.atk * curve('atk', day, chapterId) * GROUP.atk[count] * atk * 10) / 10,
    def: Math.round((base.def + CURVE.def.chapter[chapterId] + CURVE.def.perDay * (day - 1)) * 10) / 10,
    ...moves,
    heavyMult: moves.heavyMult ?? HEAVY_MULT[role],
  };
}
