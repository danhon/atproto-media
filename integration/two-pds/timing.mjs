import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { SpaceReader } from '@atproto/lex-space';
import { clubPostCollection } from '../../src/club-space.mjs';

async function until(ms) {
  while (Date.now() < ms) await sleep(ms - Date.now());
}

export async function prepareTiming({ warm, freshMember, didResolver, readRoot, host, authority, root }) {
  async function sample(name, sdk) {
    assert.equal((await readRoot(sdk)).uri, root);
    const credential = await sdk.authorize();
    // Read only timestamps from the local issuer. A successful PDS read checks
    // authenticity. Never print the token, signature headers or record contents.
    const { iat, exp } = JSON.parse(Buffer.from(credential.token.split('.')[1], 'base64url'));
    assert.equal(exp - iat, 600);
    assert.equal(credential.renewAt, exp - 60);
    const expected = (await credential.headers(authority)).authorization;
    const challenges = new Set();
    const fixed = SpaceReader.openSpace(sdk.schema, sdk.ref, {
      didResolver,
      // Even the SDK's retry on HTTP 401 must present the exact same credential.
      credentialProvider: async () => credential,
      async fetch(input, init) {
        const request = new Request(input, init);
        assert.equal(new URL(request.url).origin, host.url);
        assert.ok(request.headers.get('authorization') === expected);
        const challenge = request.headers.get('accept-signature');
        assert.ok(challenge && !challenges.has(challenge));
        challenges.add(challenge);
        return fetch(request, { cache: 'no-store', redirect: 'error' });
      },
    });
    async function read(uri) {
      const before = challenges.size;
      const { body } = await fixed.getRecord(clubPostCollection, uri.split('/').at(-1), {
        repo: authority, signal: AbortSignal.timeout(5000),
      });
      assert.ok(challenges.size > before);
      assert.equal(body.uri, uri);
    }
    await read(root);
    return { name, sdk, read, issued: iat * 1000, expires: exp * 1000, renewal: credential.renewAt * 1000 };
  }

  const older = await sample('older', warm);
  await sleep(15000);
  const recent = await sample('recent', freshMember());
  assert.ok(recent.issued > older.issued);

  return async function measure({ removed, later, denied }) {
    const elapsed = () => Date.now() - removed;
    for (const probe of [older, recent]) {
      console.log(probe.name, 'ms since removal', { issued: probe.issued - removed,
        renewal: probe.renewal - removed, expiry: probe.expires - removed });
      await probe.read(root);
      await probe.read(later);
      console.log(probe.name, 'read original and new post at ms', elapsed());
    }

    for (const probe of [older, recent]) {
      await until(probe.renewal - 500);
      const success = elapsed();
      assert.equal((await readRoot(probe.sdk)).uri, root);
      await until(probe.renewal + 100);
      await assert.rejects(() => readRoot(probe.sdk), denied);
      console.log(probe.name, 'SDK renewal denied (ms)', success, elapsed());
      await probe.read(root);
    }

    for (const probe of [older, recent]) {
      // Start before nominal expiry, then sample densely around the pinned
      // verifier's five-second clock allowance. Bound the change conservatively
      // by request start on success and response receipt on failure.
      await until(probe.expires - 500);
      let last;
      for (;;) {
        const started = elapsed();
        try {
          await probe.read(root);
          last = started;
        } catch (error) {
          if (error.status !== 401 || error.error !== 'JwtExpired') throw error;
          const end = elapsed();
          console.log(probe.name, 'PDS 401 JwtExpired (ms)', last, end);
          const cutoff = probe.expires + 5000 - removed;
          assert.ok(last <= cutoff && cutoff <= end && end - last < 1000);
          break;
        }
        assert.ok(Date.now() < probe.expires + 10000);
        if (Date.now() < probe.expires + 4000) {
          await probe.read(later);
          await sleep(500);
        } else {
          await sleep(150);
        }
      }
      await assert.rejects(() => probe.read(later), { status: 401, error: 'JwtExpired' });
    }
  };
}
