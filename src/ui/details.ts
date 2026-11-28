import { t } from '../i18n';
import { IMG } from '../config';
// Details (DOM). Hero (logo/title, meta, overview) set once per item, backdrop on the ImageViewer
// plane (or the poster on the right when there is no hardware backdrop).
//  - Movie / Episode / Video : pill buttons (resume / from the beginning / all episodes) + audio / subtitles
//  - Series                  : season tabs + episode list (thumb, progress, watched) in pages of 3
// Focus: buttons / tabs swap their class (two small boxes), episode rows get the focus ring.
import { backdropItemChanging, backdropOnPlane, fail, go, perfMark, screenRoot, setHeaderTitle, wantBackdrop, type Screen, uiGen } from '../app';
import { type Item, backdropUrl, imageUrl, posterUrl } from '../jellyfin/api';
import { FRESH_MS, cacheAge, cachedApi, itemKey, peekItem } from '../jellyfin/prefetch';
import { log } from '../debug';
import { type TrackSel, chooseTracks, find, saveChoice, shortLabel, streamsOf } from '../jellyfin/tracks';
import type { Key } from '../platform/types';
import { fmtRuntime, fmtTime, ticksToSec } from '../util';
import { episodeCode } from './cards';
import { asset, bar, byId, disp, div, esc, line, photo, setClass, setHtml, setPage } from './dom';
import { ringBox, ringHide } from './focusring';
import { Grid } from './grid';
import { heroHtml } from './hero';
import { playItem } from './player';
import { openTracks } from './trackmenu';

interface Btn {
  id: 'resume' | 'play' | 'restart' | 'series' | 'audio' | 'sub';
  label: string;
  icon: string;
}

type Area = 'buttons' | 'tracks' | 'seasons' | 'episodes';

const BTN_Y = 344;
const TRK_Y = 398;
const TAB_Y = 290;
const LIST_Y = 334;
const EP_W = 896;
const EP_H = 64;
const EP_STEP = 68;
const EP_IMG = { w: 112, h: 63 };
const BTN_STEP = 226;
const TAB_STEP = 158;

const D = {
  /** UI generation the DOM was built for (language switch rebuilds everything) */
  uiGen: -1,
  item: null as Item | null,
  area: 'buttons' as Area,
  gen: 0,
  active: false,
  loading: false,
  root: null as HTMLElement | null,
  seasonTimer: 0 as unknown as ReturnType<typeof setTimeout>,
  shownSeason: '',
  epsLoading: false,
  sel: null as TrackSel | null,
  epFirst: -1,
  tabFirst: -1,
  buttons: new Grid<Btn>({ cols: 3, rows: 1, cellW: BTN_STEP, cellH: 44 }),
  tracks: new Grid<Btn>({ cols: 2, rows: 1, cellW: BTN_STEP, cellH: 44 }),
  seasons: new Grid<Item>({ cols: 5, rows: 1, cellW: TAB_STEP, cellH: 36 }),
  episodes: new Grid<Item>({ cols: 1, rows: 3, cellW: EP_W, cellH: EP_STEP }),
};

function ensureRoot(): void {
  if (D.root && D.uiGen === uiGen()) return;
  D.uiGen = uiGen();
  const r = screenRoot('details');
  r.innerHTML =
    '<div id="d-hero" style="left:32px;top:64px;width:640px;height:220px"></div>' +
    '<div id="d-poster" style="left:748px;top:76px;width:180px;height:270px"></div>' +
    '<div id="d-msg" class="t s22 c2" style="left:32px;top:120px;width:700px;height:30px"></div>' +
    // movie / episode
    '<div id="d-btns" style="left:0px;top:' + BTN_Y + 'px;width:960px;height:44px"></div>' +
    '<div id="d-trks" style="left:0px;top:' + TRK_Y + 'px;width:960px;height:44px"></div>' +
    '<div id="d-prog" style="left:32px;top:460px;width:600px;height:24px"></div>' +
    // series
    '<div id="d-tabs" style="left:0px;top:' + TAB_Y + 'px;width:960px;height:40px"></div>' +
    '<div id="d-list" style="left:0px;top:' + LIST_Y + 'px;width:960px;height:' + (540 - LIST_Y) + 'px"></div>';
  D.root = r;
}

