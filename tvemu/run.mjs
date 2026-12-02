// TV render tests: the app in the TV's real browser (Maple 5.1 inside the C650 firmware's exeDSP, under
// qemu-arm, see prepare.sh) against the fake Jellyfin (gallery fixtures: Blender open movies).
//   npm run test:tv  [-- --dist dist] [--only name,name] [--tests tests] [--settings FILE] [--lang pl]
// --tests: the test module (tvemu/<name>.mjs, default tests). --settings: a real server instead of the fake
// one: an app settings file ({"settings": "<settings JSON>"}, e.g. a logged-in emulator's), whose server,
// token and user are used (tests get them as their second argument: { server, token, userId, get(path) }).
// Env: TVEMU = the dir made by tvemu/prepare.sh (default ~/.cache/tvemu; parallel runs: one copy each,
// `cp -a ~/.cache/tvemu ~/.cache/tvemu-2`, plus TVEMU_OUTDIR). TVEMU_ENV = extra guest env
// (comma list). HWSHIM_UPDLOG=1 is always on: every screen update with a ms timestamp in out/hw.log.
// Output: tvemu/out/ = shots/<test>-<step>.png (real Maple frames), js.log (alerts + JS errors), hw.log,
// report.txt. Exit code 0 = every test passed and Maple reported no JS error.
import { spawn, execFileSync } from 'node:child_process';
import { cpSync, existsSync, openSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, statSync, renameSync } from 'node:fs';
import { homedir } from 'node:os';
import { deflateSync, inflateSync } from 'node:zlib';
import { startFakeJellyfin } from './fake-jellyfin.mjs';


const HERE = new URL('.', import.meta.url).pathname;
const APP = new URL('..', import.meta.url).pathname;
const args = process.argv.slice(2);
const opt = (n, d) => (args.indexOf(n) >= 0 ? args[args.indexOf(n) + 1] : d);
const TVEMU = process.env.TVEMU || homedir() + '/.cache/tvemu';
const DIST = APP + (opt('--dist', 'dist')).replace(/\/$/, '') + '/';
const ONLY = opt('--only', '') ? opt('--only', '').split(',') : null;
const { TESTS } = await import('./' + opt('--tests', 'tests') + '.mjs');
/** the app's settings in its settings file ('jellycast': app <= 0.5.29) */
const settingsOf = (o) => JSON.parse(o.settings || o.jellycast);
const REAL = opt('--settings', '') ? settingsOf(JSON.parse(readFileSync(opt('--settings', ''), 'utf8'))) : null;
const LANG = opt('--lang', 'en');
// --site: screenshots for the website / README: the fake server on port 8096 under the neutral name
// http://jellyfin.local:8096 (an /etc/hosts entry in the guest), no key-anchor focus box in the corner
const SITE = args.indexOf('--site') >= 0;
// a real server is never written to (EmuGuard.js); --guard tries the guard against the fake one
const GUARD = !!REAL || args.indexOf('--guard') >= 0;
// TVEMU_OUTDIR: a separate output dir, so several runs (each with its own TVEMU copy) can go in parallel
const OUT = (process.env.TVEMU_OUTDIR || HERE + 'out').replace(/\/$/, '') + '/';
process.env.TVEMU_OUTDIR = OUT;
const W = TVEMU + '/root/mtd_rwcommon/widgets';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (!existsSync(TVEMU + '/root/mtd_exe/exeDSP')) {
  console.log('[tv] SKIP: no TV emulator in ' + TVEMU + ' (tvemu/prepare.sh <firmware.exe> ' + TVEMU + ')');
  process.exit(process.env.CI_REQUIRE_TV ? 1 : 0);
}
if (!existsSync(DIST + 'app.js')) {
  console.log('[tv] FAIL: no build in ' + DIST + ' (npm run build)');
  process.exit(1);
}

