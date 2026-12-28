// All sound is made here with WebAudio: soft mallets, paper, cork and rubber. No files.
//
// Nothing runs before unlock(), which must be called from a user gesture. Without WebAudio every call is a no-op.

const SOUND_LEVEL = 0.55;
const MUSIC_LEVEL = 0.2;
const MAX_VOICES = 14;
const FADE = 1.4; // seconds of music crossfade
const LOOKAHEAD = 0.5;
const TICK = 160; // milliseconds between scheduler runs

const rand = (min, max) => min + Math.random() * (max - min);
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const midi = (note) => 440 * 2 ** ((note - 69) / 12);

// ---------------------------------------------------------------- instruments

// Every instrument schedules its nodes for time `at` and lets them stop by themselves.
function createKit(ctx) {
  const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const samples = noiseBuffer.getChannelData(0);
  for (let i = 0; i < samples.length; i += 1) samples[i] = Math.random() * 2 - 1;

  function envelope(out, at, attack, length, level) {
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(level, at + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    gain.connect(out);
    return gain;
  }

  // A pitched voice that can glide from `from` to `to`.
  function tone(out, at, { type = 'sine', from, to = from, bend = 1, length = 0.2, attack = 0.004, level = 0.4, vibrato = 0 }) {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, at);
    if (to !== from) osc.frequency.exponentialRampToValueAtTime(to, at + length * bend);
    osc.connect(envelope(out, at, attack, length, level));
    osc.start(at);
    osc.stop(at + length + 0.02);
    if (vibrato) {
      const wobble = ctx.createOscillator();
      const depth = ctx.createGain();
      wobble.frequency.value = vibrato;
      depth.gain.value = from * 0.06;
      wobble.connect(depth).connect(osc.frequency);
      wobble.start(at);
      wobble.stop(at + length + 0.02);
    }
  }

  // Filtered noise: paper, dust, sizzle.
  function noise(out, at, { filter = 'bandpass', from, to = from, q = 1, length = 0.1, attack = 0.003, level = 0.3 }) {
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer;
    source.loop = true;
    const shape = ctx.createBiquadFilter();
    shape.type = filter;
    shape.Q.value = q;
    shape.frequency.setValueAtTime(from, at);
    if (to !== from) shape.frequency.exponentialRampToValueAtTime(to, at + length);
    source.connect(shape).connect(envelope(out, at, attack, length, level));
    source.start(at, Math.random() * 0.9);
    source.stop(at + length + 0.02);
  }

  // A felt mallet on a wooden bar: a sine, its fourth partial, and the tap.
  function mallet(out, at, frequency, { level = 0.32, length = 0.42 } = {}) {
    tone(out, at, { from: frequency, length, level });
    tone(out, at, { from: frequency * 3.98, length: length * 0.28, level: level * 0.22 });
    noise(out, at, { from: 1800, length: 0.018, level: level * 0.3, q: 0.8 });
  }

  function cork(out, at, pitch = 1, level = 0.4) {
    tone(out, at, { from: 330 * pitch, to: 880 * pitch, bend: 0.5, length: 0.07, attack: 0.002, level });
    noise(out, at, { from: 1400 * pitch, length: 0.03, level: level * 0.5, q: 1.4 });
  }

  function thud(out, at, pitch = 1, level = 0.5, length = 0.18) {
    tone(out, at, { from: 170 * pitch, to: 52 * pitch, bend: 0.7, length, level });
    noise(out, at, { filter: 'lowpass', from: 700, to: 180, length: length * 0.5, level: level * 0.5 });
  }

  function paper(out, at, { rising = true, length = 0.09, level = 0.22, pitch = 1 } = {}) {
    const [low, high] = [900 * pitch, 4200 * pitch];
    noise(out, at, { from: rising ? low : high, to: rising ? high : low, length, level, q: 1.1, attack: length * 0.3 });
  }

  function boing(out, at, pitch = 1, level = 0.28) {
    tone(out, at, { type: 'triangle', from: 150 * pitch, to: 235 * pitch, length: 0.42, level, vibrato: 13 });
    tone(out, at, { from: 300 * pitch, to: 460 * pitch, length: 0.26, level: level * 0.3, vibrato: 13 });
  }

  // A soft held note for pads and basses.
  function breath(out, at, frequency, { length, level, type = 'triangle' }) {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = frequency;
    osc.detune.value = rand(-5, 5);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(level, at + length * 0.35);
    gain.gain.linearRampToValueAtTime(0.0001, at + length);
    osc.connect(gain).connect(out);
    osc.start(at);
    osc.stop(at + length + 0.02);
  }

  return { tone, noise, mallet, cork, thud, paper, boing, breath };
}

