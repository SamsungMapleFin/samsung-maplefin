// A screenshot tour of every screen / overlay in the real Maple renderer, for a visual review (layout,
// clipping, overlaps). Read-only: no playback (no player plugin in the emulator, and it would store
// positions), no watched / favourite toggles. Works with the fake server and with a real one:
//   node tvemu/run.mjs --tests tour --lang pl [--settings <app settings.json of a logged-in TV>]
const nav = (where) => 'SamsungMapleFin.cmd({ cmd: "navigate", text: ' + JSON.stringify(where) + ' }); return true;';
const screenIs = (name) => 'var s = SamsungMapleFin.app.stack; return s[s.length - 1].screen.name === ' + JSON.stringify(name) + ';';
const filled = (id, min) => 'var e = document.getElementById(' + JSON.stringify(id) + '); return !!e && e.innerHTML.replace(/<[^>]*>/g, "").length > ' + (min || 0) + ';';
const visible = (id) => 'var e = document.getElementById(' + JSON.stringify(id) + '); return !!e && e.style.visibility === "visible";';
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
/** that screen on top, with `id` showing content (and not the "…" placeholder) */
const ready = (screen, id) => 'var s = SamsungMapleFin.app.stack, e = document.getElementById(' + JSON.stringify(id) + '); return s[s.length - 1].screen.name === ' + JSON.stringify(screen) + ' && !!e && e.innerHTML.indexOf("<img") >= 0;';

/** ids to visit, from the server */
async function pick(ctx) {
  const u = ctx.userId;
  const views = (await ctx.get('/UserViews?userId=' + u)).Items || [];
  const view = (ct) => views.find((v) => v.CollectionType === ct);
  const resume = (await ctx.get('/UserItems/Resume?userId=' + u + '&limit=10&mediaTypes=Video')).Items || [];
  const movie = resume.find((i) => i.Type === 'Movie') || ((await ctx.get('/Items?userId=' + u + '&includeItemTypes=Movie&recursive=true&limit=1')).Items || [])[0];
  const series = ((await ctx.get('/Items?userId=' + u + '&includeItemTypes=Series&recursive=true&sortBy=ChildCount&sortOrder=Descending&limit=1')).Items || [])[0];
  const episode = resume.find((i) => i.Type === 'Episode');
  const full = movie ? await ctx.get('/Items/' + movie.Id + '?userId=' + u + '&fields=People') : null;
  const person = full && full.People && full.People[0];
  return { movies: view('movies'), shows: view('tvshows'), boxsets: view('boxsets'), playlists: view('playlists'), movie, series, episode, person };
}

