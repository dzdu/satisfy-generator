{
'use strict';
const T = Z.t;
const { W, H, CX, CY, clamp, rr, R_, S_, C_, ENG, CARDS, cardById, makeSim, advance, render } = Z;
const rnd = Math.random;
const GPARAMS = [
  R_('speed', 'Simulation speed', .25, 3, .05),
  { k: 'title', l: 'Custom title (no text by default)', t: 't' },
  C_('counter', 'Counter at the bottom'), C_('sound', 'Sound'), C_('auto', 'Auto-restart'),
  S_('bg', 'Background', [['dark', 'Dark'], ['black', 'Black'], ['violet', 'Violet haze'], ['teal', 'Sea haze']]),
];
const GDEF = { speed: 1, title: '', counter: false, sound: true, auto: true, bg: 'dark' };

/* ===== State ===== */
let st = { cur: 'escape', P: {}, G: { ...GDEF } };
try { const s = JSON.parse(localStorage.getItem('zlp3') || 'null'); if (s && s.P) st = { ...st, ...s, G: { ...GDEF, ...s.G } }; } catch (e) { }
const save = () => { try { localStorage.setItem('zlp3', JSON.stringify(st)); } catch (e) { } };
// Stored values are merged over the card defaults, keeping only keys/values the current schema accepts.
function params(id) {
  const card = cardById(id), out = { ...card.def }, saved = st.P[card.id] || {};
  for (const d of ENG[card.eng].params) {
    if (!(d.k in saved)) continue; const v = saved[d.k];
    if (d.t === 'r' && typeof v === 'number' && Number.isFinite(v)) out[d.k] = clamp(v, d.min, d.max);
    else if (d.t === 's' && d.o.some(o => String(o[0]) === String(v))) out[d.k] = v;
    else if (d.t === 'c') out[d.k] = !!v;
  }
  return out;
}

/* ===== Audio ===== */
let AC = null, master = null, dest = null, lastT = 0;
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28, 31, 33, 36];
function ensureAudio() {
  if (AC) { if (AC.state === 'suspended') AC.resume(); return; }
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)(); master = AC.createGain(); master.gain.value = .8; master.connect(AC.destination);
    if (AC.createMediaStreamDestination) { dest = AC.createMediaStreamDestination(); master.connect(dest); }
  } catch (e) { AC = null; }
}
function blip(i, vol = .12) {
  if (!AC || !st.G.sound || paused) return; const now = AC.currentTime; if (now - lastT < 1 / 45) return; lastT = now;
  const o = AC.createOscillator(), g = AC.createGain(), n = SCALE[((i | 0) % SCALE.length + SCALE.length) % SCALE.length];
  o.type = 'triangle'; o.frequency.value = 220 * 2 ** (n / 12);
  g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(vol, now + .004); g.gain.exponentialRampToValueAtTime(.0001, now + .28);
  o.connect(g); g.connect(master); o.start(now); o.stop(now + .3);
}

Z.sfx = blip;

/* ===== UI ===== */
const $ = id => document.getElementById(id);
const cv = $('cv'), ctx = cv.getContext('2d');
let S = null, seed = (Math.random() * 1e9) | 0, paused = false;
const esc = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

function thumb(el) {
  try {
    const card = cardById(el.dataset.id), sim = makeSim(card.id, { ...card.def }, 12345, true);
    for (let i = 0, n = (card.thumb || 1.5) * 60; i < n; i++) advance(sim, 1 / 60);
    const tc = el.querySelector('canvas').getContext('2d'), k = 200 / 1080;
    tc.fillStyle = '#0e0c12'; tc.fillRect(0, 0, 200, 200);
    tc.setTransform(k, 0, 0, k, 0, -(CY - 540) * k); sim.eng.draw(tc, sim, sim.p); tc.setTransform(1, 0, 0, 1, 0, 0);
  } catch (e) { console.warn('thumbnail', el.dataset.id, e); }
}
const MODE_NAMES = { escape: 'Rings', cascade: 'Cascade', traps: 'Traps', multipliers: 'Multipliers', glass: 'Glass', shaft: 'Shaft', smash: 'Smash', lasers: 'Lasers', grow: 'Grow',
  sand: 'Sand', domino: 'Dominoes', pendulum: 'Pendulums', maze: 'Maze', strings: 'String art' };
