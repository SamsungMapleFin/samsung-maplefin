// Self-update shell (dist*/shell.js) on SpiderMonkey 1.6: remote newer version, crash fallback, no server.
var __fail = 0;
function check(cond, what) { if (!cond) { __fail++; print('FAIL ' + what); } else print('ok   ' + what); }
function scripts() { var o = []; for (var i = 0; i < __head.childNodes.length; i++) if (__head.childNodes[i].src) o.push(__head.childNodes[i].src); return o.join(' '); }
var S = SamsungMapleFinShell;

// 1. no server saved yet -> bundled copy
S.start(); __drain();
check(scripts().indexOf('app.js') === 0 && S.source === 'bundled', 'no server: bundled app.js (' + scripts() + ')');

// 2. server with a newer app version -> remote copy, "pending" stored
__head.childNodes = []; S.started = false;
__files['SamsungMapleFin/settings.json'] = '{"settings":"{\\"server\\":\\"http://jellyfin.test:8096\\"}"}';
__route(/SamsungMapleFin\/App\/manifest\.json/, '{"version":"9.9.9","minShell":1,"files":{}}');
S.start(); __drain();
check(scripts().indexOf('http://jellyfin.test:8096/SamsungMapleFin/App/app.js?v=9.9.9') >= 0 && S.source === 'server', 'newer server version loaded: ' + scripts());
check(__files['SamsungMapleFin/update.json'].indexOf('"pending":"9.9.9"') >= 0, 'pending version stored before booting it');

// 3. next start without "booted" (crash) -> that version is bad, bundled copy
__head.childNodes = []; S.started = false;
S.start(); __drain();
check(S.source === 'bundled' && __files['SamsungMapleFin/update.json'].indexOf('"bad":["9.9.9"') >= 0, 'crashed remote version marked bad, bundled used: ' + __files['SamsungMapleFin/update.json']);

// 4. minShell too high -> bundled
__head.childNodes = []; S.started = false;
__routes.unshift([/SamsungMapleFin\/App\/manifest\.json/, '{"version":"9.9.10","minShell":99,"files":{}}']);
S.start(); __drain();
check(S.source === 'bundled', 'manifest needing a newer shell is ignored');

if (__fail) print('FAILED ' + __fail); else print('OK');
