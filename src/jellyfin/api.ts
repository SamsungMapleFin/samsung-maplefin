// Jellyfin REST client (server 10.11 / "13"). Async XHR only, JSON via json3 on the TV.
import { config } from '../config';
import { request } from '../net';
import { settings } from '../settings';
import { qs } from '../util';
import { log } from '../debug';
import { deviceProfile, setVideoBitrateCap, subtitleProfiles } from './profile';
import { subMethod } from './tracks';

export interface UserData {
  PlaybackPositionTicks?: number;
  PlayedPercentage?: number;
  Played?: boolean;
  UnplayedItemCount?: number;
  IsFavorite?: boolean;
}

export interface Person {
  Id: string;
  Name: string;
  Role?: string;
  Type?: string;
  PrimaryImageTag?: string;
}

export interface Chapter {
  StartPositionTicks: number;
  Name?: string;
  ImageTag?: string;
}

export interface Item {
  Id: string;
  Name: string;
  Type: string;
  CollectionType?: string;
  ProductionYear?: number;
  RunTimeTicks?: number;
  CommunityRating?: number;
  OfficialRating?: string;
  Overview?: string;
  Genres?: string[];
  ImageTags?: { [type: string]: string };
  BackdropImageTags?: string[];
  ParentBackdropItemId?: string;
  ParentBackdropImageTags?: string[];
  ParentThumbItemId?: string;
  ParentThumbImageTag?: string;
  SeriesId?: string;
  SeriesName?: string;
  SeriesPrimaryImageTag?: string;
  ParentLogoItemId?: string;
  ParentLogoImageTag?: string;
  SortName?: string;
  ChildCount?: number;
  SeasonId?: string;
  IndexNumber?: number;
  ParentIndexNumber?: number;
  UserData?: UserData;
  MediaType?: string;
  MediaSources?: MediaSource[];
  /** Fields=People / Chapters (details, player) */
  People?: Person[];
  Chapters?: Chapter[];
  LocalTrailerCount?: number;
  SpecialFeatureCount?: number;
  /** cast cards: the person's role; chapter cards: start (ticks) */
  Role?: string;
  StartPositionTicks?: number;
  /** Fields=Trickplay: { mediaSourceId: { width: info } } */
  Trickplay?: { [msId: string]: { [width: string]: TrickplayInfo } };
}

export interface TrickplayInfo {
  Width: number;
  Height: number;
  TileWidth?: number;
  TileHeight?: number;
  ThumbnailCount: number;
  /** ms between thumbnails */
  Interval: number;
}

export interface ItemsResult {
  Items: Item[];
  TotalRecordCount: number;
  StartIndex?: number;
}

export interface MediaStream {
  Index: number;
  /** 'Audio' | 'Video' | 'Subtitle' | ... */
  Type: string;
  Codec?: string;
  Language?: string;
  DisplayTitle?: string;
  Title?: string;
  IsDefault?: boolean;
  IsForced?: boolean;
  IsExternal?: boolean;
  IsTextSubtitleStream?: boolean;
  Channels?: number;
  ChannelLayout?: string;
  Profile?: string;
  Level?: number;
  Width?: number;
  Height?: number;
  /** display aspect, e.g. "16:9", "2.35:1" */
  AspectRatio?: string;
  AverageFrameRate?: number;
  RealFrameRate?: number;
  BitRate?: number;
  BitDepth?: number;
  VideoRange?: string;
  VideoRangeType?: string;
}

/** /Sessions entry (only what the playback info panel shows) */
export interface SessionInfo {
  DeviceId?: string;
  TranscodingInfo?: {
    VideoCodec?: string;
    AudioCodec?: string;
    Container?: string;
    IsVideoDirect?: boolean;
    IsAudioDirect?: boolean;
    Bitrate?: number;
    Framerate?: number;
    CompletionPercentage?: number;
    Width?: number;
    Height?: number;
    AudioChannels?: number;
    HardwareAccelerationType?: string;
    TranscodeReasons?: string[];
  };
}

