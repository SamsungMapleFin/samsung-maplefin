// Research: key -> paint latency of UI moves in the firmware's own Maple (settings sections, drop-downs,
// home rows). Per key: JS time of the app's key handler, then the screen updates (shim log) within 1.5 s:
// first / last paint after the key and the painted areas.
//   node tvemu/run.mjs --tests research-ui        (results: out/research-ui.txt)
// qemu-arm on a PC is not the TV's CPU: compare moves with each other, not absolute numbers with the TV.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const HERE = new URL('.', import.meta.url).pathname;
const OUTD = (process.env.TVEMU_OUTDIR || HERE + 'out').replace(/\/$/, '') + '/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const lines = [];
const out = (s) => {
  lines.push(s);
  console.log('[ui] ' + s);
  writeFileSync(OUTD + 'research-ui.txt', lines.join('\n') + '\n');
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

async function move(t, label, key) {
  const r = await t.eval('var a = new Date().getTime(); EmuCtl.key(' + JSON.stringify(key) + '); return [a, new Date().getTime()];');
  await sleep(1500);
  const u = updates(r[0], r[0] + 1500);
  const first = u.length ? u[0].t - r[0] : -1;
  const last = u.length ? u[u.length - 1].t - r[0] : -1;
  const px = u.reduce((s, x) => s + x.w * x.h, 0);
  out(label.padEnd(34) + ' js ' + String(r[1] - r[0]).padStart(4) + ' ms | paint +' + String(first).padStart(4) + '..+' + String(last).padStart(4) + ' ms, ' + u.length + ' updates, ' + Math.round(px / 1000) + ' kpx' +
    (u.length ? ' (' + u.slice(0, 4).map((x) => x.x + ',' + x.y + ' ' + x.w + 'x' + x.h).join('; ') + ')' : ''));
  return { js: r[1] - r[0], first, last };
}

export const TESTS = [
  {
    name: 'research-ui',
    async run(t) {
      await t.eval('SamsungMapleFin.cmd({ cmd: "navigate", text: "home" }); return true;');
      await t.waitFor('home', 'var h = document.getElementById("h-rows"); return !!h && h.innerHTML.indexOf("Continue Watching") >= 0;');
      await sleep(2500);
      await move(t, 'home: DOWN (next row)', 'DOWN');
      await move(t, 'home: RIGHT (next card)', 'RIGHT');
      await move(t, 'home: UP', 'UP');
      await move(t, 'header: UP', 'UP');
      await move(t, 'header: RIGHT', 'RIGHT');
      await move(t, 'header: RIGHT', 'RIGHT');
      await move(t, 'settings: open (ENTER)', 'ENTER');
      await move(t, 'sections: DOWN', 'DOWN');
      await move(t, 'sections: ENTER (Media playback)', 'ENTER');
      await move(t, 'playback rows: DOWN', 'DOWN');
      await move(t, 'playback rows: UP', 'UP');
      await move(t, 'quality: ENTER (drop-down)', 'ENTER');
      await move(t, 'drop-down: DOWN', 'DOWN');
      await move(t, 'drop-down: RETURN (cancel)', 'RETURN');
      await move(t, 'section: RETURN (to sections)', 'RETURN');
      await move(t, 'sections: DOWN', 'DOWN');
      await move(t, 'sections: ENTER (Subtitles)', 'ENTER');
      await move(t, 'subtitles rows: DOWN (size)', 'DOWN');
      await move(t, 'size: RIGHT (sample redraw)', 'RIGHT');
      await move(t, 'size: LEFT', 'LEFT');
      await move(t, 'section: RETURN', 'RETURN');
      await move(t, 'settings: RETURN (close)', 'RETURN');
      t.expect(true, 'research done (out/research-ui.txt)');
    },
  },
];
