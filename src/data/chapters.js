// Chapters, how their routes are laid out, and which enemies live there.
// The first boss of a list guards the route until it is delivered once; after that any of them may turn up.

export const CHAPTERS = [
  {
    id: 1,
    name: 'Sunny Lane',
    bg: 'bg_lane',
    night: false,
    tagline: 'Pleasant hedges. Hostile mailboxes.',
    commons: ['chompbox', 'hedgefund', 'sprinkler', 'gnome', 'bin'],
    elites: ['doghouse', 'mower'],
    bosses: ['binsworth', 'tibbs'],
    endless: false,
  },
  {
    id: 2,
    name: 'Soggy Marsh',
    bg: 'bg_marsh',
    night: false,
    tagline: 'All mail arrives damp. This is considered normal.',
    commons: ['brollybat', 'newtspaper', 'puddle', 'nettle', 'clam'],
    elites: ['luggage', 'heron'],
    bosses: ['bathilda', 'inkwell'],
    endless: false,
  },
  {
    id: 3,
    name: 'Frostpeak Pass',
    bg: 'bg_frost',
    night: false,
    tagline: 'Delivery within 3 to 5 winters.',
    commons: ['snowgrump', 'prickicle', 'sledgoat', 'coldcase', 'caroler'],
    elites: ['yak', 'walrus'],
    bosses: ['undeliverable', 'glacier'],
    endless: false,
  },
  {
    id: 4,
    name: 'Night Shift',
    bg: 'bg_lane',
    night: true,
    tagline: 'No last stop. Overtime is not paid, but it is noticed.',
    commons: [
      'chompbox', 'hedgefund', 'sprinkler', 'gnome', 'bin',
      'brollybat', 'newtspaper', 'puddle', 'nettle', 'clam',
      'snowgrump', 'prickicle', 'sledgoat', 'coldcase', 'caroler',
    ],
    elites: ['doghouse', 'mower', 'luggage', 'heron', 'yak', 'walrus'],
    bosses: ['binsworth', 'tibbs', 'bathilda', 'inkwell', 'undeliverable', 'glacier'],
    endless: true,
  },
];

export const CHAPTER_BY_ID = Object.fromEntries(CHAPTERS.map((c) => [c.id, c]));

// Night Shift changes scenery every lap, in this order.
export const NIGHT_BACKGROUNDS = ['bg_lane', 'bg_marsh', 'bg_frost'];

// Fixed days, and how many of each kind fill the days that are left. `fills` are picked at random per route.
export const ROUTE_PLAN = {
  length: 25,
  fixed: {
    1: 'quiet', 2: 'fight', 3: 'event',
    6: 'fork', 13: 'fork', 21: 'fork',
    9: 'elite', 17: 'elite',
    16: 'camp', 24: 'camp',
    25: 'boss',
  },
  fills: [
    { fight: 8, event: 3, quiet: 3 },
    { fight: 7, event: 4, quiet: 3 },
  ],
};

// Night Shift repeats this lap for as long as you last. `growth` multiplies enemy stats once per finished lap,
// on top of the day curve, so that even a complete stamp collection meets its match.
export const LAP_PLAN = {
  length: 12,
  growth: { hp: 1.12, atk: 1.1 },
  fixed: { 1: 'quiet', 2: 'fight', 3: 'event', 6: 'elite', 8: 'fork', 11: 'camp', 12: 'boss' },
  fills: [{ fight: 3, event: 1, quiet: 1 }],
};

export const DAY_LABELS = {
  quiet: 'Quiet day',
  fight: 'Fight',
  event: 'Something ahead',
  camp: 'Camp',
  fork: 'Fork in the road',
  elite: 'Elite',
  boss: 'Boss',
};

const ANYWHERE_LINES = [
  "You deliver a letter addressed to 'Whoever Lives Here'. They are thrilled.",
  'You sort your letters by size, then by mood.',
  'A bird asks if there is anything for it. There is not. You both look at the ground for a while.',
  'You practise lying still. A beetle covers you with a leaf. Kind, but early.',
  'Someone has left you a biscuit under a stone. You take the biscuit and leave them the stone.',
  'Nothing happens. You log it in triplicate.',
  "You pass a gate marked 'Beware'. It does not go into detail.",
  'Lunch is a sandwich. You eat it in the order it was packed.',
  "You deliver a postcard. It says 'Wish you were here.' Briefly, you are.",
  'A letter in your bag is humming. It is not addressed to you, so you let it.',
  'You take the scenic route. It is four metres longer and has a bush.',
  'A customer asks if you are all right. You were only blinking.',
  'You return a parcel to its sender. The sender is relieved. The parcel is not.',
  'You find a lost glove. You deliver it to a hand.',
  'A small sign says you are being thanked for your patience. You had not noticed using any.',
  'You stop to retie your boots. You do not wear boots. It is still a nice stop.',
];

