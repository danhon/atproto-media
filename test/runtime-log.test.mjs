import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Writable } from 'node:stream';
import test from 'node:test';
import { createBlueskyDirectory } from '../src/bluesky-directory.mjs';
import { clubWriteFailure, createClubSpace } from '../src/club-space.mjs';
import { ClubAccountMismatch } from '../src/atproto.mjs';
import { createMappingDirectory } from '../src/mapping-directory.mjs';
import { createAppLog } from '../src/app-log.mjs';
import { pilotClubPath } from '../src/club-address.mjs';
import { createEpisodeServer } from '../src/server.mjs';
import { openStore } from '../src/store.mjs';

async function fixture(t, options) {
  const directory = await mkdtemp(join(tmpdir(), 'tvclub-log-'));
  const file = join(directory, 'app.log');
  let consoleText = '';
  const stdout = new Writable({ write(chunk, _encoding, done) { consoleText += chunk; done(); } });
  const log = createAppLog({ level: 'DEBUG', stdout, file });
  const store = openStore(':memory:');
  const origin = 'http://127.0.0.1';
  const server = createEpisodeServer({ origin, store, log, ...options });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = origin + ':' + server.address().port;
  let closed = false;
  async function stop() {
    if (closed) return;
    closed = true;
    await new Promise(resolve => server.close(resolve));
    await log.close();
    store.close();
  }
  t.after(async () => { await stop(); await rm(directory, { recursive: true, force: true }); });
  return { address, origin, store, server,
    async capture(secrets) {
      await stop();
      const jsonl = await readFile(file, 'utf8');
      for (const value of secrets) {
        assert.equal(consoleText.includes(value), false, 'sensitive input in console');
        assert.equal(jsonl.includes(value), false, 'sensitive input in file');
      }
      return jsonl.trimEnd().split('\n').map(line => JSON.parse(line));
    },
  };
}

test('records each finished or aborted request once and aggregates successful probes and picker reads', async t => {
  const entered = Promise.withResolvers();
  const release = Promise.withResolvers();
  let reads = 0;
  const secret = 'private-sentinel-not-a-route';
  const site = await fixture(t, {
    clubSpace: { oauth: {} }, fetchImpl: async () => Response.json({ actors: [] }),
    catalogBrowser: { async current() {
      if (++reads === 1) throw Object.assign(new Error(secret), { name: secret });
      entered.resolve();
      await release.promise;
      return null;
    } },
  });
  async function visit(path, status, options) {
    const response = await fetch(site.address + path, options);
    assert.equal(response.status, status);
    await response.arrayBuffer();
  }
  await visit('/api/healthz?' + secret, 200);
  await visit('/style.css', 200);
  await visit('/api/actors/typeahead?q=' + secret, 200);
  await visit('/api/resolve?url=' + secret, 404);
  await visit('/' + secret, 404, { headers: { authorization: 'Bearer ' + secret } });
  await visit('/catalog', 502);
  const disconnected = Promise.withResolvers();
  site.server.once('request', (_req, res) => res.once('close', disconnected.resolve));
  const aborted = request(site.address + '/catalog?q=' + secret);
  aborted.on('error', () => {});
  aborted.end();
  await entered.promise;
  aborted.destroy();
  await disconnected.promise;
  release.resolve();
  const rows = await site.capture([secret]);
  const completions = rows.filter(row => row.event === 'http.completed');
  assert.deepEqual(completions.map(row => [row.route, row.status, row.outcome]), [
    ['resolver', 404, 'finished'], ['unknown', 404, 'finished'], ['catalog', 502, 'finished'], ['catalog', 0, 'aborted'],
  ]);
  assert.ok(completions.every(row => Number.isInteger(row.duration_ms) && row.duration_ms >= 0));
  assert.equal(rows.find(row => row.event === 'http.suppressed').count, 3);
  assert.equal(rows.find(row => row.event === 'catalog.resolve').outcome, 'unresolved');
  assert.equal(rows.find(row => row.event === 'service.failed').reason, 'request');
});

