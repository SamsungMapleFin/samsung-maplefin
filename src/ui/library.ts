// Library grid (DOM): 6 x 2 posters per page with static captions. A focus move only moves the
// focus ring (+ counter); leaving the page swaps the whole page at once (one innerHTML = one
// repaint). The first-letter indicator follows focus after a short rest.
import { t } from '../i18n';
import { fail, go, hideBackdrop, perfMark, screenRoot, setHeaderTitle, type Screen, uiGen } from '../app';
import { config } from '../config';
import { type Item, api } from '../jellyfin/api';
import type { Key } from '../platform/types';
import { POSTER, cardHtml, cardTitle, emptyHtml } from './cards';
import { byId, setText, setPage } from './dom';
import { textWidth } from './fontmetrics';
import { counterHide, counterShow, ringHide, ringShow } from './focusring';
import { Grid } from './grid';
import { prefetchCancel, prefetchSoon } from '../jellyfin/prefetch';
import { barActive, barHtml, makeBar } from './actionbar';
import { playItem } from './player';

const COLS = 6;
const ROWS = 2;
const GRID_Y = 90;
const X0 = 60;
const LETTER_REST_MS = 400;

const LB = {
  /** UI generation the DOM was built for (language switch rebuilds everything) */
  uiGen: -1,
  view: null as Item | null,
  types: 'Movie,Series',
  pages: {} as { [page: string]: 'loading' | 'done' },
  gen: 0,
  active: false,
  root: null as HTMLElement | null,
  builtFirst: -1,
  builtGen: -1,
  dataGen: 0,
  titleW: 0,
  letterTimer: 0 as unknown as ReturnType<typeof setTimeout>,
  /** 'bar' = the Search button (UP from the first grid row) */
  area: 'grid' as 'grid' | 'bar',
  bar: makeBar('lbb', ['search']),
  grid: new Grid<Item>({
    cols: COLS,
    rows: ROWS,
    cellW: POSTER.stepX,
    cellH: POSTER.stepY,
    onWindow: (start, end) => ensure(start, end),
  }),
};

function typesFor(v: Item): string {
  if (v.CollectionType === 'movies') return 'Movie';
  if (v.CollectionType === 'tvshows') return 'Series';
  if (v.CollectionType === 'homevideos') return 'Video';
  return 'Movie,Series';
}

function ensureRoot(): void {
  if (LB.root && LB.uiGen === uiGen()) return;
  LB.uiGen = uiGen();
  const r = screenRoot('library');
  r.innerHTML =
    '<div id="lb-title" class="t s24 b c1" style="left:32px;top:54px;width:600px;height:30px"></div>' +
    '<div id="lb-letter" class="t r s30 b ca" style="left:820px;top:48px;width:108px;height:38px"></div>' +
    barHtml(LB.bar, 686, 54) +
    '<div id="lb-grid" style="left:0px;top:' + GRID_Y + 'px;width:960px;height:' + (540 - GRID_Y) + 'px"></div>';
  LB.root = r;
}

/** the visible page (rebuilt only when the window or its data changed) */
function buildPage(): void {
  const g = LB.grid;
  if (LB.builtFirst === g.first && LB.builtGen === LB.dataGen) return;
  const t0 = new Date().getTime();
  LB.builtFirst = g.first;
  LB.builtGen = LB.dataGen;
  if (!g.total) {
    setPage(byId('lb-grid'), emptyHtml(32, 140, 896, LB.pages[0] === 'done' ? t('nothingHere') : '\u2026'));
    return;
  }
  const r = g.range();
  let h = '';
  for (let i = r[0]; i < r[1]; i++) {
    const p = g.cellPos(i);
    h += cardHtml(g.items[i], X0 + p[0], 4 + p[1], POSTER, 1);
  }
  // static peek of the next page's first row (cut by the screen bottom): there is more below
  for (let j = r[1]; j < Math.min(g.total, r[1] + COLS); j++) h += cardHtml(g.items[j], X0 + (j - r[1]) * POSTER.stepX, 4 + ROWS * POSTER.stepY, POSTER, 0);
  setPage(byId('lb-grid'), h);
  perfMark('library page', t0);
}

function updateFocus(): void {
  const g = LB.grid;
  if (!LB.active || !g.total || LB.area === 'bar') {
    ringHide();
    counterHide();
    return;
  }
  const p = g.cellPos(g.index);
  ringShow(X0 + p[0], GRID_Y + 4 + p[1], POSTER.w, POSTER.h);
  counterShow(32 + LB.titleW + 14, 62, g.index + 1 + ' / ' + g.total);
}