export interface MediaSource {
  Id: string;
  MediaStreams?: MediaStream[];
  DefaultAudioStreamIndex?: number;
  DefaultSubtitleStreamIndex?: number;
  Container?: string;
  SupportsDirectPlay?: boolean;
  SupportsDirectStream?: boolean;
  SupportsTranscoding?: boolean;
  TranscodingUrl?: string;
  TranscodingSubProtocol?: string;
  RunTimeTicks?: number;
  Bitrate?: number;
}

export interface PlaybackInfo {
  MediaSources: MediaSource[];
  PlaySessionId: string;
  ErrorCode?: string;
}

export interface AuthResult {
  AccessToken: string;
  User: { Id: string; Name: string };
}

export interface QuickConnectState {
  Authenticated: boolean;
  Secret: string;
  Code: string;
}

export interface HttpError extends Error {
  status: number;
}

// no `class extends Error`: Babel's native-subclass helper needs Reflect/setPrototypeOf
function httpError(status: number, msg: string): HttpError {
  const e = new Error(msg) as HttpError;
  e.status = status;
  return e;
}

export function errStatus(e: unknown): number {
  return e && typeof (e as HttpError).status === 'number' ? (e as HttpError).status : 0;
}

function quote(s: string): string {
  return String(s).replace(/"/g, "'");
}

export function authHeader(): string {
  let h =
    'MediaBrowser Client="' + config.clientName + '", Device="' + quote(api.deviceName) +
    '", DeviceId="' + quote(settings.deviceId) + '", Version="' + config.version + '"';
  if (settings.token) h += ', Token="' + settings.token + '"';
  return h;
}

function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: { [k: string]: string } = { Authorization: authHeader() };
  let data: string | null = null;
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    data = JSON.stringify(body);
  }
  const t0 = new Date().getTime();
  return request(method, settings.server + path, headers, data).then((r) => {
    if (r.status < 200 || r.status >= 300) throw httpError(r.status, 'HTTP ' + r.status + ' ' + method + ' ' + path);
    if (!r.text) return null as unknown as T;
    const t1 = new Date().getTime();
    let out: T;
    try {
      out = JSON.parse(r.text) as T;
    } catch (e) {
      out = r.text as unknown as T;
    }
    const t2 = new Date().getTime();
    // where an API wait goes on the TV: the network or parsing the answer (json3 took ~35 ms per KB)
    if (t2 - t0 >= 300) log('api', method + ' ' + path.split('?')[0] + ' ' + Math.round(r.text.length / 1024) + ' KB: network ' + (t1 - t0) + ' ms, parse ' + (t2 - t1) + ' ms');
    return out;
  });
}

/**
 * Fire-and-forget for endpoints answering 204 No Content: Maple's XHR never reaches readyState 4
 * on an empty 204 (TV-verified: the server stored the position, the request "timed out").
 * Short timeout, never rejects; only real HTTP errors are logged.
 */
function fire(method: string, path: string, body?: unknown): Promise<void> {
  const headers: { [k: string]: string } = { Authorization: authHeader() };
  let data: string | null = null;
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    data = JSON.stringify(body);
  }
  return request(method, settings.server + path, headers, data, 4000).then(
    (r) => {
      if (r.status >= 400) log('http', r.status + ' ' + method + ' ' + path);
    },
    () => {
      /* timeout on 204 = success */
    },
  );
}

const ITEM_FIELDS = 'PrimaryImageAspectRatio,Overview,Genres,ProductionYear,ParentId';

