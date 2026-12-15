import { readFileSync } from 'node:fs';
import { mediaCollections, parsePublicRecordUri } from './record-contract.mjs';
import { clubPath, eventCollection, neuromancerReleases, neuromancerShowPath, neuromancerSource, neuromancerWatch } from './episode-events.mjs';
import { escapeHtml, shareMetadata } from './share-metadata.mjs';
import { episodeKeyAt, episodeSharePath } from './episode-share-paths.mjs';
import { publishedNeuromancerEpisode } from './neuromancer-catalog.mjs';

export { episodeSharePath };

const { films } = JSON.parse(readFileSync(new URL('../data/star-trek/films.json', import.meta.url), 'utf8'));
const { series: audioSeries } = JSON.parse(readFileSync(new URL('../data/star-trek/audio.json', import.meta.url), 'utf8'));
const { franchises: aliasFranchises, episodes: routeBindings } = JSON.parse(readFileSync(new URL('../data/episode-routes.json', import.meta.url), 'utf8'));
const pinnedPaths = new Map(Object.entries(routeBindings).flatMap(([key, paths]) => paths.map(path => [path, key])));
const franchises = new Map([
  ['whoniverse', 'Whoniverse'],
  ['star-trek', 'Star Trek'],
  ['blade-runner', 'Blade Runner'],
  ['battlestar-galactica', 'Battlestar Galactica'],
  ['power-rangers', 'Power Rangers'],
]);
const whoSeries = new Set(['doctor-who-1963', 'doctor-who-2005', 'doctor-who-2024']);
const seriesRoute = /^(?:\/franchises\/(?<franchise>[a-z0-9-]+))?\/series\/(?<slug>[a-z0-9-]+)(?:\/seasons\/(?<number>0|[1-9]\d*)(?:\/episodes\/(?<installment>[a-z0-9-]+))?|\/seasons\/key\/(?<seasonKey>[A-Za-z0-9._~:-]+)|\/specials\/(?<special>[a-z0-9-]+))?$/;
const neuromancerShow = { label: 'Neuromancer', url: neuromancerShowPath };
const releaseDate = new Intl.DateTimeFormat('en', { dateStyle: 'long', timeZone: 'UTC' });

function franchiseFor(key) {
  if (whoSeries.has(key)) return 'whoniverse';
  if (key.startsWith('star-trek-')) return 'star-trek';
  if (key === 'blade-runner-2099') return 'blade-runner';
  return null;
}

function franchisePath(key) {
  return `/franchises/${key}`;
}

function seriesPath(show) {
  return `/shows/${show.slug}`;
}

function legacySeriesPath(pathname) {
  if (pathname.startsWith('/shows/')) return pathname.replace('/shows/', '/series/');
  if (!/^\/catalog\/(?:franchise\/[a-z0-9-]+\/)?show\//.test(pathname)) return pathname;
  return pathname
    .replace(/^\/catalog\/(?:franchise\/([a-z0-9-]+)\/)?show\//, (_, franchise) =>
      `${franchise ? `/franchises/${franchise}` : ''}/series/`)
    .replace('/season/', '/seasons/').replace('/episode/', '/episodes/').replace('/special/', '/specials/');
}

function page(title, parents, sections, metadata = '') {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)} | ATProto Media</title>
  ${metadata}
  <link rel="stylesheet" href="/catalog.css">
</head>
<body>
  <a class="skip" href="#main">Skip to content</a>
  <header class="site-header">
    <div class="shell site-bar">
      <a class="site-name" href="/">ATProto Media</a>
      <nav aria-label="Site"><a href="/shows">Shows</a><a href="/franchises">Franchises</a><a href="/events">Calendar</a><a href="/docs">Docs</a></nav>
    </div>
  </header>
  <main id="main" tabindex="-1">
    <div class="intro"><div class="shell">
      ${parents.length ? `<nav class="breadcrumbs" aria-label="Breadcrumb">${parents.map(({ label, url }) =>
        `<a href="${escapeHtml(url)}">${escapeHtml(label)}</a>`).join('')}</nav>` : ''}
      <h1>${escapeHtml(title)}</h1>
    </div></div>
    <div class="shell catalog-body">${sections.join('')}</div>
  </main>
