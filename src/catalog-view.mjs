import { createHash } from 'node:crypto';
import { mediaCollections, parsePublicRecordUri } from './record-contract.mjs';
import { neuromancerReleases, neuromancerSource } from './episode-events.mjs';

const kinds = {
  series: { label: 'Show', plural: 'Shows' },
  season: { label: 'Season', plural: 'Seasons' },
  episode: { label: 'Episode', plural: 'Episodes' },
  mapping: { label: 'Mapping claim', plural: 'Mappings' },
  schema: { label: 'Lexicon schema', plural: 'Schemas' },
};
const providerNames = { 'apple-tv': 'Apple TV', bbc: 'BBC', 'episode-page': 'Episode page', imdb: 'IMDb', tvmaze: 'TVmaze', tvdb: 'TheTVDB', peacock: 'Peacock', pbs: 'PBS' };
const browsePaths = { series: '/catalog/show', season: '/catalog/season', episode: '/catalog/episode' };
const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
const htmlEntities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => htmlEntities[character]);
}

function httpsUrl(value) {
  const url = URL.parse(value);
  return url?.protocol === 'https:' && !url.username && !url.password ? url : null;
}

function recordTitle({ kind, value, rkey }) {
  if (kind === 'mapping') return Object.hasOwn(providerNames, value.source) ? providerNames[value.source] : value.source;
  return kind === 'schema' ? (value.id || rkey) : value.title;
}

function description({ kind, value }) {
  if (kind === 'schema') {
    const schemaDescription = value.defs?.main?.description;
    return typeof schemaDescription === 'string' ? schemaDescription : '';
  }
  if (kind === 'series' || kind === 'episode') return value.description;
}

function catalogHref(kind, query = '', page = 1) {
  const params = new URLSearchParams();
  const path = browsePaths[kind] ?? '/catalog';
  if (kind && path === '/catalog') params.set('kind', kind);
  if (query) params.set('q', query);
  if (page > 1) params.set('page', page);
  return params.size ? `${path}?${params}` : path;
}

function recordHref({ kind, rkey }) {
  return `/catalog/${kind}/${encodeURIComponent(rkey)}`;
}

function recordLink(record, paths) {
  return `<a href="${escapeHtml(paths?.get(record.uri) ?? recordHref(record))}">${escapeHtml(recordTitle(record))}</a>`;
}

function recordOrder(left, right) {
  return (recordNumber(left) ?? Infinity) - (recordNumber(right) ?? Infinity)
    || collator.compare(recordTitle(left), recordTitle(right))
    || collator.compare(left.rkey, right.rkey);
}

function recordNumber({ kind, value }) {
  if (kind === 'season') return value.number;
  if (kind === 'episode') return value.episodeNumber;
}

function reference(byUri, uri, kind) {
  const record = byUri.get(uri);
  if (record?.kind === kind) return record;
}

function parentUri({ kind, value }, byUri) {
  if (kind === 'mapping') return reference(byUri, value.episodeUri, 'episode')?.uri;
  if (kind === 'season') return reference(byUri, value.seriesUri, 'series')?.uri;
  if (kind === 'episode') {
    const season = reference(byUri, value.seasonUri, 'season');
    if (season && season.value.seriesUri === value.seriesUri) return season.uri;
    return reference(byUri, value.seriesUri, 'series')?.uri;
  }
}

function organize(records, paths) {
  const byUri = new Map(records.map(record => [record.uri, record]));
  const byKind = Object.fromEntries(Object.keys(kinds).map(kind => [kind, []]));
  const children = new Map();
  const ungrouped = [];
  for (const record of [...records].sort(recordOrder)) {
    byKind[record.kind].push(record);
    const parent = parentUri(record, byUri);
    if (parent) {
      if (!children.has(parent)) children.set(parent, []);
      children.get(parent).push(record);
    } else if (record.kind === 'season' || record.kind === 'episode') {
      ungrouped.push(record);
    }
  }
  return { byUri, byKind, children, ungrouped, paths };
}