export const api = {
  /** set by the app from Platform.deviceName() */
  deviceName: 'Samsung TV',

  /** SamsungMapleFin server plugin probe: resolves on 200, rejects otherwise */
  pluginInfo(base: string): Promise<unknown> {
    return call('GET', base + '/Info');
  },

  /** user's playback preferences (AudioLanguagePreference, SubtitleLanguagePreference, SubtitleMode) */
  userConfig(): Promise<{ Configuration?: { [k: string]: unknown } }> {
    return call('GET', '/Users/' + settings.userId);
  },

  publicInfo(): Promise<{ ServerName: string; Version: string }> {
    return call('GET', '/System/Info/Public');
  },

  // ---- Quick Connect ----
  qcEnabled(): Promise<boolean> {
    return call<boolean | string>('GET', '/QuickConnect/Enabled').then((v) => v === true || v === 'true');
  },
  qcInitiate(): Promise<QuickConnectState> {
    return call('POST', '/QuickConnect/Initiate');
  },
  qcState(secret: string): Promise<QuickConnectState> {
    return call('GET', '/QuickConnect/Connect' + qs({ Secret: secret }));
  },
  qcAuthenticate(secret: string): Promise<AuthResult> {
    return call('POST', '/Users/AuthenticateWithQuickConnect', { Secret: secret });
  },
  authenticateByName(user: string, pw: string): Promise<AuthResult> {
    return call('POST', '/Users/AuthenticateByName', { Username: user, Pw: pw });
  },
  logout(): Promise<unknown> {
    return fire('POST', '/Sessions/Logout');
  },

  // ---- browsing ----
  views(): Promise<ItemsResult> {
    return call('GET', '/UserViews' + qs({ userId: settings.userId }));
  },
  resume(limit: number): Promise<ItemsResult> {
    return call(
      'GET',
      '/UserItems/Resume' +
        qs({ userId: settings.userId, limit: limit, mediaTypes: 'Video', fields: ITEM_FIELDS, enableImageTypes: 'Primary,Backdrop,Thumb' }),
    );
  },
  latest(parentId: string, limit: number): Promise<Item[]> {
    return call('GET', '/Items/Latest' + qs({ userId: settings.userId, parentId: parentId, limit: limit, fields: ITEM_FIELDS }));
  },
  /** a library page; o: sort / filter / person (filmography) / name < letter (letter jump, limit 0) */
  items(parentId: string, types: string, startIndex: number, limit: number, o?: ItemsQuery): Promise<ItemsResult> {
    const q = o || {};
    return call(
      'GET',
      '/Items' +
        qs({
          userId: settings.userId,
          parentId: parentId,
          sortBy: q.sortBy === undefined ? 'SortName' : q.sortBy,
          sortOrder: q.sortBy === '' ? '' : q.sortOrder || 'Ascending',
          recursive: q.recursive === false ? false : true,
          includeItemTypes: types,
          filters: q.filters,
          personIds: q.personIds,
          nameLessThan: q.nameLessThan,
          startIndex: startIndex,
          limit: limit,
          fields: 'PrimaryImageAspectRatio,ProductionYear,SortName',
          enableTotalRecordCount: true,
        }),
    );
  },
  /** next unwatched episode of every series in progress */
  nextUp(limit: number): Promise<ItemsResult> {
    return call(
      'GET',
      '/Shows/NextUp' + qs({ userId: settings.userId, limit: limit, fields: ITEM_FIELDS, enableImageTypes: 'Primary,Backdrop,Thumb', disableFirstEpisode: true }),
    );
  },
  /** the episode to watch next in one series (in progress, else the first unwatched) */
  nextUpOf(seriesId: string): Promise<Item | null> {
    return call<ItemsResult>(
      'GET',
      '/Shows/NextUp' + qs({ userId: settings.userId, seriesId: seriesId, limit: 1, fields: 'Overview', enableImageTypes: 'Primary', disableFirstEpisode: false }),
    ).then((r) => (r && r.Items && r.Items[0]) || null);
  },
  favorites(limit: number): Promise<ItemsResult> {
    return call(
      'GET',
      '/Items' +
        qs({
          userId: settings.userId,
          filters: 'IsFavorite',
          recursive: true,
          includeItemTypes: 'Movie,Series,Episode,BoxSet',
          sortBy: 'SortName',
          limit: limit,
          fields: ITEM_FIELDS,
        }),
    );
  },
  // Maple 5.1's XMLHttpRequest never sends DELETE or PUT (it stays at readyState 1/2; found in the TV
  // render tests, tvemu/): undoing goes through POST /UserItems/{id}/UserData (Jellyfin 10.9+) instead
  // of DELETE /UserPlayedItems/{id} / DELETE /UserFavoriteItems/{id}
  setPlayed(id: string, played: boolean): Promise<UserData> {
    if (played) return call('POST', '/UserPlayedItems/' + id + qs({ userId: settings.userId }));
    return call('POST', '/UserItems/' + id + '/UserData' + qs({ userId: settings.userId }), { Played: false });
  },
  setFavorite(id: string, fav: boolean): Promise<UserData> {
    if (fav) return call('POST', '/UserFavoriteItems/' + id + qs({ userId: settings.userId }));
    return call('POST', '/UserItems/' + id + '/UserData' + qs({ userId: settings.userId }), { IsFavorite: false });
  },
  similar(id: string, limit: number): Promise<ItemsResult> {
    return call('GET', '/Items/' + id + '/Similar' + qs({ userId: settings.userId, limit: limit, fields: 'PrimaryImageAspectRatio,ProductionYear' }));
  },
  localTrailers(id: string): Promise<Item[]> {
    return call('GET', '/Items/' + id + '/LocalTrailers' + qs({ userId: settings.userId }));
  },
  specialFeatures(id: string): Promise<Item[]> {
    return call('GET', '/Items/' + id + '/SpecialFeatures' + qs({ userId: settings.userId }));
  },
  /** users shown on the login screen (not hidden by the admin) */
  publicUsers(): Promise<{ Id: string; Name: string; HasPassword?: boolean }[]> {
    return call('GET', '/Users/Public');
  },
  /** this device's server sessions (transcoding info) */
  sessions(deviceId: string): Promise<SessionInfo[]> {
    return call('GET', '/Sessions' + qs({ deviceId: deviceId }));
  },
  /** search movies, series and episodes by name */
  search(term: string, limit: number): Promise<ItemsResult> {
    return call(
      'GET',
      '/Items' +
        qs({
          userId: settings.userId,
          searchTerm: term,
          IncludeItemTypes: 'Movie,Series,Episode,BoxSet',
          Recursive: true,
          limit: limit,
          fields: 'PrimaryImageAspectRatio,ProductionYear',
          enableTotalRecordCount: true,
        }),
    );
  },
  /** people (cast and crew) by name: search results open their filmography */
  searchPeople(term: string, limit: number): Promise<ItemsResult> {
    return call('GET', '/Persons' + qs({ userId: settings.userId, searchTerm: term, limit: limit, enableImageTypes: 'Primary' }));
  },
  /** the episode after episodeId in the series (across seasons), null at the end */
  /** the episodes before / after one in the whole series (all seasons, the server's order), one
   *  light request (adjacentTo: previous, the episode, next) */
  adjacentEpisodes(seriesId: string, episodeId: string): Promise<{ prev: Item | null; next: Item | null }> {
    return call<ItemsResult>(
      'GET',
      '/Shows/' + seriesId + '/Episodes' + qs({ userId: settings.userId, adjacentTo: episodeId, imageTypeLimit: 1, enableImageTypes: 'Primary', fields: 'Overview' }),
    ).then((r) => {
      const items = (r && r.Items) || [];
      let at = -1;
      for (let i = 0; i < items.length; i++) if (items[i].Id === episodeId) at = i;
      return { prev: at > 0 ? items[at - 1] : null, next: at >= 0 && at + 1 < items.length ? items[at + 1] : null };
    });
  },
  item(id: string): Promise<Item> {
    return call('GET', '/Items/' + id + qs({ userId: settings.userId, fields: 'MediaSources,Overview,Genres,Trickplay,People,Chapters' }));
  },
  seasons(seriesId: string): Promise<ItemsResult> {
    return call('GET', '/Shows/' + seriesId + '/Seasons' + qs({ userId: settings.userId }));
  },
  episodes(seriesId: string, seasonId: string): Promise<ItemsResult> {
    return call(
      'GET',
      '/Shows/' + seriesId + '/Episodes' + qs({ userId: settings.userId, seasonId: seasonId, fields: 'Overview' }),
    );
  },

  // ---- playback ----
  /** opt.audio / opt.sub: stream indexes (sub -1 = none); opt.encode: the server must re-encode the
   *  picture (no video copy: the copy failed on the TV before). Direct play is never used (a static
   *  file URL gave Play -1 on the TV): always a server stream, the video copied when the profile fits. */
  playbackInfo(id: string, startTicks: number, opt?: { audio?: number; sub?: number; noDirect?: boolean; encode?: boolean }): Promise<PlaybackInfo> {
    const o = opt || {};
    const enc = !!o.encode;
    deviceProfile.SubtitleProfiles = subtitleProfiles(subMethod());
    setVideoBitrateCap(maxBitrate());
    return call('POST', '/Items/' + id + '/PlaybackInfo' + qs({ userId: settings.userId }), {
      DeviceProfile: deviceProfile,
      UserId: settings.userId,
      StartTimeTicks: startTicks,
      MaxStreamingBitrate: maxBitrate(),
      AutoOpenLiveStream: true,
      AudioStreamIndex: o.audio,
      SubtitleStreamIndex: o.sub,
      EnableDirectPlay: false,
      EnableDirectStream: !enc,
      EnableTranscoding: true,
      AllowVideoStreamCopy: !enc,
      AllowAudioStreamCopy: true,
    });
  },
  // 204 No Content endpoints: fire-and-forget (see fire())
  reportStart(r: PlayReport): Promise<void> {
    return fire('POST', '/Sessions/Playing', r);
  },
  reportProgress(r: PlayReport): Promise<void> {
    return fire('POST', '/Sessions/Playing/Progress', r);
  },
  reportStopped(r: PlayReport): Promise<void> {
    return fire('POST', '/Sessions/Playing/Stopped', r);
  },
  /** intro / outro / recap / preview / commercial ranges (server 10.10+; older servers: 404) */
  mediaSegments(itemId: string): Promise<{ Items?: MediaSegmentDto[] }> {
    return call('GET', '/MediaSegments/' + itemId);
  },

};

