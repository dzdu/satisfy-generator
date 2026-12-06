/* "Your balls" panel for the marble race: a name, an image and a sound per ball (ball 1 ↔ image 1 ↔ sound 1 …).
   Files never leave the browser: images become ImageBitmaps drawn inside the balls, sounds are decoded into
   AudioBuffers; only the leading ball's sound plays. They last until the page is closed. */
import { ENG, cardById, media, pal, setImage, setName, setSound } from '../core/index.js';
import { t as T } from '../i18n/i18n.js';
import { decodeAudio } from './audio.js';
import { $, esc, status } from './dom.js';
import { params, state } from './state.js';
import { track } from './telemetry.js';

const MAX_IMAGE = 10 * 1024 * 1024;
const MAX_SOUND = 15 * 1024 * 1024;
const names = { img: [], snd: [] }; // file names, for the labels

const supported = (card) => card.eng === 'race';

function row(k) {
  const img = names.img[k];
  const snd = names.snd[k];
  return (
    `<div class="mrow" data-k="${k}">` +
    `<span class="mball">${k + 1}</span>` +
    `<input class="mtext" type="text" maxlength="16" data-k="${k}" value="${esc(media.name[k] || '')}" ` +
    `placeholder="${esc(T('Name'))}" aria-label="${esc(T('Name'))}">` +
    `<label class="btn ghost mfile">${esc(img ? T('Image ✓') : T('Image'))}` +
    `<input type="file" accept="image/*" data-kind="img" data-k="${k}" hidden></label>` +
    `<label class="btn ghost mfile">${esc(snd ? T('Sound ✓') : T('Sound'))}` +
    `<input type="file" accept="audio/*" data-kind="snd" data-k="${k}" hidden></label>` +
    (img || snd || media.name[k]
      ? `<button class="btn ghost mclear" data-k="${k}" title="${esc(T('Clear'))}">✕</button>` +
        `<span class="mname">${esc([img, snd].filter(Boolean).join(' · '))}</span>`
      : '') +
    `</div>`
  );
}

async function load(input) {
  const k = +input.dataset.k;
  const kind = input.dataset.kind;
  const file = input.files?.[0];
  if (!file) return;
  if (file.size > (kind === 'img' ? MAX_IMAGE : MAX_SOUND)) {
    status(T('This file is too large.'));
    return;
  }
  try {
    if (kind === 'img') setImage(k, await createImageBitmap(file));
    else setSound(k, await decodeAudio(await file.arrayBuffer()));
    names[kind][k] = file.name.slice(0, 40);
    track('race_media', { kind });
  } catch {
    status(T('Could not read this file.'));
  }
  buildMedia();
}

function clear(k) {
  setImage(k, null);
  setSound(k, null);
  setName(k, null);
  names.img[k] = names.snd[k] = undefined;
  buildMedia();
}

/** Shows the per-ball uploads for scenes that support them, hides the panel otherwise. */
export function buildMedia() {
  const box = $('media');
  if (!box) return;
  const card = cardById(state.cur);
  box.hidden = !supported(card);
  if (box.hidden) return;
  const n = params(card.id).n ?? ENG[card.eng].params.find((d) => d.k === 'n')?.min ?? 0;
  box.innerHTML =
    `<h3>${esc(T('Your balls'))}</h3><p class="pdesc">${esc(T('A name, an image and a sound for each ball: only the leading ball’s sound plays. The track is as long as the clip length. Files stay in your browser.'))}</p>` +
    Array.from({ length: n }, (_, k) => row(k)).join('');
  // The colour is set through CSSOM: the page's CSP blocks inline style attributes.
  for (const el of box.querySelectorAll('.mball'))
    el.style.background = pal('rainbow', n > 1 ? (+el.textContent - 1) / n : 0);
  for (const el of box.querySelectorAll('input[type=file]')) el.onchange = () => load(el);
  for (const el of box.querySelectorAll('.mtext')) el.oninput = () => setName(+el.dataset.k, el.value);
  for (const el of box.querySelectorAll('.mclear')) el.onclick = () => clear(+el.dataset.k);
}
