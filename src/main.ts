// Shared entry (TV + emulator): boot sequence, key dispatch, debug state/commands.
import { api } from './jellyfin/api';
import { app, back, backdropShown, backdropState, buildChrome, current, go, markKeyActivity, register, reportError, reset, screenRoot, toast, domCounts } from './app';
import { IMG, config } from './config';
import { loadLang, pickLang, uiLang } from './i18n';
import { crumb, log, setCommandHandler, setStateProvider } from './debug';
import { startRemote } from './debug-remote';
import { logShipNow, startLogShip } from './logship';
import { remoteHooks, startRemoteSync } from './remote';
import { asset, buildOnce, imgStats } from './ui/dom';
import type { Key, Platform } from './platform/types';
import { getStore, isLoggedIn, loadSettings, saveSettings, setStore, settings } from './settings';
import { detailsScreen } from './ui/details';
import { homeScreen } from './ui/home';
import { libraryScreen } from './ui/library';
import { loginScreen } from './ui/login';
import { detectPlugin, streamEnv } from './jellyfin/stream';
import { toggleInfo } from './ui/info';
import { searchScreen } from './ui/search';
import { serverScreen } from './ui/server';
import { pluginHint } from './ui/hint';
import { oskKey, oskOpen } from './ui/osk';
import { playInfoKey, playInfoOpen, preparePlayInfo } from './ui/playinfo';
import { spIsOpen, spKey, spPrepare } from './ui/sidepanel';
import { benchResults, runBench } from './bench';
import { loadUserPrefs } from './jellyfin/tracks';
import { modeLabel, playerHooks, playerScreen, playerState, playItem, wirePlayer } from './ui/player';

function randomId(): string {
  let s = 'jc';
  for (let i = 0; i < 24; i++) s += Math.floor(Math.random() * 16).toString(16);
  return s;
}

const KEYS: Key[] = [
  'up', 'down', 'left', 'right', 'enter', 'back', 'exit', 'play', 'pause', 'stop', 'ff', 'rw',
  'red', 'green', 'yellow', 'blue', 'info', 'tools', '0', '1', '2', '3', '4', '5', '6', '7', '8', '9',
];

/**
 * Release the native planes BEFORE the page goes away (reload, widget exit): destroying the page
 * while the ImageViewer/Player still hold the video plane resets the whole TV (TV-verified 3x).
 */
export function shutdown(): string {
  crumb('shutdown');
  logShipNow();
  try {
    app.platform.player.stop();
  } catch (e) {
    /* ignore */
  }
  try {
    app.platform.backdrop.hide();
  } catch (e) {
    /* ignore */
  }
  return 'native players stopped';
}

/**
 * remote "restart": leave the screen (stops playback, reports), release the native planes, then reload
 * the page; the widget's shell then loads the newest app build the server offers (tools/tvreload.sh).
 */
function restartApp(): void {
  log('remote', 'restart: reloading the app');
  // nothing may take the video plane again before the reload (a hero backdrop timer did, probably:
  // TV 2026-12-03, the widget died after a remote restart from Home)
  config.useImageViewer = false;
  const s = current();
  if (s) {
    try {
      s.leave();
    } catch (e) {
      reportError('restart', e);
    }
  }
  const plane = backdropShown() !== '';
  shutdown();
  // TV 2026-12-03: a reload 2.5 s after the ImageViewer's Stop() + ClearScreen() killed the widget twice;
  // with the plane released long before, the reload worked
  setTimeout(function () {
    location.reload();
  }, plane ? 6000 : 2500);
}

/** leave the current screen first (stops playback, reports, clears timers), then exit the widget */
function exitApp(): void {
  const s = current();
  if (s) {
    try {
      s.leave();
    } catch (e) {
      reportError('exit', e);
    }
  }
  shutdown();
  app.platform.exit();
}

const MIRROR_CHUNK = 1200; // debug log lines are cut at 1500 chars
const MIR = { data: '' };

/**
 * DOM snapshot for public/mirror.html (tools/mirror-pull.mjs): JSON {screen, html} where html is
 * #app's innerHTML (rendered there with app.css + img/), returned in chunks; chunk 0 builds the
 * snapshot and starts with "<!--screen:NAME len:N chunks:M-->".
 */
