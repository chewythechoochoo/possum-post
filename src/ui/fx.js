// Building blocks for the battle scene: one shared clock, a small library of ink drawings,
// and short-lived effects that always clean up after themselves.

export const rand = (min, max) => min + Math.random() * (max - min);
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const lerp = (a, b, p) => a + (b - a) * p;

// ---------------------------------------------------------------- clock

// How strongly each kind of motion follows the battle speed. Text stays readable at 4x.
const PACES = {
  beat: (speed) => speed,
  read: (speed) => 1 + (speed - 1) * 0.4,
  idle: () => 1,
};

// Sequencing runs on timers, never on animation events, because those stop in a hidden tab.
// While the page is hidden every wait is over at once, so a beat simply lands in its final state.
export function createMotion(root, isCalm) {
  const waits = new Set();
  let speed = 1;
  let closed = false;

  const rate = (pace) => PACES[pace](speed);

  function start(entry) {
    entry.since = performance.now();
    entry.timer = setTimeout(finish, entry.left / rate(entry.pace), entry);
  }

  function finish(entry) {
    if (!waits.delete(entry)) return;
    clearTimeout(entry.timer);
    entry.done();
  }

  function flush() {
    for (const entry of [...waits]) finish(entry);
  }

  function schedule(ms, done, pace) {
    if (closed || document.hidden) {
      queueMicrotask(done);
      return;
    }
    const entry = { left: ms, pace, done };
    waits.add(entry);
    start(entry);
  }

  const onVisibility = () => document.hidden && flush();
  document.addEventListener('visibilitychange', onVisibility);

  return {
    get calm() {
      return isCalm();
    },
    get closed() {
      return closed;
    },
    rate,
    wait: (ms, pace = 'beat') => new Promise((resolve) => schedule(ms, resolve, pace)),
    after: (ms, done, pace = 'beat') => schedule(ms, done, pace),
    animate(el, frames, { pace = 'beat', ...timing }) {
      const animation = el.animate(frames, { id: pace, ...timing });
      animation.playbackRate = rate(pace);
      return animation;
    },
    // Endless animations keep detached nodes alive, so they are cancelled before removal.
    discard(el) {
      for (const animation of el.getAnimations({ subtree: true })) animation.cancel();
      el.remove();
    },
    setSpeed(next) {
      if (next === speed) return;
      const now = performance.now();
      for (const entry of waits) {
        clearTimeout(entry.timer);
        entry.left = Math.max(0, entry.left - (now - entry.since) * rate(entry.pace));
      }
      speed = next;
      waits.forEach(start);
      for (const animation of root.getAnimations({ subtree: true })) {
        if (animation.id in PACES) animation.updatePlaybackRate(rate(animation.id));
      }
    },
    close() {
      closed = true;
      document.removeEventListener('visibilitychange', onVisibility);
      flush();
    },
  };
}

// ---------------------------------------------------------------- drawings

const INK = '#1b1a1f';
const line = (width) => `stroke="${INK}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"`;

function starPath(points, outer, inner, centre) {
  const step = Math.PI / points;
  const corners = Array.from({ length: points * 2 }, (_, i) => {
    const radius = i % 2 ? inner : outer * (i % 4 ? 0.86 : 1);
    return `${(centre + Math.sin(i * step) * radius).toFixed(1)} ${(centre - Math.cos(i * step) * radius).toFixed(1)}`;
  });
  return `M${corners.join('L')}Z`;
}

const GHOST = `<path d="M7 53C9 40 6 32 8 22 10 12 17 7 26 7s17 6 18 16c1 11-1 18 3 30-4 2-7-3-10-3s-5 5-9 5-5-5-9-5-6 5-12 3Z" fill="#fff" ${line(2.8)}/><circle cx="20" cy="25" r="2" fill="${INK}"/><circle cx="34" cy="24" r="2" fill="${INK}"/><path d="M23 32c1.5 1.5 2.5 0 3.5 0s2 1.5 3.5 0" fill="none" ${line(2)}/>`;

