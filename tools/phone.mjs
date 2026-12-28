// Things that only go wrong on a phone. node tools/phone.mjs <url> [only]    only: run just the cases whose name contains this
// Page reads go through CDP without a user gesture: p.evaluate() counts as a press and would hide sound problems.
import puppeteer from 'puppeteer-core';
const [url, only = ''] = process.argv.slice(2);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const UPRIGHT = { width: 393, height: 740, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const NEW_FIGHT = `(() => { const { app } = window.__pp; app.skipTraining(); Object.assign(app.meta.seenTutorial, SEEN); app.beginRoute(1); const r = app.run;
  r.day = 24; r.phase = 'travel'; r.event = r.fork = r.draft = r.encounter = null; r.mods.hpPct = 8; app.route.sync(); app.route.onward.disabled = false; app.setSpeed(1); return app.step?.name; })()`;

async function open() {
  const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new' });
  const p = await b.newPage(); await p.setViewport(UPRIGHT);
  const errors = []; p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await p.evaluateOnNewDocument(() => { const Real = window.AudioContext; window.__audio = []; window.AudioContext = class extends Real { constructor(...a) { super(...a); window.__audio.push(this); } }; });
  await p.goto(url, { waitUntil: 'load' }); await pause(500);
  const cdp = await p.createCDPSession();
  const read = async (expression) => { const r = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: false }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
  const until = async (expression, ms = 20000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await read(expression)) return true; await pause(60); } return false; };
  const tap = async (sel) => { const at = await read(`(() => { const r = document.querySelector(${JSON.stringify(sel)})?.getBoundingClientRect(); return r && [r.x + r.width / 2, r.y + r.height / 2]; })()`); if (!at) throw new Error(`nothing to tap: ${sel}`); await p.touchscreen.tap(...at); };
  const away = async (ms) => { const other = await b.newPage(); await other.bringToFront(); await pause(ms); const hidden = await read('document.hidden'); await p.bringToFront(); await other.close(); return hidden; };
  // Starts the boss fight of Sunny Lane, once the screen has finished sliding in. seen: false brings the first-time bubbles back.
  const boss = async (seen = true) => { await read(NEW_FIGHT.replace('SEEN', JSON.stringify(seen ? { road: true, heavy: true, boss: true, group: true, elite: true, taken: true, low: true, missed: true } : { road: true, low: true, boss: true }))); await pause(800); await tap('.route .rubber'); return until('Boolean(window.__pp.app.battle && document.querySelector(".dead"))'); };
  return { b, p, errors, read, until, tap, away, boss };
}
const ROUND = 'window.__pp.app.battle?.state.round ?? null', NOTICE = 'Boolean(document.querySelector(".notice--pause"))';
const RED = 'Boolean(window.__pp.app.battle?.state.enemies.some((e) => e.alive && e.intent === "heavy"))';
const carryOn = `[...document.querySelectorAll('.notice--pause button')].find((x) => /carry on/i.test(x.textContent))?.click()`;

const cases = {
  async 'sound starts with the first finger tap'({ read, tap }, ok) {
    await tap('.routecard .rubber'); await pause(700);
    const s = await read('window.__audio.map((c) => [c.state, c.currentTime])'); ok(s.length === 1 && s[0][0] === 'running' && s[0][1] > 0, s);
  },
  async 'a fight waits while the phone is put away'({ read, until, away, boss }, ok) {
    ok(await boss(), 'fight starts'); await until(`${ROUND} >= 1`); const before = await read(ROUND); ok(await away(7000), 'page was hidden');
    const after = await read(ROUND); ok(after !== null && after - before <= 1, `round ${before} -> ${after}`); ok(await read(NOTICE), 'pause notice is open');
    await read(carryOn); ok(await until(`${ROUND} > ${after}`, 9000), 'fight goes on afterwards');
  },
  async 'put away at the first red mark'({ read, until, away, boss, tap }, ok) {
    ok(await boss(false), 'fight starts'); ok(await until(RED), 'red mark'); ok(await away(2500), 'page was hidden'); await pause(300);
    ok(await read(NOTICE) && !await read('window.__pp.app.guide.active'), 'only the notice is open'); await read(carryOn);
    for (let i = 0; i < 2; i++) { ok(await until('window.__pp.app.guide.active', 6000), `bubble ${i + 1}`); await pause(500); await tap(i ? '.dead' : '.guide__next'); await pause(400); }
    ok(await until('!window.__pp.app.guide.active || /missed/.test(document.querySelector(".guide__text")?.textContent)', 6000), 'Play Dead was pressed');
  },
  async 'time to press after coming back at a red mark'({ read, until, away, boss, tap }, ok) {
    ok(await boss(), 'fight starts'); ok(await until(RED), 'red mark'); await away(1500); const hp = await read('window.__pp.app.battle?.state.hero.hp');
    await read(carryOn); await pause(800); ok(await read(RED), 'the heavy hit has not landed 0.8 s after Carry on');
    await tap('.dead'); await until(`!(${RED})`, 6000); const now = await read('window.__pp.app.battle?.state.hero.hp'); ok(now >= hp, `health ${hp} -> ${now}`);
  },
  async 'phone on its side'({ p, read, boss }, ok) {
    const cover = 'getComputedStyle(document.body, "::after").content'; ok(await read(cover) === 'none', 'no message upright');
    ok(await boss(), 'fight starts'); await p.setViewport({ ...UPRIGHT, width: 800, height: 340 }); await pause(700);
    ok(/upright/.test(await read(cover)), 'message on its side'); ok(await read(NOTICE), 'fight is paused');
    await p.setViewport(UPRIGHT); await pause(500); ok(await read(cover) === 'none' && await read(NOTICE), 'back upright, still paused');
  },
  async 'boss name is clear of the pause button'({ p, read, boss }, ok) {
    await p.setViewport({ ...UPRIGHT, width: 375, height: 553 }); ok(await boss(), 'fight starts'); await pause(800);
    const s = await read(`(() => { const a = document.querySelector('.st-boss .st-label').getBoundingClientRect(), b = document.querySelector('.bigstamp__pause').getBoundingClientRect(); return { over: a.width > 0 && a.right > b.left && a.bottom > b.top && a.top < b.bottom, strip: document.querySelector('.route__lower').textContent.includes('Binsworth') }; })()`);
    ok(!s.over && s.strip, s);
  },
};
let bad = 0;
const chosen = Object.entries(cases).filter(([name]) => name.includes(only));
for (let i = 0; i < chosen.length; i += 3) await Promise.all(chosen.slice(i, i + 3).map(async ([name, run]) => {
  const fails = []; const page = await open();
  try { await Promise.race([run(page, (pass, note) => { if (!pass) fails.push(typeof note === 'string' ? note : JSON.stringify(note)); }), pause(40000).then(() => { throw new Error('took over 40 s'); })]); } catch (e) { fails.push(e.message); }
  fails.push(...page.errors.map((e) => `ERROR ${e.slice(0, 200)}`)); await page.b.close();
  if (fails.length) bad++; console.log(`${fails.length ? 'FAIL' : 'ok  '} ${name}${fails.map((f) => `\n       ${f}`).join('')}`);
}));
console.log(bad ? `${bad} of ${chosen.length} failed` : `all ${chosen.length} fine`); process.exit(bad ? 1 : 0);