export function mirrorChunk(i: number): string {
  if (i === 0) {
    const s = current();
    const root = document.getElementById('app');
    const html = root ? root.innerHTML : '';
    MIR.data = JSON.stringify({ screen: s ? s.name : '-', html: html });
  }
  const n = Math.ceil(MIR.data.length / MIRROR_CHUNK);
  const head = i === 0 ? '<!--screen:' + (current() ? (current()!).name : '-') + ' len:' + MIR.data.length + ' chunks:' + n + '-->' : '';
  return head + MIR.data.substring(i * MIRROR_CHUNK, (i + 1) * MIRROR_CHUNK);
}

const PERF = { key: '', screen: '', t0: 0, t1: 0, keys: 0 };

function now(): number {
  return new Date().getTime();
}

/** Maple lays out + paints before it runs timers: the next tick = the key's visible result */
function perfSettled(): void {
  log('perf', PERF.key + ' @' + PERF.screen + ': js ' + (PERF.t1 - PERF.t0) + ' ms, settled ' + (now() - PERF.t0) + ' ms');
}

export function handleKey(k: Key): boolean {
  const s0 = current();
  PERF.key = k;
  PERF.screen = s0 ? s0.name : '-';
  PERF.t0 = now();
  const r = dispatchKey(k);
  PERF.t1 = now();
  PERF.keys++;
  if (PERF.keys % 20 === 0) crumb('key #' + PERF.keys + ' ' + k + ' @' + PERF.screen + ' | ' + domCounts() + ' | ' + imgStats());
  setTimeout(perfSettled, 0);
  return r;
}

function dispatchKey(k: Key): boolean {
  markKeyActivity();
  if (!BOOT.done && k !== 'exit') return true; // quiet start: no screen yet
  try {
    if (k === 'exit') {
      exitApp();
      return true;
    }
    if (oskOpen()) return oskKey(k);
    // side panel: settings, pickers, the audio / subtitle menu
    if (spIsOpen()) return spKey(k);
    if (playInfoOpen()) return playInfoKey(k);
    const s = current();
    if (s && s.key(k)) return true;
    if (k === 'blue' && (!s || s.name !== 'player')) {
      toggleInfo();
      return true;
    }
    if (k === 'back') {
      back();
      return true;
    }
  } catch (e) {
    reportError('key ' + k, e);
  }
  return false;
}

function debugState(): { [k: string]: string | number } {
  const s = current();
  const st: { [k: string]: string | number } = { screen: s ? s.name : '-', ui: s && s.describe ? s.describe() : '' };
  const p = playerState();
  st.state = p.state;
  st.pos = Math.floor(p.posSec * 1000);
  st.dur = Math.floor(p.durSec * 1000);
  st.err = p.error;
  st.mode = modeLabel();
  st.plugin = streamEnv.plugin === null ? '?' : streamEnv.plugin ? 'yes' : 'no';
  return st;
}

export function debugCommand(c: { cmd: string; text?: string; url?: string; start?: number }): string {
  const t = c.text || '';
  switch (c.cmd) {
    case 'navigate': {
      // text = "home" | "login" | "library:<viewId>" | "details:<itemId>"
      const parts = t.split(':');
      // text = "home" | "login" | "server" | "search" | "library:<viewId>" | "details:<itemId>"
      // "library:<viewId>[:<title>]"
      if (parts[0] === 'library') go('library', { view: { Id: parts[1], Name: parts[2] || parts[1], Type: 'CollectionFolder' } });
      else if (parts[0] === 'details') go('details', { id: parts[1] });
      else if (parts[0] === 'back') back();
      else go(parts[0]);
      return 'ok';
    }
    case 'playitem':
      playItem(t, c.start || 0);
      return 'ok';
    case 'key':
      if (KEYS.indexOf(t as Key) < 0) return 'unknown key ' + t;
      return String(handleKey(t as Key));
    case 'mode':
      if (t) {
        settings.streamMode = t as typeof settings.streamMode;
        saveSettings();
      }
      return modeLabel();
    case 'bench':
      return runBench();
    case 'benchres':
      return benchResults();
    case 'flags':
      // text '' -> show; 'a=1,b=2' -> set + persist; 'reset' -> forget persisted flags (next start)
      if (!t) return flagsText();
      if (t === 'reset') {
        setStore(FLAGS_KEY, '{}');
        return 'persisted flags cleared (restart the widget)';
      }
      return 'set ' + applyFlags(t, true) + ' -> ' + flagsText();
    case 'hb':
      heartbeat();
      return 'ok';
    case 'mirror':
      // text = chunk index; chunk 0 starts with "<!--screen:NAME len:N chunks:M-->"
      return mirrorChunk(Number(t) || 0);
    case 'osd':
      toast(t, 'info');
      return 'ok';
    case 'exit':
      exitApp();
      return 'ok';
    default:
      return playerScreen.command ? playerScreen.command(c) : 'unknown ' + c.cmd;
  }
}

