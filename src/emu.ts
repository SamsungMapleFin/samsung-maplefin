// check-css: skip (emulator only, never bundled for the TV)
// Desktop emulator entry (vite dev server, index.html). Not part of the TV bundle.
import './ui/app.css';
import { config } from './config';
import { setLogSink } from './debug';
import { boot, debugCommand, keyEvent, mirrorChunk } from './main';
import { app } from './app';
import { emulator } from './platform/emulator';
import type { Key } from './platform/types';

// never touch the bridge from the emulator: its /tv/poll queue belongs to the real TV,
// and streams go straight to Jellyfin (CORS is open on the server)
config.bridge = '';
// 'auto' -> 'segments' here (no native HLS in the browser); forcing 'plugin' reports HLS unsupported
config.streamMode = 'auto';

// JellyCast.cmd({cmd:'navigate', text:'home'}) etc. from the devtools console = the bridge's remote commands
const api = { key: keyEvent, boot: () => boot(emulator), cmd: debugCommand, app: app, mirror: mirrorChunk };
const w = window as unknown as { JellyCast: unknown; MapleFin: unknown; SamsungMapleFin: unknown };
w.SamsungMapleFin = api;
w.MapleFin = api;
w.JellyCast = api; // the TV loader and index.html still call JellyCast.*

const logEl = document.getElementById('emu-log')!;
function addLog(type: string, msg: string): void {
  const d = new Date();
  const line = document.createElement('div');
  line.className = 'l-' + type.replace(/[^a-z]/g, '');
  const p = (n: number) => (n < 10 ? '0' : '') + n;
  line.textContent = p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds()) + ' ' + type + ': ' + msg;
  logEl.appendChild(line);
  while (logEl.childNodes.length > 400) logEl.removeChild(logEl.firstChild as Node);
  logEl.scrollTop = logEl.scrollHeight;
}
setLogSink(addLog);
window.addEventListener('error', (e) => addLog('error', 'uncaught ' + e.message + ' @' + e.filename + ':' + e.lineno));
window.addEventListener('unhandledrejection', (e) => addLog('error', 'unhandled rejection ' + String(e.reason)));

// keys that do not land on the anchor are lost, like on the TV
document.addEventListener(
  'keydown',
  (e) => {
    const a = document.getElementById('anchor');
    if (e.target !== a && !(e.target instanceof HTMLInputElement)) {
      if ([8, 13, 27, 32, 37, 38, 39, 40].indexOf(e.keyCode) >= 0) e.preventDefault();
      addLog('emu', 'key ' + e.key + ' DROPPED: anchor not focused (click the TV screen to refocus)');
    }
  },
  true,
);

// on-screen remote: mousedown + preventDefault keeps the anchor focused
const remote = document.getElementById('emu-remote')!;
remote.addEventListener('mousedown', (e) => {
  const t = (e.target as HTMLElement).closest<HTMLElement>('[data-k]');
  if (!t) return;
  e.preventDefault();
  emulator.press(t.getAttribute('data-k') as Key);
});
document.getElementById('emu-screen')!.addEventListener('mousedown', (e) => {
  e.preventDefault();
  emulator.focusAnchor();
});
(document.getElementById('emu-reset')!).addEventListener('click', () => {
  localStorage.removeItem('jc.jellycast');
  location.reload();
});

// TV rule (docs/PERFORMANCE.md): every <img> must be drawn at its natural size; flag violations
const SCALED: { [src: string]: boolean } = {};
function checkScaled(): void {
  const imgs = (document.getElementById('app')!).getElementsByTagName('img');
  for (let i = 0; i < imgs.length; i++) {
    const im = imgs[i];
    if (!im.complete || !im.naturalWidth) continue;
    if (im.naturalWidth !== im.width || im.naturalHeight !== im.height) {
      const k = im.src + ' ' + im.width + 'x' + im.height;
      if (!SCALED[k]) {
        SCALED[k] = true;
        addLog('error', 'SCALED IMAGE ' + im.naturalWidth + 'x' + im.naturalHeight + ' drawn at ' + im.width + 'x' + im.height + ': ' + im.src);
      }
    }
  }
}
setInterval(checkScaled, 1500);
(window as unknown as { emuScaled: unknown }).emuScaled = SCALED;

// scale the 960x540 screen to the available width
function fit(): void {
  const wrap = document.getElementById('emu-wrap')!;
  const tv = document.getElementById('emu-tv')!;
  const s = Math.min(1.5, (wrap.clientWidth - 8) / 960);
  tv.style.transform = 'scale(' + s + ')';
  (document.getElementById('emu-screen')!).style.height = Math.round(540 * s) + 'px';
  (document.getElementById('emu-screen')!).style.width = Math.round(960 * s) + 'px';
}
window.addEventListener('resize', fit);
fit();

boot(emulator);
