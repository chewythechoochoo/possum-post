// Awkward ways through the practice walk, each in its own fresh save. node tools/tutorial-edges.mjs <url>
import puppeteer from 'puppeteer-core';
const [url, only = ''] = process.argv.slice(2); // only: run just the cases whose name contains this
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new' });
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const state = (p) => p.evaluate(() => { const { app } = window.__pp; return {
  screen: document.querySelector('.column__screen > :last-child').className, card: document.querySelector('.routecard h2')?.textContent, text: document.querySelector('.guide__text')?.textContent ?? null,
  training: Boolean(app.run?.training), day: app.run?.day ?? null, level: app.run?.level, battle: Boolean(app.battle), seen: app.meta.seenTutorial, coins: app.meta.coins, runs: app.meta.stats.runs, layers: app.layers.length }; });
const until = async (p, test, ms = 30000) => { const end = Date.now() + ms; while (Date.now() < end) { const s = await state(p); if (test(s)) return s; await pause(80); } return { ...(await state(p)), timedOut: true }; };
const press = (p, sel) => p.evaluate((s) => document.querySelector(s)?.click(), sel);
// Goes on until `test` holds, pressing whatever is asked for.
const follow = async (p, test, ms = 45000) => { const end = Date.now() + ms; while (Date.now() < end) { const s = await state(p); if (test(s)) return s;
  await p.evaluate((read) => { const { app } = window.__pp; if ((document.querySelector('.guide__text')?.textContent ?? null) !== read) return; if (app.guide.active) { app.guide.press(); return; } if (app.battle) return;
    const top = app.layers.at(-1)?.box ?? document.querySelector('.column__screen > :last-child');
    (top.querySelector('.offer') ? (top.querySelector('.offer--up') ? top.querySelector('.draft__pick:not(:disabled)') : top.querySelector('.offer')) : top.querySelector('.desk--busy .slip--main, .desk--busy .tag') ?? top.querySelector('.rubber:not(:disabled)'))?.click(); }, s.text);
  await pause(150); } return { ...(await state(p)), timedOut: true }; };
const start = async (p) => { await press(p, '.routecard .rubber'); await p.evaluate(() => window.__pp.app.setSpeed(4)); };

