import { t } from '../i18n';
import { IMG } from '../config';
// Details (DOM). Hero (logo/title, meta, overview) set once per item, backdrop on the ImageViewer
// plane (or the poster on the right when there is no hardware backdrop).
//  - Movie / Episode / Video : pill buttons (resume / from the beginning / all episodes), then audio /
//    subtitles / watched / favourite; DOWN again = the "more" page: rows of scenes (chapters), cast &
//    crew, more like this, trailers + special features (hero clipped, strip like Home's)
//  - Series                  : play / resume the next episode, watched (season) / favourite (series)
//    buttons, season tabs + a row of episode cards (thumb, progress, watched, name + runtime under it),
//    the focused episode's overview under the row (the Jellyfin Android TV look)
// Focus: buttons / tabs swap their class (two small boxes), episode rows / cards get the focus ring.
import { backdropItemChanging, backdropOnPlane, fail, go, hideToast, perfMark, toast, screenRoot, setHeaderTitle, wantBackdrop, type Screen, uiGen } from '../app';
import { type Item, type UserData, api, backdropUrl, posterUrl } from '../jellyfin/api';
import { FRESH_MS, cacheAge, cachedApi, itemKey, peekItem } from '../jellyfin/prefetch';
import { log } from '../debug';
import { type TrackSel, chooseTracks, find, saveChoice, shortLabel, streamsOf } from '../jellyfin/tracks';
import type { Key } from '../platform/types';
import { fmtRuntime, fmtTime, ticksToSec } from '../util';
import { type CardSize, SMALL, THUMB, cardHtml, episodeCode } from './cards';
import { asset, bar, buildOnce, byId, disp, div, esc, flatRegion, line, move, photo, setClass, setFlat, setHtml, setImg, setPage } from './dom';
import { counterHide, counterShow, ringBox, ringHide, ringShow } from './focusring';
import { textWidth } from './fontmetrics';
import { stripHtml } from './rows';
import { drawable } from './wgl4';
import { Grid } from './grid';
import { heroHtml } from './hero';
import { playItem } from './player';
import { openTracks } from './trackmenu';

interface Btn {
  id: 'resume' | 'play' | 'restart' | 'series' | 'audio' | 'sub' | 'played' | 'fav' | 'splayed' | 'sfav' | 'next';
  label: string;
  icon: string;
}

type Area = 'buttons' | 'tracks' | 'sbtns' | 'seasons' | 'episodes' | 'more';

/** a row of the "more" page */
interface MoreRow {
  kind: 'chapters' | 'cast' | 'similar' | 'extras';
  title: string;
  size: CardSize;
  grid: Grid<Item>;
  titleW: number;
}

const BTN_Y = 344;
const TRK_Y = 398;
// series: hero (title 56 + meta + 2 overview lines) 64..200, buttons, season tabs, a row of episode
// cards with two caption lines, the focused episode's overview
const SBTN_Y = 208;
const TAB_Y = 266;
const LIST_Y = 316;
const EP = THUMB; // 208x117 cards, 232 apart: 4 in view
const EP_COLS = 4;
const EP_OV_Y = LIST_Y + EP.h + 52;
const BTN_STEP = 226;
const TAB_STEP = 158;
/** the "more" page strip (same geometry as Home's) */
const MORE_Y = 256;
const MORE_CARDS_Y = 32;
// logo / title (104) + meta + 4 overview lines = 226 px: the box must not clip the last line
const HERO_H = 232;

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
  tracks: new Grid<Btn>({ cols: 4, rows: 1, cellW: BTN_STEP, cellH: 44 }),
  /** series: watched (season) / favourite (series) */
  sbtns: new Grid<Btn>({ cols: 2, rows: 1, cellW: BTN_STEP, cellH: 44 }),
  more: [] as MoreRow[],
  moreCur: 0,
  moreFor: '',
  moreKey: '',
  moreTimer: 0 as unknown as ReturnType<typeof setTimeout>,
  /** "next episode in N" countdown (autoplay after an episode ended); 0 = none */
  autoLeft: 0,
  autoTimer: 0 as unknown as ReturnType<typeof setTimeout>,
  autoWanted: false,
  seasons: new Grid<Item>({ cols: 5, rows: 1, cellW: TAB_STEP, cellH: 36 }),
  episodes: new Grid<Item>({ cols: EP_COLS, rows: 1, cellW: EP.stepX, cellH: EP.h }),
  /** series: the episode to watch next (the first button) */
  nextUp: null as Item | null,
};

