// Player OSD buttons: one row of round 44 px icon buttons under the progress bar (transport on the
// left: previous episode, rewind, play/pause, fast-forward, next episode; tracks and panels on the
// right). Each button is one pre-composited image (pill + icon, gen-assets.mjs 'ob-<icon>[-f]'):
// focus = a src swap of one 44 px box. The focused button's name shows under it.
import { IMG } from '../config';
import { t } from '../i18n';
import type { Key } from '../platform/types';
import { byId, move, setImg, setText, vis } from './dom';

export interface OsdBtn {
  id: string;
  icon: string;
  /** i18n key of its name (shown under it while focused) */
  label: string;
  /** 0 = left group (from the left edge), 1 = right group (to the right edge) */
  group: number;
  shown: boolean;
}

const SIZE = 44;
const STEP = 56;
const LEFT = 32;
const RIGHT = 928;
const LABEL_W = 160;

export const OB = {
  btns: [
    { id: 'prev', icon: 'prev', label: 'previousEpisode', group: 0, shown: false },
    { id: 'rw', icon: 'rw', label: 'rewind', group: 0, shown: true },
    { id: 'pp', icon: 'pause', label: 'pause', group: 0, shown: true },
    { id: 'ff', icon: 'ff', label: 'fastForward', group: 0, shown: true },
    { id: 'next', icon: 'next', label: 'nextEpisode', group: 0, shown: false },
    { id: 'audio', icon: 'audio', label: 'audio', group: 1, shown: true },
    { id: 'sub', icon: 'sub', label: 'subtitles', group: 1, shown: true },
    { id: 'scenes', icon: 'list', label: 'scenes', group: 1, shown: true },
    { id: 'quality', icon: 'tune', label: 'quality', group: 1, shown: true },
    { id: 'info', icon: 'info', label: 'info', group: 1, shown: true },
  ] as OsdBtn[],
  index: 2,
  active: false,
  y: 0,
  /** called when the focused button changes (the player's episode card) */
  onFocus: null as null | ((id: string) => void),
};

function src(b: OsdBtn, focused: boolean): string {
  return IMG.b + 'ob-' + b.icon + (focused ? '-f' : '') + '.png';
}

function xs(): number[] {
  const out: number[] = [];
  let l = LEFT;
  let nRight = 0;
  for (let i = 0; i < OB.btns.length; i++) if (OB.btns[i].group === 1 && OB.btns[i].shown) nRight++;
  let r = RIGHT - SIZE - (nRight - 1) * STEP;
  for (let i = 0; i < OB.btns.length; i++) {
    const b = OB.btns[i];
    if (!b.shown) out.push(-1);
    else if (b.group === 0) {
      out.push(l);
      l += STEP;
    } else {
      out.push(r);
      r += STEP;
    }
  }
  return out;
}

/** the row at y (inside the OSD box) + the name line under it */
export function obHtml(y: number): string {
  OB.y = y;
  const x = xs();
  let h = '';
  for (let i = 0; i < OB.btns.length; i++) {
    const b = OB.btns[i];
    h += '<img id="ob-' + b.id + '" src="' + src(b, OB.active && i === OB.index) + '" width="' + SIZE + '" height="' + SIZE +
      '" style="left:' + Math.max(0, x[i]) + 'px;top:' + y + 'px;width:' + SIZE + 'px;height:' + SIZE + 'px' + (b.shown ? '' : ';visibility:hidden') + '">';
  }
  h += '<div id="ob-lab" class="t c s13 b c1" style="left:0px;top:' + (y + SIZE + 3) + 'px;width:' + LABEL_W + 'px;height:17px;visibility:hidden"></div>';
  return h;
}

function paint(i: number): void {
  setImg(byId('ob-' + OB.btns[i].id), src(OB.btns[i], OB.active && i === OB.index));
}

function label(): void {
  const el = byId('ob-lab');
  if (!OB.active) {
    vis(el, false);
    return;
  }
  const b = OB.btns[OB.index];
  const x = xs()[OB.index];
  setText(el, t(b.label));
  move(el, Math.max(0, Math.min(960 - LABEL_W, x + SIZE / 2 - LABEL_W / 2)), OB.y + SIZE + 3);
  vis(el, true);
}

function focusChanged(): void {
  label();
  if (OB.onFocus) OB.onFocus(OB.active ? OB.btns[OB.index].id : '');
}

export function obActive(on: boolean): void {
  if (OB.active === on) return;
  OB.active = on;
  paint(OB.index);
  focusChanged();
}

export function obCurrent(): string {
  return OB.btns[OB.index].id;
}

function indexOf(id: string): number {
  for (let i = 0; i < OB.btns.length; i++) if (OB.btns[i].id === id) return i;
  return -1;
}

/** focus a button by id (a new video: play/pause) */
export function obFocus(id: string): void {
  const i = indexOf(id);
  if (i < 0 || i === OB.index) return;
  const o = OB.index;
  OB.index = i;
  paint(o);
  paint(i);
  if (OB.active) focusChanged();
}

/** LEFT / RIGHT across the shown buttons; true when handled */
export function obMove(k: Key): boolean {
  if (k !== 'left' && k !== 'right') return false;
  const d = k === 'left' ? -1 : 1;
  let n = OB.index + d;
  while (n >= 0 && n < OB.btns.length && !OB.btns[n].shown) n += d;
  if (n < 0 || n >= OB.btns.length) return true;
  const o = OB.index;
  OB.index = n;
  paint(o);
  paint(n);
  focusChanged();
  return true;
}

/** show / hide a button (the episode ones): the group closes up; a hidden focused button hands
 *  the focus to play/pause */
export function obShow(id: string, on: boolean): void {
  const i = indexOf(id);
  if (i < 0 || OB.btns[i].shown === on) return;
  OB.btns[i].shown = on;
  const x = xs();
  for (let j = 0; j < OB.btns.length; j++) {
    if (OB.btns[j].group !== OB.btns[i].group || !OB.btns[j].shown) continue;
    move(byId('ob-' + OB.btns[j].id), x[j], OB.y);
  }
  vis(byId('ob-' + id), on);
  if (!on && OB.index === i) obFocus('pp');
  else if (OB.active) label();
}

/** another icon on a button (play <-> pause) */
export function obIcon(id: string, icon: string, labelKey: string): void {
  const i = indexOf(id);
  if (i < 0 || OB.btns[i].icon === icon) return;
  OB.btns[i].icon = icon;
  OB.btns[i].label = labelKey;
  paint(i);
  if (OB.active && OB.index === i) label();
}
