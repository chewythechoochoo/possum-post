// Plays the practice walk like a new player: reads each bubble, presses what it points at, and saves a picture of every step.
// node tools/tutorial.mjs <url> <shotPrefix> [WxH] [speed] [lazy]    lazy: never plays dead unless told to
import puppeteer from 'puppeteer-core';
const [url, shots, size = '390x780', speed = '1', lazy = ''] = process.argv.slice(2);
const [width, height] = size.split('x').map(Number);
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new' });
const p = await b.newPage(); await p.setViewport({ width, height, deviceScaleFactor: 1 });
const problems = [], steps = [], t0 = Date.now(); let n = 0, lastBubble = '', quiet = Date.now(), last = '';
p.on('pageerror', (e) => problems.push(`PAGE ${e.message.slice(0, 200)}`));
p.on('console', (m) => m.type() === 'error' && problems.push(`CONSOLE ${m.text().slice(0, 200)}`));
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = async (name) => { n++; await p.screenshot({ path: `${shots}-${String(n).padStart(2, '0')}-${name}.png` }); };
await p.goto(url, { waitUntil: 'load' }); await pause(600);
if (speed !== '1') await p.evaluate((s) => window.__pp.app.setSpeed(s), Number(speed));
await shot('home');
await p.evaluate(() => document.querySelector('.routecard .rubber').click());
while (Date.now() - t0 < 240000) {
  const s = await p.evaluate(() => {
    const { app } = window.__pp, r = app.run;
    const bubble = document.querySelector('.guide__bubble');
    const hole = document.querySelector('.guide__hole')?.getBoundingClientRect();
    const box = bubble?.getBoundingClientRect();
    const column = document.querySelector('.column').getBoundingClientRect();
    const covers = box && hole?.width && !document.querySelector('.guide--dark') && Math.min(box.bottom, hole.bottom) - Math.max(box.top, hole.top) > 4;
    return {
      text: bubble?.querySelector('.guide__text').textContent, tap: Boolean(document.querySelector('.guide--tap')), covers: Boolean(covers),
      off: Boolean(box && (box.top < column.top - 1 || box.bottom > column.bottom + 1)),
      phase: r?.phase, day: r?.day, hp: r?.hp, round: app.battle?.state.round, layer: app.layers.length, stamps: r?.stamps?.map((x) => x.id),
      screen: document.querySelector('.column__screen > :last-child').className, seen: app.meta.seenTutorial, coins: app.meta.coins, up: app.meta.upgrades,
      heavy: app.battle?.state.enemies.some((e) => e.alive && e.intent === 'heavy') && app.battle.canPlayDead(), training: r?.training,
    };
  });
  const sig = JSON.stringify([s.text, s.phase, s.day, s.round, s.layer, s.screen, s.stamps, s.hp]);
  if (sig !== last) { last = sig; quiet = Date.now(); } else if (Date.now() - quiet > 15000) { problems.push(`STUCK at ${sig}`); await shot('stuck'); break; }
  if (s.text) {
    if (s.text !== lastBubble) {
      lastBubble = s.text; await pause(550); await shot(s.tap ? 'press' : 'read');
      steps.push(`${((Date.now() - t0) / 1000).toFixed(0)}s day ${s.day ?? '-'}${s.round ? ` round ${s.round}` : ''} ${s.tap ? '[press]' : '[read] '} ${s.text}`);
      if (s.covers) problems.push(`BUBBLE COVERS TARGET: ${s.text}`);
      if (s.off) problems.push(`BUBBLE OFF SCREEN: ${s.text}`);
      // Pressing anywhere else must do nothing.
      const leaked = await p.evaluate(() => { const before = document.querySelector('.guide__text')?.textContent; document.querySelector('.bigstamp__pause, .hole--album')?.click(); return document.querySelector('.guide__text')?.textContent !== before || window.__pp.app.layers.some((l) => l.box.querySelector('.notice--pause')); });
      if (leaked) problems.push(`PRESS LEAKED THROUGH: ${s.text}`);
    }
    // A real mouse press in the middle of the lit thing, or on the button.
    const at = await p.evaluate(() => {
      const next = document.querySelector('.guide__next'); if (next) { const r = next.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }
      const hole = document.querySelector('.guide__hole')?.getBoundingClientRect(); if (!hole) return null;
      const buttons = [...document.querySelectorAll('.column__screen button:not(:disabled), .column__layers button:not(:disabled)')]
        .filter((x) => { const r = x.getBoundingClientRect(); return x.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }) // not hidden behind a page
        .map((x) => x.getBoundingClientRect())
        .filter((r) => r.width && r.x >= hole.x - 2 && r.right <= hole.right + 2 && r.y >= hole.y - 2 && r.bottom <= hole.bottom + 2);
      const r = buttons[0]; return r ? [r.x + r.width / 2, r.y + r.height / 2] : null;
    });
    if (at) await p.mouse.click(...at); else problems.push(`NOTHING TO PRESS: ${s.text}`);
    await pause(260); continue;
  }
  if (s.seen.training && !s.training && /home/.test(s.screen) && !s.seen.homework && !s.layer) { await pause(500); if (!(await p.$('.guide'))) { await shot('end'); steps.push(`${((Date.now() - t0) / 1000).toFixed(0)}s done. coins ${s.coins}, upgrades ${JSON.stringify(s.up)}`); break; } }
  await p.evaluate((lazyMode) => {
    const { app } = window.__pp;
    if (app.battle) { const d = document.querySelector('.dead:not(:disabled)'); if (!lazyMode && d && app.battle.state.enemies.some((e) => e.alive && e.intent === 'heavy')) d.click(); return; }
    const top = app.layers.at(-1)?.box ?? document.querySelector('.column__screen > :last-child');
    const pick = top.querySelector('.offer') ? (top.querySelector('.offer--up') ? top.querySelector('.draft__pick:not(:disabled)') : top.querySelectorAll('.offer')[1])
      : top.querySelector('.desk--busy .slip--main, .desk--busy .tag') ?? top.querySelector('.rubber:not(:disabled)');
    if (pick && !pick.closest('[inert]')) pick.click();
  }, Boolean(lazy));
  await pause(250);
}
console.log(steps.join('\n')); console.log(`${size} speed ${speed}: ${problems.length ? `PROBLEMS\n${[...new Set(problems)].join('\n')}` : 'no problems'}`);
await Promise.race([b.close(), pause(2000)]); process.exit(0);
