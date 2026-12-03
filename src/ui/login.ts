// Login (DOM): Quick Connect (code tiles, polling) and user + password login. Text fields are
// edited with the TV's native IME (textinput.ts) or the on-screen keyboard fallback.
import { startRemoteSync } from '../remote';
import { t } from '../i18n';
import { clampHtml } from './text';
import { pluginHint } from './hint';
import { type AuthResult, api, errStatus } from '../jellyfin/api';
import { detectPlugin } from '../jellyfin/stream';
import { loadUserPrefs } from '../jellyfin/tracks';
import { errText, go, hideBackdrop, reportError, reset, screenRoot, setHeaderTitle, type Screen, uiGen } from '../app';
import { log } from '../debug';
import type { Key } from '../platform/types';
import { saveSettings, settings } from '../settings';
import { asset, buildOnce, byId, disp, div, esc, setClass, setHtml, setText } from './dom';
import { cancelEdit, editText } from './textinput';
import { type PickItem, openPicker } from './picker';

interface Btn {
  id: string;
  label: string;
}

const FIELD_X = 220;
const FIELD_W = 520;
const USER_Y = 176;
const PW_Y = 254;

const L = {
  /** UI generation the DOM was built for (language switch rebuilds everything) */
  uiGen: -1,
  mode: 'qc' as 'qc' | 'pw',
  active: false,
  root: null as HTMLElement | null,
  qcEnabled: false,
  qcKnown: false,
  secret: '',
  code: '',
  serverName: '',
  pollTimer: 0 as unknown as ReturnType<typeof setInterval>,
  polling: false,
  gen: 0,
  user: '',
  pw: '',
  busy: false,
  editing: false,
  /** qc: button index; pw: 0 user field, 1 password field, 2 login button, 3 back button */
  focus: 0,
  qcButtons: [] as Btn[],
  /** /Users/Public: OK on the user field picks one of them ("Other" types a name) */
  users: [] as { Id: string; Name: string; HasPassword?: boolean }[],
};

function ensureRoot(): void {
  if (L.root && L.uiGen === uiGen()) return;
  L.uiGen = uiGen();
  const r = screenRoot('login');
  buildOnce(r, '<div id="lg-qc" style="left:0px;top:0px;width:960px;height:540px">' +
    asset('card', 160, 96, 640, 400) +
    '<div id="lg-title" class="t c s28 b c1" style="left:160px;top:118px;width:640px;height:34px"></div>' +
    '<div id="lg-server" class="t c s14 c2" style="left:160px;top:160px;width:640px;height:18px"></div>' +
    '<div id="lg-body" style="left:160px;top:186px;width:640px;height:160px"></div>' +
    '<div id="lg-status" class="t c s14 ca" style="left:160px;top:362px;width:640px;height:18px"></div>' +
    '<div id="lg-btns" style="left:160px;top:404px;width:640px;height:44px"></div>' +
    '</div>' +
    '<div id="lg-pw" style="left:0px;top:0px;width:960px;height:540px;display:none">' +
    asset('card-pw', 140, 72, 680, 440) +
    div('t c s24 b c1', 140, 96, 680, 30, esc(t('manualLogin'))) +
    div('t s13 c2', FIELD_X, USER_Y - 22, 300, 18, esc(t('username'))) +
    '<div id="lg-f0" class="fld" style="left:' + FIELD_X + 'px;top:' + USER_Y + 'px;width:' + FIELD_W + 'px;height:46px"></div>' +
    '<div id="lg-v0" class="t s18 c1" style="left:' + (FIELD_X + 18) + 'px;top:' + (USER_Y + 12) + 'px;width:' + (FIELD_W - 36) + 'px;height:24px"></div>' +
    div('t s13 c2', FIELD_X, PW_Y - 22, 300, 18, esc(t('password'))) +
    '<div id="lg-f1" class="fld" style="left:' + FIELD_X + 'px;top:' + PW_Y + 'px;width:' + FIELD_W + 'px;height:46px"></div>' +
    '<div id="lg-v1" class="t s18 c1" style="left:' + (FIELD_X + 18) + 'px;top:' + (PW_Y + 12) + 'px;width:' + (FIELD_W - 36) + 'px;height:24px"></div>' +
    '<div id="lg-b2" class="btn" style="left:262px;top:334px;width:210px;height:44px">' + esc(t('signIn')) + '</div>' +
    '<div id="lg-b3" class="btn" style="left:488px;top:334px;width:210px;height:44px">' + esc(t('back')) + '</div>' +
    '<div id="lg-pstatus" class="t c s14 ca" style="left:140px;top:396px;width:680px;height:18px"></div>' +
    '</div>');
  L.root = r;
}