function parents({ kind, value }, { byUri }) {
  if (kind === 'series' || kind === 'schema') return [];
  const episode = kind === 'mapping' ? reference(byUri, value.episodeUri, 'episode') : null;
  const context = episode?.value ?? value;
  const season = reference(byUri, context.seasonUri, 'season');
  return [
    reference(byUri, context.seriesUri, 'series'),
    season?.value.seriesUri === context.seriesUri ? season : null,
    episode,
  ].filter(Boolean);
}

function matchingRecords(records, query, catalog) {
  const terms = query.toLocaleLowerCase('en').match(/\S+/g) ?? [];
  if (!terms.length) return new Set(records);

  return new Set(records.filter(record => {
    const { value } = record;
    const fields = [
      recordTitle(record), description(record), record.rkey, record.uri, record.cid,
      value.source, value.externalId, value.url, value.airDate,
      ...parents(record, catalog).map(recordTitle),
    ].filter(field => typeof field === 'string').join(' ').toLocaleLowerCase('en');
    return terms.every(term => fields.includes(term));
  }));
}

function page(title, main) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)} | ATProto Media</title>
  <link rel="stylesheet" href="/catalog.css">
</head>
<body>
  <a class="skip" href="#main">Skip to content</a>
  <header class="site-header">
    <div class="shell site-bar">
      <a class="site-name" href="/">ATProto Media</a>
      <nav aria-label="Site"><a href="/catalog">Catalog</a><a href="/docs">Interoperability docs</a></nav>
    </div>
  </header>
  <main id="main">${main}</main>
