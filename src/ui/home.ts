// Home (DOM): hero (top, follows focus only after it rested heroRestMs; backdrop on the
// ImageViewer plane) + ONE visible row at the bottom (960x258). Rows are built once into their own
// container (display none/block); a row change swaps two containers (one repaint of the strip),
// a focus move inside a row only moves the focus ring, leaving the visible page of a row rebuilds
// that row's cards at once.
import { t } from '../i18n';
import { app, fail, go, hideBackdrop, perfMark, reset, screenRoot, setHeaderTitle, toast, wantBackdrop, type Screen, uiGen } from '../app';
import { config } from '../config';
import { type Item, api, backdropUrl } from '../jellyfin/api';
import type { Key } from '../platform/types';
import { saveSettings, settings } from '../settings';
import { SMALL, THUMB, type CardSize, cardTitle } from './cards';
import { buildOnce, byId, esc, flatRegion, setFlat, setHtml, setPage } from './dom';
import { textWidth } from './fontmetrics';
import { counterHide, counterShow, ringHide, ringShow } from './focusring';
import { Grid } from './grid';
import { type StripGeom, type StripRow, stripHtml } from './rows';
import { heroHtml } from './hero';
import { barActive, barHtml, barMove, makeBar } from './actionbar';
import { toggleInfo } from './info';
import { prefetchCancel, prefetchSoon } from '../jellyfin/prefetch';
import { playItem } from './player';

interface Row {
  title: string;
  kind: 'resume' | 'nextup' | 'views' | 'fav' | 'latest';
  grid: Grid<Item>;
  /** bumped when the row's items change (rebuild the strip) */
  builtGen: number;
  titleW: number;
  uid: number;
}

const STRIP_Y = 256;
const STRIP_H = 540 - STRIP_Y;
const CARDS_Y = 32; // inside the strip
const X0 = 32;

const H = {
  /** UI generation the DOM was built for (language switch rebuilds everything) */
  uiGen: -1,
  rows: [] as Row[],
  cur: 0,
  loaded: false,
  loading: false,
  active: false,
  logoutArmed: 0,
  gen: 0,
  dataGen: 0,
  heroTimer: 0 as unknown as ReturnType<typeof setTimeout>,
  /** item shown in the hero (changes only after focus rests) */
  hero: null as Item | null,
  root: null as HTMLElement | null,
  stripKey: '',
  uid: 0,
  /** 'bar' = the header actions (UP from the first row) */
  area: 'rows' as 'rows' | 'bar',
  bar: makeBar('hb', ['search', 'refresh', 'settings']),
};

const SEARCH_TILE: Item = { Id: 'search', Name: '', Type: 'Search' };

function posterRow(kind: Row['kind']): boolean {
  return kind === 'latest' || kind === 'fav';
}

function rowSize(r: Row): CardSize {
  return posterRow(r.kind) ? SMALL : THUMB;
}

function makeRow(title: string, kind: Row['kind'], items: Item[]): Row {
  const s = posterRow(kind) ? SMALL : THUMB;
  const g = new Grid<Item>({ cols: posterRow(kind) ? 7 : 4, rows: 1, cellW: s.stepX, cellH: s.stepY });
  g.setItems(items);
  g.active = true;
  return { title: title, kind: kind, grid: g, builtGen: 0, titleW: Math.ceil(textWidth(title, 19, true)), uid: ++H.uid };
}

// ---------------- DOM ----------------

function ensureRoot(): HTMLElement {
  if (H.root && H.uiGen === uiGen()) return H.root;
  H.uiGen = uiGen();
  const r = screenRoot('home');
  buildOnce(r, '<div id="h-user" class="t r s15 c2" style="left:250px;top:27px;width:160px;height:20px"></div>' +
    '<div id="h-bar" style="left:0px;top:0px;width:820px;height:60px">' + barHtml(H.bar, 420, 20) + '</div>' +
    '<div id="h-hero" style="left:32px;top:62px;width:620px;height:190px"></div>' +
    '<div id="h-msg" class="t s22 c2" style="left:32px;top:120px;width:700px;height:30px"></div>' +
    '<div class="bg" style="left:0px;top:' + STRIP_Y + 'px;width:960px;height:' + STRIP_H + 'px"></div>' +
    // the strip's cards: a flat region (dom.ts: a rebuild repaints the strip, not the whole screen)
    flatRegion('h-rows', 0, STRIP_Y, 960, STRIP_H));
  H.root = r;
  return r;
}

const GEOM: StripGeom = { x0: X0, cardsY: CARDS_Y, height: STRIP_H };

