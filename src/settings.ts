// Persisted app settings (one JSON blob in platform storage).
import { config, STREAM_PREFS, type StreamPref } from './config';
import type { Storage } from './platform/types';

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
}

export type SubMethod = 'text' | 'burn' | 'auto';
export const SUB_METHODS: SubMethod[] = ['text', 'auto', 'burn'];

const KEY = 'jellycast';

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
};

const S = { storage: null as Storage | null };

export function loadSettings(storage: Storage): void {
  S.storage = storage;
  const raw = storage.get(KEY);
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