// A small blade next to an arrow: attack went up or down.
const attack = (arrow, colour) => `<path d="M9 2 14 8v11H4V8Z" fill="#e9eef2" ${line(2.4)}/><path d="M2 20h14M9 21v6" fill="none" ${line(4)}/><path d="${arrow}" fill="none" stroke="${INK}" stroke-width="8.5" stroke-linecap="round" stroke-linejoin="round"/><path d="${arrow}" fill="none" stroke="${colour}" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/>`;

// name: [viewBox width, viewBox height, markup]
const DRAWINGS = {
  letter: [48, 36, `<path d="M3 4 45 2.5 46 32 2.5 33.5Z" fill="#fffdf6" ${line(3)}/><path d="M4 5 24.5 20 45 4" fill="none" ${line(2.6)}/><path d="M7 29.5h5M17 29h5M27 29h5M37 28.5h4" fill="none" stroke="#e4574c" stroke-width="3"/>`],
  pin: [40, 12, `<path d="M3 6 27 3.5 27 8.5Z" fill="#e9eef2" ${line(2.2)}/><circle cx="32" cy="6" r="4.6" fill="#e4574c" ${line(2.2)}/>`],
  drop: [22, 28, `<path d="M11 2C13 9 20 12 20 18.5a9 8 0 0 1-18 0C2 12 9 9 11 2Z" fill="#8cc8ea" ${line(2.6)}/><path d="M7 18.5c0 2.5 1.5 4 3.5 4.3" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>`],
  snowball: [30, 30, `<path d="M15 2.5c8 0 13 5 12.5 12.5S22 28 14.5 27.5 2 22 2.5 14.5 8 2.5 15 2.5Z" fill="#f6fbff" ${line(2.8)}/><path d="M8 19c3 3.5 8 4 12 1.5" fill="none" stroke="#b9d3e6" stroke-width="2.6" stroke-linecap="round"/>`],
  newspaper: [44, 26, `<path d="M5 6 38 3c4 3 4 15 0 18L6 23C1 20 1 9 5 6Z" fill="#f2ecdc" ${line(2.8)}/><path d="M12 11l16-1.3M12 16l12-1" ${line(2)}/><path d="M37 3c-4 4-4 14 1 18" fill="none" ${line(2.2)}/>`],
  hit: [80, 80, `<path d="${starPath(9, 38, 18, 40)}" fill="#fffdf6" ${line(3.2)}/>`],
  crit: [96, 96, `<path d="${starPath(11, 46, 24, 48)}" fill="#f3c74f" ${line(3.6)}/><path d="${starPath(8, 24, 13, 48)}" fill="#fffdf6"/>`],
  dust: [40, 28, `<path d="M9 24c-8 0-9-10-1-11 0-8 10-11 14-4.5C27 3 37 6.5 35 13.5c6 2 4 10.5-3 10.5Z" fill="#fff6e2" ${line(2.4)}/>`],
  scrap: [18, 18, `<path d="M3 4 14.5 2.5 16 13 5 15.5Z" fill="currentColor" ${line(2)}/>`],
  flame: [26, 34, `<path d="M13 2c3 7 11 10 10.5 19.5A10.5 11 0 0 1 2.5 21C2 15 6 13 7.5 8c2 1.5 3.5 3 4 5C13.5 9.5 13.5 6 13 2Z" fill="#ee9b45" ${line(2.6)}/><path d="M13 30c-4.5 0-6.5-3.5-5.5-7 1-2.8 3.5-3.5 4.5-6.5 3 2.5 6.5 5 6 8.5-.3 3-2 5-5 5Z" fill="#f8dc6b"/>`],
  drip: [60, 40, `<path d="M3 3h54c1 7-4 8-5 13-.8 5-6 5-7 0-1-4-4-3.5-5 .5-1 7 0 19-5 20s-7-8-7-15c0-4-4-4.5-5-1-1 6-1 10-4.5 10S13 25 12.5 18C12 11 3 11 3 3Z" fill="#d9483b" ${line(2.6)}/><path d="M10 7.5h22" fill="none" stroke="#f08a78" stroke-width="2.8" stroke-linecap="round"/>`],
  seal: [70, 70, `<path d="M35 4c8-2 9 4 15 5s11 5 11 11 6 9 5 15-6 8-7 14-6 11-13 11-9 6-16 5-8-7-14-9S5 49 6 42s-3-9 0-15 8-7 11-12 10-9 18-11Z" fill="#d9483b" ${line(3.2)}/><circle cx="35" cy="35" r="19" fill="none" stroke="#8d2018" stroke-width="2.8"/><path d="M24.5 28.5h21v14.5h-21ZM25 29l10 8 10-8" fill="none" stroke="#8d2018" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>`],
  heart: [26, 24, `<path d="M13 21.5C5 16 2.5 12 2.5 8 2.5 4.5 5 2.5 7.8 2.5c2.3 0 4.2 1.3 5.2 3.3 1-2 3-3.3 5.2-3.3 3 0 5.3 2 5.3 5.5 0 4-2.5 8-10.5 13.5Z" fill="#8fcf9f" ${line(2.6)}/>`],
  ghost: [52, 58, `<circle cx="12" cy="13" r="6" fill="#55505c" ${line(2.6)}/><circle cx="38" cy="11" r="6" fill="#55505c" ${line(2.6)}/>${GHOST}`],
  plainghost: [52, 58, GHOST],
  star: [24, 24, `<path d="M12 2.5 15 9l6.5.6-5 4.6 1.5 6.8-6-3.6-6 3.6 1.5-6.8-5-4.6L9 9Z" fill="#f3c74f" ${line(2.2)}/>`],
  flake: [24, 24, `<path d="M12 2v20M3.5 7l17 10M20.5 7l-17 10" fill="none" stroke="${INK}" stroke-width="5.5" stroke-linecap="round"/><path d="M12 2v20M3.5 7l17 10M20.5 7l-17 10" fill="none" stroke="#e6f6ff" stroke-width="2.6" stroke-linecap="round"/>`],
  spike: [18, 30, `<path d="M9 2 16 28 2 28Z" fill="#cfe9f7" ${line(2.6)}/>`],
  alarm: [56, 56, `<path d="M28 3c6 0 7 3 12 4s9 5 9 10 5 7 4 12-5 6-6 12-6 8-11 8-7 5-13 4-7-5-12-7-7-6-7-12-3-8 0-13 6-5 8-10 9-8 16-8Z" fill="#fffdf6" ${line(3)}/><path d="M28 9.5c10 0 18.5 8 18.5 18.5S38 46.5 28 46.5 9.5 38 9.5 28 18 9.5 28 9.5Z" fill="none" stroke="#d4372b" stroke-width="3"/><path d="M28 16v14" stroke="#d4372b" stroke-width="7" stroke-linecap="round"/><circle cx="28" cy="39" r="3.9" fill="#d4372b"/>`],
  riddle: [44, 50, `<path d="M12 15C12 8 17 4 23 4s11 4 11 10c0 8-9 9-9.5 18" fill="none" stroke="${INK}" stroke-width="13" stroke-linecap="round"/><circle cx="24" cy="43" r="6.8" fill="${INK}"/><path d="M12 15C12 8 17 4 23 4s11 4 11 10c0 8-9 9-9.5 18" fill="none" stroke="#cbbdf0" stroke-width="6.5" stroke-linecap="round" transform="translate(0 .5)"/><circle cx="24" cy="43" r="3.9" fill="#cbbdf0"/>`],
  attackup: [38, 30, attack('M28 25V6M21.5 12.5 28 6l6.5 6.5', '#f0705f')],
  attackdown: [38, 30, attack('M28 5v19M21.5 17.5 28 24l6.5-6.5', '#7fc4ea')],
  leaf: [24, 28, `<path d="M12 2 15 6.5 19 6l-1 4.5 4 2.5-3 3.5 2 4-4.5.5L12 26l-4.5-5L3 20.5l2-4L2 13l4-2.5L5 6l4 .5Z" fill="#8cbf62" ${line(2.4)}/><path d="M12 8v13" fill="none" ${line(1.8)}/>`],
  blot: [34, 32, `<path d="M17 3c4 0 4 4 7 5s7 1 7 5-4 4-3 8-2 7-6 6-4 3-8 2-3-4-7-5-5-4-3-8-1-6 3-8 6-5 10-5Z" fill="#5a4c8c" ${line(2.6)}/><path d="M11 12c1.5-2 3-3 5-3" fill="none" stroke="#a99bd8" stroke-width="2.6" stroke-linecap="round"/>`],
  note: [30, 34, `<path d="M10 26V6l15-3v20" fill="none" ${line(4)}/><path d="M10 9 25 6" fill="none" ${line(5)}/><ellipse cx="7" cy="27" rx="4.8" ry="3.9" fill="#e4574c" ${line(2.4)}/><ellipse cx="22" cy="24" rx="4.8" ry="3.9" fill="#e4574c" ${line(2.4)}/>`],
  peel: [38, 30, `<path d="M17 3c3-2 6 0 5 4 6 3 12 8 13 15-6-1-10-4-13-8 1 6 0 10-4 14-3-4-4-9-3-14-3 4-7 7-12 7C4 13 10 9 16 8Z" fill="#f6d458" ${line(2.6)}/>`],
  smell: [18, 36, `<path d="M9 33C1 27 16 23 9 16S13 8 9 3" fill="none" stroke="${INK}" stroke-width="6.4" stroke-linecap="round"/><path d="M9 33C1 27 16 23 9 16S13 8 9 3" fill="none" stroke="#a9c36b" stroke-width="3.2" stroke-linecap="round"/>`],
  // The next two lie on top of one enemy's picture: the shut shell of en_clam, and a block of ice around en_coldcase.
  shell: [412, 391, `<path d="M26 92C16 112 8 124 9 146L30 142 100 162 200 190 300 216 398 236 396 226 350 200 300 178 250 156 180 131 120 113 40 94Z" fill="#ce9f98"/><path d="M27 90C15 108 7 126 9 148" fill="none" ${line(8)}/><path d="M12 124 50 112 78 142 112 130 140 160 176 146 204 176 240 162 266 192 302 180 328 210 362 204 398 232" fill="none" ${line(9)}/><path d="M98 196C100 160 116 148 134 149 156 150 164 176 158 208" fill="none" ${line(27)}/><path d="M98 200C100 160 116 148 134 149 156 150 164 176 157 212" fill="none" stroke="#c7a452" stroke-width="16"/>`],
  ice: [110, 126, `<path d="M12 117C2 104 9 88 5 70S4 40 9 27C14 15 26 18 36 10S60 7 72 7s23 1 28 13 1 26 4 40 1 38-4 55c-4 4-8-3-13-2s-5 9-11 9-6-8-12-8-5 9-11 9-6-9-12-8-6 7-11 7-5-6-9-7-6 5-9 2Z" fill="#c9ecff" fill-opacity=".6" ${line(2.6)}/><path d="M16 40 27 26M15 56 38 24M90 98 98 84" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"/>${[
    'M70 7 62 27 73 40 62 60M73 40 87 45',
    'M103 74 86 72 76 84 59 80M76 84 79 100',
    'M5 62 24 66 33 82 23 96M24 66 41 59',
  ].map((d) => `<path class="crack" d="${d}" fill="none" ${line(2.6)}/>`).join('')}`],
  tuft: [70, 40, `<path d="M4 40C8 32 5 22 1 16c8 3 11 9 13 15C15 20 14 10 9 3c10 5 14 15 15 26 2-9 6-17 14-22-4 8-6 15-6 23 4-7 9-11 17-12-6 5-9 12-9 22Z" fill="currentColor" ${line(1.6)}/>`],
  mound: [110, 34, `<path d="M3 34C8 18 22 16 30 19 38 5 62 4 70 16c14-5 30 2 37 18Z" fill="currentColor" ${line(1.8)}/>`],
  reed: [50, 74, `<path d="M12 74C13 50 10 36 7 26M26 74C26 50 28 32 33 14M36 74c1-14 5-24 11-32" fill="none" stroke="${INK}" stroke-width="5.4" stroke-linecap="round"/><path d="M12 74C13 50 10 36 7 26M26 74C26 50 28 32 33 14M36 74c1-14 5-24 11-32" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><path d="M4 28C2 20 3 12 6 10s6 6 5 17ZM30 16c-1-8 1-14 4-15s5 7 3 16Z" fill="#a5714b" ${line(1.5)}/>`],
};

