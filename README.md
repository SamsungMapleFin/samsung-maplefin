<p align="center">
  <img src="docs/logo.png" alt="SamsungMapleFin" width="128" height="128">
</p>

<h1 align="center">SamsungMapleFin</h1>

<p align="center">
  A Jellyfin client for 2010 Samsung Smart TVs (Internet@TV, "Maple" browser).<br>
  Your 15-year-old TV, your own media server, a modern-looking UI.
</p>

<p align="center">
  <a href="https://github.com/SamsungMapleFin/samsung-maplefin/actions/workflows/ci.yml"><img src="https://github.com/SamsungMapleFin/samsung-maplefin/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://github.com/SamsungMapleFin/samsung-maplefin/releases"><img src="https://img.shields.io/github/v/release/SamsungMapleFin/samsung-maplefin?color=00a4dc" alt="Release"></a>
  <img src="https://img.shields.io/badge/TV-Samsung%20C--series%20(2010)-aa5cc3" alt="Samsung C-series 2010">
  <img src="https://img.shields.io/badge/license-GPL--2.0--or--later-555" alt="GPL-2.0-or-later">
</p>

---

The 2010 Samsung TVs can still install "user applications": HTML/JavaScript widgets that run in the TV's
built-in Maple browser (JavaScript 1.6, CSS 2.1, 960x540, a few MB of memory). SamsungMapleFin is written in
TypeScript and compiled into a single ES3 bundle that runs there, talks to your Jellyfin server and plays
video through the TV's own hardware player.

