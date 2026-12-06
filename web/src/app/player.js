/* The running simulation: seed, pause, the frame loop and auto-restart. */
import { ENG, advance, cardById, makeSim, media, render } from '../core/index.js';
import { t as T } from '../i18n/i18n.js';
import { follow, resetMusic } from './audio.js';
import { $, status } from './dom.js';
import { params, state } from './state.js';
import { reportError } from './telemetry.js';

const MAX_DT = 0.05; // s: a long frame (tab in background) must not explode the physics
const RESTART_AFTER = 2.5; // s after the scene is done

export const player = { S: null, seed: randomSeed(), paused: false, recording: false };

export function randomSeed() {
  return (Math.random() * 1e9) | 0;
}

export function setPaused(p) {
  player.paused = p;
  $('bPause').textContent = T(p ? 'Resume' : 'Pause');
}

/** Starts the open scene again with the current seed. */
export function restart() {
  try {
    const p = params(state.cur);
    // scenes that size themselves to the recording (the marble race track) get the clip length; 0 = until the end
    if (ENG[cardById(state.cur).eng].clip) p.clip = +$('recLen').value;
    resetMusic();
    player.S = makeSim(state.cur, p, player.seed);
    setPaused(false);
  } catch (e) {
    console.error(e);
    status(T('Scene error: {msg}', { msg: e.message }));
  }
  $('seed').textContent = T('seed {seed}', { seed: player.seed });
}

/** True once the scene has finished and lingered for a moment. */
export const finished = () => !!player.S && player.S.doneT > RESTART_AFTER;

function tick(ctx, dt) {
  const { S } = player;
  if (!S) return;
  if (!player.paused) {
    advance(S, dt * state.G.speed);
    if (finished() && state.G.auto && !player.recording) {
      player.seed = randomSeed();
      restart();
    }
  }
  render(ctx, player.S, state.G, true);
  follow(player.S.leader, player.S.leader === undefined ? null : media.snd[player.S.leader]);
}

/** Runs the animation loop on canvas cv. */
export function startLoop(cv) {
  const ctx = cv.getContext('2d');
  let last = performance.now();
  const frame = (now) => {
    const dt = Math.min(MAX_DT, (now - last) / 1000);
    last = now;
    requestAnimationFrame(frame);
    try {
      tick(ctx, dt);
    } catch (e) {
      console.error(e);
      reportError(e, { scene: state.cur });
      status(T('Scene error: {msg}. Press “New run”.', { msg: e.message }));
      setPaused(true);
    }
  };
  requestAnimationFrame(frame);
}
