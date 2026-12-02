// Research (not a regression test): key -> paint cost of the everyday moves (Home rows / cards, opening
// details and back, library grid, search, settings, player OSD) in the firmware's own Maple.
//   TVEMU=... TVEMU_OUTDIR=... node tvemu/run.mjs --tests research-perf   (results: <outdir>/research-perf.txt)
// Per key: JS time of the key handler, JS time of timers / callbacks in the window after it (setTimeout
// wrapped in the page), then the screen updates (shim log): first / last paint, count, painted kpx and the
// biggest rects. qemu-arm is not the TV CPU: compare moves with each other; on the TV the painted area costs
// ~0.7 Mpx/s (docs/PERFORMANCE.md), so "kpx" is the number to watch.
// PERF_WIN = ms watched after each key (default 2500). PERF_IMG_DELAY (fake server, ms per image) is read
// by tvemu/fake-jellyfin.mjs.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const HERE = new URL('.', import.meta.url).pathname;
const OUTD = (process.env.TVEMU_OUTDIR || HERE + 'out').replace(/\/$/, '') + '/';
const WIN = Number(process.env.PERF_WIN || 2500);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const lines = [];
const out = (s) => {
  lines.push(s);
  console.log('[perf] ' + s);
  writeFileSync(OUTD + 'research-perf.txt', lines.join('\n') + '\n');
};
function updates(a, b) {
  const log = existsSync(OUTD + 'hw.log') ? readFileSync(OUTD + 'hw.log', 'latin1') : '';
  const base = a - (a % 1e9);
  const r = [];
  const re = /UPD (\d+) (\d+) (-?\d+),(-?\d+) (\d+)x(\d+)/g;
  let m;
  while ((m = re.exec(log))) {
    let t = base + Number(m[1]);
    if (t < a - 5e8) t += 1e9;
    // 16x16 at the top left: Maple's focus box of the key anchor
    if (t >= a && t <= b && !(Number(m[5]) === 16 && Number(m[6]) === 16)) r.push({ t: t, x: Number(m[3]), y: Number(m[4]), w: Number(m[5]), h: Number(m[6]) });
  }
  return r;
}

// timers' JS time: every setTimeout callback is timed (EmuCtl's own poller included: ~0-1 ms each)
const PROBE =
  'if (!window.__pw) { window.__pw = 1; window.__busy = 0; window.__maxb = 0; var os = window.setTimeout; window.setTimeout = function (f, ms) { if (typeof f !== "function") return os(f, ms);' +
  ' return os(function () { var a = new Date().getTime(); try { f(); } finally { var d = new Date().getTime() - a; window.__busy += d; if (d > window.__maxb) window.__maxb = d; } }, ms); }; } return true;';

const rows = [];
async function move(t, label, key) {
  const r = await t.eval('window.__busy = 0; window.__maxb = 0; var a = new Date().getTime(); ' + (key ? 'EmuCtl.key(' + JSON.stringify(key) + ');' : '') + ' return [a, new Date().getTime()];');
  await sleep(WIN);
  const b = await t.eval('return [window.__busy, window.__maxb];');
  const u = updates(r[0], r[0] + WIN);
  const first = u.length ? u[0].t - r[0] : -1;
  const last = u.length ? u[u.length - 1].t - r[0] : -1;
  const px = u.reduce((s, x) => s + x.w * x.h, 0);
  const big = u.slice().sort((p, q) => q.w * q.h - p.w * p.h).slice(0, 3);
  rows.push({ label, js: r[1] - r[0], timers: b[0], first, last, n: u.length, kpx: Math.round(px / 1000) });
  out(label.padEnd(36) + ' js ' + String(r[1] - r[0]).padStart(4) + ' | timers ' + String(b[0]).padStart(4) + ' (max ' + String(b[1]).padStart(3) + ') | paint +' + String(first).padStart(5) + '..+' + String(last).padStart(5) + ' ms, ' + String(u.length).padStart(2) + ' upd, ' + String(Math.round(px / 1000)).padStart(5) + ' kpx' +
    (big.length ? '  [' + big.map((x) => x.x + ',' + x.y + ' ' + x.w + 'x' + x.h).join('; ') + ']' : ''));
  if (process.env.PERF_ALL) for (const x of u) out('      +' + (x.t - r[0]) + ' ' + x.x + ',' + x.y + ' ' + x.w + 'x' + x.h);
}

const scr = 'var s = SamsungMapleFin.app.stack; return s[s.length - 1].screen.name;';

