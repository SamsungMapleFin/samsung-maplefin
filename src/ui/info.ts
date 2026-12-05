// Settings (blue key D, Home's "Ustawienia"): side panel pages (sidepanel.ts, the Jellyfin Android TV
// look): the sections with an icon and their values under the name, a section's rows with their
// value under the name, a check box for yes / no, a chevron for a list of its own.
import { current, go, rebuildUi, reset, uiGen } from '../app';
import { openPlayInfo } from './playinfo';
import { IMG, config, STREAM_PREFS } from '../config';
import { log, recentLines } from '../debug';
import { logShipState } from '../logship';
import { remoteSyncState } from '../remote';
import { activeMode, streamEnv } from '../jellyfin/stream';
import type { Key } from '../platform/types';
import { BITRATES, SEEK_PICTURES, bitrateText, SEGMENT_ACTIONS, SEGMENT_TYPES, SUB_METHODS, SUB_SIZES, getStore, isLoggedIn, saveSettings, setStore, settings } from '../settings';
import { byId, esc, mk, setHtml, vis } from './dom';
import { type SpPage, type SpRow, spClose, spIsOpen, spKey, spOpen, spPush } from './sidepanel';
import { GLYPHS, LANGS, langName, loadLang, t, uiLang } from '../i18n';
import { type PickItem, openPicker } from './picker';
import { logout } from './home';
import { segmentActionName, segmentTypeName } from '../jellyfin/mediasegments';
import { subClass, subSizeName, subsHooks } from './subs';

const I = { open: false, prev: null as HTMLElement | null, prevUi: -1 };

const SECTIONS: { [id: string]: string[] } = {
  general: ['lang', 'iv'],
  playback: ['quality', 'audio', 'seekpic', 'autonext', 'segments', 'mode'],
  subtitles: ['subs', 'subsize', 'subbox'],
  account: ['server', 'user', 'plugin', 'version', 'logs', 'logout'],
};
const TOP = ['general', 'playback', 'subtitles', 'account'];
export function infoOpen(): boolean {
  return I.open && spIsOpen();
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
  if (id === 'iv') return t('backdrops') + ': ' + yesNo(config.useImageViewer);
  if (id === 'server') return t('changeServer');
  if (id === 'logs') return t('logs');
  return t('signOut');
}

/** stream modes are technical names (not translated) */
const MODE_NAMES: { [m: string]: string } = {
  plugin: 'Plugin (HLS)',
  segments: 'Segments',
};

function modeText(): string {
  const active = activeMode();
  // auto: what it picks now; a forced mode: just its name
  if (settings.streamMode === 'auto') return t('streamType') + ': ' + t('auto') + '  \u2022  ' + (MODE_NAMES[active] || active);
  return t('streamType') + ': ' + (MODE_NAMES[active] || active);
}

/** " (server)" when the self-update shell runs the copy from the server plugin */
function shellSource(): string {
  const sh = (window as unknown as { SamsungMapleFinShell?: { source?: string; bundled?: string } }).SamsungMapleFinShell;
  if (!sh || !sh.source) return '';
  return sh.source === 'server' ? '  (' + t('server') + '; widget ' + (sh.bundled || '?') + ')' : '';
}

/** sample subtitle on the subtitles page, left of the panel where subtitles play (class re-set together
 * with the text: Maple does not re-lay out a class change alone) */
function renderPreview(on: boolean): void {
  if (!I.prev || I.prevUi !== uiGen()) {
    I.prevUi = uiGen();
    // bottom where the player's subtitles end; tall enough for three lines of the largest size
    const p = mk(byId('app')!, 'inf-prev', '', 20, 360, 556, 152);
    p.style.zIndex = '36';
    p.style.visibility = 'hidden';
    I.prev = p;
  }
  if (on) {
    setHtml(I.prev, '<div class="' + subClass() + '" style="left:0px;bottom:0px;width:556px;height:auto;overflow:visible"><span>' + esc(t('subPreview')) + '</span></div>');
  }
  vis(I.prev, on);
}

