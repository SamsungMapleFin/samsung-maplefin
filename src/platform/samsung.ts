// Real 2010 Samsung TV (Maple 5.1 / SpiderMonkey 1.6): widget API, TVKeyValue, native Player
// plugin, FileSystem storage, NNavi/Network plugins for the device id.
// Everything is created in createSamsung()/ready(), never at bundle load (SM1.6 smoke test).
import { config } from '../config';
import { crumb, log } from '../debug';
import { pickLang, t } from '../i18n';
import type { Backdrop, Key, PlayHint, Platform, Player, PlayerEvents, Storage, TextInputOpts } from './types';
import { buildOnce, setHtml } from '../ui/dom';

 
declare const Common: any;
declare const curWidget: any;
declare const FileSystem: any;
declare const IMEShell: any;

const noop = () => {};

// state lives on one module object (not in closures): see device notes
const T = {
  widget: null as any,
  tvKey: null as any,
  plugin: null as any,
  keyMap: {} as { [code: string]: Key },
  keyCb: ((_k: Key) => false) as (k: Key) => boolean,
  ev: { onTime: noop, onDuration: noop, onBuffering: noop, onEnded: noop, onError: noop } as PlayerEvents,
  active: false,
  cache: null as { [k: string]: string } | null,
  /** VOL+/VOL-/MUTE: never handled or blocked by the app */
  volumeCodes: {} as { [code: string]: boolean },
  /** Common.API.Plugin instance (volume keys, screensaver) */
  api: null as any,
  saver: '' as '' | 'on' | 'off',
  /** Play()/ResumePlay() was called and not Stop()ped yet */
  started: false,
  /** display aspect (w/h) of the current video from Jellyfin; 0 = ask the player */
  aspect: 0,
  /** last SetDisplayArea */
  area: null as { x: number; y: number; w: number; h: number } | null,
  /** pluginObjectAudio (volume fallback), created on first use */
  audio: null as any,
  volOsd: null as HTMLElement | null,
  volTimer: 0 as unknown as ReturnType<typeof setTimeout>,
};

/** the video picture letterboxed into the screen at its own aspect ratio (SetDisplayArea before
 *  Play() is ignored by the plugin: "m_pMedia is null", so this runs on OnStreamInfoReady) */
function fitVideo(): void {
  const p = T.plugin;
  if (!p) return;
  let ar = T.aspect;
  let src = 'jellyfin';
  if (!(ar > 0)) {
    src = 'player';
    try {
      const w = Number(p.GetVideoWidth());
      const h = Number(p.GetVideoHeight());
      if (w > 0 && h > 0) ar = w / h;
    } catch (e) {
      /* ignore */
    }
  }
  const W = config.width;
  const H = config.height;
  let x = 0;
  let y = 0;
  let w = W;
  let h = H;
  if (ar > 0.2 && ar < 5) {
    if (ar > W / H) {
      h = Math.round(W / ar);
      y = Math.floor((H - h) / 2);
    } else {
      w = Math.round(H * ar);
      x = Math.floor((W - w) / 2);
    }
  } else src = 'unknown';
  try {
    timed('SetDisplayArea', function () {
      return p.SetDisplayArea(x, y, w, h);
    });
    T.area = { x: x, y: y, w: w, h: h };
    log('player', 'display area ' + x + ',' + y + ' ' + w + 'x' + h + ' (aspect ' + (ar > 0 ? ar.toFixed(3) : '?') + ' from ' + src + ')');
  } catch (e) {
    log('player', 'SetDisplayArea EXC ' + e);
  }
}

function el(id: string): any {
  return document.getElementById(id);
}

