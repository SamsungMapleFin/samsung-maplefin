// check-css: skip (gallery only, never bundled for the TV)
// Screen gallery: every screen / state of the app with fixture data, one fresh boot per state
// (?state=<name>&lang=<code>). Used by people (gallery.html in `npm run dev`) and by
// `npm run gallery:shots` (Playwright screenshots into gallery/shots/).
import '../src/ui/app.css';
import { config } from '../src/config';
import { boot, debugCommand, keyEvent } from '../src/main';
import { app, go, toast } from '../src/app';

const MOVIES_VIEW = { Id: 'v1', Name: 'Movies', Type: 'CollectionFolder', CollectionType: 'movies' };
import { emulator } from '../src/platform/emulator';
import type { Player, PlayerEvents } from '../src/platform/types';
import { LANGS } from '../src/i18n';
import { fixture } from './fixtures';

type Step = [number, () => void];

const W = window as unknown as { JellyCast: unknown; SamsungMapleFin: unknown; __galleryReady: boolean; __galleryStates: string[] };

function k(name: string): () => void {
  return () => debugCommand({ cmd: 'key', text: name });
}
function nav(where: string): () => void {
  return () => debugCommand({ cmd: 'navigate', text: where });
}
function keys(...names: string[]): Step[] {
  return names.map((n) => [250, k(n)] as Step);
}

/** state -> logged in?, steps after boot */
const STATES: { [name: string]: { login: boolean; steps: Step[] } } = {
  'login-quickconnect': { login: false, steps: [] },
  'login-password': { login: false, steps: [[400, k('right')], [200, k('enter')]] },
  'login-password-osk': { login: false, steps: [[400, k('right')], [200, k('enter')], [300, k('enter')]] },
  server: { login: false, steps: [[200, nav('server')]] },
  home: { login: true, steps: [] },
  'home-header-bar': { login: true, steps: keys('up') },
  'home-latest-row': { login: true, steps: keys('down', 'down') },
  'home-next-up': { login: true, steps: keys('down') },
  'login-users': { login: false, steps: [[400, k('right')], [200, k('enter')], [300, k('up')], [200, k('enter')]] },
  'library-bar': { login: true, steps: [[200, () => go('library', { view: MOVIES_VIEW })] as Step].concat(keys('up', 'right')) },
  'library-sort': { login: true, steps: [[200, () => go('library', { view: MOVIES_VIEW })] as Step].concat(keys('up', 'right', 'enter')) },
  'details-movie-buttons2': { login: true, steps: [[200, nav('details:m2')] as Step].concat(keys('down', 'right', 'right')) },
  'details-movie-more': { login: true, steps: [[200, nav('details:m2')], [1500, k('down')], [200, k('down')]] },
  'details-movie-cast': { login: true, steps: [[200, nav('details:m2')], [1500, k('down')], [200, k('down')], [200, k('down')]] },
  'details-movie-extras': { login: true, steps: [[200, nav('details:m2')], [1500, k('down')], [200, k('down')], [200, k('down')], [200, k('down')], [200, k('down')]] },
  'details-series-buttons': { login: true, steps: [[200, nav('details:s1')] as Step].concat(keys('up')) },
  'player-skip-intro': { login: true, steps: [[200, () => debugCommand({ cmd: 'playitem', text: 'm2', start: 330 })], [1500, () => {}]] },
  'player-scenes': { login: true, steps: [[200, () => debugCommand({ cmd: 'playitem', text: 'm2', start: 30 })], [900, k('info')], [200, k('down')], [200, k('right')], [200, k('enter')]] },
  'settings-segments': { login: true, steps: [[300, k('blue')]].concat(keys('down', 'enter', 'down', 'down', 'down', 'down', 'enter')) as Step[] },
  library: { login: true, steps: [[200, () => go('library', { view: MOVIES_VIEW })]] },
  'library-page-2': { login: true, steps: [[200, () => go('library', { view: MOVIES_VIEW })] as Step].concat(keys('down')) },
  'details-movie': { login: true, steps: [[200, nav('details:m2')]] },
  'details-movie-tracks': { login: true, steps: [[200, nav('details:m2')] as Step].concat(keys('down', 'enter')) },
  'details-series': { login: true, steps: [[200, nav('details:s1')]] },
  'details-series-episodes': { login: true, steps: [[200, nav('details:s1')] as Step].concat(keys('down', 'down')) },
  'details-episode': { login: true, steps: [[200, nav('details:e1_2')]] },
  'search-osk': { login: true, steps: [[200, nav('search')]] },
  'search-results': { login: true, steps: [[200, nav('search')] as Step].concat(keys('enter', 'enter', 'down', 'down', 'down', 'down', 'right', 'right', 'right', 'right', 'enter')) },
  'player-osd': { login: true, steps: [[200, () => debugCommand({ cmd: 'playitem', text: 'm2', start: 330 })], [900, k('info')]] },
  'player-seek-preview': { login: true, steps: [[200, () => debugCommand({ cmd: 'playitem', text: 'm2', start: 330 })], [900, k('right')], [150, k('right')], [150, k('right')], [600, () => {}]] },
  'player-osd-buttons': { login: true, steps: [[200, () => debugCommand({ cmd: 'playitem', text: 'm2', start: 330 })], [900, k('info')], [200, k('down')]] },
  'player-track-menu': { login: true, steps: [[200, () => debugCommand({ cmd: 'playitem', text: 'm2', start: 330 })], [900, k('green')]] },
  'player-info-panel': { login: true, steps: [[200, () => debugCommand({ cmd: 'playitem', text: 'm2', start: 330 })], [900, k('info')], [200, k('down')], [200, k('right')], [200, k('enter')]] },
  settings: { login: true, steps: [[300, k('blue')]] },
  logs: { login: true, steps: [[300, k('blue')], [200, k('up')], [100, k('up')]].concat(keys('down', 'down', 'down', 'down', 'down', 'enter')) as Step[] },
  'toast-info': { login: true, steps: [[300, () => toast('An example information message, long enough to check the clipping of long texts', 'info', 60000)]] },
  'toast-error': { login: true, steps: [[300, () => toast('Error: The video codec is not supported (VAAPI) - a very long error text that must be clipped', 'error', 60000)]] },
};
W.__galleryStates = Object.keys(STATES);