export const TESTS = [
  {
    name: 'home',
    async run(t) {
      await t.waitFor('hero', filled('h-hero'), 20000);
      await t.shot('first-row');
      for (let i = 0; i < 9; i++) {
        await t.key('DOWN');
        await pause(900); // hero rest + images
        await t.shot('row-' + (i + 2));
      }
      await t.key('RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT');
      await pause(900);
      await t.shot('row-paged');
      for (let i = 0; i < 12; i++) await t.key('UP');
      await t.shot('header-bar');
      await t.key('RIGHT', 'RIGHT');
      await t.shot('header-settings-focused');
    },
  },
  {
    name: 'library',
    async run(t, ctx) {
      const ids = await pick(ctx);
      for (const v of [ids.movies, ids.shows, ids.boxsets, ids.playlists]) {
        if (!v) continue;
        await t.eval(nav('library:' + v.Id));
        await t.waitFor('grid', ready('library', 'lb-grid'), 20000);
        await pause(1200);
        await t.shot(v.CollectionType + '-grid');
        if (v === ids.movies) {
          await t.key('RIGHT', 'DOWN');
          await pause(800);
          await t.shot('movies-row2');
          await t.key('FF');
          await pause(1200);
          await t.shot('movies-page2');
          await t.key('RW', 'UP', 'UP');
          await t.shot('bar-search');
          await t.key('RIGHT', 'ENTER');
          await t.waitFor('sort picker', visible('pick'));
          await t.shot('sort-picker');
          await t.key('DOWN', 'ENTER');
          await t.waitFor('grid', ready('library', 'lb-grid'), 20000);
          await pause(1200);
          await t.shot('sorted-date-added');
          await t.key('RIGHT', 'ENTER');
          await t.waitFor('filter picker', visible('pick'));
          await t.shot('filter-picker');
          await t.key('DOWN', 'ENTER');
          await pause(1500);
          await t.shot('filtered-unplayed');
          await t.key('RIGHT', 'ENTER');
          await t.waitFor('letters', visible('pick'));
          await t.shot('letters-picker');
          for (let i = 0; i < 13; i++) await t.key('DOWN');
          await t.key('ENTER');
          await pause(2000);
          await t.shot('letter-m');
        }
        if (v === ids.boxsets) {
          await t.key('ENTER');
          await t.waitFor('collection', filled('lb-grid', 3), 20000);
          await pause(1200);
          await t.shot('collection-content');
          await t.key('RETURN');
        }
        await t.key('RETURN');
      }
    },
  },
  {
    name: 'details-movie',
    async run(t, ctx) {
      const ids = await pick(ctx);
      if (!ids.movie) return;
      await t.eval(nav('details:' + ids.movie.Id));
      await t.waitFor('buttons', ready('details', 'd-btns'), 20000);
      await pause(1500);
      await t.shot('buttons');
      await t.key('RIGHT');
      await t.shot('button-2');
      await t.key('DOWN');
      await t.shot('row2-audio');
      await t.key('RIGHT', 'RIGHT');
      await t.shot('row2-watched');
      await t.key('RIGHT');
      await t.shot('row2-favourite');
      await t.key('LEFT', 'LEFT', 'LEFT', 'ENTER');
      await pause(600);
      await t.shot('audio-subtitle-menu');
      for (let i = 0; i < 6; i++) await t.key('DOWN');
      await t.shot('audio-subtitle-menu-scrolled');
      await t.key('RETURN');
      await t.waitFor('hint', filled('d-hint'), 10000);
      await t.key('DOWN');
      await pause(1500);
      await t.shot('more-1');
      for (let i = 2; i <= 4; i++) {
        await t.key('DOWN');
        await pause(1500);
        await t.shot('more-' + i);
      }
      await t.key('RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT');
      await pause(1200);
      await t.shot('more-paged');
      await t.key('RETURN', 'RETURN');
    },
  },
  {
    name: 'details-series',
    async run(t, ctx) {
      const ids = await pick(ctx);
      if (!ids.series) return;
      await t.eval(nav('details:' + ids.series.Id));
      await t.waitFor('episodes', ready('details', 'd-list'), 20000);
      await pause(1500);
      await t.shot('seasons-episodes');
      await t.key('UP');
      await t.shot('series-buttons');
      await t.key('DOWN', 'RIGHT');
      await pause(1500);
      await t.shot('season-2');
      await t.key('DOWN', 'DOWN', 'DOWN', 'DOWN');
      await pause(1000);
      await t.shot('episodes-page-2');
      await t.key('ENTER');
      await pause(300);
      await t.waitFor('episode details', ready('details', 'd-btns'), 20000);
      await pause(1500);
      await t.shot('episode-details');
      await t.key('RETURN', 'RETURN');
    },
  },
  {
    name: 'details-episode',
    async run(t, ctx) {
      const ids = await pick(ctx);
      if (!ids.episode) return;
      await t.eval(nav('details:' + ids.episode.Id));
      await t.waitFor('buttons', ready('details', 'd-btns'), 20000);
      await pause(1500);
      await t.shot('resume-buttons');
      await t.key('DOWN');
      await t.shot('row2');
      await t.key('DOWN');
      await pause(1500);
      await t.shot('more');
      await t.key('RETURN', 'RETURN');
    },
  },
  {
    name: 'person',
    async run(t, ctx) {
      const ids = await pick(ctx);
      if (!ids.person) return;
      await t.eval('SamsungMapleFin.app && SamsungMapleFin.cmd; var a = ' + JSON.stringify({ Id: ids.person.Id, Name: ids.person.Name, Type: 'Person' }) + '; return true;');
      await t.eval(nav('home'));
      await t.eval(nav('details:' + ids.movie.Id));
      await t.waitFor('hint', filled('d-hint'), 20000);
      await t.key('DOWN', 'DOWN', 'DOWN');
      await pause(1200);
      await t.key('ENTER');
      await t.waitFor('filmography', ready('library', 'lb-grid'), 20000);
      await pause(1500);
      await t.shot('filmography');
      await t.key('RETURN', 'RETURN');
    },
  },
  {
    name: 'search',
    async run(t) {
      await t.eval(nav('search'));
      await t.waitFor('search', screenIs('search'));
      await pause(800);
      await t.shot('keyboard');
      await t.key('RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'ENTER'); // "y"? first row letters
      await t.key('LEFT', 'LEFT', 'LEFT', 'LEFT', 'LEFT', 'LEFT', 'DOWN', 'ENTER');
      await t.shot('typed');
      await t.key('DOWN', 'DOWN', 'DOWN', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'ENTER');
      await pause(3000);
      await t.shot('results');
      await t.key('DOWN');
      await pause(800);
      await t.shot('results-focus');
      await t.key('RETURN', 'RETURN');
    },
  },
  {
    name: 'settings',
    async run(t) {
      await t.eval(nav('home'));
      await t.waitFor('home', filled('h-rows'), 20000);
      await t.key('UP', 'RIGHT', 'RIGHT', 'ENTER');
      await t.waitFor('panel', visible('info'));
      await t.shot('panel');
      await t.key('ENTER');
      await t.waitFor('language picker', visible('pick'));
      await t.shot('language-picker');
      for (let i = 0; i < 12; i++) await t.key('DOWN');
      await t.shot('language-picker-page-2');
      await t.key('RETURN', 'DOWN', 'ENTER');
      await t.waitFor('quality picker', visible('pick'));
      await t.shot('quality-picker');
      await t.key('RETURN', 'DOWN', 'DOWN', 'DOWN', 'DOWN', 'ENTER'); // quality -> segments (past audio)
      await t.waitFor('segments picker', visible('pick'));
      await t.shot('segment-types');
      await t.key('ENTER');
      await pause(400);
      await t.shot('segment-actions');
      await t.key('RETURN', 'RETURN');
      for (let i = 0; i < 4; i++) await t.key('DOWN');
      await t.shot('panel-bottom-rows');
      await t.key('ENTER');
      await pause(600);
      await t.shot('logs');
      await t.key('RETURN');
    },
  },
  {
    name: 'login',
    async run(t) {
      await t.eval(nav('login'));
      await t.waitFor('login', screenIs('login'));
      await pause(3500);
      await t.shot('quick-connect');
      await t.key('RIGHT');
      await t.shot('qc-button-2');
      await t.key('ENTER');
      await pause(800);
      await t.shot('password-form');
      await t.key('UP', 'ENTER');
      await pause(800);
      await t.shot('user-picker');
      await t.key('RETURN', 'DOWN', 'DOWN');
      await t.shot('password-buttons');
      await t.key('RETURN');
      await t.eval(nav('server'));
      await t.waitFor('server', screenIs('server'));
      await pause(2500);
      await t.shot('server');
      await t.eval(nav('home'));
    },
  },
];
