import { t } from '../i18n';
import { IMG } from '../config';
// Hero block (Home: focused item after focus rested; Details: once per item): logo image or title,
// meta line, clamped overview. One fixed-size absolutely positioned container, replaced with one
// innerHTML (one repaint of that box). The backdrop itself is on the ImageViewer plane (app.ts).
import { type Item, logoUrl } from '../jellyfin/api';
import { fmtRuntime } from '../util';
import { episodeCode } from './cards';
import { div, esc, photo } from './dom';
import { clampHtml, wrap } from './text';

const DOT = '<span class="c3">  •  </span>';

/** "2024 • 2 h 5 min • ★ 7.4 [PL-16] • genres" as inline HTML */
export function metaHtml(it: Item, withGenres: boolean, withEpisodeName: boolean): string {
  const parts: string[] = [];
  if (it.Type === 'Episode') parts.push(withEpisodeName ? episodeCode(it) + it.Name : episodeCode(it).replace(/\s+$/, ''));
  if (it.ProductionYear && it.Type !== 'Episode') parts.push(String(it.ProductionYear));
  const rt = it.Type !== 'Series' ? fmtRuntime(it.RunTimeTicks) : '';
  if (rt) parts.push(rt);
  if (it.Type === 'Series' && it.ChildCount) parts.push(t('seasons') + ': ' + it.ChildCount);
  const out: string[] = [];
  for (let i = 0; i < parts.length; i++) out.push(esc(parts[i]));
  if (it.CommunityRating) out.push('<img class="il" src="' + IMG.b + 'i-star-16.png" width="16" height="16"> ' + Math.round(it.CommunityRating * 10) / 10);
  let html = out.join(DOT);
  if (it.OfficialRating) html += '&nbsp;&nbsp;<span class="chip">' + esc(it.OfficialRating) + '</span>';
  if (withGenres && it.Genres && it.Genres.length) html += DOT + esc(it.Genres.slice(0, 3).join(', '));
  return html;
}

export interface HeroOpts {
  w: number;
  /** title / logo box height (logo bottom-aligned in it) */
  titleH: number;
  overviewLines: number;
  withGenres: boolean;
  withEpisodeName: boolean;
  /** episode details: series logo/name in the title box + the episode name below */
  episodeLine?: boolean;
}

/** hero block HTML for a container of width o.w; returns the used height via the layout below */
export function heroHtml(it: Item, o: HeroOpts): string {
  let y = 0;
  const title = it.Type === 'Episode' && !o.episodeLine ? it.SeriesName || it.Name : it.Type === 'Episode' ? it.SeriesName || '' : it.Name;
  const logo = logoUrl(it, Math.min(o.w, 420), o.titleH);
  let html: string;
  if (logo) {
    // natural size, bottom left in the title box (a box background: see dom.ts photo)
    html = photo(logo, 0, 0, o.w, o.titleH, 'sib');
  } else {
    const size = o.titleH >= 80 ? 38 : 30;
    const lh = size + 8;
    const lines = wrap(title, o.w - 20, size, o.titleH >= 2 * lh ? 2 : 1, true);
    const h = lines.length * lh;
    html = div('b c1 s' + size, 0, o.titleH - h, o.w - 20, h, clampHtml(title, o.w - 20, size, lines.length, true), 'line-height:' + lh + 'px');
  }
  y += o.titleH + 8;
  if (o.episodeLine && it.Type === 'Episode') {
    html += div('t b c1 s28', 0, y, o.w, 34, esc(episodeCode(it) + it.Name));
    y += 40;
  }
  html += div('t s15 c0', 0, y, o.w, 22, metaHtml(it, o.withGenres, o.withEpisodeName));
  y += 30;
  if (it.Overview && o.overviewLines > 0) html += div('s14 c0b', 0, y, o.w - 40, o.overviewLines * 21, clampHtml(it.Overview, o.w - 40, 14, o.overviewLines), 'line-height:21px');
  return html;
}
