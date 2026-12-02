// Info / settings overlay (blue key D): server, user, device, server plugin, version + settings
// (stream mode, hardware backdrop, TV keyboard, logout). Focus = class swap of two rows.
import { app, current, go, rebuildUi, reset, uiGen } from '../app';
import { openPlayInfo } from './playinfo';
import { IMG, config, STREAM_PREFS } from '../config';
import { log, recentLines } from '../debug';
import { activeMode, streamEnv } from '../jellyfin/stream';
import type { Key } from '../platform/types';
import { BITRATES, SEEK_PICTURES, bitrateText, SEGMENT_ACTIONS, SEGMENT_TYPES, SUB_METHODS, SUB_SIZES, getStore, isLoggedIn, saveSettings, setStore, settings } from '../settings';
import { asset, byId, div, esc, mk, setClass, setHtml, vis } from './dom';
import { GLYPHS, LANGS, langName, loadLang, t, uiLang } from '../i18n';
import { type PickItem, openPicker } from './picker';
import { logout } from './home';
import { segmentActionName, segmentTypeName } from '../jellyfin/mediasegments';
import { subClass, subSizeName, subsHooks } from './subs';

const PX = 160;
const PY = 5;
const SET_Y = 162;
const PANEL_H = 530;

const I = { open: false, made: false, root: null as HTMLElement | null, prev: null as HTMLElement | null, idx: 0, first: 0, logoutArmed: 0, uiGen: -1, sec: '' };
/** per visible row: name + whether it has a value (setRow rebuilds a row only when this changes) */
let SHAPE: { [j: number]: string } = {};

/** the settings, grouped: the first page lists the sections, OK opens one, RETURN goes back */
const SECTIONS: { [id: string]: string[] } = {
  general: ['lang', 'iv'],
  playback: ['quality', 'transcode', 'audio', 'seekpic', 'autonext', 'segments', 'mode'],
  subtitles: ['subs', 'subsize', 'subbox'],
  account: ['server', 'logs', 'logout'],
};
const TOP = ['general', 'playback', 'subtitles', 'account'];
/** rows of the page shown (TOP or one section) */
let ITEMS: string[] = TOP;
/** section page: rows from this y (no server / user block) */
const SEC_Y = 70;
/** rows visible at once (the list scrolls by one row when the focus leaves them) */
const VISIBLE = 10;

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

function sectionName(id: string): string {
  if (id === 'general') return t('general');
  if (id === 'playback') return t('playbackHeader');
  if (id === 'subtitles') return t('subtitles');
  return t('server');
}

function label(id: string): string {
  if (SECTIONS[id]) return sectionName(id);
  if (id === 'lang') return langText();
  if (id === 'mode') return modeText();
  if (id === 'subs') return t('burnSubtitles') + ': ' + (settings.subMethod === 'text' ? t('no') : settings.subMethod === 'auto' ? t('auto') : t('yes'));
  if (id === 'subsize') return t('textSize') + ': ' + subSizeName();
  if (id === 'subbox') return t('textBackground') + ': ' + (settings.subBox ? t('default') : t('none'));
  if (id === 'segments') return t('segActions');
  if (id === 'audio') return t('audioChannels') + ': ' + (settings.audio51 ? '5.1 (AC3)' : '2.0');
  if (id === 'seekpic') return t('seekPicture') + ': ' + seekPictureName(settings.seekPicture);
  if (id === 'autonext') return t('autoNext') + ': ' + yesNo(settings.autoNext);
  if (id === 'quality') return t('quality') + ': ' + bitrateText(settings.maxBitrateMbps);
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
  // subtitle sample where the player draws subtitles (same box, same class), over the screen below
  const p = mk(byId('app')!, 'inf-prev', '', 60, 440, 840, 72);
  p.style.zIndex = '36';
  p.style.visibility = 'hidden';
  I.prev = p;
}

/** " (server)" when the self-update shell runs the copy from the server plugin */
function shellSource(): string {
  const sh = (window as unknown as { SamsungMapleFinShell?: { source?: string; bundled?: string } }).SamsungMapleFinShell;
  if (!sh || !sh.source) return '';
  return sh.source === 'server' ? '  (' + t('server') + '; widget ' + (sh.bundled || '?') + ')' : '';
}

