// check-css: skip (gallery only, never bundled for the TV)
// Fixture Jellyfin answers for the screen gallery (gallery.html). Images point at the dev server's
// /fx/img/<id>.svg?w=&h= (vite plugin in vite.config.mjs draws a coloured placeholder of the
// requested size), so layouts show real image boxes without a server.

// Blender Foundation / Blender Studio open movies (images: gallery/media, see CREDITS.md);
// overviews written for the gallery
const MOVIES = [
  ['m1', 'Big Buck Bunny', 2008, 10, 7.3, 'G', 'Animation', 'Comedy', 'A large and lovable rabbit enjoys a quiet day in the forest until three rodents decide to make it miserable. Time for a little revenge.'],
  ['m2', 'Sintel', 2010, 15, 7.6, 'PG-13', 'Animation', 'Fantasy', 'A lonely young woman searches the wild lands for the baby dragon she once rescued and raised. Her path leads her through frozen mountains, a city of strangers and the lair of a fearsome guardian, and only at its end does she learn what the long journey has truly cost her. A story about loss, growing up and letting go, told in fifteen minutes.'],
  ['m3', 'Tears of Steel', 2012, 12, 6.0, 'PG-13', 'Sci-Fi', 'Action', 'In a future Amsterdam a group of scientists stages a desperate experiment to save the world from robots, and an old love story.'],
  ['m4', 'Elephants Dream', 2006, 11, 6.5, 'PG', 'Animation', 'Sci-Fi', 'Two strange characters explore a vast, surreal machine. One of them believes he built it; the other is not so sure.'],
  ['m5', 'Cosmos Laundromat', 2015, 12, 7.5, 'PG-13', 'Animation', 'Fantasy', 'On a desolate island a suicidal sheep meets a mysterious salesman who offers him the gift of a lifetime, or several.'],
  ['m6', 'Spring', 2019, 8, 7.4, 'G', 'Animation', 'Fantasy', 'A shepherd girl and her dog face ancient spirits to bring back the cycle of life to their snowy mountain home.'],
  ['m7', 'Sprite Fright', 2021, 29, 7.2, 'PG-13', 'Animation', 'Horror', 'A group of rowdy teenagers on a camping trip find out that the cute little forest sprites are not as friendly as they look.'],
  ['m8', 'Coffee Run', 2020, 3, 7.0, 'G', 'Animation', 'Drama', 'Fueled by caffeine, a young woman runs through the bittersweet memories of her past life.'],
] as const;

function movie(i: number) {
  const m = MOVIES[i % MOVIES.length];
  return {
    Id: m[0],
    Name: m[1],
    Type: 'Movie',
    ProductionYear: m[2],
    CommunityRating: m[4],
    OfficialRating: m[5],
    Genres: [m[6], m[7]],
    RunTimeTicks: m[3] * 60 * 10000000,
    Overview: m[8],
    ImageTags: { Primary: 'p' },
    BackdropImageTags: ['b'],
    UserData: i === 1 || i === 6 ? { PlaybackPositionTicks: 2400000000, PlayedPercentage: 35, IsFavorite: true } : i === 0 ? { Played: true } : {},
    People: [
      { Id: 'p1', Name: 'Halina Reijn', Role: 'Sintel', Type: 'Actor', PrimaryImageTag: 'pt' },
      { Id: 'p2', Name: 'Thom Hoffman', Role: 'Shaman', Type: 'Actor', PrimaryImageTag: 'pt' },
      { Id: 'p3', Name: 'Colin Levy', Type: 'Director', PrimaryImageTag: 'pt' },
      { Id: 'p4', Name: 'Esther Wouda', Type: 'Writer' },
      // a name outside the TV font (WGL4): the card shows the role instead of boxes
      { Id: 'p5', Name: '\u82b1\u6c5f\u590f\u6a39', Role: 'Tanjiro Kamado (voice)', Type: 'Actor' },
    ],
    // trickplay (10 s per thumbnail): the seek preview and the seek transition's full-screen frame
    Trickplay: { ['ms' + i]: { '320': { Width: 320, Height: 136, TileWidth: 10, TileHeight: 10, ThumbnailCount: m[3] * 6, Interval: 10000, Bandwidth: 0 } } },
    Chapters: [0, 2, 5, 8, 11, 13].map((min, n) => ({ StartPositionTicks: min * 60 * 10000000, Name: ['Opening', 'The Dragon', 'Snow', 'The Search', 'The Cave', 'Ending'][n], ImageTag: 'c' + n })),
    MediaSources: [
      {
        Id: 'ms' + i,
        Container: 'mkv',
        MediaStreams: [
          { Index: 0, Type: 'Video', Codec: 'h264', Profile: 'High', Level: 41, Width: 1920, Height: 818, RealFrameRate: 24, BitRate: 7400000, BitDepth: 8, VideoRange: 'SDR' },
          { Index: 1, Type: 'Audio', Codec: 'ac3', Channels: 6, ChannelLayout: '5.1', BitRate: 448000, Language: 'eng', DisplayTitle: 'English AC3 5.1' },
          { Index: 2, Type: 'Audio', Codec: 'aac', Channels: 2, ChannelLayout: 'stereo', BitRate: 192000, Language: 'ger', DisplayTitle: 'Deutsch AAC' },
          { Index: 3, Type: 'Subtitle', Codec: 'subrip', Language: 'eng', IsTextSubtitleStream: true, DisplayTitle: 'English SRT' },
          { Index: 4, Type: 'Subtitle', Codec: 'PGSSUB', Language: 'ger', IsTextSubtitleStream: false, DisplayTitle: 'Deutsch PGS' },
        ],
      },
    ],
  };
}

