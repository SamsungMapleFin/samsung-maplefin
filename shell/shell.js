// SamsungMapleFin shell (release widget): tiny hand-written ES3 boot stage. Runs the app copy that is
// bundled in the widget, or a newer one served by the SamsungMapleFin server plugin
// ({server}/SamsungMapleFin/App/), so users sync the widget only once. See docs/self-update.md.
// Safety: a remote version that did not report "booted" within 20 s on the previous run is marked bad
// and never loaded again; the bundled copy is always the fallback.
var SamsungMapleFinShell = {
  version: 1, // SHELL version: the manifest's minShell must be <= this
  bundled: '__BUNDLED_VERSION__', // replaced at build time (vite.config.mjs)
  running: '',
  source: 'bundled', // 'bundled' | 'server'
  base: '',
  fs: null,
  state: null,
  started: false,
  t0: 0
};

(function (S) {
  function now() { return new Date().getTime(); }

  // ---- FileSystem (same files as the app: <widget id>/settings.json; ours: update.json) ----
  function fsInit() {
    try {
      S.fs = new FileSystem();
      if (!S.fs.isValidCommonPath(curWidget.id)) S.fs.createCommonDir(curWidget.id);
    } catch (e) { S.fs = null; }
  }
  function readFile(name) {
    if (!S.fs) return '';
    try {
      var f = S.fs.openCommonFile(curWidget.id + '/' + name, 'r');
      if (!f) return '';
      var s = f.readAll();
      S.fs.closeCommonFile(f);
      return s || '';
    } catch (e) { return ''; }
  }
  function writeFile(name, s) {
    if (!S.fs) return;
    try {
      var f = S.fs.openCommonFile(curWidget.id + '/' + name, 'w');
      f.writeLine(s);
      S.fs.closeCommonFile(f);
    } catch (e) {}
  }
  function parse(s) {
    try { return s ? eval('(' + s + ')') : null; } catch (e) { return null; }
  }
  function saveState() {
    var st = S.state, bad = [];
    for (var i = 0; i < st.bad.length; i++) bad.push('"' + String(st.bad[i]).replace(/"/g, '') + '"');
    writeFile('update.json', '{"pending":"' + String(st.pending || '').replace(/"/g, '') + '","lastGood":"' + String(st.lastGood || '').replace(/"/g, '') +
      '","bad":[' + bad.join(',') + ']}');
  }
  function crumb(s) {
    try { if (window.Loader && Loader.crumb) Loader.crumb('shell ' + s); } catch (e) {}
  }

  /** "0.5.24" > "0.5.9" */
  function newer(a, b) {
    var x = String(a).split('.'), y = String(b).split('.');
    for (var i = 0; i < Math.max(x.length, y.length); i++) {
      var p = parseInt(x[i] || '0', 10), q = parseInt(y[i] || '0', 10);
      if (p !== q) return p > q;
    }
    return false;
  }

  function server() {
    var o = parse(readFile('settings.json'));
    var v = o ? o.settings || o.jellycast : null; // 'jellycast': app <= 0.5.29
    var s = v ? parse(v) : null;
    return s && s.server ? String(s.server) : '';
  }

  // ---- loading the app ----
  function addCss(href) {
    var l = document.createElement('link');
    l.rel = 'stylesheet'; l.type = 'text/css'; l.href = href;
    document.getElementsByTagName('head')[0].appendChild(l);
  }
  function load(src, source, ver) {
    if (S.started) return;
    S.started = true;
    S.source = source;
    S.running = ver;
    S.base = source === 'server' ? src.replace(/app\.js(\?.*)?$/, '') : '';
    crumb('load ' + source + ' ' + ver);
    if (source === 'server') addCss(S.base + 'app.css?v=' + ver);
    else addCss('app.css');
    var sc = document.createElement('script');
    sc.type = 'text/javascript';
    sc.src = src;
    document.getElementsByTagName('head')[0].appendChild(sc);
    S.t0 = now();
    wait();
  }
  function wait() {
    var a = window.SamsungMapleFin;
    if (a && a.boot) {
      crumb('boot ' + S.source + ' ' + S.running);
      a.boot();
      return;
    }
    if (now() - S.t0 > 20000) {
      // the remote file never arrived / did not parse: bundled copy
      if (S.source === 'server') {
        S.state.bad.push(S.running);
        S.state.pending = '';
        saveState();
        S.started = false;
        load('app.js', 'bundled', S.bundled);
      }
      return;
    }
    setTimeout(wait, 150);
  }

  /** called by the app ~20 s after a successful start: this version is good */
  S.booted = function () {
    if (S.source !== 'server' || !S.state) return;
    S.state.pending = '';
    S.state.lastGood = S.running;
    saveState();
    crumb('booted ' + S.running);
  };

  /** keys before the app is there are dropped (the anchor calls this) */
  S.key = function (ev) {
    var a = window.SamsungMapleFin;
    if (a && a.key) a.key(ev || window.event);
  };

  S.start = function () {
    fsInit();
    var st = parse(readFile('update.json')) || {};
    S.state = { pending: st.pending || '', lastGood: st.lastGood || '', bad: st.bad || [] };
    if (S.state.pending) {
      // the previous run loaded this remote version and never reported "booted": crashed / hung
      S.state.bad.push(S.state.pending);
      S.state.pending = '';
      saveState();
    }
    var srv = server();
    if (!srv) return load('app.js', 'bundled', S.bundled);
    var base = srv + '/SamsungMapleFin/App/';
    var x = new XMLHttpRequest();
    var done = false;
    var timer = setTimeout(function () {
      if (done) return;
      done = true;
      try { x.abort(); } catch (e) {}
      load('app.js', 'bundled', S.bundled);
    }, 3000);
    x.onreadystatechange = function () {
      if (x.readyState !== 4 || done) return;
      done = true;
      clearTimeout(timer);
      var m = x.status === 200 ? parse(x.responseText) : null;
      var bad = false;
      if (m) for (var i = 0; i < S.state.bad.length; i++) if (S.state.bad[i] === m.version) bad = true;
      if (m && m.version && newer(m.version, S.bundled) && Number(m.minShell || 1) <= S.version && !bad) {
        S.state.pending = m.version;
        saveState();
        load(base + 'app.js?v=' + m.version, 'server', m.version);
      } else load('app.js', 'bundled', S.bundled);
    };
    try {
      x.open('GET', base + 'manifest.json?t=' + now(), true);
      x.send(null);
    } catch (e) {
      done = true;
      clearTimeout(timer);
      load('app.js', 'bundled', S.bundled);
    }
  };
})(SamsungMapleFinShell);
