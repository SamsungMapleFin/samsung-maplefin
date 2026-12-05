// Side panel (the Jellyfin Android TV settings look): one 350x508 panel on the right with a stack of
// pages. A page has an overline + title, optional caption, and rows (label, caption, a leading icon
// or a 112x63 picture, a trailing chevron / check box / radio). OK picks, LEFT / RIGHT goes to the
// page (onSide), RETURN goes back one page (the last one closes the panel).
// Settings, pickers (select boxes, scenes, quality) and the audio / subtitle menu all use it.
// Focus = a class swap of the row box (a pre-rendered #36393F pill, gen-assets.mjs 'sp-row<h>'); the
// text colours never change with the focus, so moving the focus repaints just the two rows.
import { app, uiGen } from '../app';
import { IMG } from '../config';
import type { Key } from '../platform/types';
import { asset, buildOnce, byId, div, esc, mk, photo, setClass, setFlat, setHtml, setImg, vis } from './dom';

export interface SpRow {
  value: string;
  label: string;
  caption?: string | undefined;
  /** caption in the accent colour (the current scene) */
  accent?: boolean | undefined;
  /** leading 24 px icon: gen-assets.mjs 'sp-<icon>' */
  icon?: string | undefined;
  /** leading 112x63 picture (scenes) */
  thumb?: string | undefined;
  /** trailing mark: 'chev' (opens more), 'on' / 'off' (check box), 'radio' / 'radio0' */
  mark?: string | undefined;
  /** a section header line (not focusable) */
  header?: boolean | undefined;
}

export interface SpPage {
  /** what the page belongs to (overline, upper case) */
  over: string;
  title: string;
  caption?: string | undefined;
  /** a tag for spTop() (tracks, settings ...) */
  id?: string | undefined;
  /** the rows; build() (when given) re-creates them on spRefresh() */
  rows: SpRow[];
  build?: (() => SpRow[]) | undefined;
  /** value of the row to focus first */
  focus?: string | undefined;
  onPick?: ((value: string, row: SpRow) => void) | undefined;
  /** LEFT / RIGHT on a row: true = handled (the page is refreshed) */
  onSide?: ((value: string, d: number) => boolean) | undefined;
  /** the focused row changed (live preview) */
  onMove?: ((value: string) => void) | undefined;
  /** RETURN on this page: true = handled (nothing popped) */
  onBack?: (() => boolean) | undefined;
  /** other keys (colour keys) */
  onKey?: ((k: Key) => boolean) | undefined;
  /** called when this page leaves the stack (popped or the panel closed) */
  onLeave?: (() => void) | undefined;
  idx?: number | undefined;
  first?: number | undefined;
}

export const SP_X = 594;
const SP_Y = 16;
const SP_W = 350;
const SP_H = 508;
const ROW_W = 334;
const GAP = 4;
const HDR_H = 30;
/** the rows' region on screen (a caption under the title moves the rows 20 px down inside it) */
const RX = SP_X + 8;
const RY = SP_Y + 70;
const RH = SP_H - 80;

const S = {
  uiGen: -1,
  root: null as HTMLElement | null,
  rows: null as HTMLElement | null,
  stack: [] as SpPage[],
  /** y of the rows box inside the panel, its height */
  top: 0,
  /** rows drawn: index -> y (visible ones only) */
  shown: {} as { [i: number]: number },
  /** the shown page / first row (a render is needed when they change) */
  drawn: null as SpPage | null,
  drawnFirst: -1,
};

function make(): void {
  if (S.root && S.uiGen === uiGen()) return;
  S.uiGen = uiGen();
  S.drawn = null;
  const r = mk(byId('app')!, 'sp', '', SP_X, SP_Y, SP_W, SP_H);
  r.style.zIndex = '38'; // above the focus ring (30) and the player OSD
  r.style.visibility = 'hidden';
  buildOnce(r, asset('sp-panel', 0, 0, SP_W, SP_H) +
    '<div id="sp-over" class="ovl" style="left:20px;top:20px;width:310px;height:14px"></div>' +
    '<div id="sp-title" class="t s17 b c1" style="left:20px;top:36px;width:310px;height:22px"></div>' +
    '<div id="sp-cap" class="t s13 c0" style="left:20px;top:62px;width:310px;height:18px"></div>');
  S.root = r;
  // the rows: a FLAT REGION (dom.ts) in screen coordinates, a sibling of the panel: a rebuilt page
  // repaints the rows' box, not from the screen origin (Maple: 0,0 936x515 per page as nested markup)
  const a = mk(byId('app')!, 'sp-rows', '', RX + ROW_W, RY + RH, 0, 0);
  a.style.overflow = 'visible';
  a.style.zIndex = '39';
  // never hidden (a visibility toggle of the region repainted the whole screen): emptied on close
  S.rows = a;
}

