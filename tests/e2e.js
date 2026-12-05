// End-to-end check in a real browser: serves web/ on a free port, opens a few scenes, switches language,
// presses the main buttons and fails on any page error, failed request or blank canvas.
// Run: node tests/e2e.js   (needs Chromium: npx playwright install chromium)
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright';

const root = path.join(import.meta.dirname, '..', 'web');
const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};
const server = http.createServer((req, res) => {
  const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const file = path.join(root, rel === '/' ? 'index.html' : rel);
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${server.address().port}`;

const errors = [];
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1300, height: 1000 } });
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text()));
page.on('response', (r) => r.status() >= 400 && !r.url().includes('/api/') && errors.push(`${r.status()} ${r.url()}`));

const blank = () =>
  page.evaluate(() => {
    const c = document.getElementById('cv');
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    const seen = new Set();
    for (let i = 0; i < d.length; i += 4 * 997) seen.add(d[i] * 65536 + d[i + 1] * 256 + d[i + 2]);
    return seen.size < 3;
  });

let fail = 0;
const check = (ok, msg) => {
  if (!ok) {
    fail++;
    console.log('FAIL', msg);
  }
};
for (const id of ['escape', 'glass', 'smash', 'sandhour', 'maze']) {
  await page.goto(`${base}/#${id}`);
  await page.waitForTimeout(1500);
  check(!(await blank()), `${id}: canvas is blank`);
}
await page.click('#bRand');
await page.click('#bNew');
await page.click('#bPause');
await page.click('#bPause');
await page.click('.lang .mode[data-lang="ru"]');
check(/[А-Яа-я]/.test(await page.title()), 'title not translated to Russian');
await page.click('.lang .mode[data-lang="en"]');
check(!/[А-Яа-я]/.test(await page.locator('body').innerText()), 'Russian text left after switching back to English');
// settings survive a reload; hostile storage (prototype keys, unknown scene) is ignored
const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('zlp3')));
check(saved && typeof saved.P === 'object' && Object.keys(saved.P).length > 0, 'randomized params were not saved');
await page.evaluate(() =>
  localStorage.setItem('zlp3', '{"cur":"__proto__","P":{"__proto__":{"polluted":1},"constructor":{"x":1}},"G":{}}'),
);
await page.goto(`${base}/`);
await page.waitForTimeout(800);
check((await page.evaluate(() => ({}).polluted)) === undefined, 'Object.prototype polluted from localStorage');
check(!(await blank()), 'canvas blank after loading hostile storage');
// telemetry: no cookies, no storage, no user id, query strings stripped; the per-page session id lives in memory only
const sent = [];
const sessionIds = new Set();
await page.route('**/faro-collector-*/**', (route) => {
  sent.push(route.request().postData() || '');
  sessionIds.add(route.request().headers()['x-faro-session-id']);
  route.fulfill({ status: 202, body: '' });
});
await page.goto(`${base}/?s=PRIVATE#escape`);
await page.evaluate(() => sessionStorage.clear());
const storageBefore = await page.evaluate(() => Object.keys(localStorage).sort().join());
check(
  await page.evaluate(() => import('/src/app/telemetry.js').then((m) => m.initTelemetry('test'))),
  'telemetry init failed',
);
await page.click('#bRand');
await page.waitForTimeout(3000);
const payload = sent.join('\n');
check(sent.length > 0 && payload.includes('"randomize"'), 'telemetry events were not sent');
check(!payload.includes('PRIVATE'), 'query string leaked into telemetry');
check(!/"user"\s*:/.test(payload), 'telemetry carries a user id');
check(sessionIds.size === 1 && Boolean([...sessionIds][0]), 'collector needs exactly one x-faro-session-id per page');
const storage = await page.evaluate(() => ({
  cookie: document.cookie,
  session: sessionStorage.length,
  local: Object.keys(localStorage).sort().join(),
}));
check(
  storage.cookie === '' && storage.session === 0 && storage.local === storageBefore,
  `telemetry wrote storage: ${JSON.stringify(storage)}`,
);
await page.waitForTimeout(500);
check(errors.length === 0, `page errors: ${JSON.stringify(errors)}`);
await browser.close();
server.close();
console.log(fail ? `${fail} e2e failures` : 'e2e OK');
process.exit(fail ? 1 : 0);
