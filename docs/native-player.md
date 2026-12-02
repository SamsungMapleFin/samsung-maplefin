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

## The seek transition (app 0.5.32, `tvemu/seek-transition.mjs`, part of `npm run test:tv`)

1. **OK**, a chapter, Skip Intro or a track change: the target's trickplay frame goes up at once, full
   screen and letterboxed like the video (a dark fill without trickplay). The spinner and the target
   time pill come with it. The subtitles are hidden.
2. The native calls (`Stop`, then `Play`/`ResumePlay`/`Jump`) run in the next task. The test makes
   `Stop()` block for 1.5 s and checks the order: the frame was painted before the block (+211 ms),
   nothing was painted during the block, and the spinner turns while the stream opens.
3. The first time update at the target hides the spinner. The frame fades out in 3 opacity steps
   (80 ms apart) and is removed. On the TV this is a cross-fade into the video.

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