// ---------------------------------------------------------------- sound effects

// name: { gap: shortest time in seconds between two of them, rank: important sounds survive a crowd, play }
// `p` is a slightly random pitch factor.
const SOUNDS = {
  ui: { gap: 0.04, play: (k, o, t, p) => k.mallet(o, t, 620 * p, { level: 0.16, length: 0.12 }) },
  onward: {
    gap: 0.15,
    rank: 1,
    play(k, o, t, p) {
      k.thud(o, t, 0.95 * p, 0.5, 0.16);
      k.paper(o, t + 0.05, { length: 0.07, level: 0.12, rising: false });
      k.mallet(o, t + 0.09, 392 * p, { level: 0.16, length: 0.25 });
      k.mallet(o, t + 0.17, 523 * p, { level: 0.16, length: 0.3 });
    },
  },
  stamp: {
    gap: 0.08,
    rank: 1,
    play(k, o, t, p) {
      k.thud(o, t, 1.1 * p, 0.55, 0.14);
      k.noise(o, t, { filter: 'lowpass', from: 2400, to: 500, length: 0.05, level: 0.25 });
      k.paper(o, t + 0.07, { length: 0.05, level: 0.1, pitch: 0.7 });
    },
  },
  draft: {
    gap: 0.3,
    rank: 1,
    play(k, o, t, p) {
      [0, 0.07, 0.14].forEach((d, i) => k.paper(o, t + d, { pitch: p * (0.8 + i * 0.2), level: 0.2 }));
      [392, 494, 587].forEach((f, i) => k.mallet(o, t + 0.2 + i * 0.07, f * p, { level: 0.17 }));
    },
  },
  coin: {
    gap: 0.05,
    play(k, o, t, p) {
      k.mallet(o, t, 1175 * p, { level: 0.14, length: 0.14 });
      k.mallet(o, t + 0.06, 1568 * p, { level: 0.16, length: 0.3 });
    },
  },
  letter: { gap: 0.035, play: (k, o, t, p) => k.paper(o, t, { length: rand(0.07, 0.1), pitch: 1.1 * p, level: 0.36 }) },
  hit: {
    gap: 0.04,
    play(k, o, t, p) {
      k.thud(o, t, 1.35 * p, 0.34, 0.1);
      k.noise(o, t, { from: 1100 * p, length: 0.035, level: 0.2 });
    },
  },
  crit: {
    gap: 0.06,
    rank: 1,
    play(k, o, t, p) {
      k.cork(o, t, p, 0.42);
      k.thud(o, t + 0.01, 1.2 * p, 0.4, 0.13);
      k.mallet(o, t + 0.04, 988 * p, { level: 0.16, length: 0.22 });
    },
  },
  heavy: {
    gap: 0.12,
    rank: 2,
    play(k, o, t, p) {
      k.thud(o, t, 0.7 * p, 0.8, 0.36);
      k.noise(o, t, { filter: 'lowpass', from: 900, to: 120, length: 0.26, level: 0.35 });
      k.boing(o, t + 0.05, 0.8 * p, 0.14);
    },
  },
  whiff: {
    gap: 0.1,
    rank: 1,
    play(k, o, t, p) {
      k.noise(o, t, { from: 2600 * p, to: 420 * p, length: 0.24, attack: 0.08, level: 0.24, q: 2 });
      k.thud(o, t + 0.16, 1.2 * p, 0.2, 0.1);
    },
  },
  telegraph: {
    gap: 0.2,
    rank: 2,
    play(k, o, t, p) {
      k.mallet(o, t, 185 * p, { level: 0.4, length: 0.26 });
      k.mallet(o, t + 0.13, 262 * p, { level: 0.42, length: 0.42 });
      k.thud(o, t, 1.3, 0.25, 0.1);
    },
  },
  playdead: {
    gap: 0.2,
    rank: 2,
    play(k, o, t, p) {
      k.tone(o, t, { type: 'triangle', from: 620 * p, to: 1080 * p, length: 0.09, level: 0.2 });
      k.tone(o, t + 0.09, { type: 'triangle', from: 1080 * p, to: 300 * p, length: 0.17, level: 0.22, vibrato: 26 });
      k.thud(o, t + 0.23, 1.1 * p, 0.5, 0.15);
      k.tone(o, t + 0.3, { type: 'triangle', from: 480 * p, to: 390 * p, length: 0.09, level: 0.08 });
    },
  },
  curl: {
    gap: 0.2,
    rank: 2,
    play(k, o, t, p) {
      [0, 0.05, 0.1].forEach((d, i) => k.cork(o, t + d, p * (0.7 + i * 0.12), 0.24));
      k.thud(o, t + 0.2, 1.2 * p, 0.5, 0.15);
    },
  },
  fly: {
    gap: 0.2,
    rank: 2,
    play(k, o, t, p) {
      [0, 0.09, 0.18, 0.27].forEach((d) => k.noise(o, t + d, { filter: 'lowpass', from: 1500 * p, to: 380, length: 0.08, attack: 0.02, level: 0.3 }));
      k.tone(o, t, { type: 'triangle', from: 330 * p, to: 760 * p, length: 0.3, attack: 0.04, level: 0.12 });
    },
  },
  bounce: {
    gap: 0.12,
    rank: 2,
    play(k, o, t, p) {
      k.thud(o, t, 1.1 * p, 0.55, 0.16);
      k.boing(o, t + 0.02, 1.4 * p, 0.3);
    },
  },
  crack: {
    gap: 0.05,
    play(k, o, t, p) {
      k.noise(o, t, { filter: 'highpass', from: 2600 * p, length: 0.04, level: 0.24 });
      k.mallet(o, t + 0.02, 1760 * p, { level: 0.1, length: 0.12 });
    },
  },
  shatter: {
    gap: 0.1,
    rank: 1,
    play(k, o, t, p) {
      k.noise(o, t, { filter: 'highpass', from: 2200 * p, to: 4600, length: 0.22, level: 0.26 });
      [1568, 2093, 1760, 2349].forEach((f, i) => k.mallet(o, t + 0.03 + i * 0.045, f * p, { level: 0.12, length: 0.2 }));
    },
  },
  fooled: {
    gap: 0.2,
    rank: 1,
    play(k, o, t, p) {
      k.boing(o, t, p, 0.26);
      k.mallet(o, t + 0.16, 440 * p, { level: 0.14, length: 0.18 });
      k.mallet(o, t + 0.29, 622 * p, { level: 0.16, length: 0.3 });
    },
  },
  heal: {
    gap: 0.12,
    play(k, o, t, p) {
      [523, 659, 784].forEach((f, i) => k.mallet(o, t + i * 0.055, f * p, { level: 0.13, length: 0.3 }));
    },
  },
  shield: {
    gap: 0.1,
    play(k, o, t, p) {
      [0, 0.045, 0.1].forEach((d) => k.cork(o, t + d, p * rand(1.1, 1.7), 0.17));
    },
  },
  burn: {
    gap: 0.08,
    play(k, o, t, p) {
      k.noise(o, t, { filter: 'highpass', from: 3200 * p, to: 5200 * p, length: 0.2, attack: 0.02, level: 0.1 });
      k.tone(o, t, { from: 240 * p, to: 130 * p, length: 0.12, level: 0.14 });
    },
  },
  // The whistle of something large on its way down; its landing plays "heavy".
  special: {
    gap: 0.3,
    rank: 2,
    play(k, o, t, p) {
      k.mallet(o, t, 784 * p, { level: 0.18, length: 0.2 });
      k.tone(o, t + 0.04, { from: 1500 * p, to: 430 * p, length: 0.3, attack: 0.05, level: 0.15 });
    },
  },
  death: {
    gap: 0.08,
    rank: 1,
    play(k, o, t, p) {
      k.tone(o, t, { type: 'triangle', from: 420 * p, to: 180 * p, length: 0.2, level: 0.18, vibrato: 18 });
      k.cork(o, t + 0.26, 0.8 * p, 0.44);
      [0.29, 0.35, 0.42].forEach((d) => k.paper(o, t + d, { level: 0.09, pitch: rand(0.8, 1.3), rising: false }));
    },
  },
  level: {
    gap: 0.4,
    rank: 2,
    play(k, o, t) {
      [392, 494, 587, 784].forEach((f, i) => k.mallet(o, t + i * 0.085, f, { level: 0.2, length: 0.45 }));
      k.cork(o, t + 0.34, 1.2, 0.2);
    },
  },
  win: {
    gap: 1.5,
    rank: 3,
    play(k, o, t) {
      [[392, 0], [392, 0.12], [523, 0.24], [659, 0.4], [587, 0.56], [784, 0.7]].forEach(([f, d]) => {
        k.mallet(o, t + d, f, { level: 0.22, length: 0.5 });
        k.mallet(o, t + d, f / 2, { level: 0.12, length: 0.4 });
      });
      k.thud(o, t + 0.7, 1, 0.3);
    },
  },
  lose: {
    gap: 1.5,
    rank: 3,
    play(k, o, t) {
      [[392, 0], [370, 0.24], [330, 0.48], [247, 0.78]].forEach(([f, d]) => k.mallet(o, t + d, f, { level: 0.2, length: 0.7 }));
      k.tone(o, t + 0.82, { type: 'triangle', from: 196, to: 122, length: 0.6, level: 0.14, vibrato: 6 });
    },
  },
  walk: {
    gap: 0.08,
    play(k, o, t, p) {
      k.noise(o, t, { filter: 'lowpass', from: 620 * p, to: 260, length: 0.05, level: 0.16 });
      k.tone(o, t, { from: 150 * p, to: 95, length: 0.05, level: 0.12 });
    },
  },
  event: {
    gap: 0.25,
    rank: 1,
    play(k, o, t, p) {
      k.paper(o, t, { length: 0.16, level: 0.16, pitch: 0.8 });
      k.mallet(o, t + 0.13, 440 * p, { level: 0.16, length: 0.3 });
      k.mallet(o, t + 0.25, 554 * p, { level: 0.16, length: 0.4 });
    },
  },
};