</body>
</html>`;
}

function publisher(snapshot) {
  const actor = snapshot.handle ? `@${snapshot.handle}` : snapshot.did;
  const host = httpsUrl(snapshot.origin)?.host;
  return `<dl class="publisher">
    <div><dt>Publisher</dt><dd class="actor">${escapeHtml(actor)}</dd></div>
    ${snapshot.handle ? `<div><dt>Publisher DID</dt><dd><code>${escapeHtml(snapshot.did)}</code></dd></div>` : ''}
    ${host ? `<div><dt>Publisher PDS</dt><dd><code>${escapeHtml(host)}</code></dd></div>` : ''}
  </dl>`;
}

function filters(catalog, selected, query, total) {
  const categories = [['', 'All records', total],
    ...Object.entries(kinds).map(([kind, { plural }]) => [kind, plural, catalog.byKind[kind].length])];
  return `<div class="browse-controls">
    <form class="search" action="${browsePaths[selected] ?? '/catalog'}" method="get" role="search">
      <label for="catalog-query">Search the catalog</label>
      ${selected && !browsePaths[selected] ? `<input type="hidden" name="kind" value="${selected}">` : ''}
      <div class="search-controls">
        <input type="search" name="q" id="catalog-query" value="${escapeHtml(query)}">
        <button type="submit">Search</button>
      </div>
    </form>
    <nav class="filters" aria-label="Record categories">
      ${categories.map(([kind, label, count]) => `<a href="${escapeHtml(catalogHref(kind, query))}"${selected === kind ? ' aria-current="page"' : ''}>${label} <span class="count">${count}</span></a>`).join('')}
    </nav>
  </div>`;
}

function details({ kind, value }) {
  if (kind === 'episode' && Number.isInteger(value.episodeNumber)) return `Episode ${value.episodeNumber}`;
  if (kind === 'season' && Number.isInteger(value.number)) return `Season ${value.number}`;
  if (kind === 'mapping') return value.externalId;
  return '';
}

function recordList(records, catalog, { context = false } = {}) {
  if (!records.length) return '';
  return `<ul class="record-list">${records.map(record => {
    const ancestorTitles = context ? parents(record, catalog).map(recordTitle) : [];
    const supplement = [...ancestorTitles, details(record)].filter(Boolean);
    const summary = record.kind === 'schema' ? description(record) : '';
    const airDate = record.kind === 'episode' ? record.value.airDate : '';
    return `<li><a class="record-link" href="${escapeHtml(catalog.paths?.get(record.uri) ?? recordHref(record))}">
      <span class="record-primary">
        <span class="record-title">${escapeHtml(recordTitle(record))}</span>
        ${supplement.length ? `<span class="record-secondary">${escapeHtml(supplement.join(' · '))}</span>` : ''}
        ${summary ? `<span class="record-secondary">${escapeHtml(summary)}</span>` : ''}
      </span>
      ${airDate ? `<time datetime="${escapeHtml(airDate)}">${escapeHtml(airDate)}</time>` : ''}
      <span class="row-arrow" aria-hidden="true">›</span>
    </a></li>`;
  }).join('')}</ul>`;
}

function groupedEpisodes(records, catalog, matches, headingTag, collapse = false) {
  const seasons = [];
  const episodes = [];
  for (const record of records) {
    if (record.kind === 'episode') {
      if (matches.has(record)) episodes.push(record);
      continue;
    }
    const seasonEpisodes = (catalog.children.get(record.uri) ?? []).filter(episode => matches.has(episode));
    if (matches.has(record) || seasonEpisodes.length) {
      seasons.push(`<div class="season-group">
        <${headingTag}>${recordLink(record, catalog.paths)}</${headingTag}>
        ${collapse && seasonEpisodes.length
          ? catalog.paths?.has(record.uri)
            ? `<p>${seasonEpisodes.length} episodes</p>`
            : `<details class="season-episodes"><summary>${seasonEpisodes.length} episodes</summary>${recordList(seasonEpisodes, catalog)}</details>`
          : recordList(seasonEpisodes, catalog)}
      </div>`);
    }
  }
  if (episodes.length) {
    episodes.sort((left, right) => collator.compare(left.value.airDate ?? '', right.value.airDate ?? '') || recordOrder(left, right));
    seasons.push(`<div class="season-group"><${headingTag}>Episodes and specials outside numbered seasons</${headingTag}>${
      collapse ? `<details class="season-episodes"><summary>${episodes.length} releases</summary>${recordList(episodes, catalog)}</details>`
        : recordList(episodes, catalog)}</div>`);
  }
  return seasons.join('');
}

function showHierarchy(catalog, matches, collapse) {
  const shows = catalog.byKind.series.map(series => {
    const contents = groupedEpisodes(catalog.children.get(series.uri) ?? [], catalog, matches, 'h4', collapse);
    if (!matches.has(series) && !contents) return '';
    const summary = description(series);
    return `<section class="show-card">
      <div class="show-title"><h3>${recordLink(series, catalog.paths)}</h3>${summary ? `<p>${escapeHtml(summary)}</p>` : ''}</div>
      ${contents ? `<div class="show-seasons">${contents}</div>` : ''}
    </section>`;
  }).join('');
  const ungrouped = groupedEpisodes(catalog.ungrouped, catalog, matches, 'h4');
  return shows + (ungrouped ? `<section class="additional-results"><h3>Other seasons and episodes</h3>${ungrouped}</section>` : '');
}

function searchResults(catalog, selected, query, matches, page) {
  if (selected === 'season' || selected === 'episode') {
    const selectedMatches = new Set(catalog.byKind[selected].filter(record => matches.has(record)));
    return showHierarchy(catalog, selectedMatches, !query && selected === 'episode' && selectedMatches.size > 60);
  }
  if (selected) {
    const records = catalog.byKind[selected].filter(record => matches.has(record));
    const pageSize = 60;
    const last = Math.max(1, Math.ceil(records.length / pageSize));
    const current = Number.isSafeInteger(page) ? Math.min(Math.max(1, page), last) : 1;
    const list = recordList(records.slice((current - 1) * pageSize, current * pageSize), catalog, { context: true });
    if (last === 1) return list;
    const links = [
      current > 1 ? `<a rel="prev" href="${escapeHtml(catalogHref(selected, query, current - 1))}">Previous page</a>` : '',
      `<span>Page ${current} of ${last}</span>`,
      current < last ? `<a rel="next" href="${escapeHtml(catalogHref(selected, query, current + 1))}">Next page</a>` : '',
    ];
    return `${list}<nav class="filters" aria-label="Results pages">${links.join('')}</nav>`;
  }

  const shows = showHierarchy(catalog, matches, !query && catalog.byKind.episode.length > 60);
  if (!query.trim()) return shows;
  const additional = ['mapping', 'schema'].map(kind => {
    const results = recordList(catalog.byKind[kind].filter(record => matches.has(record)), catalog, { context: true });
    return results ? `<section class="additional-results"><h3>${kinds[kind].plural}</h3>${results}</section>` : '';
  }).join('');
  return shows + additional;
}

export function renderNeuromancerReview(records, did) {
  const uri = entry => `at://${did}/${entry.collection}/${entry.rkey}`;
  const series = records.find(entry => entry.collection === mediaCollections.series);
  const season = records.find(entry => entry.collection === mediaCollections.season);
  const episodes = records.filter(entry => entry.collection === mediaCollections.episode);
  const releases = new Map(neuromancerReleases.map(release => [release.episodeKey, release]));
  const linked = episodes.filter(({ record }) => record.seriesUri === uri(series) && record.seasonUri === uri(season)
    && season.record.seriesUri === uri(series)).length;
  const dates = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });
  const hash = createHash('sha256').update(JSON.stringify(records)).digest('hex');

  function row(entry, label) {
    const { rkey, record } = entry;
    const release = releases.get(rkey);
    const date = record.airDate;
    const timing = date ? `<time datetime="${escapeHtml(date)}">${dates.format(new Date(date))}</time>` : 'Date pending';
    return `<details class="review-row" id="${escapeHtml(rkey)}">
      <summary><span class="review-type${release ? ' review-slot' : ''}">${escapeHtml(label)}</span><strong>${escapeHtml(record.title)}</strong>
        <span>${release ? timing : ''}</span><code>${escapeHtml(rkey)}</code></summary>
      <div class="review-fields">
        <dl class="metadata">
          <div><dt>Proposed AT URI</dt><dd><code>${escapeHtml(uri(entry))}</code></dd></div>
          ${record.seriesUri ? `<div><dt>Series</dt><dd><code>${escapeHtml(record.seriesUri)}</code></dd></div>` : ''}
          ${record.seasonUri ? `<div><dt>Season</dt><dd><code>${escapeHtml(record.seasonUri)}</code></dd></div>` : ''}
        </dl>
        ${release ? `<a href="${escapeHtml(release.sharePath)}">Open the shared episode page</a>` : ''}
        <details class="payload"><summary>Exact JSON for ${escapeHtml(record.title)}</summary>
          <pre><code>${escapeHtml(JSON.stringify(entry, null, 2))}</code></pre></details>
      </div>
    </details>`;
  }

  return page('Review Neuromancer records', `
    <div class="intro"><div class="shell intro-grid">
      <div><p class="record-kind">Catalog review · Read only</p>
        <h1>${escapeHtml(series.record.title)}</h1>
        <p>${records.length} proposed records for ${escapeHtml(season.record.title)}. Check the titles and air dates against
          <a href="${escapeHtml(neuromancerSource)}">Apple’s announcement</a>. Episode titles and numbers are provisional.</p>
      </div>
      <div class="publisher">
        <strong>${linked} of ${episodes.length} episodes link to the series and season</strong>
        <p>This page checks the proposal only. It can’t publish records or confirm what’s live.</p>
        <div class="event-links"><a href="#episodes">Jump to episodes</a><a href="/api/catalog?scope=neuromancer">View JSON</a></div>
      </div>
    </div></div>
    <div class="shell catalog-body review">
      <h2>Series and season</h2>
      <p>Expand any row to inspect its proposed address, parent links and exact JSON.</p>
      ${row(series, 'Series')}${row(season, 'Season')}
      <h2 id="episodes">Episodes</h2>
      <p>Each record key stays with its original slot, even if the title, number or date changes.</p>
      ${episodes.map(entry => row(entry, 'Slot ' + releases.get(entry.rkey).slot)).join('')}
      <dl class="metadata">
        <div><dt>Publisher DID</dt><dd><code>${escapeHtml(did)}</code></dd></div>
        <div><dt>Manifest SHA-256 for comparison with the dry run</dt><dd><code>${hash}</code></dd></div>
      </dl>
    </div>`);
}

