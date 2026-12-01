// Emulator only: a command channel from the host into the page. The host (atomically) rewrites ONE file,
// /mtd_down/widgets/emu-api/ctl/cmd.js, with the next command ("EmuCtl.run(N, function () { ... })");
// this poller reloads it as a <script> every 150 ms (Maple does not cache file:// scripts; a repeated
// XHR of a file:// URL never completes). The file always exists: polling a missing file makes Maple
// report a 404 each time, and after a few hundred of those exeDSP crashed in its error path. The result
// (JSON) goes to the host through alert() = out/js.log:  "[emu] done N <json>"  or  "[emu] fail N <msg>".
// EmuCtl.key('DOWN') hands a remote key to the app like the key anchor would (TV key codes).
var EmuCtl = { next: 0, el: null, tv: null };
(function (C) {
  try { C.tv = new Common.API.TVKeyValue(); } catch (e) { C.tv = null; }
  function json(v) {
    if (v === undefined || v === null) return 'null';
    if (typeof v === 'number' || typeof v === 'boolean') return String(v);
    if (typeof v === 'string') return '"' + v.replace(/[\\"]/g, '\\$&').replace(/\n/g, '\\n').replace(/[\u0000-\u001f]/g, ' ') + '"';
    var out = [], k;
    if (typeof v.length === 'number' && typeof v !== 'function') { for (k = 0; k < v.length; k++) out.push(json(v[k])); return '[' + out.join(',') + ']'; }
    for (k in v) if (typeof v[k] !== 'function') out.push(json(String(k)) + ':' + json(v[k]));
    return '{' + out.join(',') + '}';
  }
  C.key = function (name) {
    var app = window.SamsungMapleFin, c = C.tv ? C.tv['KEY_' + name] : undefined;
    if (c === undefined) throw new Error('unknown key ' + name);
    if (!app || !app.key) throw new Error('app not ready');
    app.key({ keyCode: c });
    return c;
  };
  C.run = function (n, fn) {
    if (n !== C.next) return;
    C.next++;
    var r;
    try { r = fn(); } catch (e) { alert('[emu] fail ' + n + ' ' + (e && e.message ? e.message : e)); return; }
    alert('[emu] done ' + n + ' ' + json(r));
  };
  function poll() {
    try {
      var head = document.getElementsByTagName('head')[0];
      if (C.el && C.el.parentNode) C.el.parentNode.removeChild(C.el);
      C.el = document.createElement('script');
      C.el.type = 'text/javascript';
      C.el.src = 'file:///mtd_down/widgets/emu-api/ctl/cmd.js';
      head.appendChild(C.el);
    } catch (e) { /* retry */ }
    setTimeout(poll, 150);
  }
  setTimeout(poll, 150);
  alert('[emu] EmuCtl ready');
})(EmuCtl);