</body>
</html>`;
}

function linkList(entries) {
  return `<ul class="record-list">${entries.map(entry => {
    const { label: title, url, date } = entry;
    return `<li><a class="record-link" href="${escapeHtml(url)}">${escapeHtml(title)}${date
      ? ` <time datetime="${escapeHtml(date)}">${escapeHtml(date)}</time>` : ''}</a></li>`;
  }).join('')}</ul>`;
}

function section(label, entries) {
  if (!entries.length) return '';
  return `<section class="results"><h2>${escapeHtml(label)}</h2>${linkList(entries)}</section>`;
}

function officialUrl(sources) {
  return (sources.find(source => source.name === 'StarTrek.com') ?? sources[0]).url;
}

function announcedEpisodes(verifiedEpisodes) {
  return section('Announced episodes', neuromancerReleases.map(({ episodeKey, number, sharePath, date }) =>
    ({ label: verifiedEpisodes?.get(episodeKey)?.value.title ?? `Episode ${number}`, url: sharePath, date })));
}

function announcedNeuromancerPage(pathname, origin, catalogDid, show, verifiedEpisodes) {
  const showPage = pathname === neuromancerShow.url;
  const episode = neuromancerReleases.find(release => release.sharePath === pathname);
  if (!showPage && !episode) return null;
  const published = episode && verifiedEpisodes?.get(episode.episodeKey);
  const title = published ? `Neuromancer — ${published.value.title}` : episode?.name ?? neuromancerShow.label;
  const parents = [{ label: 'Shows', url: '/shows' }];
  const sections = [];
  let description = 'Browse the announced Apple TV releases for Neuromancer.';
  if (episode) {
    parents.push(neuromancerShow);
    description = `Apple TV release information for ${title}.`;
    if (episode.date) {
      const date = releaseDate.format(new Date(`${episode.date}T00:00:00Z`));
      sections.push(`<p>Scheduled for <time datetime="${escapeHtml(episode.date)}">${escapeHtml(date)}</time> on Apple TV.</p>`);
    }
    if (published) {
      sections.push(`<p>Catalog episode <code>${escapeHtml(published.uri)}</code></p>`);
    } else if (catalogDid) {
      sections.push('<p>Catalog episode unverified. Release information is still available.</p>');
    }
  } else {
    sections.push(announcedEpisodes(verifiedEpisodes));
    if (show && verifiedEpisodes?.size !== 0) {
      sections.push(section('Seasons', seasonLinks(show)), episodeSection('Other catalog episodes', show.specials));
    }
  }
  const calendar = '/events?show=neuromancer';
  const eventUri = episode && catalogDid && `at://${catalogDid}/${eventCollection}/${episode.rkey}`;
  sections.push(section('Release information', [
    { label: 'Neuromancer on Apple TV', url: neuromancerWatch },
    { label: 'Apple’s release announcement', url: neuromancerSource },
    { label: 'Release calendar', url: eventUri ? `${calendar}#${encodeURIComponent(eventUri)}` : calendar },
  ]));
  return { html: page(title, parents, sections, origin && shareMetadata({
    canonical: new URL(pathname, origin).href, title, description,
  })) };
}

function inventorySections() {
  return [
    section('Films', films.map(film => ({ label: film.title, url: officialUrl(film.sources), date: film.released }))),
    ...audioSeries.flatMap(audio => [
      section('Scripted audio', [{ label: audio.title, url: officialUrl(audio.sources) }]),
      section(`${audio.title} episodes`, audio.episodes.map(episode => ({
        label: episode.title, url: episode.source, date: episode.released,
      }))),
    ]),
  ];
}

