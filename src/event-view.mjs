import { isStringFormat } from '@atproto/lex';
import { eventCollection, neuromancerPublicationOrigin, neuromancerReleaseForEventKey, neuromancerShowPath } from './episode-events.mjs';
import { mediaCollections, parsePublicRecordUri } from './record-contract.mjs';
import { episodeSharePath } from './episode-share-paths.mjs';
import { isNeuromancerEpisode, verifiedNeuromancerEpisodes } from './neuromancer-catalog.mjs';

const subjectUri = input => parsePublicRecordUri(input, mediaCollections.episode);
const dateTime = value => isStringFormat(value, 'datetime') && Number.isFinite(Date.parse(value));
const dayFormat = new Intl.DateTimeFormat('en', { dateStyle: 'long', timeZone: 'UTC' });
const escapeHtml = value => String(value).replace(/[&<>"']/g, ch =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const neuromancer = { path: neuromancerShowPath, key: 'neuromancer', name: 'Neuromancer' };
const eventStatuses = new Map([
  [`${eventCollection}#cancelled`, 'Cancelled'],
  [`${eventCollection}#postponed`, 'Postponed'],
]);

function httpsUrl(value) {
  if (typeof value !== 'string') return null;
  const url = URL.parse(value);
  return url?.protocol === 'https:' && !url.username && !url.password ? url : null;
}

export function projectEpisodeEvents(records, { catalog, catalogDid, bySubject, navigation, hints, origin, eventCatalogOrigin }) {
  const catalogRecords = new Map(catalog && catalog.did === catalogDid ? catalog.records.map(record => [record.uri, record]) : []);
  const verified = verifiedNeuromancerEpisodes(catalogDid, catalog);
  const publisherOrigin = neuromancerPublicationOrigin(catalogDid, origin, eventCatalogOrigin);
  return records.flatMap(({ uri, pds, value }) => {
    const address = parsePublicRecordUri(uri, eventCollection);
    const pdsOrigin = httpsUrl(pds);
    if (!address || !pdsOrigin || !isStringFormat(address.rkey, 'tid') || value?.$type !== eventCollection
      || typeof value.name !== 'string' || !value.name.trim() || !dateTime(value.createdAt)
      || (value.startsAt !== undefined && !dateTime(value.startsAt))) return [];
    const links = Array.isArray(value.uris) ? value.uris : [];
    const uris = links.map(link => link?.uri).filter(Boolean);
    const episodeRefs = [...new Set(uris.filter(subjectUri))];
    const hint = address.did === catalogDid ? hints.get(uri) : undefined;
    const hasSource = hint && uris.includes(hint.sourceUrl);
    const hasDay = !value.startsAt && hasSource && typeof value.description === 'string' && value.description.includes(hint.date);
    const inferred = hasSource && hint.startTimeBasis === 'inferred' && value.startsAt === hint.record.startsAt
      && value.description === hint.record.description;
    const release = hint && neuromancerReleaseForEventKey(address.rkey);
    if (release) {
      const episodeLinks = links.filter(link => link?.name === 'Episode page');
      const verifiedLink = episodeLinks.length === 1
        && [release.path, release.sharePath].some(path => new URL(path, publisherOrigin).href === episodeLinks[0].uri);
      if (!hasSource || !verifiedLink) return [];
    }
    let show, episode;
    if (episodeRefs.length === 1) {
      const media = bySubject.get(episodeRefs[0]);
      const published = catalogRecords.get(episodeRefs[0]);
      if (!media || published?.kind !== 'episode' || published.value.seriesUri !== media.series.uri
        || catalogRecords.get(media.series.uri)?.kind !== 'series') return [];
      if (isNeuromancerEpisode(media.episode) && !verified.has(media.episode.key)) return [];
      const path = navigation.catalogPaths.get(media.series.uri);
      const link = navigation.episodeLinks(media.episode.id).find(item => item.url === path);
      if (!link) return [];
      const episodePath = episodeSharePath(media.episode);
      if (release && episodePath !== release.sharePath) return [];
      show = { path, key: path.split('/').at(-1), name: link.label };
      episode = { path: episodePath, name: published.value.title };
    } else if (!episodeRefs.length && release) {
      show = neuromancer;
      episode = { path: release.sharePath, name: verified.get(release.episodeKey)?.value.title ?? `Episode ${release.number}` };
    } else {
      return [];
    }
    const { did, rkey } = address;
    const pdsUrl = new URL('/xrpc/com.atproto.repo.getRecord', pdsOrigin);
    pdsUrl.search = new URLSearchParams({ repo: did, collection: eventCollection, rkey });
    return [{
      uri, did, show, episode, name: value.name,
      date: value.startsAt?.slice(0, 10) ?? (hasDay ? hint.date : null),
      startsAt: value.startsAt,
      inferred,
      status: eventStatuses.get(value.status),
      source: hasSource ? httpsUrl(hint.sourceUrl)?.href : undefined,
      smoke: `https://smokesignal.events/${did}/${rkey}`,
      atmo: value.startsAt ? `https://atmo.rsvp/p/${did}/e/${rkey}` : undefined,
      pds: pdsUrl.href,
    }];
  }).sort((a, b) => (a.date ?? '~').localeCompare(b.date ?? '~')
    || (a.startsAt ? Date.parse(a.startsAt) : Number.MIN_SAFE_INTEGER)
      - (b.startsAt ? Date.parse(b.startsAt) : Number.MIN_SAFE_INTEGER)
    || a.name.localeCompare(b.name));
}

function renderEvent(event) {
  const { uri, did, show, episode, name, date, startsAt, inferred, status, source, smoke, atmo, pds } = event;
  const time = startsAt?.match(/T(\d{2}:\d{2})(?::\d{2})?(?:\.\d+)?(Z|[+-]\d{2}:\d{2})$/i);
  const clock = inferred ? 'Midnight Eastern' : time ? `${time[1]} UTC${time[2].toUpperCase() === 'Z' ? '' : time[2]}` : startsAt;
  const day = date && dayFormat.format(new Date(`${date}T00:00:00Z`));
  return `<li class="event-row" id="${escapeHtml(uri)}">
    <div class="event-date">${day ? `<time datetime="${escapeHtml(startsAt ?? date)}">${escapeHtml(day)}${clock ? `<br>${escapeHtml(clock)}` : ''}</time>` : ''}
      <span>${status ? `${escapeHtml(status)} · ` : ''}${inferred ? 'Inferred start' : startsAt ? 'Scheduled time' : day ? 'Release day' : 'Date not provided'}</span></div>
    <article>
      <h2>${escapeHtml(name)}</h2>
      <p class="event-context"><a href="${escapeHtml(show.path)}">${escapeHtml(show.name)}</a> <span aria-hidden="true">/</span> <a href="${escapeHtml(episode.path)}">${escapeHtml(episode.name)}</a></p>
      <ul class="event-links">
        <li><a href="${escapeHtml(smoke)}">Smoke Signal</a></li>
        ${atmo ? `<li><a href="${escapeHtml(atmo)}">atmo.rsvp</a></li>` : ''}
        ${source ? `<li><a href="${escapeHtml(source)}">Release source</a></li>` : ''}
        <li><a href="${escapeHtml(pds)}">PDS record</a></li>
      </ul>
      <details><summary>AT Protocol record</summary><p>Publisher <code>${escapeHtml(did)}</code></p><code>${escapeHtml(uri)}</code></details>
    </article>
  </li>`;
}

export function renderEventCalendar({ events, show, snapshot, catalogAvailable }) {
  const shows = [...new Map(events.map(event => [event.show.key, event.show])).values()]
    .sort((a, b) => a.name.localeCompare(b.name));
  const selected = show && shows.find(item => item.key === show);
  const rows = show ? events.filter(event => event.show.key === show) : events;
  const { publishers, unavailable } = snapshot;
  const notice = !publishers ? 'No event publishers have been configured.'
    : unavailable === publishers ? 'Event publishers are unavailable. Try again shortly.'
    : unavailable || !catalogAvailable ? 'Some releases could not be checked. The calendar may be incomplete.' : '';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Episode release calendar · ATProto Media</title><link rel="stylesheet" href="/catalog.css"></head>
<body><a class="skip" href="#content">Skip to content</a>
<header class="site-header"><div class="shell site-bar"><a class="site-name" href="/">ATProto Media</a>
<nav aria-label="Site"><a href="/shows">Shows</a><a href="/franchises">Franchises</a><a href="/events" aria-current="page">Calendar</a><a href="/docs/events">Docs</a></nav></div></header>
<main id="content"><div class="intro"><div class="shell">
<h1>Episode release calendar</h1><p>Broadcasts and streaming releases published on AT Protocol. Open any event in an independent calendar app or inspect its original record.</p>
</div></div>
<div class="shell event-list">
${shows.length ? `<form class="event-filter" action="/events"><label for="show">Show</label>
<select name="show" id="show"><option value="">All shows</option>
${show && !selected ? `<option value="${escapeHtml(show)}" selected>${escapeHtml(show)}</option>` : ''}
${shows.map(item => `<option value="${escapeHtml(item.key)}"${item === selected ? ' selected' : ''}>${escapeHtml(item.name)}</option>`).join('')}
</select><button>Filter</button></form>` : ''}
${notice ? `<p class="event-notice">${escapeHtml(notice)}</p>` : ''}
${rows.length ? `<ul class="event-rows">${rows.map(renderEvent).join('')}</ul>` : !notice ? '<p>No published events match this view.</p>' : ''}
</div></main></body></html>`;
}
