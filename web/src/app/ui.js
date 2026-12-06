/* Builds the mode filter, scene cards, parameter controls and handles scene selection. */
import { CARDS, CY, ENG, advance, cardById, makeSim, mulberry, rr } from '../core/index.js';
import { t as T, applyStatic, getLang } from '../i18n/i18n.js';
import { ensureAudio } from './audio.js';
import { $, esc } from './dom.js';
import { buildMedia } from './media-ui.js';
import { player, randomSeed, restart } from './player.js';
import { GPARAMS, MODE_NAMES, params, save, state } from './state.js';
import { track } from './telemetry.js';

const THUMB = 200; // px, card preview size
const THUMB_SEED = 12345;
const DEFAULT_THUMB_T = 1.5; // s of simulation before the preview is drawn
const RESTART_DEBOUNCE = 60; // ms after a slider moves

let modeFilter = '';
let restartTimer = 0;

const fmt = (v, s) => (s < 1 ? (+v).toFixed(s < 0.1 ? 2 : 1) : String(Math.round(v)));
const readInput = (el, d) => (d.t === 'r' ? +el.value : d.t === 'c' ? el.checked : el.value);

function thumb(el) {
  try {
    const card = cardById(el.dataset.id);
    const sim = makeSim(card.id, { ...card.def }, THUMB_SEED, true);
    const frames = (card.thumb || DEFAULT_THUMB_T) * 60;
    for (let i = 0; i < frames; i++) advance(sim, 1 / 60);
    const tc = el.querySelector('canvas').getContext('2d');
    const k = THUMB / 1080;
    tc.fillStyle = '#0e0c12';
    tc.fillRect(0, 0, THUMB, THUMB);
    tc.setTransform(k, 0, 0, k, 0, -(CY - 540) * k);
    sim.eng.draw(tc, sim, sim.p);
    tc.setTransform(1, 0, 0, 1, 0, 0);
  } catch (e) {
    console.warn('thumbnail', el.dataset.id, e);
  }
}

function applyFilter(button) {
  modeFilter = button.dataset.e;
  for (const x of $('modes').querySelectorAll('.mode')) x.setAttribute('aria-selected', x === button);
  for (const el of $('cards').querySelectorAll('.card'))
    el.hidden = !!modeFilter && cardById(el.dataset.id).eng !== modeFilter;
  $('cards').scrollTo({ left: 0 });
  // keep the open scene in sync with the filter: switch to the mode's first scene if the current one is hidden
  if (modeFilter && cardById(state.cur).eng !== modeFilter) select(CARDS.find((c) => c.eng === modeFilter).id);
}

export function buildModes() {
  const engs = [...new Set(CARDS.map((c) => c.eng))];
  const items = [['', T('All')], ...engs.map((e) => [e, T(MODE_NAMES[e] || e)])];
  $('modes').innerHTML = items
    .map(
      ([e, l]) =>
        `<button class="mode" role="tab" data-e="${esc(e)}" aria-selected="${e === modeFilter}">${esc(l)}</button>`,
    )
    .join('');
  for (const b of $('modes').querySelectorAll('.mode')) b.onclick = () => applyFilter(b);
}

export function buildCards() {
  $('cards').innerHTML = CARDS.map(
    (c) =>
      `<button class="card" data-id="${esc(c.id)}" aria-pressed="false" title="${esc(T(c.desc))}">` +
      `<canvas width="${THUMB}" height="${THUMB}"></canvas><b>${esc(T(c.name))}</b><span>${esc(T(c.desc))}</span></button>`,
  ).join('');
  const els = [...$('cards').querySelectorAll('.card')];
  for (const el of els) el.onclick = () => select(el.dataset.id);
  // Render thumbnails one at a time after first paint so the page opens instantly.
  let i = 0;
  const next = () => {
    if (i >= els.length) return;
    thumb(els[i++]);
    setTimeout(next, 0);
  };
  setTimeout(next, 50);
}

function ctlHtml(d, v, pre) {
  const id = pre + d.k;
  const label = esc(T(d.l));
  if (d.t === 'r') {
    return (
      `<label class="ctl"><span class="lab">${label}<output id="o-${id}">${fmt(v, d.s)}</output></span>` +
      `<input type="range" id="${id}" data-k="${d.k}" min="${d.min}" max="${d.max}" step="${d.s}" value="${v}"></label>`
    );
  }
  if (d.t === 's') {
    const opts = d.o
      .map(([k, l]) => `<option value="${esc(k)}"${String(k) === String(v) ? ' selected' : ''}>${esc(T(l))}</option>`)
      .join('');
    return `<label class="ctl"><span class="lab">${label}</span><select id="${id}" data-k="${d.k}">${opts}</select></label>`;
  }
  if (d.t === 'c')
    return `<label class="ctl chk"><input type="checkbox" id="${id}" data-k="${d.k}"${v ? ' checked' : ''}>${label}</label>`;
  return `<label class="ctl"><span class="lab">${label}</span><input type="text" id="${id}" data-k="${d.k}" value="${esc(v)}" maxlength="80"></label>`;
}