// ---------------- buttons ----------------

function btnHtml(g: Grid<Btn>, prefix: string, focusArea: boolean): string {
  let h = '';
  for (let i = 0; i < g.total; i++) {
    const b = g.items[i]!;
    const f = focusArea && i === g.index;
    h +=
      '<div id="' + prefix + i + '" class="' + (f ? 'btnf' : 'btn') + '" style="left:' + (32 + i * BTN_STEP) + 'px;top:0px;width:210px;height:44px">' +
      '<img id="' + prefix + 'i' + i + '" src="' + IMG.b + 'i-' + b.icon + '-' + (f ? 'd' : 'l') + '.png" width="20" height="20" style="left:22px;top:12px">' +
      '<div class="t" style="left:48px;top:0px;width:150px;height:44px;text-align:left">' + esc(b.label) + '</div></div>';
  }
  return h;
}

function setBtnFocus(prefix: string, g: Grid<Btn>, i: number, f: boolean): void {
  const b = g.items[i];
  if (!b) return;
  setClass(byId(prefix + i), f ? 'btnf' : 'btn');
  const im = byId(prefix + 'i' + i) as HTMLImageElement | null;
  if (im) im.setAttribute('src', IMG.b + 'i-' + b.icon + '-' + (f ? 'd' : 'l') + '.png');
}

function renderButtons(): void {
  setHtml(byId('d-btns'), btnHtml(D.buttons, 'db', D.area === 'buttons'));
  setHtml(byId('d-trks'), btnHtml(D.tracks, 'dt', D.area === 'tracks'));
}

function renderProgress(it: Item): void {
  const ud = it.UserData;
  if (ud && ud.PlaybackPositionTicks && ud.PlayedPercentage && it.RunTimeTicks) {
    setHtml(byId('d-prog'), bar(0, 8, 200, 4, ud.PlayedPercentage / 100) + line('s13 c2', 214, 2, 360, 18, t('endsAt', clockIn(ticksToSec(it.RunTimeTicks - ud.PlaybackPositionTicks)))));
  } else setHtml(byId('d-prog'), '');
}

// ---------------- series ----------------

function tabClass(i: number): string {
  const s = D.seasons.items[i];
  if (D.area === 'seasons' && i === D.seasons.index) return 'tabf';
  return s && s.Id === D.shownSeason ? 'tabs' : 'tab';
}

function renderTabs(): void {
  const g = D.seasons;
  D.tabFirst = g.first;
  if (!g.total) {
    setHtml(byId('d-tabs'), div('s15 c2', 32, 8, 600, 20, D.loading ? '\u2026' : esc(t('nothingHere'))));
    return;
  }
  const r = g.range();
  let h = '';
  for (let i = r[0]; i < r[1]; i++) {
    const x = 32 + (i - r[0]) * TAB_STEP;
    h += '<div id="dtab' + i + '" class="' + tabClass(i) + '" style="left:' + x + 'px;top:0px;width:150px;height:36px">' + esc((g.items[i]!).Name) + '</div>';
    h += '<div id="dtabu' + i + '" class="acc" style="left:' + (x + 51) + 'px;top:37px;width:48px;height:3px;visibility:' + ((g.items[i]!).Id === D.shownSeason ? 'visible' : 'hidden') + '"></div>';
  }
  if (r[0] > 0) h += div('s15 c3', 4, 8, 24, 20, '‹');
  if (r[1] < g.total) h += div('s15 c3', 32 + 5 * TAB_STEP, 8, 24, 20, '›');
  setHtml(byId('d-tabs'), h);
}

function refreshTab(i: number): void {
  setClass(byId('dtab' + i), tabClass(i));
}