export const TESTS = [
  {
    name: 'research-perf',
    async run(t) {
      await t.eval(PROBE);
      await t.waitFor('home', 'var h = document.getElementById("h-rows"); return !!h && h.innerHTML.indexOf("Continue Watching") >= 0;', 30000);
      await sleep(4000);
      out('--- Home');
      await move(t, 'home: DOWN (row 2)', 'DOWN');
      await move(t, 'home: DOWN (row 3, my media)', 'DOWN');
      await move(t, 'home: DOWN (row 4)', 'DOWN');
      await move(t, 'home: RIGHT (card)', 'RIGHT');
      await move(t, 'home: RIGHT (card)', 'RIGHT');
      await move(t, 'home: LEFT (card)', 'LEFT');
      await move(t, 'home: DOWN (row 5)', 'DOWN');
      await move(t, 'home: UP (row 4)', 'UP');
      await move(t, 'home: UP (row 3)', 'UP');
      await move(t, 'home: UP (row 2)', 'UP');
      await move(t, 'home: UP (row 1)', 'UP');
      await move(t, 'home: RIGHT (card 2)', 'RIGHT');
      out('--- Details');
      await move(t, 'home: ENTER (open details)', 'ENTER');
      out('  screen: ' + (await t.eval(scr)));
      await move(t, 'details: RIGHT (button)', 'RIGHT');
      await move(t, 'details: DOWN (2nd row)', 'DOWN');
      await move(t, 'details: DOWN (more page)', 'DOWN');
      await move(t, 'details: DOWN (more row)', 'DOWN');
      await move(t, 'details: RIGHT (more card)', 'RIGHT');
      await move(t, 'details: RETURN', 'RETURN');
      await move(t, 'details: RETURN (to home)', 'RETURN');
      out('  screen: ' + (await t.eval(scr)));
      out('--- Details: more page (m2)');
      await t.eval('SamsungMapleFin.cmd({ cmd: "navigate", text: "details:m2" }); return true;');
      await t.waitFor('details buttons', 'var e = document.getElementById("d-btns"); return !!e && e.innerHTML.indexOf("Resume") >= 0;');
      await t.waitFor('the "more" hint', 'return document.getElementById("d-hint").innerHTML.indexOf("Scenes") >= 0;');
      await sleep(2000);
      await move(t, 'details: DOWN (2nd row)', 'DOWN');
      await move(t, 'details: DOWN (more page)', 'DOWN');
      await move(t, 'more: RIGHT (card)', 'RIGHT');
      await move(t, 'more: DOWN (cast row)', 'DOWN');
      await move(t, 'more: DOWN (similar row)', 'DOWN');
      await move(t, 'more: UP (cast row)', 'UP');
      await move(t, 'more: RETURN (buttons page)', 'RETURN');
      await move(t, 'details: RETURN', 'RETURN');
      out('--- Library');
      await t.eval('SamsungMapleFin.cmd({ cmd: "navigate", text: "library:v1" }); return true;');
      await t.waitFor('library grid', 'var e = document.getElementById("lb-grid"); return !!e && e.innerHTML.indexOf("Big Buck Bunny") >= 0;');
      await sleep(3000);
      await move(t, 'library: RIGHT', 'RIGHT');
      await move(t, 'library: RIGHT', 'RIGHT');
      await move(t, 'library: DOWN', 'DOWN');
      await move(t, 'library: LEFT', 'LEFT');
      await move(t, 'library: ENTER (details)', 'ENTER');
      await move(t, 'details: RETURN (to library)', 'RETURN');
      await move(t, 'library: RETURN (to home)', 'RETURN');
      out('  screen: ' + (await t.eval(scr)));
      out('--- Series details');
      await t.eval('SamsungMapleFin.cmd({ cmd: "navigate", text: "details:s1" }); return true;');
      await t.waitFor('episodes', 'var e = document.getElementById("d-list"); return !!e && e.innerHTML.indexOf("Morning Rush") >= 0;');
      await sleep(3000);
      await move(t, 'series: DOWN (episode)', 'DOWN');
      await move(t, 'series: DOWN (episode)', 'DOWN');
      await move(t, 'series: UP (episode)', 'UP');
      await move(t, 'series: RETURN', 'RETURN');
      out('--- Search');
      await t.eval('SamsungMapleFin.cmd({ cmd: "navigate", text: "search" }); return true;');
      await sleep(3000);
      await move(t, 'search: RIGHT (key)', 'RIGHT');
      await move(t, 'search: ENTER (type)', 'ENTER');
      await move(t, 'search: DOWN (key)', 'DOWN');
      await move(t, 'search: RETURN', 'RETURN');
      out('--- Settings');
      await t.eval('SamsungMapleFin.cmd({ cmd: "navigate", text: "home" }); return true;');
      await t.waitFor('home', 'var h = document.getElementById("h-rows"); return !!h && h.innerHTML.indexOf("Continue Watching") >= 0;');
      await sleep(3000);
      await move(t, 'home: UP (header)', 'UP');
      await move(t, 'header: RIGHT', 'RIGHT');
      await move(t, 'header: RIGHT', 'RIGHT');
      await move(t, 'settings: open (ENTER)', 'ENTER');
      await move(t, 'sections: DOWN', 'DOWN');
      await move(t, 'sections: ENTER (playback)', 'ENTER');
      await move(t, 'playback rows: DOWN', 'DOWN');
      await move(t, 'quality: ENTER (drop-down)', 'ENTER');
      await move(t, 'drop-down: DOWN', 'DOWN');
      await move(t, 'drop-down: DOWN', 'DOWN');
      await move(t, 'drop-down: RETURN', 'RETURN');
      await move(t, 'section: RETURN', 'RETURN');
      await move(t, 'settings: RETURN (close)', 'RETURN');
      await move(t, 'header: DOWN (rows)', 'DOWN');
      out('--- Player OSD');
      await t.eval('SamsungMapleFin.cmd({ cmd: "playitem", text: "m2", start: 30 }); return true;');
      await t.waitFor('playing', 'var s = SamsungMapleFin.app.stack, e = s[s.length - 1]; return e.screen.name === "player" && e.screen.describe().indexOf("playing") === 0;', 30000);
      await sleep(3000);
      await move(t, 'player: INFO (OSD)', 'INFO');
      await move(t, 'player: DOWN (buttons)', 'DOWN');
      await move(t, 'player: RIGHT (button)', 'RIGHT');
      await move(t, 'player: ENTER (scenes)', 'ENTER');
      await move(t, 'player: DOWN (scene)', 'DOWN');
      await move(t, 'player: RETURN (close list)', 'RETURN');
      await move(t, 'player: RETURN (hide OSD)', 'RETURN');
      await move(t, 'player: idle (OSD time ticks)', null);
      await t.key('STOP');
      await sleep(2000);
      const tot = rows.reduce((s, r) => s + r.kpx, 0);
      out('--- total ' + tot + ' kpx painted over ' + rows.length + ' moves');
      t.expect(true, 'research done (research-perf.txt)');
    },
  },
];
