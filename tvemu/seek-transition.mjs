// Seek transition in the firmware's own Maple, with the paint timeline (part of `npm run test:tv`;
// alone: node tvemu/run.mjs --tests seek-transition). run.mjs always sets HWSHIM_UPDLOG=1.
// EmuPlayer knobs: EMU_STOP_MS makes Stop() block the JS thread (like the TV's native Stop of a
// stream that is still opening), EMU_HOLD keeps the new stream "opening" (no time updates).
// EMU_STILL keeps the stand-in video picture as it is (its own full-screen repaints on Stop / Play
// are not the app's).
// Checks ("picture while seeking" = video frame, the default): the preview rest prefetched the
// target's frame; the frame (native 658x280 for this 2.35:1 film, in the free area ABOVE the OSD, no
// full-screen fill) + spinner are PAINTED before the blocking Stop() starts; nothing paints during the
// block; the spinner animates while the stream opens; the first time update at the target hides the
// frame in ONE repaint of its box (no fade). No repaint ever spans the picture area and the OSD box
// (y >= 290) together: Maple paints one bounding box per task, and such a box redrew the whole OSD
// on the TV (flicker). Timeline: out/seek-transition.txt
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const HERE = new URL('.', import.meta.url).pathname;
const OUTD = (process.env.TVEMU_OUTDIR || HERE + 'out').replace(/\/$/, '') + '/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const lines = [];
const out = (s) => {
  lines.push(s);
  console.log('[seek-transition] ' + s);
  writeFileSync(OUTD + 'seek-transition.txt', lines.join('\n') + '\n');
};

/** screen updates (shim log, ms modulo 1e9) in [a, b] */
function updates(a, b) {
  const log = existsSync(OUTD + 'hw.log') ? readFileSync(OUTD + 'hw.log', 'latin1') : '';
  const base = a - (a % 1e9);
  const r = [];
  const re = /UPD (\d+) (\d+) (-?\d+),(-?\d+) (\d+)x(\d+)/g;
  let m;
  while ((m = re.exec(log))) {
    let t = base + Number(m[1]);
    if (t < a - 5e8) t += 1e9;
    if (t >= a && t <= b) r.push({ t: t, x: Number(m[3]), y: Number(m[4]), w: Number(m[5]), h: Number(m[6]) });
  }
  return r;
}
const fmt = (u, t0) => u.map((x) => '+' + (x.t - t0) + ' ' + x.x + ',' + x.y + ' ' + x.w + 'x' + x.h).join(' | ');