// ---- player callbacks: the plugin calls them by global name ("JCPlayer.OnX") ----
const callbacks = {
  OnBufferingStart: function () {
    T.ev.onBuffering(true);
  },
  OnBufferingProgress: function () {
    /* percent, unused */
  },
  OnBufferingComplete: function () {
    T.ev.onBuffering(false);
  },
  OnCurrentPlayTime: function (ms: number) {
    T.ev.onTime(Number(ms) || 0);
  },
  OnStreamInfoReady: function () {
    fitVideo();
    let d = 0;
    try {
      d = Number(T.plugin.GetDuration()) || 0;
    } catch (e) {
      /* ignore */
    }
    T.ev.onDuration(d);
  },
  OnRenderingComplete: function () {
    T.active = false;
    T.ev.onEnded();
  },
  OnConnectionFailed: function () {
    T.active = false;
    T.ev.onError(t('networkError'), undefined, 'network');
  },
  OnNetworkDisconnected: function () {
    T.active = false;
    T.ev.onError(t('networkError'), undefined, 'network');
  },
  OnStreamNotFound: function () {
    T.active = false;
    T.ev.onError(t('noMedia'), undefined, 'notfound');
  },
  OnRenderError: function (code: number) {
    T.active = false;
    const what: { [c: string]: string } = { 1: 'containerNotSupported', 2: 'videoNotSupported', 3: 'audioNotSupported', 4: 'videoNotSupported' };
    T.ev.onError(t(what[String(code)] || 'playerError') + ' (' + code + ')', Number(code), 'render');
  },
};

const CB_NAMES = [
  'OnBufferingStart', 'OnBufferingProgress', 'OnBufferingComplete', 'OnCurrentPlayTime', 'OnStreamInfoReady',
  'OnRenderingComplete', 'OnConnectionFailed', 'OnNetworkDisconnected', 'OnStreamNotFound', 'OnRenderError',
];

/** native plugin calls block the JS engine (Play() of a not-yet-transcoded HLS stream: 35 s on the TV): time every one */
function timed<R>(what: string, fn: () => R): R {
  const t0 = new Date().getTime();
  crumb('player ' + what);
  const r = fn();
  const dt = new Date().getTime() - t0;
  if (dt > 300) log('player', 'native ' + what + ' blocked ' + dt + ' ms');
  return r;
}

const player: Player = {
  play(url: string, startSec: number, hint?: PlayHint) {
    const p = T.plugin;
    T.aspect = hint && hint.aspect ? hint.aspect : 0;
    if (!p) return T.ev.onError(t('playerError'));
    if (T.started) {
      try {
        timed('Stop (before Play)', function () {
          return p.Stop();
        });
      } catch (e) {
        /* ignore */
      }
    }
    backdrop.hide(); // ImageViewer and Player share the video plane
    T.active = true;
    T.started = true;
    try {
      p.SetDisplayArea(0, 0, config.width, config.height);
    } catch (e) {
      /* ignore */
    }
    const r = startSec > 0
      ? timed('ResumePlay', function () {
        return p.ResumePlay(url, Math.floor(startSec));
      })
      : timed('Play', function () {
        return p.Play(url);
      });
    enableVolumeKeys();
    if (r === -1 || r === '-1') {
      T.active = false;
      T.ev.onError(t('playerError') + ' (Play -1)', undefined, 'play');
    }
  },
  pause() {
    if (T.plugin) timed('Pause', function () {
      return T.plugin.Pause();
    });
  },
  resume() {
    if (T.plugin) timed('Resume', function () {
      return T.plugin.Resume();
    });
  },
  stop() {
    // Stop() also after OnRenderingComplete (next segment); never on a player that never started
    if (T.plugin && T.started) {
      try {
        timed('Stop', function () {
          return T.plugin.Stop();
        });
      } catch (e) {
        /* ignore */
      }
    }
    T.started = false;
    T.active = false;
  },
  jump(sec: number) {
    if (!T.plugin) return;
    if (sec > 0) timed('JumpForward', function () {
      return T.plugin.JumpForward(Math.round(sec));
    });
    else if (sec < 0) timed('JumpBackward', function () {
      return T.plugin.JumpBackward(Math.round(-sec));
    });
  },
  setEvents(ev: PlayerEvents) {
    T.ev = ev;
  },
  area() {
    return T.area;
  },
  setVisible() {
    // the plugin plane is always behind the page; the UI just goes transparent
  },
};

// ---- storage: FileSystem plugin, one JSON file, cached ----
function fsPath(): string {
  return curWidget.id + '/settings.json';
}

function loadFile(): { [k: string]: string } {
  const out: { [k: string]: string } = {};
  try {
    const fs = new FileSystem();
    const f = fs.openCommonFile(fsPath(), 'r');
    if (f) {
      const s = f.readAll();
      fs.closeCommonFile(f);
      if (s) {
        const o = JSON.parse(s);
        for (const k in o) if (typeof o[k] === 'string') out[k] = o[k];
      }
    }
  } catch (e) {
    /* no file yet */
  }
  return out;
}

