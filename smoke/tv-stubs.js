// Samsung widget / DOM / plugin / XHR stubs for the SpiderMonkey 1.6 smoke test (ES3 only!).
// Loaded after toolchain/sm16/stubs.js (setTimeout queue + __drain) and before dist/app.js.
var __els = {};
var __calls = [];
var __files = {};
var __http = [];
var __httpAll = [];

var __ime = null;
// the widget manager passes the TV language in the URL
location.search = '?lang=pl&country=PL';     // last IMEShell instance (stub)
var __ivCalls = [];

// DOM work counters (deterministic repaint-cost proxy, smoke/scenario.js "DOM budget"): innerHTML writes
// (markup = with a tag), created elements, img src changes, style writes, detached Image loads
var __dom = { html: 0, markup: 0, create: 0, src: 0, style: 0, preload: 0 };
var __STYLE_PROPS = ['left', 'top', 'width', 'height', 'visibility', 'display', 'backgroundImage'];
function __style() {
  var st = { _v: {} };
  for (var i = 0; i < __STYLE_PROPS.length; i++) (function (k) {
    st.__defineSetter__(k, function (v) { __dom.style++; st._v[k] = v; });
    st.__defineGetter__(k, function () { return st._v[k] === undefined ? '' : st._v[k]; });
  })(__STYLE_PROPS[i]);
  return st;
}
function __domSnap() { var o = {}; for (var k in __dom) o[k] = __dom[k]; return o; }
function __domDelta(a) { var o = {}; for (var k in __dom) o[k] = __dom[k] - a[k]; return o; }

function __el(tag, id) {
  var e = { tagName: tag, id: id || '', style: __style(), className: '', childNodes: [], firstChild: null, offsetWidth: 10, offsetHeight: 10, _html: '', _attr: {}, parentNode: null };
  e.appendChild = function (c) {
    e.childNodes.push(c); e.firstChild = e.childNodes[0]; c.parentNode = e; if (c.id) __els[c.id] = c;
    if (c.tagName === 'script' && c.src && c.src.indexOf('ime2.js') >= 0) setTimeout(function () { __defineIme(); if (c.onload) c.onload(); }, 1);
    if (c.tagName === 'script' && c.src && c.src.indexOf('i18n/') >= 0) setTimeout(function () { try { load((typeof __DIST !== 'undefined' ? __DIST : 'dist/') + c.src); } catch (e) { print('i18n load failed ' + c.src + ' ' + e); } if (c.onload) c.onload(); }, 1);
    return c;
  };
  e.insertBefore = function (c) { return e.appendChild(c); };
  e.removeChild = function (c) { return c; };
  e.focus = function () { __calls.push('focus ' + e.id); };
  e.blur = function () {};
  e.getAttribute = function (k) { return e._attr[k] === undefined ? null : e._attr[k]; };
  e.setAttribute = function (k, v) { if (k === 'src') { __dom.src++; if (tag === 'img') { e._src = String(v); e.complete = !!v; } } e._attr[k] = String(v); };
  e.removeAttribute = function (k) { delete e._attr[k]; };
  e.getElementsByTagName = function () { return []; };
  e.__defineSetter__('innerHTML', function (h) {
    __dom.html++;
    if (String(h).indexOf('<') >= 0) __dom.markup++;
    e._html = String(h);
    e.childNodes = [];
    // register every id="..." as an element (keeps its src attribute), plugin objects get their API
    var re = /<(\w+)[^>]*\sid="([^"]+)"[^>]*>/g, m;
    while ((m = re.exec(e._html))) {
      var c = __el(m[1].toLowerCase(), m[2]);
      var sm = /\ssrc="([^"]*)"/.exec(m[0]);
      if (sm) c._attr.src = sm[1];
      if (m[2] === 'pluginImageViewer') __ivApi(c);
    }
    e.childNodes.push(__el('div', ''));
    e.firstChild = e.childNodes[0];
  });
  e.__defineGetter__('innerHTML', function () { return e._html; });
  if (tag === 'img') {
    // images "load" instantly (complete = true once src is set; onload is not fired, like Maple)
    e.__defineSetter__('src', function (v) { __dom.src++; e._src = v; e._attr.src = v === undefined ? undefined : String(v); e.complete = !!v; });
    e.__defineGetter__('src', function () { return e._src; });
  }
  if (id) __els[id] = e;
  return e;
}

