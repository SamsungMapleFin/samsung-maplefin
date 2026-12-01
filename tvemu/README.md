# tvemu: render tests in the TV's real browser

The app runs in the browser of the 2010 Samsung C-series firmware itself (Maple 5.1 inside `exeDSP`), under
`qemu-arm` user mode on a PC. The TV boot is skipped: `src/appmode.h` patches `exeDSP`'s entry point to
start only the GUI layer and Maple. The OSD is written as frames that the runner turns into PNGs.

```sh
SAMYGO_SECRET=... tvemu/prepare.sh T-VALDEUC-3018.1.exe ~/.cache/tvemu   # once, ~2 s
npm run build && npm run test:tv                                          # ~40 s
```

- `prepare.sh`:
  - decrypts and unpacks the official firmware (rootfs, exe, appdata);
  - builds the guest root (link farms, RFS text links, Liberation/DejaVu fonts as the TV fonts);
  - cross-builds `src/hwshim.so` (clang + lld against the firmware's glibc 2.5).
  
  Nothing of the firmware goes into the repository.
- `run.mjs`:
  - installs `dist/` as the widget, logged in to `fake-jellyfin.mjs` (the gallery fixtures: Blender open movies; images from `gallery/media`);
  - boots Maple and runs `tests.mjs`;
  - writes `tvemu/out/`: `shots/*.png` (what Maple drew), `report.txt`, `js.log` (alerts and Maple's JS errors, which fail a test), `requests.txt`.
- `page/`: emulator-only scripts in the page.
  - Widget, Plugin and TVKeyValue stand-ins.
  - `EmuCtl.js`, the command channel: keys and checks are `c<N>.js` files picked up by a `<script>` poller, because a repeated `file://` XHR never completes in Maple.

Visual regression: every screenshot of `tests.mjs` is compared with `golden/<test>-<shot>.json`, the mean luma of every 8x8 block (masks: the clock, the top-left corner). More than 6 blocks off by more than 12 fails the test and writes `out/diff/<shot>.png` (changed blocks in red). After an intended layout change, rerun with `--update-golden` and commit the new files. A screenshot is taken at least 1.2 s after the last action, once no new frame came for 0.7 s and every image is loaded: the shim writes a frame only after the screen was quiet for 250 ms, so an earlier shot could still show the previous screen.

Found with it:
- Maple's `XMLHttpRequest` never sends `DELETE` or `PUT`.
- `curWidget` must not be touched outside the widget manager.
- Changing only the class of an element whose text stays the same does not re-lay out the text (subtitle size): the text has to go in again.

The player runs on `page/EmuPlayer.js`, a stand-in for the player plugin: it fakes the time updates and shows the item's backdrop where the video would be. Covered: the OSD, Skip Intro, scenes, seeking, the Audio / Subtitles menu. Not covered: real video decoding and the ImageViewer backdrop. The emulator has no such plugins, and a call on a missing plugin `<object>` blocks Maple's JS thread. The player logic is covered by the SpiderMonkey / libJs.so smoke scenario.

Screenshots for the README and the website, from the same real renderer:

```sh
npm run build && node tvemu/run.mjs --tests site-shots --site && tvemu/publish-shots.sh   # docs/gallery/*.png, ../site/img/shots/*.jpg
```

`--site` serves the fake server as `http://jellyfin.local:8096` (an `/etc/hosts` entry in the guest) and keeps Maple's focus box of the key anchor off screen. `tour.mjs` is a read-only screenshot tour of every screen for a visual review, also against a real server: `--settings <app settings.json>`. In that mode `page/EmuGuard.js` answers every request that would change something on the server locally.