function saveFile(data: { [k: string]: string }): void {
  try {
    const fs = new FileSystem();
    if (!fs.isValidCommonPath(curWidget.id)) fs.createCommonDir(curWidget.id);
    const f = fs.openCommonFile(fsPath(), 'w');
    f.writeLine(JSON.stringify(data));
    fs.closeCommonFile(f);
  } catch (e) {
    /* ignore */
  }
}

// ---- ImageViewer backdrop (video plane under the transparent page) ----
// config.useImageViewer (default on since 0.5.0; the 0.3.0 crash was measureText, not this). The
// <object> is created on first use. Every call and event is logged with a timestamp; the app
// (app.ts) serializes calls on onDone and falls back to a plain page on onFail.
const IV = {
  fail: null as (() => void) | null,
  done: null as (() => void) | null,
  shown: false,
  t0: 0,
  buffering: 0,
  obj: null as any,
  /** a previous call may still be in flight / failed: reset the plugin before the next InitPlayer */
  dirty: false,
};

function ivLog(what: string): void {
  log('iv', '+' + (new Date().getTime() - IV.t0) + ' ms ' + what);
}

function ivFinish(): void {
  IV.dirty = false;
  const d = IV.done;
  IV.done = null;
  if (d) d();
}

function ivFail(): void {
  IV.shown = false;
  IV.dirty = true; // next show(): Stop() + ClearScreen() first
  const f = IV.fail;
  IV.fail = null;
  IV.done = null;
  if (f) f();
}

const ivCallbacks = {
  OnRenderError: function (c: unknown) {
    ivLog('OnRenderError ' + c);
    ivFail();
  },
  OnStreamNotFound: function () {
    ivLog('OnStreamNotFound');
    ivFail();
  },
  OnConnectionFailed: function () {
    ivLog('OnConnectionFailed');
    ivFail();
  },
  OnBufferingStart: function () {
    ivLog('OnBufferingStart');
  },
  OnBufferingComplete: function () {
    IV.buffering++;
    ivLog('OnBufferingComplete #' + IV.buffering);
    if (IV.buffering >= 2) ivFinish(); // the 2nd one = decoded
  },
  OnRenderingComplete: function () {
    ivLog('OnRenderingComplete');
    ivFinish();
  },
};

function ivObject(): any {
  if (IV.obj) return IV.obj;
  const holder = document.createElement('div');
  buildOnce(holder, '<object id="pluginImageViewer" border=0 classid="clsid:SAMSUNG-INFOLINK-IMAGEVIEWER" style="position:absolute;left:0px;top:0px;width:960px;height:540px"></object>');
  document.body.insertBefore(holder, document.body.firstChild);
  const iv = el('pluginImageViewer');
  (window as any).JCIV = ivCallbacks;
  if (iv) for (const n in ivCallbacks) iv[n] = 'JCIV.' + n;
  IV.obj = iv;
  log('iv', 'ImageViewer object created: ' + (iv ? typeof iv.InitPlayer : 'none'));
  return iv;
}

const backdrop: Backdrop = {
  show(url: string, onFail: () => void, onDone: () => void) {
    IV.t0 = new Date().getTime();
    IV.fail = onFail;
    IV.done = onDone;
    IV.buffering = 0;
    const iv = ivObject();
    if (!iv || typeof iv.InitPlayer === 'undefined') {
      ivFail();
      return;
    }
    try {
      if (IV.dirty) {
        crumb('iv Stop+Clear');
        iv.Stop();
        iv.ClearScreen();
        ivLog('Stop() + ClearScreen() (after error / unfinished call)');
      } else if (IV.shown) {
        crumb('iv Stop');
        iv.Stop();
        ivLog('Stop()');
      }
      IV.dirty = true; // until done
      // the ImageViewer picks the decoder from the URL extension: Jellyfin image URLs have none
      if (!/\.(jpe?g|png|gif|bmp)$/i.test(url)) url += (url.indexOf('?') >= 0 ? '&' : '?') + 'x=.jpg';
      crumb('iv InitPlayer');
      const r = iv.InitPlayer(url);
      ivLog('InitPlayer -> ' + r + ' ' + url.substring(url.indexOf('/Items/'), url.indexOf('/Items/') + 60));
      if (r === -1 || r === '-1') {
        ivFail();
        return;
      }
      iv.SetDisplayArea(0, 0, config.width, config.height);
      crumb('iv ShowImage');
      const r2 = iv.ShowImage();
      ivLog('ShowImage -> ' + r2);
      IV.shown = true;
    } catch (e) {
      ivLog('EXC ' + e);
      ivFail();
    }
  },
  hide() {
    const iv = IV.obj;
    if (!iv || (!IV.shown && !IV.dirty)) return;
    IV.shown = false;
    IV.dirty = false;
    IV.t0 = new Date().getTime();
    try {
      crumb('iv hide Stop+Clear');
      iv.Stop();
      iv.ClearScreen();
      ivLog('Stop() + ClearScreen()');
    } catch (e) {
      ivLog('hide EXC ' + e);
    }
  },
};