function render(): void {
  let h: string;
  if (I.sec) {
    // a section: title "Settings › Name", its rows; the subtitles page is short (the sample shows below it)
    const short = I.sec === 'subtitles';
    h = asset(short ? 'panel-short' : 'panel-tall', 0, 0, 640, short ? 200 : PANEL_H) + div('t s22 b c1', 40, 24, 400, 28, esc(t('settings') + ' \u203a ' + sectionName(I.sec)));
    h += '<div id="inf-rows" style="left:40px;top:' + SEC_Y + 'px;width:560px;height:' + VISIBLE * 36 + 'px"></div>';
  } else {
    const plugin = streamEnv.plugin === null ? '?' : streamEnv.plugin ? t('yes') : t('no');
    const rows: [string, string][] = [
      [t('server'), settings.server],
      [t('user'), settings.userName || '-'],
      [t('plugins') + ': SamsungMapleFin', plugin + (streamEnv.plugin ? ' (' + streamEnv.pluginBase + ')' : '')],
      [t('version'), config.clientName + ' ' + config.version + shellSource()],
    ];
    h = asset('panel-tall', 0, 0, 640, PANEL_H) + div('t s22 b c1', 40, 24, 400, 28, esc(t('settings')));
    for (let i = 0; i < rows.length; i++) {
      h += div('t s14 c2', 40, 64 + i * 22, 180, 20, esc(rows[i][0])) + div('t s14 c1', 220, 64 + i * 22, 380, 20, esc(rows[i][1]));
    }
    h += div('line', 40, SET_Y - 8, 560, 1, '');
    h += '<div id="inf-rows" style="left:40px;top:' + SET_Y + 'px;width:560px;height:' + VISIBLE * 36 + 'px"></div>';
  }
  h += '<div id="inf-pos" class="t r s13 c2" style="left:440px;top:32px;width:160px;height:18px"></div>';
  setHtml(I.root, h);
  renderRows();
}

/** sample subtitle on the subtitles page, drawn like the player draws one (class re-set together with
 * the text: Maple does not re-lay out a class change alone) */
function renderPreview(): void {
  const on = I.open && I.sec === 'subtitles';
  if (on) {
    setHtml(I.prev, '<div class="' + subClass() + '" style="left:0px;bottom:0px;width:840px;height:auto;overflow:visible"><span>' + esc(t('subPreview')) + '</span></div>');
  }
  vis(I.prev, on);
}

/** opens a section (sec) or the section list (''), focus on row idx */
function showPage(sec: string, idx: number): void {
  I.sec = sec;
  ITEMS = sec ? SECTIONS[sec] : TOP;
  I.idx = idx;
  I.first = 0;
  I.logoutArmed = 0;
  render();
}

function isSubLook(id: string): boolean {
  return id === 'subsize' || id === 'subbox';
}

/** rows that open a page or a list of their own: a "›" on the right */
const SUBMENU: { [id: string]: number } = { segments: 1, server: 1, logs: 1 };

/** "Name: value" -> name on the left, value on the right (a "›" for sections and sub-menus) */
function rowParts(j: number): [string, string] {
  const id = ITEMS[j];
  const l = label(id);
  const c = l.indexOf(': ');
  return [c > 0 ? l.substring(0, c) : l, c > 0 ? l.substring(c + 2) : SECTIONS[id] || SUBMENU[id] ? '\u203a' : ''];
}

function rowShape(j: number): string {
  const p = rowParts(j);
  return p[0] + '|' + (p[1] ? 1 : 0);
}

function rowInner(j: number): string {
  const p = rowParts(j);
  const name = p[0];
  const value = p[1];
  return '<div class="t" style="left:16px;top:0px;width:' + (value ? 300 : 530) + 'px;height:36px">' + esc(name) + '</div>' +
    // the value's colour follows focus by a class swap (valueClass): a rebuilt row inner is invalidated
    // from the screen origin (dom.ts flat regions), a class change only repaints the box. 3 px padding:
    // right-aligned bold text lost the last glyph's overhang on the TV ("5.1 (AC3" without ")")
    (value ? '<div id="infv' + j + '" class="' + valueClass(j) + '" style="left:322px;top:0px;width:219px;height:36px;padding-right:3px">' + esc(value) + '</div>' : '');
}

function valueClass(j: number): string {
  return j === I.idx ? 't r' : 't r c2';
}

/** the visible window of setting rows (+ "n / total", arrows when there is more) */
function renderRows(): void {
  let h = '';
  SHAPE = {};
  for (let j = I.first; j < Math.min(ITEMS.length, I.first + VISIBLE); j++) {
    SHAPE[j] = rowShape(j);
    h += '<div id="inf' + j + '" class="' + (j === I.idx ? 'srowf' : 'srow') + '" style="left:0px;top:' + (j - I.first) * 36 + 'px;width:560px;height:36px">' +
      rowInner(j) + '</div>';
  }
  setHtml(byId('inf-rows'), h);
  setHtml(byId('inf-pos'), (I.first > 0 ? '\u25b2 ' : '') + (I.idx + 1) + ' / ' + ITEMS.length + (I.first + VISIBLE < ITEMS.length ? ' \u25bc' : ''));
  renderPreview();
}

