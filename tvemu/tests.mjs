// TV render tests (tvemu/run.mjs): each test drives the app in the real Maple browser with remote keys
// and checks the page; t.shot() saves what Maple really drew. Fixture data: gallery/fixtures.ts.
// Not covered here (no such plugin in the emulator): video playback, the ImageViewer backdrop; the
// player logic is in the SpiderMonkey / libJs.so smoke scenario (smoke/scenario.js).
import { SEEK_TRANSITION } from './seek-transition.mjs';
import { REPAINT_BUDGET } from './repaint-budget.mjs';

const nav = (where) => 'SamsungMapleFin.cmd({ cmd: "navigate", text: ' + JSON.stringify(where) + ' }); return true;';
const top = 'var s = SamsungMapleFin.app.stack, e = s[s.length - 1]; return e.screen.name + " " + (e.screen.describe ? e.screen.describe() : "");';
const html = (id) => 'var e = document.getElementById(' + JSON.stringify(id) + '); return e ? e.innerHTML : "";';
const visible = (id) => 'var e = document.getElementById(' + JSON.stringify(id) + '); return !!e && e.style.visibility === "visible";';
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const shown = (id) => 'var e = document.getElementById(' + JSON.stringify(id) + '); return !!e && e.style.display !== "none";';

export const TESTS = [
  {
    name: 'home',
    async run(t) {
      await t.waitFor('home rows', 'var h = document.getElementById("h-rows"); return !!h && h.innerHTML.indexOf("Continue Watching") >= 0;', 30000);
      t.expect((await t.text('h-rows')).indexOf('Sintel') >= 0, 'continue watching shows the resumed movie (Sintel)');
      t.expect((await t.text('h-rows')).indexOf('Next Up') >= 0, 'the next row (Next Up) peeks below');
      await t.waitFor('hero (after the focus rested)', 'return document.getElementById("h-hero").innerHTML.length > 0;');
      t.expect((await t.text('h-hero')).indexOf('Sintel') >= 0, 'hero shows the focused item (Sintel)');
      await t.shot('rows');
      await t.key('DOWN');
      await t.waitFor('Next Up row', 'var h = document.getElementById("h-rows"); return h.innerHTML.indexOf("Next Up") >= 0 && h.innerHTML.indexOf("Next Up") < h.innerHTML.indexOf("img");');
      await t.shot('next-up');
      await t.key('UP', 'UP');
      t.expect((await t.eval(html('hb2'))).length > 0 && (await t.eval('return document.getElementById("hb0").className;')) === 'hbf', 'UP from the first row focuses the header bar');
      await t.shot('header-bar');
      await t.key('DOWN');
    },
  },
  {
    name: 'details-movie',
    async run(t) {
      await t.eval(nav('details:m2'));
      await t.waitFor('details buttons', 'var e = document.getElementById("d-btns"); return !!e && e.innerHTML.indexOf("Resume") >= 0;');
      t.expect((await t.text('d-hero')).indexOf('Sintel') >= 0, 'hero: title');
      t.expect((await t.text('d-trks')).indexOf('Favorite') >= 0, 'second row: audio / subtitles / watched / favourite');
      await t.waitFor('the "more" hint', 'return document.getElementById("d-hint").innerHTML.indexOf("Scenes") >= 0;');
      await t.shot('buttons');
      await t.key('DOWN', 'RIGHT', 'RIGHT', 'RIGHT');
      t.expect((await t.eval(top)).indexOf('area=tracks') >= 0, 'focus on the second row');
      const before = await t.eval(html('d-trks'));
      await t.key('ENTER');
      await t.waitFor('favourite toggled', 'return document.getElementById("d-trks").innerHTML !== ' + JSON.stringify(before) + ';');
      // Sintel is a favourite in the fixtures: OK removes it, through POST (Maple never sends a DELETE)
      t.expect(before.indexOf('i-heart-d') >= 0 && (await t.eval(html('d-trks'))).indexOf('i-heart0-d') >= 0, 'OK on the filled heart removes the favourite (outline heart)');
      t.expect(t.requests().some((r) => r.indexOf('POST /UserItems/m2/UserData?userId=u1') === 0), 'the server got POST /UserItems/m2/UserData (IsFavorite: false)');
      await t.key('ENTER');
      await t.waitFor('favourite again', 'return document.getElementById("d-trks").innerHTML.indexOf("i-heart-d") >= 0;');
      t.expect(t.requests().some((r) => r.indexOf('POST /UserFavoriteItems/m2?userId=u1') === 0), 'OK again adds it back: POST /UserFavoriteItems/m2');
      await t.shot('favourite');
      await t.key('DOWN');
      await t.waitFor('"more" page', 'return document.getElementById("d-more").style.display === "block";');
      t.expect((await t.text('d-more')).indexOf('Scenes') >= 0, 'more page: scenes row');
      t.expect(!(await t.eval(shown('d-btns'))), 'more page: the buttons are hidden');
      await t.shot('scenes');
      await t.key('DOWN');
      t.expect((await t.eval('var m = /<div class="t s19 b c1"[^>]*>([^<]*)</.exec(document.getElementById("d-more").innerHTML); return m ? m[1] : "";')).indexOf('Cast') === 0, 'DOWN: the cast row is the current one');
      const cast = await t.text('d-more');
      t.expect(cast.indexOf('Tanjiro Kamado') >= 0 && !/[\u3000-\u9fff]/.test(cast), 'a name the TV font cannot draw (Japanese) shows the role instead: ' + cast.slice(0, 120));
      await t.shot('cast');
      await t.key('DOWN');
      await t.shot('more-like-this');
      await t.key('RETURN');
      t.expect((await t.eval(top)).indexOf('area=tracks') >= 0, 'RETURN goes back to the buttons page');
      await t.key('RETURN');
    },
  },
  {
    name: 'details-series',
    async run(t) {
      await t.eval(nav('details:s1'));
      await t.waitFor('season tabs + episodes', 'var e = document.getElementById("d-list"); return !!e && e.innerHTML.indexOf("Morning Rush") >= 0;');
      t.expect((await t.text('d-tabs')).indexOf('Season 1') >= 0, 'season tabs');
      await t.shot('episodes');
      await t.key('UP');
      t.expect((await t.eval(top)).indexOf('area=sbtns') >= 0, 'UP from the tabs: watched / favourite buttons');
      await t.shot('series-buttons');
      await t.key('DOWN', 'DOWN');
      await t.shot('episode-focus');
      await t.key('RETURN');
    },
  },
  {
    name: 'library',
    async run(t) {
      await t.eval(nav('library:v1'));
      await t.waitFor('library grid', 'var e = document.getElementById("lb-grid"); return !!e && e.innerHTML.indexOf("Big Buck Bunny") >= 0;');
      await t.shot('grid');
      await t.key('UP', 'RIGHT');
      t.expect((await t.eval('return document.getElementById("lbb1").className;')) === 'hbf', 'bar: "Sort" focused');
      await t.key('ENTER');
      await t.waitFor('sort picker', visible('sp'));
      t.expect((await t.text('sp-rows')).indexOf('Date Added') >= 0, 'sort options');
      await t.shot('sort-picker');
      await t.key('RETURN', 'RIGHT', 'RIGHT', 'ENTER');
      await t.waitFor('A-Z picker', visible('sp'));
      await t.shot('letters');
      await t.key('RETURN', 'RETURN');
    },
  },
  {
    name: 'settings',
    async run(t) {
      await t.eval(nav('home'));
      await t.waitFor('home', 'var h = document.getElementById("h-rows"); return !!h && h.innerHTML.indexOf("Continue Watching") >= 0;');
      await t.key('UP', 'RIGHT', 'RIGHT', 'ENTER');
      await t.waitFor('settings panel', visible('sp'));
      t.expect((await t.text('sp-rows')).indexOf('Subtitles') >= 0, 'settings: sections (subtitles)');
      await t.shot('panel');
      await t.key('DOWN', 'ENTER'); // Media playback
      t.expect((await t.text('sp-rows')).indexOf('Quality') >= 0, 'settings: quality row');
      t.expect((await t.text('sp-rows')).indexOf('Media Segment') >= 0, 'settings: media segments row');
      await t.shot('playback');
      t.expect((await t.text('sp-rows')).indexOf('Transcoding') < 0, 'settings: no "Transcoding" switch (the video is encoded only when needed)');
      await t.key('DOWN', 'DOWN', 'DOWN', 'DOWN', 'ENTER'); // quality, audio, picture while seeking, autonext, segments
      await t.waitFor('segment types picker', 'var e = document.getElementById("sp-title"); return !!e && e.innerHTML.indexOf("Segment") >= 0;');
      await t.shot('segments');
      await t.key('RETURN', 'RETURN', 'DOWN', 'ENTER', 'DOWN'); // sections -> Subtitles -> "Text size"
      t.expect((await t.eval('return document.getElementById("inf-prev").style.visibility;')) === 'visible', 'settings: subtitle sample on the subtitles page');
      // every setting is a list: OK opens the sizes, DOWN previews Large in the sample, OK saves it
      await t.key('ENTER', 'DOWN');
      t.expect((await t.eval('return document.getElementById("inf-prev").innerHTML;')).indexOf('sub-large') >= 0, 'the sample follows the focus in the list (Large)');
      await t.shot('subtitles');
      await t.key('ENTER');
      t.expect((await t.eval('return SamsungMapleFin.subs.settings.subSize;')) === 'large', 'OK on "Large" -> saved');
      await t.key('ENTER', 'UP', 'ENTER', 'RETURN', 'RETURN'); // back to Normal, close
    },
  },
  {
    name: 'player',
    async run(t) {
      const desc = 'var s = SamsungMapleFin.app.stack, e = s[s.length - 1]; return e.screen.name + " " + (e.screen.describe ? e.screen.describe() : "");';
      const pos = async () => Number((/^player \w+ (\d+)\//.exec(await t.eval(desc)) || [0, -1])[1]);
      // Sintel at 5:30: inside the fixture's intro (5:00-6:40) -> "Skip Intro"
      await t.eval('SamsungMapleFin.cmd({ cmd: "playitem", text: "m2", start: 330 }); return true;');
      await t.waitFor('playing', 'var s = SamsungMapleFin.app.stack, e = s[s.length - 1]; return e.screen.name === "player" && e.screen.describe().indexOf("playing") === 0;', 30000);
      await t.waitFor('skip prompt', 'var e = document.getElementById("p-skip"); return e.style.visibility === "visible";', 10000);
      t.expect((await t.text('p-skip')).indexOf('Skip Intro') >= 0, 'intro: "Skip Intro" prompt');
      await t.shot('skip-intro');
      await t.key('ENTER');
      await t.waitFor('past the intro', 'var e = document.getElementById("p-skip"); var s = SamsungMapleFin.app.stack, d = s[s.length - 1].screen.describe(); var m = /^playing (\\d+)\\//.exec(d); return e.style.visibility === "hidden" && !!m && Number(m[1]) >= 400;', 15000);
      t.expect((await pos()) >= 400, 'OK skipped to the end of the intro (6:40)');
      // OSD -> buttons -> "Scenes" (opens on the current chapter, 5:00) -> UP: "The Dragon" (2:00, a backward jump)
      // icon buttons: play/pause focused first, then fast-forward, audio, subtitles, scenes
      await t.key('INFO', 'DOWN', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT');
      t.expect((await t.eval('return document.getElementById("ob-scenes").src;')).indexOf('ob-list-f.png') >= 0, 'OSD: "Scenes" button focused');
      await t.shot('osd-buttons');
      await t.key('ENTER');
      await t.waitFor('scenes list', 'var e = document.getElementById("sp"); return e.style.visibility === "visible";');
      t.expect((await t.text('sp-rows')).indexOf('The Dragon') >= 0, 'the chapters of the movie');
      await t.shot('scenes');
      await t.key('UP', 'ENTER');
      // a backward jump restarts the stream (after the 3 s safety delay): playing again near 2:00
      await pause(4500);
      const at = await t.waitFor('playing at the chapter', 'var s = SamsungMapleFin.app.stack, d = s[s.length - 1].screen.describe(); var m = /^playing (\\d+)\\//.exec(d); return !!m && Math.abs(Number(m[1]) - 120) < 15 ? Number(m[1]) : false;', 15000);
      t.expect(Math.abs(at - 120) < 15, 'the chapter jump (backwards) plays from 2:00 (' + at + ' s)');
      await t.key('STOP');
      await t.waitFor('back to details', 'var s = SamsungMapleFin.app.stack; return s[s.length - 1].screen.name !== "player";', 10000);
    },
  },
  SEEK_TRANSITION,
  {
    name: 'search',
    async run(t) {
      await t.eval(nav('search'));
      await t.waitFor('search screen', 'var s = SamsungMapleFin.app.stack; return s[s.length - 1].screen.name === "search";');
      await t.shot('keyboard');
      await t.key('RETURN');
    },
  },
  REPAINT_BUDGET,
];
