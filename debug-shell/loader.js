// SamsungMapleFin debug shell (loader): tiny, safe, self-debugging boot stage for the 2010 Samsung (Maple 5.1, JS 1.6).
// Hand-written ES3. Starts nothing heavy; connects to the bridge, reports the breadcrumb the previous
// run died at, and waits for commands. The real app (app.js) is loaded on request, either the copy
// bundled in the widget or a fresh build over HTTP (no widget re-sync needed).
// filled in by build.sh (BRIDGE_URL / DEV_URL)
var LOADER_BRIDGE = '@BRIDGE_URL@';
var LOADER_DEV = '@DEV_URL@';

var Loader = {
  version: 'loader-1',
  seq: 0,
  hb: 0,
  polling: false,
  stage: 'init',
  lines: [],
  fs: null,
  widgetAPI: null,
  prevCrumb: '',
  mode: 'dev'
};

Loader.q = function (v) { return encodeURIComponent(String(v)); };

Loader.beacon = function (url) {
  try { var x = new XMLHttpRequest(); x.open('GET', url, true); x.send(null); } catch (e) {}
};

Loader.log = function (type, msg) {
  Loader.seq++;
  var line = type + ': ' + msg;
  Loader.lines.push(line);
  if (Loader.lines.length > 18) Loader.lines.shift();
  var el = document.getElementById('ld');
  if (el && !Loader.appStarted) {
    var h = '';
    for (var i = 0; i < Loader.lines.length; i++) h += String(Loader.lines[i]).replace(/&/g, '&amp;').replace(/</g, '&lt;') + '<br>';
    el.innerHTML = h;
  }
  Loader.beacon(LOADER_BRIDGE + '/tv/event?seq=L' + Loader.seq + '&type=' + Loader.q('L.' + type) + '&msg=' + Loader.q(String(msg).substring(0, 1500)));
};

// ---- breadcrumbs: written to flash BEFORE each risky step; survive a TV reset ----
Loader.fsInit = function () {
  try {
    Loader.fs = new FileSystem();
    var d = curWidget.id;
    if (!Loader.fs.isValidCommonPath(d)) Loader.fs.createCommonDir(d);
  } catch (e) { Loader.fs = null; }
};
Loader.readFile = function (name) {
  if (!Loader.fs) return '';
  try {
    var f = Loader.fs.openCommonFile(curWidget.id + '/' + name, 'r');
    if (!f) return '';
    var s = f.readAll();
    Loader.fs.closeCommonFile(f);
    return s || '';
  } catch (e) { return ''; }
};
Loader.writeFile = function (name, s) {
  if (!Loader.fs) return;
  try {
    var f = Loader.fs.openCommonFile(curWidget.id + '/' + name, 'w');
    f.writeAll ? f.writeAll(s) : f.writeLine(s);
    Loader.fs.closeCommonFile(f);
  } catch (e) {}
};
Loader.crumb = function (s) {
  Loader.stage = s;
  Loader.writeFile('crumb.txt', new Date().getTime() + ' ' + s);
  Loader.log('crumb', s);
};

// ---- command channel (same /tv/poll protocol as the app; both may poll, both can eval) ----
Loader.poll = function () {
  Loader.hb++;
  if (Loader.polling) return;
  Loader.polling = true;
  var x = new XMLHttpRequest();
  Loader.px = x;
  x.open('GET', LOADER_BRIDGE + '/tv/poll?hb=' + Loader.hb + '&state=' + Loader.q('loader') + '&screen=' + Loader.q(Loader.stage) + '&mode=' + Loader.q(Loader.mode), true);
  x.onreadystatechange = function () {
    if (Loader.px.readyState !== 4) return;
    Loader.polling = false;
    if (Loader.px.status !== 200 || !Loader.px.responseText) return;
    var cmds;
    try { cmds = eval('(' + Loader.px.responseText + ')'); } catch (e) { return; }
    for (var i = 0; i < cmds.length; i++) Loader.exec(cmds[i]);
  };
  x.send(null);
};

