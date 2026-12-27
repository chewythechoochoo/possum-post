// What the game's own words mean, in plain language. Used under stamps and events, and on the How to play page.

export const WORDS = [
  { word: 'Heavy hit', match: /\bheavy\b/i, text: 'a very hard hit, with a red mark over the enemy first. Play Dead makes it miss.' },
  { word: 'Play Dead', match: /\bplay dead\b/i, text: 'lie down for a round. Heavy hits miss you and other hits do half damage.' },
  { word: 'Fooled', match: /\bfool(ed)?\b/i, text: 'an enemy whose heavy hit missed you. It takes 50% more damage until it recovers.' },
  { word: 'Special Delivery', match: /\bspecial delivery\b/i, text: 'a big throw, three times as hard as normal, when your zip is full.' },
  { word: 'Zip', match: /\bzip\b/i, text: 'fills up as you fight. When it is full, you throw a Special Delivery.' },
  { word: 'Combo', match: /\bcombo\b/i, text: 'a chance to hit again straight away, a little softer.' },
  { word: 'Counter', match: /\bcounter\b/i, text: 'a chance to hit back when something hits you.' },
  { word: 'Crit', match: /\bcrits?\b/i, text: 'a lucky hit that does much more damage.' },
  { word: 'Letters', match: /\bletters?\b/i, text: 'small extra hits, thrown on top of your normal ones.' },
  { word: 'Burn', match: /\bburn(ing)?\b/i, text: 'hurts an enemy every round. Each round it fades by one.' },
  { word: 'Shield', match: /\bshield(ed)?\b/i, text: 'takes damage before your health does.' },
  { word: 'Defence', match: /\bdefence\b/i, text: 'makes every hit on you smaller.' },
  { word: 'Attack', match: null, text: 'how hard you hit. Letters, burn and your companion use it too.' },
  { word: 'Lifesteal', match: null, text: 'heals you for a share of the damage you do.' },
  { word: 'Rank', match: null, text: 'how strong a stamp is, shown by its blue dots, from 1 to 3. Pick the same stamp again to raise it.' },
  { word: 'Stamp swap', match: /\bstamp swaps?\b/i, text: 'changes the three stamps you are offered for other ones, once.' },
  { word: 'Priority', match: /\bpriority\b/i, text: 'a rarer, stronger kind of stamp.' },
  { word: 'Golden', match: /\bgolden\b/i, text: 'the rarest and strongest kind of stamp.' },
];

const BY_WORD = Object.fromEntries(WORDS.map((w) => [w.word, w]));

export const meaning = (word) => BY_WORD[word].text;

// The words a piece of text uses, most important first. "Special Delivery" already explains zip.
export function wordsIn(text, max = 2) {
  const found = WORDS.filter(({ match }) => match?.test(text));
  return found.filter(({ word }) => !(word === 'Zip' && found.some((f) => f.word === 'Special Delivery') && !/\bzip\b.*\bzip\b/i.test(text)))
    .slice(0, max);
}
