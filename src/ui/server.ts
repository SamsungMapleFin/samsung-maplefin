// Server screen (0.5.21): nothing is hard-wired to a LAN any more. Shown before login when no
// server is saved (and from Settings -> Change Server). Known servers first, then LAN discovery
// (the TV's /24 subnet, port 8096, /System/Info/Public, 1.5 s timeout, 4 probes in parallel, stops
// when the user picks one), or manual entry on the on-screen keyboard. All texts: jellyfin-web keys.
import { app, hideBackdrop, reset, screenRoot, setHeaderTitle, type Screen, uiGen } from '../app';
import { log } from '../debug';
import { t } from '../i18n';
import { request } from '../net';
import type { Key } from '../platform/types';
import { saveSettings, settings } from '../settings';
import { buildOnce, byId, div, esc, setClass, setHtml, setText } from './dom';
import { cancelEdit, editText } from './textinput';

interface Found {
  url: string;
  name: string;
  version: string;
}

const LIST_X = 160;
const LIST_Y = 118;
const ROW_STEP = 40;
const ROWS = 6;
const PROBE_PARALLEL = 4;
const PROBE_TIMEOUT_MS = 1500;
const HOSTNAMES = ['jellyfin', 'jellyfin.lan', 'jellyfin.home', 'jellyfin.localdomain', 'media', 'nas'];

const SV = {
  /** UI generation the DOM was built for (language switch rebuilds everything) */
  uiGen: -1,
  active: false,
  root: null as HTMLElement | null,
  list: [] as Found[],
  idx: 0,
  first: 0,
  area: 'list' as 'list' | 'btns',
  btn: 0,
  /** discovery: queue of addresses, in flight count, generation */
  queue: [] as string[],
  inflight: 0,
  total: 0,
  done: 0,
  gen: 0,
  editing: false,
  busy: false,
};

/** "192.168.1.5" / "nas:8096/" / "https://x" -> "http://192.168.1.5:8096" (no trailing slash) */
// regexes held in variables: SpiderMonkey 1.6 mis-parses a regex literal that STARTS a statement
// after `return ...;` (terser turns `if (!/re/.test())` into exactly that)
const HTTP_RE = /^https?:\/\//i;
const HTTPS_RE = /^https:\/\//i;
const URL_RE = /^(https?:\/\/)([^\/:]+)(:\d+)?(\/.*)?$/i;

export function normalizeServer(raw: string): string {
  let s = String(raw || '').replace(/^\s+|\s+$/g, '');
  if (!s) return '';
  if (!HTTP_RE.test(s)) s = 'http://' + s;
  s = s.replace(/\/+$/, '');
  const m = URL_RE.exec(s);
  if (!m) return s;
  return m[1].toLowerCase() + m[2] + (m[3] || ':8096') + (m[4] || '');
}

function ensureRoot(): void {
  if (SV.root && SV.uiGen === uiGen()) return;
  SV.uiGen = uiGen();
  const r = screenRoot('server');
  buildOnce(r, div('t c s28 b c1', 0, 64, 960, 34, esc(t('selectServer'))) +
    '<div id="sv-list" style="left:0px;top:' + LIST_Y + 'px;width:960px;height:' + ROWS * ROW_STEP + 'px"></div>' +
    '<div id="sv-status" class="t c s14 ca" style="left:100px;top:368px;width:760px;height:18px"></div>' +
    '<div id="sv-help" class="t c s13 c3" style="left:100px;top:390px;width:760px;height:18px"></div>' +
    '<div id="sv-b0" class="btn" style="left:254px;top:420px;width:210px;height:44px">' + esc(t('networkDiscovery')) + '</div>' +
    '<div id="sv-b1" class="btn" style="left:496px;top:420px;width:210px;height:44px">' + esc(t('addServer')) + '</div>');
  SV.root = r;
}

