import { IMG } from '../config';
// DOM helpers for the Maple 5.1 renderer (0.5.0). Everything is absolutely positioned with fixed
// sizes (no reflow), built as HTML strings (one innerHTML per container = one repaint), and only
// touched when a value really changes (Maple repaints the dirty bounding box at ~0.7 Mpx/s).
// CSS 2.1 only: no rgba backgrounds, no radius/shadow/transform/flex (see check-css.mjs).
import { esc } from '../util';

export { esc };

/** "left:..;top:..;width:..;height:.." */
export function px(x: number, y: number, w: number, h: number): string {
  return 'left:' + x + 'px;top:' + y + 'px;width:' + w + 'px;height:' + h + 'px';
}

/** absolutely positioned div as HTML */
export function div(cls: string, x: number, y: number, w: number, h: number, inner: string, extra?: string): string {
  return '<div class="' + cls + '" style="' + px(x, y, w, h) + (extra ? ';' + extra : '') + '">' + inner + '</div>';
}

/** asset image (public/img) drawn at its exact native size */
export function asset(name: string, x: number, y: number, w: number, h: number, id?: string): string {
  return '<img' + (id ? ' id="' + id + '"' : '') + ' src="' + IMG.b + '' + name + '.png" width="' + w + '" height="' + h + '" style="left:' + x + 'px;top:' + y + 'px">';
}

// ---------------- server images: load queue ----------------
// Server images are emitted WITHOUT src and loaded by a queue: at most IMG_MAX at a time (Maple's
// memory / decoder budget), newest page first (entries whose element vanished are skipped).
// Maple 5.1 does not reliably fire onload (and fires onerror for good images), so nothing is ever
// hidden and completion is detected by polling img.complete (bounded per image).
const IMG_MAX = 3;
const IMG_TIMEOUT_MS = 8000;
const IQ = {
  n: 0,
  pending: [] as { id: string; url: string }[],
  active: [] as { id: string; el: HTMLImageElement; t0: number }[],
  timer: 0 as unknown as ReturnType<typeof setTimeout>,
  armed: false,
  loaded: 0,
  timeouts: 0,
  released: 0,
};

function iqArm(ms: number): void {
  if (IQ.armed) return;
  IQ.armed = true;
  IQ.timer = setTimeout(iqTick, ms);
}

function iqTick(): void {
  IQ.armed = false;
  const now = new Date().getTime();
  const keep: typeof IQ.active = [];
  for (let i = 0; i < IQ.active.length; i++) {
    const a = IQ.active[i];
    if (document.getElementById(a.id) !== a.el) continue; // removed
    if (a.el.complete) IQ.loaded++;
    else if (now - a.t0 > IMG_TIMEOUT_MS) IQ.timeouts++;
    else keep.push(a);
  }
  IQ.active = keep;
  while (IQ.active.length < IMG_MAX && IQ.pending.length) {
    const p = IQ.pending.shift() as { id: string; url: string };
    const el = document.getElementById(p.id) as HTMLImageElement | null;
    if (!el) continue;
    el.onload = iqKick;
    el.onerror = iqKick;
    el.src = p.url;
    IQ.active.push({ id: p.id, el: el, t0: now });
  }
  if (IQ.active.length || IQ.pending.length) iqArm(250);
}

function iqKick(): void {
  clearTimeout(IQ.timer);
  IQ.armed = false;
  iqArm(0);
}

/**
 * server image at its NATURAL size (never scaled: requested at the drawn size; a slightly bigger
 * answer, e.g. 209x117 for 208x117, is cropped by the parent's overflow:hidden), loaded by the queue
 */
export function photo(url: string, x: number, y: number): string {
  if (!url) return '';
  const id = 'si' + ++IQ.n;
  IQ.pending.push({ id: id, url: url });
  iqArm(0);
  return '<img id="' + id + '" class="si" style="left:' + x + 'px;top:' + y + 'px">';
}

