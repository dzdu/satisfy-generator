/* DOM helpers shared by the app modules. */
export const $ = (id) => document.getElementById(id);

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** Escapes text for use inside HTML markup or attributes. */
export const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ENTITIES[ch]);

export function status(text) {
  $('status').textContent = text;
}
