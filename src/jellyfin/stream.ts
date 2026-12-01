// Stream selection + THE single place that turns a Jellyfin path into a player URL.
// The URL policy is still being investigated on the real TV (chunked-encoding problems of the
// native player), so every mode lives here and is switchable at runtime (settings.streamMode).
import { config, type StreamMode } from '../config';
import { settings } from '../settings';
import { qs, TICKS_PER_SEC } from '../util';
import { type MediaSource, type PlaybackInfo, api, maxBitrate } from './api';
import { log } from '../debug';

export interface StreamInfo {
  itemId: string;
  mediaSourceId: string;
  playSessionId: string;
  method: 'DirectPlay' | 'DirectStream' | 'Transcode';
  /** Jellyfin path + query (starts with '/'), without server */
  path: string;
  /** true when the stream is an HLS playlist */
  hls: boolean;
  /** container hint for players that cannot sniff (emulator) */
  container: string;
  /** player position 0 corresponds to this media time (progressive transcodes start at StartTimeTicks) */
  offsetSec: number;
  /** native relative seeking works (direct play / HLS VOD); otherwise seek = new transcode */
  canJump: boolean;
  /** pass startSec to the player (ResumePlay) instead of encoding it into the URL */
  playerStartSec: number;
  /** plugin trimmed the playlist: read #EXT-X-JELLYCAST-START for the exact offsetSec */
  startTag?: boolean;
  /** 'segments' mode: path is a main.m3u8 the app plays segment by segment */
  segments: boolean;
  /** the server re-encodes the video (not just remux): VAAPI output may hit TV error 2 */
  videoTranscode: boolean;
}

const VIDEO_REASONS = /Video(Codec|Profile|Level|BitDepth|Framerate|Resolution|Bitrate|Range)|Interlaced|Anamorphic|RefFrames|SubtitleCodec/i;

/** true when the server must re-encode the picture (video transcode reasons or burned-in subtitles) */
export function needsVideoEncode(transcodingUrl: string): boolean {
  if (settings.videoTranscode && transcodingUrl) return true;
  const m = /[?&]TranscodeReasons=([^&]*)/i.exec(transcodingUrl);
  const reasons = m ? decodeURIComponent(m[1]) : '';
  // SubtitleMethod=Encode alone (without a subtitle index) burns nothing in
  return VIDEO_REASONS.test(reasons) || (/[?&]SubtitleMethod=Encode/i.test(transcodingUrl) && Number(getParam(transcodingUrl, 'SubtitleStreamIndex') || -1) >= 0);
}

/** set (or replace) a query parameter in a path+query string */
export function setParam(url: string, key: string, value: string | number): string {
  const re = new RegExp('([?&])' + key + '=[^&]*', 'i');
  const kv = key + '=' + encodeURIComponent(String(value));
  if (re.test(url)) return url.replace(re, '$1' + kv);
  return url + (url.indexOf('?') >= 0 ? '&' : '?') + kv;
}

/** runtime facts the 'auto' preference depends on */
export const streamEnv = {
  /** null = not probed yet */
  plugin: null as boolean | null,
  /** plugin 0.1.1+: main.m3u8?JcStartSec=N trims the playlist (fast resume, no ResumePlay freeze) */
  pluginStart: false,
  /** route prefix of the server plugin that answered: '/SamsungMapleFin' (0.2+) or '/JellyCast' (older) */
  pluginBase: '/SamsungMapleFin',
  /** plugin feature 'trickplay-thumb': /JellyCast/Trickplay/{id}/{width}/{index}.jpg = one cropped thumbnail */
  pluginTrickplay: false,
  nativeHls: true,
};

/** the mode actually used for the next playback */
export function activeMode(): StreamMode {
  const p = settings.streamMode;
  if (p !== 'auto') return p;
  return streamEnv.plugin && streamEnv.nativeHls ? 'plugin' : 'segments';
}

/** GET /JellyCast/Info: 200 -> server plugin available ('auto' then uses 'plugin') */
export function detectPlugin(): Promise<boolean> {
  return api.pluginInfo('/SamsungMapleFin').then(
    (info: unknown) => {
      streamEnv.pluginBase = '/SamsungMapleFin';
      return info;
    },
    () =>
      api.pluginInfo('/JellyCast').then((info: unknown) => {
        streamEnv.pluginBase = '/JellyCast';
        return info;
      }),
  ).then(
    (info: unknown) => {
      streamEnv.plugin = true;
      const f: string[] | undefined = info ? (info as { Features?: string[] }).Features : undefined;
      streamEnv.pluginStart = !!f && f.join(',').indexOf('start-sec') >= 0;
      streamEnv.pluginTrickplay = !!f && f.join(',').indexOf('trickplay-thumb') >= 0;
      log('stream', 'server plugin (' + streamEnv.pluginBase + ') ' + (info ? (info as { Version?: string }).Version : '?') + ' found -> ' + activeMode() +
        ' | features ' + (f ? f.join(',') : 'none') + ' | trimmed resume ' + streamEnv.pluginStart + ' | trickplay ' + streamEnv.pluginTrickplay);
      return true;
    },
    (e: unknown) => {
      streamEnv.plugin = false;
      log('stream', 'no server plugin (' + ((e as Error).message || e) + ') -> ' + activeMode());
      return false;
    },
  );
}

