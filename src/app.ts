// App core (0.5.0 DOM renderer): screen stack, page chrome (solid base, backdrop overlay, header
// with logo + title + clock, toast), the hardware backdrop manager (ImageViewer plugin) and error
// reporting. Screens own one root <div> each (display none/block); everything is absolutely
// positioned with fixed sizes, so changing one element never reflows the page.
import { t } from './i18n';
import { config, IMG } from './config';
import { crumb, log } from './debug';
import type { Key, Platform } from './platform/types';
import { asset, buildOnce, byId, disp, esc, mk, preloadUiPngs, setHtml, setImg, setText, vis } from './ui/dom';

export interface Screen {
  name: string;
  /** restore = coming back via `back()`: keep previous state, don't reload */
  enter(params: ScreenParams, restore: boolean): void;
  leave(): void;
  key(k: Key): boolean;
  describe?(): string;
  /** header (logo + title + clock) visible */
  header: boolean;
  /** the screen shows a hero backdrop (ImageViewer plane under a transparent page + overlay PNG) */
  backdrop?: boolean;
}

export interface ScreenParams { [k: string]: unknown }

interface Entry {
  screen: Screen;
  params: ScreenParams;
}

export const app = {
  platform: null as unknown as Platform,
  screens: {} as { [name: string]: Screen },
  stack: [] as Entry[],
  roots: {} as { [name: string]: HTMLElement },
  clockMin: -1,
  toastTimer: 0 as unknown as ReturnType<typeof setTimeout>,
  clockTimer: 0 as unknown as ReturnType<typeof setInterval>,
  video: false,
  /** bumped by rebuildUi(): every screen / overlay rebuilds its DOM (live language switch) */
  uiGen: 0,
};

export function uiGen(): number {
  return app.uiGen;
}

/** throw away the whole DOM (texts are baked into it) and rebuild the chrome; screens rebuild lazily */
export function rebuildUi(): void {
  const c = current();
  if (c) {
    try {
      c.leave();
    } catch (err) {
      reportError('leave ' + c.name, err);
    }
  }
  app.stack = [];
  app.uiGen++;
  app.roots = {};
  buildChrome();
}

export function register(s: Screen): void {
  app.screens[s.name] = s;
}

export function current(): Screen | null {
  return app.stack.length ? app.stack[app.stack.length - 1].screen : null;
}

function now(): number {
  return new Date().getTime();
}

/** the screen's root container (created on first use, hidden until the screen is shown) */
export function screenRoot(name: string): HTMLElement {
  let r = app.roots[name];
  if (!r) {
    r = mk(byId('scr')!, 'scr-' + name, 'scr', 0, 0, config.width, config.height);
    r.style.display = 'none';
    app.roots[name] = r;
  }
  return r;
}

// ---------------- perf marks ----------------

/** log how long `label` took to settle: Maple lays out + paints before it runs timers */
export function perfMark(label: string, t0?: number): void {
  const start = t0 || now();
  setTimeout(function () {
    log('perf', label + ': settled ' + (now() - start) + ' ms');
  }, 0);
}

// ---------------- screen stack ----------------

/** "dom N img M" for breadcrumbs / heartbeat */
export function domCounts(): string {
  let d = -1;
  let i = -1;
  try {
    d = document.getElementsByTagName('*').length;
    i = document.getElementsByTagName('img').length;
  } catch (err) {
    /* ignore */
  }
  return 'dom ' + d + ' img ' + i;
}

function show(e: Entry, restore: boolean): void {
  const t0 = now();
  const s = e.screen;
  crumb('screen ' + s.name + ' | ' + domCounts());
  setHeaderTitle('');
  disp(byId('hdr'), s.header);
  updateBase(s);
  try {
    s.enter(e.params, restore);
  } catch (err) {
    reportError('enter ' + s.name, err);
  }
  disp(app.roots[s.name] || null, true);
  app.platform.focusAnchor();
  log('screen', s.name + (restore ? ' (restore)' : '') + ' js ' + (now() - t0) + ' ms');
  perfMark('screen ' + s.name, t0);
}

