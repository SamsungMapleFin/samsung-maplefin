// On-screen keyboard (fallback when the TV's native IME is not available: desktop emulator,
// firmware emulator, ime2.js failing). Bottom panel 960x300; focus = class swap on two 60x40 keys
// (tiny dirty box); typing changes one text line.
import { t } from '../i18n';
import { app, uiGen } from '../app';
import type { Key } from '../platform/types';
import { buildOnce, byId, div, esc, mk, setClass, setHtml, vis } from './dom';

const ROWS_ABC = ['abcdefghij', 'klmnopqrst', 'uvwxyz.-:/', '1234567890']; // ':' '/' for server addresses
const ROWS_PL = ['ąćęłńóśźż!', // i18n-allow (letters of the accent layout)
  '_@,;?!+=~^', '()[]#$%&*\'', '1234567890'];
/** special keys: ids; labels are symbols or i18n keys */
const SPECIAL = ['Aa', 'acc', 'space', 'del', 'ok'];
const ACC_LABEL = '\u0105\u0119'; // accent layout toggle (shows two accented letters)

function specialLabel(id: string): string {
  return id === 'Aa' ? 'Aa' : id === 'acc' ? ACC_LABEL : t(id);
}
const PY = 220; // the special keys row ends 18 px above the screen edge (overscan)
const KX = 160;
const KY = 86; // keys top inside the panel (special row ends at 302 < 304)

const K = {
  /** UI generation the DOM was built for (language switch rebuilds everything) */
  uiGen: -1,
  open: false,
  made: false,
  r: 0,
  c: 0,
  upper: false,
  pl: false,
  value: '',
  password: false,
  onDone: null as ((v: string) => void) | null,
  onCancel: null as (() => void) | null,
  root: null as HTMLElement | null,
};

export interface OskOpts {
  title: string;
  value: string;
  password: boolean;
  onDone(v: string): void;
  onCancel(): void;
}

function keyId(r: number, c: number): string {
  return 'osk-' + r + '-' + c;
}

function label(r: number, c: number): string {
  if (r === 4) return specialLabel(SPECIAL[c]);
  const ch = (K.pl ? ROWS_PL : ROWS_ABC)[r].charAt(c);
  return K.upper ? ch.toUpperCase() : ch;
}

function keysHtml(): string {
  let h = '';
  for (let r = 0; r < 4; r++) for (let c = 0; c < 10; c++) h += '<div id="' + keyId(r, c) + '" class="key" style="left:' + (KX + c * 64) + 'px;top:' + (KY + r * 44) + 'px;width:60px;height:40px">' + esc(label(r, c)) + '</div>';
  for (let s = 0; s < 5; s++) h += '<div id="' + keyId(4, s) + '" class="keyw" style="left:' + (KX + s * 128) + 'px;top:' + (KY + 4 * 44) + 'px;width:124px;height:40px">' + esc(specialLabel(SPECIAL[s])) + '</div>';
  return h;
}

function cls(r: number, _c: number, f: boolean): string {
  return r === 4 ? (f ? 'keywf' : 'keyw') : f ? 'keyf' : 'key';
}

function make(): void {
  if (K.made && K.uiGen === uiGen()) return;
  K.uiGen = uiGen();
  K.made = true;
  const root = mk(byId('app')!, 'osk', 'sf', 0, PY, 960, 540 - PY);
  root.style.zIndex = '35'; // above the focus ring (30)
  root.style.visibility = 'hidden';
  K.root = root;
  buildOnce(root, div('line', 0, 0, 960, 2, '') +
    '<div id="osk-title" class="t s15 c2" style="left:160px;top:14px;width:640px;height:20px"></div>' +
    '<div class="fls" style="left:160px;top:38px;width:600px;height:46px"></div>' +
    '<div id="osk-val" class="t s18 c1" style="left:178px;top:50px;width:564px;height:24px"></div>' +
    '<div id="osk-keys" style="left:0px;top:0px;width:960px;height:' + (540 - PY) + 'px">' + keysHtml() + '</div>');
}

function showValue(): void {
  const v = K.password ? new Array(K.value.length + 1).join('*') : K.value;
  setHtml(byId('osk-val'), esc(v) + '<span class="ca">_</span>');
}

function focusKey(r: number, c: number, f: boolean): void {
  setClass(byId(keyId(r, c)), cls(r, c, f));
}

function relabel(): void {
  for (let r = 0; r < 4; r++) for (let c = 0; c < 10; c++) setHtml(byId(keyId(r, c)), esc(label(r, c)));
}

export function oskOpen(): boolean {
  return K.open;
}

export function openOsk(o: OskOpts): void {
  make();
  if (K.open) focusKey(K.r, K.c, false);
  K.open = true;
  K.value = o.value || '';
  K.password = o.password;
  K.onDone = o.onDone;
  K.onCancel = o.onCancel;
  K.r = 0;
  K.c = 0;
  setHtml(byId('osk-title'), esc(o.title));
  showValue();
  focusKey(0, 0, true);
  vis(K.root, true);
}

export function closeOsk(): void {
  if (!K.open) return;
  K.open = false;
  focusKey(K.r, K.c, false);
  vis(K.root, false);
  app.platform.focusAnchor();
}

function moveTo(r: number, c: number): void {
  if (r === K.r && c === K.c) return;
  focusKey(K.r, K.c, false);
  K.r = r;
  K.c = c;
  focusKey(r, c, true);
}

function press(): void {
  if (K.r < 4) {
    K.value += label(K.r, K.c);
    showValue();
    return;
  }
  const s = SPECIAL[K.c];
  if (s === 'Aa') {
    K.upper = !K.upper;
    relabel();
  } else if (s === 'acc') {
    K.pl = !K.pl;
    relabel();
  } else if (s === 'space') {
    K.value += ' ';
    showValue();
  } else if (s === 'del') {
    K.value = K.value.substring(0, K.value.length - 1);
    showValue();
  } else done();
}

function done(): void {
  const cb = K.onDone;
  const v = K.value;
  closeOsk();
  if (cb) cb(v);
}

/** keys while the keyboard is open (all swallowed) */
export function oskKey(k: Key): boolean {
  if (k === 'left') moveTo(K.r, K.r === 4 ? (K.c + 4) % 5 : (K.c + 9) % 10);
  else if (k === 'right') moveTo(K.r, K.r === 4 ? (K.c + 1) % 5 : (K.c + 1) % 10);
  else if (k === 'up') {
    if (K.r === 4) moveTo(3, K.c * 2);
    else if (K.r > 0) moveTo(K.r - 1, K.c);
  } else if (k === 'down') {
    if (K.r === 3) moveTo(4, Math.floor(K.c / 2));
    else if (K.r < 3) moveTo(K.r + 1, K.c);
  } else if (k === 'enter') press();
  else if (k === 'green' || k === 'play') done();
  else if (k === 'red') {
    K.value = K.value.substring(0, K.value.length - 1);
    showValue();
  } else if (k.length === 1 && k >= '0' && k <= '9') {
    K.value += k;
    showValue();
  } else if (k === 'back' || k === 'exit') {
    const cb = K.onCancel;
    closeOsk();
    if (cb) cb();
  }
  return true;
}
