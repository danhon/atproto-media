import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { mediaCollections } from './record-contract.mjs';

const titles = {
  series: 'Series',
  season: 'Season',
  episode: 'Episode',
  mapping: 'External mapping',
  numbering: 'Provider numbering',
  reply: 'Public reaction',
  watch: 'Private watch record',
  watchspace: 'Personal watch Space',
};
const catalogKinds = ['series', 'season', 'episode', 'mapping'];
const candidateKinds = ['numbering', 'reply', 'watch', 'watchspace'];
const lexicons = new Map(await Promise.all(Object.keys(titles).map(async kind => {
  const json = await readFile(new URL(`../lexicons/${kind}.json`, import.meta.url), 'utf8');
  return [kind, JSON.parse(json)];
})));

const catalogDid = 'did:web:catalog.example';
const viewerDid = 'did:web:viewer.example';
const authorDid = 'did:web:reader.example';
const seriesUri = `at://${catalogDid}/${mediaCollections.series}/signal-station`;
const seasonUri = `at://${catalogDid}/${mediaCollections.season}/signal-station-s1`;
const episodeUri = `at://${catalogDid}/${mediaCollections.episode}/first-signal`;
const watchSpaceUri = `at:space/${viewerDid}/${mediaCollections.watchspace}/self`;
const watchKey = createHash('sha256').update(episodeUri, 'utf8').digest('hex');