function episodeRow(e: Item, y: number): string {
  const ud = e.UserData || {};
  const tu = e.ImageTags && e.ImageTags.Primary ? imageUrl(e.Id, 'Primary', EP_IMG.w, EP_IMG.h, e.ImageTags.Primary) : '';
  let img = photo(tu, 0, 0) + asset('m-e', 0, 0, EP_IMG.w, EP_IMG.h);
  if (!ud.Played && ud.PlayedPercentage && ud.PlayedPercentage > 0) img += bar(6, EP_IMG.h - 9, EP_IMG.w - 12, 4, ud.PlayedPercentage / 100);
  const meta: string[] = [];
  const rt = fmtRuntime(e.RunTimeTicks);
  if (rt) meta.push(rt);
  if (ud.Played) meta.push(t('watched'));
  else if (ud.PlaybackPositionTicks) meta.push(t('resumeAt', fmtTime(ticksToSec(ud.PlaybackPositionTicks))));
  return (
    div('ph', 32, y, EP_IMG.w, EP_IMG.h, img, 'overflow:hidden') +
    line('s17 b c1', 160, y + 10, 680, 22, (e.IndexNumber !== undefined ? e.IndexNumber + '. ' : '') + e.Name) +
    line('s13 c2', 160, y + 36, 680, 18, meta.join('   •   ')) +
    (ud.Played ? asset('i-check-l', 32 + EP_W - 44, y + 22, 20, 20) : '')
  );
}

function renderList(): void {
  const g = D.episodes;
  D.epFirst = g.first;
  if (!g.total) {
    setPage(byId('d-list'), div('s15 c2', 32, 12, 600, 20, D.epsLoading ? '\u2026' : D.shownSeason ? esc(t('nothingHere')) : ''));
    return;
  }
  const t0 = new Date().getTime();
  const r = g.range();
  let h = '';
  for (let i = r[0]; i < r[1]; i++) h += episodeRow(g.items[i]!, 2 + (i - r[0]) * EP_STEP);
  if (g.total > 3) h += line('r s12 c3', 760, 2 + 3 * EP_STEP - 4, 168, 16, Math.floor(g.first / 3) + 1 + ' / ' + Math.ceil(g.total / 3));
  setPage(byId('d-list'), h);
  perfMark('details episode page', t0);
}

// ---------------- focus ----------------

function updateFocus(): void {
  if (!D.active || !D.item) {
    ringHide();
    return;
  }
  if (D.area === 'episodes' && D.episodes.total) {
    const g = D.episodes;
    ringBox(32, LIST_Y + 2 + (g.index - g.range()[0]) * EP_STEP, EP_W, EP_H);
  } else ringHide();
}

function grid(a: Area): Grid<Btn> | Grid<Item> {
  return a === 'buttons' ? D.buttons : a === 'tracks' ? D.tracks : a === 'seasons' ? D.seasons : D.episodes;
}

/** focus leaves / enters an area: only the two involved small elements change */
function setArea(a: Area): void {
  const old = D.area;
  D.area = a;
  if (old === 'buttons') setBtnFocus('db', D.buttons, D.buttons.index, false);
  if (old === 'tracks') setBtnFocus('dt', D.tracks, D.tracks.index, false);
  if (old === 'seasons') refreshTab(D.seasons.index);
  if (a === 'buttons') setBtnFocus('db', D.buttons, D.buttons.index, true);
  if (a === 'tracks') setBtnFocus('dt', D.tracks, D.tracks.index, true);
  if (a === 'seasons') refreshTab(D.seasons.index);
  updateFocus();
}

// ---------------- data ----------------

