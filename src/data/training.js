// The practice walk: five fixed days that teach one thing each. Rush the Snail's lines are in src/ui/tutor.js.

import { STAMP_BY_ID } from './stamps.js';

export const TRAINING = {
  name: 'Practice walk',
  pay: 60, // exactly one first upgrade
  firstLine: 'Your first day. They give you a cap, a bag, and a snail.',
  lastLine: 'Practice is over. You did the walking, the hitting and the lying down. That is the whole job.',
  days: [
    { kind: 'quiet' },
    // No heavy attack, and long enough to fill the zip once.
    { kind: 'fight', enemies: ['sprinkler'], hard: { hp: 1.9, atk: 0.7 } },
    { kind: 'event', event: 'tortoise', data: { blessings: ['lunch', 'lifting'] } },
    // Survives until its heavy attack in round 3, whatever the first stamp was.
    { kind: 'fight', enemies: ['chompbox'], hard: { hp: 2, atk: 0.75 } },
    { kind: 'fight', enemies: ['chompbox', 'sprinkler'], hard: { hp: 1.6, atk: 0.7 } },
  ],
};

// The first three stamps on offer, and for each the one from its family that completes a pair next time.
const PARTNER = { papercut: 'tailwind', doubleknock: 'rushhour', drippy: 'wick' };

export const partnerOf = (stamps) => PARTNER[stamps.find((s) => PARTNER[s.id])?.id] ?? null;

export function trainingOffer(stamps) {
  const partner = partnerOf(stamps);
  const ids = partner ? ['soup', partner, 'corners'] : Object.keys(PARTNER);
  return ids.map((id) => ({ id, rank: 1, isNew: true, rarity: STAMP_BY_ID[id].rarity }));
}
