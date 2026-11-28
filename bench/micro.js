// Maple 5.1 micro-benchmarks. Injected via jc.py eval (ES3 only). Each op is applied, then we wait
// for the next timer tick: on Maple layout+paint run before timers, so tick latency ~= op cost.
(function () {
  var B = window.__bench = { res: [], i: 0 };
  var root = document.createElement('div');
  root.style.position = 'absolute'; root.style.left = '0px'; root.style.top = '0px';
  root.style.width = '960px'; root.style.height = '540px'; root.style.zIndex = '9999';
  root.style.backgroundColor = '#101018';
  document.body.appendChild(root);
  var IMG = 'img/m-t.png';
  function card(i) {
    return '<div style="position:absolute;left:' + (i * 116) + 'px;top:0px;width:108px;height:160px">' +
      '<img src="' + IMG + '" width="108" height="160" style="position:absolute;left:0px;top:0px">' +
      '<div style="position:absolute;left:0px;top:164px;width:108px;color:#fff;font-size:13px">Tytul ' + i + '</div></div>';
  }
  var row = document.createElement('div');
  row.style.position = 'absolute'; row.style.left = '20px'; row.style.top = '200px';
  row.style.width = '960px'; row.style.height = '200px';
  root.appendChild(row);
  var h = ''; for (var k = 0; k < 8; k++) h += card(k); row.innerHTML = h;
  var box = document.createElement('div');
  box.style.position = 'absolute'; box.style.left = '20px'; box.style.top = '20px';
  box.style.width = '120px'; box.style.height = '60px'; box.style.backgroundColor = '#335';
  root.appendChild(box);
  var big = document.createElement('img');
  big.src = IMG; big.width = 960; big.height = 540;
  big.style.position = 'absolute'; big.style.left = '0px'; big.style.top = '0px'; big.style.visibility = 'hidden';
  root.appendChild(big);
  var cards = row.getElementsByTagName('div');

  var tests = [
    ['noop (timer latency)', function (n) {}],
    ['className on 1 el', function (n) { box.className = n % 2 ? 'x' : 'y'; }],
    ['style.left on 1 box', function (n) { box.style.left = (20 + (n % 2) * 40) + 'px'; }],
    ['bg color on 1 box', function (n) { box.style.backgroundColor = n % 2 ? '#553' : '#335'; }],
    ['text on 1 box', function (n) { box.innerHTML = 'T ' + n; }],
    ['resize 1 card img', function (n) { var im = row.getElementsByTagName('img')[2]; im.width = n % 2 ? 124 : 108; im.height = n % 2 ? 184 : 160; }],
    ['move row (8 cards) left', function (n) { row.style.left = (20 - (n % 2) * 116) + 'px'; }],
    ['row innerHTML rebuild 8', function (n) { var s = ''; for (var j = 0; j < 8; j++) s += card(j); row.innerHTML = s; }],
    ['visibility fullscreen img', function (n) { big.style.visibility = n % 2 ? 'visible' : 'hidden'; }],
    ['display toggle row', function (n) { row.style.display = n % 2 ? 'none' : 'block'; }],
    ['js loop 100k', function (n) { var a = 0; for (var j = 0; j < 100000; j++) a += j; B.sink = a; }],
    ['string concat 2k', function (n) { var s = ''; for (var j = 0; j < 2000; j++) s += 'ab'; B.sink = s.length; }]
  ];
  var REP = 6;
  var ti = 0, rep = 0, times = [], jsT = [];
  function step() {
    if (ti >= tests.length) { finish(); return; }
    var t = tests[ti];
    var t0 = new Date().getTime();
    t[1](rep);
    var t1 = new Date().getTime();
    setTimeout(function () {
      var t2 = new Date().getTime();
      jsT.push(t1 - t0); times.push(t2 - t0);
      rep++;
      if (rep >= REP) {
        times.sort(function (a, b) { return a - b; });
        jsT.sort(function (a, b) { return a - b; });
        B.res.push(t[0] + ': median ' + times[Math.floor(REP / 2)] + ' ms (js ' + jsT[Math.floor(REP / 2)] + ' ms, max ' + times[REP - 1] + ')');
        ti++; rep = 0; times = []; jsT = [];
      }
      setTimeout(step, 30);
    }, 0);
  }
  function finish() {
    root.parentNode.removeChild(root);
    B.done = true;
  }
  setTimeout(step, 500);
  return 'bench started';
})();
