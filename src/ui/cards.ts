// Card markup (Home rows, Library grid, Search results): server image at its natural size inside a
// fixed overflow:hidden box (requested at exactly the drawn size), rounded corners from a corner
// mask PNG of the same size, progress / watched badges as solid-colour divs, static caption lines
// under the image. Focus is NOT part of the card (focusring.ts draws around it).
import { t } from '../i18n';
import { type Item, posterUrl, thumbUrl } from '../jellyfin/api';
import { fmtRuntime, fmtTime, ticksToSec } from '../util';
import { asset, bar, div, esc, line, photo } from './dom';
import { clampHtml } from './text';

export interface CardSize {
  w: number;
  h: number;
  /** asset key: m-<k>.png corner mask */
  k: string;
  /** horizontal / vertical step between cells */
  stepX: number;
  stepY: number;
  poster: boolean;
}

export const POSTER: CardSize = { w: 120, h: 180, k: 'p', stepX: 144, stepY: 210, poster: true };
export const SMALL: CardSize = { w: 100, h: 150, k: 's', stepX: 124, stepY: 188, poster: true };
export const THUMB: CardSize = { w: 208, h: 117, k: 't', stepX: 232, stepY: 180, poster: false };

export function episodeCode(it: Item): string {
  return it.ParentIndexNumber !== undefined && it.IndexNumber !== undefined ? 'S' + it.ParentIndexNumber + ':E' + it.IndexNumber + ' ' : '';
}

export function cardTitle(it: Item): string {
  if (it.Type === 'Episode') return (it.SeriesName ? it.SeriesName + ' - ' : '') + episodeCode(it) + it.Name;
  return it.Name + (it.ProductionYear ? ' (' + it.ProductionYear + ')' : '');
}

export function captionLines(it: Item): [string, string] {
  if (it.Type === 'Episode') return [it.SeriesName || it.Name, episodeCode(it) + it.Name];
  if (it.Type === 'CollectionFolder' || it.Type === 'UserView') return [it.Name, ''];
  if (it.Type === 'Search') return [it.Name, ''];
  if (it.Type === 'Person') return [it.Name, it.Role || ''];
  if (it.Type === 'Chapter') return [it.Name, fmtTime(ticksToSec(it.StartPositionTicks))];
  if (it.Type === 'BoxSet' || it.Type === 'Playlist') return [it.Name, it.ChildCount ? String(it.ChildCount) : ''];
  const sub: string[] = [];
  if (it.ProductionYear) sub.push(String(it.ProductionYear));
  if (it.Type === 'Series') sub.push(t('seasons') + ': ' + (it.ChildCount || '?'));
  else {
    const rt = fmtRuntime(it.RunTimeTicks);
    if (rt) sub.push(rt);
  }
  return [it.Name, sub.join('  •  ')];
}

function badges(it: Item, w: number, h: number): string {
  const ud = it.UserData;
  if (!ud) return '';
  if (ud.PlayedPercentage && ud.PlayedPercentage > 0 && ud.PlayedPercentage < 100 && it.Type !== 'Series') {
    return bar(8, h - 11, w - 16, 4, ud.PlayedPercentage / 100);
  }
  if (ud.Played) return div('acc', w - 26, 6, 20, 20, asset('i-check-l', 0, 0, 20, 20));
  if (ud.UnplayedItemCount) return div('acc c s13 b c1', w - 32, 6, 26, 20, String(ud.UnplayedItemCount), 'line-height:20px');
  return '';
}

export function cardImageUrl(it: Item, s: CardSize): string {
  if (it.Type === 'Search') return '';
  return s.poster ? posterUrl(it, s.w, s.h) : thumbUrl(it, s.w, s.h);
}

/** image box at (x, y) + `lines` static caption lines below it */
export function cardHtml(it: Item | undefined, x: number, y: number, s: CardSize, lines: number): string {
  if (!it) return div('ph', x, y, s.w, s.h, '');
  let inner: string;
  if (it.Type === 'Search') inner = asset('tile-search', 0, 0, s.w, s.h);
  else {
    const url = cardImageUrl(it, s);
    const lib = !url && !s.poster && (it.Type === 'CollectionFolder' || it.Type === 'UserView');
    // a library without an image of its own (e.g. Playlists): a generic tile, the name is the caption
    inner = url ? photo(url, 0, 0) : lib ? asset('tile-lib', 0, 0, s.w, s.h) : div('s13 c2', 8, 10, s.w - 16, s.h - 20, clampHtml(it.Name, s.w - 16, 13, 4));
    inner += asset('m-' + s.k, 0, 0, s.w, s.h) + badges(it, s.w, s.h);
  }
  let html = div('ph', x, y, s.w, s.h, inner, 'overflow:hidden');
  if (lines > 0) {
    const cl = captionLines(it);
    const cw = s.stepX - 6;
    const cx = x + Math.round((s.w - cw) / 2);
    html += line('c s13 b c1', cx, y + s.h + 6, cw, 17, cl[0]);
    if (lines > 1 && cl[1]) html += line('c s12 c2', cx, y + s.h + 23, cw, 16, cl[1]);
  }
  return html;
}

/** placeholder text for a row / grid that has nothing (yet) */
export function emptyHtml(x: number, y: number, w: number, msg: string): string {
  return div('s18 c2', x, y, w, 24, esc(msg));
}
