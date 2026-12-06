/* Entry point: registers the engines and wires the page to the app modules. */
import '../engines/index.js';
import { CARDS, ENG, cardById, media, setSfx } from '../core/index.js';
import { setLang } from '../i18n/i18n.js';
import { detectApi } from './api.js';
import { blip, ensureAudio, setGate } from './audio.js';
import { $ } from './dom.js';
import { player, randomSeed, restart, setPaused, startLoop } from './player.js';
import * as recorder from './recorder.js';
import { loadPreset, share } from './share.js';
import { load, save, state } from './state.js';
import { initTelemetry } from './telemetry.js';
import { applyLang, buildControls, randomize, select } from './ui.js';

const isCard = (id) => CARDS.some((c) => c.id === id);
const withAudio = (fn) => () => {
  ensureAudio();
  fn();
};

function wireButtons() {
  $('bRand').onclick = withAudio(randomize);
  $('bDef').onclick = () => {
    state.P.delete(state.cur);
    save();
    buildControls();
    restart();
  };
  $('bReplay').onclick = withAudio(restart);
  $('bNew').onclick = withAudio(() => {
    player.seed = randomSeed();
    restart();
  });
  $('bPause').onclick = () => setPaused(!player.paused);
  $('bRec').onclick = recorder.toggle;
  $('bMp4').onclick = recorder.toMp4;
  $('bShare').onclick = share;
  // the race track's length follows the clip length, so a new length means a new race
  $('recLen').onchange = () => ENG[cardById(state.cur).eng].clip && restart();
  for (const b of document.querySelectorAll('.lang .mode')) {
    b.onclick = () => {
      setLang(b.dataset.lang);
      applyLang();
    };
  }
  document.addEventListener('pointerdown', ensureAudio, { once: true });
  window.addEventListener('hashchange', () => {
    const h = location.hash.slice(1);
    if (isCard(h) && h !== state.cur) select(h);
  });
}

function init() {
  initTelemetry();
  load();
  const h = location.hash.slice(1);
  if (isCard(h)) state.cur = h;
  if (!isCard(state.cur)) state.cur = CARDS[0].id;
  // a note for ball `who` is silent when that ball has the user's own sound: it plays as the leader's music instead
  setSfx((i, vol, who) => (who !== undefined && media.snd[who] ? undefined : blip(i, vol)));
  setGate(() => state.G.sound && !player.paused);
  wireButtons();
  applyLang();
  restart();
  startLoop($('cv'));
  detectApi().then(loadPreset);
}

init();
