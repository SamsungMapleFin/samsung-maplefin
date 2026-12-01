// SpiderMonkey 1.6 (= the TV's JS engine) smoke test:
//  1. load polyfills + bundle with minimal DOM stubs -> must not throw (no load-time side effects)
//  2. boot the app with Samsung widget/plugin/XHR stubs and drive a scenario (login -> home ->
//     details -> player -> seek -> stop -> library); must print OK.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const JS = process.env.SM16_JS || '/home/lte/hobby/samsung/toolchain/sm16/js'; // local fallback
const STUBS = process.env.SM16_STUBS || '/home/lte/hobby/samsung/toolchain/sm16/stubs.js';
// (relative paths below resolve against the app dir for both engines)
// usage: node smoke-sm16.mjs [distDir=dist] [--load-only]
const DIST = (process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'dist').replace(/\/$/, '') + '/';
const LOAD_ONLY = process.argv.indexOf('--load-only') >= 0;
const BUNDLE = DIST + 'app.js';
const PRE = 'var __DIST = "' + DIST + '";';
if (!existsSync(JS)) {
  console.log('[sm16] FAIL: shell not found at ' + JS);
  process.exit(1);
}

function run(label, args, bin = JS) {
  let out;
  try {
    out = execFileSync(bin, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 300000 });
  } catch (e) {
    out = (e.stdout || '') + (e.stderr || '') + '\n(exit ' + e.status + ')';
  }
  out = out.replace(/\r/g, '');
  const ok = /(^|\n)OK\s*$/.test(out.trim()) || out.trim().split('\n').pop() === 'OK';
  console.log('[sm16] ' + label + ': ' + (ok ? 'OK' : 'FAIL'));
  if (!ok || process.env.VERBOSE) console.log(out.replace(/^/gm, '    '));
  return ok;
}

const a = run('load ' + DIST, ['-e', PRE, '-f', STUBS, '-f', BUNDLE, '-e', 'if (typeof SamsungMapleFin.boot != "function") throw "no SamsungMapleFin.boot"; __drain(); print("OK")']);
const sh = existsSync(DIST + 'shell.js') ? run('shell ' + DIST, ['-e', PRE, '-f', STUBS, '-f', 'smoke/tv-stubs.js', '-f', DIST + 'shell.js', '-f', 'smoke/shell.js']) : true;
const b = LOAD_ONLY ? true : run('boot scenario ' + DIST, ['-e', PRE, '-f', STUBS, '-f', 'smoke/tv-stubs.js', '-f', BUNDLE, '-f', 'smoke/scenario.js']);

// same two runs in the TV's exact JS engine (libJs.so from the C650 firmware under qemu-arm),
// skipped when the emulator environment is not available
const RUNJS = process.env.TV_RUNJS || '/home/lte/hobby/samsung/emu/run-js.sh';
let c = true;
let d = true;
let hasQemu = false;
try {
  execFileSync('sh', ['-c', 'command -v qemu-arm-static || command -v qemu-arm'], { stdio: 'ignore' });
  hasQemu = true;
} catch (e) {
  hasQemu = false;
}
if (existsSync(RUNJS) && hasQemu) {
  c = run('libJs.so (TV engine, qemu) load ' + DIST, ['-e', PRE, '-f', STUBS, '-f', BUNDLE, '-e', 'if (typeof SamsungMapleFin.boot != "function") throw "no SamsungMapleFin.boot"; __drain(); print("OK")'], RUNJS);
  d = LOAD_ONLY ? true : run('libJs.so (TV engine, qemu) boot scenario ' + DIST, ['-e', PRE, '-f', STUBS, '-f', 'smoke/tv-stubs.js', '-f', BUNDLE, '-f', 'smoke/scenario.js'], RUNJS);
} else console.log('[sm16] libJs.so (TV engine) step skipped: ' + (existsSync(RUNJS) ? 'no qemu-arm' : RUNJS + ' missing'));
process.exit(a && b && c && d && sh ? 0 : 1);
