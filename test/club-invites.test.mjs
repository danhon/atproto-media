import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createClubInvites } from '../src/club-invites.mjs';
import { openStore } from '../src/store.mjs';

const host = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';
const kai = 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb';
const morgan = 'did:plc:cccccccccccccccccccccccc';
const operation = '00000000-0000-4000-8000-000000000001';

function fixture(t, { isCurrent = () => true, inviteMembers, resolveAccount = async did => did,
  fetchImpl = async () => new Response(null, { status: 404 }) }, file = ':memory:') {
  const store = openStore(file);
  t.after(() => store.close());
  const invites = createClubInvites({ store, resolveAccount, fetchImpl });
  const space = { authority: host, inviteRoster: async () => new Map(), inviteMembers };
  return overrides => invites.forClub({ browserId: 'browser-one', origin: 'https://club.example', clubPath: '/clubs/first',
    viewer: host, space, isCurrent, ...overrides });
}

async function reviewedSelection(invites, did) {
  const result = await invites.preview({ account: did });
  assert.equal(result.status, 'ready');
  assert.equal(result.actors[0].status, 'eligible');
  return { operation, dids: [did], proofs: [result.actors[0].proof] };
}

test('an invitation preview preserves account identifiers without case-folding a DID', async t => {
  const invites = fixture(t, {})();
  assert.equal((await invites.preview({ account: kai })).actors[0].did, kai);
  assert.equal((await invites.preview({ account: kai.toUpperCase() })).status, 'invalid-account');
});

test('an invitation preview shows the verified handle when the profile still lists a prior handle', async t => {
  const invites = fixture(t, {
    resolveAccount: async handle => { assert.equal(handle, 'kai.example'); return kai; },
    fetchImpl: async () => Response.json({ did: kai, handle: 'previous.example', displayName: 'Kai', labels: [] }),
  })();
  const result = await invites.preview({ account: '@Kai.Example' });
  assert.equal(result.actors[0].handle, 'kai.example');
  assert.equal(result.actors[0].displayName, 'Kai');
});

test('the invitation receipt rejects a different reviewed selection and replays an uncertain result', async t => {
  const started = Promise.withResolvers();
  const finished = Promise.withResolvers();
  const writes = [];
  const forClub = fixture(t, { async inviteMembers(viewer, dids) {
    writes.push([viewer, dids]);
    started.resolve();
    await finished.promise;
    throw new Error('Membership response could not be verified');
  } });
  const invites = forClub();
  const selection = await reviewedSelection(invites, kai);
  const conflicting = await reviewedSelection(invites, morgan);
  const first = invites.confirm(selection);
  await Promise.race([started.promise, first.then(() => assert.fail('The first confirmation never reached Space'))]);
  try {
    assert.deepEqual(await invites.confirm(selection), { status: 'pending' });
    assert.deepEqual(await invites.confirm(conflicting), { status: 'invalid-selection' });
  } finally {
    finished.resolve();
  }
  assert.deepEqual(await first, { status: 'uncertain' });
  assert.deepEqual(await invites.confirm(conflicting), { status: 'invalid-selection' });
  assert.deepEqual(await invites.confirm(selection), { status: 'uncertain', replayed: true });
  assert.deepEqual(writes, [[host, [kai]]]);
});

test('review proofs bind the browser and origin and an expired browser cannot complete the write', async t => {
  let current = true;
  let writeAttempts = 0;
  let allowedAtWrite;
  const forClub = fixture(t, { isCurrent: () => current, async inviteMembers(viewer, dids, stillCurrent) {
    assert.equal(viewer, host);
    writeAttempts++;
    current = false;
    allowedAtWrite = stillCurrent();
    return allowedAtWrite ? { invited: dids } : { unconfirmed: dids };
  } });
  const invites = forClub();
  const selection = await reviewedSelection(invites, kai);
  assert.deepEqual(await forClub({ browserId: 'browser-two' }).confirm(selection), { status: 'invalid-selection' });
  assert.deepEqual(await forClub({ origin: 'https://another.example' }).confirm(selection), { status: 'invalid-selection' });
  assert.equal(writeAttempts, 0);
  assert.deepEqual(await invites.confirm(selection), { status: 'expired' });
  assert.equal(allowedAtWrite, false);
  assert.deepEqual(await invites.confirm(selection), { status: 'expired' });
  assert.deepEqual(await invites.confirm({ ...selection, operation: '00000000-0000-4000-8000-000000000002' }), { status: 'expired' });
  assert.equal(writeAttempts, 1);
});

test('a confirmed invitation survives restart and replay preserves a later revocation', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'club-invites-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'receipts.sqlite');
  const members = new Set();
  const writes = [];
  const space = { async inviteMembers(viewer, dids) {
    writes.push([viewer, dids]);
    for (const did of dids) members.add(did);
    return { invited: dids, existing: [], restricted: [], unconfirmed: [] };
  } };
  const result = { status: 'ready', invited: [kai], existing: [], restricted: [], unconfirmed: [] };
  let selection;
  await t.test('confirm and close the first database connection', async child => {
    const invites = fixture(child, space, file)();
    selection = await reviewedSelection(invites, kai);
    assert.deepEqual(await invites.confirm(selection), result);
  });

  const forClub = fixture(t, space, file);
  const invites = forClub();
  assert.deepEqual(await invites.confirm(selection), { ...result, replayed: true });
  assert.ok(members.delete(kai), 'Revocation must remove a previously invited member');
  assert.deepEqual(await invites.confirm(selection), { ...result, replayed: true });
  const invalid = { status: 'invalid-selection' };
  const otherSelection = await reviewedSelection(invites, morgan);
  assert.deepEqual(await invites.confirm(otherSelection), invalid);
  for (const scope of [{ browserId: 'browser-two' }, { origin: 'https://another.example' }, { clubPath: '/clubs/second' }]) {
    assert.deepEqual(await forClub(scope).confirm(selection), invalid);
  }
  assert.deepEqual(await forClub({ isCurrent: () => false }).confirm(selection), { status: 'expired' });
  assert.deepEqual(await invites.confirm({ ...selection, operation: '00000000-0000-4000-8000-000000000002' }), invalid);
  const afterExpiry = Date.now() + 7 * 24 * 60 * 60 * 1000;
  t.mock.method(Date, 'now', () => afterExpiry);
  assert.deepEqual(await invites.confirm(selection), invalid);
  assert.deepEqual(writes, [[host, [kai]]]);
  assert.equal(members.has(kai), false);
});
