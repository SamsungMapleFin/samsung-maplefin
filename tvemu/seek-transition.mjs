// Seek transition in the firmware's own Maple, with the paint timeline (part of `npm run test:tv`;
// alone: node tvemu/run.mjs --tests seek-transition). run.mjs always sets HWSHIM_UPDLOG=1.
// EmuPlayer knobs: EMU_STOP_MS makes Stop() block the JS thread (like the TV's native Stop of a
// stream that is still opening), EMU_HOLD keeps the new stream "opening" (no time updates).
// EMU_STILL keeps the stand-in video picture as it is (its own full-screen repaints on Stop / Play
// are not the app's).
// Checks ("picture while seeking" = video frame, the default): the preview rest prefetched the
// target's frame; the frame (native 960x408 for this 2.35:1 film, full screen, letterboxed, drawn
// 1:1) + spinner + pill go up in ONE paint together with the OSD being HIDDEN (hidden, not covered:
// a picture under a visible OSD made the TV redraw the OSD = flicker), BEFORE the blocking Stop();
// nothing paints during the block; while the picture is up only the spinner turns (no OSD repaint);
// the first time update at the target hides it in ONE paint (no fade) and the OSD stays hidden.
// Timeline: out/seek-transition.txt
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
      // the frame's box: 960x408 at (0,66) (m2 is 1920x818, letterboxed to the full screen, drawn 1:1)
      const BOX = { x: 0, y: 66, w: 960, h: 408 };
      const small = (u) => u.w * u.h <= 640 * 53; // the spinner (48x48) / the pill (640x52)
      const covers = (u) => u.x <= BOX.x && u.y <= BOX.y && u.x + u.w >= BOX.x + BOX.w && u.y + u.h >= BOX.y + BOX.h;
      const full = (u) => u.w >= 960 && u.h >= 540;
      const src = String(await t.eval('var e = document.getElementById("p-xfi"); return e.getAttribute("src") + " " + e.getAttribute("width") + "x" + e.getAttribute("height");'));
      out('picture: ' + src.replace(/ApiKey=[^& ]*/, 'ApiKey=…'));
      t.expect(/\/SamsungMapleFin\/Frame\/m2\.jpg\?t=\d+&w=960&h=408&MediaSourceId=ms1&/.test(src) && / 960x408$/.test(src), 'the plugin video frame at its full-screen box 960x408 (not scaled)');
      t.expect(before.filter(covers).length === 1, 'the target frame was painted BEFORE the blocking Stop(), in ONE paint (' + before.filter(covers).length + ')');
      t.expect(before.filter((u) => !covers(u) && !small(u)).length === 0, 'no other big repaint before the block (the OSD is hidden in the same paint, not redrawn later)');
      t.expect((await t.eval('return document.getElementById("p-osd").style.visibility;')) === 'hidden', 'the OSD is hidden while the full-screen frame is up');
      t.expect(during.length === 0, 'nothing paints while Stop() blocks the JS thread (the frame is the still picture)');
      const spins = after.filter((u) => u.x === 456 && u.y === 122); // the spinner (its fixed place)
      t.expect(after.filter((u) => !small(u) && !full(u)).length === 0 && after.filter(full).length <= 1,
        'while the picture is up: only spinner steps (and the stand-in Stop / Play) repaint, never the OSD');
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
      t.expect(hides.length === 1, 'the frame is hidden in ONE repaint, no fade (' + hides.length + ' paints over the box)');
      t.expect((await t.eval('return document.getElementById("p-osd").style.visibility;')) === 'hidden', 'arrival: the OSD is not re-shown (the next key brings it)');
      const p = Number((/^player \w+ (\d+)\//.exec(await t.eval(desc)) || [0, -1])[1]);
      t.expect(Math.abs(p - target) < 15, 'playing at the target (' + p + ' s, asked ' + bub + ')');
      await t.shot('after');
      await t.eval('window.EMU_STILL = false; return 1;');
      await t.key('STOP');
      await t.waitFor('back to details', 'var s = SamsungMapleFin.app.stack; return s[s.length - 1].screen.name !== "player";', 10000);
    },
  };

export const TESTS = [SEEK_TRANSITION];
