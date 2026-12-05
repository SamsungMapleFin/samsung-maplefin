// Boot + drive the real bundle on SpiderMonkey 1.6 (ES3 only!).
var __fail = 0;
function check(cond, what) { if (!cond) { __fail++; print('FAIL ' + what); } else print('ok   ' + what); }
function top() { var s = SamsungMapleFin.app.stack; return s.length ? s[s.length - 1].screen.name : '-'; }
function key(code) { SamsungMapleFin.key({ keyCode: code }); __drain(); }
function called(prefix) { for (var i = __calls.length - 1; i >= 0; i--) if (__calls[i].indexOf(prefix) === 0) return __calls[i]; return ''; }

__route(/\/tv\/poll/, '[{"id":1,"cmd":"eval","code":"1+1"}]');
__route(/\/tv\/event/, 'ok');
__route(/System\/Info\/Public/, '{"ServerName":"Jelly","Version":"13.0.0"}');
__route(/QuickConnect\/Enabled/, 'true');
__route(/QuickConnect\/Initiate/, '{"Authenticated":false,"Secret":"s3cr3t","Code":"123456"}');
__route(/QuickConnect\/Connect/, '{"Authenticated":true,"Secret":"s3cr3t","Code":"123456"}');
__route(/AuthenticateWithQuickConnect/, '{"AccessToken":"tok123","User":{"Id":"u1","Name":"Tester"}}');
__route(/UserItems\/Resume/, '{"Items":[{"Id":"e1","Name":"Odcinek 1","Type":"Episode","SeriesName":"Serial","SeriesId":"s1","IndexNumber":1,"ParentIndexNumber":1,"RunTimeTicks":24000000000,"ImageTags":{"Primary":"t"},"ParentBackdropItemId":"s1","ParentBackdropImageTags":["bt"],"UserData":{"PlaybackPositionTicks":6000000000,"PlayedPercentage":25}}],"TotalRecordCount":1}');
__route(/UserViews/, '{"Items":[{"Id":"v1","Name":"Filmy","Type":"CollectionFolder","CollectionType":"movies","ImageTags":{"Primary":"p"}},{"Id":"v2","Name":"Seriale","Type":"CollectionFolder","CollectionType":"tvshows"}],"TotalRecordCount":2}');
__route(/Items\/Latest/, '[{"Id":"m1","Name":"Film","Type":"Movie","ProductionYear":2024,"RunTimeTicks":72000000000,"ImageTags":{"Primary":"p"}},{"Id":"m2","Name":"Film 2","Type":"Movie"}]');
__route(/POST .*\/Items\/m1\/PlaybackInfo/, '{"PlaySessionId":"ps1","MediaSources":[{"Id":"m1","Container":"mkv","SupportsDirectPlay":false,"SupportsTranscoding":true,"DefaultAudioStreamIndex":2,"TranscodingUrl":"/videos/m1/stream.ts?MediaSourceId=m1&PlaySessionId=ps1&ApiKey=tok123&AudioStreamIndex=2",' +
  '"MediaStreams":[{"Index":0,"Type":"Video"},{"Index":1,"Type":"Audio","Language":"pol","DisplayTitle":"Polski AAC"},{"Index":2,"Type":"Audio","Language":"eng","DisplayTitle":"English AC3"},' +
  '{"Index":3,"Type":"Subtitle","Codec":"subrip","Language":"pol","IsTextSubtitleStream":true,"DisplayTitle":"Polski SRT"},{"Index":4,"Type":"Subtitle","Codec":"PGSSUB","Language":"eng","IsTextSubtitleStream":false,"DisplayTitle":"English PGS"}]}]}');
__route(/GET .*\/Users\/u1$/, '{"Configuration":{"AudioLanguagePreference":"pol","SubtitleLanguagePreference":"pol","SubtitleMode":"Always"}}');
__route(/Subtitles\/3\/0\/Stream\.vtt/, 'WEBVTT\n\n00:05:20.000 --> 00:06:00.000\nPierwsza linia\n<i>druga</i>\n\n00:06:10.000 --> 00:06:12.000\nInny napis\n');
__route(/GET .*\/Items\/m1\?/, '{"Id":"m1","Name":"Film","Type":"Movie","ProductionYear":2024,"RunTimeTicks":72000000000,"Overview":"Opis","Genres":["Dramat"],"ImageTags":{"Primary":"p"},"BackdropImageTags":["b"],"UserData":{"PlaybackPositionTicks":3300000000},"Trickplay":{"m1":{"320":{"Width":320,"Height":146,"TileWidth":10,"TileHeight":10,"ThumbnailCount":597,"Interval":10000}}}}');
// 10 x 60 s segments, relative URIs like Jellyfin's main.m3u8
var __pl = '#EXTM3U\n#EXT-X-PLAYLIST-TYPE:VOD\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:61\n#EXT-X-MEDIA-SEQUENCE:0\n';
for (var __i = 0; __i < 10; __i++) __pl += '#EXTINF:60.000000, nodesc\nhls1/main/' + __i + '.ts?MediaSourceId=m1&ApiKey=tok123&runtimeTicks=' + (__i * 600000000) + '\n';
__pl += '#EXT-X-ENDLIST\n';
__route(/GET .*\/videos\/m1\/main\.m3u8\?/, __pl);
__route(/GET .*\/Items\?.*searchTerm=film/, '{"Items":[{"Id":"m1","Name":"Film","Type":"Movie","ProductionYear":2024,"ImageTags":{"Primary":"p"}},{"Id":"e9","Name":"Filmowy odcinek","Type":"Episode","SeriesName":"Serial","SeriesId":"s1","SeriesPrimaryImageTag":"sp","IndexNumber":2,"ParentIndexNumber":1}],"TotalRecordCount":2}');
__route(/GET .*\/Items\?.*searchTerm=/, '{"Items":[],"TotalRecordCount":0}');
__route(/GET .*\/Items\?/, '{"Items":[{"Id":"m1","Name":"Film","Type":"Movie","ImageTags":{"Primary":"p"}},{"Id":"m2","Name":"Film 2","Type":"Movie"}],"TotalRecordCount":2}');
__route(/Sessions\/Playing/, '');
__route(/\/SamsungMapleFin\/Info/, '{"Name":"SamsungMapleFin","Version":"0.2.0.0","Features":["trickplay-thumb","frame-jpg"]}');

