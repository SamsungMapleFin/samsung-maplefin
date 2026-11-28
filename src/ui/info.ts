// Info / settings overlay (blue key D): server, user, device, server plugin, version + settings
// (stream mode, hardware backdrop, TV keyboard, logout). Focus = class swap of two rows.
import { app, current, go, rebuildUi, reset, uiGen } from '../app';
import { openPlayInfo } from './playinfo';
import { IMG, config, STREAM_PREFS } from '../config';
import { log, recentLines } from '../debug';
import { activeMode, streamEnv } from '../jellyfin/stream';
import type { Key } from '../platform/types';
import { SUB_METHODS, getStore, isLoggedIn, saveSettings, setStore, settings } from '../settings';
import { asset, byId, div, esc, mk, setClass, setHtml, vis } from './dom';
import { GLYPHS, LANGS, langName, loadLang, t, uiLang } from '../i18n';
import { type PickItem, openPicker } from './picker';
import { logout } from './home';

const PX = 160;
const PY = 30;
const SET_Y = 184;
const PANEL_H = 480;

const I = { open: false, made: false, root: null as HTMLElement | null, idx: 0, logoutArmed: 0, uiGen: -1 };

const ITEMS = ['lang', 'transcode', 'subs', 'iv', 'mode', 'server', 'logs', 'logout'];

export function infoOpen(): boolean {
  return I.open;
}

function yesNo(b: boolean): string {
  return b ? t('yes') : t('no');
}

/** the language setting: 'auto' or a shipped code; applies on the next app start (marked with ↻) */
function langText(): string {
  const v = settings.lang;
  const now = uiLang();
  const name = v === 'auto' ? t('auto') + ' (' + langName(now) + ')' : langName(v);
  return t('displayLanguage') + ': ' + name;
}

function label(id: string): string {
  if (id === 'lang') return langText();
  if (id === 'mode') return modeText();
  if (id === 'subs') return t('burnSubtitles') + ': ' + (settings.subMethod === 'text' ? t('no') : settings.subMethod === 'auto' ? t('auto') : t('yes'));
  if (id === 'transcode') return t('transcoding') + ': ' + yesNo(settings.videoTranscode);
  if (id === 'iv') return t('backdrops') + ': ' + yesNo(config.useImageViewer);
  if (id === 'server') return t('changeServer');
  if (id === 'logs') return t('logs');
  return t('signOut') + (I.logoutArmed ? ' ?' : '');
}

/** stream modes are technical names (not translated) */
const MODE_NAMES: { [m: string]: string } = {
  plugin: 'plugin (native HLS)',
  segments: 'segments',
};

function modeText(): string {
  const active = activeMode();
  if (settings.streamMode === 'auto') return t('streamType') + ': ' + t('auto') + ' \u2192 ' + (MODE_NAMES[active] || active);
  const autoWould = streamEnv.plugin && streamEnv.nativeHls ? 'plugin' : 'segments';
  return t('streamType') + ': ' + (MODE_NAMES[active] || active) + ' (!' + (autoWould !== active ? ', ' + t('auto') + ': ' + (MODE_NAMES[autoWould] || autoWould) : '') + ')';
}

function make(): void {
  if (I.made && I.uiGen === uiGen()) return;
  I.uiGen = uiGen();
  I.made = true;
  const r = mk(byId('app')!, 'info', '', PX, PY, 640, PANEL_H);
  r.style.zIndex = '36'; // above the focus ring (30)
  r.style.visibility = 'hidden';
  I.root = r;
}

/** " (server)" when the self-update shell runs the copy from the server plugin */
function shellSource(): string {
  const sh = (window as unknown as { SamsungMapleFinShell?: { source?: string; bundled?: string } }).SamsungMapleFinShell;
  if (!sh || !sh.source) return '';
  return sh.source === 'server' ? '  (' + t('server') + '; widget ' + (sh.bundled || '?') + ')' : '';
}

function render(): void {
  const plugin = streamEnv.plugin === null ? '?' : streamEnv.plugin ? t('yes') : t('no');
  const rows: [string, string][] = [
    [t('server'), settings.server],
    [t('user'), settings.userName || '-'],
    ['Device ID', settings.deviceId],
    [t('plugins') + ': SamsungMapleFin', plugin + (streamEnv.plugin ? ' (' + streamEnv.pluginBase + ')' : '')],
    [t('version'), config.clientName + ' ' + config.version + shellSource()],
  ];
  let h = asset('panel-tall', 0, 0, 640, PANEL_H) + div('t s22 b c1', 40, 24, 560, 28, esc(t('settings')));
  for (let i = 0; i < rows.length; i++) {
    h += div('t s14 c2', 40, 64 + i * 22, 180, 20, esc(rows[i][0])) + div('t s14 c1', 220, 64 + i * 22, 380, 20, esc(rows[i][1]));
  }
  h += div('line', 40, SET_Y - 8, 560, 1, '');
  for (let j = 0; j < ITEMS.length; j++) {
    h += '<div id="inf' + j + '" class="' + (j === I.idx ? 'srowf' : 'srow') + '" style="left:40px;top:' + (SET_Y + j * 36) + 'px;width:560px;height:36px">' +
      '<div class="t" style="left:16px;top:0px;width:530px;height:36px">' + esc(label(ITEMS[j])) + '</div></div>';
  }
  setHtml(I.root, h);
}