const templates = new Map();

export function draw(name, width) {
  if (!templates.has(name)) {
    const [w, h, markup] = DRAWINGS[name];
    const template = document.createElement('template');
    template.innerHTML = `<svg class="ink" viewBox="0 0 ${w} ${h}" aria-hidden="true">${markup}</svg>`;
    templates.set(name, template);
  }
  const node = templates.get(name).content.firstElementChild.cloneNode(true);
  if (width) {
    const [w, h] = DRAWINGS[name];
    node.style.width = `${width}px`;
    node.style.height = `${(width * h) / w}px`;
  }
  return node;
}

// A sheet of bubble wrap around a sprite of the given pixel size: a scalloped edge and rows of bubbles.
export function drawBubbleWrap(width, height) {
  const w = width * 1.16;
  const h = height * 1.12;
  const bubble = Math.max(5, Math.min(w, h) * 0.062);
  const rx = w / 2 - bubble;
  const ry = h / 2 - bubble;
  const at = (angle, scale = 1) => [w / 2 + Math.cos(angle) * rx * scale, h / 2 + Math.sin(angle) * ry * scale].map((n) => n.toFixed(1));

  const count = Math.round((Math.PI * (rx + ry)) / (bubble * 1.9));
  const rim = Array.from({ length: count }, (_, i) => at(((i + 1) / count) * Math.PI * 2));
  const arc = bubble.toFixed(1);
  const edge = `M${at(0).join(' ')}${rim.map((point) => `A${arc} ${arc} 0 0 1 ${point.join(' ')}`).join('')}Z`;

  const dots = [];
  const gap = bubble * 2.3;
  for (let row = 0; row * gap * 0.87 < h; row += 1) {
    for (let x = row % 2 ? gap / 2 : 0; x < w; x += gap) {
      const y = row * gap * 0.87;
      if (((x - w / 2) / (rx * 0.95)) ** 2 + ((y - h / 2) / (ry * 0.95)) ** 2 > 1) continue;
      dots.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(bubble * 0.82).toFixed(1)}"/>`);
    }
  }
  const glints = Array.from({ length: 7 }, (_, i) => at(Math.PI * (1.1 + i * 0.075), 0.95))
    .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${(bubble * 0.34).toFixed(1)}"/>`);

  const template = document.createElement('template');
  template.innerHTML = `<svg class="ink" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">
    <path d="${edge}" fill="#bfe6fa" fill-opacity=".18" ${line(2)}/>
    <g fill="#fff" fill-opacity=".06" stroke="#fff" stroke-opacity=".34" stroke-width="1.2">${dots.join('')}</g>
    <g fill="#fff">${glints.join('')}</g></svg>`;
  return template.content.firstElementChild;
}

