/* Tiny i18n: English is the source language, Russian is a translation (./ru/).
   t('Done: {mb} MB.', { mb: 3 }) fills placeholders. A key may end in a context suffix ("White|2", "red|pl")
   when one English word needs several Russian forms; English output drops the suffix.
   A Russian value may be a function of the placeholder values (plural forms). Missing translations fall back to English. */
import RU from './ru/index.js';

export { RU };

const STORAGE_KEY = 'zlp-lang';
let lang = 'en';
try {
  const v = globalThis.localStorage?.getItem(STORAGE_KEY);
  if (v === 'ru' || v === 'en') lang = v;
} catch {
  // storage can be blocked (private mode, sandboxed iframe): stay in English
}

const fill = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m)) : s);
const bare = (s) => s.replace(/\|[\w-]+$/, '');

/** Translates the English source string s into the current language. */
export function t(s, v) {
  let r = lang === 'ru' ? RU[s] : undefined;
  if (typeof r === 'function') r = r(v || {});
  return fill(r ?? bare(s), v);
}

export const getLang = () => lang;

export function setLang(l) {
  lang = l === 'ru' ? 'ru' : 'en';
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, lang);
  } catch {
    // not persisted; the choice still applies to this page
  }
}

const ATTRS = [
  ['title', 'i18nTitle'],
  ['aria-label', 'i18nAria'],
  ['content', 'i18nContent'],
];

const sources = new WeakMap(); // element -> its original English text (the key)

/** Translates static page text: [data-i18n] (text), [data-i18n-title|-aria|-content] (attributes).
    The English text written in index.html is the key. */
export function applyStatic(root = document) {
  document.documentElement.lang = lang;
  for (const el of root.querySelectorAll('[data-i18n]')) {
    if (!sources.has(el)) sources.set(el, el.textContent.trim());
    el.textContent = t(sources.get(el));
  }
  for (const [attr, key] of ATTRS) {
    const sel = `[data-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}]`;
    for (const el of root.querySelectorAll(sel)) el.setAttribute(attr, t(el.dataset[key]));
  }
  document.title = t('Satisfying Animation Generator');
}
