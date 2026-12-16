import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { request } from 'playwright';
import { startTvClubFixture } from '../scripts/tv-club-browser-fixture.mjs';
import { clubPostKey, clubThreadLink } from '../src/club-threads.mjs';
import { nextHostRequest } from '../src/host-waitlist.mjs';

// Use each rendered form's actual return destination. Supplying it directly
// would mask an incorrect link between account selection and club consent.
async function visitor(t, origin) {
  const client = await request.newContext({ baseURL: origin, extraHTTPHeaders: { origin } });
  t.after(() => client.dispose());
  async function read(response) {
    return { page: JSDOM.fragment(await response.text()), url: response.url(), status: response.status() };
  }
  const open = path => client.get(path).then(read);
  function submit({ page }, action, fields = {}) {
    const form = page.querySelector(`form[action="${action}"]`);
    assert.ok(form, action);
    const hidden = [...form.querySelectorAll('input[type=hidden]')].map(input => [input.name, input.value]);
    return client.post(action, { form: { ...Object.fromEntries(hidden), ...fields } }).then(read);
  }
  async function approve(view, action, fields) {
    const provider = await submit(view, action, fields);
    assert.ok(provider.url.startsWith(origin + '/fixture-consent/'));
    return client.post(provider.url).then(read);
  }
  return { open, submit, approve };
}

test('an applicant can recover from signing up with a different account than the enrolled host', async t => {
  const { origin, accounts, store, rehearsalSpaces, membershipWrites } = await startTvClubFixture(t, {
    rehearseHosts: true, clubHostWaitlist: true,
  });
  const { open, submit, approve } = await visitor(t, origin);
  const email = 'applicant@example.org';
  const receipt = await submit(await open('/host-waitlist'), '/host-waitlist', { email });
  assert.equal(receipt.url, origin + '/host-waitlist/received');
  const enrollment = await approve(await open('/clubs/start'), '/account/signup');
  assert.equal(enrollment.status, 403);
  assert.ok(enrollment.page.textContent.includes(accounts.morgan.handle));
  assert.match(enrollment.page.textContent, /Send your handle or DID privately/);
  assert.equal(rehearsalSpaces.size, 0);
  const returnToStart = await submit(enrollment, '/account/logout');
  const setup = await approve(returnToStart, '/account/login', { handle: accounts.kai.handle });
  assert.match(setup.url, /\/clubs\/c-[a-f0-9]+\/setup$/);
  assert.ok(setup.page.textContent.includes(accounts.kai.handle));
  assert.equal(nextHostRequest(store).email, email);
  assert.deepEqual(membershipWrites, []);
});

test('switching accounts before setup selects the new host’s club without publishing either club', async t => {
  const { origin, accounts, rehearsalSpaces } = await startTvClubFixture(t, {
    rehearseHosts: true, clubHostWaitlist: true,
  });
  const { open, submit, approve } = await visitor(t, origin);
  const first = await approve(await open('/clubs/start'), '/account/login', { handle: accounts.kai.handle });
  const account = await open(first.page.querySelector('a[href^="/account?"]').getAttribute('href'));
  const signedOut = await submit(account, '/account/logout');
  assert.equal(signedOut.url, origin + '/account?next=%2Fclubs%2Fstart', signedOut.page.textContent.trim());
  const second = await approve(signedOut, '/account/login', { handle: accounts.rowan.handle });
  assert.match(second.url, /\/clubs\/c-[a-f0-9]+\/setup$/);
  assert.notEqual(second.url, first.url);
  assert.ok(second.page.textContent.includes(accounts.rowan.handle));
  assert.match(second.page.textContent, /Allow Space setup/);
  for (const space of rehearsalSpaces.values()) assert.equal(space.creates, 0);
});

test('a direct reply survives a wrong-account sign-in and account switch while host intake is open', async t => {
  const { origin, pilot, accounts, store, membershipWrites } = await startTvClubFixture(t, {
    rehearseHosts: true, clubHostWaitlist: true,
  });
  const { open, submit, approve } = await visitor(t, origin);
  const reply = { ...pilot.post, uri: pilot.post.uri + '-reply', root: pilot.post.uri, parent: pilot.post.uri,
    subject: undefined, text: 'Private reply for the invited account.' };
  const read = pilot.read;
  pilot.read = async (...args) => {
    const access = await read(...args);
    if (access.posts) access.posts.push(reply);
    return access;
  };
  const invite = clubThreadLink(pilot.path + '/episodes/1', {
    thread: clubPostKey(pilot.post.uri), message: clubPostKey(reply.uri), sort: 'oldest',
  });
  const login = pilot.path + '/login';
  const wrong = await approve(await open(invite), login, { handle: accounts.kai.handle });
  assert.match(wrong.page.textContent, /Invitation required/);
  assert.ok(!wrong.page.textContent.includes(reply.text));
  const account = await open(wrong.page.querySelector('a[href^="/account?"]').getAttribute('href'));
  const signedOut = await submit(account, '/account/logout');
  assert.ok(!signedOut.page.textContent.includes(reply.text));
  const invited = await approve(signedOut, login, { handle: accounts.sam.handle });
  assert.equal(invited.url.split('#')[0], (origin + invite).split('#')[0]);
  assert.ok(invited.page.getElementById('message-' + clubPostKey(reply.uri)).textContent.includes(reply.text));
  assert.equal(nextHostRequest(store), undefined);
  assert.deepEqual(membershipWrites, []);
});

test('an invited reader can recover the same reply through partial, unsupported and restored Space reads', async t => {
  const { origin, pilot, accounts, authorizations, membershipWrites } = await startTvClubFixture(t);
  const { open, approve } = await visitor(t, origin);
  pilot.episodeReplies.push(pilot.reply);
  const invite = clubThreadLink(pilot.path + '/episodes/1', {
    thread: clubPostKey(pilot.post.uri), message: clubPostKey(pilot.reply.uri),
  });
  const read = pilot.read;
  let mode = 'partial';
  pilot.read = async (...args) => {
    const access = await read(...args);
    if (access.state !== 'ready' || mode === 'restored') return access;
    if (mode === 'unsupported') return { state: 'unsupported' };
    return { ...access, partial: true, canPost: false };
  };
  const target = view => view.page.querySelector('.club-thread-post--target .club-thread-text')?.textContent;
  const post = 'form[action="' + pilot.path + '/post"]';
  const reader = await approve(await open(invite), pilot.path + '/login', { handle: accounts.sam.handle });
  assert.equal(target(reader), pilot.reply.text);
  assert.match(reader.page.textContent, /Some club history may be missing/);
  assert.match(reader.page.textContent, /Read-only access/);
  assert.equal(reader.page.querySelector(post), null);
  mode = 'unsupported';
  const blocked = await open(invite);
  assert.match(blocked.page.textContent, /Ask your account provider or the club host about Spaces support/);
  assert.equal(blocked.page.querySelector('article'), null);
  assert.equal(blocked.page.querySelector(post), null);
  const account = await open(blocked.page.querySelector('a[data-club-sign-in]').getAttribute('href'));
  const back = account.page.querySelector('a[href^="' + pilot.path + '/episodes/1?"]').getAttribute('href');
  assert.equal(back, invite);
  mode = 'restored';
  const recovered = await open(back);
  assert.equal(target(recovered), pilot.reply.text);
  assert.ok(recovered.page.querySelector(post));
  assert.doesNotMatch(recovered.page.textContent, /Some club history may be missing|Read-only access/);
  assert.equal(authorizations.length, 1);
  assert.deepEqual(membershipWrites, []);
});