/** a Home row as a strip row (posters: 1 caption line, thumbs: 2) */
function stripRow(r: Row): StripRow {
  const s = rowSize(r);
  return { title: r.title, size: s, grid: r.grid, lines: s.poster ? 1 : 2 };
}

/**
 * the strip = the current row's visible page + a static PEEK of the next row (title + the top of
 * its cards, cut by the screen bottom) so it is clear there is more below. Rebuilt only when the
 * row, its page or the data change (row change / paging = one repaint of 960x284)); focus moves
 * inside the page never touch it. Old server images are released first (memory).
 */
function buildStrip(): void {
  const r = H.rows[H.cur];
  if (!r) return;
  const n = H.rows[H.cur + 1];
  const key = r.uid + ':' + r.grid.first + ':' + r.builtGen + '|' + (n ? n.uid + ':' + n.grid.first + ':' + n.builtGen : '-') + '|' + H.dataGen;
  if (key === H.stripKey) return;
  H.stripKey = key;
  const t0 = new Date().getTime();
  setFlat(byId('h-rows'), stripHtml(stripRow(r), n ? stripRow(n) : null, GEOM), 960, STRIP_H);
  setHtml(byId('h-msg'), '');
  perfMark('home strip', t0);
}

/** focus ring around the focused card + "n / total" next to the row title */
function updateFocusUI(): void {
  const r = H.rows[H.cur];
  if (!H.active || !r || H.area === 'bar') {
    ringHide();
    return;
  }
  const g = r.grid;
  const s = rowSize(r);
  const k = g.index - g.range()[0];
  if (g.current()) ringShow(X0 + k * s.stepX, STRIP_Y + CARDS_Y, s.w, s.h);
  else ringHide();
  if (g.total > 1) counterShow(X0 + r.titleW + 12, STRIP_Y + 8, g.index + 1 + ' / ' + g.total);
  else counterHide();
}

function setHero(it: Item | null): void {
  H.hero = it;
  const t0 = new Date().getTime();
  setPage(byId('h-hero'), it ? heroHtml(it, { w: 620, titleH: 92, overviewLines: 2, withGenres: false, withEpisodeName: true }) : '');
  if (it) perfMark('home hero', t0);
}

/** hero follows focus only after it rested (backdrop via ImageViewer after a further quiet time) */
function heroRested(): void {
  const r = H.rows[H.cur];
  const it = r ? r.grid.current() : undefined;
  if (!it || !H.active || (H.hero && H.hero.Id === it.Id)) return;
  if (it.Type === 'Search') return;
  setHero(it);
  wantBackdrop(backdropUrl(it, 960, 540), 0);
}

function armHero(): void {
  clearTimeout(H.heroTimer);
  H.heroTimer = setTimeout(heroRested, config.heroRestMs);
}

function showRows(): void {
  if (!H.active || !H.rows.length) return;
  if (H.cur >= H.rows.length) H.cur = H.rows.length - 1;
  buildStrip();
  updateFocusUI();
  // also when the hero shows another item than the focused card: back from the player / details
  // (focus moved and left before the rest; the rows refreshed and Continue Watching reordered)
  const r = H.rows[H.cur];
  const it = r ? r.grid.current() : undefined;
  if (!H.hero || (it && it.Id !== H.hero.Id)) armHero();
}

// ---------------- data ----------------

function load(): void {
  const gen = ++H.gen;
  H.loading = true;
  // drop old row containers
  H.stripKey = '';
  setPage(byId('h-rows'), '');
  H.rows = [];
  H.cur = 0;
  H.dataGen++;
  setHero(null);
  ringHide();
  setHtml(byId('h-msg'), '\u2026');
  const rows: Row[] = [];
  H.rows = rows;
  api
    .resume(16)
    .then((res) => {
      if (gen !== H.gen) return null;
      if (res && res.Items && res.Items.length) rows.push(makeRow(t('continueWatching'), 'resume', res.Items));
      showRows();
      return api.nextUp(16).then(
        (nu) => {
          if (gen !== H.gen) return;
          if (nu && nu.Items && nu.Items.length) rows.push(makeRow(t('nextUp'), 'nextup', nu.Items));
          showRows();
        },
        () => {},
      );
    })
    .then(() => {
      if (gen !== H.gen) return null;
      return api.views();
    })
    .then((views) => {
      if (gen !== H.gen || !views) return null;
      const vs = (views && views.Items) || [];
      const media: Item[] = [];
      for (let i = 0; i < vs.length; i++) {
        const ct = vs[i].CollectionType;
        if (!ct || ct === 'movies' || ct === 'tvshows' || ct === 'homevideos' || ct === 'mixed' || ct === 'boxsets' || ct === 'playlists') media.push(vs[i]);
      }
      SEARCH_TILE.Name = t('search');
      rows.push(makeRow(t('myMedia'), 'views', media.concat([SEARCH_TILE])));
      showRows();
      let p: Promise<unknown> = api.favorites(24).then(
        (fv) => {
          if (gen !== H.gen || !fv || !fv.Items || !fv.Items.length) return;
          rows.push(makeRow(t('favorites'), 'fav', fv.Items));
          if (H.active && rows.length - 2 === H.cur) buildStrip();
        },
        () => {},
      );
      for (let j = 0; j < media.length; j++) p = p.then(loadLatest(rows, media[j], gen));
      return p;
    })
    .then(() => {
      if (gen !== H.gen) return;
      H.loading = false;
      H.loaded = true;
      if (!rows.length) setHtml(byId('h-msg'), esc(t('nothingHere')));
    })
    .then(undefined, (e: unknown) => {
      H.loading = false;
      if ((e as { status?: number }).status === 401) {
        toast(t('pleaseSignIn'), 'error');
        settings.token = '';
        saveSettings();
        reset('login');
        return;
      }
      setHtml(byId('h-msg'), esc(t('errorDefault')));
      fail('home')(e);
    });
}

