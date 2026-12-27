// Image lookup. Every key in docs/DESIGN.md section 8 maps to assets/img/<key>.webp.
const BASE = 'assets/img/';

export const HERO_POSES = ['idle', 'throw', 'dead', 'hurt', 'cheer'];

export function img(key) {
  return `${BASE}${key}.webp`;
}

// Decode images ahead of time so sprites never pop in mid-fight.
export function preload(keys) {
  if (typeof Image === 'undefined') return Promise.resolve();
  return Promise.all(
    keys.map(
      (key) =>
        new Promise((resolve) => {
          const im = new Image();
          im.onload = im.onerror = () => resolve();
          im.src = img(key);
        }),
    ),
  );
}
