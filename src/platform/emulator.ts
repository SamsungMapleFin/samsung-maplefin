// check-css: skip (emulator only, never bundled for the TV)
// Desktop emulator of the TV platform: <video> behind the UI (mpegts.js for MPEG-TS),
// keyboard / on-screen remote as the TV remote, localStorage as storage.
// Emulates the TV key quirk: keys reach the app only through the focused key anchor
// (<a id="anchor" onkeydown="SamsungMapleFin.key(event)"> with content and a non-zero box).
import { log } from '../debug';
import type { Backdrop, Key, PlayHint, Platform, Player, PlayerEvents, Storage } from './types';

const noop = () => {};

// browser keyCode -> Key ; codes >= 1000 are remote-only buttons (on-screen remote)
const KEYMAP: { [code: number]: Key } = {
  38: 'up', 40: 'down', 37: 'left', 39: 'right', 13: 'enter', 8: 'back', 27: 'back',
  32: 'pause', 80: 'pause', 83: 'stop', 70: 'ff', 82: 'rw',
  112: 'red', 113: 'green', 114: 'yellow', 115: 'blue', 73: 'info', 84: 'tools',
  1001: 'play', 1002: 'exit',
};
for (let d = 0; d <= 9; d++) {
  KEYMAP[48 + d] = String(d) as Key;
  KEYMAP[96 + d] = String(d) as Key;
}
const CODE_OF: { [k: string]: number } = {};
for (const c in KEYMAP) if (CODE_OF[KEYMAP[c]] === undefined) CODE_OF[KEYMAP[c]] = Number(c);

const E = {
  keyCb: ((_k: Key) => false) as (k: Key) => boolean,
  ev: { onTime: noop, onDuration: noop, onBuffering: noop, onEnded: noop, onError: noop } as PlayerEvents,
  video: null as HTMLVideoElement | null,
  mpegts: null as { destroy(): void; unload(): void; detachMediaElement(): void } | null,
  wired: false,
  gen: 0,
};

function video(): HTMLVideoElement {
  if (!E.video) E.video = document.getElementById('emu-video') as HTMLVideoElement;
  const v = E.video;
  if (!E.wired) {
    E.wired = true;
    v.addEventListener('timeupdate', () => E.ev.onTime(Math.floor(v.currentTime * 1000)));
    v.addEventListener('durationchange', () => {
      if (isFinite(v.duration)) E.ev.onDuration(Math.floor(v.duration * 1000));
    });
    v.addEventListener('waiting', () => E.ev.onBuffering(true));
    v.addEventListener('playing', () => E.ev.onBuffering(false));
    v.addEventListener('ended', () => E.ev.onEnded());
    v.addEventListener('error', () => {
      if (!v.getAttribute('src') && !E.mpegts) return;
      const err = v.error;
      E.ev.onError('Błąd odtwarzania (emulator): ' + (err ? 'code ' + err.code + ' ' + (err.message || '') : '?'));
    });
  }
  return v;
}

function teardown(): void {
  const v = video();
  if (E.mpegts) {
    try {
      E.mpegts.unload();
      E.mpegts.detachMediaElement();
      E.mpegts.destroy();
    } catch (e) {
      /* ignore */
    }
    E.mpegts = null;
  }
  v.pause();
  v.removeAttribute('src');
  v.load();
}

function isTs(url: string, hint?: PlayHint): boolean {
  if (hint && hint.container) return /^(ts|mpegts|m2ts)$/i.test(hint.container);
  return /\.ts(\?|$)/i.test(url) || /stream\.ts/i.test(url);
}