const EPISODES = ['Morning Rush', 'The Bridge Over the Canal at the End of the World', 'Wedding Day', 'The Chase', 'Machine Room', 'Laundromat', 'Forest Walk', 'Spring Thaw'];

function episode(n: number, season: number) {
  return {
    Id: 'e' + season + '_' + n,
    Name: EPISODES[(n - 1) % EPISODES.length],
    Type: 'Episode',
    SeriesName: 'Blender Studio Shorts',
    SeriesId: 's1',
    IndexNumber: n,
    ParentIndexNumber: season,
    RunTimeTicks: (6 + n) * 60 * 10000000,
    ImageTags: { Primary: 't' },
    ParentBackdropItemId: 's1',
    ParentBackdropImageTags: ['b'],
    SeriesPrimaryImageTag: 'sp',
    Overview: 'Episode ' + n + ' of the collection: a short film from the Blender Studio archive, restored and remastered.',
    UserData: n === 1 ? { Played: true } : n === 2 ? { PlaybackPositionTicks: 6000000000, PlayedPercentage: 40 } : {},
  };
}

const SERIES = {
  Id: 's1',
  Name: 'Blender Studio Shorts',
  Type: 'Series',
  ProductionYear: 2022,
  ChildCount: 3,
  CommunityRating: 8.5,
  OfficialRating: 'TV-PG',
  Genres: ['Animation', 'Documentary'],
  Overview: 'A collection of short films, experiments and making-of stories from the Blender Studio, one open movie at a time.',
  ImageTags: { Primary: 'p' },
  BackdropImageTags: ['b'],
  UserData: { UnplayedItemCount: 7 },
};

