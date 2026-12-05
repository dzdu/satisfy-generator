// English is the source language. Every UI string (cards, params, options, literal T()/Z.t() calls, index.html)
// must be free of Cyrillic and have a Russian translation in web/src/i18n/ru/.
// Run: node tests/i18n.test.js        (lists problems, exits 1 if any)
import fs from 'node:fs';
import path from 'node:path';
import Z from './harness.js';

const web = path.join(import.meta.dirname, '..', 'web');
const walk = (d) =>
  fs
    .readdirSync(d, { withFileTypes: true })
    .flatMap((e) =>
      e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.js') ? [path.join(d, e.name)] : [],
    );
const need = new Set();
for (const c of Z.CARDS) for (const k of ['name', 'desc', 'title']) if (c[k]) need.add(c[k]);
for (const e of Object.values(Z.ENG))
  for (const d of e.params) {
    need.add(d.l);
    if (d.o) for (const o of d.o) need.add(String(o[1]));
  }
const unq = (s) => s.replace(/\\(.)/g, '$1');
const js = walk(path.join(web, 'src'))
  .filter((f) => !f.includes(`${path.sep}ru${path.sep}`))
  .map((f) => path.relative(web, f));
for (const f of js)
  for (const m of fs
    .readFileSync(path.join(web, f), 'utf8')
    .matchAll(/\b(?:T|tr|t)\(\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")/g))
    need.add(unq(m[1] ?? m[2]));
// ternaries like T(paused ? 'Resume' : 'Pause')
for (const f of js)
  for (const m of fs
    .readFileSync(path.join(web, f), 'utf8')
    .matchAll(/\b(?:T|tr|t)\([^()]*?\?\s*'([^']*)'\s*:\s*'([^']*)'/g)) {
    need.add(m[1]);
    need.add(m[2]);
  }
const html = fs.readFileSync(path.join(web, 'index.html'), 'utf8');
for (const m of html.matchAll(/data-i18n(?:-title|-aria|-content)="([^"]*)"/g))
  need.add(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
for (const m of html.matchAll(/data-i18n[^>]*>([^<]*)</g)) need.add(m[1].trim());
need.add('Satisfying Animation Generator');
const cyr = /[А-Яа-яЁё]/,
  probs = [];
for (const s of need) {
  if (!s || /^[\d\s×x.,:%…+–-]*$/.test(s)) continue;
  if (cyr.test(s)) probs.push('Cyrillic in source: ' + JSON.stringify(s));
  else if (!(s in Z.I18N_RU)) probs.push('no Russian: ' + JSON.stringify(s));
}
for (const k of Object.keys(Z.I18N_RU)) if (cyr.test(k)) probs.push('Cyrillic key: ' + JSON.stringify(k));
for (const f of js)
  fs.readFileSync(path.join(web, f), 'utf8')
    .split('\n')
    .forEach((l, i) => {
      if (cyr.test(l)) probs.push(`Cyrillic in ${f}:${i + 1}`);
    });
// placeholders must match between English and Russian
for (const [k, v] of Object.entries(Z.I18N_RU))
  if (typeof v === 'string') {
    const ph = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
    if (ph(k.replace(/\{C\}/g, '')) !== ph(v.replace(/\{[cC]\}/g, '')))
      probs.push('placeholders differ: ' + JSON.stringify(k));
  }
for (const p of probs) console.log(p);
console.log(probs.length ? `${probs.length} problems of ${need.size}` : `i18n OK (${need.size} strings)`);
process.exit(probs.length ? 1 : 0);
