// Emulator only: stand-in for the native player plugin (<object classid="clsid:SAMSUNG-INFOLINK-PLAYER">).
// The emulator has no multimedia hardware: a Play() on the real object crashes exeDSP. This plain element
// takes the same calls and fakes a playing video: buffering, then OnCurrentPlayTime every second (the
// callbacks are the global names the app sets as plugin properties, "JCPlayer.OnX"). Calls are logged.
// The "video": the item's backdrop from the same server (the TV shows the video plane under the page;
// the emulator has none and would show white there).
(function () {
  var el = document.getElementById('pluginPlayer');
  if (!el) return;
  var S = { t: 0, timer: 0, playing: false, paused: false };
  function cb(name, a) {
    var ref = el[name];
    if (typeof ref !== 'string' || ref.indexOf('JCPlayer.') !== 0 || !window.JCPlayer) return;
    var f = window.JCPlayer[ref.substring(9)];
    if (f) f(a);
  }
  function tick() {
    if (!S.playing) return;
    if (!S.paused) { S.t += 1000; cb('OnCurrentPlayTime', S.t); }
    S.timer = setTimeout(tick, 1000);
  }
  function picture(url) {
    var m = /^(https?:\/\/[^\/]+)\/(?:[A-Za-z]+\/)*?(?:Videos|Hls|Items)\/([0-9a-zA-Z_]+)\//.exec(String(url));
    el.style.backgroundColor = '#000000';
    el.innerHTML = m ? '<img src="' + m[1] + '/Items/' + m[2] + '/Images/Backdrop/0?fillWidth=960&fillHeight=540&quality=80&format=Jpg" width="960" height="540" style="position:absolute;left:0px;top:0px">' : '';
  }
  function start(sec) {
    clearTimeout(S.timer);
    S.t = (sec || 0) * 1000;
    S.playing = true;
    S.paused = false;
    setTimeout(function () {
      if (!S.playing) return;
      cb('OnBufferingStart');
      cb('OnBufferingComplete');
      cb('OnStreamInfoReady');
      cb('OnCurrentPlayTime', S.t);
      S.timer = setTimeout(tick, 1000);
    }, 300);
    return 1;
  }
  el.Play = function (url) { alert('[emu] player Play ' + url); picture(url); return start(0); };
  el.ResumePlay = function (url, sec) { alert('[emu] player ResumePlay ' + sec + ' ' + url); picture(url); return start(Number(sec) || 0); };
  el.Stop = function () { S.playing = false; clearTimeout(S.timer); el.innerHTML = ''; el.style.backgroundColor = ''; alert('[emu] player Stop'); return 1; };
  el.Pause = function () { S.paused = true; return 1; };
  el.Resume = function () { S.paused = false; return 1; };
  el.JumpForward = function (s) { S.t += s * 1000; return 1; };
  el.JumpBackward = function (s) { S.t = Math.max(0, S.t - s * 1000); return 1; };
  el.GetDuration = function () { return 0; };
  el.GetVideoWidth = function () { return 1920; };
  el.GetVideoHeight = function () { return 1080; };
  el.SetDisplayArea = function () { return 1; };
  el.SetTotalBufferSize = function () { return 1; };
  el.SetInitialBuffer = function () { return 1; };
  el.SetPendingBuffer = function () { return 1; };
  alert('[emu] EmuPlayer ready');
})();
