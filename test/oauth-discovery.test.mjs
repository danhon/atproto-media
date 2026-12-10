import assert from 'node:assert/strict';
import test from 'node:test';
import { JoseKey } from '@atproto/oauth-client-node';
import { buildAtproto } from '../src/atproto.mjs';
import { openStore } from '../src/store.mjs';

const did = 'did:web:identity.example.com';
const pds = 'https://pds.example.com';
const issuer = 'https://issuer.example.com';
const documents = new Map([
  ['https://identity.example.com/.well-known/did.json', {
    id: did,
    service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: pds }],
  }],
  [pds + '/.well-known/oauth-protected-resource', { resource: pds, authorization_servers: [issuer] }],
  [issuer + '/.well-known/oauth-authorization-server', {
    issuer, authorization_endpoint: issuer + '/authorize', token_endpoint: issuer + '/token',
    client_id_metadata_document_supported: true, token_endpoint_auth_methods_supported: ['private_key_jwt'],
  }],
]);
const maxBytes = 64 * 1024;

async function accountClient(t, fetchDocument, responses = documents, clientOptions = { clubAccount: true }) {
  t.mock.method(globalThis, 'fetch', async input => {
    const url = input instanceof Request ? input.url : String(input);
    const document = responses.get(url);
    assert.ok(document, 'unexpected request outside the fixture');
    return fetchDocument(url, document, input);
  });
  const store = openStore(':memory:');
  t.after(() => store.close());
  const key = await JoseKey.generate(['ES256'], 'test-key');
  const { client } = await buildAtproto({
    origin: 'https://tvclub.example.com', privateJwk: JSON.stringify(key.privateJwk), store, ...clientOptions,
  });
  return client;
}

test('Atmosphere sign-in accepts ordinary identity and OAuth discovery documents', async t => {
  const seen = [];
  const client = await accountClient(t, (url, document) => {
    seen.push(url);
    return Response.json(document);
  });
  const consent = await client.authorize(did);
  assert.equal(consent.origin + consent.pathname, issuer + '/authorize');
  assert.deepEqual(seen, [...documents.keys()]);
});

const metadataUrl = issuer + '/.well-known/oauth-authorization-server';

for (const [name, clientOptions] of [['media', {}], ['watch', { watchCheck: true }], ['club grant', { clubAuthority: did }]]) {
  test(name + ' sign-in applies its own provider response policy', async t => {
    const client = await accountClient(t, (url, document) => url === metadataUrl
      ? new Response(JSON.stringify(document).padEnd(maxBytes + 1), { headers: { 'content-type': 'application/json' } })
      : Response.json(document), documents, clientOptions);
    if (clientOptions.clubAuthority) {
      await assert.rejects(client.authorize(did));
    } else {
      const consent = await client.authorize(did);
      assert.equal(consent.origin + consent.pathname, issuer + '/authorize');
    }
  });
}

const parUrl = issuer + '/requests';
const tokenUrl = issuer + '/token';
const recordsUrl = pds + '/xrpc/com.atproto.repo.listRecords';
const protocol = new Map([
  ...documents,
  [metadataUrl, { ...documents.get(metadataUrl), pushed_authorization_request_endpoint: parUrl, dpop_signing_alg_values_supported: ['ES256'] }],
  [parUrl, { request_uri: 'urn:example:fixture-request', expires_in: 60 }],
  [tokenUrl, { sub: did, scope: 'atproto', access_token: 'fixture-access', token_type: 'DPoP' }],
  [recordsUrl, { records: [] }],
]);

async function signIn(t, respond) {
  let state;
  const client = await accountClient(t, async (url, document, input) => {
    if (url === parUrl) {
      assert.equal(input.method, 'POST');
      state = new URLSearchParams(await input.text()).get('state');
      assert.ok(state);
    }
    if (url === tokenUrl) assert.equal(input.method, 'POST');
    return respond(url, document, input);
  }, protocol);
  return async () => {
    const consent = await client.authorize(did);
    assert.equal(consent.searchParams.get('request_uri'), 'urn:example:fixture-request');
    const { session } = await client.callback(new URLSearchParams({ iss: issuer, state, code: 'fixture-code' }));
    return session;
  };
}

test('pushed authorization and token exchange preserve larger authenticated PDS record responses', async t => {
  const complete = await signIn(t, (url, document, input) => {
    if (url !== recordsUrl) return Response.json(document);
    assert.ok(input.headers.get('Authorization')?.startsWith('DPoP '));
    return new Response(JSON.stringify(document).padEnd(maxBytes + 1));
  });
  const session = await complete();
  assert.equal(session.did, did);
  const page = await session.fetchHandler('/xrpc/com.atproto.repo.listRecords');
  assert.deepEqual(await page.json(), { records: [] });
});

for (const limitedUrl of [...documents.keys(), parUrl, tokenUrl]) {
  test('sign-in stops when ' + new URL(limitedUrl).pathname + ' declares an oversized response', async t => {
    let cancelled = false;
    let retry = false;
    const complete = await signIn(t, (url, document) => {
      if (url !== limitedUrl) return Response.json(document);
      if (retry) {
        const body = JSON.stringify(document).padEnd(maxBytes);
        return new Response(body, { headers: { 'content-type': 'application/json', 'content-length': String(maxBytes) } });
      }
      const body = new ReadableStream({
        pull(controller) {
          controller.enqueue(Buffer.from(JSON.stringify(document)));
          controller.close();
        },
        cancel() { cancelled = true; },
      }, { highWaterMark: 0 });
      return new Response(body, {
        headers: { 'content-type': 'application/json', 'content-length': String(maxBytes + 1) },
      });
    });
    await assert.rejects(complete());
    assert.equal(cancelled, true, 'reject the declaration before consuming the document');
    retry = true;
    assert.equal((await complete()).did, did, 'retry accepts the exact byte limit');
  });

  test('sign-in stops reading ' + new URL(limitedUrl).pathname + ' as streamed bytes cross the limit', async t => {
    let cancelled = false;
    let chunksRead = 0;
    const complete = await signIn(t, (url, document) => {
      if (url !== limitedUrl) return Response.json(document);
      const chunk = Buffer.alloc(8192, ' ');
      const body = new ReadableStream({
        pull(controller) {
          if (chunksRead === 0) controller.enqueue(Buffer.from(JSON.stringify(document)));
          else controller.enqueue(chunk);
          chunksRead++;
          if (chunksRead === 16) controller.close();
        },
        cancel() { cancelled = true; },
      }, { highWaterMark: 0 });
      return new Response(body, { headers: { 'content-type': 'application/json' } });
    });
    await assert.rejects(complete());
    assert.equal(cancelled, true, 'cancel a response without a declared length at the byte limit');
    assert.ok(chunksRead < 16, 'stop reading before the full fixture has arrived');
  });
}
