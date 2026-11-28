// Small button bars (Home header actions, Library "Szukaj", player OSD buttons): everything the
// colour keys do must also be reachable with arrows + OK (many remotes have no A/B/C/D keys).
// 120x32 pills; focus = class swap of two small boxes.
import { t } from '../i18n';
import type { Key } from '../platform/types';
import { byId, esc, setClass } from './dom';

export interface Bar {
  prefix: string;
  labels: string[];
  index: number;
  active: boolean;
  /** [normal, focused] classes: 'hb'/'hbf' (page), 'ob'/'obf' (solid, over the video) */
  cls: [string, string];
}

export const BAR_W = 120;
export const BAR_H = 32;
const STEP = 128;

/** labels are i18n keys ('audio|subtitles' = "Audio / Subtitles"), translated when rendered */
function label(keys: string): string {
  const k = keys.split('|');
  for (let i = 0; i < k.length; i++) k[i] = t(k[i]);
  return k.join(' / ');
}

export function makeBar(prefix: string, labels: string[], cls?: [string, string]): Bar {
  return { prefix: prefix, labels: labels, index: 0, active: false, cls: cls || ['hb', 'hbf'] };
}

/** the bar's buttons from (x, y) to the right */
export function barHtml(b: Bar, x: number, y: number): string {
  let h = '';
  for (let i = 0; i < b.labels.length; i++) {
    h += '<div id="' + b.prefix + i + '" class="' + (b.active && i === b.index ? b.cls[1] : b.cls[0]) + '" style="left:' + (x + i * STEP) + 'px;top:' + y + 'px;width:' + BAR_W + 'px;height:' + BAR_H + 'px">' + esc(label(b.labels[i])) + '</div>';
  }
  return h;
}

function paint(b: Bar, i: number): void {
  setClass(byId(b.prefix + i), b.active && i === b.index ? b.cls[1] : b.cls[0]);
}

export function barActive(b: Bar, on: boolean): void {
  if (b.active === on) return;
  b.active = on;
  paint(b, b.index);
}

/** LEFT / RIGHT inside the bar; true when handled */
export function barMove(b: Bar, k: Key): boolean {
  if (k !== 'left' && k !== 'right') return false;
  const n = b.index + (k === 'left' ? -1 : 1);
  if (n < 0 || n >= b.labels.length) return true;
  const o = b.index;
  b.index = n;
  paint(b, o);
  paint(b, n);
  return true;
}