function ensureRoot(): void {
  if (D.root && D.uiGen === uiGen()) return;
  D.uiGen = uiGen();
  const r = screenRoot('details');
  buildOnce(r, '<div id="d-hero" style="left:32px;top:64px;width:640px;height:' + HERO_H + 'px;overflow:hidden"></div>' +
    flatRegion('d-poster', 748, 76, 180, 270) +
    '<div id="d-msg" class="t s22 c2" style="left:32px;top:120px;width:700px;height:30px"></div>' +
    // movie / episode
    '<div id="d-btns" style="left:0px;top:' + BTN_Y + 'px;width:960px;height:44px"></div>' +
    '<div id="d-trks" style="left:0px;top:' + TRK_Y + 'px;width:960px;height:44px"></div>' +
    '<div id="d-prog" style="left:32px;top:460px;width:600px;height:24px"></div>' +
    '<div id="d-hint" class="t s13 c3" style="left:32px;top:500px;width:896px;height:18px"></div>' +
    flatRegion('d-more', 0, MORE_Y, 960, 540 - MORE_Y, 'display:none') +
    '<div id="d-sbtns" style="left:0px;top:' + SBTN_Y + 'px;width:960px;height:44px"></div>' +
    // series
    '<div id="d-tabs" style="left:0px;top:' + TAB_Y + 'px;width:960px;height:40px"></div>' +
    flatRegion('d-list', 0, LIST_Y, 960, EP.h + 46) +
    '<div id="d-epov" class="t s13 c0" style="left:32px;top:' + EP_OV_Y + 'px;width:896px;height:18px"></div>');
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
  setImg(im, IMG.b + 'i-' + b.icon + '-' + (f ? 'd' : 'l') + '.png');
}

function renderButtons(): void {
  setHtml(byId('d-btns'), btnHtml(D.buttons, 'db', D.area === 'buttons'));
  setHtml(byId('d-trks'), btnHtml(D.tracks, 'dt', D.area === 'tracks'));
}

