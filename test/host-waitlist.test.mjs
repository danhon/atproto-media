import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { request } from 'playwright/test';
import test from 'node:test';
import { startTvClubFixture } from '../scripts/tv-club-browser-fixture.mjs';
import { createHostWaitlist, findHostRequest, nextHostRequest, retireHostRequest, waitlistContact } from '../src/host-waitlist.mjs';
import { reviewHostWaitlist } from '../src/review-host-waitlist.mjs';
import { isStoreBusy, openStore } from '../src/store.mjs';

const waitlist = '/host-waitlist';
const mailbox = 'Alex+club@example.org';

test('waitlist needs one valid public mailbox and never echoes bad configuration', () => {
  for (const value of [undefined, '', 'bad', 'a@example.org?cc=second@example.org', 'test@example.org\n']) {
    assert.throws(() => waitlistContact(value), { message: /^Set TV_CLUB_WAITLIST_CONTACT to a public withdrawal email before enabling the host waitlist\.$/ });
  }
  assert.equal(waitlistContact(' hosts+withdraw@example.org '), 'hosts+withdraw@example.org');
});

test('waitlist intake is opt-in, anonymous, same-origin and separate from provider signup', async t => {
  const off = await startTvClubFixture(t);
  assert.doesNotMatch(await (await fetch(off.origin)).text(), /host-waitlist/);
  assert.equal((await fetch(off.origin + waitlist)).status, 404);
  assert.equal((await fetch(off.origin + waitlist, {
    method: 'POST', headers: { origin: off.origin }, body: new URLSearchParams({ email: mailbox }),
  })).status, 404);
  const logs = [];
  const { origin, store, membershipWrites, authorizations } = await startTvClubFixture(t, {
    clubHostWaitlist: true, clubProviderSignup: false, log: { emit(...fields) { logs.push(fields); } },
  });
  const page = await fetch(origin + waitlist);
  assert.equal(page.status, 200);
  assert.equal(page.headers.get('set-cookie'), null);
  const form = await page.text();
  assert.match(form, /method="post" action="\/host-waitlist"/);
  assert.equal(form.match(/<input\b/g).length, 1);
  assert.match(form, /type="email" name="email"/);
  assert.doesNotMatch(form, /oauth|sign in|handle|DID/i);
  const post = (body, site = origin) => fetch(origin + waitlist, {
    method: 'POST', redirect: 'manual', headers: { origin: site }, body,
  });
  assert.equal((await post(new URLSearchParams({ email: mailbox }), 'https://media.example')).status, 403);
  for (const input of ['alex', 'x@y', 'a..b@example.org', 'b@-bad.example', mailbox + '\n', 'a'.repeat(65) + '@example.org']) {
    const invalid = await post(new URLSearchParams({ email: input }));
    assert.equal(invalid.status, 400);
    assert.match(await invalid.text(), /aria-invalid="true"/);
  }
  assert.equal((await post(new URLSearchParams({ email: mailbox, handle: 'alex.example' }))).status, 400);
  assert.equal((await post(new URLSearchParams([['email', mailbox], ['email', mailbox]]))).status, 400);
  assert.equal((await post('email=' + mailbox)).status, 400);
  assert.equal(nextHostRequest(store), undefined);

  const requests = await Promise.all([mailbox, mailbox.toLowerCase()].map(email => post(new URLSearchParams({ email }))));
  for (const response of requests) {
    assert.equal(response.status, 303);
    assert.equal(response.headers.get('location'), '/host-waitlist/received');
    assert.equal(response.headers.get('set-cookie'), null);
    assert.match(response.headers.get('cache-control'), /no-store/);
  }
  const receipt = await fetch(origin + '/host-waitlist/received');
  assert.match(receipt.headers.get('cache-control'), /no-store/);
  const html = await receipt.text();
  assert.match(html, /Host request received/);
  for (const page of [form, html]) {
    assert.ok(page.includes('To leave the waitlist, email <a href="mailto:hosts%2Bwithdraw@example.org">hosts+withdraw@example.org</a>'));
    assert.match(page, /from the address you used to join/);
  }
  assert.doesNotMatch(html, /alex|already registered|duplicate/i);
  const homepage = await (await fetch(origin)).text();
  assert.doesNotMatch(homepage, /alex/i);
  assert.ok(homepage.includes(`property="og:image" content="${origin}/tvclub/v1/icon-512.png"`));
  const intake = logs.filter(([kind, fields]) => kind === 'http.completed' && fields.route === 'waitlist');
  assert.ok(intake.some(([, fields]) => fields.method === 'POST' && fields.status === 303));
  assert.ok(intake.some(([, fields]) => fields.method === 'POST' && fields.status === 400));
  assert.equal(intake.filter(([, fields]) => fields.method === 'GET' && fields.status === 200).length, 2);
  assert.doesNotMatch(JSON.stringify(logs), /alex|example\.org/i);
  assert.deepEqual([authorizations, membershipWrites], [[], []]);
  const request = nextHostRequest(store);
  assert.equal(request.email.toLowerCase(), mailbox.toLowerCase());
  assert.equal(retireHostRequest(store, request), true);
  assert.equal(nextHostRequest(store), undefined);
  assert.equal((await post(new URLSearchParams({ email: mailbox }))).status, 303);
  assert.equal(nextHostRequest(store), undefined);
});

