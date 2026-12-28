import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  newTrainingRun, newRun, travel, chooseEvent, startBattle, finishBattle, pickStamp, previewRoute, nextBoss, heroStats,
} from '../src/core/run.js';
import { defaultMeta, applyTraining, upgradeCost, buyUpgrade } from '../src/core/meta.js';
import { TRAINING, partnerOf } from '../src/data/training.js';
import { STAMPS, FAMILIES, familyCounts, STAMP_BY_ID } from '../src/data/stamps.js';
import { WORDS, wordsIn } from '../src/data/words.js';

// Plays a whole practice walk. `lieDown` says whether the player reacts to the red mark.
function walk({ first, second, advice, lieDown }) {
  const run = newTrainingRun({ meta: defaultMeta() });
  const seen = { fights: [], drafts: [], lowest: 1 };
  while (run.phase !== 'ended') {
    if (run.phase === 'travel') travel(run);
    else if (run.phase === 'event') chooseEvent(run, run.event.options[advice].id);
    else if (run.phase === 'draft') {
      seen.drafts.push({ options: run.draft.options.map((o) => o.id), partner: partnerOf(run.stamps) });
      pickStamp(run, seen.drafts.length === 1 ? first : second);
    } else {
      const battle = startBattle(run);
      const fight = { day: run.day, telegraphRound: null, special: false, fooled: false, couldLieDown: false };
      while (!battle.state.over) {
        const events = battle.next();
        if (events.some((e) => e.t === 'telegraph')) {
          fight.telegraphRound ??= battle.state.round;
          fight.couldLieDown ||= battle.canPlayDead();
          if (lieDown) events.push(...battle.playDead());
        }
        fight.special ||= events.some((e) => e.kind === 'special');
        fight.fooled ||= events.some((e) => e.t === 'fooled');
        seen.lowest = Math.min(seen.lowest, battle.state.hero.hp / battle.state.hero.maxHp);
      }
      seen.fights.push(fight);
      finishBattle(run, battle);
    }
  }
  return { run, seen };
}

const everyWalk = [0, 1, 2].flatMap((first) => [0, 1, 2].flatMap((second) => [0, 1].flatMap((advice) => (
  [true, false].map((lieDown) => ({ first, second, advice, lieDown }))))));

describe('the practice walk', () => {
  it('is won whatever the player picks, even without ever playing dead', () => {
    for (const choices of everyWalk) {
      const { run, seen } = walk(choices);
      assert.equal(run.result, 'win', JSON.stringify(choices));
      assert.equal(run.day, TRAINING.days.length);
      assert.ok(seen.lowest > 0.25, `${JSON.stringify(choices)} fell to ${seen.lowest}`);
    }
  });

  it('shows each lesson in the fight that explains it', () => {
    for (const choices of everyWalk) {
      const [watch, heavy, last] = walk(choices).seen.fights;
      const where = JSON.stringify(choices);
      assert.equal(watch.telegraphRound, null, 'the first fight has nothing to react to');
      assert.ok(watch.special, `the zip fills once in the first fight ${where}`);
      assert.ok(heavy.telegraphRound && heavy.couldLieDown, `a heavy hit is announced ${where}`);
      if (choices.lieDown) assert.ok(heavy.fooled, `and can be fooled ${where}`);
      assert.ok(last.telegraphRound && last.couldLieDown, `the last fight asks for it again ${where}`);
    }
  });

  it('offers a second stamp of the same family, which completes a pair', () => {
    for (const first of [0, 1, 2]) {
      const { run, seen } = walk({ first, second: 1, advice: 0, lieDown: true });
      assert.equal(seen.drafts.length, 2);
      assert.equal(seen.drafts[1].options[1], seen.drafts[1].partner);
      assert.ok(Object.values(familyCounts(run.stamps)).includes(2));
    }
  });

  it('previews its days and has no boss', () => {
    const run = newTrainingRun({ meta: defaultMeta() });
    assert.equal(nextBoss(run), null);
    assert.ok(previewRoute(run, 5).every((d) => d.label && !/undefined/.test(d.label)));
    assert.ok(heroStats(run).maxHp > 0);
  });

  it('pays for exactly one upgrade, once, and leaves records alone', () => {
    const meta = defaultMeta();
    const { run } = walk({ first: 0, second: 1, advice: 0, lieDown: true });
    const receipt = applyTraining(meta, run);
    assert.equal(receipt.coins, upgradeCost(meta, 'boots'));
    assert.equal(receipt.breakdown.reduce((sum, line) => sum + line.amount, 0), receipt.coins);
    assert.ok(receipt.breakdown.every((line) => line.amount > 0));
    assert.deepEqual([meta.stats.runs, meta.best, meta.cleared, meta.album], [0, {}, {}, {}]);
    assert.ok(buyUpgrade(meta, 'boots').ok);
    assert.equal(applyTraining(meta, run).coins, 0);
    assert.equal(meta.coins, 0);
  });

  it('does not change real routes', () => {
    const run = newRun({ chapterId: 1, meta: defaultMeta(), seed: 5 });
    assert.ok(!run.training && run.length === 25);
  });
});

describe('plain words', () => {
  it('explains the special words that stamps and set bonuses use', () => {
    const texts = [...STAMPS.map((s) => s.desc(1)), ...Object.values(FAMILIES).flatMap((f) => [f.two, f.four])];
    for (const text of texts) {
      assert.ok(!/\b(ATK|DEF|HP|XP)\b/.test(text), text);
      if (/combo|counter|crit|burn|zip|letter|shield|special delivery|defence/i.test(text)) assert.ok(wordsIn(text).length, text);
    }
    assert.ok(WORDS.every((w) => w.word && w.text.endsWith('.')));
    assert.equal(STAMP_BY_ID.doubleknock.desc(1), '+16% combo chance.');
  });
});
