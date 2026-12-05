// Screenshots for the website and the README, rendered by the TV's real browser (Maple 5.1 in the
// emulator) with the fake server's Blender open-movie data:
//   npm run build && node tvemu/run.mjs --tests site-shots --site      -> tvemu/out/shots/<name>-01-<name>.png
// then tvemu/publish-shots.mjs copies them to docs/gallery/*.png and ../site/img/shots/*.jpg.
const nav = (where) => 'SamsungMapleFin.cmd({ cmd: "navigate", text: ' + JSON.stringify(where) + ' }); return true;';
const play = (id, start) => 'SamsungMapleFin.cmd({ cmd: "playitem", text: ' + JSON.stringify(id) + ', start: ' + start + ' }); return true;';
const ready = (screen, id) => 'var s = SamsungMapleFin.app.stack, e = document.getElementById(' + JSON.stringify(id) + '); return s[s.length - 1].screen.name === ' + JSON.stringify(screen) + ' && !!e && e.innerHTML.indexOf("<img") >= 0;';
const playing = 'var s = SamsungMapleFin.app.stack, e = s[s.length - 1]; return e.screen.name === "player" && e.screen.describe().indexOf("playing") === 0;';
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/** every image of the page loaded (the app's queue is empty) */
async function settled(t) {
  await pause(1500);
  await t.waitFor('images', 'var im = document.getElementsByTagName("img"); for (var i = 0; i < im.length; i++) if (im[i].src && !im[i].complete) return false; return true;', 15000);
  await pause(800);
}

export const TESTS = [
  {
    name: 'home',
    async run(t) {
      await t.waitFor('hero', 'return document.getElementById("h-hero").innerHTML.length > 0;', 20000);
      await settled(t);
      await t.shot('home');
    },
  },
  {
    name: 'details-movie',
    async run(t) {
      await t.eval(nav('details:m2'));
      await t.waitFor('details', ready('details', 'd-btns'), 20000);
      await settled(t);
      await t.shot('details-movie');
    },
  },
  {
    name: 'details-scenes',
    async run(t) {
      await t.waitFor('hint', 'return document.getElementById("d-hint").innerHTML.length > 0;', 20000);
      await t.key('DOWN', 'DOWN', 'RIGHT');
      await settled(t);
      await t.shot('details-scenes');
      await t.key('RETURN', 'RETURN');
    },
  },
  {
    name: 'details-series-episodes',
    async run(t) {
      await t.eval(nav('details:s1'));
      await t.waitFor('episodes', ready('details', 'd-list'), 20000);
      await t.key('DOWN', 'DOWN');
      await settled(t);
      await t.shot('details-series-episodes');
      await t.key('RETURN');
    },
  },
  {
    name: 'library',
    async run(t) {
      await t.eval(nav('library:v1:Movies'));
      await t.waitFor('grid', ready('library', 'lb-grid'), 20000);
      await settled(t);
      await t.shot('library');
      await t.key('RETURN');
    },
  },
  {
    name: 'search-results',
    async run(t) {
      await t.eval(nav('search'));
      await t.waitFor('search', 'var s = SamsungMapleFin.app.stack; return s[s.length - 1].screen.name === "search";');
      await t.key('ENTER', 'ENTER', 'DOWN', 'DOWN', 'DOWN', 'DOWN', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'ENTER');
      await t.waitFor('results', 'return document.getElementById("s-grid") ? document.getElementById("s-grid").innerHTML.indexOf("<img") >= 0 : document.body.innerHTML.indexOf("Sintel") >= 0;', 15000);
      await t.key('DOWN');
      await settled(t);
      await t.shot('search-results');
      await t.key('RETURN', 'RETURN');
    },
  },
  {
    name: 'server',
    async run(t) {
      await t.eval(nav('server'));
      await t.waitFor('server', 'var s = SamsungMapleFin.app.stack; return s[s.length - 1].screen.name === "server";');
      await settled(t);
      await t.shot('server');
      await t.eval(nav('home'));
    },
  },
  {
    name: 'player-seek-preview',
    async run(t) {
      await t.eval(play('m2', 600));
      await t.waitFor('playing', playing, 30000);
      await pause(2500); // subtitles + OSD
      await t.key('RIGHT', 'RIGHT', 'RIGHT');
      await settled(t);
      await t.shot('player-seek-preview');
      await t.key('RETURN');
    },
  },
  {
    name: 'player-track-menu',
    async run(t) {
      await pause(1500);
      await t.key('TOOLS');
      await settled(t);
      await t.shot('player-track-menu');
      await t.key('RETURN', 'STOP');
      await pause(1500);
    },
  },
  {
    name: 'player-quality',
    async run(t) {
      await t.eval(play('m2', 600));
      await t.waitFor('playing', playing, 30000);
      await pause(2500);
      await t.key('ENTER'); // OSD up (pause)
      await t.key('UP', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT'); // OSD icons: play/pause -> ff, audio, subtitles, scenes, quality
      await settled(t);
      await t.shot('player-osd');
      await t.key('ENTER');
      await t.waitFor('quality picker', 'var e = document.getElementById("sp"); return !!e && e.style.visibility === "visible";');
      await settled(t);
      await t.shot('player-quality');
      await t.key('RETURN', 'STOP');
      await pause(1500);
    },
  },
  {
    name: 'settings',
    async run(t) {
      await t.eval(nav('home'));
      await t.waitFor('home', 'var h = document.getElementById("h-rows"); return !!h && h.innerHTML.indexOf("Continue Watching") >= 0;');
      await pause(1500);
      await t.key('UP', 'RIGHT', 'RIGHT', 'ENTER');
      await t.waitFor('settings panel', 'var e = document.getElementById("sp"); return !!e && e.style.visibility === "visible";');
      await settled(t);
      await t.shot('settings');
      await t.key('DOWN', 'ENTER'); // Media playback
      await settled(t);
      await t.shot('settings-playback');
      await t.key('RETURN', 'RETURN');
    },
  },
  {
    name: 'player-next-episode',
    async run(t) {
      // an episode: the OSD's previous / next episode buttons; the next one focused shows its card
      await t.eval(play('e1_3', 120));
      await t.waitFor('playing', playing, 30000);
      await pause(2500);
      await t.key('ENTER'); // OSD up (pause)
      await t.key('UP', 'RIGHT', 'RIGHT'); // play/pause -> fast-forward -> next episode
      await t.waitFor('next episode card', 'var e = document.getElementById("p-card"); return !!e && e.style.visibility === "visible";', 10000);
      await settled(t);
      await t.shot('player-next-episode');
      await t.key('STOP');
      await pause(1500);
    },
  },
  {
    name: 'player-skip-intro',
    async run(t) {
      await t.eval(play('m2', 330));
      await t.waitFor('skip prompt', 'var e = document.getElementById("p-skip"); return !!e && e.style.visibility === "visible";', 30000);
      await settled(t);
      await t.shot('player-skip-intro');
      await t.key('STOP');
    },
  },
];