function rowText(f: Found): string {
  return (f.name ? f.name + '   ' : '') + f.url.replace(/^http:\/\//, '') + (f.version ? '   ' + f.version : '');
}

function renderList(): void {
  const n = SV.list.length;
  if (SV.idx >= n) SV.idx = n ? n - 1 : 0;
  if (SV.idx < SV.first) SV.first = SV.idx;
  if (SV.idx >= SV.first + ROWS) SV.first = SV.idx - ROWS + 1;
  let h = '';
  for (let i = SV.first; i < Math.min(n, SV.first + ROWS); i++) {
    const f = SV.list[i];
    const sel = SV.area === 'list' && i === SV.idx;
    h += '<div class="' + (sel ? 'srowf' : 'srow') + '" style="left:' + LIST_X + 'px;top:' + (i - SV.first) * ROW_STEP + 'px;width:560px;height:36px">' +
      '<div class="t" style="left:16px;top:0px;width:530px;height:36px">' + esc(rowText(f)) + (f.url === settings.server ? '  *' : '') + '</div></div>';
  }
  if (!n) h = div('t c s15 c2', 0, 40, 960, 20, SV.total && SV.done >= SV.total ? esc(t('noServers')) : '');
  setHtml(byId('sv-list'), h);
}

function renderBtns(): void {
  setClass(byId('sv-b0'), SV.area === 'btns' && SV.btn === 0 ? 'btnf' : 'btn');
  setClass(byId('sv-b1'), SV.area === 'btns' && SV.btn === 1 ? 'btnf' : 'btn');
}

function status(s: string): void {
  setText(byId('sv-status'), s);
}

function addFound(f: Found): void {
  for (let i = 0; i < SV.list.length; i++) {
    if (SV.list[i].url === f.url) {
      SV.list[i] = f;
      renderList();
      return;
    }
  }
  SV.list.push(f);
  if (SV.area === 'btns' && SV.list.length === 1) SV.area = 'list';
  renderList();
  renderBtns();
}

/** GET <url>/System/Info/Public with a short timeout */
function probe(url: string, timeoutMs: number): Promise<Found> {
  return request('GET', url + '/System/Info/Public', {}, null, timeoutMs).then((r) => {
    if (r.status !== 200) throw new Error('HTTP ' + r.status);
    const o = JSON.parse(r.text || '{}') as { ServerName?: string; Version?: string; ProductName?: string };
    if (!o.Version) throw new Error('not a Jellyfin server');
    return { url: url, name: o.ServerName || '', version: o.Version || '' };
  });
}

// ---------------- discovery ----------------

function pump(gen: number): void {
  while (gen === SV.gen && SV.inflight < PROBE_PARALLEL && SV.queue.length) {
    const url = SV.queue.shift()!;
    SV.inflight++;
    probe(url, PROBE_TIMEOUT_MS).then(
      (f) => {
        if (gen !== SV.gen) return;
        log('server', 'found ' + f.name + ' ' + f.version + ' at ' + f.url);
        addFound(f);
      },
      () => {},
    ).then(() => {
      if (gen !== SV.gen) return;
      SV.inflight--;
      SV.done++;
      status(t('networkDiscovery') + '  ' + SV.done + ' / ' + SV.total);
      if (SV.done >= SV.total) {
        status(SV.list.length ? '' : t('noServers'));
        renderList();
      }
      pump(gen);
    });
  }
}

function discover(): void {
  const gen = ++SV.gen;
  const ip = app.platform.localIp();
  const m = /^(\d+\.\d+\.\d+)\.(\d+)$/.exec(ip);
  SV.queue = [];
  SV.inflight = 0;
  SV.done = 0;
  // 1. common LAN host names (resolved by the router's DNS), ports 8096 and 8920 (plain http)
  for (let h = 0; h < HOSTNAMES.length; h++) {
    SV.queue.push('http://' + HOSTNAMES[h] + ':8096');
    SV.queue.push('http://' + HOSTNAMES[h] + ':8920');
  }
  if (!m) log('server', 'discovery: no local IP, host names only');
  else {
    const own = Number(m[2]);
    // 2. addresses next to the TV and the typical server ranges first, then the rest of the /24
    const typical = function (n: number): boolean {
      return (n >= 1 && n <= 30) || (n >= 100 && n <= 130) || n >= 200 || Math.abs(n - own) <= 5;
    };
    const first: number[] = [];
    const rest: number[] = [];
    for (let d = 1; d < 254; d++) {
      for (let sgn = -1; sgn <= 1; sgn += 2) {
        const n = own + sgn * d;
        if (n < 1 || n > 254) continue;
        (typical(n) ? first : rest).push(n);
      }
    }
    for (let i = 0; i < first.length; i++) SV.queue.push('http://' + m[1] + '.' + first[i] + ':8096');
    for (let j = 0; j < rest.length; j++) SV.queue.push('http://' + m[1] + '.' + rest[j] + ':8096');
    // 3. port 8920 (plain http) only on the typical addresses
    for (let k = 0; k < first.length; k++) SV.queue.push('http://' + m[1] + '.' + first[k] + ':8920');
  }
  SV.total = SV.queue.length;
  log('server', 'discovery: ' + SV.total + ' addresses' + (m ? ' on ' + m[1] + '.0/24' : ''));
  status(t('networkDiscovery') + '  0 / ' + SV.total);
  pump(gen);
}

function stopDiscovery(): void {
  SV.gen++;
  SV.queue = [];
}

// ---------------- choose / add ----------------

function choose(f: Found): void {
  if (SV.busy) return;
  SV.busy = true;
  status('…');
  probe(f.url, 8000).then(
    (ok) => {
      SV.busy = false;
      stopDiscovery();
      const changed = settings.server !== ok.url;
      settings.server = ok.url;
      const known = [ok.url];
      for (let i = 0; i < settings.servers.length && known.length < 8; i++) if (settings.servers[i] !== ok.url) known.push(settings.servers[i]);
      settings.servers = known;
      if (changed) {
        // another server: its own login
        settings.token = '';
        settings.userId = '';
      }
      saveSettings();
      log('server', 'selected ' + ok.url + ' (' + ok.name + ' ' + ok.version + ')');
      reset(settings.token && settings.userId ? 'home' : 'login');
    },
    (e: unknown) => {
      SV.busy = false;
      log('server', 'connect ' + f.url + ' failed: ' + ((e as Error).message || e));
      status(t('connectionFailure') + ': ' + f.url);
    },
  );
}

/** "192.168.20." from the TV's own address (prefill of the manual entry) */
function subnetPrefix(): string {
  const m = /^(\d+\.\d+\.\d+\.)\d+$/.exec(app.platform.localIp());
  return m ? m[1] : '192.168.';
}

function addManual(): void {
  SV.editing = true;
  stopDiscovery();
  editText({
    title: t('serverHost') + '   (http://192.168.1.10:8096)',
    x: 200,
    y: 300,
    w: 560,
    h: 46,
    value: 'http://' + subnetPrefix(),
    password: false,
    onDone: function (v: string) {
      SV.editing = false;
      if (HTTPS_RE.test(v.replace(/^\s+/, ''))) {
        // the TV's 2010 TLS stack cannot talk to modern HTTPS servers
        status(t('httpsUnsupported'));
        return;
      }
      const url = normalizeServer(v);
      if (!url) return;
      status('…');
      probe(url, 8000).then(
        (f) => {
          addFound(f);
          SV.area = 'list';
          SV.idx = SV.list.length - 1;
          renderList();
          renderBtns();
          status(f.name + '  ' + f.version);
        },
        (e: unknown) => {
          log('server', 'manual ' + url + ' failed: ' + ((e as Error).message || e));
          status(t('connectionFailure') + ': ' + url);
        },
      );
    },
    onCancel: function () {
      SV.editing = false;
    },
  });
}

export const serverScreen: Screen = {
  name: 'server',
  header: true,
  enter() {
    SV.active = true;
    ensureRoot();
    hideBackdrop();
    setHeaderTitle('');
    setText(byId('sv-help'), 'http://192.168.1.10:8096'); // example: numbers only, no https
    SV.list = [];
    SV.idx = 0;
    SV.first = 0;
    SV.total = 0;
    SV.done = 0;
    status('');
    // known servers first (checked in the background), then the LAN
    const known = settings.servers.slice(0);
    if (settings.server && known.indexOf(settings.server) < 0) known.unshift(settings.server);
    for (let i = 0; i < known.length; i++) {
      SV.list.push({ url: known[i], name: '', version: '' });
      const u = known[i];
      probe(u, 4000).then(addFound, () => {});
    }
    SV.area = SV.list.length ? 'list' : 'btns';
    SV.btn = 0;
    renderList();
    renderBtns();
    if (!known.length) discover();
  },
  leave() {
    SV.active = false;
    stopDiscovery();
    if (SV.editing) cancelEdit();
    SV.editing = false;
  },
  key(k: Key) {
    if (SV.area === 'list') {
      if (k === 'up' && SV.idx > 0) SV.idx--;
      else if (k === 'down') {
        if (SV.idx < SV.list.length - 1) SV.idx++;
        else SV.area = 'btns';
      } else if (k === 'enter') {
        const f = SV.list[SV.idx];
        if (f) choose(f);
        return true;
      } else if (k !== 'up') return k === 'left' || k === 'right';
      renderList();
      renderBtns();
      return true;
    }
    if (k === 'left' || k === 'right') SV.btn = k === 'left' ? 0 : 1;
    else if (k === 'up' && SV.list.length) SV.area = 'list';
    else if (k === 'enter') {
      if (SV.btn === 0) discover();
      else addManual();
      return true;
    } else return k === 'down';
    renderList();
    renderBtns();
    return true;
  },
  describe() {
    return 'servers=' + SV.list.length + ' area=' + SV.area + ' probed ' + SV.done + '/' + SV.total;
  },
};