For the smoothest playback, also install the
**[SamsungMapleFin server plugin](https://github.com/SamsungMapleFin/jellyfin-plugin-samsungmaplefin)** on
your Jellyfin server.

## Screenshots

| | |
|---|---|
| ![Home](docs/gallery/home.png) | ![Movie details](docs/gallery/details-movie.png) |
| Home: hero and Continue Watching | Movie details |
| ![Series and episodes](docs/gallery/details-series-episodes.png) | ![Library](docs/gallery/library.png) |
| Series: play the next episode, seasons and episodes | Library |
| ![Seek preview](docs/gallery/player-seek-preview.png) | ![Audio and subtitles](docs/gallery/player-track-menu.png) |
| Player: seek preview and subtitles | Audio and subtitle selection |
| ![Search](docs/gallery/search-results.png) | ![Server selection](docs/gallery/server.png) |
| Search | Server selection on first start |
| ![Skip intro](docs/gallery/player-skip-intro.png) | ![Player controls](docs/gallery/player-osd.png) |
| Skip intro, recap, credits and commercials | Player controls: playback, audio, subtitles, scenes, quality, info |
| ![Next episode](docs/gallery/player-next-episode.png) | ![Quality during playback](docs/gallery/player-quality.png) |
| Previous / next episode from the player | Change the quality during playback |
| ![Settings](docs/gallery/settings.png) | ![Settings: media playback](docs/gallery/settings-playback.png) |
| Settings | Settings: media playback |

Rendered by the TV's own browser: Maple 5.1 from the 2010 C-series firmware, run in the emulator
([`tvemu/`](tvemu/README.md), `node tvemu/run.mjs --tests site-shots --site`) with demo data. The
video area shows a still, the TV fonts are their metric-compatible Liberation stand-ins. Images from the
Blender Foundation / Blender Studio open movies (Sintel, Big Buck Bunny, Tears of Steel, Elephants Dream,
Cosmos Laundromat, Spring, Sprite Fright, Coffee Run) under CC BY 2.5/3.0/4.0; see
[`gallery/media/CREDITS.md`](gallery/media/CREDITS.md). Titles and descriptions are made up for the gallery.

## Features

- **Sign in** with Quick Connect or user name + password (pick one of the server's users from a list).
- **Server selection** on first start: known servers, automatic search on the local network (port 8096) or
  manual address entry on the on-screen keyboard; you can switch servers later in Settings.
- **Home** with a hero area (backdrop via the TV's hardware image decoder, title, overview) and rows for
  Continue Watching, Next Up, your libraries (incl. collections and playlists), Favorites and the latest items.
- **Library** grid with **sort** (name, date added, release date, year, rating, date played, random),
  **filter** (unplayed, favorites) and an **A-Z** letter jump; collections, playlists and a person's filmography.
- **Details** for movies, series (seasons, episode pages) and episodes: resume / play from the beginning,
  **watched** and **favorite** toggles (also for a season / series), and a second page with **scenes**
  (chapters), **cast & crew**, **more like this**, **trailers** and **special features**.
- **Search** for movies, series, episodes, collections and people.
- **Playback** through the TV's native player:
  - with the server plugin: one continuous native HLS stream, fast resume, native forward seek;
  - without it: Jellyfin's transcoded segments played one after another ("segments" mode).
- **Skip intro, recap, credits and commercials** (Jellyfin 10.10+ media segments): per type ask ("Skip
  Intro" button, OK skips) or skip by itself; commercials are skipped by default.
- **Watched + next episode**: stopping in the end credits marks the episode watched and opens the next one;
  optionally it starts by itself after a 10 s countdown.
- **Seek preview** with trickplay thumbnails (server plugin + Jellyfin trickplay images), accelerated
  skipping, number keys to jump, and a **scenes** list on the OSD.
- **Audio and subtitle track** selection (remembered per series). Text subtitles (SRT, VTT, ASS/SSA) are
  drawn by the app, with an **offset** (player menu) and **size** / **background** settings with a live
  sample (Settings → Subtitles); image subtitles are burned in by the server. Configurable subtitle method.
- **Video transcoded only when needed**: H.264 the TV decodes (up to level 4.1, 1080p, 30 fps, 8 bit) is
  copied by the server, everything else (HEVC, 10-bit, 50/60 fps, ...) re-encoded. A copied stream that
  still fails on the TV restarts once at the same position with the video encoded, and that file is
  encoded from then on. The picture keeps its aspect ratio (letterboxed). Streaming **quality** limit, optional **5.1 audio** (AC3) for the native HLS.
- **Playback info** panel (video copied or encoded and why, codecs, bitrates, buffering).
- **107 languages**: the UI uses Jellyfin's own translations (jellyfin-web), language picked from the TV or
  chosen in Settings.
- Fully usable with the arrow keys and OK; colour keys work as shortcuts.
- No extra software needed on the network besides your Jellyfin server and, once for installation, any web server.

## Compatibility

| | |
|---|---|
| Tested TV | Samsung **LE37C650** (C-series 2010, Internet@TV, Maple 5.1 browser), firmware T-VALDEUC… |
| Likely to work | other 2010 Samsung C-series TVs / Blu-ray players with Internet@TV (LCD, LED, plasma) |
| Not supported | 2011+ models (Smart Hub, newer SDKs: they need a different packaging) and pre-2010 models |
| Jellyfin server | current releases, reachable over plain **http** on your LAN (e.g. `http://<jellyfin-host>:8096`) |
| Server plugin | optional, recommended; see the [plugin repo](https://github.com/SamsungMapleFin/jellyfin-plugin-samsungmaplefin) for supported Jellyfin versions |

Reports for other models are welcome: please open an issue with the model number, the firmware version
(Menu → Support → Software Upgrade) and what works.

## Installation on the TV

The 2010 firmware cannot install apps from USB. It installs "user applications" with the developer
account `develop` and *User Application Synchronization*, which downloads `http://<IP>/widgetlist.xml`
and the app zip named in it. A **public install server** at **`49.13.208.121`** always serves the latest
release, so all you need is the TV.

### 1. Log in as `develop` on the TV

The login is opened with the **red (A)** button. Many C-series remotes have no coloured A/B/C/D
buttons; see [No red button on your remote?](#no-red-button-on-your-remote) below.

1. Press **Internet@TV** on the remote.
2. Press the **red (A)** button to open the login.
3. **If there is no `develop` account yet, create it:** choose **Create Account**, enter the user name
   **`develop`** and a PIN of your choice (any 4 digits; you set it here and need it to log in). Only one
   `develop` account is needed; it stays on the TV for later updates.
   **If it already exists, just log in.**
4. Log in: red button → select `develop` → enter the PIN.

#### No red button on your remote?

- **Send the key over the network** from a computer in the same network with `tools/tvkey.py` from this
  repository (Python 3, no dependencies). It speaks the legacy Samsung remote protocol (TCP port 55000):

  ```sh
  export TV_IP=192.0.2.20          # your TV's address (Menu → Network → Network Status)
  export MY_IP=192.0.2.10          # this computer's address (shown on the TV)
  python3 tools/tvkey.py KEY_RED   # or: python3 tools/tvkey.py <tv-ip> KEY_RED
  ```

  The first time, the TV asks whether to allow the new remote device: **accept** it (with the
  physical remote), then run the command again. Other keys work the same way (`KEY_GREEN`, `KEY_ENTER`,
  `KEY_RETURN`, ...).
- **Use a smartphone remote app** that supports the 2010 Samsung TVs (legacy network remote on port 55000)
  and has colour keys, or **any universal remote** with colour keys programmed for Samsung TVs.

### 2. Synchronize

1. Still in Internet@TV, open **Settings** (Tools button or the settings item at the bottom of the screen).
2. Go to **Developer** → **IP Address setup** and enter **`49.13.208.121`**.
3. Choose **Synchronize user applications** (*User Application Synchronization*). The TV downloads and
   installs the app; a progress bar is shown.
4. Leave the menu. **SamsungMapleFin** now appears in the Internet@TV widget list (with a "user" marker).

That's it. You need this only once: afterwards the app updates itself through the
[server plugin](#4-recommended-the-server-plugin) (see [How updates work](#how-updates-work)).

> The install server is community-hosted and refreshes from the GitHub releases every 30 minutes. It uses
> plain HTTP because the 2010 firmware hard-codes `http://<IP>/widgetlist.xml` on port 80 (no HTTPS, no
> host names). It only serves the public release files; the TV sends it nothing but these two requests.

### 3. First start

1. Start SamsungMapleFin from the widget list.
2. **Choose your server:** pick it from the list found on your network, or enter its address
   (`192.168.1.20` becomes `http://192.168.1.20:8096`).
3. **Sign in** with Quick Connect (approve the code in another Jellyfin app: Settings → Quick Connect) or with
   user name and password.

### 4. Recommended: the server plugin

Without the plugin the app plays Jellyfin's transcoded segments one after another, which works everywhere
but leaves a **short gap every 30 seconds** and makes seeking slower. The
[SamsungMapleFin Jellyfin plugin](https://github.com/SamsungMapleFin/jellyfin-plugin-samsungmaplefin)
adapts Jellyfin's HLS stream to what the 2010 player understands; the app detects it automatically
(Settings shows the active stream mode) and switches to one continuous stream with native seeking and
trickplay thumbnails. It only adds its own endpoints and does not change anything for other clients.

### Alternatives: serve the app from your own computer

Use one of these if you prefer not to use the public server or the TV cannot reach the internet. Enter
your computer's LAN address in step 2 instead of 49.13.208.121.

#### (a) Install server with Docker (stays up, follows new releases)

The same server as the public one ([`install-server/`](install-server/)), on your LAN:

```sh
git clone https://github.com/SamsungMapleFin/samsung-maplefin && cd samsung-maplefin
docker build -t samsungmaplefin-install install-server
docker run -d -p 80:80 -e PUBLIC_IP=<your-PC-LAN-IP> samsungmaplefin-install
```

#### (b) One-shot helper: `tools/serve-widget.py`

Serves the latest release from your computer until you stop it (Python 3, no dependencies). It prints
your computer's address (enter that on the TV instead of 49.13.208.121) and shows when the TV has
downloaded the app.

```sh
curl -LO https://raw.githubusercontent.com/SamsungMapleFin/samsung-maplefin/main/tools/serve-widget.py
sudo python3 serve-widget.py          # Windows: run as administrator, without sudo
```

Or with Docker (host network, so the TV reaches port 80 of this computer):

```sh
docker run --rm -it --network host python:3-alpine sh -c \
  "wget -qO- https://raw.githubusercontent.com/SamsungMapleFin/samsung-maplefin/main/tools/serve-widget.py | python3 -"
```

Options: `--version v0.5.24` (a specific release), `--zip <file>` (a local zip),
`--from-jellyfin http://<jellyfin-host>:8096` (the app shipped by the server plugin), `--ip <address>`.
Keep it running until the TV has installed the app (step 2), then stop it with Ctrl+C.

#### (c) Any web server

<details>
<summary><b>Show the manual setup</b></summary>


The TV requests `http://<web-server>/widgetlist.xml` on **port 80** and then downloads the zip from the URL
in that file. Create this layout:

```
www/
├── widgetlist.xml
└── Widgets/
    └── SamsungMapleFin_0.5.25_Europe_20261128.zip
```

`widgetlist.xml` must name the exact zip file, its size in bytes and the address of your web server (the
release file has `YOUR-WEB-SERVER` as a placeholder):

```xml
<?xml version="1.0" encoding="UTF-8"?>
<rsp stat="ok">
<list>
<widget id="SamsungMapleFin">
<title>SamsungMapleFin</title>
<compression type="zip" size="293411"/>
<description/>
<download>http://192.0.2.10/Widgets/SamsungMapleFin_0.5.25_Europe_20261128.zip</download>
</widget>
</list>
</rsp>
```

(`192.0.2.10` stands for your computer's LAN address; `size` is the zip size, e.g. `stat -c %s <zip>`.)

Any web server works. The quickest is Python:

```sh
cd www
sudo python3 -m http.server 80        # port 80 is required; stop it with Ctrl+C after the installation
```

Check from another device that `http://<your-ip>/widgetlist.xml` opens.

Download `SamsungMapleFin_<version>_Europe_<date>.zip` and `widgetlist.xml` from the
[latest release](https://github.com/SamsungMapleFin/samsung-maplefin/releases/latest) for this.
</details>

## How updates work

```
 GitHub releases ──► plugin repository ──────► Jellyfin server ──────────► TV
 (app + plugin)      samsungmaplefin.github.io  Dashboard → Plugins        SamsungMapleFin app
                     /manifest.json             (update / auto-update)     loads the newest app
                     one build per Jellyfin     plugin serves the app at   from the plugin on start
                     version                    /SamsungMapleFin/App/*     (bundled copy = fallback)
```

| Part | How it is updated |
|---|---|
| **TV app** | Installed **once** with the developer sync. Afterwards it updates itself from the server plugin: on start it checks `/SamsungMapleFin/App/manifest.json` and loads a newer app from there; if the new version fails to start, the copy built into the widget runs and that version is not tried again (since app 0.5.25 with plugin 0.2.4; [`docs/self-update.md`](docs/self-update.md)). Without the plugin, updating means synchronizing again (the install server always has the latest release). |
| **Server plugin** | Installed from the repository URL; new versions appear in Jellyfin under Dashboard → Plugins (installed automatically when auto-update is on). A new **app version needs no new plugin version**: the plugin (0.3.0+) downloads each app release itself (at server start and every 6 hours, or *Check now* on the plugin page), but only a zip signed by this repository's CI (`app.json` release asset: ECDSA P-384 plus the post-quantum ML-DSA-65). New plugin versions come with plugin changes and automatically with a new stable Jellyfin (daily check; one build per Jellyfin version, Jellyfin picks the matching one). |
| **Translations** | Synced weekly from jellyfin-web (92 languages, English fallback per string); a change produces a new app release. |

| Jellyfin server | Plugin build installed by Jellyfin |
|---|---|
| 12.4 and newer stable | `x.y.z.0` (built against the Jellyfin NuGet packages) |
| 13.0 unstable (nightly) | `x.y.z.1` (built against the unstable server) |

Where to see the versions: the app version under **Settings** on the TV (with "server" when the app
runs from the plugin), the plugin version in Jellyfin under **Dashboard → Plugins**, and both in
`http://<jellyfin-host>:8096/SamsungMapleFin/Info` (`Version`, `AppVersion`).

## Troubleshooting

<details>
<summary><b>The TV does not find the app when synchronizing</b></summary>

- With the public install server: check the IP (`49.13.208.121`) and that the TV has internet access
  (Internet@TV shows its content). `http://49.13.208.121/widgetlist.xml` should open in any browser.
- With your own server: it must answer on port 80, `http://<ip>/widgetlist.xml` (no port in the IP setting).
- The `<download>` URL must be reachable from the TV and point to the exact zip name; `size` must match.
- You must be logged in as `develop` in Internet@TV.
- Some firewalls block port 80 by default (e.g. `ufw allow 80/tcp`).
</details>

<details>
<summary><b>The TV restarts or freezes</b></summary>

The 2010 firmware resets the whole TV on some media plugin misuse; the app avoids the known cases. Practical rules:

- Do not synchronize, delete or update the widget while a video is playing; stop playback and exit the app first.
- If the TV hangs (no reaction to the remote for a minute), power-cycle it: switch it off at the mains and
  back on after ~10 seconds.
- To restart the app, exit with **EXIT** (or RETURN on the home screen) and start it again.
</details>

<details>
<summary><b>Server not found / cannot connect</b></summary>

- Use the server's plain `http://` LAN address and port (default `8096`). The TV's 2010 TLS stack cannot talk
  to modern HTTPS servers, so reverse-proxy HTTPS addresses do not work.
- The automatic search only scans the TV's own /24 network on port 8096; enter other addresses manually.
- Check *Allow remote connections* / the LAN networks setting in Jellyfin if the server refuses the TV.
</details>

<details>
<summary><b>Playback stutters, has gaps or does not start</b></summary>

- Install the server plugin (see above).
- The TV only decodes H.264 video with AAC/MP3 audio up to 1080p; everything else is transcoded by Jellyfin,
  so the server must be able to transcode in real time (hardware acceleration helps).
- Settings → Logs shows the app's recent log lines; the playback info panel (OSD → Info) shows what the
  server sends and why it transcodes.
</details>

## Building from source

Requirements: Node.js 22+, npm.

```sh
npm ci
npm ci --prefix tools/lint    # ESLint toolchain (separate: typescript-eslint does not support the app's TypeScript yet)
npm run build                 # release build -> dist/
WIDGET_HOST=<web-server-ip> npm run package   # -> release/SamsungMapleFin_<ver>_Europe_<date>.zip + widgetlist.xml
```

| Command | Output | |
|---|---|---|
| `npm run build` | `dist/` | release build: no default server, no remote console. Runs the typecheck, ESLint, the ES3 check, the CSS 2.1 check, the i18n check, the release guard and the SpiderMonkey 1.6 load test |
| `npm run build:debug` | `dist-debug/` | debug build: adds the remote debug console and bakes in the defaults from `.env.debug` (copy `.env.debug.example`); runs the full smoke scenario |
| `npm run build:all` | both | |
| `npm run package` | `release/` | release build + widget zip + `widgetlist.xml` (`WIDGET_HOST` = your web server) |
| `npm run lint` | | ESLint over `src/` |
| `npm run gallery:shots` | `gallery/shots/*.png` | screenshots of every screen in the desktop emulator (Playwright, demo data) |
| `npm run test:tv` | `tvemu/out/` | render tests in the TV's own browser under qemu (needs `tvemu/prepare.sh` once, see below) |
| `npm run dev` | | desktop emulator in a modern browser (Vite) |
| `node tools/i18n-sync.mjs --fetch` | `i18n/vendor/` | refresh the jellyfin-web translations (tag pinned in the script) |

### Smoke tests

`smoke-sm16.mjs` loads the bundle and drives a scripted scenario (login, home, details, playback, seeking,
subtitles, ...) against stubbed TV plugins in two JavaScript engines:

1. **SpiderMonkey 1.6**, the engine generation of the TV, as a desktop shell.
   `.github/ci/build-sm16.sh <dir>` builds it from Mozilla's original `js-1.60` source tarball.
2. **The TV's own engine**: `libJs.so` from the official firmware, run under `qemu-arm-static`
   (skipped when it is not available). `.github/ci/tv-engine/prepare.sh <firmware.exe> <dir>` downloads
   nothing by itself: give it the firmware `.exe` from Samsung's download center (e.g. LE37C650, T-VALDEUC);
   it decrypts the two images, extracts only glibc, libstdc++ and `libJs.so`, cross-compiles a tiny shell
   (`jsrun.c`, needs clang + ld.lld) and writes `<dir>/run-js.sh`. The decryption key is not part of this
   repository: it is the public SamyGO C-series key (`samygo_patcher.py`), passed as `SAMYGO_SECRET`.
   No firmware files are ever committed.

### TV render tests

[`tvemu/`](tvemu/README.md) runs the app in the TV's own browser: the firmware's `exeDSP` with Maple 5.1
under `qemu-arm`, booted straight into the browser (no TV boot), the OSD written as PNG frames.

```sh
SAMYGO_SECRET=<key> tvemu/prepare.sh T-VALDEUC-3018.1.exe ~/.cache/tvemu   # once, from the firmware .exe
npm run build && npm run test:tv                                            # ~75 s
```

The tests drive the app with remote keys against a fake Jellyfin (the gallery's demo data), check the
page, save what Maple drew (`tvemu/out/shots/`) and compare every screenshot with a block fingerprint in
`tvemu/golden/` (`--update-golden` after an intended layout change). Maple's JS errors fail a test. The
README / website screenshots come from the same renderer (`--tests site-shots --site`), and
`--tests tour --settings <file>` takes a read-only screenshot tour of every screen on a real server.

### For developers: debug shell and bridge

Re-synchronizing the widget for every change is slow, so development uses a small **debug shell** widget
(`debug-shell/`) that is installed once and then hot-loads the latest debug build from your computer, plus a
**bridge** (`debug-shell/bridge/bridge.py`) that receives the app's logs and lets you run commands on the TV.

```sh
cp .env.debug.example .env.debug          # SERVER=http://<jellyfin-host>:8096, BRIDGE=http://<dev-server>:8100
npm run build:debug
cp debug-shell/local.env.example debug-shell/local.env   # DEV_HOST=<dev-server>, optional PUBLISH_DIR
debug-shell/build.sh                      # -> debug-shell/out/<zip> + widgetlist.xml (or published to PUBLISH_DIR)
python3 debug-shell/bridge/bridge.py      # port 8100; open http://localhost:8100/monitor
python3 debug-shell/bridge/jc.py eval 'document.title'
```

Install the debug shell like the normal widget. On start it waits for commands from the bridge (ENTER on
the remote starts the bundled app); `tools/tvreload.sh <version>` reloads the TV safely and boots the newest
build from `<dev-server>/dev/`. `tools/tvkey.py <tv-ip> KEY_...` presses remote keys over the network and
`tools/tvdump.py` copies text files from the TV through the console.

### Continuous integration

| Workflow | Trigger | What it does |
|---|---|---|
| `ci.yml` → `build` | push, pull request | `npm ci`, ESLint, release + debug builds with all checks and the SpiderMonkey 1.6 smoke tests (shell built from source and cached), packages the widget and uploads `release/`, `dist/` and `dist-debug/` as an artifact |
| `ci.yml` → `gallery` | push, pull request | `npm run gallery:shots` in headless Chromium, uploads the screenshots as an artifact |
| `ci.yml` → `tv-engine` | push, pull request, manual (optional `firmware_url`) | downloads the official firmware, extracts the TV's JS engine (cached) and runs the smoke tests in it. Runs only when the repository secret `SAMYGO_SECRET` is set; otherwise it is skipped with a notice |
| `ci.yml` → `tv-render` | push, pull request, manual | the TV render tests (`tvemu/`): firmware downloaded like `tv-engine`, the prepared emulator cached, screenshots and diffs uploaded as an artifact. Needs `SAMYGO_SECRET` too |
| `ci.yml` → `tag` + `release` | push to `main` | after every check passed: when `version` in `src/config.ts` has no tag yet, tags `v<version>` and runs `release.yml`. Releasing = bump the version, add a `## <version>` section to `STATUS.md`, push |
| `release.yml` | tag `v<version>`, called by `ci.yml` | checks that the tag matches `version` in `src/config.ts`, builds and packages, creates a GitHub release with the widget zip, a `widgetlist.xml` template, the highlights from the version's `STATUS.md` section and a changelog from the commits since the previous tag. With the secrets `APP_SIGNING_KEY` (PEM, ECDSA P-384) and `APP_SIGNING_KEY_MLDSA` (PEM, ML-DSA-65; public halves in the plugin's `AppUpdater.EcdsaKeys` / `MlDsaKeys`) it adds `app.json` (`tools/app-json.mjs`, on Node 24 for ML-DSA: version, zip name, size, SHA-256, both signatures of the zip), which the server plugins download the release by; without the secret there is no `app.json` and servers keep their current app |
| `i18n-weekly.yml` | weekly, manual | updates the translations to the latest jellyfin-web release; if strings changed, bumps the patch version, commits, tags and runs the release (set a `RELEASE_TOKEN` secret if you want the tag push itself to trigger `release.yml`) |

## Known limitations

- **No HTTPS** to modern servers: the TV's TLS stack is from 2010. Use the server's LAN `http://` address.
- The UI is **960x540** (the widget resolution of these TVs); video plays at the panel's full resolution.
- There is **no native subtitle API** for streamed video: text subtitles are drawn by the app, image subtitles
  (PGS, VobSub) are burned in by the server (transcode).
- The TV decodes H.264 + AAC/MP3 only; other formats are transcoded by Jellyfin.
- Memory and CPU are very limited: images are loaded in small batches, and very large libraries page slowly.
- Synchronized user applications are tied to the `develop` account mechanism of the firmware.

## Credits

- [Jellyfin](https://jellyfin.org): the free software media system this app is a client for.
- UI translations from [jellyfin-web](https://github.com/jellyfin/jellyfin-web) (GPL-2.0), vendored in
  `i18n/vendor/` (see `i18n/vendor/NOTICE`); thanks to all Jellyfin translators.
- Widget icons: the Jellyfin logo, © the Jellyfin project.
- Bundled polyfills: [es5-shim](https://github.com/es-shims/es5-shim) (MIT), [JSON 3](https://github.com/bestiejs/json3)
  (MIT), [promise-polyfill](https://github.com/taylorhakes/promise-polyfill) (MIT).

SamsungMapleFin is an independent project, not affiliated with Samsung or the Jellyfin project.

## License

[GPL-2.0-or-later](LICENSE).
