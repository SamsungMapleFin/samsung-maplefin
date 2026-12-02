// Research: Home hero/backdrop after coming back from the player. The hero (and the ImageViewer
// backdrop, which is always backdropUrl(H.hero)) must show the FOCUSED card once focus rested.
// The emulator has no ImageViewer: the hero block (#h-hero) stands for it (same H.hero item).
//   A: focus a card and press PLAY before the hero rest (700 ms) -> back to Home
//   B: Continue Watching reorders after playback (the server sorts by last played; simulated by
//      answering the refresh of /UserItems/Resume with another list) -> the kept focus index points
//      at another item.
//   node tvemu/run.mjs --tests research-backdrop      (results: out/research-backdrop.txt)
import { writeFileSync } from 'node:fs';

const HERE = new URL('.', import.meta.url).pathname;
const OUTD = (process.env.TVEMU_OUTDIR || HERE + 'out').replace(/\/$/, '') + '/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const lines = [];
const out = (s) => {
  lines.push(s);
  console.log('[backdrop] ' + s);
  writeFileSync(OUTD + 'research-backdrop.txt', lines.join('\n') + '\n');
};

const TOP = 'var s = SamsungMapleFin.app.stack, e = s[s.length - 1];';
const playing = TOP + ' return e.screen.name === "player" && e.screen.describe().indexOf("playing") === 0;';
const onHome = TOP + ' return e.screen.name === "home";';

/** focused item title (from describe) and the hero's text */
async function state(t) {
  const d = await t.eval(TOP + ' return e.screen.describe();');
  const hero = String(await t.text('h-hero') || '').trim();
  const m = / item=\S+ (.*)$/.exec(d);
  return { desc: d, focused: m ? m[1] : '', hero: hero };
}

async function check(t, label) {
  await sleep(2500); // well past heroRestMs (700) + the restore backdrop delay
  const s = await state(t);
  // card title "Name (2010)" / "Series - S1:E2 Episode": the hero shows the name / episode name
  const key = s.focused.replace(/ \(\d{4}\)$/, '').replace(/^.* - S\d+:E\d+ /, '');
  const ok = key !== '' && s.hero.indexOf(key) >= 0;
  out(label + ': focused [' + s.focused + '] (' + s.desc + ') | hero: ' + s.hero.slice(0, 60) + ' -> ' + (ok ? 'OK' : 'MISMATCH'));
  return ok;
}

async function playAndBack(t, keysJs, beforeBack) {
  await t.eval(keysJs + ' return true;');
  await t.waitFor('playing', playing, 30000);
  await sleep(4500); // past restartSafeMs
  if (beforeBack) await t.eval(beforeBack + ' return true;');
  await t.key('RETURN');
  await t.waitFor('home again', onHome, 15000);
}

export const TESTS = [
  {
    name: 'research-backdrop',
    async run(t) {
      await t.eval('SamsungMapleFin.cmd({ cmd: "navigate", text: "home" }); return true;');
      await t.waitFor('home', 'var h = document.getElementById("h-rows"); return !!h && h.innerHTML.indexOf("Continue Watching") >= 0;');
      const okStart = await check(t, 'start');

      // A: RIGHT then PLAY in the same tick (focus never rests on the new card)
      await playAndBack(t, 'EmuCtl.key("RIGHT"); EmuCtl.key("PLAY");');
      const okA = await check(t, 'A (PLAY before the rest)');

      // B: rest on the 3rd card, play it, the server reorders Continue Watching meanwhile
      await t.key('RIGHT');
      await sleep(1500);
      await check(t, 'B before (rested)');
      await t.eval(
        'if (!window.__bdOpen) { window.__bdOpen = XMLHttpRequest.prototype.open;' +
          ' XMLHttpRequest.prototype.open = function (m, u, a) { if (window.__bdReorder && /\\/UserItems\\/Resume/.test(u)) u = u.replace(/\\/UserItems\\/Resume/, "/Items"); return window.__bdOpen.call(this, m, u, a === undefined ? true : a); }; }' +
          ' return true;',
      );
      // the refresh on return asks /UserItems/Resume: answer with another order
      await playAndBack(t, 'EmuCtl.key("PLAY");', 'window.__bdReorder = true;');
      const okB = await check(t, 'B after (rows reordered)');
      await t.eval('window.__bdReorder = false; return true;');
      await t.shot('research-backdrop-b');

      t.expect(okStart, 'start: hero = focused card');
      t.expect(okA, 'A: hero = focused card after PLAY before the rest');
      t.expect(okB, 'B: hero = focused card after Continue Watching reordered');
    },
  },
];
