import { IMG } from '../config';
// Focus ring: 4 thin bars around the focused element + optional caption lines + a counter, as tiny
// DOM elements above the (static) screen content. On Maple 5.1 the repaint cost is the dirty
// bounding box (~0.7 Mpx/s), so a focus move must never touch a big element: rows, grids and lists
// stay static and only these slivers move (TV-measured 55-80 ms per move).
// The horizontal bars carry the accent gradient (#00a4dc -> #aa5cc3) as pre-rendered PNGs at their
// exact width (gen-assets.mjs RING_WIDTHS); the vertical bars are the two end colours.
import { esc } from '../util';
import { uiGen } from '../app';

const R = {
  /** UI generation the DOM was built for (language switch rebuilds everything) */
  uiGen: -1,
  bars: [] as HTMLElement[],
  cap1: null as HTMLElement | null,
  cap2: null as HTMLElement | null,
  count: null as HTMLElement | null,
  made: false,
  last: '',
  lastW: -1,
  c1: '',
  c2: '',
  cn: '',
};

export const BAR = 3;
/** widths (w + 2 * (BAR + 1)) with a gradient bar PNG - keep in sync with gen-assets.mjs */
export const RING_WIDTHS = [108, 128, 216, 904];

const A1 = '#00a4dc';
const A2 = '#aa5cc3';

function el(z: number): HTMLElement {
  const d = document.createElement('div');
  const st = d.style;
  st.left = '-100px';
  st.top = '-100px';
  st.width = '1px';
  st.height = '1px';
  st.zIndex = String(z);
  st.overflow = 'hidden';
  st.visibility = 'hidden';
  (document.getElementById('app') || document.body).appendChild(d);
  return d;
}

function make(): void {
  if (R.made && R.uiGen === uiGen()) return;
  R.uiGen = uiGen();
  R.made = true;
  // a UI rebuild (language switch) removed the old elements: start from fresh ones, drop the caches
  R.bars = [];
  R.last = '';
  R.lastW = -1;
  R.c1 = '';
  R.c2 = '';
  R.cn = '';
  for (let i = 0; i < 4; i++) {
    const b = el(30);
    b.style.backgroundColor = i === 3 ? A2 : A1;
    R.bars.push(b);
  }
  R.cap1 = el(30);
  R.cap1.className = 't c s14 b c1';
  R.cap2 = el(30);
  R.cap2.className = 't c s12 c2';
  R.count = el(30);
  R.count.className = 't s13 c2';
}

function place(d: HTMLElement, x: number, y: number, w: number, h: number): void {
  const st = d.style;
  st.left = x + 'px';
  st.top = y + 'px';
  st.width = w + 'px';
  st.height = h + 'px';
  st.visibility = 'visible';
}

function hbar(b: HTMLElement, w: number): void {
  if (RING_WIDTHS.indexOf(w) >= 0) {
    b.style.backgroundImage = 'url(' + IMG.b + 'fr-' + w + '.png)';
    b.style.backgroundRepeat = 'no-repeat';
  } else b.style.backgroundImage = 'none';
}

/** frame around the rect (x, y, w, h) in screen px + up to two caption lines centred below */
export function ringShow(x: number, y: number, w: number, h: number, l1?: string, l2?: string, capW?: number): void {
  make();
  const key = x + ',' + y + ',' + w + ',' + h + '|' + (l1 || '') + '|' + (l2 || '');
  if (key === R.last) return;
  R.last = key;
  const o = BAR + 1;
  const W = w + 2 * o;
  if (W !== R.lastW) {
    R.lastW = W;
    hbar(R.bars[0], W);
    hbar(R.bars[1], W);
  }
  place(R.bars[0], x - o, y - o, W, BAR); // top
  place(R.bars[1], x - o, y + h + 1, W, BAR); // bottom
  place(R.bars[2], x - o, y - o, BAR, h + 2 * o); // left
  place(R.bars[3], x + w + 1, y - o, BAR, h + 2 * o); // right
  const c1 = R.cap1!;
  const c2 = R.cap2!;
  if (l1) {
    const cw = capW || w + 48;
    const cx = x + Math.round(w / 2 - cw / 2);
    if (R.c1 !== l1) {
      R.c1 = l1;
      c1.innerHTML = esc(l1);
    }
    place(c1, cx, y + h + 8, cw, 20);
    if (l2) {
      if (R.c2 !== l2) {
        R.c2 = l2;
        c2.innerHTML = esc(l2);
      }
      place(c2, cx, y + h + 27, cw, 18);
    } else c2.style.visibility = 'hidden';
  } else {
    c1.style.visibility = 'hidden';
    c2.style.visibility = 'hidden';
  }
}

/** frame only (no captions) */
export function ringBox(x: number, y: number, w: number, h: number): void {
  ringShow(x, y, w, h, '', '', 0);
}

/** small "n / total" label */
export function counterShow(x: number, y: number, s: string): void {
  make();
  const c = R.count!;
  if (R.cn !== s) {
    R.cn = s;
    c.innerHTML = esc(s);
  }
  place(c, x, y, 120, 18);
}

export function counterHide(): void {
  if (R.count) R.count.style.visibility = 'hidden';
}

export function ringHide(): void {
  if (!R.made) return;
  R.last = '';
  for (let i = 0; i < R.bars.length; i++) R.bars[i].style.visibility = 'hidden';
  (R.cap1!).style.visibility = 'hidden';
  (R.cap2!).style.visibility = 'hidden';
  (R.count!).style.visibility = 'hidden';
}
