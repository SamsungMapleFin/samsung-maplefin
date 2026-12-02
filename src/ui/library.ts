// Library grid (DOM): 6 x 2 posters per page with static captions. A focus move only moves the
// focus ring (+ counter); leaving the page swaps the whole page at once (one innerHTML = one
// repaint). The first letter (next to the counter) follows focus after a short rest.
// Bar (UP from the first row): Search, Sort, Filter, A-Z (letter jump: NameLessThan count).
// Views: a library (parentId), a collection / playlist (its children), a person (filmography).
import { t } from '../i18n';
import { fail, go, hideBackdrop, perfMark, screenRoot, setHeaderTitle, type Screen, uiGen } from '../app';
import { config } from '../config';
import { type Item, type ItemsQuery, api } from '../jellyfin/api';
import { log } from '../debug';
import { type PickItem, openPicker } from './picker';
import type { Key } from '../platform/types';
import { POSTER, cardHtml, cardTitle, emptyHtml } from './cards';
import { buildOnce, byId, flatRegion, setFlat, setText } from './dom';
import { barMove } from './actionbar';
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
const TITLE_W = 230;

interface SortOpt {
  id: string;
  /** i18n key of the label */
  key: string;
  by: string;
  order: string;
}

/** Name ascending, everything else newest / best first (like Jellyfin for Android TV) */
const SORTS: SortOpt[] = [
  { id: 'name', key: 'name', by: 'SortName', order: 'Ascending' },
  { id: 'added', key: 'dateAdded', by: 'DateCreated,SortName', order: 'Descending' },
  { id: 'release', key: 'releaseDate', by: 'PremiereDate,ProductionYear,SortName', order: 'Descending' },
  { id: 'year', key: 'year', by: 'ProductionYear,SortName', order: 'Descending' },
  { id: 'rating', key: 'communityRating', by: 'CommunityRating,SortName', order: 'Descending' },
  { id: 'played', key: 'datePlayed', by: 'DatePlayed,SortName', order: 'Descending' },
  { id: 'random', key: 'random', by: 'Random', order: 'Ascending' },
];

const FILTERS: { id: string; key: string; value: string }[] = [
  { id: 'all', key: 'all', value: '' },
  { id: 'unplayed', key: 'unplayed', value: 'IsUnplayed' },
  { id: 'fav', key: 'favorites', value: 'IsFavorite' },
];

const LETTERS = '#ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** what the user had in a view (back from a collection / details keeps sort, filter, focus) */
interface Memo {
  sort: string;
  filter: string;
  index: number;
}

const LB = {
  /** UI generation the DOM was built for (language switch rebuilds everything) */
  uiGen: -1,
  view: null as Item | null,
  types: 'Movie,Series',
  /** current sort / filter ids ('none' = server order: playlists) */
  sort: 'name',
  filter: 'all',
  letter: '',
  /** focus to restore once the page holding it arrived (-1 = none) */
  wantIndex: -1,
  memo: {} as { [viewId: string]: Memo },
  pages: {} as { [page: string]: 'loading' | 'done' },
  gen: 0,
  active: false,
  root: null as HTMLElement | null,
  builtFirst: -1,
  builtGen: -1,
  dataGen: 0,
  titleW: 0,
  letterTimer: 0 as unknown as ReturnType<typeof setTimeout>,
  /** 'bar' = Search / Sort / Filter / A-Z (UP from the first grid row) */
  area: 'grid' as 'grid' | 'bar',
  bar: makeBar('lbb', ['search', 'sort', 'filter', 'A-Z']),
  grid: new Grid<Item>({
    cols: COLS,
    rows: ROWS,
    cellW: POSTER.stepX,
    cellH: POSTER.stepY,
    onWindow: (start, end) => ensure(start, end),
  }),
};

function typesFor(v: Item): string {
  if (v.Type === 'BoxSet' || v.Type === 'Playlist') return '';
  if (v.CollectionType === 'movies') return 'Movie';
  if (v.CollectionType === 'tvshows') return 'Series';
  if (v.CollectionType === 'homevideos') return 'Video';
  if (v.CollectionType === 'boxsets') return 'BoxSet';
  if (v.CollectionType === 'playlists') return 'Playlist';
  return 'Movie,Series';
}

/** a playlist keeps its own order; a collection is best by year */
function defaultSort(v: Item): string {
  if (v.Type === 'Playlist') return 'none';
  if (v.Type === 'BoxSet') return 'year';
  return 'name';
}

function sortOpt(id: string): SortOpt | null {
  for (let i = 0; i < SORTS.length; i++) if (SORTS[i].id === id) return SORTS[i];
  return null;
}

function query(): ItemsQuery {
  const v = LB.view;
  const so = sortOpt(LB.sort);
  let f = '';
  for (let i = 0; i < FILTERS.length; i++) if (FILTERS[i].id === LB.filter) f = FILTERS[i].value;
  const q: ItemsQuery = { sortBy: so ? so.by : '', sortOrder: so ? so.order : '', filters: f };
  if (v && v.Type === 'Person') q.personIds = v.Id;
  // a collection's year sort is oldest first (film order)
  if (v && v.Type === 'BoxSet' && LB.sort === 'year') q.sortOrder = 'Ascending';
  return q;
}

function parentOf(v: Item): string {
  return v.Type === 'Person' ? '' : v.Id;
}