export function renderCatalogPage({ snapshot, kind = '', query = '', page: requestedPage = 1, showNavigation = false, paths, showReview = false }) {
  const selected = Object.hasOwn(kinds, kind) ? kind : '';
  const catalog = organize(snapshot.records, paths);
  const matches = matchingRecords(snapshot.records, query, catalog);
  const results = searchResults(catalog, selected, query, matches, requestedPage);
  const heading = query.trim() ? 'Search results' : selected ? kinds[selected].plural : 'Browse shows';
  const empty = query.trim() ? 'No matching records.' : selected ? `No published ${kinds[selected].plural.toLowerCase()}.` : 'No published shows.';

  return page('Media catalog', `
    <div class="intro"><div class="shell intro-grid">
      <div>
        <h1>Media catalog</h1>
        <p>Browse the shows, episodes, mapping claims, and Lexicon schemas published on AT Protocol.</p>
        ${showNavigation ? '<p><a href="/catalog/franchises">Browse franchises and shows</a></p>' : ''}
        ${showReview ? '<p><a href="/catalog/review/neuromancer">Review the proposed Neuromancer records</a></p>' : ''}
        ${catalog.byKind.series.some(({ rkey }) => rkey === 'doctor-who-1963') ? '<p>Doctor Who catalog data adapted from <a href="https://www.tvmaze.com/api">TVmaze</a> under <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>. <a href="https://github.com/danhon/atproto-media/tree/v0.1.0-alpha.5/data/doctor-who">Coverage and sources</a></p>' : ''}
        ${catalog.byKind.series.some(({ rkey }) => rkey === 'star-trek-original-series') ? '<p>Star Trek television data adapted from <a href="https://www.tvmaze.com/api">TVmaze</a> under <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>. <a href="https://github.com/danhon/atproto-media/tree/v0.1.0-alpha.6/data/star-trek">Coverage and sources</a></p>' : ''}
      </div>
      ${publisher(snapshot)}
    </div></div>
    <div class="shell catalog-body">
      ${filters(catalog, selected, query, snapshot.records.length)}
      <section class="results" aria-labelledby="results-heading">
        <h2 id="results-heading">${heading}</h2>
        ${results || `<p class="empty">${empty}${query.trim() ? ` <a href="${escapeHtml(catalogHref(selected))}">Clear search</a>` : ''}</p>`}
      </section>
    </div>`);
}

