// In-app text subtitles: WebVTT from Jellyfin (/Videos/{id}/{msId}/Subtitles/{idx}/0/Stream.vtt,
// converted server-side from srt/ass/...). 0.5.18: parsing 1611 cues in one go blocked SpiderMonkey
// 1.6 for ~10 s (before Play!), so the text is walked INCREMENTALLY with indexOf in time-boxed
// slices (setTimeout between them); cues are compact parallel arrays (start ms, end ms, raw text)
// and turned into HTML only when shown. cueIndex() works on whatever is parsed so far.
import { log } from '../debug';
import { request } from '../net';
import { settings } from '../settings';
import { esc } from '../util';
import { t } from '../i18n';

const SLICE_MS = 10;
const SLICE_GAP_MS = 20;
/** start this much before the position (a cue may already be running) */
const LEAD_MS = 8000;

/** cues parsed from one region of the text (regions are time-ordered, non-overlapping) */
interface Chunk {
  s: number[];
  e: number[];
  t: string[];
  /** text offset where the region starts / next unparsed offset / where it must stop */
  start: number;
  pos: number;
  stop: number;
}

const SB = {
  chunks: [] as Chunk[],
  cur: -2,
  delay: 0,
  gen: 0,
  text: '',
  slices: 0,
  maxSlice: 0,
  t0: 0,
  /** position (ms) the viewer is at: parsed first */
  focusMs: 0,
  firstReady: false,
  timer: 0 as unknown as ReturnType<typeof setTimeout>,
  /** called after each parsed slice (the player re-checks the cue at the current position) */
  onProgress: null as null | (() => void),
};

/** "hh:mm:ss.mmm" | "mm:ss.mmm" (',' allowed) between a..b -> ms; NaN if malformed */
function tsMs(x: string, a: number, b: number): number {
  let total = 0;
  let cur = 0;
  let frac = 0;
  let fracDiv = 0;
  let digits = 0;
  for (let i = a; i < b; i++) {
    const c = x.charCodeAt(i);
    if (c >= 48 && c <= 57) {
      digits++;
      if (fracDiv) {
        if (fracDiv < 1000) {
          frac = frac * 10 + (c - 48);
          fracDiv *= 10;
        }
      } else cur = cur * 10 + (c - 48);
    } else if (c === 58) {
      total = (total + cur) * 60; // ':'
      cur = 0;
    } else if (c === 46 || c === 44) fracDiv = 1; // '.' / ','
    else if (c === 32 || c === 9) {
      if (digits) break;
    } else break;
  }
  if (!digits) return NaN;
  const ms = fracDiv > 1 ? Math.round((frac * 1000) / fracDiv) : 0;
  return (total + cur) * 1000 + ms;
}

/** offset of the first cue timing line that STARTS at or after `off` (text length if none) */
function blockStart(off: number): number {
  const x = SB.text;
  let p = off;
  for (;;) {
    const arrow = x.indexOf('-->', p);
    if (arrow < 0) return x.length;
    const ls = x.lastIndexOf('\n', arrow) + 1;
    if (ls >= off) return ls;
    p = arrow + 3;
  }
}

/** start time of the cue whose timing line starts at `ls` */
function startAt(ls: number): number {
  const x = SB.text;
  const arrow = x.indexOf('-->', ls);
  return arrow < 0 ? NaN : tsMs(x, ls, arrow);
}

/** bisect the raw text for the cue block at ~ms (about log2(len/64) probes) */
function seekOffset(ms: number): number {
  const n = SB.text.length;
  let lo = 0;
  let hi = n;
  let probes = 0;
  while (hi - lo > 64 && probes < 40) {
    probes++;
    const mid = (lo + hi) >> 1;
    const b = blockStart(mid);
    if (b >= hi) {
      hi = mid;
      continue;
    }
    const t = startAt(b);
    if (isNaN(t) || t < ms) lo = mid;
    else hi = mid;
  }
  return blockStart(lo);
}

/** parse cues of chunk c for at most SLICE_MS (time checked every 5 cues); true when done */
function parseChunk(c: Chunk): boolean {
  const x = SB.text;
  const t0 = new Date().getTime();
  let count = 0;
  while (c.pos < c.stop) {
    if (++count % 5 === 0 && new Date().getTime() - t0 > SLICE_MS) return false;
    const arrow = x.indexOf('-->', c.pos);
    if (arrow < 0 || arrow >= c.stop) {
      c.pos = c.stop;
      break;
    }
    const lineStart = x.lastIndexOf('\n', arrow) + 1;
    let lineEnd = x.indexOf('\n', arrow);
    if (lineEnd < 0) lineEnd = x.length;
    const s = tsMs(x, lineStart, arrow);
    let b = arrow + 3;
    while (b < lineEnd && x.charCodeAt(b) === 32) b++;
    const e = tsMs(x, b, lineEnd);
    // cue text: up to 3 lines until an empty line (kept as offsets until the end: no string growth)
    let p = lineEnd + 1;
    let bodyA = -1;
    let bodyB = -1;
    let lines = 0;
    while (p < x.length) {
      let le = x.indexOf('\n', p);
      if (le < 0) le = x.length;
      let q = le;
      if (q > p && x.charCodeAt(q - 1) === 13) q--; // \r
      if (q <= p) {
        p = le + 1;
        break;
      }
      if (lines < 3) {
        if (bodyA < 0) bodyA = p;
        bodyB = q;
      }
      lines++;
      p = le + 1;
    }
    c.pos = p;
    if (isNaN(s) || isNaN(e) || bodyA < 0) continue;
    c.s.push(s);
    c.e.push(e);
    c.t.push(x.substring(bodyA, bodyB));
  }
  return true;
}