// ---------------- PNG (frames are raw BGRA dumps of the OSD plane) ----------------
const CRC = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
function crc32(b) {
  let c = -1;
  for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
/** BGRA (alpha = the OSD's own: composited over black like the TV's video plane) -> RGB PNG */
function bgraToPng(raw, w, h) {
  const rows = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    const o = y * (w * 3 + 1);
    for (let x = 0; x < w; x++) {
      const s = (y * w + x) * 4;
      const a = raw[s + 3];
      rows[o + 1 + x * 3] = (raw[s + 2] * a) / 255;
      rows[o + 2 + x * 3] = (raw[s + 1] * a) / 255;
      rows[o + 3 + x * 3] = (raw[s] * a) / 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

// ---------------- visual regression: a block "fingerprint" per screenshot ----------------
// tvemu/golden/<shot>.json = mean luma of every 8x8 block (120x68 = 8160 bytes, base64). A layout change
// (moved / clipped / missing text or boxes) changes many blocks; image noise changes few. The clock and the
// top-left corner (Maple's focus box of the key anchor) are masked. --update-golden rewrites the files.
const GOLDEN = HERE + 'golden/';
const UPDATE_GOLDEN = args.indexOf('--update-golden') >= 0;
const BLK = 8;
const MASKS = [[840, 0, 960, 64], [0, 0, 24, 24]];
/** per screenshot: the settings panel shows the app version (changes with every release) */
const SHOT_MASKS = { 'settings-panel': [[370, 136, 620, 156]], 'seek-transition-frame': [[456, 122, 504, 170]] /* the spinner turns (XF_AREA centre: top 6 + 140 - 24) */ };
const DIFF_LIMIT = 6; // blocks whose luma moved by more than DIFF_LUMA (noise: 0-1 block at 12)
const DIFF_LUMA = 12;

/** our own PNGs (bgraToPng: RGB, 8 bit, filter 0) -> RGB rows */
function readPng(buf) {
  let p = 8;
  let w = 0;
  let h = 0;
  const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p);
    const type = buf.toString('latin1', p + 4, p + 8);
    if (type === 'IHDR') {
      w = buf.readUInt32BE(p + 8);
      h = buf.readUInt32BE(p + 12);
    } else if (type === 'IDAT') idat.push(buf.subarray(p + 8, p + 8 + len));
    p += 12 + len;
  }
  return { w, h, rows: inflateSync(Buffer.concat(idat)) };
}

function fingerprint(png) {
  const { w, h, rows } = readPng(png);
  const bw = Math.ceil(w / BLK);
  const bh = Math.ceil(h / BLK);
  const out = Buffer.alloc(bw * bh);
  for (let by = 0; by < bh; by++) {
    for (let bx = 0; bx < bw; bx++) {
      let sum = 0;
      let n = 0;
      for (let y = by * BLK; y < Math.min(h, by * BLK + BLK); y++) {
        const o = y * (w * 3 + 1) + 1;
        for (let x = bx * BLK; x < Math.min(w, bx * BLK + BLK); x++) {
          const i = o + x * 3;
          sum += rows[i] * 0.299 + rows[i + 1] * 0.587 + rows[i + 2] * 0.114;
          n++;
        }
      }
      out[by * bw + bx] = Math.round(sum / n);
    }
  }
  return { w: bw, h: bh, b: out };
}

function masked(bx, by, name) {
  const x = bx * BLK;
  const y = by * BLK;
  return MASKS.concat(SHOT_MASKS[name] || []).some((m) => x + BLK > m[0] && x < m[2] && y + BLK > m[1] && y < m[3]);
}

/** compares a shot with its golden; returns '' (same / no golden yet) or a failure message */
function checkGolden(name, file) {
  const fp = fingerprint(readFileSync(file));
  const gf = GOLDEN + name + '.json';
  if (UPDATE_GOLDEN || !existsSync(gf)) {
    if (UPDATE_GOLDEN) {
      mkdirSync(GOLDEN, { recursive: true });
      writeFileSync(gf, JSON.stringify({ w: fp.w, h: fp.h, b: fp.b.toString('base64') }) + '\n');
    }
    return '';
  }
  const g = JSON.parse(readFileSync(gf, 'utf8'));
  const gb = Buffer.from(g.b, 'base64');
  if (g.w !== fp.w || g.h !== fp.h) return name + ': size ' + fp.w + 'x' + fp.h + ' blocks, golden ' + g.w + 'x' + g.h;
  const bad = [];
  for (let by = 0; by < fp.h; by++) for (let bx = 0; bx < fp.w; bx++) {
    if (masked(bx, by, name)) continue;
    if (Math.abs(fp.b[by * fp.w + bx] - gb[by * fp.w + bx]) > DIFF_LUMA) bad.push([bx, by]);
  }
  if (bad.length <= DIFF_LIMIT) return '';
  // the frame darkened, changed blocks in red: tvemu/out/diff/<name>.png
  const { w, h, rows } = readPng(readFileSync(file));
  const raw = Buffer.alloc(w * h * 4);
  const hit = new Set(bad.map((b) => b[1] * fp.w + b[0]));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * (w * 3 + 1) + 1 + x * 3;
    const o = (y * w + x) * 4;
    const red = hit.has(Math.floor(y / BLK) * fp.w + Math.floor(x / BLK));
    raw[o] = red ? 0 : rows[i + 2] >> 1;
    raw[o + 1] = red ? 0 : rows[i + 1] >> 1;
    raw[o + 2] = red ? 255 : rows[i] >> 1;
    raw[o + 3] = 255;
  }
  mkdirSync(OUT + 'diff', { recursive: true });
  writeFileSync(OUT + 'diff/' + name + '.png', bgraToPng(raw, w, h));
  return name + ': ' + bad.length + ' blocks differ from the golden (tvemu/out/diff/' + name + '.png; --update-golden if intended)';
}