// ImageViewer plugin API (records calls; events are fired by the scenario via JCIV.*)
function __ivApi(o) {
  o.InitPlayer = function (u) { __ivCalls.push('InitPlayer ' + u); return 1; };
  o.SetDisplayArea = function () { __ivCalls.push('SetDisplayArea'); };
  o.ShowImage = function () { __ivCalls.push('ShowImage'); return 1; };
  o.Stop = function () { __ivCalls.push('Stop'); };
  o.ClearScreen = function () { __ivCalls.push('ClearScreen'); };
}

// what ime2.js defines on the TV (only the parts the app uses)
function __defineIme() {
  IMEShell = function (id, cb) {
    var self = this;
    __ime = self;
    self.id = id;
    self.keys = {};
    self.setKeypadPos = function (x, y) { self.pos = x + ',' + y; };
    self.setString = function (v) { self.value = v; };
    self.setEnterFunc = function (f) { self.enter = f; };
    self.setKeyFunc = function (k, f) { self.keys[k] = f; };
    setTimeout(function () { cb(self); }, 1);
  };
  _g_ime = { deinit: function () { __calls.push('ime deinit'); } };
}

/** innerHTML a container was last given (text checks) */
function __html(id) { var e = __els[id]; return e ? e._html : ''; }
function __vis(id) { var e = __els[id]; return e ? e.style.visibility : 'missing'; }

function Image() {
  var self = this;
  this.width = 0; this.height = 0; this._attr = {};
  this.setAttribute = function (k, v) { self._attr[k] = v; };
  this.getAttribute = function (k) { return self._attr[k] === undefined ? null : self._attr[k]; };
  this.__defineSetter__('src', function (v) { if (v) { __dom.preload++; __preloads.push(String(v)); } self._src = v; });
  this.__defineGetter__('src', function () { return self._src; });
  // loads at once, except urls matching __imgHold (a slow / failing server image)
  this.__defineGetter__('complete', function () { return !!self._src && !(__imgHold && __imgHold.test(self._src)); });
}
/** every detached Image load (url), and a regex of urls that stay loading */
var __preloads = [];
/** request bodies ("METHOD url body") */
var __bodies = [];
var __imgHold = null;

var __head = __el('head', 'head');
document.getElementById = function (id) { return __els[id] || null; };
document.createElement = function (tag) { __dom.create++; return __el(tag, ''); };
document.getElementsByTagName = function (t) { if (t === 'head') return [__head]; var n = 0; for (var k in __els) n++; return { length: n }; };
document.body = __el('body', 'body');
__el('div', 'app');
__el('a', 'anchor');

var __volOwner = { 7: 'widget', 11: 'widget', 27: 'widget' };
var __player = __el('object', 'pluginPlayer');
__player.Play = function (u) { __calls.push('Play ' + u); return 1; };
__player.ResumePlay = function (u, s) { __calls.push('ResumePlay ' + s + ' ' + u); return 1; };
__player.Stop = function () { __calls.push('Stop'); };
__player.Pause = function () { __calls.push('Pause'); };
__player.Resume = function () { __calls.push('Resume'); };
__player.JumpForward = function (s) { __calls.push('JumpForward ' + s); };
__player.JumpBackward = function (s) { __calls.push('JumpBackward ' + s); };
__player.SetDisplayArea = function (x, y, w, h) { __calls.push('area ' + x + ',' + y + ' ' + w + 'x' + h); };
__player.GetVideoWidth = function () { return 1920; };
__player.GetVideoHeight = function () { return 800; };
var __audio = __el('object', 'pluginObjectAudio');
var __vol = { v: 20, m: 0 };
__audio.SetVolumeWithKey = function (k) { __vol.v += k === 0 ? 1 : -1; __calls.push('vol key ' + k); };
__audio.GetVolume = function () { return __vol.v; };
__audio.GetUserMute = function () { return __vol.m; };
__audio.SetUserMute = function (m) { __vol.m = m; __calls.push('mute ' + m); };
__player.SetTotalBufferSize = function () {};
__player.GetDuration = function () { return 1200000; };
__el('object', 'pluginObjectNNavi').GetDUID = function (mac) { return 'DUID-' + mac; };
__els['pluginObjectNNavi'].SetBannerState = function (s) { __calls.push('nnavi banner ' + s); };
__el('object', 'pluginObjectNetwork').GetMAC = function () { return '001122334455'; };
__el('object', 'pluginObjectTVMW');

