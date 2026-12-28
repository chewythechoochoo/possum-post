// What the game's own words mean, in plain language. Used under stamps and events, and on the How to play page.
// Written for the possum; wordsFor and wordsIn put in the button of whoever carries the mail.

import { CARRIERS, forCarrier } from './carriers.js';

const button = ({ trick }) => ({ word: trick.name, text: `your button in a fight. ${trick.text}` });

export const WORDS = [
  { word: 'Heavy hit', match: /\bheavy\b/i, text: 'a very hard hit, with a red mark over the enemy first. Play Dead makes it miss.' },
  { ...button(CARRIERS.possum), match: /\bplay dead\b/i },
  { word: 'Fooled', match: /\bfool(ed)?\b/i, text: 'an enemy whose heavy hit missed you. It takes 50% more damage until it recovers.' },
  { word: 'Special Delivery', match: /\bspecial delivery\b/i, text: 'a big throw, three times as hard as normal, when your zip is full.' },
  { word: 'Zip', match: /\bzip\b/i, text: 'fills up as you fight. When it is full, you throw a Special Delivery.' },
  { word: 'Combo', match: /\bcombo\b/i, text: 'a chance to hit again straight away, a little softer.' },
  { word: 'Counter', match: /\bcounter\b/i, text: 'a chance to hit back when something hits you.' },
  { word: 'Crit', match: /\bcrits?\b/i, text: 'a lucky hit that does much more damage.' },
  { word: 'Letters', match: /\bletters?\b/i, text: 'small extra hits, thrown on top of your normal ones.' },
  { word: 'Burn', match: /\bburn(ing)?\b/i, text: 'hurts an enemy every round. Each round it fades by one.' },
  { word: 'Sting', match: /\bstings?\b/i, text: 'hurts you every round. Each round it fades by one.' },
  { word: 'Shield', match: /\bshield(ed)?\b/i, text: 'takes damage before your health does.' },
  { word: 'Defence', match: /\bdefence\b/i, text: 'makes every hit on you smaller.' },
  { word: 'Attack', match: null, text: 'how hard you hit. Letters, burn and your companions use it too.' },
  { word: 'Lifesteal', match: null, text: 'heals you for a share of the damage you do.' },
  { word: 'Rank', match: null, text: 'how strong a stamp is, shown by its blue dots, from 1 to 3. Pick the same stamp again to raise it.' },
  { word: 'Stamp swap', match: /\bstamp swaps?\b/i, text: 'changes the three stamps you are offered for other ones, once.' },
  { word: 'Standard', match: /\bstandard\b/i, text: 'the common kind of stamp.' },
  { word: 'Stun', match: /\bstuns?\b/i, text: 'a stunned enemy misses its next turn.' },
  { word: 'Priority', match: /\bpriority\b/i, text: 'a rarer, stronger kind of stamp.' },
  { word: 'Golden', match: /\bgolden\b/i, text: 'the rarest and strongest kind of stamp.' },
  { word: 'Party', match: null, text: 'everybody who walks a route together: one mail carrier and up to two companions.' },
  { word: 'Goals', match: null, text: 'things to work towards. They fill up while you play and bring you companions, carriers, stamps and coins.' },
];

const forOne = (entry, carrier) => (
  entry.word === 'Play Dead' ? { ...entry, ...button(CARRIERS[carrier]) } : { ...entry, text: forCarrier(entry.text, carrier) });

export const wordsFor = (carrier) => WORDS.map((entry) => forOne(entry, carrier));

// The words a piece of text uses, most important first. "Special Delivery" already explains zip.
export function wordsIn(text, max = 2, carrier = 'possum') {
  const found = WORDS.filter(({ match }) => match?.test(text));
  return found.filter(({ word }) => !(word === 'Zip' && found.some((f) => f.word === 'Special Delivery') && !/\bzip\b.*\bzip\b/i.test(text)))
    .slice(0, max)
    .map((entry) => forOne(entry, carrier));
}