const storage: Storage = {
  get(key: string) {
    if (!T.cache) T.cache = loadFile();
    return T.cache.hasOwnProperty(key) ? T.cache[key] : null;
  },
  set(key: string, value: string | null) {
    if (!T.cache) T.cache = loadFile();
    if (value === null) delete T.cache[key];
    else T.cache[key] = value;
    saveFile(T.cache);
  },
};

function buildKeyMap(): void {
  const k = T.tvKey;
  if (!k) return;
  const pairs: [string, Key][] = [
    ['KEY_UP', 'up'], ['KEY_DOWN', 'down'], ['KEY_LEFT', 'left'], ['KEY_RIGHT', 'right'], ['KEY_ENTER', 'enter'],
    ['KEY_RETURN', 'back'], ['KEY_EXIT', 'exit'], ['KEY_PLAY', 'play'], ['KEY_PAUSE', 'pause'], ['KEY_STOP', 'stop'],
    ['KEY_FF', 'ff'], ['KEY_RW', 'rw'], ['KEY_RED', 'red'], ['KEY_GREEN', 'green'], ['KEY_YELLOW', 'yellow'],
    ['KEY_BLUE', 'blue'], ['KEY_INFO', 'info'], ['KEY_TOOLS', 'tools'],
    ['KEY_0', '0'], ['KEY_1', '1'], ['KEY_2', '2'], ['KEY_3', '3'], ['KEY_4', '4'],
    ['KEY_5', '5'], ['KEY_6', '6'], ['KEY_7', '7'], ['KEY_8', '8'], ['KEY_9', '9'],
  ];
  for (let i = 0; i < pairs.length; i++) {
    const code = k[pairs[i][0]];
    if (code !== undefined && code !== null) T.keyMap[String(code)] = pairs[i][1];
  }
  if (k.KEY_PANEL_ENTER !== undefined) T.keyMap[String(k.KEY_PANEL_ENTER)] = 'enter';
}

// Volume keys: give VOL+/VOL-/MUTE back to the TV (like the old Orsay client) and show the TV's
// volume banner. Codes are not in the dumped TVKeyValue.js (garbled) -> Orsay defaults 7/11/27.
// The widget manager handles sendReadyEvent() asynchronously and then registers the full-widget
// key set (Plugin.js registFullWidgetKey: VOL+/VOL-/MUTE included) -> an unregister done in the same
// tick as sendReadyEvent is undone and the volume keys go dead (0.5.25 regression: the old loader
// sent ready seconds before the app unregistered). So: unregister now and again later.
const VOL_REASSERT_MS = [400, 1500, 4000];

function enableVolumeKeysLater(): void {
  for (let i = 0; i < VOL_REASSERT_MS.length; i++) {
    setTimeout(function () {
      enableVolumeKeys();
    }, VOL_REASSERT_MS[i]);
  }
}

function enableVolumeKeys(): void {
  const k = T.tvKey || {};
  const codes = [k.KEY_VOL_UP || 7, k.KEY_VOL_DOWN || 11, k.KEY_MUTE || 27];
  try {
    const plugin = T.api || new Common.API.Plugin();
    T.api = plugin;
    for (let i = 0; i < codes.length; i++) plugin.unregistKey(codes[i]);
    try {
      plugin.SetBannerState(1);
    } catch (e) {
      el('pluginObjectNNavi').SetBannerState(1);
    }
  } catch (e) {
    // Plugin.js missing (TVMW.UnregisterKey needs internal plugin key codes, only Plugin.js knows
    // the mapping): at least show the volume banner
    try {
      el('pluginObjectNNavi').SetBannerState(1);
    } catch (e2) {
      /* ignore */
    }
  }
  for (let n = 0; n < codes.length; n++) T.volumeCodes[String(codes[n])] = true;
}