function renderSeriesButtons(): void {
  setHtml(byId('d-sbtns'), btnHtml(D.sbtns, 'ds', D.area === 'sbtns'));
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

/** an episode card at x: the picture (progress / watched badges), its number + name and runtime /
 *  resume point under it */
function episodeCard(e: Item, x: number): string {
  const ud = e.UserData || {};
  const meta: string[] = [];
  const rt = fmtRuntime(e.RunTimeTicks);
  if (rt) meta.push(rt);
  if (ud.Played) meta.push(t('watched'));
  else if (ud.PlaybackPositionTicks) meta.push(t('resumeAt', fmtTime(ticksToSec(ud.PlaybackPositionTicks))));
  return (
    cardHtml(e, x, 0, EP, 0) +
    line('s14 b c1', x, EP.h + 8, EP.w, 18, (e.IndexNumber !== undefined ? e.IndexNumber + '. ' : '') + e.Name) +
    line('s12 c2', x, EP.h + 28, EP.w, 16, meta.join('  \u2022  '))
  );
}

function renderList(): void {
  const g = D.episodes;
  D.epFirst = g.first;
  if (!g.total) {
    setFlat(byId('d-list'), div('s15 c2', 32, 12, 600, 20, D.epsLoading ? '\u2026' : D.shownSeason ? esc(t('nothingHere')) : ''), 960, EP.h + 46);
    setHtml(byId('d-epov'), '');
    return;
  }
  const t0 = new Date().getTime();
  const r = g.range();
  let h = '';
  for (let i = r[0]; i < r[1]; i++) h += episodeCard(g.items[i]!, 32 + (i - r[0]) * EP.stepX);
  setFlat(byId('d-list'), h, 960, EP.h + 46);
  perfMark('details episode page', t0);
}

/** the focused episode's overview under the row (or the season's first one before a focus) */
function renderEpisodeOverview(): void {
  const e = D.episodes.current();
  setHtml(byId('d-epov'), e && e.Overview ? esc(episodeCode(e) + ' ' + e.Overview.replace(/<[^>]*>/g, '')) : '');
}

// ---------------- focus ----------------

function updateFocus(): void {
  if (!D.active || !D.item) {
    ringHide();
    return;
  }
  counterHide();
  if (D.area === 'episodes' && D.episodes.total) {
    const g = D.episodes;
    ringBox(32 + (g.index - g.range()[0]) * EP.stepX, LIST_Y, EP.w, EP.h);
    if (g.total > EP_COLS) counterShow(32 + 4 * EP.stepX - 120, TAB_Y + 10, g.index + 1 + ' / ' + g.total);
  } else if (D.area === 'more' && D.more[D.moreCur]) {
    const r = D.more[D.moreCur];
    const g = r.grid;
    if (!g.current()) {
      ringHide();
      return;
    }
    ringShow(32 + (g.index - g.range()[0]) * r.size.stepX, MORE_Y + MORE_CARDS_Y, r.size.w, r.size.h);
    if (g.total > 1) counterShow(32 + r.titleW + 12, MORE_Y + 8, g.index + 1 + ' / ' + g.total);
  } else ringHide();
}

function grid(a: Area): Grid<Btn> | Grid<Item> {
  if (a === 'more') return D.more[D.moreCur] ? D.more[D.moreCur].grid : D.episodes;
  return a === 'buttons' ? D.buttons : a === 'tracks' ? D.tracks : a === 'sbtns' ? D.sbtns : a === 'seasons' ? D.seasons : D.episodes;
}

/** focus leaves / enters an area: only the two involved small elements change */
function setArea(a: Area): void {
  const old = D.area;
  D.area = a;
  if (old === 'buttons') setBtnFocus('db', D.buttons, D.buttons.index, false);
  if (old === 'tracks') setBtnFocus('dt', D.tracks, D.tracks.index, false);
  if (old === 'sbtns') setBtnFocus('ds', D.sbtns, D.sbtns.index, false);
  if (old === 'seasons') refreshTab(D.seasons.index);
  if (old === 'more' && a !== 'more') showMorePage(false);
  if (a === 'more' && old !== 'more') showMorePage(true);
  if (a === 'buttons') setBtnFocus('db', D.buttons, D.buttons.index, true);
  if (a === 'tracks') setBtnFocus('dt', D.tracks, D.tracks.index, true);
  if (a === 'sbtns') setBtnFocus('ds', D.sbtns, D.sbtns.index, true);
  if (a === 'seasons') refreshTab(D.seasons.index);
  updateFocus();
}

// ---------------- data ----------------

function buildButtons(it: Item): void {
  const pos = ticksToSec(it.UserData && it.UserData.PlaybackPositionTicks);
  const btns: Btn[] = [];
  // "Resume 1:02:13": the long "Resume from {0}" lost the time to the ellipsis in a 210 px pill
  if (pos > 0) btns.push({ id: 'resume', label: t('resume') + ' ' + fmtTime(pos), icon: 'play' });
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
  const btns: Btn[] = [];
  if (!ms || (audios.length < 2 && !subs.length)) D.sel = null;
  else {
    if (!D.sel) D.sel = chooseTracks(it, ms);
    btns.push({ id: 'audio', label: t('audio') + ': ' + shortLabel(find(ms, D.sel.audio)), icon: 'audio' });
    btns.push({ id: 'sub', label: t('subtitles') + ': ' + shortLabel(find(ms, D.sel.sub)), icon: 'sub' });
  }
  btns.push(playedBtn('played', it.UserData));
  btns.push(favBtn('fav', it.UserData));
  const idx = D.tracks.index;
  D.tracks.setItems(btns);
  D.tracks.index = Math.min(idx, btns.length - 1);
}

/** watched toggle: the icon shows the state (check = watched, circle = not) */
function playedBtn(id: 'played' | 'splayed', ud: UserData | undefined): Btn {
  const on = !!(ud && ud.Played);
  return { id: id, label: on ? t('watched') : t('unplayed'), icon: on ? 'check' : 'circle' };
}

function favBtn(id: 'fav' | 'sfav', ud: UserData | undefined): Btn {
  return { id: id, label: t('favorite'), icon: ud && ud.IsFavorite ? 'heart' : 'heart0' };
}

function buildSeriesButtons(): void {
  const it = D.item;
  if (!it) return;
  const s = D.seasons.items[D.seasons.index];
  const btns: Btn[] = [];
  const nu = D.nextUp;
  if (nu) {
    const pos = nu.UserData && nu.UserData.PlaybackPositionTicks;
    btns.push({ id: 'next', label: (pos ? t('resume') : t('play')) + '  ' + episodeCode(nu).replace(/\s+$/, ''), icon: 'play' });
  }
  const cur = seasonShown();
  if (cur) btns.push(playedBtn('splayed', cur.UserData));
  else if (s) btns.push(playedBtn('splayed', s.UserData));
  btns.push(favBtn('sfav', it.UserData));
  const idx = D.sbtns.index;
  D.sbtns.setItems(btns);
  D.sbtns.index = Math.min(idx, btns.length - 1);
  renderSeriesButtons();
}

function seasonShown(): Item | null {
  for (let i = 0; i < D.seasons.total; i++) if (D.seasons.items[i] && D.seasons.items[i]!.Id === D.shownSeason) return D.seasons.items[i]!;
  return null;
}

/** watched / favourite toggles (movie, episode, season, series) */
function toggleUserData(b: Btn): void {
  const it = D.item;
  if (!it) return;
  const season = b.id === 'splayed' ? seasonShown() : null;
  const target = season || it;
  const ud = target.UserData || {};
  const fav = b.id === 'fav' || b.id === 'sfav';
  const on = fav ? !ud.IsFavorite : !ud.Played;
  const gen = D.gen;
  const req = fav ? api.setFavorite(target.Id, on) : api.setPlayed(target.Id, on);
  log('details', (fav ? 'favorite ' : 'played ') + target.Type + ' ' + target.Name + ' -> ' + on);
  req.then((nud) => {
    if (gen !== D.gen) return;
    // the answer is the new UserItemData; keep what it does not carry
    const merged: UserData = {};
    for (const k in ud) (merged as { [k: string]: unknown })[k] = (ud as { [k: string]: unknown })[k];
    if (nud) for (const k2 in nud) (merged as { [k: string]: unknown })[k2] = (nud as { [k: string]: unknown })[k2];
    if (fav) merged.IsFavorite = on;
    else merged.Played = on;
    target.UserData = merged;
    cachedApi.forget(itemKey(target.Id));
    if (it.SeriesId) cachedApi.forget(itemKey(it.SeriesId));
    if (season || it.Type === 'Episode') cachedApi.forget('eps:' + (it.SeriesId || it.Id) + ':' + (season ? season.Id : it.SeasonId || ''));
    if (season) cachedApi.forget('seasons:' + it.Id);
    if (!D.active) return;
    if (it.Type === 'Series') {
      buildSeriesButtons();
      if (season) {
        // every episode's watched mark changed
        cachedApi.episodes(it.Id, season.Id).then((res) => {
          if (gen !== D.gen || !D.active || D.shownSeason !== season.Id) return;
          const g = D.episodes;
          const idx = g.index;
          g.setItems((res && res.Items) || []);
          g.focusIndex(Math.min(idx, g.total - 1));
          renderList();
          updateFocus();
        }, () => {});
      }
    } else {
      const area = D.area;
      buildButtons(it);
      D.area = area;
      renderButtons();
      renderProgress(it);
    }
  }, fail('details'));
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
      buildSeriesButtons();
      return;
    }
    showSeason();
  }, fail('seasons'));
}