const player: Player = {
  play(url: string, startSec: number, hint?: PlayHint) {
    backdrop.hide();
    teardown();
    const gen = ++E.gen;
    const v = video();
    let u = url;
    const hls = u.indexOf('|COMPONENT=HLS') >= 0;
    u = u.replace('|COMPONENT=HLS', '');
    log('emu', 'play ' + (hint && hint.container ? '[' + hint.container + '] ' : '') + u + (startSec ? ' @' + startSec + 's' : ''));
    E.ev.onBuffering(true);
    if (hls || /\.m3u8(\?|$)/i.test(u)) {
      if (v.canPlayType('application/vnd.apple.mpegurl')) {
        v.src = u;
        v.currentTime = startSec || 0;
        v.play().catch(noop);
      } else {
        log('emu', 'HLS not supported in emulator');
        setTimeout(() => E.ev.onError('HLS nie jest obsługiwane w emulatorze'), 0);
      }
      return;
    }
    if (isTs(u, hint)) {
      import('mpegts.js').then((m) => {
        if (gen !== E.gen) return;
        const mpegts = m.default;
        if (!mpegts.isSupported()) {
          E.ev.onError('mpegts.js: MSE niedostępne');
          return;
        }
        const p = mpegts.createPlayer({ type: 'mpegts', isLive: false, url: u }, { enableWorker: false, lazyLoad: false });
        p.on(mpegts.Events.ERROR, (type: string, detail: string) => E.ev.onError('mpegts.js: ' + type + ' ' + detail));
        p.attachMediaElement(v);
        p.load();
        E.mpegts = p;
        if (startSec) v.currentTime = startSec;
        const r = p.play() as unknown as Promise<void> | undefined;
        if (r && r.catch) r.catch(noop);
      });
      return;
    }
    v.src = u;
    if (startSec) v.currentTime = startSec;
    v.play().catch(noop);
  },
  pause() {
    video().pause();
  },
  resume() {
    video().play().catch(noop);
  },
  stop() {
    E.gen++;
    teardown();
  },
  jump(sec: number) {
    const v = video();
    v.currentTime = Math.max(0, v.currentTime + sec);
  },
  setEvents(ev: PlayerEvents) {
    E.ev = ev;
  },
  setVisible(on: boolean) {
    video().style.visibility = on ? 'visible' : 'hidden';
  },
};

// ImageViewer emulation: an <img> behind the transparent page (index.html #emu-iv)
const backdrop: Backdrop = {
  show(url: string, onFail: () => void, onDone: () => void) {
    const im = document.getElementById('emu-iv') as HTMLImageElement | null;
    if (!im) {
      onFail();
      return;
    }
    log('iv', 'emulated InitPlayer ' + url.substring(url.indexOf('/Items/'), url.indexOf('/Items/') + 50));
    im.onload = function () {
      log('iv', 'emulated OnRenderingComplete');
      onDone();
    };
    im.onerror = function () {
      im.style.visibility = 'hidden';
      onFail();
    };
    im.src = url;
    im.style.visibility = 'visible';
  },
  hide() {
    const im = document.getElementById('emu-iv') as HTMLImageElement | null;
    if (im) {
      im.style.visibility = 'hidden';
      im.removeAttribute('src');
    }
  },
};

const storage: Storage = {
  get(key: string) {
    try {
      return window.localStorage.getItem('smf.' + key);
    } catch (e) {
      return null;
    }
  },
  set(key: string, value: string | null) {
    try {
      if (value === null) window.localStorage.removeItem('smf.' + key);
      else window.localStorage.setItem('smf.' + key, value);
    } catch (e) {
      /* ignore */
    }
  },
};

function anchor(): HTMLAnchorElement | null {
  return document.getElementById('anchor') as HTMLAnchorElement | null;
}

export const emulator: Platform & { press(k: Key): void } = {
  name: 'emulator',
  nativeHls: false,
  onKey(cb) {
    E.keyCb = cb;
  },
  keyEvent(ev) {
    const key = KEYMAP[ev.keyCode];
    if (!key) return;
    if (ev.preventDefault) ev.preventDefault();
    const a = anchor();
    // TV quirk: an empty / zero-size anchor does not get keys at all
    if (!a || !a.innerHTML || !a.offsetWidth || !a.offsetHeight) {
      log('emu', 'key ' + key + ' DROPPED: key anchor is empty or has no box (the TV would freeze)');
      return;
    }
    E.keyCb(key);
  },
  /** on-screen remote button: same path as a real key on the focused anchor */
  press(k: Key) {
    const a = anchor();
    if (a && document.activeElement !== a) {
      log('emu', 'key ' + k + ' DROPPED: key anchor not focused (as on the TV); refocusing');
      a.focus();
      return;
    }
    const code = CODE_OF[k];
    if (code !== undefined) emulator.keyEvent({ keyCode: code });
  },
  focusAnchor() {
    const a = anchor();
    if (a) a.focus();
  },
  player: player,
  backdrop: backdrop,
  storage: storage,
  deviceId() {
    return '';
  },
  deviceName() {
    return 'SamsungMapleFin Emulator';
  },
  ready() {
    emulator.focusAnchor();
  },
  localIp() {
    return '';
  },
  uiLanguage() {
    return navigator.language || '';
  },
  screenSaver(on: boolean) {
    log('emu', 'screensaver ' + (on ? 'on' : 'off'));
  },
  textInput() {
    return false; // no IME in the browser: the app's on-screen keyboard is used
  },
  textInputClose() {},
  exit() {
    player.stop();
    log('emu', 'sendExitEvent() - the widget would close now');
    const s = document.getElementById('emu-exit');
    if (s) s.style.display = 'block';
  },
};