/** before replacing a container: stop/free its server images (src='' releases the decoded image) */
export function releaseImages(e: HTMLElement | null): void {
  if (!e) return;
  let imgs: { length: number; [i: number]: HTMLImageElement };
  try {
    imgs = e.getElementsByTagName('img');
  } catch (err) {
    return;
  }
  for (let i = 0; i < imgs.length; i++) {
    const im = imgs[i];
    if (im && im.className === 'si' && im.getAttribute('src')) {
      im.onload = null;
      im.onerror = null;
      im.src = '';
      IQ.released++;
    }
  }
}

/** replace a container that holds server images (frees the old ones first) */
export function setPage(e: HTMLElement | null, html: string): boolean {
  if (!e) return false;
  releaseImages(e);
  return setHtml(e, html);
}

export function imgStats(): string {
  return 'imgq active ' + IQ.active.length + ' pending ' + IQ.pending.length + ' loaded ' + IQ.loaded + ' timeouts ' + IQ.timeouts + ' released ' + IQ.released;
}

/** single line of text, ellipsis by CSS (white-space:nowrap + text-overflow) */
export function line(cls: string, x: number, y: number, w: number, h: number, s: string): string {
  return div('t ' + cls, x, y, w, h, esc(s));
}

export function byId(id: string): HTMLElement | null {
  return document.getElementById(id);
}

type Cached = HTMLElement & { jcH?: string; jcV?: string; jcD?: string; jcC?: string };

/** create an absolutely positioned div under parent */
export function mk(parent: HTMLElement, id: string, cls: string, x: number, y: number, w: number, h: number): HTMLElement {
  const d = document.createElement('div');
  if (id) d.id = id;
  if (cls) d.className = cls;
  const st = d.style;
  st.left = x + 'px';
  st.top = y + 'px';
  st.width = w + 'px';
  st.height = h + 'px';
  parent.appendChild(d);
  return d;
}

/** innerHTML only when it differs from what this code set last time */
export function setHtml(e: HTMLElement | null, html: string): boolean {
  if (!e) return false;
  const c = e as Cached;
  if (c.jcH === html) return false;
  c.jcH = html;
  e.innerHTML = html;
  return true;
}

/** escaped text */
export function setText(e: HTMLElement | null, s: string): boolean {
  return setHtml(e, esc(s));
}

export function setClass(e: HTMLElement | null, cls: string): void {
  if (!e) return;
  const c = e as Cached;
  if (c.jcC === cls) return;
  c.jcC = cls;
  e.className = cls;
}

/** visibility (keeps the box; cheapest show/hide for small elements) */
export function vis(e: HTMLElement | null, on: boolean): void {
  if (!e) return;
  const c = e as Cached;
  const v = on ? 'visible' : 'hidden';
  if (c.jcV === v) return;
  c.jcV = v;
  e.style.visibility = v;
}

/** display block/none (whole screens / containers) */
export function disp(e: HTMLElement | null, on: boolean): void {
  if (!e) return;
  const c = e as Cached;
  const v = on ? 'block' : 'none';
  if (c.jcD === v) return;
  c.jcD = v;
  e.style.display = v;
}

export function move(e: HTMLElement | null, x: number, y: number, w?: number, h?: number): void {
  if (!e) return;
  const st = e.style;
  st.left = x + 'px';
  st.top = y + 'px';
  if (w !== undefined) st.width = w + 'px';
  if (h !== undefined) st.height = h + 'px';
}

/** progress bar (track + accent fill) as HTML, solid colours only */
export function bar(x: number, y: number, w: number, h: number, frac: number): string {
  const f = Math.max(0, Math.min(1, frac));
  const fw = Math.round(w * f);
  return div('trk', x, y, w, h, fw > 0 ? div('fill', 0, 0, fw, h, '') : '');
}

/** colour key hint: coloured letter + label ("C Szukaj") */
export function keyHint(key: 'red' | 'green' | 'yellow' | 'blue', letter: string, label: string): string {
  return '<span class="k' + key.charAt(0) + '">' + letter + '</span> ' + esc(label);
}
