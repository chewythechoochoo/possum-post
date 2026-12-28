// Every written encounter on a route: events, forks, and what enemies say when you meet or lose to them.
//
// Option functions receive a context `c` built by core/run.js:
//   c.run, c.rng, c.data (what this event rolled when it appeared), c.coins, c.tomorrow, c.endless
//   c.hp(frac) c.healing(frac)       a share of max HP as a number, and how much of it would heal right now
//   c.heal(frac) c.hurt(frac)        change HP, returning the amount; hurt never kills
//   c.earn(n) c.pay(n) c.boost(mods) c.xp(n) c.addReroll(n)
//   c.draft(pool) c.fight(options) c.addStamp(id, ranks) c.removeStamp(id) c.stampName(id)
//   c.rankableStamps() c.standardStamps() c.priorityStamps() c.goldenStamps() c.stampOffer()
//   c.deliveryDays() c.pickDeliveryDay() c.scheduleDelivery(day) c.skipTomorrow()
// `blocked(c)` returns the reason an option cannot be chosen. `resolve(c)` applies it and returns the outcome.

const PRICES = { standard: 20, priority: 35, golden: 80 };

const pct = (x) => `${Math.round(x * 100)}%`;
const heals = (c, frac) => `Heal ${pct(frac)} of max health${c.healing(frac) ? ` (+${c.healing(frac)})` : ''}.`;
const gained = (hp) => (hp ? ` +${hp} health.` : '');
const needs = (coins) => (c) => (c.coins < coins ? `You have ${c.coins}.` : null);
const outcome = (title, text, good = null) => ({ title, text, good });

const BLESSINGS = [
  { id: 'lifting', label: 'Advice on lifting', detail: '+10% attack this route.', mods: { atkPct: 0.1 },
    text: "'From the knees,' he says. You have been doing it from the ears." },
  { id: 'lunch', label: 'Advice on lunch', detail: '+12% max health this route.', mods: { hpPct: 0.12 },
    text: "'Have it,' he says. You wait for the rest. That is the advice." },
  { id: 'dogs', label: 'Advice on dogs', detail: '+4 defence this route.', mods: { def: 4 },
    text: "'Be a fence,' he says. You think about fences until it helps." },
  { id: 'corners', label: 'Advice on corners', detail: '+8% crit chance this route.', mods: { crit: 0.08 },
    text: "'An envelope has four,' he says. 'Most people only use the one.'" },
  { id: 'pace', label: 'Advice on pace', detail: '+8% combo chance this route.', mods: { combo: 0.08 },
    text: "'Never hurry,' he says, over the course of an hour. You leave very quickly." },
  { id: 'complaints', label: 'Advice on complaints', detail: '+10% counter chance this route.', mods: { counter: 0.1 },
    text: "'Always reply,' he says. 'Promptly, and from close range.'" },
];
const BLESSING_BY_ID = Object.fromEntries(BLESSINGS.map((b) => [b.id, b]));

const blessingOption = (index) => ({
  id: `blessing${index + 1}`,
  label: (c) => BLESSING_BY_ID[c.data.blessings[index]].label,
  detail: (c) => BLESSING_BY_ID[c.data.blessings[index]].detail,
  resolve(c) {
    const blessing = BLESSING_BY_ID[c.data.blessings[index]];
    c.boost(blessing.mods);
    return outcome(blessing.label, `${blessing.text} ${blessing.detail}`, true);
  },
});

const SMALL_WISHES = [
  { mods: { atkPct: 0.05 }, text: '+5% attack' },
  { mods: { hpPct: 0.06 }, text: '+6% max health' },
  { mods: { def: 2 }, text: '+2 defence' },
];

const shopOption = (index) => ({
  id: `stamp${index + 1}`,
  label: (c) => {
    const { id, price } = c.data.stock[index];
    return `${c.stampName(id)}, ${price} coins`;
  },
  detail: (c) => {
    const { rank, text } = c.data.stock[index];
    return `${rank > 1 ? `Rank ${rank - 1} to ${rank}` : 'New'}. ${text}`;
  },
  blocked: (c) => needs(c.data.stock[index].price)(c),
  stampId: (c) => c.data.stock[index].id,
  resolve(c) {
    const { id, price } = c.data.stock[index];
    c.pay(price);
    c.addStamp(id, 1);
    return outcome('Sold', `He wraps ${c.stampName(id)} in a leaf and addresses you as 'Sir, Madam or Possum'.`, true);
  },
});

