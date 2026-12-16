import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import test from 'node:test';
import timers from 'node:timers/promises';
import { checkClub, verifyDeployment } from '../scripts/check-live-episode.mjs';
import { pilotClubPath } from '../src/club-address.mjs';
import { clubEpisodeEvents, neuromancerReleases } from '../src/episode-events.mjs';
import { mediaCollections } from '../src/record-contract.mjs';

test('TV Club deploys independently of PoC crawlers and still requires shared services', async t => {
  const media = 'https://media.example';
  const club = 'https://club.example';
  const catalogDid = 'did:plc:' + 'a'.repeat(24);
  const root = '/clubs/c-' + 'a'.repeat(32);
  const origins = [media, club];
  const env = { EXPECTED_CLUB_PATH: root, EXPECTED_CLUB_STATE: 'published' };
  const events = clubEpisodeEvents({ origin: media, catalogDid });
  const waits = [];
  t.mock.method(timers, 'setTimeout', async ms => { waits.push(ms); });
  let coldReads = 0;
  const { publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const key = { ...publicKey.export({ format: 'jwk' }), kid: 'test' };
  let signingKey = key;
  const callbacks = [club + '/account/oauth/callback'];
  const visited = [];
  let mediaSha = 'abcdef0';
  const redirect = location => Response.redirect(location, 302);
  const html = body => new Response(body, { headers: { 'content-type': 'text/html' } });
  t.mock.method(globalThis, 'fetch', async url => {
    const { origin, pathname } = new URL(url);
    visited.push(url);
    if (pathname === '/api/healthz') return Response.json({ status: 'ok', version: 'test', sha: origin === media ? mediaSha : 'abcdef0' });
    if (pathname === '/clubs/neuromancer') return redirect(club + pilotClubPath);
    if (origin === media) return new Response(null, { status: 503 });
    if (pathname === '/account/oauth-client-metadata.json') return Response.json({
      client_id: url, jwks_uri: club + '/.well-known/jwks.json', redirect_uris: callbacks,
      token_endpoint_auth_method: 'private_key_jwt', token_endpoint_auth_signing_alg: 'ES256', dpop_bound_access_tokens: true,
      scope: 'atproto',
    });
    if (pathname === '/.well-known/jwks.json') return Response.json({ keys: [signingKey] });
    if (pathname === pilotClubPath + '/events.json') {
      const feed = coldReads > 0 ? events.map(event => ({ ...event, episodeUri: null })) : events;
      if (coldReads > 0) coldReads--;
      return Response.json({ events: feed });
    }
    if (pathname === '/clubs/start') return redirect(club + root + '/setup');
    if (pathname === root + '/setup') return redirect(club + root);
    return html(`<a href="${pathname}/events.json">Calendar</a><a href="/clubs/start">Start</a>`);
  });
  async function failures(args, options = env) {
    visited.length = 0;
    const results = await verifyDeployment(args, options);
    return results.filter(row => row.status === 'rejected').map(row => row.name);
  }
  const strict = { ...env, EXPECTED_CATALOG_DID: catalogDid };
  async function calendar(options, cold = 0) {
    waits.length = 0;
    visited.length = 0;
    coldReads = cold;
    const results = await verifyDeployment(origins, options);
    assert.equal(visited.filter(url => url.endsWith('/events.json')).length, waits.length + 1);
    return results.find(row => row.name === 'Shared · Neuromancer calendar');
  }
  for (const [index, event] of events.entries()) {
    event.episodeUri = `at://${catalogDid}/${mediaCollections.episode}/${neuromancerReleases[index].episodeKey}`;
  }
  assert.deepEqual(await failures(['--tv-club', ...origins]), []);
  assert.deepEqual(waits, []);
  assert.deepEqual(visited.filter(url => url.startsWith(media)).sort(), [media + '/api/healthz', media + '/clubs/neuromancer']);
  for (const invalid of [{ x: 'a'.repeat(43), y: 'b'.repeat(43) }, { exp: 1 }, { nbf: 9e9 }, { revoked: { revoked_at: 1 } }]) {
    signingKey = { ...key, ...invalid };
    assert.deepEqual(await failures(origins), ['TV Club · account OAuth']);
  }
  signingKey = key;
  callbacks.unshift(club + '/other/oauth/callback');
  assert.deepEqual(await failures(origins), ['TV Club · account OAuth']);
  callbacks.shift();
  const pocFailures = await failures(['--poc', media]);
  assert.equal(pocFailures.length, 4);
  assert.ok(pocFailures.every(name => name.startsWith('PoC')));
  assert.ok(visited.every(url => url.startsWith(media)));
  assert.deepEqual(await failures([media]), pocFailures);
  assert.deepEqual(await failures(['--all', ...origins]), pocFailures);
  await assert.rejects(verifyDeployment(['--tv-club', media], env), /Usage/);
  await assert.rejects(verifyDeployment(['--typo'], env), /Usage/);

  const link = events[0].record.uris.find(item => item.name === 'Episode page');
  link.uri = events[0].episodePage;
  for (const options of [env, strict]) {
    assert.match((await calendar(options, 1)).value, /10\/10 catalog bindings after 2 calendar reads$/);
    assert.deepEqual(waits, [1000]);
  }
  assert.match((await calendar(env, 5)).value, /0\/10 catalog bindings after 5 calendar reads \(opening blocked\)$/);
  assert.deepEqual(waits, [1000, 3000, 5000, 6000]);
  assert.match((await calendar(strict, 5)).reason.message, /0\/10 catalog bindings after 5 calendar reads.*episode-1/);
  assert.deepEqual(waits, [1000, 3000, 5000, 6000]);
  assert.deepEqual(await failures(origins, { ...strict, EVENT_CATALOG_ORIGIN: media + ':443/' }), []);
  link.uri = events[1].episodePage;
  assert.match((await calendar(strict, 1)).reason.message, /mismatched published link/);
  assert.deepEqual(waits, []);
  link.uri = events[0].episodePage;
  const firstUri = events[0].episodeUri;
  events[0].episodeUri = null;
  assert.match((await calendar(env)).value, /9\/10 catalog bindings \(opening blocked\)$/);
  assert.deepEqual(waits, []);
  assert.match((await calendar(strict)).reason.message, /9\/10 catalog bindings.*episode-1/);
  assert.deepEqual(waits, []);
  events[0].episodeUri = firstUri;
  const other = 'did:plc:' + 'b'.repeat(24);
  const original = events[0].uri;
  events[0].uri = original.replace(catalogDid, other);
  assert.deepEqual(await failures(origins, strict), ['Shared · Neuromancer calendar']);
  events[0].uri = original;
  mediaSha = '7654321';
  assert.deepEqual(await failures(origins), ['TV Club · build']);
  mediaSha = 'abcdef0';
  events[0].episodeUri = events[1].episodeUri;
  assert.deepEqual(await failures(origins), ['Shared · Neuromancer calendar']);
});

test('the signed-out check distinguishes pending setup, its published club and a wrong-club redirect', async t => {
  const origin = 'https://club.example';
  const media = 'https://media.example';
  const root = '/clubs/c-' + 'a'.repeat(32);
  let resume;
  let startAttrs = '';
  let heading = 'Start a Neuromancer club';
  let setupDest = root + '/setup';
  let accountReturn = '/clubs/start';
  let accountInput = '<input name="handle" required>';
  let loginForm = `<form method="post" action="${root}/login"><input type="hidden" name="_csrf" value="${'1'.repeat(64)}"><button>Sign in</button></form>`;
  const visited = [];
  const redirect = (location, status = 303) => new Response(null, { status, headers: { location } });
  const html = markup => new Response(markup, { headers: { 'content-type': 'text/html' } });
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'manual');
    assert.equal(options.method ?? 'GET', 'GET');
    const target = new URL(url);
    if (target.origin === media && target.pathname === '/clubs/neuromancer') return redirect(origin + pilotClubPath);
    assert.equal(target.origin, origin);
    visited.push(target.pathname);
    switch (target.pathname) {
      case '/clubs/neuromancer': return redirect(pilotClubPath);
      case '/clubs/start': return redirect(setupDest);
      case '/account':
        assert.equal(target.searchParams.get('next'), '/clubs/start');
        return html(`<form method="post" action="/account/login"><input name="next" value="${accountReturn}" type="hidden"><input name="_csrf" value="${'1'.repeat(64)}" type="hidden">${accountInput}<button>Sign in</button></form>`);
      case root + '/setup': return resume ? redirect(resume, 302) : html(`<h1>${heading}</h1>${loginForm}`);
      case pilotClubPath: return html(`<a href="${pilotClubPath}/events.json">Events</a><a ${startAttrs} href="${origin}/clubs/start">Start</a>`);
      case root: return html(`<a href="${target.pathname}/events.json">Events</a>`);
      default: throw new Error('Unexpected path');
    }
  });

  await checkClub(media, origin, root);
  assert.equal(visited.at(-1), root + '/setup');
  startAttrs = 'hidden';
  await assert.rejects(checkClub(media, origin, root), /entry link/);
  startAttrs = 'download';
  await assert.rejects(checkClub(media, origin, root), /entry link/);
  startAttrs = '';
  await assert.rejects(checkClub(media, origin, root, 'published'), /Previously published/);
  const fullForm = loginForm;
  loginForm = fullForm.replace('method="post"', 'method="get"').replace('<button', '<button formmethod="post"');
  await checkClub(media, origin, root, 'pending');

  loginForm = fullForm.replace('<input', '<fieldset disabled><input').replace('<button', '</fieldset><button');
  await assert.rejects(checkClub(media, origin, root), /sign-in controls/);
  loginForm = fullForm.replace('<button', '<button formenctype="multipart/form-data"');
  await assert.rejects(checkClub(media, origin, root), /sign-in controls/);
  loginForm = fullForm.replace('<button', '<button form="elsewhere"');
  await assert.rejects(checkClub(media, origin, root), /sign-in controls/);
  loginForm = `<form method="post" action="${root}/login"></form>`;
  await assert.rejects(checkClub(media, origin, root), /lacks its sign-in controls/);
  loginForm = fullForm;
  heading = 'Episode 1';
  await assert.rejects(checkClub(media, origin, root), /creation screen/);
  heading = 'Start a Neuromancer club';
  loginForm = `<!-- ${loginForm} --><div data-action="${root}/login"></div><form action="${root}/login"></form>`;
  await assert.rejects(checkClub(media, origin, root), /lacks its (club sign-in form|sign-in controls)/);
  setupDest = '/clubs/c-' + 'b'.repeat(32) + '/setup';
  await assert.rejects(checkClub(media, origin, root), /designated rehearsal setup/);
  setupDest = root + '/setup';
  resume = root;
  await checkClub(media, origin, root, 'published');
  assert.equal(visited.at(-1), root);
  resume = pilotClubPath;
  await assert.rejects(checkClub(media, origin, root), /opened a different club/);
  assert.equal(visited.at(-1), root + '/setup');

  resume = undefined;
  loginForm = fullForm;
  await assert.rejects(checkClub(media, origin, root, 'pending', 'account'), /account choice/);
  setupDest = '/account?next=%2Fclubs%2Fstart';
  assert.match(await checkClub(media, origin, root, 'pending', 'account'), /Account choice/);
  for (accountInput of ['', '<input type="hidden" name="handle">', '<input name="handle" readonly>',
    '<fieldset disabled><input name="handle"></fieldset>', '<input name="handle" form="elsewhere">']) {
    await assert.rejects(checkClub(media, origin, root, 'pending', 'account'), /editable Atmosphere account field/);
  }
  accountInput = '<input name="handle" required>';
  accountReturn = root;
  await assert.rejects(checkClub(media, origin, root, 'pending', 'account'), /lost its club creation return link/);
});