function cur(): SpPage | null {
  return S.stack.length ? S.stack[S.stack.length - 1] : null;
}

/** a row's height: header 30, picture 79, two lines 58, one line 44 (the focus pills' sizes) */
function rowH(_p: SpPage, r: SpRow): number {
  if (r.header) return HDR_H;
  if (r.thumb !== undefined) return 79;
  return r.caption ? 58 : 44;
}

function focusable(r: SpRow | undefined): boolean {
  return !!r && !r.header;
}

/** a row in region coordinates, flat (dom.ts): the focus box first, then its content as siblings */
function rowHtml(p: SpPage, i: number, y: number): string {
  const r = p.rows[i];
  const h = rowH(p, r);
  if (r.header) return div('ovl', 12, y + 12, ROW_W - 24, 14, esc(r.label.toUpperCase()));
  const f = i === p.idx;
  let x = 12;
  let html = '<div id="spr' + i + '" class="' + (f ? 'spr' + h + 'f' : '') + '" style="left:0px;top:' + y + 'px;width:' + ROW_W + 'px;height:' + h + 'px"></div>';
  if (r.thumb !== undefined) {
    html += (r.thumb ? photo(r.thumb, 12, y + 8, 112, 63, 'ph') : div('ph', 12, y + 8, 112, 63, '')) + asset(f ? 'm-spf' : 'm-sp', 12, y + 8, 112, 63, 'spm' + i);
    x = 138;
  } else if (r.icon) {
    html += asset('sp-' + r.icon, 12, y + ((h - 24) >> 1), 24, 24);
    x = 52;
  }
  const w = ROW_W - x - (r.mark ? 44 : 12);
  if (r.caption) {
    const ly = y + ((h - 42) >> 1);
    html += div('t s16 b c1', x, ly, w, 20, esc(r.label)) + div('t s13 ' + (r.accent ? 'b ca' : 'c0'), x, ly + 23, w, 18, esc(r.caption));
  } else html += div('t s16 b c1', x, y + ((h - 20) >> 1), w, 20, esc(r.label));
  if (r.mark) {
    const m = r.mark === 'chev' ? 24 : 20;
    html += asset('sp-' + r.mark, ROW_W - 12 - (r.mark === 'chev' ? 24 : 22), y + ((h - m) >> 1), m, m);
  }
  return html;
}

/** rows that fit from `first` on */
function lastFrom(p: SpPage, first: number, room: number): number {
  let y = 0;
  let i = first;
  for (; i < p.rows.length; i++) {
    y += rowH(p, p.rows[i]) + GAP;
    if (y - GAP > room) break;
  }
  return i; // exclusive
}

/** the first row so that the focus is visible (scrolls by whole rows) */
function fitFirst(p: SpPage, room: number): number {
  let first = Math.min(p.first || 0, p.idx || 0);
  // a header right above the focus comes along
  if (first === p.idx && first > 0 && p.rows[first - 1].header) first--;
  while (lastFrom(p, first, room) <= (p.idx || 0) && first < (p.idx || 0)) first++;
  return first;
}

function render(): void {
  const p = cur();
  if (!p) return;
  setHtml(byId('sp-over'), esc(p.over.toUpperCase()));
  setHtml(byId('sp-title'), esc(p.title));
  setHtml(byId('sp-cap'), esc(p.caption || ''));
  const y0 = p.caption ? 20 : 0;
  const room = RH - y0;
  p.first = fitFirst(p, room);
  const end = lastFrom(p, p.first, room);
  let h = '';
  let y = y0;
  S.shown = {};
  for (let i = p.first; i < end; i++) {
    S.shown[i] = y;
    h += rowHtml(p, i, y);
    y += rowH(p, p.rows[i]) + GAP;
  }
  setFlat(S.rows, h, ROW_W, RH);
  S.drawn = p;
  S.drawnFirst = p.first;
}

