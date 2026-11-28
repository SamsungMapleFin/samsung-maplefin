// Native ImageViewer plugin test: draws images on the video plane (hardware), under the HTML layer.
// Measures: JS call cost, timer-tick latency (Maple repaint), time to decode-complete event.
(function () {
  var U = window.__benchBase || 'bench/'; // base URL of the bench assets (set __benchBase when injecting remotely)
  var B = window.__iv = { res: [], ev: [], done: false };
  var holder = document.createElement('div');
  holder.innerHTML = '<object id="ivBench" classid="clsid:SAMSUNG-INFOLINK-IMAGEVIEWER" style="position:absolute;left:0px;top:0px;width:960px;height:540px;z-index:1;display:block;"></object>';
  document.body.appendChild(holder);
  var iv = document.getElementById('ivBench');
  window.__ivEvt = {};
  var names = ['OnBufferingStart', 'OnBufferingComplete', 'OnRenderingComplete', 'OnRenderError', 'OnStreamNotFound', 'OnConnectionFailed', 'OnStreamInfoReady'];
  for (var i = 0; i < names.length; i++) {
    (function (n) {
      window.__ivEvt[n] = function (a) { B.ev.push(n + '@' + (new Date().getTime() - B.t0) + (a !== undefined ? '(' + a + ')' : '')); };
      iv[n] = '__ivEvt.' + n;
    })(names[i]);
  }
  // make the app transparent so the video plane is visible
  B.saved = document.body.style.backgroundColor;
  var app = document.getElementById('app');
  B.appVis = app ? app.style.visibility : '';
  if (app) app.style.visibility = 'hidden';
  document.body.style.backgroundColor = 'transparent';
  var imgs = ['full960.jpg', 'b640.jpg', 'full960.jpg?x=2', 'b640.jpg?x=2'];
  var k = 0;
  function one() {
    if (k >= imgs.length) { finish(); return; }
    B.t0 = new Date().getTime();
    var r1, r2, r3;
    try { r1 = iv.Stop(); } catch (e) { r1 = 'EXC ' + e; }
    try { r2 = iv.InitPlayer(U + imgs[k]); } catch (e) { r2 = 'EXC ' + e; }
    try { iv.SetDisplayArea(0, 0, 960, 540); } catch (e) {}
    try { r3 = iv.ShowImage(); } catch (e) { r3 = 'EXC ' + e; }
    var tJs = new Date().getTime() - B.t0;
    setTimeout(function () {
      B.res.push(imgs[k] + ': js ' + tJs + ' ms, tick ' + (new Date().getTime() - B.t0) + ' ms, ret ' + r1 + '/' + r2 + '/' + r3);
      k++;
      setTimeout(one, 2500);
    }, 0);
  }
  function finish() {
    B.done = true;
  }
  B.cleanup = function () {
    try { iv.Stop(); iv.ClearScreen(); } catch (e) {}
    holder.parentNode.removeChild(holder);
    if (app) app.style.visibility = B.appVis;
    document.body.style.backgroundColor = B.saved;
  };
  setTimeout(one, 500);
  return 'iv bench started';
})();
