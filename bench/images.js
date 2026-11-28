// Image paint cost on Maple 5.1: toggle visibility of one fullscreen-ish element per test,
// measure tick latency (layout+paint run before timers). Plus row moves with scaled vs native cards.
(function () {
  var U = window.__benchBase || 'bench/'; // base URL of the bench assets (set __benchBase when injecting remotely)
  var B = window.__bench2 = { res: [], done: false };
  var root = document.createElement('div');
  root.style.position = 'absolute'; root.style.left = '0px'; root.style.top = '0px';
  root.style.width = '960px'; root.style.height = '540px'; root.style.zIndex = '9999';
  root.style.backgroundColor = '#101018';
  document.body.appendChild(root);
  function mkImg(src, w, h) {
    var im = document.createElement('img');
    im.src = U + src; im.width = w; im.height = h;
    im.style.position = 'absolute'; im.style.left = '0px'; im.style.top = '0px'; im.style.visibility = 'hidden';
    root.appendChild(im); return im;
  }
  function mkDiv(color) {
    var d = document.createElement('div');
    d.style.position = 'absolute'; d.style.left = '0px'; d.style.top = '0px'; d.style.width = '960px'; d.style.height = '540px';
    d.style.backgroundColor = color; d.style.visibility = 'hidden'; root.appendChild(d); return d;
  }
  function mkRow(src, w, h) {
    var r = document.createElement('div');
    r.style.position = 'absolute'; r.style.left = '20px'; r.style.top = '200px'; r.style.width = '960px'; r.style.height = '200px';
    var s = '';
    for (var i = 0; i < 8; i++) s += '<img src="' + U + src + '" width="' + w + '" height="' + h + '" style="position:absolute;left:' + (i * 116) + 'px;top:0px">';
    r.innerHTML = s; r.style.visibility = 'hidden'; root.appendChild(r); return r;
  }
  var els = {
    solidDiv: mkDiv('#223'),
    jpg960native: mkImg('full960.jpg', 960, 540),
    jpg640scaled: mkImg('b640.jpg', 960, 540),
    pngAlpha960native: mkImg('grad960.png', 960, 540),
    pngAlpha8stretched: mkImg('grad8.png', 960, 540),
    pngNoAlpha960: mkImg('full_noalpha.png', 960, 540),
    pngSolid960: mkImg('solid960.png', 960, 540),
    jpgHalf480native: mkImg('b640.jpg', 640, 360)
  };
  var rows = { rowNative108: mkRow('card108.jpg', 108, 160), rowScaled216to108: mkRow('card216.jpg', 108, 160) };
  var tests = [];
  for (var k in els) tests.push(['vis ' + k, (function (e) { return function (n) { e.style.visibility = n % 2 ? 'hidden' : 'visible'; }; })(els[k])]);
  for (var r in rows) tests.push(['move ' + r, (function (e) { return function (n) { e.style.visibility = 'visible'; e.style.left = (20 - (n % 2) * 116) + 'px'; }; })(rows[r])]);
  tests.push(['move 1 card in row', function (n) { var im = rows.rowNative108.getElementsByTagName('img')[3]; im.style.top = (n % 2 ? 10 : 0) + 'px'; }]);
  var REP = 6, ti = 0, rep = 0, times = [];
  function step() {
    if (ti >= tests.length) { root.parentNode.removeChild(root); B.done = true; return; }
    var t = tests[ti]; var t0 = new Date().getTime(); t[1](rep);
    setTimeout(function () {
      times.push(new Date().getTime() - t0); rep++;
      if (rep >= REP) {
        times.sort(function (a, b) { return a - b; });
        B.res.push(t[0] + ': ' + times[Math.floor(REP / 2)] + ' ms');
        if (tests[ti][0].indexOf('move row') === 0) { for (var q in rows) rows[q].style.visibility = 'hidden'; }
        ti++; rep = 0; times = [];
      }
      setTimeout(step, 30);
    }, 0);
  }
  setTimeout(step, 3000); // let images load
  return 'bench2 started';
})();
