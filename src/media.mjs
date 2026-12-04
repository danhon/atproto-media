import { createHash } from 'node:crypto';

const namespace = 'com.danhon.atprotomedia';

const doctorWho = {
  id: 'doctor-who',
  key: 'doctor-who-2024',
  title: 'Doctor Who',
  description: 'The Doctor and Ruby Sunday travel through time and space.',
  seasonKey: 'doctor-who-2024-season-1',
};

const widowsBay = {
  id: 'widows-bay',
  key: 'widows-bay',
  title: 'Widow’s Bay',
  description: 'A New England mayor hopes to draw visitors to an island whose residents insist it is cursed.',
  seasonKey: 'widows-bay-season-1',
  sources: [{
    source: 'apple-tv',
    label: 'Apple TV',
    url: 'https://tv.apple.com/us/show/widows-bay/umc.cmc.1zzly0vah46bnvnwf0qkrjhh2',
  }],
};

// Season 1 dates follow Apple TV Press. Episode identifiers and slugs come from Apple TV's own episode pages.
const widowsBayEpisodes = [
  ['Welcome to Widow’s Bay!', 'welcome-to-widows-bay', '66qky4nskhbw2mdz0dt3oc0gu', '2026-04-29', 'The mayor of a fogbound island town tries to put it on the tourist map.'],
  ['Lodging', 'lodging', '4r38lqta57d7elcn17jadr9q2', '2026-04-29', 'Mayor Loftis checks in at the town’s historic inn.'],
  ['The Inaugural Swim', 'the-inaugural-swim', '3hc8pqdxv425z28dimn20okjt', '2026-05-06', 'The annual beach opening puts the mayor to the test.'],
  ['Beach Reads', 'beach-reads', '33zziday39uosnuudyanogle9', '2026-05-13', 'A trip to the beach calls for care in choosing what to read.'],
  ['What to Expect on Your Trip', 'what-to-expect-on-your-trip', '50a7x3k38hqzxi6h5ucx227z8', '2026-05-20', 'An unexpected curfew changes the plans of residents and visitors.'],
  ['Our History', 'our-history', '2po66zn56kkldifsqlibssv6h', '2026-05-27', 'The story looks back at the island’s past.'],
  ['Seasickness', 'seasickness', '78ny2d98bpcyoos8rwte9yits', '2026-05-27', 'A journey away from the island proves uneasy.'],
  ['Your Baggage', 'your-baggage', '1hqqihwv5pry1xpvkvpr89twr', '2026-06-03', 'The past catches up with Widow’s Bay.'],
  ['Emergency Shelter', 'emergency-shelter', '1obp09hh8ujq92x8nen6u0pj7', '2026-06-10', 'The island turns its attention to finding shelter.'],
  ['We Hope You Enjoyed Your Time!', 'we-hope-you-enjoyed-your-time', '590b26bcb5cnm7wh2lhtd65hl', '2026-06-17', 'The first season of Widow’s Bay comes to a close.'],
].map(([title, slug, appleId, airDate, description], index) => {
  const episodeNumber = index + 1;
  const id = `widows-bay-s01e${String(episodeNumber).padStart(2, '0')}`;
  const watchUrl = `https://tv.apple.com/us/episode/${slug}/umc.cmc.${appleId}?showId=umc.cmc.1zzly0vah46bnvnwf0qkrjhh2`;
  return {
    id,
    key: id,
    show: widowsBay,
    title,
    description,
    seasonNumber: 1,
    episodeNumber,
    airDate,
    watchUrl,
    sources: [{ source: 'apple-tv', label: 'Apple TV', url: watchUrl }],
    discussions: [],
  };
});

const episodes = [{
  id: '73-yards',
  key: 'doctor-who-2024-73-yards',
  show: doctorWho,
  title: '73 Yards',
  description: 'The Doctor and Ruby’s visit to the Welsh coast takes an unsettling turn.',
  seasonNumber: 1,
  episodeNumber: 4,
  airDate: '2024-05-25',
  sources: [
    { source: 'bbc', label: 'BBC iPlayer', url: 'https://www.bbc.co.uk/iplayer/episode/m001zpzs/doctor-who-season-1-4-73-yards' },
    { source: 'imdb', label: 'IMDb', url: 'https://www.imdb.com/title/tt28704625/' },
  ],
  discussions: [
    {
      title: 'Trailer and speculation', source: 'Reddit', phase: 'pre-episode', spoilers: 'Speculation before the episode',
      url: 'https://www.reddit.com/r/doctorwho/comments/1cujpms/doctor_who_1x04_73_yards_trailer_and_speculation/',
    },
    {
      title: 'Live and immediate reactions', source: 'Reddit', phase: 'release-night', spoilers: 'Episode spoilers',
      url: 'https://www.reddit.com/r/doctorwho/comments/1czwvbx/',
    },
    {
      title: 'BBC One live reactions', source: 'Reddit', phase: 'release-night', spoilers: 'Episode spoilers',
      url: 'https://www.reddit.com/r/doctorwho/comments/1d0h3x6/',
    },
    {
      title: 'Post-episode discussion', source: 'Reddit', phase: 'post-episode', spoilers: 'Episode spoilers',
      url: 'https://www.reddit.com/r/doctorwho/comments/1czz9u3/doctor_who_1x04_73_yards_postepisode_discussion/',
    },
    {
      title: 'FanFare episode discussion', source: 'FanFare', phase: 'post-episode', spoilers: 'Episode spoilers',
      url: 'https://fanfare.metafilter.com/24173/Doctor-Who-73-Yards',
    },
  ],
}, ...widowsBayEpisodes];

