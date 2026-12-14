import assert from 'node:assert/strict';
import test from 'node:test';
import { createEventDirectory } from '../src/event-directory.mjs';
import { eventCollection } from '../src/episode-events.mjs';

test('the event reader paginates each public PDS and drops publishers with inconsistent heads', async () => {
  const primary = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';
  const partner = 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb';
  const hosts = new Map([['catalog.example', primary], ['partner.example', partner]]);
  const cid = 'bafyreifzcokgxt5t3bmpmjdpjkbo47m6govgyfz5oj23kqfpz6t7udkm3i';
  const latest = '3n3uh2gmnu32p';
  const earlier = '3n3uh2gmnu32n';
  const keys = ['3n3v4k34hvc6b', '3n3v4k34hvm6b'];
  let clock = 0;
  let unstable = false;
  let regression = false;
  let catalogReads = 0;
  const directory = createEventDirectory([primary, partner, partner], {
    now: () => clock,
    async fetcher(input, request) {
      assert.equal(request.credentials, 'omit');
      assert.equal(request.redirect, 'error');
      assert.equal(request.headers?.Authorization, undefined);
      assert.equal(request.body, undefined);
      const url = new URL(input);
      if (url.hostname === 'plc.directory') {
        assert.equal(request.method, undefined);
        const did = url.pathname.slice(1);
        const host = did === primary ? 'catalog.example' : 'partner.example';
        return Response.json({ id: did, service: [
          { id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: `https://${host}` },
        ] });
      }
      assert.equal(request.method, 'GET');
      const did = hosts.get(url.hostname);
      assert.ok(did);
      const rev = did === partner && (regression || unstable && catalogReads > 0) ? earlier : latest;
      if (url.pathname.endsWith('.getRepoStatus')) return Response.json({ did, active: true, rev });
      if (url.pathname.endsWith('.getLatestCommit')) return Response.json({ cid, rev });
      assert.equal(url.pathname, '/xrpc/com.atproto.repo.listRecords');
      assert.equal(url.searchParams.get('repo'), did);
      assert.equal(url.searchParams.get('collection'), eventCollection);
      if (did === partner) catalogReads++;
      const offset = url.searchParams.has('cursor') ? 1 : 0;
      return Response.json({
        records: [{ uri: `at://${did}/${eventCollection}/${keys[offset]}`, cid, value: { $type: eventCollection } }],
        ...(offset ? {} : { cursor: keys[0] }),
      });
    },
  });
  const initial = await directory.current();
  assert.equal(initial.publishers, 2);
  assert.equal(initial.unavailable, 0);
  assert.equal(initial.records.length, 4);
  assert.equal(catalogReads, 2);
  assert.strictEqual(await directory.current(), initial);

  clock = 61_000;
  unstable = true;
  catalogReads = 0;
  const partial = await directory.current();
  assert.equal(partial.unavailable, 1);
  assert.equal(partial.records.length, 2);
  assert.ok(partial.records.every(record => record.pds === 'https://catalog.example'));

  clock += 6_000;
  unstable = false;
  regression = true;
  assert.equal((await directory.current()).unavailable, 1);
  clock += 6000;
  regression = false;
  assert.equal((await directory.current()).records.length, 4);
});