export interface ItemsQuery {
  /** '' = server order (playlists) */
  sortBy?: string;
  sortOrder?: string;
  filters?: string;
  personIds?: string;
  nameLessThan?: string;
  recursive?: boolean;
}

/** the user's quality limit (settings, Mb/s; 0 = the build default) */
export function maxBitrate(): number {
  return settings.maxBitrateMbps > 0 ? settings.maxBitrateMbps * 1000000 : config.maxStreamingBitrate;
}

export interface MediaSegmentDto {
  Id?: string;
  ItemId?: string;
  /** Unknown | Commercial | Preview | Recap | Outro | Intro */
  Type: string;
  StartTicks: number;
  EndTicks: number;
}

export interface PlayReport {
  ItemId: string;
  MediaSourceId: string;
  PlaySessionId: string;
  PositionTicks: number;
  IsPaused: boolean;
  CanSeek: boolean;
  PlayMethod: 'DirectPlay' | 'DirectStream' | 'Transcode';
  EventName?: string;
}

/**
 * /Items/{id}/Images/{type}: exact-size request (the TV draws images at their natural size; Maple scales
 * with visible jaggies and at a high paint cost, so never a bigger image scaled down). JPEG quality 90
 * for cards (q60/75 showed blocks; 6-13 KB per card), 85 for full-screen backdrops (~53 KB vs 26 KB at q60)
 */