export const EVENTS = [
  {
    id: 'campfire',
    title: 'Campfire',
    img: 'npc_campfire',
    texts: [
      "Someone has left a fire burning and a sign: 'Please enjoy responsibly.' You intend to.",
      'A small fire in a neat ring of stones. You sit at the recommended distance.',
      "The fire is lit, the log is dry, and there is a card on it that says 'Staff only'. You are staff.",
    ],
    options: [
      {
        id: 'rest',
        label: 'Rest',
        detail: (c) => heals(c, 0.35),
        resolve(c) {
          const amount = c.heal(0.35);
          return outcome('Rested', `You sleep in a tight curl, which is the approved shape.${gained(amount)}`, true);
        },
      },
      {
        id: 'sharpen',
        label: 'Sharpen your letters',
        detail: 'One random stamp you own goes up a rank.',
        blocked: (c) => (c.rankableStamps().length ? null : 'None of yours can.'),
        resolve(c) {
          const { id, rank } = c.rng.pick(c.rankableStamps());
          c.addStamp(id, 1);
          return outcome(
            'Sharpened',
            `${c.stampName(id)} is now rank ${rank + 1}. Nobody should lick these envelopes again.`,
            true,
          );
        },
      },
    ],
  },
  {
    id: 'vending',
    title: 'Snack machine',
    img: 'npc_vending',
    available: (c) => c.coins >= 15,
    texts: [
      'A snack machine stands alone in a field. It is plugged into nothing and humming.',
      'A snack machine. Every button is labelled B4. You respect a firm position.',
    ],
    options: [
      {
        id: 'buy',
        label: 'Insert 15 coins',
        detail: '50%: heal 30% of max health. 35%: +8% attack this route. 15%: it keeps the money.',
        blocked: needs(15),
        resolve(c) {
          c.pay(15);
          const roll = c.rng.next();
          if (roll < 0.5) {
            const amount = c.heal(0.3);
            return outcome('A warm sandwich', `You asked for crisps. You do not write in to complain.${gained(amount)}`, true);
          }
          if (roll < 0.85) {
            c.boost({ atkPct: 0.08 });
            return outcome('A small tin', "The label says 'Vim'. Your throwing arm feels promoted. +8% attack.", true);
          }
          return outcome('Thank you', 'The screen reads THANK YOU FOR YOUR DONATION. It is a nice way to put it.', false);
        },
      },
      {
        id: 'leave',
        label: 'Walk on',
        detail: 'Nothing happens. You keep your coins.',
        resolve: () => outcome('Not today', 'The humming drops by half a tone. You choose not to read into it.'),
      },
    ],
  },
  {
    id: 'tortoise',
    title: 'Retired postman',
    img: 'npc_tortoise',
    roll: (c) => ({ blessings: c.rng.shuffle(BLESSINGS.map((b) => b.id)).slice(0, 2) }),
    texts: [
      "An old tortoise in an old cap. 'I had this route for fifty years,' he says. 'I have nearly finished it.'",
      "A tortoise in a postal cap has two pieces of advice, and time for one. He checks his watch. It is a sundial.",
    ],
    options: [blessingOption(0), blessingOption(1)],
  },
  {
    id: 'fox',
    title: 'Fox notary',
    img: 'npc_fox',
    texts: [
      "A fox has set up a desk in the road. 'A formality,' he says, turning several pages at once.",
      "'Sign here, here, and here,' says the fox. The third 'here' is your health.",
    ],
    options: [
      {
        id: 'sign',
        label: 'Sign at the bottom',
        detail: (c) => `Choose 1 of 3 golden stamps. Max health -20% this route (-${c.hp(0.2)}).`,
        blocked: (c) => (c.goldenStamps().length ? null : 'You already hold them all.'),
        resolve(c) {
          c.boost({ hpPct: -0.2 });
          c.draft('golden');
          return outcome('Signed', 'He stamps your copy, his copy, and a third copy he will not discuss.', true);
        },
      },
      {
        id: 'decline',
        label: 'Decline politely',
        detail: 'Nothing happens.',
        resolve: () =>
          outcome('Declined', "'The most sensible thing I have heard all week,' says the fox, and has you initial it."),
      },
    ],
  },
  {
    id: 'well',
    title: 'Wishing well',
    img: 'npc_well',
    available: (c) => c.coins >= 10,
    texts: [
      "A well with a plaque: 'Wishes are processed in the order received.' There is a ticket dispenser.",
      "A wishing well. A note on the bucket says 'No wishing for more buckets'. Something happened here.",
    ],
    options: [
      {
        id: 'small',
        label: 'Toss 10 coins',
        detail: '60%: +5% attack, +6% max health or +2 defence this route. 40%: nothing, and the coins are gone.',
        blocked: needs(10),
        resolve(c) {
          c.pay(10);
          if (c.rng.chance(0.6)) {
            const wish = c.rng.pick(SMALL_WISHES);
            c.boost(wish.mods);
            return outcome('Granted, in part', `A damp voice reads out your wish and corrects the grammar. ${wish.text}.`, true);
          }
          return outcome('Splash', 'You hear your coins land on a great many other coins. Your number is not called.', false);
        },
      },
      {
        id: 'big',
        label: 'Toss 40 coins',
        detail: '90%: choose 1 of 3 priority stamps. 10%: nothing, and the coins are gone.',
        blocked: needs(40),
        resolve(c) {
          c.pay(40);
          if (c.rng.chance(0.9)) {
            c.draft('priority');
            return outcome('Express wish', 'The well coughs up an envelope. It is completely dry. You do not ask.', true);
          }
          return outcome('A larger splash', 'The well burps. It sounds sorry about it.', false);
        },
      },
      {
        id: 'leave',
        label: 'Keep your coins',
        detail: 'Nothing happens.',
        resolve: () => outcome('No wish', 'You wish it a good afternoon. That one is free.'),
      },
    ],
  },
  {
    id: 'parcel',
    title: 'Lost parcel',
    img: 'npc_parcel',
    available: (c) => c.deliveryDays().length > 0,
    roll: (c) => ({ dueDay: c.pickDeliveryDay() }),
    texts: [
      "A parcel sits in the road. The label says only: 'You will know.' You do not.",
      'A parcel, alone, in the rain that is only falling on the parcel. It has no return address.',
    ],
    options: [
      {
        id: 'open',
        label: 'Open it',
        detail: '40%: 40 coins. 30%: heal 30% of max health. 30%: a fight.',
        resolve(c) {
          const roll = c.rng.next();
          if (roll < 0.4) {
            c.earn(40);
            return outcome('Contents: coins', "Forty coins and a note: 'For whoever opens this.' That settles the legal question.", true);
          }
          if (roll < 0.7) {
            const amount = c.heal(0.3);
            return outcome('Contents: soup', `Hot soup, loose in the box. You manage.${gained(amount)}`, true);
          }
          c.fight();
          return outcome('Contents: occupied', 'Something inside was posting itself somewhere nice. This is not it.', false);
        },
      },
      {
        id: 'carry',
        label: 'Carry it',
        detail: (c) => `Delivered on day ${c.data.dueDay}. It pays one stamp.`,
        resolve(c) {
          c.scheduleDelivery(c.data.dueDay);
          return outcome('Taken into care', 'You put it under one arm. It shifts a little, to get comfortable.', true);
        },
      },
    ],
  },
  {
    id: 'beetle',
    title: 'Beetle peddler',
    img: 'npc_beetle',
    available: (c) => c.coins >= 20,
    roll: (c) => ({
      stock: c.stampOffer().map((s) => ({ ...s, price: PRICES[s.rarity] })),
    }),
    texts: [
      'A beetle opens his coat. It is lined with stamps, which is legal, and a sandwich, which is not.',
      "'Fell off the back of a post office,' says the beetle. You were there. It did.",
    ],
    options: (data) => [
      ...data.stock.map((_, i) => shopOption(i)),
      {
        id: 'sandwich',
        label: 'The sandwich, 20 coins',
        detail: (c) => heals(c, 0.4),
        blocked: needs(20),
        resolve(c) {
          c.pay(20);
          const amount = c.heal(0.4);
          return outcome('One sandwich', `Mostly crust and confidence. You feel much better.${gained(amount)}`, true);
        },
      },
      {
        id: 'leave',
        label: 'Just looking',
        detail: 'Nothing happens.',
        resolve: () => outcome('Just looking', "'Everyone is,' says the beetle, and closes his coat with dignity."),
      },
    ],
  },
  {
    id: 'badger',
    title: 'Badger collector',
    img: 'npc_badger',
    available: (c) => c.run.stamps.length > 0,
    texts: [
      'A badger with a magnifying glass asks to see your collection. He is already breathing on it.',
      "'I collect,' says the badger. You wait for him to say what. He does not.",
    ],
    options: [
      {
        id: 'trade',
        label: 'Trade a stamp',
        detail: 'Swap one random standard stamp for a random priority stamp of the same rank.',
        blocked: (c) => {
          if (!c.standardStamps().length) return 'You have no standard stamps.';
          return c.priorityStamps().length ? null : 'He has nothing new for you.';
        },
        resolve(c) {
          const given = c.rng.pick(c.standardStamps());
          const received = c.rng.pick(c.priorityStamps());
          c.removeStamp(given.id);
          c.addStamp(received, given.rank);
          return outcome(
            'Traded',
            `He takes ${c.stampName(given.id)} and hands you ${c.stampName(received)}. You both feel you won, which is rare.`,
            true,
          );
        },
      },
      {
        id: 'appraise',
        label: 'Have it appraised',
        detail: '+20 coins.',
        resolve(c) {
          c.earn(20);
          return outcome('Appraised', "'Mint,' he whispers, and pays you twenty coins for the privilege of whispering it.", true);
        },
      },
    ],
  },
  {
    id: 'signpost',
    title: 'Crooked signpost',
    img: 'npc_signpost',
    available: (c) => ['fight', 'event'].includes(c.tomorrow?.kind),
    texts: [
      "A signpost points left, right and down. Someone has written 'Sorry' on the back.",
      'The signpost points two ways and leans a third. You feel it is trying to tell you something, slowly.',
    ],
    options: [
      {
        id: 'shortcut',
        label: 'Take the shortcut',
        detail: (c) => `Skip day ${c.tomorrow.day} (${c.tomorrow.label.toLowerCase()}). No coins for the missed day.`,
        resolve(c) {
          c.skipTomorrow();
          return outcome('Shortcut', 'It goes through a wardrobe and a short meeting. You come out a day ahead.', true);
        },
      },
      {
        id: 'explore',
        label: 'Have a look around',
        detail: '50%: find 30 coins. 50%: a fight for double experience.',
        resolve(c) {
          if (c.rng.chance(0.5)) {
            c.earn(30);
            return outcome('Lost property', "Thirty coins in a tin marked 'Signpost Repairs'. You leave a kind note.", true);
          }
          c.fight({ xpMult: 2 });
          return outcome('Found something', 'The third direction was somebody. They were enjoying the quiet.', false);
        },
      },
    ],
  },
  {
    id: 'mailbox',
    title: 'Sleeping mailbox',
    img: 'en_chompbox',
    texts: [
      'A mailbox is asleep across the whole path. It is muttering a postcode.',
      'A mailbox snores with its flap open. There is a letter on its tongue. It is for the mailbox.',
    ],
    options: [
      {
        id: 'sneak',
        label: 'Sneak past',
        detail: (c) => `70%: you get by. 30%: it bites first (-${c.hp(0.1)} health), then a fight.`,
        resolve(c) {
          if (c.rng.chance(0.7)) {
            return outcome('Undetected', 'It sighs and turns over. You tuck its flag in and move along.', true);
          }
          const amount = c.hurt(0.1);
          c.fight({ enemies: ['chompbox'] });
          return outcome('Detected', `You step on a leaf. It was the loud kind. The mailbox bites first. -${amount} health.`, false);
        },
      },
      {
        id: 'fight',
        label: 'Wake it up',
        detail: 'Fight one Chompbox for double experience.',
        resolve(c) {
          c.fight({ enemies: ['chompbox'], xpMult: 2 });
          return outcome('Good morning', 'You knock twice and step back. It had been having such a nice postcode.');
        },
      },
    ],
  },
  {
    id: 'rain',
    title: 'Rainstorm',
    img: 'npc_signpost',
    texts: [
      'The sky has opened without an appointment. The signpost has given up and is pointing at the ground.',
      'It is raining sideways, in both directions. The post is meant to be kept dry. So, in theory, are you.',
    ],
    options: [
      {
        id: 'push',
        label: 'Push on',
        detail: (c) => `-12% of max health (-${c.hp(0.12)}). +25 experience. The next level needs ${c.run.xpNext - c.run.xp}.`,
        blocked: (c) => (c.run.hp > c.hp(0.12) ? null : 'You are too hurt for weather.'),
        resolve(c) {
          const amount = c.hurt(0.12);
          c.xp(25);
          return outcome('Character building', `You arrive wet, late, and slightly wiser. -${amount} health, +25 experience.`, true);
        },
      },
      {
        id: 'shelter',
        label: 'Shelter',
        detail: (c) => heals(c, 0.1),
        resolve(c) {
          const amount = c.heal(0.1);
          return outcome('Sheltered', `You wait under a cow. The cow asks no questions.${gained(amount)}`, true);
        },
      },
    ],
  },
  {
    id: 'form',
    title: 'Form 27-B',
    img: 'npc_fox',
    texts: [
      'The fox needs you to complete Form 27-B. It asks for your name, your route, and your reasons.',
      'Form 27-B has one page, and Form 27-A to explain it. Form 27-A has been withdrawn.',
    ],
    options: [
      {
        id: 'honest',
        label: 'Fill it in honestly',
        detail: '+10% defence and +10% max health this route.',
        resolve(c) {
          c.boost({ defPct: 0.1, hpPct: 0.1 });
          return outcome('In good order', 'Every box is full and nothing touches the lines. You feel structurally sound.', true);
        },
      },
      {
        id: 'creative',
        label: 'Fill it in creatively',
        detail: (c) => `50%: choose 1 of 3 priority stamps. 50%: lose 10% of max health (-${c.hp(0.1)}).`,
        resolve(c) {
          if (c.rng.chance(0.5)) {
            c.draft('priority');
            return outcome('Approved', "Under 'Occupation' you put 'Admiral'. A commission arrives before the ink is dry.", true);
          }
          const amount = c.hurt(0.1);
          return outcome('Audited', `Under 'Occupation' you put 'Admiral'. The paperwork falls on you from a height. -${amount} health.`, false);
        },
      },
    ],
  },
  {
    id: 'help',
    title: 'A bag on a hill',
    img: 'npc_tortoise',
    available: (c) => !c.endless,
    texts: [
      'The tortoise has a heavy bag and a steep hill. He has no opinion about which should win.',
      "'I am not stuck,' says the tortoise, halfway up. 'I am between deliveries.'",
    ],
    options: [
      {
        id: 'lend',
        label: 'Give him 25 coins',
        detail: 'Clear this route and he returns 70. Otherwise they are his.',
        blocked: needs(25),
        resolve(c) {
          c.pay(25);
          c.run.mods.loan = 70;
          return outcome('A fair arrangement', "He writes you a receipt. It takes until dusk. 'Seventy,' it says, underlined.");
        },
      },
      {
        id: 'carry',
        label: 'Carry his bag',
        detail: '+8% attack this route.',
        resolve(c) {
          c.boost({ atkPct: 0.08 });
          return outcome('Carried', 'It is full of paving stones. He collects them. Your arms are better for it. +8% attack.', true);
        },
      },
    ],
  },
  {
    id: 'picnic',
    title: 'Very quiet picnic',
    img: 'npc_campfire',
    texts: [
      "A picnic is laid out for one. There is a name card. It says 'Mail carrier'. You do not know anybody.",
      'A blanket, a basket, and nobody. The sandwiches have been cut into envelopes.',
    ],
    options: [
      {
        id: 'eat',
        label: 'Eat',
        detail: (c) => heals(c, 0.25),
        resolve(c) {
          const amount = c.heal(0.25);
          return outcome('Lunch', `Excellent egg sandwiches. You leave a note: 'To whom it may concern, thank you.'${gained(amount)}`, true);
        },
      },
      {
        id: 'pack',
        label: 'Pack it for later',
        detail: '+1 stamp swap this route.',
        resolve(c) {
          c.addReroll(1);
          return outcome('Packed', 'You fold it all into one napkin. You now have options. +1 stamp swap.', true);
        },
      },
      {
        id: 'nap',
        label: 'Have a nap',
        detail: 'Your next 3 fights start with +1 Play Dead use.',
        resolve(c) {
          c.run.mods.napFights = 3;
          return outcome('Convincing', 'You lie very still. A passing hiker removes his hat. It is good practice.', true);
        },
      },
    ],
  },
];