test('pausing intake keeps the contact on both pages and rejects new requests', async t => {
  const { origin, store } = await startTvClubFixture(t, { clubWaitlistContact: 'help@example.org' });
  const home = await (await fetch(origin)).text();
  assert.match(home, /href="\/host-waitlist">Leave the host waitlist/);
  assert.doesNotMatch(home, /Join the host waitlist/);
  for (const path of [waitlist, waitlist + '/received']) {
    const page = await fetch(origin + path);
    assert.equal(page.status, 200);
    const html = await page.text();
    assert.match(html, /mailto:help@example.org/);
    assert.doesNotMatch(html, /<form|Host request received/);
    assert.equal((await fetch(origin + path, {
      method: 'POST', headers: { origin }, body: new URLSearchParams({ email: mailbox }),
    })).status, 405);
  }
  assert.equal(nextHostRequest(store), undefined);
});

test('private review preserves queue order, expires old requests and refuses stale removals', t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const store = openStore(':memory:');
  t.after(() => store.close());
  const submit = createHostWaitlist(store);
  const alex = new URLSearchParams({ email: mailbox });
  assert.equal(submit(alex), 'received');
  const first = nextHostRequest(store);
  assert.equal(first.email, mailbox);
  assert.equal(submit(new URLSearchParams({ email: 'ren@example.org' })), 'received');
  for (let i = 2; i < 30; i++) assert.equal(submit(alex), 'received');
  assert.equal(submit(alex), 'busy');
  assert.equal(retireHostRequest(store, first), true);
  assert.equal(retireHostRequest(store, first), false);
  assert.equal(nextHostRequest(store).email, 'ren@example.org');
  t.mock.timers.tick(90 * 24 * 60 * 60 * 1000);
  assert.equal(nextHostRequest(store), undefined);
  assert.equal(submit(alex), 'received');
  assert.equal(retireHostRequest(store, first), false);
  assert.equal(nextHostRequest(store).email, mailbox);
});

test('skip is local to a review session and find can remove a later request privately', async t => {
  const store = openStore(':memory:');
  t.after(() => store.close());
  const submit = createHostWaitlist(store);
  const later = 'Ren+host@example.org';
  for (const email of [mailbox, later, 'third@example.org']) {
    assert.equal(submit(new URLSearchParams({ email })), 'received');
  }
  const first = nextHostRequest(store);
  const prompts = [];
  async function run(answers, find = false) {
    prompts.length = 0;
    const result = await reviewHostWaitlist(store, message => {
      prompts.push(message);
      assert.ok(answers.length);
      return answers.shift();
    }, find);
    assert.deepEqual(answers, []);
    return result;
  }
  assert.match(await run(['SKIP', 'SKIP', 'SKIP']), /End of queue/);
  assert.ok(prompts[0].includes(mailbox));
  assert.ok(prompts[1].includes(later));
  assert.ok(prompts[2].includes('third@example.org'));
  assert.deepEqual(nextHostRequest(store), first);
  assert.match(await run(['FIND', later, '']), /left pending/);
  assert.ok(prompts[2].includes(later));
  assert.match(await run(['ren@example.org'], true), /No pending/);
  assert.match(await run(['bad'], true), /No pending/);
  assert.match(await run([' ' + later.toLowerCase() + ' ', 'REMOVE'], true), /Address removed/);
  assert.ok(prompts[1].includes(later));
  assert.ok(!prompts.join('').includes(mailbox));
  assert.equal(submit(new URLSearchParams({ email: later })), 'received');
  assert.match(await run([later], true), /No pending/);
  assert.deepEqual(nextHostRequest(store), first);
  assert.match(await run(['SKIP', 'REMOVE']), /Address removed/);
  assert.ok(prompts[1].includes('third@example.org'));
  assert.deepEqual(nextHostRequest(store), first);
});

