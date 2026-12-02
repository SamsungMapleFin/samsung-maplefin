// Research (not a regression test), follow-up of research-img.mjs: Maple 5.1 invalidates a NEWLY inserted
// box at its parent-relative coordinates as if they were screen coordinates (plus the container's box), so an
// innerHTML rebuild of a container at (0,256) repaints from y = the children's relative top. Can a container
// anchored at the screen's bottom-right corner (0x0, children at negative offsets: their "relative as
// absolute" boxes fall off screen) repaint only the children's real boxes?
//   TVEMU=... TVEMU_OUTDIR=... node tvemu/run.mjs --tests research-img2   (results: <outdir>/research-img2.txt)
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const HERE = new URL('.', import.meta.url).pathname;
const OUTD = (process.env.TVEMU_OUTDIR || HERE + 'out').replace(/\/$/, '') + '/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const lines = [];
const out = (s) => {
  lines.push(s);
  console.log('[img2] ' + s);
  writeFileSync(OUTD + 'research-img2.txt', lines.join('\n') + '\n');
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

// #rx-k: 0x0 at the bottom-right corner (960,540), overflow visible; children at negative offsets
const PRE =
  'var app = document.getElementById("app"); var k = document.getElementById("rx-k"); if (!k) { k = document.createElement("div"); k.id = "rx-k"; app.appendChild(k); }' +
  ' k.style.left = "960px"; k.style.top = "540px"; k.style.width = "0px"; k.style.height = "0px"; k.style.overflow = "visible"; k.style.zIndex = 80;' +
  ' var c = document.getElementById("rx-c"); if (!c) { c = document.createElement("div"); c.id = "rx-c"; app.appendChild(c); } c.style.left = "0px"; c.style.top = "256px"; c.style.width = "960px"; c.style.height = "284px"; c.style.zIndex = 79; c.style.backgroundColor = "#0b0b10";' +
  ' function at(x, y, w, h, col, inner) { return "<div style=\\"left:" + (x - 960) + "px;top:" + (y - 540) + "px;width:" + w + "px;height:" + h + "px;background-color:" + col + "\\">" + (inner || "") + "</div>"; }';

export const TESTS = [
  {
    name: 'research-img2',
    async run(t) {
      await t.eval('SamsungMapleFin.cmd({ cmd: "navigate", text: "search" }); return true;');
      await sleep(3000);
      const exps = [
        ['V1 corner container: one child (abs 40,356 208x60)', 'k.innerHTML = at(40, 356, 208, 60, "#aa4455");'],
        ['V2 replace: child moves to abs 300,356', 'k.innerHTML = at(300, 356, 208, 60, "#44aa55");'],
        ['V3 7 cards + captions (flat), strip-like', 'var h = ""; for (var i = 0; i < 7; i++) { h += at(32 + i * 124, 288, 100, 150, "#1d1d25") + "<img src=\\"img/m-s.png\\" width=\\"100\\" height=\\"150\\" style=\\"left:" + (32 + i * 124 - 960) + "px;top:" + (288 - 540) + "px\\">" + "<div class=\\"t c s13 b c1\\" style=\\"left:" + (29 + i * 124 - 960) + "px;top:" + (444 - 540) + "px;width:118px;height:17px\\">Title " + i + "</div>"; } k.innerHTML = h;'],
        ['V4 replace the 7 cards with 4 thumbs', 'var h = ""; for (var i = 0; i < 4; i++) h += at(32 + i * 232, 288, 208, 117, "#2d2d35") + "<div class=\\"t c s13 b c1\\" style=\\"left:" + (32 + i * 232 - 960) + "px;top:" + (411 - 540) + "px;width:226px;height:17px\\">Thumb " + i + "</div>"; k.innerHTML = h;'],
        ['V5 nested grandchild (div in a card at rel 0,0)', 'k.innerHTML = at(300, 356, 208, 117, "#1d1d25", "<div style=\\"left:0px;top:0px;width:50px;height:10px;background-color:#ffffff\\"></div>");'],
        ['V6 text with <br> and <span> (new div)', 'k.innerHTML = "<div class=\\"s14 c1\\" style=\\"left:" + (300 - 960) + "px;top:" + (356 - 540) + "px;width:300px;height:60px\\">line one<br>line <span class=\\"ca\\">two</span></div>";'],
        ['V7 emptied', 'k.innerHTML = "";'],
        ['V8 static content under c, k only changes (bg card at abs 600,300)', 'c.innerHTML = "<div style=\\"left:10px;top:10px;width:900px;height:200px;background-color:#202030\\"></div>"; setTimeout(function () { k.innerHTML = at(600, 300, 208, 117, "#aa4455"); }, 1200);'],
      ];
      for (const [name, js] of exps) {
        await sleep(1200);
        const a = await t.eval('return new Date().getTime();');
        await t.eval(PRE + js + ' return true;');
        await sleep(2400);
        const u = updates(a + (/^V8/.test(name) ? 1000 : 0), a + 3000);
        out(name.padEnd(64) + ' ' + u.length + ' upd, ' + Math.round(u.reduce((s, x) => s + x.w * x.h, 0) / 1000) + ' kpx: ' + u.map((x) => x.x + ',' + x.y + ' ' + x.w + 'x' + x.h).join('; '));
      }
      await t.eval(PRE + 'k.parentNode.removeChild(k); c.parentNode.removeChild(c); return true;');
      t.expect(true, 'done');
    },
  },
];