function setRow(j: number): void {
  const el = byId('inf' + j);
  setClass(el, j === I.idx ? 'srowf' : 'srow');
  // same name, value or not: only the value's text + colour (text in an existing box repaints that
  // box; a new row inner is invalidated from the screen origin, dom.ts flat regions)
  const shape = rowShape(j);
  if (SHAPE[j] === shape) {
    const v = byId('infv' + j);
    if (v) {
      setHtml(v, esc(rowParts(j)[1]));
      setClass(v, valueClass(j));
    }
    return;
  }
  SHAPE[j] = shape;
  setHtml(el, rowInner(j));
}

export function toggleInfo(): void {
  make();
  I.open = !I.open;
  if (I.open) showPage('', 0);
  vis(I.root, I.open);
  renderPreview();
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

const ACCENTED = '\u00e0\u00e1\u00e2\u00e3\u00e4\u00e5\u0105\u00e7\u0107\u010d\u00e8\u00e9\u00ea\u00eb\u0119\u011b\u00ec\u00ed\u00ee\u00ef\u0142\u00f1\u0144\u00f2\u00f3\u00f4\u00f5\u00f6\u00f8\u0159\u015b\u0161\u00f9\u00fa\u00fb\u00fc\u016f\u00fd\u017a\u017c\u017e';
const PLAIN = 'aaaaaaaccceeeeeeiiiilnnoooooorssuuuuuyzzz';

/** sort key: lower case, common Latin accents dropped (no String.normalize in ES3) */
function foldKey(s: string): string {
  const l = s.toLowerCase();
  let out = '';
  for (let i = 0; i < l.length; i++) {
    const k = ACCENTED.indexOf(l.charAt(i));
    out += k >= 0 ? PLAIN.charAt(k) : l.charAt(i);
  }
  return out;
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
  // case- and accent-insensitive ("isiZulu", "Íslenska" with the I's)
  named.sort((a, b) => {
    const x = foldKey(a.label);
    const y = foldKey(b.label);
    return x < y ? -1 : x > y ? 1 : 0;
  });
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

/** screen y of the focused settings row (a drop-down opens there) */
function rowY(): number {
  return PY + (I.sec ? SEC_Y : SET_Y) + (I.idx - I.first) * 36;
}

/** streaming quality limit (next playback start) */
function pickQuality(): void {
  const items: PickItem[] = [];
  for (let i = 0; i < BITRATES.length; i++) items.push({ label: bitrateText(BITRATES[i]), value: String(BITRATES[i]) });
  openPicker(t('quality'), items, String(settings.maxBitrateMbps), function (v: string) {
    settings.maxBitrateMbps = Number(v);
    saveSettings();
    log('settings', 'maxBitrateMbps=' + v + ' (next playback start)');
    setRow(I.idx);
  }, undefined, { rowY: rowY() });
}

function seekPictureName(v: string): string {
  return v === 'frame' ? t('videoFrame') : v === 'trickplay' ? t('trickplay') : v === 'backdrop' ? t('backdrop') : t('none');
}

/** what the seek transition shows (player.ts xfShow); applies to the next seek */
function pickSeekPicture(): void {
  const items: PickItem[] = [];
  for (let i = 0; i < SEEK_PICTURES.length; i++) items.push({ label: seekPictureName(SEEK_PICTURES[i]), value: SEEK_PICTURES[i] });
  openPicker(t('seekPicture'), items, settings.seekPicture, function (v: string) {
    settings.seekPicture = v as (typeof SEEK_PICTURES)[number];
    saveSettings();
    log('settings', 'seekPicture=' + v);
    setRow(I.idx);
  }, undefined, { rowY: rowY() });
}

/** burn subtitles: text in the app / auto / burned in by the server */
function pickSubMethod(): void {
  const names: { [m: string]: string } = { text: t('no'), auto: t('auto'), burn: t('yes') };
  const items: PickItem[] = [];
  for (let i = 0; i < SUB_METHODS.length; i++) items.push({ label: names[SUB_METHODS[i]], value: SUB_METHODS[i] });
  openPicker(t('burnSubtitles'), items, settings.subMethod, function (v: string) {
    settings.subMethod = v as (typeof SUB_METHODS)[number];
    saveSettings();
    log('settings', 'subMethod=' + v + ' (next playback start)');
    setRow(I.idx);
  }, undefined, { rowY: rowY() });
}

/** text size: the sample below follows the focus; RETURN puts the old size back */
function pickSubSize(): void {
  const old = settings.subSize;
  const items: PickItem[] = [];
  for (let i = 0; i < SUB_SIZES.length; i++) {
    settings.subSize = SUB_SIZES[i];
    items.push({ label: subSizeName(), value: SUB_SIZES[i] });
  }
  settings.subSize = old;
  const preview = function (v: string): void {
    settings.subSize = v as (typeof SUB_SIZES)[number];
    renderPreview();
  };
  openPicker(t('textSize'), items, old, function (v: string) {
    preview(v);
    saveSettings();
    log('settings', 'subSize=' + v);
    setRow(I.idx);
    subsHooks.appearance(); // a subtitle on screen (settings opened over the player) follows
  }, undefined, { rowY: rowY(), onMove: preview, onCancel: function () { preview(old); } });
}

/** media segments: pick a type, then its action (None / Ask To Skip / Skip); back to the types */
function pickSegments(focus?: string): void {
  const items: PickItem[] = [];
  for (let i = 0; i < SEGMENT_TYPES.length; i++) {
    const ty = SEGMENT_TYPES[i];
    items.push({ label: segmentTypeName(ty) + ': ' + segmentActionName(settings.segmentActions[ty]), value: ty });
  }
  openPicker(t('segActions'), items, '', function (ty: string) {
    const acts: PickItem[] = [];
    for (let j = 0; j < SEGMENT_ACTIONS.length; j++) acts.push({ label: segmentActionName(SEGMENT_ACTIONS[j]), value: SEGMENT_ACTIONS[j] });
    openPicker(segmentTypeName(ty), acts, settings.segmentActions[ty], function (a: string) {
      settings.segmentActions[ty] = a as (typeof SEGMENT_ACTIONS)[number];
      saveSettings();
      log('settings', 'segment ' + ty + '=' + a);
      pickSegments(ty);
    });
  }, focus);
}

/** LEFT / RIGHT (OK: next, wrapping) on text size / background; saved, previewed at once */
function stepSubLook(d: number, wrap: boolean): void {
  if (ITEMS[I.idx] === 'subsize') {
    let i = SUB_SIZES.indexOf(settings.subSize) + d;
    if (wrap) i = (i + SUB_SIZES.length) % SUB_SIZES.length;
    settings.subSize = SUB_SIZES[Math.max(0, Math.min(SUB_SIZES.length - 1, i))];
  } else settings.subBox = !settings.subBox;
  saveSettings();
  log('settings', 'subSize=' + settings.subSize + ' subBox=' + settings.subBox);
  setRow(I.idx);
  renderPreview();
  subsHooks.appearance(); // a subtitle on screen (settings opened over the player) follows
}

function activate(): void {
  const id = ITEMS[I.idx];
  if (SECTIONS[id]) {
    showPage(id, 0);
    return;
  } else if (id === 'server') {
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
  } else if (id === 'segments') {
    pickSegments();
    return;
  } else if (id === 'quality') {
    pickQuality();
    return;
  } else if (id === 'seekpic') {
    pickSeekPicture();
    return;
  } else if (id === 'mode') {
    const i = STREAM_PREFS.indexOf(settings.streamMode);
    settings.streamMode = STREAM_PREFS[(i + 1) % STREAM_PREFS.length];
    saveSettings();
    log('settings', 'streamMode=' + settings.streamMode + ' (active ' + activeMode() + ')');
  } else if (id === 'subsize') {
    pickSubSize();
    return;
  } else if (id === 'subbox') {
    stepSubLook(1, true);
    return;
  } else if (id === 'audio') {
    settings.audio51 = !settings.audio51;
    saveSettings();
    log('settings', 'audio51=' + settings.audio51 + ' (next playback start)');
  } else if (id === 'autonext') {
    settings.autoNext = !settings.autoNext;
    saveSettings();
    log('settings', 'autoNext=' + settings.autoNext);
  } else if (id === 'transcode') {
    settings.videoTranscode = !settings.videoTranscode;
    saveSettings();
    log('settings', 'videoTranscode=' + settings.videoTranscode + ' (next playback start)');
  } else if (id === 'subs') {
    pickSubMethod();
    return;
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
      if (n < I.first || n >= I.first + VISIBLE) {
        I.first = n < I.first ? n : n - VISIBLE + 1;
        renderRows();
      } else {
        setRow(o);
        setRow(n);
        setHtml(byId('inf-pos'), (I.first > 0 ? '\u25b2 ' : '') + (I.idx + 1) + ' / ' + ITEMS.length + (I.first + VISIBLE < ITEMS.length ? ' \u25bc' : ''));
      }
    }
  } else if ((k === 'left' || k === 'right') && isSubLook(ITEMS[I.idx])) stepSubLook(k === 'left' ? -1 : 1, false);
  else if (k === 'enter') activate();
  else if (k === 'yellow') {
    showPage('general', 0); // the language
    activate();
  } else if (k === 'back' && I.sec) showPage('', TOP.indexOf(I.sec));
  else if (k === 'blue' || k === 'back' || k === 'info' || k === 'exit') toggleInfo();
  return true;
}