function audioObject(): any {
  if (T.audio) return T.audio;
  let a = el('pluginObjectAudio');
  if (!a) {
    const holder = document.createElement('div');
    buildOnce(holder, '<object id="pluginObjectAudio" border=0 classid="clsid:SAMSUNG-INFOLINK-AUDIO" style="position:absolute;left:0px;top:0px;width:0px;height:0px"></object>');
    document.body.appendChild(holder);
    a = el('pluginObjectAudio');
  }
  T.audio = a;
  return a;
}

/** volume key delivered to the page: change the volume through the Audio plugin + small OSD */
function volumeKey(code: number): void {
  const k = T.tvKey || {};
  const up = code === (k.KEY_VOL_UP || 7);
  const down = code === (k.KEY_VOL_DOWN || 11);
  let vol = -1;
  let muted = false;
  try {
    const a = audioObject();
    if (up || down) {
      // PL_AUDIO_VOLUME_KEY_UP 0 / _DOWN 1; changing the volume also ends a mute
      try {
        if (Number(a.GetUserMute()) === 1) a.SetUserMute(0);
      } catch (e) {
        /* ignore */
      }
      a.SetVolumeWithKey(up ? 0 : 1);
    } else {
      muted = Number(a.GetUserMute()) !== 1;
      a.SetUserMute(muted ? 1 : 0);
    }
    vol = Number(a.GetVolume());
  } catch (e) {
    log('tv', 'volume key ' + code + ' EXC ' + e);
  }
  log('tv', 'volume key ' + code + ' handled by the app -> ' + (muted ? 'mute' : vol));
  volumeOsd(vol, muted);
  // try to give the volume keys back to the TV (native banner) for the next press
  if (T.api) {
    try {
      T.api.unregistKey(code);
    } catch (e) {
      /* ignore */
    }
  }
}

function volumeOsd(vol: number, muted: boolean): void {
  let o = T.volOsd;
  if (!o) {
    o = document.createElement('div');
    o.className = 'volosd';
    (el('app') || document.body).appendChild(o);
    T.volOsd = o;
  }
  const v = Math.max(0, Math.min(100, vol));
  setHtml(o, muted
    ? '<div class="t s18 b c1" style="left:16px;top:0px;width:268px;height:44px;line-height:44px">' + t('mute') + '</div>'
    : '<div class="volbar" style="left:16px;top:19px;width:220px;height:6px"></div>' +
      '<div class="volfill" style="left:16px;top:19px;width:' + Math.round((220 * v) / 100) + 'px;height:6px"></div>' +
      '<div class="t s18 b c1" style="left:244px;top:0px;width:44px;height:44px;line-height:44px">' + (vol >= 0 ? String(vol) : '?') + '</div>');
  o.style.visibility = 'visible';
  clearTimeout(T.volTimer);
  T.volTimer = setTimeout(function () {
    if (T.volOsd) T.volOsd.style.visibility = 'hidden';
  }, 2000);
}

// ---- native IME (Common/IME/ime2.js + IMEShell), loaded on first use ----
// ime2.js builds its keypad DOM + the IME plugin objects when it loads, so it is only pulled in when
// a text field is edited. One hidden <input> per type (text / password); IMEShell is re-created
// per edit (documented as allowed: it rebinds the input's handlers). Any failure -> onUnavailable
// (the app shows its own on-screen keyboard).
const IME = {
  state: '' as '' | 'loading' | 'ready' | 'failed',
  waiting: null as TextInputOpts | null,
  active: null as TextInputOpts | null,
  input: null as any,
  timer: 0 as unknown as ReturnType<typeof setTimeout>,
};

function imeInput(password: boolean): any {
  const id = password ? 'jcime-p' : 'jcime-t';
  let i = el(id);
  if (!i) {
    i = document.createElement('input');
    i.id = id;
    i.type = password ? 'password' : 'text';
    i.className = 'imein';
    i.setAttribute('maxlength', '64');
    document.body.appendChild(i);
  }
  return i;
}