// ---------------- Quick Connect view ----------------

function renderQc(): void {
  setText(byId('lg-title'), L.qcKnown ? t('signIn') : t('connectToServer') + '\u2026');
  setText(byId('lg-server'), settings.server + (L.serverName ? '  •  ' + L.serverName : ''));
  if (!L.qcKnown) {
    setHtml(byId('lg-body'), '');
    return;
  }
  let h: string;
  if (L.qcEnabled) {
    h = div('c s13 c0', 30, 0, 580, 36, clampHtml(t('qcDescription'), 580, 13, 2));
    for (let i = 0; i < 6; i++) {
      const ch = L.code.charAt(i);
      h += asset('digit', 98 + i * 76, 44, 64, 84) + div('c s46 b c1', 98 + i * 76, 44, 64, 84, esc(ch));
    }
  } else {
    h =
      div('t c s16 c0', 0, 14, 640, 20, esc(t('qcNotActive'))) +
      div('t c s14 c2', 0, 50, 640, 18, esc(t('qcNotAvailable')));
  }
  setHtml(byId('lg-body'), h);
}

function renderQcButtons(): void {
  const b = L.qcButtons;
  // up to 3 narrow (186 px) pills inside the 640 px card, 12 px gaps, label clipped with an ellipsis
  const x0 = Math.round((640 - (b.length * 198 - 12)) / 2);
  let h = '';
  for (let i = 0; i < b.length; i++) {
    h += '<div id="lg-q' + i + '" class="' + (i === L.focus ? 'btnnf' : 'btnn') + '" style="left:' + (x0 + i * 198) + 'px;top:0px;width:186px;height:44px">' +
      '<div class="t c" style="left:12px;top:0px;width:162px;height:44px">' + esc(b[i].label) + '</div></div>';
  }
  setHtml(byId('lg-btns'), h);
}

function buildButtons(): void {
  const btns: Btn[] = [{ id: 'pw', label: t('manualLogin') }];
  if (L.qcEnabled) btns.unshift({ id: 'qc', label: t('refresh') });
  btns.push({ id: 'server', label: t('changeServer') });
  L.qcButtons = btns;
  L.focus = 0;
  renderQcButtons();
}

function setStatus(t: string): void {
  setText(byId(L.mode === 'pw' ? 'lg-pstatus' : 'lg-status'), t);
}

// ---------------- password view ----------------

function pwFocusClass(i: number): string {
  if (i < 2) return i === L.focus ? 'fldf' : 'fld';
  return i === L.focus ? 'btnf' : 'btn';
}

function renderPwValues(): void {
  setHtml(byId('lg-v0'), L.user ? esc(L.user) : '');
  setHtml(byId('lg-v1'), L.pw ? new Array(L.pw.length + 1).join('\u2022') : '');
}

function pwFocus(n: number): void {
  const o = L.focus;
  L.focus = n;
  setClass(byId(o < 2 ? 'lg-f' + o : 'lg-b' + o), pwFocusClass(o));
  setClass(byId(n < 2 ? 'lg-f' + n : 'lg-b' + n), pwFocusClass(n));
}