function buildButtons(it: Item): void {
  const pos = ticksToSec(it.UserData && it.UserData.PlaybackPositionTicks);
  const btns: Btn[] = [];
  if (pos > 0) btns.push({ id: 'resume', label: t('resumeAt', fmtTime(pos)), icon: 'play' });
  btns.push(pos > 0 ? { id: 'restart', label: t('playFromBeginning'), icon: 'restart' } : { id: 'play', label: t('play'), icon: 'play' });
  if (it.Type === 'Episode' && it.SeriesId) btns.push({ id: 'series', label: t('allEpisodes'), icon: 'list' });
  D.buttons.setItems(btns);
  D.buttons.index = 0;
  D.area = 'buttons';
  buildTracks(it);
}

/** "Audio: Polski" / "Napisy: Polski" (choice remembered per series) */
function buildTracks(it: Item): void {
  const ms = it.MediaSources && it.MediaSources[0];
  const audios = streamsOf(ms, 'Audio');
  const subs = streamsOf(ms, 'Subtitle');
  if (!ms || (audios.length < 2 && !subs.length)) {
    D.sel = null;
    D.tracks.setItems([]);
    return;
  }
  if (!D.sel) D.sel = chooseTracks(it, ms);
  D.tracks.setItems([
    { id: 'audio', label: t('audio') + ': ' + shortLabel(find(ms, D.sel.audio)), icon: 'audio' },
    { id: 'sub', label: t('subtitles') + ': ' + shortLabel(find(ms, D.sel.sub)), icon: 'sub' },
  ]);
}

function onDetailsTrack(kind: 'audio' | 'sub', index: number): void {
  const it = D.item;
  if (!it || !D.sel) return;
  if (kind === 'audio') D.sel.audio = index;
  else D.sel.sub = index;
  saveChoice(it, it.MediaSources && it.MediaSources[0], D.sel);
  buildTracks(it);
  setHtml(byId('d-trks'), btnHtml(D.tracks, 'dt', D.area === 'tracks'));
}

function loadSeasons(it: Item): void {
  const gen = D.gen;
  cachedApi.seasons(it.Id).then((res) => {
    if (gen !== D.gen) return;
    const s = (res && res.Items) || [];
    const g = D.seasons;
    g.index = 0;
    g.first = 0;
    g.setItems(s);
    for (let i = 0; i < s.length; i++) {
      if (!(s[i].UserData && s[i].UserData!.Played)) {
        g.focusIndex(i);
        break;
      }
    }
    D.loading = false;
    if (!s.length) {
      renderTabs();
      return;
    }
    showSeason();
  }, fail('seasons'));
}

function showSeason(): void {
  const s = D.seasons.current();
  const it = D.item;
  if (!s || !it) return;
  D.shownSeason = s.Id;
  D.episodes.setItems([]);
  D.episodes.index = 0;
  D.episodes.first = 0;
  D.epsLoading = true;
  renderTabs();
  renderList();
  updateFocus();
  const gen = D.gen;
  cachedApi.episodes(it.Id, s.Id).then((res) => {
    if (gen !== D.gen || D.shownSeason !== s.Id) return;
    const eps = (res && res.Items) || [];
    const g = D.episodes;
    g.index = 0;
    g.first = 0;
    g.setItems(eps);
    for (let i = 0; i < eps.length; i++) {
      if (!(eps[i].UserData && eps[i].UserData!.Played)) {
        g.focusIndex(i);
        break;
      }
    }
    D.epsLoading = false;
    if (!D.active) return;
    renderList();
    updateFocus();
  }, fail('episodes'));
}

function showItem(it: Item): void {
  const series = it.Type === 'Series';
  const t0 = new Date().getTime();
  setHtml(byId('d-msg'), '');
  setHtml(
    byId('d-hero'),
    heroHtml(it, {
      w: 640,
      titleH: it.Type === 'Episode' ? 56 : series ? 84 : 104,
      overviewLines: series ? 2 : it.Type === 'Episode' ? 3 : 4,
      withGenres: true,
      withEpisodeName: false,
      episodeLine: it.Type === 'Episode',
    }),
  );
  // no hardware backdrop: the poster on the right (static per item)
  const pu = backdropOnPlane() || it.Type === 'Episode' ? '' : posterUrl(it, 180, 270);
  setPage(byId('d-poster'), pu ? div('ph', 0, 0, 180, 270, photo(pu, 0, 0) + asset('m-poster-l', 0, 0, 180, 270)) : '');
  perfMark('details hero', t0);
  disp(byId('d-btns'), !series);
  disp(byId('d-trks'), !series);
  disp(byId('d-prog'), !series);
  disp(byId('d-tabs'), series);
  disp(byId('d-list'), series);
}