function compareEpisodes(left, right) {
  const leftNumber = left.episodeNumber ?? Infinity;
  const rightNumber = right.episodeNumber ?? Infinity;
  return leftNumber - rightNumber
    || (left.airDate ?? '').localeCompare(right.airDate ?? '') || left.id.localeCompare(right.id);
}

function episodeSection(label, episodes) {
  return section(label, episodes.map(episode => ({ label: episode.title, url: episodeSharePath(episode), date: episode.airDate })));
}

function getSingle(items, predicate) {
  const matches = items.filter(predicate);
  return matches.length === 1 ? matches[0] : null;
}

function seasonPath(show, group) {
  const numbered = Number.isSafeInteger(group.number) && group.number >= 0
    && getSingle([...show.seasons.values()], season => season.number === group.number);
  return `${seriesPath(show)}/seasons/${numbered ? group.number : `key/${group.key}`}`;
}

function seasonLinks(show) {
  const seasons = [...show.seasons.values()];
  return seasons
    .sort((left, right) => (left.number ?? Infinity) - (right.number ?? Infinity) || left.key.localeCompare(right.key))
    .map(group => ({
      label: seasons.filter(season => season.label === group.label).length > 1 ? `${group.label} · ${group.key}` : group.label,
      url: seasonPath(show, group),
    }));
}

