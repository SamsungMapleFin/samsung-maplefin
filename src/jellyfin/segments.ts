// 'segments' stream mode helpers: fetch Jellyfin's HLS VOD playlist (main.m3u8) and turn it
// into a list of absolute segment URLs with start times (SegmentLength: config.segmentLength). The TV's native HLS cannot read
// Jellyfin's v3 playlists, but each TS segment is a plain Content-Length file it plays fine.
import { request } from '../net';

export interface SegmentList {
  urls: string[];
  durs: number[];
  /** start time of each segment (s) */
  starts: number[];
  total: number;
}

/** resolve a playlist entry against the playlist URL (no URL class on the TV) */
export function resolveUri(base: string, uri: string): string {
  if (/^https?:\/\//i.test(uri)) return uri;
  const m = /^(https?:\/\/[^/]+)(\/[^?#]*)?/i.exec(base);
  if (!m) return uri;
  if (uri.charAt(0) === '/') return m[1] + uri;
  const path = m[2] || '/';
  return m[1] + path.substring(0, path.lastIndexOf('/') + 1) + uri;
}

/** one pass with indexOf (no split / regex over the whole text: big playlists froze Maple) */
export function parsePlaylist(text: string, base: string): SegmentList {
  const out: SegmentList = { urls: [], durs: [], starts: [], total: 0 };
  let dur = -1;
  let pos = 0;
  const n = text.length;
  while (pos < n) {
    let end = text.indexOf('\n', pos);
    if (end < 0) end = n;
    let a = pos;
    let b = end;
    while (a < b && text.charCodeAt(a) <= 32) a++;
    while (b > a && text.charCodeAt(b - 1) <= 32) b--;
    pos = end + 1;
    if (b <= a) continue;
    if (text.charCodeAt(a) === 35) {
      // '#'
      if (text.substring(a, a + 8) === '#EXTINF:') dur = parseFloat(text.substring(a + 8, b)) || 0;
      continue;
    }
    if (dur < 0) continue; // master playlist entry, not a media segment
    out.starts.push(out.total);
    out.urls.push(resolveUri(base, text.substring(a, b)));
    out.durs.push(dur);
    out.total += dur;
    dur = -1;
  }
  return out;
}

export function fetchSegments(url: string): Promise<SegmentList> {
  return request('GET', url, {}, null, 30000).then((r) => {
    if (r.status !== 200) throw new Error('Playlista HLS: HTTP ' + r.status);
    const list = parsePlaylist(r.text, url);
    if (!list.urls.length) throw new Error('Pusta playlista HLS');
    return list;
  });
}

/** index of the segment containing media time t */
export function segmentAt(list: SegmentList, t: number): number {
  for (let i = list.starts.length - 1; i >= 0; i--) if (t >= list.starts[i]) return i;
  return 0;
}