export function imageUrl(id: string, type: string, w: number, h: number, tag?: string, index?: number): string {
  return (
    settings.server + '/Items/' + id + '/Images/' + type + (index !== undefined ? '/' + index : '') +
    qs({ fillWidth: w, fillHeight: h, quality: w >= 600 ? 85 : 90, format: 'Jpg', tag: tag })
  );
}

/** best portrait (2:3) image for a card */
export function posterUrl(it: Item, w: number, h: number): string {
  if (it.ImageTags && it.ImageTags.Primary && it.Type !== 'Episode') return imageUrl(it.Id, 'Primary', w, h, it.ImageTags.Primary);
  if (it.SeriesId && it.SeriesPrimaryImageTag) return imageUrl(it.SeriesId, 'Primary', w, h, it.SeriesPrimaryImageTag);
  if (it.ImageTags && it.ImageTags.Primary) return imageUrl(it.Id, 'Primary', w, h, it.ImageTags.Primary);
  return '';
}

/** best landscape (16:9) image for a card */
export function thumbUrl(it: Item, w: number, h: number): string {
  const t = it.ImageTags || {};
  // chapter cards: Id = the video, IndexNumber = the chapter, ImageTags.Chapter = its tag
  if (it.Type === 'Chapter') return t.Chapter ? imageUrl(it.Id, 'Chapter', w, h, t.Chapter, it.IndexNumber) : '';
  if (it.Type === 'Episode' && t.Primary) return imageUrl(it.Id, 'Primary', w, h, t.Primary);
  if (t.Thumb) return imageUrl(it.Id, 'Thumb', w, h, t.Thumb);
  if (it.BackdropImageTags && it.BackdropImageTags.length) return imageUrl(it.Id, 'Backdrop', w, h, it.BackdropImageTags[0], 0);
  if (it.ParentThumbItemId && it.ParentThumbImageTag) return imageUrl(it.ParentThumbItemId, 'Thumb', w, h, it.ParentThumbImageTag);
  if (it.ParentBackdropItemId && it.ParentBackdropImageTags && it.ParentBackdropImageTags.length) {
    return imageUrl(it.ParentBackdropItemId, 'Backdrop', w, h, it.ParentBackdropImageTags[0], 0);
  }
  if (t.Primary) return imageUrl(it.Id, 'Primary', w, h, t.Primary);
  return '';
}

