// Browser smoke test with screenshots.
// Serve web/ first:  python3 -m http.server PORT -d web
// Run: node tests/browser.js PORT OUTDIR card1,card2 [seconds-per-shot] [shots]
// Saves OUTDIR/<card>_<n>.png (canvas only, half size) and prints page errors.
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const [port = '8800', out = '.', ids = '', secs = '2', shots = '3'] = process.argv.slice(2);
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1300, height: 1000 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errs.push(m.text()));
  p.on('response', (r) => r.status() >= 400 && !r.url().includes('/api/') && errs.push(r.status() + ' ' + r.url()));
  for (const id of ids.split(',').filter(Boolean)) {
    await p.goto(`http://localhost:${port}/#${id}`);
    await p.waitForTimeout(300);
    await p.evaluate(() => {
      try {
        localStorage.clear();
      } catch {
        // storage may be unavailable
      }
    });
    await p.goto(`http://localhost:${port}/?r=${Date.now()}#${id}`);
    for (let i = 0; i < +shots; i++) {
      await p.waitForTimeout(+secs * 1000);
      await p.locator('#cv').screenshot({ path: `${out}/${id}_${i}.png`, scale: 'css' });
    }
  }
  console.log('page errors:', JSON.stringify(errs));
  await b.close();
})();