// Where a carried parcel ends up. It takes over the day it is due, so it is never drawn at random.
export const DELIVERY_EVENT = {
  id: 'delivery',
  label: 'Parcel delivery',
  title: 'Parcel delivered',
  img: 'npc_parcel',
  texts: [
    "The parcel starts to purr outside a very small door. The door opens. 'Oh, good,' says nobody you can see.",
    "The label has changed. It now says 'Here'. It is addressed to a tree stump. The stump has a pen ready.",
  ],
  options: [
    {
      id: 'collect',
      label: 'Get a signature',
      detail: 'Choose 1 of 3 stamps.',
      resolve(c) {
        c.draft('normal');
        return outcome('Signed for', "The signature is a small smudge. It matches yours. You file that under 'Later'.", true);
      },
    },
  ],
};

export const EVENT_BY_ID = Object.fromEntries([...EVENTS, DELIVERY_EVENT].map((e) => [e.id, e]));

export const FORK_TEXTS = [
  'The road splits in two. Both halves look confident.',
  'A fork in the road. Someone has polished it.',
  'Two paths. The map shows one, and a drawing of a duck.',
  'The path divides. You are asked to choose a side, and to keep to it.',
];

// Each fork offers one option from `calm` and one from `bold`, in random order.
export const FORKS = [
  {
    id: 'longway',
    mood: 'calm',
    label: 'The long way round',
    icon: 'ic_heart',
    detail: (c) => heals(c, 0.2),
    resolve(c) {
      const amount = c.heal(0.2);
      return outcome('The long way round', `There is a bench every forty steps. You inspect each one.${gained(amount)}`, true);
    },
  },
  {
    id: 'orchard',
    mood: 'calm',
    label: 'Through the orchard',
    icon: 'ic_coin',
    detail: 'Find 30 coins.',
    resolve(c) {
      c.earn(30);
      return outcome('Through the orchard', 'Thirty coins under the money tree. It is a pear tree. It is doing its best.', true);
    },
  },
  {
    id: 'hut',
    mood: 'calm',
    label: 'Past the sorting hut',
    icon: 'ic_reroll',
    detail: (c) => `+1 stamp swap. ${heals(c, 0.08)}`,
    resolve(c) {
      c.addReroll(1);
      const amount = c.heal(0.08);
      return outcome('Past the sorting hut', `They give you tea and a second opinion. +1 stamp swap.${gained(amount)}`, true);
    },
  },
  {
    id: 'bramble',
    mood: 'bold',
    label: 'Bramble shortcut',
    icon: 'ic_letter',
    detail: 'A harder fight: enemies +25% health, +15% attack. Win for an extra stamp.',
    resolve(c) {
      c.fight({ hard: { hp: 1.25, atk: 1.15 }, reward: 'normal' });
      return outcome('Bramble shortcut', 'The brambles let you in quite easily. Then they close.');
    },
  },
  {
    id: 'toll',
    mood: 'bold',
    label: 'The toll bridge',
    icon: 'ic_wax',
    available: (c) => c.coins >= 30,
    detail: 'Pay 30 coins. Choose 1 of 3 priority stamps.',
    resolve(c) {
      c.pay(30);
      c.draft('priority');
      return outcome('The toll bridge', 'The troll gives you change, a receipt, and something from under the counter.', true);
    },
  },
  {
    id: 'hill',
    mood: 'bold',
    label: 'Straight up the hill',
    icon: 'ic_atk',
    detail: (c) => `+10% attack this route. Lose 12% of max health (-${c.hp(0.12)}).`,
    resolve(c) {
      const amount = c.hurt(0.12);
      c.boost({ atkPct: 0.1 });
      return outcome('Straight up the hill', `There is nobody at the top, but there is post for them. +10% attack, -${amount} health.`, true);
    },
  },
];