export function isActorDid(value) {
  return typeof value === 'string' && (
    /^did:plc:[a-z2-7]{24}$/.test(value)
    || /^did:web:(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.)+[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?$/.test(value)
  );
}

function atUri(did, collection, key) {
  return did ? `at://${did}/${namespace}.${collection}/${key}` : null;
}

function parseHttpUrl(input) {
  if (typeof input !== 'string' || input.length > 2048) return null;
  try {
    const url = new URL(input);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
    return url;
  } catch {
    return null;
  }
}

function episodeIdentity(input, publicOrigin) {
  const url = parseHttpUrl(input);
  if (!url) return null;

  if (url.origin === publicOrigin) {
    const externalId = /^\/episodes\/([a-z0-9-]+)\/?$/.exec(url.pathname)?.[1];
    if (externalId) return { source: 'episode-page', externalId };
  }
  if (url.port) return null;

  if (['bbc.co.uk', 'www.bbc.co.uk', 'bbc.com', 'www.bbc.com'].includes(url.hostname)) {
    const externalId = /^\/programmes\/([a-z0-9]{8})\/?$/.exec(url.pathname)?.[1]
      ?? /^\/iplayer\/episode\/([a-z0-9]{8})(?:\/[a-z0-9-]+)?\/?$/.exec(url.pathname)?.[1];
    if (externalId) return { source: 'bbc', externalId };
  }
  if (['imdb.com', 'www.imdb.com'].includes(url.hostname)) {
    const externalId = /^\/title\/(tt\d{7,})\/?$/.exec(url.pathname)?.[1];
    if (externalId) return { source: 'imdb', externalId };
  }
  if (url.hostname === 'tv.apple.com') {
    const externalId = /^\/[a-z]{2}\/episode\/[a-z0-9-]+\/(umc\.cmc\.[a-z0-9]+)\/?$/.exec(url.pathname)?.[1];
    if (externalId) return { source: 'apple-tv', externalId };
  }
  return null;
}

export function createPilotMedia({ catalogDid = null, publicOrigin, episodeId = '73-yards' } = {}) {
  if (catalogDid !== null && !isActorDid(catalogDid)) throw new TypeError('The catalog must use an AT Protocol DID.');
  const fixture = episodes.find(({ id }) => id === episodeId);
  if (!fixture) return null;
  const origin = parseHttpUrl(publicOrigin)?.origin ?? null;
  const { show, discussions, sources, ...episodeFields } = fixture;
  const { seasonKey, ...seriesFields } = show;
  const series = { sources: [], ...seriesFields, uri: atUri(catalogDid, 'series', show.key) };
  const season = {
    key: seasonKey,
    number: fixture.seasonNumber,
    title: `Season ${fixture.seasonNumber}`,
    seriesUri: series.uri,
    uri: atUri(catalogDid, 'season', seasonKey),
  };
  const path = `/episodes/${fixture.id}`;
  const episode = {
    ...episodeFields,
    sources,
    path,
    url: origin ? new URL(path, origin).href : null,
    seriesUri: series.uri,
    seasonUri: season.uri,
    uri: atUri(catalogDid, 'episode', fixture.key),
  };
  const urls = sources.map(({ url }) => url);
  if (episode.url) urls.push(episode.url);
  const mappings = urls.map((url) => ({
    ...episodeIdentity(url, origin),
    url,
    episodeId,
    episodeUri: episode.uri,
    publisherDid: catalogDid,
  }));

  return { series, season, episode, mappings, discussions, publicOrigin: origin, trustedPublishers: [catalogDid] };
}

export function listPilotEpisodes(options = {}) {
  return episodes.map(({ id }) => createPilotMedia({ ...options, episodeId: id }));
}

export function buildCatalogRecords({ catalogDid, publicOrigin } = {}) {
  if (!isActorDid(catalogDid)) throw new TypeError('A catalog DID is required to build public records.');

  const output = new Map();
  function add(kind, rkey, fields) {
    const collection = `${namespace}.${kind}`;
    output.set(`${collection}/${rkey}`, { collection, rkey, record: { $type: collection, ...fields } });
  }

  for (const { series, season, episode, mappings } of listPilotEpisodes({ catalogDid, publicOrigin })) {
    add('series', series.key, { title: series.title, description: series.description });
    add('season', season.key, { title: season.title, number: season.number, seriesUri: season.seriesUri });
    add('episode', episode.key, {
      title: episode.title,
      description: episode.description,
      seriesUri: episode.seriesUri,
      seasonUri: episode.seasonUri,
      seasonNumber: episode.seasonNumber,
      episodeNumber: episode.episodeNumber,
      airDate: episode.airDate,
    });

    for (const { source, externalId, url, episodeUri } of mappings) {
      const identity = source === 'episode-page' ? url : externalId;
      const hash = createHash('sha256').update(identity).digest('hex').slice(0, 24);
      add('mapping', `${source}-${hash}`, { source, externalId, url, episodeUri });
    }
  }

  return [...output.values()];
}

export function resolveEpisodeLink(input, media) {
  const identity = episodeIdentity(input, media.publicOrigin);
  if (!identity) return null;
  const claims = media.mappings.filter((mapping) => (
    mapping.source === identity.source
    && mapping.externalId === identity.externalId
    && media.trustedPublishers.includes(mapping.publisherDid)
  ));
  const [match] = claims;
  const matchesEpisode = (claim) => media.episode.uri
    ? claim.episodeUri === media.episode.uri
    : !claim.episodeUri && claim.episodeId === media.episode.id;
  if (!match || !claims.every(matchesEpisode)) return null;
  return { mapping: match, episode: media.episode };
}