/** transparent title logo, natural size within maxW x maxH (null if none) */
export function logoUrl(it: Item, maxW: number, maxH: number): string {
  let id = '';
  let tag = '';
  if (it.ImageTags && it.ImageTags.Logo) {
    id = it.Id;
    tag = it.ImageTags.Logo;
  } else if (it.ParentLogoItemId && it.ParentLogoImageTag) {
    id = it.ParentLogoItemId;
    tag = it.ParentLogoImageTag;
  }
  if (!id) return '';
  return settings.server + '/Items/' + id + '/Images/Logo' + qs({ maxWidth: maxW, maxHeight: maxH, quality: 90, format: 'Png', tag: tag });
}

export function backdropUrl(it: Item, w: number, h: number): string {
  if (it.BackdropImageTags && it.BackdropImageTags.length) return imageUrl(it.Id, 'Backdrop', w, h, it.BackdropImageTags[0], 0);
  if (it.ParentBackdropItemId && it.ParentBackdropImageTags && it.ParentBackdropImageTags.length) {
    return imageUrl(it.ParentBackdropItemId, 'Backdrop', w, h, it.ParentBackdropImageTags[0], 0);
  }
  if (it.Type === 'CollectionFolder' || it.Type === 'UserView') return thumbUrl(it, w, h);
  return '';
}
