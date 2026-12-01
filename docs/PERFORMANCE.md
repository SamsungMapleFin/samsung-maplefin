# SamsungMapleFin rendering performance on the Samsung LE37C650 (Maple 5.1)

How the numbers were measured: on the TV, using the scripts in `bench/` and the in-app `SamsungMapleFin.cmd({cmd:'bench'})`. Each number is the time until the next timer tick after a change, because Maple lays out and paints before it runs timers. The timer tick itself is about 52 ms.

## Measured (TV)

### DOM

| Operation | Cost |
|---|---|
| Change a small element (class / left / colour / one text line) | ~0 ms extra; one short text line ~35 ms |
| Resize one card `<img>` | ~20 ms |
| Repaint area | ~0.7 Mpixel/s; full screen ~760 ms, 640x360 ~470 ms |
| Change a 2-line paragraph (600x120) | ~770 ms |
| 640x360 JPG drawn at 960x540 | ~970 ms |
| 8 px alpha PNG stretched to 960x540 | ~1270 ms |
| Swap the backdrop `src` under 3 stretched gradients | ~1410 ms (vs ~770 ms under one native overlay) |
| `display` toggle of a row container | ~1270 ms |
| `visibility` toggle of a full-screen img | ~1400 ms |
| Move a row of 8 card images | ~265 ms (moving 1 card ~0) |
| JS: simple loop | ~0.7 M iterations/s (100k iterations = 142 ms) |
| JS: concatenating 2k strings | ~7 ms |

### Canvas (`fillText`, `measureText`, `drawImage`, `getImageData`, `createLinearGradient`, `save`/`clip`, `globalAlpha` are available)

| Operation | Cost |
|---|---|
| Any change on a 960x540 canvas | ~100 ms over the tick, whatever is drawn |
| Full Home frame (backdrop + overlay + 8 posters + title + paragraph) | 168 ms tick, 42 ms JS |
| 960x200 strip canvas, even 8 posters | ~12 ms over the tick |
| Two canvases updated in the same tick | ~327 ms |
| 240x180 canvas overlapping the full canvas | ~155 ms |

### ImageViewer plugin (`clsid:SAMSUNG-INFOLINK-IMAGEVIEWER`)
- Draws on the hardware video plane under the page.
- Full-screen JPG swap: 200–400 ms, including download and decode.
- `InitPlayer` blocks JS for 100–300 ms.

## Rules (0.3.0, canvas renderer)
1. **The UI is canvas layers, not DOM.** Layers: `bg` 960x540 (backdrop overlay, header, static texts), `strip` (the focused row or focus area), `osd` (player, 960x250), `modal` (side panels), `toast`. The DOM is used only for the canvases, the key anchor and the plugin `<object>`s.
2. **At most one canvas per tick.** `gfx.ts` keeps a dirty flag per layer and repaints the lowest-priority-number layer first (`strip` before `bg`), one layer per timer tick. Jobs that block JS (ImageViewer `InitPlayer`) get a tick of their own.
3. **Focus moves repaint the strip only.** Home row: the strip holds the row title, cards, frame and caption. Library: the strip is the focused grid row. Details: the buttons, or the season tabs plus episode list.
4. **The background changes rarely:**
   - Home hero: after focus has rested 700 ms (any key cancels the pending update).
   - Library title bar: after a 350 ms rest, or in the next tick when its rows changed.
   - Details: once per item.
   - Clock: once a minute.
5. **Backdrops go on the hardware plane** (ImageViewer), under a transparent `bg` canvas with one pre-composited overlay (`ov-full.png`). Changes happen after a rest, in their own tick. If the plugin fails, the image is drawn into the canvas instead. The viewer is hidden before video playback (the two share the plane).
6. **Images are never scaled.**
   - They are drawn 1:1 with `drawNatural` (centre crop). Jellyfin's `fillWidth`/`fillHeight` sometimes returns e.g. 125x180 for 120x180.
   - Assets are generated at their drawn size (`gen-assets.mjs`).
   - The image cache is LRU with a 25 MB decoded budget, max 3 parallel loads, newest first.
7. **Paging, not scrolling.** Leaving the visible window pages by a whole page (`grid.ts`).
8. **Micro-animations only on the strip.** The focus frame slides in 2 frames of 65 ms. The slide is skipped on key repeat (gap < 250 ms) or when paging.
9. **Never use CSS `rgba()` backgrounds** (Maple draws them near-white). Canvas `rgba` fills are fine.

## Expected on the TV (to be confirmed with the `perf` log lines)

| Action | Expected tick | Why |
|---|---|---|
| Home / Library: left / right | ~65 ms | strip only (960x258 / 960x224) |
| Home: row up / down | ~65 ms; then hero ~170 ms + ImageViewer swap after 700 ms rest | strip immediately |
| Library: row change within a page | ~65 ms + ~150 ms (next tick) | strip + background |
| Library: page change | ~65 ms + ~150 ms | |
| Details: button / episode moves | ~65 ms | strip 960x160 / 960x258 |
| Screen change | ~150–300 ms | bg + strip in 2 ticks, plus image loads |
| Player OSD: show / hide / seek | ~20–40 ms | 960x250 canvas |
| Player OSD: time update | once per second while visible | |

## In-app bench
`SamsungMapleFin.cmd({cmd:'bench'})` runs the DOM micro-tests plus canvas tests (full vs strip canvas, two canvases in one tick, `clip()` vs mask PNG for rounded corners, gradient vs PNG, `shadowBlur`, rgba fill, `fillText` with Polish characters). Read the results with `SamsungMapleFin.cmd({cmd:'benchres'})` or the `bench` log lines.

In desktop Chrome every test settles in about 4 ms, so only the TV numbers mean anything.
