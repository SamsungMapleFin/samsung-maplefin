// check-css: skip (gallery only, never bundled for the TV)
// Fixture Jellyfin answers for the screen gallery (gallery.html). Images point at the dev server's
// /fx/img/<id>.svg?w=&h= (vite plugin in vite.config.mjs draws a coloured placeholder of the
// requested size), so layouts show real image boxes without a server.

const MOVIES = [
  ['m1', 'The Long Journey Across the Mountains', 2024, 7.4, 'PG-13', 'Drama', 'Adventure'],
  ['m2', 'Short', 2019, 6.1, '', 'Comedy', ''],
  ['m3', 'A Story With a Very Long Title That Does Not Fit Into One Line', 2021, 8.2, 'R', 'Sci-Fi', 'Thriller'],
  ['m4', 'Night', 2010, 5.5, 'R', 'Horror', ''],
  ['m5', 'Summer', 2022, 7.0, '', 'Romance', ''],
  ['m6', 'Winter', 2023, 6.8, '', 'Drama', ''],
  ['m7', 'Spring', 2018, 6.0, '', 'Family', ''],
  ['m8', 'Autumn', 2017, 7.9, '', 'Crime', ''],
] as const;

function movie(i: number) {
  const m = MOVIES[i % MOVIES.length];
  return {
    Id: m[0] + (i >= MOVIES.length ? '_' + i : ''),
    Name: m[1],
    Type: 'Movie',
    ProductionYear: m[2],
    CommunityRating: m[3],
    OfficialRating: m[4] || undefined,
    Genres: [m[5], m[6]].filter(Boolean),
    RunTimeTicks: (85 + i * 7) * 60 * 10000000,
    Overview:
      'A group of friends sets out on a journey that will change their lives. On the way they uncover secrets of the past, and every new day brings new challenges and unanswered questions.',
    ImageTags: { Primary: 'p' },
    BackdropImageTags: ['b'],
    UserData: i === 0 ? { PlaybackPositionTicks: 3300000000, PlayedPercentage: 35 } : i === 2 ? { Played: true } : {},
    MediaSources: [
      {
        Id: 'ms' + i,
        Container: 'mkv',
        MediaStreams: [
          { Index: 0, Type: 'Video', Codec: 'h264' },
          { Index: 1, Type: 'Audio', Language: 'eng', DisplayTitle: 'English AC3 5.1' },
          { Index: 2, Type: 'Audio', Language: 'ger', DisplayTitle: 'Deutsch AAC' },
          { Index: 3, Type: 'Subtitle', Codec: 'subrip', Language: 'eng', IsTextSubtitleStream: true, DisplayTitle: 'English SRT' },
          { Index: 4, Type: 'Subtitle', Codec: 'PGSSUB', Language: 'ger', IsTextSubtitleStream: false, DisplayTitle: 'Deutsch PGS' },
        ],
      },
    ],
  };
}

function episode(n: number, season: number) {
  return {
    Id: 'e' + season + '_' + n,
    Name: n === 2 ? 'An Episode With a Very Long Title That Has to Be Cut With an Ellipsis' : 'Episode ' + n,
    Type: 'Episode',
    SeriesName: 'Test Series',
    SeriesId: 's1',
    IndexNumber: n,
    ParentIndexNumber: season,
    RunTimeTicks: 2700000000 * 6,
    ImageTags: { Primary: 't' },
    ParentBackdropItemId: 's1',
    ParentBackdropImageTags: ['b'],
    SeriesPrimaryImageTag: 'sp',
    Overview: 'Description of episode ' + n + '.',
    UserData: n === 1 ? { Played: true } : n === 2 ? { PlaybackPositionTicks: 6000000000, PlayedPercentage: 40 } : {},
  };
}

const SERIES = {
  Id: 's1',
  Name: 'Test Series',
  Type: 'Series',
  ProductionYear: 2022,
  ChildCount: 3,
  CommunityRating: 8.5,
  OfficialRating: 'TV-MA',
  Genres: ['Animation', 'Sci-Fi'],
  Overview: 'In a dystopian city where cybernetic body modifications are the norm, a talented street kid wants to become a mercenary.',
  ImageTags: { Primary: 'p' },
  BackdropImageTags: ['b'],
  UserData: { UnplayedItemCount: 7 },
};

export function fixture(method: string, url: string): { status: number; body: string } {
  const u = url.replace(/^https?:\/\/[^/]+(\/fx)?/, '');
  const j = (o: unknown) => ({ status: 200, body: JSON.stringify(o) });
  if (/\/System\/Info\/Public/.test(u)) return j({ ServerName: 'Gallery', Version: '10.11.0', ProductName: 'Jellyfin Server' });
  if (/\/QuickConnect\/Enabled/.test(u)) return { status: 200, body: 'true' };
  if (/\/QuickConnect\/Initiate/.test(u)) return j({ Authenticated: false, Secret: 's', Code: '482913' });
  if (/\/QuickConnect\/Connect/.test(u)) return j({ Authenticated: false, Secret: 's', Code: '482913' });
  if (/\/(SamsungMapleFin|JellyCast)\/Info/.test(u)) return j({ Name: 'SamsungMapleFin', Version: '0.2.1.0', Features: ['start-sec', 'trickplay-thumb'] });
  if (/\/UserItems\/Resume/.test(u)) return j({ Items: [episode(2, 1), movie(0), episode(3, 2), movie(5)], TotalRecordCount: 4 });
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
    for (let i = 0; i < 9; i++) out.push(i === 1 ? SERIES : movie(i));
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
    for (let i = 0; i < 10; i++) out.push(i % 3 === 1 ? episode(i, 1) : movie(i));
    return j({ Items: out, TotalRecordCount: out.length });
  }
  if (/\/Items\?/.test(u)) {
    const out = [];
    for (let i = 0; i < 42; i++) out.push(movie(i));
    return j({ Items: out, TotalRecordCount: 130 });
  }
  if (/\/Users\/[^/?]+$/.test(u)) return j({ Configuration: { AudioLanguagePreference: 'eng', SubtitleLanguagePreference: 'eng', SubtitleMode: 'Always' } });
  if (/PlaybackInfo/.test(u))
    return j({ PlaySessionId: 'ps', MediaSources: [Object.assign(movie(0).MediaSources[0], { SupportsDirectPlay: true, Path: '/x.mp4', Container: 'mp4' })] });
  if (/Stream\.vtt/.test(u)) return { status: 200, body: 'WEBVTT\n\n00:00:00.000 --> 10:00:00.000\nAn example subtitle in two lines,\n<i>the second one in italics</i>\n' };
  if (/\/Sessions/.test(u)) return j([{ TranscodingInfo: { IsVideoDirect: true, IsAudioDirect: false, AudioCodec: 'aac', Bitrate: 8200000 } }]);
  void method;
  return { status: 200, body: '{}' };
}
