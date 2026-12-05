// Player screen: PlaybackInfo -> stream URL -> native player, OSD, seeking, session reporting.
// Stream modes (jellyfin/stream.ts): direct play -> native relative jump for seeking;
// 'segments' (default) -> the app plays Jellyfin's 60 s HLS TS segments one by one (position =
// segment start + player time, seek = play the target segment at an offset); progressive
// transcode fallbacks -> new PlaybackInfo with StartTimeTicks and a restarted stream.
import { app, back, errText, go, replace, retarget, reportError, screenRoot, setVideoMode, toast, type Screen, type ScreenParams, uiGen } from '../app';
import { config } from '../config';
import { log } from '../debug';
import { type Item, type MediaSource, type PlaybackInfo, type PlayReport, type SessionInfo, type TrickplayInfo, api, backdropUrl, imageUrl, maxBitrate, posterUrl, thumbUrl } from '../jellyfin/api';
import { markHomeStale } from './home';
import { cachedApi, itemKey } from '../jellyfin/prefetch';
import { type SegmentList, fetchSegments, resolveUri, segmentAt } from '../jellyfin/segments';
import { type MediaSeg, loadMediaSegments, mediaSegmentAt, segmentAction, segmentTypeName } from '../jellyfin/mediasegments';
import { type StreamInfo, activeMode, buildStream, encodeRemembered, rememberEncode, resolveStreamUrl, setParam, streamEnv, videoEncodeReasons } from '../jellyfin/stream';
import { type TrackSel, applySubMethod, chooseTracks, find, isTextSub, saveChoice, streamsOf, subMethod } from '../jellyfin/tracks';
import { clearSubs, cueHtml, cueIndex, loadSubs, setSubsListener, subClass, subsFocus, subsHooks, subsUrl } from './subs';
import { asset, buildOnce, byId, div, move, preloader, setClass, setHtml, setImg, setText, vis } from './dom';
import { closeTracks, openTracks } from './trackmenu';
import { OB, obActive, obCurrent, obFocus, obHtml, obIcon, obMove, obShow } from './osdbtns';
import { closePlayInfo, openPlayInfo } from './playinfo';
import { type PickItem, closePicker, openPicker } from './picker';
import { t } from '../i18n';
import type { Key, PlayerErrorKind } from '../platform/types';
import { BITRATES, bitrateText, saveSettings, settings } from '../settings';
import { request, waitHeaders } from '../net';
import { TICKS_PER_SEC, clamp, fmtTime, ticksToSec } from '../util';
import { episodeCode } from './cards';

type PState = 'idle' | 'loading' | 'buffering' | 'playing' | 'paused' | 'error' | 'ended';

const P = {
  /** UI generation the DOM was built for (language switch rebuilds everything) */
  uiGen: -1,
  /** last painted OSD second / active subtitle cue (repaint only on change) */
  osdSec: -1,
  cueIdx: -1,
  state: 'idle' as PState,
  itemId: '',
  item: null as Item | null,
  rawUrl: '',
  stream: null as StreamInfo | null,
  url: '',
  posSec: 0,
  durSec: 0,
  /** first time update decides whether the player reports absolute media time */
  timeMode: '' as '' | 'abs' | 'rel',
  error: '',
  gen: 0,
  /** native Jump is only safe once the player really plays: JumpForward ~2 s after Play() reset the whole TV */
  playCallAt: 0,
  restartTimer: 0 as unknown as ReturnType<typeof setTimeout>,
  timesSincePlay: 0,
  /** self-check: media time the first OnCurrentPlayTime should land near (-1 = checked) */
  expectSec: -1,
  lastPosLog: 0,
  /** seek PREVIEW target (-1 = none): moved by LEFT/RIGHT/FF/RW, committed by OK, RETURN cancels */
  seekTarget: -1,
  /** auto-cancel of an idle preview */
  seekTimer: 0 as unknown as ReturnType<typeof setTimeout>,
  /** acceleration: direction + count of quick repeated presses */
  seekDir: 0,
  seekRepeat: 0,
  seekLastKey: 0,
  /** trickplay thumbnails (plugin 'trickplay-thumb' + item Trickplay info) */
  trick: null as null | { msId: string; width: number; info: TrickplayInfo },
  /** last preview step (prefetch direction) / render coalescing */
  seekDelta: 0,
  seekBig: false,
  renderPending: false,
  seekKeyT0: 0,
  /** OK pressed, waiting for the picture at the target */
  seekPending: false,
  seekPendingTarget: 0,
  seekOkT0: 0,
  seekHow: '',
  osdTimer: 0 as unknown as ReturnType<typeof setTimeout>,
  progressTimer: 0 as unknown as ReturnType<typeof setInterval>,
  segTimer: 0 as unknown as ReturnType<typeof setTimeout>,
  /** 'segments' mode playlist + current segment */
  seg: null as SegmentList | null,
  segIdx: 0,
  /** offset the current segment was started at */
  segOff: 0,
  rawTitle: '',
  /** chosen audio / subtitle tracks and the media source they refer to */
  sel: null as TrackSel | null,
  ms: null as MediaSource | null,
  subKey: '',
  /** native HLS JumpForward/Backward did not move the stream: seek by restarting instead */
  jumpBroken: false,
  jumpCheckTimer: 0 as unknown as ReturnType<typeof setTimeout>,
  jumpTarget: -1,
  osdVisible: false,
  lastReport: 0,
  /** the player screen is on top (timers must not act otherwise) */
  active: false,
  root: null as HTMLElement | null,
  osdFocus: 'bar' as 'bar' | 'btns',
  /** playback info panel: buffering stats, server session line, logged once per start */
  /** async warm-up before the (blocking) native Play(): playlist + first segment headers */
  warming: false,
  warmT0: 0,
  warmTimer: 0 as unknown as ReturnType<typeof setInterval>,
  warmAbort: null as null | (() => void),
  /** start text subtitles once playback runs */
  subsAfterStart: false,
  bufCount: 0,
  bufStart: 0,
  bufLastMs: 0,
  infoLogged: false,
  sess: '',
  /** media segments (intro, commercial ...) of the item + per segment: handled (skipped / prompt
   *  shown and dismissed) */
  msegs: [] as MediaSeg[],
  msegDone: [] as boolean[],
  /** segment whose "Skip ..." prompt is on screen (-1 = none) */
  msegAsk: -1,
  msegTimer: 0 as unknown as ReturnType<typeof setTimeout>,
  /** previous / next episode of the series (loaded once per item; '' = none / not known) */
  prevId: '',
  nextId: '',
  prevEp: null as Item | null,
  nextEp: null as Item | null,
  nextFor: '',
  /** inside the screen's key handler (showOsd may then end a transition's hidden OSD) */
  inKey: false,
  /** this item's video is encoded on purpose (no video copy): '' = copy allowed, 'fallback' = the copy
   *  failed in this playback, 'remembered' = it failed in an earlier one (rememberEncode) */
  encodeWhy: '' as '' | 'fallback' | 'remembered',
  /** the item the remembered list was checked for */
  encodeFor: '',
  /** the native player was stopped for a new stream whose Play() has not been called yet: time
   *  updates now are stray ones of the OLD stream (they must not set the new stream's time mode) */
  /** raw time of the last update (ms / 1000) and of the stream that was stopped for a new one */
  lastRawT: -1,
  stopRawT: -1,
  awaitPlay: false,
  strayTimes: 0,
  /** a stream of this item produced a time update (the start watch is over) */
  copyOk: false,
  /** start watch of a copied stream: no time update in time -> fallback to an encode */
  watchTimer: 0 as unknown as ReturnType<typeof setTimeout>,
};

/** like the server's default MaxResumePct: from here on a stop counts as watched */
const WATCHED_PCT = 0.9;

/** how long the "Skip ..." prompt stays when the user does nothing */
const SKIP_PROMPT_MS = 10000;

/** set by main.ts (memInfo lives there) */
export const playerHooks = { mem: function (): string {
  return '';
} };

export function playerState(): { state: string; posSec: number; durSec: number; error: string } {
  return { state: P.state, posSec: P.posSec, durSec: P.durSec, error: P.error };
}

/** open the player for an item (item may be passed to skip a request) */
/** remote eval / tests: the player's live state objects (mutable) */
export function playerInternals(): { P: typeof P; XF: typeof XF } {
  return { P: P, XF: XF };
}

/** for the server's TV view (remote sync): what the player does and shows */
export function playerRemote(): { [k: string]: unknown } {
  const s = P.stream;
  const area = app.platform.player.area ? app.platform.player.area() : null;
  return {
    state: P.state,
    pos: Math.round(P.posSec * 10) / 10,
    dur: Math.round(P.durSec),
    item: P.itemId,
    ms: s ? s.mediaSourceId : '',
    title: P.item ? P.item.Name : '',
    prevEpisode: P.prevId,
    nextEpisode: P.nextId,
    video: P.active && P.state !== 'idle' && P.state !== 'error',
    area: area,
    timeMode: P.timeMode,
    offset: s ? s.offsetSec : 0,
    method: s ? s.method : '',
    seekPending: P.seekPending,
    seekTarget: P.seekPending ? P.seekPendingTarget : P.seekTarget,
    transition: XF.on,
    osd: P.osdVisible,
    error: P.error,
    url: P.url,
  };
}

export function playItem(id: string, startSec: number, item?: Item, sel?: TrackSel): void {
  go('player', { id: id, start: startSec, item: item, sel: sel });
}

// ---------- OSD ----------
export function modeLabel(): string {
  return settings.streamMode === 'auto' ? 'auto: ' + activeMode() : activeMode();
}

function stateText(): string {
  if (P.warming) return t('pleaseWait') + ' (' + Math.floor((new Date().getTime() - P.warmT0) / 1000) + ' s)';
  if (P.seekPending) return '\u2192 ' + fmtTime(P.seekPendingTarget) + ' \u2026';
  switch (P.state) {
    case 'loading':
      return t('pleaseWait');
    case 'buffering':
      return '\u2026';
    case 'paused':
      return t('pause');
    case 'error':
      return t('error');
    default:
      return '';
  }
}

// ---------- OSD (DOM, bottom 960x250 at y=290; the video plane shows through the rest) ----------
// Static parts (titles, info) change only on show / state change; while visible, a time update
// touches only the two time labels, the progress fill width and the knob position.
const OY = 290; // OSD top on screen
// y: 8 px above the OSD buttons (y 200): the 16 px knob stays clear of them (it overlapped at 192)
const TRACK = { x: 32, y: 142, w: 896, h: 6 };
/** the marker strip in the OSD: bubble at its top, knob over the track */
const MK_Y = TRACK.y - 40;
const KNOB_Y = 35;
const MK_H = KNOB_Y + 16;

function titles(): [string, string] {
  const it = P.item;
  if (!it) return [P.rawTitle || P.rawUrl, ''];
  if (it.Type === 'Episode') return [it.SeriesName || it.Name, episodeCode(it) + it.Name];
  return [it.Name, it.ProductionYear ? String(it.ProductionYear) : ''];
}

function ensureRoot(): void {
  if (P.root && P.uiGen === uiGen()) return;
  P.uiGen = uiGen();
  // the thumbnail pool keeps element references: drop them with the old DOM
  TH.made = false;
  TH.slots = [];
  TH.boxSet = false;
  TH.shown = -1;
  TH.wanted = -1;
  XF.boxes = {};
  XF.shownEl = null;
  const r = screenRoot('player');
  buildOnce(
    r,
    '<div id="p-sub" style="left:60px;top:440px;width:840px;height:72px;z-index:3"><div id="p-subt" class="sub" style="left:0px;bottom:0px;width:840px;height:auto;overflow:visible"></div></div>' +
    '<div id="p-osd" style="left:0px;top:' + OY + 'px;width:960px;height:250px;visibility:hidden;z-index:2">' +
    asset('ov-osd-bot', 0, 0, 960, 250) +
    '<div id="p-sub2" class="t s14 c0" style="left:32px;top:66px;width:540px;height:18px"></div>' +
    '<div id="p-title" class="t s26 b c1" style="left:32px;top:84px;width:540px;height:34px"></div>' +
    '<div id="p-state" class="t r s15 ca" style="left:740px;top:92px;width:188px;height:20px"></div>' +
    '<div id="p-info" class="t r s12 c2" style="left:560px;top:70px;width:368px;height:16px"></div>' +
    // previous / next episode card (while its button is focused), over p-state / p-info
    '<div id="p-card" style="left:600px;top:10px;width:328px;height:110px;visibility:hidden">' + asset('ncard', 0, 0, 328, 110) +
    '<img id="p-cardi" width="160" height="90" style="left:10px;top:10px;width:160px;height:90px">' + asset('m-nc', 10, 10, 160, 90) +
    '<div id="p-cardh" class="t s12 b ca" style="left:182px;top:14px;width:136px;height:16px"></div>' +
    '<div id="p-cardm" class="t s14 c2" style="left:182px;top:34px;width:136px;height:18px"></div>' +
    '<div id="p-cardt" class="s17 b c1" style="left:182px;top:56px;width:136px;height:44px;overflow:hidden"></div></div>' +
    div('trk', TRACK.x, TRACK.y, TRACK.w, TRACK.h, '<div id="p-ghost" class="ghost" style="left:0px;top:0px;width:0px;height:6px"></div><div id="p-fill" class="fill" style="left:0px;top:0px;width:0px;height:6px"></div>') +
    // seek marker (knob + time bubble) in a strip just as tall as they are: Maple repaints a moved
    // element from its PARENT's origin to the element (in p-osd that was ~900x203 per step)
    '<div id="p-mk" style="left:0px;top:' + MK_Y + 'px;width:960px;height:' + MK_H + 'px">' +
    '<div id="p-knob" style="left:' + (TRACK.x - 8) + 'px;top:' + KNOB_Y + 'px;width:16px;height:16px">' + asset('knob', 0, 0, 16, 16) + '</div>' +
    '<div id="p-bub" style="left:0px;top:0px;width:80px;height:28px;visibility:hidden">' + asset('bubble', 0, 0, 80, 28) +
    '<div id="p-bubt" class="t c s14 b cd" style="left:0px;top:5px;width:80px;height:18px"></div></div></div>' +
    '<div id="p-time" class="t s15 c1" style="left:32px;top:156px;width:200px;height:20px"></div>' +
    '<div id="p-rem" class="t r s15 c2" style="left:808px;top:156px;width:120px;height:20px"></div>' +
    // round icon buttons under the times, their focused name under them (osdbtns.ts)
    obHtml(186) +
    '</div>' +
    '<div id="p-thumb" class="ph" style="left:0px;top:0px;width:10px;height:10px;visibility:hidden;z-index:3"></div>' +
    // seek transition (xfShow): the picture of the target at its NATIVE size, ABOVE the OSD (never
    // overlapping it: Maple redraws whatever a repainted box overlaps, the OSD flickered). Two
    // transparent boxes that stay visible (a visibility toggle of a box repaints all of it): p-xf for
    // the video frame / backdrop / poster, p-xt for the trickplay thumbnail. Only their <img>
    // (width/height set: a src change repaints just its box) is shown / hidden. Spinner + pill sit
    // in the same area (on the picture's centre / bottom).
    '<div id="p-xf" style="left:' + XF_DEF.x + 'px;top:' + XF_DEF.y + 'px;width:' + XF_DEF.w + 'px;height:' + XF_DEF.h + 'px;z-index:1"><img id="p-xfi" width="' + XF_DEF.w + '" height="' + XF_DEF.h +
    '" style="left:0px;top:0px;width:' + XF_DEF.w + 'px;height:' + XF_DEF.h + 'px;visibility:hidden"></div>' +
    '<div id="p-xt" style="left:' + XT_DEF.x + 'px;top:' + XT_DEF.y + 'px;width:' + XT_DEF.w + 'px;height:' + XT_DEF.h + 'px;z-index:1"><img id="p-xti" width="' + XT_DEF.w + '" height="' + XT_DEF.h +
    '" style="left:0px;top:0px;width:' + XT_DEF.w + 'px;height:' + XT_DEF.h + 'px;visibility:hidden"></div>' +
    '<div id="p-spin" class="spin" style="left:456px;top:' + (XF_AREA.y + XF_AREA.h / 2 - 24) + 'px;width:48px;height:48px;visibility:hidden;z-index:4"></div>' +
    '<div id="p-skip" class="btnf" style="left:718px;top:330px;width:210px;height:44px;visibility:hidden;z-index:4"></div>' +
    // a pill as wide as its text: the browser sizes the table; the round ends come from busy.png
    // 640 wide (not 960): its box joins the picture's in one paint, so it must not widen it
    '<div id="p-busy" style="left:160px;top:' + BUSY_Y + 'px;width:640px;height:52px;visibility:hidden;z-index:4">' +
    '<table class="pill" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td class="pl"></td><td id="p-busyt" class="pm s18 c1"></td><td class="pr"></td></tr></table></div>',
  );
  P.root = r;
}

