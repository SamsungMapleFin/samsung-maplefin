// Picker (select box): a page of the side panel (sidepanel.ts) with the choices, the current one
// marked with a radio. Opened over an open panel (settings) it is a page over it (RETURN goes back),
// otherwise a panel of its own.
import type { Key } from '../platform/types';
import { type SpRow, spClose, spIsOpen, spKey, spPop, spPush, spTop } from './sidepanel';

export interface PickItem {
  label: string;
  value: string;
  /** a second line (scenes: the time) */
  caption?: string | undefined;
  /** a 112x63 picture before the label (scenes) */
  thumb?: string | undefined;
  /** the caption in the accent colour */
  accent?: boolean | undefined;
}

/** live preview / cancel hooks (settings: subtitle size) */
export interface DropDown {
  /** not used any more (the side panel has its own place); kept for the callers */
  rowY?: number;
  /** the focused choice changed (live preview) */
  onMove?: (v: string) => void;
  /** RETURN: nothing picked */
  onCancel?: () => void;
}

export interface PickOpts {
  /** the overline (what the list belongs to) */
  over?: string;
  /** a line under the title */
  caption?: string;
}

export function pickerOpen(): boolean {
  return spTop() === 'picker';
}

/** current: the value marked as chosen ('' = none: every row opens something, a chevron);
 *  focus: the value to focus (default: the current one) */
export function openPicker(title: string, items: PickItem[], current: string, onPick: (v: string) => void, focus?: string, dd?: DropDown, opts?: PickOpts): void {
  const rows: SpRow[] = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    rows.push({
      value: it.value,
      label: it.label,
      caption: it.caption,
      thumb: it.thumb,
      accent: it.accent,
      mark: it.thumb !== undefined ? '' : current === '' ? 'chev' : it.value === current ? 'radio' : 'radio0',
    });
  }
  const own = !spIsOpen();
  spPush({
    id: 'picker',
    over: (opts && opts.over) || '',
    title: title,
    caption: opts && opts.caption,
    rows: rows,
    focus: focus !== undefined ? focus : current,
    onPick: function (v: string) {
      if (own) spClose();
      else spPop();
      onPick(v);
    },
    onMove: dd && dd.onMove,
    onBack: function () {
      if (dd && dd.onCancel) dd.onCancel();
      return false;
    },
  });
}

/** close without picking (the screen under it went away) */
export function closePicker(): void {
  if (spIsOpen()) spClose();
}

export function pickerKey(k: Key): boolean {
  return spKey(k);
}
