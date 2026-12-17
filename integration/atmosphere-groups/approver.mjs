// Offline control for the browser trial. All identities and responses are
// synthetic. Exercise the installed SDK with an in-memory issuer and transport.
import assert from 'node:assert/strict';
import { JoseKey, OAuthServerAgent } from '@atproto/oauth-client-node';
import { atprotoOAuthTokenResponseSchema } from '@atproto/oauth-types';

const group = 'did:web:society.test';
const issuer = 'https://groups.test';
const client = { client_id: 'https://app.test/client.json', redirect_uris: ['https://app.test/back'] };
const metadata = {
  issuer, token_endpoint: issuer + '/oauth/token',
  token_endpoint_auth_methods_supported: ['none'], dpop_signing_alg_values_supported: ['ES256'],
};
const resolver = {
  async resolveFromIdentity(did) {
    assert.equal(did, group);
    return { metadata, pds: new URL(issuer) };
  },
};

async function observe(member) {
  const grants = [];
  async function respond(request) {
    assert.equal(request.url, metadata.token_endpoint);
    const params = new URLSearchParams(await request.text());
    assert.equal(params.get('client_id'), client.client_id);
    grants.push(params.get('grant_type'));
    const response = {
      token_type: 'DPoP', scope: 'atproto', expires_in: 300, sub: group, member,
      access_token: 'synthetic-access-' + grants.length, refresh_token: 'synthetic-refresh-' + grants.length,
    };
    assert.equal(atprotoOAuthTokenResponseSchema.parse(response).member, member);
    return Response.json(response);
  }

  const agent = new OAuthServerAgent({ method: 'none' }, await JoseKey.generate(), metadata, client,
    new Map(), resolver, { sha256: data => crypto.subtle.digest('SHA-256', data) }, undefined, respond);
  const first = await agent.exchangeCode('synthetic-code', 'synthetic-verifier');
  const renewed = await agent.refresh(first);
  assert.deepEqual(grants, ['authorization_code', 'refresh_token']);
  assert.notEqual(first.access_token, renewed.access_token);
  for (const result of [first, renewed]) {
    assert.equal(result.sub, group);
    if (result.member !== undefined) assert.equal(result.member, member);
  }
  return [first.member === member, renewed.member === member];
}

const rowan = await observe('did:web:rowan.test');
const kai = await observe('did:web:kai.test');
assert.deepEqual(rowan, kai);
console.log('Both synthetic responses retained the group subject.');
console.log('Approver retained on exchange:', rowan[0], 'and refresh:', rowan[1]);