function imeLoaded(): void {
  clearTimeout(IME.timer);
  if (IME.state !== 'loading') return;
  IME.state = typeof IMEShell === 'undefined' ? 'failed' : 'ready';
  log('ime', 'ime2.js ' + (IME.state === 'ready' ? 'loaded' : 'loaded but no IMEShell'));
  const o = IME.waiting;
  IME.waiting = null;
  if (o) imeStart(o);
}

function imeLoadFailed(): void {
  if (IME.state !== 'loading') return;
  IME.state = 'failed';
  log('ime', 'ime2.js did not load');
  const o = IME.waiting;
  IME.waiting = null;
  if (o) o.onUnavailable();
}

function imeFinish(): void {
  const i = IME.input;
  IME.active = null;
  try {
    if (i) {
      i.blur();
      i.style.visibility = 'hidden';
    }
    const g = (window as any)._g_ime;
    if (g && g.deinit) g.deinit();
  } catch (e) {
    log('ime', 'close EXC ' + e);
  }
  samsung.focusAnchor();
}

function imeStart(o: TextInputOpts): void {
  if (IME.state === 'failed') {
    o.onUnavailable();
    return;
  }
  try {
    const i = imeInput(o.password);
    IME.input = i;
    IME.active = o;
    const st = i.style;
    st.left = o.x + 'px';
    st.top = o.y + 'px';
    st.width = o.w + 'px';
    st.height = o.h + 'px';
    st.visibility = 'visible';
    i.value = o.value || '';
    const retCode = T.tvKey ? T.tvKey.KEY_RETURN : 88;
    const exitCode = T.tvKey ? T.tvKey.KEY_EXIT : 45;
    crumb('ime IMEShell');
     
    new IMEShell(i.id, function (ime: any) {
      try {
        if (ime.setKeypadPos) ime.setKeypadPos(o.x + o.w + 16 > 690 ? 690 : o.x + o.w + 16, o.y < 80 ? o.y : 80);
        if (ime.setString && o.value) ime.setString(o.value);
        ime.setEnterFunc(function (v: unknown) {
          const val = typeof v === 'string' ? v : String(i.value || '');
          const cur = IME.active;
          imeFinish();
          if (cur) cur.onDone(val);
        });
        const cancel = function () {
          try {
            T.widget.blockNavigation((window as any).event);
          } catch (e) {
            /* ignore */
          }
          const cur = IME.active;
          imeFinish();
          if (cur) cur.onCancel();
          return false;
        };
        ime.setKeyFunc(retCode, cancel);
        ime.setKeyFunc(exitCode, cancel);
        i.focus();
        log('ime', 'IMEShell ready (' + (o.password ? 'password' : 'text') + ')');
      } catch (e) {
        log('ime', 'setup EXC ' + e);
        imeFinish();
        IME.state = 'failed';
        o.onUnavailable();
      }
    });
  } catch (e) {
    log('ime', 'IMEShell EXC ' + e);
    IME.active = null;
    IME.state = 'failed';
    samsung.focusAnchor();
    o.onUnavailable();
  }
}

function textInput(o: TextInputOpts): boolean {
  if (!config.useIme) return false;
  if (IME.state === 'ready' || IME.state === 'failed') {
    setTimeout(function () {
      imeStart(o);
    }, 0);
    return true;
  }
  IME.waiting = o;
  if (IME.state === 'loading') return true;
  IME.state = 'loading';
  crumb('ime load ime2.js');
  try {
    const sc = document.createElement('script');
    sc.type = 'text/javascript';
    (sc as any).onload = imeLoaded;
    (sc as any).onerror = imeLoadFailed;
    // eslint-disable-next-line no-restricted-syntax -- a <script> element, not an image
    sc.src = '$MANAGER_WIDGET/Common/IME/ime2.js';
    document.getElementsByTagName('head')[0].appendChild(sc);
  } catch (e) {
    log('ime', 'script EXC ' + e);
  }
  IME.timer = setTimeout(imeLoadFailed, config.imeLoadTimeoutMs);
  return true;
}

function screenSaver(on: boolean): void {
  const want = on ? 'on' : 'off';
  if (T.saver === want) return;
  T.saver = want;
  try {
    if (!T.api) T.api = new Common.API.Plugin();
    if (on) T.api.setOnScreenSaver();
    else T.api.setOffScreenSaver();
    log('tv', 'screensaver ' + want);
  } catch (e) {
    log('tv', 'screensaver ' + want + ' EXC ' + e);
  }
}