function hideTop(): void {
  const c = current();
  if (!c) return;
  try {
    c.leave();
  } catch (err) {
    reportError('leave ' + c.name, err);
  }
  disp(app.roots[c.name] || null, false);
}

export function go(name: string, params?: ScreenParams): void {
  const s = app.screens[name];
  if (!s) return;
  hideTop();
  const e = { screen: s, params: params || {} };
  app.stack.push(e);
  show(e, false);
}

/** swap the top screen for another (player -> next episode's details: RETURN goes where the player
 *  would have gone) */
export function replace(name: string, params?: ScreenParams): void {
  const s = app.screens[name];
  if (!s) return;
  hideTop();
  app.stack.pop();
  const e = { screen: s, params: params || {} };
  app.stack.push(e);
  show(e, false);
}

/** the screen under the top one is `name` showing item `fromId`: it shows `toId` instead when
 *  it comes back (player -> previous / next episode: RETURN goes to that episode's details) */
export function retarget(name: string, fromId: string, toId: string): void {
  const e = app.stack[app.stack.length - 2];
  if (e && e.screen.name === name && e.params.id === fromId) e.params = { id: toId };
}

/** replace the whole stack (login -> home, logout -> login) */
export function reset(name: string, params?: ScreenParams): void {
  hideTop();
  app.stack = [];
  go(name, params);
}

export function back(): void {
  if (app.stack.length <= 1) {
    app.platform.exit();
    return;
  }
  hideTop();
  app.stack.pop();
  show(app.stack[app.stack.length - 1], true);
}

// ---------------- chrome ----------------

function pad(n: number): string {
  return (n < 10 ? '0' : '') + n;
}

/** header title (right part, before the clock); html=true: already escaped markup (key hints) */
export function setHeaderTitle(t: string, html?: boolean): void {
  setHtml(byId('hdr-title'), html ? t : esc(t));
}

function tickClock(): void {
  const d = new Date();
  if (d.getMinutes() === app.clockMin) return;
  app.clockMin = d.getMinutes();
  setText(byId('hdr-clock'), pad(d.getHours()) + ':' + pad(d.getMinutes()));
}

/** page skeleton inside #app (created once) */
export function buildChrome(): void {
  preloadUiPngs();
  const root = byId('app')!;
  buildOnce(root, // solid page colour (hidden while the ImageViewer / video plane must show through)
    '<div id="base" class="bg" style="left:0px;top:0px;width:960px;height:540px;z-index:0"></div>' +
    // backdrop overlay (left + bottom fade, top shade), only over the hardware backdrop
    '<img id="ov" src="' + IMG.b + 'ov-full.png" width="960" height="540" style="left:0px;top:0px;z-index:1;visibility:hidden">' +
    '<div id="scr" style="left:0px;top:0px;width:960px;height:540px;z-index:2"></div>' +
    '<div id="hdr" style="left:0px;top:0px;width:960px;height:60px;z-index:5">' +
    asset('logo', 32, 20, 28, 28) +
    '<div class="t s19 b c1" style="left:66px;top:24px;width:180px;height:26px"><span class="c2">Samsung</span>Maple<span class="ca">Fin</span></div>' +
    '<div id="hdr-title" class="t r s15 c2" style="left:300px;top:27px;width:500px;height:20px"></div>' +
    '<div id="hdr-clock" class="t r s22 c1" style="left:820px;top:22px;width:108px;height:28px"></div>' +
    '</div>' +
    '<div id="toast" style="left:180px;top:466px;width:600px;height:52px;z-index:40;visibility:hidden">' +
    asset('toast', 0, 0, 600, 52, 'toast-bg') +
    '<div id="toast-msg" class="t c s16 c1" style="left:24px;top:16px;width:552px;height:20px"></div></div>');
  app.clockMin = -1;
  tickClock();
  clearInterval(app.clockTimer);
  app.clockTimer = setInterval(tickClock, 10000);
}

/**
 * base layer for a screen: solid colour, or (hero screens with a working ImageViewer) transparent
 * page + overlay PNG over the hardware backdrop; video: both off
 */