function letterRested(): void {
  const it = LB.grid.current();
  const name = it ? it.SortName || it.Name : '';
  const ch = name ? name.charAt(0).toUpperCase() : '';
  setText(byId('lb-letter'), ch >= '0' && ch <= '9' ? '#' : ch);
}

// ---------------- data ----------------

function ensure(start: number, end: number): void {
  const size = config.libraryPageSize;
  const last = Math.min(LB.grid.total, end + COLS * ROWS);
  for (let i = start; i < last; i++) {
    if (LB.grid.items[i] !== undefined) continue;
    loadPage(Math.floor(i / size));
    i = (Math.floor(i / size) + 1) * size - 1;
  }
}

function loadPage(page: number): void {
  const v = LB.view;
  if (!v || LB.pages[page]) return;
  LB.pages[page] = 'loading';
  const gen = LB.gen;
  const size = config.libraryPageSize;
  api.items(v.Id, LB.types, page * size, size).then(
    (res) => {
      if (gen !== LB.gen) return;
      LB.pages[page] = 'done';
      const g = LB.grid;
      if (g.total !== res.TotalRecordCount) {
        g.total = res.TotalRecordCount;
        g.items.length = g.total;
      }
      for (let i = 0; i < res.Items.length; i++) g.items[page * size + i] = res.Items[i];
      // only a page that is (partly) visible needs a rebuild
      const r = g.range();
      if (page * size < r[1] + COLS && (page + 1) * size > r[0]) LB.dataGen++;
      if (!LB.active) return;
      buildPage();
      updateFocus();
      letterRested();
    },
    (e) => {
      delete LB.pages[page];
      fail('library')(e);
    },
  );
}

export const libraryScreen: Screen = {
  name: 'library',
  header: true,
  enter(p, restore) {
    LB.active = true;
    ensureRoot();
    hideBackdrop();
    setHeaderTitle('<span class="c3">\u25c4\u25c4  \u25ba\u25ba</span>', true);
    const v = p.view as Item;
    if (restore && LB.view && v && LB.view.Id === v.Id) {
      buildPage();
      updateFocus();
      return;
    }
    LB.view = v;
    LB.area = 'grid';
    barActive(LB.bar, false);
    LB.types = typesFor(v);
    LB.pages = {};
    LB.gen++;
    LB.dataGen++;
    const g = LB.grid;
    g.items = [];
    g.total = 0;
    g.index = 0;
    g.first = 0;
    g.active = true;
    setText(byId('lb-title'), v ? v.Name : '');
    setText(byId('lb-letter'), '');
    LB.titleW = Math.ceil(textWidth(v ? v.Name : '', 24, true));
    buildPage();
    updateFocus();
    loadPage(0);
  },
  leave() {
    LB.active = false;
    prefetchCancel();
    clearTimeout(LB.letterTimer);
    ringHide();
  },
  key(k: Key) {
    const g = LB.grid;
    if (LB.area === 'bar') {
      if (k === 'down' && g.total) {
        LB.area = 'grid';
        barActive(LB.bar, false);
        updateFocus();
      } else if (k === 'enter') go('search');
      else if (k === 'back') return false;
      return true;
    }
    if (k === 'left' || k === 'right' || k === 'up' || k === 'down' || k === 'ff' || k === 'rw') {
      if (k === 'ff' || k === 'rw') g.focusIndex(Math.max(0, Math.min(g.total - 1, g.index + (k === 'ff' ? 1 : -1) * COLS * ROWS)));
      else if (!g.move(k === 'left' ? -1 : k === 'right' ? 1 : 0, k === 'up' ? -1 : k === 'down' ? 1 : 0) && k === 'up') {
        LB.area = 'bar';
        barActive(LB.bar, true);
      }
      buildPage();
      updateFocus();
      clearTimeout(LB.letterTimer);
      LB.letterTimer = setTimeout(letterRested, LETTER_REST_MS);
      prefetchSoon(LB.area === 'grid' ? g.current() : null);
      return true;
    }
    const it = g.current();
    if (k === 'enter' && it) {
      go('details', { id: it.Id });
      return true;
    }
    if (k === 'play' && it && it.Type !== 'Series') {
      playItem(it.Id, it.UserData && it.UserData.PlaybackPositionTicks ? it.UserData.PlaybackPositionTicks / 10000000 : 0);
      return true;
    }
    if (k === 'yellow') {
      go('search');
      return true;
    }
    return false;
  },
  describe() {
    const it = LB.grid.current();
    return (LB.view ? LB.view.Name : '') + ' ' + LB.grid.index + '/' + LB.grid.total + (it ? ' ' + it.Id + ' ' + cardTitle(it) : '');
  },
};