// ---------------- the emulated TV ----------------
const TV = { proc: null, frames: 0, lastFrame: '', lastFrameAt: 0, lastActionAt: 0, jsPos: 0, js: [], cmdN: 0 };

/** OSD frames: s2 (the app plane) only, converted as they appear */
function pumpFrames() {
  const d = OUT + 'screens/';
  if (!existsSync(d)) return;
  for (const f of readdirSync(d).sort()) {
    const m = /^(\d+)-s(\d)-(\d+)x(\d+)\.bgra$/.exec(f);
    if (!m) continue;
    const w = Number(m[3]);
    const h = Number(m[4]);
    if (m[2] !== '2') {
      rmSync(d + f);
      continue;
    }
    const raw = readFileSync(d + f);
    if (raw.length !== w * h * 4) continue; // still being written: next round
    rmSync(d + f);
    TV.lastFrame = d + m[1] + '.png';
    writeFileSync(TV.lastFrame, bgraToPng(raw, w, h));
    TV.frames++;
    TV.lastFrameAt = Date.now();
  }
}

function pumpJs() {
  const p = OUT + 'js.log';
  if (!existsSync(p)) return;
  const all = readFileSync(p, 'latin1');
  if (all.length <= TV.jsPos) return;
  const add = all.slice(TV.jsPos);
  const cut = add.lastIndexOf('\n');
  if (cut < 0) return;
  TV.jsPos += cut + 1;
  for (const l of add.slice(0, cut).split('\n')) if (l.trim()) TV.js.push(l.trim());
}

async function pump(ms) {
  const t0 = Date.now();
  do {
    pumpFrames();
    pumpJs();
    await sleep(50);
  } while (Date.now() - t0 < ms);
}

