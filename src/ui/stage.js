// The battle scene. DOM sprites over a sliding background, animated with the Web Animations API.
//
// Layers of one unit, outside in, so that motions never fight over the same transform:
//   st-body     where it goes: lunges, hops, falls
//   st-react    hit reactions
//   st-posture  lasting states: dazed, puzzled, trembling before a heavy attack
//   st-breath   idle breathing
//
// All durations are in milliseconds at 1x speed.

import { img, preload } from '../data/assets.js';
import { CARRIERS, CARRIER_POSES, forCarrier } from '../data/carriers.js';
import { ENEMIES } from '../data/enemies.js';
import { createFx, createMotion, draw, drawBubbleWrap, rand } from './fx.js';

// ---------------------------------------------------------------- staging

// Feet positions in percent of the scene, sizes in scene units (see --u in stage.css).
const HERO_SPOT = { x: 27, y: 79, size: 27 };
// The first companion walks behind the carrier, the second one in front.
const PARTY_SPOTS = [{ x: 10, y: 73.5, size: 16 }, { x: 12, y: 91, size: 16 }];
const NPC_SPOT = { x: 71, y: 79, size: 34 };
const ENEMY_SPOTS = {
  elite: { x: 71, y: 79, size: 41 },
  boss: { x: 71, y: 79.5, size: 46 },
  common: {
    1: [{ x: 72, y: 79, size: 32 }],
    2: [{ x: 61, y: 79.5, size: 26 }, { x: 85, y: 74, size: 25 }],
    3: [{ x: 55, y: 80, size: 22 }, { x: 72, y: 72.5, size: 21 }, { x: 88.5, y: 79.5, size: 22 }],
  },
};
// Tall pictures shrink a little, so that their names stay clear of the pause button and words fit above.
const SCALES = { heron: 0.82, bathilda: 0.94, undeliverable: 0.94 };

const GAITS = { snail: 'slide', crab: 'slide', moth: 'flutter', ladybird: 'flutter' };
const COMPANION_MOVES = { snail: 'slide', moth: 'flutter', ladybird: 'flutter', mole: 'burrow', frog: 'leap', crab: 'slam' };

// What the trick of a carrier looks like: `miss` floats over the carrier when it made a hit miss.
const TRICKS = {
  possum: { sound: 'playdead', miss: 'Missed', missSound: 'whiff' },
  armadillo: { sound: 'curl', miss: 'Bounced off', missSound: 'bounce' },
  pigeon: { sound: 'fly', miss: 'Missed', missSound: 'whiff', flies: true },
};

// Enemies whose normal attacks fly instead of bump.
const MISSILES = {
  sprinkler: { item: 'drop', size: 5, along: false, spin: 0, lift: 10, sound: 'letter' },
  snowgrump: { item: 'snowball', size: 8, along: false, spin: 200, lift: 14, sound: 'letter' },
  newtspaper: { item: 'newspaper', size: 11, along: false, spin: -540, lift: 12, sound: 'letter' },
  nettle: { item: 'leaf', size: 7, along: false, spin: -400, lift: 12, sound: 'letter' },
  caroler: { item: 'note', size: 8, along: false, spin: 30, lift: 16, sound: 'letter' },
  tibbs: { item: 'letter', size: 9, along: false, spin: -420, lift: 14, sound: 'letter' },
  inkwell: { item: 'blot', size: 8, along: false, spin: 200, lift: 12, sound: 'letter' },
};
const HEAVY_STAMPS = {
  binsworth: 'Denied', undeliverable: 'Returned', tibbs: 'Unacceptable', inkwell: 'Overdue', glacier: 'Eventually',
};
// Traits that take something from the carrier: what is thrown, and what it does.
const TRAIT_THROWS = {
  tibbs: { item: 'letter', size: 12, cost: 'Zip emptied' },
  inkwell: { item: 'blot', size: 12, cost: 'Play Dead -1' },
};

// Foreground plants per background. The post office has none.
const FOREGROUNDS = {
  bg_lane: { plants: ['tuft'], colour: '#7f9a58', size: 17 },
  bg_marsh: { plants: ['reed', 'tuft'], colour: '#7d9068', size: 15 },
  bg_frost: { plants: ['mound'], colour: '#eef5fb', size: 27 },
};

// ---------------------------------------------------------------- timing

const LUNGES = {
  basic: { windup: 140, dash: 110, hold: 90, back: 250, tilt: 9, rest: 150 },
  combo: { windup: 55, dash: 90, hold: 50, back: 200, tilt: 13, rest: 70 },
  counter: { windup: 40, dash: 100, hold: 60, back: 190, tilt: -14, rest: 60 },
  enemy: { windup: 150, dash: 110, hold: 70, back: 230, tilt: 9, rest: 60 },
  heavy: { windup: 260, dash: 210, hold: 120, back: 260, tilt: 14, rest: 40, leap: 0.5, heft: 0.16 },
  slide: { windup: 110, dash: 130, hold: 60, back: 200, tilt: 3, rest: 40 },
  flutter: { windup: 90, dash: 150, hold: 60, back: 200, tilt: 12, rest: 40, leap: 0.7 },
  leap: { windup: 120, dash: 190, hold: 60, back: 220, tilt: 6, rest: 40, leap: 1.2, heft: 0.14 },
  slam: { windup: 220, dash: 130, hold: 130, back: 240, tilt: 18, rest: 40, leap: 0.6, heft: 0.18 },
};

// Pause after an event outside an attack: [when the same kind follows, otherwise].
const PAUSES = {
  round: [0, 60],
  telegraph: [110, 260],
  burnTick: [50, 170],
  burn: [30, 100],
  stingTick: [50, 200],
  blast: [0, 200],
  trait: [60, 240],
  guard: [40, 180],
  heal: [60, 140],
  shield: [60, 150],
  charge: [0, 40],
  playdead: [0, 300],
  fooled: [0, 200],
  unfooled: [0, 80],
  stun: [0, 200],
  skip: [80, 260],
  confiscate: [0, 640],
  restore: [0, 420],
  revive: [0, 700],
  death: [80, 260],
};

const STEP = 290; // one hop of the walk
const WALK_PACE = 0.36; // scene widths per second
const FOREGROUND_PACE = 1.7; // times the background
const HIDDEN_BEAT = 600; // keeps fights from racing ahead in a hidden tab

const TONES = {
  basic: 'plain', combo: 'combo', counter: 'counter', letter: 'letter', special: 'special',
  pin: 'friend', companion: 'friend', heavy: 'heavy', multi: 'hurt', bounce: 'counter',
};
const SKIPS = { stun: 'Still dazed', chill: 'Brr', fooled: 'Still puzzled', slow: 'Not this round' };

// Events that belong to the attack before them.
const FOLLOW_UPS = new Set([
  'hit', 'miss', 'burn', 'burnTick', 'explode', 'heal', 'shield', 'zip', 'charge',
  'fooled', 'stun', 'debuff', 'reflect', 'revive', 'death', 'blast', 'sting', 'crack', 'trait',
]);
// An enemy that works itself up does so once it is back in its place.
const isFollowUp = (event) => FOLLOW_UPS.has(event.t) && !event.rage;

// ---------------------------------------------------------------- helpers

const el = (className, ...children) => {
  const node = document.createElement('div');
  node.className = className;
  node.append(...children);
  return node;
};

const sprite = (key) => {
  const node = document.createElement('img');
  node.className = 'st-sprite';
  node.alt = '';
  node.draggable = false;
  node.decoding = 'sync';
  node.src = img(key);
  return node;
};

const posesOf = (carrier) => CARRIER_POSES.map((pose) => [pose, `${CARRIERS[carrier].img}_${pose}`]);

const place = ({ x = 0, y = 0, lift = 0, turn = 0, sx = 1, sy = 1 }) =>
  `translate(${x}px, ${y - lift}px) rotate(${turn}deg) scale(${sx}, ${sy})`;

const placeShadow = ({ x = 0, y = 0, lift = 0, sx = 1, sy = 1 }, height) => {
  const shrink = Math.max(0, 1 - lift / (height * 1.6)) * Math.min(1, sy * 1.6);
  return `translate(${x}px, ${y}px) scale(${sx * shrink}, ${shrink})`;
};

// The engine reports a crack in the ice or an objection just before the hit that caused it. Here the hit comes first,
// so that everything else hangs from it.
function hitsFirst(events) {
  const sorted = [...events];
  for (let i = sorted.length - 2; i >= 0; i -= 1) {
    const { t } = sorted[i];
    if ((t === 'crack' || t === 'trait') && sorted[i + 1].t === 'hit') sorted.splice(i, 2, sorted[i + 1], sorted[i]);
  }
  return sorted;
}

// Groups one beat into attacks with everything they cause, and plain events in between.
function groupEvents(events) {
  const groups = [];
  let group = null;
  for (const event of events) {
    if (event.t === 'act') {
      group = { act: event, results: [] };
      groups.push(group);
    } else {
      if (!group || (group.act && !isFollowUp(event))) {
        group = { act: null, results: [] };
        groups.push(group);
      }
      group.results.push(event);
    }
  }
  return groups;
}

// Splits results into shots: each hit or miss together with what follows from it.
function splitShots(results) {
  const shots = [];
  for (const event of results) {
    if (event.t === 'hit' || event.t === 'miss' || shots.length === 0) shots.push([]);
    shots.at(-1).push(event);
  }
  return shots;
}

// ---------------------------------------------------------------- units

class Unit {
  constructor(motion, { key, id, side, spot, poses, bars = false, role = '' }) {
    this.motion = motion;
    this.key = key;
    this.id = id;
    this.side = side; // 1 faces right, -1 faces left
    this.alive = true;
    this.flags = new Set();
    this.marks = new Map();
    this.pips = new Map();
    this.vitals = { hp: 0, maxHp: 0, shield: 0, seq: 0 };
    this.moves = [];
    this.turn = 0;
    this.poseTurn = 0;
    this.burnStacks = 0;
    this.aloft = false;

    this.white = el('st-white');
    this.overlay = el('st-overlay');
    this.breath = el('st-breath');
    this.posture = el('st-posture', this.breath, this.overlay);
    this.react = el('st-react', this.posture);
    this.body = el('st-body', this.react);
    this.shadow = el('st-shadow');
    this.el = el(`st-unit st-${side > 0 ? 'friend' : 'foe'} ${role}`.trim(), this.shadow, this.body);
    if (bars) this.addBars();

    this.stand(spot);
    this.dress(poses);
  }

  // Puts on a set of pictures, [[pose, image key], ...], the resting one first.
  dress(poses) {
    this.sprites = new Map(poses.map(([pose, image]) => [pose, sprite(image)]));
    this.flashes = new Map(poses.map(([pose, image]) => [pose, sprite(image)]));
    this.white.replaceChildren(...this.flashes.values());
    this.breath.replaceChildren(...this.sprites.values(), this.white);
    for (const image of [...this.sprites.values(), ...this.flashes.values()]) this.fit(image);
    this.setBasePose(poses[0][0]);
  }

  get x() {
    return this.el.offsetLeft;
  }

  get y() {
    return this.el.offsetTop;
  }

  get w() {
    return this.body.offsetWidth;
  }

  get h() {
    return this.body.offsetHeight;
  }

  // How far up a unit in the air stays. Mirrors .st-aloft in stage.css.
  get altitude() {
    return this.aloft ? this.h * 0.6 : 0;
  }

  // The middle of the sprite, including any move in progress.
  get centre() {
    const { e, f } = new DOMMatrix(getComputedStyle(this.body).transform);
    return { x: this.x + e, y: this.y + f - this.h * 0.5 };
  }

