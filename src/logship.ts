// Log lines -> the server plugin (feature 'tv-logs': POST /SamsungMapleFin/Logs, text/plain, one line per
// line). Admins read them in Jellyfin (Dashboard -> SamsungMapleFin TV logs) or via the plugin's API, so a
// problem on the TV can be followed without the remote debug bridge.
// Every line from the app start is buffered (bounded) until the plugin is detected; then a batch goes
// out every SHIP_MS while there is something new (sooner after an error line). A failed POST keeps the
// lines and waits longer; 404 (old plugin / logs turned off on the server) stops it.
import { config } from './config';
import { setLineSink } from './debug';
import { api, authHeader } from './jellyfin/api';
import { streamEnv } from './jellyfin/stream';
import { request } from './net';
import { settings } from './settings';

const SHIP_MS = 4000;
const SOON_MS = 700;
const RETRY_MS = 30000;
/** heartbeat lines (every 5 s) ride along with the next batch; alone they go once a minute */
const HB_MS = 60000;
const MAX_BUFFER = 1500;
const MAX_BATCH = 300;

const L = {
  buf: [] as string[],
  dropped: 0,
  timer: 0 as unknown as ReturnType<typeof setTimeout>,
  due: 0,
  sending: false,
  stopped: false,
  boot: '',
  sent: 0,
  failures: 0,
};

function bootId(): string {
  const d = new Date();
  const p = (n: number) => (n < 10 ? '0' : '') + n;
  return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds()) + '-' +
    Math.floor(Math.random() * 46656).toString(36);
}

/** what Settings -> Logs shows about the upload */
export function logShipState(): string {
  if (L.stopped) return 'off';
  if (!streamEnv.pluginLogs) return streamEnv.plugin === null ? 'waiting for the server plugin' : 'not supported by the server';
  return L.sent + ' lines sent' + (L.buf.length ? ', ' + L.buf.length + ' pending' : '') + (L.failures ? ', ' + L.failures + ' failed' : '');
}

function schedule(ms: number): void {
  if (L.stopped || L.sending) return;
  const at = new Date().getTime() + ms;
  if (L.due && L.due <= at) return; // an earlier flush is already planned
  clearTimeout(L.timer);
  L.due = at;
  L.timer = setTimeout(flush, ms);
}

function onLine(line: string): void {
  if (L.stopped) return;
  L.buf.push(line);
  if (L.buf.length > MAX_BUFFER) {
    L.buf.shift();
    L.dropped++;
  }
  if (!streamEnv.pluginLogs) return;
  schedule(line.substring(9, 12) === 'hb:' ? HB_MS : /ERROR|error:|EXC /.test(line) ? SOON_MS : SHIP_MS);
}

function flush(): void {
  L.due = 0;
  if (L.stopped || L.sending || !L.buf.length) return;
  if (!streamEnv.pluginLogs || !settings.server || !settings.token) {
    // no plugin support (yet): keep only a tail; the line that reports the plugin re-arms the flush
    if (L.buf.length > 300) L.buf.splice(0, L.buf.length - 300);
    return;
  }
  const n = Math.min(MAX_BATCH, L.buf.length);
  let body = L.buf.slice(0, n).join('\n');
  if (L.dropped) body = '(' + L.dropped + ' older lines dropped on the TV)\n' + body;
  const dropped = L.dropped;
  L.sending = true;
  const url = settings.server + streamEnv.pluginBase + '/Logs?deviceId=' + encodeURIComponent(settings.deviceId) +
    '&device=' + encodeURIComponent(api.deviceName) + '&appVersion=' + encodeURIComponent(config.version) + '&boot=' + L.boot;
  request('POST', url, { Authorization: authHeader(), 'Content-Type': 'text/plain; charset=utf-8' }, body, 15000).then(
    (r) => {
      L.sending = false;
      if (r.status === 404) {
        L.stopped = true;
        L.buf = [];
        return;
      }
      if (r.status < 200 || r.status >= 300) {
        L.failures++;
        schedule(RETRY_MS);
        return;
      }
      L.buf.splice(0, n);
      L.dropped -= dropped;
      L.sent += n;
      if (L.buf.length) schedule(L.buf.length >= MAX_BATCH ? SOON_MS : SHIP_MS);
    },
    () => {
      L.sending = false;
      L.failures++;
      schedule(RETRY_MS);
    },
  );
}

/** at app start (collects from the first line on; sends once the plugin says 'tv-logs') */
export function startLogShip(): void {
  if (L.boot) return;
  L.boot = bootId();
  setLineSink(onLine);
}

/** before leaving the app: one last batch (best effort) */
export function logShipNow(): void {
  clearTimeout(L.timer);
  L.due = 0;
  flush();
}