function loadLatest(rows: Row[], view: Item, gen: number): () => Promise<void> {
  return function () {
    return api.latest(view.Id, 16).then((items) => {
      if (gen !== H.gen || !items || !items.length) return;
      rows.push(makeRow(t('latestIn', view.Name), 'latest', items));
      // the new row may be the peek below the visible one
      if (H.active && rows.length - 2 === H.cur) buildStrip();
    });
  };
}

function rowIndex(kind: Row['kind']): number {
  for (let i = 0; i < H.rows.length; i++) if (H.rows[i].kind === kind) return i;
  return -1;
}

/**
 * after playback / details: new items in a row without losing focus elsewhere. A missing row is
 * inserted at `at` (resume first, next up after it, favourites after "my media"); an emptied row
 * is removed. The focused row index follows inserts / removals above it.
 */
function refreshRow(kind: Row['kind'], title: string, fetch: () => Promise<{ Items?: Item[] }>, at: () => number): void {
  const gen = H.gen;
  fetch().then(
    (res) => {
      if (gen !== H.gen) return;
      const items = (res && res.Items) || [];
      const i = rowIndex(kind);
      if (i >= 0) {
        if (items.length) {
          const g = H.rows[i].grid;
          const idx = g.index;
          const was = g.current();
          // the same cards as shown (ids, progress, watched marks, images): nothing to repaint
          const same = rowSig(g.items) === rowSig(items);
          g.setItems(items);
          // focus follows the ITEM (Continue Watching moves the film just watched to the front);
          // the same position only when it left the row (watched to the end)
          let at2 = -1;
          for (let k = 0; was && k < items.length; k++) if (items[k].Id === was.Id) at2 = k;
          g.focusIndex(at2 >= 0 ? at2 : Math.min(idx, items.length - 1));
          if (!same) H.rows[i].builtGen++; // positions / progress changed: rebuild the strip
        } else {
          H.rows.splice(i, 1);
          if (H.cur > i || (H.cur === i && H.cur > 0 && H.cur >= H.rows.length)) H.cur--;
        }
      } else if (items.length) {
        const pos = Math.max(0, Math.min(at(), H.rows.length));
        H.rows.splice(pos, 0, makeRow(title, kind, items));
        if (H.cur >= pos && (H.cur > 0 || H.stripKey)) H.cur++;
      }
      // no forced rebuild: the strip key (row uids + builtGen + page) changes only when the shown rows
      // did (each rebuild repaints the whole strip; 3 refreshes after RETURN were 3 full repaints)
      if (H.active) showRows();
    },
    () => {},
  );
}

/** what a row's cards show: ids, progress / watched / unplayed count, image tags */
function rowSig(items: (Item | undefined)[]): string {
  let s = '';
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (!it) continue;
    const ud = it.UserData || {};
    s += it.Id + ':' + Math.round(ud.PlayedPercentage || 0) + ':' + (ud.Played ? 1 : 0) + ':' + (ud.UnplayedItemCount || 0) + ':' + ((it.ImageTags && it.ImageTags.Primary) || '') + ':' + ((it.ImageTags && it.ImageTags.Thumb) || '') + '|';
  }
  return s;
}

const REFRESH = { at: 0, stale: false };

/** playback ended / progress reported: the next return to Home refreshes its rows */
export function markHomeStale(): void {
  REFRESH.stale = true;
}