function installWidget(server, real) {
  const d = W + '/user/SamsungMapleFin';
  rmSync(d, { recursive: true, force: true });
  mkdirSync(d, { recursive: true });
  cpSync(DIST, d, { recursive: true });
  // no curWidget host object in browser mode (touching it, even with typeof, silently aborts the script)
  for (const f of readdirSync(d)) {
    if (!f.endsWith('.js')) continue;
    writeFileSync(d + '/' + f, readFileSync(d + '/' + f, 'utf8').replace(/curWidget\.id/g, '"SamsungMapleFin"'));
  }
  const api = W + '/emu-api';
  rmSync(api, { recursive: true, force: true });
  mkdirSync(api + '/ctl', { recursive: true });
  writeFileSync(api + '/ctl/cmd.js', '// no command yet\n');
  for (const f of readdirSync(HERE + 'page')) cpSync(HERE + 'page/' + f, api + '/' + f);
  writeFileSync(api + '/blocked.json', '{}');
  const E = 'file:///mtd_down/widgets/emu-api/';
  let html = readFileSync(d + '/index.html', 'utf8')
    .replace('$MANAGER_WIDGET/Common/API/Widget.js', E + 'EmuWidget.js')
    .replace('$MANAGER_WIDGET/Common/API/TVKeyValue.js', E + 'EmuTVKeyValue.js')
    .replace('$MANAGER_WIDGET/Common/API/Plugin.js', E + 'EmuPlugin.js')
    .replace('<script type="text/javascript" src="shell.js"></script>', (GUARD ? '<script type="text/javascript" src="' + E + 'EmuGuard.js"></script>' : '') + '$&<script type="text/javascript" src="' + E + 'EmuCtl.js"></script>');
  // the native player <object> crashes exeDSP on Play() (no multimedia in the emulator): a plain element +
  // EmuPlayer.js (fake time updates) instead, right after it so it exists when the app boots
  const playerTag = /<object id="pluginPlayer"[^>]*><\/object>/;
  if (!playerTag.test(html)) throw new Error('index.html: no pluginPlayer object');
  html = html.replace(playerTag, '<div id="pluginPlayer" style="position:absolute;left:0px;top:0px;width:960px;height:540px"></div><script type="text/javascript" src="' + E + 'EmuPlayer.js"></script>');
  if (html.indexOf('EmuCtl.js') < 0 || html.indexOf('$MANAGER_WIDGET') >= 0) throw new Error('index.html: unexpected script tags');
  // emulator keys do not go through the anchor: off screen, Maple's focus box around it is not in the shots
  if (SITE) html = html.replace('</head>', '<style type="text/css">#anchor { left: -60px; top: -60px; }</style></head>');
  writeFileSync(d + '/index-emu.html', html);
  // logged in to the fake server; no ImageViewer: the emulator has no such plugin and the first call on
  // its <object> blocks Maple's JS thread for good
  const c = TVEMU + '/root/mtd_rwcommon/common/SamsungMapleFin';
  rmSync(c, { recursive: true, force: true });
  mkdirSync(c, { recursive: true });
  const s = real
    ? { server: real.server, token: real.token, userId: real.userId, userName: real.userName, deviceId: real.deviceId || 'TVEMU', streamMode: 'auto', lang: LANG, servers: [real.server], pluginHint: true }
    : { server: server, token: 'tok', userId: 'u1', userName: 'Tester', deviceId: 'TVEMU', streamMode: 'auto', lang: LANG, servers: SITE ? [server, 'http://192.168.1.20:8096'] : [server], pluginHint: true };
  writeFileSync(c + '/settings.json', JSON.stringify({ settings: JSON.stringify(s), flags: JSON.stringify({ useImageViewer: false }) }));
}

function startTv() {
  rmSync(OUT + 'screens', { recursive: true, force: true });
  mkdirSync(OUT + 'screens', { recursive: true });
  for (const f of ['js.log', 'hw.log']) rmSync(OUT + f, { force: true });
  const env = readFileSync(HERE + 'env.list', 'utf8').split('\n').filter((l) => l.trim()).join(',');
  TV.proc = spawn(HERE + 'enter.sh', ['/mtd_exe/exeDSP'], {
    detached: true,
    // TVEMU_STDOUT=1: the firmware's own stdout/stderr (player [TIMECHECK] logs etc.) -> out/stdout.log
    stdio: process.env.TVEMU_STDOUT ? ['ignore', openSync(OUT + 'stdout.log', 'w'), openSync(OUT + 'stdout.log', 'a')] : ['ignore', 'ignore', 'ignore'],
    env: Object.assign({}, process.env, {
      TVEMU: TVEMU,
      TVEMU_OUT: OUT,
      GUEST_CWD: '/mtd_exe',
      GUEST_PRELOAD: '/.emu/hwshim.so',
      QEMU_OPTS: '-E ' + env + ',HWSHIM_APP=file:///mtd_down/widgets/user/SamsungMapleFin/index-emu.html,HWSHIM_UPDLOG=1' + (process.env.TVEMU_ENV ? ',' + process.env.TVEMU_ENV : ''),
    }),
  });
}

function stopTv() {
  if (TV.proc && TV.proc.exitCode === null) {
    try {
      process.kill(-TV.proc.pid, 'SIGKILL');
    } catch (e) {
      /* gone */
    }
  }
}

// ---------------- the test API ----------------
class Failure extends Error {}
const FJ = { log: [] };

/** run JS in the page: `code` is a function body; resolves its return value (JSON) */
async function evalInPage(code, timeoutMs = 8000) {
  const n = TV.cmdN++;
  const f = W + '/emu-api/ctl/cmd.js';
  writeFileSync(f + '.tmp', 'EmuCtl.run(' + n + ', function () {\n' + code + '\n});\n');
  renameSync(f + '.tmp', f);
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    await pump(60);
    for (let i = TV.js.length - 1; i >= 0; i--) {
      const l = TV.js[i];
      const m = /\[emu\] (done|fail) (\d+) ?(.*)$/.exec(l);
      if (!m || Number(m[2]) !== n) continue;
      if (m[1] === 'fail') throw new Failure('in the page: ' + m[3]);
      try {
        return JSON.parse(m[3]);
      } catch (e) {
        return m[3];
      }
    }
  }
  throw new Failure('the page did not answer command ' + n + ' within ' + timeoutMs + ' ms (JS thread blocked?)');
}

