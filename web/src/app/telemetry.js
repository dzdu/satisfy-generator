/* Privacy-minimal frontend telemetry with Grafana Faro (web/vendor/faro, Apache-2.0).

   Sent: JavaScript errors, page performance (Web Vitals), browser/OS/device type and anonymous events
   (scene opened, Random, recording started/saved, link shared).
   Not sent or stored: cookies, localStorage/sessionStorage, user ids, console logs, query strings (preset links
   are stripped). The Grafana Cloud collector requires a session id, so each page load gets a random one that
   lives only in memory: it is never stored and changes on reload, so visits cannot be linked. Only the production domain reports, and never when the browser
   sends Do Not Track or Global Privacy Control. */

const COLLECTOR = 'https://faro-collector-prod-eu-north-0.grafana.net/collect/7427363fbc1458e7a4c8e86cc68d913e';
const ENVIRONMENTS = { 'www.satisfy-gen.online': 'production', 'satisfy-gen.online': 'production' };

let faro = null;

const optedOut = () => navigator.doNotTrack === '1' || navigator.globalPrivacyControl === true;

/** Removes query strings from every URL in an outgoing item (preset links carry scene parameters). */
export function scrub(value) {
  if (typeof value === 'string') return value.replace(/(https?:\/\/[^\s"'?#]+)\?[^\s"'#]*/g, '$1');
  if (Array.isArray(value)) return value.map(scrub);
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = scrub(v);
    return out;
  }
  return value;
}

/** Starts telemetry on the production domain (or in the given environment, for tests). */
export function initTelemetry(environment = ENVIRONMENTS[location.hostname]) {
  const sdk = globalThis.GrafanaFaroWebSdk;
  if (faro || !environment || !sdk || optedOut()) return false;
  faro = sdk.initializeFaro({
    url: COLLECTOR,
    app: { name: 'satisfy-gen', environment },
    // session tracking stays off (it would persist ids in storage); the per-page id satisfies the collector
    sessionTracking: { enabled: false, session: { id: crypto.randomUUID() } },
    instrumentations: sdk.getWebInstrumentations({ captureConsole: false, enablePerformanceInstrumentation: false }),
    // faro.navigation only repeats the page URL; drop it, scrub query strings from the rest
    beforeSend: (item) => (item?.payload?.name === 'faro.navigation' ? null : scrub(item)),
  });
  return true;
}

/** Records an anonymous event; attribute values are sent as strings. No-op when telemetry is off. */
export function track(name, attrs = {}) {
  if (!faro) return;
  faro.api.pushEvent(name, Object.fromEntries(Object.entries(attrs).map(([k, v]) => [k, String(v)])));
}

/** Reports a caught error (scene crashes are caught to keep the page alive, so Faro would not see them). */
export function reportError(error, attrs = {}) {
  if (!faro || !(error instanceof Error)) return;
  faro.api.pushError(error, { context: Object.fromEntries(Object.entries(attrs).map(([k, v]) => [k, String(v)])) });
}