function updateBase(s: Screen | null): void {
  const onPlane = !app.video && !!s && !!s.backdrop && ivEnabled();
  vis(byId('base'), !app.video && !onPlane);
  vis(byId('ov'), onPlane);
}

// ---------------- toast ----------------

export function toast(msg: string, kind?: 'error' | 'info', ms?: number): void {
  const bg = byId('toast-bg') as HTMLImageElement | null;
  const want = IMG.b + '' + (kind === 'error' ? 'toast-e' : 'toast') + '.png';
  setImg(bg, want);
  setText(byId('toast-msg'), msg);
  vis(byId('toast'), true);
  clearTimeout(app.toastTimer);
  app.toastTimer = setTimeout(hideToast, ms || 4000);
}

export function hideToast(): void {
  vis(byId('toast'), false);
}

export function errText(e: unknown): string {
  if (e && (e as Error).message) return (e as Error).message;
  return String(e);
}

export function reportError(where: string, e: unknown): void {
  log('error', where + ': ' + errText(e));
}

/** promise rejection handler: log + error toast */
export function fail(where: string): (e: unknown) => void {
  return function (e: unknown) {
    reportError(where, e);
    toast(t('error') + ': ' + errText(e), 'error', 6000);
  };
}

/** video mode: page transparent over the video plane, backdrop off */
export function setVideoMode(on: boolean): void {
  if (on) stopBackdropForVideo();
  else if (app.video) BD.videoEnd = now();
  app.video = on;
  updateBase(current());
  app.platform.player.setVisible(on);
  app.platform.screenSaver(!on);
}

// ---------------- hardware backdrop (ImageViewer) ----------------
// One call in flight (until the platform reports the image done or ivDoneTimeoutMs), at least
// ivMinGapMs between swaps, never within ivKeyQuietMs of a key press, only after focus rested.
// Timer-driven (no polling): every wait is one setTimeout. If the plugin fails, the session falls
// back to the plain dark page (no image).

const BD = {
  /** wanted url ('' = none) */
  url: '',
  /** url currently on the ImageViewer */
  shown: '',
  failed: false,
  busy: false,
  busySince: 0,
  lastSwap: 0,
  lastKey: 0,
  /** when video mode ended: the Player needs a while to release the plane (2 TV resets right after a failed Play + IV) */
  videoEnd: 0,
  /** the pending timer already waited for gap/quiet: proceed when it fires */
  waited: false,
  timer: 0 as unknown as ReturnType<typeof setTimeout>,
  doneTimer: 0 as unknown as ReturnType<typeof setTimeout>,
  swaps: 0,
  /** consecutive failures (2 -> off for the session) */
  fails: 0,
  /** the plane shows another item's image: clear it as soon as the rules allow */
  stale: false,
  staleTimer: 0 as unknown as ReturnType<typeof setTimeout>,
};

/**
 * the item changed and the plane still shows the previous item's picture: Stop + ClearScreen right
 * away (no key-quiet wait - it is a clear, not a load), but only when no call is in flight and the
 * min gap since the last call passed; otherwise as soon as that is true. The DOM never waits.
 */
function clearStale(): void {
  clearTimeout(BD.staleTimer);
  if (!ivEnabled() || !BD.shown || BD.shown === BD.url) {
    BD.stale = false;
    return;
  }
  BD.stale = true;
  if (BD.busy) return; // onBackdropDone / onDoneTimeout call again
  const wait = config.ivMinGapMs - (now() - BD.lastSwap);
  if (wait > 0) {
    BD.staleTimer = setTimeout(clearStale, wait);
    return;
  }
  log('backdrop', 'item changed: clearing the previous image');
  BD.stale = false;
  BD.shown = '';
  BD.lastSwap = now();
  app.platform.backdrop.hide();
}

function ivEnabled(): boolean {
  return !!config.useImageViewer && !BD.failed;
}

function arm(ms: number, waited: boolean): void {
  clearTimeout(BD.timer);
  BD.waited = waited;
  BD.timer = setTimeout(tick, ms);
}