export const FORK_BY_ID = Object.fromEntries(FORKS.map((f) => [f.id, f]));

export const ENCOUNTER_LINES = {
  chompbox: [
    'A mailbox opens. It has teeth, which is not standard.',
    'This mailbox would like to make a collection.',
    'The mailbox gives its last postman five stars. It says he was tender.',
    "The slot says 'Letters'. The mailbox says it is flexible.",
  ],
  hedgefund: [
    'A hedge in a tie blocks the path. It says your route is underperforming.',
    'The hedge has an opportunity for you. The opportunity is thorns.',
    'A hedge would like five minutes of your time and forty percent of your letters.',
    "'We are in a period of growth,' says the hedge. It is April.",
  ],
  sprinkler: [
    'The sprinkler turns to face you. Tick. Tick. Tick.',
    'The sprinkler has decided that you are lawn.',
    'A sprinkler looks at you over one shoulder, and then over the other shoulder.',
    'The sprinkler is on a timer. You are what it was timing.',
  ],
  doghouse: [
    "The doghouse stands up. The nameplate says 'Doug'. Doug has not been walked.",
    'Doug has a strict policy on postmen. It is the usual one.',
  ],
  binsworth: [
    "Inspector Binsworth lifts his lid. 'Papers,' he says. He is already holding your papers.",
    "'Random inspection,' says Inspector Binsworth, who has been waiting here since Tuesday.",
  ],
  brollybat: [
    'A bat opens like an umbrella. It is not here about the rain.',
    'The bat hangs upside down and says you are the one standing wrong.',
    'A folded bat falls out of a tree, opens on the third try, and pretends that was the first.',
    "Someone's umbrella has found its own way home. Its home is your face.",
  ],
  newtspaper: [
    'A newt unrolls himself. The headline is about you. It is not flattering.',
    "'Extra,' says the newt, though nobody has asked for more.",
    'The newt has two sources saying you will lose this. Both of them are the newt.',
    'The newt would like a comment. You say good afternoon. He writes down something else.',
  ],
  puddle: [
    'The puddle has eyes. You had already decided to go around.',
    'The puddle asks how deep you think it is. This is how it gets people.',
    'The puddle was here first, and has been here since this morning.',
    'You step over a puddle. It steps with you.',
  ],
  luggage: [
    'A suitcase has been going round in circles for eleven years. It believes it is yours.',
    'The suitcase has been searched so often that it has started searching back.',
  ],
  bathilda: [
    "Duchess Bathilda rises from her bath. 'You are early,' she says. You are not.",
    "'One does not simply knock,' says Duchess Bathilda, reaching for the heavy soap.",
  ],
  snowgrump: [
    'The snowman does not want any post. He does not want any weather either.',
    'The snowman says there was a sign. He is standing on it.',
    "'You are letting the cold out,' says the snowman, on a mountain.",
    'Someone built him, dressed him, and left. You are the first person he has told.',
  ],
  prickicle: [
    'A frozen cactus asks for a hug. You remember the training video.',
    'The cactus stands very still and hopes you will do the rest.',
    'An icicle with spines. Two warnings for the price of one.',
    'The cactus moved here for the dry air. It has had some time to be angry about that.',
  ],
  sledgoat: [
    'A goat on a sled. He has right of way. He has always had right of way.',
    'The goat has no brakes and no regrets, and has been asked to work on both.',
    'You hear a bell, a scraping sound, and a goat being very sure of himself.',
    "The sled has a sticker that says 'How is my driving?' There is no number.",
  ],
  yak: [
    'The yak has a short message for you. It will take all afternoon.',
    "'I will not keep you,' says the yak, sitting down on the path.",
  ],
  undeliverable: [
    'Every letter that never arrived has arrived. It would like a word.',
    'It is made of lost mail, and it knows your handwriting.',
  ],
  gnome: [
    'A garden gnome has been waiting for somebody to step on the grass. You are near the grass.',
    "'I own this,' says the gnome. He points at the gate, the path, and you.",
    'The gnome is calm now. He says that this is about to change.',
    'A gnome counts to ten under his breath. He is already at eight.',
  ],
  bin: [
    'It is not collection day. The bin has come out anyway.',
    'The bin lifts its lid to say something. You would rather it had not.',
    'A bin rolls out in front of you. Something inside it is ticking, or dripping.',
    "The label says 'General Waste'. The bin would like to discuss promotion.",
  ],
  mower: [
    'A mower comes over the lawn with nobody on it. The daisy was already there, it says.',
    'Morris has cut every lawn in the street. He is looking at you the way he looks at lawns.',
  ],
  tibbs: [
    "Chairwoman Tibbs lowers her binoculars. 'Fourteen minutes late,' she says. She has it in writing.",
    'The armchair turns around slowly. The Neighbourhood Watch has been watching.',
  ],
  nettle: [
    "'Come here and let me look at you,' says Aunt Nettle. You know how this ends.",
    'Aunt Nettle offers you a hand. It has a great many leaves.',
    'Aunt Nettle says you never write. You are holding a bag of letters.',
    'She has pearls, a handbag, and no intention of letting you past.',
  ],
  clam: [
    'The clam has been registered, insured and signed for. It will not be opened.',
    'A clam asks for the password. It shuts before you can answer.',
    'There is a lock on the clam. The clam says it is for your protection.',
    'You knock on the clam. It says it is out.',
  ],
  heron: [
    "'I put it to you,' says the heron, standing on one leg, 'that you are standing on two.'",
    'The heron has prepared a statement. It is four hundred pages and slightly damp.',
  ],
  inkwell: [
    "Postmistress Inkwell stamps eight forms at once. None of them are yours. 'Next,' she says.",
    'The Postmistress looks at you over her glasses. There is no queue, but you are at the back of it.',
  ],
  coldcase: [
    'A briefcase, frozen in a block of ice. It has some questions about the ninth of March.',
    'The ice block tips its hat. It says the trail has gone cold. So has everything else.',
    'It has been investigating the same icicle since 1987. You are its first lead.',
    "'Where were you last winter?' asks the ice. You were here. This does not help.",
  ],
  caroler: [
    'A hare opens a songbook. There are thirty-one verses, and she has seen you.',
    "'This next one has actions,' says the hare. The actions are hitting you.",
    'Carol sings so that others may fight. She is quite open about it.',
    'You reach for some change. She says it is far too late for that.',
  ],
  walrus: [
    "Major Tusk inspects you. 'I have seen every trick there is,' he says. 'Twice.'",
    'The Major has forty years of service and one war story. You are in for both.',
  ],
  glacier: [
    'The mountain says good morning. It began saying it on Tuesday.',
    'Grandfather Glacier checks his watch. He has been on his way to fight you since the last ice age.',
  ],
};