function showMode(m: 'qc' | 'pw'): void {
  L.mode = m;
  disp(byId('lg-qc'), m === 'qc');
  disp(byId('lg-pw'), m === 'pw');
}

function enterPw(): void {
  showMode('pw');
  if (!L.user) L.user = settings.userName;
  L.focus = L.user ? 1 : 0;
  for (let i = 0; i < 4; i++) setClass(byId(i < 2 ? 'lg-f' + i : 'lg-b' + i), pwFocusClass(i));
  renderPwValues();
  setStatus('');
}

function leavePw(): void {
  showMode('qc');
  L.focus = 0;
  renderQcButtons();
  setStatus(L.code ? t('qcAuthorizeCode', L.code) : '');
}

/** user field: a list of the server's public users, or the keyboard when there are none */
function pickUser(): void {
  if (!L.users.length) {
    editField(0);
    return;
  }
  const items: PickItem[] = [];
  for (let i = 0; i < L.users.length; i++) items.push({ label: L.users[i].Name, value: L.users[i].Name });
  items.push({ label: t('other') + '\u2026', value: '\u0000' });
  openPicker(t('username'), items, L.user, function (v: string) {
    if (v === '\u0000') {
      editField(0);
      return;
    }
    L.user = v;
    renderPwValues();
    let pw = true;
    for (let j = 0; j < L.users.length; j++) if (L.users[j].Name === v && L.users[j].HasPassword === false) pw = false;
    if (!pw) {
      // no password on this account: sign in at once
      L.pw = '';
      pwFocus(2);
      submitPw();
    } else pwFocus(1);
  });
}

function editField(i: number): void {
  L.editing = true;
  editText({
    title: i === 0 ? t('username') : t('password'),
    x: FIELD_X,
    y: i === 0 ? USER_Y : PW_Y,
    w: FIELD_W,
    h: 46,
    value: i === 0 ? L.user : L.pw,
    password: i === 1,
    onDone: function (v: string) {
      L.editing = false;
      if (i === 0) L.user = v;
      else L.pw = v;
      renderPwValues();
      if (i === 0 && !L.pw) pwFocus(1);
      else if (i === 1) pwFocus(2);
    },
    onCancel: function () {
      L.editing = false;
    },
  });
}

// ---------------- logic ----------------

function stopPolling(): void {
  clearInterval(L.pollTimer);
  L.polling = false;
}

function onAuth(r: AuthResult): void {
  settings.token = r.AccessToken;
  settings.userId = r.User.Id;
  settings.userName = r.User.Name;
  saveSettings();
  log('login', 'ok user=' + r.User.Name);
  stopPolling();
  detectPlugin().then(
    (ok) => {
      pluginHint(ok);
      startRemoteSync();
    },
    () => {},
  );
  loadUserPrefs();
  reset('home');
}

function startQc(): void {
  stopPolling();
  L.code = '';
  L.secret = '';
  const gen = ++L.gen;
  setStatus('\u2026');
  api.qcInitiate().then(
    (r) => {
      if (gen !== L.gen) return;
      L.secret = r.Secret;
      L.code = r.Code;
      log('login', 'quick connect code ' + r.Code);
      if (L.active) renderQc();
      setStatus(t('qcAuthorizeCode', r.Code));
      L.pollTimer = setInterval(pollQc, 3000);
    },
    (e) => {
      reportError('qc initiate', e);
      setStatus(t('loginFailure') + ': ' + errText(e));
    },
  );
}

function pollQc(): void {
  if (L.polling || !L.secret) return;
  L.polling = true;
  const secret = L.secret;
  api.qcState(secret).then(
    (st) => {
      L.polling = false;
      if (!st || !st.Authenticated || secret !== L.secret) return;
      stopPolling();
      setStatus('\u2026');
      api.qcAuthenticate(secret).then(onAuth, (e) => {
        reportError('qc auth', e);
        setStatus(t('loginFailure') + ': ' + errText(e));
      });
    },
    (e) => {
      L.polling = false;
      const s = errStatus(e);
      if (s === 404 || s === 401 || s === 400) {
        log('login', 'quick connect code expired, new code');
        startQc();
      }
    },
  );
}