/** the series' next episode: the first button (play / resume S2:E3) */
function loadNextUp(it: Item): void {
  const gen = D.gen;
  api.nextUpOf(it.Id).then((e) => {
    if (gen !== D.gen) return;
    D.nextUp = e;
    if (!D.active) return;
    buildSeriesButtons();
  }, () => {});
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
  buildSeriesButtons();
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
    renderEpisodeOverview();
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
      titleH: it.Type === 'Episode' || series ? 56 : 104,
      overviewLines: series ? 2 : it.Type === 'Episode' ? 3 : 4,
      withGenres: true,
      withEpisodeName: false,
      episodeLine: it.Type === 'Episode',
    }),
  );
  // no hardware backdrop: the poster on the right (static per item)
  // (not for a series: its season tabs and episode rows run under the poster's place)
  const pu = backdropOnPlane() || it.Type === 'Episode' || series ? '' : posterUrl(it, 180, 270);
  setFlat(byId('d-poster'), pu ? photo(pu, 0, 0, 180, 270, 'ph') + asset('m-poster-l', 0, 0, 180, 270) : '', 180, 270);
  perfMark('details hero', t0);
  disp(byId('d-btns'), !series);
  disp(byId('d-trks'), !series);
  disp(byId('d-prog'), !series);
  disp(byId('d-hint'), !series);
  disp(byId('d-sbtns'), series);
  disp(byId('d-tabs'), series);
  disp(byId('d-list'), series);
  disp(byId('d-epov'), series);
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
  disp(byId('d-epov'), false);
  disp(byId('d-sbtns'), false);
  disp(byId('d-hint'), false);
  showMorePage(false);
  D.more = [];
  D.moreCur = 0;
  D.moreFor = '';
  setHtml(byId('d-hint'), '');
  clearTimeout(D.moreTimer);
  const age = cacheAge(itemKey(id));
  const t0 = new Date().getTime();
  const ready = function (it: Item): void {
    if (gen !== D.gen) return;
    if (age >= 0) log('details', 'details from cache (age ' + Math.round(age / 1000) + ' s) in ' + (new Date().getTime() - t0) + ' ms');
    if (age > FRESH_MS) refreshInBackground(id, gen);
    D.item = it;
    D.sel = null;
    setHeaderTitle(it.Type === 'Episode' ? ((it.SeriesName || '') + ' ' + episodeCode(it)).replace(/\s+$/, '') : '');
    showItem(it);
    // the backdrop is set once per item (ImageViewer, after the quiet time)
    wantBackdrop(backdropUrl(it, 960, 540), 0);
    if (it.Type === 'Series') {
      D.area = 'sbtns';
      D.sbtns.index = 0;
      D.shownSeason = '';
      D.nextUp = null;
      D.seasons.setItems([]);
      D.episodes.setItems([]);
      renderTabs();
      renderList();
      loadSeasons(it);
      loadNextUp(it);
    } else {
      D.loading = false;
      buildButtons(it);
      renderButtons();
      renderProgress(it);
      // the extra rows a moment later: the details' own images first
      D.moreTimer = setTimeout(function () {
        if (gen === D.gen) loadMore(it);
      }, 800);
      if (D.autoWanted) {
        D.autoWanted = false;
        startCountdown(it);
      }
    }
    updateFocus();
  };
  // prefetched (focus rested on the card): the whole screen in THIS task = one repaint (through the
  // promise it was two: the empty screen, then the content a task later, each ~a full screen)
  if (peek) ready(peek);
  else cachedApi.item(id).then(ready, fail('details'));
}