let modeFilter = '';
function buildModes() {
  const engs = [...new Set(CARDS.map(c => c.eng))];
  $('modes').innerHTML = [['', T('All')]].concat(engs.map(e => [e, T(MODE_NAMES[e] || e)]))
    .map(([e, l]) => `<button class="mode" role="tab" data-e="${esc(e)}" aria-selected="${e === modeFilter}">${esc(l)}</button>`).join('');
  $('modes').querySelectorAll('.mode').forEach(b => b.onclick = () => {
    modeFilter = b.dataset.e;
    $('modes').querySelectorAll('.mode').forEach(x => x.setAttribute('aria-selected', x === b));
    $('cards').querySelectorAll('.card').forEach(el => { el.hidden = !!modeFilter && cardById(el.dataset.id).eng !== modeFilter; });
    $('cards').scrollTo({ left: 0 });
    // keep the open scene in sync with the filter: switch to the mode's first scene if the current one is hidden
    if (modeFilter && cardById(st.cur).eng !== modeFilter) select(CARDS.find(c => c.eng === modeFilter).id);
  });
}
function buildCards() {
  $('cards').innerHTML = CARDS.map(c => `<button class="card" data-id="${esc(c.id)}" aria-pressed="false" title="${esc(T(c.desc))}"><canvas width="200" height="200"></canvas><b>${esc(T(c.name))}</b><span>${esc(T(c.desc))}</span></button>`).join('');
  const els = [...$('cards').querySelectorAll('.card')];
  els.forEach(el => { el.onclick = () => select(el.dataset.id); });
  // Render thumbnails one at a time after first paint so the page opens instantly.
  let i = 0; const next = () => { if (i < els.length) { thumb(els[i++]); setTimeout(next, 0); } };
  setTimeout(next, 50);
}
function ctlHtml(d, v, pre) {
  const id = pre + d.k;
  if (d.t === 'r') return `<label class="ctl"><span class="lab">${esc(T(d.l))}<output id="o-${id}">${fmt(v, d.s)}</output></span><input type="range" id="${id}" data-k="${d.k}" min="${d.min}" max="${d.max}" step="${d.s}" value="${v}"></label>`;
  if (d.t === 's') return `<label class="ctl"><span class="lab">${esc(T(d.l))}</span><select id="${id}" data-k="${d.k}">${d.o.map(([k, l]) => `<option value="${esc(k)}"${String(k) === String(v) ? ' selected' : ''}>${esc(T(l))}</option>`).join('')}</select></label>`;
  if (d.t === 'c') return `<label class="ctl chk"><input type="checkbox" id="${id}" data-k="${d.k}"${v ? ' checked' : ''}>${esc(T(d.l))}</label>`;
  return `<label class="ctl"><span class="lab">${esc(T(d.l))}</span><input type="text" id="${id}" data-k="${d.k}" value="${esc(v)}" maxlength="80"></label>`;
}
const fmt = (v, s) => s < 1 ? (+v).toFixed(s < .1 ? 2 : 1) : String(Math.round(v));
function readInput(el, d) { return d.t === 'r' ? +el.value : d.t === 'c' ? el.checked : el.value; }
let rt = 0;
function buildControls() {
  const card = cardById(st.cur), p = params(st.cur), defs = ENG[card.eng].params;
  $('ptitle').textContent = T(card.name); $('pdesc').textContent = T(card.desc);
  $('ctls').innerHTML = defs.map(d => ctlHtml(d, p[d.k], 'p-')).join('');
  defs.forEach(d => {
    const el = $('p-' + d.k);
    el.oninput = () => {
      (st.P[st.cur] = st.P[st.cur] || {})[d.k] = readInput(el, d);
      if (d.t === 'r') $('o-p-' + d.k).textContent = fmt(el.value, d.s);
      save(); clearTimeout(rt); rt = setTimeout(restart, 60);
    };
  });
  document.querySelectorAll('.card').forEach(el => el.setAttribute('aria-pressed', el.dataset.id === st.cur));
}
function buildGlobals() {
  $('gctls').innerHTML = GPARAMS.map(d => ctlHtml(d, st.G[d.k], 'g-')).join('');
  GPARAMS.forEach(d => {
    const el = $('g-' + d.k);
    el.oninput = () => { st.G[d.k] = readInput(el, d); if (d.t === 'r') $('o-g-' + d.k).textContent = fmt(el.value, d.s); if (d.k === 'sound' && el.checked) ensureAudio(); save(); };
  });
}
function restart() {
  try { S = makeSim(st.cur, params(st.cur), seed); paused = false; $('bPause').textContent = T('Pause'); }
  catch (e) { console.error(e); status(T('Scene error: {msg}', { msg: e.message })); }
  $('seed').textContent = T('seed {seed}', { seed });
}
function select(id) {
  st.cur = cardById(id).id; save(); buildControls(); restart();
  if (location.hash.slice(1) !== st.cur) history.replaceState(null, '', '#' + st.cur);
  document.querySelector(`.card[data-id="${st.cur}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
}
function randomize() {
  const card = cardById(st.cur), eng = ENG[card.eng];
  seed = (Math.random() * 1e9) | 0;
  if (eng.randomize) { st.P[st.cur] = eng.randomize(card, Z.mulberry(seed ^ 0x5bd1e995)); save(); buildControls(); restart(); return; }
  const out = {};
  for (const d of ENG[card.eng].params) {
    if (d.t === 'r') { const n = Math.round((d.min + rnd() * (d.max - d.min)) / d.s) * d.s; out[d.k] = +n.toFixed(4); }
    else if (d.t === 's') out[d.k] = d.o[(rnd() * d.o.length) | 0][0];
    else if (d.t === 'c') out[d.k] = rnd() < .5;
  }
  const keep = { maxBalls: card.def.maxBalls, maxObj: card.def.maxObj, action: card.def.action };
  for (const k in keep) if (keep[k] !== undefined) out[k] = keep[k];
  if (out.grav !== undefined && card.eng !== 'shaft') out.grav = Math.round(rr(300, 1500) / 10) * 10;
  st.P[st.cur] = out; save(); buildControls(); restart();
}

/* ===== Loop ===== */
let lastF = performance.now();
function frame(now) {
  const dt = Math.min(.05, (now - lastF) / 1000); lastF = now;
  requestAnimationFrame(frame);
  try {
    if (S && !paused) {
      advance(S, dt * st.G.speed);
      if (S.doneT > 2.5 && st.G.auto && !rec) { seed = (Math.random() * 1e9) | 0; restart(); }
    }
    if (S) render(ctx, S, st.G, true);
  } catch (e) { console.error(e); status(T('Scene error: {msg}. Press “New run”.', { msg: e.message })); paused = true; $('bPause').textContent = T('Resume'); }
}

/* ===== Recording ===== */
let rec = null, recTimer = 0, recBlob = null, recUrl = '';
function status(t) { $('status').textContent = t; }
function startRec() {
  if (!window.MediaRecorder || !cv.captureStream) { status(T('This browser cannot record canvas video. Try Chrome, Edge or Firefox.')); return; }
  ensureAudio();
  const tracks = [...cv.captureStream(60).getVideoTracks()];
  if (dest && st.G.sound) tracks.push(...dest.stream.getAudioTracks());
  const types = ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  const mt = types.find(t => MediaRecorder.isTypeSupported(t)) || '';
  const chunks = [];
  try { rec = new MediaRecorder(new MediaStream(tracks), { mimeType: mt, videoBitsPerSecond: 12e6 }); } catch (e) { status(T('Could not start recording: {msg}', { msg: e.message })); rec = null; return; }
  rec.ondataavailable = e => e.data.size && chunks.push(e.data);
  rec.onstop = () => {
    recBlob = new Blob(chunks, { type: rec.mimeType || mt || 'video/webm' }); rec = null;
    if (recUrl) URL.revokeObjectURL(recUrl); recUrl = URL.createObjectURL(recBlob);
    const ext = recBlob.type.includes('mp4') ? 'mp4' : 'webm';
    $('vid').src = recUrl; $('dlWebm').href = recUrl; $('dlWebm').download = `zalipalka-${st.cur}-${seed}.${ext}`;
    $('dlWebm').textContent = T('Download .{ext}', { ext }); $('bMp4').hidden = API !== true;
    $('out').hidden = false; $('bRec').textContent = T('● Record'); $('bRec').classList.remove('on');
    status(T('Done: {mb} MB.', { mb: (recBlob.size / 1048576).toFixed(1) }));
  };
  paused = false; $('bPause').textContent = T('Pause'); restart(); rec.start(500);
  $('bRec').textContent = T('■ Stop'); $('bRec').classList.add('on');
  const len = +$('recLen').value, t0 = performance.now();
  clearInterval(recTimer);
  recTimer = setInterval(() => {
    const s = (performance.now() - t0) / 1000;
    if (!rec) { clearInterval(recTimer); return; }
    status(T('Recording… {s} s', { s: s.toFixed(0) }) + (len ? T(' of {len}', { len }) : ''));
    if ((len && s >= len) || (!len && S.doneT > 2.5)) stopRec();
  }, 250);
}
function stopRec() { clearInterval(recTimer); if (rec && rec.state !== 'inactive') rec.stop(); }

/* ===== Backend (optional) ===== */
let API = false;
fetch('api/health').then(r => r.ok && r.headers.get('content-type')?.includes('json') && r.json()).then(j => { API = !!(j && j.ok); if (j && !j.ffmpeg) API = 'noff'; }).catch(() => {});
const b64e = s => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64d = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)));
async function share() {
  try {
    const body = { scene: st.cur, params: params(st.cur), global: st.G, seed };
    let url;
    if (API) {
      const r = await fetch('api/presets', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (!r.ok) throw new Error(await r.text());
      const { id } = await r.json(); url = `${location.origin}${location.pathname}?p=${id}#${st.cur}`;
    } else url = `${location.origin}${location.pathname}?s=${b64e(JSON.stringify(body))}#${st.cur}`;
    try { await navigator.clipboard.writeText(url); status(T('Link copied: {url}', { url })); } catch (e) { status(T('Link: {url}', { url })); }
  } catch (e) { status(T('Could not save the preset: {msg}', { msg: e.message })); }
}
async function toMp4() {
  if (!recBlob) return; $('bMp4').disabled = true; status(T('Converting to MP4…'));
  try {
    const r = await fetch('api/convert', { method: 'POST', headers: { 'Content-Type': recBlob.type || 'video/webm' }, body: recBlob });
    if (!r.ok) throw new Error((await r.text()) || r.status);
    const b = await r.blob(), u = URL.createObjectURL(b), a = $('dlWebm');
    a.href = u; a.download = `zalipalka-${st.cur}-${seed}.mp4`; a.textContent = T('Download .{ext}', { ext: 'mp4' }); $('bMp4').hidden = true;
    status(T('MP4 ready: {mb} MB.', { mb: (b.size / 1048576).toFixed(1) }));
  } catch (e) { status(T('Conversion failed: {msg}', { msg: e.message })); }
  $('bMp4').disabled = false;
}
async function loadPreset() {
  const q = new URLSearchParams(location.search), id = q.get('p'), inl = q.get('s');
  if (!(inl && inl.length < 8000) && !(id && /^[a-z0-9]{6,16}$/.test(id))) return;
  try {
    let j;
    if (inl) j = JSON.parse(b64d(inl));
    else { const r = await fetch('api/presets/' + id); if (!r.ok) throw new Error(r.status); j = await r.json(); }
    const card = cardById(j.scene), clean = {};
    if (!card) throw new Error('scene');
    for (const d of ENG[card.eng].params) if (j.params && d.k in j.params) {
      const v = j.params[d.k];
      if (d.t === 'r' && typeof v === 'number') clean[d.k] = clamp(v, d.min, d.max);
      else if (d.t === 's' && d.o.some(o => o[0] === v)) clean[d.k] = v;
      else if (d.t === 'c') clean[d.k] = !!v;
    }
    st.P[card.id] = clean;
    if (j.global) for (const d of GPARAMS) if (d.k in j.global) {
      const v = j.global[d.k];
      if (d.t === 'r' && typeof v === 'number') st.G[d.k] = clamp(v, d.min, d.max);
      else if (d.t === 's' && d.o.some(o => o[0] === v)) st.G[d.k] = v;
      else if (d.t === 'c') st.G[d.k] = !!v;
      else if (d.t === 't' && typeof v === 'string') st.G[d.k] = v.slice(0, 80);
    }
    if (Number.isInteger(j.seed)) seed = j.seed;
    buildGlobals(); select(card.id); status(T('Preset loaded.'));
  } catch (e) { status(T('Preset not found.')); }
}