export function fixture(method: string, url: string): { status: number; body: string } {
  const u = url.replace(/^https?:\/\/[^/]+(\/fx)?/, '');
  const j = (o: unknown) => ({ status: 200, body: JSON.stringify(o) });
  if (/\/System\/Info\/Public/.test(u)) return j({ ServerName: 'Living Room', Version: '10.11.0', ProductName: 'Jellyfin Server' });
  if (/\/QuickConnect\/Enabled/.test(u)) return { status: 200, body: 'true' };
  if (/\/QuickConnect\/Initiate/.test(u)) return j({ Authenticated: false, Secret: 's', Code: '482913' });
  if (/\/QuickConnect\/Connect/.test(u)) return j({ Authenticated: false, Secret: 's', Code: '482913' });
  if (/\/SamsungMapleFin\/Info/.test(u)) return j({ Name: 'SamsungMapleFin', Version: '0.2.1.0', Features: ['start-sec', 'trickplay-thumb', 'frame-jpg'] });
  if (/\/Users\/Public/.test(u)) return j([{ Id: 'u1', Name: 'Tester', HasPassword: true }, { Id: 'u2', Name: 'Kids', HasPassword: false }, { Id: 'u3', Name: 'Guest', HasPassword: true }]);
  if (/\/Shows\/NextUp/.test(u)) return j({ Items: [episode(4, 1), episode(1, 3)], TotalRecordCount: 2 });
  if (/\/MediaSegments\//.test(u)) return j({ Items: [{ Type: 'Intro', StartTicks: 3000000000, EndTicks: 4000000000 }, { Type: 'Outro', StartTicks: 8000000000, EndTicks: 9000000000 }] });
  if (/\/Items\/[^/?]+\/Similar/.test(u)) return j({ Items: [movie(2), movie(4), movie(5), movie(7)], TotalRecordCount: 4 });
  if (/\/Items\/[^/?]+\/LocalTrailers/.test(u)) return j([{ Id: 'tr1', Name: 'Trailer', Type: 'Trailer', ImageTags: { Primary: 't' } }]);
  if (/\/Items\/[^/?]+\/SpecialFeatures/.test(u)) return j([{ Id: 'sf1', Name: 'Making of', Type: 'Video', ImageTags: { Primary: 't' } }, { Id: 'sf2', Name: 'Deleted scenes', Type: 'Video' }]);
  if (/\/UserItems\/Resume/.test(u)) return j({ Items: [movie(1), episode(2, 1), movie(6), episode(3, 2)], TotalRecordCount: 4 });
  if (/\/UserViews/.test(u))
    return j({
      Items: [
        { Id: 'v1', Name: 'Movies', Type: 'CollectionFolder', CollectionType: 'movies', ImageTags: { Primary: 'p' } },
        { Id: 'v2', Name: 'Shows', Type: 'CollectionFolder', CollectionType: 'tvshows', ImageTags: { Primary: 'p' } },
      ],
      TotalRecordCount: 2,
    });
  if (/\/Items\/Latest/.test(u)) {
    const out = [];
    for (let i = 0; i < 8; i++) out.push(movie(i));
    out.splice(2, 0, SERIES);
    return j(out);
  }
  if (/\/Shows\/s1\/Seasons/.test(u)) return j({ Items: [1, 2, 3].map((s) => ({ Id: 'season' + s, Name: 'Season ' + s, Type: 'Season', IndexNumber: s, UserData: s === 1 ? { Played: true } : {} })), TotalRecordCount: 3 });
  if (/\/Shows\/s1\/Episodes/.test(u)) {
    const m = /seasonId=season(\d)/.exec(u);
    const s = m ? Number(m[1]) : 1;
    const out = [];
    for (let n = 1; n <= 8; n++) out.push(episode(n, s));
    return j({ Items: out, TotalRecordCount: out.length });
  }
  if (/\/Items\/s1\?/.test(u)) return j(SERIES);
  if (/\/Items\/e\d_\d\?/.test(u)) {
    const m = /\/Items\/e(\d)_(\d)\?/.exec(u) as RegExpExecArray;
    return j(episode(Number(m[2]), Number(m[1])));
  }
  if (/\/Items\/m\d+(_\d+)?\?/.test(u)) {
    const m = /\/Items\/m(\d+)/.exec(u) as RegExpExecArray;
    return j(movie(Number(m[1]) - 1));
  }
  if (/\/Items\?.*searchTerm=/.test(u)) {
    const out = [];
    for (let i = 0; i < 8; i++) out.push(movie(i));
    out.push(episode(2, 1), episode(5, 2));
    return j({ Items: out, TotalRecordCount: out.length });
  }
  if (/\/Items\?/.test(u)) {
    const out = [];
    for (let i = 0; i < 8; i++) out.push(movie(i));
    out.push(SERIES);
    return j({ Items: out, TotalRecordCount: out.length });
  }
  if (/\/Users\/[^/?]+$/.test(u)) return j({ Configuration: { AudioLanguagePreference: 'eng', SubtitleLanguagePreference: 'eng', SubtitleMode: 'Always' } });
  if (/PlaybackInfo/.test(u))
    return j({ PlaySessionId: 'ps', MediaSources: [Object.assign(movie(1).MediaSources[0], { SupportsDirectPlay: true, Path: '/x.mp4', Container: 'mp4', Bitrate: 7900000 })] });
  if (/Stream\.vtt/.test(u)) return { status: 200, body: 'WEBVTT\n\n00:00:00.000 --> 10:00:00.000\nAn example subtitle in two lines,\n<i>the second one in italics</i>\n' };
  if (/\/Sessions/.test(u)) return j([{ TranscodingInfo: { IsVideoDirect: true, IsAudioDirect: false, AudioCodec: 'aac', Bitrate: 8200000 } }]);
  void method;
  return { status: 200, body: '{}' };
}