function escapeHtml(value) {
  const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(value).replace(/[&<>"']/g, character => entities[character]);
}

function code(value) {
  return `<code>${escapeHtml(value)}</code>`;
}

function referenceLink(kind, label = titles[kind]) {
  return `<a href="/docs/reference/${kind}">${escapeHtml(label)}</a>`;
}

const catalogKeyRule = 'Choose a stable, case-sensitive record key. Preserve it when correcting metadata.';
const notes = {
  series: {
    fields: { title: 'A nonblank display title.', description: 'A description of the series.' },
    key: catalogKeyRule,
    use: `Publish one record for the series. ${referenceLink('season', 'Season')} and ${referenceLink('episode', 'episode')} records point to its AT URI.`,
    example: { title: 'Signal Station', description: 'The crew of a remote station follows a mysterious signal.' },
    address: seriesUri,
  },
  season: {
    fields: { title: 'A nonblank display title.', number: 'The publisher’s season number.', seriesUri: `Complete DID-based AT URI of the parent ${referenceLink('series', 'series')}.` },
    key: catalogKeyRule,
    use: `An ${referenceLink('episode', 'episode')} may point to this season. Both records must reference the same series.`,
    example: { title: 'Season 1', number: 1, seriesUri },
    address: seasonUri,
  },
  episode: {
    fields: {
      title: 'A nonblank display title.', description: 'A description of the episode.',
      seriesUri: `Complete DID-based AT URI of the parent ${referenceLink('series', 'series')}.`,
      seasonUri: `Complete DID-based AT URI of the parent ${referenceLink('season', 'season')}, when present.`,
      seasonNumber: 'The publisher’s season number.', episodeNumber: 'The publisher’s episode number.',
      airDate: 'Use a valid calendar date in <code>YYYY-MM-DD</code> form.',
    },
    key: catalogKeyRule,
    use: `Use the complete DID-based AT URI as the portable episode identity. Air dates, numbers, and titles are descriptive. Verify that the referenced series and any season have the declared record types and that the season belongs to the same series. Publish ${referenceLink('mapping', 'mapping claims')} for external identifiers.`,
    example: { title: 'First Signal', seriesUri, seasonUri, seasonNumber: 1, episodeNumber: 1, airDate: '2025-02-03' },
    address: episodeUri,
  },
  mapping: {
    fields: {
      source: 'The external identifier’s provider or category.', externalId: 'An identifier within the source. For an episode-page claim, use the episode slug.',
      url: 'The HTTPS URL where the catalog can verify the source and identifier.', episodeUri: `Complete DID-based AT URI of the target ${referenceLink('episode', 'episode')}.`,
    },
    key: 'Choose a stable case-sensitive key for the claim. Apply edits and deletions by the claim record’s AT URI.',
    use: 'Attribute each claim to its repository DID. Verify the submitted HTTPS URL against its provider and identifier before trusting a match. Match episode-page claims using the URL’s origin and episode slug together. Ask for confirmation if trusted claims identify competing episodes. <a href="/docs#identity">Catalog identity and mapping guidance</a>',
    example: { source: 'episode-page', externalId: 'first-signal', url: 'https://shows.example/episodes/first-signal', episodeUri },
    address: `at://${catalogDid}/${mediaCollections.mapping}/first-signal-episode-page`,
  },
  numbering: {
    fields: {},
    key: 'Keep the key stable for a mapping and scheme when correcting a number.',
    use: 'Group matching claims by episode AT URI. Ask the viewer to choose when different providers identify different episodes. <a href="/api/catalog/numbering?series=saturday-night-live&amp;season=50&amp;episode=13">Compare SNL Season 50, Episode 13</a> on a full instance.',
    example: { seriesUri, episodeUri, mappingUri: `at://${catalogDid}/${mediaCollections.mapping}/first-signal-tvmaze`,
      provider: 'tvmaze', scheme: 'default', seasonNumber: 1, numbered: true, episodeNumber: 1 },
    address: `at://${catalogDid}/${mediaCollections.numbering}/default-first-signal-tvmaze`,
  },
  reply: {
    fields: { episode: `Complete DID-based AT URI of the ${referenceLink('episode', 'episode')} being discussed.`, text: 'The nonblank reaction text.', createdAt: 'When the author created the reaction.' },
    key: 'Choose a unique key within the author’s reaction collection.',
    use: 'Write the record to the author’s public repository using OAuth. A directory rechecks source visibility before showing any contribution or preview, honors audience restrictions and deletions, and checks a linked root post separately. <a href="/docs#discussions">Discussion discovery and visibility</a>',
    example: { episode: episodeUri, text: 'I loved the way the opening scene used silence.', createdAt: '2025-02-03T21:10:00Z' },
    address: `at://${authorDid}/${mediaCollections.reply}/first-signal-reaction`,
  },
  watch: {
    fields: { episode: `Complete DID-based AT URI of the watched ${referenceLink('episode', 'episode')}.`, watchedAt: 'When the viewer first marked the episode watched.' },
    key: 'Derive the key as lowercase hexadecimal SHA-256 of the canonical episode AT URI encoded as UTF-8.',
    use: `Store this record only in the viewer’s ${referenceLink('watchspace', 'Personal watch Space')} after confirming its address, ownership, and policy. A repeated mark preserves the first timestamp. An authenticated missing record in a confirmed Space means unwatched. Unverified Space access, mismatched data, and uncertain clears mean unavailable. <a href="/docs#watch">Private watch history guidance</a>`,
    example: { episode: episodeUri, watchedAt: '2025-02-03T21:05:00Z' },
    address: `${watchSpaceUri}/${viewerDid}/${mediaCollections.watch}/${watchKey}`,
  },
  watchspace: {
    key: 'The fixed Space key lets each viewer address one Personal watch Space of this type.',
    use: `Obtain OAuth permission and verify that the signed-in viewer owns the addressed Space and that its policy is <code>com.atproto.personalspace.policy</code>. The Personal Space policy restricts access to the viewer. Store and retrieve ${referenceLink('watch', 'watch records')} through the authorized Space client. <a href="https://atproto.com/guides/spaces-data">AT Protocol Spaces data guide</a>`,
    address: watchSpaceUri,
  },
};

function constraints(field) {
  const values = [];
  if (field.minLength === field.maxLength && field.minLength !== undefined) {
    values.push(`Exactly ${field.minLength} UTF-8 bytes`);
  } else {
    if (field.minLength !== undefined) values.push(`At least ${field.minLength} UTF-8 ${field.minLength === 1 ? 'byte' : 'bytes'}`);
    if (field.maxLength !== undefined) values.push(`At most ${field.maxLength} UTF-8 bytes`);
  }
  if (field.maxGraphemes !== undefined) values.push(`At most ${field.maxGraphemes} graphemes`);
  if (field.minimum !== undefined) values.push(`Minimum ${field.minimum}`);
  if (field.maximum !== undefined) values.push(`Maximum ${field.maximum}`);
  if (field.knownValues) values.push(`Known values (open set) ${field.knownValues.map(code).join(', ')}`);
  return values.map(value => `<li>${value}</li>`).join('');
}

function recordFields(schema, entry) {
  const { properties, required = [] } = schema.defs.main.record;
  const rows = Object.entries(properties).map(([name, field]) => {
    const description = entry.fields[name] || escapeHtml(field.description ?? '');
    const limits = constraints(field);
    const format = field.format ? `<span class="field-format">${code(field.format)}</span>` : '';
    return `<tr><th scope="row">${code(name)}</th><td>${code(field.type)}${format}</td><td>${required.includes(name) ? 'Yes' : 'No'}</td><td>${description}${limits ? `<ul class="field-constraints">${limits}</ul>` : ''}</td></tr>`;
  });
  return `<section aria-labelledby="fields">
    <h2 id="fields">Record fields</h2>
    <p>Set <code>$type</code> to ${code(schema.id)} in each record value.</p>
    <table aria-labelledby="fields"><thead><tr><th scope="col">Field</th><th scope="col">Type / format</th><th scope="col">Required</th><th scope="col">Description and constraints</th></tr></thead><tbody>${rows.join('')}</tbody></table>
  </section>`;
}

function spaceDefinition(definition) {
  const collections = definition.collections.map(id => {
    const entry = [...lexicons].find(([, schema]) => schema.id === id);
    return `<li>${entry ? referenceLink(entry[0], id) : code(id)}</li>`;
  });
  return `<section aria-labelledby="space-definition">
    <h2 id="space-definition">Space definition</h2>
    <dl class="reference-meta">
      <dt>Display title</dt><dd>${escapeHtml(definition.title)}</dd>
      <dt>Declared collections</dt><dd><ul>${collections.join('')}</ul></dd>
    </dl>
  </section>`;
}

function referenceList(kinds) {
  return `<ul class="reference-list">${kinds.map(kind => {
    const schema = lexicons.get(kind);
    return `<li>${referenceLink(kind)}<span>${escapeHtml(schema.defs.main.description ?? schema.defs.main.title)}</span></li>`;
  }).join('')}</ul>`;
}

function overview() {
  return `<section aria-labelledby="catalog-lexicons">
    <h2 id="catalog-lexicons">Network catalog</h2>
    <p>These four Lexicons make up the first network catalog publication. Use the episode AT URI to identify an episode across catalogs and discussion clients. <a href="/docs#identity">Catalog publishing guidance</a></p>
    ${referenceList(catalogKinds)}
  </section>
  <section aria-labelledby="candidate-lexicons">
    <h2 id="candidate-lexicons">Interoperability candidates</h2>
    <p>These proposals cover provider numbering, public reactions and private watch history. The numbering preview uses existing catalog records and has no network writes.</p>
    ${referenceList(candidateKinds)}
  </section>
  <section aria-labelledby="schema-conventions">
    <h2 id="schema-conventions">Schema conventions</h2>
    <p>Each Lexicon is identified by a namespaced ID (NSID). <code>lexicon: 1</code> identifies the schema language version. String length limits count UTF-8 bytes, and grapheme limits count visible text units such as a combined character or emoji. Known values are suggestions and allow additional strings. <a href="https://atproto.com/specs/lexicon">AT Protocol Lexicon specification</a></p>
    <p>Preserve compatibility as a published Lexicon evolves and assign a new NSID to an incompatible contract. <a href="https://atproto.com/guides/lexicon-style-guide">Lexicon style guide</a> · <a href="https://atproto.com/guides/publishing-lexicons">Lexicon publishing guide</a></p>
    <p>Use the JSON index for machine-readable discovery and Taproot to explore Lexicons on the network. <a href="/docs/lexicons">JSON schema index</a> · <a href="https://atproto.at/lexicons">Taproot Lexicon Explorer</a></p>
  </section>`;
}

function detail(kind, schema) {
  const entry = notes[kind];
  const definition = schema.defs.main;
  const example = entry.example ? `<pre aria-label="Example record value"><code>${escapeHtml(JSON.stringify({ $type: schema.id, ...entry.example }, null, 2))}</code></pre>` : '';
  const recordOrSpace = definition.type === 'record' ? 'Record' : 'Space';
  return `${definition.record ? recordFields(schema, entry) : spaceDefinition(definition)}
  <section aria-labelledby="record-use">
    <h2 id="record-use">Key and usage</h2>
    <p>${recordOrSpace} key rule ${code(definition.key)}. ${entry.key} <a href="https://atproto.com/specs/record-key">AT Protocol record keys</a></p>
    <p>${entry.use}</p>
  </section>
  <section aria-labelledby="record-example">
    <h2 id="record-example">${recordOrSpace} example</h2>
    <p>Fictional ${recordOrSpace.toLowerCase()} address <code class="reference-address">${escapeHtml(entry.address)}</code></p>
    ${example}
  </section>`;
}

export function renderLexiconReference({ kind = null, version }) {
  const schema = lexicons.get(kind);
  if (kind !== null && !schema) return null;

  const title = schema ? titles[kind] : 'Lexicon reference';
  const intro = schema ? schema.defs.main.description ?? 'A viewer’s private Space for watch history.' : 'Field definitions and examples for the AT Protocol records and Spaces used by ATProto Media.';
  const status = schema && (catalogKinds.includes(kind) ? 'First network catalog' : 'Interoperability candidate');
  const metadata = schema ? `<p class="reference-identifier">${code(schema.id)}</p><p class="reference-status">${status}</p>` : '';
  const navigation = schema
    ? `<a href="/docs/reference">All Lexicons</a><a href="/docs/lexicons/${escapeHtml(schema.id)}.json">Raw Lexicon JSON</a>`
    : '<a href="/docs">Interoperability docs</a><a href="/docs/lexicons">JSON schema index</a>';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)} | ATProto Media</title>
  <link rel="stylesheet" href="/docs/style.css">
  <link rel="stylesheet" href="/docs/reference.css">
</head>
<body>
  <div class="shell reference">
    <header class="intro">
      <div class="product">ATProto Media <span>${escapeHtml(version)}</span></div>
      <h1>${escapeHtml(title)}</h1>
      ${metadata}
      <p>${escapeHtml(intro)}</p>
      <nav aria-label="Lexicon reference">${navigation}</nav>
    </header>
    <main>${schema ? detail(kind, schema) : overview()}</main>
    <footer><a href="${schema ? '/docs' : '/docs/agents.md'}">${schema ? 'Interoperability docs' : 'Agent implementation guide'}</a> · <a href="https://github.com/danhon/atproto-media/tree/v0.1.0-alpha.3/lexicons">Schema source</a> · <a href="https://github.com/danhon/atproto-media/issues/24">Give Lexicon feedback</a></footer>
  </div>
</body>
</html>`;
}