// ---------------- next episode countdown ----------------

const COUNTDOWN_SEC = 10;

/** after an episode ended: "Next episode playing in N", OK plays now, any other key cancels */
function startCountdown(it: Item): void {
  D.autoLeft = COUNTDOWN_SEC + 1;
  const gen = D.gen;
  const tick = function (): void {
    if (gen !== D.gen || !D.active || !D.autoLeft) return;
    D.autoLeft--;
    if (D.autoLeft <= 0) {
      log('details', 'countdown over: playing ' + it.Name);
      playItem(it.Id, startOf(it), it, D.sel || undefined);
      return;
    }
    toast(t('nextEpisodeIn', D.autoLeft), 'info', 1500);
    D.autoTimer = setTimeout(tick, 1000);
  };
  tick();
}

function cancelCountdown(): void {
  clearTimeout(D.autoTimer);
  D.autoLeft = 0;
  hideToast();
}

// ---------------- the "more" page ----------------

function addMoreRow(kind: MoreRow['kind'], title: string, size: CardSize, items: Item[]): void {
  if (!items.length) return;
  const g = new Grid<Item>({ cols: size.poster ? 7 : 4, rows: 1, cellW: size.stepX, cellH: size.stepY });
  g.setItems(items);
  const row: MoreRow = { kind: kind, title: title, size: size, grid: g, titleW: Math.ceil(textWidth(title, 19, true)) };
  // fixed order whatever arrives first: scenes, cast, similar, extras
  const order = ['chapters', 'cast', 'similar', 'extras'];
  let at = D.more.length;
  for (let i = 0; i < D.more.length; i++) {
    if (order.indexOf(D.more[i].kind) > order.indexOf(kind)) {
      at = i;
      break;
    }
  }
  if (D.area === 'more' && at <= D.moreCur && D.more.length) D.moreCur++;
  D.more.splice(at, 0, row);
  renderHint();
  if (D.area === 'more') {
    D.moreKey = '';
    renderMore();
    updateFocus();
  }
}

