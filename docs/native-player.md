# Native player and painting: what blocks, what paints

Measured on 2026-12-01 in the firmware's own exeDSP under qemu (`tvemu/`), not on a TV. The goal was a
seek that never looks frozen.

## Painting in Maple 5.1 (`tvemu/research-paint.mjs`)

Every screen update is logged by the shim with a millisecond timestamp (`UPD` lines in `tvemu/out/hw.log`,
always on). The page logs its own timestamps on the same host clock.

| Experiment | Result |
|---|---|
| DOM change, then a 2 s JS block in the same task | Nothing is painted until the task ends (+2057 ms). |
| DOM change, then the block in `setTimeout(d)`, d = 0…200 ms | Painted ~3 ms after the task ended, **before** the block, for every d (timers fire ≥ ~50 ms later). |
| Animated GIF (12 × 80 ms) | Animates on its own (~100 ms steps), but **not** during a JS block; it resumes afterwards. |
| `setInterval(100)` that changes a 48×48 box | Regular steps every ~110 ms, under 1 ms of JS per step. |
| `opacity` on a full-screen element | Supported. Maple writes the element's alpha into the OSD plane, so on the TV the video plane shows through. Each step is one full-screen repaint (~110 ms apart), with ~0 ms of JS. |
| 320 px image scaled to 960×540 with `width`/`height` | Loaded from cache in ~7 ms and painted at +67 ms. |

Consequences:
- Nothing can move while a native call blocks the JS thread: not a GIF, not a timer.
- What is on screen during a block is whatever was painted before it. So set up the screen, end the
  task (`setTimeout(fn, 0)`), and make the native call in the next task.

## The native player (`clsid:SAMSUNG-INFOLINK-PLAYER`, `tvemu/research-player.mjs`)

The real player in the emulator needs `HWSHIM_PLAYER=1`. That fills the globals the skipped TV boot would
create with null devices:
- model/panel info `0x38507a0` (`CPlatformInterface::GetPanelSize`);
- the TDBuilder device table `0x3850824` (`getSystemClockTicks`, …).

The player then opens HLS for real: `HASWR_Connect` and libcurl (HEAD+GET of the playlist, then HEAD+GET of
each segment). There is no decoder, so it never reaches "playing" and sends no events. The firmware's
own log goes to `out/stdout.log` with `TVEMU_STDOUT=1` and `HWSHIM_LINEBUF=1`.

| Call | Time on the JS thread |
|---|---|
| `Play(url)` | **13 ms**. The open (playlist, first segment, probe) runs in the player's own thread (`t_StartPlayThread`). |
| `Stop()` while the stream is still opening (first segment held back 6 s) | **14.6 s**. It waits for the open to finish (the player also retried the playlist). |
| `Stop()` after the open | ~1.1 s (emulated). |

This matches the static analysis of `CPlayer::Play`, `CPlayer::Stop` and `t_StartPlayThread`. The
earlier TV observation "Play() blocks until the first segment" fits a `Stop()` (or `Stop` before `Play`)
on a player whose previous stream was still opening.

Rules in the app:
- Never call `Stop()` on a stream that may still be opening. `restartSafeMs` already enforces this:
  no Stop within 3 s of `Play()`. The warm-up also makes the open short: the segment exists before `Play()`.
- `SetInitialBuffer` was not worth changing. On the TV a 5.5 MB segment arrives in ~0.85 s (~6.6 MB/s,
  traffic capture of 2026-12-01), so the default ~1 MB initial buffer costs ~150 ms.

## The seek transition (app 0.5.35, `tvemu/seek-transition.mjs`, part of `npm run test:tv`)

What goes up on **OK**, a chapter, Skip Intro or a track / quality change is set in Settings -> Media
playback -> "Picture while seeking":

| Setting | Picture | Size (box) | OSD |
|---|---|---|---|
| Video frame (default) | the real frame at the target: `GET /SamsungMapleFin/Frame/{id}.jpg?t=&w=&h=&MediaSourceId=` (plugin feature `frame-jpg`) | the video letterboxed to the full screen: 16:9 -> 960x540, 2.35:1 -> 960x408, 4:3 -> 720x540 | hidden |
| Trickplay | the trickplay thumbnail | native (320x136 / 320x180), above the OSD | visible |
| Backdrop | the item's (series') backdrop, else its poster | 960x540 / 360x540 | hidden |
| None | no picture | - | visible |

The frame falls back to the trickplay thumbnail when the plugin lacks `frame-jpg` or the frame did not
load within 3 s (30 polls), then to nothing.