function load(id: string): void {
  // the plane may still show the previous item's picture: keep it only if it is this item's
  const peek = peekItem(id);
  if (peek) wantBackdrop(backdropUrl(peek, 960, 540), 0);
  else backdropItemChanging();
  D.gen++;
  const gen = D.gen;
  D.item = null;
  D.loading = true;
  ringHide();
  setPage(byId('d-hero'), '');
  setPage(byId('d-poster'), '');
  setHtml(byId('d-msg'), '\u2026');
  disp(byId('d-btns'), false);
  disp(byId('d-trks'), false);
  disp(byId('d-prog'), false);
  disp(byId('d-tabs'), false);
  disp(byId('d-list'), false);
  const age = cacheAge(itemKey(id));
  const t0 = new Date().getTime();
  cachedApi.item(id).then((it) => {
    if (gen !== D.gen) return;
    if (age >= 0) log('details', 'details from cache (age ' + Math.round(age / 1000) + ' s) in ' + (new Date().getTime() - t0) + ' ms');
    if (age > FRESH_MS) refreshInBackground(id, gen);
    D.item = it;
    D.sel = null;
    setHeaderTitle(it.Type === 'Episode' ? (it.SeriesName || '') + ' ' + episodeCode(it) : '');
    showItem(it);
    // the backdrop is set once per item (ImageViewer, after the quiet time)
    wantBackdrop(backdropUrl(it, 960, 540), 0);
    if (it.Type === 'Series') {
      D.area = 'seasons';
      D.shownSeason = '';
      D.seasons.setItems([]);
      D.episodes.setItems([]);
      renderTabs();
      renderList();
      loadSeasons(it);
    } else {
      D.loading = false;
      buildButtons(it);
      renderButtons();
      renderProgress(it);
    }
    updateFocus();
  }, fail('details'));
}

/** cached item older than FRESH_MS: shown at once, then replaced by a fresh copy (resume position) */
function refreshInBackground(id: string, gen: number): void {
  cachedApi.refreshItem(id).then((fresh) => {
    if (gen !== D.gen || !D.active || !D.item || D.item.Id !== fresh.Id) return;
    D.item = fresh;
    if (fresh.Type !== 'Series') {
      const area = D.area;
      buildButtons(fresh);
      if (area === 'tracks' && D.tracks.total) D.area = 'tracks';
      renderButtons();
      renderProgress(fresh);
    }
    log('details', 'background refresh of ' + fresh.Name);
  }, () => {});
}

/** wall clock time in sec seconds ("21:47") */
function clockIn(sec: number): string {
  const d = new Date(new Date().getTime() + sec * 1000);
  const m = d.getMinutes();
  return d.getHours() + ':' + (m < 10 ? '0' : '') + m;
}

function startOf(it: Item): number {
  return ticksToSec(it.UserData && it.UserData.PlaybackPositionTicks);
}

function moveH(dx: number): void {
  const a = D.area;
  const g = grid(a);
  const before = g.index;
  const first = g.first;
  if (!g.move(dx, 0)) return;
  if (a === 'buttons' || a === 'tracks') {
    const p = a === 'buttons' ? 'db' : 'dt';
    setBtnFocus(p, g as Grid<Btn>, before, false);
    setBtnFocus(p, g as Grid<Btn>, g.index, true);
  } else if (a === 'seasons') {
    if (g.first !== first) renderTabs();
    else {
      refreshTab(before);
      refreshTab(g.index);
    }
    clearTimeout(D.seasonTimer);
    D.seasonTimer = setTimeout(showSeason, 600);
  }
}

