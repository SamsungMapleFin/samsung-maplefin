// Emulator only: stand-in for the native player plugin (<object classid="clsid:SAMSUNG-INFOLINK-PLAYER">).
// The emulator has no multimedia hardware: a Play() on the real object crashes exeDSP. This plain element
// takes the same calls and fakes a playing video: buffering, then OnCurrentPlayTime every second (the
// callbacks are the global names the app sets as plugin properties, "JCPlayer.OnX"). Calls are logged.
// The "video": the item's backdrop from the same server (the TV shows the video plane under the page;
// the emulator has none and would show white there).
(function () {
  var el = document.getElementById('pluginPlayer');
  if (!el) return;
  var S = { t: 0, timer: 0, playing: false, paused: false, frozen: false };
  function cb(name, a) {
    var ref = el[name];
    if (typeof ref !== 'string' || ref.indexOf('JCPlayer.') !== 0 || !window.JCPlayer) return;
    var f = window.JCPlayer[ref.substring(9)];
    if (f) f(a);
  }
  // window.EMU_AT(sec) (tests): the time stands at sec until EMU_AT(-1) (deterministic seek targets)
  window.EMU_AT = function (sec) { S.frozen = sec >= 0; if (sec >= 0) { S.t = sec * 1000; cb('OnCurrentPlayTime', S.t); } return 1; };
  function tick() {
    if (!S.playing) return;
    if (!S.paused && !S.frozen) { S.t += 1000; cb('OnCurrentPlayTime', S.t); }
    S.timer = setTimeout(tick, 1000);
  }
  // window.EMU_STILL (tests): the stand-in picture stays as it is (its full-screen repaint on Stop / Play
  // would hide the app's own repaints in the UPD log); window.EMU_STAY: a new stream reports its start
  // position once and then stands (a seek arrives, then nothing ticks)
  function picture(url) {
    if (window.EMU_STILL) return;
    var m = /^(https?:\/\/[^\/]+)\/(?:[A-Za-z]+\/)*?(?:Videos|Hls|Items)\/([0-9a-zA-Z_]+)\//.exec(String(url));
    el.style.backgroundColor = '#000000';
    el.innerHTML = m ? '<img src="' + m[1] + '/Items/' + m[2] + '/Images/Backdrop/0?fillWidth=960&fillHeight=540&quality=80&format=Jpg" width="960" height="540" style="position:absolute;left:0px;top:0px">' : '';
  }
  function start(sec) {
    clearTimeout(S.timer);
    S.t = (sec || 0) * 1000;
    S.playing = true;
    S.paused = false;
    S.frozen = !!window.EMU_STAY;
    // window.EMU_HOLD (tests): the stream "opens" only once it is released
    setTimeout(function go() {
      if (!S.playing) return;
      if (window.EMU_HOLD) { setTimeout(go, 200); return; }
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
  // window.EMU_STOP_MS (tests): Stop() blocks the JS thread like the TV's Stop() of a stream that is
  // still opening (tvemu/research-player.mjs: 1-15 s in the firmware's own player)
  el.Stop = function () { var t0 = new Date().getTime(); if (window.EMU_STOP_MS) { while (new Date().getTime() - t0 < window.EMU_STOP_MS) {} }
    alert('[emu] player Stop block ' + t0 + '..' + new Date().getTime()); S.playing = false; clearTimeout(S.timer); if (!window.EMU_STILL) { el.innerHTML = ''; el.style.backgroundColor = ''; } return 1; };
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
