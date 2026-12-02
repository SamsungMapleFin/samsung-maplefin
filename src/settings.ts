// Persisted app settings (one JSON blob in platform storage).
import { config, STREAM_PREFS, type StreamPref } from './config';
import type { Storage } from './platform/types';
import { t } from './i18n';

export interface Settings {
  server: string;
  token: string;
  userId: string;
  userName: string;
  deviceId: string;
  /** stream mode preference ('auto' or a forced mode) */
  streamMode: StreamPref;
  /** subtitles: 'text' = all text formats drawn by the app, 'burn' = every track burned in by the
   *  server, 'auto' = srt/vtt/mov_text as text, ass/ssa (styled) + image subtitles burned in */
  subMethod: SubMethod;
  /** true (default): the server always re-encodes the video (no direct play / video copy): picture
   *  size, aspect and codec always fit the TV */
  videoTranscode: boolean;
  /** the "install the server plugin" hint was shown once */
  pluginHint: boolean;
  /** known servers (most recent first) */
  servers: string[];
  /** UI language: 'auto' (from the TV) or a shipped code; applies on the next start */
  lang: string;
  /** what 'auto' resolved to at this start (runtime) */
  langAuto: string;
  /** media segments (intro, commercial ...): what the player does per segment type */
  segmentActions: { [type: string]: SegmentAction };
  /** quality limit for streaming (Mb/s); 0 = build default (config.maxStreamingBitrate) */
  maxBitrateMbps: number;
  /** subtitle text size / black box behind the text (player: Audio / Subtitles menu) */
  subSize: SubSize;
  subBox: boolean;
  /** an episode that played to its end starts the next one after a countdown */
  autoNext: boolean;
  /** native HLS (server plugin): AC3 5.1 instead of AAC stereo; the TV downmixes */
  audio51: boolean;
  /** what the seek transition shows until the video is at the target (player.ts xfShow) */
  seekPicture: SeekPicture;
}

/** picture while seeking: nothing (spinner + time only), the item's backdrop, the trickplay
 *  thumbnail, or the real video frame from the server plugin ('frame-jpg'); all at native size */
export type SeekPicture = 'none' | 'backdrop' | 'trickplay' | 'frame';
export const SEEK_PICTURES: SeekPicture[] = ['frame', 'trickplay', 'backdrop', 'none'];

export type SubSize = 'small' | 'normal' | 'large' | 'xlarge';
export const SUB_SIZES: SubSize[] = ['small', 'normal', 'large', 'xlarge'];

/** quality choices (Mb/s); 0 = default */
export const BITRATES = [0, 15, 10, 8, 6, 4, 3, 2];

/** a quality choice as shown (Settings, the player's track menu) */
export function bitrateText(m: number): string {
  return m ? m + ' Mb/s' : t('auto') + ' (' + Math.round(config.maxStreamingBitrate / 1000000) + ' Mb/s)';
}

/** jellyfin-web's MediaSegmentAction values */
export type SegmentAction = 'None' | 'AskToSkip' | 'Skip';
export const SEGMENT_ACTIONS: SegmentAction[] = ['None', 'AskToSkip', 'Skip'];
/** skippable segment types (the server's 'Unknown' is never acted on), settings order */
export const SEGMENT_TYPES = ['Intro', 'Recap', 'Commercial', 'Preview', 'Outro'];

export type SubMethod = 'text' | 'burn' | 'auto';
export const SUB_METHODS: SubMethod[] = ['text', 'auto', 'burn'];

const KEY = 'settings';
/** the key of app versions up to 0.5.29 (old project name): read when there is no new one, never written */
const OLD_KEY = 'jellycast';

// module-level object (no closures over locals: see device notes)
export const settings: Settings = {
  server: config.server,
  token: '',
  userId: '',
  userName: '',
  deviceId: '',
  streamMode: config.streamMode,
  subMethod: 'text',
  videoTranscode: true,
  lang: 'auto',
  langAuto: 'en',
  servers: [],
  pluginHint: false,
  // like Jellyfin for Android TV: commercials skipped, everything else asks
  maxBitrateMbps: 0,
  subSize: 'normal',
  subBox: true,
  autoNext: false,
  audio51: false,
  seekPicture: 'frame',
  segmentActions: { Intro: 'AskToSkip', Recap: 'AskToSkip', Commercial: 'Skip', Preview: 'AskToSkip', Outro: 'AskToSkip' },
};

const S = { storage: null as Storage | null };

export function loadSettings(storage: Storage): void {
  S.storage = storage;
  const raw = storage.get(KEY) || storage.get(OLD_KEY);
  if (!raw) return;
  let o: { [k: string]: unknown };
  try {
    o = JSON.parse(raw);
  } catch (e) {
    return;
  }
  if (typeof o.server === 'string' && o.server) settings.server = o.server;
  if (typeof o.token === 'string') settings.token = o.token;
  if (typeof o.userId === 'string') settings.userId = o.userId;
  if (typeof o.userName === 'string') settings.userName = o.userName;
  if (typeof o.deviceId === 'string') settings.deviceId = o.deviceId;
  if (typeof o.lang === 'string' && o.lang) settings.lang = o.lang;
  if (typeof o.videoTranscode === 'boolean') settings.videoTranscode = o.videoTranscode;
  if (o.pluginHint === true) settings.pluginHint = true;
  if (o.servers && typeof (o.servers as string[]).length === 'number') settings.servers = (o.servers as string[]).slice(0, 8);
  if (typeof o.subMethod === 'string' && SUB_METHODS.indexOf(o.subMethod as SubMethod) >= 0) settings.subMethod = o.subMethod as SubMethod;
  if (typeof o.subSize === 'string' && SUB_SIZES.indexOf(o.subSize as SubSize) >= 0) settings.subSize = o.subSize as SubSize;
  if (typeof o.subBox === 'boolean') settings.subBox = o.subBox;
  if (typeof o.autoNext === 'boolean') settings.autoNext = o.autoNext;
  if (typeof o.audio51 === 'boolean') settings.audio51 = o.audio51;
  if (typeof o.seekPicture === 'string' && SEEK_PICTURES.indexOf(o.seekPicture as SeekPicture) >= 0) settings.seekPicture = o.seekPicture as SeekPicture;
  if (typeof o.maxBitrateMbps === 'number' && BITRATES.indexOf(o.maxBitrateMbps) >= 0) settings.maxBitrateMbps = o.maxBitrateMbps;
  const sa = o.segmentActions as { [k: string]: unknown } | undefined;
  if (sa && typeof sa === 'object') {
    for (let i = 0; i < SEGMENT_TYPES.length; i++) {
      const v = sa[SEGMENT_TYPES[i]];
      if (typeof v === 'string' && SEGMENT_ACTIONS.indexOf(v as SegmentAction) >= 0) settings.segmentActions[SEGMENT_TYPES[i]] = v as SegmentAction;
    }
  }
  if (typeof o.streamMode === 'string' && STREAM_PREFS.indexOf(o.streamMode as StreamPref) >= 0) {
    settings.streamMode = o.streamMode as StreamPref;
  }
}

export function saveSettings(): void {
  if (S.storage) S.storage.set(KEY, JSON.stringify(settings));
}

/** extra JSON blobs in the same storage (e.g. per-series track choices) */
export function getStore(key: string): string | null {
  return S.storage ? S.storage.get(key) : null;
}

export function setStore(key: string, value: string): void {
  if (S.storage) S.storage.set(key, value);
}

export function isLoggedIn(): boolean {
  return !!(settings.token && settings.userId);
}
