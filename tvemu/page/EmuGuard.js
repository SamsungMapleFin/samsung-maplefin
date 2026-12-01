// Emulator only, real-server runs (run.mjs --settings): the review must not change anything on the
// user's server. Requests that would (playback sessions, progress, watched / favourite) are answered
// locally with {} instead (file:///mtd_down/widgets/emu-api/blocked.json) and logged as "[emu] BLOCKED".
(function () {
  var O = window.XMLHttpRequest;
  var BAD = /\/PlaybackInfo|\/Sessions\/Playing|\/UserPlayedItems\/|\/UserFavoriteItems\/|\/UserItems\/[^/?]+\/UserData|\/Videos\/ActiveEncodings|\/QuickConnect\/Initiate/;
  window.XMLHttpRequest = function () {
    var x = new O();
    var open = x.open;
    x.open = function (m, u, a) {
      if (BAD.test(String(u))) {
        alert('[emu] BLOCKED ' + m + ' ' + u);
        m = 'GET';
        u = 'file:///mtd_down/widgets/emu-api/blocked.json';
      }
      return open.call(x, m, u, a);
    };
    return x;
  };
  alert('[emu] EmuGuard on');
})();
