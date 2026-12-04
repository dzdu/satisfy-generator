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