/** read a query parameter from a path+query string */
function getParam(url: string, key: string): string {
  const m = new RegExp('[?&]' + key + '=([^&]*)', 'i').exec(url);
  return m ? decodeURIComponent(m[1]) : '';
}

function absolute(path: string): boolean {
  return /^https?:\/\//.test(path);
}

/** Jellyfin path -> URL the player opens, according to the stream mode. */
export function resolveStreamUrl(info: StreamInfo): string {
  const path = info.path;
  if (absolute(path)) return path;
  let url = settings.server + path;
  if (info.hls) url += '|COMPONENT=HLS';
  return url;
}


/**
 * Pick DirectPlay / Transcode from a PlaybackInfo answer and build the Jellyfin path.
 * startSec = requested media start time.
 */
export interface TrackParams {
  /** AudioStreamIndex for server streams (-1 = server default) */
  audio: number;
  /** image subtitle to burn in (-1 = none; text subtitles are rendered by the app) */
  burnSub: number;
}

/** put the chosen tracks into a server stream URL */
function applyTracks(p: string, tr: TrackParams | undefined): string {
  if (!tr) return p;
  if (tr.audio >= 0) p = setParam(p, 'AudioStreamIndex', tr.audio);
  if (tr.burnSub >= 0) {
    p = setParam(p, 'SubtitleStreamIndex', tr.burnSub);
    p = setParam(p, 'SubtitleMethod', 'Encode');
  } else if (getParam(p, 'SubtitleStreamIndex')) p = setParam(p, 'SubtitleStreamIndex', -1);
  return p;
}

export function buildStream(itemId: string, pi: PlaybackInfo, startSec: number, tr?: TrackParams): StreamInfo | null {
  const s = buildStreamRaw(itemId, pi, startSec);
  if (s && s.method !== 'DirectPlay' && tr) {
    s.path = applyTracks(s.path, tr);
    s.videoTranscode = needsVideoEncode(s.path);
    s.method = s.videoTranscode ? 'Transcode' : 'DirectStream';
  }
  return s;
}