// ---------------- 0.3.1 diagnostics: flags, heartbeat, quiet start ----------------

const FLAGS_KEY = 'flags';
const BOOT = { done: false, hb: 0 as unknown as ReturnType<typeof setInterval> };

interface ConfigBag { [k: string]: unknown }

/** "a=1,b=small" -> config (typed like the current value); returns what was applied */
function applyFlags(text: string, persist: boolean): string {
  const cfg = config as unknown as ConfigBag;
  const applied: ConfigBag = {};
  const pairs = text.split(',');
  for (let i = 0; i < pairs.length; i++) {
    const kv = pairs[i].split('=');
    const k = kv[0].replace(/^\s+|\s+$/g, '');
    if (!k || !(k in cfg) || kv.length < 2) continue;
    const raw = kv[1].replace(/^\s+|\s+$/g, '');
    const cur = cfg[k];
    let v: unknown = raw;
    if (typeof cur === 'boolean') v = raw === '1' || raw === 'true' || raw === 'on';
    else if (typeof cur === 'number') v = Number(raw);
    cfg[k] = v;
    applied[k] = v;
  }
  if (persist) {
    let stored: ConfigBag = {};
    try {
      stored = JSON.parse(getStore(FLAGS_KEY) || '{}');
    } catch (e) {
      stored = {};
    }
    for (const k in applied) stored[k] = applied[k];
    setStore(FLAGS_KEY, JSON.stringify(stored));
  }
  return JSON.stringify(applied);
}

function loadStoredFlags(): void {
  const raw = getStore(FLAGS_KEY);
  if (!raw) return;
  try {
    const o = JSON.parse(raw) as ConfigBag;
    const cfg = config as unknown as ConfigBag;
    for (const k in o) if (k in cfg) cfg[k] = o[k];
    log('flags', 'stored flags applied: ' + raw);
  } catch (e) {
    /* ignore */
  }
}

function flagsText(): string {
  return 'useImageViewer=' + config.useImageViewer + ' useIme=' + config.useIme + ' bootDelayMs=' + config.bootDelayMs + ' heartbeatMs=' + config.heartbeatMs +
    ' ivMinGapMs=' + config.ivMinGapMs + ' ivKeyQuietMs=' + config.ivKeyQuietMs;
}

function count(tag: string): number {
  try {
    return document.getElementsByTagName(tag).length;
  } catch (e) {
    return -1;
  }
}

/** TV only: process + system memory from /proc via a local file:// XHR ('' when unavailable) */
const MEM = { ok: true, n: 0, peakRss: 0 };
function readProc(path: string): string {
  const x = new XMLHttpRequest();
  x.open('GET', 'file://localhost' + path, false);
  x.send(null);
  return x.responseText || '';
}
function kb(text: string, key: string): number {
  const m = new RegExp(key + ':\\s+(\\d+)').exec(text);
  return m ? parseInt(m[1], 10) : -1;
}
export function memInfo(): string {
  if (!MEM.ok || app.platform.name !== 'samsung') return '';
  try {
    const st = readProc('/proc/self/status');
    const mi = readProc('/proc/meminfo');
    const rss = kb(st, 'VmRSS');
    if (rss > MEM.peakRss) MEM.peakRss = rss;
    return 'mem rss ' + Math.round(rss / 1024) + 'M (peak ' + Math.round(MEM.peakRss / 1024) + 'M) vsz ' + Math.round(kb(st, 'VmSize') / 1024) +
      'M | sys free ' + Math.round(kb(mi, 'MemFree') / 1024) + 'M cached ' + Math.round(kb(mi, 'Cached') / 1024) + 'M';
  } catch (e) {
    MEM.ok = false;
    log('hb', 'memInfo unavailable: ' + ((e as Error).message || e));
    return '';
  }
}

function heartbeat(): void {
  const s = current();
  const mem = memInfo();
  const line = (s ? s.name : 'boot') + ' | dom ' + count('*') + ' | img ' + count('img') + ' | ' + imgStats() + ' | backdrop ' + backdropState() + ' | keys ' + PERF.keys;
  log('hb', line + (mem ? ' | ' + mem : ''));
  // every ~30 s also to flash (survives a TV reset)
  if (mem && MEM.n++ % 6 === 0) {
    crumb('hb ' + (s ? s.name : 'boot') + ' | ' + mem);
  }
}