export const SEEK_TRANSITION = {
    name: 'seek-transition',
    async run(t) {
      const desc = 'var s = SamsungMapleFin.app.stack, e = s[s.length - 1]; return e.screen.name + " " + (e.screen.describe ? e.screen.describe() : "");';
      await t.eval('SamsungMapleFin.cmd({ cmd: "playitem", text: "m2", start: 700 }); return true;');
      await t.waitFor('playing', 'var s = SamsungMapleFin.app.stack, e = s[s.length - 1]; return e.screen.name === "player" && e.screen.describe().indexOf("playing") === 0;', 30000);
      await sleep(4500); // past the "player still starting" safety delay (restartSafeMs)
      await t.eval('window.EMU_STILL = true; return EMU_AT(705);'); // the clock stands at 11:45: the preview target is fixed
      // preview 3 steps back (thumbnails load), then OK with a blocking Stop and a held stream
      await t.key('LEFT', 'LEFT', 'LEFT');
      await sleep(1500);
      const bub = String(await t.text('p-bubt')).trim();
      const bm = /(\d+):(\d+)/.exec(bub);
      const target = bm ? Number(bm[1]) * 60 + Number(bm[2]) : -1;
      t.expect(target > 0, 'preview target ' + bub);
      await t.eval('window.EMU_STOP_MS = 1500; window.EMU_HOLD = true; return 1;');
      const tOk = await t.eval('return new Date().getTime();');
      await t.key('ENTER');
      await t.waitFor('Stop() done', 'return true;', 10000); // answers once the blocking Stop is over
      const stopLine = await (async () => {
        for (let i = 0; i < 20; i++) {
          const l = readFileSync(OUTD + 'js.log', 'latin1').split('\n').filter((x) => x.indexOf('[emu] player Stop block') >= 0).pop();
          if (l) return l;
          await sleep(200);
        }
        return '';
      })();
      const m = /block (\d+)\.\.(\d+)/.exec(stopLine);
      t.expect(!!m, 'the blocking Stop() ran: ' + stopLine);
      const s0 = Number(m[1]);
      const s1 = Number(m[2]);
      await sleep(1500); // the stream stays held: spinner turning
      const tHeld = await t.eval('return new Date().getTime();');
      const before = updates(tOk, s0);
      const during = updates(s0 + 30, s1 - 30);
      const after = updates(s1, tHeld);
      out('OK at 0; Stop() blocks +' + (s0 - tOk) + '..+' + (s1 - tOk) + ' ms');
      out('paints before the block: ' + fmt(before, tOk));
      out('paints during the block: ' + (during.length ? fmt(during, tOk) : 'none'));
      out('paints while the stream opens (first 8): ' + fmt(after.slice(0, 8), tOk));
      // the frame's box: 658x280 at (151,6) (m2 is 1920x818, letterboxed into 960x280 above the OSD, drawn 1:1)
      const BOX = { x: 151, y: 6, w: 658, h: 280 };
      const OSD_Y = 290;
      const crosses = (u) => u.y < OSD_Y - 4 && u.y + u.h > OSD_Y;
      const covers = (u) => u.x <= BOX.x && u.y <= BOX.y && u.x + u.w >= BOX.x + BOX.w && u.y + u.h >= BOX.y + BOX.h;
      const full = (u) => u.w >= 960 && u.h >= 540;
      const src = String(await t.eval('var e = document.getElementById("p-xfi"); return e.getAttribute("src") + " " + e.getAttribute("width") + "x" + e.getAttribute("height");'));
      out('picture: ' + src.replace(/ApiKey=[^& ]*/, 'ApiKey=…'));
      t.expect(/\/SamsungMapleFin\/Frame\/m2\.jpg\?t=\d+&w=658&h=280&MediaSourceId=ms1&/.test(src) && / 658x280$/.test(src), 'the plugin video frame at its box size 658x280 (not scaled)');
      t.expect(before.some(covers), 'the target frame was painted BEFORE the blocking Stop()');
      t.expect(!before.some(full), 'no full-screen repaint before the block (no opaque fill, no full-screen box toggled)');
      t.expect(!before.some(crosses), 'no repaint spans the picture area and the OSD (the OSD is not redrawn under the picture)');
      t.expect(during.length === 0, 'nothing paints while Stop() blocks the JS thread (the frame is the still picture)');
      const spins = after.filter((u) => u.x === 456 && u.y === 122); // the spinner: centre of the area above the OSD
      t.expect(spins.length >= 8, 'the spinner turns while the stream opens (' + spins.length + ' steps in ' + (tHeld - s1) + ' ms)');
      t.expect((await t.eval('return [document.getElementById("p-xfi").style.visibility, document.getElementById("p-spin").style.visibility, document.getElementById("p-busy").style.visibility].join(",");')) === 'visible,visible,visible',
        'frame, spinner and target pill up while the stream opens');
      await t.shot('frame');
      // the stream opens: first time update at the target -> spinner off, the frame fades out
      const tRel = await t.eval('window.EMU_STOP_MS = 0; window.EMU_HOLD = false; return new Date().getTime();');
      await t.waitFor('frame gone', 'return document.getElementById("p-xfi").style.visibility === "hidden";', 10000);
      await sleep(1500);
      const rel = updates(tRel, tRel + 1500);
      out('after release: ' + fmt(rel.filter((u) => u.w * u.h >= 10000), tRel));
      const hides = rel.filter(covers);
      t.expect(hides.length === 1, 'the frame is hidden in ONE repaint of its box, no fade (' + hides.length + ' paints over the box)');
      t.expect(!rel.some(full), 'no full-screen repaint on arrival');
      t.expect(!rel.some(crosses) && !after.some(crosses), 'no repaint spans the picture area and the OSD while the stream opens / on arrival');
      const p = Number((/^player \w+ (\d+)\//.exec(await t.eval(desc)) || [0, -1])[1]);
      t.expect(Math.abs(p - target) < 15, 'playing at the target (' + p + ' s, asked ' + bub + ')');
      await t.shot('after');
      await t.eval('window.EMU_STILL = false; return 1;');
      await t.key('STOP');
      await t.waitFor('back to details', 'var s = SamsungMapleFin.app.stack; return s[s.length - 1].screen.name !== "player";', 10000);
    },
  };

export const TESTS = [SEEK_TRANSITION];