/**
 * Continue Watching / Next Up / Favourites again: after a playback, else at most every 60 s. A RETURN
 * from Details refreshed all three each time (TV 2026-12-03: ~200 ms of JS parsing on the key's heels,
 * for rows that had not changed).
 */
function refreshDynamicRows(): void {
  const now = new Date().getTime();
  if (!REFRESH.stale && now - REFRESH.at < 60000) return;
  REFRESH.stale = false;
  REFRESH.at = now;
  refreshRow('resume', t('continueWatching'), () => api.resume(16), () => 0);
  refreshRow('nextup', t('nextUp'), () => api.nextUp(16), () => (rowIndex('resume') >= 0 ? 1 : 0));
  refreshRow('fav', t('favorites'), () => api.favorites(24), () => rowIndex('views') + 1);
}

function open(it: Item, play: boolean): void {
  if (it.Type === 'Search') {
    go('search');
    return;
  }
  if (it.Type === 'CollectionFolder' || it.Type === 'UserView' || it.Type === 'BoxSet' || it.Type === 'Playlist') {
    go('library', { view: it });
    return;
  }
  if (play && it.Type !== 'Series') {
    playItem(it.Id, it.UserData && it.UserData.PlaybackPositionTicks ? it.UserData.PlaybackPositionTicks / 10000000 : 0);
    return;
  }
  go('details', { id: it.Id });
}

function barAction(): void {
  const i = H.bar.index;
  if (i === 0) go('search');
  else if (i === 1) load();
  else toggleInfo();
}

function setArea(a: 'rows' | 'bar'): void {
  H.area = a;
  barActive(H.bar, a === 'bar');
}

function homeKey(k: Key): boolean {
  const row = H.rows[H.cur];
  if (H.area === 'bar') {
    if (barMove(H.bar, k)) return true;
    if (k === 'down' && H.rows.length) setArea('rows');
    else if (k === 'enter') barAction();
    else if (k === 'back') app.platform.exit();
    else if (k !== 'up') return false;
    return true;
  }
  if (k === 'up' && H.cur === 0) {
    setArea('bar');
    return true;
  }
  if (k === 'up' || k === 'down') {
    const n = H.cur + (k === 'up' ? -1 : 1);
    if (n >= 0 && n < H.rows.length) {
      H.cur = n;
      buildStrip();
    }
    return true;
  }
  if (k === 'left' || k === 'right') {
    if (row) {
      const g = row.grid;
      const before = g.first;
      if (g.move(k === 'left' ? -1 : 1, 0) && g.first !== before) buildStrip();
    }
    return true;
  }
  if ((k === 'enter' || k === 'play') && row) {
    const it = row.grid.current();
    if (it) open(it, k === 'play');
    return true;
  }
  if (k === 'green') {
    load();
    return true;
  }
  if (k === 'yellow') {
    go('search');
    return true;
  }
  if (k === 'back') {
    app.platform.exit();
    return true;
  }
  return false;
}

export function logout(): void {
  api.logout();
  settings.token = '';
  settings.userId = '';
  saveSettings();
  H.loaded = false;
  H.rows = [];
  H.gen++;
  reset('login');
}


export const homeScreen: Screen = {
  name: 'home',
  header: true,
  backdrop: true,
  enter(_p, restore) {
    H.active = true;
    ensureRoot();
    setHeaderTitle('');
    setHtml(byId('h-user'), esc(settings.userName || ''));
    if (restore && H.loaded) {
      const r = H.rows[H.cur];
      const it = r ? r.grid.current() : undefined;
      // the hero's backdrop again only if it is still the focused card (else showRows re-arms the hero)
      if (H.hero && it && it.Id === H.hero.Id) wantBackdrop(backdropUrl(H.hero, 960, 540), 300);
      showRows();
      refreshDynamicRows();
      return;
    }
    hideBackdrop();
    load();
  },
  leave() {
    H.active = false;
    prefetchCancel();
    ringHide();
    clearTimeout(H.heroTimer);
  },
  key(k: Key) {
    // any key cancels a pending hero change; re-armed after -> runs only after a rest
    clearTimeout(H.heroTimer);
    const handled = homeKey(k);
    if (H.active) {
      updateFocusUI();
      // also on the way to the header bar: the hero then shows the item of the row under it
      if (H.rows.length) armHero();
      const r = H.rows[H.cur];
      prefetchSoon(H.area === 'rows' && r ? r.grid.current() : null);
    }
    return handled;
  },
  describe() {
    const r = H.rows[H.cur];
    const it = r ? r.grid.current() : undefined;
    return 'row=' + H.cur + '/' + H.rows.length + (it ? ' item=' + it.Id + ' ' + cardTitle(it) : '');
  },
};