/** Renders the open scene's parameter controls. */
export function buildControls() {
  const card = cardById(state.cur);
  const p = params(state.cur);
  const defs = ENG[card.eng].params;
  $('ptitle').textContent = T(card.name);
  $('pdesc').textContent = T(card.desc);
  $('ctls').innerHTML = defs.map((d) => ctlHtml(d, p[d.k], 'p-')).join('');
  for (const d of defs) {
    const el = $(`p-${d.k}`);
    el.oninput = () => {
      if (!state.P.has(state.cur)) state.P.set(state.cur, {});
      state.P.get(state.cur)[d.k] = readInput(el, d);
      if (d.t === 'r') $(`o-p-${d.k}`).textContent = fmt(el.value, d.s);
      if (d.k === 'n') buildMedia();
      save();
      clearTimeout(restartTimer);
      restartTimer = setTimeout(restart, RESTART_DEBOUNCE);
    };
  }
  for (const el of document.querySelectorAll('.card')) el.setAttribute('aria-pressed', el.dataset.id === state.cur);
  buildMedia();
}

/** Scrolls the card strip (not the page) so the open scene's card is visible. */
export function revealCard() {
  const box = $('cards');
  const el = box.querySelector(`.card[data-id="${state.cur}"]`);
  if (el && !el.hidden) box.scrollTo({ left: Math.max(0, el.offsetLeft - box.offsetLeft - 16) });
}

/** Renders the general settings. */
export function buildGlobals() {
  $('gctls').innerHTML = GPARAMS.map((d) => ctlHtml(d, state.G[d.k], 'g-')).join('');
  for (const d of GPARAMS) {
    const el = $(`g-${d.k}`);
    el.oninput = () => {
      state.G[d.k] = readInput(el, d);
      if (d.t === 'r') $(`o-g-${d.k}`).textContent = fmt(el.value, d.s);
      if (d.k === 'sound' && el.checked) ensureAudio();
      save();
    };
  }
}

/** Opens scene id. */
export function select(id) {
  state.cur = cardById(id).id;
  track('scene_open', { scene: state.cur });
  save();
  buildControls();
  restart();
  if (location.hash.slice(1) !== state.cur) history.replaceState(null, '', `#${state.cur}`);
  document
    .querySelector(`.card[data-id="${state.cur}"]`)
    ?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
}

/** Generic randomizer for engines without their own randomize(). */
function genericRandom(card) {
  const out = {};
  for (const d of ENG[card.eng].params) {
    if (d.t === 'r') out[d.k] = +(Math.round((d.min + Math.random() * (d.max - d.min)) / d.s) * d.s).toFixed(4);
    else if (d.t === 's') out[d.k] = d.o[(Math.random() * d.o.length) | 0][0];
    else if (d.t === 'c') out[d.k] = Math.random() < 0.5;
  }
  for (const k of ['maxBalls', 'maxObj', 'action']) if (card.def[k] !== undefined) out[k] = card.def[k];
  if (out.grav !== undefined && card.eng !== 'shaft') out.grav = Math.round(rr(300, 1500) / 10) * 10;
  return out;
}

/** New seed and new parameters for the open scene. */
export function randomize() {
  const card = cardById(state.cur);
  track('randomize', { scene: card.id });
  const eng = ENG[card.eng];
  player.seed = randomSeed();
  state.P.set(
    state.cur,
    eng.randomize ? eng.randomize(card, mulberry(player.seed ^ 0x5bd1e995), params(state.cur)) : genericRandom(card),
  );
  save();
  buildControls();
  restart();
}

/** Re-renders everything after a language switch. */
export function applyLang() {
  applyStatic();
  for (const b of document.querySelectorAll('.lang .mode'))
    b.setAttribute('aria-pressed', b.dataset.lang === getLang());
  $('bPause').textContent = T(player.paused ? 'Resume' : 'Pause');
  $('bRec').textContent = T(player.recording ? '■ Stop' : '● Record');
  if (player.S) $('seed').textContent = T('seed {seed}', { seed: player.seed });
  const f = modeFilter;
  buildModes();
  buildCards();
  buildGlobals();
  buildControls();
  if (f) document.querySelector(`.mode[data-e="${f}"]`)?.click();
  revealCard();
}
