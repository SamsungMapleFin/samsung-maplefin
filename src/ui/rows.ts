// The "strip" shared by Home and the details' second page: the current row's visible page of cards
// (title + cards + captions) and a static PEEK of the next row (its title + the top of its cards, cut
// by the strip's bottom), so it is clear there is more below. Built as one HTML string: one repaint.
import { type Item } from '../jellyfin/api';
import { type CardSize, cardHtml } from './cards';
import { div, esc } from './dom';
import type { Grid } from './grid';

export interface StripRow {
  title: string;
  size: CardSize;
  grid: Grid<Item>;
  /** caption lines under the current row's cards (1 or 2) */
  lines: number;
}

export interface StripGeom {
  /** left of the first card, top of the cards (inside the strip), strip height */
  x0: number;
  cardsY: number;
  height: number;
}

/** y of the next row's title inside the strip: below the current row's cards + captions */
export function peekY(r: StripRow, g: StripGeom): number {
  return g.cardsY + r.size.h + 6 + (r.lines > 1 ? 33 : 17) + 12;
}

export function stripHtml(r: StripRow, next: StripRow | null, g: StripGeom): string {
  const s = r.size;
  const range = r.grid.range();
  let h = div('t s19 b c1', g.x0, 4, 600, 24, esc(r.title));
  for (let k = range[0]; k < range[1]; k++) h += cardHtml(r.grid.items[k], g.x0 + (k - range[0]) * s.stepX, g.cardsY, s, r.lines);
  if (next) {
    const py = peekY(r, g);
    const nr = next.grid.range();
    h += div('t s17 b c2', g.x0, py, 600, 22, esc(next.title));
    for (let k = nr[0]; k < nr[1] && py + 28 < g.height; k++) h += cardHtml(next.grid.items[k], g.x0 + (k - nr[0]) * next.size.stepX, py + 28, next.size, 0);
  }
  return h;
}