var curWidget = { id: 'SamsungMapleFin' };
var Common = { API: {
  Widget: function () {
    // like the widget manager: 'ready' is handled later and registers the full-widget keys
    // (VOL+/VOL-/MUTE back to the widget = dead volume keys unless unregistered again afterwards)
    this.sendReadyEvent = function () { __calls.push('ready'); setTimeout(function () { __volOwner[7] = __volOwner[11] = __volOwner[27] = 'widget'; __calls.push('wm full-widget keys'); }, 200); };
    this.sendExitEvent = function () { __calls.push('exit'); };
    this.blockNavigation = function () { __calls.push('block'); };
  },
  Plugin: function () {
    this.unregistKey = function (k) { __calls.push('unregist ' + k); __volOwner[k] = 'tv'; };
    this.SetBannerState = function (s) { __calls.push('banner ' + s); };
    this.setOffScreenSaver = function () { __calls.push('saver off'); };
    this.setOnScreenSaver = function () { __calls.push('saver on'); };
  },
  TVKeyValue: function () {
    this.KEY_LEFT = 4; this.KEY_RIGHT = 5; this.KEY_UP = 29460; this.KEY_DOWN = 29461; this.KEY_ENTER = 29443;
    this.KEY_RETURN = 88; this.KEY_EXIT = 45; this.KEY_PLAY = 71; this.KEY_PAUSE = 74; this.KEY_STOP = 70;
    this.KEY_FF = 72; this.KEY_RW = 69; this.KEY_RED = 108; this.KEY_GREEN = 20; this.KEY_YELLOW = 21; this.KEY_BLUE = 22;
    this.KEY_INFO = 31; this.KEY_MUTE = 27; this.KEY_VOL_UP = 7; this.KEY_VOL_DOWN = 11; this.KEY_TOOLS = 75; this.KEY_0 = 17; this.KEY_1 = 101; this.KEY_2 = 98; this.KEY_3 = 6;
    this.KEY_4 = 8; this.KEY_5 = 9; this.KEY_6 = 10; this.KEY_7 = 12; this.KEY_8 = 13; this.KEY_9 = 14;
  }
} };

function FileSystem() {
  this.isValidCommonPath = function () { return true; };
  this.createCommonDir = function () { return true; };
  this.openCommonFile = function (p, mode) {
    if (mode === 'r' && __files[p] === undefined) return null;
    if (mode === 'w') __files[p] = '';
    return { readAll: function () { return __files[p]; }, writeLine: function (s) { __files[p] += s + '\n'; } };
  };
  this.closeCommonFile = function () {};
}

// timers with ids so clearTimeout really cancels; setInterval runs once (enough to exercise
// polling code paths without looping forever)
var __tid = 0;
var __byId = {};
setTimeout = function (fn, ms) {
  var t = { fn: fn, ms: ms || 0, seq: __timers.length + __tid };
  __tid++;
  __byId[__tid] = t;
  __timers.push(t);
  return __tid;
};
clearTimeout = function (id) { if (__byId[id]) __byId[id].fn = function () {}; };
setInterval = function (fn, ms) { return setTimeout(fn, ms); };
clearInterval = clearTimeout;

var __routes = [];
function __route(re, body) { __routes.push([re, body]); }

function XMLHttpRequest() {
  var x = this;
  x.readyState = 0; x.status = 0; x.responseText = '';
  x.open = function (m, u) { x._m = m; x._u = u; };
  x.setRequestHeader = function (k, v) { if (k === 'Authorization') x._auth = v; };
  x.abort = function () { __http.push('ABORT ' + x._u); };
  x.send = function (body) {
    __http.push(x._m + ' ' + x._u);
    __httpAll.push(x._m + ' ' + x._u);
    if (body) __bodies.push(x._m + ' ' + x._u + ' ' + body);
    // like Maple 5.1: a DELETE / PUT is never sent and never completes (readyState stays 1)
    if (x._m === 'DELETE' || x._m === 'PUT') return;
    setTimeout(function () {
      var resp = null;
      for (var i = 0; i < __routes.length; i++) {
        if (__routes[i][0].test(x._m + ' ' + x._u)) { resp = __routes[i][1]; break; }
      }
      if (typeof resp === 'function') resp = resp(x._m + ' ' + x._u, body); // dynamic answer (null = 404)
      if (resp === '__HANG__') return; // server still transcoding: no answer (yet)
      x.readyState = 4;
      x.status = resp === null ? 404 : 200;
      x.responseText = resp === null ? '' : resp;
      if (x.onreadystatechange) x.onreadystatechange();
    }, 1);
  };
}

// surface unhandled promise rejections (promise-polyfill warns through console)
var console = { log: function (a) { print('LOG ' + a); }, warn: function (a, b) { print('WARN ' + a + ' ' + b); }, error: function (a) { print('ERROR ' + a); } };