// ---------------------------------------------------------------- music

const SCALES = {
  major: [0, 2, 4, 7, 9],
  minor: [0, 3, 5, 7, 10],
};

// `step` is one eighth note. Chords are semitones above the root, one per bar.
// `density` is how likely a melody step is filled; bass and tap patterns use x for a note.
const TRACKS = {
  home: {
    bpm: 82, root: 60, scale: 'major', beats: 6, density: 0.42, swing: 0,
    chords: [[0, 4, 7], [9, 12, 16], [5, 9, 12], [7, 11, 14]],
    bass: 'x..x..', taps: '..x..x', tapLevel: 0.05, pad: 0.05, lead: 0.2, leadLength: 0.7,
  },
  route: {
    bpm: 108, root: 55, scale: 'major', beats: 8, density: 0.5, swing: 0.16,
    chords: [[0, 4, 7], [0, 4, 7], [5, 9, 12], [7, 11, 14]],
    bass: 'x...x.x.', taps: '..x...x.', tapLevel: 0.09, pad: 0.03, lead: 0.2, leadLength: 0.4,
  },
  battle: {
    bpm: 128, root: 57, scale: 'minor', beats: 8, density: 0.46, swing: 0.08,
    chords: [[0, 3, 7], [0, 3, 7], [8, 12, 15], [10, 14, 17]],
    bass: 'x.xx.xx.', taps: 'x.x.x.xx', tapLevel: 0.1, pad: 0.025, lead: 0.17, leadLength: 0.26,
  },
  boss: {
    bpm: 112, root: 52, scale: 'minor', beats: 8, density: 0.4, swing: 0,
    chords: [[0, 3, 7], [1, 5, 8], [0, 3, 7], [6, 10, 13]],
    bass: 'x.x.x.xx', taps: '..x...xx', tapLevel: 0.14, pad: 0.045, lead: 0.19, leadLength: 0.34,
  },
  night: {
    bpm: 68, root: 57, scale: 'minor', beats: 8, density: 0.3, swing: 0,
    chords: [[0, 3, 7], [5, 8, 12], [8, 12, 15], [7, 10, 14]],
    bass: 'x.......', taps: '......x.', tapLevel: 0.03, pad: 0.06, lead: 0.17, leadLength: 1.1,
  },
};

