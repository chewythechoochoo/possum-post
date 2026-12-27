// Headless screenshots with the installed Chrome.
// node tools/shot.mjs <url> <out.png> [width] [height] [jsToRunBeforeShot]
import puppeteer from 'puppeteer-core';
const [url, out, w = 390, h = 780, js] = process.argv.slice(2);
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new' });
try {
  const p = await b.newPage();
  await p.setViewport({ width: +w, height: +h, deviceScaleFactor: 2 });
  p.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  p.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log('CONSOLE', m.text()));
  await p.goto(url, { waitUntil: 'load', timeout: 15000 });
  if (js) console.log('RESULT', JSON.stringify(await p.evaluate(`(async()=>{${js}})()`)));
  await new Promise((r) => setTimeout(r, 400));
  await p.screenshot({ path: out });
} finally { await b.close(); }