/** "▼  Scenes  •  Cast & Crew ..." under the buttons: there is more below */
function renderHint(): void {
  const parts: string[] = [];
  for (let i = 0; i < D.more.length; i++) parts.push(D.more[i].title);
  setHtml(byId('d-hint'), parts.length ? esc('\u25bc  ' + parts.join('   \u2022   ')) : '');
}

function loadMore(it: Item): void {
  if (D.moreFor === it.Id) return;
  D.moreFor = it.Id;
  const gen = D.gen;
  const ch = it.Chapters || [];
  if (ch.length > 1) {
    const cards: Item[] = [];
    for (let i = 0; i < ch.length; i++) {
      cards.push({ Id: it.Id, Name: ch[i].Name || t('scenes') + ' ' + (i + 1), Type: 'Chapter', IndexNumber: i, StartPositionTicks: ch[i].StartPositionTicks, ImageTags: ch[i].ImageTag ? { Chapter: ch[i].ImageTag! } : {} });
    }
    addMoreRow('chapters', t('scenes'), THUMB, cards);
  }
  const ppl = it.People || [];
  const cast: Item[] = [];
  for (let j = 0; j < ppl.length && cast.length < 40; j++) {
    const p = ppl[j];
    const role = p.Role || (p.Type ? personType(p.Type) : '');
    let name = p.Name;
    let sub = role;
    // a name the TV font cannot draw (Japanese, Korean ...) would be a row of boxes: the role / character
    // (usually in the library's metadata language) takes its place
    if (!drawable(name) && role && drawable(role)) {
      name = role;
      sub = p.Role && p.Type ? personType(p.Type) : '';
    }
    cast.push({ Id: p.Id, Name: name, Type: 'Person', Role: sub, ImageTags: p.PrimaryImageTag ? { Primary: p.PrimaryImageTag } : {} });
  }
  addMoreRow('cast', t('castCrew'), SMALL, cast);
  if (it.Type === 'Episode') return;
  api.similar(it.Id, 14).then((res) => {
    if (gen === D.gen) addMoreRow('similar', t('moreLikeThis'), SMALL, (res && res.Items) || []);
  }, () => {});
  // trailers + special features: one row (THUMB, played directly)
  Promise.all([api.localTrailers(it.Id).then(undefined, () => [] as Item[]), api.specialFeatures(it.Id).then(undefined, () => [] as Item[])]).then((r) => {
    if (gen !== D.gen) return;
    const ex = (r[0] || []).concat(r[1] || []);
    addMoreRow('extras', (r[0] && r[0].length ? t('trailers') + ' / ' : '') + t('specialFeatures'), THUMB, ex);
  }, () => {});
}

