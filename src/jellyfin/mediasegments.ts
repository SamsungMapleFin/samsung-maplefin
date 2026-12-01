// Media segments (Jellyfin 10.10+ /MediaSegments: intro, recap, commercial, preview, outro).
// Per type the user picks None / AskToSkip (the player shows a "Skip ..." button, OK skips) /
// Skip (the player jumps over it by itself), like jellyfin-web and Jellyfin for Android TV.
import { api } from './api';
import { log } from '../debug';
import { SEGMENT_TYPES, type SegmentAction, settings } from '../settings';
import { ticksToSec } from '../util';
import { t } from '../i18n';

export interface MediaSeg {
  type: string;
  start: number;
  end: number;
}

/** segments of an item that have an action (sorted by start; empty on old servers / errors) */
export function loadMediaSegments(itemId: string): Promise<MediaSeg[]> {
  return api.mediaSegments(itemId).then(
    (r) => {
      const out: MediaSeg[] = [];
      const items = (r && r.Items) || [];
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (SEGMENT_TYPES.indexOf(it.Type) < 0) continue;
        const s = ticksToSec(it.StartTicks);
        const e = ticksToSec(it.EndTicks);
        if (e - s >= 1) out.push({ type: it.Type, start: s, end: e });
      }
      out.sort((a, b) => a.start - b.start);
      log('segments', items.length + ' media segments' + (out.length ? ': ' + describe(out) : ''));
      return out;
    },
    (e: unknown) => {
      log('segments', 'none (' + (e instanceof Error ? e.message : String(e)) + ')');
      return [];
    },
  );
}

function describe(list: MediaSeg[]): string {
  const p: string[] = [];
  for (let i = 0; i < list.length; i++) p.push(list[i].type + ' ' + Math.round(list[i].start) + '-' + Math.round(list[i].end) + ' s');
  return p.join(', ');
}

export function segmentAction(type: string): SegmentAction {
  return settings.segmentActions[type] || 'None';
}

/** index of the segment (with an action) containing t, -1 = none */
export function mediaSegmentAt(list: MediaSeg[], t: number): number {
  for (let i = 0; i < list.length; i++) {
    const s = list[i];
    if (t >= s.start && t < s.end - 0.5 && segmentAction(s.type) !== 'None') return i;
  }
  return -1;
}

/** translated type name (jellyfin-web MediaSegmentType.*) */
export function segmentTypeName(type: string): string {
  switch (type) {
    case 'Intro':
      return t('segIntro');
    case 'Outro':
      return t('segOutro');
    case 'Recap':
      return t('segRecap');
    case 'Preview':
      return t('segPreview');
    case 'Commercial':
      return t('segCommercial');
    default:
      return type;
  }
}

/** translated action name (jellyfin-web MediaSegmentAction.*) */
export function segmentActionName(a: string): string {
  if (a === 'Skip') return t('segActSkip');
  if (a === 'AskToSkip') return t('segActAskToSkip');
  return t('segActNone');
}
