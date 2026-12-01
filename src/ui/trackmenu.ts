import { IMG } from '../config';
// Audio / subtitle side menu (player: green / TOOLS; Details: Audio / Napisy buttons).
// Right panel 400x540, solid colours; focus = class swap of two 372x34 rows.
import { app, uiGen } from '../app';
import type { MediaSource } from '../jellyfin/api';
import { type TrackSel, isTextSub, streamsOf, trackLabel } from '../jellyfin/tracks';
import type { Key } from '../platform/types';
import { byId, div, esc, mk, setClass, setHtml, vis } from './dom';
import { Grid } from './grid';
import { t } from '../i18n';
import { setSubsDelay, subsDelay, subsHooks } from './subs';
import { SUB_SIZES, saveSettings, settings } from '../settings';

interface Entry {
  kind: 'hdr' | 'audio' | 'sub' | 'delay' | 'subsize' | 'subbox';
  index: number;
  label: string;
}

const ROW_H = 36;
const TOP = 68;
const ROWS = 12;

const TM = {
  /** UI generation the DOM was built for (language switch rebuilds everything) */
  uiGen: -1,
  open: false,
  made: false,
  root: null as HTMLElement | null,
  built: -1,
  sel: { audio: -1, sub: -1 },
  onPick: null as ((kind: 'audio' | 'sub', index: number) => void) | null,
  grid: new Grid<Entry>({ cols: 1, rows: ROWS, cellW: 372, cellH: ROW_H }),
};

function make(): void {
  if (TM.made && TM.uiGen === uiGen()) return;
  TM.uiGen = uiGen();
  TM.made = true;
  const r = mk(byId('app')!, 'tm', 'sf', 560, 0, 400, 540);
  r.style.zIndex = '35'; // above the focus ring (30)
  r.style.visibility = 'hidden';
  r.innerHTML =
    div('line', 0, 0, 2, 540, '') +
    div('t s19 b c1', 16, 26, 360, 26, esc(t('audio') + ' / ' + t('subtitles'))) +
    '<div id="tm-rows" style="left:0px;top:' + TOP + 'px;width:400px;height:' + ROWS * ROW_H + 'px"></div>' +
    '';
  TM.root = r;
}

function delayLabel(): string {
  const d = subsDelay();
  return t('subtitleOffset') + ':  \u2190 ' + (d > 0 ? '+' : '') + d.toFixed(1) + ' s \u2192';
}

function sizeName(): string {
  switch (settings.subSize) {
    case 'small':
      return t('sizeSmall');
    case 'large':
      return t('sizeLarge');
    case 'xlarge':
      return t('sizeXLarge');
    default:
      return t('sizeNormal');
  }
}

/** "Label:  <- value ->" rows changed with LEFT / RIGHT */
function stepLabel(e: Entry): string {
  if (e.kind === 'delay') return delayLabel();
  if (e.kind === 'subsize') return t('textSize') + ':  \u2190 ' + sizeName() + ' \u2192';
  return t('textBackground') + ':  \u2190 ' + (settings.subBox ? t('default') : t('none')) + ' \u2192';
}

function isOn(e: Entry): boolean {
  return (e.kind === 'audio' && e.index === TM.sel.audio) || (e.kind === 'sub' && e.index === TM.sel.sub);
}

function rowInner(e: Entry, f: boolean): string {
  const label = e.kind === 'delay' || e.kind === 'subsize' || e.kind === 'subbox' ? stepLabel(e) : e.label;
  return (
    '<div class="t" style="left:14px;top:0px;width:310px;height:34px">' + esc(label) + '</div>' +
    (isOn(e) ? '<img src="' + IMG.b + 'i-check-' + (f ? 'd' : 'l') + '.png" width="20" height="20" style="left:340px;top:7px">' : '')
  );
}

function render(): void {
  const g = TM.grid;
  TM.built = g.first;
  const r = g.range();
  let h = '';
  for (let i = r[0]; i < r[1]; i++) {
    const e = g.items[i]!;
    const y = (i - r[0]) * ROW_H;
    if (e.kind === 'hdr') h += div('t s12 b ca', 16, y + 14, 360, 18, esc(e.label));
    else {
      const f = i === g.index;
      h += '<div id="tmr' + i + '" class="' + (f ? 'mrowf' : 'mrow') + '" style="left:12px;top:' + y + 'px;width:372px;height:34px">' + rowInner(e, f) + '</div>';
    }
  }
  setHtml(byId('tm-rows'), h);
}

