// Focus-rest prefetch (0.5.11): when focus rests >= 600 ms on a card, load in the background what
// Details needs (item, for series the seasons + first unwatched season's episodes) into a small
// LRU cache, warm the server's resized-image cache (XHR, no decode) and the hero logo (hidden
// Image, released after load). One prefetch at a time; the next focus move cancels the pending one.
// No DOM changes (zero repaint). PlaybackInfo is never prefetched (it opens a transcode session).
import { log } from '../debug';
import { request } from '../net';
import { type Item, type ItemsResult, api, backdropUrl, logoUrl, posterUrl } from './api';

const MAX = 10;
const REST_MS = 600;
export const FRESH_MS = 60000;

interface Entry {
  key: string;
  t: number;
  value: unknown;
}

const PF = {
  list: [] as Entry[],
  inflight: {} as { [key: string]: Promise<unknown> },
  timer: 0 as unknown as ReturnType<typeof setTimeout>,
  gen: 0,
  busy: false,
  queued: null as Item | null,
  img: null as HTMLImageElement | null,
  imgTimer: 0 as unknown as ReturnType<typeof setTimeout>,
  imgT0: 0,
};

function now(): number {
  return new Date().getTime();
}

function get(key: string): Entry | null {
  for (let i = 0; i < PF.list.length; i++) {
    if (PF.list[i].key === key) {
      const e = PF.list[i];
      PF.list.splice(i, 1);
      PF.list.unshift(e); // most recently used first
      return e;
    }
  }
  return null;
}

function put(key: string, value: unknown): void {
  for (let i = 0; i < PF.list.length; i++) {
    if (PF.list[i].key === key) {
      PF.list.splice(i, 1);
      break;
    }
  }
  PF.list.unshift({ key: key, t: now(), value: value });
  // items + their seasons / episodes count separately; keep ~MAX items worth (3 entries each)
  if (PF.list.length > MAX * 3) PF.list.length = MAX * 3;
}

/** cached (any age) or shared in-flight request; `fetch` otherwise (result cached) */
function cached<T>(key: string, fetch: () => Promise<T>): Promise<T> {
  const e = get(key);
  if (e) return Promise.resolve(e.value as T);
  const p = PF.inflight[key] as Promise<T> | undefined;
  if (p) return p;
  const np = fetch().then(
    (v) => {
      delete PF.inflight[key];
      put(key, v);
      return v;
    },
    (err: unknown) => {
      delete PF.inflight[key];
      throw err;
    },
  );
  PF.inflight[key] = np;
  return np;
}

/** age of a cached entry in ms (-1 = not cached) */
export function cacheAge(key: string): number {
  for (let i = 0; i < PF.list.length; i++) if (PF.list[i].key === key) return now() - PF.list[i].t;
  return -1;
}

/** cached item without touching the network (null = not cached) */
export function peekItem(id: string): Item | null {
  for (let i = 0; i < PF.list.length; i++) if (PF.list[i].key === 'item:' + id) return PF.list[i].value as Item;
  return null;
}

export function itemKey(id: string): string {
  return 'item:' + id;
}

/** Details' data access: from the prefetch cache when present */
export const cachedApi = {
  item(id: string): Promise<Item> {
    return cached(itemKey(id), () => api.item(id));
  },
  seasons(seriesId: string): Promise<ItemsResult> {
    return cached('seasons:' + seriesId, () => api.seasons(seriesId));
  },
  episodes(seriesId: string, seasonId: string): Promise<ItemsResult> {
    return cached('eps:' + seriesId + ':' + seasonId, () => api.episodes(seriesId, seasonId));
  },
  /** fresh copy (background refresh); updates the cache */
  refreshItem(id: string): Promise<Item> {
    return api.item(id).then((it) => {
      put(itemKey(id), it);
      return it;
    });
  },
  /** a list changed (after playback): forget it */
  forget(key: string): void {
    for (let i = 0; i < PF.list.length; i++) {
      if (PF.list[i].key === key) {
        PF.list.splice(i, 1);
        return;
      }
    }
  },
};

function prefetchable(it: Item | undefined | null): boolean {
  return !!it && (it.Type === 'Movie' || it.Type === 'Series' || it.Type === 'Episode' || it.Type === 'Video');
}

/** focus moved to `it` (or away: null): prefetch after the rest, the previous pending one is cancelled */
export function prefetchSoon(it: Item | undefined | null): void {
  clearTimeout(PF.timer);
  PF.gen++;
  if (!prefetchable(it)) return;
  const item = it!;
  PF.timer = setTimeout(function () {
    run(item);
  }, REST_MS);
}

export function prefetchCancel(): void {
  clearTimeout(PF.timer);
  PF.gen++;
  PF.queued = null;
}

function run(it: Item): void {
  if (PF.busy) {
    PF.queued = it; // one at a time: the latest wish runs next
    return;
  }
  const gen = PF.gen;
  const t0 = now();
  const fromCache = cacheAge(itemKey(it.Id)) >= 0 && cacheAge(itemKey(it.Id)) < FRESH_MS;
  if (fromCache) return;
  PF.busy = true;
  const done = function () {
    PF.busy = false;
    const q = PF.queued;
    PF.queued = null;
    if (q && gen !== PF.gen) run(q);
  };
  cachedApi
    .item(it.Id)
    .then((full) => {
      log('prefetch', 'prefetch item ' + full.Name + ' (' + full.Id + ') in ' + (now() - t0) + ' ms');
      warmImages(full);
      if (full.Type !== 'Series' || gen !== PF.gen) return null;
      return cachedApi.seasons(full.Id).then((res) => {
        const s = (res && res.Items) || [];
        let first = s[0];
        for (let i = 0; i < s.length; i++) {
          if (!(s[i].UserData && s[i].UserData!.Played)) {
            first = s[i];
            break;
          }
        }
        if (!first || gen !== PF.gen) return null;
        return cachedApi.episodes(full.Id, first.Id).then(() => {
          log('prefetch', 'prefetch seasons + episodes of ' + full.Name + ' in ' + (now() - t0) + ' ms');
        });
      });
    })
    .then(done, (e: unknown) => {
      log('prefetch', 'prefetch ' + it.Id + ' failed: ' + ((e as Error).message || e));
      done();
    });
}

/**
 * images Details will show: the backdrop (ImageViewer fetches it itself -> only warm the server's
 * resize cache with a plain XHR, no decode), the logo (hidden Image, src released after load) and
 * the poster for the no-backdrop layout (XHR)
 */
function warmImages(it: Item): void {
  const bd = backdropUrl(it, 960, 540);
  if (bd) request('GET', bd, {}, null, 15000).then(undefined, () => {});
  const pu = it.Type === 'Episode' ? '' : posterUrl(it, 180, 270);
  if (pu) request('GET', pu, {}, null, 15000).then(undefined, () => {});
  const lu = logoUrl(it, 420, it.Type === 'Episode' ? 56 : it.Type === 'Series' ? 84 : 104);
  if (!lu) return;
  try {
    if (!PF.img) PF.img = new Image();
    clearTimeout(PF.imgTimer);
    PF.img.src = lu;
    PF.imgT0 = now();
    PF.imgTimer = setTimeout(releaseImg, 200);
  } catch (e) {
    /* ignore */
  }
}

/** poll complete (Maple's onload is unreliable), then drop the decoded image */
function releaseImg(): void {
  const im = PF.img;
  if (!im) return;
  if (!im.complete && now() - PF.imgT0 < 5000) {
    PF.imgTimer = setTimeout(releaseImg, 200);
    return;
  }
  im.src = '';
}
