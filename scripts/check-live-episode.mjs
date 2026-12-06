import { mediaCollections, parsePublicRecordUri } from '../src/record-contract.mjs';

const pilotOrigin = 'https://media.experiments.verylittlegravitas.com';
const episodePath = '/episodes/73-yards';
const sourceUrls = {
  bbc: 'https://www.bbc.co.uk/iplayer/episode/m001zpzs/doctor-who-season-1-4-73-yards',
  imdb: 'https://www.imdb.com/title/tt28704625/',
};
const metadataPath = '/oauth-client-metadata.json';
const jwksPath = '/.well-known/jwks.json';
const facebookAgent = 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)';
const xAgent = 'Twitterbot/1.0';

function requireCheck(condition, message) {
  if (!condition) throw new Error(message);
}

function getOrigin(value) {
  const url = new URL(value);
  const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  requireCheck(url.href === `${url.origin}/` && (url.protocol === 'https:' || (loopback && url.protocol === 'http:')),
    'Use an HTTPS origin or a local HTTP origin, without a path, query, fragment, or credentials');
  return url.origin;
}

async function get(url, contentType, agent = 'atproto-media-pilot-check/1.0') {
  const response = await fetch(url, {
    redirect: 'manual', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(10_000),
    headers: { 'User-Agent': agent },
  }).catch(error => {
    throw new Error(`GET ${url}: ${error.cause?.code ?? error.message}`);
  });
  requireCheck(response.status === 200, `GET ${url}: HTTP ${response.status}`);
  const actualType = response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
  requireCheck(actualType === contentType, `GET ${url}: expected ${contentType}, received ${actualType ?? 'no Content-Type'}`);
  return response;
}

async function json(url) {
  return (await get(url, 'application/json')).json();
}

function attributes(tag) {
  return Object.fromEntries(Array.from(tag.matchAll(/\s([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g),
    ([, name, doubleQuoted, singleQuoted]) => [name.toLowerCase(), doubleQuoted ?? singleQuoted]));
}

async function checkCard(origin, agent, platform) {
  const { episode } = await json(`${origin}/api${episodePath}`);
  const canonical = `${origin}${episode?.canonicalPath ?? episodePath}`;
  const html = await (await get(canonical, 'text/html', agent)).text();
  const head = html.match(/<head\b[^>]*>([\s\S]*?)<\/head\s*>/i)?.[1] ?? '';
  const tags = Array.from(head.matchAll(/<(?:link|meta)\b(?:"[^"]*"|'[^']*'|[^'">])*>/gi), ([tag]) => attributes(tag));
  const canonicalLinks = tags.filter(tag => tag.rel === 'canonical');
  requireCheck(canonicalLinks.length === 1 && canonicalLinks[0].href === canonical, 'Expected one canonical episode URL');
  const meta = name => {
    const matches = tags.filter(tag => (tag.property ?? tag.name) === name);
    requireCheck(matches.length === 1 && matches[0].content?.trim(), `Expected one nonempty ${name}`);
    return matches[0].content;
  };

  requireCheck(meta('og:url') === canonical, 'og:url must match the canonical URL');
  requireCheck(meta('og:type') === 'website', 'Expected Open Graph website type');
  requireCheck(meta('og:image:type') === 'image/png', 'Expected PNG Open Graph image metadata');
  requireCheck(meta('og:image:width') === '1200' && meta('og:image:height') === '630', 'Expected 1200 × 630 Open Graph image metadata');
  requireCheck(meta('twitter:card') === 'summary_large_image', 'Expected a large X card');
  for (const suffix of ['title', 'description', 'image', 'image:alt']) {
    requireCheck(meta(`og:${suffix}`) === meta(`twitter:${suffix}`), `Open Graph and X ${suffix} must agree`);
  }
  const title = meta('og:title');
  requireCheck(title.includes('73 Yards') && title.includes('Doctor Who'), 'Expected episode and series titles');
  const image = `${origin}/og/73-yards.png`;
  requireCheck(meta(`${platform}:image`) === image, 'Expected the absolute 73 Yards artwork URL');
  const png = Buffer.from(await (await get(image, 'image/png', agent)).arrayBuffer());
  requireCheck(png.length >= 33 && png.subarray(0, 8).toString('hex') === '89504e470d0a1a0a'
    && png.toString('ascii', 12, 16) === 'IHDR', 'Artwork response has no PNG header');
  requireCheck(png.readUInt32BE(16) === 1200 && png.readUInt32BE(20) === 630, 'Expected 1200 × 630 artwork');
  return `${title}, ${image}`;
}