/** rows that only show something (no chevron, OK does nothing); every other row opens a list (or
 *  a screen) of its own - yes / no settings too, one way for every setting */
const INFO_ROWS: { [id: string]: number } = { user: 1, plugin: 1, version: 1 };

/** a section's row: "Name: value" -> the name, the value under it */
function sectionRow(id: string): SpRow {
  if (id === 'user') return { value: id, label: t('user'), caption: settings.userName || '-' };
  if (id === 'plugin') {
    const plugin = streamEnv.plugin === null ? '?' : streamEnv.plugin ? t('yes') : t('no');
    return { value: id, label: t('plugins') + ': SamsungMapleFin', caption: plugin + (streamEnv.plugin ? ' (' + streamEnv.pluginBase + ')' : '') };
  }
  if (id === 'version') return { value: id, label: t('version'), caption: config.clientName + ' ' + config.version + shellSource() };
  if (id === 'server') return { value: id, label: t('changeServer'), caption: settings.server, mark: 'chev' };
  const l = label(id);
  const c = l.indexOf(': ');
  const name = c > 0 ? l.substring(0, c) : l;
  return { value: id, label: name, caption: c > 0 ? l.substring(c + 2) : undefined, mark: INFO_ROWS[id] ? undefined : 'chev' };
}

const ICONS: { [sec: string]: string } = { general: 'tune', playback: 'playc', subtitles: 'sub', account: 'person' };

/** a section's values in one line (the first page) */
function sectionCaption(sec: string): string {
  if (sec === 'general') return langName(settings.lang === 'auto' ? uiLang() : settings.lang) + '  \u2022  ' + t('backdrops') + ': ' + yesNo(config.useImageViewer);
  if (sec === 'playback') return t('quality') + ': ' + bitrateText(settings.maxBitrateMbps) + '  \u2022  ' + t('autoNext') + ': ' + yesNo(settings.autoNext);
  if (sec === 'subtitles') return subSizeName() + '  \u2022  ' + t('textBackground') + ': ' + (settings.subBox ? t('default') : t('none'));
  return (settings.userName || '-') + '  \u2022  ' + settings.server.replace(/^https?:\/\//, '').replace(/:\d+\/?$/, ''); // host only (the port: page 2)
}

function topPage(): SpPage {
  return {
    id: 'settings',
    over: config.clientName,
    title: t('settings'),
    rows: [],
    build: function () {
      const rows: SpRow[] = [];
      for (let i = 0; i < TOP.length; i++) rows.push({ value: TOP[i], label: sectionName(TOP[i]), caption: sectionCaption(TOP[i]), icon: ICONS[TOP[i]], mark: 'chev' });
      return rows;
    },
    onPick: function (v: string) {
      spPush(sectionPage(v));
    },
    onKey: settingsKey,
    onLeave: function () {
      I.open = false;
    },
  };
}

function sectionPage(sec: string): SpPage {
  const ids = SECTIONS[sec];
  if (sec === 'subtitles') renderPreview(true);
  return {
    id: 'settings',
    over: t('settings'),
    title: sectionName(sec),
    rows: [],
    build: function () {
      const rows: SpRow[] = [];
      for (let i = 0; i < ids.length; i++) rows.push(sectionRow(ids[i]));
      return rows;
    },
    onPick: activate,
    onKey: settingsKey,
    onLeave: function () {
      if (sec === 'subtitles') renderPreview(false);
    },
  };
}

export function toggleInfo(): void {
  if (I.open) {
    spClose();
    return;
  }
  spOpen(topPage());
  I.open = true;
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

/** streaming quality limit (next playback start) */
function pickQuality(): void {
  const items: PickItem[] = [];
  for (let i = 0; i < BITRATES.length; i++) items.push({ label: bitrateText(BITRATES[i]), value: String(BITRATES[i]) });
  openPicker(t('quality'), items, String(settings.maxBitrateMbps), function (v: string) {
    settings.maxBitrateMbps = Number(v);
    saveSettings();
    log('settings', 'maxBitrateMbps=' + v + ' (next playback start)');
  });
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
  });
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
  });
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
    renderPreview(true);
  };
  openPicker(t('textSize'), items, old, function (v: string) {
    preview(v);
    saveSettings();
    log('settings', 'subSize=' + v);
    subsHooks.appearance(); // a subtitle on screen (settings opened over the player) follows
  }, undefined, { onMove: preview, onCancel: function () { preview(old); } });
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

