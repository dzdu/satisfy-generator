/* Preset links: ?p=<id> (stored by the server) or ?s=<base64url JSON> (static hosting). */
import { ENG, cardById } from '../core/index.js';
import { t as T } from '../i18n/i18n.js';
import { api, fetchPreset, savePreset } from './api.js';
import { status } from './dom.js';
import { player } from './player.js';
import { GPARAMS, cleanValues, params, save, state } from './state.js';
import { buildGlobals, select } from './ui.js';
import { track } from './telemetry.js';

const INLINE_MAX = 8000;
const ID_RE = /^[a-z0-9]{6,16}$/;

const b64e = (s) =>
  btoa(String.fromCharCode(...new TextEncoder().encode(s)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const b64d = (s) =>
  new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));

export async function share() {
  track('share', { scene: state.cur });
  const body = { scene: state.cur, params: params(state.cur), global: state.G, seed: player.seed };
  const base = `${location.origin}${location.pathname}`;
  let url;
  try {
    url = api.ok
      ? `${base}?p=${await savePreset(body)}#${state.cur}`
      : `${base}?s=${b64e(JSON.stringify(body))}#${state.cur}`;
  } catch (e) {
    status(T('Could not save the preset: {msg}', { msg: e.message }));
    return;
  }
  try {
    await navigator.clipboard.writeText(url);
    status(T('Link copied: {url}', { url }));
  } catch {
    status(T('Link: {url}', { url }));
  }
}

async function readPreset() {
  const q = new URLSearchParams(location.search);
  const inline = q.get('s');
  const id = q.get('p');
  if (inline && inline.length < INLINE_MAX) return JSON.parse(b64d(inline));
  if (id && ID_RE.test(id)) return fetchPreset(id);
  return null;
}

/** Applies a preset from the page URL, if there is one. */
export async function loadPreset() {
  let j;
  try {
    j = await readPreset();
  } catch {
    status(T('Preset not found.'));
    return;
  } finally {
    // the preset is applied once: a reload must not overwrite later changes, and the address bar should not lie
    if (location.search) history.replaceState(null, '', location.pathname + location.hash);
  }
  if (!j) return;
  const card = cardById(j.scene);
  if (!card || card.id !== j.scene) {
    status(T('Preset not found.'));
    return;
  }
  state.P.set(card.id, cleanValues(ENG[card.eng].params, j.params));
  cleanValues(GPARAMS, j.global, state.G);
  if (Number.isSafeInteger(j.seed) && j.seed >= 0 && j.seed < 2 ** 32) player.seed = j.seed;
  save();
  buildGlobals();
  select(card.id);
  status(T('Preset loaded.'));
}
