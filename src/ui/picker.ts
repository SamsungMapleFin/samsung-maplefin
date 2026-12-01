// Picker overlay (select box): a long list of choices on the solid panel PNG, 12 visible rows,
// pages when the focus leaves them, arrows + OK, RETURN cancels; the current value is marked.
// Focus = class swap of two 560x36 rows.
import { app, uiGen } from '../app';
import type { Key } from '../platform/types';
import { asset, byId, div, esc, mk, setClass, setHtml, vis } from './dom';

export interface PickItem {
  label: string;
  value: string;
}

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
};

function make(): void {
  if (PK.made && PK.uiGen === uiGen()) return;
  PK.uiGen = uiGen();
  PK.made = true;
  // the settings panel's footprint (160,5 640x530): opened from there it covers it exactly
  const r = mk(byId('app')!, 'pick', '', 160, 5, 640, 530);
  r.style.zIndex = '38'; // above the settings panel
  r.style.visibility = 'hidden';
  r.innerHTML = asset('panel-tall', 0, 0, 640, 530) + '<div id="pk-title" class="t s22 b c1" style="left:40px;top:20px;width:460px;height:28px"></div>' +
    '<div id="pk-page" class="t r s13 c2" style="left:500px;top:28px;width:100px;height:18px"></div>' +
    '<div id="pk-rows" style="left:40px;top:62px;width:560px;height:' + ROWS * ROW_STEP + 'px"></div>';
  PK.root = r;
}

function rowInner(it: PickItem, f: boolean): string {
  return div('t', 16, 0, 500, 34, esc(it.label)) + (it.value === PK.current ? asset(f ? 'i-check-d' : 'i-check-l', 530, 7, 20, 20) : '');
}

function render(): void {
  PK.first = Math.floor(PK.idx / ROWS) * ROWS;
  let h = '';
  for (let i = PK.first; i < Math.min(PK.items.length, PK.first + ROWS); i++) {
    const it = PK.items[i];
    h += '<div id="pkr' + i + '" class="' + (i === PK.idx ? 'srowf' : 'srow') + '" style="left:0px;top:' + (i - PK.first) * ROW_STEP + 'px;width:560px;height:34px">' +
      rowInner(it, i === PK.idx) + '</div>';
  }
  setHtml(byId('pk-rows'), h);
  const pages = Math.ceil(PK.items.length / ROWS);
  setHtml(byId('pk-page'), pages > 1 ? Math.floor(PK.first / ROWS) + 1 + ' / ' + pages : '');
}

export function pickerOpen(): boolean {
  return PK.open;
}

/** focus: value to put the focus on (default: the current value) */
export function openPicker(title: string, items: PickItem[], current: string, onPick: (v: string) => void, focus?: string): void {
  make();
  PK.items = items;
  PK.current = current;
  PK.onPick = onPick;
  PK.idx = 0;
  const f = focus !== undefined ? focus : current;
  for (let i = 0; i < items.length; i++) if (items[i].value === f) PK.idx = i;
  PK.open = true;
  setHtml(byId('pk-title'), esc(title));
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
    setClass(byId('pkr' + o), 'srow');
    setClass(byId('pkr' + n), 'srowf');
    // the current-value check mark changes colour with the row
    if (PK.items[o].value === PK.current) setHtml(byId('pkr' + o), rowInner(PK.items[o], false));
    if (PK.items[n].value === PK.current) setHtml(byId('pkr' + n), rowInner(PK.items[n], true));
  }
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
  } else if (k === 'back' || k === 'exit') close();
  return true;
}