Loader.exec = function (c) {
  var r = 'ok';
  try {
    if (c.cmd === 'eval') r = String(eval(c.code));
    else if (c.cmd === 'load') r = Loader.load(c.url || '');
    else if (c.cmd === 'boot') r = Loader.bootApp();
    else if (c.cmd === 'mode') { Loader.mode = c.text; Loader.writeFile('mode.txt', c.text); r = 'mode=' + c.text; }
    else if (c.cmd === 'exit') { Loader.widgetAPI.sendExitEvent(); }
    else if (window.SamsungMapleFin && SamsungMapleFin.cmd) r = String(SamsungMapleFin.cmd(c));
    else r = 'unknown ' + c.cmd;
  } catch (e) { r = 'EXC ' + e; }
  Loader.log('result', (c.id || '') + ' ' + c.cmd + ': ' + r);
};

// ---- load app.js: '' = bundled copy, 'dev' = latest build from the dev server, or any URL ----
Loader.load = function (url) {
  if (url === 'dev') url = LOADER_DEV + 'app.js?t=' + new Date().getTime();
  if (!url) url = 'app.js';
  if (url.indexOf(LOADER_DEV) === 0) {
    // fresh CSS too
    var l = document.createElement('link');
    l.rel = 'stylesheet'; l.type = 'text/css'; l.href = LOADER_DEV + 'app.css?t=' + new Date().getTime();
    document.getElementsByTagName('head')[0].appendChild(l);
  }
  Loader.crumb('load ' + url);
  window.SamsungMapleFin = undefined;
  var s = document.createElement('script');
  s.type = 'text/javascript';
  s.src = url;
  document.getElementsByTagName('head')[0].appendChild(s);
  Loader.loadT0 = new Date().getTime();
  Loader.waitLoaded();
  return 'loading ' + url;
};
Loader.waitLoaded = function () {
  if (window.SamsungMapleFin && SamsungMapleFin.boot) {
    Loader.crumb('loaded app ' + (SamsungMapleFin.config ? SamsungMapleFin.config.version : '?') + ' in ' + (new Date().getTime() - Loader.loadT0) + ' ms');
    if (Loader.autoBoot) Loader.bootApp();
    return;
  }
  if (new Date().getTime() - Loader.loadT0 > 30000) { Loader.log('error', 'app.js did not load in 30 s'); return; }
  setTimeout(Loader.waitLoaded, 200);
};

Loader.bootApp = function () {
  if (!window.SamsungMapleFin) return 'app not loaded';
  Loader.crumb('boot app');
  Loader.appStarted = true;
  var ld = document.getElementById('ld');
  if (ld) ld.style.display = 'none';
  SamsungMapleFin.boot();
  Loader.crumb('app booted');
  return 'booted';
};

Loader.key = function (ev) {
  ev = ev || window.event;
  if (Loader.appStarted && window.SamsungMapleFin && SamsungMapleFin.key) { SamsungMapleFin.key(ev); return; }
  var k = ev.keyCode;
  Loader.log('key', k);
  var t = Loader.tvKey;
  if (t && (k === t.KEY_RETURN || k === t.KEY_EXIT)) {
    try { Loader.widgetAPI.blockNavigation(ev); } catch (e) {}
    Loader.widgetAPI.sendExitEvent();
  } else if (t && k === t.KEY_ENTER) {
    // manual start without the PC: bundled app
    Loader.autoBoot = true;
    Loader.load('');
  }
};

Loader.boot = function () {
  Loader.widgetAPI = new Common.API.Widget();
  Loader.tvKey = new Common.API.TVKeyValue();
  Loader.widgetAPI.sendReadyEvent();
  try { document.getElementById('anchor').focus(); } catch (e) {}
  Loader.fsInit();
  Loader.prevCrumb = Loader.readFile('crumb.txt');
  Loader.mode = Loader.readFile('mode.txt').replace(/\s+/g, '') || 'dev';
  Loader.log('start', Loader.version + ' mode=' + Loader.mode + ' | previous run last crumb: ' + (Loader.prevCrumb || '(none)'));
  Loader.crumb('loader idle');
  setInterval(Loader.poll, 1000);
  setInterval(function () { Loader.log('hb', Loader.hb + ' stage=' + Loader.stage); }, 5000);
  if (Loader.mode === 'auto') {
    // normal use: start the bundled app after a short pause (PC not required)
    Loader.autoBoot = true;
    setTimeout(function () { Loader.load(''); }, 2000);
  } else {
    Loader.log('info', 'dev mode: waiting for commands (ENTER on the remote = start bundled app)');
  }
};