function setRow(j: number): void {
  const el = byId('inf' + j);
  setClass(el, j === I.idx ? 'srowf' : 'srow');
  const inner = el ? (el.firstChild as HTMLElement | null) : null;
  if (inner) inner.innerHTML = esc(label(ITEMS[j]));
}

export function toggleInfo(): void {
  make();
  I.open = !I.open;
  if (I.open) {
    I.idx = 0;
    I.logoutArmed = 0;
    render();
  }
  vis(I.root, I.open);
  if (!I.open) app.platform.focusAnchor();
}

function persistFlag(k: string, v: boolean): void {
  let o: { [k: string]: unknown } = {};
  try {
    o = JSON.parse(getStore('flags') || '{}');
  } catch (e) {
    o = {};
  }
  o[k] = v;
  setStore('flags', JSON.stringify(o));
}

/** language picker: Auto (detected) + every shipped language by its native name */
function pickLanguage(): void {
  const items: PickItem[] = [{ label: t('auto') + ' (' + langName(settings.langAuto) + ')', value: 'auto' }, { label: 'English', value: 'en' }];
  const named: PickItem[] = [];
  for (let i = 0; i < LANGS.length; i++) {
    const g = GLYPHS[LANGS[i]];
    // scripts the TV font cannot draw: listed, but they fall back to English
    named.push({ label: langName(LANGS[i]) + (g !== undefined && g < 90 ? '  (English)' : ''), value: LANGS[i] });
  }
  named.sort((a, b) => (a.label < b.label ? -1 : a.label > b.label ? 1 : 0));
  openPicker(t('displayLanguage'), items.concat(named), settings.lang, function (v: string) {
    settings.lang = v;
    saveSettings();
    const code = v === 'auto' ? settings.langAuto : v;
    log('settings', 'lang=' + v + ' -> ' + code + ': switching live');
    // live switch: load the language file, then rebuild every screen / overlay with the new texts
    loadLang(code, IMG.b.replace(/img\/$/, ''), function () {
      if (I.open) toggleInfo();
      rebuildUi();
      reset(isLoggedIn() ? 'home' : settings.server ? 'login' : 'server');
    });
  });
}

function activate(): void {
  const id = ITEMS[I.idx];
  if (id === 'server') {
    toggleInfo();
    go('server');
    return;
  } else if (id === 'logs') {
    toggleInfo();
    openPlayInfo({
      title: t('logs'),
      rows: function () {
        const l = recentLines();
        const out: [string, string][] = [];
        for (let i = Math.max(0, l.length - 20); i < l.length; i++) out.push([l[i].substring(0, 8), l[i].substring(9)]);
        return out;
      },
    });
    return;
  } else if (id === 'lang') {
    pickLanguage();
    return;
  } else if (id === 'mode') {
    const i = STREAM_PREFS.indexOf(settings.streamMode);
    settings.streamMode = STREAM_PREFS[(i + 1) % STREAM_PREFS.length];
    saveSettings();
    log('settings', 'streamMode=' + settings.streamMode + ' (active ' + activeMode() + ')');
  } else if (id === 'transcode') {
    settings.videoTranscode = !settings.videoTranscode;
    saveSettings();
    log('settings', 'videoTranscode=' + settings.videoTranscode + ' (next playback start)');
  } else if (id === 'subs') {
    const k = SUB_METHODS.indexOf(settings.subMethod);
    settings.subMethod = SUB_METHODS[(k + 1) % SUB_METHODS.length];
    saveSettings();
    log('settings', 'subMethod=' + settings.subMethod + ' (next playback start)');
  } else if (id === 'iv') {
    config.useImageViewer = !config.useImageViewer;
    persistFlag('useImageViewer', config.useImageViewer);
    log('settings', 'useImageViewer=' + config.useImageViewer + ' (applies after restart)');
  } else if (id === 'logout') {
    if (I.logoutArmed) {
      toggleInfo();
      const s = current();
      if (s && s.name !== 'login') logout();
      return;
    }
    I.logoutArmed = 1;
  }
  setRow(I.idx);
}

/** keys while the overlay is open; everything is swallowed */
export function infoKey(k: Key): boolean {
  if (k === 'up' || k === 'down') {
    const n = I.idx + (k === 'up' ? -1 : 1);
    if (n >= 0 && n < ITEMS.length) {
      const o = I.idx;
      I.idx = n;
      if (I.logoutArmed) I.logoutArmed = 0;
      setRow(o);
      setRow(n);
    }
  } else if (k === 'enter') activate();
  else if (k === 'yellow') {
    const o = I.idx;
    I.idx = 0;
    setRow(o);
    activate();
  } else if (k === 'blue' || k === 'back' || k === 'info' || k === 'exit') toggleInfo();
  return true;
}
