# SamsungMapleFin status

## 0.5.39 (TV: OSD, side panel and series view seen on the TV through the server; tests green)

- **Player OSD: one row of round icon buttons** (`src/ui/osdbtns.ts`, pre-composited 44 px images
  `ob-<icon>[-f]`): previous episode, rewind, play/pause, fast-forward, next episode on the left; audio,
  subtitles, scenes, quality, info on the right; the focused button's name under it. Play/pause is
  focused first. Rewind / fast-forward jump at once (one RW / FF step).
- **Previous / next episode** in the player (series, all seasons: `/Shows/{id}/Episodes?adjacentTo=`,
  one light request; specials are not "previous" of S1E1). Hidden at the ends and for films. The
  focused one shows a card (picture, S1:E4, runtime, name) above the buttons. Switching stops the
  episode (counted as watched when far enough, like RETURN) and starts the other at its resume point;
  RETURN then goes to that episode's details.
- **Side panel** (`src/ui/sidepanel.ts`, the Jellyfin Android TV settings look: 350x508 on the right,
  rows with an icon / picture, the value under the name, chevron / radio): settings, every picker
  (library sort, segments ...), audio / subtitles, scenes (chapter pictures, the current one marked)
  and quality (the current stream above the list). Every setting opens a list, yes / no ones too;
  sign-out asks on a list; "Stream type" is a list (two OKs used to cycle to "segments" unnoticed:
  then a lower quality failed on the TV, the VAAPI SPS fix only runs in the plugin's HLS). The rows are
  a flat region (a page change repaints the rows' box, not from the screen origin); the panel is built
  hidden at boot (its first build repainted the whole screen).
- **Series view** (Details of a series): play / resume the next episode (`/Shows/NextUp?seriesId=`) is
  the first, focused button; season tabs; a row of episode cards (208x117, progress / watched, number +
  name, runtime / resume point under it), the focused episode's overview under the row.
- The language file is loaded with the served version in its URL (`i18n/pl.js?v=0.5.39.N`): the plugin
  caches files for a day, a new version got the old file and showed new texts in English.
- The subtitle sample in Settings is tall enough for three lines of the largest size.
- Tests: smoke (OSD icons, episode card + switch, side panel pages, every setting as a list, series
  view); TV render goldens + repaint budget updated (side panel page: 160 kpx = its rows' box).

## 0.5.38 (verified on the TV with the plugin's TV view / remote API, 2026-12-03)

- **Seeks are native jumps** (`config.seekMode = 'jump'`, flag `seekMode=trim|resume|jump`): JumpForward /
  JumpBackward on the running stream; a restart only when the target is before the trimmed playlist's
  start or a jump has not arrived after 15 s. Measured on the TV (copied and transcoded streams, an
  episode and a 2:54 h film): 17 jumps 1.6-6.5 s, all within 6 s of the target; Skip Intro 3.2 s; five
  quick jumps in a row land on the last one. Trimmed restart 6.6-8.8 s, full playlist + ResumePlay
  8.6-10.6 s. Findings that replaced old assumptions: ResumePlay does NOT walk the earlier segments (the
  TV reads segments 0-2, then the target's), it reports absolute time correctly; the old "native jump
  ineffective" verdict came from a 3 s check while a jump takes 5-6.5 s.
- **JSON.parse 14x faster** (`polyfills/extra.js`): json3 parsed in pure JS, 2235 ms for a film's 64 KB
  item on the TV; now regex-checked + the engine's own parser (json2's method) 162-325 ms. Play to
  Play() 7 s -> 2 s, Details data ~2.5 s -> ~0.5 s. Slow API calls are logged (`api: GET /Items/x
  62 KB: network N ms, parse M ms`).
- A time update of the stopped stream that comes right AFTER the new Play() (TV: t=2014.334, 140 ms
  after Play, ResumePlay) is ignored too.
- No skip prompt / auto skip with < 8 s left of a segment (a trimmed restart lands up to 3 s early).
- The player fetches the full item once (it was two 62 KB GETs per start); Home refreshes its rows
  after a playback or at most every 60 s, not on every RETURN from Details.
- **TV view + remote control** with plugin feature `tv-remote` (`src/remote.ts`): long-poll sync with
  the state, command results and (while an admin watches) the page rebuilt from the DOM (Maple's
  innerHTML writes JS properties as unescaped attributes); commands incl. `eval` and `restart` (6 s after
  releasing the ImageViewer plane: a reload 2.5 s after it killed the widget twice).
- Tests: smoke (remote sync / commands / results / page / 404 stop; a stray time update after Play()).

## 0.5.37 (BUILT, green; NOT verified on a TV yet)

- **Logs to the server.** With server plugin feature `tv-logs` (plugin `/SamsungMapleFin/Logs`) the app
  POSTs its log lines (text/plain, batches of <= 300, every 4 s while there is something new, 0.7 s after
  an error line, heartbeat lines once a minute) with the device id, app version and an app-start id.
  Lines from the very start are buffered (<= 1500) until the plugin is detected; a failed POST retries
  after 30 s, a 404 (old plugin / logs off on the server) stops it. Settings -> Logs: first row shows
  "N lines sent". Admins read them in Jellyfin (Dashboard -> "SamsungMapleFin TV logs", live) or via
  `GET /SamsungMapleFin/Logs/{deviceId}/text?boot=last&ApiKey=...` (see the plugin README).
- **Seek transition stuck over a playing video (TV report 2026-12-02: after Skip Intro / recap / a
  seek, the loading pill + spinner stayed, audio and subtitles ran, no picture).** The transition only
  ended when the position came within 20 s of the target (else after 90 s). Two fixes:
  - a time update between Stop() and the new stream's Play() (a late one of the STOPPED stream) is
    ignored and logged (`stray time update ... ignored`); before, it could decide the new stream's time
    mode (abs / rel) and put the position tens of seconds off for the whole stream;
  - after a restart / re-seek (Play() after OK) the new stream's 2nd time update is the arrival wherever
    it is (`WARN arrived N s off the target ...`); the 90 s guard now logs (`WARN seek transition still
    up ...`) and, when the video runs, ends the seek too.
  Server finding (Jellyfin ffmpeg logs + reproduction on the server): with a COPIED video (0.5.36
  DirectStream) Jellyfin's `-ss <t> -copyts` restart produces a first segment that starts 8-10 s AFTER t
  (S03E07: -ss 858.5 -> first PTS 868.0, every later segment shifted by the same 10 s), so after a seek
  the picture is ~10 s later than the position the app shows (subtitles early by as much in 'rel' time
  mode). Not fixed yet: needs the TV's time mode from the logs first.
- Tests: smoke (far arrival ends the transition on the 2nd update + WARN; a stray time update ignored;
  log batches POSTed with device / version / boot id, 404 stops the upload); `npm run test:tv` green
  (no golden changes).
- TV check: needs plugin 0.2.14+ (feature `tv-logs`). Play an episode with an intro, skip it / seek a
  few times; then Dashboard -> SamsungMapleFin TV logs: lines `time mode ...`, `seek: OK -> first frame
  ... pos X, target Y`, any `stray` / `WARN arrived` / `WARN seek transition`.

## 0.5.36 (BUILT, green; NOT verified on a TV yet)

- **Transcoding only when needed** (the Settings -> Media playback "Transcoding" switch is gone; an old
  stored `videoTranscode` is ignored and dropped on the next save). The server copies the H.264 video
  when it fits what the C-series decodes and re-encodes everything else. Exact device profile for a
  copy: H.264 high / main / baseline / constrained baseline, level <= 4.1, 8 bit, <= 1920x1088,
  <= 30 fps (23.976 / 25 / 29.97 ok), progressive, not anamorphic, video bitrate <= min(20 Mb/s, the
  quality limit), and above 1280 px width <= 4 reference frames. HEVC / VP9 / AV1, 10 bit, level 5.x,
  50/60 fps, interlaced ... -> encoded (the same conditions steer the encoder: level 4.1). Direct play
  stays off (a static file URL gave Play -1): always a server stream, with the plugin native HLS
  (SPS constraint flags patched).
- **Fallback:** a copied stream (DirectStream, video not re-encoded) that fails restarts ONCE at the
  same position with a new PlaybackInfo without video copy (`EnableDirectStream=false`,
  `AllowVideoStreamCopy=false`, also in the stream URL), through the usual restart (picture + spinner +
  pill). Triggers: OnRenderError 1 / 2 / 4 (not 3: audio is converted anyway), OnStreamNotFound,
  Play() = -1, or no time update 15 s after Play() returned (the first segment is warmed up before
  Play()). Not: network errors (OnConnectionFailed / OnNetworkDisconnected), server / JS errors. While
  the player still buffers (OnBufferingStart without Complete) the watch waits up to 45 s, a pause
  does not count; the watch ends with the item's first time update. Logged as `fallback: video copy
  failed (<reason>) -> transcode at N s`. Remembered per item + media source (store key
  `encodeItems`, the last 50): the next start asks for the encode at once. Quality / track changes
  keep the encode of the item. If the encoded stream fails too: the error as before (no loop).
- Info panel: "Method: DirectStream (video copied)" / "Transcode (video encoded)", new row "Video":
  `video copied` or `video encoded (<video transcode reasons>)`, plus `(fallback after copy failed)`
  (`, remembered` when from an earlier start).
- Tests: smoke (profile conditions, PlaybackInfo copies by default, render error on a copy -> one
  restart at the same position without video copy, remembered, the second error -> message; error on
  an already encoded stream -> message, no restart; start watch 15 s / buffering 45 s; quality change
  keeps the encode; old setting dropped; settings row gone); `npm run test:tv` settings (no
  "Transcoding" row). Golden updated (intended): settings-playback (row removed).
- TV check: play an H.264 MKV 1080p (should copy: Info shows "video copied"), a HEVC or 10-bit file
  (Info: "video encoded (VideoCodecNotSupported / VideoBitDepthNotSupported ...)"), and a file whose
  copy fails (fallback restart at the same position, Settings -> Logs `fallback: video copy failed`;
  starting it again encodes at once, Info: "(fallback after copy failed, remembered)").

## 0.5.35 (BUILT, green; NOT verified on a TV yet)

- **Full-screen seek picture again, without the OSD flicker.** The video frame (and the backdrop) is
  full screen again: the frame at the video's letterboxed size (16:9 960x540, 2.35:1 960x408, 4:3
  720x540), the backdrop at 960x540 (poster 360x540), still requested at exactly that size and drawn
  1:1. While such a picture is up the OSD is HIDDEN, not covered: the OSD, the preview thumbnail and
  the old subtitle go off in the same paint as the picture, spinner and pill; nothing redraws the OSD
  meanwhile; on arrival picture + spinner + pill go off in one paint and the OSD stays hidden until
  the next key. Measured (emulated Maple, 2.35:1 frame): 2 paints over the picture (960x474 with the
  OSD going off, 960x408 on arrival), only spinner steps between them, sum 859 kpx per seek.
  Trickplay and None stay as in 0.5.34 (above the visible OSD, nothing crosses it).
- The backdrop is also preloaded when the seek preview opens (not only at the stream start).
- Polish "Backdrop" label: "Tło" (jellyfin-web's "Fototapeta" read oddly); `i18n/own.json`
  "overrides" replaces a jellyfin translation for one language.
- Tests: smoke (960xH sizes, the OSD hidden in the OK task and not re-shown on arrival, a key brings
  it back, trickplay / none keep the OSD); `npm run test:tv` seek-transition (frame 960x408 at 0,66 in
  one paint before the blocking Stop, OSD hidden, only spinner steps meanwhile, one paint on arrival)
  and repaint-budget (frame / backdrop: 2 paints over the picture, nothing big between them, the OSD
  not back by itself; trickplay / none unchanged). Goldens updated (intended): seek-transition-frame,
  seek-transition-after.
- TV check: seek with the preview (rest, then OK), a scene, Skip Intro: the target frame full screen
  at once, the OSD gone (no flash), the video replaces the frame and the OSD stays away until a key;
  Settings -> Media playback -> "Picture while seeking": Polish shows "Tło"; Trickplay / None still
  keep the OSD up.

## 0.5.34 (BUILT, green; NOT verified on a TV yet)

- **Light seek transition.** After OK (also scenes, Skip Intro, track / quality changes) the TV no
  longer repaints the screen ~5 times (opaque full-screen fill, a 320 px thumbnail scaled to 960x540,
  3 opacity fade steps: ~2.6 Mpx, ~4-5 s of painting on the JS thread, longer than the seek). Now the
  picture is drawn 1:1 at its native size in the free area ABOVE the OSD, shown with its src in one
  task and hidden in one step on arrival (one repaint of its box each), no fill, no fade. The OSD's
  own changes run in separate tasks: Maple paints one bounding box per task, and a box over the
  picture and the OSD made the TV redraw the whole OSD (the "flash").
  Measured (emulated Maple, UPD log): before 5 full-screen repaints (~2.6 Mpx); now 0 full-screen and
  none crossing into the OSD. Video frame of a 2.35:1 film: picture 658x280 = 184 kpx at OK and once
  more on arrival, pill 33 kpx, OSD-side boxes <= 60 kpx; the whole seek 637 kpx (trickplay 357, none
  273, including ~20 spinner steps of 2 kpx).
- **New setting "Picture while seeking"** (Settings -> Media playback): Video frame (default; the real
  frame from the server plugin's new `/SamsungMapleFin/Frame/{id}.jpg`, feature `frame-jpg`, at the
  letterboxed size 498x280 / 658x280; prefetched while the seek preview rests 400 ms on a target, never
  per held key; falls back to trickplay, then nothing), Trickplay (native thumbnail), Backdrop (498x280,
  else the poster at 186x280), None (spinner + time only).
- **Quality during playback:** a "Quality" button on the player OSD (next to Audio / Subtitles,
  Scenes, Info) opens the bitrate list (current one marked); a pick is saved as the setting and the
  stream restarts at the position with the new limit (with the seek transition). A direct-played
  source that fits under the new limit keeps playing.
- Home / details backdrop + hero follow the focus faster: rest 300 ms, key quiet 300 ms, min gap
  600 ms (were 700 / 1000 / 1500); one ImageViewer call at a time stays.
- Sharper images: server JPEGs at quality 90 (cards, 6-13 KB) / 85 (backdrops, ~53 KB), were 75 / 60;
  still exact size, never scaled by the TV.
- Tests: smoke (per mode: picture before any native call, hidden in one step on arrival, frame URL
  with w/h, prefetch only after a rest, fallbacks; OSD untouched in the key task; quality button ->
  new PlaybackInfo with MaxStreamingBitrate, position kept, setting saved); `npm run test:tv`
  seek-transition (frame 658x280 above the OSD, no repaint spanning picture + OSD) and repaint-budget
  (seek per mode: no full-screen repaint, none crossing into the OSD). Goldens updated (intended):
  settings-playback (new row), player-skip-intro + seek-transition-after (4-button OSD bar),
  seek-transition-frame (the frame above the OSD).
- TV check: seek forward / back with the preview (rest on a target, then OK), a scene, Skip Intro:
  the frame of the target appears above the OSD at once, the OSD does not flash, the picture
  disappears as the video plays; try each "Picture while seeking" value; Settings -> Logs:
  `seek frame up N ms (frame: frame shown after M ms)`. Player OSD -> Quality -> a lower value: plays
  on from the same position; Settings shows the new quality. Browse Home quickly and slowly for 2
  minutes: backdrop follows within ~1 s, no TV reset. Posters / cards / backdrops look clean, no
  blocks.

## 0.5.33 (BUILT, green; NOT verified on a TV yet)

- **Smoother UI: far less repainting.** Maple 5.1 repaints from the screen's (or the parent's)
  top-left corner when an <img> without width/height gets a src, when an element is moved with
  left+top, and when new nested elements are inserted. Fixes (docs/PERFORMANCE.md): server images
  load in a detached Image and become the background of a fixed box; lists / grids / the Home strip
  are flat regions; Home rows rebuild only on data change; prefetched details render in one paint;
  overlay PNGs preloaded at boot (info panel, settings: background and text in one paint); rows of
  settings / drop-downs / track menu recoloured in place. 57 measured moves: 44.6 -> 17.5 Mpx
  (Home row change 1.2-2.6 Mpx -> ~0.55 Mpx, back to Home ~2.9 -> ~0.5 Mpx).
- **Seek preview hold (LEFT/RIGHT held):** thumbnails with fixed size (640x445 -> 320x136 per step),
  knob + bubble in a 51 px strip (~900x203 -> ~900x51 per step).
- **Home:** after the player / details the focus stays on the same film when Continue Watching
  reorders; the hero and backdrop follow the focused card.
- **Favourite heart** redrawn (smooth sides, 2 px outline).
- Regression guards: lint rules (tools/lint/maple-rules.mjs), DOM-work budgets per key in the smoke,
  repaint-area budgets in `npm run test:tv` (repaint-budget, area not time).
- TV check: Home row up/down and back from a film (fast, focus on the same film, right backdrop);
  details / library / settings moves; player Info panel opens with its background; hold RIGHT in the
  seek preview; the heart on a film's Favourite button.

## 0.5.32 (BUILT, green; NOT verified on a TV yet)

- **Seek transition:** after OK (also scenes, Skip Intro, audio / burn-in changes) the target's
  trickplay frame is shown at once, full screen and letterboxed like the video, with a spinner and
  the target time. The native Stop / Play run only in the next task, after Maple painted the frame,
  so a blocking native call shows a deliberate still picture, not a half-updated OSD. The first time
  update at the target fades the frame out (3 opacity steps): a cross-fade into the video on the TV.
  Subtitles of the old position are hidden meanwhile.
- With the server plugin, seeks never use the native forward jump (re-seek in the session only).
- Research behind it (emulator, firmware's own Maple + player): docs/native-player.md. Play() returns
  in ~13 ms; Stop() of a stream that is still opening blocks until the open ends; nothing paints
  during a JS block; setTimeout(0) is enough to get a paint in before a native call.
- Tests: smoke (frame + spinner before any native call, fade-out on arrival); `npm run test:tv` has a
  new `seek-transition` test (Stop() blocking 1.5 s: frame painted before it, nothing during it,
  spinner turning after it, fade steps, goldens `seek-transition-frame` / `-after`).
- TV check: seek forward / back, a scene, Skip Intro: picture of the target at once, spinner turns,
  the video fades in; Settings -> Logs: `seek frame up N ms, fading out`.

## 0.5.31 (BUILT, green; NOT verified on a TV yet)

- **Faster seeks with the server plugin:** a seek stays in the running playback session (same
  PlaySessionId, only `SmfStartSec` changes). No new PlaybackInfo and no stopped / started reports
  (about 2-3 s of the ~4.5 s from OK to a ready segment on the server, per the Jellyfin log).
  Jellyfin restarts its ffmpeg at the requested segment by itself. Track / burn-in / quality
  changes still restart with a new PlaybackInfo.
- TV check: seek forward and back a few minutes; picture at the target, Jellyfin dashboard shows
  one continuous session; Settings -> Logs: `re-seek in session ...`.

## 0.5.30 (BUILT, green; NOT verified on a TV yet)

- **Settings in sections** (General, Media playback, Subtitles, Server), name left / value right,
  drop-downs for choices with more than two values; subtitle size + background moved from the player's
  track menu to Settings -> Subtitles, with a sample subtitle where the player draws them.
- **"Please wait" pill sized by its text** (table + busy.png ends; no overflow in any language).
- **JellyCast name dropped:** settings key `settings` (old `jellycast` still read), plugin protocol
  `SmfStartSec` / `SmfInfo` / `#EXT-X-SMF-START` (plugin 0.2.8+), no `/JellyCast` plugin routes.

## 0.5.29 (BUILT, green; NOT verified on a TV yet)

Everything below passes the SpiderMonkey 1.6 / libJs.so smoke scenario and the TV render tests
(`tvemu/`: the firmware's own Maple 5.1 under qemu, CI job `tv-render`), but none of it ran on a real TV.

- **Media segments** (Jellyfin 10.10+, `/MediaSegments`): per type None / Ask to skip / Skip (Settings);
  "Skip ..." prompt (OK skips, RETURN dismisses); commercials skipped by default.
- **Watched + next episode:** stop in the outro / past 90 % or reaching the end -> full position reported
  (played) and the next episode's details; optional autoplay after a 10 s countdown (Settings).
- **Home:** Next Up, Favorites, collections + playlists in My Media (generic tile without an image).
- **Details:** watched / favourite toggles (movie, episode, season, series); second page (DOWN): Scenes,
  Cast & Crew (filmography), More Like This, Trailers / Special Features (shared strip: `src/ui/rows.ts`).
- **Library:** sort, filter, A-Z (NameLessThan count), collections / playlists / person views, memo per view.
- **Player:** OSD Scenes list; Audio / Subtitles menu: tracks + subtitle offset.
- **Settings in sections** (General, Media playback, Subtitles, Server; OK opens, RETURN back): name left,
  value right; choices with more than two values open a drop-down at the row (picker `DropDown`), two-value
  settings toggle on OK. New: quality limit, audio 2.0 / 5.1 (AC3, plugin HLS), autoplay next episode,
  subtitle size + background with a sample subtitle where the player draws them (follows the drop-down focus,
  RETURN restores).
- **Login:** pick one of `/Users/Public`; **search:** + collections + people (`/Persons`).
- **Maple 5.1 never sends DELETE / PUT** (stays at readyState 1/2): un-favourite / unplayed go through
  `POST /UserItems/{id}/UserData`; a replaced stream's transcode ends with the "stopped" report (Jellyfin's
  `ReportPlaybackStopped` kills the PlaySessionId's jobs; `DELETE /Videos/ActiveEncodings` never left the TV).
- **Text outside the TV font (WGL4, `src/ui/wgl4.ts`):** cast cards show the role, track labels drop such parts.
- **Layout fixes from the real-renderer review:** details overview 4th line, "Resume <time>", header title
  (trailing space -> Maple ellipsis), no poster under a series' episodes, OSK 16 px higher, pickers cover the
  settings panel, language names (107 languages, accent-insensitive order), subtitle re-layout on a class change.

### To verify on the TV
1. Skip Intro / auto-skipped commercials in plugin (native HLS) mode: the jump lands after the segment.
2. Audio track change mid-video: only ONE ffmpeg left on the server afterwards (stopped report instead of DELETE).
3. Un-favourite / mark unplayed really change the server (POST UserData).
4. Details second page with four rows: memory / speed (heartbeat log: dom, img counts).
5. Settings -> Audio channels 5.1: native HLS with AC3 plays, with sound, at a normal level.
6. Autoplay next episode: countdown toast, OK / RETURN.
7. Settings -> Subtitles: the sample matches real subtitles; Extra Large + no background readable.
   Settings text at 15 px: as tight as in the emulator (~17 % narrower than Arial metrics there)?
8. The yellow corner top left (Maple's focus box around the key anchor?): visible on the TV?

## 0.5.1: DOM renderer, hardened (BUILT, `npm run build` green)

`dist/` is ready to hot-load. All checks pass: typecheck, ES3, CSS, SM 1.6 scenario, and the TV's libJs.so scenario.

### 0.5.0: DOM renderer
- No canvas. Each screen is one root `<div>`: absolute positions, fixed sizes, CSS 2.1.
- Chrome (`app.ts`):
  - solid `#base` page, or transparent page + `ov-full.png` over the ImageViewer backdrop;
  - header with logo, title / key hints and clock;
  - toast.
- Focus:
  - the focus ring (`focusring.ts`) has gradient top/bottom bars (`fr-<W>.png`) and A1/A2 side bars;
  - buttons, tabs, keys and menu rows swap their class instead (two small boxes change).
- Screens:
  - login: Quick Connect + password;
  - home: hero after a 700 ms rest + strip;
  - library: 6x2 pages;
  - details: movie / episode buttons + tracks; series tabs + episode pages of 3;
  - search: new, `/Items?searchTerm`;
  - player: DOM OSD and subtitles; only the time labels, fill and knob change per second;
  - track menu;
  - info / settings: stream mode, ImageViewer, IME, logout.
- Text input: native IME (`ime2.js` loaded on first use, `IMEShell`), with an on-screen keyboard fallback (`osk.ts`).
- Screensaver is off while a video plays.

### 0.5.1 fixes (after the real-TV crash / missing thumbnails)
- **Images:**
  - Maple fires `onerror` for good images. 0.5.0 hid them, so thumbnails were invisible. Nothing is hidden any more.
  - Server images load through a queue in `dom.ts`: at most 3 at a time, completion polled via `complete` every 250 ms with an 8 s cap, and `onload`/`onerror` set before `src`.
- **Memory:**
  - Home no longer keeps one container per row (0.5.0 left about 65 `<img>` alive). Now there is ONE strip: the current row + a static peek of the next row.
  - Every page rebuild sets `src=''` on the old server images (`setPage`/`releaseImages`). The same applies to the library, search, details list and hero.
  - The heartbeat logs DOM / img counts and the image queue stats.
- **Next-row peek** (UX request):
  - Home: the next row's title + the top of its cards under the current row. It is rebuilt only on row change or paging.
  - The latest rows use 100x150 posters (7 per page).
  - Library: the first row of the next page shows under the grid; captions are now 1 line.
- **ImageViewer:**
  - the coordinator's `&x=.jpg` fix is kept;
  - after an error or an unfinished call, `Stop()+ClearScreen()` runs before the next `InitPlayer`;
  - 2 failures in a row turn it off for the session (plain dark page).
- **Breadcrumbs:** `Loader.crumb()`, if present, is called:
  - before IV Stop / InitPlayer / ShowImage / ClearScreen, Player Play / Stop and IME load / create;
  - on every screen change, with DOM / img counts;
  - every 20th key, with the image queue stats.

### 0.5.25 (BUILT, green): self-update shell, gallery with open movies
- **Self-update** (docs/self-update.md):
  - the release `index.html` loads `shell.js` (`shell/shell.js`, hand-written ES3, ~6 KB);
  - it runs the bundled `app.js` or a newer copy from `{server}/SamsungMapleFin/App/` (manifest.json, 3 s timeout, `minShell`, `bad` list in update.json for versions that never reported "booted");
  - the app calls `SamsungMapleFinShell.booted()` after 20 s;
  - `tools/manifest.mjs` writes `dist*/manifest.json` + the stamped `shell.js`;
  - smoke: `smoke/shell.js` (no server / newer remote / crash → bad / minShell).
- **One-time hint** after login when the server plugin is missing (own string `pluginHint` + the repository URL).
- **Server screen:**
  - the example is `http://192.168.1.10:8096` (the jellyfin-web https help text is gone);
  - the prefill is `http://<TV subnet>.`; https input → own string `httpsUnsupported`;
  - discovery: host names (jellyfin, jellyfin.lan, jellyfin.home, jellyfin.localdomain, media, nas) on 8096 + 8920, then the TV's neighbours and the typical ranges (.1-30, .100-130, .200-254), then the rest, then 8920 on the typical ones; progress n / total.
- **Language picker:** live switch; the player's thumbnail pool is reset on a UI rebuild (other DOM singletons checked: they look elements up by id or rebuild per uiGen).
- **Deterministic smoke check** for the backdrop serialization (no real-clock dependency).
- **Gallery:**
  - Blender open movies (posters / stills from Wikimedia Commons, CC BY 2.5 / 3.0 / 4.0, `gallery/media/CREDITS.md`) at the exact requested sizes, served by the dev middleware;
  - English metadata;
  - the shots use the neutral server `http://jellyfin.local:8096` (Playwright route).
- **Track buttons** show "English" for eng (no "EN-GB").

### 0.5.23 (BUILT, green)
- **Login:** the Quick Connect buttons are 3 narrow 186 px pills (`btn-n` / `btn-nf` PNG) inside the 640 px card, labels ellipsized. Every fixed-size button class now has `text-overflow: ellipsis`.
- **Brand:** square brand tile + leaf (brand/logo.svg style) for the header logo, the boot screen (`logo-96`) and the widget icons `public/icon/SMF_{106_87,115_95,85_70,95_78}.png` (→ `dist*/icon/`). `package-widget.mjs` uses them (`WIDGET_ICONS` env), widget name SamsungMapleFin.
- **TS:** strict + noUnusedLocals/Parameters, noImplicitReturns, noFallthroughCasesInSwitch, noImplicitOverride, exactOptionalPropertyTypes. noUncheckedIndexedAccess is skipped (219 errors).
- **ESLint** (`eslint.config.mjs`, `npm run lint`, also in build / build:debug):
  - strictTypeChecked + stylisticTypeChecked;
  - TV bans: getters/setters, measureText, globalAlpha, Map/Set/Symbol/Reflect, for..of, s/u/y regex flags;
  - eslint, typescript-eslint and TypeScript 5.9 live in `tools/lint/` (typescript-eslint does not support TS 7).
- **`check-es3.mjs`:** fails on a statement starting with a regex literal (SM1.6 parser bug).
- **Glyphs:** `tools/wgl4.mjs` = the TV font reference (WGL4; the real `arial.ttf` is not in the firmware dump). `check-i18n` fails on output characters outside it; ✓ ↻ ▶ ◀ ★ were replaced (PNG check / ◄ ►). 29 languages whose script is outside WGL4 are listed in the picker as "(English)" and fall back to English.
- **Language:** a picker overlay (`src/ui/picker.ts`, 10 rows, pages, current value marked); the switch is LIVE (`rebuildUi()` + uiGen: every screen and overlay rebuilds its DOM, then reset to home / login / server).
- **TVMW.GetLanguage() numbers:** mapped via the widget manager's `LANGUAGE_*` enum (WMCommon/Plugin/Define.js; 18 = POL).
- **Overlays above the focus ring** (z 35-38).
- **Screen gallery:**
  - `gallery.html` + `gallery/gallery.ts`: 25 states, fixture XHR, a fake player, the language select;
  - placeholder images from a vite dev middleware (`/fx/...`);
  - `npm run gallery:shots` → `gallery/shots/en/*.png` (Playwright-core with the cached Chromium / Chrome; `CHROME` env).
- **Public-repo cleanup:**
  - `bench/*.js` base URL relative (`window.__benchBase`);
  - smoke uses `http://jellyfin.test:8096` + `bridge.test` set by the scenario itself (no `.env.debug` needed);
  - `smoke-sm16.mjs` reads `SM16_JS` / `SM16_STUBS` / `TV_RUNJS`.

### 0.5.21 (BUILT, green): release vs debug builds, server screen, no bridge for users
- **`npm run build` → `dist/` (RELEASE):**
  - no default server, no bridge;
  - the remote console module is aliased to an empty stub (`src/debug-remote-off.ts`);
  - `check-release.mjs` fails on `/tv/poll`, `/tv/event`, `192.168.20.`, `:8100`;
  - SpiderMonkey 1.6 + libJs.so load test.
- **`npm run build:debug` → `dist-debug/` (DEBUG):**
  - + `src/debug-remote.ts` (bridge /tv/* console);
  - defaults `SERVER` / `BRIDGE` from `.env.debug` (not in `src/`);
  - full smoke scenario.
- `npm run build:all` = both.
- **Stream modes:** auto / plugin / segments only (bridge, hls, hls-bridge, direct removed).
- **Logs:** the in-memory ring buffer (50 lines) is viewable in Settings → Logs.
- **Server screen** (first run without a server, Settings → Change Server, login → Change Server):
  - known servers first;
  - LAN discovery on the TV's /24 (Network plugin GetIP, logged raw), port 8096, 1.5 s timeout, 4 probes in parallel;
  - manual entry on the OSK (prefill `http://192.168.`; `http://` and `:8096` added, trailing slash stripped), validated with `/System/Info/Public`;
  - a known-servers list is persisted; another server = new login.
- **OSK:** the base layout now has `:` and `/`; `_` and `@` moved to the accent layout.
- `package-widget.mjs`: SamsungMapleFin widget id / name; `WIDGET_HOST` from env.
- `README.md` added (install = developer sync + optional server plugin; GPL note for the vendored jellyfin-web translations).
- **SM1.6 parser bug found:** a regex literal starting a statement right after `return ...;` is a syntax error. Those regexes are kept in variables.

### 0.5.20 (BUILT, green): i18n from jellyfin-web + rename to SamsungMapleFin
- **`tools/i18n-sync.mjs`:** jellyfin-web v10.10.7 `src/strings` vendored in `i18n/vendor/` (+ NOTICE, GPL-2.0); `i18n/keys.json` = app key → jellyfin key (76 keys, 0 own strings).
- **Generated files:**
  - `src/i18n-en.ts`: bundled English fallback;
  - `public/i18n/<lang>.js`: all 92 languages; one loaded at runtime before the first screen, with per-key fallback to en-us;
  - `i18n/coverage.txt`.
- **Language:** auto from the widget URL `?lang=` (+ `TVMW.GetLanguage()` logged raw), overridable in Settings (Auto / every language by its native name; applies on the next start, marked ↻).
- **`check-i18n.mjs`:** every `t()` key exists; no Polish literals outside dictionaries (`i18n-allow` for the OSK accent row).
- **UI copy adapted to jellyfin keys:**
  - loading = `…`;
  - busy = `MessagePleaseWait (N s)`;
  - seek status = `→ h:mm:ss …`;
  - hints dropped;
  - burned-in subtitle tracks show "(Transcoding)";
  - "Burn subtitles: No / Auto / Yes";
  - the end time instead of "remaining".
- **Debug texts in English:** play info panel, logs, flags.
- **Rename:**
  - clientName / global `SamsungMapleFin` (alias `MapleFin`);
  - wordmark Samsung·Maple·Fin;
  - new maple-leaf logo;
  - plugin probe `/SamsungMapleFin/Info` (`streamEnv.pluginBase` used for Hls / Trickplay URLs).
- **Known flaky check:** "second backdrop only after the first one finished" occasionally fails on the host SM1.6 (real-clock timing); it passes on rerun and in libJs.so.

### 0.5.19 (BUILT, green): position-first subtitles + subtitle method setting
- **Subtitles parse position-first:**
  - bisect of the raw VTT (about 15 probes) to the cue 8 s before the playback position;
  - that region is parsed first, then forward, then the beginning; a seek into an unparsed part parses there first (`subsFocus`);
  - slices of 10 ms (time checked every 5 cues); slices > 100 ms are logged with details;
  - cue text stored via offsets (no string growth); per-chunk binary search, no array flattening;
  - log: `subs: first cue at position ready in N ms`.
  - libJs.so (qemu): 1800 cues = 46 slices, max 13 ms.
- **"Napisy" setting** (settings overlay, persisted, applies on the next playback start):
  - "tekst w aplikacji" (default): all text formats incl. ass/ssa drawn by the app;
  - "auto": srt/vtt/mov_text drawn by the app, ass/ssa + image subtitles burned in;
  - "wypalane przez serwer": every track burned in.
  - `isTextSub` and the DeviceProfile SubtitleProfiles (built per playback) follow the setting.
  - Track menu: "(tekst)" / "(wypalane)"; the playback info panel shows the mode.
- **Smoke:** position-first + seek parse; the 3 modes (isTextSub + profiles); the setting cycles and is persisted.

### 0.5.18 (BUILT, green): subtitles never block the start, stale backdrop cleared
- **Text subtitles start only when playback runs** (first 'playing' state). A selection that is not a text track (none / burned in) just clears at start.
- **Incremental parser** (`subs.ts`):
  - indexOf walk over the VTT in time-boxed slices (25 ms, then `setTimeout` 20 ms);
  - cues stored as parallel arrays (start ms, end ms, raw text); HTML built only for the cue on screen;
  - `cueIndex()` works on the part parsed so far, and the player re-checks the cue after every slice;
  - a sort runs only if the file is out of order;
  - log: `subs: N cues parsed in M slices, max slice X ms, total T ms`.
- **perf:** `js <label> blocked N ms` when > 200 ms for track selection, play info and subtitle start.
- **Backdrop:** a new hero / details item clears the previous item's ImageViewer picture at once (Stop + ClearScreen; no key-quiet wait, but the min gap applies, and a call in flight first finishes). Details keeps the picture when it already belongs to the item (prefetch cache peek).
- **Smoke:**
  - the VTT is not fetched before playback runs, then fetched and parsed in slices;
  - s1's image is cleared before m1's is loaded.

### 0.5.16 follow-up (green): no full plugin playlist in JS
- **Plugin HLS warm-up:** only when the plugin has `start-sec` (0.1.4: `SmfInfo=1` = ~200 B, tag + first short segment URL). Without it (old plugin, Jellyfin's own `hls` modes) there is no warm-up. `getText()` refuses any `/JellyCast/Hls/` playlist without `SmfInfo=1`.
- **Cheap parsing:** `parsePlaylist` (segments mode, plain Jellyfin) and `firstUri` are single indexOf line walks: no `split`, and no regex over the whole text.
- **Smoke:**
  - plugin start 0: `SmfInfo=1`, then the short first segment, then `Play()`;
  - an end-of-run check that no GET of a plugin `.m3u8` without `SmfInfo=1` happened in the whole scenario.

### 0.5.15 (BUILT, green): async warm-up before the blocking native Play()
- **Warm-up** (plugin / native HLS without ResumePlay, the trimmed resume playlist, and every segments-mode `playAt`, i.e. start + seeks):
  - async playlist fetch (master → variant), then the first segment URL;
  - `waitHeaders()` (net.ts): async GET that resolves at readyState >= 2 and aborts the body;
  - only THEN `Play()`.
- **While waiting:** the busy pill shows "Serwer przygotowuje strumień… (N s)", updated each second. After 90 s an error is shown.
- **BACK / STOP during the warm-up:** aborts the segment XHR, stops the transcode (`ActiveEncodings`) and leaves the player.
- **Logs:**
  - `warmup: playlist N ms, first segment headers N ms (readyState, HTTP)`;
  - `Play() returned in N ms`;
  - `warmup cancelled after N ms`.
- **samsung.ts:**
  - every native Play / ResumePlay / Stop / Pause / Resume / Jump call is timed, with `native X blocked N ms` logged when > 300 ms;
  - `Stop()` is skipped on a player that never started;
  - the restartSafeMs / jumpSafeMs rules are unchanged.
- **Settings panel:** the mode line shows the active mode clearly, e.g. "auto → wtyczka (natywny HLS)" or "segmenty (wymuszony; auto: wtyczka (natywny HLS))".
- **Smoke:**
  - the segment headers are requested before Play;
  - a pending warm-up shows the status and makes no Play;
  - BACK during the warm-up aborts, stops the encoding and never calls Play.

### 0.5.13 follow-up (green)
- **On-screen keyboard** (now the default):
  - the special-key row (Aa / ąę / Spacja / Usuń / Gotowe) was cut off by 4 px at the panel bottom; the keys moved up 6 px;
  - fully usable with arrows: letters, then DOWN to the specials row, then "Gotowe" searches and focus goes to the results.
- **IME guard** (`useIme` stays false): if it is ever re-enabled, `editText` first stops the ImageViewer (Stop + ClearScreen) and starts the IME 5 s later.

### 0.5.11 (BUILT, green)
- **Safety smoke checks** for the coordinator's 0.5.10 delays (`jumpSafeMs` / `restartSafeMs` ON): an OK right after `Play()` makes no JumpForward and no immediate Stop, and logs "restart in" / "unsafe". The deferred restart runs later.
- **Prefetch** (`src/jellyfin/prefetch.ts`):
  - Triggered when focus rests 600 ms on a card (Home / Library / Search). One at a time; the next focus move cancels the pending one.
  - Loads the item, plus for series the seasons and the first unwatched season's episodes, into an LRU of about 10 items.
  - Warms images without DOM changes: the backdrop + poster through an XHR (server resize cache, no decode); the logo through a hidden `Image` whose src is released after load.
  - Details reads through `cachedApi` (renders instantly; in-flight requests are shared) and refreshes in the background when the cache entry is older than 60 s.
  - The player forgets the item on finish (resume position changed).
  - Logs: `prefetch item … in N ms` and `details from cache`.
- **Backings over the video:**
  - the OSD buttons use the opaque `obtn` / `obtn-f` PNGs;
  - the busy pill and the toast are opaque;
  - the bottom OSD gradient ramps to 0.9 by y=70, so titles, status and buttons sit on a strong backing;
  - the info and track panels were already solid.
- **Playback info panel:**
  - Opened from the OSD "Informacje" button; uses the solid panel PNG.
  - Shows method / mode / transcode reasons, source, video, audio, subtitles + method, what the server sends, trimmed start, position / time mode, buffering count + last duration, jump status, TV memory and the server session's TranscodingInfo (every 3 s while open).
  - Only changed lines are repainted.
  - Logged once per start as a `play info` line.

### 0.5.9 (BUILT, green): smoother seek preview, seek commit, arrows-only navigation
- **Seek preview:**
  - The first key renders immediately. Key repeats are coalesced into one render in the next tick (marker + bubble + ghost only); the time labels are not touched while previewing.
  - Perf log: `seek preview marker: js / settled after key`.
- **Thumbnails:**
  - A pool of 12 `<img>` sits in ONE fixed 320x146 box (centred above the bar, no longer following the marker).
  - Showing a thumb is a visibility swap in its own tick (never in the same paint as the marker). Cached thumbs show at once.
  - Uncached ones load after a 150 ms rest, at most 2 in flight, stale loads cancelled.
  - Prefetch: the start area when the preview opens, then the next 2 targets with the accelerated step sizes.
  - Perf log: `thumb N loaded in X ms` / `thumb N shown: js, settled`.
  - All released when leaving the player.
- **Seek commit:**
  - Native jump only FORWARD (checked after 3 s, pos within 20 s).
  - Backward (or once the jump is broken) = Stop first + immediate restart at the target.
  - The status reads "Przewijanie do h:mm:ss…" and the frozen target thumb stays until the first time update at the target.
  - Log lines `seek: native forward / restart (backward) / ...` and `seek: OK -> first frame at the new position N ms`.
- **Arrows only** (colour keys remain shortcuts):
  - Home: header bar Szukaj / Odśwież / Ustawienia (UP from the first row).
  - Library: "Szukaj" button (UP from the first grid row).
  - Player: UP/DOWN with the OSD up focuses the OSD buttons "Audio i napisy" / "Informacje" (LEFT/RIGHT on the bar = seek preview, RETURN back to the bar).
  - The on-screen keyboard has "Usuń" / "Gotowe" keys; password login has an on-screen "Zaloguj" button; the info overlay closes with RETURN; hint texts no longer mention colour keys.

### 0.5.4: seek preview + trickplay (BUILT, green)
- **Seek preview:** LEFT/RIGHT/FF/RW only move a target marker (knob + seek ghost + time bubble); the video keeps playing. The OSD state line reads "OK przewiń • RETURN anuluj".
  - Step size accelerates on quick repeats (presses less than 1.5 s apart):
    - LEFT/RIGHT: 10 s → 30 s from the 4th press → 60 s from the 7th;
    - FF/RW: 60 s → 120 s from the 3rd press → 300 s from the 6th.
  - Digit keys set a preview target too.
  - OK = ONE seek: native Jump (plugin HLS, verified after 7 s, else restart at the target), segment switch, or restart.
  - RETURN cancels; 5 s without keys cancels; STOP still exits.
  - Remote `jump` command: preview + immediate commit.
- **Trickplay:**
  - Needs the plugin feature `trickplay-thumb` plus the item's `Trickplay` field (`api.item` now asks for `Fields=Trickplay`). Items opened from Home rows have no `Trickplay` field, so the player fetches the item once.
  - Uses the smallest width.
  - `/SamsungMapleFin/Trickplay/{id}/{w}/{idx}.jpg?MediaSourceId&w&h&tx&ty&ApiKey` with idx = floor(target ms / Interval), clamped. The sheets are never loaded.
  - The thumb is shown above the marker after the target rests 300 ms. One load in flight (polled via `complete`); the src is released on cancel / commit.
- `stream.ts`: only the `pluginTrickplay` feature flag was added; the coordinator's 0.5.3 start / ResumePlay logic is unchanged.

### Volume OSD (0.5.2 attempt): reverted on request
- The TV's native volume banner stays: VOL+/VOL-/MUTE are unregistered and `SetBannerState(1)` is called, as in 0.5.1.
- The Audio-plugin OSD code was removed. No `src/jellyfin/stream.ts` or player seek changes.

### Firmware emulator: BROKEN (not verified there)
- `run-app.sh` crashes at boot (`CRASH sig=11 pc=43291724`, in libpthread, from `emu_app_main`) before the widget loads.
- The 0.3.1 release zip crashes the same way, so it is not the app.
- Clearing stale SysV IPC objects (no emulator was running) did not help.
- No emulator screenshots of 0.5.x yet.

(Previous 0.3.1 status kept below for reference.)

# SamsungMapleFin status

## 0.3.1: safe / diagnosable build (READY)

- **Release:** the 0.3.1 widget zip (164,598 bytes) + `release/widgetlist.xml`. Not copied to Caddy.
- **Checks:** `npm run build` passes: typecheck, ES3, CSS, SpiderMonkey 1.6 load + boot scenario, and the same two runs in the TV's own libJs.so under qemu (`emu/run-js.sh`; skipped if missing).
- **Safe defaults:**
  - `useImageViewer`=false; the `<object>` is not even in the page.
  - `canvasBackdrop`='off'
  - `imageCacheMB`=8
  - `lazyCanvases`=true (only bg + strip exist permanently)
  - `bootDelayMs`=3000 quiet start
  - `heartbeatMs`=2000
- **Heartbeat** (`hb:` lines in the bridge log): screen | live canvases + MB | image cache count/MB/loading/queued/failed | backdrop state | DOM node count | paints.
- **ImageViewer:** strictly serialized when enabled; every call/event logged as `iv: +N ms ...`.

## Bisect plan for the TV (one step at a time, watch the hb lines)

Set flags with `jc.py eval "SamsungMapleFin.cmd({cmd:'flags', text:'...'})"`. They apply immediately and persist. `lazyCanvases` and `bootDelayMs` need a widget restart.

Undo everything: `text:'reset'`, then restart the widget.

0. **Defaults.** Leave it on Home for 2 min without keys, then navigate slowly for 2 min.
   - If it crashes here, the canvas renderer itself is the suspect. Next:
     - `bootDelayMs=600000` (restart; stays on the boot screen = 2 canvases, no UI) to test bare canvases;
     - then `imageCacheMB=4`.
1. `canvasBackdrop=small`: adds a decoded 640x360 image + overlay per hero item.
2. `imageCacheMB=16`, then `imageCacheMB=25` (the 0.3.0 value).
3. `lazyCanvases=0` + restart: all 5 canvases permanent, as in 0.3.0.
4. `useImageViewer=1` (serialized). First idle on Home, no keys: watch the `iv:` lines (InitPlayer, OnBufferingComplete #1/#2). Then navigate slowly, then quickly.
5. Move towards 0.3.0 behaviour: `ivMinGapMs=0,ivKeyQuietMs=0,ivDoneTimeoutMs=100` (overlapping calls allowed again).

The step where it starts crashing names the cause. The last `hb:` and `iv:` lines before the reset show the memory trend and the last plugin call.
