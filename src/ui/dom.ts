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

// ---------------- app PNGs: decoded before first use ----------------
// An overlay built on its first open (player info, settings, pickers, toasts) drew its TEXT first and
// its PNG background a moment later (the PNG was fetched + decoded only then): a see-through panel for
// a frame. The backgrounds are loaded once at boot by detached Images (paint nothing) and kept
// referenced, so the first open paints the panel in one go.
// + the player's OSD icon buttons, normal and focused (osdbtns.ts)
const OB_ICONS = ['prev', 'rw', 'play', 'pause', 'ff', 'next', 'audio', 'sub', 'list', 'tune', 'info'];
const UI_PNGS = ['panel', 'panel-tall', 'panel-short', 'toast', 'toast-e', 'ov-osd-bot', 'knob', 'bubble', 'row-f', 'srow-f', 'ncard', 'm-nc', 'i-check-d', 'i-check-l'];
const KEEP: HTMLImageElement[] = [];

export function preloadUiPngs(): void {
  if (KEEP.length) return;
  for (let j = 0; j < OB_ICONS.length; j++) UI_PNGS.push('ob-' + OB_ICONS[j], 'ob-' + OB_ICONS[j] + '-f');
  for (let i = 0; i < UI_PNGS.length; i++) {
    try {
      const im = new Image();
      im.src = IMG.b + UI_PNGS[i] + '.png';
      KEEP.push(im);
    } catch (e) {
      /* no Image: nothing to warm */
    }
  }
}

/**
 * warm Maple's cache with an image a screen will show soon (prefetch: details poster / logo): a
 * detached Image (paints nothing), released once loaded (or after 5 s); 2 at a time, newest wins
 */
const WARM: { im: HTMLImageElement | null; t0: number; timer: ReturnType<typeof setTimeout> | null }[] = [];
let warmNext = 0;
export function warmImage(url: string): void {
  if (!url) return;
  if (!WARM.length) for (let i = 0; i < 2; i++) WARM.push({ im: null, t0: 0, timer: null });
  const w = WARM[warmNext];
  warmNext = (warmNext + 1) % WARM.length;
  try {
    if (!w.im) w.im = new Image();
    if (w.timer) clearTimeout(w.timer);
    w.im.src = url;
    w.t0 = new Date().getTime();
    const poll = function (): void {
      const im = w.im;
      if (!im) return;
      if (!im.complete && new Date().getTime() - w.t0 < 5000) {
        w.timer = setTimeout(poll, 200);
        return;
      }
      w.timer = null;
      im.src = '';
    };
    w.timer = setTimeout(poll, 200);
  } catch (e) {
    /* no Image */
  }
}

/**
 * one image loaded ahead by a detached Image (paints nothing) that KEEPS it (Maple's cache + decoded
 * copy) until the next set(): the seek transition's picture (player.ts). Completion = Image.complete
 * (Maple 5.1's onload is unreliable), polled by the caller through ready().
 */
export interface Preloader {
  /** start loading url (the same url again: nothing) */
  set(url: string): void;
  /** url was set last and has finished loading */
  ready(url: string): boolean;
  /** the url set last ('' = none) */
  url(): string;
  /** drop the image */
  clear(): void;
}

export function preloader(): Preloader {
  const st = { im: null as HTMLImageElement | null, url: '' };
  return {
    set(url: string): void {
      if (!url || url === st.url) return;
      try {
        if (!st.im) st.im = new Image();
        st.url = url;
        st.im.src = url;
      } catch (e) {
        st.url = '';
      }
    },
    ready(url: string): boolean {
      return !!url && url === st.url && !!st.im && !!st.im.complete;
    },
    url(): string {
      return st.url;
    },
    clear(): void {
      if (st.im && st.url) st.im.src = '';
      st.url = '';
    },
  };
}