function makeApi(test, results) {
  let shotN = 0;
  const t = {
    /** remote keys (TV key names) through the app's key handler, one after another */
    async key(...names) {
      for (const k of names) {
        TV.lastActionAt = Date.now();
        await evalInPage('return EmuCtl.key(' + JSON.stringify(k) + ');');
        await pump(120);
      }
    },
    /** run JS in the page (marks a screen change: e.g. a navigate command) */
    async eval(code, timeoutMs) {
      if (/cmd\(\{ cmd: "navigate"/.test(code)) TV.lastActionAt = Date.now();
      return evalInPage(code, timeoutMs);
    },
    /** requests the fake Jellyfin received so far ("METHOD /path?query") */
    requests() {
      return FJ.log.slice();
    },
    /** the current screen: name + its describe() */
    async screen() {
      return evalInPage('var s = SamsungMapleFin.app.stack, e = s[s.length - 1]; return { name: e.screen.name, desc: e.screen.describe ? e.screen.describe() : "" };');
    },
    /** element text (innerHTML without tags) */
    async text(id) {
      return evalInPage('var e = document.getElementById(' + JSON.stringify(id) + '); return e ? e.innerHTML.replace(/<[^>]*>/g, " ").replace(/\\s+/g, " ") : null;');
    },
    /** poll until `code` (function body) returns a truthy value */
    async waitFor(what, code, timeoutMs = 15000) {
      const t0 = Date.now();
      let last;
      while (Date.now() - t0 < timeoutMs) {
        last = await evalInPage(code);
        if (last) return last;
        await pump(250);
      }
      throw new Failure('timeout waiting for ' + what + ' (last: ' + JSON.stringify(last) + ')');
    },
    expect(cond, what) {
      if (!cond) throw new Failure(what);
      results.checks.push(what);
    },
    /**
     * save the app frame Maple drew after the last key / navigation: waits for a frame newer than that
     * action, then until no new frame came for `quietMs`. No new frame within 6 s = the step changed
     * nothing on screen: the newest frame is saved and the report says so.
     */
    async shot(name, quietMs = 700) {
      // every image on the page loaded (or 5 s): what Maple draws next is the final picture
      for (let i = 0; i < 25; i++) {
        let done = true;
        try {
          done = await evalInPage('var im = document.getElementsByTagName("img"); for (var i = 0; i < im.length; i++) if (im[i].src && !im[i].complete) return false; return true;');
        } catch (e) {
          done = true;
        }
        if (done) break;
        await pump(200);
      }
      const t0 = Date.now();
      while (TV.lastFrameAt <= TV.lastActionAt && Date.now() - t0 < 6000) await pump(100);
      const repainted = TV.lastFrameAt > TV.lastActionAt;
      // the shim writes a frame only after the screen was quiet for 250 ms (and polls every 250 ms):
      // a draw from just now can still be on its way. At least 1.2 s from here, then `quietMs` without a
      // new frame: the newest frame is what the screen shows now (not the previous screen)
      const t1 = Date.now();
      while ((Date.now() - t1 < 1200 || Date.now() - TV.lastFrameAt < quietMs) && Date.now() - t0 < 15000) await pump(100);
      if (!TV.lastFrame) throw new Failure('no frame from Maple yet');
      const dst = OUT + 'shots/' + test.name + '-' + String(++shotN).padStart(2, '0') + '-' + name + '.png';
      cpSync(TV.lastFrame, dst);
      results.shots.push(dst.slice(APP.length) + (repainted ? '' : '  (no repaint after the last action)'));
      // visual regression (fake server runs only: a real server's data changes)
      if (!REAL && name !== 'FAILED') {
        const bad = checkGolden(test.name + '-' + name, dst);
        if (bad) results.golden.push(bad);
      }
      return dst;
    },
  };
  return t;
}

// ---------------- main ----------------
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT + 'shots', { recursive: true });
const fj = REAL ? { port: 0, log: [], close: async () => {} } : await startFakeJellyfin(SITE ? 8096 : 0);
FJ.log = fj.log;
if (SITE) {
  const hosts = TVEMU + '/root/etc/hosts';
  const h = readFileSync(hosts, 'utf8');
  if (h.indexOf('jellyfin.local') < 0) writeFileSync(hosts, h.replace(/\n*$/, '\n') + '127.0.0.1       jellyfin.local\n');
}
const SERVER = REAL ? REAL.server : SITE ? 'http://jellyfin.local:8096' : 'http://127.0.0.1:' + fj.port;
installWidget(SERVER, REAL);
const CTX = {
  server: SERVER,
  token: REAL ? REAL.token : 'tok',
  userId: REAL ? REAL.userId : 'u1',
  /** GET from the server (JSON), as the test user */
  async get(path) {
    const r = await fetch(SERVER + path, { headers: { Authorization: 'MediaBrowser Client="tvemu", Device="tvemu", DeviceId="tvemu", Version="1", Token="' + CTX.token + '"' } });
    return r.json();
  },
};
const report = [];
let failed = 0;
const t0 = Date.now();
startTv();
process.on('exit', stopTv);
process.on('SIGINT', () => process.exit(130));
try {
  // boot: the app answers commands once its first screen is up
  const ready = await (async () => {
    const until = Date.now() + 60000;
    while (Date.now() < until) {
      await pump(300);
      if (TV.js.some((l) => l.indexOf('[emu] EmuCtl ready') >= 0)) return true;
    }
    return false;
  })();
  if (!ready) throw new Error('Maple did not load the widget within 60 s (see tvemu/out/hw.log)');
  // the app's own boot (shell.js loads app.js, login check -> home) must be over before a test
  // navigates anywhere; on a slow machine the page answers before app.js is even there
  await makeApi({ name: 'boot' }, { checks: [], shots: [] }).waitFor('the app on its first screen', 'if (!window.SamsungMapleFin || !SamsungMapleFin.app) return false; var s = SamsungMapleFin.app.stack, h = document.getElementById("h-rows"); return s.length > 0 && s[s.length - 1].screen.name === "home" && !!h && h.innerHTML.length > 0;', 60000);
  console.log('[tv] Maple up in ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s (' + execFileSync('cat', [TVEMU + '/FIRMWARE']).toString().trim() + '), server ' + SERVER);
  for (const test of TESTS) {
    if (ONLY && ONLY.indexOf(test.name) < 0) continue;
    const res = { name: test.name, checks: [], shots: [], golden: [], error: '' };
    const s0 = Date.now();
    const errsBefore = TV.js.filter((l) => l.indexOf('JSERROR') === 0).length;
    try {
      await test.run(makeApi(test, res), CTX);
      const errs = TV.js.filter((l) => l.indexOf('JSERROR') === 0).slice(errsBefore);
      if (errs.length) throw new Failure('Maple reported JS errors: ' + errs.join(' | '));
      if (res.golden.length) throw new Failure('screen changed: ' + res.golden.join('; '));
    } catch (e) {
      res.error = e instanceof Failure ? e.message : String((e && e.stack) || e);
      try {
        await makeApi({ name: test.name }, res).shot('FAILED', 300);
      } catch (e2) {
        /* no frame */
      }
    }
    const dt = ((Date.now() - s0) / 1000).toFixed(1);
    if (res.error) failed++;
    const line = (res.error ? 'FAIL ' : 'ok   ') + test.name + ' (' + dt + ' s, ' + res.checks.length + ' checks)' + (res.error ? ': ' + res.error : '');
    console.log('[tv] ' + line);
    report.push(line);
    for (const c of res.checks) report.push('       - ' + c);
    for (const s of res.shots) report.push('       ' + s);
  }
} catch (e) {
  failed++;
  console.log('[tv] FAIL setup: ' + e.message);
  report.push('FAIL setup: ' + e.message);
} finally {
  stopTv();
  await fj.close();
  for (const f of ['hw.log']) if (existsSync(OUT + f) && statSync(OUT + f).size > 5e6) rmSync(OUT + f);
}
pumpJs();
writeFileSync(OUT + 'report.txt', report.join('\n') + '\n');
writeFileSync(OUT + 'requests.txt', fj.log.join('\n') + '\n');
console.log('[tv] ' + (failed ? failed + ' FAILED' : 'all passed') + ' in ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s; shots + logs in tvemu/out/');
process.exit(failed ? 1 : 0);