/** titles, icon, state, stream info: on show / state change only */
function renderStatic(): void {
  if (!P.osdVisible) return; // hidden: nothing to repaint (showOsd renders it)
  const tt = titles();
  setText(byId('p-sub2'), tt[1]);
  setText(byId('p-title'), tt[0]);
  if (P.state === 'paused') obIcon('pp', 'play', 'play');
  else obIcon('pp', 'pause', 'pause');
  setText(byId('p-state'), P.seekTarget >= 0 ? '' : P.seekPending || P.state !== 'playing' ? stateText() : '');
  const s = P.stream;
  setText(
    byId('p-info'),
    s
      ? (s.method === 'DirectPlay' ? t('directPlaying') : s.method === 'DirectStream' ? t('directStreaming') : t('transcoding')) +
          (P.seg ? '  \u2022  segment ' + (P.segIdx + 1) + '/' + P.seg.urls.length : '') + '  \u2022  ' + modeLabel()
      : '',
  );
}

/** progress fill, knob, seek ghost + bubble, time labels */
function renderTime(): void {
  const dur = P.durSec;
  const pxOf = (sec: number) => (dur ? Math.round((TRACK.w * clamp(sec, 0, dur)) / dur) : 0);
  const x = pxOf(P.posSec);
  const seeking = P.seekTarget >= 0 && dur > 0;
  const tx = seeking ? pxOf(P.seekTarget) : x;
  const fill = byId('p-fill');
  if (fill) fill.style.width = x + 'px';
  const gh = byId('p-ghost');
  if (gh) {
    move(gh, Math.min(x, tx), 0, seeking ? Math.abs(tx - x) : 0);
  }
  move(byId('p-knob'), TRACK.x + tx - 8, KNOB_Y);
  const bub = byId('p-bub');
  if (seeking) {
    move(bub, TRACK.x + clamp(tx - 40, -TRACK.x, TRACK.w - 40), 0);
    setText(byId('p-bubt'), fmtTime(P.seekTarget));
  }
  vis(bub, seeking);
  if (seeking) return; // the bubble shows the target; the time labels stay (smaller dirty box)
  const shown = P.posSec;
  setText(byId('p-time'), fmtTime(shown));
  setText(byId('p-rem'), dur ? '-' + fmtTime(Math.max(0, dur - shown)) : '--:--');
}

function renderBusy(): void {
  // a committed seek shows its target at once (before the deferred native calls set 'loading')
  const busy = P.state === 'loading' || P.state === 'buffering' || P.seekPending;
  if (busy) setText(byId('p-busyt'), stateText());
  // the seek transition hides the pill together with its picture, in a paint of its own (xfEnd)
  vis(byId('p-busy'), busy || XF.on || XF.closing);
}

/** subtitle box: bottom-anchored above the OSD when it is visible */
function renderSub(): void {
  const html = cueHtml(P.cueIdx);
  const el = byId('p-subt');
  const cls = subClass();
  if (el && el.className !== cls) {
    // Maple does not re-lay out unchanged text after a class change: the text goes in again
    setClass(el, cls);
    setHtml(el, '');
  }
  setHtml(el, html);
  move(byId('p-sub'), 60, P.osdVisible ? OY - 72 : OY + 222 - 72);
}

/** time update: only when the shown second changes and the OSD is visible */
function updateOsd(fromTime?: boolean): void {
  const sec = Math.floor(P.seekTarget >= 0 ? P.seekTarget : P.posSec);
  if (fromTime && (!P.osdVisible || sec === P.osdSec)) return;
  P.osdSec = sec;
  if (!fromTime) {
    renderStatic();
    renderBusy();
  }
  if (P.osdVisible) renderTime();
}

/** focus back on the progress bar (LEFT/RIGHT = seek preview) */
function osdFocusBar(): void {
  P.osdFocus = 'bar';
  obActive(false);
}

function openTrackMenu(subs?: boolean): void {
  if (P.ms && P.sel) {
    hideOsd(true);
    openTracks(P.ms, P.sel, true, onTrackPick, subs);
  }
  else toast(t('nothingHere'), 'info');
}

/** keys while an OSD button is focused */
function osdButtonsKey(k: Key): boolean {
  showOsd();
  if (obMove(k)) return true;
  if (k === 'enter') {
    const id = obCurrent();
    if (id === 'prev') playEpisode(P.prevEp, 'previous');
    else if (id === 'next') playEpisode(P.nextEp, 'next');
    else if (id === 'rw' || id === 'ff') {
      // one step like the RW / FF keys, at once (no preview to confirm)
      seekBy(id === 'rw' ? -seekStep(-2, true) : seekStep(2, true));
      if (P.seekTarget >= 0) commitSeek();
    } else if (id === 'pp') togglePause();
    else if (id === 'audio' || id === 'sub') openTrackMenu(id === 'sub');
    else if (id === 'scenes') openChapters();
    else if (id === 'quality') openQuality();
    else openPlayInfo(infoProvider);
  } else if (k === 'up' || k === 'down' || k === 'back') osdFocusBar();
  else return false;
  return true;
}

/** the previous / next episode card while its OSD button is focused (not over a skip prompt) */
function renderCard(id: string): void {
  const ep = id === 'prev' ? P.prevEp : id === 'next' ? P.nextEp : null;
  const on = !!ep && P.msegAsk < 0;
  if (on && ep) {
    setText(byId('p-cardh'), t(id === 'prev' ? 'previousEpisode' : 'nextEpisode').toUpperCase());
    const min = Math.round(ticksToSec(ep.RunTimeTicks) / 60);
    setText(byId('p-cardm'), episodeCode(ep).replace(/\s+$/, '') + (min ? '  \u2022  ' + t('minutes', min) : ''));
    setText(byId('p-cardt'), ep.Name || '');
    setImg(byId('p-cardi'), thumbUrl(ep, 160, 90));
  }
  vis(byId('p-card'), on);
  vis(byId('p-state'), !on);
  vis(byId('p-info'), !on);
}

function showOsd(ms?: number): void {
  // a big seek picture hid the OSD: only a key brings it back (not a state change of the restart)
  if (XF.osdOff && !P.inKey) return;
  XF.osdOff = false;
  const was = P.osdVisible;
  P.osdVisible = true;
  updateOsd();
  vis(byId('p-osd'), true);
  if (!was && P.cueIdx >= 0) renderSub();
  clearTimeout(P.osdTimer);
  if (P.state !== 'paused') P.osdTimer = setTimeout(function () {
    hideOsd();
  }, ms || config.osdHideMs);
}

/** force: also while paused (a side panel opens over the right part of the OSD) */
function hideOsd(force?: boolean): void {
  if (!force && (P.state === 'paused' || P.seekTarget >= 0 || P.seekPending)) return;
  P.osdVisible = false;
  osdFocusBar();
  vis(byId('p-osd'), false);
  if (P.cueIdx >= 0) renderSub();
}

/** subtitle cue at the current position; DOM change only when it changes */
/** big synchronous JS work: log it when it blocks > 200 ms */
function timedJs(label: string, fn: () => void): void {
  const t0 = new Date().getTime();
  fn();
  const dt = new Date().getTime() - t0;
  if (dt > 200) log('perf', 'js ' + label + ' blocked ' + dt + ' ms');
}

/** a parsed slice of subtitles arrived: re-check the cue at the current position */
function onSubsProgress(): void {
  P.cueIdx = -3;
  updateCue();
}

function updateCue(): void {
  const i = cueIndex(P.posSec);
  if (i === P.cueIdx) return;
  P.cueIdx = i;
  renderSub();
}

// ---------- reporting ----------
function report(kind: 'start' | 'progress' | 'stopped'): void {
  const s = P.stream;
  if (!s) return;
  const r: PlayReport = {
    ItemId: s.itemId,
    MediaSourceId: s.mediaSourceId,
    PlaySessionId: s.playSessionId,
    PositionTicks: Math.floor(P.posSec * TICKS_PER_SEC),
    IsPaused: P.state === 'paused',
    CanSeek: true,
    PlayMethod: s.method,
  };
  if (kind === 'start') api.reportStart(r);
  else if (kind === 'progress') api.reportProgress(r);
  else api.reportStopped(r);
}

function onProgressTick(): void {
  // belt and braces: a tick that survives leaving the player must not report anything
  if (!P.active || !P.stream) {
    clearInterval(P.progressTimer);
    return;
  }
  if (P.state === 'playing' || P.state === 'paused') report('progress');
}

/** every player timer, in one place (TV-verified leak: progress kept firing after leaving) */
function clearTimers(): void {
  clearInterval(P.progressTimer);
  clearTimeout(P.segTimer);
  clearTimeout(P.jumpCheckTimer);
  clearTimeout(P.seekTimer);
  clearTimeout(P.restartTimer);
  clearTimeout(P.osdTimer);
  clearTimeout(P.msegTimer);
  clearTimeout(P.watchTimer);
  xfHide();
}

// ---------- self-check: log what the player really does (no need for the user to report it) ----------
function selfCheck(t: number, off: number): void {
  if (P.expectSec >= 0) {
    const d = P.posSec - P.expectSec;
    const msg = 'start check: expected ~' + Math.round(P.expectSec) + ' s, at ' + Math.round(P.posSec) + ' s (raw t=' + t + ', mode ' + P.timeMode + ', offset ' + off + ')';
    if (Math.abs(d) > 15) {
      log('play', 'ERROR ' + msg);
      reportError('start check', new Error(msg));
    } else log('play', 'OK ' + msg);
    P.expectSec = -1;
  }
  const now = new Date().getTime();
  if (now - P.lastPosLog > 30000) {
    P.lastPosLog = now;
    log('pos', Math.round(P.posSec) + '/' + Math.round(P.durSec) + ' s raw t=' + t + ' mode ' + P.timeMode + ' off ' + off + ' state ' + P.state);
  }
}