async function checkResolver(origin) {
  const { episode } = await json(`${origin}/api${episodePath}`);
  const reference = parsePublicRecordUri(episode?.uri, mediaCollections.episode);
  requireCheck(episode?.id === '73-yards' && reference?.rkey === 'doctor-who-2024-73-yards', 'Expected the published 73 Yards episode AT URI');
  const results = await Promise.all(Object.entries(sourceUrls).map(async ([source, url]) => {
    const result = await json(`${origin}/api/resolve?${new URLSearchParams({ url })}`);
    requireCheck(result.episode?.id === episode.id && result.episode?.uri === episode.uri
      && result.mapping?.episodeUri === episode.uri && result.mapping?.source === source,
    `${source} lookup did not resolve to ${episode.uri}`);
  }));
  return `${results.length} source URLs resolve to ${episode.uri}`;
}

async function checkOAuth(origin) {
  const [client, jwks] = await Promise.all([json(`${origin}${metadataPath}`), json(`${origin}${jwksPath}`)]);
  requireCheck(client.client_id === `${origin}${metadataPath}` && client.jwks_uri === `${origin}${jwksPath}`
    && Array.isArray(client.redirect_uris) && client.redirect_uris.includes(`${origin}/oauth/callback`),
  'OAuth endpoints do not match the deployed origin');
  requireCheck(client.token_endpoint_auth_method === 'private_key_jwt' && client.token_endpoint_auth_signing_alg === 'ES256'
    && client.dpop_bound_access_tokens === true, 'Expected confidential ES256 OAuth with DPoP');
  const scopes = typeof client.scope === 'string' ? client.scope.split(/\s+/) : [];
  requireCheck(scopes.includes('atproto') && scopes.includes(`repo:${mediaCollections.reply}`), 'Required identity or reaction permission is missing');
  const watchScope = scopes.find(scope => scope.startsWith(`space:${mediaCollections.watchspace}?`));
  const watch = new URLSearchParams(watchScope?.split('?')[1]);
  requireCheck(watch.get('authority') === 'self' && watch.get('skey') === 'self' && watch.get('collection') === mediaCollections.watch
    && ['read_self', 'create', 'delete'].every(action => watch.getAll('action').includes(action)) && watch.get('manage') === 'create',
  'Required Personal Space permissions are missing');
  const privateFields = ['d', 'p', 'q', 'dp', 'dq', 'qi', 'oth', 'k'];
  requireCheck(Array.isArray(jwks.keys) && jwks.keys.every(key => key && !privateFields.some(field => Object.hasOwn(key, field))),
    'JWKS keys must be public');
  requireCheck(jwks.keys.some(key => key.kty === 'EC' && key.crv === 'P-256' && key.kid
    && [key.x, key.y].every(value => typeof value === 'string' && /^[\w-]{43}$/.test(value))), 'No usable P-256 public signing key');
  return 'public metadata and JWKS, reaction and Personal Space scopes';
}

async function checkHealth(origin) {
  const { status, version, sha } = await json(`${origin}/api/healthz`);
  requireCheck(status === 'ok' && typeof version === 'string' && version.trim(), 'Health did not report ok and a version');
  return sha ? `${version} (${sha})` : version;
}

if (process.argv.includes('--help')) {
  console.log('Usage: node scripts/check-live-episode.mjs [origin]');
} else {
  try {
    requireCheck(process.argv.length <= 3, 'Usage: node scripts/check-live-episode.mjs [origin]');
    const origin = getOrigin(process.argv[2] ?? pilotOrigin);
    const checks = [
      ['Health', checkHealth(origin)],
      ['Catalog and resolver', checkResolver(origin)],
      ['OAuth readiness', checkOAuth(origin)],
      ['Facebook crawler responses', checkCard(origin, facebookAgent, 'og')],
      ['X crawler responses', checkCard(origin, xAgent, 'twitter')],
    ];
    const results = await Promise.allSettled(checks.map(([, check]) => check));
    results.forEach((result, index) => {
      const [name] = checks[index];
      if (result.status === 'fulfilled') console.log(`PASS ${name}: ${result.value}`);
      else {
        console.error(`FAIL ${name}: ${result.reason.message}`);
        process.exitCode = 1;
      }
    });
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
