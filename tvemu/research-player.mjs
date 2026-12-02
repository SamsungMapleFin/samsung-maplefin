// Research (not a regression test): the REAL native player plugin in the emulator. Does Play() block
// the JS thread, and on what (playlist, first segment)? A local HTTP server answers an HLS playlist
// at once and holds the first segment back for SEG_DELAY ms; the page logs when Play() returns.
//   TVEMU_STDOUT=1 TVEMU_ENV=HWSHIM_PLAYER=1,HWSHIM_LINEBUF=1 [SEG_DELAY=6000] [PLAY_MODE=init] \
//     node tvemu/run.mjs --tests research-player
// HWSHIM_PLAYER=1 fills the globals the TV boot would create (model info, TDBuilder device table) with
// null devices: the firmware's player then opens the HLS stream for real (HASWR / libcurl, see
// out/stdout.log); there is no decoder, so it never reaches 'playing' and sends no events.
// Findings: out/research-player.txt. Results 2026-12-01 (docs/native-player.md): Play() returns in
// ~13 ms (the open runs in the player's own thread); Stop() while the stream is still opening blocks
// the JS thread until the open is over (14.6 s with a 6 s segment delay), ~1.1 s after it.
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { writeFileSync, readFileSync, existsSync } from 'node:fs';

const HERE = new URL('.', import.meta.url).pathname;
const OUTD = (process.env.TVEMU_OUTDIR || HERE + 'out').replace(/\/$/, '') + '/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const lines = [];
const out = (s) => {
  lines.push(s);
  console.log('[research] ' + s);
  writeFileSync(OUTD + 'research-player.txt', lines.join('\n') + '\n');
};

const SEG_DELAY = Number(process.env.SEG_DELAY || 6000);
const T0 = Date.now();
const rel = () => Date.now() - T0;
// a real 6 s H.264/AAC TS segment (ffmpeg test source), else sync bytes only
function segment() {
  const f = OUTD + 'research-seg.ts';
  if (!existsSync(f)) {
    try {
      execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=25', '-f', 'lavfi', '-i', 'sine=frequency=440', '-t', '6',
        '-c:v', 'libx264', '-profile:v', 'main', '-level', '4.0', '-pix_fmt', 'yuv420p', '-g', '25', '-c:a', 'aac', '-ac', '2', '-f', 'mpegts', f]);
    } catch (e) {
      return Buffer.alloc(188 * 2000, 0x47);
    }
  }
  return readFileSync(f);
}
const TS = segment();

function startServer() {
  return new Promise((res) => {
    const srv = createServer((req, rsp) => {
      const t = rel();
      out('srv +' + t + ' ms ' + req.method + ' ' + req.url + ' (' + (req.headers['user-agent'] || '') + ')');
      if (req.url.indexOf('.m3u8') >= 0) {
        let pl = '#EXTM3U\n#EXT-X-TARGETDURATION:6\n#EXT-X-MEDIA-SEQUENCE:0\n';
        for (let i = 0; i < 20; i++) pl += '#EXTINF:6,\nseg' + i + '.ts\n';
        pl += '#EXT-X-ENDLIST\n';
        rsp.writeHead(200, { 'Content-Type': 'application/vnd.apple.mpegurl', 'Content-Length': Buffer.byteLength(pl) });
        rsp.end(req.method === 'HEAD' ? '' : pl);
        return;
      }
      const send = () => {
        out('srv +' + rel() + ' ms answering ' + req.method + ' ' + req.url);
        rsp.writeHead(200, { 'Content-Type': 'video/mp2t', 'Content-Length': TS.length });
        rsp.end(req.method === 'HEAD' ? '' : TS);
      };
      if (/seg0\.ts/.test(req.url)) setTimeout(send, SEG_DELAY);
      else send();
    });
    srv.listen(0, '127.0.0.1', () => res(srv));
  });
}