// Added to the encounter line when the enemy at the front is not alone.
export const GROUP_LINES = {
  2: ['It has brought a colleague.', 'There is another one behind it, taking notes.'],
  3: ['They have formed an orderly queue.', 'You are outnumbered, but better dressed.'],
};

export const DEFEAT_LINES = {
  chompbox: 'You have been posted. The next collection is at nine.',
  hedgefund: 'You have been acquired. The hedge is calling it a merger.',
  sprinkler: 'You are now the greenest thing on the lawn.',
  doghouse: 'Doug sits on you until the office calls back. The office is at lunch.',
  binsworth: 'There is a stamp on your forehead. It says DENIED. The print is very crisp.',
  brollybat: 'You were folded, shaken out, and left by the door.',
  newtspaper: 'You made the front page. Below the fold, but still.',
  puddle: 'The puddle is slightly deeper now, and has your cap on.',
  luggage: 'You have been checked in. Please wait at carousel four.',
  bathilda: 'The Duchess has finished with the bath. You are asked to clean the ring.',
  snowgrump: 'You are a snowman now. It is seasonal work.',
  prickicle: "You hugged it. The report will say 'contact'.",
  sledgoat: 'The goat did not stop. Goats are not required to stop.',
  yak: 'You lost consciousness during the second anecdote. There are nine.',
  undeliverable: "You have been marked 'Return to office'. It is the fastest delivery all week.",
  gnome: 'You are in the flower bed now. He has given you a small fishing rod.',
  bin: 'You have been sorted. You are recyclable, which is something.',
  mower: 'You have been mown. It is a very even finish.',
  tibbs: 'It has been noted. All of it has been noted.',
  nettle: 'She only wanted a hug. The office is sending ointment.',
  clam: 'You are inside the clam. It is quiet, and a little salty.',
  heron: 'The court finds against you. The court is a heron.',
  inkwell: 'You have been stamped eight times. Four of them say URGENT.',
  coldcase: 'You have been filed as evidence. It is very well refrigerated.',
  caroler: 'You heard all thirty-one verses. Nobody has heard all thirty-one before.',
  walrus: 'You have been relieved of duty. The Major salutes, slightly too late.',
  glacier: 'It took him all day to fall on you. He was very thorough.',
};

export const ABANDON_LINES = [
  'You turn around and walk back. Somebody at the office puts the kettle on.',
  'You hand in the bag early. Nobody minds. The bag looks grateful.',
  "You write 'Not today' on the form. There is a box for that. It is quite a large box.",
];
