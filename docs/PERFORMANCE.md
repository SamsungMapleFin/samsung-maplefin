# SamsungMapleFin rendering performance on the Samsung LE37C650 (Maple 5.1)

The TV draws the page with Maple 5.1. What makes the app feel slow is almost never JavaScript: the key handlers
take 1–30 ms. The time goes into **repainting**. Maple repaints the dirty bounding box of each update at about
**0.7 Mpx/s** on the TV, so a full screen (960x540 = 518 kpx) takes about 0.75 s. The repainted *area* per key is
the number to watch.

## Maple quirks behind the repaints (emulated Maple, `tvemu/research-img*.mjs`)

Every screen update is logged by the emulator shim (`UPD <ms> <screen> x,y wxh` in `hw.log`):

1. **A newly inserted box is invalidated at its parent-relative coordinates as if they were screen
   coordinates**, plus its real box and the container's box. So an `innerHTML` rebuild of a container at
   (0,256) with children at relative (40,100) repaints `0,100 960x440` instead of `0,256 960x284`. Any child
   at (0,0) of its parent (a card's image, mask or badge) or inline markup in new text (`<br>`, `<span>`)
   pulls the box to the **screen origin**. Text or class changes in *existing* elements repaint only their box.
2. **An `<img>` without width/height that gets its `src` later** (or `src = ''`) repaints from the screen
   origin to the image's corner. One 208x117 card image repainted `0,0 508x406` (206 kpx) instead of 24 kpx.
   With width/height attributes, or as a CSS background of a fixed box, only the box is repainted.
3. **Moving an element** (left/top) repaints from its parent's origin to the element. Keep moved things in a
   tight parent (the player's seek marker strip `p-mk`).
4. **A PNG first used when an overlay opens** is decoded after the overlay's text was painted: the panel shows
   its text on a see-through background for a frame, then repaints. PNGs that are already loaded paint at once.
5. Maple paints only between JS tasks; nothing animates during a JS block (`docs/native-player.md`).
6. **One bounding box per task.** The changes of one JS task are painted as their union (measured: spinner +
   pill + OSD text in one task -> `0,240 960x277`): a change above the
   OSD and a text change inside it in the same task repaint everything between them, and the TV visibly
   redraws the OSD. Keep such changes in separate tasks (`setTimeout(fn, 0)`), e.g. the seek transition
   (`docs/native-player.md`).

## Measured: before / after (emulated Maple, painted kpx per key, `tvemu/research-perf.mjs`)

qemu is not the TV CPU: compare moves with each other. On the TV, divide kpx by about 700 to get seconds.
"Before" is HEAD at the start of the review (0.5.32). "After" is this working tree.

| Move | before kpx | after kpx | cause before |
|---|---:|---:|---|
| Home: row change (DOWN / UP) | 1163–2641 | 520–594 | image loads + releases from the origin (quirk 2), strip rebuild full screen (1) |
| Home: card move (RIGHT / LEFT) | 177–201 | 177–201 | (fine: focus ring + hero after the rest) |
| Home: open details (prefetched) | 1098 | 586 | two full repaints (empty screen, content a task later) |
| Back to Home (from details / library / series) | ~2865 | ~520 | three strip rebuilds (one per refreshed row) + images |
| Details "more" page: open / row change | 1586 / 1163 | 640 / 325 | strip rebuild + images from the origin |
| Library: open details | 1392 | 621 | poster `<img>` from the origin |
| Settings: row move / drop-down move | 110–182 | 62–114 | row inner rebuilt on focus (quirk 1) |
| Settings: open / player info panel open | 858 / 800 | 428 / 282 | panel PNG decoded after the text (quirk 4, two paints); info panel built on first open |
| Player: scene list move | 631 | 578 | check-mark row rebuilt |
| **All 57 measured moves** | **44.6 Mpx** | **17.5 Mpx** | |

The JS time per key stayed between 1 and 33 ms. The most expensive key is opening prefetched details, which now
renders in the key's own task.

Still big, and why:

- **A screen change repaints the screen once (518 kpx).** The whole screen does change.
- **The settings panel builds its page markup on open and on each page** (`info.ts render`, 429–518 kpx).
  It would need the flat treatment of its rows.
- **The first seek-preview step of an item builds the thumbnail pool** (`thOpen`, about 316 kpx once).
- **Hiding the player OSD repaints the full screen.** `p-osd` has nested children at (0,0).

## Primitives (`src/ui/dom.ts`): the only place that touches the DOM the expensive way

There is no virtual DOM. Elements are built once, then only their properties change:

| Primitive | Use |
|---|---|
| `div` / `line` + `setHtml` / `setText` | Fixed box with text. Set only when changed (cached). Dynamic text has no inline child elements. |
| `vis` / `disp` / `setClass` | Show, hide or restyle existing boxes (cached). Focus = class swap. |
| `asset` + `setImg` | App PNG at a fixed width/height. A state change swaps the `src` of the sized `<img>` (box-only repaint). |
| `photo` | Server image: an empty fixed box. A queue (max 3) loads the image with a detached `new Image()`, then it becomes the box's CSS background, at natural size and cropped by the box. `releaseImages` / `setPage` free them. |
| `flatRegion` + `setFlat` | Region rebuilt per data change (Home strip, library/search grid, details "more" page, episode list, poster). A 0x0 anchor at the region's bottom-right corner; all children are direct children at negative offsets. Their relative boxes fall off screen, so a rebuild repaints the children's real boxes plus that corner. Flat markup only: no nested elements, no inline markup (`cardHtml`, `bar()`, episode rows are flat). |
| `move` | Moving a box. Put it in a tight parent (quirk 3). |
| `buildOnce` | A container's skeleton (screen roots, overlays, plugin holders), built once. Nested markup is fine here. |
| `preloadUiPngs`, `preparePlayInfo` | Overlay PNGs decoded at boot. The info panel is built hidden at boot, so the first open is a visibility change. |
| `warmImage` | Prefetch (details poster / logo) into Maple's cache without a JS string copy. |
| `preloader` | One image loaded ahead by a detached `Image` that keeps it until the next `set()`; `ready(url)` polls `.complete`. The seek transition's picture (prefetched while the seek preview rests). |

Also:

- Home refreshes a row only when its content signature changed (`rowSig`).
- Details renders a prefetched item synchronously.
- Settings, drop-down and track-menu rows recolour their value or check mark in place instead of rebuilding the row.

## Lint rules (`npm run lint`, part of `build` / `build:all`)

These are errors outside `dom.ts` / `focusring.ts` (and the desktop-only `emu.ts`, `platform/emulator.ts`,
`bench.ts`). Config is in `eslint.config.mjs`; the local rules are in `tools/lint/maple-rules.mjs`:

- `.src =`, `setAttribute('src', …)`: use `setImg` / `photo`.
- `innerHTML =`: use `setHtml` / `setFlat` / `buildOnce`.
- `style.left` / `style.top` writes: use `move`.
- `document.createElement('img')`, `new Image()`.
- `maple/img-size`: an `<img` in string building without `width=` and `height=`.
- `maple/no-nested-markup`: a `<div>` inside another `<div>` in a string given to `innerHTML` / `setHtml` /
  `setPage` / `setFlat`.

An intended exception: `// eslint-disable-next-line no-restricted-syntax -- <reason>` (e.g. a `<script>`
element's `src`).

## Repaint budget tests (two layers)

**1. Deterministic, no emulator, no clock: the SpiderMonkey / libJs smoke** (`smoke/scenario.js` "DOM budget",
counters in `smoke/tv-stubs.js`).

Per key it counts:
- `innerHTML` writes with markup;
- created elements;
- `src` changes;
- style writes;
- detached image loads.

`sync` is the work done in the handler. `later` is the timers the key armed, run by `__drain()`. Budgets:
- Home card move: 0 markup writes.
- Home row change: 1 region rebuild, plus the hero later.
- Header, library card, details button moves: 0 markup, 0 created elements, ≤ 2 `src` swaps.

**2. Painted area in the firmware's Maple** (`tvemu/repaint-budget.mjs`, the `repaint-budget` test in `npm run test:tv`):

- **What is measured:** the biggest single update rect per move (kpx), compared with a budget (measured value + ~25%). For an overlay open, the total painted area must also fit (drawn in one go).
- **When a move ends:** never after a fixed time. The move is over when no short UI timer is pending in the page (`setTimeout` < 1 s, wrapped) and no update came for 800 ms. If that takes longer than 60 s, the test fails as "did not settle", not as over budget.
- **Why the max rect:** Maple may merge or split updates depending on speed. The budgets cover the worst grouping, e.g. all images of a row in one update.
- **Fixed conditions:** fake server, player clock frozen (`EMU_AT`), OSD auto-hide off.
- **Stability:** the max rects were identical on a normal run and on a run pinned to one CPU core shared with 3 busy loops (Maple boot 2.4 s → 4.0 s).
- **It catches the old behaviour:** run on the 0.5.32 build, it fails on every Home row change (518 kpx > 330) and shows the info panel painted twice.

## How to measure

- `TVEMU=… TVEMU_OUTDIR=… node tvemu/run.mjs --tests research-perf [--dist dir]`: per-move table (JS ms, timers' JS ms, first/last paint, kpx, biggest rects).
- `--tests research-img` / `research-img2`: the quirk experiments above.
- `--only repaint-budget`: the budget test alone.

## Older TV measurements (bench, 0.3.x)

| Operation | Cost on the TV |
|---|---|
| Change a small element (class / left / colour / one text line) | ~0 ms extra; one short text line ~35 ms |
| Repaint area | ~0.7 Mpixel/s; full screen ~760 ms, 640x360 ~470 ms |
| Change a 2-line paragraph (600x120) | ~770 ms |
| 640x360 JPG drawn at 960x540 | ~970 ms (never scale images) |
| `display` toggle of a row container | ~1270 ms |
| `visibility` toggle of a full-screen img | ~1400 ms |
| JS: simple loop | ~0.7 M iterations/s |

The in-app bench is `SamsungMapleFin.cmd({cmd:'bench'})`. Read its results with `{cmd:'benchres'}`. Desktop Chrome settles every test in about 4 ms, so only TV numbers mean anything.
