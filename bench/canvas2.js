(function () {
  var U = window.__benchBase || 'bench/'; // base URL of the bench assets (set __benchBase when injecting remotely)
  var B = window.__cv2 = { res: [], done: false };
  var root = document.createElement('div');
  root.style.position = 'absolute'; root.style.left = '0px'; root.style.top = '0px'; root.style.width = '960px'; root.style.height = '540px'; root.style.zIndex = '9999'; root.style.backgroundColor = '#0b0b10';
  document.body.appendChild(root);
  function mk(w, h, top) { var cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.style.position = 'absolute'; cv.style.left = '0px'; cv.style.top = top + 'px'; root.appendChild(cv); return cv.getContext('2d'); }
  var full = mk(960, 540, 0), strip = mk(960, 200, 330), small = mk(240, 180, 20);
  var poster = new Image(); poster.src = U + 'card108.jpg'; var poster2 = new Image(); poster2.src = U + 'card216.jpg';
  var tests = [
    ['960x540 canvas: 1 poster', function (n) { full.drawImage(n % 2 ? poster : poster2, 20, 20, 108, 160); }],
    ['960x200 canvas: 1 poster', function (n) { strip.drawImage(n % 2 ? poster : poster2, 20, 10, 108, 160); }],
    ['240x180 canvas: 1 poster', function (n) { small.drawImage(n % 2 ? poster : poster2, 10, 10, 108, 160); }],
    ['960x200 canvas: 8 posters', function (n) { for (var i = 0; i < 8; i++) strip.drawImage(n % 2 ? poster : poster2, 20 + i * 116, 10, 108, 160); }],
    ['2 canvases at once (strip+small)', function (n) { strip.drawImage(n % 2 ? poster : poster2, 20, 10, 108, 160); small.drawImage(n % 2 ? poster : poster2, 10, 10, 108, 160); }],
    ['clearRect transparent strip', function (n) { strip.clearRect(0, 0, 960, 200); }]
  ];
  var REP = 5, ti = 0, rep = 0, times = [];
  function step() {
    if (ti >= tests.length) { root.parentNode.removeChild(root); B.done = true; return; }
    var t = tests[ti]; var t0 = new Date().getTime(); t[1](rep);
    setTimeout(function () {
      times.push(new Date().getTime() - t0); rep++;
      if (rep >= REP) { times.sort(function (a, b) { return a - b; }); B.res.push(t[0] + ': ' + times[Math.floor(REP / 2)] + ' ms'); ti++; rep = 0; times = []; setTimeout(step, 400); return; }
      setTimeout(step, 150);
    }, 0);
  }
  setTimeout(step, 2500);
  return 'canvas2 started';
})();