function setRow(i: number, f: boolean): void {
  const e = TM.grid.items[i];
  if (!e || e.kind === 'hdr') return;
  const el = byId('tmr' + i);
  setClass(el, f ? 'mrowf' : 'mrow');
  setHtml(el, rowInner(e, f));
}

export function tracksOpen(): boolean {
  return TM.open;
}

export function openTracks(ms: MediaSource | undefined, sel: TrackSel, withDelay: boolean, onPick: (kind: 'audio' | 'sub', index: number) => void): void {
  make();
  const items: Entry[] = [];
  const audios = streamsOf(ms, 'Audio');
  const subs = streamsOf(ms, 'Subtitle');
  items.push({ kind: 'hdr', index: 0, label: t('audio').toUpperCase() });
  for (let i = 0; i < audios.length; i++) items.push({ kind: 'audio', index: audios[i].Index, label: trackLabel(audios[i]) });
  items.push({ kind: 'hdr', index: 0, label: t('subtitles').toUpperCase() });
  items.push({ kind: 'sub', index: -1, label: t('off') });
  for (let j = 0; j < subs.length; j++) {
    items.push({ kind: 'sub', index: subs[j].Index, label: trackLabel(subs[j]) + (isTextSub(subs[j]) ? '' : ' (' + t('transcoding') + ')') });
  }
  if (withDelay) {
    items.push({ kind: 'delay', index: 0, label: '' });
    items.push({ kind: 'hdr', index: 0, label: t('subAppearance').toUpperCase() });
    items.push({ kind: 'subsize', index: 0, label: '' });
    items.push({ kind: 'subbox', index: 0, label: '' });
  }
  TM.sel = { audio: sel.audio, sub: sel.sub };
  TM.onPick = onPick;
  TM.open = true;
  const g = TM.grid;
  g.setItems(items);
  g.index = 1;
  for (let k = 0; k < items.length; k++) if (items[k].kind === 'audio' && items[k].index === sel.audio) g.index = k;
  g.first = 0;
  g.scrollTo();
  render();
  vis(TM.root, true);
}

export function closeTracks(): void {
  if (!TM.open) return;
  TM.open = false;
  vis(TM.root, false);
  app.platform.focusAnchor();
}

function step(dy: number): void {
  const g = TM.grid;
  const start = g.index;
  if (!g.move(0, dy)) return;
  while (g.current() && (g.current()!).kind === 'hdr') {
    if (!g.move(0, dy)) {
      g.focusIndex(start);
      return;
    }
  }
  if (g.first !== TM.built) render();
  else {
    setRow(start, false);
    setRow(g.index, true);
  }
}

export function tracksKey(k: Key): boolean {
  const g = TM.grid;
  const e = g.current();
  if (k === 'up' || k === 'down') step(k === 'up' ? -1 : 1);
  else if ((k === 'left' || k === 'right') && e && e.kind === 'delay') {
    setSubsDelay(subsDelay() + (k === 'left' ? -0.5 : 0.5));
    setRow(g.index, true);
  } else if ((k === 'left' || k === 'right') && e && (e.kind === 'subsize' || e.kind === 'subbox')) {
    if (e.kind === 'subsize') {
      const i = SUB_SIZES.indexOf(settings.subSize) + (k === 'left' ? -1 : 1);
      settings.subSize = SUB_SIZES[Math.max(0, Math.min(SUB_SIZES.length - 1, i))];
    } else settings.subBox = !settings.subBox;
    saveSettings();
    setRow(g.index, true);
    subsHooks.appearance(); // the cue on screen shows the change at once
  } else if (k === 'enter' && e && (e.kind === 'audio' || e.kind === 'sub')) {
    const cb = TM.onPick;
    closeTracks();
    if (cb) cb(e.kind, e.index);
  } else if (k === 'back' || k === 'green' || k === 'tools' || k === 'blue' || k === 'exit') closeTracks();
  return true;
}