function submitPw(): void {
  if (L.busy) return;
  if (!L.user) {
    setStatus(t('username') + '?');
    pwFocus(0);
    return;
  }
  L.busy = true;
  setStatus('\u2026');
  api.authenticateByName(L.user, L.pw).then(
    (r) => {
      L.busy = false;
      L.pw = '';
      onAuth(r);
    },
    (e) => {
      L.busy = false;
      reportError('login pw', e);
      setStatus(errStatus(e) === 401 ? t('invalidUser') : t('loginFailure') + ': ' + errText(e));
    },
  );
}

function pwKey(k: Key): boolean {
  const f = L.focus;
  if (k === 'up') {
    if (f === 1) pwFocus(0);
    else if (f >= 2) pwFocus(1);
  } else if (k === 'down') {
    if (f === 0) pwFocus(1);
    else if (f === 1) pwFocus(2);
  } else if (k === 'left') {
    if (f === 3) pwFocus(2);
  } else if (k === 'right') {
    if (f === 2) pwFocus(3);
  } else if (k === 'enter') {
    if (f === 0) pickUser();
    else if (f === 1) editField(f);
    else if (f === 2) submitPw();
    else leavePw();
  } else if (k === 'green') submitPw();
  else if (k === 'back') leavePw();
  else return false;
  return true;
}

export const loginScreen: Screen = {
  name: 'login',
  header: true,
  enter() {
    L.active = true;
    ensureRoot();
    setHeaderTitle('');
    showMode('qc');
    L.qcKnown = false;
    L.code = '';
    hideBackdrop();
    buildButtons();
    renderQc();
    setStatus('');
    api.publicInfo().then(
      (info) => {
        L.serverName = info.ServerName + ' ' + info.Version;
        if (L.active) setText(byId('lg-server'), settings.server + '  •  ' + L.serverName);
      },
      () => {},
    );
    L.users = [];
    api.publicUsers().then(
      (u) => {
        L.users = u || [];
        log('login', L.users.length + ' public users');
      },
      () => {},
    );
    api.qcEnabled().then(
      (on) => {
        L.qcEnabled = on;
        L.qcKnown = true;
        if (!L.active) return;
        if (L.mode === 'qc') buildButtons();
        renderQc();
        if (on) startQc();
      },
      (e) => {
        reportError('qc enabled', e);
        L.qcEnabled = false;
        L.qcKnown = true;
        if (L.mode === 'qc') buildButtons();
        renderQc();
        setStatus(t('unableToConnect'));
      },
    );
  },
  leave() {
    L.active = false;
    stopPolling();
    L.gen++;
    if (L.editing) cancelEdit();
    L.editing = false;
  },
  key(k: Key) {
    if (L.mode === 'pw') return pwKey(k);
    if (k === 'left' || k === 'right') {
      const n = L.focus + (k === 'left' ? -1 : 1);
      if (n >= 0 && n < L.qcButtons.length) {
        setClass(byId('lg-q' + L.focus), 'btnn');
        L.focus = n;
        setClass(byId('lg-q' + n), 'btnnf');
      }
      return true;
    }
    if (k === 'up' || k === 'down') return true;
    if (k === 'enter') {
      const b = L.qcButtons[L.focus];
      if (b && b.id === 'qc') startQc();
      else if (b && b.id === 'pw') enterPw(); // Quick Connect keeps polling meanwhile
      else if (b && b.id === 'server') go('server');
      return true;
    }
    return false;
  },
  describe() {
    return L.mode + (L.code ? ' code=' + L.code : '') + ' focus=' + L.focus;
  },
};