  // Where text about this unit appears: above its bars. In the air it leaves those on the ground.
  get head() {
    const bars = this.bars && !this.aloft ? this.bars.offsetHeight + 8 : 0;
    return { x: this.x, y: this.y - this.altitude - this.h - bars };
  }

  stand({ x, y, size }) {
    this.el.style.setProperty('--x', x);
    this.el.style.setProperty('--y', y);
    this.el.style.setProperty('--size', size);
    this.depth = Math.round(y * 10);
    this.el.style.zIndex = this.depth;
  }

  // Sprites keep their own aspect ratio and all poses cover the same area, so a pose that lies down
  // comes out as big as one that stands.
  fit(image) {
    const apply = () => {
      if (!image.naturalWidth) return;
      const width = Math.sqrt(image.naturalWidth / image.naturalHeight);
      const target = image === this.sprites.values().next().value ? this.el : image;
      target.style.setProperty('--fw', width.toFixed(4));
      target.style.setProperty('--fh', (1 / width).toFixed(4));
      if (target === this.el && this.unmark('wrap')) this.wrap(true);
    };
    if (image.complete) apply();
    else image.addEventListener('load', apply, { once: true });
  }

  // ------------------------------------------------------------ poses

  showPose(pose) {
    const shown = this.sprites.has(pose) ? pose : this.basePose;
    for (const [name, image] of [...this.sprites, ...this.flashes]) image.classList.toggle('on', name === shown);
    this.pose = shown;
  }

  setBasePose(pose) {
    this.basePose = pose;
    this.poseTurn += 1;
    this.showPose(pose);
  }

  // Shows a pose for a moment, then goes back to the resting one.
  flashPose(pose, ms) {
    if (!this.sprites.has(pose)) return;
    this.poseTurn += 1;
    const turn = this.poseTurn;
    this.showPose(pose);
    this.motion.after(ms, () => turn === this.poseTurn && this.showPose(this.basePose));
  }

  // ------------------------------------------------------------ motion

  // Moves along points {t, x, y, lift, turn, sx, sy, ease}; the first one is taken from wherever the unit is now.
  // Whoever is in the air does all of it up there.
  go(points) {
    const { motion, body, shadow, h, altitude } = this;
    const total = points.at(-1).t;
    const inMotion = this.moves.some((move) => move.playState === 'running');
    const now = inMotion ? [getComputedStyle(body).transform, getComputedStyle(shadow).transform] : null;
    this.moves.forEach((move) => move.cancel());
    if (motion.calm) {
      this.moves = [];
      return;
    }
    const frames = (at, from) => points.map((point, i) => ({
      offset: point.t / total,
      easing: point.ease ?? 'ease-in-out',
      transform: i === 0 && from ? from : at({ ...point, lift: (point.lift ?? 0) + altitude }),
    }));
    this.moves = [
      motion.animate(body, frames(place, now?.[0]), { duration: total }),
      motion.animate(shadow, frames((point) => placeShadow(point, h), now?.[1]), { duration: total }),
    ];
    this.turn += 1;
    const { turn } = this;
    this.el.style.zIndex = 900;
    motion.after(total, () => {
      if (turn === this.turn) this.el.style.zIndex = this.depth;
    });
  }

  hop(height = 0.16, total = 260) {
    const lift = this.h * height;
    this.go([
      { t: 0 },
      { t: total * 0.22, sx: 1.08, sy: 0.9, ease: 'cubic-bezier(.2,.6,.4,1)' },
      { t: total * 0.52, lift, sx: 0.95, sy: 1.06, ease: 'cubic-bezier(.6,0,.8,.4)' },
      { t: total * 0.82, sx: 1.1, sy: 0.88 },
      { t: total },
    ]);
  }

  // Takes off and stays up, or comes down again. The bars wait below.
  soar(on) {
    if (on === this.aloft) return;
    const down = this.altitude;
    this.aloft = on;
    this.el.classList.toggle('st-aloft', on);
    this.breathe();
    const up = this.altitude;
    this.go(on ? [
      { t: 0, lift: -up, ease: 'cubic-bezier(.2,.7,.4,1)' },
      { t: 90, lift: -up, sx: 1.16, sy: 0.8, ease: 'cubic-bezier(.2,.7,.3,1)' },
      { t: 290, lift: this.h * 0.14, turn: -8, sx: 0.94, sy: 1.08 },
      { t: 430 },
    ] : [
      { t: 0, lift: down, ease: 'cubic-bezier(.5,0,.9,.6)' },
      { t: 170, sx: 1.14, sy: 0.84 },
      { t: 290 },
    ]);
  }

  // Knocked back by a hit. `force` 1 is a normal blow.
  jolt(force = 1) {
    if (this.motion.calm) return;
    const away = -this.side * this.w * 0.09 * force;
    this.knock?.cancel();
    this.knock = this.motion.animate(this.react, [
      { transform: place({}), easing: 'cubic-bezier(.1,.8,.3,1)' },
      { transform: place({ x: away, turn: -this.side * 7 * force, sx: 1 - 0.1 * force, sy: 1 + 0.06 * force }), offset: 0.25 },
      { transform: place({ x: away * 0.5, turn: this.side * 2, sx: 1 + 0.08 * force, sy: 1 - 0.09 * force }), offset: 0.55 },
      { transform: place({}) },
    ], { duration: 240 + 60 * force });
  }

  // Flattened from above.
  squash(force = 1) {
    if (this.motion.calm) return;
    this.knock?.cancel();
    this.knock = this.motion.animate(this.react, [
      { transform: place({}), easing: 'cubic-bezier(.1,.9,.3,1)' },
      { transform: place({ sx: 1 + 0.3 * force, sy: 1 - 0.45 * force }), offset: 0.2 },
      { transform: place({ sx: 1 - 0.1 * force, sy: 1 + 0.14 * force }), offset: 0.55 },
      { transform: place({ sx: 1.04, sy: 0.96 }), offset: 0.8 },
      { transform: place({}) },
    ], { duration: 420 });
  }

  whiten(strength = 0.65) {
    if (this.motion.calm) return;
    this.flare?.cancel();
    this.flare = this.motion.animate(this.white, [{ opacity: strength }, { opacity: strength * 0.8, offset: 0.3 }, { opacity: 0 }], { duration: 150 });
  }

  // A short fade that stands in for movement when motion is reduced.
  blink(ms) {
    this.motion.animate(this.body, [{ opacity: 1 }, { opacity: 0.55, offset: 0.4 }, { opacity: 1 }], { duration: ms });
  }

  breathe() {
    this.breathing?.cancel();
    this.breathing = null;
    if (this.motion.calm || !this.alive || this.flags.has('shut')) return;
    const duration = 1050 + Math.min(700, this.h * 3) + rand(0, 160);
    const flutter = this.aloft || GAITS[this.id] === 'flutter';
    const frames = flutter
      ? [{ transform: 'translateY(-4%)' }, { transform: 'translateY(-16%)' }]
      : [{ transform: 'scale(1, 1)' }, { transform: 'scale(1.028, .962)' }];
    this.breathing = this.motion.animate(this.breath, frames, {
      duration: flutter ? 620 : duration,
      delay: -rand(0, duration),
      easing: 'ease-in-out',
      direction: 'alternate',
      iterations: Infinity,
      pace: 'idle',
    });
    if (this.flags.has('still')) this.breathing.updatePlaybackRate(0.4);
  }

  // Lasting states, most important first. Each has a matching posture.
  flag(name, on) {
    if (on === this.flags.has(name)) return;
    if (on) this.flags.add(name);
    else this.flags.delete(name);
    this.updatePosture();
  }

  updatePosture() {
    const name = ['fallen', 'dazed', 'chilled', 'alarm', 'puzzled'].find((flag) => this.flags.has(flag)) ?? '';
    if (name === this.postureName) return;
    this.postureName = name;
    this.sway?.cancel();
    this.sway = null;
    const fallen = `translate(${this.side * 46}%, -36%) rotate(${-this.side * 84}deg)`;
    this.posture.style.transform = { fallen, puzzled: `rotate(${this.side * 8}deg)` }[name] ?? '';
    if (this.motion.calm || !name) return;
    if (name === 'fallen') {
      this.motion.animate(this.posture, [{ transform: 'none' }, { transform: fallen }], { duration: 210, easing: 'ease-in' });
      return;
    }
    const sways = {
      dazed: [[{ transform: 'rotate(-5deg)' }, { transform: 'rotate(5deg)' }], 640, 'alternate'],
      chilled: [[{ transform: 'translateX(-1.2%)' }, { transform: 'translateX(1.2%)' }], 70, 'alternate'],
      puzzled: [[{ transform: `rotate(${this.side * 7}deg)` }, { transform: `rotate(${this.side * 11}deg)` }], 900, 'alternate'],
      alarm: [[
        { transform: 'translateX(0)' }, { transform: 'translateX(-2.2%) rotate(-1deg)', offset: 0.06 },
        { transform: 'translateX(2.2%) rotate(1deg)', offset: 0.12 }, { transform: 'translateX(-2.2%) rotate(-1deg)', offset: 0.18 },
        { transform: 'translateX(2.2%) rotate(1deg)', offset: 0.24 }, { transform: 'translateX(-1.4%)', offset: 0.3 },
        { transform: 'translateX(1%)', offset: 0.36 }, { transform: 'translateX(0)', offset: 0.42 }, { transform: 'translateX(0)' },
      ], 900, 'normal'],
    };
    const [frames, duration, direction] = sways[name];
    this.sway = this.motion.animate(this.posture, frames, {
      duration, direction, easing: 'ease-in-out', iterations: Infinity, pace: 'idle',
    });
  }

  // ------------------------------------------------------------ marks on the sprite

  // Keeps one named overlay (flames, stamp mark, bubble wrap) on the sprite.
  // `pop` is for things that jump on; the others are simply there.
  mark(name, build, pop = true) {
    if (this.marks.has(name)) return this.marks.get(name);
    const node = build();
    node.classList.add('st-mark', `st-mark-${name}`);
    this.overlay.append(node);
    this.marks.set(name, node);
    if (pop && !this.motion.calm) {
      this.motion.animate(node, [{ transform: 'scale(.2)', opacity: 0 }, { transform: 'scale(1.18)', opacity: 1, offset: 0.6 }, { transform: 'scale(1)', opacity: 1 }], { duration: 220, easing: 'ease-out' });
    }
    return node;
  }

  unmark(name) {
    const node = this.marks.get(name);
    if (!node) return false;
    this.marks.delete(name);
    this.motion.animate(node, [{ transform: 'scale(1)', opacity: 1 }, { transform: this.motion.calm ? 'scale(1)' : 'scale(1.3)', opacity: 0 }], { duration: 140, fill: 'forwards' });
    this.motion.after(140, () => this.motion.discard(node));
    return true;
  }

  // ------------------------------------------------------------ bars

  addBars() {
    this.fillBar = el('st-fill');
    this.chipBar = el('st-chip');
    this.shieldBar = el('st-shield');
    this.pipRow = el('st-pips');
    this.label = el('st-label');
    this.bars = el('st-bars',
      el('st-over-bar', this.label, this.pipRow),
      el('st-bar', this.chipBar, this.fillBar, this.shieldBar));
    this.bars.hidden = true;
    this.el.append(this.bars);
  }

