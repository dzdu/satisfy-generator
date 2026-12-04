/* Tiny i18n: English is the source language, Russian is a translation (web/i18n-ru.js).
   Z.t('Done: {mb} MB.', { mb: 3 }) fills placeholders. A key may end in a context suffix ("White|2", "red|pl")
   when one English word needs several Russian forms; English output drops the suffix.
   A Russian value may be a function of the placeholder values (plural forms). Missing translations fall back to English. */
(function (Z) {
'use strict';
let lang = 'en';
try { const v = localStorage.getItem('zlp-lang'); if (v === 'ru' || v === 'en') lang = v; } catch (e) { }
Z.I18N_RU = Z.I18N_RU || {};
const fill = (s, v) => v ? s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m)) : s;
const bare = s => s.replace(/\|[\w-]+$/, '');
Z.t = (s, v) => {
  let r = lang === 'ru' ? Z.I18N_RU[s] : undefined;
  if (typeof r === 'function') r = r(v || {});
  return fill(r ?? bare(s), v);
};
Z.getLang = () => lang;
Z.setLang = l => { lang = l === 'ru' ? 'ru' : 'en'; try { localStorage.setItem('zlp-lang', lang); } catch (e) { } };
// Static page text: elements with data-i18n (text) / data-i18n-title / data-i18n-aria / data-i18n-content.
// The English text written in index.html is the key.
Z.applyStatic = (root = document) => {
  document.documentElement.lang = lang;
  for (const el of root.querySelectorAll('[data-i18n]')) { if (!el.dataset.src) el.dataset.src = el.textContent.trim(); el.textContent = Z.t(el.dataset.src); }
  for (const [attr, key] of [['title', 'i18nTitle'], ['aria-label', 'i18nAria'], ['content', 'i18nContent']])
    for (const el of root.querySelectorAll(`[data-${key.replace(/[A-Z]/g, c => '-' + c.toLowerCase())}]`)) el.setAttribute(attr, Z.t(el.dataset[key]));
  document.title = Z.t('Satisfying Animation Generator');
};
})(globalThis.Z = globalThis.Z || {});