// A one-bar melody: a scale degree or null per step, moving mostly by neighbouring notes.
function writeMotif({ beats, density }) {
  let degree = Math.floor(rand(2, 7));
  return Array.from({ length: beats }, (_, step) => {
    if (Math.random() > (step % 2 ? density * 0.65 : density + 0.18)) return null;
    degree = Math.max(0, Math.min(9, degree + pick([-2, -1, -1, 0, 1, 1, 2])));
    return degree;
  });
}

// Plays one track as an endless loop: motif A, A varied, motif B, A. New motifs every 16 bars.
function createLoop(ctx, kit, track, out) {
  const bus = ctx.createGain();
  bus.gain.setValueAtTime(0.0001, ctx.currentTime);
  bus.gain.linearRampToValueAtTime(1, ctx.currentTime + FADE);
  bus.connect(out);

  const stepLength = 30 / track.bpm;
  const scale = SCALES[track.scale];
  let next = ctx.currentTime + 0.1;
  let step = 0;
  let motifs = [];

  const degreeToNote = (degree) => track.root + 12 + scale[degree % 5] + 12 * Math.floor(degree / 5);

  function playStep(at) {
    const inBar = step % track.beats;
    const bar = Math.floor(step / track.beats);
    if (step % (track.beats * 16) === 0) motifs = [writeMotif(track), writeMotif(track)];
    const chord = track.chords[bar % track.chords.length];

    if (inBar === 0) {
      for (const note of chord) {
        kit.breath(bus, at, midi(track.root + note), { length: stepLength * track.beats * 1.08, level: track.pad });
      }
    }
    if (track.bass[inBar] === 'x') {
      const note = chord[inBar === 0 || Math.random() < 0.6 ? 0 : 2] % 12;
      kit.tone(bus, at, { type: 'triangle', from: midi(track.root - 12 + note), length: stepLength * 1.5, attack: 0.012, level: 0.26 });
    }
    if (track.taps[inBar] === 'x') {
      kit.noise(bus, at, { from: rand(2300, 2900), length: 0.04, level: track.tapLevel, q: 2.5 });
    }
    const motif = motifs[bar % 4 === 2 ? 1 : 0];
    let degree = motif[inBar];
    if (degree !== null) {
      if (bar % 4 === 1 && inBar > track.beats / 2) degree = Math.min(9, degree + 1);
      const level = track.lead * rand(0.75, 1);
      kit.mallet(bus, at + rand(0, 0.012), midi(degreeToNote(degree)), { level, length: track.leadLength });
    }
  }

  return {
    schedule() {
      // After a pause, start from now instead of catching up.
      if (next < ctx.currentTime) next = ctx.currentTime + 0.05;
      while (next < ctx.currentTime + LOOKAHEAD) {
        const late = step % 2 ? track.swing * stepLength : 0;
        playStep(next + late);
        next += stepLength;
        step += 1;
      }
    },
    fadeOut() {
      const now = ctx.currentTime;
      bus.gain.cancelScheduledValues(now);
      bus.gain.setValueAtTime(Math.max(0.0001, bus.gain.value), now);
      bus.gain.linearRampToValueAtTime(0.0001, now + FADE);
      setTimeout(() => bus.disconnect(), (FADE + LOOKAHEAD) * 1000 + 200);
    },
  };
}

