// Canvas as a UI renderer on Maple 5.1: realistic frame costs.
(function () {
  var U = window.__benchBase || 'bench/'; // base URL of the bench assets (set __benchBase when injecting remotely)
  var B = window.__cv = { res: [], done: false, info: [] };
  var root = document.createElement('div');
  root.style.position = 'absolute'; root.style.left = '0px'; root.style.top = '0px'; root.style.width = '960px'; root.style.height = '540px'; root.style.zIndex = '9999'; root.style.backgroundColor = '#0b0b10';
  document.body.appendChild(root);
  var cv = document.createElement('canvas'); cv.width = 960; cv.height = 540;
  cv.style.position = 'absolute'; cv.style.left = '0px'; cv.style.top = '0px';
  root.appendChild(cv);
  var c = cv.getContext('2d');
  B.info.push('fillText=' + typeof c.fillText + ' measureText=' + typeof c.measureText + ' drawImage=' + typeof c.drawImage + ' getImageData=' + typeof c.getImageData + ' createLinearGradient=' + typeof c.createLinearGradient + ' save=' + typeof c.save + ' clip=' + typeof c.clip + ' globalAlpha=' + typeof c.globalAlpha);
  function load(src) { var i = new Image(); i.src = U + src; return i; }
  var bg = load('full960.jpg'), bg2 = load('b640.jpg'), poster = load('card108.jpg'), poster2 = load('card216.jpg'), grad = load('combined960.png');
  var para = 'Dawid od samego poczatku zabiera sie energicznie do pracy i szybko nawiazuje znajomosci w szpitalu.';
  function frame(n) {
    c.drawImage(n % 2 ? bg : bg2, 0, 0, 960, 540);
    c.drawImage(grad, 0, 0);
    for (var i = 0; i < 8; i++) c.drawImage(n % 2 ? poster : poster2, 20 + i * 116, 330, 108, 160);
    if (c.fillText) { c.fillStyle = '#fff'; c.font = '32px Arial'; c.fillText('Znieczulenie', 32, 130); c.font = '15px Arial'; c.fillText(para, 32, 200); }
  }
  var tests = [
    ['drawImage 1 poster 108x160 (focus card)', function (n) { c.drawImage(n % 2 ? poster : poster2, 20, 330, 108, 160); }],
    ['focus frame strokeRect', function (n) { c.strokeStyle = n % 2 ? '#00a4dc' : '#0b0b10'; c.lineWidth = 3; c.strokeRect(18 + (n % 4) * 116, 328, 112, 164); }],
    ['row of 8 posters redraw', function (n) { for (var i = 0; i < 8; i++) c.drawImage(n % 2 ? poster : poster2, 20 + i * 116, 330, 108, 160); }],
    ['fillText 1 line 24px', function (n) { if (c.fillText) { c.fillStyle = '#0b0b10'; c.fillRect(30, 40, 400, 34); c.fillStyle = '#fff'; c.font = '24px Arial'; c.fillText('Tytul pozycji ' + n, 32, 66); } }],
    ['fillText paragraph 100 chars', function (n) { if (c.fillText) { c.fillStyle = '#0b0b10'; c.fillRect(30, 180, 900, 30); c.fillStyle = '#fff'; c.font = '15px Arial'; c.fillText(para + n, 32, 200); } }],
    ['FULL home frame (bg+overlay+8 posters+text)', frame],
    ['drawImage scaled bg 640->960 only', function (n) { c.drawImage(bg2, 0, 0, 960, 540); }]
  ];
  var REP = 5, ti = 0, rep = 0, times = [], js = [];
  function step() {
    if (ti >= tests.length) { root.parentNode.removeChild(root); B.done = true; return; }
    var t = tests[ti]; var t0 = new Date().getTime(); var err = '';
    try { t[1](rep); } catch (e) { err = ' EXC ' + e; }
    var t1 = new Date().getTime();
    setTimeout(function () {
      times.push(new Date().getTime() - t0); js.push(t1 - t0); rep++;
      if (rep >= REP) { times.sort(function (a, b) { return a - b; }); js.sort(function (a, b) { return a - b; }); B.res.push(t[0] + ': tick ' + times[Math.floor(REP / 2)] + ' ms (js ' + js[Math.floor(REP / 2)] + ')' + err); ti++; rep = 0; times = []; js = []; setTimeout(step, 400); return; }
      setTimeout(step, 150);
    }, 0);
  }
  setTimeout(step, 3000);
  return 'canvas bench started';
})();