test('skip still sees a new request after SQLite reuses the expired row', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const store = openStore(':memory:');
  t.after(() => store.close());
  const submit = createHostWaitlist(store);
  submit(new URLSearchParams({ email: mailbox }));
  const result = await reviewHostWaitlist(store, message => {
    if (message.includes(mailbox)) {
      t.mock.timers.tick(90 * 24 * 60 * 60 * 1000);
      assert.equal(submit(new URLSearchParams({ email: 'new@example.org' })), 'received');
      return 'SKIP';
    }
    assert.ok(message.includes('new@example.org'));
    return '';
  });
  assert.match(result, /left pending/);
  assert.equal(nextHostRequest(store).email, 'new@example.org');
});

test('a lookup cannot remove a replacement request if the original expires during confirmation', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const store = openStore(':memory:');
  t.after(() => store.close());
  const submit = createHostWaitlist(store);
  const form = new URLSearchParams({ email: mailbox });
  submit(form);
  const result = await reviewHostWaitlist(store, message => {
    if (!message.includes('REMOVE')) return mailbox;
    t.mock.timers.tick(90 * 24 * 60 * 60 * 1000);
    assert.equal(findHostRequest(store, mailbox), undefined);
    assert.equal(submit(form), 'received');
    return 'REMOVE';
  }, true);
  assert.match(result, /changed since you looked/);
  assert.equal(findHostRequest(store, mailbox).email, mailbox);
});

test('contention between operator and server permits a safe retry on both connections', t => {
  const directory = mkdtempSync(join(tmpdir(), 'host-waitlist-'));
  const file = join(directory, 'fixture.sqlite');
  const server = openStore(file);
  const operator = openStore(file);
  t.after(() => {
    server.close();
    operator.close();
    rmSync(directory, { recursive: true });
  });
  const submit = createHostWaitlist(server);
  const form = new URLSearchParams({ email: mailbox });
  operator.transaction(() => assert.equal(submit(form), 'busy'));
  assert.equal(nextHostRequest(operator), undefined);
  assert.equal(submit(form), 'received');
  const pending = nextHostRequest(operator);
  server.transaction(() => assert.throws(() => retireHostRequest(operator, pending), isStoreBusy));
  assert.equal(retireHostRequest(operator, pending), true);
  assert.equal(nextHostRequest(server), undefined);
});

test('host setup preserves enrolled sign-in with the provider signup gate closed', async t => {
  const { origin, accounts, membershipWrites } = await startTvClubFixture(t, {
    rehearseHosts: true, clubProviderSignup: false, clubHostWaitlist: true,
  });
  const client = await request.newContext({ baseURL: origin, extraHTTPHeaders: { origin } });
  t.after(() => client.dispose());
  const page = await client.get('/clubs/start');
  assert.equal(page.url(), origin + '/account?next=%2Fclubs%2Fstart');
  const html = await page.text();
  assert.doesNotMatch(html, /Create an Atmosphere account/);
  const form = { _csrf: /name="_csrf" value="([^"]+)"/.exec(html)[1], next: '/clubs/start' };
  assert.equal((await client.post('/account/signup', { form })).status(), 404);
  const provider = await client.post('/account/login', { form: { ...form, handle: accounts.kai.handle } });
  const setup = await client.post(provider.url());
  assert.match(setup.url(), /\/clubs\/c-[a-f0-9]+\/setup$/);
  assert.match(await setup.text(), /Allow Space setup/);
  assert.deepEqual(membershipWrites, []);
});
