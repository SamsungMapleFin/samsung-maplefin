# Self-update through the server plugin

Users sync the widget (developer mode) **once**. Afterwards the TV runs the newest app version
that the SamsungMapleFin Jellyfin plugin serves; the copy bundled in the widget is the fallback.

The plugin (0.3.0+) gets new app versions by itself: it reads the `app.json` asset of the newest GitHub
release (written and signed by `tools/app-json.mjs` in `release.yml`) and serves the zip once its
signatures verify with keys built into the plugin: ECDSA P-384 always, and the post-quantum
ML-DSA-65 wherever the server can check it (OpenSSL 3.5+); two different kinds of mathematics, so a
forger has to break both. So an app release reaches the TVs
without a plugin release or a Jellyfin restart.

## Widget layout (release build, `dist/`)

| File | Role |
|---|---|
| `index.html` | loads Samsung's Common API scripts and `shell.js` (no app code) |
| `shell.js` | the **shell**: hand-written ES3, ~6 KB, never updated remotely (`SamsungMapleFinShell.version` = shell version) |
| `app.js`, `app.css`, `img/`, `i18n/`, `icon/` | the bundled app copy (fallback) |
| `manifest.json` | the manifest of this build (see below) |

The plugin embeds the same `dist/` files (except `index.html`, `shell.js`, `icon/`, `config.xml`)
as resources and serves them.

## Plugin endpoints

All plain HTTP on the Jellyfin port, no authentication (they are public app files):

- `GET /SamsungMapleFin/App/manifest.json`
- `GET /SamsungMapleFin/App/<path>` for every `<path>` listed in `files` (e.g. `app.js`, `app.css`,
  `img/logo.png`, `i18n/pl.js`). Content types: `.js` `application/javascript`, `.css` `text/css`,
  `.png` `image/png`, `.json` `application/json`. Query strings (`?v=0.5.25`) must be ignored.
- Caching: `Cache-Control: no-cache` for `manifest.json`; `max-age` is fine for the others (the shell
  adds `?v=<version>`).

## manifest.json

Written by `tools/manifest.mjs` after `vite build`:

```json
{
  "name": "SamsungMapleFin",
  "version": "0.5.25",
  "minShell": 1,
  "files": {
    "app.js": { "size": 262144, "sha1": "…" },
    "app.css": { "size": 9000, "sha1": "…" },
    "img/logo.png": { "size": 1200, "sha1": "…" },
    "i18n/pl.js": { "size": 3100, "sha1": "…" }
  }
}
```

- `version`: the app version (`src/config.ts`), compared numerically per dot-separated part.
- `minShell`: the lowest shell version this app version works with. The shell skips the update when
  `minShell` > its own version (a widget re-sync is then needed for that update).
- `files`: every remote file with size and SHA-1. Informational for the plugin and for tests; the TV
  does not verify hashes.

## What the shell does (shell/shell.js)

1. Reads the server address from the app's settings file (`<widget id>/settings.json`, key `settings`, or `jellycast`
   as written by app versions up to 0.5.29 → `server`). No server yet (first run) → run the bundled copy.
2. Reads `<widget id>/update.json` = `{"pending":"", "lastGood":"", "bad":[...]}`.
   If `pending` is set, the previous run loaded that remote version and it never reported "booted":
   it is added to `bad` (never loaded again) and the bundled copy runs.
3. `GET {server}/SamsungMapleFin/App/manifest.json` (async, 3 s timeout). The remote version is used
   when `version` > the bundled version, `minShell` <= the shell version, and it is not in `bad`.
   Otherwise, or on any error or timeout, the bundled copy is used.
4. Remote: writes `pending=<version>`, then adds `{base}app.css?v=…` and `{base}app.js?v=…`.
   The app derives its asset base from the `app.js` URL, so `img/` and `i18n/` come from the server too.
   If the script does not define `SamsungMapleFin` within 20 s, the version goes to `bad` and the
   bundled copy runs.
5. The app calls `SamsungMapleFinShell.booted()` 20 s after its boot; the shell then clears `pending`
   and stores `lastGood`.

Settings → Version shows `(server; widget <bundled version>)` when the remote copy runs.

The app's own `shutdown()` / `onunload` rules (stop the Player and the ImageViewer before the page
goes away) are unchanged.
