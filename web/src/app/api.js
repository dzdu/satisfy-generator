/* The optional Go backend. On static hosting (no /api) the app still works: presets go in the URL, no MP4 conversion. */
export const api = { ok: false, ffmpeg: false };

/** Probes /api/health once at startup. */
export async function detectApi() {
  try {
    const r = await fetch('api/health');
    if (!r.ok || !r.headers.get('content-type')?.includes('json')) return;
    const j = await r.json();
    api.ok = !!j?.ok;
    api.ffmpeg = api.ok && !!j.ffmpeg;
  } catch {
    // no backend
  }
}

async function check(r) {
  if (!r.ok) throw new Error((await r.text()) || String(r.status));
  return r;
}

export async function savePreset(body) {
  const r = await fetch('api/presets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return (await (await check(r)).json()).id;
}

export async function fetchPreset(id) {
  return (await check(await fetch(`api/presets/${id}`))).json();
}

export async function convertToMp4(blob) {
  const r = await fetch('api/convert', {
    method: 'POST',
    headers: { 'Content-Type': blob.type || 'video/webm' },
    body: blob,
  });
  return (await check(r)).blob();
}
