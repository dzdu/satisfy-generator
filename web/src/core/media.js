/* The user's own media for scenes that support them (marble race): a name, an image and a sound per ball, by index.
   They stay in the browser: set by the app, read by engines when drawing and by the audio while a ball leads. */
export const media = { img: [], snd: [], name: [] };

/** Image (any CanvasImageSource) shown inside ball k; null clears it. */
export function setImage(k, img) {
  if (media.img[k] !== img) media.img[k]?.close?.(); // an ImageBitmap holds its pixels until closed
  media.img[k] = img || null;
}

/** Sound (an AudioBuffer) played while ball k leads; null clears it. */
export function setSound(k, buf) {
  media.snd[k] = buf || null;
}

/** Name shown above ball k (plain text, short); empty clears it. */
export function setName(k, name) {
  media.name[k] =
    String(name || '')
      .trim()
      .slice(0, 16) || null;
}
