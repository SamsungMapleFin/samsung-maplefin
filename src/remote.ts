// TV view + remote control through the server plugin (feature 'tv-remote'). The app syncs with
// POST /SamsungMapleFin/Remote/Sync: it sends its state (screen, player, backdrop, ...), the results of
// earlier commands and, while an administrator watches (Dashboard -> SamsungMapleFin TV view), a
// snapshot of its page (#app innerHTML) when it changed. The answer carries the administrator's
// commands (keys, navigate, playitem, seek, flags, state, eval, restart, ...). The server holds a
// sync open until a command comes (long poll), so commands arrive at once without busy polling:
// ~1 request per 25 s while nobody watches, ~1 per s while somebody does.
import { backdropShown, current } from './app';
import { config } from './config';
import { type DebugCommand, debugState, log, runCommand } from './debug';
import { api, authHeader } from './jellyfin/api';
import { streamEnv } from './jellyfin/stream';
import { request } from './net';
import { settings } from './settings';
import { playerRemote } from './ui/player';

interface Cmd {
  Id: number;
  Cmd: string;
  Text?: string | null;
  Code?: string | null;
  Url?: string | null;
  Sec?: number | null;
  Start?: number | null;
}

const R = {
  started: false,
  busy: false,
  timer: 0 as unknown as ReturnType<typeof setTimeout>,
  results: [] as { id: number; result: string }[],
  watched: false,
  lastHtml: '',
  lastMirrorAt: 0,
  /** min gap between two snapshots: grows when reading innerHTML is slow on the TV */
  mirrorGap: 700,
  failures: 0,
  syncs: 0,
  cmds: 0,
};

/** set by main.ts (no import cycle): leave the screen, stop the native players, reload the page */
export const remoteHooks = {
  restart: function (): void {
    /* set at boot */
  },
};

function now(): number {
  return new Date().getTime();
}

function shellInfo(): string {
  const sh = (window as unknown as { SamsungMapleFinShell?: { source?: string; running?: string; bundled?: string } }).SamsungMapleFinShell;
  return sh ? (sh.source || '?') + ' ' + (sh.running || '') + (sh.bundled ? ', widget ' + sh.bundled : '') : 'no shell';
}

/** what the server's TV view shows besides the page itself */
export function remoteState(): { [k: string]: unknown } {
  const st = debugState();
  const s = current();
  return {
    screen: s ? s.name : '-',
    ui: st.ui,
    version: config.version,
    shell: shellInfo(),
    server: settings.server,
    user: settings.userName || '',
    tz: new Date().getTimezoneOffset(),
    seekMode: config.seekMode,
    streamMode: st.mode,
    plugin: st.plugin,
    player: playerRemote(),
    backdrop: backdropShown(),
    time: now(),
  };
}

function short(s: string): string {
  return s.length > 200 ? s.substring(0, 200) + '…' : s;
}

function exec(c: Cmd): string {
  R.cmds++;
  const text = c.Text || '';
  log('remote', '#' + c.Id + ' ' + c.Cmd + (text || c.Code ? ' ' + short(text || c.Code || '') : '') + (c.Sec !== null && c.Sec !== undefined ? ' sec=' + c.Sec : ''));
  try {
    switch (c.Cmd) {
      case 'eval':
        // allowed by the server only for administrators (plugin setting EnableRemoteEval)
        return String((0, eval)(c.Code || text));
      case 'restart':
        setTimeout(remoteHooks.restart, 300);
        return 'restarting';
      case 'state':
        return JSON.stringify(remoteState());
      case 'mirror':
        R.lastHtml = '';
        return 'next sync sends the page';
      default:
        return runCommand({ cmd: c.Cmd, text: text, url: c.Url || '', start: c.Start || 0, sec: c.Sec === null ? undefined : c.Sec } as DebugCommand);
    }
  } catch (e) {
    return 'EXC ' + e;
  }
}

/** the attributes the app's markup uses (dom.ts and the screens) */
const ATTRS = ['id', 'class', 'style', 'src', 'width', 'height', 'colspan', 'cellspacing', 'cellpadding', 'align', 'valign', 'border'];
const VOID: { [tag: string]: boolean } = { img: true, br: true, hr: true, input: true };

