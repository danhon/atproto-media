import { mediaCollections, parsePublicRecordUri } from '../src/record-contract.mjs';
import { createPublicKey } from 'node:crypto';
import { existsSync, realpathSync } from 'node:fs';
import { clubStart, hostedClubRoot } from '../src/club-onboarding.mjs';
import { configuredEventCatalogOrigin, eventCollection, neuromancerPublicationOrigin, neuromancerReleases } from '../src/episode-events.mjs';
import timers from 'node:timers/promises';
import pkg from '../package.json' with { type: 'json' };
import { pathToFileURL } from 'node:url';

const pilotOrigin = 'https://media.experiments.verylittlegravitas.com';
const clubPilotOrigin = 'https://tvclub.verylittlegravitas.com';
// Pin the published address independently of the server's routing constants.
const pilotClubPath = '/clubs/c-bc5a907b49514fdaa3a1a2cb6a9f9b9a';
const rehearsalPath = '/clubs/c-8dc5883e3acc6ef1c41a65bcc9d4d792';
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

async function request(url, agent = 'atproto-media-pilot-check/1.0') {
  return fetch(url, {
    redirect: 'manual', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(10_000),
    headers: { 'User-Agent': agent },
  }).catch(error => {
    throw new Error(`GET ${url}: ${error.cause?.code ?? error.message}`);
  });
}

function mediaType(response) {
  return response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
}