  // Every value carries the order it happened in, so a late letter cannot undo a newer hit.
  setVitals(next, seq) {
    if (seq < this.vitals.seq) return;
    const vitals = Object.assign(this.vitals, next, { seq });
    if (!this.bars) return;
    this.bars.hidden = false;
    const hp = Math.max(0, vitals.hp);
    const full = Math.max(1, vitals.maxHp, hp + vitals.shield);
    this.fillBar.style.transform = `scaleX(${hp / full})`;
    this.chipBar.style.transform = `scaleX(${hp / full})`;
    this.shieldBar.style.transform = `translateX(${(hp / full) * 100}%) scaleX(${vitals.shield / full})`;
    this.bars.classList.toggle('low', hp / Math.max(1, vitals.maxHp) <= 0.3);
    if (this.side > 0) this.label.textContent = String(Math.round(hp));
    this.wrap(vitals.shield > 0);
  }

  // Bubble wrap while a shield holds. Returns true when it just burst.
  wrap(on) {
    if (on) {
      this.mark('wrap', () => drawBubbleWrap(this.w || 100, this.h || 100));
      return;
    }
    this.burstWrap = this.unmark('wrap') || this.burstWrap;
  }

  pip(name, count, icon) {
    let node = this.pips.get(name);
    if (!count) {
      node?.remove();
      this.pips.delete(name);
      return;
    }
    if (!node) {
      node = el('st-pip', icon ? draw(icon) : '', document.createElement('b'));
      node.dataset.kind = name;
      this.pips.set(name, node);
      this.pipRow?.append(node);
    }
    node.lastElementChild.textContent = count === true ? '' : String(count);
  }

  setBurn(stacks) {
    this.pip('burn', stacks, 'flame');
    if (!stacks) {
      this.unmark('burn');
      return;
    }
    const flames = Math.min(5, 1 + Math.ceil(stacks / 3));
    const mark = this.mark('burn', () => el('', draw('drip'), el('st-flames')));
    const row = mark.lastElementChild;
    while (row.childElementCount < flames) {
      const flame = draw('flame');
      row.append(flame);
      if (!this.motion.calm) {
        this.motion.animate(flame, [{ transform: 'scale(1, .82) rotate(-5deg)' }, { transform: 'scale(.88, 1.12) rotate(5deg)' }], {
          duration: rand(240, 380), direction: 'alternate', iterations: Infinity, easing: 'ease-in-out', pace: 'idle',
        });
      }
    }
    while (row.childElementCount > flames) this.motion.discard(row.lastElementChild);
  }

  // A block of ice that lasts for so many hits. Each one leaves a crack.
  setIce(left) {
    this.pip('ice', left, 'flake');
    if (!left) {
      this.unmark('ice');
      return;
    }
    this.thickness = Math.max(this.thickness ?? 0, left);
    const cracks = this.mark('ice', () => draw('ice'), false).querySelectorAll('.crack');
    cracks.forEach((crack, i) => crack.classList.toggle('on', i < this.thickness - left));
  }

  // A shell that shuts and opens. Whoever is inside keeps still. Returns true if that changed anything.
  setShut(on) {
    if (on === this.flags.has('shut')) return false;
    if (on) this.mark('shell', () => draw('shell'), false);
    else this.unmark('shell');
    this.flag('shut', on);
    this.breathe();
    return true;
  }
}

// ---------------------------------------------------------------- the stage

class Stage {
  #audio;
  #settings;
  #host;
  #hostPosition;
  #root;
  #motion;
  #fx;
  #layers;
  #hero;
  #party = new Map();
  #npc = null;
  #leaving = null;
  #enemies = new Map();
  #scene = { bg: null, night: false, party: [], carrier: 'possum' };
  #slide = 0;
  #walking = null;
  #seq = 0;
  #calm;
  #charges = null;
  #combo = 0;
  #overtime = false;
  #cheering = null;
  #fallen = false;
  #playingDead = false;
  #falling = null;
  #shaking = null;

  constructor(container, { audio = null, getSettings = () => ({}) } = {}) {
    this.#audio = audio;
    this.#settings = getSettings;
    this.#host = container;
    this.#hostPosition = container.style.position;
    if (getComputedStyle(container).position === 'static') container.style.position = 'relative';

    this.#layers = {
      ground: el('st-ground'),
      night: el('st-night'),
      weather: el('st-weather'),
      units: el('st-units'),
      fx: el('st-fx'),
      front: el('st-front'),
    };
    const camera = el('st-camera', ...Object.values(this.#layers));
    this.#layers.camera = camera;
    this.#layers.veil = el('st-veil');
    this.#root = el('st-stage', camera, this.#layers.veil);
    this.#root.setAttribute('aria-hidden', 'true');
    container.append(this.#root);

    this.#motion = createMotion(this.#root, () => this.#calm);
    this.#fx = createFx(this.#layers.fx, this.#motion);
    this.#calm = this.#wantsCalm();
    this.#root.classList.toggle('st-calm', this.#calm);
    preload(['ic_bigparcel']);

    this.#hero = this.#addUnit({
      key: 'hero', id: 'hero', side: 1, spot: HERO_SPOT, bars: true, role: 'st-hero', poses: posesOf('possum'),
    });
    this.#hero.zipBar = el('st-zip', el('st-zip-fill'));
    this.#hero.zipBar.hidden = true;
    this.#hero.bars.append(this.#hero.zipBar);
  }

  // ------------------------------------------------------------ scene

  setScene({ bg, night = false, party = [], carrier = 'possum' }) {
    if (this.#motion.closed) return;
    this.#syncCalm();
    const key = bg && !bg.startsWith('bg_') ? `bg_${bg}` : bg;
    if (key && key !== this.#scene.bg) this.#setBackground(key);
    if (party.join() !== this.#scene.party.join()) this.#setParty(party);
    if (carrier !== this.#scene.carrier) {
      this.setPose('idle');
      this.#hero.dress(posesOf(carrier));
    }
    this.#layers.night.classList.toggle('on', night);
    this.#root.classList.toggle('st-is-night', night);
    this.#scene = { bg: key ?? this.#scene.bg, night, party, carrier };
    this.#setWeather();
    if (this.#fallen) this.setPose('idle');
  }

  #setBackground(key) {
    const { ground, front } = this.#layers;
    this.#stopWalk();
    // The middle tile is mirrored, so the picture continues seamlessly whatever it shows.
    const tiles = [0, 1, 2].map((i) => {
      const tile = sprite(key);
      tile.className = i === 1 ? 'st-tile mirrored' : 'st-tile';
      return tile;
    });
    const old = [...ground.children];
    const strip = el('st-strip', ...tiles);
    ground.append(strip);
    this.#motion.animate(strip, [{ opacity: old.length ? 0 : 1 }, { opacity: 1 }], { duration: 380 });
    this.#motion.after(380, () => old.forEach((node) => this.#motion.discard(node)));

    front.replaceChildren();
    const style = FOREGROUNDS[key];
    if (style) {
      const row = el('st-row');
      for (let copy = 0; copy < 2; copy += 1) {
        [6, 27, 58, 88].forEach((x, i) => {
          const plant = draw(style.plants[i % style.plants.length]);
          plant.style.left = `${(copy * 100 + x) / 2}%`;
          plant.style.width = `calc(var(--u) * ${style.size * (i % 2 ? 0.8 : 1)})`;
          plant.style.color = style.colour;
          row.append(plant);
        });
      }
      front.append(row);
    }
    this.#slideTo(this.#slide);
  }

  #setWeather() {
    const { weather } = this.#layers;
    const kind = this.#calm ? '' : { bg_frost: 'snow', bg_marsh: 'motes' }[this.#scene.bg] ?? '';
    const wanted = `${kind}/${this.#scene.night}`;
    if (weather.dataset.kind === wanted) return;
    weather.dataset.kind = wanted;
    for (const node of [...weather.children]) this.#motion.discard(node);
    if (this.#scene.night) {
      for (const [x, y, size] of [[12, 12, 3], [24, 26, 2], [39, 9, 2], [52, 20, 3], [66, 13, 2], [90, 30, 2]]) {
        const star = el('st-star');
        star.style.cssText = `left:${x}%;top:${y}%;width:${size}px;height:${size}px`;
        weather.append(star);
      }
      weather.append(el('st-moon'));
    }
    const count = { snow: 14, motes: 8 }[kind] ?? 0;
    for (let i = 0; i < count; i += 1) {
      const node = el(`st-speck st-${kind}`);
      const size = kind === 'snow' ? rand(4, 8) : rand(4, 6);
      node.style.cssText = `left:${((i + rand(0, 1)) / count) * 100}%;width:${size}px;height:${size}px`;
      weather.append(node);
      const duration = kind === 'snow' ? rand(5200, 8600) : rand(3800, 6000);
      const [from, to] = kind === 'snow' ? ['-4cqh', '104cqh'] : ['72cqh', '34cqh'];
      const sway = rand(3, 9);
      const visible = kind === 'snow' ? 1 : 0.85;
      this.#motion.animate(node, [
        { transform: `translate(0, ${from})`, opacity: 0 },
        { transform: `translate(${sway}cqw, calc(${from} * .8 + ${to} * .2))`, opacity: visible, offset: 0.2 },
        { transform: `translate(${-sway * 0.5}cqw, calc(${from} * .3 + ${to} * .7))`, opacity: visible, offset: 0.7 },
        { transform: `translate(${sway * 0.4}cqw, ${to})`, opacity: 0 },
      ], { duration, delay: -rand(0, duration), iterations: Infinity, pace: 'idle' });
    }
  }