/** the chunk whose text region holds `off` (or -1) */
function chunkFor(off: number): number {
  for (let i = 0; i < SB.chunks.length; i++) {
    const c = SB.chunks[i];
    if (off >= c.start && off < c.stop) return i;
  }
  return -1;
}

/** new chunk starting at text offset `off`: splits the region of whatever chunk covers it */
function addChunk(off: number): Chunk {
  const i = chunkFor(off);
  let stop = SB.text.length;
  for (let k = 0; k < SB.chunks.length; k++) if (SB.chunks[k].start > off && SB.chunks[k].start < stop) stop = SB.chunks[k].start;
  if (i >= 0) {
    const c = SB.chunks[i];
    // the old chunk keeps what it already parsed and stops where the new one starts
    if (c.pos > off) off = c.pos; // already parsed there: continue after it
    c.stop = Math.min(c.stop, off);
  }
  const nc: Chunk = { s: [], e: [], t: [], start: off, pos: off, stop: stop };
  let at = 0;
  while (at < SB.chunks.length && SB.chunks[at].start < off) at++;
  SB.chunks.splice(at, 0, nc);
  return nc;
}

/** is time ms covered by parsed cues? */
function covered(ms: number): boolean {
  for (let i = 0; i < SB.chunks.length; i++) {
    const c = SB.chunks[i];
    if (!c.s.length) continue;
    const doneTo = c.pos >= c.stop ? (SB.chunks[i + 1] && SB.chunks[i + 1].s.length ? SB.chunks[i + 1].s[0] : Infinity) : c.e[c.e.length - 1];
    if (ms >= (c.start === 0 ? 0 : c.s[0]) && ms <= doneTo) return true;
  }
  return false;
}

/** next chunk to work on: the one at the focus position first, then forward, then the rest */
function nextChunk(): Chunk | null {
  let best: Chunk | null = null;
  for (let i = 0; i < SB.chunks.length; i++) {
    const c = SB.chunks[i];
    if (c.pos >= c.stop) continue;
    const first = c.s.length ? c.s[0] : startAt(c.start);
    if (first <= SB.focusMs + LEAD_MS) best = c; // the last one starting before the focus
  }
  if (best) return best;
  for (let j = 0; j < SB.chunks.length; j++) if (SB.chunks[j].pos < SB.chunks[j].stop) return SB.chunks[j];
  return null;
}

function step(gen: number): void {
  if (gen !== SB.gen) return;
  const c = nextChunk();
  if (!c) return;
  const t0 = new Date().getTime();
  const before = c.s.length;
  const done = parseChunk(c);
  const dt = new Date().getTime() - t0;
  SB.slices++;
  if (dt > SB.maxSlice) SB.maxSlice = dt;
  if (dt > 100) log('subs', 'slow slice #' + SB.slices + ': ' + dt + ' ms, ' + (c.s.length - before) + ' cues, offset ' + c.pos + '/' + SB.text.length);
  if (!SB.firstReady && covered(SB.focusMs)) {
    SB.firstReady = true;
    log('subs', 'first cue at position ready in ' + (new Date().getTime() - SB.t0) + ' ms (' + SB.slices + ' slices)');
  }
  SB.cur = -2;
  if (SB.onProgress) SB.onProgress();
  if (nextChunk()) {
    SB.timer = setTimeout(function () {
      step(gen);
    }, done ? 0 : SLICE_GAP_MS);
    return;
  }
  let n = 0;
  for (let i = 0; i < SB.chunks.length; i++) n += SB.chunks[i].s.length;
  log('subs', n + ' cues parsed in ' + SB.slices + ' slices, max slice ' + SB.maxSlice + ' ms, total ' + (new Date().getTime() - SB.t0) + ' ms');
}

/** viewer is at time sec: if that part is not parsed yet, parse it next (bisect into the text) */
export function subsFocus(sec: number): void {
  if (!SB.text && !SB.chunks.length) return;
  const ms = Math.max(0, (sec - SB.delay) * 1000 - LEAD_MS);
  SB.focusMs = ms;
  if (!SB.text || covered(ms + LEAD_MS)) return;
  const off = seekOffset(ms);
  if (chunkFor(off) < 0 || SB.chunks[chunkFor(off)].pos <= off) addChunk(off);
  SB.firstReady = false;
  SB.t0 = new Date().getTime();
  clearTimeout(SB.timer);
  const gen = SB.gen;
  SB.timer = setTimeout(function () {
    step(gen);
  }, 0);
}