export const detailsScreen: Screen = {
  name: 'details',
  header: true,
  backdrop: true,
  enter(p, restore) {
    D.active = true;
    ensureRoot();
    const id = p.id as string;
    if (restore && D.item && D.item.Id === id) {
      const it = D.item;
      setHeaderTitle(it.Type === 'Episode' ? (it.SeriesName || '') + ' ' + episodeCode(it) : '');
      wantBackdrop(backdropUrl(it, 960, 540), 0);
      if (it.Type === 'Series') {
        // back from the player: refresh episode positions / watched state
        const g = D.episodes;
        const idx = g.index;
        updateFocus();
        cachedApi.forget('eps:' + it.Id + ':' + D.shownSeason);
        cachedApi.episodes(it.Id, D.shownSeason).then((res) => {
          if (!res || !res.Items || !D.active) return;
          g.setItems(res.Items);
          g.focusIndex(Math.min(idx, res.Items.length - 1));
          renderList();
          updateFocus();
        }, () => {});
        return;
      }
      // movie / episode: new resume position
      cachedApi.refreshItem(id).then((fresh) => {
        if (!D.active || !D.item || D.item.Id !== fresh.Id) return;
        D.item = fresh;
        const area = D.area;
        buildButtons(fresh);
        if (area === 'tracks' && D.tracks.total) D.area = 'tracks';
        renderButtons();
        renderProgress(fresh);
      }, () => {});
      updateFocus();
      return;
    }
    load(id);
  },
  leave() {
    D.active = false;
    ringHide();
    clearTimeout(D.seasonTimer);
  },
  key(k: Key) {
    const it = D.item;
    if (!it) return false;
    const a = D.area;
    if (k === 'left' || k === 'right') {
      moveH(k === 'left' ? -1 : 1);
      return true;
    }
    if (k === 'up' || k === 'down') {
      if (a === 'episodes') {
        const g = D.episodes;
        const before = g.first;
        if (g.move(0, k === 'up' ? -1 : 1)) {
          if (g.first !== before) renderList();
          updateFocus();
        } else if (k === 'up') setArea('seasons');
      } else if (a === 'seasons' && k === 'down' && D.episodes.total) setArea('episodes');
      else if (a === 'buttons' && k === 'down' && D.tracks.total) setArea('tracks');
      else if (a === 'tracks' && k === 'up') setArea('buttons');
      return true;
    }
    if (k === 'ff' || k === 'rw') {
      if (a === 'episodes') {
        const g = D.episodes;
        g.focusIndex(Math.max(0, Math.min(g.total - 1, g.index + (k === 'ff' ? 3 : -3))));
        if (g.first !== D.epFirst) renderList();
        updateFocus();
      }
      return true;
    }
    if (k === 'enter' || k === 'play') {
      if (a === 'buttons') {
        const b = D.buttons.current();
        if (!b) return true;
        if (b.id === 'series') go('details', { id: it.SeriesId });
        else playItem(it.Id, b.id === 'resume' || (k === 'play' && b.id !== 'restart') ? startOf(it) : 0, it, D.sel || undefined);
      } else if (a === 'tracks') {
        const ms = it.MediaSources && it.MediaSources[0];
        if (D.sel && ms) openTracks(ms, D.sel, false, onDetailsTrack);
      } else if (a === 'seasons') {
        clearTimeout(D.seasonTimer);
        if (D.shownSeason !== (D.seasons.current() || ({} as Item)).Id) showSeason();
        else if (D.episodes.total) setArea('episodes');
      } else {
        const e = D.episodes.current();
        if (!e) return true;
        if (k === 'play') playItem(e.Id, startOf(e), e);
        else go('details', { id: e.Id });
      }
      return true;
    }
    return false;
  },
  describe() {
    return (D.item ? D.item.Type + ' ' + D.item.Id + ' ' + D.item.Name : '-') + ' area=' + D.area;
  },
};