export const samsung: Platform = {
  name: 'samsung',
  nativeHls: true,
  onKey(cb) {
    T.keyCb = cb;
  },
  keyEvent(ev) {
    // VOL+/VOL-/MUTE normally never reach the page (unregistered: the TV handles them). When one
    // does arrive (the TV gave the key back to the widget), the app changes the volume itself.
    if (T.volumeCodes[String(ev.keyCode)]) {
      volumeKey(Number(ev.keyCode));
      return;
    }
    const key = T.keyMap[String(ev.keyCode)];
    if (!key) return;
    const handled = T.keyCb(key);
    // RETURN / EXIT must be blocked or the TV leaves the widget
    if ((handled && key === 'back') || key === 'exit') {
      try {
        T.widget.blockNavigation(ev);
      } catch (e) {
        /* ignore */
      }
    }
  },
  focusAnchor() {
    const a = el('anchor');
    if (a) a.focus();
  },
  player: player,
  backdrop: backdrop,
  storage: storage,
  deviceId() {
    try {
      const mac = el('pluginObjectNetwork').GetMAC(1);
      const duid = el('pluginObjectNNavi').GetDUID(mac);
      if (duid && String(duid).length > 4) return String(duid);
    } catch (e) {
      /* fall back to a random id kept in settings */
    }
    return '';
  },
  deviceName() {
    return 'Samsung LE37C650';
  },
  ready() {
    T.widget = new Common.API.Widget();
    T.tvKey = new Common.API.TVKeyValue();
    buildKeyMap();
    T.plugin = el('pluginPlayer');
    (window as any).JCPlayer = callbacks;
    if (T.plugin) {
      for (let i = 0; i < CB_NAMES.length; i++) T.plugin[CB_NAMES[i]] = 'JCPlayer.' + CB_NAMES[i];
      try {
        T.plugin.SetTotalBufferSize(config.playerBufferBytes);
      } catch (e) {
        /* ignore */
      }
    }
    T.widget.sendReadyEvent();
    enableVolumeKeys();
    enableVolumeKeysLater();
    samsung.focusAnchor();
  },
  screenSaver: screenSaver,
  localIp() {
    const raw: string[] = [];
    let ip = '';
    try {
      const n = el('pluginObjectNetwork');
      for (let t = 1; t >= 0 && !ip; t--) {
        let v: unknown = '';
        try {
          v = n.GetIP(t);
        } catch (e) {
          v = 'EXC ' + e;
        }
        raw.push('GetIP(' + t + ')=' + v);
        if (/^\d+\.\d+\.\d+\.\d+$/.test(String(v)) && String(v) !== '0.0.0.0') ip = String(v);
      }
    } catch (e) {
      raw.push('EXC ' + e);
    }
    log('net', 'local ip: ' + (ip || '?') + ' (' + raw.join(', ') + ')');
    return ip;
  },
  uiLanguage() {
    // the widget manager passes ?lang=xx in the widget URL (ime2.js reads it the same way)
    const out: string[] = [];
    try {
      const m = /[?&]lang=([^&#]*)/.exec(String(window.location.search || ''));
      if (m) out.push('url ' + decodeURIComponent(m[1]));
    } catch (e) {
      /* ignore */
    }
    let tv = '';
    try {
      const tvmw = el('pluginObjectTVMW');
      if (tvmw && typeof tvmw.GetLanguage !== 'undefined') {
        tv = String(tvmw.GetLanguage());
        out.push('TVMW.GetLanguage ' + tv);
      }
    } catch (e) {
      out.push('TVMW EXC ' + e);
    }
    log('lang', 'raw: ' + (out.join(', ') || 'none') + (tv ? ' -> TV menu language ' + tv + ' = ' + pickLang(tv) : ''));
    const m2 = /^url (.*)$/.exec(out[0] || '');
    return m2 ? m2[1] : tv;
  },
  textInput: textInput,
  textInputClose() {
    if (IME.active) imeFinish();
    IME.waiting = null;
  },
  exit() {
    try {
      player.stop();
    } catch (e) {
      /* ignore */
    }
    T.widget.sendExitEvent();
  },
};