Common to all modes:
- Every picture is requested at exactly its box size and drawn 1:1 (never scaled).
- It is loaded by a detached `Image` (`preloader()` in `dom.ts`, no paint). For the video frame this
  starts when the seek preview rests on a target for 400 ms (never per held key); the backdrop is
  loaded at the stream start. A loaded picture goes up with its `src` and visibility in one task;
  otherwise the spinner and the pill show and the picture follows once `.complete` (polled; Maple's
  `onload` is unreliable), unless the video got there first.
- The native calls (`Stop`, then `Play`/`ResumePlay`/`Jump`) run in a later task. The test makes
  `Stop()` block for 1.5 s and checks the order: the picture was painted before the block, nothing
  during it, the spinner turns while the stream opens.
- No fade: the picture goes off in one step at the first time update at the target.

**Big pictures (frame, backdrop): the OSD is hidden, not covered.**
1. On OK the OSD, the preview thumbnail and the old subtitle cue go off in the SAME task as the
   picture, the spinner and the pill: one paint (the full screen once). When the picture is not
   loaded yet, the OSD goes off at once and the picture follows.
2. Nothing redraws the OSD while the picture is up: the restart's state changes do not show it
   (`showOsd` only reacts to keys then) and hidden OSD text is not rewritten. A key brings it back.
3. On arrival the picture, the spinner and the pill go off in one task (one paint) and the subtitles
   come back. The OSD stays hidden until the next key.

**Small pictures (trickplay, none): the OSD stays up.** The thumbnail, the spinner and the pill sit in
the free area above the OSD (y 6..286). The OSD's own changes (preview thumbnail off, cue off, bubble /
time / state at the target) run in tasks of their own, so no paint box spans both.

Why: the TV repaints ~0.7 Mpx/s on the JS thread. The 0.5.32/0.5.33 transition showed a 320 px
thumbnail scaled to 960x540 over an opaque full-screen fill and faded it out in 3 opacity steps: about
5 full-screen repaints (~2.6 Mpx, ~4-5 s), longer than the seek itself. And **Maple paints one bounding
box per task and redraws everything a repainted box overlaps**: a picture under a visible OSD, or a
picture change in the same task as an OSD text change, made the TV visibly clear and redraw the whole
OSD (the flicker). 0.5.34 kept every picture above the OSD; that looked odd for a video frame, so a big
picture is full screen again, and the OSD is simply not there to be redrawn: 2 full-screen paints per
seek (show, hide), nothing in between but the spinner and the pill. `tvemu/repaint-budget.mjs` checks
both kinds (big: 2 paints over the picture, nothing big between them, the OSD not back by itself;
small: no full-screen paint, none spanning the picture area and the OSD).

With the server plugin, a seek stays in the running session (0.5.31) and never uses the native
forward jump. On the TV (log of 2026-12-01), such a jump did not arrive within 3 s and was restarted anyway.

## UI moves for comparison (`tvemu/research-ui.mjs`)

Time from the key to the screen updates in the emulated Maple. qemu is not the TV's CPU, so compare
moves with each other.

| Move | Key handler JS | Paint after the key |
|---|---|---|
| Settings: open | 9 ms | +59..+156 ms (2 updates) |
| Settings: into a section / back to the list | 6-8 ms | +51..+110 ms (1-2 updates) |
| Settings: row up / down | 3 ms | +28 ms |
| Drop-down: open / move / cancel | 1-7 ms | +33..+127 ms |
| Subtitle size (sample redrawn) | 22-27 ms | +84..+94 ms |
| Home: next row | 9 ms | +35 ms, hero backdrop at +811 ms (the 700 ms rest, by design) |

The section transitions are a single paint, with no visible intermediate state, so no animation is
needed there. The slow transition was the seek, which waits for the server and the native player.

## Holding LEFT/RIGHT in the seek preview (`tvemu/research-hold.mjs`, `tvemu/research-hold2.mjs`)

Repainted areas per key repeat, measured from the shim's `UPD` lines:

| | Before | After |
|---|---|---|
| Marker (knob + time bubble) | 0,290 ~800-960×203 | 0,442 ~800-960×51 |
| Thumbnail swap / prefetch | 0,0 640×445 (each prefetch) | 320,298 320×136 |

Maple quirks behind it (probed one change per task):
- A `src` change on an `<img>` without `width`/`height` attributes repaints from (0,0) to the image's
  box, hidden or not. With the attributes, only the box is repainted. A detached `new Image()` repaints
  nothing.
- A move by `left` alone is not repainted at all until something else changes. A move with `left` and
  `top` (the `move()` helper) repaints from the PARENT's origin to the element. So movable elements
  now sit in a parent strip that is only as tall as they are (`p-mk`).
- Width changes repaint only the changed part (the ghost bar: 30×7).

The plugin's trickplay thumbnails are not the bottleneck: ~2 ms each, ~100 ms for the first one of a
new tile sheet (real server, 2026-12-02).