/** after the quiet period: data loading, plugin probe, first real screen */
function continueBoot(): void {
  BOOT.done = true;
  screenRoot('boot').style.display = 'none';
  log('start', 'quiet period over, starting UI (' + flagsText() + ')');
  if (!settings.server) reset('server'); // first run: no server is built in
  else if (isLoggedIn()) {
    detectPlugin().then(
      (ok) => {
        pluginHint(ok);
        startRemoteSync(); // server TV view + remote control when the plugin says 'tv-remote'
      },
      () => {},
    );
    loadUserPrefs();
    reset('home');
  } else reset('login');
}

function showBoot(): void {
  const r = screenRoot('boot');
  buildOnce(r, asset('logo-96', 432, 130, 96, 96) +
    '<div class="t c s22 b c1" style="left:0px;top:246px;width:960px;height:28px"><span class="c2">Samsung</span>Maple<span class="ca">Fin</span> ' + config.version + '</div>' +
    '<div class="t c s15 c2" style="left:0px;top:282px;width:960px;height:20px">\u2026</div>');
  r.style.display = 'block';
}

function assetBase(): void {
  // hot-loaded app.js (http://.../dev/app.js?t=..): its img/ sits next to it, not in the widget
  try {
    const sc = document.getElementsByTagName('script');
    for (let i = sc.length - 1; i >= 0; i--) {
      const src = sc[i].getAttribute('src') || '';
      const m = /^(https?:\/\/.*\/)app\.js(\?.*)?$/.exec(src);
      if (m) {
        IMG.b = m[1] + 'img/';
        break;
      }
    }
  } catch (e) {
    /* keep img/ */
  }
}

export function boot(platform: Platform): void {
  app.platform = platform;
  assetBase();
  try {
    window.onunload = () => {
      shutdown();
    };
  } catch (e) {
    /* ignore */
  }
  platform.onKey(handleKey);
  playerHooks.mem = memInfo;
  platform.ready();
  loadSettings(platform.storage);
  loadStoredFlags();
  buildChrome();
  preparePlayInfo();
  spPrepare(); // the side panel built hidden at boot (its first build repaints the whole screen)
  register(loginScreen);
  register(homeScreen);
  register(libraryScreen);
  register(detailsScreen);
  register(playerScreen);
  register(searchScreen);
  register(serverScreen);
  wirePlayer();
  if (!settings.deviceId) {
    settings.deviceId = platform.deviceId() || randomId();
    saveSettings();
  }
  api.deviceName = platform.deviceName();
  streamEnv.nativeHls = platform.nativeHls;
  startLogShip(); // collects from here on; sent once the server plugin says 'tv-logs'
  remoteHooks.restart = restartApp;
  setStateProvider(debugState);
  setCommandHandler(debugCommand);
  startRemote(); // debug build only (release: empty stub)
  log('start', config.clientName + ' ' + config.version + ' on ' + platform.name + ' ' + navigator.userAgent + ' | assets ' + IMG.b + ' | ' + flagsText());
  showBoot();
  // self-update shell (release widget): a remote app version that runs this long is "good"
  setTimeout(function () {
    const sh = (window as unknown as { SamsungMapleFinShell?: { booted?: () => void } }).SamsungMapleFinShell;
    if (sh && sh.booted) sh.booted();
  }, 20000);
  if (config.heartbeatMs > 0) BOOT.hb = setInterval(heartbeat, config.heartbeatMs);
  // quiet start: only the debug console + heartbeat run, so a crash can be attached to / watched
  // UI language (TV / setting) before the first screen; continue when both are done
  let waits = 2;
  const go = function () {
    if (--waits === 0) continueBoot();
  };
  setTimeout(go, config.bootDelayMs);
  const raw = platform.uiLanguage();
  settings.langAuto = pickLang(raw);
  const lang = settings.lang === 'auto' ? settings.langAuto : settings.lang;
  const t0 = new Date().getTime();
  loadLang(lang, IMG.b.replace(/img\/$/, ''), function (ok) {
    log('start', 'language: TV raw "' + raw + '" -> ' + settings.langAuto + ', setting ' + settings.lang + ' -> ' + uiLang() + (ok ? '' : ' (fallback en)') + ' in ' + (new Date().getTime() - t0) + ' ms');
    go();
  });
}

/** raw key event from the anchor's onkeydown */
export function keyEvent(ev: { keyCode: number }): void {
  if (!app.platform) return;
  app.platform.keyEvent(ev);
}