function escText(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function serialize(n: Node, out: string[]): void {
  const kids = n.childNodes;
  for (let i = 0; i < kids.length; i++) {
    const c = kids[i];
    if (c.nodeType === 3) {
      out.push(escText(c.nodeValue || ''));
      continue;
    }
    if (c.nodeType !== 1) continue;
    const e = c as Element;
    const tag = e.tagName.toLowerCase();
    if (tag === 'script' || tag === 'object' || tag === 'embed') continue;
    out.push('<' + tag);
    for (let a = 0; a < ATTRS.length; a++) {
      const v = e.getAttribute(ATTRS[a]);
      if (v !== null && v !== undefined && v !== '') out.push(' ' + ATTRS[a] + '="' + escText(String(v)).replace(/"/g, '&quot;') + '"');
    }
    out.push('>');
    if (VOID[tag]) continue;
    serialize(e, out);
    out.push('</' + tag + '>');
  }
}

/**
 * #app as HTML built from its DOM, not root.innerHTML: Maple serializes an element's JS properties
 * (dom.ts's render caches jcH / jcV / ...) as attributes, unescaped, and they cannot be deleted
 * (TV 2026-12-03: jcH="<img src="...">" broke the server's TV view: hidden screens showed, garbage text).
 */
function cleanHtml(root: HTMLElement): string {
  if (!root.childNodes || !root.childNodes.length) return root.innerHTML; // DOM without traversal (the smoke tests' stub)
  const out: string[] = [];
  serialize(root, out);
  return out.join('') || root.innerHTML;
}

/** #app innerHTML when it changed since the last snapshot and the gap passed; null otherwise */
function snapshot(): string | null {
  const t0 = now();
  if (t0 - R.lastMirrorAt < R.mirrorGap) return null;
  const root = document.getElementById('app');
  if (!root) return null;
  const html = cleanHtml(root);
  const ms = now() - t0;
  R.lastMirrorAt = now();
  // reading the page must not make the TV sluggish: at most ~10 % of the time
  R.mirrorGap = Math.max(700, ms * 10);
  if (html === R.lastHtml) return null;
  R.lastHtml = html;
  return html;
}

function next(ms: number): void {
  clearTimeout(R.timer);
  R.timer = setTimeout(sync, ms);
}

function sync(): void {
  if (R.busy) return;
  if (!streamEnv.pluginRemote || !settings.server || !settings.token) {
    // plugin gone / logged out: no timer keeps running; the next plugin detection starts it again
    R.started = false;
    return;
  }
  R.busy = true;
  R.syncs++;
  const sent = R.results;
  R.results = [];
  const body: { state: unknown; results: unknown; mirror?: string } = { state: remoteState(), results: sent };
  if (R.watched) {
    const html = snapshot();
    if (html !== null) body.mirror = html;
  }
  const url = settings.server + streamEnv.pluginBase + '/Remote/Sync?deviceId=' + encodeURIComponent(settings.deviceId) +
    '&device=' + encodeURIComponent(api.deviceName) + '&appVersion=' + encodeURIComponent(config.version);
  request('POST', url, { Authorization: authHeader(), 'Content-Type': 'application/json' }, JSON.stringify(body), 40000).then(
    (r) => {
      R.busy = false;
      if (r.status !== 200) {
        R.results = sent.concat(R.results);
        R.failures++;
        if (R.failures === 1 || R.failures % 20 === 0) log('remote', 'sync HTTP ' + r.status + ' (' + R.failures + ' failures)');
        if (r.status === 404) {
          // turned off on the server (or an older plugin): stop until the next plugin detection
          R.started = false;
          return;
        }
        next(15000);
        return;
      }
      R.failures = 0;
      let a: { Commands?: Cmd[]; SyncMs?: number; Mirror?: boolean } = {};
      try {
        a = JSON.parse(r.text);
      } catch (e) {
        /* empty answer */
      }
      const watched = !!a.Mirror;
      if (watched && !R.watched) {
        R.lastHtml = ''; // a new viewer: send the page even when it did not change
        R.lastMirrorAt = 0;
        log('remote', 'watched in the server\'s TV view');
      }
      R.watched = watched;
      const cmds = a.Commands || [];
      for (let i = 0; i < cmds.length; i++) R.results.push({ id: cmds[i].Id, result: exec(cmds[i]) });
      // results (and the page they changed) go back soon; the server paces the rest
      next(cmds.length ? 150 : Math.max(50, a.SyncMs || 0));
    },
    () => {
      R.busy = false;
      R.results = sent.concat(R.results);
      R.failures++;
      if (R.failures === 1 || R.failures % 20 === 0) log('remote', 'sync failed (' + R.failures + ' failures)');
      next(15000);
    },
  );
}

/** after each plugin detection: syncs while the plugin offers 'tv-remote' */
export function startRemoteSync(): void {
  if (R.started || !streamEnv.pluginRemote) return;
  R.started = true;
  R.failures = 0;
  next(500);
}

/** Settings -> Logs */
export function remoteSyncState(): string {
  if (!streamEnv.pluginRemote) return 'off';
  return R.syncs + ' syncs, ' + R.cmds + ' commands' + (R.watched ? ', watched' : '') + (R.failures ? ', ' + R.failures + ' failures' : '');
}
