// Everything there is to work towards, in the order the Goals page shows it.
//
// A rule is {kind, value, text}. `text` is what to do, in plain words; core/meta.js knows how to measure each kind.
// A reward is {kind: 'place' | 'companion' | 'carrier' | 'stamp' | 'coins', id or amount}.
// Characters and stamps carry their own rule, so a new one shows up here by itself.

import { CARRIERS } from './carriers.js';
import { COMPANIONS, PARTY_PLACES } from './companions.js';
import { STAMPS } from './stamps.js';

const earned = (rule) => rule && rule.kind !== 'start';

const from = (kind, list) => Object.values(list)
  .filter((x) => earned(x.unlock))
  .map(({ id, name, unlock }) => ({ id: `${kind}:${id}`, name, rule: unlock, reward: { kind, id } }));

const coins = (id, name, kind, value, text, amount) => (
  { id: `coins:${id}`, name, rule: { kind, value, text }, reward: { kind: 'coins', amount } });

export const GOALS = [
  { id: 'place:2', name: 'Room for one more', rule: PARTY_PLACES[1], reward: { kind: 'place', id: 2 } },
  ...from('companion', COMPANIONS),
  ...from('carrier', CARRIERS),
  ...from('stamp', STAMPS),
  coins('kills', 'Clear roads', 'kills', 150, 'Defeat 150 enemies in total', 150),
  coins('days', 'Good boots', 'days', 200, 'Walk 200 days in total', 200),
  coins('gear', 'Well equipped', 'gear', 10, 'Find 10 different pieces of gear', 200),
  coins('clears', 'Reliable', 'clears', 5, 'Deliver 5 routes', 200),
  coins('fooled', 'A gifted actor', 'fooled', 75, 'Fool 75 enemies in total', 250),
  coins('bosses', 'No more meetings', 'bosses', 10, 'Defeat 10 bosses in total', 300),
  coins('album', 'Full album', 'album', 36, 'Collect all 36 stamps', 400),
  coins('night', 'Night owl', 'night', 24, 'Reach day 24 of the Night Shift', 300),
];

export const GOAL_BY_ID = Object.fromEntries(GOALS.map((g) => [g.id, g]));
