import assert from 'node:assert/strict';
import test from 'node:test';
import { createCoverPublication } from '../src/club-cover-publication.mjs';
import { renderClubAppearance } from '../src/club.mjs';
import { openStore } from '../src/store.mjs';

const path = '/clubs/cover-actions';
const queue = 'club-cover-removal:' + path;
const cover = { version: 'current', alt: 'A moonlit forest' };

function fixture(t) {
  const store = openStore(':memory:');
  t.after(() => store.close());
  store.set('club-appearance', path, { revision: 'original', title: 'Friday', invitation: 'Welcome',
    coverKind: 'pds', cover, skin: 'standard' });
  const read = () => store.get('club-appearance', path);
  const client = overrides => createCoverPublication({
    store, path, pds: {}, viewer: 'host', isCurrent: () => true, canManage: async () => true, ...overrides,
  });
  const editor = publication => renderClubAppearance({
    path, appearance: read(), coverStatus: publication.status(), csrf: 'fixture',
  });
  const request = coverAction => new URLSearchParams({ coverAction, revision: read().revision, visibilityRevision: '' });
  return { store, client, editor, request, read };
}

test('the editor and submitted cover actions agree on audience, storage and current approval', async t => {
  const { store, client, editor, request, read } = fixture(t);
  async function check(publication, expected) {
    const html = editor(publication);
    assert.deepEqual([...html.matchAll(/name="coverAction" value="(\w+)"/g)].map(match => match[1]), expected);
    for (const action of ['retry', 'publish', 'withdraw', 'migrate']) {
      if (!expected.includes(action)) assert.equal((await publication.decide(request(action))).code, 400);
    }
  }
  await check(client(), ['publish']);
  await check(client({ privateClub: true }), []);
  await check(client({ pds: undefined }), []);
  store.set('club-appearance', path, { ...read(), coverKind: 'upload' });
  await check(client(), ['migrate']);
  await check(client({ pds: undefined }), []);
  store.set('club-appearance', path, { ...read(), coverKind: 'pds', publicCover: { ...cover, version: 'public' } });
  const disabled = client({ pds: undefined });
  await check(disabled, ['withdraw']);
  const ambiguous = request('withdraw');
  ambiguous.append('coverAction', 'publish');
  assert.equal((await disabled.decide(ambiguous)).code, 400);
  assert.equal((await disabled.decide(request('withdraw'))).code, 200);
  assert.equal(read().publicCover, undefined);
  await check(disabled, []);
  assert.match(editor(disabled), /Removed from TV Club, PDS deletion pending/);
});

test('an earlier withdrawal notice distinguishes the still-approved public cover', t => {
  const { store, client, editor, read } = fixture(t);
  store.set(queue, 'old', { audience: 'public', ref: { version: 'old' } });
  store.set('club-appearance', path, { ...read(), publicCover: { ...cover, version: 'new' } });
  const page = editor(client());
  assert.match(page, /An earlier public cover may still be on your PDS\. The current public cover still has your approval/);
  assert.match(page, /Withdraw public cover/);
  assert.doesNotMatch(page, /Deletion confirmed/);
});

test('retry checks the host and saved revision again after a delay', async t => {
  const { store, client, request, read } = fixture(t);
  store.set(queue, 'public', { audience: 'public', ref: { version: 'public' } });
  let calls = 0;
  const pds = { withdraw: async () => { calls++; } };
  const retry = request('retry');
  assert.equal((await client({ pds, canManage: async () => false }).decide(retry)).code, 403);
  const changed = client({ pds, canManage: async () => {
    store.set('club-appearance', path, { ...read(), revision: 'another-tab' });
    return true;
  } });
  assert.equal((await changed.decide(retry)).code, 409);
  assert.equal(calls, 0);
  assert.ok(store.get(queue, 'public'));
});

test('delayed and denied cleanup stay visible, and public confirmation only applies to the public record', async t => {
  const { store, client, editor, request } = fixture(t);
  let now = 1;
  const pds = {
    remove: async () => { throw new Error('member record still present'); },
    withdraw: async () => {},
  };
  const host = client({ pds, now: () => now });
  store.set(queue, 'public', { audience: 'public', ref: { version: 'public' }, preparingUntil: 10, confirmAfter: 10 });
  assert.match(editor(host), /Removal pending/);
  assert.doesNotMatch(editor(host), /Retry removal|Deletion confirmed/);
  assert.equal((await host.decide(request('retry'))).code, 400);
  now = 11;
  store.set(queue, 'member', { audience: 'member', ref: { version: 'member' } });
  assert.match(editor(host), /Retry removal/);
  assert.equal((await host.decide(request('retry'))).code, 200);
  const page = editor(host);
  assert.match(page, /Deletion confirmed.*previous public cover/);
  assert.match(page, /Removed from TV Club, PDS deletion pending.*members-only image/);
  const disabled = editor(client({ pds: undefined }));
  assert.match(disabled, /members-only image may still be available/);
  assert.doesNotMatch(disabled, /Retry removal/);
});