const LANE_LINES = [
  'A hedge wishes you good morning. You decide it was the wind. The hedge repeats itself.',
  "You pass fourteen 'No Junk Mail' signs and one 'Some Junk Mail, Please'.",
  'A garden gnome has moved since yesterday. You do not bring it up.',
  'A doormat says WELCOME. You thank it and stay on the path.',
  "A woman signs for a parcel with great care. It is her neighbour's. It always is.",
  'The cat at number nine accepts a letter, reads it, and closes the door.',
  'Someone has mowed the word SORRY into their lawn. You hope it got through.',
  'Number twelve and number fourteen are not speaking. You carry the silence between them.',
  'A garden hose lies across the path, being a snake. You step over it and say well done.',
  'You post a letter into a kennel. A paw takes it and hands you a form.',
  'Every lawn here is exactly the same height. So is every resident.',
  'A child sells you lemonade and asks if you need a receipt. You have rarely felt so understood.',
  "A man asks if his parcel has arrived. He is sitting on it. You point, using the approved gesture.",
];

const MARSH_LINES = [
  'Your left foot sinks. Your right foot waits for it.',
  'A frog signs for a parcel. The signature runs. Then the frog runs.',
  'The letters have gone soft. You deliver them gently, by the edges.',
  'The fog lifts, sees the marsh, and comes back down.',
  'You deliver a swimming certificate to a duck. It was a formality.',
  "You follow a sign that says 'Path'. It is floating.",
  'You wring out your cap. Something in it says thank you.',
  'A heron has stood on one leg all morning. You ask if everything is in order. It is.',
  "Someone's umbrella drifts by with someone's lunch in it. You wave them both through.",
  'A houseboat asks you to try again tomorrow. It is leaving tonight.',
  'You find a dry spot and stand on it for nine minutes. It is the best part of the week.',
  'The bog returns a letter you lost on Tuesday. It has been opened and the spelling corrected.',
  'A snail overtakes you. You agree not to discuss it.',
];

const FROST_LINES = [
  'The snow is fresh. The only footprints are yours, and a second set that is also yours.',
  'You deliver a fridge magnet. The customer has no fridge. The customer has a valley.',
  'Your breath freezes and falls off. You put it in the bin provided.',
  'A letter has frozen shut. You warm it under one arm until it is legal to deliver.',
  'A snowman holds out an arm for his post. There is something for him. It is a carrot.',
  'The avalanche warning is under an avalanche. You mark it as delivered.',
  'The wind takes your cap, thinks about it, and gives it back.',
  'You shout your name across the valley. The echo asks for identification.',
  'Someone has knitted a scarf for the signpost. You tuck the end in.',
  'An icicle lands exactly where you were. You thank it for waiting.',
  'The mountain hut has a guest book. The last entry is yours. It is dated next week.',
  'You can no longer feel your feet. They send word that they are fine.',
  'It snows upwards for an hour. You hold your letters down.',
];

const NIGHT_LINES = [
  'The streetlight flickers in code. You ask it to put that in writing.',
  'You deliver a letter at three in the morning. The recipient is up. They were expecting you.',
  'The moon is out. You check the list. It is allowed to be.',
  "An owl asks 'Who?' You show your badge.",
  'A house with no doors has left its letterbox open for you.',
  'Something large walks beside you for a mile, then turns off at the chip shop.',
  "You find a bag of the sun's post. It will have to wait until morning.",
  'All the shadows point left. You have a delivery on the right.',
  'A dream passes on its way to number six. You let it through first.',
  'The clock strikes thirteen and apologises.',
  'You are nocturnal. Nobody at the office has ever asked.',
  'The night bus slows down, looks at you, and thinks better of it.',
];

export const QUIET_LINES = {
  any: ANYWHERE_LINES,
  1: LANE_LINES,
  2: MARSH_LINES,
  3: FROST_LINES,
  4: NIGHT_LINES,
};

export const FIRST_DAY_LINES = {
  1: 'You clock in, straighten your cap, and take the bag. The bag is heavier than it was yesterday.',
  2: 'You clock in. The bag has been waterproofed. The map has not.',
  3: 'You clock in. They give you a scarf and ask you to sign for it, twice.',
  4: 'You clock in. The office is dark. Someone has left the kettle on for you.',
};

export const CLEAR_LINES = {
  1: 'Route complete. Sunny Lane has all of its mail and most of its hedges.',
  2: 'Route complete. The marsh has its letters. It has promised to dry them itself.',
  3: 'Route complete. The mountain has its mail. The office has run out of forms for this.',
};