function ensureRoot(): void {
  if (LB.root && LB.uiGen === uiGen()) return;
  LB.uiGen = uiGen();
  const r = screenRoot('library');
  buildOnce(r, '<div id="lb-title" class="t s24 b c1" style="left:32px;top:54px;width:' + TITLE_W + 'px;height:30px"></div>' +
    barHtml(LB.bar, 416, 54) +
    flatRegion('lb-grid', 0, GRID_Y, 960, 540 - GRID_Y));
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
    setFlat(byId('lb-grid'), emptyHtml(32, 140, 896, LB.pages[0] === 'done' ? t('nothingHere') : '\u2026'), 960, 540 - GRID_Y);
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
  setFlat(byId('lb-grid'), h, 960, 540 - GRID_Y);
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
  counterShow(32 + Math.min(LB.titleW, TITLE_W) + 14, 62, g.index + 1 + ' / ' + g.total + (LB.letter ? '   ' + LB.letter : ''));
}

function letterRested(): void {
  const it = LB.grid.current();
  const name = it && LB.sort === 'name' ? it.SortName || it.Name : '';
  const ch = name ? name.charAt(0).toUpperCase() : '';
  LB.letter = ch >= '0' && ch <= '9' ? '#' : ch;
  updateFocus();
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
  api.items(parentOf(v), LB.types, page * size, size, query()).then(
    (res) => {
      if (gen !== LB.gen) return;
      LB.pages[page] = 'done';
      const g = LB.grid;
      if (g.total !== res.TotalRecordCount) {
        g.total = res.TotalRecordCount;
        g.items.length = g.total;
      }
      for (let i = 0; i < res.Items.length; i++) g.items[page * size + i] = res.Items[i];
      if (LB.wantIndex >= 0 && LB.wantIndex < g.total) {
        const w = LB.wantIndex;
        LB.wantIndex = -1;
        g.focusIndex(w);
      }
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

function saveMemo(): void {
  if (LB.view) LB.memo[LB.view.Id] = { sort: LB.sort, filter: LB.filter, index: LB.grid.index };
}

/** (re)load from page 0 with the current sort / filter; focus goes to `index` once it is loaded */
function reload(index: number): void {
  LB.pages = {};
  LB.gen++;
  LB.dataGen++;
  LB.letter = '';
  const g = LB.grid;
  g.items = [];
  g.total = 0;
  g.index = 0;
  g.first = 0;
  g.active = true;
  LB.wantIndex = index > 0 ? index : -1;
  buildPage();
  updateFocus();
  loadPage(index > 0 ? Math.floor(index / config.libraryPageSize) : 0);
}

function barAction(): void {
  const i = LB.bar.index;
  if (i === 0) go('search');
  else if (i === 1) pickSort();
  else if (i === 2) pickFilter();
  else pickLetter();
}

function pickSort(): void {
  const items: PickItem[] = [];
  for (let i = 0; i < SORTS.length; i++) items.push({ label: t(SORTS[i].key), value: SORTS[i].id });
  openPicker(t('sort'), items, LB.sort, function (v: string) {
    if (v === LB.sort && v !== 'random') return;
    LB.sort = v;
    log('library', 'sort ' + v);
    reload(0);
  });
}

function pickFilter(): void {
  const items: PickItem[] = [];
  for (let i = 0; i < FILTERS.length; i++) items.push({ label: t(FILTERS[i].key), value: FILTERS[i].id });
  openPicker(t('filter'), items, LB.filter, function (v: string) {
    if (v === LB.filter) return;
    LB.filter = v;
    log('library', 'filter ' + v);
    reload(0);
  });
}

/** A-Z: the first item at or after a letter (by name); switches to the name sort first */
function pickLetter(): void {
  const items: PickItem[] = [];
  for (let i = 0; i < LETTERS.length; i++) items.push({ label: LETTERS.charAt(i), value: LETTERS.charAt(i) });
  openPicker('A-Z', items, LB.letter, function (ch: string) {
    const v = LB.view;
    if (!v) return;
    if (LB.sort !== 'name') {
      LB.sort = 'name';
      reload(0);
    }
    if (ch === '#') {
      jumpTo(0);
      return;
    }
    const gen = LB.gen;
    const q = query();
    q.nameLessThan = ch;
    api.items(parentOf(v), LB.types, 0, 1, q).then((res) => {
      if (gen !== LB.gen || !LB.active) return;
      log('library', 'letter ' + ch + ' -> index ' + res.TotalRecordCount);
      jumpTo(res.TotalRecordCount);
    }, fail('library'));
  });
}

function jumpTo(index: number): void {
  const g = LB.grid;
  LB.area = 'grid';
  barActive(LB.bar, false);
  if (!g.total) {
    LB.wantIndex = index;
    return;
  }
  g.focusIndex(Math.max(0, Math.min(g.total - 1, index)));
  buildPage();
  updateFocus();
  clearTimeout(LB.letterTimer);
  LB.letterTimer = setTimeout(letterRested, LETTER_REST_MS);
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
    if (LB.view) saveMemo();
    LB.view = v;
    LB.area = 'grid';
    barActive(LB.bar, false);
    LB.types = typesFor(v);
    const m = LB.memo[v.Id];
    LB.sort = m ? m.sort : defaultSort(v);
    LB.filter = m ? m.filter : 'all';
    setText(byId('lb-title'), v ? v.Name : '');
    LB.titleW = Math.ceil(textWidth(v ? v.Name : '', 24, true));
    reload(m ? m.index : 0);
  },
  leave() {
    LB.active = false;
    saveMemo();
    prefetchCancel();
    clearTimeout(LB.letterTimer);
    ringHide();
  },
  key(k: Key) {
    const g = LB.grid;
    if (LB.area === 'bar') {
      if (barMove(LB.bar, k)) return true;
      if (k === 'down' && g.total) {
        LB.area = 'grid';
        barActive(LB.bar, false);
        updateFocus();
      } else if (k === 'enter') barAction();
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
    if (k === 'enter' && it && (it.Type === 'BoxSet' || it.Type === 'Playlist' || it.Type === 'Folder' || it.Type === 'CollectionFolder')) {
      go('library', { view: it });
      return true;
    }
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
