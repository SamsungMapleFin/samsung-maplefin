// Audio / subtitle menu (player: the OSD buttons, green / TOOLS; Details: Audio / Napisy buttons):
// a side panel page (sidepanel.ts) with an AUDIO and a SUBTITLES section, the chosen tracks marked
// with a radio; in the player a last row moves the subtitles in time (LEFT / RIGHT).
import type { MediaSource } from '../jellyfin/api';
import { type TrackSel, isTextSub, streamsOf, trackLabel } from '../jellyfin/tracks';
import type { Key } from '../platform/types';
import { t } from '../i18n';
import { setSubsDelay, subsDelay } from './subs';
import { type SpRow, spClose, spKey, spOpen, spTop } from './sidepanel';

function delayText(): string {
  const d = subsDelay();
  return '←  ' + (d > 0 ? '+' : '') + d.toFixed(1) + ' s  →';
}

export function openTracks(ms: MediaSource | undefined, sel: TrackSel, withDelay: boolean, onPick: (kind: 'audio' | 'sub', index: number) => void, focusSub?: boolean): void {
  const audios = streamsOf(ms, 'Audio');
  const subs = streamsOf(ms, 'Subtitle');
  const build = function (): SpRow[] {
    const rows: SpRow[] = [{ value: '', label: t('audio'), header: true }];
    for (let i = 0; i < audios.length; i++) {
      rows.push({ value: 'a' + audios[i].Index, label: trackLabel(audios[i]), mark: audios[i].Index === sel.audio ? 'radio' : 'radio0' });
    }
    rows.push({ value: '', label: t('subtitles'), header: true });
    rows.push({ value: 's-1', label: t('off'), mark: sel.sub === -1 ? 'radio' : 'radio0' });
    for (let j = 0; j < subs.length; j++) {
      rows.push({
        value: 's' + subs[j].Index,
        label: trackLabel(subs[j]) + (isTextSub(subs[j]) ? '' : ' (' + t('transcoding') + ')'),
        mark: subs[j].Index === sel.sub ? 'radio' : 'radio0',
      });
    }
    // text size / background: Settings (with a preview), not this list
    if (withDelay) rows.push({ value: 'delay', label: t('subtitleOffset'), caption: delayText() });
    return rows;
  };
  spOpen({
    id: 'tracks',
    over: t('playbackHeader'),
    title: t('audio') + ' / ' + t('subtitles'),
    rows: [],
    build: build,
    focus: focusSub ? 's' + sel.sub : 'a' + sel.audio,
    onPick: function (v: string) {
      if (v === 'delay') return;
      spClose();
      onPick(v.charAt(0) === 'a' ? 'audio' : 'sub', Number(v.substring(1)));
    },
    onSide: function (v: string, d: number) {
      if (v !== 'delay') return false;
      setSubsDelay(subsDelay() + d * 0.5);
      return true;
    },
    onKey: function (k: Key) {
      if (k === 'green' || k === 'tools' || k === 'blue') spClose();
      return true;
    },
  });
}

export function tracksOpen(): boolean {
  return spTop() === 'tracks';
}

export function closeTracks(): void {
  if (tracksOpen()) spClose();
}

export function tracksKey(k: Key): boolean {
  return spKey(k);
}