// ---------------------------------------------------------------- the player

export function createAudio() {
  let ctx = null;
  let kit = null;
  let soundBus = null;
  let musicBus = null;
  let soundOn = true;
  let musicOn = true;
  let wanted = null; // the track asked for, even while music is off or locked
  let playing = null; // { name, loop }
  let timer = null;
  let voices = [];
  const lastPlayed = new Map();

  const AudioContext = globalThis.AudioContext ?? globalThis.webkitAudioContext;

  function build() {
    ctx = new AudioContext();
    kit = createKit(ctx);

    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -16;
    limiter.ratio.value = 6;
    limiter.connect(ctx.destination);

    // A gentle roll-off keeps everything warm.
    const warmth = ctx.createBiquadFilter();
    warmth.type = 'lowpass';
    warmth.frequency.value = 6800;
    warmth.connect(limiter);

    soundBus = ctx.createGain();
    soundBus.gain.value = SOUND_LEVEL;
    soundBus.connect(warmth);

    const soft = ctx.createBiquadFilter();
    soft.type = 'lowpass';
    soft.frequency.value = 2600;
    soft.connect(warmth);
    musicBus = ctx.createGain();
    musicBus.gain.value = MUSIC_LEVEL;
    musicBus.connect(soft);

    document.addEventListener('visibilitychange', () => attempt(followVisibility));
  }

  // Sound is never worth an exception in the game.
  function attempt(work) {
    try {
      work()?.catch?.(() => {});
    } catch {
      // Audio is unavailable right now; the next call tries again.
    }
  }

  function followVisibility() {
    if (document.hidden) {
      clearInterval(timer);
      timer = null;
      return ctx.suspend();
    }
    startTimer();
    return ctx.resume();
  }

  function startTimer() {
    if (playing && !timer) timer = setInterval(() => attempt(() => ctx.state === 'running' && playing?.loop.schedule()), TICK);
  }

  function updateMusic() {
    if (!ctx) return;
    const name = musicOn ? wanted : null;
    if (playing?.name === name || (!playing && !name)) return;
    playing?.loop.fadeOut();
    playing = null;
    if (!name) {
      clearInterval(timer);
      timer = null;
      return;
    }
    playing = { name, loop: createLoop(ctx, kit, TRACKS[name], musicBus) };
    if (!document.hidden) startTimer();
  }

  function playSound(name) {
    const sound = SOUNDS[name];
    if (!sound || !soundOn || ctx?.state !== 'running') return;
    const now = ctx.currentTime;
    if (now - (lastPlayed.get(name) ?? -10) < sound.gap) return;
    voices = voices.filter((end) => end > now);
    if (voices.length >= MAX_VOICES + (sound.rank ?? 0) * 3) return;
    lastPlayed.set(name, now);
    voices.push(now + 0.35);
    sound.play(kit, soundBus, now + 0.005, rand(0.95, 1.06));
  }

  return {
    unlock() {
      if (!AudioContext) return;
      attempt(() => {
        if (!ctx) build();
        updateMusic();
        return ctx.state === 'running' || document.hidden ? null : ctx.resume();
      });
    },
    play(name) {
      attempt(() => playSound(name));
    },
    music(name) {
      wanted = Object.hasOwn(TRACKS, name ?? '') ? name : null;
      attempt(updateMusic);
    },
    setSound(on) {
      soundOn = Boolean(on);
    },
    setMusic(on) {
      musicOn = Boolean(on);
      attempt(updateMusic);
    },
  };
}

export const SOUND_NAMES = Object.keys(SOUNDS);
export const MUSIC_NAMES = Object.keys(TRACKS);

// The one player the game shares.
export const audio = createAudio();
