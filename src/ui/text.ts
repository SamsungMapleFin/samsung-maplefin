// Multi-line text clamping with the Arial width tables (fontmetrics.ts): the DOM has no
// line-clamp on Maple, so paragraphs are wrapped here and the last line gets an ellipsis.
// Output is HTML (escaped lines joined with <br>) for a fixed-height box.
import { textWidth } from './fontmetrics';
import { esc } from '../util';

/** cut s to fit maxW px, appending "…" when cut */
export function ellipsize(s: string, maxW: number, size: number, bold?: boolean): string {
  if (textWidth(s, size, bold) <= maxW) return s;
  const ell = '…';
  const ew = textWidth(ell, size, bold);
  let lo = 0;
  let hi = s.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (textWidth(s.substring(0, mid), size, bold) + ew <= maxW) lo = mid;
    else hi = mid - 1;
  }
  return s.substring(0, lo).replace(/[\s,.;:-]+$/, '') + ell;
}

/** word-wrap into at most `lines` lines of maxW px; returns the lines (last one ellipsized) */
export function wrap(s: string, maxW: number, size: number, lines: number, bold?: boolean): string[] {
  const words = String(s || '').replace(/\s+/g, ' ').replace(/^ | $/g, '').split(' ');
  const out: string[] = [];
  let cur = '';
  let i = 0;
  for (; i < words.length; i++) {
    const w = words[i];
    if (!w) continue;
    const t = cur ? cur + ' ' + w : w;
    if (textWidth(t, size, bold) <= maxW || !cur) {
      cur = t;
      continue;
    }
    out.push(cur);
    cur = w;
    if (out.length === lines) break;
  }
  if (out.length < lines && cur) {
    out.push(cur);
    cur = '';
    i = words.length;
  }
  if (out.length > lines) out.length = lines;
  const rest = i < words.length || cur;
  if (out.length && (rest || textWidth(out[out.length - 1], size, bold) > maxW)) {
    const last = out[out.length - 1] + (rest ? ' ' + (cur || words.slice(i).join(' ')) : '');
    out[out.length - 1] = ellipsize(last, maxW, size, bold);
  }
  return out;
}

/** wrapped + escaped HTML */
export function clampHtml(s: string, maxW: number, size: number, lines: number, bold?: boolean): string {
  const l = wrap(s, maxW, size, lines, bold);
  for (let i = 0; i < l.length; i++) l[i] = esc(l[i]);
  return l.join('<br>');
}