// ---------- player events ----------
const events = {
  onTime(ms: number) {
    if (P.state === 'idle') return;
    if (P.awaitPlay) {
      if (P.strayTimes++ === 0) log('player', 'stray time update t=' + ms / 1000 + ' of the stopped stream ignored');
      return;
    }
    if (!P.copyOk) {
      P.copyOk = true;
      clearTimeout(P.watchTimer);
    }
    const off = P.stream ? P.stream.offsetSec : 0;
    const t = ms / 1000;
    // the old stream can still report AFTER the new Play() (TV 2026-12-03, ResumePlay: t=2014.334 of the
    // stopped stream 140 ms after Play): the same time as at the Stop, long before any new stream could
    // play (its first update came >= 3.7 s after Play in every log)
    if (P.timesSincePlay === 0 && P.stopRawT >= 0 && t >= P.stopRawT - 0.5 && t - P.stopRawT < 3 && new Date().getTime() - P.playCallAt < 2000) {
      log('player', 'stray time update t=' + t + ' of the stopped stream (' + (new Date().getTime() - P.playCallAt) + ' ms after Play) ignored');
      return;
    }
    P.lastRawT = t;
    P.stopRawT = -1;
    const L = P.seg;
    if (L) {
      // OnCurrentPlayTime restarts at ~0 per segment; handle PTS-continuous time as well
      const i = P.segIdx;
      // a stray 0 before a ResumePlay offset took effect must not rewind the position
      if (t + 1 < P.segOff && (P.state === 'buffering' || P.state === 'loading')) return;
      if (P.timeMode !== 'abs' && i > 0 && t > L.durs[i] + 2) {
        P.timeMode = 'abs';
        log('player', 'segment time is absolute (t=' + t + ' in segment ' + i + ')');
      }
      P.posSec = P.timeMode === 'abs' ? t : L.starts[i] + t;
      P.timesSincePlay++;
      updateCue();
      if (P.state === 'buffering' || P.state === 'loading') setState('playing');
      seekArrived();
      updateOsd(true);
      checkMediaSegments();
      return;
    }
    if (!P.timeMode && ms > 0) {
      P.timeMode = off > 0 && t > off * 0.5 ? 'abs' : 'rel';
      log('player', 'time mode ' + P.timeMode + ' (first t=' + t + ' offset=' + off + ', ' + (new Date().getTime() - P.playCallAt) + ' ms after Play)');
    }
    P.posSec = P.timeMode === 'abs' ? t : off + t;
    P.timesSincePlay++;
    selfCheck(t, off);
    updateCue();
    if (P.state === 'buffering' || P.state === 'loading') setState('playing');
    seekArrived();
    updateOsd(true);
    checkMediaSegments();
  },
  onDuration(ms: number) {
    log('player', 'duration ' + ms);
    if (!P.durSec && ms > 0) P.durSec = ms / 1000 + (P.stream ? P.stream.offsetSec : 0);
  },
  onBuffering(active: boolean) {
    const t = new Date().getTime();
    if (active && !P.bufStart) {
      P.bufStart = t;
      P.bufCount++;
    } else if (!active && P.bufStart) {
      P.bufLastMs = t - P.bufStart;
      P.bufStart = 0;
    }
    if (active) setState('buffering');
    else if (P.state === 'buffering' || P.state === 'loading') setState('playing');
  },
  onEnded() {
    if (P.state === 'idle' || P.state === 'ended') return;
    const L = P.seg;
    if (L && P.segIdx < L.urls.length - 1) {
      // next segment; Play() inside the plugin callback does not work -> short timeout
      clearTimeout(P.segTimer);
      P.segTimer = setTimeout(nextSegment, config.segmentGapMs);
      return;
    }
    log('player', 'ended at ' + Math.round(P.posSec));
    endWatched(true);
  },
  onError(msg: string, code?: number, kind?: PlayerErrorKind) {
    if (P.state === 'idle' || P.state === 'error') return;
    const s = P.stream;
    // a decode-side failure of a COPIED video: once per item, the same position with an encode.
    // Not for network errors (an encode would not help) or audio (code 3: audio is converted anyway)
    const decodeSide = kind === 'notfound' || kind === 'play' || (kind === 'render' && code !== 3);
    if (decodeSide && copyOnTrial()) {
      fallbackToEncode(kind === 'render' ? 'render error ' + (code === undefined ? '?' : code) : kind === 'play' ? 'Play -1' : 'stream not found');
      return;
    }
    if (code === 2 && s && s.method !== 'DirectPlay') {
      // known limitation: the server's VAAPI encoder sets SPS constraint_set4_flag -> decoder error 2
      msg = s.videoTranscode
        ? t('videoNotSupported') + ' (VAAPI)'
        : t('videoNotSupported');
    }
    P.error = msg;
    log('player', 'ERROR ' + msg + ' url=' + P.url);
    setState('error');
    finish();
    toast(msg, 'error', 7000);
    back();
  },
};

// ---------- video copy -> encode fallback ----------
/** the running stream copies the video and no encode was forced yet: a failure may be the copy's */
function copyOnTrial(): boolean {
  const s = P.stream;
  return !!s && !P.rawUrl && !P.encodeWhy && s.method === 'DirectStream' && !s.videoTranscode;
}

/**
 * start watch of a copied stream, armed when Play() returned (the first segment was already warmed
 * up on the server): no time update after copyStartTimeoutMs -> fallback. While the player still
 * buffers (OnBufferingStart without Complete: slow network / server) it waits longer, up to
 * copyStartMaxMs; a pause does not count. Only until the item's first time update (copyOk).
 */
function armStartWatch(): void {
  clearTimeout(P.watchTimer);
  if (P.copyOk || !copyOnTrial() || config.copyStartTimeoutMs <= 0) return;
  const gen = P.gen;
  P.watchTimer = setTimeout(function () {
    startWatch(gen, config.copyStartTimeoutMs);
  }, config.copyStartTimeoutMs);
}

/** waited: ms since Play() returned (the sum of the timer delays) */
function startWatch(gen: number, waited: number): void {
  if (gen !== P.gen || !P.active || P.copyOk || !copyOnTrial()) return;
  const paused = P.state === 'paused'; // (the user's pause does not count)
  if (paused || (P.bufStart && waited < config.copyStartMaxMs)) {
    log('play', 'start watch: no picture after ' + Math.round(waited / 1000) + ' s, ' + (paused ? 'paused' : 'still buffering') + ' -> waiting');
    P.watchTimer = setTimeout(function () {
      startWatch(gen, paused ? waited : waited + 5000);
    }, 5000);
    return;
  }
  fallbackToEncode('no picture ' + Math.round(waited / 1000) + ' s after Play');
}

/** restart ONCE at the same position with the video encoded; remembered for the next start */
function fallbackToEncode(reason: string): void {
  const s = P.stream!;
  clearTimeout(P.watchTimer);
  P.encodeWhy = 'fallback';
  P.encodeFor = s.itemId;
  rememberEncode(s.itemId, s.mediaSourceId);
  log('play', 'fallback: video copy failed (' + reason + ') -> transcode at ' + Math.round(P.posSec) + ' s');
  restartAt(P.posSec);
}

/** first start of an item: did a copy of it fail before? Then encode at once */
function checkRemembered(it: Item | null): void {
  if (P.encodeFor === P.itemId) return;
  P.encodeFor = P.itemId;
  const ms = it && it.MediaSources && it.MediaSources[0] ? it.MediaSources[0].Id : '';
  if (encodeRemembered(P.itemId, ms)) {
    P.encodeWhy = 'remembered';
    log('play', 'video copy of this item failed before -> transcode');
  }
}

function setState(s: PState): void {
  if (P.state === s) return;
  P.state = s;
  if (s === 'playing' && P.subsAfterStart) {
    P.subsAfterStart = false;
    timedJs('subtitles start', startTextSubs);
  }
  if (s === 'playing' && !P.infoLogged && P.stream) {
    P.infoLogged = true;
    timedJs('play info', function () {
      const r = infoRows();
      const parts: string[] = [];
      for (let i = 0; i < r.length; i++) parts.push(r[i][0] + ': ' + r[i][1]);
      log('play info', parts.join(' | '));
    });
  }
  updateOsd();
  if (s === 'paused') showOsd();
}

// ---------- control ----------
/** indexes for the server: audio always, subtitles only when they must be burned in (image) */
function serverTracks(sel: TrackSel): { audio: number; sub: number; noDirect?: boolean; encode?: boolean } {
  const sub = find(P.ms || undefined, sel.sub);
  return { audio: sel.audio, sub: sub && !isTextSub(sub) ? sel.sub : -1, encode: !!P.encodeWhy };
}

/** first PlaybackInfo: pick tracks; direct play cannot switch audio / burn subtitles -> ask again */
function withTracks(pi: PlaybackInfo, ticks: number): PlaybackInfo | Promise<PlaybackInfo> {
  const ms = pi && pi.MediaSources ? pi.MediaSources[0] : undefined;
  if (!ms) return pi;
  P.ms = ms;
  if (!P.sel) {
    const m2 = ms;
    timedJs('track selection', function () {
      P.sel = chooseTracks(P.item!, m2);
    });
  }
  const tp = serverTracks(P.sel!);
  const audios = streamsOf(ms, 'Audio');
  const otherAudio = audios.length > 1 && tp.audio >= 0 && ms.DefaultAudioStreamIndex !== undefined && tp.audio !== ms.DefaultAudioStreamIndex;
  if (ms.SupportsDirectPlay && (otherAudio || tp.sub >= 0)) {
    log('tracks', 'direct play cannot ' + (tp.sub >= 0 ? 'burn subtitles' : 'switch audio') + ' -> server stream');
    return api.playbackInfo(P.itemId, ticks, { audio: tp.audio, sub: tp.sub, noDirect: true, encode: !!P.encodeWhy });
  }
  return pi;
}

/** text subtitles are drawn by the app */
function startTextSubs(): void {
  const sel = P.sel;
  const ms = P.ms;
  const sub = ms && sel ? find(ms, sel.sub) : null;
  if (!sub || !isTextSub(sub) || !ms) {
    P.subKey = '';
    clearSubs();
    onSubsProgress();
    return;
  }
  const key = P.itemId + ':' + ms.Id + ':' + sub.Index;
  if (key === P.subKey) return;
  P.subKey = key;
  loadSubs(subsUrl(P.itemId, ms.Id, sub.Index), P.posSec);
}

/**
 * the old stream's transcode must stop: "playback stopped" for its PlaySessionId makes the server kill
 * it (DELETE /Videos/ActiveEncodings is what jellyfin-web uses, but Maple never sends a DELETE)
 */
function stopOldStream(): void {
  if (P.stream && P.stream.method !== 'DirectPlay') report('stopped');
}

/** OSD "Quality" button: the BITRATES (current one marked) */
function openQuality(): void {
  if (!P.stream) {
    toast(t('nothingHere'), 'info');
    return;
  }
  const items: PickItem[] = [];
  for (let i = 0; i < BITRATES.length; i++) items.push({ label: bitrateText(BITRATES[i]), value: String(BITRATES[i]) });
  const s = P.stream;
  const now = (s.method === 'DirectPlay' ? t('directPlaying') : s.method === 'DirectStream' ? t('directStreaming') : t('transcoding')) +
    (P.ms && P.ms.Bitrate ? '  \u2022  ' + Math.round(P.ms.Bitrate / 100000) / 10 + ' Mb/s' : '');
  hideOsd(true);
  openPicker(t('quality'), items, String(settings.maxBitrateMbps), function (v: string) {
    pickQuality(Number(v));
  }, undefined, undefined, { over: t('playbackHeader'), caption: now });
}

/** a quality (max bitrate) picked in the player: saved as the setting; the stream restarts at the
 *  position with the new limit (new PlaybackInfo), like a track change */
function pickQuality(mbps: number): void {
  if (mbps === settings.maxBitrateMbps) return;
  settings.maxBitrateMbps = mbps;
  saveSettings();
  const s = P.stream;
  const src = P.ms && P.ms.Bitrate ? P.ms.Bitrate : 0;
  if (s && s.method === 'DirectPlay' && src && maxBitrate() >= src) {
    // the source fits under the new limit: it keeps playing as it is
    log('tracks', 'quality -> ' + mbps + ' Mb/s: direct play (' + Math.round(src / 1000000) + ' Mb/s) fits, no restart');
    return;
  }
  log('tracks', 'quality -> ' + (mbps || 'auto') + ' Mb/s, restart at ' + Math.round(P.posSec));
  restartAt(P.posSec);
}

function restartAt(t: number): void {
  xfShow(t); // no seek pending: the first time update of the new Play() ends the frame
  deferNative(function () {
    stopForNew();
    stopOldStream();
    P.posSec = t;
    start(t);
  });
}

function onTrackPick(kind: 'audio' | 'sub', index: number): void {
  const sel = P.sel;
  const ms = P.ms || undefined;
  if (!sel || !P.item) return;
  if (kind === 'audio') {
    if (index === sel.audio) return;
    sel.audio = index;
    saveChoice(P.item, ms, sel);
    log('tracks', 'audio -> ' + index + ', restart at ' + Math.round(P.posSec));
    restartAt(P.posSec);
    return;
  }
  if (index === sel.sub) return;
  const before = find(ms, sel.sub);
  const after = find(ms, index);
  sel.sub = index;
  saveChoice(P.item, ms, sel);
  log('tracks', 'subtitles -> ' + index);
  if ((before && !isTextSub(before)) || (after && !isTextSub(after))) restartAt(P.posSec); // burn-in changes
  else startTextSubs();
}

// ---------- warm-up: the native Play() of an HLS stream BLOCKS the whole JS engine until the server
// delivers the first segment (35 s for a fresh video transcode on the TV: BACK dead). So the app
// waits for it asynchronously first: playlist (async XHR) -> first segment URL -> GET until the
// response headers arrive (Jellyfin sends them once the segment is transcoded), abort the body,
// THEN Play(). BACK / STOP during the wait cancel it (finish()).
const WARM_TIMEOUT_MS = 90000;

function warmEnd(): void {
  P.warming = false;
  P.warmAbort = null;
  clearInterval(P.warmTimer);
}

function warmTick(): void {
  if (P.warming) renderBusy();
}

/** first media segment of a playlist text (follows one master -> variant level) */
function firstUri(text: string, base: string): { uri: string; variant: boolean } {
  // cheap line walk (indexOf), stops at the first media line - never a regex over the whole text
  const variant = text.indexOf('#EXT-X-STREAM-INF') >= 0;
  let pos = 0;
  while (pos < text.length) {
    let end = text.indexOf('\n', pos);
    if (end < 0) end = text.length;
    let a = pos;
    let b = end;
    while (a < b && text.charCodeAt(a) <= 32) a++;
    while (b > a && text.charCodeAt(b - 1) <= 32) b--;
    if (b > a && text.charAt(a) !== '#') return { uri: resolveUri(base, text.substring(a, b)), variant: variant };
    pos = end + 1;
  }
  return { uri: '', variant: variant };
}

/**
 * resolves when the first segment is ready on the server (or the warm-up could not tell: then the
 * caller plays anyway); rejects on the 90 s timeout / cancel
 */
