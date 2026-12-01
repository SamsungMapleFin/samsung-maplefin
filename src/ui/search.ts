// Search (DOM): one text field (native IME or on-screen keyboard) + a static result grid of
// 7 x 2 small posters (movies, series, episodes). Focus: field = class swap, results = focus ring.
import { t } from '../i18n';
import { fail, go, hideBackdrop, perfMark, screenRoot, setHeaderTitle, type Screen, uiGen } from '../app';
import { log } from '../debug';
import { type Item, api } from '../jellyfin/api';
import type { Key } from '../platform/types';
import { SMALL, cardHtml, emptyHtml } from './cards';
import { byId, esc, setClass, setHtml, setText, setPage } from './dom';
import { counterHide, counterShow, ringHide, ringShow } from './focusring';
import { Grid } from './grid';
import { prefetchCancel, prefetchSoon } from '../jellyfin/prefetch';
import { playItem } from './player';
import { cancelEdit, editText } from './textinput';

const FIELD = { x: 32, y: 100, w: 600, h: 46 };
const GRID_Y = 182;
const X0 = 58;
const COLS = 7;
const ROWS = 2;
const STEP_Y = 180;

const SR = {
  /** UI generation the DOM was built for (language switch rebuilds everything) */
  uiGen: -1,
  active: false,
  root: null as HTMLElement | null,
  term: '',
  area: 'field' as 'field' | 'results',
  gen: 0,
  editing: false,
  builtFirst: -1,
  status: '',
  grid: new Grid<Item>({ cols: COLS, rows: ROWS, cellW: SMALL.stepX, cellH: STEP_Y }),
};

function ensureRoot(): void {
  if (SR.root && SR.uiGen === uiGen()) return;
  SR.uiGen = uiGen();
  const r = screenRoot('search');
  r.innerHTML =
    '<div class="t s24 b c1" style="left:32px;top:58px;width:400px;height:30px">' + esc(t('search')) + '</div>' +
    '<div id="sr-field" class="flsf" style="left:' + FIELD.x + 'px;top:' + FIELD.y + 'px;width:' + FIELD.w + 'px;height:' + FIELD.h + 'px"></div>' +
    '<div id="sr-val" class="t s18 c1" style="left:' + (FIELD.x + 18) + 'px;top:' + (FIELD.y + 12) + 'px;width:' + (FIELD.w - 36) + 'px;height:24px"></div>' +
    '<div id="sr-status" class="t s14 c2" style="left:32px;top:154px;width:600px;height:18px"></div>' +
    '<div id="sr-grid" style="left:0px;top:' + GRID_Y + 'px;width:960px;height:' + (540 - GRID_Y) + 'px"></div>';
  SR.root = r;
}

function renderValue(): void {
  setHtml(byId('sr-val'), SR.term ? esc(SR.term) : '');
}

function renderGrid(): void {
  const g = SR.grid;
  SR.builtFirst = g.first;
  if (!g.total) {
    setPage(byId('sr-grid'), SR.status ? emptyHtml(32, 40, 896, SR.status) : '');
    return;
  }
  const t0 = new Date().getTime();
  const r = g.range();
  let h = '';
  for (let i = r[0]; i < r[1]; i++) {
    const p = g.cellPos(i);
    h += cardHtml(g.items[i], X0 + p[0], p[1], SMALL, 1);
  }
  setPage(byId('sr-grid'), h);
  perfMark('search page', t0);
}

function updateFocus(): void {
  const g = SR.grid;
  setClass(byId('sr-field'), SR.area === 'field' ? 'flsf' : 'fls');
  if (!SR.active || SR.area !== 'results' || !g.total) {
    ringHide();
    if (g.total) counterShow(808, 154, String(g.total));
    else counterHide();
    return;
  }
  const p = g.cellPos(g.index);
  prefetchSoon(g.current());
  ringShow(X0 + p[0], GRID_Y + p[1], SMALL.w, SMALL.h);
  counterShow(808, 154, g.index + 1 + ' / ' + g.total);
}