export const TESTS = [
  {
    name: 'research-player',
    async run(t) {
      const srv = await startServer();
      const url = 'http://127.0.0.1:' + srv.address().port + '/main.m3u8|COMPONENT=HLS';
      out('seg0 delay ' + SEG_DELAY + ' ms, url ' + url);
      // a real player object (the app's own is replaced by EmuPlayer.js in the emulator)
      const r = await t.eval(
        'var h = document.createElement("div"); h.style.position = "absolute"; h.style.left = "0px"; h.style.top = "0px"; document.body.appendChild(h);' +
          'h.innerHTML = \'<object id="rplayer" border=0 classid="clsid:SAMSUNG-INFOLINK-PLAYER" style="position:absolute;left:0px;top:0px;width:960px;height:540px"></object>\';' +
          'var p = document.getElementById("rplayer"); window.__EV = [];' +
          'var names = ["OnConnectionFailed","OnStreamNotFound","OnNetworkDisconnected","OnRenderError","OnStreamInfoReady","OnBufferingStart","OnBufferingProgress","OnBufferingComplete","OnCurrentPlayTime","OnRenderingComplete"];' +
          'window.RP = {}; for (var i = 0; i < names.length; i++) { (function (n) { window.RP[n] = function (a) { window.__EV.push(n + " +" + (new Date().getTime() - window.__T0) + (a !== undefined ? " " + a : "")); }; p[n] = "RP." + n; })(names[i]); }' +
          'return [typeof p.Play, typeof p.InitPlayer, typeof p.StartPlayback, typeof p.SetInitialBuffer];',
      );
      out('player object: Play ' + r[0] + ', InitPlayer ' + r[1] + ', StartPlayback ' + r[2] + ', SetInitialBuffer ' + r[3]);
      const mode = process.env.PLAY_MODE || 'play';
      const call =
        mode === 'init'
          ? 'var a = p.InitPlayer(U); window.__C.push("InitPlayer=" + a + " +" + (new Date().getTime() - window.__T0)); var b = p.StartPlayback(0); window.__C.push("StartPlayback=" + b + " +" + (new Date().getTime() - window.__T0));'
          : 'var a = p.Play(U); window.__C.push("Play=" + a + " +" + (new Date().getTime() - window.__T0));';
      await t.eval(
        'var p = document.getElementById("rplayer"); var U = ' + JSON.stringify(url) + '; window.__C = []; window.__DONE = 0;' +
          'setTimeout(function () { window.__T0 = new Date().getTime(); ' + call + ' window.__DONE = new Date().getTime() - window.__T0; }, 50); return 1;',
      );
      out('host +' + rel() + ' ms: ' + mode + ' scheduled');
      // poll: the page answers only when its JS thread is free
      const t1 = Date.now();
      let answered = 0;
      while (Date.now() - t1 < SEG_DELAY + 20000) {
        try {
          const s = await t.eval('return [window.__DONE, window.__C.join(", "), window.__EV.join(", ")];', 3000);
          if (!answered && s[0]) {
            answered = 1;
            out('host +' + rel() + ' ms: page answers; ' + mode + ' returned after ' + s[0] + ' ms: ' + s[1]);
          }
          if (answered && Date.now() - t1 > SEG_DELAY + 4000) {
            out('events: ' + s[2]);
            break;
          }
        } catch (e) {
          out('host +' + rel() + ' ms: page busy (' + String(e.message).substring(0, 80) + ')');
        }
        await sleep(500);
      }
      try {
        const s = await t.eval('var p = document.getElementById("rplayer"); var t0 = new Date().getTime(); var r = p.Stop(); return [r, new Date().getTime() - t0, window.__EV.join(", ")];', 20000);
        out('Stop() = ' + s[0] + ' in ' + s[1] + ' ms; events ' + s[2]);
      } catch (e) {
        out('Stop(): ' + e.message);
      }
      srv.close();
      t.expect(true, 'research done (out/research-player.txt)');
    },
  },
];
