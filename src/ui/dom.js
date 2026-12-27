// Small DOM helpers. No framework: elements are built once and updated in place.

const SVG_NS = 'http://www.w3.org/2000/svg';

function append(el, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : String(child));
  }
  return el;
}

// h('button', { class: 'tag', onclick: fn, 'aria-label': 'x', style: { '--fam': '#fff' } }, 'text', childNode)
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key === 'style') for (const [name, v] of Object.entries(value)) el.style.setProperty(name, v);
    else if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else el.setAttribute(key, value === true ? '' : value);
  }
  if (tag === 'button' && !props.type) el.type = 'button';
  return append(el, children);
}

export function svg(tag, attrs = {}, ...children) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
  return append(el, children);
}

export function fill(el, ...children) {
  el.replaceChildren();
  return append(el, children);
}

export const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const reducedMotion = () => document.documentElement.classList.contains('calm');

// Plays a one-off animation and resolves when it is over (at once with reduced motion).
export async function animate(el, frames, options) {
  if (reducedMotion() || !el.isConnected) return;
  const run = el.animate(frames, { fill: 'backwards', ...options });
  await run.finished.catch(() => {});
}

export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