const cases = {
  async 'skip on the home card'(p, ok) {
    await press(p, '.routecard__skip'); const s = await until(p, (x) => x.card === 'Sunny Lane');
    ok(s.seen.training && !s.text && !s.coins, s); ok(await p.evaluate(() => !document.querySelector('.hole:disabled')), 'office is open');
  },
  async 'skip in the middle of a fight'(p, ok) {
    await start(p); const f = await follow(p, (x) => x.battle && /zip/.test(x.text ?? '')); ok(!f.timedOut, f);
    await press(p, '.guide__skip'); await pause(1500); const s = await state(p);
    ok(s.card === 'Sunny Lane' && !s.training && !s.battle && !s.text, s);
  },
  async 'skip at the red mark, and at Play Dead'(p, ok) {
    for (const words of [/red mark\? A heavy/, /You are a possum/]) {
      await p.evaluate(() => { window.__pp.app.beginTraining(); window.__pp.app.setSpeed(4); }); const f = await follow(p, (x) => x.battle && words.test(x.text ?? '')); ok(!f.timedOut, f);
      await press(p, '.guide__skip'); await pause(900); const s = await state(p); ok(s.card === 'Sunny Lane' && !s.battle && !s.text, s);
    }
  },
  async 'keyboard only'(p, ok) {
    await p.keyboard.press('Enter'); await until(p, (x) => x.text); await p.evaluate(() => window.__pp.app.setSpeed(4));
    for (let i = 0; i < 4; i++) { await pause(300); await p.keyboard.press(i % 2 ? 'Space' : 'Enter'); }
    const s = await until(p, (x) => x.day === 2 && x.battle); ok(!s.timedOut, s);
    await until(p, (x) => /sprinkler/.test(x.text ?? '')); await p.keyboard.press('Escape'); await pause(200); ok((await state(p)).layers === 0, 'Escape does not open the pause menu under a bubble');
    await p.keyboard.press('Enter'); const z = await until(p, (x) => /zip/.test(x.text ?? '')); ok(!z.timedOut, z);
  },
  async 'reload halfway'(p, ok) {
    await start(p); await follow(p, (x) => x.day === 2 && x.battle); await p.reload(); await pause(600); const s = await state(p); ok(s.card === 'Your first day' && !s.training, s);
  },
  async 'a real route waits while practising'(p, ok) {
    await p.evaluate(() => { const { app } = window.__pp; app.skipTraining(); app.beginRoute(1); app.run.day = 1; app.run.coins = 77; app.leaveRoute(); }); await pause(500);
    await p.evaluate(() => { window.__pp.app.openPage('howto'); }); await pause(400); await press(p, '.howto .slip--main'); await until(p, (x) => x.training); await p.evaluate(() => window.__pp.app.setSpeed(4));
    const done = await follow(p, (x) => !x.training && /home/.test(x.screen) && !x.text && x.seen.homework === false); ok(!done.timedOut, done);
    ok(done.card === 'Unfinished route' && await p.evaluate(() => window.__pp.app.run.coins === 77), done);
  },
  async 'practice from the pause menu of a real fight'(p, ok) {
    await p.evaluate(() => { const { app } = window.__pp; app.skipTraining(); app.setSpeed(4); app.beginRoute(1); }); await pause(400); await p.evaluate(() => { window.__pp.app.onward(); });
    const f = await until(p, (x) => x.battle); ok(!f.timedOut, f); await pause(1200);
    await p.evaluate(() => { const { app } = window.__pp; app.openPause(); app.openPage('howto'); }); await pause(400); await press(p, '.howto .slip--main');
    const t = await until(p, (x) => x.training && x.text); ok(t.day === 1 && !t.battle && t.layers === 0, t);
    ok(await p.evaluate(() => document.querySelectorAll('.st-stage').length <= 1), 'one stage');
    const done = await follow(p, (x) => !x.training && /home/.test(x.screen) && !x.text && x.seen.homework === false); ok(!done.timedOut && done.card === 'Unfinished route' && done.day === 2, done);
  },
  async 'not now, then come back later'(p, ok) {
    await start(p); const s = await follow(p, (x) => /Spend them/.test(x.text ?? '')); ok(!s.timedOut && s.coins === 60 && s.runs === 0, s);
    await press(p, '.guide__skip'); await pause(400); const after = await state(p); ok(!after.text && after.coins === 60 && after.card === 'Sunny Lane', after);
    await p.reload(); await pause(500); ok((await state(p)).text === null, 'does not nag');
  },
  async 'closing the page on the receipt keeps the upgrade lesson'(p, ok) {
    await start(p); const s = await follow(p, (x) => /results/.test(x.screen)); ok(!s.timedOut, s); await p.reload(); const n = await until(p, (x) => /Spend them/.test(x.text ?? ''), 3000); ok(!n.timedOut, n);
  },
  async 'a save from before the tutorial'(p, ok) {
    await p.evaluate(() => { const { app } = window.__pp; app.meta.stats.runs = 2; app.meta.coins = 200; app.meta.seenTutorial = { onward: true, draft: true, heavy: true }; app.saveMeta(); }); await p.reload(); await pause(900);
    const s = await state(p); ok(s.card === 'Your first day' && !s.text, s); await start(p); const h = await follow(p, (x) => /You are a possum/.test(x.text ?? '')); ok(!h.timedOut, h);
    const e = await follow(p, (x) => /Spend them/.test(x.text ?? '')); ok(!e.timedOut && e.coins === 260 && e.runs === 2, e);
  },
  async 'erase starts over'(p, ok) { await press(p, '.routecard__skip'); await pause(300); await p.evaluate(() => window.__pp.app.eraseAll()); await pause(500); ok((await state(p)).card === 'Your first day', 'first day again'); },
  async 'pause menu in practice'(p, ok) {
    await start(p); await follow(p, (x) => x.day === 2 && !x.battle && !x.text && x.layers === 0 && x.level === 2); await p.evaluate(() => { window.__pp.app.openPause(); }); await pause(400);
    const labels = await p.evaluate(() => [...document.querySelectorAll('.notice--pause button')].map((x) => x.textContent)); ok(labels.includes('Skip the practice walk') && !labels.includes('Give up this route'), labels);
    await p.evaluate(() => [...document.querySelectorAll('.notice--pause button')].find((x) => /Skip/.test(x.textContent)).click()); await pause(700); const s = await state(p); ok(s.card === 'Sunny Lane' && s.layers === 0, s);
  },
};
let bad = 0;
await Promise.all(Object.entries(cases).filter(([name]) => name.includes(only)).map(async ([name, run]) => {
  const c = await b.createBrowserContext(); const p = await c.newPage(); await p.setViewport({ width: 390, height: 780 }); const fails = [];
  p.on('pageerror', (e) => fails.push(`PAGE ${e.message}`)); await p.goto(url, { waitUntil: 'load' }); await pause(500);
  try { await Promise.race([pause(55000).then(() => { throw new Error('took longer than 55 s'); }), run(p, (good, info) => good || fails.push(JSON.stringify(info)))]); } catch (e) { fails.push(e.message); }
  if (fails.length) bad++; console.log(`${fails.length ? 'FAIL' : 'ok  '} ${name}${fails.length ? `\n     ${fails.join('\n     ')}` : ''}`);
}));
await Promise.race([b.close(), pause(2000)]); process.exit(bad ? 1 : 0);
