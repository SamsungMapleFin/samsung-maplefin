// Audio / subtitle track choice: user's Jellyfin preferences (default Polish), remembered per
// series (or per movie). Text subtitles are rendered by the app (ui/subs.ts), image subtitles
// are burned in by the server (SubtitleMethod=Encode -> video transcode).
import { drawable } from '../ui/wgl4';
import { log } from '../debug';
import { langName, pickLang, t } from '../i18n';
import { type SubMethod, getStore, setStore, settings } from '../settings';
import { type Item, type MediaSource, type MediaStream, api } from './api';

export interface TrackSel {
  /** audio stream index (-1 = server default) */
  audio: number;
  /** subtitle stream index, -1 = off */
  sub: number;
}

export const userPrefs = {
  audioLang: 'pol',
  subLang: 'pol',
  /** Jellyfin SubtitleMode: Default | Always | OnlyForced | None | Smart */
  subMode: 'Default',
};

const TEXT_CODECS = /^(subrip|srt|ass|ssa|vtt|webvtt|mov_text|text|tx3g|sami|smi)$/i;
/** plain text formats (styling-free): drawn by the app in 'auto' */
const PLAIN_CODECS = /^(subrip|srt|vtt|webvtt|mov_text|text|tx3g)$/i;

/** method of the current playback (settings.subMethod is applied on the next start) */
const SM = { active: 'text' as SubMethod };

/** player start: the subtitle setting takes effect */
export function applySubMethod(): void {
  SM.active = settings.subMethod;
}

export function subMethod(): SubMethod {
  return SM.active;
}

/** the stream is a text format at all (Jellyfin can serve it as Stream.vtt) */
export function isTextFormat(s: MediaStream): boolean {
  if (s.IsTextSubtitleStream !== undefined) return !!s.IsTextSubtitleStream;
  return TEXT_CODECS.test(s.Codec || '');
}

/** the APP draws this track (else: burned in by the server), according to the subtitle method */
export function isTextSub(s: MediaStream): boolean {
  if (!isTextFormat(s)) return false;
  if (SM.active === 'burn') return false;
  if (SM.active === 'auto') return PLAIN_CODECS.test(s.Codec || '') || (!s.Codec && !!s.IsTextSubtitleStream);
  return true;
}

export function loadUserPrefs(): void {
  api.userConfig().then(
    (u) => {
      const c = (u && u.Configuration) || {};
      if (typeof c.AudioLanguagePreference === 'string' && c.AudioLanguagePreference) userPrefs.audioLang = c.AudioLanguagePreference;
      if (typeof c.SubtitleLanguagePreference === 'string' && c.SubtitleLanguagePreference) userPrefs.subLang = c.SubtitleLanguagePreference;
      if (typeof c.SubtitleMode === 'string') userPrefs.subMode = c.SubtitleMode;
      log('tracks', 'prefs audio=' + userPrefs.audioLang + ' sub=' + userPrefs.subLang + ' mode=' + userPrefs.subMode);
    },
    () => {},
  );
}

export function streamsOf(ms: MediaSource | undefined, type: string): MediaStream[] {
  const out: MediaStream[] = [];
  const all = (ms && ms.MediaStreams) || [];
  for (let i = 0; i < all.length; i++) if (all[i].Type === type) out.push(all[i]);
  return out;
}

export function trackLabel(s: MediaStream | null): string {
  if (!s) return t('off');
  const full = s.DisplayTitle || s.Title || s.Language || s.Codec || '#' + s.Index;
  if (drawable(full)) return full;
  // a track title the TV font cannot draw (e.g. Japanese): leave that part out instead of boxes
  const parts = full.split(' - ');
  const keep: string[] = [];
  for (let i = 0; i < parts.length; i++) if (drawable(parts[i])) keep.push(parts[i]);
  return keep.length ? keep.join(' - ') : s.Language || s.Codec || '#' + s.Index;
}

