// Research: holding RIGHT in the player (remote key repeat ~110 ms). Per repeat: JS time of the key
// handler; the paints (shim log) over the hold; the target time shown vs. keys sent.
//   node tvemu/run.mjs --tests research-hold        (results: out/research-hold.txt)
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const HERE = new URL('.', import.meta.url).pathname;
const OUTD = (process.env.TVEMU_OUTDIR || HERE + 'out').replace(/\/$/, '') + '/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const lines = [];
const out = (s) => {
  lines.push(s);
  console.log('[hold] ' + s);
  writeFileSync(OUTD + 'research-hold.txt', lines.join('\n') + '\n');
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
    if (t >= a && t <= b && !(Number(m[5]) === 16 && Number(m[6]) === 16)) r.push({ t: t, x: Number(m[3]), y: Number(m[4]), w: Number(m[5]), h: Number(m[6]) });
  }
  return r;
}

export const TESTS = [
  {
    name: 'research-hold',
    async run(t) {
      await t.eval('SamsungMapleFin.cmd({ cmd: "playitem", text: "m2", start: 700 }); return true;');
      await t.waitFor('playing', 'var s = SamsungMapleFin.app.stack, e = s[s.length - 1]; return e.screen.name === "player" && e.screen.describe().indexOf("playing") === 0;', 30000);
      await sleep(4500);
      const GAP = Number(process.env.GAP || 110), N = Number(process.env.N || 30);
      // keys from a page timer chain (like queued remote repeats: late when the thread is busy)
      const t0 = await t.eval(
        'window.__K = []; var n = 0; var a0 = new Date().getTime();' +
          'function k() { var s = new Date().getTime(); EmuCtl.key("RIGHT"); var e = new Date().getTime(); var b = document.getElementById("p-bubt"); window.__K.push([s - a0, e - s, b ? b.innerHTML.replace(/<[^>]*>/g, "") : ""]); if (++n < ' + N + ') setTimeout(k, ' + GAP + '); }' +
          'setTimeout(k, 0); return a0;',
      );
      await sleep(N * GAP + 300);
      await t.shot('preview');
      const K = await t.eval('return window.__K;');
      for (const k of K) out('key +' + String(k[0]).padStart(5) + ' js ' + String(k[1]).padStart(3) + ' ms  bubble ' + k[2]);
      const u = updates(t0, t0 + N * GAP + 2500);
      out(u.length + ' updates:');
      for (const x of u) out('  +' + String(x.t - t0).padStart(5) + ' ' + x.x + ',' + x.y + ' ' + x.w + 'x' + x.h);
      t.expect(true, 'research done');
    },
  },
];
