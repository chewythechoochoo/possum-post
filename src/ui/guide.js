// Rush's speech bubble. It dims the screen except for one thing, says one thing about it, and waits.
//
// guide.show({ text, target, tap }) resolves to true when the player has read it, or false if it was cancelled.
//   target   () => element, list of elements, or null for no spotlight
//   tap      the player goes on by pressing the target itself, not a "Got it" button
//   later    adds a way out, for things that can wait

import { h, fill, animate } from './dom.js';
import { pic } from './screens/parts.js';

const GAP = 14;
const PAD = 6;
const EDGE = 10;

export function createGuide(app, column) {
  const hole = h('div', { class: 'guide__hole', 'aria-hidden': 'true' });
  const words = h('p', { class: 'guide__text' });
  const foot = h('div', { class: 'guide__foot' });
  const bubble = h('section', { class: 'guide__bubble', role: 'dialog', 'aria-label': 'Rush the Snail' },
    pic('comp_snail', 'guide__snail'), h('div', { class: 'guide__words' }, words, foot));
  const box = h('div', { class: 'guide' }, hole, bubble);
  let step = null;
  let byKeyboard = false;
  document.addEventListener('keydown', () => { byKeyboard = true; }, true);
  document.addEventListener('pointerdown', () => { byKeyboard = false; }, true);

  const elements = () => [step.target?.() ?? []].flat().filter((el) => el?.isConnected);

  // The spotlight follows its target every frame, because most things here slide or wobble into place.
  function place() {
    if (!step) return;
    const frame = column.getBoundingClientRect();
    const rects = elements().map((el) => el.getBoundingClientRect()).filter((r) => r.width && r.height);
    const lit = rects.length > 0;
    box.classList.toggle('guide--dark', !lit);
    const width = column.clientWidth;
    const height = column.clientHeight;
    let top = height * 0.3;
    if (lit) {
      const left = Math.max(2, Math.min(...rects.map((r) => r.left)) - frame.left - PAD);
      const right = Math.min(width - 2, Math.max(...rects.map((r) => r.right)) - frame.left + PAD);
      const above = Math.max(2, Math.min(...rects.map((r) => r.top)) - frame.top - PAD);
      const below = Math.min(height - 2, Math.max(...rects.map((r) => r.bottom)) - frame.top + PAD);
      Object.assign(hole.style, { left: `${left}px`, top: `${above}px`, width: `${right - left}px`, height: `${below - above}px` });
      const under = height - below > above;
      top = under ? below + GAP : above - GAP - bubble.offsetHeight;
      bubble.classList.toggle('guide__bubble--under', under);
      const middle = (left + right) / 2 - bubble.offsetLeft;
      bubble.style.setProperty('--tail', `${Math.min(bubble.offsetWidth - 26, Math.max(26, middle))}px`);
    }
    bubble.style.top = `${Math.min(height - bubble.offsetHeight - EDGE, Math.max(EDGE, top))}px`;
    step.frame = requestAnimationFrame(place);
  }

  function finish(result) {
    if (!step) return;
    const { done, frame, from } = step;
    step = null;
    cancelAnimationFrame(frame);
    box.remove();
    if (from?.isConnected && !from.disabled && !from.closest('[inert]')) from.focus({ preventScroll: true });
    done(result);
  }

  const inside = (el) => elements().some((target) => target.contains(el));

  // While the bubble is up, only the bubble works, and the lit thing when it is the one to press.
  document.addEventListener('click', (event) => {
    if (!step || bubble.contains(event.target)) return;
    if (step.tap && inside(event.target) && event.target.closest('button:not(:disabled)')) {
      finish(true);
      return;
    }
    event.stopPropagation();
    event.preventDefault();
    animate(bubble, [{ transform: 'none' }, { transform: 'translateX(-5px)' }, { transform: 'translateX(5px)' }, { transform: 'none' }], { duration: 180 });
  }, true);

  return {
    get active() {
      return step !== null;
    },

    show({ text, target = null, tap = false, later = false, button = 'Got it' }) {
      finish(false);
      return new Promise((done) => {
        step = { target, tap, done, from: document.activeElement };
        words.textContent = text;
        const next = !tap && h('button', { class: 'slip slip--main guide__next', onclick: () => { app.sound('ui'); finish(true); } }, button);
        fill(foot,
          app.run?.training && h('button', { class: 'guide__skip', onclick: () => app.skipTraining() }, 'Skip practice'),
          later && h('button', { class: 'guide__skip', onclick: () => finish(false) }, 'Not now'),
          next);
        foot.hidden = !foot.children.length;
        box.classList.toggle('guide--tap', tap);
        box.classList.toggle('guide--keys', byKeyboard);
        column.append(box);
        app.say(`Rush the Snail: ${text}`);
        place();
        animate(bubble, [{ transform: 'scale(0.8) rotate(-3deg)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 200, easing: 'cubic-bezier(0.3, 1.5, 0.5, 1)' });
        const first = next || elements().map((el) => (el.matches('button') ? el : el.querySelector('button:not(:disabled)'))).find(Boolean);
        if (next || byKeyboard) first?.focus({ preventScroll: true });
      });
    },

    // Space, Enter and D do the one thing that can be done.
    press() {
      const button = step.tap
        ? elements().map((el) => (el.matches('button') ? el : el.querySelector('button:not(:disabled)'))).find(Boolean)
        : foot.querySelector('.guide__next');
      button?.click();
    },

    cancel() {
      finish(false);
    },
  };
}