/** WebVTT / SRT text -> cues, synchronously (tests / small files); returns the cue count */
export function parseCues(text: string): number {
  clearSubs();
  SB.text = text;
  const c = addChunk(0);
  while (!parseChunk(c)) {
    /* continue */
  }
  return c.s.length;
}

export function subsUrl(itemId: string, msId: string, index: number): string {
  return settings.server + '/Videos/' + itemId + '/' + msId + '/Subtitles/' + index + '/0/Stream.vtt?ApiKey=' + settings.token;
}

export function setSubsListener(fn: (() => void) | null): void {
  SB.onProgress = fn;
}

export function clearSubs(): void {
  SB.gen++;
  clearTimeout(SB.timer);
  SB.chunks = [];
  SB.text = '';
  SB.cur = -2;
  SB.firstReady = false;
}

/** download, then parse position-first (startSec = where playback is) */
export function loadSubs(url: string, startSec?: number): void {
  clearSubs();
  const gen = SB.gen;
  const t0 = new Date().getTime();
  SB.focusMs = Math.max(0, (startSec || 0) * 1000 - LEAD_MS);
  request('GET', url, {}, null, 30000).then(
    (r) => {
      if (gen !== SB.gen) return;
      if (r.status !== 200) {
        log('subs', 'HTTP ' + r.status);
        return;
      }
      SB.text = r.text || '';
      SB.slices = 0;
      SB.maxSlice = 0;
      SB.t0 = new Date().getTime();
      const tb = new Date().getTime();
      const off = SB.focusMs > 0 ? seekOffset(SB.focusMs) : 0;
      if (off > 0) addChunk(0).stop = off; // the beginning: parsed after the position
      addChunk(off);
      log('subs', 'downloaded ' + SB.text.length + ' chars in ' + (SB.t0 - t0) + ' ms, position ' + Math.round(SB.focusMs / 1000) + ' s at offset ' + off + ' (bisect ' + (new Date().getTime() - tb) + ' ms)');
      SB.timer = setTimeout(function () {
        step(gen);
      }, 0);
    },
    (e: unknown) => log('subs', 'load failed: ' + ((e as Error).message || e)),
  );
}

/** the subtitle box classes for the appearance settings (size, black box behind the text) */
export function subClass(): string {
  return 'sub sub-' + settings.subSize + (settings.subBox ? '' : ' subnb');
}

/** the text size setting by name */
export function subSizeName(): string {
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

/** set by the player: repaint the current cue after an appearance change */
export const subsHooks = { appearance: function (): void {} };

export function subsDelay(): number {
  return SB.delay;
}

export function setSubsDelay(d: number): void {
  SB.delay = Math.round(d * 10) / 10;
  SB.cur = -2;
}

/**
 * cue active at media time t (s) among the cues parsed so far (-1 = none). The id encodes
 * chunk * 100000 + index (no flattening: chunks are already in time order).
 */
export function cueIndex(t: number): number {
  const x = (t - SB.delay) * 1000;
  for (let k = SB.chunks.length - 1; k >= 0; k--) {
    const S = SB.chunks[k].s;
    const n = S.length;
    if (!n || S[0] > x) continue;
    let lo = 0;
    let hi = n - 1;
    let found = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (S[mid] <= x) {
        found = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    return found >= 0 && x < SB.chunks[k].e[found] ? k * 100000 + found : -1;
  }
  return -1;
}

/** cue text lines: tags stripped except <i>/<b>, ASS {\..} overrides dropped, max 2 lines */
function cueHtmlLines(i: number): string[] {
  if (i < 0) return [];
  const c = SB.chunks[Math.floor(i / 100000)];
  const raw = c ? c.t[i % 100000] : undefined;
  if (raw === undefined) return [];
  const src = raw.split('\n');
  const out: string[] = [];
  for (let k = 0; k < src.length && out.length < 2; k++) {
    const l = src[k].replace(/<(?!\/?[ib]>)[^>]*>/g, '').replace(/\{\\[^}]*\}/g, '');
    if (l) out.push(esc(l).replace(/&lt;(\/?[ib])&gt;/g, '<$1>'));
  }
  return out;
}

/** cue as HTML lines, each in a <span> (black box behind the text, see .sub in app.css) */
export function cueHtml(i: number): string {
  const l = cueHtmlLines(i);
  for (let k = 0; k < l.length; k++) l[k] = '<span>' + l[k] + '</span>';
  return l.join('<br>');
}

/** plain text lines of a cue (tags dropped) */
export function cueLines(i: number): string[] {
  const l = cueHtmlLines(i);
  for (let k = 0; k < l.length; k++) l[k] = l[k].replace(/<\/?[ib]>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  return l;
}
