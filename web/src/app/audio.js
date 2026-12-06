/* WebAudio blips: a triangle-wave note per event, on a pentatonic scale. Also feeds the recorder. */
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28, 31, 33, 36];
const MIN_GAP = 1 / 45; // s between notes, so dense events do not turn into noise
const BASE_HZ = 220;

let ac = null;
let master = null;
let dest = null;
let lastT = 0;
let gate = () => true;

/** Sets the predicate that decides whether sound may play right now. */
export function setGate(fn) {
  gate = fn;
}

/** Creates or resumes the audio context (must run in a user gesture). */
export function ensureAudio() {
  if (ac) {
    if (ac.state === 'suspended') ac.resume();
    return;
  }
  try {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    master = ac.createGain();
    master.gain.value = 0.8;
    master.connect(ac.destination);
    if (ac.createMediaStreamDestination) {
      dest = ac.createMediaStreamDestination();
      master.connect(dest);
    }
  } catch {
    ac = null; // no WebAudio: the app stays silent
  }
}

/** Plays note i of the scale (wraps around) at volume vol. */
export function blip(i, vol = 0.12) {
  if (!ac || !gate()) return;
  const now = ac.currentTime;
  if (now - lastT < MIN_GAP) return;
  lastT = now;
  const n = SCALE[(((i | 0) % SCALE.length) + SCALE.length) % SCALE.length];
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = 'triangle';
  o.frequency.value = BASE_HZ * 2 ** (n / 12);
  g.gain.setValueAtTime(0, now);
  g.gain.linearRampToValueAtTime(vol, now + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
  o.connect(g);
  g.connect(master);
  o.start(now);
  o.stop(now + 0.3);
}

/** Audio tracks for the recorder (empty when there is no audio). */
export const audioTracks = () => (dest ? dest.stream.getAudioTracks() : []);

/** Decodes an uploaded sound file (ArrayBuffer) into an AudioBuffer; needs the audio context (a user gesture). */
export function decodeAudio(data) {
  ensureAudio();
  if (!ac) return Promise.reject(new Error('no audio'));
  return ac.decodeAudioData(data);
}

const FADE = 0.25; // s crossfade when the lead changes
const MUSIC_VOL = 0.7;
let music = null; // { k, buf, s, g, t0, off }: the leader's sound, looping
const offsets = new Map(); // ball index → where its sound stopped, so it resumes there when the ball leads again

function stopMusic() {
  if (!music) return;
  const now = ac.currentTime;
  offsets.set(music.k, (music.off + now - music.t0) % music.buf.duration);
  music.g.gain.cancelScheduledValues(now);
  music.g.gain.setValueAtTime(music.g.gain.value, now);
  music.g.gain.linearRampToValueAtTime(0, now + FADE);
  music.s.stop(now + FADE + 0.02);
  music = null;
}

/** Keeps the leader's own sound playing: ball k with buffer buf (null: silence). Called every frame; a change of
    leader crossfades to the new one, which carries on where it stopped last time. */
export function follow(k, buf) {
  if (!ac) return;
  if (!buf || !gate()) {
    stopMusic();
    return;
  }
  if (music && music.k === k && music.buf === buf) return;
  stopMusic();
  const now = ac.currentTime;
  const s = ac.createBufferSource();
  const g = ac.createGain();
  s.buffer = buf;
  s.loop = true;
  const off = (offsets.get(k) || 0) % buf.duration;
  g.gain.setValueAtTime(0, now);
  g.gain.linearRampToValueAtTime(MUSIC_VOL, now + FADE);
  s.connect(g);
  g.connect(master);
  s.start(now, off);
  music = { k, buf, s, g, t0: now, off };
}

/** Forgets where each ball's sound stopped (a new race starts them from the beginning). */
export function resetMusic() {
  if (ac) stopMusic();
  offsets.clear();
}