function runSearch(): void {
  const term = SR.term.replace(/^\s+|\s+$/g, '');
  const gen = ++SR.gen;
  SR.grid.setItems([]);
  SR.grid.index = 0;
  SR.grid.first = 0;
  if (!term) {
    SR.status = '';
    setText(byId('sr-status'), '');
    renderGrid();
    updateFocus();
    return;
  }
  SR.status = '\u2026';
  setText(byId('sr-status'), '"' + term + '" \u2026');
  renderGrid();
  updateFocus();
  log('search', term);
  // titles + collections, then people (their own endpoint; an old server without it: titles only)
  Promise.all([api.search(term, 60), api.searchPeople(term, 12).then(undefined, () => ({ Items: [] as Item[], TotalRecordCount: 0 }))]).then((r) => {
    if (gen !== SR.gen || !SR.active) return;
    const items = ((r[0] && r[0].Items) || []).concat((r[1] && r[1].Items) || []);
    SR.grid.setItems(items);
    SR.status = items.length ? '' : t('searchEmpty', term);
    setText(byId('sr-status'), items.length ? t('searchResults') + ': "' + term + '"' : '');
    renderGrid();
    if (items.length && !SR.editing) SR.area = 'results';
    updateFocus();
  }, fail('search'));
}

function edit(): void {
  SR.editing = true;
  editText({
    title: t('search'),
    x: FIELD.x,
    y: FIELD.y,
    w: FIELD.w,
    h: FIELD.h,
    value: SR.term,
    password: false,
    onDone: function (v: string) {
      SR.editing = false;
      SR.term = v;
      renderValue();
      runSearch();
    },
    onCancel: function () {
      SR.editing = false;
    },
  });
}

export const searchScreen: Screen = {
  name: 'search',
  header: true,
  enter(_p, restore) {
    SR.active = true;
    ensureRoot();
    hideBackdrop();
    setHeaderTitle('');
    if (restore) {
      updateFocus();
      return;
    }
    SR.area = 'field';
    renderValue();
    renderGrid();
    updateFocus();
    if (!SR.term) edit();
  },
  leave() {
    SR.active = false;
    prefetchCancel();
    ringHide();
    if (SR.editing) cancelEdit();
    SR.editing = false;
  },
  key(k: Key) {
    const g = SR.grid;
    if (SR.area === 'field') {
      if (k === 'enter') edit();
      else if (k === 'down' && g.total) {
        SR.area = 'results';
        updateFocus();
      } else if (k === 'left' || k === 'right' || k === 'up' || k === 'down') return true;
      else return false;
      return true;
    }
    if (k === 'left' || k === 'right' || k === 'up' || k === 'down' || k === 'ff' || k === 'rw') {
      if (k === 'ff' || k === 'rw') g.focusIndex(Math.max(0, Math.min(g.total - 1, g.index + (k === 'ff' ? 1 : -1) * COLS * ROWS)));
      else if (!g.move(k === 'left' ? -1 : k === 'right' ? 1 : 0, k === 'up' ? -1 : k === 'down' ? 1 : 0) && k === 'up') {
        SR.area = 'field';
        setText(byId('sr-status'), g.total ? t('searchResults') + ': "' + SR.term + '"' : '');
      }
      if (g.first !== SR.builtFirst) renderGrid();
      updateFocus();
      return true;
    }
    const it = g.current();
    if (k === 'enter' && it && (it.Type === 'Person' || it.Type === 'BoxSet')) {
      go('library', { view: { Id: it.Id, Name: it.Name, Type: it.Type } });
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
    return false;
  },
  describe() {
    return 'term=' + SR.term + ' area=' + SR.area + ' results=' + SR.grid.total + (SR.grid.current() ? ' item=' + (SR.grid.current()!).Id : '');
  },
};