/** short label for buttons: the language's own name ("Polski", "English", "Deutsch"), else the code */
export function shortLabel(s: MediaStream | null): string {
  if (!s) return t('off');
  const l = (s.Language || '').toLowerCase();
  const code = l ? pickLang(l) : '';
  const english = l === 'eng' || l === 'en';
  const name = english ? 'English' : code && code.split('-')[0] !== 'en' ? langName(code) : s.Language ? s.Language.toUpperCase() : trackLabel(s);
  return name + (s.IsForced ? ' (' + t('forced') + ')' : '');
}

function byLang(list: MediaStream[], lang: string, forcedOnly?: boolean): MediaStream | null {
  let best: MediaStream | null = null;
  for (let i = 0; i < list.length; i++) {
    const s = list[i];
    if ((s.Language || '').toLowerCase() !== lang.toLowerCase()) continue;
    if (forcedOnly && !s.IsForced) continue;
    // prefer: not forced (unless asked), not CC/SDH, text over image
    const score = (s.IsForced && !forcedOnly ? 0 : 4) + (/\b(CC|SDH)\b/.test(s.DisplayTitle || '') ? 0 : 2) + (isTextSub(s) || s.Type === 'Audio' ? 1 : 0);
    const bs = best ? (best.IsForced && !forcedOnly ? 0 : 4) + (/\b(CC|SDH)\b/.test(best.DisplayTitle || '') ? 0 : 2) + (isTextSub(best) || best.Type === 'Audio' ? 1 : 0) : -1;
    if (score > bs) best = s;
  }
  return best;
}

interface Saved {
  a?: string;
  s?: string;
}

function savedKey(it: Item): string {
  return 'tr.' + (it.SeriesId || it.Id);
}

function loadSaved(it: Item): Saved {
  try {
    return JSON.parse(getStore(savedKey(it)) || '{}');
  } catch (e) {
    return {};
  }
}

/** remember the language choice for the whole series (episodes differ in stream indexes) */
export function saveChoice(it: Item, ms: MediaSource | undefined, sel: TrackSel): void {
  const a = find(ms, sel.audio);
  const s = find(ms, sel.sub);
  const v: Saved = { a: a ? a.Language || '' : '', s: sel.sub < 0 ? 'off' : s ? s.Language || '' : '' };
  setStore(savedKey(it), JSON.stringify(v));
}

export function find(ms: MediaSource | undefined, index: number): MediaStream | null {
  const all = (ms && ms.MediaStreams) || [];
  for (let i = 0; i < all.length; i++) if (all[i].Index === index) return all[i];
  return null;
}

/** initial selection: saved choice -> Jellyfin user preferences -> server defaults */
export function chooseTracks(it: Item, ms: MediaSource | undefined): TrackSel {
  const audios = streamsOf(ms, 'Audio');
  const subs = streamsOf(ms, 'Subtitle');
  const saved = loadSaved(it);
  let audio: MediaStream | null = null;
  if (saved.a) audio = byLang(audios, saved.a);
  if (!audio) audio = byLang(audios, userPrefs.audioLang);
  let ai = audio ? audio.Index : ms && ms.DefaultAudioStreamIndex !== undefined ? ms.DefaultAudioStreamIndex : audios.length ? audios[0].Index : -1;
  if (!audio && audios.length && !find(ms, ai)) ai = audios[0].Index;
  const aLang = ((find(ms, ai) || {}) as MediaStream).Language || '';
  let sub: MediaStream | null = null;
  if (saved.s === 'off') sub = null;
  else if (saved.s) sub = byLang(subs, saved.s);
  else {
    const mode = userPrefs.subMode;
    if (mode === 'Always') sub = byLang(subs, userPrefs.subLang);
    else if (mode === 'OnlyForced') sub = byLang(subs, aLang || userPrefs.subLang, true);
    else if (mode === 'None') sub = null;
    // Default / Smart: subtitles when the audio is not in the preferred subtitle language
    else if (aLang.toLowerCase() !== userPrefs.subLang.toLowerCase()) sub = byLang(subs, userPrefs.subLang);
  }
  return { audio: ai, sub: sub ? sub.Index : -1 };
}
