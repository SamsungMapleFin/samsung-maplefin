// Research (not a regression test): what does Maple 5.1 paint while the JS thread is blocked?
//   node tvemu/run.mjs --tests research-paint      (results: docs/native-player.md)
// A native blocking call (player Play / Stop) runs on the JS thread, like a JS busy loop. Every screen
// update is logged by the shim with a ms timestamp ("UPD <ms> <screen> x,y wxh" in out/hw.log); the page
// records its own timestamps (same host clock under qemu user mode). Findings go to out/research.txt.
import { copyFileSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';

const HERE = new URL('.', import.meta.url).pathname;
const OUTD = (process.env.TVEMU_OUTDIR || HERE + 'out').replace(/\/$/, '') + '/';
const TVEMU = process.env.TVEMU || homedir() + '/.cache/tvemu';
const API = TVEMU + '/root/mtd_rwcommon/widgets/emu-api/';
const E = 'file:///mtd_down/widgets/emu-api/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const lines = [];
const out = (s) => {
  lines.push(s);
  console.log('[research] ' + s);
  writeFileSync(OUTD + 'research.txt', lines.join('\n') + '\n');
};

/** screen updates of the app plane (2) in [a, b] (ms) */
function updates(a, b) {
  // the shim logs ms modulo 1e9 (32-bit guest)
  const base = a - (a % 1e9);
  const log = existsSync(OUTD + 'hw.log') ? readFileSync(OUTD + 'hw.log', 'latin1') : '';
  const r = [];
  const re = /UPD (\d+) (\d+) (-?\d+),(-?\d+) (\d+)x(\d+)/g;
  let m;
  while ((m = re.exec(log))) {
    let t = base + Number(m[1]);
    if (t < a - 5e8) t += 1e9;
    if (t >= a && t <= b) r.push({ t: t, s: Number(m[2]), x: Number(m[3]), y: Number(m[4]), w: Number(m[5]), h: Number(m[6]) });
  }
  return r;
}
const fmt = (u, t0) => u.map((x) => '+' + (x.t - t0) + 'ms ' + x.x + ',' + x.y + ' ' + x.w + 'x' + x.h).join(' | ');

// page helpers (ES3): a box, a busy loop, a log of timestamps
const PRE =
  'function now() { return new Date().getTime(); }' +
  'function busy(ms) { var t = now(); while (now() - t < ms) {} return now(); }' +
  'function box(id, x, y, w, h, col) { var d = document.getElementById(id); if (!d) { d = document.createElement("div"); d.id = id; document.body.appendChild(d); }' +
  ' d.style.position = "absolute"; d.style.left = x + "px"; d.style.top = y + "px"; d.style.width = w + "px"; d.style.height = h + "px"; d.style.zIndex = 900; d.style.backgroundColor = col; d.style.visibility = "visible"; return d; }';

export const TESTS = [
  {
    name: 'research-paint',
    async run(t) {
      copyFileSync(HERE + 'page/research-spin.gif', API + 'spin.gif');
      await sleep(1500);

      // E1: DOM change, then a 2 s block in the same task: painted before the block?
      let r = await t.eval(PRE + 'var a = now(); box("r1", 100, 100, 200, 120, "#ff0000"); var b = now(); var c = busy(2000); return [a, b, c];', 15000);
      await sleep(1200);
      let u = updates(r[0] - 5, r[2] + 1500);
      out('E1 same task: change at 0, block ' + (r[1] - r[0]) + '..' + (r[2] - r[0]) + ' ms; updates: ' + fmt(u, r[0]));

      // E2: change, then the block in setTimeout(d): does Maple paint in between?
      for (const d of [0, 1, 16, 50, 100, 200]) {
        await t.eval(PRE + 'window.__R = null; var a = now(); box("r1", 100, 100, 200, 120, ' + (d % 2 ? '"#00ff00"' : '"#0000ff"') + '); setTimeout(function () { var s = now(); var e = busy(2000); window.__R = [a, s, e]; }, ' + d + '); return a;');
        r = await t.waitFor('E2 block over', 'return window.__R;', 15000);
        await sleep(800);
        u = updates(r[0] - 5, r[2] + 800);
        const before = u.filter((x) => x.t < r[1]);
        out('E2 setTimeout(' + d + '): block starts +' + (r[1] - r[0]) + ' ms, painted before the block: ' + (before.length ? 'YES' : 'no') + '; updates: ' + fmt(u, r[0]));
      }

      // E3: animated GIF (12 frames x 80 ms): does it animate on its own, and during a JS block?
      r = await t.eval(PRE + 'var im = document.getElementById("rg"); if (!im) { im = document.createElement("img"); im.id = "rg"; im.style.position = "absolute"; im.style.left = "400px"; im.style.top = "300px"; im.style.zIndex = 901; document.body.appendChild(im); } im.src = "' + E + 'spin.gif"; return now();');
      await sleep(2500);
      const g0 = await t.eval(PRE + 'return now();');
      u = updates(g0 - 1500, g0);
      out('E3a GIF idle 1.5 s: ' + u.length + ' updates (' + fmt(u.slice(0, 8), g0 - 1500) + ' ...)');
      r = await t.eval(PRE + 'var a = now(); var e = busy(2500); return [a, e];', 15000);
      await sleep(800);
      u = updates(r[0] + 50, r[1] - 50);
      out('E3b GIF during a 2.5 s JS block: ' + u.length + ' updates inside the block (' + fmt(u.slice(0, 10), r[0]) + ')');
      u = updates(r[1], r[1] + 700);
      out('E3c after the block: ' + fmt(u.slice(0, 6), r[1]));

      // E4: JS-driven spinner (setInterval 100 ms, sprite step = style change): regularity + cost
      r = await t.eval(PRE + 'var d = box("r4", 600, 300, 48, 48, "#333344"); window.__N = 0; window.__J = 0; window.__I = setInterval(function () { var s = now(); window.__N++; d.style.backgroundColor = (window.__N % 2) ? "#00a4dc" : "#333344"; window.__J += now() - s; }, 100); return now();');
      await sleep(2000);
      const s4 = await t.eval('clearInterval(window.__I); return [new Date().getTime(), window.__N, window.__J];');
      u = updates(r + 200, s4[0]).filter((x) => x.x === 600);
      const gaps = [];
      for (let i = 1; i < u.length; i++) gaps.push(u[i].t - u[i - 1].t);
      out('E4 setInterval(100) colour step: ' + s4[1] + ' ticks in ~' + (s4[0] - r) + ' ms, js ' + s4[2] + ' ms total; ' + u.length + ' updates of the box, gaps ' + gaps.join(','));

      // E5: full-screen image (a 320 px thumbnail scaled to 960x540 by width/height)
      await t.eval('var g = document.getElementById("rg"); if (g) g.style.visibility = "hidden"; return 1;');
      const thumbs = await t.eval('var im = document.getElementsByTagName("img"); for (var i = 0; i < im.length; i++) if (im[i].src && /Images\\/(Primary|Backdrop|Thumb)/.test(im[i].src)) return im[i].src; return "";');
      if (thumbs) {
        r = await t.eval(PRE + 'window.__L = 0; var im = document.createElement("img"); im.id = "r5"; im.style.position = "absolute"; im.style.left = "0px"; im.style.top = "0px"; im.width = 960; im.height = 540; im.style.zIndex = 902; var a = now(); im.onload = function () { window.__L = now(); }; im.src = ' + JSON.stringify(thumbs) + '; document.body.appendChild(im); return [a, now()];');
        await t.waitFor('E5 loaded', 'return window.__L;', 15000);
        const l5 = await t.eval('return window.__L;');
        await sleep(1000);
        u = updates(r[0], l5 + 1000);
        out('E5 scaled image 960x540: appendChild js ' + (r[1] - r[0]) + ' ms, onload +' + (l5 - r[0]) + ' ms; updates ' + fmt(u.slice(0, 6), r[0]));
        await t.eval('var e = document.getElementById("r5"); e.parentNode.removeChild(e); return 1;');
      } else out('E5 skipped: no cached Jellyfin image on the page');
      // E6: opacity on a full-screen box: supported (alpha in the OSD plane)? cost of a 5-step fade
      r = await t.eval(PRE + 'var d = box("r6", 0, 0, 960, 540, "#ffffff"); d.style.opacity = "1"; return now();');
      await sleep(900);
      const f6 = await t.eval(PRE + 'var d = document.getElementById("r6"); var a = now(); var st = [1, 0.75, 0.5, 0.25, 0]; var i = 0; window.__F = []; var iv = setInterval(function () { var s = now(); d.style.opacity = String(st[i]); window.__F.push(now() - s); i++; if (i >= st.length) clearInterval(iv); }, 60); return a;');
      await sleep(1500);
      const fj = await t.eval('return window.__F.join(",");');
      u = updates(f6, f6 + 1500).filter((x) => x.w >= 900);
      out('E6 opacity fade 5 steps / 60 ms: js per step ' + fj + ' ms; full-screen updates ' + fmt(u, f6));
      await t.eval('document.getElementById("r6").style.opacity = "0.5"; return 1;');
      await sleep(1500);
      const png = await t.eval('return 1;');
      await t.eval('var ids = ["r1", "r4", "rg", "r6"]; for (var i = 0; i < ids.length; i++) { var e = document.getElementById(ids[i]); if (e) e.parentNode.removeChild(e); } return 1;');
      t.expect(true, 'research done (see tvemu/out/research.txt)');
    },
  },
];