async function get(url, contentType, agent) {
  const response = await request(url, agent);
  requireCheck(response.status === 200, `GET ${url}: HTTP ${response.status}`);
  const actualType = mediaType(response);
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

function usableSigningKey(key) {
  const now = Date.now() / 1000;
  if (key.revoked != null
    || (key.exp !== undefined && (!Number.isInteger(key.exp) || now >= key.exp))
    || (key.nbf !== undefined && (!Number.isInteger(key.nbf) || now < key.nbf))) return false;
  if (key.kty !== 'EC' || key.crv !== 'P-256' || typeof key.kid !== 'string' || !key.kid.trim()
    || (key.alg !== undefined && key.alg !== 'ES256') || (key.use !== undefined && key.use !== 'sig')
    || (key.key_ops !== undefined && !(Array.isArray(key.key_ops) && key.key_ops.includes('verify')))
    || ![key.x, key.y].every(value => typeof value === 'string' && /^[\w-]{43}$/.test(value))) return false;
  try {
    createPublicKey({ key, format: 'jwk' });
    return true;
  } catch {
    return false;
  }
}

async function checkOAuth(origin, prefix) {
  const clientUrl = origin + prefix + metadataPath;
  const [client, jwks] = await Promise.all([json(clientUrl), json(origin + jwksPath)]);
  requireCheck(client.client_id === clientUrl && client.jwks_uri === origin + jwksPath
    && Array.isArray(client.redirect_uris) && client.redirect_uris.length === 1
    && client.redirect_uris[0] === `${origin}${prefix}/oauth/callback`,
  'OAuth endpoints do not match the deployed origin');
  requireCheck(client.token_endpoint_auth_method === 'private_key_jwt' && client.token_endpoint_auth_signing_alg === 'ES256'
    && client.dpop_bound_access_tokens === true, 'Expected confidential ES256 OAuth with DPoP');
  const privateFields = ['d', 'p', 'q', 'dp', 'dq', 'qi', 'oth', 'k'];
  requireCheck(Array.isArray(jwks.keys) && jwks.keys.every(key => key && !privateFields.some(field => Object.hasOwn(key, field))),
    'JWKS keys must be public');
  requireCheck(jwks.keys.some(usableSigningKey), 'No usable P-256 public signing key');
  if (prefix === '/account') {
    requireCheck(client.scope === 'atproto', 'TV Club account sign-in requires only the identity scope');
    return 'account callback, identity scope and public signing key';
  }
  const scopes = typeof client.scope === 'string' ? client.scope.split(/\s+/) : [];
  requireCheck(scopes.includes('atproto') && scopes.includes(`repo:${mediaCollections.reply}`), 'Required identity or reaction permission is missing');
  const watchScope = scopes.find(scope => scope.startsWith(`space:${mediaCollections.watchspace}?`));
  const watch = new URLSearchParams(watchScope?.split('?')[1]);
  requireCheck(watch.get('authority') === 'self' && watch.get('skey') === 'self' && watch.get('collection') === mediaCollections.watch
    && ['read_self', 'create', 'delete'].every(action => watch.getAll('action').includes(action)) && watch.get('manage') === 'create',
  'Required Personal Space permissions are missing');
  return 'public metadata and JWKS, reaction and Personal Space scopes';
}

function sameRevision(left, right) {
  return [left, right].every(sha => /^[a-f0-9]{7,40}$/.test(sha ?? '')) && (left.startsWith(right) || right.startsWith(left));
}

function buildLabel({ version, sha }) {
  return sha ? `${version} (${sha})` : version;
}

async function checkHealth(origin, expectedSha, requireRevision = false) {
  const { status, version, sha } = await json(`${origin}/api/healthz`);
  requireCheck(status === 'ok' && typeof version === 'string' && version.trim(), 'Health did not report ok and a version');
  if (requireRevision || expectedSha) requireCheck(/^[a-f0-9]{7,40}$/.test(sha ?? ''), `Unverified Git revision at ${origin}`);
  if (expectedSha !== undefined) {
    requireCheck(sameRevision(sha, expectedSha) && version === pkg.version, `${origin}: expected ${pkg.version} (${expectedSha}), got ${version} (${sha})`);
  }
  return { version, sha };
}

const getRedirects = new Set([301, 302, 303, 307, 308]);

async function clubRedirect(origin, path, destinationOrigin = origin) {
  const response = await request(origin + path);
  const location = response.headers.get('location');
  requireCheck(getRedirects.has(response.status) && location, `Expected a club redirect at ${path}`);
  const dest = new URL(location, origin + path);
  requireCheck(dest.href === destinationOrigin + dest.pathname + dest.search, `Unexpected club destination from ${path}`);
  return dest.pathname + dest.search;
}

async function pageDocument(html, url) {
  const { JSDOM } = await import('jsdom');
  return new JSDOM(html, { url }).window.document;
}

function entryLink(doc, url) {
  return [...doc.links].find(link => link.href === url && !link.hasAttribute('download') && !link.closest('[hidden], [inert]'));
}

async function checkLanding(origin, root) {
  const response = await get(origin + root, 'text/html');
  const doc = await pageDocument(await response.text(), origin + root);
  requireCheck(entryLink(doc, origin + root + '/events.json'), 'The club page lacks its release calendar link');
  return doc;
}

function checkLoginForm(doc, loginUrl, returnPath) {
  const login = [...doc.forms].find(form => form.action === loginUrl && !form.closest('[hidden], [inert]'));
  requireCheck(login, 'Signed-out setup lacks its club sign-in form');
  const fields = new doc.defaultView.FormData(login);
  const canSubmit = [...login.elements].some(control => control.type === 'submit' && !control.matches(':disabled')
    && !control.closest('[hidden], [inert]')
    && (control.getAttribute('formenctype') ?? login.enctype).toLowerCase() === 'application/x-www-form-urlencoded'
    && (control.getAttribute('formmethod') ?? login.method).toLowerCase() === 'post'
    && new URL(control.getAttribute('formaction') ?? login.action, doc.baseURI).href === loginUrl);
  requireCheck(/^[a-f0-9]{64}$/.test(fields.get('_csrf') ?? '') && canSubmit, 'Signed-out setup lacks its sign-in controls');
  if (returnPath) {
    requireCheck(fields.get('next') === returnPath, 'Account form lost its club creation return link');
    const handle = login.elements.namedItem('handle');
    requireCheck(handle instanceof doc.defaultView.HTMLInputElement && handle.name === 'handle'
      && ['text', 'search'].includes(handle.type) && !handle.readOnly && !handle.matches(':disabled')
      && !handle.closest('[hidden], [inert]'), 'Account sign-in form lacks an editable Atmosphere account field');
  }
}

export async function checkClub(mediaOrigin, origin, root, expectedState, expectedStart) {
  requireCheck(expectedState === undefined || ['published', 'pending'].includes(expectedState), 'Expected rehearsal state must be pending or published');
  requireCheck(expectedStart === undefined || expectedStart === 'account', 'Expected club start mode must be account');
  requireCheck(root && hostedClubRoot(root) === root && root !== pilotClubPath, 'Expected a distinct permanent rehearsal club path');
  const mediaPilot = await clubRedirect(mediaOrigin, '/clubs/neuromancer', origin);
  requireCheck(mediaPilot === pilotClubPath, 'The media club link opened a different club');
  const pilot = await clubRedirect(origin, '/clubs/neuromancer');
  requireCheck(pilot === pilotClubPath, 'The original club link opened a different club');
  const landing = await checkLanding(origin, pilot);
  const start = entryLink(landing, origin + clubStart);
  requireCheck(start, 'The original club page lacks its rehearsal entry link');
  const startDestination = await clubRedirect(origin, clubStart);
  const accountStart = '/account?' + new URLSearchParams({ next: clubStart });
  const choosesAccount = startDestination === accountStart;
  if (choosesAccount) {
    const login = await get(origin + accountStart, 'text/html');
    const account = await pageDocument(await login.text(), origin + accountStart);
    checkLoginForm(account, origin + '/account/login', clubStart);
  } else {
    requireCheck(expectedStart !== 'account', 'Start did not open the account choice for enrolled hosts');
    requireCheck(startDestination === root + '/setup', 'Start did not open the designated rehearsal setup');
  }
  const setup = root + '/setup';
  const response = await request(origin + setup);
  if (getRedirects.has(response.status)) {
    requireCheck(expectedState !== 'pending', 'Expected a pending rehearsal');
    const location = response.headers.get('location');
    requireCheck(location && new URL(location, origin + setup).href === origin + root, 'Published setup opened a different club');
    await checkLanding(origin, root);
    return choosesAccount ? 'Account choice and previously published rehearsal club open signed out'
      : 'Original club and published rehearsal club open signed out';
  }
  requireCheck(expectedState !== 'published', 'Previously published rehearsal did not reopen');
  requireCheck(response.status === 200 && mediaType(response) === 'text/html', 'Expected the rehearsal setup page');
  const doc = await pageDocument(await response.text(), origin + setup);
  // Distinguish setup from the discussion page, which posts to the same login route.
  requireCheck(doc.querySelector('h1')?.textContent.trim() === 'Start a Neuromancer club', 'Expected the Neuromancer creation screen');
  checkLoginForm(doc, origin + root + '/login');
  return choosesAccount ? 'Account choice and designated rehearsal form open signed out'
    : 'Original club and rehearsal sign-in form open signed out';
}

function checkReleaseLinks(events, mediaOrigin, eventOrigin, expectedDid) {
  requireCheck(Array.isArray(events) && events.length === neuromancerReleases.length, 'Expected ten Neuromancer releases');
  const unbound = [];
  for (const { sharePath, path, rkey, episodeKey } of neuromancerReleases) {
    const event = events.find(item => item.episodePage === mediaOrigin + sharePath);
    const record = parsePublicRecordUri(event?.uri, eventCollection);
    requireCheck(record?.rkey === rkey && (expectedDid === undefined || record.did === expectedDid),
      `Missing or mismatched event for ${sharePath}`);
    const published = neuromancerPublicationOrigin(record.did, mediaOrigin, eventOrigin);
    const links = event.record?.uris?.filter(link => link.name === 'Episode page');
    requireCheck(links?.length === 1 && [published + path, published + sharePath].includes(links[0].uri),
      `Missing or mismatched published link for ${sharePath}`);
    // Before publication, reserved pages exist without a verified catalog episode.
    if (event.episodeUri === null) {
      unbound.push(sharePath);
      continue;
    }
    const episode = parsePublicRecordUri(event.episodeUri, mediaCollections.episode);
    requireCheck(episode?.rkey === episodeKey && episode.did === record.did,
      `Missing or mismatched catalog episode for ${sharePath}`);
  }
  return unbound;
}

async function checkReleases(mediaOrigin, clubOrigin, { EXPECTED_CATALOG_DID: expectedDid, EVENT_CATALOG_ORIGIN }) {
  const eventOrigin = configuredEventCatalogOrigin(EVENT_CATALOG_ORIGIN);
  const url = clubOrigin + pilotClubPath + '/events.json';
  // A cold AppView can return ten unbound slots after 1s while its 15s refresh
  // continues. Retry only that case, validating every response in both modes.
  const total = neuromancerReleases.length;
  let unbound;
  let reads = 0;
  for (const wait of [0, 1000, 3000, 5000, 6000]) {
    if (wait) await timers.setTimeout(wait);
    const { events } = await json(url);
    reads++;
    unbound = checkReleaseLinks(events, mediaOrigin, eventOrigin, expectedDid);
    if (unbound.length < total) break;
  }
  const summary = `${total} release links, ${total - unbound.length}/${total} catalog bindings`
    + (reads > 1 ? ` after ${reads} calendar reads` : '');
  if (!unbound.length) return summary;
  requireCheck(expectedDid === undefined, `${summary}. Missing catalog episode for ${unbound[0]}`);
  return `${summary} (opening blocked)`;
}

const usage = 'Usage: node scripts/check-live-episode.mjs [--tv-club|--poc|--all] [media-origin [club-origin]]';

export async function verifyDeployment(args, env = process.env) {
  const explicit = args[0]?.startsWith('--');
  const origins = explicit ? args.slice(1) : args;
  // Preserve the single-origin invocation used by the public conformance guide.
  const scope = explicit ? args[0] : origins.length === 1 ? '--poc' : '--tv-club';
  requireCheck(['--tv-club', '--poc', '--all'].includes(scope), usage);
  requireCheck(origins.length === 0 || origins.length === (scope === '--poc' ? 1 : 2), usage);
  const origin = getOrigin(origins[0] ?? pilotOrigin);
  const clubOrigin = scope === '--poc' ? null : getOrigin(origins[1] ?? clubPilotOrigin);
  const mediaHealth = checkHealth(origin, env.EXPECTED_GIT_SHA, Boolean(clubOrigin));
  const checks = [['Shared · media build', mediaHealth.then(buildLabel)]];
  if (clubOrigin) {
    checks.push(
      ['TV Club · build', Promise.all([mediaHealth, checkHealth(clubOrigin, env.EXPECTED_GIT_SHA, true)]).then(([media, club]) => {
        requireCheck(club.version === media.version && sameRevision(club.sha, media.sha), 'TV Club and media report different builds');
        return buildLabel(club);
      })],
      ['TV Club · account OAuth', checkOAuth(clubOrigin, '/account')],
      ['TV Club · signed-out links', checkClub(origin, clubOrigin, env.EXPECTED_CLUB_PATH ?? rehearsalPath,
        env.EXPECTED_CLUB_STATE, env.EXPECTED_CLUB_START)],
      ['Shared · Neuromancer calendar', checkReleases(origin, clubOrigin, env)],
    );
  }
  if (scope !== '--tv-club') {
    checks.push(
      ['PoC · catalog and resolver', checkResolver(origin)],
      ['PoC · OAuth', checkOAuth(origin, '')],
      ['PoC · Facebook crawler', checkCard(origin, facebookAgent, 'og')],
      ['PoC · X crawler', checkCard(origin, xAgent, 'twitter')],
    );
  }
  const results = await Promise.allSettled(checks.map(([, check]) => check));
  return results.map((result, index) => ({ name: checks[index][0], ...result }));
}

async function main() {
  if (process.argv.includes('--help')) return console.log(usage);
  try {
    const results = await verifyDeployment(process.argv.slice(2));
    for (const result of results) {
      if (result.status === 'fulfilled') console.log(`PASS ${result.name}: ${result.value}`);
      else {
        console.error(`FAIL ${result.name}: ${result.reason.message}`);
        process.exitCode = 1;
      }
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

if (process.argv[1] && existsSync(process.argv[1]) && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) await main();
