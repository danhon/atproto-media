import test from 'node:test';
import assert from 'node:assert/strict';
import { Secp256k1Keypair, parseDidKey, bytesToMultibase } from '@atproto/crypto';
import { createServiceJwt } from '@atproto/xrpc-server';
import { actorSigningKey, nativeReplyAccess, replyAccessMethod } from '../src/native-reply-access.mjs';
test('reply access requires a token for the viewer, method and audience and a current grant', async () => {
  const keypair = await Secp256k1Keypair.create();
  const iss = 'did:plc:abcdefghijklmnopqrstuvwx';
  const aud = 'did:web:club.example#tvclub';
  let state = 'ready';
  const space = { uri: 'pilot', replyAccess: async viewer => { assert.equal(viewer, iss); return state; } };
  const check = (token, departure) => nativeReplyAccess(token, space, aud, { resolveKey: () => keypair.did(), departure });
  const sign = async extra => 'Bearer ' + await createServiceJwt({ iss, aud, lxm: replyAccessMethod, keypair, ...extra });
  const valid = await sign({});
  assert.deepEqual((await check(valid)).body, { viewer: iss, space: 'pilot', canReply: true });
  for (const extra of [{ aud: 'did:web:other.example' }, { lxm: 'org.example.other' }, { exp: 1 },
    { iat: Math.floor(Date.now() / 1000) - 3600, exp: Math.floor(Date.now() / 1000) + 10 }])
    assert.equal((await check(await sign(extra))).status, 401);
  assert.equal((await check()).status, 401);
  state = 'invitation';
  assert.equal((await check(valid)).status, 403);
  state = 'unavailable';
  assert.equal((await check(valid)).status, 503);
  let eligible = true;
  const departure = { accepted: viewer => viewer === iss && eligible };
  state = 'ready';
  assert.equal((await check(valid, departure)).status, 200);
  space.replyAccess = async () => { eligible = false; return 'ready'; };
  assert.equal((await check(valid, departure)).status, 403);
  assert.equal(eligible, false);
  space.replyAccess = () => { throw new Error('Roster unavailable'); };
  assert.equal((await check(valid, departure)).status, 403);
});

test('resolve the two secp256k1 DID document encodings to the same signer', async () => {
  const did = 'did:plc:abcdefghijklmnopqrstuvwx';
  const key = (await Secp256k1Keypair.create()).did();
  const raw = bytesToMultibase(parseDidKey(key).keyBytes, 'base58btc');
  for (const [type, publicKeyMultibase] of [['Multikey', key.slice(8)], ['EcdsaSecp256k1VerificationKey2019', raw]]) {
    const doc = { id: did, verificationMethod: [{ id: did + '#atproto', controller: did, type, publicKeyMultibase }] };
    assert.equal(actorSigningKey(doc), key);
  }
});