function paintRow(p: SpPage, i: number): void {
  const r = p.rows[i];
  if (!r || r.header) return;
  const f = i === p.idx;
  setClass(byId('spr' + i), f ? 'spr' + rowH(p, r) + 'f' : '');
  if (r.thumb !== undefined) setImg(byId('spm' + i), IMG.b + (f ? 'm-spf' : 'm-sp') + '.png');
}

function prepare(p: SpPage): void {
  if (p.build) p.rows = p.build();
  if (p.idx === undefined || p.idx >= p.rows.length) {
    p.idx = 0;
    for (let i = 0; i < p.rows.length; i++) if (p.focus !== undefined && p.rows[i].value === p.focus && focusable(p.rows[i])) p.idx = i;
    while (p.idx < p.rows.length - 1 && !focusable(p.rows[p.idx])) p.idx++;
  }
  if (p.first === undefined) p.first = 0;
}

/** build the (hidden) panel at boot: its first build repaints from the screen origin (nested markup),
 *  measured 0,0 960x540 on the first open of the settings - at boot the screen is drawn anyway */
export function spPrepare(): void {
  make();
}

export function spIsOpen(): boolean {
  return S.stack.length > 0;
}

/** the tag of the page on top ('' = closed or untagged) */
export function spTop(): string {
  const p = cur();
  return p ? p.id || '' : '';
}

/** a new panel with this page (whatever was open closes) */
export function spOpen(p: SpPage): void {
  make();
  spClose();
  S.stack = [p];
  prepare(p);
  render();
  vis(S.root, true);
}

/** a page over the current one (RETURN comes back); opens the panel when it is closed */
export function spPush(p: SpPage): void {
  if (!S.stack.length) {
    spOpen(p);
    return;
  }
  S.stack.push(p);
  prepare(p);
  render();
}

/** back one page (the last one closes the panel); the page below is rebuilt (values changed) */
export function spPop(): void {
  const p = S.stack.pop();
  if (p && p.onLeave) p.onLeave();
  const below = cur();
  if (!below) {
    hide();
    return;
  }
  if (below.build) below.rows = below.build();
  render();
}

/** close the panel and every page */
export function spClose(): void {
  if (!S.stack.length) return;
  while (S.stack.length) {
    const p = S.stack.pop();
    if (p && p.onLeave) p.onLeave();
  }
  hide();
}

function hide(): void {
  S.stack = [];
  vis(S.root, false);
  setFlat(S.rows, '', ROW_W, RH);
  S.drawn = null;
  app.platform.focusAnchor();
}

/** the page's rows changed (build() again): the visible rows are redrawn */
export function spRefresh(): void {
  const p = cur();
  if (!p) return;
  if (p.build) p.rows = p.build();
  if ((p.idx || 0) >= p.rows.length) p.idx = p.rows.length - 1;
  render();
}

function moveFocus(p: SpPage, d: number): void {
  const step = d < 0 ? -1 : 1;
  // a page jump (RW / FF) stops at the ends
  let n = Math.max(0, Math.min(p.rows.length - 1, (p.idx || 0) + d));
  while (n >= 0 && n < p.rows.length && !focusable(p.rows[n])) n += step;
  if (n < 0 || n >= p.rows.length || n === p.idx) return;
  const o = p.idx || 0;
  p.idx = n;
  const room = RH - (p.caption ? 20 : 0);
  if (fitFirst(p, room) !== S.drawnFirst || S.drawn !== p) render();
  else {
    paintRow(p, o);
    paintRow(p, n);
  }
  if (p.onMove) p.onMove(p.rows[n].value);
}

/** keys while the panel is open: everything is swallowed */
export function spKey(k: Key): boolean {
  const p = cur();
  if (!p) return false;
  const r = p.rows[p.idx || 0];
  if (k === 'up' || k === 'down') moveFocus(p, k === 'up' ? -1 : 1);
  else if (k === 'rw' || k === 'ff') moveFocus(p, k === 'rw' ? -5 : 5);
  else if ((k === 'left' || k === 'right') && p.onSide) {
    if (r && p.onSide(r.value, k === 'left' ? -1 : 1) && cur() === p) spRefresh();
  } else if (k === 'enter') {
    if (r && focusable(r) && p.onPick) p.onPick(r.value, r);
  } else if (k === 'back') {
    if (!p.onBack || !p.onBack()) spPop();
  } else if (k === 'exit') spClose();
  else if (p.onKey) p.onKey(k);
  return true;
}