export function createFranchiseNavigation(allMedia, { origin, showCatalog = false, catalogDid = null, clubUrl = clubPath } = {}) {
  const shows = new Map();
  const episodeContext = new Map();
  const episodesByKey = new Map();
  const episodesByPath = new Map();
  for (const { series, season, episode } of allMedia) {
    const address = parsePublicRecordUri(episode.uri, mediaCollections.episode);
    if (catalogDid ? address?.did !== catalogDid || address.rkey !== episode.key : episode.uri != null) continue;
    const pinned = pinnedPaths.get(episode.path);
    if (pinned && pinned !== episode.key) throw new Error(`Cannot reuse published episode path ${episode.path}`);
    if (episodesByKey.has(episode.key) || episodesByPath.has(episode.path)) throw new Error('Duplicate local episode route');
    episodesByKey.set(episode.key, episode);
    episodesByPath.set(episode.path, episode);
    const { key } = series;
    const slug = key === 'doctor-who-2024' ? 'doctor-who-2023' : key;
    if (!shows.has(slug)) shows.set(slug, {
      slug, key, uri: series.uri,
      label: key === 'doctor-who-2024' ? 'Doctor Who (2023–)' : series.title,
      franchise: franchises.has(series.franchise) ? series.franchise : franchiseFor(key),
      bbcProgrammes: series.bbcProgrammes ?? [],
      programmeSources: series.referenceSources ?? [],
      seasons: new Map(),
      airDates: [],
      specials: [],
    });
    const show = shows.get(slug);
    if (episode.airDate) show.airDates.push(episode.airDate);
    const number = season?.number;
    let group = null;
    if (season) {
      if (!show.seasons.has(season.key)) show.seasons.set(season.key, {
        number, key: season.key, label: key === 'doctor-who-2005' && number != null ? `Series ${number}` : season.title,
        uri: season.uri,
        bbcProgrammes: season.bbcProgrammes ?? [],
        episodes: [],
      });
      group = show.seasons.get(season.key);
    }
    (group?.episodes ?? show.specials).push(episode);
    episodeContext.set(episode.id, { show, group });
  }

  const orderedShows = [...shows.values()].sort((left, right) => left.label.localeCompare(right.label, 'en'));
  const showLinks = orderedShows.map(show => ({ label: show.label, url: seriesPath(show) }));
  if (!shows.has('neuromancer')) {
    showLinks.push(neuromancerShow);
    showLinks.sort((left, right) => left.label.localeCompare(right.label, 'en'));
  }
  const catalogPaths = new Map();
  for (const show of orderedShows) {
    show.airDates.sort().reverse();
    const path = seriesPath(show);
    if (show.uri) catalogPaths.set(show.uri, path);
    show.specials.sort(compareEpisodes);
    const seasons = [...show.seasons.values()];
    for (const season of seasons) {
      season.episodes.sort(compareEpisodes);
      if (season.uri) catalogPaths.set(season.uri, seasonPath(show, season));
    }
  }

  function matchSeries(pathname) {
    const route = seriesRoute.exec(legacySeriesPath(pathname))?.groups;
    if (!route) return null;
    const show = shows.get(route.slug === 'doctor-who-2024' ? 'doctor-who-2023' : route.slug);
    if (!show || (route.franchise && show.franchise !== route.franchise)) return null;
    const seasons = [...show.seasons.values()];
    const season = route.seasonKey !== undefined ? show.seasons.get(route.seasonKey)
      : route.number !== undefined ? getSingle(seasons, group => String(group.number) === route.number) : null;
    if ((route.number !== undefined || route.seasonKey !== undefined) && !season) return null;
    return { ...route, show, season, seasons };
  }

  function firstPartyPath(pathname) {
    pathname = pathname.replace(/\/$/, '');
    const shared = episodeKeyAt(pathname);
    if (shared) return episodesByKey.get(shared);
    if (pathname.startsWith('/episodes/')) {
      const pinned = pinnedPaths.get(pathname);
      return pinned ? episodesByKey.get(pinned) : episodesByPath.get(pathname);
    }
    const route = seriesRoute.exec(legacySeriesPath(pathname))?.groups;
    if (!route || (!route.installment && !route.special)) return null;
    const slug = route.slug === 'doctor-who-2024' ? 'doctor-who-2023' : route.slug;
    if (route.franchise && (!Object.hasOwn(aliasFranchises, slug) || aliasFranchises[slug] !== route.franchise)) return null;
    const suffix = route.installment
      ? `seasons/${route.number}/episodes/${route.installment}` : `specials/${route.special}`;
    return episodesByKey.get(pinnedPaths.get(`/series/${slug}/${suffix}`));
  }

  const franchisesLink = { label: 'Franchises', url: '/franchises' };
  function franchiseLink(franchise) {
    return { label: franchises.get(franchise), url: franchisePath(franchise) };
  }

  function get(pathname, verifiedEpisodes) {
    if (pathname === neuromancerShow.url || pathname.startsWith(neuromancerShow.url + '/episodes/')) {
      return announcedNeuromancerPage(pathname, origin, catalogDid, shows.get('neuromancer'), verifiedEpisodes);
    }
    const owned = firstPartyPath(pathname);
    if (owned) return episodeSharePath(owned) === pathname ? null : { episodePath: episodeSharePath(owned) };
    const path = pathname.replace(/\/$/, '');
    if (pinnedPaths.has(path) || episodeKeyAt(path)) {
      return { retiredEpisode: true };
    }
    if (pathname === '/') {
      const today = new Date().toISOString().slice(0, 10);
      const recent = orderedShows.flatMap(show => {
        const date = show.airDates.find(day => day <= today);
        return date ? [{ label: show.label, url: seriesPath(show), date }] : [];
      }).sort((left, right) => right.date.localeCompare(left.date)).slice(0, 4);
      const sample = episodesByPath.get('/episodes/73-yards');
      const poc = sample ? [{ label: 'Doctor Who · 73 Yards', url: episodeSharePath(sample) }] : [];
      return { html: page('Explore television', [], [
        section('Media Discussions · Proof of concept', poc),
        section('TV clubs', [{ label: 'Neuromancer TV Club', url: clubUrl }]),
        section('Recently released shows', recent),
        section('Browse TV', [{ label: 'All shows', url: '/shows' }, ...[...franchises.keys()].map(franchiseLink)]),
      ]) };
    }
    if (pathname === '/shows') return { html: page('TV shows', [], [
      linkList(showLinks),
    ]) };
    if (pathname === '/franchises' || pathname === '/catalog/franchises') return { html: page('Franchises', [], [
      linkList([...franchises.keys()].map(franchiseLink)),
      section('Other shows', orderedShows.filter(show => !show.franchise).map(show =>
        ({ label: show.label, url: seriesPath(show) }))),
    ]) };

    const franchise = /^\/(?:franchises|catalog\/franchise)\/([a-z0-9-]+)$/.exec(pathname)?.[1];
    if (franchises.has(franchise)) return { html: page(franchises.get(franchise), [franchisesLink], [
      section('Shows', orderedShows.filter(show => show.franchise === franchise).map(show =>
        ({ label: show.label, url: seriesPath(show) }))),
      ...(franchise === 'star-trek' && pathname.startsWith('/catalog/') ? inventorySections() : []),
    ]) };

    const route = matchSeries(pathname);
    if (!route) return null;
    if (route.installment || route.special) return null;

    const { show, season, seasons } = route;
    const parents = [franchisesLink];
    if (show.franchise) parents.push(franchiseLink(show.franchise));
    const url = seriesPath(show);
    if (season) return {
      recordUri: season.uri,
      html: page(`${show.label} · ${season.label}`, [...parents, { label: show.label, url }], [
        showCatalog ? linkList([{ label: 'Published season record', url: `/catalog/season/${encodeURIComponent(season.key)}` }]) : '',
        section('BBC programme links', season.bbcProgrammes),
        episodeSection('Episodes', show.key === 'neuromancer' && verifiedEpisodes
          ? season.episodes.map(episode => publishedNeuromancerEpisode(episode, verifiedEpisodes)).filter(Boolean).sort(compareEpisodes)
          : season.episodes),
      ]),
    };

    return {
      recordUri: show.uri,
      html: page(show.label, parents, [
        showCatalog ? linkList([{ label: 'Published show record', url: `/catalog/series/${encodeURIComponent(show.key)}` }]) : '',
        section('BBC programme links', show.bbcProgrammes),
        section('Programme sources', show.programmeSources),
        section('Seasons', seasonLinks(show)),
        episodeSection(seasons.length ? 'Specials and other releases' : 'Installments', show.specials),
      ], origin && shareMetadata({ canonical: new URL(url, origin).href,
        title: show.label, description: `Browse episodes and find discussions for ${show.label}.` })),
    };
  }

  function resolveFirstParty(input, origin) {
    if (typeof input !== 'string' || input.length > 2048) return null;
    const url = URL.parse(input);
    const rawPath = /^https?:\/\/[^\\/?#\s]+(\/[^?#]*)/i.exec(input)?.[1];
    if (!url || url.origin !== origin || url.username || url.password || rawPath !== url.pathname) return null;
    return firstPartyPath(url.pathname) ?? null;
  }

  function episodeLinks(id) {
    const context = episodeContext.get(id);
    if (!context) return [];
    const { show, group } = context;
    const url = seriesPath(show);
    const links = show.franchise ? [franchiseLink(show.franchise)] : [];
    links.push({ label: show.label, url });
    if (group) links.push({ label: group.label, url: seasonPath(show, group) });
    return links;
  }

  function episodeSharePaths(episode) {
    const legacy = (routeBindings[episode.key] ?? []).filter(path => path.startsWith('/series/'));
    const catalog = legacy.map(path => path.replace(/^\/series\//, '/catalog/show/')
      .replace('/seasons/', '/season/').replace('/episodes/', '/episode/').replace('/specials/', '/special/'));
    return [episodeSharePath(episode), episode.path, ...catalog, ...legacy];
  }

  return { get, resolveFirstParty, episodeLinks, episodeSharePaths, catalogPaths };
}
