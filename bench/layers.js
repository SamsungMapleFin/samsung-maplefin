(function () {
  var U = window.__benchBase || 'bench/'; // base URL of the bench assets (set __benchBase when injecting remotely)
  var B = window.__bench3 = { res: [], done: false };
  var root = document.createElement('div');
  root.style.position = 'absolute'; root.style.left = '0px'; root.style.top = '0px'; root.style.width = '960px'; root.style.height = '540px'; root.style.zIndex = '9999'; root.style.backgroundColor = '#101018';
  document.body.appendChild(root);
  function img(src, w, h, x, y, parent) { var im = document.createElement('img'); im.src = U + src; im.width = w; im.height = h; im.style.position = 'absolute'; im.style.left = (x||0) + 'px'; im.style.top = (y||0) + 'px'; parent.appendChild(im); return im; }
  function stack(kind) {
    var s = document.createElement('div'); s.style.position = 'absolute'; s.style.left = '0px'; s.style.top = '0px'; s.style.width = '960px'; s.style.height = '540px'; s.style.visibility = 'hidden'; root.appendChild(s);
    if (kind >= 1) img('full960.jpg', 960, 540, 0, 0, s);
    if (kind == 2) { img('grad8.png', 680, 540, 0, 0, s); img('grad8.png', 960, 200, 0, 340, s); img('grad8.png', 960, 80, 0, 0, s); }
    if (kind == 3) img('combined960.png', 960, 540, 0, 0, s);
    var box = document.createElement('div'); box.style.position = 'absolute'; box.style.left = '300px'; box.style.top = '300px'; box.style.width = '200px'; box.style.height = '120px'; box.style.backgroundColor = '#c33'; s.appendChild(box);
    return { s: s, box: box };
  }
  var names = ['nothing under', 'jpg only', 'jpg + 3 stretched grads', 'jpg + 1 combined native png'];
  var st = [stack(0), stack(1), stack(2), stack(3)];
  var tests = [];
  for (var i = 0; i < 4; i++) {
    tests.push(['small box move over ' + names[i], (function (o) { return function (n) { o.s.style.visibility = 'visible'; o.box.style.left = (300 + (n % 2) * 60) + 'px'; }; })(st[i])]);
    tests.push(['swap backdrop src under ' + names[i], (function (o, k) { return function (n) { o.s.style.visibility = 'visible'; var im = o.s.getElementsByTagName('img')[0]; if (im) im.src = U + (n % 2 ? 'full960.jpg?b' : 'full960.jpg'); }; })(st[i], i)]);
  }
  var REP = 4, ti = 0, rep = 0, times = [];
  function step() {
    if (ti >= tests.length) { root.parentNode.removeChild(root); B.done = true; return; }
    var t = tests[ti]; var t0 = new Date().getTime(); t[1](rep);
    setTimeout(function () {
      times.push(new Date().getTime() - t0); rep++;
      if (rep >= REP) { times.sort(function (a, b) { return a - b; }); B.res.push(t[0] + ': ' + times[Math.floor(REP / 2)] + ' ms'); for (var q = 0; q < 4; q++) st[q].s.style.visibility = 'hidden'; ti++; rep = 0; times = []; setTimeout(step, 1500); return; }
      setTimeout(step, 400);
    }, 0);
  }
  setTimeout(step, 3000);
  return 'bench3 started';
})();