  // Companions go by the uids the battle engine gives them: c0 and c1.
  #setParty(ids) {
    for (const unit of this.#party.values()) this.#dropUnit(unit);
    this.#party = new Map(ids.map((id, i) => {
      const key = `c${i}`;
      return [key, this.#addUnit({ key, id, side: 1, spot: PARTY_SPOTS[i], poses: [['idle', `comp_${id}`]] })];
    }));
  }

  get #trick() {
    return TRICKS[this.#scene.carrier];
  }

  // ------------------------------------------------------------ cast

  #addUnit(options) {
    const unit = new Unit(this.#motion, options);
    this.#layers.units.append(unit.el);
    unit.breathe();
    return unit;
  }

  #dropUnit(unit) {
    unit.alive = false;
    this.#motion.discard(unit.el);
  }

  #unit(who) {
    if (who === 'hero') return this.#hero;
    return this.#party.get(who) ?? this.#enemies.get(who) ?? null;
  }

  // The unit if it can still act or be hit.
  #actor(who) {
    const unit = this.#unit(who);
    return unit?.alive ? unit : null;
  }

  // Creates the enemies of a fight, or refreshes them if they are already here.
  setEnemies(states = []) {
    if (this.#motion.closed) return Promise.resolve();
    this.#syncCalm();
    this.#seq += 1;
    const same = states.length > 0 && states.every(({ uid, id, alive }) => {
      const unit = this.#enemies.get(uid);
      return unit?.id === id && (alive === false || unit.alive);
    });
    if (!same) this.#buildEnemies(states);
    for (const state of states) {
      const unit = this.#enemies.get(state.uid);
      if (!unit?.alive) continue;
      unit.setVitals({ hp: state.hp, maxHp: state.maxHp, shield: state.shield ?? 0 }, this.#seq);
      unit.setBurn(state.burn ?? 0);
      unit.setIce(state.ice ?? 0);
      unit.setShut(Boolean(state.guard));
      this.#setPuzzled(unit, Boolean(state.fooled));
      this.#setDazed(unit, Boolean(state.stunned));
    }
    return same ? Promise.resolve() : this.#motion.wait(420);
  }

  #buildEnemies(states) {
    // An encounter that turns into a fight stays where it is instead of leaving and coming back.
    const known = [this.#npc, this.#leaving].find((npc) =>
      npc?.el.isConnected && states.some(({ id }) => npc.id === `en_${id}`));
    if (known) this.#dropUnit(known);
    if (known === this.#npc) this.#npc = null;
    this.hideNpc();
    this.clearEnemies();
    this.#overtime = false;
    const present = states.filter(({ alive }) => alive !== false);
    present.forEach((state, i) => {
      const role = ENEMIES[state.id]?.role ?? 'common';
      const group = ENEMY_SPOTS.common[Math.min(3, present.length)];
      const spot = role === 'common' || present.length > 1 ? group[i % group.length] : ENEMY_SPOTS[role];
      const size = spot.size * (SCALES[state.id] ?? 1);
      const unit = this.#addUnit({
        key: state.uid, id: state.id, side: -1, spot: { ...spot, size }, role: `st-${role}`, bars: true,
        poses: [['idle', `en_${state.id}`]],
      });
      if (present.length === 1) unit.label.textContent = state.name ?? '';
      this.#enemies.set(state.uid, unit);
      if (known?.id !== `en_${state.id}`) this.#enter(unit, i);
    });
  }

  // Two hops in from the right.
  #enter(unit, order = 0) {
    if (this.#calm) {
      this.#motion.animate(unit.el, [{ opacity: 0 }, { opacity: 1 }], { duration: 260 });
      return;
    }
    const far = this.#root.clientWidth * 0.55;
    const lift = this.#fx.unit() * 7;
    const wait = order * 60;
    this.#motion.animate(unit.el, [
      { transform: `translate(${far}px, 0)`, easing: 'cubic-bezier(.3,.5,.6,1)' },
      { transform: `translate(${far * 0.62}px, ${-lift}px) rotate(4deg)`, easing: 'cubic-bezier(.4,0,.8,.6)' },
      { transform: `translate(${far * 0.3}px, 0)`, easing: 'cubic-bezier(.3,.5,.6,1)' },
      { transform: `translate(${far * 0.1}px, ${-lift * 0.6}px) rotate(-2deg)`, easing: 'cubic-bezier(.4,0,.8,.6)' },
      { transform: 'translate(0, 0)' },
    ], { duration: 360, delay: wait, fill: 'backwards' });
    this.#motion.after(wait + 340, () => {
      if (!unit.alive) return;
      unit.squash(0.35);
      this.#fx.dust(unit.x, unit.y, { size: 6 });
    });
  }

  clearEnemies() {
    for (const unit of this.#enemies.values()) this.#dropUnit(unit);
    this.#enemies.clear();
    ['atk', 'sting', 'taken'].forEach((name) => this.#hero.pip(name, 0));
    for (const friend of this.#party.values()) {
      friend.unmark('chill');
      friend.flag('chilled', false);
    }
    this.#playingDead = false;
    if (this.#isDown && !this.#fallen) this.setPose('idle');
  }

  setHero(values) {
    if (this.#motion.closed) return;
    const hero = this.#hero;
    if (!values) {
      hero.bars.hidden = true;
      return;
    }
    const { hp, maxHp, shield = 0, zip, charges = null } = values;
    this.#charges = charges;
    this.#seq += 1;
    hero.setVitals({ hp, maxHp: maxHp ?? hero.vitals.maxHp, shield }, this.#seq);
    hero.zipBar.hidden = zip === undefined || zip === null; // not in a fight
    if (hero.zipBar.hidden) for (const name of ['atk', 'sting', 'taken']) hero.pip(name, 0);
    this.#setZip(zip ?? 0);
  }

  #setZip(value) {
    const { zipBar } = this.#hero;
    zipBar.firstElementChild.style.transform = `scaleX(${Math.min(1, value / 100)})`;
    zipBar.classList.toggle('full', value >= 100);
  }

  setPose(pose) {
    if (this.#motion.closed) return;
    this.#fallen = false;
    this.#layers.veil.classList.remove('on');
    this.#rest(pose);
  }

  // The pose the carrier stays in. `dead` is the pose of the trick, whatever that is.
  #rest(pose) {
    const hero = this.#hero;
    hero.flag('still', false);
    hero.flag('fallen', false);
    hero.soar(pose === 'dead' && Boolean(this.#trick.flies));
    hero.setBasePose(pose);
    hero.breathe();
  }

  showNpc(key) {
    if (this.#motion.closed || !key) return;
    this.#syncCalm();
    if (this.#npc?.id === key) return;
    if (this.#npc) this.#dropUnit(this.#npc);
    this.#npc = this.#addUnit({ key: 'npc', id: key, side: -1, spot: NPC_SPOT, poses: [['idle', key]] });
    this.#enter(this.#npc);
  }

  hideNpc() {
    this.#dismissNpc(1);
  }

  // Leaves to the right, or stays behind on the left when the possum walks on.
  #dismissNpc(side) {
    const npc = this.#npc;
    if (!npc || this.#motion.closed) return;
    this.#npc = null;
    this.#leaving = npc;
    npc.alive = false;
    const away = this.#calm ? 0 : side * this.#root.clientWidth * (side > 0 ? 0.5 : 1);
    this.#motion.animate(npc.el, [
      { transform: 'translate(0, 0)', opacity: 1, easing: 'cubic-bezier(.5,0,.9,.5)' },
      { transform: `translate(${away}px, 0)`, opacity: side > 0 ? 0 : 1 },
    ], { duration: side > 0 ? 300 : 620, fill: 'forwards' });
    this.#motion.after(side > 0 ? 300 : 620, () => this.#motion.discard(npc.el));
  }

  // ------------------------------------------------------------ walking

  // `ms` is real time: the caller already decides how long a day on the road takes.
  async walk(ms = 900) {
    if (this.#motion.closed) return;
    this.#syncCalm();
    this.#stopWalk();
    this.#dismissNpc(-1);
    const floor = this.#floor();
    const rate = this.#motion.rate('beat');
    const total = ms * rate;
    const distance = (ms / 1000) * WALK_PACE;
    const start = this.#slide;
    this.#slide = (start + distance) % 2;

    if (this.#calm) {
      this.#motion.animate(this.#layers.ground, [{ opacity: 1 }, { opacity: 0.35 }, { opacity: 1 }], { duration: total });
      this.#motion.after(total / 2, () => this.#slideTo(this.#slide));
      await Promise.all([this.#motion.wait(total), floor]);
      return;
    }

    const timing = { duration: total, easing: 'cubic-bezier(.3,.1,.6,1)', fill: 'both' };
    const strips = this.#strips().map(([node, tiles, pace]) =>
      this.#motion.animate(node, slideFrames(start * pace, distance * pace, tiles), timing));
    this.#walking = { strips, start, distance };
    const { strips: mine } = this.#walking;

    const steps = Math.max(1, Math.round(ms / STEP));
    this.#gait(this.#hero, steps, total);
    for (const friend of this.#party.values()) this.#gait(friend, steps, total);
    for (let i = 0; i < steps; i += 1) {
      this.#motion.after(((i + 0.92) / steps) * total, () => {
        if (this.#walking?.strips !== mine) return;
        this.#sound('walk');
        this.#fx.dust(this.#hero.x - this.#hero.w * 0.2, this.#hero.y, { count: 1, size: 5, spread: -6 });
      });
    }
    await Promise.all([this.#motion.wait(total), floor]);
    if (this.#walking?.strips === mine) {
      this.#slideTo(this.#slide);
      this.#walking = null;
      mine.forEach((strip) => strip.cancel());
    }
  }

  // Freezes an unfinished walk where it is.
  #stopWalk() {
    if (!this.#walking) return;
    const { strips, start, distance } = this.#walking;
    const progress = strips[0]?.effect.getComputedTiming().progress ?? 1;
    this.#walking = null;
    this.#slide = (start + distance * progress) % 2;
    this.#slideTo(this.#slide);
    strips.forEach((strip) => strip.cancel());
  }

  #strips() {
    const strips = [...this.#layers.ground.children].map((node) => [node, 3, 1]);
    const row = this.#layers.front.firstElementChild;
    return row ? [...strips, [row, 2, FOREGROUND_PACE]] : strips;
  }

  #slideTo(offset) {
    for (const [node, tiles, pace] of this.#strips()) node.style.transform = slideAt(offset * pace, tiles);
  }

  #gait(unit, steps, total) {
    const gait = GAITS[unit.id] ?? 'hop';
    const step = total / steps;
    const points = [{ t: 0 }];
    const { h, w } = unit;
    for (let i = 0; i < steps; i += 1) {
      const at = i * step;
      const lean = i % 2 ? -4 : 5;
      if (gait === 'slide') {
        points.push({ t: at + step * 0.5, x: w * 0.05, sx: 1.12, sy: 0.92 }, { t: at + step, x: 0, sx: 0.95, sy: 1.05 });
      } else if (gait === 'flutter') {
        points.push({ t: at + step * 0.5, lift: h * 0.28, turn: lean * 1.6 }, { t: at + step, lift: h * 0.1 });
      } else {
        points.push(
          { t: at + step * 0.16, sx: 1.07, sy: 0.92, ease: 'cubic-bezier(.2,.7,.4,1)' },
          { t: at + step * 0.55, lift: h * 0.17, turn: lean, sx: 0.97, sy: 1.05, ease: 'cubic-bezier(.6,0,.8,.4)' },
          { t: at + step * 0.92, sx: 1.08, sy: 0.9 },
          { t: at + step },
        );
      }
    }
    points.push({ t: total + 90 });
    unit.go(points);
  }

  // ------------------------------------------------------------ playing a beat

  async play(events) {
    if (this.#motion.closed || !events?.length) return;
    this.#syncCalm();
    const floor = this.#floor();
    const trail = [];
    const beat = {
      // Work that may overlap the next attack but must be done before the beat ends.
      trail: (work) => trail.push(work.catch((error) => this.#report(error))),
    };
    const numbered = hitsFirst(events).map((event) => {
      this.#seq += 1;
      return { ...event, seq: this.#seq };
    });
    const groups = groupEvents(numbered);
    this.#combo = 0;
    for (const [i, group] of groups.entries()) {
      if (this.#motion.closed) return;
      try {
        // Nobody cheers before the last bang.
        if (group.results[0]?.t === 'end') await beat.blast;
        if (group.act) await this.#act(group, groups[i + 1]?.act, beat);
        else await this.#tell(group.results, beat);
      } catch (error) {
        this.#report(error);
      }
    }
    await Promise.all([...trail, floor]);
  }

  #report(error) {
    if (!this.#motion.closed) console.error('stage', error);
  }

  // In a hidden tab waits are instant; this keeps a beat from being over in no time.
  #floor() {
    if (!document.hidden) return null;
    return new Promise((resolve) => setTimeout(resolve, HIDDEN_BEAT / this.#motion.rate('beat')));
  }

  async #tell(events, beat) {
    for (const [i, event] of events.entries()) {
      this.#show(event, beat);
      const pauses = PAUSES[event.t];
      if (pauses && !this.#isQuiet(event)) await this.#motion.wait(pauses[events[i + 1]?.t === event.t ? 0 : 1]);
    }
  }

  // Getting back up needs no pause of its own, and neither does a shell that opens.
  #isQuiet(event) {
    return (event.t === 'playdead' || event.t === 'guard') && !event.on;
  }

  // Shows what an attack caused, at the moment of impact.
  async #land(results, beat, attacker = null) {
    let last = null;
    for (const event of results) {
      if (event.t === 'hit' || event.t === 'explode' || event.t === 'miss') {
        if (last === event.to) await this.#motion.wait(110);
        last = event.to;
        // Further blows of an enemy whose turn was interrupted by a counter.
        if (attacker && event.who !== attacker) this.#actor(event.who)?.jolt(-1.4);
      }
      this.#show(event, beat);
    }
  }

  // ------------------------------------------------------------ attacks

  #act(group, next, beat) {
    const { act, results } = group;
    const actor = this.#actor(act.who);
    if (!actor) return this.#land(results, beat);
    if (act.kind === 'letter') return this.#letters(actor, results, next, beat);
    if (act.kind === 'pin') {
      return this.#volley(actor, results, beat, { item: 'pin', size: 7, along: true, lift: 5, gap: 80, flight: 190, sound: 'letter' });
    }
    if (act.kind === 'special') return this.#special(actor, act, results, beat);
    if (act.kind === 'heavy') return this.#heavy(actor, act, results, beat);
    if (act.kind === 'companion') return this.#companionHit(actor, act, results, beat);
    if (actor === this.#hero) return this.#heroHit(actor, act, results, next, beat);
    return this.#enemyHit(actor, act, results, beat);
  }

  // Where an attacker ends up next to its target, relative to its own place.
  #reach(unit, target, depth = 0.36) {
    if (!target) return { x: unit.side * this.#root.clientWidth * 0.3, y: 0 };
    // A target that is on its way home is met halfway.
    const x = target.x * 0.5 + target.centre.x * 0.5;
    const gap = (unit.w + target.w) * depth;
    return { x: x - unit.side * gap - unit.x, y: (target.y - unit.y) * 0.8 };
  }

  // Runs up, strikes and goes home. Resolves at the moment of contact; the way back carries on by itself.
  #lunge(unit, spot, { windup, dash, hold, back, tilt = 8, leap = 0, heft = 0.09 }) {
    const { side, w, h } = unit;
    const hit = windup + dash;
    if (this.#calm) {
      unit.blink(hit + hold);
      return this.#motion.wait(hit);
    }
    const air = leap
      ? [{ t: windup + dash * 0.5, x: spot.x * 0.55, y: spot.y * 0.55, lift: h * leap, turn: side * tilt * 0.5, sx: 0.92, sy: 1.12, ease: 'cubic-bezier(.6,0,1,.6)' }]
      : [];
    unit.go([
      { t: 0, ease: 'cubic-bezier(.2,.7,.3,1)' },
      { t: windup, x: -side * w * (0.12 + heft), turn: -side * tilt, sx: 1 + heft, sy: 1 - heft, ease: leap ? 'cubic-bezier(.2,.6,.4,1)' : 'cubic-bezier(.6,0,.9,.6)' },
      ...air,
      { t: hit, x: spot.x, y: spot.y, turn: side * tilt, sx: 1.08, sy: 0.94, ease: 'cubic-bezier(.1,.8,.3,1)' },
      { t: hit + hold * 0.5, x: spot.x, y: spot.y, turn: side * tilt * 0.6, sx: 1 - heft * 0.8, sy: 1 + heft * 0.7 },
      { t: hit + hold, x: spot.x * 0.97, y: spot.y, ease: 'cubic-bezier(.3,.3,.5,1)' },
      { t: hit + hold + back * 0.5, x: spot.x * 0.45, y: spot.y * 0.45, lift: h * 0.16, turn: -side * 4, ease: 'cubic-bezier(.5,0,.7,.6)' },
      { t: hit + hold + back, sx: 1.07, sy: 0.92 },
      { t: hit + hold + back + 110 },
    ]);
    return this.#motion.wait(hit);
  }

  async #heroHit(hero, act, results, next, beat) {
    const plan = LUNGES[act.kind] ?? LUNGES.basic;
    const target = this.#actor(act.to);
    const contact = this.#lunge(hero, this.#reach(hero, target), plan);
    hero.flashPose('throw', plan.windup + plan.dash + plan.hold + plan.back * 0.6);
    if (act.kind === 'combo') {
      this.#combo += 1;
      this.#say(hero, this.#combo > 1 ? `Combo x${this.#combo}` : 'Combo', 'combo');
    }
    if (act.kind === 'counter') this.#say(hero, 'Counter', 'counter');
    await contact;
    await this.#land(results, beat, act.kind === 'counter' ? 'hero' : null);
    const { hold, back, rest } = plan;
    const follow = next?.who === 'hero' ? next.kind : null;
    if (follow === 'combo') await this.#motion.wait(hold + 30);
    else if (follow === 'letter') await this.#motion.wait(hold + back * 0.35);
    else await this.#motion.wait(hold + back + rest);
  }

  async #enemyHit(unit, act, results, beat) {
    const missile = MISSILES[unit.id];
    if (missile) {
      const lone = act.count <= 1;
      return this.#volley(unit, results, beat, { gap: 140, flight: lone ? 300 : 230, ...missile });
    }
    const shots = splitShots(results);
    const stay = (shots.filter(([first]) => first.t === 'hit' || first.t === 'miss').length - 1) * 130;
    const plan = { ...LUNGES.enemy, hold: LUNGES.enemy.hold + Math.max(0, stay) };
    await this.#lunge(unit, this.#reach(unit, this.#hero), plan);
    await this.#land(results, beat);
    return this.#motion.wait(LUNGES.enemy.hold + plan.back + plan.rest);
  }

  async #companionHit(unit, act, results, beat) {
    const target = this.#actor(act.to);
    const style = COMPANION_MOVES[unit.id] ?? 'basic';
    const spot = this.#reach(unit, target);
    if (style === 'burrow') await this.#burrow(unit, target);
    else await this.#lunge(unit, spot, LUNGES[style]);
    if (style === 'slam') {
      this.#shake(0.8);
      this.#sound('heavy');
      this.#fx.dust(unit.x + spot.x, unit.y + spot.y, { count: 4, size: 8, spread: 14 });
    }
    await this.#land(results, beat);
    await this.#motion.wait(240);
  }

  // Digsby goes under and comes up in front of the enemy.
  async #burrow(unit, target) {
    const spot = this.#reach(unit, target, 0.3);
    if (this.#calm) {
      unit.blink(300);
      return this.#motion.wait(200);
    }
    const under = { sx: 0.7, sy: 0 };
    unit.go([
      { t: 0 },
      { t: 60, sx: 1.12, sy: 0.85 },
      { t: 130, ...under },
      { t: 200, ...under, ease: 'step-end' },
      { t: 201, ...spot, ...under, ease: 'cubic-bezier(.1,.9,.3,1)' },
      { t: 270, ...spot, sx: 0.9, sy: 1.25 },
      { t: 340, ...spot },
      { t: 400, ...spot, ...under, ease: 'step-end' },
      { t: 450, ...under, ease: 'cubic-bezier(.1,.9,.3,1)' },
      { t: 530, sx: 0.95, sy: 1.1 },
      { t: 600 },
    ]);
    this.#fx.dust(unit.x, unit.y, { size: 6 });
    await this.#motion.wait(205);
    this.#fx.dust(unit.x + spot.x, unit.y + spot.y, { size: 7, count: 3 });
    return this.#motion.wait(45);
  }

  // Throws one item per shot and lands each result as its item arrives.
  async #volley(unit, results, beat, { item, size, along = false, spin = 0, lift, gap, flight, sound, rain = false }) {
    const shots = splitShots(results);
    const px = this.#fx.unit();
    await Promise.all(shots.map(async (shot, i) => {
      await this.#motion.wait(i * gap);
      const [first] = shot;
      const target = this.#unit(first.to);
      if (first.t === 'hit' || first.t === 'miss') {
        const to = this.#aim(target, unit);
        // What misses a carrier in the air passes below.
        if (target?.aloft) to.y = target.y - target.h * 0.3;
        const from = rain
          ? { x: to.x - px * rand(12, 34), y: -px * 8 }
          : { x: unit.centre.x + unit.side * unit.w * 0.3, y: unit.centre.y };
        if (!rain) unit.hop(0.05, 130);
        this.#sound(sound);
        await this.#fx.toss(draw(item, size * px), from, to, {
          duration: flight, along, spin: spin * rand(0.7, 1.2), lift: rain ? 0 : lift * px * rand(0.75, 1.25),
        });
      }
      await this.#land(shot, beat);
    }));
    await this.#motion.wait(110);
  }

  #aim(target, from) {
    const fallback = from.side > 0 ? { x: this.#root.clientWidth * 0.72, y: this.#hero.y - this.#hero.h * 0.5 } : this.#hero.centre;
    const { x, y } = target?.el.isConnected ? target.centre : fallback;
    const spread = (target?.w ?? 40) * 0.16;
    return { x: x + rand(-spread, spread), y: y + rand(-spread, spread) };
  }

  async #letters(hero, results, next, beat) {
    const count = splitShots(results).length;
    const work = this.#volley(hero, results, beat, {
      item: 'letter', size: 9, spin: 460, lift: 17, flight: 280, sound: 'letter',
      gap: Math.min(70, 420 / count), rain: count >= 7,
    });
    hero.flashPose('throw', 200 + count * 40);
    if (next?.who !== 'hero') return work;
    beat.trail(work);
    return this.#motion.wait(150);
  }

  // Special Delivery: a very large parcel, from above.
  async #special(hero, act, results, beat) {
    const px = this.#fx.unit();
    const target = this.#actor(act.to);
    const at = target ? { x: target.x, y: target.y } : { x: this.#root.clientWidth * 0.7, y: hero.y };
    const width = this.#root.clientWidth;
    const fall = 300;

    hero.flashPose('cheer', 560);
    hero.hop(0.3, 340);
    this.#sound('special');
    this.#fx.word('Special Delivery', width * 0.5, this.#root.clientHeight * 0.17, { life: 1150 });

    const parcel = sprite('ic_bigparcel');
    parcel.className = 'st-parcel';
    const drop = at.y + px * 20;
    const calmFrames = [{ opacity: 0 }, { opacity: 1, offset: 0.45 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }];
    const total = 860;
    const t = (ms) => ms / total;
    this.#fx.flash(parcel, at.x, at.y, this.#calm ? calmFrames : [
      { transform: `translateY(${-drop}px) rotate(-14deg) scale(.95, 1.08)`, opacity: 1, easing: 'cubic-bezier(.5,0,.95,.7)' },
      { transform: 'translateY(0) rotate(-3deg) scale(.96, 1.06)', opacity: 1, offset: t(fall), easing: 'cubic-bezier(.1,.8,.3,1)' },
      { transform: 'translateY(0) rotate(0) scale(1.28, .68)', opacity: 1, offset: t(fall + 70) },
      { transform: 'translateY(-9%) rotate(2deg) scale(.94, 1.08)', opacity: 1, offset: t(fall + 180) },
      { transform: 'translateY(0) rotate(0) scale(1.04, .95)', opacity: 1, offset: t(fall + 270) },
      { transform: 'translateY(0) rotate(0) scale(1)', opacity: 1, offset: t(fall + 400), easing: 'cubic-bezier(.5,0,.9,.4)' },
      { transform: 'translateY(-6%) rotate(5deg) scale(1.14)', opacity: 1, offset: t(fall + 480) },
      { transform: 'translateY(-20%) rotate(16deg) scale(.04)', opacity: 1 },
    ], { duration: total, depth: 6 });
    if (!this.#calm) {
      const shade = el('st-target');
      this.#fx.flash(shade, at.x, at.y, [{ transform: 'scale(.1)', opacity: 0.2 }, { transform: 'scale(1)', opacity: 0.4 }], { duration: fall, depth: 1, easing: 'ease-in' });
    }

    await this.#motion.wait(fall);
    this.#shake(1.6);
    this.#sound('heavy');
    this.#fx.dust(at.x, at.y, { count: 6, size: 13, spread: 22 });
    this.#fx.scraps(at.x, at.y - px * 10, { count: 10, power: 24 });
    for (const unit of this.#enemies.values()) {
      if (unit !== target && unit.alive) unit.hop(0.22, 320);
    }
    await this.#land(results, beat);
    this.#motion.after(470, () => this.#fx.scraps(at.x, at.y - px * 14, { count: 7, power: 14, colours: ['#cf9a63', '#fffdf6', '#e4574c'] }));
    await this.#motion.wait(430);
  }

  // A telegraphed heavy: a long windup, a leap and a thump. It sails right over a possum playing dead, passes below
  // a pigeon in the air, and comes straight back from an armadillo.
  async #heavy(unit, act, results, beat) {
    const hero = this.#hero;
    const missed = results.some(({ t, reason }) => t === 'miss' && reason === 'playdead');
    const bounced = results.some(({ kind }) => kind === 'bounce');
    unit.unmark('alarm');
    unit.flag('alarm', false);
    const plan = missed && !bounced ? { ...LUNGES.heavy, hold: 340, dash: 230, leap: hero.aloft ? 0 : 0.75 } : LUNGES.heavy;
    const spot = missed && !bounced
      ? { x: hero.x - hero.w * 0.28 - unit.x, y: (hero.y - unit.y) * 0.5 }
      : this.#reach(unit, hero, 0.26);
    this.#fx.dust(unit.x, unit.y, { count: 2, size: 6 });
    await this.#lunge(unit, spot, plan);

    this.#fx.dust(unit.x + spot.x, unit.y + spot.y, { count: 5, size: 11, spread: 18 });
    if (bounced) {
      this.#shake(0.9);
      hero.squash(0.7);
      this.#hurlBack(unit, spot);
    } else if (missed) {
      this.#shake(0.5);
      hero.hop(0.05, 160);
    } else {
      this.#shake(1.3);
      this.#sound('heavy');
      const word = HEAVY_STAMPS[unit.id];
      if (word) this.#fx.word(word, hero.x + hero.w * 0.2, hero.y - hero.h * 0.55, { scale: 1.15, life: 800 });
    }
    await this.#land(results, beat);
    await this.#motion.wait(plan.hold + plan.back + plan.rest);
  }

  // Off the ball and home through the air.
  #hurlBack(unit, spot) {
    unit.go([
      { t: 0, x: spot.x, y: spot.y, ease: 'cubic-bezier(.1,.7,.4,1)' },
      { t: 180, x: spot.x * 0.45, y: spot.y * 0.45, lift: unit.h * 0.5, turn: 32, ease: 'cubic-bezier(.6,0,.9,.6)' },
      { t: 350, sx: 1.24, sy: 0.72 },
      { t: 480 },
    ]);
  }

  #shake(force) {
    if (this.#calm) return;
    const px = this.#fx.unit() * 2.2 * force;
    const steps = 7;
    const frames = Array.from({ length: steps + 1 }, (_, i) => {
      const fade = 1 - i / steps;
      const flip = i % 2 ? 1 : -1;
      return { transform: `translate(${flip * px * fade * rand(0.4, 1)}px, ${-flip * px * fade * rand(0.3, 0.9)}px)` };
    });
    frames[steps].transform = 'translate(0, 0)';
    this.#shaking?.cancel();
    this.#shaking = this.#motion.animate(this.#layers.camera, frames, { duration: 300 });
  }

  // ------------------------------------------------------------ single events

  #show(event, beat) {
    switch (event.t) {
      case 'round': return this.#showRound(event);
      case 'telegraph': return this.#showTelegraph(event);
      case 'hit': return this.#showHit(event);
      case 'miss': return this.#showMiss(event);
      case 'burn': return this.#showBurn(event);
      case 'burnTick': return this.#showBurnTick(event);
      case 'sting': return this.#showSting(event);
      case 'stingTick': return this.#showStingTick(event);
      case 'crack': return this.#showCrack(event);
      case 'guard': return this.#showGuard(event);
      case 'trait': return this.#showTrait(event, beat);
      case 'blast': return this.#showBlast(event, beat);
      case 'explode': return this.#showExplosion(event);
      case 'heal': return this.#showHeal(event);
      case 'shield': return this.#showShield(event);
      case 'zip': return this.#setZip(event.value);
      case 'charge': return this.#showCharge(event);
      case 'playdead': return this.#showPlayDead(event);
      case 'fooled': return this.#showFooled(event);
      case 'unfooled': return this.#setPuzzled(this.#actor(event.who), false);
      case 'stun': return this.#showStun(event);
      case 'skip': return this.#showSkip(event);
      case 'confiscate': return this.#showConfiscate(event);
      case 'restore': return this.#showRestore(event);
      case 'debuff': return this.#showDebuff(event);
      case 'reflect': return this.#showReflect(event);
      case 'revive': return this.#showRevive(event, beat);
      case 'death': return this.#showDeath(event, beat);
      case 'end': return event.result === 'win' ? this.celebrate() : this.defeat();
      default: return undefined;
    }
  }

  #say(unit, text, tone = 'word', scale = 0.86) {
    const { x, y } = unit.head;
    // A little higher than numbers, clear of the name. The key keeps words from being added to numbers of the same tone.
    this.#fx.label(unit.key, x, y - 10, text, { tone, scale, life: 780, merge: `word-${tone}` });
  }

  // Applies new HP and shield, and pops the bubble wrap if the shield just gave out.
  #setVitals(unit, { hp, shield, seq }) {
    unit.burstWrap = false;
    unit.setVitals({ hp: hp ?? unit.vitals.hp, shield: shield ?? unit.vitals.shield }, seq);
    if (!unit.burstWrap) return;
    this.#sound('shield');
    const { x, y } = unit.centre;
    this.#fx.scraps(x, y, { count: 8, power: 20, colours: ['#c4e6f7', '#ffffff'] });
  }

  #showRound({ overtime }) {
    for (const unit of this.#enemies.values()) {
      unit.unmark('alarm');
      unit.flag('alarm', false);
    }
    if (overtime && !this.#overtime) {
      this.#fx.word('Overtime', this.#root.clientWidth * 0.5, this.#root.clientHeight * 0.2, { life: 1100 });
      this.#sound('stamp');
    }
    this.#overtime = Boolean(overtime);
  }

  #showTelegraph({ who }) {
    const unit = this.#actor(who);
    if (!unit) return;
    unit.mark('alarm', () => draw('alarm'));
    unit.flag('alarm', true);
    this.#sound('telegraph');
    unit.squash(0.25);
  }

  #showHit(event) {
    const unit = this.#unit(event.to);
    if (!unit) return;
    this.#setVitals(unit, event);
    if (!unit.el.isConnected) return;
    const { kind, dmg, crit, blocked } = event;
    const heavy = kind === 'heavy' || kind === 'special';
    const light = kind === 'letter' || kind === 'pin' || kind === 'multi';
    const absorbed = blocked > 0 && blocked >= dmg;

    const tone = absorbed ? 'shield' : crit ? 'crit' : unit === this.#hero && kind !== 'heavy' ? 'hurt' : TONES[kind] ?? 'plain';
    const { head, centre } = unit;
    this.#fx.number(unit.key, head.x, head.y, dmg, {
      tone,
      scale: crit || heavy ? 1.4 : light ? 0.95 : 1.1,
      merge: light && !crit ? kind : '',
    });

    const at = { x: centre.x + unit.side * unit.w * 0.16, y: centre.y - unit.h * 0.04 };
    if (crit) {
      this.#fx.burst(at.x, at.y, 'crit', 24);
      this.#fx.scraps(at.x, at.y, { count: 5, power: 15 });
      if (!light) this.#shake(0.5);
    } else {
      this.#fx.burst(at.x, at.y, 'hit', heavy ? 26 : light ? 9 : 15);
    }
    if (kind === 'special') unit.squash(1);
    else unit.jolt(heavy ? 2 : crit || kind === 'bounce' ? 1.5 : light || unit.flags.has('shut') ? 0.6 : 1);
    unit.whiten(light ? 0.3 : 0.65);
    if (unit === this.#hero && !this.#isDown) unit.flashPose('hurt', heavy ? 460 : 260);
    // The parcel or the leap already made the big sound.
    if (crit) this.#sound('crit');
    else if (!heavy) this.#sound('hit');
  }

  // Busy with the trick, or beaten.
  get #isDown() {
    return this.#hero.basePose === 'dead' || this.#hero.flags.has('fallen');
  }

  #showMiss({ to, reason }) {
    const unit = this.#actor(to);
    if (!unit) return;
    if (reason === 'playdead') {
      this.#say(unit, this.#trick.miss, 'word', 1.05);
      this.#sound(this.#trick.missSound);
      return;
    }
    this.#say(unit, reason === 'block' ? 'Blocked' : 'Dodged', reason === 'block' ? 'shield' : 'word');
    this.#sound(reason === 'block' ? 'shield' : 'whiff');
    if (reason === 'block') {
      unit.jolt(0.5);
      return;
    }
    const side = -unit.side * unit.w * 0.42;
    unit.go([
      { t: 0, ease: 'cubic-bezier(.1,.8,.3,1)' },
      { t: 90, x: side, turn: -unit.side * 12, sx: 0.86, sy: 1.08 },
      { t: 190, x: side },
      { t: 340 },
    ]);
  }

  #showBurn({ to, stacks }) {
    const unit = this.#actor(to);
    if (!unit) return;
    if (stacks > unit.burnStacks) this.#sound('burn');
    unit.burnStacks = stacks;
    unit.setBurn(stacks);
  }

  #showBurnTick(event) {
    const unit = this.#actor(event.to);
    if (!unit) return;
    unit.burnStacks = event.stacks;
    unit.setBurn(event.stacks);
    this.#tick(unit, event, 'burn', 'flame');
    this.#sound('burn');
  }

  // What burn does to an enemy, stings do to the carrier.
  #tick(unit, event, tone, item) {
    this.#setVitals(unit, event);
    const { head, centre } = unit;
    this.#fx.number(unit.key, head.x, head.y, event.dmg, { tone, merge: tone, scale: 0.95 });
    this.#fx.rise(item, centre.x, centre.y + unit.h * 0.25, { count: 3, size: 6, width: 18, height: 18 });
    unit.jolt(0.45);
  }

  #showSting({ stacks }) {
    const hero = this.#hero;
    hero.pip('sting', stacks, 'leaf');
    this.#say(hero, 'Stung', 'sting', 0.8);
  }

  #showStingTick(event) {
    const hero = this.#hero;
    hero.pip('sting', event.stacks, 'leaf');
    this.#tick(hero, event, 'sting', 'leaf');
    if (!this.#isDown) hero.flashPose('hurt', 200);
    this.#sound('hit');
  }

  #showCrack({ who, left }) {
    const unit = this.#actor(who);
    if (!unit) return;
    unit.setIce(left);
    const { x, y } = unit.centre;
    this.#fx.scraps(x, y, { count: left ? 4 : 14, power: left ? 13 : 26, colours: ['#c9ecff', '#a9dcf4', '#ffffff'] });
    this.#sound(left ? 'crack' : 'shatter');
    if (left) return;
    this.#fx.burst(x, y, 'hit', 30);
    this.#say(unit, 'Ice broken', 'letter');
  }

  #showGuard({ who, on }) {
    const unit = this.#actor(who);
    if (!unit?.setShut(on)) return;
    unit.squash(on ? 0.35 : 0.2);
    this.#say(unit, on ? 'Shell shut' : 'Shell open', on ? 'shield' : 'word');
    this.#sound(on ? 'stamp' : 'shield');
  }

  // A word over an enemy whose trait just acted.
  #showTrait({ who, text, rage }, beat) {
    const unit = this.#actor(who);
    if (!unit) return;
    this.#say(unit, text, rage ? 'heavy' : 'word');
    unit.squash(0.2);
    if (rage) {
      unit.pip('rage', rage, 'attackup');
      this.#sound('telegraph');
    } else if (TRAIT_THROWS[unit.id]) {
      beat.trail(this.#serve(unit, TRAIT_THROWS[unit.id]));
    }
  }

  // An enemy hands the carrier something that costs it dearly.
  async #serve(unit, { item, size, cost }) {
    const hero = this.#hero;
    const px = this.#fx.unit();
    this.#sound('letter');
    await this.#fx.toss(draw(item, size * px), unit.centre, hero.centre, { duration: 260, lift: 16 * px, spin: -300 });
    if (!hero.alive) return;
    this.#say(hero, forCarrier(cost, this.#scene.carrier), 'hurt', 0.8);
    hero.jolt(0.6);
    this.#sound('stamp');
  }

  // Wheelie Ben: once he has popped, everything that was in him comes down on the carrier.
  #showBlast(event, beat) {
    beat.blast = this.#blast(event);
    beat.trail(beat.blast);
  }

  async #blast(event) {
    const hero = this.#hero;
    const bin = this.#unit(event.who);
    const px = this.#fx.unit();
    const from = bin ? { x: bin.x, y: bin.y - bin.h * 0.5 } : { x: this.#root.clientWidth * 0.7, y: hero.y - hero.h * 0.5 };
    await bin?.leaving;
    this.#fx.burst(from.x, from.y, 'crit', 34);
    this.#fx.label(event.who, from.x, from.y - px * 10, 'Burst', { tone: 'heavy', scale: 1.1 });
    this.#shake(0.8);
    this.#sound('heavy');
    const rubbish = [['peel', 9], ['scrap', 5], ['newspaper', 9], ['peel', 8]];
    await Promise.all(rubbish.map(([item, size], i) => {
      const node = draw(item, size * px);
      node.style.color = '#7db08a';
      return this.#fx.toss(node, from, this.#aim(hero, bin ?? hero), { duration: 270 + i * 35, lift: px * rand(12, 26), spin: rand(-500, 500) });
    }));
    this.#setVitals(hero, event);
    const { head } = hero;
    this.#fx.number(hero.key, head.x, head.y, event.dmg, { tone: 'hurt', scale: 1.2 });
    hero.jolt(1.4);
    hero.whiten();
    if (!this.#isDown) hero.flashPose('hurt', 320);
    this.#sound('hit');
    await this.#motion.wait(160);
  }

  // Royal Seal: the wax goes off all at once.
  #showExplosion(event) {
    const unit = this.#unit(event.to);
    if (!unit?.el.isConnected) return;
    this.#setVitals(unit, event);
    const { head, centre } = unit;
    this.#fx.burst(centre.x, centre.y, 'seal', 30);
    this.#fx.rise('flame', centre.x, centre.y, { count: 5, size: 8, width: 26, height: 24 });
    this.#fx.scraps(centre.x, centre.y, { count: 6, power: 20, colours: ['#d9483b', '#ee9b45'] });
    this.#fx.number(unit.key, head.x, head.y, event.dmg, { tone: 'burn', scale: 1.4 });
    unit.jolt(1.6);
    unit.whiten();
    this.#sound('burn');
    this.#sound('crit');
  }

  #showHeal(event) {
    const unit = this.#actor(event.to);
    if (!unit) return;
    this.#setVitals(unit, event);
    const { head, centre } = unit;
    this.#fx.number(unit.key, head.x, head.y, event.amount, { tone: 'heal', prefix: '+', merge: 'heal', scale: 0.95 });
    this.#fx.rise('heart', centre.x, centre.y + unit.h * 0.1, { count: 3, size: 4.5, width: 16, height: 15 });
    this.#sound('heal');
  }

  #showShield(event) {
    const unit = this.#actor(event.to);
    if (!unit) return;
    this.#setVitals(unit, event);
    const { head } = unit;
    this.#fx.number(unit.key, head.x, head.y, event.amount, { tone: 'shield', prefix: '+', scale: 0.95 });
    this.#sound('shield');
  }

  #showCharge({ value }) {
    const gained = this.#charges !== null && value > this.#charges;
    this.#charges = value;
    if (gained) this.#say(this.#hero, forCarrier('Play Dead +1', this.#scene.carrier), 'counter', 0.8);
  }

  // ------------------------------------------------------------ the trick: Play Dead, Curl Up, Fly Up

  #showPlayDead({ on }) {
    const hero = this.#hero;
    const { flies, sound } = this.#trick;
    this.#playingDead = on;
    if (on) {
      this.#sound(sound);
      if (flies) this.#takeOff();
      else if (this.#scene.carrier === 'armadillo') this.#curl();
      else this.#flop();
      return;
    }
    if (!this.#isDown) return;
    this.setPose('idle');
    if (!flies) hero.hop(0.14, 280);
  }

  #takeOff() {
    const { x, y } = this.#hero;
    this.#rest('dead');
    this.#fx.dust(x, y, { count: 4, size: 8, spread: 14 });
    this.#fx.scraps(x, y - this.#hero.h * 0.4, { count: 5, power: 12, colours: ['#9b98a8', '#c9c6d3'] });
  }

  // Up, shut, and a little rocking until the ball lies still.
  #curl() {
    const hero = this.#hero;
    const { w, h } = hero;
    this.#rest('dead');
    hero.flag('still', true);
    hero.breathe();
    hero.go([
      { t: 0, ease: 'cubic-bezier(.2,.8,.4,1)' },
      { t: 90, lift: h * 0.3, sx: 0.9, sy: 1.08, ease: 'cubic-bezier(.6,0,.9,.6)' },
      { t: 210, sx: 1.18, sy: 0.74, ease: 'ease-out' },
      { t: 300, x: w * 0.07, turn: 13 },
      { t: 400, x: -w * 0.04, turn: -9 },
      { t: 490, x: w * 0.02, turn: 4 },
      { t: 560 },
    ]);
    this.#motion.after(200, () => this.#fx.dust(hero.x, hero.y, { count: 4, size: 8, spread: 14 }));
  }

  // Out of health. The possum already knows how this goes; the others end up on their backs.
  #collapse({ ghost = 1 } = {}) {
    const hero = this.#hero;
    if (this.#scene.carrier === 'possum') {
      this.#flop({ ghost });
      return;
    }
    this.#rest('hurt');
    hero.flag('fallen', true);
    hero.flag('still', true);
    hero.breathe();
    if (!this.#calm) hero.squash(0.5);
    this.#motion.after(200, () => this.#fx.dust(hero.x, hero.y, { count: 4, size: 8, spread: 14 }));
    this.#motion.after(230, () => this.#ghost(ghost));
  }

  // Up, stiff, over, and one small ghost.
  #flop({ ghost = 1 } = {}) {
    const hero = this.#hero;
    const { h } = hero;
    hero.go([
      { t: 0, ease: 'cubic-bezier(.2,.8,.4,1)' },
      { t: 90, lift: h * 0.34, turn: -16, sx: 0.92, sy: 1.1, ease: 'cubic-bezier(.6,0,.9,.6)' },
      { t: 210, sx: 1.22, sy: 0.66, ease: 'ease-out' },
      { t: 290, lift: h * 0.05, sx: 0.96, sy: 1.08 },
      { t: 370, sx: 1.03, sy: 0.96 },
      { t: 430 },
    ]);
    hero.flag('still', true);
    hero.breathe();
    hero.flashPose('hurt', 80);
    hero.basePose = 'dead';
    this.#motion.after(200, () => this.#fx.dust(hero.x, hero.y, { count: 4, size: 8, spread: 14 }));
    this.#motion.after(230, () => this.#ghost(ghost));
  }

  #ghost(scale = 1) {
    const { x, y } = this.#hero.centre;
    const px = this.#fx.unit();
    const height = 26 * scale * px;
    const drawing = this.#scene.carrier === 'possum' ? 'ghost' : 'plainghost';
    this.#fx.flash(draw(drawing, 11 * scale * px), x, this.#calm ? y - height * 0.5 : y, this.#calm ? [{ opacity: 0 }, { opacity: 1, offset: 0.3 }, { opacity: 0 }] : [
      { transform: 'translate(0, 0) scale(.2)', opacity: 0, easing: 'cubic-bezier(.2,.7,.4,1)' },
      { transform: `translate(${px * 3}px, ${-height * 0.4}px) rotate(6deg) scale(1)`, opacity: 1, offset: 0.3 },
      { transform: `translate(${-px * 2}px, ${-height * 0.75}px) rotate(-6deg) scale(1)`, opacity: 0.95, offset: 0.65 },
      { transform: `translate(${px * 2}px, ${-height}px) rotate(4deg) scale(.7)`, opacity: 0 },
    ], { duration: 900 * scale, depth: 6, pace: 'read' });
  }

  #showFooled({ who }) {
    const unit = this.#actor(who);
    if (!unit) return;
    this.#setPuzzled(unit, true);
    this.#say(unit, 'Fooled', 'counter', 1.05);
    this.#sound('fooled');
  }

  #setPuzzled(unit, on) {
    if (!unit) return;
    if (on) unit.mark('riddle', () => draw('riddle'));
    else unit.unmark('riddle');
    unit.flag('puzzled', on);
  }

  // ------------------------------------------------------------ states

  #showStun({ who }) {
    const unit = this.#actor(who);
    if (!unit) return;
    if (this.#party.has(unit.key)) {
      unit.mark('chill', () => el('', draw('flake'), draw('flake'), draw('flake')));
      unit.flag('chilled', true);
      this.#say(unit, 'Chilled', 'letter', 0.78);
    } else {
      unit.unmark('alarm');
      unit.flag('alarm', false);
      this.#setDazed(unit, true);
      this.#say(unit, 'Dazed', 'crit', 0.86);
    }
    this.#sound('fooled');
  }

  #setDazed(unit, on) {
    if (on) {
      const mark = unit.mark('daze', () => el('', draw('star'), draw('star'), draw('star')));
      if (!this.#calm && !unit.flags.has('dazed')) this.#orbit(mark);
    } else {
      unit.unmark('daze');
    }
    unit.flag('dazed', on);
  }

  // Three stars going round a head: a flat circle drawn with 8 points each.
  #orbit(mark) {
    [...mark.children].forEach((star, i) => {
      const frames = Array.from({ length: 9 }, (_, step) => {
        const angle = ((step / 8) + i / 3) * Math.PI * 2;
        return { transform: `translate(${Math.cos(angle) * 190}%, ${Math.sin(angle) * 60}%) scale(${0.85 + Math.sin(angle) * 0.25})` };
      });
      this.#motion.animate(star, frames, { duration: 1100, iterations: Infinity, pace: 'idle' });
    });
  }

  #showSkip({ who, reason }) {
    const unit = this.#actor(who);
    if (!unit) return;
    this.#say(unit, SKIPS[reason] ?? 'Skipped', 'word');
    if (reason === 'slow') unit.go([{ t: 0 }, { t: 260, turn: -2, sx: 1.05, sy: 0.93 }, { t: 540 }]);
    else unit.jolt(0.4);
    unit.unmark('chill');
    unit.flag('chilled', false);
    this.#setDazed(unit, false);
  }

  // Attack goes down: the carrier's from bad news, or that of all enemies at once from Sid's smell.
  #showDebuff({ to, stat, stacks }) {
    const units = to === 'foes' ? [...this.#enemies.values()].filter(({ alive }) => alive) : [this.#actor(to)].filter(Boolean);
    for (const unit of units) unit.pip(stat, stacks, 'attackdown');
    if (to === 'foes') {
      for (const { x, y, h } of units) this.#fx.rise('smell', x, y - h * 0.4, { count: 3, size: 4.5, width: 16, height: 16 });
    }
    const middle = units[Math.floor(units.length / 2)];
    if (middle) this.#say(middle, 'Attack down', 'letter', 0.8);
  }

  #showReflect(event) {
    const unit = this.#actor(event.to);
    if (!unit) return;
    this.#setVitals(unit, event);
    const { head, centre } = unit;
    this.#fx.number(unit.key, head.x, head.y, event.dmg, { tone: 'letter', merge: 'reflect' });
    if (unit !== this.#hero) this.#say(unit, 'Sent back', 'letter', 0.78);
    this.#fx.rise('spike', centre.x + unit.w * 0.3, centre.y, { count: 3, size: 4, width: 10, height: 10 });
    unit.jolt(0.5);
    this.#sound('hit');
  }

  #stampCard(stampId) {
    const card = el('st-card', sprite(`st_${stampId}`));
    card.style.width = `${this.#fx.unit() * 15}px`;
    return card;
  }

  // The stamp leaves the possum's bag, is marked, and ends up with the inspector.
  #showConfiscate({ who, stampId }) {
    const hero = this.#hero;
    const boss = this.#actor(who) ?? [...this.#enemies.values()].find(({ alive }) => alive);
    const px = this.#fx.unit();
    const from = { x: hero.x + hero.w * 0.2, y: hero.y - hero.h * 0.6 };
    const to = boss ? boss.centre : { x: this.#root.clientWidth, y: 0 };
    const mid = { x: (to.x - from.x) * 0.36, y: -px * 20 };
    boss?.hop(0.1, 300);
    this.#fx.flash(this.#stampCard(stampId), from.x, from.y, this.#calm ? [{ opacity: 0 }, { opacity: 1, offset: 0.3 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }] : [
      { transform: 'translate(0, 0) scale(.2)', opacity: 0, easing: 'cubic-bezier(.2,.8,.3,1.1)' },
      { transform: `translate(${mid.x}px, ${mid.y}px) rotate(-6deg) scale(1.1)`, opacity: 1, offset: 0.32 },
      { transform: `translate(${mid.x}px, ${mid.y}px) rotate(-6deg) scale(1.1)`, opacity: 1, offset: 0.68, easing: 'cubic-bezier(.6,0,.9,.5)' },
      { transform: `translate(${to.x - from.x}px, ${to.y - from.y}px) rotate(30deg) scale(.2)`, opacity: 0.6 },
    ], { duration: 820, depth: 6 });
    this.#motion.after(250, () => {
      this.#sound('stamp');
      this.#fx.word('Confiscated', from.x + mid.x, from.y + mid.y, { scale: 0.86, life: 620 });
    });
    hero.flashPose('hurt', 420);
    hero.pip('taken', true, 'letter');
  }

  #showRestore({ stampId }) {
    const hero = this.#hero;
    const { x, y } = hero.centre;
    this.#fx.flash(this.#stampCard(stampId), x, y, this.#calm ? [{ opacity: 0 }, { opacity: 1, offset: 0.4 }, { opacity: 0 }] : [
      { transform: `translate(${hero.w}px, ${-hero.h * 1.3}px) rotate(20deg) scale(.6)`, opacity: 0, easing: 'ease-out' },
      { transform: `translate(${hero.w * 0.5}px, ${-hero.h}px) rotate(-6deg) scale(1)`, opacity: 1, offset: 0.4, easing: 'cubic-bezier(.6,0,.9,.5)' },
      { transform: 'translate(0, 0) rotate(0) scale(.2)', opacity: 0.7 },
    ], { duration: 480, depth: 6 });
    this.#say(hero, 'Returned', 'heal', 0.8);
    this.#sound('stamp');
    hero.pip('taken', 0);
  }

  // ------------------------------------------------------------ falling and getting up

  #showDeath({ who }, beat) {
    const unit = this.#actor(who);
    if (!unit) return;
    this.#sound('death');
    if (unit === this.#hero) {
      this.#collapse();
      beat.trail(this.#motion.wait(420));
      return;
    }
    unit.leaving = this.#fell(unit);
    beat.trail(unit.leaving);
  }

  // Squash, stretch, pop, and a drift of paper.
  async #fell(unit) {
    unit.alive = false;
    const big = unit.h > this.#fx.unit() * 34;
    for (const name of [...unit.marks.keys()]) unit.unmark(name);
    this.#motion.animate(unit.bars, [{ opacity: 1 }, { opacity: 0 }], { duration: 220, delay: 80, fill: 'both' });
    if (this.#calm) {
      this.#motion.animate(unit.body, [{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: 'forwards' });
      this.#motion.animate(unit.shadow, [{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: 'forwards' });
      await this.#motion.wait(300);
    } else {
      const shut = 330;
      this.#motion.after(60, () => {
        unit.go([
          { t: 0, ease: 'cubic-bezier(.1,.8,.3,1)' },
          { t: 130, sx: 1.34, sy: 0.55, ease: 'cubic-bezier(.4,0,.6,1)' },
          { t: 220, sx: 0.74, sy: 1.34, lift: unit.h * 0.06, ease: 'cubic-bezier(.6,0,1,.6)' },
          { t: shut - 60, sx: 0.02, sy: 0.02, lift: unit.h * 0.45 },
        ]);
      });
      await this.#motion.wait(shut - 20);
      unit.body.style.opacity = 0;
      unit.shadow.style.opacity = 0;
      const at = { x: unit.x, y: unit.y - unit.h * 0.5 };
      this.#fx.burst(at.x, at.y, 'hit', big ? 36 : 22);
      this.#fx.scraps(at.x, at.y, { count: big ? 22 : 11, power: big ? 30 : 19, fall: 24 });
      this.#fx.dust(unit.x, unit.y, { count: big ? 6 : 3, size: big ? 12 : 8, spread: 14 });
      if (big) this.#shake(0.9);
      await this.#motion.wait(90);
    }
    if (!unit.alive) unit.el.remove();
  }

  #showRevive({ who, hp, seq }, beat) {
    const unit = this.#unit(who);
    if (!unit) return;
    const { x, y } = unit.centre;
    if (unit === this.#hero) {
      unit.alive = true;
      this.#collapse({ ghost: 1.3 });
      beat.trail(this.#rise(unit, hp, seq));
      this.#fx.word('Certified', x, y - unit.h * 0.9, { tone: 'blue', life: 1200 });
      return;
    }
    if (!unit.el.isConnected) {
      unit.body.style.opacity = '';
      unit.shadow.style.opacity = '';
      this.#layers.units.append(unit.el);
    }
    unit.alive = true;
    unit.setVitals({ hp, shield: 0 }, seq);
    unit.breathe();
    this.#sound('fooled');
    this.#fx.word('Return to sender', x, y - unit.h * 0.1, { life: 1200 });
    this.#fx.scraps(x, y, { count: 14, power: 26, colours: ['#b9b0c6', '#fffdf6', '#9c8cc4'] });
    unit.go([
      { t: 0, ease: 'cubic-bezier(.1,.8,.3,1)' },
      { t: 180, sx: 1.3, sy: 0.35, ease: 'ease-in-out' },
      { t: 360, sx: 1.24, sy: 0.4, ease: 'cubic-bezier(.2,.8,.3,1)' },
      { t: 480, sx: 0.84, sy: 1.26, lift: unit.h * 0.2, ease: 'cubic-bezier(.6,0,.8,.5)' },
      { t: 590, sx: 1.12, sy: 0.88 },
      { t: 690 },
    ]);
  }

  async #rise(hero, hp, seq) {
    await this.#motion.wait(430);
    if (this.#motion.closed) return;
    hero.setVitals({ hp }, seq);
    this.setPose(this.#playingDead ? 'dead' : 'idle');
    hero.flashPose('cheer', 420);
    hero.hop(0.4, 380);
    this.#sound('heal');
    this.#fx.rise('heart', hero.x, hero.y - hero.h * 0.4, { count: 6, size: 6, width: 24, height: 24 });
    await this.#motion.wait(300);
  }

  // The `end` event starts these without holding up the beat; a call by the owner of the stage then joins in.
  celebrate() {
    if (this.#motion.closed) return Promise.resolve();
    this.#cheering ??= this.#cheer().finally(() => {
      this.#cheering = null;
    });
    return this.#cheering;
  }

  defeat() {
    if (this.#motion.closed) return Promise.resolve();
    if (!this.#fallen) this.#falling = this.#fall();
    return this.#falling;
  }

  async #cheer() {
    this.#syncCalm();
    const floor = this.#floor();
    this.#sound('win');
    this.#rest('cheer');
    this.#fx.confetti();
    for (let i = 0; i < 3; i += 1) {
      this.#hero.hop(0.28, 340);
      [...this.#party.values()].forEach((friend, order) => this.#motion.after(120 + order * 60, () => friend.hop(0.22, 300)));
      await this.#motion.wait(350);
    }
    await Promise.all([this.#motion.wait(300, 'read'), floor]);
    if (!this.#motion.closed && this.#hero.basePose === 'cheer') this.setPose('idle');
  }

  async #fall() {
    this.#syncCalm();
    this.#fallen = true;
    const floor = this.#floor();
    this.#sound('lose');
    if (this.#scene.carrier === 'possum' ? !this.#isDown : !this.#hero.flags.has('fallen')) this.#collapse();
    this.#layers.veil.classList.add('on');
    await this.#motion.wait(380);
    this.#ghost(1.7);
    for (const friend of this.#party.values()) friend.jolt(0.6);
    await Promise.all([this.#motion.wait(820), floor]);
  }

  // ------------------------------------------------------------ housekeeping

  setSpeed(speed) {
    const next = Number(speed) > 0 ? Number(speed) : 1;
    this.#motion.setSpeed(next);
    this.#root.style.setProperty('--speed', next);
  }

  #sound(name) {
    if (!this.#motion.closed) this.#audio?.play(name);
  }

  #wantsCalm() {
    return Boolean(this.#settings?.()?.reducedMotion) || matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  // Follows changes of the motion setting between beats.
  #syncCalm() {
    const calm = this.#wantsCalm();
    if (calm === this.#calm) return;
    this.#calm = calm;
    this.#root.classList.toggle('st-calm', calm);
    for (const unit of [this.#hero, ...this.#party.values(), this.#npc, ...this.#enemies.values()]) {
      if (!unit?.alive) continue;
      unit.breathe();
      unit.postureName = undefined;
      unit.updatePosture();
    }
    this.#setWeather();
  }

  destroy() {
    if (this.#motion.closed) return;
    this.#motion.close();
    this.#motion.discard(this.#root);
    this.#enemies.clear();
    this.#party.clear();
    this.#host.style.position = this.#hostPosition;
  }
}

const slideAt = (offset, tiles) => `translateX(${(-(offset % (tiles === 3 ? 2 : 1)) / tiles) * 100}%)`;

// Slides a repeating strip by `distance` tiles, jumping back invisibly each time a period is used up.
function slideFrames(start, distance, tiles) {
  const period = tiles === 3 ? 2 : 1;
  const at = (offset) => `translateX(${(-offset / tiles) * 100}%)`;
  let position = start % period;
  let travelled = 0;
  const frames = [{ offset: 0, transform: at(position) }];
  while (position + (distance - travelled) > period) {
    travelled += period - position;
    position = 0;
    frames.push({ offset: travelled / distance, transform: at(period) }, { offset: travelled / distance, transform: at(0) });
  }
  frames.push({ offset: 1, transform: at(position + distance - travelled) });
  return frames;
}

export function createStage(container, options) {
  return new Stage(container, options);
}
