import { readFileSync } from 'node:fs';

const { films } = JSON.parse(readFileSync(new URL('../data/star-trek/films.json', import.meta.url), 'utf8'));
const { series: audioSeries } = JSON.parse(readFileSync(new URL('../data/star-trek/audio.json', import.meta.url), 'utf8'));
const franchises = new Map([
  ['whoniverse', 'Whoniverse'],
  ['star-trek', 'Star Trek'],
]);
const whoSeries = new Set(['doctor-who-1963', 'doctor-who-2005', 'doctor-who-2024']);
const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const seriesRoute = /^(?:\/franchises\/(?<franchise>[a-z0-9-]+))?\/series\/(?<slug>[a-z0-9-]+)(?:\/seasons\/(?<number>0|[1-9]\d*)(?:\/episodes\/(?<installment>[a-z0-9-]+))?|\/specials\/(?<special>[a-z0-9-]+))?$/;

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => entities[character]);
}

function franchiseFor(key) {
  if (whoSeries.has(key)) return 'whoniverse';
  if (key.startsWith('star-trek-')) return 'star-trek';
  return null;
}

function franchisePath(key) {
  return `/franchises/${key}`;
}

function seriesPath(show, franchise) {
  return `${franchise ? franchisePath(franchise) : ''}/series/${show.slug}`;
}

function page(title, parents, sections) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)} | Media Discussions</title>
  <link rel="stylesheet" href="/catalog.css">
</head>
<body>
  <a class="skip" href="#main">Skip to content</a>
  <header class="site-header">
    <div class="shell site-bar">
      <a class="site-name" href="/">Media Discussions</a>
      <nav aria-label="Site"><a href="/franchises">Franchises</a><a href="/docs">Docs</a></nav>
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
  return section(label, episodes.map(episode => ({ label: episode.title, url: episode.path, date: episode.airDate })));
}

function getSingle(items, predicate) {
  const matches = items.filter(predicate);
  return matches.length === 1 ? matches[0] : null;
}

export function createFranchiseNavigation(allMedia) {
  const shows = new Map();
  const episodeContext = new Map();
  for (const { series, season, episode } of allMedia) {
    const { key } = series;
    const slug = key === 'doctor-who-2024' ? 'doctor-who-2023' : key;
    if (!shows.has(slug)) shows.set(slug, {
      slug,
      label: key === 'doctor-who-2024' ? 'Doctor Who (2023–)' : series.title,
      franchise: franchiseFor(key),
      seasons: new Map(),
      specials: [],
    });
    const show = shows.get(slug);
    const number = season?.number;
    let group = null;
    if (season) {
      if (!show.seasons.has(season.key)) show.seasons.set(season.key, {
        number, label: key === 'doctor-who-2005' ? `Series ${number}` : season.title,
        episodes: [],
      });
      group = show.seasons.get(season.key);
    }
    (group?.episodes ?? show.specials).push(episode);
    episodeContext.set(episode.id, { show, group });
  }

  const orderedShows = [...shows.values()].sort((left, right) => left.label.localeCompare(right.label, 'en'));
  for (const show of orderedShows) {
    show.specials.sort(compareEpisodes);
    for (const season of show.seasons.values()) season.episodes.sort(compareEpisodes);
  }

  function matchSeries(pathname) {
    const route = seriesRoute.exec(pathname)?.groups;
    if (!route) return null;
    const show = shows.get(route.slug === 'doctor-who-2024' ? 'doctor-who-2023' : route.slug);
    if (!show || (route.franchise && show.franchise !== route.franchise)) return null;
    const seasons = [...show.seasons.values()];
    const season = route.number === undefined
      ? null : getSingle(seasons, group => String(group.number) === route.number);
    if (route.number !== undefined && !season) return null;
    return { ...route, show, season, seasons };
  }

  function matchInstallment({ show, season, installment, special }) {
    const key = installment ?? special;
    if (key === undefined) return null;
    return getSingle(season?.episodes ?? show.specials, episode =>
      episode.key === key || episode.id === key
      || (installment && Number.isSafeInteger(episode.episodeNumber) && String(episode.episodeNumber) === key));
  }

  const franchisesLink = { label: 'Franchises', url: '/franchises' };
  function franchiseLink(franchise) {
    return { label: franchises.get(franchise), url: franchisePath(franchise) };
  }

  function get(pathname) {
    if (pathname === '/franchises') return { html: page('Franchises', [], [
      linkList([...franchises.keys()].map(franchiseLink)),
      section('Other shows', orderedShows.filter(show => !show.franchise).map(show =>
        ({ label: show.label, url: seriesPath(show) }))),
    ]) };

    const franchise = pathname.startsWith('/franchises/') && pathname.slice('/franchises/'.length);
    if (franchises.has(franchise)) return { html: page(franchises.get(franchise), [franchisesLink], [
      section('Shows', orderedShows.filter(show => show.franchise === franchise).map(show =>
        ({ label: show.label, url: seriesPath(show, franchise) }))),
      ...(franchise === 'star-trek' ? inventorySections() : []),
    ]) };

    const route = matchSeries(pathname);
    if (!route) return null;
    if (route.installment || route.special) {
      const episode = matchInstallment(route);
      return episode ? { episodePath: episode.path } : null;
    }

    const { show, season, seasons } = route;
    const parents = [franchisesLink];
    if (show.franchise) parents.push(franchiseLink(show.franchise));
    const url = seriesPath(show, route.franchise);
    if (season) return { html: page(`${show.label} · ${season.label}`, [...parents, { label: show.label, url }], [
      episodeSection('Episodes', season.episodes),
    ]) };

    const seasonLinks = seasons
      .filter(group => getSingle(seasons, candidate => candidate.number === group.number))
      .sort((left, right) => left.number - right.number)
      .map(group => ({ label: group.label, url: `${url}/seasons/${group.number}` }));
    return { html: page(show.label, parents, [
      section('Seasons', seasonLinks),
      episodeSection(seasons.length ? 'Specials and other releases' : 'Installments', show.specials),
    ]) };
  }

  function resolveUrl(input, origin) {
    if (typeof input !== 'string') return input;
    const url = URL.parse(input);
    const rawPath = /^https?:\/\/[^\\/?#\s]+(\/[^?#]*)/i.exec(input)?.[1];
    if (!url || url.origin !== origin || url.username || url.password || rawPath !== url.pathname) return input;
    const route = matchSeries(url.pathname);
    const episode = route && matchInstallment(route);
    return episode ? new URL(episode.path, origin).href : input;
  }

  function episodeLinks(id) {
    const context = episodeContext.get(id);
    if (!context) return [];
    const { show, group } = context;
    const url = seriesPath(show);
    const links = show.franchise ? [franchiseLink(show.franchise)] : [];
    links.push({ label: show.label, url });
    if (group && getSingle([...show.seasons.values()], candidate => candidate.number === group.number)) {
      links.push({ label: group.label, url: `${url}/seasons/${group.number}` });
    }
    return links;
  }

  return { get, resolveUrl, episodeLinks };
}