const q = /[?&]state=([^&]*)/.exec(location.search);
const state = q ? decodeURIComponent(q[1]) : 'home';
const lq = /[?&]lang=([^&]*)/.exec(location.search);
const sq = /[?&]server=([^&]*)/.exec(location.search);
const lang = lq ? decodeURIComponent(lq[1]) : 'en';

// ---- sidebar ----
const sel = document.getElementById('lang') as HTMLSelectElement;
for (const l of ['en'].concat(LANGS)) {
  const o = document.createElement('option');
  o.value = l;
  o.textContent = l;
  if (l === lang) o.selected = true;
  sel.appendChild(o);
}
sel.onchange = () => (location.search = '?state=' + state + '&lang=' + sel.value);
const list = document.getElementById('list') as HTMLElement;
for (const s of Object.keys(STATES)) {
  const a = document.createElement('a');
  a.href = '?state=' + s + '&lang=' + lang + (sq ? '&server=' + sq[1] : '');
  a.textContent = s;
  if (s === state) a.className = 'on';
  list.appendChild(a);
}

// ---- fixture server: fake XHR (+ images from the vite plugin at /fx/img) ----
// the fixture server: this dev server's /fx by default; the screenshot run passes
// ?server=http://jellyfin.local:8096 and routes that host to /fx (no localhost URLs in public shots)
const FX = sq ? decodeURIComponent(sq[1]) : location.origin + '/fx';
class FakeXHR {
  readyState = 0;
  status = 0;
  responseText = '';
  onreadystatechange: (() => void) | null = null;
  private m = 'GET';
  private u = '';
  open(m: string, u: string): void {
    this.m = m;
    this.u = u;
  }
  setRequestHeader(): void {}
  abort(): void {}
  send(): void {
    setTimeout(() => {
      const r = fixture(this.m, this.u);
      this.readyState = 4;
      this.status = r.status;
      this.responseText = r.body;
      if (this.onreadystatechange) this.onreadystatechange();
    }, 30);
  }
}
(window as unknown as { XMLHttpRequest: unknown }).XMLHttpRequest = FakeXHR;

// ---- stored settings for this state ----
const st = STATES[state] || STATES.home;
localStorage.setItem(
  'jc.jellycast',
  JSON.stringify(
    st.login
      ? { server: FX, token: 'tok', userId: 'u1', userName: 'Tester', deviceId: 'GALLERY', streamMode: 'auto', lang: lang, servers: [FX] }
      : { server: state === 'server' ? '' : FX, deviceId: 'GALLERY', streamMode: 'auto', lang: lang, servers: state === 'server' ? [FX, 'http://192.168.1.20:8096'] : [FX] },
  ),
);
localStorage.removeItem('jc.flags');

// ---- a player that "plays": time updates without any video ----
const fake = { ev: null as PlayerEvents | null, t: 0, timer: 0 as unknown as ReturnType<typeof setInterval> };
const player: Player = {
  play(_url, startSec) {
    fake.t = (startSec || 0) * 1000;
    setTimeout(() => {
      if (!fake.ev) return;
      fake.ev.onBuffering(false);
      fake.ev.onTime(fake.t);
    }, 100);
    clearInterval(fake.timer);
    fake.timer = setInterval(() => {
      fake.t += 1000;
      if (fake.ev) fake.ev.onTime(fake.t);
    }, 1000);
  },
  pause() {},
  resume() {},
  stop() {
    clearInterval(fake.timer);
  },
  jump(sec) {
    fake.t += sec * 1000;
  },
  setEvents(ev) {
    fake.ev = ev;
  },
  setVisible() {},
};
const platform = Object.assign({}, emulator, { player: player });

config.bridge = '';
config.bootDelayMs = 0;
config.useImageViewer = true;
const api = { key: keyEvent, cmd: debugCommand, app: app };
W.JellyCast = api;
W.SamsungMapleFin = api;
boot(platform);

// steps once the first screen had time to load its fixture data
let i = 0;
function next(): void {
  if (i >= st.steps.length) {
    setTimeout(() => (W.__galleryReady = true), 900);
    return;
  }
  const s = st.steps[i++];
  setTimeout(() => {
    s[1]();
    next();
  }, s[0]);
}
setTimeout(next, 900);