function personType(type: string): string {
  if (type === 'Director') return t('director');
  if (type === 'Writer') return t('writer');
  if (type === 'GuestStar') return t('guestStar');
  return '';
}

/** page A (hero, buttons) <-> page B (clipped hero + the rows strip) */
function showMorePage(on: boolean): void {
  disp(byId('d-btns'), !on && !!D.item && D.item.Type !== 'Series');
  disp(byId('d-trks'), !on && !!D.item && D.item.Type !== 'Series');
  disp(byId('d-prog'), !on && !!D.item && D.item.Type !== 'Series');
  disp(byId('d-hint'), !on && !!D.item && D.item.Type !== 'Series');
  disp(byId('d-poster'), !on);
  disp(byId('d-more'), on);
  move(byId('d-hero'), 32, 64, 640, on ? MORE_Y - 64 - 4 : HERO_H);
  if (on) {
    D.moreKey = '';
    renderMore();
  } else counterHide();
}

/** the current row's visible page + a static peek of the next row (like Home) */
function renderMore(): void {
  const r = D.more[D.moreCur];
  if (!r) {
    setFlat(byId('d-more'), div('t s15 c2', 32, 8, 600, 20, '\u2026'), 960, 540 - MORE_Y);
    return;
  }
  const n = D.more[D.moreCur + 1];
  const key = D.moreCur + ':' + r.grid.first + ':' + D.more.length;
  if (key === D.moreKey) return;
  D.moreKey = key;
  // every "more" row has 2 caption lines (cast: name + role, the rest: title + year / time)
  const geom = { x0: 32, cardsY: MORE_CARDS_Y, height: 540 - MORE_Y };
  setFlat(byId('d-more'), stripHtml({ title: r.title, size: r.size, grid: r.grid, lines: 2 }, n ? { title: n.title, size: n.size, grid: n.grid, lines: 2 } : null, geom), 960, 540 - MORE_Y);
}