// ---------------------------------------------------------------- effects

const SCRAP_COLOURS = ['#fffdf6', '#fffdf6', '#6fb3d9', '#e4574c', '#f0d7a7'];
const MAX_NODES = 130;

// Where text goes when its place is taken: beside the first one, then a row up. In text widths and lines.
// The last three are further down, for when the top of the scene is full.
const LANES = [...[0, 1, 2, 3].flatMap((row) => [[0, row], [0.9, row + 0.25], [-0.9, row + 0.25]]), [0, -2.4], [0.9, -2.4], [-0.9, -2.4]];

// The day number and the pause button lie over the top corners of the scene. In pixels.
const CORNERS = { height: 52, left: 120, right: 56 };

const place = (x, y, turn = 0, scale = 1) => `translate(${x}px, ${y}px) rotate(${turn}deg) scale(${scale})`;

export function createFx(layer, motion) {
  const openTexts = new Map();
  let serial = 0;

  // One scene unit in pixels; mirrors --u in stage.css.
  const unit = () => Math.min(layer.clientWidth, layer.clientHeight * 1.1) / 100;
  const crowded = () => layer.childElementCount > MAX_NODES;

  function put(node, x, y, depth = 1) {
    node.classList.add('fx');
    node.style.left = `${x}px`;
    node.style.top = `${y}px`;
    node.style.zIndex = depth;
    layer.append(node);
    return node;
  }

  // Shows a node for one animation, then removes it.
  function flash(node, x, y, frames, { duration, depth, easing = 'linear', pace = 'beat' }) {
    put(node, x, y, depth);
    motion.animate(node, frames, { duration, easing, fill: 'both', pace });
    motion.after(duration, () => motion.discard(node), pace);
  }

  function burst(x, y, name = 'hit', size = 14) {
    if (motion.calm || crowded()) return;
    const turn = rand(-25, 25);
    flash(draw(name, size * unit()), x, y, [
      { transform: place(0, 0, turn, 0.3), opacity: 1, easing: 'cubic-bezier(.2,.9,.3,1.2)' },
      { transform: place(0, 0, turn + 10, 1.05), opacity: 1, offset: 0.4 },
      { transform: place(0, 0, turn + 14, 0.9), opacity: 1, offset: 0.7 },
      { transform: place(0, 0, turn + 24, 0.35), opacity: 0 },
    ], { duration: 260, depth: 3 });
  }

  function dust(x, y, { count = 2, size = 8, spread = 8 } = {}) {
    if (motion.calm || crowded()) return;
    const u = unit();
    for (let i = 0; i < count; i += 1) {
      const side = i % 2 ? 1 : -1;
      const reach = side * rand(0.5, 1.1) * spread * u;
      flash(draw('dust', rand(0.7, 1.1) * size * u), x + side * u, y - u, [
        { transform: place(0, 0, 0, 0.4), opacity: 1, easing: 'cubic-bezier(.1,.7,.4,1)' },
        { transform: place(reach * 0.75, -1.5 * u, side * 12, 1), opacity: 1, offset: 0.45 },
        { transform: place(reach, -3 * u, side * 20, 0.6), opacity: 0 },
      ], { duration: rand(380, 520), depth: 1 });
    }
  }

  function scraps(x, y, { count = 8, power = 16, colours = SCRAP_COLOURS, fall = 14 } = {}) {
    if (motion.calm) return;
    const u = unit();
    for (let i = 0; i < count && !crowded(); i += 1) {
      const node = draw('scrap', rand(2.2, 4) * u);
      node.style.color = pick(colours);
      const angle = rand(0, Math.PI * 2);
      const dx = Math.cos(angle) * rand(0.4, 1) * power * u;
      const dy = Math.sin(angle) * rand(0.4, 1) * power * 0.7 * u - 4 * u;
      const sway = rand(-4, 4) * u;
      const turn = rand(-220, 220);
      flash(node, x, y, [
        { transform: place(0, 0, 0, 0.5), opacity: 1, easing: 'cubic-bezier(.1,.8,.4,1)' },
        { transform: place(dx, dy, turn * 0.5), opacity: 1, offset: 0.35, easing: 'ease-in-out' },
        { transform: place(dx + sway, dy + fall * 0.45 * u, turn * 0.7), opacity: 1, offset: 0.7, easing: 'ease-in' },
        { transform: place(dx - sway * 0.5, dy + fall * u, turn), opacity: 0 },
      ], { duration: rand(700, 1050), depth: 4 });
    }
  }

  // Little things drifting upwards: hearts, flames, snowflakes.
  function rise(name, x, y, { count = 4, size = 5, width = 14, height = 16 } = {}) {
    if (motion.calm) return;
    const u = unit();
    for (let i = 0; i < count && !crowded(); i += 1) {
      const start = x + ((i + rand(0.2, 0.8)) / count - 0.5) * width * u;
      const sway = rand(-2.5, 2.5) * u;
      flash(draw(name, rand(0.75, 1.15) * size * u), start, y - rand(0, 5) * u, [
        { transform: place(0, 0, rand(-12, 12), 0.2), opacity: 1, easing: 'cubic-bezier(.2,.8,.3,1.1)' },
        { transform: place(sway, -height * 0.45 * u, 0, 1), opacity: 1, offset: 0.45 },
        { transform: place(-sway, -height * u, rand(-12, 12), 0.7), opacity: 0 },
      ], { duration: rand(520, 760), depth: 4 });
    }
  }

  // Sends a node along an arc and resolves when it lands. `along` points it down its path.
  async function toss(node, from, to, { duration, lift, spin = 0, along = false, depth = 5, shrink = 1 }) {
    if (motion.calm) {
      flash(node, to.x, to.y, [{ opacity: 0 }, { opacity: 1, offset: 0.5 }, { opacity: 0 }], { duration, depth });
      return motion.wait(duration * 0.5);
    }
    const steps = 10;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const frames = Array.from({ length: steps + 1 }, (_, i) => {
      const p = i / steps;
      const y = dy * p - lift * 4 * p * (1 - p);
      const slope = Math.atan2(dy - lift * 4 * (1 - 2 * p), dx) * (180 / Math.PI);
      return { transform: place(dx * p, y, along ? slope : spin * p, lerp(1, shrink, p)) };
    });
    flash(node, from.x, from.y, frames, { duration, depth });
    return motion.wait(duration);
  }

  function popText(entry, fresh) {
    const { node, x, y, size } = entry;
    const start = fresh ? 0.3 : 1.05;
    entry.pop?.cancel();
    node.style.left = `${x}px`;
    node.style.top = `${y}px`;
    const drift = -size * 0.55;
    const frames = motion.calm
      ? [{ opacity: 0 }, { opacity: 1, offset: 0.12 }, { opacity: 1, offset: 0.75 }, { opacity: 0 }]
      : [
          { transform: place(0, size * 0.4, 0, start), opacity: 1, easing: 'cubic-bezier(.2,.9,.3,1.1)' },
          { transform: place(0, 0, 0, 1.28), opacity: 1, offset: 0.14, easing: 'ease-in-out' },
          { transform: place(0, 0, 0, 1), opacity: 1, offset: 0.28, easing: 'ease-out' },
          { transform: place(0, drift * 0.55, 0, 1), opacity: 1, offset: 0.72, easing: 'ease-in' },
          { transform: place(0, drift, 0, 0.8), opacity: 0 },
        ];
    entry.pop = motion.animate(node, frames, { duration: entry.life, fill: 'both', pace: 'read' });
    entry.turn += 1;
    const { turn } = entry;
    motion.after(entry.life, () => {
      if (entry.turn !== turn) return;
      openTexts.delete(entry.id);
      motion.discard(node);
    }, 'read');
  }

  // The first spot near (x, y) that covers no other text on the scene.
  function freeSpot(x, y, width, height) {
    let spot = null;
    for (const [across, up] of LANES) {
      const top = Math.max(height * 0.7, y - up * height * 1.2);
      const inCorners = top - height * 0.6 < CORNERS.height;
      const left = width / 2 + (inCorners ? CORNERS.left : 2);
      const right = layer.clientWidth - width / 2 - (inCorners ? CORNERS.right : 2);
      if (spot && left > right) continue; // too wide to fit between the corners
      spot = { x: Math.max(left, Math.min(right, x + across * width)), y: top };
      const taken = [...openTexts.values()].some((other) =>
        Math.abs(other.x - spot.x) < (other.width + width) * 0.46 && Math.abs(other.y - spot.y) < (other.height + height) * 0.55);
      if (!taken) break;
    }
    return spot;
  }

  // Hand-lettered text above a unit. Texts of one owner with the same `merge` key share one place:
  // `next` turns what is shown now into what is shown next.
  function text(owner, x, y, next, { tone = 'plain', scale = 1, merge = '', life = 820 }) {
    serial += 1;
    const id = `${owner}/${merge || serial}`;
    const running = openTexts.get(id);
    if (running) {
      write(running, next(running.value));
      popText(running, false);
      return;
    }
    const size = Math.max(16, Math.min(30, unit() * 6)) * scale;
    const node = document.createElement('b');
    node.className = 'fx-num';
    node.dataset.tone = tone;
    node.style.fontSize = `${size}px`;
    const entry = { id, node, size, life, turn: 0, height: size };
    write(entry, next(null));
    entry.width = size * (0.3 + 0.6 * node.textContent.length);
    Object.assign(entry, freeSpot(x, y, entry.width, size));
    openTexts.set(id, entry);
    put(node, entry.x, entry.y, 9);
    popText(entry, true);
  }

  function write(entry, value) {
    entry.value = value;
    entry.node.textContent = value;
    entry.node.dataset.text = value;
  }

  // Merged numbers add up.
  function number(owner, x, y, amount, { prefix = '', ...options } = {}) {
    text(owner, x, y, (shown) => `${prefix}${amount + (shown ? Number(shown.slice(prefix.length)) : 0)}`, options);
  }

  function label(owner, x, y, words, options = {}) {
    text(owner, x, y, () => words, options);
  }

  // A rubber-stamped word, thumped onto the scene.
  function word(text, x, y, { scale = 1, tone = 'red', life = 900 } = {}) {
    const node = document.createElement('b');
    node.className = 'fx-word';
    node.dataset.tone = tone;
    node.textContent = text;
    node.style.fontSize = `${Math.max(14, Math.min(34, unit() * 6)) * scale}px`;
    const turn = rand(-7, -3);
    const frames = motion.calm
      ? [{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }]
      : [
          { transform: place(0, 0, turn - 6, 2.3), opacity: 0, easing: 'cubic-bezier(.6,0,.9,.5)' },
          { transform: place(0, 0, turn, 0.92), opacity: 1, offset: 0.14, easing: 'ease-out' },
          { transform: place(0, 0, turn, 1), opacity: 1, offset: 0.22 },
          { transform: place(0, 0, turn, 1), opacity: 1, offset: 0.8 },
          { transform: place(0, 0, turn, 1), opacity: 0 },
        ];
    flash(node, x, y, frames, { duration: life, depth: 8, pace: 'read' });
    const half = node.offsetWidth / 2 + 8;
    node.style.left = `${Math.max(half, Math.min(layer.clientWidth - half, x))}px`;
  }

  function confetti(count = 26) {
    if (motion.calm) return;
    const { clientWidth: width, clientHeight: height } = layer;
    for (let i = 0; i < count && !crowded(); i += 1) {
      const node = i % 5 ? draw('scrap', rand(2.4, 4.2) * unit()) : draw('letter', rand(5, 7) * unit());
      node.style.color = pick(SCRAP_COLOURS);
      const sway = rand(-40, 40);
      const turn = rand(-300, 300);
      const delay = rand(0, 0.25);
      flash(node, rand(0.04, 0.96) * width, -14, [
        { transform: place(0, 0), opacity: 1 },
        { transform: place(0, 0), opacity: 1, offset: delay },
        { transform: place(sway, height * 0.45, turn * 0.5), opacity: 1, offset: delay + 0.35 },
        { transform: place(-sway * 0.4, height * 0.85, turn), opacity: 1, offset: 0.9 },
        { transform: place(-sway * 0.4, height * 0.88, turn), opacity: 0 },
      ], { duration: rand(1300, 1900), depth: 7 });
    }
  }

  return { unit, flash, burst, dust, scraps, rise, toss, number, label, word, confetti };
}