/* ===== Wire up ===== */
$('bRand').onclick = () => { ensureAudio(); randomize(); };
$('bDef').onclick = () => { delete st.P[st.cur]; save(); buildControls(); restart(); };
$('bReplay').onclick = () => { ensureAudio(); restart(); };
$('bNew').onclick = () => { ensureAudio(); seed = (Math.random() * 1e9) | 0; restart(); };
$('bPause').onclick = () => { paused = !paused; $('bPause').textContent = T(paused ? 'Resume' : 'Pause'); };
$('bRec').onclick = () => rec ? stopRec() : startRec();
$('bShare').onclick = share;
$('bMp4').onclick = toMp4;
document.addEventListener('pointerdown', ensureAudio, { once: true });
window.addEventListener('hashchange', () => { const h = location.hash.slice(1); if (CARDS.some(c => c.id === h) && h !== st.cur) select(h); });

const h0 = location.hash.slice(1);
if (CARDS.some(c => c.id === h0)) st.cur = h0;
function applyLang() {
  Z.applyStatic();
  document.querySelectorAll('.lang .mode').forEach(b => b.setAttribute('aria-pressed', b.dataset.lang === Z.getLang()));
  $('bPause').textContent = T(paused ? 'Resume' : 'Pause'); $('bRec').textContent = T(rec ? '■ Stop' : '● Record');
  if (S) $('seed').textContent = T('seed {seed}', { seed });
}
document.querySelectorAll('.lang .mode').forEach(b => b.onclick = () => {
  Z.setLang(b.dataset.lang); applyLang();
  const f = modeFilter; buildModes(); buildCards(); buildGlobals(); buildControls();
  if (f) document.querySelector(`.mode[data-e="${f}"]`)?.click();
});
applyLang();
buildModes(); buildCards(); buildGlobals(); buildControls(); restart(); loadPreset();
if (document.fonts) document.fonts.ready.then(() => { });
requestAnimationFrame(frame);
}