test('keeps OAuth, Space access and repeated invite evidence free of account, message and proof values', async t => {
  const host = 'did:plc:' + 'a'.repeat(24);
  const guest = 'did:plc:' + 'b'.repeat(24);
  const id = 'a'.repeat(64);
  const csrf = 'b'.repeat(64);
  const code = 'private-auth-code-sentinel';
  const handle = 'secret-invitee.example';
  const operation = '00000000-0000-4000-8000-000000000001';
  let access = { state: 'invitation' };
  let writes = 0;
  let writing = Promise.withResolvers();
  let release = Promise.withResolvers();
  const site = await fixture(t, {
    clubAccountOAuth: { matchesBrowserState: async () => true, completeAccountCallback: async () => ({ did: host, state: id }) },
    clubHandleFor: async () => handle, clubInviteAccount: async () => guest,
    fetchImpl: async () => Response.json({ did: guest, handle, displayName: 'private-profile-sentinel' }),
    clubSpace: {
      authority: host, oauth: { clubGrant: async () => 'host' }, read: async () => access,
      inviteRoster: async () => new Map(),
      async inviteMembers() { writes++; writing.resolve(); await release.promise; return { invited: [guest], unconfirmed: [] }; },
    },
  });
  const cookie = 'tvclub_account=' + id;
  const callback = '/account/oauth/callback?code=' + code;
  assert.equal((await fetch(site.address + callback)).status, 400);
  site.store.set('tvclub-account-browser', id, { id, csrf, pendingLogin: true, expectedDid: host });
  const accepted = await fetch(site.address + callback, { redirect: 'manual', headers: { cookie } });
  assert.equal(accepted.status, 303);
  // Seed the authenticated session separately so the test can provide a fixed CSRF sentinel.
  site.store.set('tvclub-account-browser', id, { id, csrf, viewer: { did: host } });
  async function view() {
    const page = await fetch(site.address + pilotClubPath, { headers: { cookie } });
    assert.equal(page.status, 200);
    await page.arrayBuffer();
  }
  await view();
  access = { state: 'ready', posts: [], partial: true };
  await view();
  const post = (action, fields) => fetch(site.address + pilotClubPath + '/' + action, {
    method: 'POST', headers: { origin: site.origin, cookie }, body: new URLSearchParams({ _csrf: csrf, ...fields }),
  }).then(res => res.json());
  const preview = await post('invite-preview', { account: handle });
  assert.equal(preview.status, 'ready');
  const { proof } = preview.actors[0];
  const fields = { operation, did: guest, proof };
  const first = post('invite-members', fields);
  await writing.promise;
  assert.equal((await post('invite-members', fields)).status, 'pending');
  release.resolve();
  assert.equal((await first).status, 'ready');
  assert.equal((await post('invite-members', fields)).replayed, true);
  assert.equal(writes, 1);
  writing = Promise.withResolvers();
  release = Promise.withResolvers();
  const afterSignout = post('invite-members', { ...fields, operation: '00000000-0000-4000-8000-000000000002' });
  await writing.promise;
  site.store.delete('tvclub-account-browser', id);
  release.resolve();
  assert.equal((await afterSignout).status, 'expired');
  const rows = await site.capture([host, guest, id, csrf, code, handle, proof, operation, 'private-profile-sentinel', pilotClubPath]);
  const outcomes = name => rows.filter(row => row.event === name).map(row => row.outcome);
  assert.deepEqual(outcomes('oauth.transition'), ['expired', 'accepted']);
  assert.deepEqual(outcomes('club.operation'), ['denied', 'partial']);
  assert.deepEqual(outcomes('invite.preview'), ['ready']);
  assert.deepEqual(outcomes('invite.confirm'), ['pending', 'ready', 'replayed', 'ready', 'expired']);
});

test('visibility rechecks and upstream refreshes expose only finite outcomes', async t => {
  const store = openStore(':memory:');
  t.after(() => store.close());
  const rows = [];
  const log = { emit(event, fields) { rows.push({ event, ...fields }); } };
  const secret = 'private-record-sentinel';
  const media = { episode: { id: 'fictional' }, episodeAvailable: true };
  store.insert('mentions:fictional', secret, { key: secret, url: secret, status: 'listed' });
  const directory = createBlueskyDirectory({ store, log,
    inspector: async () => ({ status: 'eligible', post: { uri: secret, url: secret } }),
  });
  const listing = await directory.prepareListing(media);
  store.set('mentions:fictional', secret, { status: 'removed' });
  assert.deepEqual(listing.current(), []);
  const awaitingProvider = Promise.withResolvers();
  const mappings = createMappingDirectory(['did:plc:' + 'a'.repeat(24)], { log,
    fetcher: () => awaitingProvider.promise,
  });
  const reads = [mappings.current(), mappings.current(), mappings.current()];
  awaitingProvider.reject(new Error(secret));
  assert.ok((await Promise.all(reads)).every(result => result.available === false));
  await mappings.current();
  await mappings.current();
  assert.deepEqual(rows, [
    { event: 'directory.review', operation: 'visibility', outcome: 'withheld' },
    { event: 'catalog.refresh', reader: 'mapping', outcome: 'coalesced' },
    { event: 'catalog.refresh', reader: 'mapping', outcome: 'unavailable' },
    { event: 'catalog.refresh', reader: 'mapping', outcome: 'cached' },
  ]);
});