// ---------------- server images: load queue ----------------
// Server images are emitted as an EMPTY fixed-size box (div.si) and loaded by a queue: at most IMG_MAX
// at a time (Maple's memory / decoder budget); entries whose box vanished are skipped. Each image is
// fetched by a detached `new Image()` (paints nothing) and, once complete, becomes the box's CSS
// background (from Maple's cache: no second request). Why not <img> (emulated Maple, research-img.mjs):
// an <img> without width/height that gets its src later is repainted from the SCREEN ORIGIN to the
// image's corner (a new box is invalidated at its parent-relative coordinates as if they were screen
// coordinates): every card image load / release on Home repainted 0,0 - 472x540 and more (1.2-2.6 Mpx per
// row change, ~2-4 s on the TV). A background on a fixed box repaints just the box, the image stays at
// its natural size (no scaling) and is cropped by the box (Jellyfin's fillWidth/fillHeight answer can be
// a few px bigger). Maple 5.1 does not reliably fire onload (and fires onerror for good images), so
// completion is detected by polling Image.complete (bounded per image).
const IMG_MAX = 3;
const IMG_TIMEOUT_MS = 8000;
interface IqActive {
  id: string;
  url: string;
  im: HTMLImageElement;
  t0: number;
}
const IQ = {
  n: 0,
  pending: [] as { id: string; url: string }[],
  active: [] as IqActive[],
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

/** url() value for CSS (no quotes: escape what would end it) */
function cssUrl(u: string): string {
  return 'url(' + u.replace(/[()'" ]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase()) + ')';
}

function iqDrop(a: IqActive): void {
  a.im.onload = null;
  a.im.onerror = null;
  a.im.src = '';
}

function iqTick(): void {
  IQ.armed = false;
  const now = new Date().getTime();
  const keep: IqActive[] = [];
  for (let i = 0; i < IQ.active.length; i++) {
    const a = IQ.active[i];
    const el = document.getElementById(a.id);
    if (!el) {
      iqDrop(a); // the page is gone: stop the download
      continue;
    }
    if (a.im.complete) {
      IQ.loaded++;
      el.style.backgroundImage = cssUrl(a.url);
      iqDrop(a); // the box holds it now (the cached copy: no second request)
    } else if (now - a.t0 > IMG_TIMEOUT_MS) {
      IQ.timeouts++;
      iqDrop(a);
    } else keep.push(a);
  }
  IQ.active = keep;
  while (IQ.active.length < IMG_MAX && IQ.pending.length) {
    const p = IQ.pending.shift() as { id: string; url: string };
    if (!document.getElementById(p.id)) continue;
    const im = new Image();
    im.onload = iqKick;
    im.onerror = iqKick;
    im.src = p.url;
    IQ.active.push({ id: p.id, url: p.url, im: im, t0: now });
  }
  if (IQ.active.length || IQ.pending.length) iqArm(250);
}

function iqKick(): void {
  clearTimeout(IQ.timer);
  IQ.armed = false;
  iqArm(0);
}

/**
 * server image in a fixed w x h box at (x, y): drawn at its NATURAL size (requested at the box size),
 * from the box's top left (cls 'sib': bottom left, e.g. logos smaller than their box), cropped by the
 * box; loaded by the queue
 */
export function photo(url: string, x: number, y: number, w: number, h: number, cls?: string): string {
  if (!url) return '';
  const id = 'si' + ++IQ.n;
  IQ.pending.push({ id: id, url: url });
  iqArm(0);
  return '<div id="' + id + '" class="si' + (cls ? ' ' + cls : '') + '" style="' + px(x, y, w, h) + '"></div>';
}

/** before replacing a container: drop its server images (the boxes' backgrounds) */
export function releaseImages(e: HTMLElement | null): void {
  if (!e) return;
  let boxes: { length: number; [i: number]: HTMLElement };
  try {
    boxes = e.getElementsByTagName('div');
  } catch (err) {
    return;
  }
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (b && b.id && b.id.indexOf('si') === 0 && b.style.backgroundImage) {
      b.style.backgroundImage = '';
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

/**
 * a container's skeleton, built ONCE (screen roots, overlays, plugin holders): nested markup is fine
 * here (it is not rebuilt per key); per-key changes then go to its existing elements
 */
export function buildOnce(e: HTMLElement | null, html: string): void {
  if (!e) return;
  (e as Cached).jcH = html;
  e.innerHTML = html;
}

/**
 * src of a FIXED-SIZE <img> (width + height attributes: asset()): only its box repaints. (An <img>
 * without them repaints from the screen origin; server images go through photo().)
 */
export function setImg(e: HTMLElement | null, url: string): void {
  if (!e) return;
  if (!url) {
    // release the decoded image
    if (e.getAttribute('src')) (e as HTMLImageElement).src = '';
    return;
  }
  if (e.getAttribute('src') !== url) e.setAttribute('src', url);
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

/** progress bar (track + accent fill) as HTML, solid colours only; two siblings (flat, see flatHtml) */
export function bar(x: number, y: number, w: number, h: number, frac: number): string {
  const f = Math.max(0, Math.min(1, frac));
  const fw = Math.round(w * f);
  return div('trk', x, y, w, h, '') + (fw > 0 ? div('fill', x, y, fw, h, '') : '');
}

// ---------------- flat regions ----------------
// Maple 5.1 invalidates a NEWLY inserted box at its parent-relative coordinates as if they were screen
// coordinates, plus the container's own box (tvemu/research-img*.mjs). An innerHTML rebuild of the Home
// strip (0,256 960x284) therefore repainted from y = the cards' relative top, and every nested child at
// (0,0) of its card (image, mask, badge) or inline text (<br>, <span>) pulled the box to the screen origin:
// 0,0 960x540 per row change. A FLAT REGION avoids both: a 0x0 anchor at the region's bottom-right corner
// (overflow visible) whose children are all direct children at negative offsets. Their relative boxes then
// lie off screen (ignored) and the anchor adds only that corner point: a rebuild repaints the bounding box
// of the old + new children (+ the corner), measured 0,256 960x284 for a Home strip instead of full screen.
// Rules for flat HTML: no nested elements (except none at all), no inline markup in text, every element's
// style starts with "left:Npx;top:Npx" in region coordinates (div / line / asset / photo / bar do).

/** the anchor of a flat region at (x, y, w, h) (its content: setFlat) */
export function flatRegion(id: string, x: number, y: number, w: number, h: number, extra?: string): string {
  return '<div id="' + id + '" style="left:' + (x + w) + 'px;top:' + (y + h) + 'px;width:0px;height:0px;overflow:visible' + (extra ? ';' + extra : '') + '"></div>';
}

/** region coordinates -> offsets from the anchor (the region's bottom-right corner) */
export function flatHtml(html: string, w: number, h: number): string {
  return html.replace(/left:(-?\d+)px;top:(-?\d+)px/g, function (_m: string, x: string, y: string) {
    return 'left:' + (Number(x) - w) + 'px;top:' + (Number(y) - h) + 'px';
  });
}

/** replace a flat region's content (html in region coordinates; frees old server images) */
export function setFlat(e: HTMLElement | null, html: string, w: number, h: number): boolean {
  return setPage(e, flatHtml(html, w, h));
}

/** colour key hint: coloured letter + label ("C Szukaj") */
export function keyHint(key: 'red' | 'green' | 'yellow' | 'blue', letter: string, label: string): string {
  return '<span class="k' + key.charAt(0) + '">' + letter + '</span> ' + esc(label);
}