var __crumbs = []; var Loader = { crumb: function (t) { __crumbs.push(t); } };
/** run only the timers due within `limit` ms (the stub queue has no clock): short UI ticks without the 5 s idle cancel */
function __drainTo(limit) { for (var n = 0; n < 2000; n++) { __timers.sort(function (a, b) { return a.ms - b.ms || a.seq - b.seq; }); if (!__timers.length || __timers[0].ms > limit) return; __timers.shift().fn(); } }
function thumbSrcs() { var o = []; for (var i = 0; i < 12; i++) { var e = __els['p-th' + i]; if (e && e._src) o.push(e._src.replace(/^.*Trickplay\/m1\/320\//, '').replace(/\.jpg\?.*$/, '') + (e.style.visibility === 'visible' ? '*' : '')); } return o.join(' '); }
function ivCalled(prefix) { for (var i = __ivCalls.length - 1; i >= 0; i--) if (__ivCalls[i].indexOf(prefix) === 0) return __ivCalls[i]; return ''; }

// neutral test server + bridge (no developer LAN values; the debug build may have none baked in)
// videoTranscode: the 0.5.27-0.5.35 "Transcoding" switch, stored by an older version: read harmlessly, dropped on save
__files['SamsungMapleFin/settings.json'] = JSON.stringify({ settings: JSON.stringify({ server: 'http://jellyfin.test:8096', videoTranscode: true }) });
SamsungMapleFin.config.bridge = 'http://bridge.test:8100';
SamsungMapleFin.boot();
__drain();
check(/^\d+\.\d+\.\d+$/.test(SamsungMapleFin.config.version) && SamsungMapleFin.config.useImageViewer === true && SamsungMapleFin.config.jumpSafeMs === 5000 && SamsungMapleFin.config.restartSafeMs === 3000, 'defaults: ImageViewer on, native-call safety delays (version ' + SamsungMapleFin.config.version + ')');
// the scenario fakes player time instantly: switch the wall-clock safety delays off (checked separately below)
SamsungMapleFin.config.jumpSafeMs = 0;
SamsungMapleFin.config.restartSafeMs = 0;
check(SamsungMapleFin.config.seekMode === 'jump', 'defaults: seeks are native jumps (seekMode jump)');
check(SamsungMapleFin.config.copyStartTimeoutMs === 15000 && SamsungMapleFin.config.copyStartMaxMs === 45000, 'defaults: start watch of a copied video 15 s (45 s while buffering)');
SamsungMapleFin.config.copyStartTimeoutMs = 0; // (the stub timers have no clock: switched on for its own checks below)
check(SamsungMapleFin.cmd({ cmd: 'mode', text: '' }) === 'auto: plugin', 'server plugin detected -> auto: plugin');
check(SamsungMapleFin.cmd({ cmd: 'mode', text: 'segments' }) === 'segments', 'force segments mode for the next checks');
check(called('ready') === 'ready', 'sendReadyEvent');
check(__calls.join(',').indexOf('unregist 7,unregist 11,unregist 27,banner 1') >= 0, 'VOL+/VOL-/MUTE given back to the TV + volume banner on');
__drain();
check(__calls.join(',').indexOf('wm full-widget keys') >= 0 && __volOwner[7] === 'tv' && __volOwner[11] === 'tv' && __volOwner[27] === 'tv',
  'volume keys still owned by the TV after the widget manager handled sendReadyEvent (re-registers them): ' + __volOwner[7] + '/' + __volOwner[11] + '/' + __volOwner[27]);
var __before = __calls.length; SamsungMapleFin.key({ keyCode: 7 }); SamsungMapleFin.key({ keyCode: 27 }); SamsungMapleFin.key({ keyCode: 27 });
var __volCalls = __calls.slice(__before).join(',');
check(__volCalls === 'vol key 0,unregist 7,mute 1,unregist 27,mute 0,unregist 27' && __vol.v === 21,
  'volume keys reaching the page: Audio plugin changes the volume / mute, keys re-given to the TV, never blocked: ' + __volCalls);
check(top() === 'home', 'quick connect login -> home (screen=' + top() + ')');
check(__files['SamsungMapleFin/settings.json'].indexOf('tok123') >= 0 && __files['SamsungMapleFin/settings.json'].indexOf('videoTranscode') < 0, 'token persisted via FileSystem; the old videoTranscode key dropped on save');
check(__http.join('\n').indexOf('/UserViews?userId=u1') >= 0, 'views requested with userId');
var rowHtml = __html('h-rows');
// server images: the queue loads them into the boxes' backgrounds (dom.ts photo)
function srcs() { var o = []; for (var k in __els) if (k.indexOf('si') === 0 && (__els[k]._src || __els[k].style.backgroundImage)) o.push(__els[k]._src || __els[k].style.backgroundImage); return o.join(' | '); }
check(srcs().indexOf('fillWidth=208&fillHeight=117') >= 0 && rowHtml.indexOf('img/m-t.png') >= 0, 'home row: resume card image (queued load) at its drawn size + corner mask: ' + srcs().substring(0, 160));
check(rowHtml.indexOf('Kontynuuj odtwarzanie') >= 0, 'home row title (jellyfin-web pl: HeaderContinueWatching)');
check(rowHtml.indexOf('canvas') < 0 && !__els['cv-bg'], 'no canvas anywhere');
check(__html('h-hero').indexOf('Serial') >= 0, 'hero shows the focused item after the rest: ' + __html('h-hero').substring(0, 120));
check(ivCalled('InitPlayer').indexOf('/Items/s1/Images/Backdrop/0?fillWidth=960&fillHeight=540') > 0 && ivCalled('ShowImage') === 'ShowImage', 'ImageViewer backdrop requested at 960x540: ' + ivCalled('InitPlayer'));
check(__crumbs.join(',').indexOf('screen home | dom ') >= 0 && __crumbs.join(',').indexOf('iv InitPlayer') >= 0, 'loader breadcrumbs: screen change + native calls: ' + __crumbs.slice(-4).join(','));
check(ivCalled('InitPlayer').indexOf('&x=.jpg') > 0, 'ImageViewer url ends in .jpg (decoder by extension)');
check(__vis('base') === 'hidden' && __vis('ov') === 'visible', 'hero screen over the hardware backdrop: page transparent + overlay PNG');
// a second backdrop while the first is not done waits for the done event / its timeout (strictly
// serialized; the stub timers run without real time, so the timeout path is taken here)
// The stub timers ignore real time, so the exact path (timeout / gap waits) depends on how fast the
// engine runs: assert only what is clock-independent - the next image came, and only after the
// previous call finished (done event or its timeout was logged before it).
// the gap / key-quiet rules use the real clock (Date) while the stub timers don't: switch them off
// for these checks (through the hero change below) so the result doesn't depend on how fast the engine runs
var __gap = SamsungMapleFin.config.ivMinGapMs, __quiet = SamsungMapleFin.config.ivKeyQuietMs;
SamsungMapleFin.config.ivMinGapMs = 0; SamsungMapleFin.config.ivKeyQuietMs = 0;
key(29461); __drain(); __drain();
var __inits = 0; for (var q = 0; q < __ivCalls.length; q++) if (__ivCalls[q].indexOf('InitPlayer') === 0) __inits++;
var __hb = __http.join('\n');
check(__inits >= 2 && (__hb.indexOf('msg=no%20done%20event%20after') >= 0 || __hb.indexOf('msg=done%20after') >= 0),
  'second backdrop only after the first one finished (done / timeout logged; ' + __inits + ' InitPlayer calls)');
check(__els['pluginImageViewer'].OnBufferingComplete === 'JCIV.OnBufferingComplete' && __els['pluginImageViewer'].OnRenderError === 'JCIV.OnRenderError', 'ImageViewer events wired by name');
JCIV.OnBufferingComplete(); JCIV.OnBufferingComplete(); __drain();
key(29460);

// down twice -> latest row, enter -> details
key(29461); key(29461);
key(29443);
check(top() === 'details', 'enter on latest -> details (screen=' + top() + ')');
var __ivj = __ivCalls.join(',');
var __iS1 = __ivj.lastIndexOf('/Items/s1/'), __iM1 = __ivj.lastIndexOf('/Items/m1/');
check(__iS1 >= 0 && __iM1 > __iS1 && __ivj.substring(__iS1, __iM1).indexOf('ClearScreen') >= 0,
  'hero item changed: the previous image (s1) is cleared before the next one (m1) is loaded: ' + __ivj.substring(__iS1, __iM1 + 20).replace(/http[^,]*Items/g, '').substring(0, 160));
SamsungMapleFin.config.ivMinGapMs = __gap; SamsungMapleFin.config.ivKeyQuietMs = __quiet;
function countHttp(re) { var n = 0; for (var i = 0; i < __http.length; i++) if (re.test(__http[i])) n++; return n; }
check(__http.join('\n').indexOf('type=prefetch&msg=prefetch%20item%20Film%20(m1)') >= 0 && __http.join('\n').indexOf('msg=details%20from%20cache') >= 0 && countHttp(/GET .*\/Items\/m1\?/) === 1,
  'focus rest prefetched the item: details rendered from cache, one /Items/m1 request: ' + countHttp(/GET .*\/Items\/m1\?/));
check(__html('d-btns').indexOf('Wzn\u00f3w 5:30') >= 0 && __html('d-btns').indexOf('btnf') >= 0, 'resume button shown + focused: ' + __html('d-btns').substring(0, 200));
check(__html('d-hero').indexOf('Film') >= 0 && __html('d-hero').indexOf('Dramat') >= 0, 'details hero: title + genres');

// enter on "Wznów od 5:30" -> player
__ivCalls = [];
__calls = [];
key(29443);
check(top() === 'player', 'player screen');
check(__ivCalls.join(',').indexOf('Stop,ClearScreen') >= 0 || __ivCalls.length === 0, 'ImageViewer stopped + cleared before video: ' + __ivCalls.join(','));
check(called('saver off') === 'saver off', 'screensaver off while playing');
check(__vis('base') === 'hidden' && __vis('ov') === 'hidden', 'video mode: page fully transparent');
var play = called('ResumePlay ');
check(__http.join('\n').indexOf('/videos/m1/main.m3u8?MediaSourceId=m1') >= 0 && __http.join('\n').indexOf('SegmentLength=30') >= 0, 'segments mode: main.m3u8 fetched from the server (no bridge)');
check(play === 'ResumePlay 30 http://jellyfin.test:8096/videos/m1/hls1/main/5.ts?MediaSourceId=m1&ApiKey=tok123&runtimeTicks=3000000000', 'resume 330 s -> segment 5 @30 s: ' + play);
check(__http.join('\n').indexOf('main.m3u8?MediaSourceId=m1&PlaySessionId=ps1&ApiKey=tok123&AudioStreamIndex=1') >= 0, 'preferred audio (pol, index 1) put into the stream URL');
var __pi1 = ''; for (var q = 0; q < __bodies.length; q++) if (__bodies[q].indexOf('/Items/m1/PlaybackInfo') > 0) { __pi1 = __bodies[q]; break; }
check(__pi1.indexOf('"EnableDirectPlay":false,"EnableDirectStream":true,"EnableTranscoding":true,"AllowVideoStreamCopy":true') > 0,
  'PlaybackInfo: video copy allowed by default (no forced encode), direct play off: ' + (/"EnableDirectPlay[^}]*/.exec(__pi1) || [''])[0]);
check(__pi1.indexOf('"Property":"VideoLevel","Value":"41"') > 0 && __pi1.indexOf('"Property":"VideoBitDepth","Value":"8"') > 0 && __pi1.indexOf('"Property":"VideoFramerate","Value":"30"') > 0 &&
  __pi1.indexOf('"Property":"VideoProfile","Value":"high|main|baseline|constrained baseline"') > 0 && __pi1.indexOf('"Property":"VideoBitrate","Value":"20000000"') > 0 &&
  /"ApplyConditions":\[\{"Condition":"GreaterThanEqual","Property":"Width","Value":"1281"[^\]]*\],"Conditions":\[\{"Condition":"LessThanEqual","Property":"RefFrames","Value":"4"/.test(__pi1) &&
  __pi1.indexOf('"Property":"IsInterlaced","Value":"true"') > 0 && __pi1.indexOf('"Property":"IsAnamorphic","Value":"true"') > 0,
  'device profile: H.264 copied only within high/main/baseline, level <= 4.1, 8 bit, <= 30 fps, <= 20 Mb/s, progressive, not anamorphic, <= 4 ref frames above 720p');
check(__http.join('\n').indexOf('Subtitles/3/0/Stream.vtt') < 0, 'text subtitles NOT fetched before playback runs (their parse must not delay Play)');
JCPlayer.OnBufferingComplete();
JCPlayer.OnCurrentPlayTime(35000);
__calls = [];
JCPlayer.OnStreamInfoReady();
check(called('area ') === 'area 0,70 960x400', 'picture keeps its aspect (1920x800 from the player -> letterboxed 960x400): ' + called('area '));
__drain();
check(__http.join('\n').indexOf('Subtitles/3/0/Stream.vtt') >= 0 && __http.join('\n').indexOf('cues%20parsed%20in') >= 0, 'preferred text subtitles (pol) fetched as VTT after the start + parsed in slices');
// OSD icon buttons (osdbtns.ts): focused = the '-f' image; obGo(n): leftmost shown button, then n x RIGHT
// (a film: rw 0, pp 1, ff 2, audio 3, sub 4, scenes 5, quality 6, info 7)
function obF(id) { var e = __els['ob-' + id]; return !!e && ((e._src || e._attr.src || '') + '').indexOf('-f.png') >= 0; }
function obWhich() { var ids = ['prev', 'rw', 'pp', 'ff', 'next', 'audio', 'sub', 'scenes', 'quality', 'info']; for (var i = 0; i < ids.length; i++) if (obF(ids[i])) return ids[i]; return '-'; }
function obGo(n) { var i; for (i = 0; i < 10; i++) SamsungMapleFin.key({ keyCode: 4 }); for (i = 0; i < n; i++) SamsungMapleFin.key({ keyCode: 5 }); }
// side panel (sidepanel.ts): the page title, its rows' markup
function spT() { return __html('sp-title'); }
function spR() { return __html('sp-rows'); }
function desc() { return SamsungMapleFin.app.stack[SamsungMapleFin.app.stack.length - 1].screen.describe(); }
check(desc().indexOf('playing 335/600') === 0, 'global position = segment start + player time: ' + desc());
__drain();
check(__html('p-subt').indexOf('<span>Pierwsza linia</span><br><span><i>druga</i></span>') >= 0, 'subtitle cue as DOM (italics kept): ' + __html('p-subt'));
SamsungMapleFin.key({ keyCode: 31 }); // INFO shows the OSD
check(__html('p-time') === '5:35' && __vis('p-osd') === 'visible', 'OSD time label: ' + __html('p-time'));
__drain();
SamsungMapleFin.key({ keyCode: 29461 }); SamsungMapleFin.key({ keyCode: 29461 });
check(obF('pp') && !obF('rw') && __vis('ob-lab') === 'visible' && __html('ob-lab') === 'Pauza', 'player: DOWN with the OSD up focuses the OSD buttons (play / pause, its name under it): ' + __html('ob-lab'));
obGo(3);
check(obF('audio') && !obF('pp'), 'OSD: RIGHT moves across the icon buttons (to "Audio", past the hidden next-episode button)');
SamsungMapleFin.key({ keyCode: 29443 }); __drain();
check(__vis('sp') === 'visible' && spR().indexOf('English PGS (Transkodowanie)') >= 0 && spR().indexOf('sp-radio.png') > 0, 'OSD "Audio" opens the audio/subtitle panel (chosen tracks with a radio): ' + spR().replace(/<[^>]*>/g, '|').replace(/\|+/g, '|').substring(0, 160));
// down x4 -> English PGS (rows: hdr, pol, eng, hdr, off, pol srt, eng pgs), Enter -> restart with burn-in
key(29461); key(29461); key(29461); key(29461);
__calls = [];
key(29443);
check(__vis('sp') === 'hidden', 'menu closed after choice');
check(__http.join('\n').indexOf('SubtitleStreamIndex=4&SubtitleMethod=Encode') >= 0, 'image subtitles -> burn-in restart (SubtitleStreamIndex=4, Encode)');
check(__html('p-subt').indexOf('Pierwsza') < 0, 'app subtitles cleared for burned-in track');
// playback info panel (arrows only: OSD -> DOWN -> the last button "Informacje" -> OK)
JCPlayer.OnBufferingComplete(); JCPlayer.OnCurrentPlayTime(1000);
SamsungMapleFin.key({ keyCode: 31 }); SamsungMapleFin.key({ keyCode: 29461 }); obGo(7);
check(obF('info') && !obF('quality') && __vis('ob-prev') !== 'visible' && __vis('ob-next') !== 'visible', 'OSD: "Informacje" (last) focused, no episode buttons for a film: ' + obWhich());
SamsungMapleFin.key({ keyCode: 29443 });
check(__vis('pinfo') === 'visible' && __html('pi-k0') === 'Method' && __html('pi-v0').indexOf('Transcode') === 0 && __html('pi-v1').indexOf('segments') >= 0,
  'playback info panel: ' + __html('pi-v0') + ' / ' + __html('pi-v1'));
check(__http.join('\n').indexOf('type=play%20info&msg=Method') >= 0, "'play info' summary logged once per playback start");
SamsungMapleFin.key({ keyCode: 88 });
check(__vis('pinfo') === 'hidden' && top() === 'player', 'RETURN closes the panel, still playing');
__drain();

// end of segment -> next segment after a short timeout (Stop + Play)
__calls = [];
JCPlayer.OnRenderingComplete();
__drain();
check(called('Play ').indexOf('hls1/main/6.ts') > 0 && called('Stop') === 'Stop', 'next segment played: ' + called('Play '));
JCPlayer.OnCurrentPlayTime(2000);
check(desc().indexOf('playing 362') === 0, 'position in segment 6: ' + desc());

// seek PREVIEW: right x2 moves the target only (video keeps playing), trickplay thumb after a rest,
// 5 s idle cancels without seeking
__calls = [];
var __t0 = __html('p-time');
SamsungMapleFin.key({ keyCode: 5 });
check(__html('p-bubt') === '6:12' && __vis('p-bub') === 'visible', 'seek preview opens at once: marker + time 6:12: ' + __html('p-bubt'));
SamsungMapleFin.key({ keyCode: 5 }); var __t0 = __html('p-time');
SamsungMapleFin.key({ keyCode: 5 });
check(__html('p-bubt') === '6:12', 'key repeats coalesced: no render inside the key handler');
__drainTo(0);
check(__html('p-bubt') === '6:32' && __html('p-time') === __t0, 'one coalesced render in the next tick: 6:32; time label untouched: ' + __html('p-bubt') + ' ' + __html('p-time'));
check(__calls.join(',').indexOf('Play') < 0 && __calls.join(',').indexOf('Stop') < 0 && __calls.join(',').indexOf('Jump') < 0, 'preview does not seek / stop: ' + __calls.join(','));
__drainTo(1000);
var ts = thumbSrcs();
check(ts.indexOf('36') >= 0 && ts.indexOf('37') >= 0 && ts.indexOf('39*') >= 0 && ts.indexOf('42') >= 0 && ts.indexOf('45') >= 0, 'thumbs: start area prefetched (36, 37; max 2 loads), target 39 shown, next targets 42/45 prefetched with the accelerated step (30 s): ' + ts);
check(__els['p-th0']._src.indexOf('/SamsungMapleFin/Trickplay/m1/320/36.jpg?MediaSourceId=m1&w=320&h=146&tx=10&ty=10&ApiKey=tok123') > 0, 'thumb url: ' + __els['p-th0']._src);
SamsungMapleFin.key({ keyCode: 5 }); __drainTo(0); __drainTo(0);
check(thumbSrcs().indexOf('42*') >= 0 && __vis('p-thumb') === 'visible', 'cached (prefetched) thumb shown at once, no rest: ' + thumbSrcs());
__drain();
check(called('ResumePlay ') === '' && __vis('p-bub') === 'hidden' && __vis('p-thumb') === 'hidden', 'idle preview auto-cancelled, no seek');
// RETURN cancels the preview (stays in the player)
SamsungMapleFin.key({ keyCode: 5 }); SamsungMapleFin.key({ keyCode: 88 });
check(top() === 'player' && __vis('p-bub') === 'hidden' && called('ResumePlay ') === '', 'RETURN cancels the preview, still playing');
// OK commits ONE seek: right x2 (+20 s) -> same segment at offset 22 s
SamsungMapleFin.key({ keyCode: 5 }); SamsungMapleFin.key({ keyCode: 5 }); __drainTo(0); SamsungMapleFin.key({ keyCode: 29443 });
__drain();
var __n = 0; for (var q = 0; q < __calls.length; q++) if (__calls[q].indexOf('ResumePlay') === 0) __n++;
check(__n === 1, 'OK commits exactly one seek');
var p2 = called('ResumePlay ');
check(p2.indexOf('ResumePlay 22 ') === 0 && p2.indexOf('hls1/main/6.ts') > 0, 'seek +20 s -> segment 6 @22 s: ' + p2);

// ff (+60 s) -> segment 7
__calls = [];
JCPlayer.OnCurrentPlayTime(22000);
SamsungMapleFin.key({ keyCode: 72 }); SamsungMapleFin.key({ keyCode: 29443 }); __drain();
check(called('ResumePlay ').indexOf('ResumePlay 22 ') === 0 && called('ResumePlay ').indexOf('main/7.ts') > 0, 'ff +60 s -> segment 7: ' + called('ResumePlay '));

// pause / resume
JCPlayer.OnCurrentPlayTime(1000);
key(74);
check(called('Pause') === 'Pause' && (__els['ob-pp']._src || '').indexOf('ob-play') >= 0, 'pause (the OSD button shows "play"): ' + __els['ob-pp']._src);
key(74);
check(called('Resume') === 'Resume', 'resume');

// RETURN -> stop + back to details, stopped reported
__http = [];
key(88);
check(called('Stop') === 'Stop', 'player stopped');
check(called('saver on') === 'saver on', 'screensaver back on');
check(top() === 'details', 'back to details (screen=' + top() + ')');
check(__http.join('\n').indexOf('Sessions/Playing/Stopped') >= 0, 'stopped reported');
check(__http.join('\n').indexOf('ActiveEncodings') < 0, 'transcode ends with the stopped report (no DELETE /Videos/ActiveEncodings: Maple never sends a DELETE)');
check(called('block') === 'block', 'RETURN blocked (widget stays open)');

// back to home, open library
key(88);
check(top() === 'home', 'back to home');
key(29460);
key(29443);
check(top() === 'library', 'library (screen=' + top() + ')');
check(__html('lb-grid').indexOf('Film 2') >= 0 && srcs().indexOf('fillWidth=120&fillHeight=180') >= 0, 'library grid page: ' + __html('lb-grid').substring(0, 120));
check(__vis('base') === 'visible' && __vis('ov') === 'hidden', 'library: solid page (no hero backdrop)');

// ---- search: native IME path (ime2.js loaded on demand, IMEShell) ----
check(SamsungMapleFin.config.useIme === false, 'native IME off by default (ime2.js load reset the TV)');
SamsungMapleFin.config.useIme = true; // the path itself stays tested
key(29460);
check(__els['lbb0'].className === 'hbf', 'library: UP from the first row focuses the "Szukaj" button');
key(29443);
check(top() === 'search', 'arrows only: "Szukaj" button -> search');
__drain();
check(__ime && __ime.id === 'jcime-t' && __ime.enter && __els['jcime-t'].style.visibility === 'visible', 'native IME started on the search field');
__ime.enter('film');
__drain();
check(__http.join('\n').indexOf('searchTerm=film&IncludeItemTypes=Movie%2CSeries%2CEpisode%2CBoxSet&Recursive=true') >= 0, 'search request (titles + collections): ' + __http[__http.length - 1]);
check(__http.join('\n').indexOf('/Persons?userId=u1&searchTerm=film') >= 0, 'search request (people)');
check(__html('sr-grid').indexOf('Filmowy odcinek') < 0 && __html('sr-grid').indexOf('Serial') >= 0 && srcs().indexOf('/Items/s1/Images/Primary?fillWidth=100&fillHeight=150') >= 0, 'search results grid (episode -> series poster 100x150): ' + __html('sr-grid').substring(0, 160));
check(desc().indexOf('area=results results=2') >= 0, 'focus moves to the results: ' + desc());
key(29443);
check(top() === 'details', 'search result -> details');
key(88);
check(top() === 'search', 'back to search keeps the results: ' + desc());
// ---- on-screen keyboard fallback (no native IME) ----
SamsungMapleFin.config.useIme = false;
key(29460);
key(29443);
check(__vis('osk') === 'visible', 'on-screen keyboard when the IME is off');
key(29443); // "a"
key(29461); key(29461); key(29461); key(29461); // special keys row
key(5); key(5); key(5); key(5); // "Gotowe"
key(29443);
__drain();
check(__vis('osk') === 'hidden' && __http.join('\n').indexOf('searchTerm=filma') >= 0, 'OSK text appended + search: ' + __http[__http.length - 1]);
SamsungMapleFin.config.useIme = true;
key(88);
key(88);
check(top() === 'home', 'back home');

// ---- info / settings overlay ----
key(29460); key(29460); key(29460);
check(__els['hb0'].className === 'hbf' && desc().indexOf('row=') === 0, 'home: UP from the first row focuses the header bar (Szukaj)');
key(5); key(5);
check(__els['hb2'].className === 'hbf' && __els['hb0'].className === 'hb', 'header bar: RIGHT x2 -> "Ustawienia"');
key(29443);
check(__vis('sp') === 'visible' && spT() === 'Ustawienia' && __html('sp-over') === 'SAMSUNGMAPLEFIN', 'arrows only: "Ustawienia" opens the settings panel: ' + __html('sp-over') + ' / ' + spT());
check(spR().indexOf('Serwer') >= 0 && spR().indexOf('Napisy') >= 0 && spR().indexOf('sp-sub.png') > 0 && spR().indexOf('Tester') > 0 && spR().indexOf('Transkodowanie') < 0, 'settings: the first page lists the sections (icons, their values under them)');
key(29461); key(29443);
check(spT().indexOf('Odtwarzanie') >= 0 && spR().indexOf('Transkodowanie') < 0, 'settings: OK opens "Odtwarzanie mediów" (no "Transkodowanie" row: the video is encoded only when needed)');
check(spR().indexOf('(20 Mb/s)') >= 0, 'settings: quality row (default 20 Mb/s)');
key(88);
check(__vis('sp') === 'visible' && spT() === 'Ustawienia' && spR().indexOf('id="spr1" class="spr58f"') >= 0, 'settings: RETURN -> back to the sections (on "Odtwarzanie"): ' + spR().substring(0, 200));
check(__vis('inf-prev') !== 'visible', 'settings: no subtitle sample outside the subtitles page');
key(29461); key(29443);
check(__vis('inf-prev') === 'visible' && __html('inf-prev').indexOf('sub sub-normal') >= 0 && __html('inf-prev').indexOf('Te ustawienia') >= 0 && spR().indexOf('Rozmiar tekstu') >= 0,
  'settings: "Napisy" page with a subtitle sample where subtitles play: ' + __html('inf-prev').substring(0, 60));
key(29443);
check(spT() === 'Wypalaj napisy' && spR().indexOf('id="spr0" class="spr44f"') >= 0, 'settings: OK on "Wypalaj napisy" opens its choices on the current value: ' + spT());
key(29461); key(29443);
check(spT() === 'Napisy' && __files['SamsungMapleFin/settings.json'].indexOf('"subMethod\\":\\"auto') >= 0, 'settings: DOWN + OK -> auto (persisted)');
key(29443); key(29460); key(29443);
check(__files['SamsungMapleFin/settings.json'].indexOf('subMethod\\":\\"text') >= 0, 'settings: and back to text');
// every setting is a list (the current value marked): text size follows the focus in the sample
key(29461); key(29443);
check(spT() === 'Rozmiar tekstu', 'settings: OK on "Rozmiar tekstu" opens the sizes: ' + spT());
key(29461);
check(__html('inf-prev').indexOf('sub sub-large') >= 0, 'settings: the sample follows the focus in the list (large)');
key(29443);
check(spT() === 'Napisy' && __files['SamsungMapleFin/settings.json'].indexOf('"subSize\\":\\"large') >= 0 && __html('inf-prev').indexOf('sub sub-large') >= 0, 'settings: OK -> large (saved, sample large, back on the page)');
key(29443); key(29461);
check(__html('inf-prev').indexOf('sub sub-xlarge') >= 0, 'settings: the sample follows the focus (xlarge)');
key(88);
check(spT() === 'Napisy' && __html('inf-prev').indexOf('sub sub-large') >= 0 && __files['SamsungMapleFin/settings.json'].indexOf('"subSize\\":\\"large') >= 0, 'settings: RETURN cancels -> large again');
key(29443); key(29460); key(29443);
check(__files['SamsungMapleFin/settings.json'].indexOf('"subSize\\":\\"normal') >= 0 && __html('inf-prev').indexOf('sub sub-normal') >= 0, 'settings: UP + OK -> normal (saved)');
key(29461); key(29443);
check(spT().indexOf('Kolor') === 0, 'settings: a yes / no kind of setting opens a list too: ' + spT());
key(29461); key(29443);
check(__files['SamsungMapleFin/settings.json'].indexOf('"subBox\\":false') >= 0 && __html('inf-prev').indexOf('subnb') >= 0 && spT() === 'Napisy', 'settings: "Kolor tła" -> none (sample without the box, the value under the name)');
key(29443); key(29460); key(29443);
check(__files['SamsungMapleFin/settings.json'].indexOf('"subBox\\":true') >= 0, 'settings: and the background back');
key(88);
check(__vis('inf-prev') === 'hidden' && __vis('sp') === 'visible' && spT() === 'Ustawienia', 'settings: RETURN -> sections, sample hidden');
key(88);
check(__vis('sp') === 'hidden', 'RETURN closes it');
key(29461);
check(__els['hb2'].className === 'hb', 'DOWN leaves the header bar');

// ---- plugin mode: native HLS via /SamsungMapleFin/Hls ----
check(SamsungMapleFin.cmd({ cmd: 'mode', text: 'auto' }) === 'auto: plugin', 'back to auto -> plugin');
key(29461); key(29461); key(29443);
check(top() === 'details', 'details again');
__calls = [];
key(29443);
var pp = called('ResumePlay ');
check(pp.indexOf('http://jellyfin.test:8096/SamsungMapleFin/Hls/m1/main.m3u8?MediaSourceId=m1') === 15 && pp.indexOf('ResumePlay 330 ') === 0 && pp.indexOf('|COMPONENT=HLS') > 0 &&
  pp.indexOf('AudioCodec=aac&') > 0 && pp.indexOf('SegmentLength=6') > 0 && pp.indexOf('StartTimeTicks') < 0 && pp.indexOf('ApiKey=tok123') > 0,
  'plugin url (native HLS, aac, 6 s segments, no StartTimeTicks -> ResumePlay 330, ApiKey): ' + pp);
JCPlayer.OnBufferingComplete();
JCPlayer.OnCurrentPlayTime(332000);
check(desc().indexOf('playing 332') === 0, 'plugin: absolute player time after ResumePlay: ' + desc());
__calls = [];
SamsungMapleFin.key({ keyCode: 5 }); key(29443);
check(called('JumpForward') === 'JumpForward 10', 'plugin: seek +10 -> native JumpForward');
JCPlayer.OnCurrentPlayTime(342000);
__calls = [];
SamsungMapleFin.key({ keyCode: 72 }); SamsungMapleFin.key({ keyCode: 72 }); SamsungMapleFin.key({ keyCode: 72 }); __drainTo(0); SamsungMapleFin.key({ keyCode: 29443 }); __drainTo(0);
check(called('JumpForward') === 'JumpForward 240' && __html('p-busyt').indexOf('9:42') >= 0, 'plugin: ff x3 accelerates 60+60+120 -> one native JumpForward 240, pill "Przewijanie do 9:42" (the OSD is hidden under the full-screen frame): ' + __html('p-busyt'));
__drain();
check(called('ResumePlay ').indexOf('ResumePlay 582 ') === 0 && called('ResumePlay ').indexOf('StartTimeTicks') < 0, 'forward jump had no effect after 3 s -> restart at 582 s via ResumePlay: ' + called('ResumePlay '));
JCPlayer.OnBufferingComplete(); JCPlayer.OnCurrentPlayTime(583000); __drain();
check(__http.join('\n').indexOf('first%20frame%20at%20the%20new%20position') >= 0 && __html('p-state') === '', 'time from OK to the first frame at the target logged, status cleared');
// backward: never a native JumpBackward -> stop first + immediate restart at the target.
// Seek transition, default "picture while seeking" = the video frame (plugin 'frame-jpg'): requested
// only once the preview RESTS on a target (not per held key), shown at once on OK when loaded, before
// any native call; hidden in ONE step (no fade) on the first time update at the target.
var __sset = SamsungMapleFin.subs.settings;
check(__sset.seekPicture === 'frame' && SamsungMapleFin.streamEnv.pluginFrame === true, 'picture while seeking: default "frame", plugin feature frame-jpg detected');
function framesLoaded() { var n = 0; for (var i = 0; i < __preloads.length; i++) if (__preloads[i].indexOf('/SamsungMapleFin/Frame/') > 0) n++; return n; }
function xfState() { return 'xfi ' + __vis('p-xfi') + ' ' + (__els['p-xfi']._src || '').replace(/^.*\/Frame\//, 'Frame/').replace(/^.*\/Trickplay\//, 'Trickplay/').substring(0, 60) + ', xti ' + __vis('p-xti') + ', spin ' + __vis('p-spin') + ', pill ' + __vis('p-busy'); }
var __f0 = framesLoaded();
__calls = [];
// LEFT held: 3 repeats, each coalesced render in its own tick, never resting 400 ms
SamsungMapleFin.key({ keyCode: 4 }); __drainTo(0); SamsungMapleFin.key({ keyCode: 4 }); __drainTo(0); SamsungMapleFin.key({ keyCode: 4 }); __drainTo(0);
check(framesLoaded() === __f0, 'held LEFT: no video frame requested per key (' + (framesLoaded() - __f0) + ')');
__drainTo(400);
var __fr = __preloads[__preloads.length - 1];
check(framesLoaded() === __f0 + 1 && __fr.indexOf('http://jellyfin.test:8096/SamsungMapleFin/Frame/m1.jpg?t=553&w=960&h=438&MediaSourceId=m1&ApiKey=tok123') === 0,
  'preview rests 400 ms: ONE frame request at the target, letterboxed full screen: 960x438 (trickplay aspect): ' + __fr);
check(__vis('p-osd') === 'visible', 'the OSD is up during the preview');
SamsungMapleFin.key({ keyCode: 29443 });
var __c0 = __calls.join(',');
var __busy = __html('p-busyt');
check(__vis('p-xfi') === 'visible' && __els['p-xfi']._src === __fr && __els['p-xfi']._attr.width === '960' && __els['p-xfi']._attr.height === '438' && __els['p-xf'].style.left === '0px' && __els['p-xf'].style.top === '51px' && __vis('p-xf') !== 'hidden' &&
  __vis('p-spin') === 'visible' && __vis('p-busy') === 'visible' && __c0.indexOf('Stop') < 0 && __c0.indexOf('Play') < 0,
  'OK: the prefetched frame full screen (960x438 at 0,51, not scaled) + spinner + pill in the key task (one paint); native Stop / Play only in a later task (Maple paints first): ' + xfState() + ' / ' + __c0);
check(framesLoaded() === __f0 + 1, 'OK: no second frame request (prefetched)');
check(__vis('p-osd') === 'hidden' && __vis('p-thumb') === 'hidden', 'OK: the OSD and the preview thumbnail off in the SAME task (hidden, not covered: no OSD redrawn under the picture): osd ' + __vis('p-osd') + ', thumb ' + __vis('p-thumb'));
__drainTo(0);
check(__vis('p-osd') === 'hidden', 'the OSD stays hidden in the following tasks (no showOsd by the restart)');
__drainTo(5000); // (not __drain: that would also fire the transition's 90 s safety timeout)
check(called('JumpBackward') === '' && __calls.join(',').indexOf('Stop') >= 0 && called('ResumePlay ').indexOf('ResumePlay 553 ') === 0 && __busy.indexOf('9:13') >= 0,
  'backward: Stop + immediate restart at 553 s, busy "Przewijanie do 9:13…": ' + __calls.join(',').substring(0, 60) + ' / ' + __busy + ' / ' + called('ResumePlay ').substring(0, 20));
check(__vis('p-xfi') === 'visible', 'frame stays up until the video is at the target');
JCPlayer.OnBufferingComplete(); JCPlayer.OnCurrentPlayTime(554000); __drainTo(0);
check(__vis('p-xfi') !== 'visible' && __vis('p-spin') === 'hidden' && __vis('p-busy') === 'hidden', 'first time update at the target: frame, spinner and pill off in ONE step (no fade; the task after the time update): ' + xfState());
check(__vis('p-osd') === 'hidden', 'arrival: the OSD is NOT re-shown (it comes back with the next key)');
check(__http.join('\n').indexOf('seek%20frame%20up%20') >= 0 && __http.join('\n').indexOf('fading') < 0, 'logged "seek frame up N ms" (no fade)');
__drainTo(5000);
// no rest before OK (a quick LEFT + OK): the frame is requested at OK, not shown until loaded; meanwhile spinner + pill only
__imgHold = /\/Frame\//; __calls = [];
SamsungMapleFin.key({ keyCode: 4 }); SamsungMapleFin.key({ keyCode: 29443 });
check(__vis('p-xfi') !== 'visible' && __vis('p-xti') !== 'visible' && __vis('p-spin') === 'visible' && __vis('p-busy') === 'visible' && __vis('p-osd') === 'hidden' && /Frame\/m1\.jpg\?t=544&/.test(__preloads[__preloads.length - 1]),
  'OK without a rest: frame requested at OK, not loaded yet -> OSD off at once, only spinner + pill: ' + xfState() + ' / ' + __preloads.slice(-3).join(' ; ').replace(/http:\/\/jellyfin.test:8096/g, ''));
__drainTo(0);
check(__calls.join(',').indexOf('Stop') >= 0 && __vis('p-xfi') !== 'visible', 'native calls go ahead while the frame loads');
__imgHold = null; __drainTo(100);
check(__vis('p-xfi') === 'visible' && /Frame\/m1\.jpg\?t=544&/.test(__els['p-xfi']._src), 'frame loaded later (poll of .complete): up while the stream still opens: ' + xfState());
JCPlayer.OnBufferingComplete(); JCPlayer.OnCurrentPlayTime(545000); __drainTo(0);
check(__vis('p-xfi') !== 'visible' && __vis('p-spin') === 'hidden', 'arrival: frame off in one step');
__drainTo(5000);
// the frame never loads (server error / too slow): trickplay after 3 s
__imgHold = /\/Frame\//;
SamsungMapleFin.key({ keyCode: 4 }); SamsungMapleFin.key({ keyCode: 29443 }); __drainTo(0);
check(__vis('p-xfi') !== 'visible' && __vis('p-xti') !== 'visible', 'frame still loading: nothing yet: ' + xfState());
__drainTo(100); // 30 polls of 100 ms
check(__vis('p-xfi') !== 'visible' && __vis('p-xti') === 'visible' && __els['p-xti']._src.indexOf('/SamsungMapleFin/Trickplay/m1/320/53.jpg?') > 0 && __els['p-xti']._attr.width === '320' && __els['p-xti']._attr.height === '146',
  'frame not loaded in 3 s -> the trickplay thumbnail at its native 320x146 instead: ' + xfState());
JCPlayer.OnBufferingComplete(); JCPlayer.OnCurrentPlayTime(535000); __drainTo(0);
check(__vis('p-xti') !== 'visible' && __vis('p-spin') === 'hidden', 'arrival: thumbnail off');
__imgHold = null; __drainTo(5000);
// the plugin has no frame-jpg: trickplay at once (native size, above the pill), no frame request
SamsungMapleFin.streamEnv.pluginFrame = false; __f0 = framesLoaded(); __calls = [];
SamsungMapleFin.key({ keyCode: 4 }); __drainTo(400); SamsungMapleFin.key({ keyCode: 29443 }); __drainTo(100);
var __xt = __els['p-xt'].style;
check(framesLoaded() === __f0 && __vis('p-xti') === 'visible' && __vis('p-xfi') !== 'visible' && __els['p-xti']._src.indexOf('/Trickplay/m1/320/52.jpg?') > 0 &&
  __els['p-xti']._attr.width === '320' && __els['p-xti']._attr.height === '146' && __xt.left === '320px' && __xt.top === '73px',
  'plugin without frame-jpg: no frame request, trickplay thumbnail 320x146 centred above the OSD (320,73): ' + xfState() + ' at ' + __xt.left + ',' + __xt.top);
check(__vis('p-osd') === 'visible', 'trickplay (small, above the OSD): the OSD stays up');
JCPlayer.OnBufferingComplete(); JCPlayer.OnCurrentPlayTime(525000); __drainTo(0);
check(__vis('p-osd') === 'visible', 'trickplay: the OSD is up after the arrival');
__drainTo(5000);
SamsungMapleFin.streamEnv.pluginFrame = true;
// setting "trickplay": the thumbnail even with frame-jpg
__sset.seekPicture = 'trickplay'; __f0 = framesLoaded();
SamsungMapleFin.key({ keyCode: 4 }); __drainTo(400); SamsungMapleFin.key({ keyCode: 29443 }); __drainTo(100);
check(framesLoaded() === __f0 && __vis('p-xti') === 'visible' && __vis('p-xfi') !== 'visible' && __els['p-xti']._attr.width === '320', 'mode trickplay: native-size thumbnail, no frame request: ' + xfState());
JCPlayer.OnBufferingComplete(); JCPlayer.OnCurrentPlayTime(515000); __drainTo(5000);
// "none": spinner + pill only
__sset.seekPicture = 'none'; __calls = [];
SamsungMapleFin.key({ keyCode: 4 }); __drainTo(400); SamsungMapleFin.key({ keyCode: 29443 });
check(__vis('p-xfi') !== 'visible' && __vis('p-xti') !== 'visible' && __vis('p-spin') === 'visible' && framesLoaded() === __f0, 'mode none: no picture, spinner: ' + xfState());
__drainTo(100);
check(__vis('p-xfi') !== 'visible' && __vis('p-xti') !== 'visible' && __vis('p-busy') === 'visible' && __calls.join(',').indexOf('Stop') >= 0, 'mode none: still no picture after the native calls, pill up');
JCPlayer.OnBufferingComplete(); JCPlayer.OnCurrentPlayTime(505000); __drainTo(0); __drainTo(0);
check(__vis('p-spin') === 'hidden' && __vis('p-busy') === 'hidden' && __vis('p-osd') === 'visible', 'mode none: arrival clears spinner + pill, the OSD stayed up');
__drainTo(5000);
// "backdrop": the item's backdrop requested at 960x540 (no scaling), up at OK, OSD hidden
__sset.seekPicture = 'backdrop';
SamsungMapleFin.key({ keyCode: 4 }); SamsungMapleFin.key({ keyCode: 29443 }); __drainTo(100);
check(__vis('p-xfi') === 'visible' && __els['p-xfi']._src.indexOf('http://jellyfin.test:8096/Items/m1/Images/Backdrop/0?fillWidth=960&fillHeight=540') === 0 && __els['p-xfi']._attr.width === '960' && __els['p-xfi']._attr.height === '540' && __vis('p-osd') === 'hidden',
  'mode backdrop: the backdrop full screen at 960x540, the OSD hidden: ' + xfState());
JCPlayer.OnBufferingComplete(); JCPlayer.OnCurrentPlayTime(495000); __drainTo(5000);
check(__vis('p-xfi') !== 'visible' && __vis('p-osd') === 'hidden', 'mode backdrop: off on arrival, the OSD not re-shown');
__sset.seekPicture = 'frame';
__drain();
// quality during playback: OSD -> DOWN -> RIGHT x2 "Jakość" -> OK: the BITRATES (current one marked) -> 8 Mb/s:
// saved as the setting, the stream restarts at the position with the new limit (new PlaybackInfo)
SamsungMapleFin.key({ keyCode: 31 }); SamsungMapleFin.key({ keyCode: 29461 }); obGo(6);
check(obF('quality') && !obF('info'), 'OSD: "Jakość" button focused: ' + obWhich());
key(29443);
check(__vis('sp') === 'visible' && spR().indexOf('(20 Mb/s)') >= 0 && spR().indexOf('id="spr0" class="spr44f"') >= 0 && spR().split('id="spr')[1].indexOf('sp-radio.png') > 0, 'quality list opens on the current value (Auto, 20 Mb/s, radio on): ' + spR().replace(/<[^>]*>/g, '|').replace(/\|+/g, '|').substring(0, 200));
key(29461); key(29461); key(29461);
check(spR().indexOf('id="spr3"') > 0 && spR().split('id="spr3"')[1].split('id="spr4"')[0].indexOf('8 Mb/s') >= 0 && __els['spr3'].className === 'spr44f', 'DOWN x3 -> 8 Mb/s');
__calls = []; __http = [];
key(29443);
var __qp = called('ResumePlay ');
check(__vis('sp') === 'hidden' && __files['SamsungMapleFin/settings.json'].indexOf('"maxBitrateMbps\\":8') >= 0, 'quality 8 Mb/s saved as the setting');
check(/\/Items\/m1\/PlaybackInfo[^\n]*"MaxStreamingBitrate":8000000/.test(__bodies.join('\n')) && __qp.indexOf('ResumePlay 495 ') === 0 && __qp.indexOf('MaxStreamingBitrate=8000000') > 0,
  'quality change: restart at the position (495 s) with a new PlaybackInfo and MaxStreamingBitrate=8000000 in the stream: ' + __qp.substring(0, 40) + ' / ' + (/MaxStreamingBitrate=\d+/.exec(__qp) || [''])[0]);
JCPlayer.OnBufferingComplete(); JCPlayer.OnCurrentPlayTime(496000); __drainTo(5000);
check(__vis('p-spin') === 'hidden' && __vis('p-busy') === 'hidden' && __vis('p-osd') === 'hidden', 'quality restart (frame mode): transition ends with the first time update, the OSD stays hidden');
SamsungMapleFin.key({ keyCode: 31 });
check(__vis('p-osd') === 'visible', 'a key brings the OSD back');
__sset.maxBitrateMbps = 0;
__drain();

// plugin feature 'start-sec': resume = trimmed playlist (SmfStartSec) + plain Play, offset from the tag
__routes.unshift([/SamsungMapleFin\/Hls\/m1\/main\.m3u8\?.*SmfStartSec=330.*SmfInfo=1/, '#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-MEDIA-SEQUENCE:54\n#EXT-X-SMF-START:326.5\n#EXTINF:6.0,\nhls1/main/54.ts\n']);
SamsungMapleFin.streamEnv.pluginStart = true;
key(88);
check(top() === 'details', 'back to details for the start-sec resume');
__calls = []; __http = [];
key(29443);
var ps = called('Play ');
check(ps.indexOf('SmfStartSec=330') > 0 && ps.indexOf('SmfInfo') < 0 && ps.indexOf('|COMPONENT=HLS') > 0 && called('ResumePlay ') === '',
  'start-sec: Play (not ResumePlay) of the trimmed playlist with SmfStartSec=330, no SmfInfo: ' + ps);
check(__http.join('\n').indexOf('SmfStartSec=330') > 0 && __http.join('\n').indexOf('&SmfInfo=1') > 0, 'start-sec: tag fetched with SmfInfo=1');
var __hj = __http.join('\n');
check(__hj.indexOf('GET http://jellyfin.test:8096/SamsungMapleFin/Hls/m1/hls1/main/54.ts') > 0 && __hj.indexOf('msg=warmup%3A%20playlist') > 0 && __hj.indexOf('msg=Play()%20returned%20in') > 0 &&
  __hj.indexOf('hls1/main/54.ts') < __hj.indexOf('msg=Play()%20returned'),
  'warm-up: first segment of the trimmed playlist requested (headers only) BEFORE the blocking Play()');
JCPlayer.OnBufferingComplete();
JCPlayer.OnCurrentPlayTime(2000);
check(desc().indexOf('playing 329') === 0, 'start-sec: position = tag offset 326.5 + player time 2 s (rounded): ' + desc());
// native-call safety delays ON (TV reset: JumpForward while the player was still initialising):
// an OK right after Play() must neither jump natively nor Stop() at once
SamsungMapleFin.config.jumpSafeMs = 5000; SamsungMapleFin.config.restartSafeMs = 3000;
__calls = []; __http = [];
SamsungMapleFin.key({ keyCode: 5 }); __drainTo(0); SamsungMapleFin.key({ keyCode: 29443 });
var __h = __http.join('\n');
check(called('JumpForward') === '' && __calls.join(',').indexOf('Stop') < 0 && __h.indexOf('restart%20in%20') >= 0,
  "safety: OK right after Play() -> no JumpForward, no immediate Stop, logs unsafe + restart in: " + __calls.join(",") + " / " + desc() + " / " + __h.replace(/[^\n]*tv\/event[^\n]*type=(perf|hb)[^\n]*\n?/g, "").substring(0, 600));
__drain();
check(__calls.join(',').indexOf('Stop') >= 0 && /SmfStartSec=33[89]/.test(__calls.join(',')), 'safety: deferred restart runs after the delay (Stop + new stream at the target): ' + __calls.join(',').substring(0, 200));
var __hs = __http.join('\n');
check(__hs.indexOf('/PlaybackInfo') < 0 && __hs.indexOf('Sessions/Playing/Stopped') < 0 && __hs.indexOf('Sessions/Playing ') < 0 && /PlaySessionId=ps1[^|]*SmfStartSec=33[89]/.test(__calls.join(',')),
  'seek with start-sec: same session (no PlaybackInfo, no stopped / started report, PlaySessionId kept): ' + __hs.replace(/[^\n]*tv\/event[^\n]*\n?/g, '').substring(0, 400));
// a seek whose new stream starts > 20 s from the target (TV 2026-12-02: the loading picture stayed over a
// playing video, audio + subtitles running): the new stream's 2nd time update ends the transition anyway
SamsungMapleFin.config.restartSafeMs = 0;
JCPlayer.OnBufferingComplete(); JCPlayer.OnCurrentPlayTime(1000); JCPlayer.OnCurrentPlayTime(2000); __drainTo(0);
__routeFirst(/SmfStartSec=50\d\d.*SmfInfo=1/, '#EXTM3U\n#EXT-X-SMF-START:4990\nseg/main/831.ts?ApiKey=tok123&q=K9\n');
__calls = []; __http = [];
SamsungMapleFin.key({ keyCode: 12 }); __drainTo(0); SamsungMapleFin.key({ keyCode: 29443 }); __drainTo(5000);
var __far = __http.join('\n');
check(/SmfStartSec=50\d\d/.test(__calls.join(',')) && __vis('p-spin') === 'visible', 'far seek: re-seek played (key 7 -> 70 %), transition up: ' + __calls.join(',').substring(0, 160));
JCPlayer.OnBufferingComplete(); JCPlayer.OnCurrentPlayTime(1000); __drainTo(0);
check(__vis('p-spin') === 'visible', 'far seek: one time update 40 s off the target is not the arrival yet');
JCPlayer.OnCurrentPlayTime(2000); __drainTo(0);
__far = __http.join('\n');
check(__vis('p-spin') === 'hidden' && __vis('p-busy') === 'hidden' && __far.indexOf('WARN%20arrived%20-') >= 0 && __far.indexOf('seek%3A%20OK%20-%3E%20first%20frame') >= 0,
  'far seek: the new stream\'s 2nd time update ends the transition (spinner + pill off, WARN logged): ' + __vis('p-spin') + ' ' + __vis('p-busy'));
// a late update of the STOPPED stream right AFTER the new Play() (TV 2026-12-03, ResumePlay: t=2014.334 of
// the old stream 140 ms after Play): the same raw time as at the Stop -> ignored
JCPlayer.OnCurrentPlayTime(7000); __drainTo(0);
__routeFirst(/SmfStartSec=1440.*SmfInfo=1/, '#EXTM3U\n#EXT-X-SMF-START:1440\nseg/main/240.ts?ApiKey=tok123&q=K9\n');
__calls = []; __http = [];
SamsungMapleFin.key({ keyCode: 98 }); __drainTo(0); SamsungMapleFin.key({ keyCode: 29443 }); __drainTo(5000);
check(/SmfStartSec=1440/.test(__calls.join(',')), 'late stray: re-seek to 20 % played: ' + __calls.join(',').substring(0, 160));
JCPlayer.OnCurrentPlayTime(7100); __drainTo(0);
JCPlayer.OnBufferingComplete(); JCPlayer.OnCurrentPlayTime(1000); JCPlayer.OnCurrentPlayTime(2000); __drainTo(0);
var __ls = __http.join('\n');
check(__ls.indexOf('stray%20time%20update%20t%3D7.1') >= 0 && __ls.indexOf('WARN%20arrived') < 0 && __ls.indexOf('ERROR%20start%20check') < 0 && __vis('p-spin') === 'hidden',
  'late stray: the old stream\'s time right after Play() is ignored, the seek arrives normally');
__routes.shift();
// a late time update of the STOPPED stream (before the new Play()) must not set the new stream's time mode
__routeFirst(/SmfStartSec=1440.*SmfInfo=1/, '__HANG__');
__calls = []; __http = [];
SamsungMapleFin.key({ keyCode: 98 }); __drainTo(0); SamsungMapleFin.key({ keyCode: 29443 }); __drainTo(5000);
check(called('Stop') === 'Stop' && called('Play ') === '', 'stray: old stream stopped, the new one not played yet (playlist pending): ' + __calls.join(','));
JCPlayer.OnCurrentPlayTime(4995000); __drainTo(0);
check(__http.join('\n').indexOf('stray%20time%20update%20t%3D4995') >= 0 && desc().indexOf('4995') < 0 && desc().indexOf('1:23:15') < 0,
  'stray: a time update between Stop() and the new Play() is ignored: ' + desc());
__routes.shift(); __routes.shift();
key(88); __drain();
check(top() === 'details', 'back to details after the stray check');
key(29443); __drain();
// a native jump that is not broken but comes too early after Play(): logged as "unsafe" -> restart
SamsungMapleFin.config.jumpSafeMs = 5000; SamsungMapleFin.config.restartSafeMs = 0;
JCPlayer.OnBufferingComplete(); JCPlayer.OnCurrentPlayTime(1000); JCPlayer.OnCurrentPlayTime(2000); JCPlayer.OnCurrentPlayTime(3000);
__calls = []; __http = [];
SamsungMapleFin.key({ keyCode: 5 }); __drainTo(0); SamsungMapleFin.key({ keyCode: 29443 });
check(called('JumpForward') === '' && (__http.join('\n').indexOf('unsafe') >= 0 || __http.join('\n').indexOf('jump%20broken') >= 0), 'safety: no native jump within jumpSafeMs of Play()');
__drain();
SamsungMapleFin.config.jumpSafeMs = 0; SamsungMapleFin.config.restartSafeMs = 0;
// warm-up still waiting for the server (segment not transcoded yet): BACK must cancel it
__routes.unshift([/hls1\/main\/54\.ts/, '__HANG__']);
key(88);
__calls = []; __http = [];
SamsungMapleFin.key({ keyCode: 29443 }); __drainTo(5000);
check(top() === 'player' && called('Play ') === '' && called('ResumePlay ') === '' && __html('p-busyt').indexOf(' (0 s)') > 0,
  'warm-up pending: no Play() yet, status "Serwer przygotowuje strumień… (N s)": ' + __html('p-busyt'));
SamsungMapleFin.key({ keyCode: 88 }); __drainTo(5000);
__hj = __http.join('\n');
check(top() === 'details' && called('Play ') === '' && __hj.indexOf('ABORT http://jellyfin.test:8096/SamsungMapleFin/Hls/m1/hls1/main/54.ts') >= 0 && __hj.indexOf('Sessions/Playing/Stopped') >= 0 && __hj.indexOf('warmup%20cancelled') >= 0,
  'BACK during the warm-up: segment request aborted, transcode stopped, back to details, Play() never called');
__routes.shift();
__drain();
// start at 0 with the plugin (0.1.4): warm-up asks only main.m3u8?..&SmfInfo=1 (~200 B: tag + first
// short segment URL), never the full playlist; Play() gets the plain playlist URL afterwards
__routes.unshift([/SamsungMapleFin\/Hls\/m1\/main\.m3u8\?.*SmfInfo=1/, '#EXTM3U\n#EXT-X-SMF-START:0\nseg/main/0.ts?ApiKey=tok123&q=K1\n']);
check(top() === 'details', 'details for the start-0 check');
__calls = []; __http = [];
key(5); key(29443);
__hj = __http.join('\n');
var p0 = called('Play ');
check(p0.indexOf('/SamsungMapleFin/Hls/m1/main.m3u8?') > 0 && p0.indexOf('SmfInfo') < 0 && p0.indexOf('SmfStartSec') < 0 && __hj.indexOf('main.m3u8?') > 0 && __hj.indexOf('&SmfInfo=1') > 0 &&
  __hj.indexOf('GET http://jellyfin.test:8096/SamsungMapleFin/Hls/m1/seg/main/0.ts?ApiKey=tok123&q=K1') >= 0 && __hj.indexOf('seg/main/0.ts') < __hj.indexOf('msg=Play()%20returned'),
  'plugin start 0: warm-up via SmfInfo=1 + short first segment URL before Play(): ' + p0.substring(0, 80));
key(88);
__routes.shift();
SamsungMapleFin.streamEnv.pluginStart = false;
__routes.shift();

// render error 2 on a server-transcoded stream -> clear message (known VAAPI SPS limitation)
SamsungMapleFin.cmd({ cmd: 'mode', text: 'segments' });
key(88); key(29461); key(29461); key(29443); key(29443);
check(top() === 'player' && desc().indexOf('Transcode') > 0, 'player again (burned-in PGS: the video is encoded): ' + desc());
__calls = []; __http = [];
JCPlayer.OnRenderError(2);
__drain();
check(top() === 'details' && __html('toast-msg').indexOf('(VAAPI)') > 0 && called('Play ') === '' && called('ResumePlay ') === '' && __http.join('\n').indexOf('/PlaybackInfo') < 0 && __http.join('\n').indexOf('fallback') < 0,
  'render error 2 on a re-encoded stream -> clear message, no restart / fallback: ' + __html('toast-msg'));

// ---- video copied -> encode fallback (0.5.36): plugin HLS, items with a copied H.264 video ----
function __copyItem(id) {
  __route(new RegExp('POST .*\\/Items\\/' + id + '\\/PlaybackInfo'), '{"PlaySessionId":"ps' + id + '","MediaSources":[{"Id":"' + id + '","Container":"mkv","SupportsDirectPlay":false,"SupportsTranscoding":true,' +
    '"TranscodingUrl":"/videos/' + id + '/stream.ts?MediaSourceId=' + id + '&PlaySessionId=ps' + id + '&VideoCodec=h264&ApiKey=tok123","MediaStreams":[{"Index":0,"Type":"Video","Codec":"h264"},{"Index":1,"Type":"Audio","Language":"eng"}]}]}');
  __route(new RegExp('GET .*\\/Items\\/' + id + '\\?'), '{"Id":"' + id + '","Name":"Kopia ' + id + '","Type":"Movie","RunTimeTicks":60000000000,"MediaSources":[{"Id":"' + id + '"}]}');
}
function __pis(id) { var o = []; for (var i = 0; i < __bodies.length; i++) if (__bodies[i].indexOf('/Items/' + id + '/PlaybackInfo') > 0) o.push(__bodies[i]); return o; }
function __copy(b) { return b.indexOf('"EnableDirectStream":true,"EnableTranscoding":true,"AllowVideoStreamCopy":true') > 0; }
function __enc(b) { return b.indexOf('"EnableDirectStream":false,"EnableTranscoding":true,"AllowVideoStreamCopy":false') > 0; }
function __lastPlay() { var a = called('ResumePlay '), b = called('Play '); for (var i = __calls.length - 1; i >= 0; i--) if (__calls[i] === a || __calls[i] === b) return __calls[i]; return ''; }
__copyItem('m7'); __copyItem('m8'); __copyItem('m9');
SamsungMapleFin.cmd({ cmd: 'mode', text: 'auto' });
__bodies = []; __calls = []; __http = [];
SamsungMapleFin.cmd({ cmd: 'playitem', text: 'm7', start: 90 }); __drain();
check(top() === 'player' && __pis('m7').length === 1 && __copy(__pis('m7')[0]) && desc().indexOf('DirectStream') > 0 && __lastPlay().indexOf('ResumePlay 90 ') === 0 && __lastPlay().indexOf('AllowVideoStreamCopy') < 0,
  'copy candidate: PlaybackInfo with video copy, DirectStream, ResumePlay 90: ' + desc() + ' / ' + __lastPlay().substring(0, 40));
__calls = []; __http = [];
JCPlayer.OnRenderError(2);
check(top() === 'player' && __vis('p-spin') === 'visible' && __vis('p-busy') === 'visible', 'render error 2 on the copied video: no error, the restart transition (spinner + pill) instead');
__drain();
var __h7 = __http.join('\n');
check(top() === 'player' && __pis('m7').length === 2 && __enc(__pis('m7')[1]) && __lastPlay().indexOf('ResumePlay 90 ') === 0 && __lastPlay().indexOf('AllowVideoStreamCopy=false') > 0 && desc().indexOf('Transcode') > 0,
  'fallback: ONE restart at the same position (90 s) with a new PlaybackInfo without video copy (AllowVideoStreamCopy=false): ' + desc() + ' / ' + __lastPlay().substring(0, 40));
check(__h7.indexOf('msg=fallback%3A%20video%20copy%20failed%20(render%20error%202)%20-%3E%20transcode%20at%2090%20s') >= 0 && /Sessions\/Playing\/Stopped[^\n]*psm7/.test(__bodies.join('\n')),
  'fallback logged ("fallback: video copy failed (render error 2) -> transcode"), the copied session stopped on the server');
check(__files['SamsungMapleFin/settings.json'].indexOf('encodeItems') >= 0 && __files['SamsungMapleFin/settings.json'].indexOf('m7:m7') >= 0, 'fallback remembered (item:mediaSource in the store)');
JCPlayer.OnBufferingComplete(); JCPlayer.OnCurrentPlayTime(91000); __drainTo(5000);
SamsungMapleFin.key({ keyCode: 31 }); SamsungMapleFin.key({ keyCode: 29461 }); obGo(7); SamsungMapleFin.key({ keyCode: 29443 });
check(__vis('pinfo') === 'visible' && __html('pi-v0').indexOf('Transcode (video encoded)') === 0 && __html('pi-k2') === 'Video' && __html('pi-v2').indexOf('video encoded (no video copy) (fallback after copy failed)') === 0,
  'info panel: ' + __html('pi-v0') + ' / ' + __html('pi-k2') + ': ' + __html('pi-v2'));
SamsungMapleFin.key({ keyCode: 88 }); __drainTo(5000);
// a quality change keeps the forced encode of this item (OSD buttons: LEFT from "Informacje" -> "Jakość")
SamsungMapleFin.key({ keyCode: 31 }); SamsungMapleFin.key({ keyCode: 29461 }); SamsungMapleFin.key({ keyCode: 4 });
check(obF('quality'), 'OSD: "Jakość" focused');
key(29443); key(29461); key(29461); key(29461);
__calls = [];
key(29443);
check(__pis('m7').length === 3 && __enc(__pis('m7')[2]) && __lastPlay().indexOf('AllowVideoStreamCopy=false') > 0, 'quality change during the forced encode: still no video copy');
__sset.maxBitrateMbps = 0;
JCPlayer.OnBufferingComplete(); JCPlayer.OnCurrentPlayTime(92000); __drainTo(5000);
// the encoded stream fails too -> the error as before, no loop
__calls = []; __http = [];
JCPlayer.OnRenderError(2); __drain();
check(top() !== 'player' && __html('toast-msg').indexOf('(VAAPI)') > 0 && __pis('m7').length === 3 && called('Play ') === '' && called('ResumePlay ') === '', 'the encoded stream fails too -> error message, no further restart: ' + __html('toast-msg'));
// the next start of the same item asks for the encode at once
__bodies = []; __calls = []; __http = [];
SamsungMapleFin.cmd({ cmd: 'playitem', text: 'm7', start: 0 }); __drain();
check(__pis('m7').length === 1 && __enc(__pis('m7')[0]) && __lastPlay().indexOf('AllowVideoStreamCopy=false') > 0 && desc().indexOf('Transcode') > 0 && __http.join('\n').indexOf('failed%20before') >= 0,
  'remembered: the next start of m7 asks for the encode at once: ' + desc());
JCPlayer.OnRenderError(2); __drain();
check(top() !== 'player' && __pis('m7').length === 1, 'remembered item: an error is shown at once (no fallback loop)');
// start watch: no time update within 15 s after Play() of a copied video -> fallback; a time update ends it
SamsungMapleFin.config.copyStartTimeoutMs = 15000;
__bodies = []; __calls = []; __http = [];
SamsungMapleFin.cmd({ cmd: 'playitem', text: 'm8', start: 0 }); __drainTo(0); __drainTo(0);
JCPlayer.OnBufferingComplete(); JCPlayer.OnCurrentPlayTime(1000); __drain();
SamsungMapleFin.key({ keyCode: 31 }); SamsungMapleFin.key({ keyCode: 29461 }); obGo(7); SamsungMapleFin.key({ keyCode: 29443 });
check(top() === 'player' && __pis('m8').length === 1 && __copy(__pis('m8')[0]) && desc().indexOf('DirectStream') > 0 && __html('pi-v0') === 'DirectStream (video copied)' && __html('pi-v2') === 'video copied',
  'start watch: a time update in time -> the copy keeps playing (info: ' + __html('pi-v0') + ' / ' + __html('pi-v2') + '): ' + desc());
SamsungMapleFin.key({ keyCode: 88 });
key(88);
__bodies = []; __calls = []; __http = [];
SamsungMapleFin.cmd({ cmd: 'playitem', text: 'm8', start: 0 }); __drainTo(14999);
check(__pis('m8').length === 1, 'start watch: nothing before 15 s');
__drainTo(15000);
check(__pis('m8').length === 2 && __enc(__pis('m8')[1]) && __http.join('\n').indexOf('copy%20failed%20(no%20picture%2015%20s%20after%20Play)') >= 0, 'start watch: no picture 15 s after Play() -> fallback to the encode');
__drain(); key(88);
// slow network: the player still buffers -> the watch waits (up to 45 s) instead of falling back at 15 s
__bodies = []; __calls = []; __http = [];
SamsungMapleFin.cmd({ cmd: 'playitem', text: 'm9', start: 0 }); __drainTo(0); __drainTo(0);
JCPlayer.OnBufferingStart();
__drain();
var __hw = __http.join('\n');
check(__pis('m9').length === 2 && __hw.indexOf('no%20picture%20after%2015%20s%2C%20still%20buffering%20-%3E%20waiting') >= 0 && __hw.indexOf('copy%20failed%20(no%20picture%2015%20s') < 0 &&
  __hw.indexOf('copy%20failed%20(no%20picture%2045%20s%20after%20Play)') >= 0,
  'start watch: still buffering at 15 s -> waits (no fallback at 15 s); buffering without a picture for 45 s -> fallback');
__drain(); key(88);
SamsungMapleFin.config.copyStartTimeoutMs = 0;

// ImageViewer: 2 consecutive failures -> off for the session (plain page)
JCIV.OnRenderError(1); __drain();
check(SamsungMapleFin.cmd({ cmd: 'hb' }) === 'ok' && __http.join('\n').indexOf('will%20retry') >= 0, 'first ImageViewer failure: retry later');

check(SamsungMapleFin.cmd({ cmd: 'bench' }).indexOf('bench started') === 0, 'bench command starts');
__drain();
check(SamsungMapleFin.cmd({ cmd: 'benchres' }).indexOf('focus ring move') >= 0, 'bench results collected: ' + SamsungMapleFin.cmd({ cmd: 'benchres' }).substring(0, 120));
check(SamsungMapleFin.cmd({ cmd: 'flags', text: 'ivMinGapMs=1200' }).indexOf('ivMinGapMs=1200') >= 0 && __files['SamsungMapleFin/settings.json'].indexOf('ivMinGapMs') >= 0, 'flags command sets + persists');
check(SamsungMapleFin.mirror(0).indexOf('<!--screen:') === 0, 'mirror snapshot (DOM)');

// ---- subtitles: 1800 cues (90 min), playback resumes at 51 min -> the cues there come FIRST ----
function __two(n) { return (n < 10 ? '0' : '') + n; }
function __vt(ms) { var s = Math.floor(ms / 1000); return __two(Math.floor(s / 3600)) + ':' + __two(Math.floor(s / 60) % 60) + ':' + __two(s % 60) + '.' + ('00' + ms % 1000).slice(-3); }
var __vtt = ['WEBVTT', ''];
for (var c = 0; c < 1800; c++) { __vtt.push(String(c + 1)); __vtt.push(__vt(c * 3000) + ' --> ' + __vt(c * 3000 + 2500)); __vtt.push('Linia numer ' + c + ' <i>kursywa</i>'); __vtt.push('druga linia ' + c); __vtt.push(''); }
__route(/big\.vtt/, __vtt.join('\n'));
__http = [];
SamsungMapleFin.subs.load('http://jellyfin.test:8096/big.vtt', 3060);
__drainTo(1); // download + the first slice only
var __ci = SamsungMapleFin.subs.cueIndex(3061);
check(__ci >= 0 && SamsungMapleFin.subs.cueLines(__ci)[0] === 'Linia numer 1020 kursywa' && SamsungMapleFin.subs.cueIndex(30) < 0,
  'subs position-first: the cue at 51:01 is ready after the first slice, the beginning is not parsed yet: ' + (__ci >= 0 ? SamsungMapleFin.subs.cueLines(__ci)[0] : 'none'));
__drain();
var __c0 = SamsungMapleFin.subs.cueIndex(31);
check(__c0 >= 0 && SamsungMapleFin.subs.cueLines(__c0)[0] === 'Linia numer 10 kursywa' && SamsungMapleFin.subs.cueLines(SamsungMapleFin.subs.cueIndex(5398))[0] === 'Linia numer 1799 kursywa' && SamsungMapleFin.subs.cueLines(SamsungMapleFin.subs.cueIndex(3061))[0] === 'Linia numer 1020 kursywa',
  'subs: then everything parsed, in order (cue 10 at 0:31, cue 1799 at the end, 51:01 = cue 1020)');
var __sl = /cues%20parsed%20in%20([0-9]+)%20slices%2C%20max%20slice%20([0-9]+)%20ms/.exec(__http.join('\n'));
print('     (subs 1800 cues: ' + (__sl ? __sl[1] + ' slices, max slice ' + __sl[2] + ' ms in this engine' : 'no log') + ')');
check(__http.join('\n').indexOf('first%20cue%20at%20position%20ready') >= 0, "'first cue at position ready' logged");
// seek into a part that is not parsed: targeted parse first
SamsungMapleFin.subs.load('http://jellyfin.test:8096/big.vtt', 0);
__drainTo(1);
SamsungMapleFin.subs.focus(4500);
__drainTo(1);
check(SamsungMapleFin.subs.cueIndex(4501) >= 0 && SamsungMapleFin.subs.cueLines(SamsungMapleFin.subs.cueIndex(4501))[0] === 'Linia numer 1500 kursywa', 'subs: a seek into the unparsed part parses there first');
__drain();

// ---- subtitle method setting: text / auto / burn ----
var __S = SamsungMapleFin.subs;
var __srt = { Index: 3, Type: 'Subtitle', Codec: 'subrip', IsTextSubtitleStream: true }, __ass = { Index: 5, Type: 'Subtitle', Codec: 'ass', IsTextSubtitleStream: true }, __pgs = { Index: 4, Type: 'Subtitle', Codec: 'PGSSUB', IsTextSubtitleStream: false };
function __prof(m, f) { var p = __S.profiles(m); for (var i = 0; i < p.length; i++) if (p[i].Format === f) return p[i].Method; return '?'; }
__S.settings.subMethod = 'text'; __S.applyMethod();
check(__S.isText(__srt) && __S.isText(__ass) && !__S.isText(__pgs) && __prof('text', 'ass') === 'External' && __prof('text', 'srt') === 'External' && __prof('text', 'pgssub') === 'Encode', 'subtitles "text": srt + ass drawn by the app, image burned; profile ass External');
__S.settings.subMethod = 'auto'; __S.applyMethod();
check(__S.isText(__srt) && !__S.isText(__ass) && !__S.isText(__pgs) && __prof('auto', 'ass') === 'Encode' && __prof('auto', 'srt') === 'External', 'subtitles "auto": srt as text, ass/ssa + image burned in; profile consistent');
__S.settings.subMethod = 'burn'; __S.applyMethod();
check(!__S.isText(__srt) && !__S.isText(__ass) && !__S.isText(__pgs) && __prof('burn', 'srt') === 'Encode' && __prof('burn', 'ass') === 'Encode', 'subtitles "burn": every track burned in; profile all Encode');
__S.settings.subMethod = 'text'; __S.applyMethod();

// Maple 5.1's XMLHttpRequest never sends DELETE / PUT (tv-stubs.js behaves the same): the app must not use them
var __dp = [];
for (var q2 = 0; q2 < __httpAll.length; q2++) if (/^(DELETE|PUT) /.test(__httpAll[q2])) __dp.push(__httpAll[q2]);
check(__dp.length === 0, 'no DELETE / PUT request in the whole run (Maple cannot send them): ' + __dp.join(' ; ').substring(0, 200));
var __full = [];
for (var q = 0; q < __httpAll.length; q++) if (/GET .*\/SamsungMapleFin\/Hls\/.*\.m3u8/.test(__httpAll[q]) && __httpAll[q].indexOf('SmfInfo=1') < 0) __full.push(__httpAll[q]);
check(__full.length === 0, 'JS never fetched a full plugin playlist (only SmfInfo=1 answers): ' + __full.join(' ; ').substring(0, 200));

// ---- 0.5.28: next up, watched / favourite, details "more" page, library sort / filter / A-Z,
//      media segments (skip intro, auto-skip commercials), scenes, watched + next episode ----
function __routeFirst(re, body) { __routes.unshift([re, body]); }
var UP = 29460, DOWN = 29461, LEFT = 4, RIGHT = 5, ENTER = 29443, RETURN = 88;
SamsungMapleFin.cmd({ cmd: 'mode', text: 'segments' });
__routeFirst(/GET .*\/Shows\/NextUp\?/, '{"Items":[{"Id":"e5","Name":"Nastepny","Type":"Episode","SeriesName":"Serial","SeriesId":"s1","IndexNumber":5,"ParentIndexNumber":1,"ImageTags":{"Primary":"t"}}],"TotalRecordCount":1}');
SamsungMapleFin.cmd({ cmd: 'navigate', text: 'home' });
__drain();
check(__http.join('\n').indexOf('/Shows/NextUp?userId=u1') >= 0 && __html('h-rows').indexOf('Do obejrzenia') >= 0, 'home: "Do obejrzenia" (Next Up) row after "continue watching": ' + __html('h-rows').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').substring(0, 80));
check(__http.join('\n').indexOf('filters=IsFavorite') >= 0, 'home: favourites row requested');

// home: back from details after "continue watching" reordered (the server sorts by last played):
// the focus follows the ITEM (m1, now first), the hero + backdrop with it
var __e1 = '{"Id":"e1","Name":"Odcinek 1","Type":"Episode","SeriesName":"Serial","SeriesId":"s1","IndexNumber":1,"ParentIndexNumber":1,"ImageTags":{"Primary":"t"},"ParentBackdropItemId":"s1","ParentBackdropImageTags":["bt"]}';
var __m1 = '{"Id":"m1","Name":"Film","Type":"Movie","ImageTags":{"Primary":"p"},"BackdropImageTags":["b"],"UserData":{"PlaybackPositionTicks":3300000000}}';
var __gap2 = SamsungMapleFin.config.ivMinGapMs, __quiet2 = SamsungMapleFin.config.ivKeyQuietMs;
SamsungMapleFin.config.ivMinGapMs = 0; SamsungMapleFin.config.ivKeyQuietMs = 0;
__routeFirst(/GET .*\/UserItems\/Resume/, '{"Items":[' + __e1 + ',' + __m1 + '],"TotalRecordCount":2}');
SamsungMapleFin.cmd({ cmd: 'navigate', text: 'home' });
__drain();
key(RIGHT); __drain();
check(desc().indexOf('item=m1') >= 0 && __html('h-hero').indexOf('Film') >= 0, 'home: hero follows the rested focus (m1): ' + desc());
key(ENTER); __drain();
check(top() === 'details', 'continue watching card -> details');
__routeFirst(/GET .*\/UserItems\/Resume/, '{"Items":[' + __m1 + ',' + __e1 + '],"TotalRecordCount":2}');
__ivCalls = [];
SamsungMapleFin.homeStale(); // as after a playback: Home refreshes its rows on RETURN
key(RETURN); __drain(); __drain();
check(top() === 'home' && desc().indexOf('item=m1') >= 0 && __html('h-hero').indexOf('Film') >= 0,
  'back home, continue watching reordered: the focus stays on the same film (m1, now first), the hero with it: ' + desc() + ' | ' + __html('h-hero').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').substring(0, 60));
var __ivr = __ivCalls.join(',');
check(__ivr.indexOf('/Items/s1/') < 0, 'back home: the backdrop stays the focused film\'s (m1), no switch to another card\'s (s1): ' + __ivr.replace(/http[^,]*Items/g, '').substring(0, 160));
// the film left the row (watched to the end): the focus keeps its place
key(ENTER); __drain();
__routeFirst(/GET .*\/UserItems\/Resume/, '{"Items":[' + __e1 + '],"TotalRecordCount":2}');
SamsungMapleFin.homeStale();
key(RETURN); __drain(); __drain();
check(top() === 'home' && desc().indexOf('item=e1') >= 0 && __html('h-hero').indexOf('Odcinek 1') >= 0, 'back home, the film left continue watching: focus on the card in its place (e1), hero with it: ' + desc());
for (var __r = __routes.length - 1; __r >= 0; __r--) if (String(__routes[__r][0]).indexOf('UserItems') >= 0 && __routes[__r][1].indexOf('"TotalRecordCount":2') >= 0) __routes.splice(__r, 1);
SamsungMapleFin.config.ivMinGapMs = __gap2; SamsungMapleFin.config.ivKeyQuietMs = __quiet2;

// details: watched / favourite toggles + the "more" page
__routeFirst(/GET .*\/Items\/m5\?/, '{"Id":"m5","Name":"Film5","Type":"Movie","RunTimeTicks":72000000000,"ImageTags":{"Primary":"p"},"UserData":{"Played":false,"IsFavorite":false},' +
  '"MediaSources":[{"Id":"m5","MediaStreams":[{"Index":0,"Type":"Video"},{"Index":1,"Type":"Audio","Language":"pol"}]}],' +
  '"People":[{"Id":"p1","Name":"Aktor Jeden","Role":"Bohater","Type":"Actor","PrimaryImageTag":"pt"},{"Id":"p2","Name":"Rezyser","Type":"Director"}],' +
  '"Chapters":[{"StartPositionTicks":0,"Name":"Start","ImageTag":"c0"},{"StartPositionTicks":6000000000,"Name":"Srodek","ImageTag":"c1"}]}');
__routeFirst(/POST .*\/UserPlayedItems\/m5\?userId=u1/, '{"Played":true,"PlaybackPositionTicks":0}');
__routeFirst(/POST .*\/UserFavoriteItems\/m5\?userId=u1/, '{"IsFavorite":true}');
__routeFirst(/GET .*\/Items\/m5\/Similar\?/, '{"Items":[{"Id":"m6","Name":"Podobny","Type":"Movie"}],"TotalRecordCount":1}');
__routeFirst(/GET .*\/Items\/m5\/LocalTrailers\?/, '[]');
__routeFirst(/GET .*\/Items\/m5\/SpecialFeatures\?/, '[{"Id":"x1","Name":"Making of","Type":"Video"}]');
SamsungMapleFin.cmd({ cmd: 'navigate', text: 'details:m5' });
__drain();
check(__html('d-trks').indexOf('i-circle-l') >= 0 && __html('d-trks').indexOf('i-heart0-l') >= 0, 'details: watched (circle) + favourite (outline heart) buttons');
key(DOWN); key(ENTER);
check(__http.join('\n').indexOf('POST http://jellyfin.test:8096/UserPlayedItems/m5?userId=u1') >= 0 && __html('d-trks').indexOf('i-check-d') >= 0, 'details: OK on "watched" marks it played (check icon, still focused)');
key(RIGHT); key(ENTER);
check(__http.join('\n').indexOf('POST http://jellyfin.test:8096/UserFavoriteItems/m5?userId=u1') >= 0 && __html('d-trks').indexOf('i-heart-d') >= 0, 'details: OK on "favourite" adds it (filled heart)');
check(__html('d-hint').indexOf('Sceny') >= 0 && __html('d-hint').indexOf('Obsada') >= 0, 'details: hint lists the extra rows: ' + __html('d-hint').substring(0, 80));
key(DOWN);
check(desc().indexOf('area=more') >= 0 && __els['d-more'].style.display === 'block' && __els['d-btns'].style.display === 'none' && __html('d-more').indexOf('Sceny') >= 0, 'details: DOWN -> "more" page with the scenes row (buttons hidden)');
__drain();
check(srcs().indexOf('/Items/m5/Images/Chapter/1?fillWidth=208&fillHeight=117') >= 0, 'scenes row: chapter thumbnails (queued, 208x117)');
key(DOWN);
check(__html('d-more').indexOf('Aktor Jeden') >= 0 && __html('d-more').indexOf('Bohater') >= 0, 'details: cast row (name + role)');
key(ENTER);
check(top() === 'library' && __http.join('\n').indexOf('personIds=p1') >= 0, 'cast card -> filmography (library with personIds)');
key(RETURN);
check(top() === 'details' && desc().indexOf('area=more') >= 0, 'RETURN -> back on the details "more" page');
key(UP); key(UP);
check(desc().indexOf('area=tracks') >= 0 && __els['d-more'].style.display === 'none', 'UP from the first row -> buttons page again');

// library: sort / filter / A-Z (arrows only)
SamsungMapleFin.cmd({ cmd: 'navigate', text: 'library:v1' });
__drain();
key(UP); key(RIGHT); key(ENTER);
check(__vis('sp') === 'visible', 'library: UP -> bar, RIGHT -> "Sortuj" opens the picker');
__http = [];
key(DOWN); key(ENTER);
check(__http.join('\n').indexOf('sortBy=DateCreated%2CSortName&sortOrder=Descending') >= 0, 'library: sort by date added (newest first)');
key(RIGHT); key(ENTER); key(DOWN); key(ENTER);
check(__http.join('\n').indexOf('filters=IsUnplayed') >= 0, 'library: filter unplayed');
__http = [];
key(RIGHT); key(ENTER); key(DOWN); key(DOWN); key(ENTER);
check(__http.join('\n').indexOf('nameLessThan=B') >= 0 && __http.join('\n').indexOf('sortBy=SortName&sortOrder=Ascending') >= 0, 'library: A-Z "B" -> name sort + NameLessThan count');

// player: skip intro (ask), scenes, commercial (auto skip), outro -> watched + next episode
var __e5 = '{"Id":"e5","Name":"Odcinek 5","Type":"Episode","SeriesName":"Serial","SeriesId":"s1","SeasonId":"se1","IndexNumber":5,"ParentIndexNumber":1,"RunTimeTicks":6000000000,' +
  '"Chapters":[{"StartPositionTicks":0,"Name":"Poczatek"},{"StartPositionTicks":2000000000,"Name":"Akcja"}]}';
__routeFirst(/GET .*\/Items\/e5\?/, __e5);
__routeFirst(/GET .*\/Items\/e6\?/, '{"Id":"e6","Name":"Odcinek 6","Type":"Episode","SeriesName":"Serial","SeriesId":"s1","IndexNumber":6,"ParentIndexNumber":1,"RunTimeTicks":6000000000}');
__routeFirst(/POST .*\/Items\/e5\/PlaybackInfo/, '{"PlaySessionId":"ps5","MediaSources":[{"Id":"e5","Container":"mkv","SupportsDirectPlay":false,"SupportsTranscoding":true,"TranscodingUrl":"/videos/e5/main.m3u8?MediaSourceId=e5&PlaySessionId=ps5&ApiKey=tok123",' +
  '"MediaStreams":[{"Index":0,"Type":"Video"},{"Index":1,"Type":"Audio","Language":"pol"}]}]}');
__routeFirst(/GET .*\/videos\/e5\/main\.m3u8\?/, __pl);
__routeFirst(/GET .*\/MediaSegments\/e5/, '{"Items":[{"Type":"Intro","StartTicks":600000000,"EndTicks":1200000000},{"Type":"Commercial","StartTicks":3000000000,"EndTicks":3300000000},{"Type":"Outro","StartTicks":5600000000,"EndTicks":6000000000}]}');
__routeFirst(/GET .*\/Shows\/s1\/Episodes\?.*adjacentTo=e5/, '{"Items":[{"Id":"e4","Name":"Odcinek 4","Type":"Episode","IndexNumber":4,"ParentIndexNumber":1},{"Id":"e5","Name":"Odcinek 5","Type":"Episode"},{"Id":"e6","Name":"Odcinek 6","Type":"Episode","IndexNumber":6,"ParentIndexNumber":1}],"TotalRecordCount":2}');
SamsungMapleFin.cmd({ cmd: 'navigate', text: 'details:e5' });
__drain();
SamsungMapleFin.cmd({ cmd: 'playitem', text: 'e5' });
__drain();
check(top() === 'player' && __http.join('\n').indexOf('/MediaSegments/e5') >= 0 && __http.join('\n').indexOf('adjacentTo=e5') >= 0 && __vis('ob-prev') === 'visible' && __vis('ob-next') === 'visible', 'player: media segments + previous / next episode loaded (their OSD buttons shown)');
JCPlayer.OnBufferingComplete(); JCPlayer.OnCurrentPlayTime(65000);
check(__vis('p-skip') === 'visible' && __html('p-skip').indexOf('Pomi') >= 0, 'intro (ask to skip): "Pomin ..." prompt at 1:05: ' + __html('p-skip'));
__calls = [];
SamsungMapleFin.key({ keyCode: ENTER }); __drain();
check(__vis('p-skip') === 'hidden' && __calls.join(',').indexOf('main/2.ts') >= 0, 'OK on the prompt skips to the intro end (2:00 = segment 2): ' + __calls.join(',').substring(0, 120));
JCPlayer.OnBufferingComplete(); JCPlayer.OnCurrentPlayTime(2000);
// scenes: OSD -> DOWN -> "Sceny" (an episode: prev 0, rw, pp, ff, next, audio, sub, scenes 7) -> OK -> second chapter (3:20)
SamsungMapleFin.key({ keyCode: 31 }); SamsungMapleFin.key({ keyCode: DOWN }); obGo(7); SamsungMapleFin.key({ keyCode: ENTER });
check(__vis('sp') === 'visible' && spR().indexOf('Akcja') >= 0 && spT() === 'Sceny', 'OSD "Sceny" opens the chapter list in the side panel');
__calls = [];
SamsungMapleFin.key({ keyCode: DOWN }); SamsungMapleFin.key({ keyCode: ENTER }); __drain();
check(__calls.join(',').indexOf('main/3.ts') >= 0, 'chapter "Akcja" -> seek to 3:20 (segment 3): ' + __calls.join(',').substring(0, 120));
JCPlayer.OnBufferingComplete(); JCPlayer.OnCurrentPlayTime(201000);
__calls = [];
JCPlayer.OnCurrentPlayTime(305000); __drain();
check(__calls.join(',').indexOf('main/5.ts') >= 0 && __vis('p-skip') === 'hidden', 'commercial 5:00-5:30 skipped by itself (segment 5): ' + __calls.join(',').substring(0, 120));
JCPlayer.OnBufferingComplete(); JCPlayer.OnCurrentPlayTime(331000);
__drain(); // time passes: the OSD hides (focus back on the progress bar)
JCPlayer.OnCurrentPlayTime(580000);
check(__vis('p-skip') === 'visible', 'outro: prompt shown');
SamsungMapleFin.key({ keyCode: RETURN });
check(__vis('p-skip') === 'hidden' && top() === 'player', 'RETURN only dismisses the prompt (still playing)');
__http = [];
SamsungMapleFin.key({ keyCode: RETURN }); __drain();
check(top() === 'details' && desc().indexOf('e6') >= 0, 'stop in the end credits -> next episode details (Play focused): ' + desc());
check(__http.join('\n').indexOf('Sessions/Playing/Stopped') >= 0, 'stop reported (full position -> the server marks it watched)');
key(RETURN);
check(top() === 'details' && desc().indexOf('e5') >= 0, 'RETURN from the next episode -> where the player came from');

// Settings -> "Play next episode automatically": an episode that played to its end opens the next one's
// details with a countdown; RETURN cancels it (nothing plays)
SamsungMapleFin.subs.settings.autoNext = true;
SamsungMapleFin.cmd({ cmd: 'playitem', text: 'e5' });
__drain();
JCPlayer.OnBufferingComplete(); JCPlayer.OnCurrentPlayTime(1000);
SamsungMapleFin.key({ keyCode: 14 }); SamsungMapleFin.key({ keyCode: 29443 }); // "9" = 90 % (segment 9), OK
__drainTo(100);
JCPlayer.OnBufferingComplete(); JCPlayer.OnCurrentPlayTime(5000);
__calls = [];
JCPlayer.OnRenderingComplete(); // the last segment ended
__drainTo(100);
check(top() === 'details' && desc().indexOf('e6') >= 0 && __vis('toast') === 'visible' && __html('toast-msg').indexOf('Nast') === 0, 'auto next: the ended episode opens the next one with a countdown: ' + desc() + ' / ' + __html('toast-msg'));
__http = [];
SamsungMapleFin.key({ keyCode: 88 });
__drain();
check(top() === 'details' && __vis('toast') === 'hidden' && __http.join('\n').indexOf('/Items/e6/PlaybackInfo') < 0, 'RETURN cancels the countdown: nothing plays');
SamsungMapleFin.subs.settings.autoNext = false;

// OSD "next episode" button: e5 stops, e6 plays in its place; RETURN then goes to e6's details
__routeFirst(/POST .*\/Items\/e6\/PlaybackInfo/, '{"PlaySessionId":"ps6","MediaSources":[{"Id":"e6","Container":"mkv","SupportsDirectPlay":false,"SupportsTranscoding":true,"TranscodingUrl":"/videos/e6/main.m3u8?MediaSourceId=e6&PlaySessionId=ps6&ApiKey=tok123",' +
  '"MediaStreams":[{"Index":0,"Type":"Video"},{"Index":1,"Type":"Audio","Language":"pol"}]}]}');
__routeFirst(/GET .*\/videos\/e6\/main\.m3u8\?/, __pl);
SamsungMapleFin.cmd({ cmd: 'navigate', text: 'details:e5' });
__drain();
SamsungMapleFin.cmd({ cmd: 'playitem', text: 'e5' });
__drain();
JCPlayer.OnBufferingComplete(); JCPlayer.OnCurrentPlayTime(2000);
SamsungMapleFin.key({ keyCode: 31 }); SamsungMapleFin.key({ keyCode: DOWN });
check(obF('pp') && __vis('p-card') !== 'visible', 'episode: play / pause focused, no episode card');
obGo(0);
check(obF('prev') && __vis('p-card') === 'visible' && __html('p-cardt') === 'Odcinek 4' && __html('p-cardh').indexOf('POPRZEDNI') === 0, 'OSD: "previous episode" is the first button, its card shows S1:E4: ' + __html('p-cardh') + ' / ' + __html('p-cardt'));
obGo(4);
check(obF('next') && __vis('p-card') === 'visible' && __html('p-cardt') === 'Odcinek 6' && __html('p-cardm').indexOf('S1:E6') === 0, 'OSD: "next episode" after fast-forward, its card: ' + __html('p-cardm') + ' / ' + __html('p-cardt'));
__http = [];
SamsungMapleFin.key({ keyCode: ENTER }); __drain();
check(top() === 'player' && desc().indexOf('e6') < 0 && __http.join('\n').indexOf('Sessions/Playing/Stopped') >= 0 && __http.join('\n').indexOf('/Items/e6/PlaybackInfo') >= 0 && __vis('ob-prev') === 'hidden' && __vis('p-card') !== 'visible',
  'OSD "next episode": e5 stopped, e6 plays (its neighbours unknown: buttons hidden): ' + __http.join(' ').substring(0, 300));
key(RETURN);
check(top() === 'details' && desc().indexOf('e6') >= 0, 'RETURN from the next episode played from the OSD -> its details: ' + desc());

// a series: play / resume the next episode is the first button (focused), the episodes a row of cards
__routeFirst(/GET .*\/Items\/s1\?/, '{"Id":"s1","Name":"Serial","Type":"Series","ProductionYear":2020,"Overview":"Opis serialu","ImageTags":{"Primary":"p"},"BackdropImageTags":["bt"],"UserData":{}}');
__routeFirst(/GET .*\/Shows\/s1\/Seasons\?/, '{"Items":[{"Id":"se1","Name":"Sezon 1","Type":"Season","IndexNumber":1,"UserData":{}}],"TotalRecordCount":1}');
__routeFirst(/GET .*\/Shows\/s1\/Episodes\?.*seasonId=se1/, '{"Items":[{"Id":"e4","Name":"Odcinek 4","Type":"Episode","IndexNumber":4,"ParentIndexNumber":1,"RunTimeTicks":6000000000,"UserData":{"Played":true}},' +
  '{"Id":"e5","Name":"Odcinek 5","Type":"Episode","IndexNumber":5,"ParentIndexNumber":1,"RunTimeTicks":6000000000,"Overview":"Opis piatego","UserData":{}}],"TotalRecordCount":2}');
__http = [];
SamsungMapleFin.cmd({ cmd: 'navigate', text: 'details:s1' });
__drain();
check(top() === 'details' && desc().indexOf('area=sbtns') > 0 && __html('d-sbtns').indexOf('S1:E5') > 0 && __html('d-sbtns').indexOf('class="btnf"') > 0 && __http.join('\n').indexOf('seriesId=s1') > 0,
  'series: the next episode (NextUp of the series) is the first, focused button: ' + desc() + ' / ' + __html('d-sbtns').replace(/<[^>]*>/g, '|').replace(/\|+/g, '|'));
check(__html('d-list').indexOf('5. Odcinek 5') >= 0 && __html('d-epov').indexOf('Opis piatego') >= 0, 'series: episode cards (number + name under the picture), the focused (first unwatched) one\'s overview under the row: ' + __html('d-epov'));
key(DOWN); key(DOWN); key(LEFT);
check(desc().indexOf('area=episodes') > 0 && __html('d-epov') === '', 'series: DOWN x2 -> the cards, LEFT -> episode 4 (no overview): ' + desc());
key(UP); key(UP);
check(desc().indexOf('area=sbtns') > 0, 'series: UP x2 -> back on the buttons');
key(ENTER);
check(top() === 'player' && __http.join('\n').indexOf('/Items/e5/PlaybackInfo') >= 0, 'series: OK on the first button plays the next episode (e5)');
key(RETURN);

// ---------------- DOM budget per key (deterministic layer of the repaint budget) ----------------
// What Maple repaints follows from the DOM work a key causes (docs/PERFORMANCE.md "Quirks"): a new
// markup string (innerHTML with tags) = new boxes, repainted generously; created elements and src
// changes likewise. The emulator test (tvemu/tests.mjs "repaint-budget") measures the painted area;
// this counts the work itself, without a clock: `sync` = in the key handler, `later` = the timers it
// armed (hero rest, image queue, prefetch), run by __drain().
function cost(code) {
  var a = __domSnap();
  SamsungMapleFin.key({ keyCode: code });
  var sync = __domDelta(a);
  var b = __domSnap();
  __drain();
  return { sync: sync, later: __domDelta(b) };
}
function fmtCost(c) { return 'sync markup ' + c.sync.markup + ' html ' + c.sync.html + ' create ' + c.sync.create + ' src ' + c.sync.src + ' style ' + c.sync.style + ' | later markup ' + c.later.markup + ' create ' + c.later.create + ' src ' + c.later.src + ' preload ' + c.later.preload; }
function budget(what, c, maxSyncMarkup, maxLaterMarkup) {
  check(c.sync.markup <= maxSyncMarkup && c.sync.create === 0 && c.sync.src <= 2 && c.later.markup <= maxLaterMarkup && c.later.create === 0, 'DOM budget: ' + what + ' (markup <= ' + maxSyncMarkup + ' / later <= ' + maxLaterMarkup + '): ' + fmtCost(c));
}
SamsungMapleFin.cmd({ cmd: 'navigate', text: 'home' });
__drain(); __drain();
check(top() === 'home' && __html('h-rows').length > 0, 'DOM budget: home with rows');
// a card move: the focus ring + counter only (no markup); later: the hero (one block) after the rest
budget('home RIGHT (card in the page)', cost(RIGHT), 0, 1);
budget('home LEFT (card in the page)', cost(LEFT), 0, 1);
// a row change: ONE region rebuild (the strip); later: the hero
budget('home DOWN (row)', cost(DOWN), 1, 1);
budget('home UP (row)', cost(UP), 1, 1);
// header bar: class swaps only
budget('home UP (header bar)', cost(UP), 0, 1);
budget('header RIGHT', cost(RIGHT), 0, 0);
budget('header LEFT', cost(LEFT), 0, 0);
budget('header DOWN (rows)', cost(DOWN), 0, 1);
SamsungMapleFin.cmd({ cmd: 'navigate', text: 'library:v1' });
__drain(); __drain();
budget('library RIGHT (card)', cost(RIGHT), 0, 0);
budget('library LEFT (card)', cost(LEFT), 0, 0);
SamsungMapleFin.cmd({ cmd: 'navigate', text: 'details:m5' });
__drain(); __drain();
check(top() === 'details', 'DOM budget: details');
// buttons: class + icon src swaps of two pills
budget('details RIGHT (button)', cost(RIGHT), 0, 0);
budget('details LEFT (button)', cost(LEFT), 0, 0);
budget('details DOWN (second row)', cost(DOWN), 0, 0);
budget('details UP (buttons)', cost(UP), 0, 0);

// logs to the server plugin (feature 'tv-logs'): collected from the start, POSTed as text/plain in batches
__routeFirst(/POST .*\/SamsungMapleFin\/Logs\?/, '{"Stored":1}');
SamsungMapleFin.streamEnv.pluginLogs = true;
__bodies = []; __http = [];
SamsungMapleFin.cmd({ cmd: 'navigate', text: 'details:m1' });
__drain();
var __lp = '';
for (var __b = 0; __b < __bodies.length; __b++) if (__bodies[__b].indexOf('POST http://jellyfin.test:8096/SamsungMapleFin/Logs?') === 0) __lp += __bodies[__b] + '\n';
check(/Logs\?deviceId=[^&]+&device=[^&]+&appVersion=\d+\.\d+\.\d+&boot=\d{8}-\d{6}-[0-9a-z]+ /.test(__lp) && (__lp.indexOf(' start: SamsungMapleFin ') > 0 || __lp.indexOf(' older lines dropped on the TV)') > 0) && __lp.indexOf('details') > 0,
  'logs: batches POSTed to the plugin (device, app version, app start id), from the first line on: ' + __lp.substring(0, 300));
var __nPosts = countHttp(/POST .*\/SamsungMapleFin\/Logs\?/);
check(__nPosts >= 1 && __nPosts <= 8, 'logs: batched (' + __nPosts + ' POSTs)');
// an old plugin (404): stop sending, nothing kept
__routes.shift();
__http = [];
SamsungMapleFin.cmd({ cmd: 'navigate', text: 'details:m2' }); __drain();
SamsungMapleFin.cmd({ cmd: 'navigate', text: 'details:m1' }); __drain();
check(countHttp(/POST .*\/SamsungMapleFin\/Logs\?/) === 1, 'logs: a 404 stops the upload (one POST, then none)');
SamsungMapleFin.streamEnv.pluginLogs = false;

// server TV view + remote control (feature 'tv-remote'): sync = state (+ page while watched) up,
// commands down, results up on the next sync
var __syncs = [];
var __cmdsOnce = '[{"Id":1,"Cmd":"navigate","Text":"details:m2"},{"Id":2,"Cmd":"eval","Code":"6*7"},{"Id":3,"Cmd":"state"},{"Id":4,"Cmd":"flags","Text":"seekMode=resume"}]';
__routeFirst(/POST .*\/SamsungMapleFin\/Remote\/Sync\?/, function (req, body) {
  __syncs.push(body);
  if (__syncs.length === 1) return '{"Commands":' + __cmdsOnce + ',"SyncMs":0,"Mirror":true}';
  if (__syncs.length < 4) return '{"Commands":[],"SyncMs":0,"Mirror":true}';
  return null; // then 404: the app backs off (60 s)
});
SamsungMapleFin.cmd({ cmd: 'navigate', text: 'home' }); __drain();
SamsungMapleFin.streamEnv.pluginRemote = true;
SamsungMapleFin.remoteStart(); // what a plugin detection with 'tv-remote' does
__drain(); __drain();
var __s0 = __syncs.length ? JSON.parse(__syncs[0]) : {};
check(__syncs.length >= 3 && __s0.state && __s0.state.screen === 'home' && __s0.state.player && __s0.state.player.state === 'idle' && typeof __s0.state.tz === 'number' &&
  __s0.state.server === 'http://jellyfin.test:8096' && !__s0.mirror,
  'remote: first sync sends the state (screen, player, server, tz), no page before an admin watches: ' + String(__syncs[0]).substring(0, 200));
var __s1 = __syncs.length > 1 ? JSON.parse(__syncs[1]) : {};
var __res = {};
for (var __r = 0; __s1.results && __r < __s1.results.length; __r++) __res[__s1.results[__r].id] = __s1.results[__r].result;
check(top() === 'details' && __res[1] === 'ok' && __res[2] === '42' && String(__res[3]).indexOf('"screen":"details"') >= 0 && SamsungMapleFin.config.seekMode === 'resume',
  'remote: commands run (navigate, eval, state, flags) and their results go back with the next sync: ' + JSON.stringify(__res).substring(0, 200));
check(typeof __s1.mirror === 'string' && __s1.mirror.indexOf('id="base"') >= 0 && __s1.mirror.indexOf('id="scr"') >= 0, 'remote: watched -> the page (#app innerHTML) goes with the sync: ' + String(__s1.mirror).substring(0, 80));
var __s2 = __syncs.length > 2 ? JSON.parse(__syncs[2]) : {};
check(__s2.mirror === undefined, 'remote: an unchanged page is not sent again');
var __n404 = __syncs.length;
__drain();
check(__syncs.length === __n404, 'remote: after a 404 the sync stops (no timer left running)');
SamsungMapleFin.cmd({ cmd: 'flags', text: 'seekMode=trim' });
SamsungMapleFin.streamEnv.pluginRemote = false;
if (__fail) print('FAILED ' + __fail); else print('OK');