/** main.handleKey: no swap within ivKeyQuietMs of a key; a pending swap is pushed back */
export function markKeyActivity(): void {
  BD.lastKey = now();
  if (ivEnabled() && BD.url !== BD.shown && !BD.busy) arm(Math.max(config.ivKeyQuietMs, config.ivMinGapMs - (now() - BD.lastSwap)), true);
}

function onBackdropFail(): void {
  BD.fails++;
  BD.busy = false;
  BD.shown = '';
  clearTimeout(BD.doneTimer);
  if (BD.fails >= 2) {
    log('backdrop', 'ImageViewer failed ' + BD.fails + 'x in a row -> plain background for this session');
    BD.failed = true;
    updateBase(current());
    return;
  }
  log('backdrop', 'ImageViewer failed (' + BD.fails + 'x), will retry on the next image');
}

function onBackdropDone(): void {
  if (!BD.busy) return;
  BD.busy = false;
  BD.fails = 0;
  clearTimeout(BD.doneTimer);
  log('backdrop', 'done after ' + (now() - BD.busySince) + ' ms');
  if (BD.stale) clearStale();
  if (BD.url !== BD.shown) arm(config.ivMinGapMs, true);
}

function onDoneTimeout(): void {
  if (!BD.busy) return;
  log('backdrop', 'no done event after ' + (now() - BD.busySince) + ' ms, continuing');
  BD.busy = false;
  if (BD.stale) clearStale();
  if (BD.url !== BD.shown) arm(0, false);
}

function tick(): void {
  if (!ivEnabled() || BD.url === BD.shown || BD.busy) return;
  if (!BD.waited) {
    const t = now();
    const wait = Math.max(config.ivMinGapMs - (t - BD.lastSwap), config.ivKeyQuietMs - (t - BD.lastKey), 5000 - (t - BD.videoEnd));
    if (wait > 0) {
      arm(wait, true);
      return;
    }
  }
  BD.waited = false;
  const url = BD.url;
  BD.shown = url;
  BD.lastSwap = now();
  if (!url) {
    app.platform.backdrop.hide();
    return;
  }
  BD.busy = true;
  BD.busySince = BD.lastSwap;
  BD.swaps++;
  clearTimeout(BD.doneTimer);
  BD.doneTimer = setTimeout(onDoneTimeout, config.ivDoneTimeoutMs);
  app.platform.backdrop.show(url, onBackdropFail, onBackdropDone);
}

/** request a backdrop after `restMs` without further requests (focus rest) */
export function wantBackdrop(url: string, restMs: number): void {
  BD.url = url;
  if (!ivEnabled()) return;
  clearStale();
  arm(restMs, false);
}

/** a new item is being loaded (details): drop the previous item's picture now, the new one follows */
export function backdropItemChanging(): void {
  BD.url = '';
  clearTimeout(BD.timer);
  clearStale();
}

export function hideBackdrop(): void {
  BD.url = '';
  if (BD.shown && ivEnabled()) arm(0, false);
  else clearTimeout(BD.timer);
}

/** before video playback: the ImageViewer must be off (shares the plane with the Player) */
export function stopBackdropForVideo(): void {
  clearTimeout(BD.timer);
  clearTimeout(BD.doneTimer);
  clearTimeout(BD.staleTimer);
  BD.stale = false;
  BD.url = '';
  if (BD.shown || BD.busy) {
    log('backdrop', 'Stop + ClearScreen for video' + (BD.busy ? ' (while busy)' : ''));
    BD.shown = '';
    BD.busy = false;
    app.platform.backdrop.hide();
  }
}

/** the hardware backdrop is in use (hero screens show the overlay instead of the solid page) */
export function backdropOnPlane(): boolean {
  return ivEnabled();
}

/** the picture on the hardware backdrop plane now ('' = none) */
export function backdropShown(): string {
  return BD.shown;
}

export function backdropState(): string {
  return (config.useImageViewer ? 'iv' : 'off') + (BD.busy ? ' busy' : '') + (BD.failed ? ' failed' : '') + (BD.url ? ' want' : '') +
    (BD.shown ? ' shown' : '') + ' swaps ' + BD.swaps;
}