function pdsRecordUrl(snapshot, record) {
  const origin = httpsUrl(snapshot.origin);
  const address = parsePublicRecordUri(record.uri);
  if (!origin || !address || address.did !== snapshot.did || address.rkey !== record.rkey) return null;
  const url = new URL('/xrpc/com.atproto.repo.getRecord', origin);
  url.search = new URLSearchParams({ repo: address.did, collection: address.collection, rkey: address.rkey });
  return url.href;
}

function recordMetadata(snapshot, record) {
  const pdsUrl = pdsRecordUrl(snapshot, record);
  const revision = typeof snapshot.revision === 'string' ? snapshot.revision : snapshot.revision?.rev;
  return `<section class="provenance" aria-labelledby="provenance-heading">
    <h2 id="provenance-heading">Published record</h2>
    ${pdsUrl ? `<p><a class="action" href="${escapeHtml(pdsUrl)}" rel="noreferrer">Read JSON on publisher’s PDS <span aria-hidden="true">↗</span></a></p>` : ''}
    <dl class="metadata">
      <div><dt>AT URI</dt><dd><code>${escapeHtml(record.uri)}</code></dd></div>
      <div><dt>CID</dt><dd><code>${escapeHtml(record.cid)}</code></dd></div>
      <div><dt>Record key</dt><dd><code>${escapeHtml(record.rkey)}</code></dd></div>
      <div><dt>Publisher DID</dt><dd><code>${escapeHtml(snapshot.did)}</code></dd></div>
      ${revision ? `<div><dt>Repository revision</dt><dd><code>${escapeHtml(revision)}</code></dd></div>` : ''}
    </dl>
  </section>`;
}