function buildStreamRaw(itemId: string, pi: PlaybackInfo, startSec: number): StreamInfo | null {
  const ms: MediaSource | undefined = pi.MediaSources && pi.MediaSources[0];
  if (!ms) return null;
  const base: StreamInfo = {
    itemId: itemId,
    mediaSourceId: ms.Id,
    playSessionId: pi.PlaySessionId,
    method: 'Transcode',
    path: '',
    hls: false,
    container: 'ts',
    offsetSec: 0,
    canJump: false,
    playerStartSec: 0,
    segments: false,
    videoTranscode: needsVideoEncode(ms.TranscodingUrl || ''),
  };

  if (ms.SupportsDirectPlay) {
    base.method = 'DirectPlay';
    base.container = (ms.Container || '').split(',')[0];
    base.path =
      '/Videos/' + itemId + '/stream' +
      qs({ static: 'true', MediaSourceId: ms.Id, PlaySessionId: pi.PlaySessionId, DeviceId: settings.deviceId, ApiKey: settings.token });
    base.canJump = true;
    base.playerStartSec = startSec;
    return base;
  }

  if (activeMode() === 'plugin') {
    // JellyCast server plugin: same parameters as Jellyfin's /Videos/{id}/main.m3u8, served as a
    // native-HLS-compatible playlist. TV native HLS: AAC stereo only (for now), short segments.
    const tu = ms.TranscodingUrl || '';
    let p = tu
      ? tu.replace(/^.*\/stream(\.[a-z0-9]+)?\?/i, streamEnv.pluginBase + '/Hls/' + itemId + '/main.m3u8?')
      : streamEnv.pluginBase + '/Hls/' + itemId + '/main.m3u8' + qs({ MediaSourceId: ms.Id, PlaySessionId: pi.PlaySessionId, DeviceId: settings.deviceId, VideoCodec: 'h264' });
    if (!getParam(p, 'MediaSourceId')) p = setParam(p, 'MediaSourceId', ms.Id);
    if (!getParam(p, 'PlaySessionId')) p = setParam(p, 'PlaySessionId', pi.PlaySessionId);
    if (!getParam(p, 'DeviceId')) p = setParam(p, 'DeviceId', settings.deviceId);
    p = setParam(p, 'VideoCodec', 'h264');
    if (settings.audio51) {
      // Settings -> Audio channels 5.1: AC3 (copied when the source is AC3), the TV's Dolby decoder
      // downmixes (dialnorm / DRC) instead of the server's plain stereo downmix
      p = setParam(p, 'AudioCodec', 'ac3');
      p = setParam(p, 'TranscodingMaxAudioChannels', 6);
      if (getParam(p, 'aac-audiochannels')) p = p.replace(/([?&])aac-audiochannels=[^&]*&?/i, '$1').replace(/[?&]$/, '');
      if (getParam(p, 'AudioBitrate')) p = setParam(p, 'AudioBitrate', 448000);
    } else {
      p = setParam(p, 'AudioCodec', 'aac');
      p = setParam(p, 'TranscodingMaxAudioChannels', 2);
      if (getParam(p, 'aac-audiochannels')) p = setParam(p, 'aac-audiochannels', 2);
      if (getParam(p, 'AudioBitrate')) p = setParam(p, 'AudioBitrate', 192000);
    }
    p = setParam(p, 'SegmentContainer', 'ts');
    p = setParam(p, 'SegmentLength', config.pluginSegmentLength);
    p = setParam(p, 'MinSegments', 1);
    p = setParam(p, 'BreakOnNonKeyFrames', 'false');
    p = setParam(p, 'MaxStreamingBitrate', maxBitrate());
    // NO StartTimeTicks: Jellyfin answers 400 to hls1 segments carrying it, and the playlist always
    // covers the whole file anyway -> start position goes to the player (ResumePlay), time stays absolute
    p = p.replace(/([?&])StartTimeTicks=[^&]*&?/i, '$1').replace(/[?&]$/, '');
    if (!getParam(p, 'ApiKey')) p = setParam(p, 'ApiKey', settings.token);
    base.hls = true;
    base.container = 'm3u8';
    base.path = p;
    if (startSec > 0 && streamEnv.pluginStart) {
      // the plugin drops the segments before startSec; the exact start time comes back in the
      // playlist's #EXT-X-JELLYCAST-START tag (the player screen reads it before Play)
      p = setParam(p, 'JcStartSec', Math.floor(startSec));
      base.path = p;
      base.offsetSec = startSec;
      base.playerStartSec = 0;
      base.startTag = true;
    } else {
      // old plugin: native ResumePlay (on HLS it walks all earlier segments: UI frozen for a while)
      base.offsetSec = 0;
      base.playerStartSec = startSec;
    }
    base.canJump = true; // native HLS JumpForward/Backward first; the player falls back to a restart
    base.method = base.videoTranscode ? 'Transcode' : 'DirectStream';
    return base;
  }

  if (activeMode() === 'segments') {
    // the same transcode parameters the server chose, as an HLS VOD playlist of 60 s TS segments
    let p = ms.TranscodingUrl
      ? ms.TranscodingUrl.replace(/\/stream(\.[a-z0-9]+)?\?/i, '/main.m3u8?')
      : '/Videos/' + itemId + '/main.m3u8' +
        qs({ MediaSourceId: ms.Id, PlaySessionId: pi.PlaySessionId, DeviceId: settings.deviceId, VideoCodec: 'h264', TranscodingMaxAudioChannels: 6 });
    p = setParam(p, 'AudioCodec', 'aac,ac3,eac3');
    p = setParam(p, 'SegmentContainer', 'ts');
    p = setParam(p, 'SegmentLength', config.segmentLength);
    p = setParam(p, 'MinSegments', 1);
    p = setParam(p, 'BreakOnNonKeyFrames', 'false');
    p = setParam(p, 'MaxStreamingBitrate', maxBitrate());
    if (!/[?&]ApiKey=/i.test(p)) p = setParam(p, 'ApiKey', settings.token); // api_key -> 401 on HLS
    base.segments = true;
    base.path = p;
    base.canJump = false;
    base.playerStartSec = startSec; // resolved to segment + offset by the player screen
    base.method = base.videoTranscode ? 'Transcode' : 'DirectStream';
    return base;
  }

  if (ms.TranscodingUrl) {
    // progressive TS (server remuxes/transcodes): starts at StartTimeTicks, player time 0 = startSec
    let p = ms.TranscodingUrl;
    if (startSec > 0 && !/StartTimeTicks=/i.test(p)) {
      p += (p.indexOf('?') >= 0 ? '&' : '?') + 'StartTimeTicks=' + Math.floor(startSec * TICKS_PER_SEC);
    }
    base.method = base.videoTranscode ? 'Transcode' : 'DirectStream';
    base.path = p;
    base.offsetSec = startSec;
    return base;
  }
  return null;
}
