// Does an opaque page background make repaints cheaper? Text cost? Canvas blit vs <img> swap?
(function () {
  var U = window.__benchBase || 'bench/'; // base URL of the bench assets (set __benchBase when injecting remotely)
  var B = window.__cmp = { res: [], done: false };
  var app = document.getElementById('app');
  B.appVis = app ? app.style.visibility : '';
  B.bodyBg = document.body.style.backgroundColor;
  var root = document.createElement('div');
  root.style.position = 'absolute'; root.style.left = '0px'; root.style.top = '0px'; root.style.width = '960px'; root.style.height = '540px'; root.style.zIndex = '9999';
  document.body.appendChild(root);
  var big = document.createElement('div');
  big.style.position = 'absolute'; big.style.left = '0px'; big.style.top = '0px'; big.style.width = '960px'; big.style.height = '540px';
  root.appendChild(big);
  var txt = document.createElement('div');
  txt.style.position = 'absolute'; txt.style.left = '40px'; txt.style.top = '300px'; txt.style.width = '600px'; txt.style.height = '120px'; txt.style.color = '#fff'; txt.style.fontSize = '18px'; txt.style.fontFamily = 'Arial';
  root.appendChild(txt);
  var para = 'Dawid od samego poczatku zabiera sie energicznie do pracy i szybko nawiazuje znajomosci w szpitalu, jednak nie wszystkim to sie podoba. ';
  var cv = document.createElement('canvas'); cv.width = 960; cv.height = 540;
  cv.style.position = 'absolute'; cv.style.left = '0px'; cv.style.top = '0px'; cv.style.visibility = 'hidden';
  root.appendChild(cv);
  var ctx = cv.getContext('2d');
  var im1 = new Image(); im1.src = U + 'full960.jpg';
  var im2 = new Image(); im2.src = U + 'b640.jpg';
  var tests = [
    ['fullscreen color swap, opaque body', function (n) { document.body.style.backgroundColor = '#000'; root.style.backgroundColor = '#000'; big.style.backgroundColor = n % 2 ? '#223' : '#322'; }],
    ['fullscreen color swap, transparent body+root', function (n) { document.body.style.backgroundColor = 'transparent'; root.style.backgroundColor = 'transparent'; big.style.backgroundColor = n % 2 ? '#223' : '#322'; }],
    ['text paragraph 600x120 change', function (n) { big.style.backgroundColor = '#101018'; txt.innerHTML = (n % 2 ? 'A ' : 'B ') + para + para; }],
    ['text 1 short line change', function (n) { txt.innerHTML = 'Linia ' + n; }],
    ['canvas drawImage fullscreen', function (n) { cv.style.visibility = 'visible'; ctx.drawImage(n % 2 ? im1 : im2, 0, 0, 960, 540); }],
    ['canvas fillRect 200x120', function (n) { ctx.fillStyle = n % 2 ? '#c33' : '#3c3'; ctx.fillRect(300, 300, 200, 120); }]
  ];
  var REP = 4, ti = 0, rep = 0, times = [];
  function step() {
    if (ti >= tests.length) { finish(); return; }
    var t = tests[ti]; var t0 = new Date().getTime(); t[1](rep);
    setTimeout(function () {
      times.push(new Date().getTime() - t0); rep++;
      if (rep >= REP) { times.sort(function (a, b) { return a - b; }); B.res.push(t[0] + ': ' + times[Math.floor(REP / 2)] + ' ms'); ti++; rep = 0; times = []; setTimeout(step, 600); return; }
      setTimeout(step, 200);
    }, 0);
  }
  function finish() { root.parentNode.removeChild(root); document.body.style.backgroundColor = B.bodyBg; B.done = true; }
  setTimeout(step, 2500);
  return 'compose bench started';
})();
