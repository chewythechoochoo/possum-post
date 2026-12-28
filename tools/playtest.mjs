// Plays real routes by clicking real buttons. node tools/playtest.mjs [url] [seconds] [shotPrefix] [WxH] [win|lose] [carrier,friend,friend] [chapter]
import puppeteer from 'puppeteer-core';
const [url = 'http://localhost:5173/', secs = 45, shots = '', size = '390x780', jump = '', cast = '', chapter = '1'] = process.argv.slice(2); // jump: win | lose starts just before the boss
const [width, height] = size.split('x').map(Number);
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new' });
const p = await b.newPage(); await p.setViewport({ width, height, deviceScaleFactor: 1.5 });
const errors = new Set(), seen = {}, runs = []; let stuck = 0, last = '', lastT = Date.now(), maxDay = 0, clicks = 0;
p.on('pageerror', (e) => errors.add('PAGE ' + e.message.slice(0, 200)));
p.on('console', (m) => m.type() === 'error' && errors.add('CONSOLE ' + m.text().slice(0, 200)));
await p.goto(url, { waitUntil: 'load' }); await new Promise((r) => setTimeout(r, 500));
await p.evaluate((names, ch) => {
  const { app } = window.__pp, [carrier, ...friends] = names.split(','); app.setSpeed(4);
  for (let i = 1; i < ch; i++) app.meta.cleared[i] = true; app.lastChapter = ch;
  if (carrier) { app.meta.carrier = carrier; app.meta.party = [friends[0] ?? null, friends[1] ?? null]; Object.assign(app.meta.unlocked, { places: 2, carriers: ['possum', carrier], companions: ['snail', ...friends] }); }
  app.skipTraining();
}, cast, Number(chapter)); await new Promise((r) => setTimeout(r, 400)); const tips = new Set();
if (jump) await p.evaluate((how) => {
  const { app } = window.__pp; app.beginRoute(app.lastChapter); const r = app.run;
  r.day = 24; r.phase = 'travel'; r.event = r.fork = r.draft = r.encounter = null; r.mods.atkPct = how === 'win' ? 12 : -0.5; r.mods.hpPct = how === 'win' ? 8 : 0;
  r.hp = how === 'win' ? 900 : 20; app.step();
}, jump);
const end = Date.now() + secs * 1000;
while (Date.now() < end) {
  const s = await p.evaluate(() => {
    const { app } = window.__pp, r = app.run;
    const top = app.layers.at(-1)?.box;
    const root = top ?? document.querySelector('.column__screen > :last-child');
    const name = top ? 'layer:' + (root.querySelector('h2')?.textContent ?? root.className) : r && app.route ? r.phase : 'home';
    const vis = [...root.querySelectorAll('button:not([disabled])')].filter((x) => x.offsetParent && !x.closest('[inert]') && getComputedStyle(x).visibility !== 'hidden');
    const label = (x) => (x.getAttribute('aria-label') || x.textContent).trim().replace(/\s+/g, ' ').slice(0, 60);
    const overflow = document.documentElement.scrollHeight > innerHeight + 1 || document.documentElement.scrollWidth > innerWidth + 1;
    return { name, day: r?.day, ch: r?.chapterId, hp: r?.hp, stamps: r?.stamps.length, result: r?.result, buttons: vis.map(label), overflow, sig: JSON.stringify([name, r?.day, r?.hp, r?.level, r?.stamps, app.battle?.state.round, vis.map(label)]) };
  });
  if (s.day > maxDay) maxDay = s.day;
  if (!seen[s.name]) { seen[s.name] = s.buttons; if (s.overflow) errors.add('OVERFLOW ' + s.name); if (shots) { await new Promise((r) => setTimeout(r, 450)); await p.screenshot({ path: `${shots}-${Object.keys(seen).length}-${s.name.replace(/[^a-z0-9]+/gi, '_')}.png` }); } }
  if (s.sig !== last) { last = s.sig; lastT = Date.now(); } else if (Date.now() - lastT > 12000) { errors.add(`STUCK ${s.name} day ${s.day}: ${s.buttons.join(' | ')}`); stuck++; break; }
  if (s.result && jump && s.name === 'home') break;
  if (s.result && !runs.some((r) => r.key === `${s.ch}-${s.day}-${s.stamps}-${s.result}`)) runs.push({ key: `${s.ch}-${s.day}-${s.stamps}-${s.result}`, day: s.day, result: s.result, stamps: s.stamps });
  await p.evaluate(() => {
    const { app } = window.__pp, top = app.layers.at(-1)?.box, root = top ?? document.querySelector('.column__screen > :last-child');
    if (app.guide.active) return;
    const vis = [...root.querySelectorAll('button:not([disabled])')].filter((x) => x.offsetParent && !x.closest('[inert]'));
    const bad = /pause|menu|settings|back|1x|2x|4x|speed|stamps|abandon|sorting|locker|party|goals|album|route|boss|reroll|sound|companion|enemies|skip|leave|foe/i;
    const t = (x) => (x.getAttribute('aria-label') || '') + ' ' + x.textContent;
    if (app.battle && !top) { const heavy = app.battle.state.enemies.some((e) => e.alive && e.intent === 'heavy'); const d = vis.find((x) => x.matches('.dead')); if (heavy && d) d.click(); return; }
    const good = vis.filter((x) => !bad.test(t(x)));
    const main = root.querySelector('.rubber:not([disabled])');
    const pick = (top || app.run?.phase === 'travel' || !app.route) && main?.offsetParent ? main : good[Math.floor(Math.random() * good.length)] ?? main ?? vis.at(-1);
    pick?.click();
  });
  const tip = await p.evaluate(() => {
    const text = document.querySelector('.guide__text')?.textContent; if (!text) return null;
    const box = document.querySelector('.guide__bubble').getBoundingClientRect(), col = document.querySelector('.column').getBoundingClientRect();
    const next = document.querySelector('.guide__next'); if (next) next.click(); else window.__pp.app.guide.press();
    return { text, off: box.top < col.top - 1 || box.bottom > col.bottom + 1 };
  });
  if (tip) { tips.add(tip.text); if (tip.off) errors.add('TIP OFF SCREEN ' + tip.text); }
  clicks++; await new Promise((r) => setTimeout(r, 140));
}
console.log(JSON.stringify({ size, maxDay, runs, stuck, tips: [...tips], screens: Object.keys(seen), errors: [...errors] }, null, 1));
await Promise.race([b.close(), new Promise((r) => setTimeout(r, 2000))]); process.exit(0);