function recordFacts({ kind, value }) {
  const facts = [];
  if (kind === 'season' && Number.isInteger(value.number)) facts.push(['Season number', value.number]);
  if (kind === 'episode') {
    if (Number.isInteger(value.seasonNumber)) facts.push(['Season number', value.seasonNumber]);
    if (Number.isInteger(value.episodeNumber)) facts.push(['Episode number', value.episodeNumber]);
    if (value.airDate) facts.push(['Air date', value.airDate]);
  }
  if (kind === 'mapping') {
    facts.push(['Source', value.source], ['External identifier', value.externalId], ['External URL', value.url, httpsUrl(value.url)?.href]);
  }
  if (kind === 'schema') {
    facts.push(['Lexicon format', value.lexicon], ['NSID', value.id]);
  }
  return facts.length ? `<dl class="facts">${facts.map(([label, value, href]) => `<div><dt>${label}</dt>
    <dd>${href ? `<a href="${escapeHtml(href)}" rel="nofollow noreferrer">${escapeHtml(value)}</a>` : escapeHtml(value)}</dd>
  </div>`).join('')}</dl>` : '';
}

function recordRelationships(record, catalog, records) {
  const related = catalog.children.get(record.uri) ?? [];
  if (record.kind === 'series') {
    const contents = groupedEpisodes(related, catalog, new Set(records), 'h3', related.length > 20);
    return contents ? `<section class="related"><h2>Seasons and episodes</h2><div class="show-seasons">${contents}</div></section>` : '';
  }
  if (!related.length) return '';
  const heading = record.kind === 'season' ? 'Episodes' : 'Mapping claims';
  return `<section class="related"><h2>${heading}</h2>${recordList(related, catalog)}</section>`;
}

export function renderCatalogRecord({ snapshot, record, episodeUrl, episodeLabel = 'Episode discussion', programmeLinks = [], paths }) {
  const catalog = organize(snapshot.records, paths);
  const title = recordTitle(record);
  const kind = kinds[record.kind];
  const relatedParents = parents(record, catalog);
  const summary = description(record);
  return page(title, `
    <div class="intro"><div class="shell">
      <nav class="breadcrumbs" aria-label="Breadcrumb">
        <a href="/catalog">Catalog</a><span aria-hidden="true">/</span><a href="${catalogHref(record.kind)}">${kind.plural}</a>
      </nav>
      <p class="record-kind">${kind.label}</p>
      <h1${record.kind === 'schema' ? ' class="nsid"' : ''}>${escapeHtml(title)}</h1>
      ${relatedParents.length ? `<p class="parent-links">${relatedParents.map(parent => recordLink(parent, paths)).join(' <span aria-hidden="true">/</span> ')}</p>` : ''}
      ${summary ? `<p>${escapeHtml(summary)}</p>` : ''}
      ${episodeUrl ? `<p><a class="action" href="${escapeHtml(episodeUrl)}">${escapeHtml(episodeLabel)}</a></p>` : ''}
    </div></div>
    <div class="shell detail-grid">
      <div class="detail-content">
        ${recordFacts(record)}
        ${programmeLinks.length ? `<section class="related"><h2>BBC programme links</h2><ul class="record-list">${programmeLinks
          .map(({ label, url }) => `<li><a class="record-link" href="${escapeHtml(url)}" rel="noreferrer">${escapeHtml(label)}</a></li>`)
          .join('')}</ul></section>` : ''}
        ${recordRelationships(record, catalog, snapshot.records)}
        <details class="payload">
          <summary>Record value</summary>
          <pre tabindex="0"><code>${escapeHtml(JSON.stringify(record.value, null, 2))}</code></pre>
        </details>
      </div>
      ${recordMetadata(snapshot, record)}
    </div>`);
}

export function renderCatalogUnavailable() {
  return page('Catalog unavailable', `
    <div class="intro"><div class="shell">
      <h1>Catalog unavailable</h1>
      <p>The publisher’s catalog could not be verified. <a href="/catalog">Try again</a>.</p>
    </div></div>`);
}
