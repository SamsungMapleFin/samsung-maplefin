// Repaint budget (part of `npm run test:tv`): the everyday moves in the firmware's Maple, each must keep
// its biggest repainted rectangle under a budget (kpx = 1000 px). Nothing here is time-based:
//  - a move is over when the page is QUIET: no short UI timer pending in the page (setTimeout < 1 s:
//    hero rest, image queue, prefetch, thumbnails; wrapped below) and no screen update for 800 ms; a
//    move that does not settle within 60 s fails as "did not settle", never as a perf failure
//  - the measure is the biggest single update rect, not a sum or a time: Maple may merge two updates
//    into one (union) or split them depending on speed; the budgets hold for the worst grouping (e.g. all
//    images of a row landing in one update) and were checked over repeated runs and under CPU load
//  - fake server (instant), player clock frozen (EMU_AT), OSD auto-hide off
// The deterministic layer (DOM work counted per key, no emulator) is smoke/scenario.js "DOM budget".
// Budgets: measured (docs/PERFORMANCE.md) + ~25 %. A failure prints the table and the offending rects.
import { readFileSync, existsSync } from 'node:fs';

const HERE = new URL('.', import.meta.url).pathname;
const OUTD = () => (process.env.TVEMU_OUTDIR || HERE + 'out').replace(/\/$/, '') + '/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// page probe: pending short timers (the app's UI work still to come); EmuCtl's command poller excluded
const PROBE =
  'if (!window.__rb) { window.__rb = { n: 0, live: {} }; var os = window.setTimeout, oc = window.clearTimeout;' +
  ' window.setTimeout = function (f, ms) { if (typeof f !== "function" || ms >= 1000 || String(f).indexOf("cmd.js") >= 0) return os(f, ms);' +
  ' var k = ++window.__rb.n, id; id = os(function () { delete window.__rb.live[k]; f(); }, ms); window.__rb.live[k] = id; return id; };' +
  ' window.clearTimeout = function (id) { for (var k in window.__rb.live) if (window.__rb.live[k] === id) delete window.__rb.live[k]; return oc(id); }; } return true;';
const PENDING = 'var n = 0; for (var k in window.__rb.live) n++; return n;';

function updates(a) {
  const f = OUTD() + 'hw.log';
  const log = existsSync(f) ? readFileSync(f, 'latin1') : '';
  const base = a - (a % 1e9);
  const r = [];
  const re = /UPD (\d+) (\d+) (-?\d+),(-?\d+) (\d+)x(\d+)/g;
  let m;
  while ((m = re.exec(log))) {
    let t = base + Number(m[1]);
    if (t < a - 5e8) t += 1e9;
    // 16x16 at the top left: Maple's focus box of the key anchor
    if (t >= a && !(Number(m[5]) === 16 && Number(m[6]) === 16)) r.push({ t, x: +m[3], y: +m[4], w: +m[5], h: +m[6] });
  }
  return r;
}

/** key (or js) then wait for quiet; returns the updates since */
async function step(t, what) {
  const a = await t.eval('var a = new Date().getTime(); ' + what + ' return a;');
  const t0 = Date.now();
  let lastN = -1;
  let quietSince = Date.now();
  for (;;) {
    await sleep(200);
    const u = updates(a);
    if (u.length !== lastN) {
      lastN = u.length;
      quietSince = Date.now();
    }
    const pending = await t.eval(PENDING);
    if (pending === 0 && Date.now() - quietSince >= 800) return u;
    if (Date.now() - t0 > 60000) throw new Error('did not settle (60 s): ' + what + ' (pending timers ' + pending + ')');
  }
}

const kpx = (r) => Math.round((r.w * r.h) / 1000);