test('reaction preflight failure, lost write response and signed-out visibility retain distinct evidence', async t => {
  const did = 'did:plc:' + 'b'.repeat(24);
  const id = 'e'.repeat(64);
  const csrf = 'f'.repeat(64);
  const privateText = 'private-reaction-sentinel';
  let restoreFailed = true;
  let writes = 0;
  const site = await fixture(t, { catalogDid: did, staticInspector: async () => false,
    fetchImpl: async () => Response.json({}, { status: 404 }),
    at: { client: { async restore() {
      if (restoreFailed) throw new Error(privateText);
      return { async fetchHandler() { writes++; throw new Error(privateText); } };
    } } },
  });
  site.store.set('browser', id, { id, csrf, viewer: { did } });
  const post = () => fetch(site.address + '/episode/reply', { method: 'POST', redirect: 'manual',
    headers: { origin: site.origin, cookie: 'media_pilot=' + id }, body: new URLSearchParams({ _csrf: csrf, text: privateText }),
  });
  assert.equal((await post()).status, 502);
  restoreFailed = false;
  assert.equal((await post()).status, 502);
  assert.equal(writes, 1);
  const canon = await fetch(site.address + '/shows/doctor-who-2023/episodes/73-yards', { method: 'HEAD' });
  assert.equal(canon.status, 200);
  const unavailable = { status: 'listed', uri: 'at://' + did + '/com.verylittlegravitas.media.alpha.reply/test', did };
  site.store.set('replies:73-yards', 'test', unavailable);
  const page = await fetch(site.address + '/episodes/73-yards');
  assert.equal(page.status, 200);
  await page.arrayBuffer();
  const rows = await site.capture([did, csrf, privateText]);
  assert.deepEqual(rows.filter(row => row.operation === 'reaction').map(row => row.outcome), ['unavailable', 'unconfirmed']);
  assert.equal(rows.filter(row => row.event === 'http.completed' && row.method === 'HEAD')[0].route, 'episode');
  assert.deepEqual(rows.filter(row => row.operation === 'visibility').map(row => row.outcome), ['withheld']);
});

test('club callback distinguishes a different account from provider failure without changing the browser response', async t => {
  const host = 'did:plc:' + 'a'.repeat(24);
  const id = 'a'.repeat(64);
  const site = await fixture(t, {
    clubSpace: { authority: host, oauth: { matchesBrowserState: async () => true,
      completeClubCallback: async () => { throw new Error('SDK wrapper', { cause: new ClubAccountMismatch() }); },
    } },
  });
  site.store.set('club-browser', id, { id, hostLogin: true });
  const response = await fetch(site.address + '/clubs/neuromancer/oauth/callback?state=nonce', { headers: { cookie: 'media_tvclub=' + id } });
  assert.equal(response.status, 400);
  assert.match(await response.text(), /provider could not finish/);
  const rows = await site.capture([id, host, 'nonce']);
  assert.equal(rows.find(row => row.event === 'oauth.transition').outcome, 'wrong-account');
});

test('a refused club post has no indeterminate upstream write', async () => {
  const authority = 'did:plc:' + 'a'.repeat(24);
  const did = 'did:plc:' + 'b'.repeat(24);
  let service;
  const oauth = { client: { restore: async () => ({ did: authority, async fetchHandler(path) {
    if (path.includes('getSpace')) return Response.json({ space: service.uri, policy: {
      $type: 'com.atproto.memberspace.policy', publicRead: false, publicWrite: false, publishMembers: false,
    } });
    return Response.json({ members: [{ $type: 'com.atproto.memberspace.defs#member', did, read: true, write: false }] });
  } }) } };
  service = createClubSpace({ authority, oauth });
  let attempted = false;
  await assert.rejects(service.post(did, 'episode-1', 'private-post-sentinel', {}, () => { attempted = true; }),
    error => clubWriteFailure(error, attempted) === 'denied');
  assert.equal(attempted, false);
});
