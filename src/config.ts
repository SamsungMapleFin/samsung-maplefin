// Build-time defaults (override at runtime through storage / the settings screen).

/**
 * How the player gets the stream (see jellyfin/stream.ts resolveStreamUrl):
 *  - 'plugin'   : the SamsungMapleFin Jellyfin server plugin is installed (GET /SamsungMapleFin/Info,
 *                 /SamsungMapleFin/Info): its HLS playlist + '|COMPONENT=HLS' for the TV's NATIVE
 *                 HLS player -> seamless playback
 *  - 'segments' : without the plugin: direct play when possible, otherwise Jellyfin's HLS VOD
 *                 playlist (main.m3u8) is fetched by the app and its TS segments are played one after
 *                 another with Player.Play()
 */
export type StreamMode = 'plugin' | 'segments';
/** user preference: 'auto' = 'plugin' when the server plugin answers, else 'segments' */
export type StreamPref = 'auto' | StreamMode;
export const STREAM_PREFS: StreamPref[] = ['auto', 'plugin', 'segments'];

/** build-time values (vite define): release = no server, no debug console; debug = .env.debug */
declare const __DEBUG__: boolean;
declare const __DEF_SERVER__: string;
declare const __DEF_BRIDGE__: string;
export const DEBUG_BUILD = __DEBUG__;

export const config = {
  clientName: 'SamsungMapleFin',
  version: '0.5.38',
  /**
   * How plugin HLS starts mid-file and seeks (experiment switch, remote command "flags seekMode=..."):
   *  - 'trim'  : a trimmed playlist (SmfStartSec) that starts at the target, Play()
   *  - 'resume': the full playlist, ResumePlay(url, target)
   *  - 'jump'  : seeks are native JumpForward / JumpBackward on the running stream (start as 'trim'),
   *              a restart only before the playlist's start or when a jump does not arrive (default:
   *              TV 2026-12-03, 17 jumps: 1.6-6.5 s, all on target; 'trim' 6.6-8.8 s, 'resume' 8.6-10.6 s)
   */
  seekMode: 'jump' as 'trim' | 'resume' | 'jump',
  /** native Jump only after Play() + this (and >= 3 time updates): an early JumpForward reset the TV */
  jumpSafeMs: 5000,
  /** Stop()/restart no sooner than this after Play() */
  restartSafeMs: 3000,
  /** a COPIED video stream with no time update this long after Play() returned (the first segment
   *  was warmed up before) restarts once with the video encoded; 0 = no start watch */
  copyStartTimeoutMs: 15000,
  /** ... unless the player is still buffering (slow network) or paused: then up to this long */
  copyStartMaxMs: 45000,
  /** default Jellyfin server: empty in release builds (server screen); the debug build injects one */
  server: __DEF_SERVER__,
  /** debug build only: the developer's bridge (remote console); empty in release builds */
  bridge: __DEF_BRIDGE__,
  /** default stream policy, can be switched at runtime (yellow key on Home) and is persisted */
  streamMode: 'auto' as StreamPref,
  /** HLS segment length for the plugin / native HLS path (s) */
  pluginSegmentLength: 6,
  /** HLS segment length requested from Jellyfin in 'segments' mode (s); uniform, so the ~1 s gap
   *  between segments happens once per segmentLength */
  segmentLength: 30, // 60 s made resume take ~14 s on the TV (server must finish a whole segment)
  /** delay between OnRenderingComplete and Play(next segment): Play inside the callback fails */
  segmentGapMs: 10,
  /** TV app area */
  width: 960,
  height: 540,
  maxStreamingBitrate: 20000000,
  /** player buffer (Samsung SetTotalBufferSize) */
  playerBufferBytes: 20 * 1024 * 1024,
  /** progress report interval to /Sessions/Playing/Progress */
  progressIntervalMs: 10000,
  /** OSD auto-hide */
  osdHideMs: 4000,
  /** library grid page size (multiple of the grid's column count) */
  libraryPageSize: 42,
  // ---- runtime flags (SamsungMapleFin.config.<flag>; SamsungMapleFin.cmd({cmd:'flags', text:'a=1,b=2'}) sets AND
  //      persists, text:'reset' clears) ----
  /** hardware backdrop via the ImageViewer plugin (plain dark page when off or when it fails) */
  useImageViewer: true,
  /** native IME (Common/IME/ime2.js) for text fields; off / failing -> on-screen keyboard */
  useIme: false, // 0.5.12: loading ime2.js (search, ImageViewer backdrop shown) reset the whole TV -> on-screen keyboard
  /** give up waiting for ime2.js after this long (-> on-screen keyboard) */
  imeLoadTimeoutMs: 5000,
  /** quiet start: no data loading / heavy work for this long after boot */
  bootDelayMs: 300,
  /** heartbeat log line (DOM size, images, backdrop state); 0 = off */
  heartbeatMs: 5000,
  /** ImageViewer: min gap between swaps, wait for decode, no swap within this time after a key.
   * One call in flight stays the rule (overlapping calls reset the TV in 0.3.x); the waits around it
   * were 1500 / 1000 / 700 ms until 0.5.34, cut so a backdrop follows a resting focus "almost at once" */
  ivMinGapMs: 600,
  ivDoneTimeoutMs: 3000,
  ivKeyQuietMs: 300,
  /** big text blocks (hero) follow focus only after it rested this long (key repeat ~110-200 ms: a held key never rests) */
  heroRestMs: 300,
};

/** where the app's own PNG assets live: next to app.js (hot-loaded dev builds come from the dev
 *  server, the installed widget's img/ may be an older version) - set at boot */
export const IMG = { b: 'img/' };
