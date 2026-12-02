// Research (not a regression test): which ways of putting a server image into a card box repaint only
// that box in Maple 5.1? (the app's cards used <img> without width/height + a later src: the update rect
// then ran from the screen origin to the image's corner)
//   TVEMU=... TVEMU_OUTDIR=... node tvemu/run.mjs --tests research-img   (results: <outdir>/research-img.txt)
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const HERE = new URL('.', import.meta.url).pathname;
const OUTD = (process.env.TVEMU_OUTDIR || HERE + 'out').replace(/\/$/, '') + '/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const lines = [];
const out = (s) => {
  lines.push(s);
  console.log('[img] ' + s);
  writeFileSync(OUTD + 'research-img.txt', lines.join('\n') + '\n');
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

// a test box like a Home card: #app > container (0,256 960x284) > card div (x,32 208x117, overflow hidden)
const PRE =
  'function now() { return new Date().getTime(); }' +
  'var app = document.getElementById("app"); var c = document.getElementById("rx-c"); if (!c) { c = document.createElement("div"); c.id = "rx-c"; app.appendChild(c); }' +
  ' c.style.left = "0px"; c.style.top = "256px"; c.style.width = "960px"; c.style.height = "284px"; c.style.zIndex = 80; c.style.backgroundColor = "#0b0b10";';

export const TESTS = [
  {
    name: 'research-img',
    async run(t, ctx) {
      // hide the app's screens: only our boxes change
      await t.eval('SamsungMapleFin.cmd({ cmd: "navigate", text: "search" }); return true;');
      await sleep(3000);
      const url = (n) => ctx.server + '/Items/m' + n + '/Images/Thumb?fillWidth=208&fillHeight=117&quality=75&format=Jpg&tag=x' + Math.random().toString(36).slice(2, 7);
      const exps = {
        'A img in DOM, no width/height, src later': (u) => 'var d = document.createElement("div"); d.style.left = "300px"; d.style.top = "32px"; d.style.width = "208px"; d.style.height = "117px"; d.style.backgroundColor = "#1d1d25"; c.appendChild(d);' +
          ' var im = document.createElement("img"); im.className = "si"; im.style.left = "0px"; im.style.top = "0px"; d.appendChild(im); window.__t = now(); setTimeout(function () { window.__t = now(); im.src = "' + u + '"; }, 400); return true;',
        'B img in DOM, width/height attrs, src later': (u) => 'var d = document.createElement("div"); d.style.left = "300px"; d.style.top = "32px"; d.style.width = "208px"; d.style.height = "117px"; d.style.backgroundColor = "#1d1d25"; c.appendChild(d);' +
          ' var im = document.createElement("img"); im.className = "si"; im.setAttribute("width", "208"); im.setAttribute("height", "117"); im.style.left = "0px"; im.style.top = "0px"; d.appendChild(im); setTimeout(function () { window.__t = now(); im.src = "' + u + '"; }, 400); return true;',
        'C detached img loaded, then appended': (u) => 'var d = document.createElement("div"); d.style.left = "300px"; d.style.top = "32px"; d.style.width = "208px"; d.style.height = "117px"; d.style.backgroundColor = "#1d1d25"; c.appendChild(d);' +
          ' var im = document.createElement("img"); im.style.left = "0px"; im.style.top = "0px"; im.src = "' + u + '"; window.__t = now(); function w() { if (!im.complete) { setTimeout(w, 50); return; } window.__t2 = now(); window.__wh = im.width + "x" + im.height; im.setAttribute("width", String(im.width)); im.setAttribute("height", String(im.height)); d.appendChild(im); } setTimeout(w, 400); return true;',
        'D div background-image': (u) => 'var d = document.createElement("div"); d.style.left = "300px"; d.style.top = "32px"; d.style.width = "208px"; d.style.height = "117px"; d.style.backgroundColor = "#1d1d25"; c.appendChild(d);' +
          ' setTimeout(function () { window.__t = now(); d.style.backgroundImage = "url(' + u + ')"; d.style.backgroundRepeat = "no-repeat"; }, 400); return true;',
        'E img in DOM, CSS width/height, src later': (u) => 'var d = document.createElement("div"); d.style.left = "300px"; d.style.top = "32px"; d.style.width = "208px"; d.style.height = "117px"; d.style.backgroundColor = "#1d1d25"; c.appendChild(d);' +
          ' var im = document.createElement("img"); im.className = "si"; im.style.width = "208px"; im.style.height = "117px"; im.style.left = "0px"; im.style.top = "0px"; d.appendChild(im); setTimeout(function () { window.__t = now(); im.src = "' + u + '"; }, 400); return true;',
        'H detached Image preload, then div background-image': (u) => 'var d = document.createElement("div"); d.style.left = "300px"; d.style.top = "32px"; d.style.width = "208px"; d.style.height = "117px"; d.style.backgroundColor = "#1d1d25"; c.appendChild(d);' +
          ' var im = new Image(); im.src = "' + u + '"; function w() { if (!im.complete) { setTimeout(w, 50); return; } window.__wh = im.width + "x" + im.height; d.style.backgroundImage = "url(' + u + ')"; d.style.backgroundRepeat = "no-repeat"; im.src = ""; } setTimeout(w, 400); return true;',
        'I sized img (attrs), then src="" (release)': (u) => 'var d = document.createElement("div"); d.style.left = "300px"; d.style.top = "32px"; d.style.width = "208px"; d.style.height = "117px"; c.appendChild(d);' +
          ' var im = document.createElement("img"); im.setAttribute("width", "208"); im.setAttribute("height", "117"); im.style.left = "0px"; im.style.top = "0px"; d.appendChild(im); im.src = "' + u + '"; setTimeout(function () { im.src = ""; }, 1200); return true;',
        'J container innerHTML, child at rel 40,100': () => 'setTimeout(function () { c.innerHTML = "<div style=\\"left:40px;top:100px;width:208px;height:60px;background-color:#334455\\"></div>"; }, 400); return true;',
        'K replaceChild with a detached-built container': () => 'setTimeout(function () { var n = document.createElement("div"); n.style.left = "0px"; n.style.top = "256px"; n.style.width = "960px"; n.style.height = "284px"; n.style.zIndex = 80; n.style.backgroundColor = "#0b0b10"; n.innerHTML = "<div style=\\"left:40px;top:100px;width:208px;height:60px;background-color:#556677\\"></div>"; c.parentNode.replaceChild(n, c); n.id = "rx-c"; }, 400); return true;',
        'L innerHTML of a full-size inner wrapper (rel 0,0)': () => 'c.innerHTML = "<div id=\\"rx-w\\" style=\\"left:0px;top:0px;width:960px;height:284px\\"></div>"; setTimeout(function () { document.getElementById("rx-w").innerHTML = "<div style=\\"left:40px;top:100px;width:208px;height:60px;background-color:#778899\\"></div>"; }, 400); return true;',
        'M static 0x0 container: innerHTML, child at abs 40,356': () => 'var s = document.getElementById("rx-s"); if (!s) { s = document.createElement("div"); s.id = "rx-s"; app.appendChild(s); } s.style.position = "static"; s.style.width = "0px"; s.style.height = "0px"; s.style.overflow = "visible"; s.innerHTML = "";' +
          ' setTimeout(function () { s.innerHTML = "<div style=\\"left:40px;top:356px;width:208px;height:60px;z-index:81;background-color:#aa4455\\"></div>"; }, 400); return true;',
        'N static container: replace (old 40,356 -> new 300,356)': () => 'var s = document.getElementById("rx-s");' +
          ' setTimeout(function () { s.innerHTML = "<div style=\\"left:300px;top:356px;width:208px;height:60px;z-index:81;background-color:#44aa55\\"></div>"; }, 400); return true;',
        'O static container: card with sized img + bg-image': (u) => 'var s = document.getElementById("rx-s");' +
          ' setTimeout(function () { s.innerHTML = "<div style=\\"left:600px;top:300px;width:208px;height:117px;z-index:81;background-color:#1d1d25\\"><img src=\\"' + u + '\\" width=\\"208\\" height=\\"117\\" style=\\"left:0px;top:0px\\"></div>"; }, 400); return true;',
        'P static container emptied': () => 'var s = document.getElementById("rx-s"); setTimeout(function () { s.innerHTML = ""; }, 400); return true;',
        'Q display none, innerHTML, display block (one task)': () => 'c.innerHTML = "<div style=\\"left:40px;top:100px;width:208px;height:60px;background-color:#334455\\"></div>";' +
          ' setTimeout(function () { c.style.display = "none"; c.innerHTML = "<div style=\\"left:300px;top:100px;width:208px;height:60px;background-color:#553344\\"></div>"; c.style.display = "block"; }, 1200); return true;',
        'R new container per page: old removed, new appended': () => 'c.innerHTML = "<div id=\\"rx-p1\\" style=\\"left:0px;top:0px;width:960px;height:284px\\"><div style=\\"left:40px;top:100px;width:208px;height:60px;background-color:#334455\\"></div></div>";' +
          ' setTimeout(function () { var o = document.getElementById("rx-p1"); var n = document.createElement("div"); n.style.left = "0px"; n.style.top = "0px"; n.style.width = "960px"; n.style.height = "284px"; n.innerHTML = "<div style=\\"left:300px;top:100px;width:208px;height:60px;background-color:#553344\\"></div>"; c.removeChild(o); c.appendChild(n); }, 1200); return true;',
        'S text change inside an existing div (rel 40,100)': () => 'c.innerHTML = "<div id=\\"rx-t\\" style=\\"left:40px;top:100px;width:208px;height:24px;color:#ffffff\\">abc</div>";' +
          ' setTimeout(function () { document.getElementById("rx-t").innerHTML = "defgh"; }, 1200); return true;',
        'T innerHTML of an existing card div (rel 40,100): new child at 0,0': () => 'c.innerHTML = "<div id=\\"rx-t\\" style=\\"left:40px;top:100px;width:208px;height:117px;background-color:#1d1d25\\"></div>";' +
          ' setTimeout(function () { document.getElementById("rx-t").innerHTML = "<div style=\\"left:0px;top:0px;width:100px;height:20px;background-color:#ffffff\\"></div>"; }, 1200); return true;',
        'F release: src="" on a loaded img without width/height': null,
      };
      let n = 1;
      for (const name of Object.keys(exps)) {
        if (!exps[name]) continue;
        await t.eval(PRE + 'c.innerHTML = ""; window.__wh = ""; return true;');
        await sleep(1500);
        const a = await t.eval('return new Date().getTime();');
        const U = url(n++);
        await t.eval(PRE + exps[name](U));
        await sleep(2500);
        const info = await t.eval('return [window.__t || 0, window.__wh || ""];');
        const u = updates(a + (/^[QRST] /.test(name) ? 900 : 300), a + 2600);
        out(name.padEnd(48) + ' ' + u.length + ' upd, ' + Math.round(u.reduce((s, x) => s + x.w * x.h, 0) / 1000) + ' kpx: ' + u.map((x) => x.x + ',' + x.y + ' ' + x.w + 'x' + x.h).join('; ') + (info[1] ? '  (natural ' + info[1] + ')' : '') + '  requests ' + t.requests().filter((r) => r.indexOf(U.slice(ctx.server.length)) >= 0).length);
      }
      // release: the last box of A-type: src = '' on a loaded image without size attrs
      await t.eval(PRE + 'c.innerHTML = ""; var d = document.createElement("div"); d.style.left = "300px"; d.style.top = "32px"; d.style.width = "208px"; d.style.height = "117px"; c.appendChild(d); var im = document.createElement("img"); im.id = "rx-im"; im.style.left = "0px"; im.style.top = "0px"; d.appendChild(im); im.src = "' + url(9) + '"; return true;');
      await sleep(2500);
      let a = await t.eval('var im = document.getElementById("rx-im"); im.src = ""; return new Date().getTime();');
      await sleep(1500);
      let u = updates(a - 5, a + 1500);
      out('F src="" on a loaded img (no size attrs)'.padEnd(48) + ' ' + u.length + ' upd: ' + u.map((x) => x.x + ',' + x.y + ' ' + x.w + 'x' + x.h).join('; '));
      // G: replacing the container's innerHTML (old imgs released first vs not)
      await t.eval(PRE + 'c.innerHTML = ""; return true;');
      await sleep(1500);
      a = await t.eval(PRE + 'c.innerHTML = "<div style=\\"left:40px;top:32px;width:208px;height:117px\\"></div>"; return new Date().getTime();');
      await sleep(1500);
      u = updates(a - 5, a + 1500);
      out('G container innerHTML (one empty card)'.padEnd(48) + ' ' + u.length + ' upd: ' + u.map((x) => x.x + ',' + x.y + ' ' + x.w + 'x' + x.h).join('; '));
      await t.eval(PRE + 'c.parentNode.removeChild(c); return true;');
      t.expect(true, 'done');
    },
  },
];