function warmup(gen: number, playlistUrl: string, text?: string, segUrl?: string): Promise<void> {
  const t0 = new Date().getTime();
  P.warming = true;
  P.warmT0 = t0;
  clearInterval(P.warmTimer);
  P.warmTimer = setInterval(warmTick, 1000);
  renderBusy();
  let tPl = 0;
  const getText = function (url: string, known?: string): Promise<string> {
    if (known !== undefined) return Promise.resolve(known);
    // never a full plugin playlist in JS (only the ~200 B SmfInfo answer)
    if (/\/(SamsungMapleFin|MapleFin)\/Hls\//.test(url) && url.indexOf('SmfInfo=1') < 0) return Promise.resolve('');
    return request('GET', url, {}, null, 30000).then((r) => r.text || '');
  };
  const findSeg: Promise<string> = segUrl
    ? Promise.resolve(segUrl)
    : getText(playlistUrl, text).then((t) => {
      const f = firstUri(t, playlistUrl);
      if (!f.variant || !f.uri) return f.uri;
      return getText(f.uri).then((t2) => firstUri(t2, f.uri).uri);
    });
  return findSeg
    .then((seg) => {
      tPl = new Date().getTime() - t0;
      if (gen !== P.gen) throw new Error('cancelled');
      if (!seg) {
        log('play', 'warmup: playlist ' + tPl + ' ms, no segment found -> Play');
        return;
      }
      const w = waitHeaders(seg, WARM_TIMEOUT_MS - tPl);
      P.warmAbort = w.abort;
      return w.done.then((h) => {
        log('play', 'warmup: playlist ' + tPl + ' ms, first segment headers ' + h.ms + ' ms (readyState ' + h.readyState + ', HTTP ' + h.status + ')');
      });
    })
    .then(
      () => {
        warmEnd();
        if (gen !== P.gen) throw new Error('cancelled');
      },
      (e: unknown) => {
        warmEnd();
        const m = errText(e);
        if (m === 'cancelled' || gen !== P.gen) throw new Error('cancelled');
        if (m === 'timeout') throw new Error(t('serverError') + ' (' + WARM_TIMEOUT_MS / 1000 + ' s)');
        log('play', 'warmup failed (' + m + ') after ' + (new Date().getTime() - t0) + ' ms -> Play anyway');
      },
    );
}

/** display aspect (w/h) of the video track: Jellyfin's AspectRatio ("16:9", "2.40:1"), else
 *  Width/Height (0 = unknown: the TV asks the player) */
function videoAspect(): number {
  const streams = (P.ms && P.ms.MediaStreams) || [];
  for (let i = 0; i < streams.length; i++) {
    const v = streams[i];
    if (v.Type !== 'Video') continue;
    const m = /^\s*([0-9.]+)\s*:\s*([0-9.]+)\s*$/.exec(v.AspectRatio || '');
    if (m && Number(m[1]) > 0 && Number(m[2]) > 0) return Number(m[1]) / Number(m[2]);
    if (v.Width && v.Height) return v.Width / v.Height;
    return 0;
  }
  return 0;
}

/** the native Play() itself (still blocking, but the segment is ready now): log how long */
function playNow(url: string, startSec: number, container: string): void {
  const t0 = new Date().getTime();
  P.playCallAt = t0;
  P.timesSincePlay = 0;
  P.awaitPlay = false;
  app.platform.player.play(url, startSec, { container: container, aspect: videoAspect() });
  log('play', 'Play() returned in ' + (new Date().getTime() - t0) + ' ms');
  armStartWatch();
}

function start(startSec: number): void {
  const gen = ++P.gen;
  P.infoLogged = false;
  P.timeMode = '';
  P.seekTarget = -1;
  P.seg = null;
  P.segIdx = 0;
  P.error = '';
  setState('loading');
  showOsd();
  const player = app.platform.player;
  if (P.rawUrl) {
    P.stream = null;
    P.url = P.rawUrl;
    P.awaitPlay = false;
    player.play(P.rawUrl, startSec);
    return;
  }
  // the full item from the cache / one shared request (ensureTrick asks for it at the same time: TV
  // 2026-12-03, two 62 KB GETs of the same item per start)
  const itemP: Promise<Item> = P.item ? Promise.resolve(P.item) : cachedApi.item(P.itemId);
  itemP
    .then((it) => {
      if (gen !== P.gen) return null;
      if (!P.item) {
        P.item = it;
        renderStatic();
      }
      loadNext(it);
      checkRemembered(it);
      P.durSec = ticksToSec(it.RunTimeTicks);
      // segments / direct play position themselves; only progressive fallbacks need StartTimeTicks
      const ticks = activeMode() === 'segments' ? 0 : Math.floor(startSec * TICKS_PER_SEC);
      return api.playbackInfo(P.itemId, ticks, P.sel ? serverTracks(P.sel) : { encode: !!P.encodeWhy }).then((pi) => withTracks(pi, ticks));
    })
    .then((pi) => {
      if (!pi || gen !== P.gen) return;
      if (pi.ErrorCode) throw new Error(t('serverError') + ' (' + pi.ErrorCode + ')');
      const sel = P.sel!;
      const tp = serverTracks(sel);
      const s = buildStream(P.itemId, pi, startSec, { audio: tp.audio, burnSub: tp.sub }, !!P.encodeWhy);
      // text subtitles only once the picture runs: their download + parse must never delay Play()
      const ss = P.ms && P.sel ? find(P.ms, P.sel.sub) : null;
      if (ss && isTextSub(ss)) P.subsAfterStart = true;
      else startTextSubs(); // none / burned in: just clears
      if (tp.sub >= 0 && activeMode() === 'segments') log('tracks', 'burned-in subtitles in segments mode may not work');
      if (!s) throw new Error(t('noCompatibleStream'));
      P.stream = s;
      P.posSec = startSec;
      xfPrepare(); // the picture boxes for this video's aspect (+ the backdrop), while nothing is shown
      P.url = resolveStreamUrl(s);
      log('play', s.method + ' mode=' + modeLabel() + ' start=' + startSec + ' url=' + P.url);
      if (s.segments) {
        return fetchSegments(P.url).then((list) => {
          if (gen !== P.gen) return;
          P.seg = list;
          if (list.total > 1) P.durSec = list.total;
          log('play', list.urls.length + ' segments, ' + Math.round(list.total) + ' s');
          playAt(startSec);
          report('start');
        });
      }
      if (s.startTag) return playTrimmed(gen, s, startSec, true);
      P.expectSec = startSec;
      const pu = P.url.split('|')[0];
      // plugin 0.1.4+: SmfInfo=1 answers only the first segment (~200 B). A FULL playlist is never
      // fetched in JS (up to 900 KB: fetching/parsing it froze the TV for ~10 s): without the
      // feature (old plugin, Jellyfin's own HLS modes) there is no warm-up
      if (s.hls && !s.playerStartSec && streamEnv.pluginStart && pu.indexOf(streamEnv.pluginBase + '/Hls/') >= 0) {
        return warmup(gen, pu + '&SmfInfo=1').then(() => {
          if (gen !== P.gen) return;
          playNow(P.url, s.playerStartSec, s.container);
          report('start');
          updateOsd();
        });
      }
      playNow(P.url, s.playerStartSec, s.container);
      report('start');
      updateOsd();
      return undefined;
    })
    .then(undefined, (e: unknown) => {
      if (gen !== P.gen || errText(e) === 'cancelled') return;
      events.onError(errText(e));
    });
}

/**
 * trimmed plugin playlist (SmfStartSec): read the exact start of its first segment (#EXT-X-SMF-START,
 * keyframe-aligned, <= asked), warm the segment up, then Play(). fresh = a new playback session
 * (report 'start'); a re-seek keeps the running session (nothing to report).
 */
function playTrimmed(gen: number, s: StreamInfo, asked: number, fresh: boolean): Promise<void> {
  const url = P.url.split('|')[0];
  const done = function (): void {
    if (fresh) report('start');
    else report('progress');
    updateOsd();
  };
  // SmfInfo=1: only this fetch gets the #EXT-X-SMF-START tag (the TV's HLS parser rejects it)
  return request('GET', url + '&SmfInfo=1', {}, null, 20000).then(
    (r) => {
      if (gen !== P.gen) return;
      const m = /#EXT-X-SMF-START:([0-9.]+)/.exec(r.text || '');
      const seq = /#EXT-X-MEDIA-SEQUENCE:([0-9]+)/.exec(r.text || '');
      const hasParam = url.indexOf('SmfStartSec=') >= 0;
      let resumeAt = 0;
      if (m) {
        s.offsetSec = parseFloat(m[1]);
        log('play', 'resume: trimmed playlist (seq ' + (seq ? seq[1] : '?') + ') starts at ' + s.offsetSec + ' s, asked ' + asked + ' s -> Play');
        P.posSec = s.offsetSec;
      } else {
        // NOT trimmed (old plugin / param lost): fall back to native ResumePlay on the full playlist
        s.offsetSec = 0;
        resumeAt = asked;
        log('play', 'WARN resume: playlist NOT trimmed (HTTP ' + r.status + ', SmfStartSec in url: ' + hasParam + ', seq ' + (seq ? seq[1] : '?') + ') -> ResumePlay ' + asked);
        reportError('resume', new Error('playlist not trimmed'));
      }
      P.expectSec = asked;
      // trimmed: its first segment is the one Play() waits for; untrimmed: ResumePlay seeks anyway
      const ready: Promise<void> = m ? warmup(gen, url, r.text || '') : Promise.resolve();
      return ready.then(() => {
        if (gen !== P.gen) return;
        playNow(P.url, resumeAt, s.container);
        done();
      });
    },
    (e: unknown) => {
      if (gen !== P.gen) return;
      s.offsetSec = 0;
      log('play', 'WARN resume: playlist fetch failed (' + errText(e) + ') -> ResumePlay ' + asked);
      P.expectSec = asked;
      playNow(P.url, asked, s.container);
      done();
    },
  );
}

/** plugin HLS with SmfStartSec: a seek needs no new PlaybackInfo / session */
function canReseek(s: StreamInfo): boolean {
  return s.hls && !s.segments && streamEnv.pluginStart && s.path.indexOf(streamEnv.pluginBase + '/Hls/') >= 0;
}

/**
 * seek inside the running session: the same transcode URL (same PlaySessionId, tracks, quality) with
 * a new SmfStartSec. Jellyfin restarts its ffmpeg at the requested segment by itself (a segment far
 * from the running transcode). Saves PlaybackInfo + the stopped / started reports (~2-3 s).
 */
function reseek(target: number): void {
  const s = P.stream!;
  const gen = ++P.gen;
  P.infoLogged = false;
  P.timeMode = '';
  P.error = '';
  setState('loading');
  showOsd();
  if (config.seekMode === 'resume') {
    // experiment: the full playlist, the TV seeks itself (ResumePlay)
    s.path = s.path.replace(/([?&])SmfStartSec=[^&]*&?/i, '$1').replace(/[?&]$/, '');
    s.offsetSec = 0;
    s.playerStartSec = target;
    s.startTag = false;
    P.posSec = target;
    P.expectSec = target;
    P.url = resolveStreamUrl(s);
    log('play', 're-seek in session ' + s.playSessionId + ' to ' + Math.round(target) + ': full playlist + ResumePlay (seekMode resume)');
    playNow(P.url, target, s.container);
    report('progress');
    updateOsd();
    return;
  }
  s.path = setParam(s.path, 'SmfStartSec', Math.floor(target));
  s.offsetSec = target;
  s.playerStartSec = 0;
  s.startTag = true;
  P.posSec = target;
  P.url = resolveStreamUrl(s);
  log('play', 're-seek in session ' + s.playSessionId + ' to ' + Math.round(target));
  playTrimmed(gen, s, target, false).then(undefined, (e: unknown) => {
    if (gen !== P.gen || errText(e) === 'cancelled') return;
    events.onError(errText(e));
  });
}

/** stop the native player + tell the server (position, stop transcode) */
function finish(): void {
  if (P.itemId) cachedApi.forget(itemKey(P.itemId)); // resume position changed
  markHomeStale();
  P.gen++;
  if (P.warmAbort) {
    log('play', 'warmup cancelled after ' + (new Date().getTime() - P.warmT0) + ' ms');
    P.warmAbort();
  }
  warmEnd();
  clearTimers();
  try {
    app.platform.player.stop();
  } catch (e) {
    reportError('player stop', e);
  }
  const s = P.stream;
  if (s) {
    report('stopped'); // also ends the transcode of this PlaySessionId on the server
  }
  P.stream = null;
  P.seg = null;
}

/** 'segments' mode: play the segment containing media time t, starting at the right offset */
function playAt(t: number): void {
  const L = P.seg;
  if (!L) return;
  const i = segmentAt(L, t);
  const off = Math.max(0, t - L.starts[i]);
  P.segIdx = i;
  P.segOff = off >= 1 ? Math.floor(off) : 0;
  P.posSec = L.starts[i] + off;
  setState('buffering');
  log('segment', i + '/' + L.urls.length + (off >= 1 ? ' @' + Math.floor(off) + 's' : ''));
  const gen = P.gen;
  warmup(gen, '', undefined, L.urls[i]).then(
    () => {
      if (gen !== P.gen || P.seg !== L) return;
      playNow(L.urls[i], off >= 1 ? Math.floor(off) : 0, 'ts');
    },
    (e: unknown) => {
      if (gen !== P.gen || errText(e) === 'cancelled') return;
      events.onError(errText(e));
    },
  );
}

function nextSegment(): void {
  const L = P.seg;
  if (!L || P.state === 'idle') return;
  app.platform.player.stop();
  P.segIdx++;
  P.segOff = 0;
  P.posSec = L.starts[P.segIdx];
  setState('buffering');
  log('segment', P.segIdx + '/' + L.urls.length);
  P.awaitPlay = false;
  app.platform.player.play(L.urls[P.segIdx], 0, { container: 'ts', aspect: videoAspect() });
}

function togglePause(): void {
  const pl = app.platform.player;
  if (P.state === 'paused') {
    pl.resume();
    setState('playing');
    showOsd();
  } else if (P.state === 'playing' || P.state === 'buffering') {
    pl.pause();
    setState('paused');
    report('progress');
  }
}

// ---------- playback info panel ----------

function qp(url: string, key: string): string {
  const m = new RegExp('[?&]' + key + '=([^&|]*)', 'i').exec(url);
  return m ? decodeURIComponent(m[1]) : '';
}

function kbps(b: number | undefined): string {
  return b ? Math.round(b / 1000) + ' kb/s' : '?';
}

function infoRows(): [string, string][] {
  const s = P.stream;
  const ms = P.ms;
  const rows: [string, string][] = [];
  const url = P.url || '';
  rows.push(['Method', s ? s.method + (s.method === 'DirectPlay' ? '' : s.videoTranscode ? ' (video encoded)' : ' (video copied)') : P.rawUrl ? 'URL' : '-']);
  rows.push(['Stream mode', modeLabel() + (s ? (s.segments ? ' (segments)' : s.hls ? ' (native HLS)' : ' (progressive)') : '')]);
  if (s && s.method !== 'DirectPlay') {
    rows.push(['Video', (s.videoTranscode ? 'video encoded (' + (videoEncodeReasons(s) || 'no video copy') + ')' : 'video copied') +
      (s.forcedEncode ? ' (fallback after copy failed' + (P.encodeWhy === 'remembered' ? ', remembered' : '') + ')' : '')]);
  }
  const tr = qp(url, 'TranscodeReasons');
  rows.push(['Transcode reasons', tr || '-']);
  const streams = (ms && ms.MediaStreams) || [];
  let v = null as null | (typeof streams)[0];
  for (let i = 0; i < streams.length; i++) if (streams[i].Type === 'Video') {
    v = streams[i];
    break;
  }
  rows.push(['Source', (ms ? (ms.Container || '?') + ', ' + kbps(ms.Bitrate) : '-')]);
  if (v) {
    rows.push(['Source video', (v.Codec || '?') + ' ' + (v.Profile || '') + (v.Level ? ' L' + v.Level : '') + ', ' + (v.Width || '?') + 'x' + (v.Height || '?') +
      ', ' + (v.RealFrameRate || v.AverageFrameRate ? Math.round((v.RealFrameRate || v.AverageFrameRate || 0) * 100) / 100 + ' fps' : '? fps') +
      ', ' + kbps(v.BitRate) + (v.BitDepth ? ', ' + v.BitDepth + ' bit' : '') + (v.VideoRangeType || v.VideoRange ? ', ' + (v.VideoRangeType || v.VideoRange) : '')]);
  }
  const a = ms && P.sel ? find(ms, P.sel.audio) : null;
  rows.push(['Audio', a ? (a.Codec || '?') + ', ' + (a.ChannelLayout || (a.Channels ? a.Channels + ' ch' : '?')) + ', ' + (a.Language || '?') + ', ' + kbps(a.BitRate) : '-']);
  const sub = ms && P.sel ? find(ms, P.sel.sub) : null;
  rows.push(['Subtitles', sub ? (sub.DisplayTitle || sub.Language || '#' + sub.Index) + (isTextSub(sub) ? ' (text, drawn by the app)' : ' (burned in by the server)') + ', mode ' + subMethod() : 'off (mode ' + subMethod() + ')']);
  if (s && s.method !== 'DirectPlay') {
    const vc = qp(url, 'VideoCodec');
    rows.push(['Server sends', (s.videoTranscode ? 'video ' + (vc || 'h264') + ' encoded' : 'video copied') + ', audio ' + (qp(url, 'AudioCodec') || '?') +
      (qp(url, 'TranscodingMaxAudioChannels') ? ' max ' + qp(url, 'TranscodingMaxAudioChannels') + ' ch' : '') +
      (qp(url, 'MaxStreamingBitrate') ? ', limit ' + Math.round(Number(qp(url, 'MaxStreamingBitrate')) / 1000000) + ' Mb/s' : '') +
      (qp(url, 'SegmentLength') ? ', segments ' + qp(url, 'SegmentLength') + ' s' : '')]);
  }
  rows.push(['Stream start', s ? (s.startTag ? 'trimmed playlist from ' + s.offsetSec + ' s' : 'offset ' + s.offsetSec + ' s') : '-']);
  rows.push(['Position', fmtTime(P.posSec) + ' / ' + fmtTime(P.durSec) + ' (time: ' + (P.timeMode || '?') + ')' + (P.seg ? ', segment ' + (P.segIdx + 1) + '/' + P.seg.urls.length : '')]);
  rows.push(['Buffering', P.bufCount + 'x' + (P.bufLastMs ? ', last ' + (P.bufLastMs / 1000).toFixed(1) + ' s' : '') + (P.bufStart ? ' (now)' : '')]);
  rows.push(['Native jump', P.jumpBroken ? 'broken (restart)' : 'ok (forward only)']);
  rows.push(['TV memory', playerHooks.mem() || '?']);
  rows.push(['Server session', P.sess || '...']);
  return rows;
}

const infoProvider = {
  rows: infoRows,
  slowTick: function (): void {
    api.sessions(settings.deviceId).then(
      (list) => {
        let t = null as null | NonNullable<SessionInfo['TranscodingInfo']>;
        for (let i = 0; i < (list || []).length; i++) if (list[i].TranscodingInfo) t = list[i].TranscodingInfo || null;
        if (!t) {
          P.sess = 'no transcoding';
          return;
        }
        P.sess = (t.IsVideoDirect ? 'video direct' : 'video ' + (t.VideoCodec || '?')) + ', ' + (t.IsAudioDirect ? 'audio direct' : 'audio ' + (t.AudioCodec || '?')) +
          (t.Framerate ? ', ' + t.Framerate + ' fps' : '') + (t.CompletionPercentage ? ', ' + Math.round(t.CompletionPercentage) + '%' : '') +
          ', ' + (t.HardwareAccelerationType || 'CPU') + (t.Bitrate ? ', ' + kbps(t.Bitrate) : '');
      },
      () => {
        P.sess = 'request failed';
      },
    );
  },
};

// ---------- media segments: intro / recap / commercial / preview / outro ----------
// Per type (settings): None, AskToSkip ("Skip <type>" prompt, OK skips, RETURN dismisses) or Skip
// (jumps over it by itself). Each segment is handled once; a seek re-arms the ones it leaves.

function loadItemSegments(): void {
  P.msegs = [];
  P.msegDone = [];
  hideSkipPrompt();
  if (!P.itemId || P.rawUrl) return;
  const id = P.itemId;
  loadMediaSegments(id).then((list) => {
    if (P.itemId !== id || !P.active) return;
    P.msegs = list;
    P.msegDone = [];
    for (let i = 0; i < list.length; i++) P.msegDone.push(false);
  });
}

/** time update: act when the position enters a segment with an action */
/** no skip prompt / auto skip with less than this left of the segment */
const SKIP_MIN_LEFT = 8;

function checkMediaSegments(): void {
  if (!P.msegs.length) return;
  const i = mediaSegmentAt(P.msegs, P.posSec);
  if (i !== P.msegAsk && P.msegAsk >= 0) hideSkipPrompt();
  if (i < 0 || P.msegDone[i] || P.state !== 'playing' || P.seekPending || P.seekTarget >= 0) return;
  P.msegDone[i] = true;
  const sg = P.msegs[i];
  if (sg.end - P.posSec < SKIP_MIN_LEFT) {
    // e.g. a seek to the end of the intro landed at the start of its playlist segment, 2-3 s before
    // the end (TV 2026-12-03: the prompt came, OK restarted the stream at the same place)
    log('segments', sg.type + ' ends in ' + Math.round(sg.end - P.posSec) + ' s: no skip');
    return;
  }
  if (segmentAction(sg.type) === 'Skip') {
    log('segments', 'auto skip ' + sg.type + ' ' + Math.round(sg.start) + '-' + Math.round(sg.end) + ' s');
    // we are inside the player's time callback: Stop()/Play() must run outside it (see onEnded)
    const gen = P.gen;
    setTimeout(function () {
      if (gen === P.gen && P.active && P.state === 'playing') skipSegment(i);
    }, config.segmentGapMs);
    return;
  }
  P.msegAsk = i;
  const el = byId('p-skip');
  setText(el, t('segSkip', segmentTypeName(sg.type)));
  vis(el, true);
  clearTimeout(P.msegTimer);
  P.msegTimer = setTimeout(hideSkipPrompt, Math.min(SKIP_PROMPT_MS, Math.max(2000, (sg.end - P.posSec) * 1000)));
}

function hideSkipPrompt(): void {
  clearTimeout(P.msegTimer);
  P.msegAsk = -1;
  vis(byId('p-skip'), false);
}

/** jump to the end of segment i (an outro running to the end finishes the video) */
function skipSegment(i: number): void {
  const sg = P.msegs[i];
  hideSkipPrompt();
  if (!sg) return;
  if (P.durSec && sg.end >= P.durSec - 10) {
    log('segments', 'skip ' + sg.type + ' to the end: finished');
    endWatched(true);
    return;
  }
  P.seekTarget = clamp(sg.end, 0, Math.max(0, P.durSec ? P.durSec - 5 : sg.end));
  commitSeek();
}

/** a user seek: segments it lands in count as handled (they want to watch it), the others re-arm */
function rearmSegments(target: number): void {
  for (let i = 0; i < P.msegs.length; i++) P.msegDone[i] = target >= P.msegs[i].start && target < P.msegs[i].end;
  hideSkipPrompt();
}

// ---------- seek preview ----------
// LEFT/RIGHT/FF/RW only move a target marker (video keeps playing); OK commits ONE seek, RETURN
// cancels, 5 s without keys cancels. Quick repeats in one direction accelerate the step.
const PREVIEW_IDLE_MS = 5000;
const REPEAT_GAP_MS = 1500;

function seekStep(dir: number, big: boolean): number {
  const now = new Date().getTime();
  if (dir === P.seekDir && now - P.seekLastKey < REPEAT_GAP_MS) P.seekRepeat++;
  else P.seekRepeat = 0;
  P.seekDir = dir;
  P.seekLastKey = now;
  P.seekBig = big;
  return stepFor(P.seekRepeat, big);
}

function stepFor(n: number, big: boolean): number {
  if (big) return n < 2 ? 60 : n < 5 ? 120 : 300;
  return n < 3 ? 10 : n < 6 ? 30 : 60;
}

function seekBy(delta: number): void {
  if (P.state === 'loading' || (!P.stream && !P.rawUrl)) return;
  const base = P.seekTarget >= 0 ? P.seekTarget : P.posSec;
  seekTo(base + delta, delta);
}

/**
 * move the preview target (no seek yet). Coalesced: the marker / bubble render runs once in the
 * next tick however many key repeats arrived; the thumbnail swaps in a tick of its own (never in
 * the same paint as the marker: one dirty box each).
 */
function seekTo(target: number, delta?: number): void {
  const max = P.durSec ? P.durSec - 5 : target;
  const first = P.seekTarget < 0;
  P.seekTarget = clamp(target, 0, Math.max(0, max));
  P.seekDelta = delta || 0;
  clearTimeout(P.seekTimer);
  P.seekTimer = setTimeout(cancelSeek, PREVIEW_IDLE_MS);
  if (first) {
    P.seekKeyT0 = new Date().getTime();
    showOsd();
    renderStatic();
    thOpen();
    thWant();
    xfWant();
    return;
  }
  if (!P.renderPending) {
    P.renderPending = true;
    P.seekKeyT0 = new Date().getTime();
    setTimeout(renderPreview, 0);
  }
}

function renderPreview(): void {
  P.renderPending = false;
  if (P.seekTarget < 0) return;
  const t0 = new Date().getTime();
  renderTime();
  clearTimeout(P.osdTimer); // the preview keeps the OSD up (seekTimer cancels)
  const js = new Date().getTime() - t0;
  const k0 = P.seekKeyT0;
  setTimeout(function () {
    log('perf', 'seek preview marker: js ' + js + ' ms, settled ' + (new Date().getTime() - k0) + ' ms after key');
  }, 0);
  thWant();
  xfWant();
}

/** keepThumb: a seek starts (its transition updates the OSD in a task of its own, xfShow) */
function endPreview(keepThumb?: boolean): void {
  P.seekTarget = -1;
  P.seekRepeat = 0;
  P.seekDir = 0;
  P.renderPending = false;
  clearTimeout(P.seekTimer);
  clearTimeout(XF.rest);
  if (keepThumb) return;
  thHide();
  renderStatic();
}

/** RETURN / idle: drop the preview, nothing seeks */
function cancelSeek(): void {
  if (P.seekTarget < 0) return;
  log('seek', 'preview cancelled');
  endPreview();
  showOsd();
}

// ---------- trickplay thumbnails (single cropped JPEGs from the plugin, never the 3200x1460 sheets) ----------
// A pool of TH_N <img> in ONE fixed box (centred above the bar): every slot keeps its decoded
// thumbnail; showing one = visibility swap of two images in that box (one small repaint, no node
// churn). Cached targets show at once; uncached load after a 150 ms rest, at most 2 in flight
// (stale ones cancelled), plus prefetch of the next targets in the current direction.
const TH_N = 12;
const TH_REST_MS = 150;
const TH_MAX_LOADING = 2;

interface ThSlot {
  el: HTMLImageElement | null;
  idx: number;
  ready: boolean;
  t0: number;
  used: number;
}

const TH = {
  made: false,
  slots: [] as ThSlot[],
  shown: -1,
  wanted: -1,
  rest: 0 as unknown as ReturnType<typeof setTimeout>,
  poll: 0 as unknown as ReturnType<typeof setTimeout>,
  boxSet: false,
};

function trickInfo(it: Item | null): void {
  P.trick = null;
  if (!it || !it.Trickplay || !streamEnv.pluginTrickplay) return;
  for (const ms in it.Trickplay) {
    const widths = it.Trickplay[ms];
    let best = 0;
    for (const w in widths) if (!best || Number(w) < best) best = Number(w);
    if (best) {
      P.trick = { msId: ms, width: best, info: widths[String(best)] };
      xfPrepare();
      return;
    }
  }
}

/** item from Home rows has no Trickplay / Chapters fields: fetch the full item once */
function ensureTrick(): void {
  if (!P.itemId || P.rawUrl) return;
  if (P.item && P.item.Chapters && (P.item.Trickplay || !streamEnv.pluginTrickplay)) {
    trickInfo(P.item);
    return;
  }
  const id = P.itemId;
  cachedApi.item(id).then(
    (it) => {
      if (P.itemId !== id) return;
      if (P.item && !P.item.Chapters && it.Chapters) P.item.Chapters = it.Chapters;
      trickInfo(it);
    },
    () => {},
  );
}

/** scenes (chapters) list: OK jumps there */
function openChapters(): void {
  const ch = (P.item && P.item.Chapters) || [];
  if (ch.length < 2 || !P.stream) {
    toast(t('nothingHere'), 'info');
    return;
  }
  const items: PickItem[] = [];
  let cur = 0;
  for (let i = 0; i < ch.length; i++) {
    const sec = ticksToSec(ch[i].StartPositionTicks);
    if (sec <= P.posSec) cur = i;
    items.push({
      label: ch[i].Name || t('scenes') + ' ' + (i + 1),
      caption: fmtTime(sec),
      value: String(sec),
      // the chapter's picture at the row's size (the server crops it)
      thumb: ch[i].ImageTag ? imageUrl(P.itemId, 'Chapter', 112, 63, ch[i].ImageTag, i) : undefined,
    });
  }
  items[cur].accent = true;
  hideOsd(true);
  openPicker(t('scenes'), items, items[cur].value, function (v: string) {
    const target = Number(v);
    log('seek', 'chapter -> ' + target);
    P.seekTarget = clamp(target, 0, Math.max(0, P.durSec ? P.durSec - 5 : target));
    rearmSegments(P.seekTarget);
    commitSeek();
  }, undefined, undefined, { over: titles()[0] });
}

function trickUrl(idx: number): string {
  const t = P.trick as { msId: string; width: number; info: TrickplayInfo };
  const i = t.info;
  return settings.server + streamEnv.pluginBase + '/Trickplay/' + P.itemId + '/' + t.width + '/' + idx + '.jpg?MediaSourceId=' + encodeURIComponent(t.msId) +
    '&w=' + i.Width + '&h=' + i.Height + '&tx=' + (i.TileWidth || 10) + '&ty=' + (i.TileHeight || 10) + '&ApiKey=' + settings.token;
}

function thIdx(sec: number): number {
  const t = P.trick;
  if (!t) return -1;
  return Math.max(0, Math.min(t.info.ThumbnailCount - 1, Math.floor((Math.max(0, sec) * 1000) / (t.info.Interval || 10000))));
}

/** the pool + the fixed box (once per item) */
function thOpen(): void {
  const t = P.trick;
  if (!t) return;
  if (!TH.made) {
    TH.made = true;
    let h = '';
    // fixed width/height: a src change of a hidden <img> without them repaints from (0,0) to the box
    const tw = t.info.Width || t.width;
    const thh = t.info.Height || Math.round((t.width * 9) / 16);
    for (let i = 0; i < TH_N; i++) h += '<img id="p-th' + i + '" width="' + tw + '" height="' + thh + '" style="left:0px;top:0px;visibility:hidden">';
    setHtml(byId('p-thumb'), h);
    for (let j = 0; j < TH_N; j++) TH.slots.push({ el: byId('p-th' + j) as HTMLImageElement | null, idx: -1, ready: false, t0: 0, used: 0 });
  }
  if (!TH.boxSet) {
    TH.boxSet = true;
    const w = t.info.Width || t.width;
    const h2 = t.info.Height || Math.round((t.width * 9) / 16);
    // above the OSD (never overlapping it: a repaint spanning both redrew the whole OSD)
    move(byId('p-thumb'), Math.round((960 - w) / 2), OY - 4 - h2, w, h2);
  }
  // around the start position: current place + one step either way
  thRequest(thIdx(P.posSec), false);
  thRequest(thIdx(P.posSec + 10), false);
  thRequest(thIdx(P.posSec - 10), false);
}

function thFind(idx: number): number {
  for (let i = 0; i < TH.slots.length; i++) if (TH.slots[i].idx === idx) return i;
  return -1;
}

function thLoadingCount(): number {
  let n = 0;
  for (let i = 0; i < TH.slots.length; i++) if (TH.slots[i].idx >= 0 && !TH.slots[i].ready) n++;
  return n;
}

function thFree(sl: ThSlot): void {
  sl.idx = -1;
  sl.ready = false;
  setImg(sl.el, '');
}

/** start loading idx into a slot (urgent: may cancel a stale load) */
function thRequest(idx: number, urgent: boolean): void {
  if (idx < 0 || !P.trick || !TH.made || thFind(idx) >= 0) return;
  if (thLoadingCount() >= TH_MAX_LOADING) {
    if (!urgent) return;
    for (let i = 0; i < TH.slots.length; i++) {
      const sl = TH.slots[i];
      if (sl.idx >= 0 && !sl.ready && sl.idx !== TH.wanted) {
        thFree(sl);
        break;
      }
    }
    if (thLoadingCount() >= TH_MAX_LOADING) return;
  }
  // victim: an empty slot, else the least recently used ready one that is not on screen
  let v = -1;
  for (let i = 0; i < TH.slots.length; i++) {
    const sl = TH.slots[i];
    if (i === TH.shown || (sl.idx >= 0 && !sl.ready)) continue;
    if (sl.idx < 0) {
      v = i;
      break;
    }
    if (v < 0 || sl.used < TH.slots[v].used) v = i;
  }
  if (v < 0) return;
  const s2 = TH.slots[v];
  if (!s2.el) return;
  s2.idx = idx;
  s2.ready = false;
  s2.t0 = new Date().getTime();
  setImg(s2.el, trickUrl(idx));
  thArmPoll();
}

function thArmPoll(): void {
  clearTimeout(TH.poll);
  TH.poll = setTimeout(thPoll, 60);
}

function thPoll(): void {
  const now = new Date().getTime();
  let loading = false;
  for (let i = 0; i < TH.slots.length; i++) {
    const sl = TH.slots[i];
    if (sl.idx < 0 || sl.ready || !sl.el) continue;
    if (sl.el.complete) {
      sl.ready = true;
      log('perf', 'thumb ' + sl.idx + ' loaded in ' + (now - sl.t0) + ' ms');
      if (sl.idx === TH.wanted) thShow(i);
    } else if (now - sl.t0 > 4000) thFree(sl);
    else loading = true;
  }
  if (P.seekTarget >= 0) thPrefetch();
  if (loading || thLoadingCount()) thArmPoll();
}

/** the next 2 targets in the current direction, with the acceleration's next step sizes */
function thPrefetch(): void {
  if (P.seekTarget < 0 || !P.seekDelta) return;
  const dir = P.seekDelta > 0 ? 1 : -1;
  const s1 = stepFor(P.seekRepeat + 1, P.seekBig);
  const s2 = stepFor(P.seekRepeat + 2, P.seekBig);
  thRequest(thIdx(P.seekTarget + dir * s1), false);
  thRequest(thIdx(P.seekTarget + dir * (s1 + s2)), false);
}

/** show slot i in a tick of its own (separate paint from the marker) */
function thShow(i: number): void {
  setTimeout(function () {
    if (P.seekTarget < 0) return; // (a committed seek shows its own picture, above the OSD)
    const sl = TH.slots[i];
    if (!sl || !sl.ready || sl.idx !== TH.wanted || TH.shown === i) return;
    const t0 = new Date().getTime();
    if (TH.shown >= 0) vis(TH.slots[TH.shown].el, false);
    vis(sl.el, true);
    TH.shown = i;
    sl.used = t0;
    vis(byId('p-thumb'), true);
    const js = new Date().getTime() - t0;
    setTimeout(function () {
      log('perf', 'thumb ' + sl.idx + ' shown: js ' + js + ' ms, settled ' + (new Date().getTime() - t0) + ' ms');
    }, 0);
  }, 0);
}

/** the target changed: cached -> show now; else load after a short rest (stale wishes replaced) */
function thWant(): void {
  if (!P.trick || !TH.made || P.seekTarget < 0) return;
  const idx = thIdx(P.seekTarget);
  TH.wanted = idx;
  clearTimeout(TH.rest);
  const i = thFind(idx);
  if (i >= 0 && TH.slots[i].ready) {
    thShow(i);
    thPrefetch();
    return;
  }
  TH.rest = setTimeout(function () {
    if (P.seekTarget < 0 || TH.wanted !== idx) return;
    thRequest(idx, true);
    thPrefetch();
  }, TH_REST_MS);
}

function thHide(): void {
  clearTimeout(TH.rest);
  TH.wanted = -1;
  vis(byId('p-thumb'), false);
  if (TH.shown >= 0) vis(TH.slots[TH.shown].el, false);
  TH.shown = -1;
}

/** leaving the player / new item: free every decoded thumbnail */
function thRelease(): void {
  thHide();
  clearTimeout(TH.poll);
  for (let i = 0; i < TH.slots.length; i++) thFree(TH.slots[i]);
  TH.boxSet = false;
}

// ---------- commit ----------

// ---------- seek transition ----------
// OK (a scene, Skip Intro, a track change) shows AT ONCE a spinner + the target time pill and, per
// Settings -> "Picture while seeking", a picture of the target; the first time update at the target
// hides it in ONE step. Measured in the firmware's own Maple (tvemu/research-paint.mjs):
// - Maple paints only when the JS task ends; a setTimeout(0) in between is enough: the native calls
//   (Stop / Play / Jump) therefore run in a task AFTER the picture went up (deferNative);
// - nothing animates while the JS thread is blocked: during a blocking native call the screen is a
//   still picture on purpose (not a half-updated OSD).
// The TV repaints ~0.7 Mpx/s ON the JS thread (docs/PERFORMANCE.md), so the picture is never scaled,
// never faded (each opacity step = one more repaint of its box) and has no full-screen fill.
// Maple paints one bounding box per task and redraws everything a repainted box overlaps: a picture
// under a visible OSD made the OSD visibly clear and redraw (TV, 0.5.32/33). So:
//   BIG pictures (frame, backdrop) are full screen and the OSD is HIDDEN while they are up: the OSD
//   off + picture (+ spinner, pill) in ONE task, all off again in one task on arrival (2 full-screen
//   paints per seek); the OSD comes back with the next key, not by itself
//   SMALL ones (trickplay, none) stay in the free area ABOVE the visible OSD (y 6..286), the OSD's
//   own changes in tasks of their own (no paint box spans both)
//   frame     the real video frame (plugin 'frame-jpg') letterboxed to the full screen at its exact
//             size (2.35:1 -> 960x408); prefetched while the preview rests on a target; fallback:
//             trickplay, then nothing
//   trickplay the trickplay thumbnail at its native size, above the OSD
//   backdrop  the item's (series') backdrop at 960x540, else its poster at 360x540
//   none      spinner + pill only, over whatever the video plane shows
const XF_SPIN_MS = 90;
const XF_MAX_MS = 90000;
/** the preview rests this long on a target before its video frame is requested (not while a key is held) */
const XF_REST_MS = 400;
const XF_POLL_MS = 100;
/** a picture not loaded by then: the frame falls back to trickplay, anything else to nothing */
const XF_WAIT_MS = 3000;
/** where the seek picture, the spinner and the pill live: the free area above the OSD (OY = 290) */
const XF_AREA = { y: 6, h: 280 };
/** the wait pill: at the bottom of that area (on the picture), clear of the OSD */
const BUSY_Y = XF_AREA.y + XF_AREA.h - 52 - 6;
/** boxes before the item's sizes are known: a 16:9 full-screen picture, a 320x136 thumbnail */
const XF_DEF = { x: 0, y: 0, w: 960, h: 540 };
const XT_DEF = { x: 320, y: XF_AREA.y + 72, w: 320, h: 136 };

interface XfPic {
  kind: 'frame' | 'trickplay' | 'backdrop';
  url: string;
  /** p-xf (big) or p-xt (trickplay) */
  big: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
}

const XF = {
  on: false,
  /** arrived: spinner / picture / pill go in the next task (xfEnd) */
  closing: false,
  osd: [] as ReturnType<typeof setTimeout>[],
  /** the old cue was on screen and is hidden for the transition */
  subHid: false,
  /** this transition has a big (full-screen) picture: the OSD is hidden, not re-shown on arrival */
  big: false,
  /** the OSD was hidden by the transition and no key has brought it back (showOsd refuses others) */
  osdOff: false,
  end: 0 as unknown as ReturnType<typeof setTimeout>,
  frame: 0,
  spin: 0 as unknown as ReturnType<typeof setInterval>,
  guard: 0 as unknown as ReturnType<typeof setTimeout>,
  poll: 0 as unknown as ReturnType<typeof setTimeout>,
  rest: 0 as unknown as ReturnType<typeof setTimeout>,
  shownAt: 0,
  /** the picture wanted for this transition (null: none) and when its loading started */
  want: null as XfPic | null,
  polls: 0,
  /** the <img> on screen and its url */
  shownEl: null as HTMLElement | null,
  shownUrl: '',
  putAt: 0,
  /** box geometry last set per container id ("x,y,w,h") */
  boxes: {} as { [id: string]: string },
  /** video frames that did not load in time (this item): from 2 on, straight to trickplay */
  frameFails: 0,
  /** frame / trickplay picture loader (prefetch while the preview rests) and the item's backdrop */
  pre: preloader(),
  bpre: preloader(),
};

function xfSpinTick(): void {
  XF.frame = (XF.frame + 1) % 12;
  const sp = byId('p-spin');
  if (sp) sp.style.backgroundPosition = -XF.frame * 48 + 'px 0px';
}

/** even, never above v (the picture never bigger than the video's area) */
const even = (v: number) => 2 * Math.floor(v / 2);

/** media source of the running stream */
function msId(): string {
  return P.ms ? P.ms.Id : P.stream ? P.stream.mediaSourceId : '';
}

function xfFrameOk(): boolean {
  return streamEnv.pluginFrame && !!P.itemId && !P.rawUrl && !!msId() && XF.frameFails < 2;
}

/** the frame's size = the video letterboxed to the full screen (16:9 -> 960x540, 2.35:1 ->
 *  960x408, 4:3 -> 720x540); the server renders it at exactly that size, the TV draws it 1:1 */
function frameBox(): { x: number; y: number; w: number; h: number } {
  const tr = P.trick ? P.trick.info : null;
  const a = videoAspect() || (tr && tr.Width && tr.Height ? tr.Width / tr.Height : 16 / 9);
  const wide = a >= 16 / 9;
  const w = wide ? 960 : Math.min(960, even(540 * a));
  const h = wide ? Math.min(540, even(960 / a)) : 540;
  return { x: Math.round((960 - w) / 2), y: Math.round((540 - h) / 2), w: w, h: h };
}

function frameUrl(t: number, w: number, h: number): string {
  return settings.server + streamEnv.pluginBase + '/Frame/' + P.itemId + '.jpg?t=' + Math.floor(Math.max(0, t)) + '&w=' + w + '&h=' + h +
    '&MediaSourceId=' + encodeURIComponent(msId()) + '&ApiKey=' + settings.token;
}

/** the picture for media time t in a mode (the setting by default), with its fallbacks */
function xfPic(t: number, mode?: string): XfPic | null {
  const m = mode || settings.seekPicture;
  if (m === 'frame') {
    if (!xfFrameOk()) return xfPic(t, 'trickplay');
    const b = frameBox();
    return { kind: 'frame', url: frameUrl(t, b.w, b.h), big: true, x: b.x, y: b.y, w: b.w, h: b.h };
  }
  if (m === 'trickplay') {
    const tr = P.trick;
    if (!tr) return null;
    const w = tr.info.Width || tr.width;
    const h = tr.info.Height || Math.round((w * 9) / 16);
    if (w > 960 || h > XF_AREA.h) return null; // never scaled, never over the OSD
    return { kind: 'trickplay', url: trickUrl(thIdx(t)), big: false, x: Math.round((960 - w) / 2), y: XF_AREA.y + Math.round((XF_AREA.h - h) / 2), w: w, h: h };
  }
  if (m === 'backdrop' && P.item) {
    // requested at exactly the box size (fillWidth / fillHeight): the backdrop, else the 2:3 poster
    const bd = backdropUrl(P.item, 960, 540);
    if (bd) return { kind: 'backdrop', url: bd, big: true, x: 0, y: 0, w: 960, h: 540 };
    const po = posterUrl(P.item, 360, 540);
    if (po) return { kind: 'backdrop', url: po, big: true, x: 300, y: 0, w: 360, h: 540 };
  }
  return null;
}

/** the picture's container at its box, the <img> at its size (attributes before any src) */
function xfBox(pic: XfPic): HTMLElement | null {
  const id = pic.big ? 'p-xf' : 'p-xt';
  const im = byId(id + 'i');
  const g = pic.x + ',' + pic.y + ',' + pic.w + ',' + pic.h;
  if (im && XF.boxes[id] !== g) {
    // (moving a box repaints from its parent's origin: done while it shows nothing, normally at the
    // stream start, once per item)
    XF.boxes[id] = g;
    im.setAttribute('width', String(pic.w));
    im.setAttribute('height', String(pic.h));
    move(im, 0, 0, pic.w, pic.h);
    move(byId(id), pic.x, pic.y, pic.w, pic.h);
  }
  return im;
}

function xfReady(pic: XfPic): boolean {
  if (pic.kind === 'backdrop') return XF.bpre.ready(pic.url);
  if (pic.kind === 'trickplay') {
    // a thumbnail the preview pool already has (Maple's cache)
    for (let i = 0; i < TH.slots.length; i++) {
      const sl = TH.slots[i];
      if (sl.ready && sl.el && sl.el.getAttribute('src') === pic.url) return true;
    }
  }
  return XF.pre.ready(pic.url);
}

function xfLoad(pic: XfPic): void {
  if (pic.kind === 'backdrop') XF.bpre.set(pic.url);
  else XF.pre.set(pic.url);
}

/** boxes + the backdrop for the current mode, while nothing is shown (stream start, trickplay info) */
function xfPrepare(): void {
  if (XF.on || !P.active) return;
  const pic = xfPic(P.posSec);
  if (pic) xfBox(pic);
  if (pic && pic.kind === 'backdrop') XF.bpre.set(pic.url);
  if (pic && pic.kind === 'frame') {
    const tp = xfPic(P.posSec, 'trickplay'); // the fallback's box too
    if (tp) xfBox(tp);
  }
}

/** seek preview moved: request the target's video frame once the preview rests (never per held key) */
function xfWant(): void {
  clearTimeout(XF.rest);
  if (P.seekTarget >= 0 && settings.seekPicture === 'backdrop') {
    // one picture per item (loaded at the stream start; the setting may have changed since)
    const bp = xfPic(P.seekTarget);
    if (bp && bp.kind === 'backdrop') XF.bpre.set(bp.url);
    return;
  }
  if (P.seekTarget < 0 || settings.seekPicture !== 'frame' || !xfFrameOk()) return;
  XF.rest = setTimeout(function () {
    if (P.seekTarget < 0) return;
    const pic = xfPic(P.seekTarget);
    if (pic && pic.kind === 'frame') XF.pre.set(pic.url);
  }, XF_REST_MS);
}

/** the wanted picture up: its src and visibility in the same task (one repaint of its box) */
function xfPut(pic: XfPic): void {
  const im = xfBox(pic);
  if (!im) return;
  if (XF.shownEl && XF.shownEl !== im) vis(XF.shownEl, false);
  setImg(im, pic.url);
  vis(im, true);
  XF.shownEl = im;
  XF.shownUrl = pic.url;
  XF.putAt = new Date().getTime();
}

function xfArmPoll(): void {
  clearTimeout(XF.poll);
  XF.poll = setTimeout(xfPoll, XF_POLL_MS);
}

/** the wanted picture is loading: up once complete (unless the video got there first) */
function xfPoll(): void {
  const pic = XF.want;
  if (!XF.on || !pic) return;
  if (xfReady(pic)) {
    xfPut(pic);
    return;
  }
  // bounded by polls, not the clock (each poll >= XF_POLL_MS; deterministic in the smoke)
  if (++XF.polls < XF_WAIT_MS / XF_POLL_MS) {
    xfArmPoll();
    return;
  }
  // too slow / failed: the frame falls back to the trickplay thumbnail, anything else to nothing
  log('perf', 'seek picture (' + pic.kind + ') not loaded in ' + XF_WAIT_MS + ' ms');
  XF.want = null;
  if (pic.kind !== 'frame') return;
  XF.frameFails++;
  const tp = xfPic(P.seekPending ? P.seekPendingTarget : P.posSec, 'trickplay');
  if (tp) xfWantPic(tp);
}

function xfWantPic(pic: XfPic): void {
  XF.want = pic;
  XF.polls = 0;
  if (xfReady(pic)) {
    xfPut(pic);
    return;
  }
  xfLoad(pic);
  xfArmPoll();
}

/** the picture of media time `target` (as soon as it is loaded), spinner, subtitles off */
function xfShow(target: number): void {
  clearTimeout(XF.guard);
  clearTimeout(XF.poll);
  clearTimeout(XF.rest);
  const pic = xfPic(target);
  if (XF.shownEl && (!pic || pic.url !== XF.shownUrl)) {
    vis(XF.shownEl, false);
    XF.shownEl = null;
  }
  XF.want = null;
  clearTimeout(XF.end);
  XF.closing = false;
  xfOsdClear();
  XF.big = !!pic && pic.big;
  if (XF.big) {
    // full screen: the OSD, the preview thumbnail and the old cue off, the pill on, in THIS task with
    // the picture (when it is loaded; else it follows): one full-screen paint, no OSD redrawn under it
    xfOsdOff();
    if (P.seekPending) renderBusy();
  } else {
    // above the visible OSD: everything inside the OSD box in a task (= a paint) of its own (Maple
    // repaints ONE bounding box per paint: the picture + an OSD change in one task made one box over
    // both and the TV redrew the whole OSD), each part in its own task (small boxes)
    XF.osd = [setTimeout(xfPill, 0), setTimeout(xfOsdThumb, 0), setTimeout(xfOsdSub, 0), setTimeout(xfOsd, 0)];
  }
  if (pic && !XF.shownEl) xfWantPic(pic);
  if (!XF.on) {
    XF.on = true;
    XF.shownAt = new Date().getTime();
    vis(byId('p-spin'), true);
    clearInterval(XF.spin);
    XF.spin = setInterval(xfSpinTick, XF_SPIN_MS);
  }
  XF.guard = setTimeout(xfStuck, XF_MAX_MS); // never stuck over the video
}

function xfStuck(): void {
  log('seek', 'WARN seek transition still up after ' + XF_MAX_MS / 1000 + ' s (state ' + P.state + ', pos ' + Math.round(P.posSec) + ', target ' +
    (P.seekPending ? Math.round(P.seekPendingTarget) : '-') + ', time mode ' + P.timeMode + ', ' + P.timesSincePlay + ' time updates since Play) -> hidden');
  // the video runs (time updates since its Play()): the seek is over wherever it landed; else (still
  // starting) the pill stays until it arrives
  if (P.state === 'playing' && P.timesSincePlay >= 2) P.seekPending = false;
  xfHide();
  renderBusy();
}

/** a big picture: OSD (hideOsd refuses while a seek is pending), preview thumbnail and cue off */
function xfOsdOff(): void {
  XF.osdOff = true;
  clearTimeout(P.osdTimer);
  if (P.osdVisible) {
    P.osdVisible = false;
    osdFocusBar();
    vis(byId('p-osd'), false);
  }
  thHide();
  if (P.cueIdx >= 0) {
    XF.subHid = true;
    vis(byId('p-sub'), false);
  }
}

function xfOsdClear(): void {
  for (let i = 0; i < XF.osd.length; i++) clearTimeout(XF.osd[i]);
  XF.osd = [];
}

/** the target time pill (below a trickplay picture: its own paint, not one box with the picture) */
function xfPill(): void {
  if (P.active && XF.on) renderBusy();
}

/** the OSD part of a transition start, in three tasks: the preview thumbnail off ... */
function xfOsdThumb(): void {
  if (P.active && XF.on) thHide();
}

/** ... the old position's cue off (the target's comes with the first time update) ... */
function xfOsdSub(): void {
  if (!P.active || !XF.on || P.cueIdx < 0) return;
  XF.subHid = true;
  vis(byId('p-sub'), false);
}

/** ... the OSD's state / time / marker at the target */
function xfOsd(): void {
  if (!P.active || !XF.on || !P.seekPending) return;
  showOsd();
  renderStatic();
}

/** the cue box back (if the transition hid it) */
function xfSubBack(): void {
  if (!XF.subHid) return;
  XF.subHid = false;
  vis(byId('p-sub'), true);
}

/** the video is at the target (called in the time update, which updates the OSD): spinner, picture
 *  and pill off in ONE step, in the next task (small picture: a paint above the OSD only, then the
 *  pill, then the cue box; big: all in that one task, the OSD stays hidden until a key) */
function xfEnd(): void {
  if (!XF.on) return;
  const now = new Date().getTime();
  const pic = XF.want;
  log('perf', 'seek frame up ' + (now - XF.shownAt) + ' ms (' + settings.seekPicture + ': ' +
    (XF.shownEl && pic ? pic.kind + ' shown after ' + (XF.putAt - XF.shownAt) + ' ms' : pic ? pic.kind + ' not loaded yet' : 'no picture') + ')');
  XF.on = false;
  XF.want = null;
  XF.closing = true;
  clearInterval(XF.spin);
  clearTimeout(XF.guard);
  clearTimeout(XF.poll);
  xfOsdClear();
  clearTimeout(XF.end);
  if (XF.big) {
    XF.end = setTimeout(function () {
      xfHide(); // (+ the cue box)
      renderBusy();
    }, 0);
    return;
  }
  // picture + spinner, then the pill, then the cue box (inside the OSD): a task (= a paint) each
  XF.end = setTimeout(function () {
    xfHide(true);
    XF.closing = true;
    XF.end = setTimeout(function () {
      XF.closing = false;
      renderBusy();
      XF.end = setTimeout(xfSubBack, 0);
    }, 0);
  }, 0);
}

/** at once (leaving, error, a new item; keepSub: arrival, whose cue box comes back a task later);
 *  the decoded picture stays for the next seek */
function xfHide(keepSub?: boolean): void {
  XF.on = false;
  XF.closing = false;
  XF.osdOff = false;
  XF.want = null;
  xfOsdClear();
  clearTimeout(XF.end);
  clearInterval(XF.spin);
  clearTimeout(XF.guard);
  clearTimeout(XF.poll);
  vis(byId('p-spin'), false);
  if (XF.shownEl) vis(XF.shownEl, false);
  XF.shownEl = null;
  if (!keepSub) xfSubBack();
}

/** leaving the player / a new item: free the pictures */
function xfRelease(): void {
  xfHide();
  clearTimeout(XF.rest);
  setImg(byId('p-xfi'), '');
  setImg(byId('p-xti'), '');
  XF.pre.clear();
  XF.bpre.clear();
  XF.frameFails = 0;
}

/** Stop() before a new stream: until its Play() every time update is a stray one of the old stream */
function stopForNew(): void {
  P.awaitPlay = true;
  P.strayTimes = 0;
  P.stopRawT = P.lastRawT;
  app.platform.player.stop();
}

/** run a native player call in a task of its own, after Maple painted what was set up before */
function deferNative(fn: () => void): void {
  const gen = P.gen;
  clearTimeout(P.restartTimer);
  P.restartTimer = setTimeout(function () {
    if (gen === P.gen && P.active) fn();
  }, 0);
}

/** seek in progress (OK pressed): status text, frozen thumb, time-to-first-frame log */
function seekStarted(target: number, how: string): void {
  P.seekPending = true;
  P.seekPendingTarget = target;
  P.seekOkT0 = new Date().getTime();
  P.seekHow = how;
  subsFocus(target); // that part of the subtitles is parsed next
  if (how.indexOf('native') < 0) P.posSec = target; // native: the time updates tell when it moved
  xfShow(target); // (+ the pill and the OSD at the target, in the next tasks)
}

/** called from the time updates: first frame at (near) the new position */
function seekArrived(): void {
  // a restart without a seek (track change): the first time update after the new Play()
  if (!P.seekPending && XF.on && P.playCallAt > XF.shownAt) xfEnd();
  if (!P.seekPending) return;
  const off = P.posSec - P.seekPendingTarget;
  if (Math.abs(off) > 20) {
    // a NEW stream (restart / re-seek: its Play() came after OK) plays where the server started it:
    // its second time update is the arrival, wherever it is (TV 2026-12-02: the transition stayed up
    // over a playing video while the position never came within 20 s of the target)
    if (!(P.playCallAt > P.seekOkT0 && P.timesSincePlay >= 2)) return;
    log('seek', 'WARN arrived ' + Math.round(off) + ' s off the target ' + Math.round(P.seekPendingTarget) + ' (pos ' + Math.round(P.posSec) +
      ', time mode ' + P.timeMode + ', offset ' + (P.stream ? P.stream.offsetSec : 0) + ', ' + P.seekHow + ')');
  }
  P.seekPending = false;
  log('perf', 'seek: OK -> first frame at the new position ' + (new Date().getTime() - P.seekOkT0) + ' ms (' + P.seekHow + ', pos ' + Math.round(P.posSec) +
    ', target ' + Math.round(P.seekPendingTarget) + ')');
  thHide();
  const big = XF.big && !P.osdVisible; // the OSD stays hidden (it comes back with the next key)
  xfEnd();
  renderStatic();
  renderBusy();
  if (!big) showOsd();
}

/** OK: ONE seek to the preview target */
function commitSeek(): void {
  const target = P.seekTarget;
  const s = P.stream;
  if (target >= 0 && !s && P.rawUrl) {
    // raw URL (remote 'play' command): native relative jump
    endPreview();
    app.platform.player.jump(Math.round(target - P.posSec));
    showOsd();
    return;
  }
  if (target < 0 || !s) {
    endPreview();
    return;
  }
  const delta = Math.round(target - P.posSec);
  endPreview(true); // the target thumbnail stays (frozen) until the new picture arrives
  if (s.segments && P.seg) {
    log('seek', 'to ' + Math.round(target) + ': segment switch');
    clearTimeout(P.segTimer);
    seekStarted(target, 'segment');
    deferNative(function () {
      stopForNew();
      playAt(target);
    });
    return;
  }
  // native jump only FORWARD (backward native HLS jumps are ineffective on the TV) and while it works
  const settled = P.state === 'playing' && (P.timesSincePlay >= 3 || config.jumpSafeMs === 0) && new Date().getTime() - P.playCallAt > config.jumpSafeMs;
  // plugin HLS: always the re-seek in the session (TV log 2026-12-01: a native forward jump there did not
  // arrive within 3 s and was restarted anyway); the native jump stays for direct play
  // experiment (seekMode jump): native JumpForward / JumpBackward on plugin HLS as well, both directions
  // only the plugin's HLS was measured (2026-12-03); Jellyfin's own HLS ignored backward jumps (0.5.9)
  const jumpMode = config.seekMode === 'jump' && canReseek(s);
  // a trimmed playlist starts at offsetSec: nothing before it can be reached by a jump (TV 2026-12-03:
  // JumpBackward -3410 s from a playlist trimmed at 120 s stayed at 134 s)
  const nativeOk = s.canJump && (jumpMode ? delta !== 0 && target >= s.offsetSec + 1 : delta > 0 && !(s.hls && P.jumpBroken) && !canReseek(s));
  if (nativeOk && !settled) {
    log('seek', 'native jump unsafe (state ' + P.state + ', ' + P.timesSincePlay + ' time updates, ' + (new Date().getTime() - P.playCallAt) + ' ms since Play) -> restart');
  }
  if (nativeOk && settled) {
    const how = delta > 0 ? 'native forward' : 'native backward';
    log('seek', how + ' ' + (delta > 0 ? '+' : '') + delta + ' s to ' + Math.round(target) + (jumpMode ? ' (seekMode jump)' : ''));
    seekStarted(target, how);
    deferNative(function () {
      app.platform.player.jump(delta);
      if (s.hls) {
        P.jumpTarget = target;
        clearTimeout(P.jumpCheckTimer);
        P.jumpCheckTimer = setTimeout(checkJump, jumpMode ? JUMP_CHECK_EXPERIMENT_MS : 3000);
      }
    });
    return;
  }
  if (s.canJump && delta === 0) {
    thHide();
    return;
  }
  restartAtTarget(target, delta < 0 ? 'restart (backward)' : P.jumpBroken ? 'restart (jump broken)' : 'restart');
}

/** stop first (no old picture continuing), then a new stream at the target (trimmed playlist) */
function restartAtTarget(target: number, why: string): void {
  // never Stop() a player that was told to Play() < 3 s ago (native calls on an initialising player
  // are what resets the TV): show the target now, do the restart when it is safe
  const wait = config.restartSafeMs - (new Date().getTime() - P.playCallAt);
  if (wait > 0) {
    log('seek', why + ' to ' + Math.round(target) + ': player still starting, restart in ' + wait + ' ms');
    seekStarted(target, why);
    clearTimeout(P.restartTimer);
    const gen = P.gen;
    P.restartTimer = setTimeout(() => {
      if (gen === P.gen) restartAtTarget(target, why);
    }, wait);
    return;
  }
  const s = P.stream;
  const same = !!s && canReseek(s);
  log('seek', why + ' to ' + Math.round(target) + (same ? ' (same session)' : ''));
  seekStarted(target, why);
  deferNative(function () {
    stopForNew();
    if (same) {
      reseek(target);
      return;
    }
    stopOldStream();
    start(target);
  });
}

/** seekMode jump: how long a native jump may take before it counts as failed */
const JUMP_CHECK_EXPERIMENT_MS = 15000;

function checkJump(): void {
  const s = P.stream;
  if (!s || P.jumpTarget < 0 || P.state === 'idle') return;
  const off = Math.abs(P.posSec - P.jumpTarget);
  const target = P.jumpTarget;
  P.jumpTarget = -1;
  if (off > 20 && config.seekMode === 'jump') {
    log('seek', 'WARN native jump did not arrive within ' + JUMP_CHECK_EXPERIMENT_MS / 1000 + ' s (pos ' + Math.round(P.posSec) + ', target ' + Math.round(target) + ', time mode ' +
      P.timeMode + ') -> restart');
    restartAtTarget(target, 'restart (jump did not arrive)');
    return;
  }
  if (off > 20) {
    P.jumpBroken = true;
    log('seek', 'native forward jump ineffective after 3 s (pos ' + Math.round(P.posSec) + ', target ' + Math.round(target) + ') -> restart, no native jumps any more');
    restartAtTarget(target, 'restart (jump ineffective)');
  }
}

function stopAndBack(): void {
  if (watchedEnough()) {
    endWatched(false);
    return;
  }
  finish();
  P.state = 'idle';
  back();
}

// ---------- watched + next episode ----------

/** previous / next episode ids, fetched in the background when an episode starts; their OSD
 *  buttons show when they are known */
function loadNext(it: Item): void {
  if (P.nextFor === it.Id) {
    showEpisodeButtons(true);
    return;
  }
  P.nextFor = it.Id;
  P.prevId = '';
  P.nextId = '';
  P.prevEp = null;
  P.nextEp = null;
  showEpisodeButtons(false);
  if (it.Type !== 'Episode' || !it.SeriesId) return;
  const id = it.Id;
  api.adjacentEpisodes(it.SeriesId, id).then(
    (r) => {
      if (P.nextFor !== id) return;
      const n = r.next;
      let p = r.prev;
      // specials (season 0) are listed first: S1E1 has no "previous" in them
      if (p && p.ParentIndexNumber === 0 && it.ParentIndexNumber !== 0) p = null;
      P.prevEp = p;
      P.nextEp = n;
      P.prevId = p ? p.Id : '';
      P.nextId = n ? n.Id : '';
      log('play', 'previous episode: ' + (p ? episodeCode(p) + p.Name : 'none') + ', next: ' + (n ? episodeCode(n) + n.Name : 'none'));
      if (P.active && P.itemId === id) showEpisodeButtons(true);
    },
    () => {},
  );
}

function showEpisodeButtons(on: boolean): void {
  obShow('prev', on && !!P.prevId);
  obShow('next', on && !!P.nextId);
  renderCard(OB.active ? obCurrent() : '');
}

/** OSD previous / next episode: this one stops (counted as watched when far enough, like RETURN),
 *  the other starts in its place (from its resume position); RETURN from it goes where this one's
 *  would have (this episode's details become the new one's) */
function playEpisode(ep: Item | null, which: string): void {
  if (!ep) return;
  const it = P.item;
  log('play', which + ' episode: ' + episodeCode(ep) + ep.Name + ' (left at ' + Math.round(P.posSec) + '/' + Math.round(P.durSec) + ' s)');
  if (watchedEnough()) P.posSec = P.durSec;
  if (it && it.SeriesId) cachedApi.forget(itemKey(it.SeriesId));
  retarget('details', P.itemId, ep.Id);
  // the light list item has no media sources: the player fetches the full one
  replace('player', { id: ep.Id, start: ticksToSec(ep.UserData && ep.UserData.PlaybackPositionTicks) });
}

/** stopped in the end credits (outro segment) or past WATCHED_PCT: counts as watched */
function watchedEnough(): boolean {
  if (!P.stream || !P.durSec || P.posSec <= 0) return false;
  for (let i = 0; i < P.msegs.length; i++) {
    const sg = P.msegs[i];
    if (sg.type === 'Outro' && sg.end >= P.durSec - 30 && P.posSec >= sg.start - 2) return true;
  }
  return P.posSec >= P.durSec * WATCHED_PCT;
}

/**
 * the video was watched (ended, outro skipped / reached, stopped in the credits): report the full
 * duration (the server marks it played, whatever its MaxResumePct) and, for an episode, show the
 * next one's details (Play focused) instead of going back
 */
/** played: true when the video ran to its end (or its end credits were skipped): with Settings ->
 *  "Play next episode automatically" the next episode then starts after a countdown */
function endWatched(played: boolean): void {
  log('play', 'watched (at ' + Math.round(P.posSec) + '/' + Math.round(P.durSec) + ' s)' + (P.nextId ? ' -> next episode' : ''));
  P.state = 'ended';
  if (P.durSec) P.posSec = P.durSec;
  const next = P.item && P.item.Type === 'Episode' ? P.nextId : '';
  if (P.item && P.item.SeriesId) cachedApi.forget(itemKey(P.item.SeriesId));
  finish();
  if (next) replace('details', { id: next, autoplay: played && settings.autoNext });
  else back();
}

/** the player screen's keys (inside P.inKey) */
function playerKey(k: Key): boolean {
  if (P.osdFocus === 'btns' && P.osdVisible && P.seekTarget < 0 && osdButtonsKey(k)) return true;
  if (P.msegAsk >= 0 && P.seekTarget < 0 && (k === 'enter' || k === 'back')) {
    // "Skip ..." prompt: OK skips, RETURN only dismisses it
    const i = P.msegAsk;
    if (k === 'enter') {
      log('segments', 'skip ' + P.msegs[i].type + ' (OK)');
      skipSegment(i);
    } else hideSkipPrompt();
    return true;
  }
  switch (k) {
    case 'enter':
      if (P.seekTarget >= 0) {
        rearmSegments(P.seekTarget);
        commitSeek();
        return true;
      }
      togglePause();
      if (P.state !== 'paused') showOsd();
      return true;
    case 'pause':
      togglePause();
      if (P.state !== 'paused') showOsd();
      return true;
    case 'play':
      if (P.state === 'paused') togglePause();
      else showOsd();
      return true;
    case 'back':
      if (P.seekTarget >= 0) cancelSeek();
      else stopAndBack();
      return true;
    case 'stop':
      stopAndBack();
      return true;
    case 'left':
      seekBy(-seekStep(-1, false));
      return true;
    case 'right':
      seekBy(seekStep(1, false));
      return true;
    case 'rw':
      seekBy(-seekStep(-2, true));
      return true;
    case 'ff':
      seekBy(seekStep(2, true));
      return true;
    case 'green':
    case 'tools':
      openTrackMenu();
      return true;
    case 'up':
    case 'down':
      // OSD up: UP/DOWN moves focus to the OSD buttons (the bar keeps LEFT/RIGHT = seek)
      if (P.osdVisible && P.seekTarget < 0) {
        P.osdFocus = 'btns';
        obActive(true);
      }
      showOsd();
      return true;
    case 'info':
      showOsd();
      return true;
    default:
      if (k.length === 1 && k >= '0' && k <= '9' && P.durSec) {
        seekTo((P.durSec * Number(k)) / 10);
        return true;
      }
      return false;
  }
}

export const playerScreen: Screen & { command?: (c: { cmd: string; url?: string; sec?: number; start?: number; text?: string }) => string } = {
  name: 'player',
  header: false,
  enter(p: ScreenParams, restore: boolean) {
    P.active = true;
    ensureRoot();
    // video mode: transparent page, the OSD over the video plane
    setVideoMode(true);
    if (restore) return;
    P.itemId = (p.id as string) || '';
    P.item = (p.item as Item) || null;
    P.rawUrl = (p.url as string) || '';
    P.rawTitle = (p.title as string) || '';
    P.sel = (p.sel as TrackSel) || null;
    P.ms = null;
    P.encodeWhy = '';
    P.encodeFor = '';
    P.copyOk = false;
    P.subKey = '';
    P.posSec = (p.start as number) || 0;
    P.durSec = P.item ? ticksToSec(P.item.RunTimeTicks) : 0;
    P.cueIdx = -1;
    P.osdSec = -1;
    P.state = 'idle';
    P.seekTarget = -1;
    P.seekPending = false;
    obFocus('pp'); // a new video starts with play / pause focused
    if (P.nextFor !== P.itemId) showEpisodeButtons(false);
    applySubMethod(); // the subtitle setting applies from this start on
    thRelease();
    xfRelease();
    P.trick = null;
    P.bufCount = 0;
    P.bufLastMs = 0;
    P.bufStart = 0;
    P.sess = '';
    setHtml(byId('p-subt'), '');
    clearInterval(P.progressTimer);
    P.progressTimer = setInterval(onProgressTick, config.progressIntervalMs);
    start((p.start as number) || 0);
    ensureTrick();
    loadItemSegments();
  },
  leave() {
    P.active = false;
    if (P.stream || P.state === 'playing' || P.state === 'buffering' || P.state === 'paused' || P.state === 'loading') finish();
    P.state = 'idle';
    clearTimers();
    clearSubs();
    closeTracks();
    closePlayInfo();
    closePicker();
    P.osdVisible = false;
    P.cueIdx = -1;
    endPreview();
    P.seekPending = false;
    osdFocusBar();
    thRelease();
    xfRelease();
    hideSkipPrompt();
    P.msegs = [];
    vis(byId('p-osd'), false);
    vis(byId('p-busy'), false);
    setHtml(byId('p-subt'), '');
    setVideoMode(false);
  },
  key(k: Key) {
    P.inKey = true;
    try {
      return playerKey(k);
    } finally {
      P.inKey = false;
    }
  },
  describe() {
    return P.state + ' ' + Math.round(P.posSec) + '/' + Math.round(P.durSec) + (P.stream ? ' ' + P.stream.method : '') + (P.seg ? ' seg ' + P.segIdx : '');
  },
  // remote debug commands of the debug bridge API (jc.py play/pause/...)
  command(c) {
    switch (c.cmd) {
      case 'play':
        if (!c.url) return 'no url';
        go('player', { url: c.url, start: c.start || 0, title: c.text || '' });
        return 'ok';
      case 'pause':
      case 'resume':
      case 'toggle':
        if ((c.cmd === 'pause' && P.state === 'paused') || (c.cmd === 'resume' && P.state !== 'paused')) return P.state;
        togglePause();
        return P.state;
      case 'stop':
        if (P.state !== 'idle') stopAndBack();
        return 'ok';
      case 'jump':
        seekBy(c.sec || 0);
        commitSeek();
        return 'ok';
      case 'seek':
        // absolute target in s (remote): like OK on a preview target
        if (P.state === 'idle' || (!P.stream && !P.rawUrl)) return 'not playing';
        P.seekTarget = clamp(Number(c.sec !== undefined ? c.sec : c.text) || 0, 0, Math.max(0, P.durSec ? P.durSec - 5 : 1e9));
        commitSeek();
        return 'seek to ' + Math.round(P.seekTarget < 0 ? P.posSec : P.seekTarget) + ' (seekMode ' + config.seekMode + ')';
      default:
        return 'unknown ' + c.cmd;
    }
  },
};

// the platform player is wired once at boot
export function wirePlayer(): void {
  OB.onFocus = renderCard;
  app.platform.player.setEvents(events);
  setSubsListener(onSubsProgress);
  subsHooks.appearance = renderSub;
}
