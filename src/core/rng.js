// Seeded randomness (mulberry32). The state is one 32-bit integer, so it can be saved with a run.

export function createRng(seedOrState = 1) {
  let state = seedOrState >>> 0;

  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  return {
    next,
    // Whole number from min to max, both included.
    int: (min, max) => min + Math.floor(next() * (max - min + 1)),
    chance: (p) => next() < p,
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    weighted(pairs) {
      const total = pairs.reduce((sum, [weight]) => sum + weight, 0);
      let roll = next() * total;
      for (const [weight, value] of pairs) {
        roll -= weight;
        if (roll < 0) return value;
      }
      return pairs.at(-1)?.[1];
    },
    // Returns a new, shuffled array.
    shuffle(arr) {
      const out = [...arr];
      for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    },
    get state() {
      return state;
    },
    set state(n) {
      state = n >>> 0;
    },
  };
}

// FNV-1a: turns any text into a 32-bit seed.
export function hashSeed(text) {
  let hash = 0x811c9dc5;
  for (const char of String(text)) {
    hash = Math.imul(hash ^ char.codePointAt(0), 0x01000193);
  }
  return hash >>> 0;
}
