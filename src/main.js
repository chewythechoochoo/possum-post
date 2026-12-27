import { App } from './ui/app.js';
import { audio } from './audio/audio.js';

// Private windows and some file:// setups refuse localStorage; the game then simply forgets on reload.
function openStorage() {
  try {
    const probe = '__pp_probe';
    localStorage.setItem(probe, '1');
    localStorage.removeItem(probe);
    return localStorage;
  } catch {
    const memory = new Map();
    return {
      getItem: (key) => memory.get(key) ?? null,
      setItem: (key, value) => memory.set(key, value),
      removeItem: (key) => memory.delete(key),
    };
  }
}

const app = new App(document.getElementById('app'), { storage: openStorage(), audio });
window.__pp = { app };
app.start();