export const REPAINT_BUDGET = {
  name: 'repaint-budget',
  async run(t) {
    const rows = [];
    const bad = [];
    const key = (k) => 'EmuCtl.key(' + JSON.stringify(k) + ');';
    async function move(label, what, budget, sumBudget) {
      const u = await step(t, what);
      const max = u.reduce((m, r) => (kpx(r) > kpx(m) ? r : m), { w: 0, h: 0, x: 0, y: 0 });
      const sum = u.reduce((s, r) => s + kpx(r), 0);
      const first = u.length ? kpx(u[0]) : 0;
      rows.push(label.padEnd(34) + String(kpx(max)).padStart(5) + ' /' + String(budget).padStart(4) + '  (first ' + String(first).padStart(3) + ', sum ' + String(sum).padStart(4) + ', ' + u.length + ' upd; max ' + max.x + ',' + max.y + ' ' + max.w + 'x' + max.h + ')');
      // overlays: drawn in ONE go (a panel whose PNG arrives later paints the text first, then itself again)
      if (sumBudget && sum > sumBudget) bad.push(label + ': ' + sum + ' kpx painted in total > ' + sumBudget + ' (drawn twice? ' + u.map((r) => r.x + ',' + r.y + ' ' + r.w + 'x' + r.h).join('; ') + ')');
      if (kpx(max) > budget) bad.push(label + ': ' + kpx(max) + ' kpx > ' + budget + ' (' + u.map((r) => r.x + ',' + r.y + ' ' + r.w + 'x' + r.h).join('; ') + ')');
      return u;
    }
    await t.eval(PROBE);
    await t.eval('SamsungMapleFin.cmd({ cmd: "navigate", text: "home" }); return true;');
    await t.waitFor('home rows', 'var h = document.getElementById("h-rows"); return !!h && h.innerHTML.indexOf("Continue Watching") >= 0;', 30000);
    await step(t, '');
    // Home: card moves (focus ring + hero after the rest), row changes (strip rebuild + images + hero)
    await move('home: RIGHT (card)', key('RIGHT'), 170);
    await move('home: LEFT (card)', key('LEFT'), 170);
    await move('home: DOWN (row)', key('DOWN'), 330);
    await move('home: DOWN (row)', key('DOWN'), 330);
    await move('home: UP (row)', key('UP'), 330);
    await move('home: UP (row)', key('UP'), 330);
    await move('home: UP (header bar)', key('UP'), 170);
    await move('header: RIGHT', key('RIGHT'), 20);
    await move('header: LEFT', key('LEFT'), 20);
    await move('header: DOWN (rows)', key('DOWN'), 170);
    // details open / back (a screen change repaints the screen once: 518 kpx)
    await move('home: ENTER (details)', key('ENTER'), 650);
    await move('details: RIGHT (button)', key('RIGHT'), 40);
    await move('details: DOWN (2nd row)', key('DOWN'), 70);
    await move('details: RETURN (home)', key('RETURN'), 650);
    // the "more" page of a movie: its rows are a flat region like Home's strip
    await t.eval('SamsungMapleFin.cmd({ cmd: "navigate", text: "details:m2" }); return true;');
    await t.waitFor('the "more" hint', 'return document.getElementById("d-hint").innerHTML.indexOf("Scenes") >= 0;');
    await step(t, '');
    await move('details: DOWN (2nd row)', key('DOWN'), 70);
    await move('details: DOWN (more page)', key('DOWN'), 650);
    await move('more: RIGHT (card)', key('RIGHT'), 90);
    await move('more: DOWN (row)', key('DOWN'), 330);
    await move('more: UP (row)', key('UP'), 330);
    await move('more: RETURN (buttons)', key('RETURN'), 650);
    await move('details: RETURN (home)', key('RETURN'), 650);
    // library grid
    await t.eval('SamsungMapleFin.cmd({ cmd: "navigate", text: "library:v1" }); return true;');
    await t.waitFor('library grid', 'var e = document.getElementById("lb-grid"); return !!e && e.innerHTML.indexOf("Big Buck Bunny") >= 0;');
    await step(t, '');
    await move('library: RIGHT', key('RIGHT'), 145);
    await move('library: DOWN', key('DOWN'), 145);
    await move('library: LEFT', key('LEFT'), 145);
    await move('library: UP', key('UP'), 145);
    await move('library: ENTER (details)', key('ENTER'), 650);
    await move('details: RETURN (library)', key('RETURN'), 650);
    await move('library: RETURN (home)', key('RETURN'), 650);
    // settings panel
    await move('home: UP (header bar)', key('UP'), 170);
    await move('header: RIGHT', key('RIGHT'), 20);
    await move('header: RIGHT', key('RIGHT'), 20);
    await move('settings: open', key('ENTER'), 650, 650);
    await move('sections: DOWN', key('DOWN'), 150);
    await move('sections: ENTER (playback)', key('ENTER'), 540);
    await move('playback: DOWN', key('DOWN'), 100);
    // a page of the side panel: its rows' box (334x479 = 160 kpx; the old modal picker was 640x530)
    await move('quality: ENTER (drop-down)', key('ENTER'), 170);
    await move('drop-down: DOWN', key('DOWN'), 130);
    await move('drop-down: RETURN', key('RETURN'), 540);
    await move('section: RETURN', key('RETURN'), 430);
    await move('settings: RETURN (close)', key('RETURN'), 650);
    await move('header: DOWN (rows)', key('DOWN'), 170);
    // player: OSD, buttons, info panel, seek preview (clock frozen, no auto-hide)
    await t.eval('SamsungMapleFin.config.osdHideMs = 3600000; SamsungMapleFin.cmd({ cmd: "playitem", text: "m2", start: 30 }); return true;');
    await t.waitFor('playing', 'var s = SamsungMapleFin.app.stack, e = s[s.length - 1]; return e.screen.name === "player" && e.screen.describe().indexOf("playing") === 0;', 30000);
    await t.eval('return EMU_AT(60);');
    await step(t, '');
    await move('player: INFO (OSD)', key('INFO'), 460);
    // icon buttons (a film): play/pause focused, then ff, audio, subtitles, scenes, quality, info
    await move('player: DOWN (buttons)', key('DOWN'), 60);
    await move('player: RIGHT (button)', key('RIGHT'), 60);
    await move('player: RIGHT (audio)', key('RIGHT'), 60);
    await move('player: RIGHT (subtitles)', key('RIGHT'), 60);
    await move('player: RIGHT (scenes)', key('RIGHT'), 60);
    await move('player: RIGHT (quality)', key('RIGHT'), 60);
    await move('player: RIGHT (info)', key('RIGHT'), 60);
    await move('player: ENTER (info panel)', key('ENTER'), 360, 360);
    await move('info panel: RETURN', key('RETURN'), 360);
    await move('player: UP (bar)', key('UP'), 60);
    await move('player: RIGHT (seek preview)', key('RIGHT'), 650);
    await move('player: RIGHT (seek preview)', key('RIGHT'), 650);
    await move('player: RETURN (cancel seek)', key('RETURN'), 650);
    // seek transition per "picture while seeking" (OK -> restart -> first time update at the target).
    // Small pictures (trickplay, none) live ABOVE the visible OSD (y < 290); the OSD's own changes are
    // painted in tasks of their own: no repaint may span both (Maple paints one bounding box per task:
    // such a box redrew the whole OSD on the TV) and none is full screen.
    // Big pictures (frame, backdrop) are full screen with the OSD HIDDEN: at most 2 repaints over the
    // picture (show, hide) and between them only the spinner / pill (no OSD redrawn under the picture).
    // (The stand-in video stays still: EMU_STILL; the new stream stands: EMU_STAY.)
    await t.eval('window.EMU_STILL = true; window.EMU_STAY = true; return 1;');
    const full = (r) => r.w >= 960 && r.h >= 540;
    const crosses = (r) => r.y < 286 && r.y + r.h > 290;
    const small = (r) => r.w * r.h <= 640 * 53; // the spinner (48x48) / the pill (640x52)
    // [mode, max rect budget, picture box (m2: trickplay 320x136 above the OSD, frame 960x408, backdrop
    // 960x540), big]; measured max rect: none / trickplay 60 (the subtitle box 840x72)
    const SEEK = [
      ['none', 80, null, false],
      ['trickplay', 80, { x: 320, y: 78, w: 320, h: 136 }, false],
      ['frame', 520, { x: 0, y: 66, w: 960, h: 408 }, true],
      ['backdrop', 520, { x: 0, y: 0, w: 960, h: 540 }, true],
    ];
    for (const [mode, budget, box, big] of SEEK) {
      await t.eval('SamsungMapleFin.subs.settings.seekPicture = "' + mode + '"; return 1;');
      await move('player: RIGHT (preview, ' + mode + ')', key('RIGHT'), 650);
      const u = await move('player: ENTER (seek, ' + mode + ')', key('ENTER'), budget);
      const covers = (r) => !!box && r.x <= box.x && r.y <= box.y && r.x + r.w >= box.x + box.w && r.y + r.h >= box.y + box.h;
      const fs = u.filter(full);
      const cr = u.filter(crosses);
      const pic = u.filter(covers);
      const R = (l) => l.map((r) => r.x + ',' + r.y + ' ' + r.w + 'x' + r.h).join('; ');
      if (big) {
        if (pic.length !== 2) bad.push('seek (' + mode + '): ' + pic.length + ' repaints over the picture (expected 2: show, hide): ' + R(u));
        const i0 = u.indexOf(pic[0]);
        const i1 = u.lastIndexOf(pic[pic.length - 1]);
        const mid = u.slice(i0 + 1, i1).filter((r) => !small(r));
        if (mid.length) bad.push('seek (' + mode + '): repaints while the picture is up (OSD flicker?): ' + R(mid));
      } else {
        if (fs.length) bad.push('seek (' + mode + '): ' + fs.length + ' full-screen repaint(s)');
        if (cr.length) bad.push('seek (' + mode + '): ' + cr.length + ' repaint(s) span the picture area and the OSD: ' + R(cr));
      }
      const osd = u.filter((r) => r.y >= 290);
      rows.push('  seek (' + mode + '): picture ' + (box ? Math.round((box.w * box.h) / 1000) : 0) + ' kpx painted ' + pic.length + 'x, OSD-box rects ' + osd.length + ', full screen ' + fs.length + 'x, crossing ' + cr.length + 'x, ' + u.length + ' upd, sum ' + u.reduce((a, r) => a + kpx(r), 0) + ' kpx');
      const arrived = await t.eval('return document.getElementById("p-spin").style.visibility + "," + document.getElementById("p-osd").style.visibility;');
      if (arrived.split(',')[0] !== 'hidden') bad.push('seek (' + mode + '): did not arrive (spinner ' + arrived + ')');
      if (big && arrived.split(',')[1] !== 'hidden') bad.push('seek (' + mode + '): the OSD came back by itself on arrival');
    }
    await t.eval('window.EMU_STILL = false; window.EMU_STAY = false; SamsungMapleFin.subs.settings.seekPicture = "frame"; return 1;');
    await t.eval('EMU_AT(-1); SamsungMapleFin.config.osdHideMs = 4000; return true;');
    await t.key('STOP');
    await t.waitFor('player closed', 'var s = SamsungMapleFin.app.stack; return s[s.length - 1].screen.name !== "player";', 15000);
    console.log('[tv] repaint budget (max rect kpx / budget):\n' + rows.map((r) => '       ' + r).join('\n'));
    for (const r of rows) t.expect(true, r);
    if (bad.length) throw new Error('repaint over budget: ' + bad.join(' | '));
  },
};