/** a choice of two (yes / no, 2.0 / 5.1): the current one marked, saved on OK */
function pickTwo(title: string, labels: [string, string], on: boolean, set: (on: boolean) => void): void {
  openPicker(title, [{ label: labels[0], value: '1' }, { label: labels[1], value: '0' }], on ? '1' : '0', function (v: string) {
    set(v === '1');
  });
}

function pickYesNo(title: string, on: boolean, set: (on: boolean) => void): void {
  pickTwo(title, [t('yes'), t('no')], on, set);
}

function activate(id: string): void {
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
        const out: [string, string][] = [[t('server'), logShipState() + ' | TV view: ' + remoteSyncState()]];
        for (let i = Math.max(0, l.length - 19); i < l.length; i++) out.push([l[i].substring(0, 8), l[i].substring(9)]);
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
    // a list, not a cycle on OK: two OKs used to land on "segments" unnoticed (no plugin SPS fix)
    const items: PickItem[] = [];
    for (let i = 0; i < STREAM_PREFS.length; i++) {
      const m = STREAM_PREFS[i];
      items.push({ label: m === 'auto' ? t('auto') : MODE_NAMES[m] || m, value: m });
    }
    openPicker(t('streamType'), items, settings.streamMode, function (v: string) {
      settings.streamMode = v as (typeof STREAM_PREFS)[number];
      saveSettings();
      log('settings', 'streamMode=' + settings.streamMode + ' (active ' + activeMode() + ')');
    });
    return;
  } else if (id === 'subsize') {
    pickSubSize();
    return;
  } else if (id === 'subbox') {
    pickTwo(t('textBackground'), [t('default'), t('none')], settings.subBox, function (on: boolean) {
      settings.subBox = on;
      saveSettings();
      log('settings', 'subBox=' + on);
      renderPreview(true);
      subsHooks.appearance(); // a subtitle on screen (settings opened over the player) follows
    });
  } else if (id === 'audio') {
    pickTwo(t('audioChannels'), ['5.1 (AC3)', '2.0'], settings.audio51, function (on: boolean) {
      settings.audio51 = on;
      saveSettings();
      log('settings', 'audio51=' + on + ' (next playback start)');
    });
  } else if (id === 'autonext') {
    pickYesNo(t('autoNext'), settings.autoNext, function (on: boolean) {
      settings.autoNext = on;
      saveSettings();
      log('settings', 'autoNext=' + on);
    });
  } else if (id === 'subs') {
    pickSubMethod();
  } else if (id === 'iv') {
    pickYesNo(t('backdrops'), config.useImageViewer, function (on: boolean) {
      config.useImageViewer = on;
      persistFlag('useImageViewer', on);
      log('settings', 'useImageViewer=' + on + ' (applies after restart)');
    });
  } else if (id === 'logout') {
    // a confirmation list (default on "No")
    openPicker(t('signOut'), [{ label: t('yes'), value: '1' }, { label: t('no'), value: '0' }], '-', function (v: string) {
      if (v !== '1') return;
      toggleInfo();
      const s = current();
      if (s && s.name !== 'login') logout();
    }, '0');
  }
}

/** colour keys inside the settings: yellow = the language, blue / INFO close */
function settingsKey(k: Key): boolean {
  if (k === 'yellow') pickLanguage();
  else if (k === 'blue' || k === 'info') spClose();
  return true;
}

/** keys while the settings are open (the side panel takes them) */
export function infoKey(k: Key): boolean {
  return spKey(k);
}
