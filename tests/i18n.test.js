// Every UI-facing engine string (card name/desc/title, param labels, option labels) must have an English translation.
// Run: node tests/i18n.test.js        (lists missing strings, exits 1 if any)
const Z = require('./harness');
const need = new Set();
for (const c of Z.CARDS) for (const k of ['name', 'desc', 'title']) if (c[k]) need.add(c[k]);
for (const e of Object.values(Z.ENG)) for (const d of e.params) { need.add(d.l); if (d.o) for (const o of d.o) need.add(String(o[1])); }
const missing = [...need].filter(s => /[А-Яа-яЁё]/.test(s) && !(s in Z.I18N_EN));
for (const s of missing) console.log(JSON.stringify(s));
console.log(missing.length ? `${missing.length} missing of ${need.size}` : `i18n OK (${need.size} strings)`);
process.exit(missing.length ? 1 : 0);
