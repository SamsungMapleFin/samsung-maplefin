// Picker overlay (select box): a long list of choices on the solid panel PNG, 12 visible rows,
// pages when the focus leaves them, arrows + OK, RETURN cancels; the current value is marked.
// Focus = class swap of two 560x36 rows.
import { app, uiGen } from '../app';
import { IMG } from '../config';
import type { Key } from '../platform/types';
import { asset, buildOnce, byId, div, esc, mk, setClass, setHtml, setImg, vis } from './dom';

export interface PickItem {
  label: string;
  value: string;
}

/** a drop-down next to a settings row instead of the full panel */
export interface DropDown {
  /** screen y of the row it opens from */
  rowY: number;
  /** the focused choice changed (live preview) */
  onMove?: (v: string) => void;
  /** RETURN: nothing picked */
  onCancel?: () => void;
}

/** drop-down geometry: 372 px rows (the track menu's focus PNG), right part of the settings panel */
const DD_W = 396;
const DD_X = 160 + 640 - DD_W - 28;
const DD_PAD = 12;

const ROWS = 12; // 62 + 12 x 36 = 494 inside the 530 px panel
const ROW_STEP = 36;

const PK = {
  /** UI generation the DOM was built for (language switch rebuilds everything) */
  uiGen: -1,
  open: false,
  made: false,
  root: null as HTMLElement | null,
  items: [] as PickItem[],
  current: '',
  idx: 0,
  first: 0,
  onPick: null as ((v: string) => void) | null,
  dd: null as DropDown | null,
};

function make(): void {
  if (PK.made && PK.uiGen === uiGen()) return;
  PK.uiGen = uiGen();
  PK.made = true;
  // the settings panel's footprint (160,5 640x530): opened from there it covers it exactly
  const r = mk(byId('app')!, 'pick', '', 160, 5, 640, 530);
  r.style.zIndex = '38'; // above the settings panel
  r.style.visibility = 'hidden';
  PK.root = r;
}

/** the full panel (the settings panel's footprint) or a drop-down box sized to its choices */
function layout(title: string): void {
  const r = PK.root!;
  const st = r.style;
  const dd = PK.dd;
  if (!dd) {
    st.left = '160px';
    st.top = '5px';
    st.width = '640px';
    st.height = '530px';
    buildOnce(r, asset('panel-tall', 0, 0, 640, 530) + '<div id="pk-title" class="t s22 b c1" style="left:40px;top:20px;width:460px;height:28px">' + esc(title) + '</div>' +
      '<div id="pk-page" class="t r s13 c2" style="left:500px;top:28px;width:100px;height:18px"></div>' +
      '<div id="pk-rows" style="left:40px;top:62px;width:560px;height:' + ROWS * ROW_STEP + 'px"></div>');
    return;
  }
  const n = Math.min(PK.items.length, ROWS);
  const h = n * ROW_STEP + 2 * DD_PAD - 2;
  // the current choice lands on the row it opens from; kept on screen
  const y = Math.max(5, Math.min(540 - 5 - h, dd.rowY - DD_PAD - (PK.idx % ROWS) * ROW_STEP));
  st.left = DD_X + 'px';
  st.top = y + 'px';
  st.width = DD_W + 'px';
  st.height = h + 'px';
  buildOnce(r, '<div class="ddbox" style="left:0px;top:0px;width:' + (DD_W - 2) + 'px;height:' + (h - 2) + 'px"></div>' +
    '<div id="pk-page" style="left:0px;top:0px;width:1px;height:1px"></div>' +
    '<div id="pk-rows" style="left:' + DD_PAD + 'px;top:' + DD_PAD + 'px;width:372px;height:' + n * ROW_STEP + 'px"></div>');
}

function rowInner(it: PickItem, f: boolean, i: number): string {
  const ck = it.value === PK.current ? asset(f ? 'i-check-d' : 'i-check-l', PK.dd ? 340 : 530, 7, 20, 20, 'pkc' + i) : '';
  return div('t', PK.dd ? 14 : 16, 0, PK.dd ? 310 : 500, 34, esc(it.label)) + ck;
}

function rowClass(f: boolean): string {
  return PK.dd ? (f ? 'mrowf' : 'mrow') : f ? 'srowf' : 'srow';
}

function render(): void {
  PK.first = Math.floor(PK.idx / ROWS) * ROWS;
  let h = '';
  for (let i = PK.first; i < Math.min(PK.items.length, PK.first + ROWS); i++) {
    const it = PK.items[i];
    h += '<div id="pkr' + i + '" class="' + rowClass(i === PK.idx) + '" style="left:0px;top:' + (i - PK.first) * ROW_STEP + 'px;width:' + (PK.dd ? 372 : 560) + 'px;height:34px">' +
      rowInner(it, i === PK.idx, i) + '</div>';
  }
  setHtml(byId('pk-rows'), h);
  const pages = Math.ceil(PK.items.length / ROWS);
  setHtml(byId('pk-page'), pages > 1 ? Math.floor(PK.first / ROWS) + 1 + ' / ' + pages : '');
}

export function pickerOpen(): boolean {
  return PK.open;
}

/** focus: value to put the focus on (default: the current value); dd: a drop-down at a settings row */
export function openPicker(title: string, items: PickItem[], current: string, onPick: (v: string) => void, focus?: string, dd?: DropDown): void {
  make();
  PK.items = items;
  PK.current = current;
  PK.onPick = onPick;
  PK.dd = dd || null;
  PK.idx = 0;
  const f = focus !== undefined ? focus : current;
  for (let i = 0; i < items.length; i++) if (items[i].value === f) PK.idx = i;
  PK.open = true;
  layout(title);
  render();
  vis(PK.root, true);
}

/** close without picking (the screen under it went away) */
export function closePicker(): void {
  if (PK.open) close();
}

function close(): void {
  PK.open = false;
  vis(PK.root, false);
  app.platform.focusAnchor();
}

function moveTo(n: number): void {
  if (n < 0 || n >= PK.items.length || n === PK.idx) return;
  const o = PK.idx;
  PK.idx = n;
  if (Math.floor(n / ROWS) * ROWS !== PK.first) render();
  else {
    setClass(byId('pkr' + o), rowClass(false));
    setClass(byId('pkr' + n), rowClass(true));
    // the current-value check mark changes colour with the row: only its src (a new inner HTML would
    // be invalidated from the screen origin, dom.ts flat regions: 744x137 instead of 20x20)
    checkColour(o, false);
    checkColour(n, true);
  }
  if (PK.dd && PK.dd.onMove) PK.dd.onMove(PK.items[n].value);
}

function checkColour(i: number, f: boolean): void {
  const im = byId('pkc' + i);
  const want = IMG.b + (f ? 'i-check-d' : 'i-check-l') + '.png';
  setImg(im, want);
}

export function pickerKey(k: Key): boolean {
  if (k === 'up') moveTo(PK.idx - 1);
  else if (k === 'down') moveTo(PK.idx + 1);
  else if (k === 'left' || k === 'rw') moveTo(Math.max(0, PK.idx - ROWS));
  else if (k === 'right' || k === 'ff') moveTo(Math.min(PK.items.length - 1, PK.idx + ROWS));
  else if (k === 'enter') {
    const it = PK.items[PK.idx];
    const cb = PK.onPick;
    close();
    if (it && cb) cb(it.value);
  } else if (k === 'back' || k === 'exit') {
    const c = PK.dd ? PK.dd.onCancel : undefined;
    close();
    if (c) c();
  }
  return true;
}