function moreKey(k: Key, it: Item): boolean {
  const r = D.more[D.moreCur];
  if (k === 'back') {
    setArea('tracks');
    return true;
  }
  if (!r) {
    if (k === 'up') setArea('tracks');
    return true;
  }
  const g = r.grid;
  if (k === 'left' || k === 'right') {
    const first = g.first;
    if (g.move(k === 'left' ? -1 : 1, 0) && g.first !== first) renderMore();
    updateFocus();
  } else if (k === 'up') {
    if (D.moreCur > 0) {
      D.moreCur--;
      renderMore();
      updateFocus();
    } else setArea('tracks');
  } else if (k === 'down') {
    if (D.moreCur < D.more.length - 1) {
      D.moreCur++;
      renderMore();
      updateFocus();
    }
  } else if (k === 'enter' || k === 'play') {
    const c = g.current();
    if (!c) return true;
    if (r.kind === 'chapters') playItem(it.Id, ticksToSec(c.StartPositionTicks), it, D.sel || undefined);
    else if (r.kind === 'cast') go('library', { view: { Id: c.Id, Name: c.Name, Type: 'Person' } });
    else if (r.kind === 'extras') playItem(c.Id, 0, c);
    else if (k === 'play' && c.Type !== 'Series') playItem(c.Id, startOf(c), c);
    else go('details', { id: c.Id });
  } else return false;
  return true;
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
  if (a === 'buttons' || a === 'tracks' || a === 'sbtns') {
    const p = a === 'buttons' ? 'db' : a === 'tracks' ? 'dt' : 'ds';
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
  } else if (a === 'episodes') {
    if (g.first !== first) renderList();
    renderEpisodeOverview();
    updateFocus();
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
    D.autoWanted = !restore && p.autoplay === true;
    if (restore && D.item && D.item.Id === id) {
      const it = D.item;
      setHeaderTitle(it.Type === 'Episode' ? ((it.SeriesName || '') + ' ' + episodeCode(it)).replace(/\s+$/, '') : '');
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
          renderEpisodeOverview();
          updateFocus();
        }, () => {});
        // the next episode moved on (the button: resume / play S2:E3)
        loadNextUp(it);
        return;
      }
      // movie / episode: new resume position
      cachedApi.refreshItem(id).then((fresh) => {
        if (!D.active || !D.item || D.item.Id !== fresh.Id) return;
        D.item = fresh;
        const area = D.area;
        buildButtons(fresh);
        if ((area === 'tracks' && D.tracks.total) || area === 'more') D.area = area;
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
    if (D.autoLeft) cancelCountdown();
    ringHide();
    counterHide();
    clearTimeout(D.seasonTimer);
  },
  key(k: Key) {
    const it = D.item;
    if (!it) return false;
    if (D.autoLeft) {
      // the countdown: OK plays at once, anything else just stops it
      cancelCountdown();
      if (k === 'enter' || k === 'play') playItem(it.Id, startOf(it), it, D.sel || undefined);
      return true;
    }
    const a = D.area;
    if (a === 'more') return moreKey(k, it);
    if (k === 'left' || k === 'right') {
      moveH(k === 'left' ? -1 : 1);
      return true;
    }
    if (k === 'up' || k === 'down') {
      if (a === 'episodes') {
        if (k === 'up') setArea('seasons');
      } else if (a === 'seasons' && k === 'down' && D.episodes.total) setArea('episodes');
      else if (a === 'seasons' && k === 'up' && D.sbtns.total) setArea('sbtns');
      else if (a === 'sbtns' && k === 'down') setArea('seasons');
      else if (a === 'buttons' && k === 'down' && D.tracks.total) setArea('tracks');
      else if (a === 'tracks' && k === 'up') setArea('buttons');
      else if (a === 'tracks' && k === 'down') {
        if (D.more.length) setArea('more');
        else if (D.moreFor) toast(t('nothingHere'), 'info');
      }
      return true;
    }
    if (k === 'ff' || k === 'rw') {
      if (a === 'episodes') {
        const g = D.episodes;
        g.focusIndex(Math.max(0, Math.min(g.total - 1, g.index + (k === 'ff' ? EP_COLS : -EP_COLS))));
        if (g.first !== D.epFirst) renderList();
        renderEpisodeOverview();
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
      } else if (a === 'tracks' || a === 'sbtns') {
        const tb = (a === 'tracks' ? D.tracks : D.sbtns).current();
        if (!tb) return true;
        if (tb.id === 'next') {
          const nu = D.nextUp;
          if (nu) playItem(nu.Id, startOf(nu), nu);
          return true;
        }
        if (tb.id === 'audio' || tb.id === 'sub') {
          const ms = it.MediaSources && it.MediaSources[0];
          if (D.sel && ms) openTracks(ms, D.sel, false, onDetailsTrack);
        } else if (k === 'enter') toggleUserData(tb);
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
