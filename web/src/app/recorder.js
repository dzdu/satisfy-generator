/* Records the canvas (+ sound) with MediaRecorder; optional server-side MP4 conversion. */
import { t as T } from '../i18n/i18n.js';
import { api, convertToMp4 } from './api.js';
import { audioTracks, ensureAudio } from './audio.js';
import { $, status } from './dom.js';
import { finished, player, restart, setPaused } from './player.js';
import { state } from './state.js';
import { track } from './telemetry.js';

const FPS = 60;
const BITRATE = 12e6;
const TYPES = [
  // H.264 first: it opens everywhere (QuickTime, iOS Photos, editors). A bare 'video/mp4' may hold VP9, so it goes last.
  'video/mp4;codecs=avc1,mp4a.40.2',
  'video/mp4;codecs=avc1,opus',
  'video/mp4;codecs=avc1',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
  'video/mp4',
];
const MB = 1048576;

let rec = null;
let timer = 0;
let blob = null;
let url = '';

// scene + seed in base36, e.g. glass-dqbn8l.mp4: short, unique per run, and the seed can be read back
const fileName = (ext) => `${state.cur}-${(player.seed >>> 0).toString(36)}.${ext}`;

function showResult(chunks, mime) {
  blob = new Blob(chunks, { type: mime || 'video/webm' });
  if (url) URL.revokeObjectURL(url);
  url = URL.createObjectURL(blob);
  const ext = blob.type.includes('mp4') ? 'mp4' : 'webm';
  const a = $('dlWebm');
  $('vid').src = url;
  a.href = url;
  a.download = fileName(ext);
  a.textContent = T('Download .{ext}', { ext });
  $('bMp4').hidden = !api.ffmpeg || ext === 'mp4';
  $('out').hidden = false;
  track('record_saved', { scene: state.cur, format: ext, mb: (blob.size / MB).toFixed(1) });
  status(T('Done: {mb} MB.', { mb: (blob.size / MB).toFixed(1) }));
}

function setRecording(on) {
  player.recording = on;
  $('recLen').disabled = on; // the race track's length follows it: no restarts mid-recording
  $('bRec').textContent = T(on ? '■ Stop' : '● Record');
  $('bRec').classList.toggle('on', on);
}

function watch(len) {
  const t0 = performance.now();
  clearInterval(timer);
  timer = setInterval(() => {
    if (!rec) return clearInterval(timer);
    const s = (performance.now() - t0) / 1000;
    status(T('Recording… {s} s', { s: s.toFixed(0) }) + (len ? T(' of {len} s', { len }) : ''));
    if ((len && s >= len) || (!len && finished())) stop();
  }, 250);
}

export function start() {
  const cv = $('cv');
  if (!window.MediaRecorder || !cv.captureStream) {
    status(T('This browser cannot record canvas video. Try Chrome, Edge or Firefox.'));
    return;
  }
  ensureAudio();
  const tracks = [...cv.captureStream(FPS).getVideoTracks(), ...(state.G.sound ? audioTracks() : [])];
  const mimeType = TYPES.find((t) => MediaRecorder.isTypeSupported(t)) || '';
  const chunks = [];
  try {
    rec = new MediaRecorder(new MediaStream(tracks), { mimeType, videoBitsPerSecond: BITRATE });
  } catch (e) {
    status(T('Could not start recording: {msg}', { msg: e.message }));
    rec = null;
    return;
  }
  track('record_start', { scene: state.cur });
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  rec.onstop = () => {
    showResult(chunks, rec.mimeType || mimeType);
    rec = null;
    setRecording(false);
  };
  setPaused(false);
  restart();
  rec.start(500);
  setRecording(true);
  watch(+$('recLen').value);
}

export function stop() {
  clearInterval(timer);
  if (rec && rec.state !== 'inactive') rec.stop();
}

export const toggle = () => (rec ? stop() : start());

export async function toMp4() {
  if (!blob) return;
  $('bMp4').disabled = true;
  status(T('Converting to MP4…'));
  try {
    const mp4 = await convertToMp4(blob);
    const a = $('dlWebm');
    a.href = URL.createObjectURL(mp4);
    a.download = fileName('mp4');
    a.textContent = T('Download .{ext}', { ext: 'mp4' });
    $('bMp4').hidden = true;
    status(T('MP4 ready: {mb} MB.', { mb: (mp4.size / MB).toFixed(1) }));
  } catch (e) {
    status(T('Conversion failed: {msg}', { msg: e.message }));
  }
  $('bMp4').disabled = false;
}
