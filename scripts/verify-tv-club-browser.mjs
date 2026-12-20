import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { chromium, expect } from 'playwright/test';
import { clubPostKey } from '../src/club-threads.mjs';
import { createClubVisibility } from '../src/club-visibility.mjs';
import { nextHostRequest } from '../src/host-waitlist.mjs';
import { englishCopyFile } from '../src/copy.mjs';
import { installFixtureCovers, startTvClubFixture } from './tv-club-browser-fixture.mjs';
import { rehearsal as startProgressFixture, reply, spoilers, target } from './club-progress-fixture.mjs';
import { markPassiveStage, startPassiveObserver } from './security/passive-observer.mjs';

// Playwright 1.65.0 uses the fleet's Chromium revision 1254.
const viewports = [
  { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  { viewport: { width: 1200, height: 900 } },
];
const button = (page, name) => page.getByRole('button', { name, exact: true });
const heading = (page, name) => page.getByRole('heading', { name, exact: true });
const link = (page, name) => page.getByRole('link', { name, exact: true });
const named = actor => new RegExp(actor.displayName);
const checkbox = (list, actor) => list.getByRole('checkbox', { name: named(actor) });
const selection = page => page.getByRole('region', { name: 'Selected people' });
const status = page => page.locator('[data-invite-status]');
const dids = (...actors) => actors.map(actor => actor.did).sort();
const membershipWrite = (space, actor, action) => ({ path: space.path, did: actor.did, action });

async function openBrowser(t, browser, viewport, origin) {
  const context = await browser.newContext({ ...viewport, serviceWorkers: 'block' });
  t.after(() => context.close());
  await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  context.setDefaultTimeout(7_500);
  const errors = [];
  t.after(() => assert.deepEqual(errors, [], 'Page JavaScript errors'));
  const newPage = async () => {
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    return page;
  };
  return { page: await newPage(), newPage };
}

async function approve(page, actor, scope) {
  await expect(heading(page, 'Fixture OAuth provider')).toBeVisible();
  await expect(page.getByText(`${actor.handle} requesting ${scope}`, { exact: true })).toBeVisible();
  await button(page, 'Approve fixture authorization').click();
}

async function signIn(page, origin, actor) {
  await page.goto(origin);
  await link(page, 'Sign in').click();
  await page.getByRole('combobox', { name: 'Atmosphere account' }).fill(actor.handle);
  await button(page, 'Sign in').click();
  await approve(page, actor, 'atproto');
  await expect(link(page, 'Account')).toBeVisible();
}

async function manageClub(page, origin, space, actor, scope) {
  await page.goto(origin + space.path);
  await link(page, 'Manage club').click();
  await button(page, 'Allow Space management').click();
  await approve(page, actor, scope);
  await expect(heading(page, 'Manage the Space')).toBeVisible();
  await expect(page).toHaveURL(origin + space.path + '/manage');
}

async function revokeAccount(page, origin, space, actor) {
  await page.goto(origin + space.path + '/manage');
  await page.getByText('Invite or revoke one account', { exact: true }).click();
  await page.getByRole('combobox', { name: 'Member account' }).fill(actor.handle);
  await button(page, 'Revoke access').click();
  await expect(page).toHaveURL(origin + space.path + '/manage?notice=revoked');
  await expect(page.getByRole('status').filter({ hasText: 'Member access revoked.' })).toBeVisible();
}

async function addByTypeahead(page, query, actor, keyboard = false, label = 'Search people') {
  const search = page.getByRole('combobox', { name: label });
  await search.fill(query);
  const option = page.getByRole('option', { name: named(actor) });
  await expect(option).toBeVisible();
  if (keyboard) {
    await search.press('ArrowDown');
    await search.press('Enter');
  } else {
    await option.click();
  }
  await expect(status(page)).toHaveText(`${actor.displayName} added to the selection.`);
  await expect(search).toHaveValue('');
  await expect(search).toBeFocused();
}

test('catalog-only edits reach the rendered invitation form and its browser updates on refresh', { timeout: 60_000 }, async t => {
  const directory = await mkdtemp(join(tmpdir(), 'tvclub-copy-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const file = pathToFileURL(join(directory, 'messages.json'));
  const messages = JSON.parse(await readFile(englishCopyFile, 'utf8'));
  await writeFile(file, JSON.stringify(messages));
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const fixture = await startTvClubFixture(t, { copyFile: file });
  const { origin, pilot, accounts: { host, kai, morgan } } = fixture;
  const { page, newPage } = await openBrowser(t, browser, viewports[0], origin);
  await signIn(page, origin, host);
  await manageClub(page, origin, pilot, host, 'neuromancer:host');
  await expect(button(page, 'Invite people')).toBeDisabled();

  const label = 'Find invitees <&"';
  messages['club.invites.searchPeople'] = label;
  messages['club.invites.confirm'] = '{count, plural, =0 {Review invitations} one {Review # invitation} other {Review # invitations}}';
  await writeFile(file, JSON.stringify(messages));
  const response = await page.reload();
  assert.match(await response.text(), /disabled>Review invitations<\/button>/);
  assert.match(await response.text(), /Find invitees &lt;&amp;&quot;/);
  const payload = JSON.parse(await page.locator('[data-invite-messages]').getAttribute('data-invite-messages'));
  assert.deepEqual(payload['club.invites.confirm'], { locale: 'en', pattern: messages['club.invites.confirm'] });
  assert.ok(Object.keys(payload).every(id => id === 'club.invites.confirm' || id.startsWith('club.invites.interaction.')));
  await expect(button(page, 'Review invitations')).toBeDisabled();
  await addByTypeahead(page, 'Kai', kai, false, label);
  await expect(button(page, 'Review 1 invitation')).toBeEnabled();
  await addByTypeahead(page, 'Morgan', morgan, true, label);
  await expect(button(page, 'Review 2 invitations')).toBeEnabled();
  await button(page, 'Remove Morgan Chen').click();
  await expect(status(page)).toHaveText('Morgan Chen removed from the selection.');
  await button(page, 'Remove Kai Ortiz').click();
  await expect(button(page, 'Review invitations')).toBeDisabled();

  const account = await newPage();
  await account.goto(origin + '/account');
  await button(account, 'Sign out of TV Club').click();
  const search = page.getByRole('combobox', { name: label });
  await search.fill(kai.did);
  await button(page, 'Add account').click();
  await expect(status(page)).toHaveText('Club sign-in expired. Reopen Manage club and sign in again.');
  assert.deepEqual(fixture.inviteAttempts, []);

  messages['club.invites.interaction.removeAccount'] = 'Remove {name}';
  await writeFile(file, JSON.stringify(messages));
  const invalid = await page.request.get(origin + pilot.path);
  assert.equal(invalid.status(), 500);
  assert.match(await invalid.text(), /messages\.json: club\.invites\.interaction\.removeAccount: unexpected string argument name/);

  messages['club.invites.interaction.removeAccount'] = 'Remove {account}';
  delete messages['club.invites.interaction.checkingAccount'];
  await writeFile(file, JSON.stringify(messages));
  const missing = await page.request.get(origin + pilot.path);
  assert.equal(missing.status(), 500);
  assert.match(await missing.text(), /messages\.json: missing message club\.invites\.interaction\.checkingAccount/);
});

function confirmations(page, origin, space) {
  const requests = [];
  page.on('request', request => {
    if (request.method() !== 'POST' || request.url() !== origin + space.path + '/invite-members') return;
    const form = new URLSearchParams(request.postData());
    requests.push({ operation: form.get('operation'), dids: form.getAll('did').sort() });
  });
  return requests;
}

async function checkNoHorizontalScroll(page) {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Page scrolls horizontally');
}

async function readFromCalendar(t, browser, feedUrl) {
  // A second loopback origin lets Chromium enforce CORS as an independent event app.
  const server = createServer((req, res) => res.writeHead(200, { 'Content-Type': 'text/html' }).end('<title>Fixture calendar</title>'));
  server.listen(0, '127.0.0.1');
  t.after(() => server[Symbol.asyncDispose]());
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  const page = await browser.newPage();
  await page.goto(origin);
  const body = await page.evaluate(async url => {
    const response = await fetch(url, { credentials: 'omit' });
    if (!response.ok || response.type !== 'cors') throw new Error('Public event feed unavailable to calendar');
    return response.text();
  }, feedUrl);
  await page.close();
  return { origin, body };
}

async function rehearseAccountRoles(t, browser, viewport) {
  const fixture = await startTvClubFixture(t);
  const { origin, pilot, second, accounts: { host, secondHost }, authorizations, membershipWrites } = fixture;
  const { page } = await openBrowser(t, browser, viewport, origin);
  await signIn(page, origin, host);
  await link(page, 'Open the Neuromancer club').click();
  await expect(page).toHaveURL(origin + pilot.path);
  await expect(link(page, 'Manage club')).toBeVisible();
  await expect(heading(page, 'Manage the Space')).toHaveCount(0);
  const key = clubPostKey(pilot.post.uri);
  const hostLink = pilot.path + '/episodes/1?sort=oldest&message=' + key + '&thread=' + key;
  await page.goto(origin + hostLink);
  const management = link(page, 'Manage club');
  const next = () => management.evaluate(anchor => new URL(anchor.href).searchParams.get('next'));
  await expect.poll(next).toBe(hostLink);
  await page.evaluate(() => { location.hash = 'club-access'; });
  await expect.poll(next).toBe(hostLink + '#club-access');
  await management.click();
  await expect(page.locator('input[name="next"]')).toHaveValue(hostLink + '#club-access');
  await page.goto(origin + pilot.path);
  await manageClub(page, origin, pilot, host, 'neuromancer:host');
  await checkNoHorizontalScroll(page);
  await page.goto(origin);
  await expect(link(page, 'Return to last club')).toHaveAttribute('href', pilot.path);
  await expect(link(page, 'Open the Neuromancer club')).toHaveCount(0);

  const threadKey = clubPostKey(second.post.uri);
  const discussion = `${origin}${second.path}/episodes/1?sort=oldest&message=${threadKey}&thread=${threadKey}#club-access`;
  await page.goto(discussion);
  await expect(page.getByText(second.post.text, { exact: true })).toHaveCount(0);
  await expect(link(page, 'Manage club')).toHaveCount(0);
  await expect(page.getByRole('combobox', { name: 'Atmosphere account' })).toHaveCount(0);
  await button(page, 'Allow club access').click();
  await approve(page, host, 'second:member');
  await expect(page).toHaveURL(discussion);
  await expect(page.getByText(second.post.text, { exact: true })).toBeVisible();
  await expect(link(page, 'Manage club')).toHaveCount(0);
  assert.deepEqual(authorizations, [
    { scope: 'atproto', did: host.did },
    { scope: 'neuromancer:host', did: host.did },
    { scope: 'second:member', did: host.did },
  ]);
  assert.equal((await page.goto(origin + second.path + '/manage')).status(), 403);
  await page.goto(discussion);

  const { page: secondHostPage } = await openBrowser(t, browser, viewport, origin);
  await signIn(secondHostPage, origin, secondHost);
  await expect(link(secondHostPage, 'Return to last club')).toHaveCount(0);
  await manageClub(secondHostPage, origin, second, secondHost, 'second:host');
  await revokeAccount(secondHostPage, origin, second, host);
  assert.deepEqual(membershipWrites, [membershipWrite(second, host, 'revoke')]);
  await page.reload();
  await expect(heading(page, 'Invitation required')).toBeVisible();
  await expect(page.getByText(second.post.text, { exact: true })).toHaveCount(0);
  await page.goto(origin + pilot.path + '/manage');
  await expect(heading(page, 'Manage the Space')).toBeVisible();

  await page.goto(discussion);
  await link(page, 'Account').click();
  await expect(page.getByText('@' + host.handle, { exact: true })).toBeVisible();
  await button(page, 'Sign out of TV Club').click();
  await expect(page).toHaveURL(discussion);
  await expect(button(page, 'Sign in')).toBeVisible();
  await expect(page.getByText(second.post.text, { exact: true })).toHaveCount(0);
  await page.goto(origin);
  await expect(link(page, 'Return to last club')).toHaveCount(0);
}

async function rehearseInviteSelection(t, browser, viewport) {
  const fixture = await startTvClubFixture(t, { unconfirmedOnce: 'rowan' });
  const { origin, pilot, second, accounts, inviteAttempts, membershipWrites } = fixture;
  const { host, kai, morgan, ari, inez, rowan, sam, harper, restricted } = accounts;
  const { page } = await openBrowser(t, browser, viewport, origin);
  const writes = confirmations(page, origin, pilot);
  await signIn(page, origin, host);
  await manageClub(page, origin, pilot, host, 'neuromancer:host');

  await addByTypeahead(page, 'Kai', kai);
  await addByTypeahead(page, 'Morgan', morgan, true);
  await addByTypeahead(page, 'Ari', ari);
  await expect(button(page, 'Invite 3 people')).toBeEnabled();

  await page.getByText('Following', { exact: true }).click();
  const following = page.getByRole('list', { name: 'People you follow' });
  await expect(checkbox(following, kai)).toBeChecked();
  await expect(checkbox(following, sam)).toBeDisabled();
  await expect(following).not.toContainText(restricted.displayName);
  await button(page, 'Show more people').click();
  await expect(checkbox(following, harper)).toBeVisible();
  await expect(checkbox(following, kai)).toHaveCount(1);
  const filter = page.getByRole('searchbox', { name: 'Filter people you follow' });
  await filter.fill('tRaN');
  await filter.press('Enter');
  await expect(following.getByRole('checkbox')).toHaveCount(1);
  await checkbox(following, harper).check();

  await page.getByText('Import from Bluesky', { exact: true }).click();
  const source = page.getByLabel('Bluesky list or starter pack link');
  const imported = page.getByRole('list', { name: 'Accounts from Bluesky' });
  await source.fill(`https://bsky.app/profile/${host.handle}/lists/television-friends`);
  await button(page, 'Preview people').click();
  await expect(checkbox(imported, kai)).toBeChecked();
  await expect(checkbox(imported, sam)).toBeDisabled();
  await expect(checkbox(imported, host)).toBeDisabled();
  await page.getByLabel('Select all eligible accounts').check();
  await expect(checkbox(imported, inez)).toBeChecked();
  await expect(selection(page).getByRole('listitem')).toHaveCount(5);

  await source.fill('https://go.bsky.app/FixturePack');
  await button(page, 'Preview people').click();
  await expect(checkbox(imported, rowan)).toBeEnabled();
  await expect(checkbox(imported, rowan)).not.toBeChecked();
  await checkbox(imported, rowan).check();
  await expect(selection(page).getByRole('listitem')).toHaveCount(6);
  await button(page, 'Remove Morgan Chen').click();
  await expect(selection(page)).not.toContainText(morgan.displayName);
  await checkNoHorizontalScroll(page);
  assert.deepEqual(writes, [], 'Only confirmation submits membership');
  assert.deepEqual(inviteAttempts, [], 'Preview and draft edits must leave the roster alone');
  assert.deepEqual(membershipWrites, []);
  assert.deepEqual([...pilot.roster], [sam.did]);
  assert.deepEqual([...second.roster], [host.did]);

  const intended = dids(kai, ari, harper, inez, rowan);
  await button(page, 'Invite 5 people').click();
  await expect(status(page)).toContainText('Could not confirm access for 1');
  assert.deepEqual(writes.map(write => write.dids), [intended]);
  await expect(selection(page).getByRole('listitem')).toHaveCount(1);
  await expect(selection(page)).toContainText(rowan.displayName);
  await button(page, 'Invite 1 person').click();
  await expect(status(page)).toContainText('Access granted to 1');
  await expect(page.getByText('No one selected.')).toBeVisible();
  assert.deepEqual(writes.map(write => write.dids), [intended, [rowan.did]]);
  assert.notEqual(writes[0].operation, writes[1].operation, 'A different remaining selection needs a new operation');
  assert.deepEqual(inviteAttempts.map(attempt => [attempt.path, attempt.dids.toSorted()]), [
    [pilot.path, intended], [pilot.path, [rowan.did]],
  ]);
  assert.deepEqual(membershipWrites.map(write => [write.path, write.action]), intended.map(() => [pilot.path, 'invite']));
  assert.deepEqual(membershipWrites.map(write => write.did).sort(), intended);
  assert.deepEqual([...pilot.roster].sort(), dids(sam, kai, ari, harper, inez, rowan));
  assert.deepEqual([...second.roster], [host.did]);
}

async function rehearseLostResponse(t, browser, viewport) {
  const fixture = await startTvClubFixture(t);
  const { origin, pilot, second, accounts: { host, kai, sam }, inviteAttempts, membershipWrites } = fixture;
  const { page, newPage } = await openBrowser(t, browser, viewport, origin);
  const writes = confirmations(page, origin, pilot);
  await signIn(page, origin, host);
  await manageClub(page, origin, pilot, host, 'neuromancer:host');
  await addByTypeahead(page, 'Kai', kai);

  let lostResponse;
  await page.route(origin + pilot.path + '/invite-members', async route => {
    try {
      // Let the app commit the operation, then drop its response before Chromium sees it.
      lostResponse = await route.fetch({ maxRedirects: 0 });
    } finally {
      await route.abort();
    }
  }, { times: 1 });
  await button(page, 'Invite 1 person').click();
  await expect(status(page)).toContainText('Could not confirm access');
  assert.equal(lostResponse.status(), 200);
  assert.deepEqual((await lostResponse.json()).invited, [kai.did]);
  assert.deepEqual([...pilot.roster].sort(), dids(sam, kai));

  const { page: memberPage } = await openBrowser(t, browser, viewport, origin);
  await signIn(memberPage, origin, kai);
  await memberPage.goto(origin + pilot.path + '/kickoff');
  await button(memberPage, 'Allow club access').click();
  await approve(memberPage, kai, 'neuromancer:member');
  await expect(heading(memberPage, 'Earlier messages')).toBeVisible();
  await expect(memberPage.getByText(pilot.introduction.text, { exact: true })).toBeVisible();
  await expect(memberPage.getByText('Reply', { exact: true })).toHaveCount(0);

  // A second host tab can revoke access while the original tab still holds its draft and operation ID.
  await revokeAccount(await newPage(), origin, pilot, kai);
  await memberPage.reload();
  await expect(heading(memberPage, 'Invitation required')).toBeVisible();
  await expect(memberPage.getByText(pilot.introduction.text, { exact: true })).toHaveCount(0);

  await button(page, 'Invite 1 person').click();
  await expect(status(page)).toContainText('This invitation was already processed');
  await expect(page.getByText('No one selected.')).toBeVisible();
  assert.equal(writes.length, 2);
  assert.match(writes[0].operation, /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/);
  assert.deepEqual(writes[0].dids, [kai.did]);
  assert.deepEqual(writes[1], writes[0]);
  assert.deepEqual(inviteAttempts, [{ path: pilot.path, dids: [kai.did] }]);
  assert.deepEqual(membershipWrites, [membershipWrite(pilot, kai, 'invite'), membershipWrite(pilot, kai, 'revoke')]);
  assert.deepEqual([...pilot.roster], [sam.did]);
  assert.deepEqual([...second.roster], [host.did]);
  await memberPage.reload();
  await expect(heading(memberPage, 'Invitation required')).toBeVisible();
  await expect(memberPage.getByText(pilot.introduction.text, { exact: true })).toHaveCount(0);
}

async function chooseDesign(page, url, skin) {
  await page.goto(url + '/appearance');
  await page.getByRole('combobox', { name: 'Club design', exact: true }).selectOption(skin);
  await expect(page.locator('.club-editor-preview')).toHaveAttribute('data-skin', skin);
  await button(page, 'Publish changes').click();
  await expect(page).toHaveURL(url + '?notice=appearance-saved');
  await expect(page.locator('html')).toHaveAttribute('data-skin', skin);
}

async function rehearseDiscussions(t, browser, viewport) {
  const { origin, rehearsalSpaces, accounts: { kai, rowan, sam } } = await startTvClubFixture(t, { rehearseHosts: true });
  async function createClub(actor, invitees) {
    const { page } = await openBrowser(t, browser, viewport, origin);
    await signIn(page, origin, actor);
    await page.goto(origin + '/clubs/start');
    const space = rehearsalSpaces.get(new URL(page.url()).pathname.slice(0, -'/setup'.length));
    await button(page, 'Allow Space setup').click();
    await approve(page, actor, space.oauth.hostScope);
    await page.getByLabel('Club name').fill('Friday Night');
    const audience = page.locator('input[name="visibility"]');
    await expect(audience).toHaveCount(2);
    await expect(page.locator('input[name="visibility"]:checked')).toHaveCount(0);
    await page.locator('input[name="visibility"][value="private"]').check();
    await expect(page.locator('[data-preview="private"]')).toBeVisible();
    await expect(page.locator('[data-preview="private"]')).not.toContainText('Friday Night');
    await page.locator('input[name="visibility"][value="unlisted"]').check();
    await expect(page.locator('[data-preview="unlisted"]')).toContainText('Friday Night');
    await checkNoHorizontalScroll(page);
    await button(page, 'Create club').click();
    await expect(page).toHaveURL(origin + space.path);
    await link(page, 'Manage club').click();
    for (const invitee of invitees) {
      await page.getByText('Invite or revoke one account', { exact: true }).click();
      await page.getByRole('combobox', { name: 'Member account' }).fill(invitee.handle);
      await button(page, 'Invite member').click();
      await expect(page).toHaveURL(origin + space.path + '/manage?notice=invited');
    }
    return { page, space };
  }

  const article = (page, text) => page.getByRole('article').filter({ has: page.getByText(text, { exact: true }) });
  async function startThread(page, subject, text) {
    await page.getByText('Start a thread', { exact: true }).click();
    await page.getByLabel('Thread title (optional)').fill(subject);
    await page.getByLabel('Your message').fill(text);
    await button(page, 'Post thread').click();
    await expect(heading(page, subject)).toBeVisible();
    await expect(article(page, text)).toBeVisible();
  }
  async function prepareReply(page, parent, text) {
    const post = article(page, parent);
    await post.getByText('Reply', { exact: true }).click();
    await post.getByLabel('Your message').fill(text);
    return button(post, 'Post reply');
  }
  async function reply(page, parent, text) {
    const submit = await prepareReply(page, parent, text);
    await submit.click();
    await expect(page.locator('article:target')).toContainText(text);
  }

  const { page: host, space: first } = await createClub(kai, [sam, rowan]);
  const { page: friend, space: other } = await createClub(rowan, [sam]);
  const { page: member } = await openBrowser(t, browser, viewport, origin);
  const club = origin + first.path;
  await chooseDesign(host, club, 'dialup');
  await chooseDesign(friend, origin + other.path, 'iris');
  await member.goto(club);
  await expect(member.locator('html')).toHaveAttribute('data-skin', 'dialup');
  await expect(member.locator('[data-preference], [data-control="identity"]')).toHaveCount(0);
  await signIn(member, origin, sam);
  const subject = 'New to Friday Night';
  const intro = 'Hello, I am watching with my cat.';
  const question = 'What is your cat called?';
  const answer = 'Molly, of course.';
  await member.goto(club);
  await link(member, 'Introductions').click();
  await button(member, 'Allow club access').click();
  await approve(member, sam, first.oauth.memberScope);
  await expect(heading(member, 'Introductions')).toBeVisible();
  await expect(member.locator('.club-design-bar')).toContainText(first.path.slice(-8));
  await startThread(member, subject, intro);
  await friend.goto(club + '/kickoff');
  await button(friend, 'Allow club access').click();
  await approve(friend, rowan, first.oauth.memberScope);
  await link(friend, subject).click();
  await reply(friend, intro, question);
  await member.reload();
  await reply(member, question, answer);
  await checkNoHorizontalScroll(member);
  for (const [text, author] of [[intro, sam], [question, rowan], [answer, sam]]) {
    await expect(article(member, text).locator('header')).toContainText(author.displayName);
  }
  await link(article(member, answer), 'Link to this message').click();
  const exact = member.url();
  await link(article(member, answer), 'Share message').click();
  await expect(member.getByLabel('Permanent message link')).toHaveValue(exact);
  await expect(member.locator('#share-message')).toContainText('Anyone with the link');
  await expect(member.locator('#share-message')).toContainText('Discussion · Club members only');
  await checkNoHorizontalScroll(member);
  await member.goto(exact);
  await link(article(member, answer), rowan.displayName).click();
  await expect(member.locator('article:target')).toContainText(question);
  await link(article(member, question), sam.displayName).click();
  await expect(member.locator('article:target')).toContainText(intro);

  const { page: returning } = await openBrowser(t, browser, viewport, origin);
  await returning.goto(exact);
  await expect(returning.locator('body')).not.toContainText(answer);
  await returning.getByRole('combobox', { name: 'Atmosphere account' }).fill(sam.handle);
  await button(returning, 'Sign in').click();
  await approve(returning, sam, first.oauth.memberScope);
  await expect(returning).toHaveURL(exact);
  await expect(returning.locator('article:target')).toContainText(answer);
  await expect(returning.locator('html')).toHaveAttribute('data-skin', 'dialup');
  await member.goto(exact);
  await button(member, 'Standard appearance').click();
  await expect(member.locator('html')).toHaveAttribute('data-skin', 'standard');
  await expect(member.locator('article:target')).toBeFocused();
  await expect(member.locator('article:target')).toBeInViewport();
  await expect(member).toHaveURL(exact);
  await expect(member.locator('article:target')).toContainText(answer);
  await member.reload();
  await expect(member.locator('html')).toHaveAttribute('data-skin', 'standard');
  await returning.reload();
  await expect(returning.locator('html')).toHaveAttribute('data-skin', 'dialup');
  await member.goto(origin + other.path);
  await button(member, 'Allow club access').click();
  await approve(member, sam, other.oauth.memberScope);
  await expect(member.locator('html')).toHaveAttribute('data-skin', 'iris');
  await expect(member.locator('.club-design-bar')).toContainText(other.path.slice(-8));
  await checkNoHorizontalScroll(member);
  await member.goto(exact);
  await expect(member.locator('html')).toHaveAttribute('data-skin', 'standard');
  const secondTab = await member.context().newPage();
  await secondTab.goto(exact);
  await expect(secondTab.locator('html')).toHaveAttribute('data-skin', 'standard');
  await chooseDesign(host, club, 'orbit');
  await button(member, 'Use club design').click();
  await expect(member.locator('html')).toHaveAttribute('data-skin', 'orbit');
  await expect(secondTab.locator('html')).toHaveAttribute('data-skin', 'orbit');
  await secondTab.close();
  await expect(member.locator('article:target')).toBeFocused();
  await expect(member.locator('article:target')).toBeInViewport();
  for (const path of ['/club-orbit.svg', '/club-stars.svg']) {
    const art = await member.request.get(origin + path);
    assert.equal(art.status(), 200);
    assert.match(art.headers()['content-type'], /^image\/svg\+xml/);
  }
  await member.reload();
  await expect(member.locator('html')).toHaveAttribute('data-skin', 'orbit');
  await button(member, 'Standard appearance').click();
  await expect(member.locator('html')).toHaveAttribute('data-skin', 'standard');
  await button(member, 'Use club design').click();
  await expect(member.locator('html')).toHaveAttribute('data-skin', 'orbit');
  await expect(member).toHaveURL(exact);
  await expect(member.locator('article:target')).toBeFocused();
  await expect(member.locator('article:target')).toBeInViewport();
  await expect(member.locator('article:target')).toContainText(answer);
  await checkNoHorizontalScroll(member);

  for (const [path, topic, title, text, response] of [
    ['/teaser', 'Teaser impressions', 'Teaser lighting', 'I loved the lighting.', 'The colours stood out.'],
    ['/expectations', 'Expectations', 'Soundtrack hopes', 'I hope the music is good.', 'I hope so too.'],
    ['/episodes/1', 'Episode 1', 'Opening scene', 'That was fast.', 'A great start.'],
  ]) {
    await member.goto(club + path);
    await expect(heading(member, topic)).toBeVisible();
    await expect(member.getByText('No threads yet.', { exact: true })).toBeVisible();
    await startThread(member, title, text);
    await friend.goto(club + path);
    await link(friend, title).click();
    await reply(friend, text, response);
    await member.reload();
    await expect(article(member, response)).toBeVisible();
    await member.goto(exact.replace('/kickoff', path));
    await expect(heading(member, 'Thread unavailable')).toBeVisible();
    await expect(member.getByRole('article')).toHaveCount(0);
  }
  await member.goto(exact.replace(first.path, other.path));
  await expect(heading(member, 'Thread unavailable')).toBeVisible();
  await expect(member.getByRole('article')).toHaveCount(0);

  const stale = 'Written before the invitation was revoked.';
  const submit = await prepareReply(returning, answer, stale);
  await revokeAccount(host, origin, first, sam);
  await submit.click();
  await expect(heading(returning, 'Invitation required')).toBeVisible();
  await expect(returning.locator('body')).not.toContainText(answer);
  await returning.goto(exact);
  await expect(heading(returning, 'Invitation required')).toBeVisible();
  await expect(returning.locator('body')).not.toContainText(answer);
  await friend.goto(exact);
  await expect(friend.locator('article:target')).toContainText(answer);
  await expect(friend.getByRole('article')).toHaveCount(3);
  await expect(friend.getByText(stale, { exact: true })).toHaveCount(0);
}

test('the TV Club worker preserves private OAuth return and stores only the public offline screen', { timeout: 45_000 }, async t => {
  const browser = await chromium.launch();
  // Close the worker's connections before the fixture closes its listener.
  t.after(() => browser.close());
  const { origin, pilot, second, secondClubAlias, pwaRequests, accounts: { host } } = await startTvClubFixture(t);
  const context = await browser.newContext(viewports[0]);
  await context.addCookies([{ name: 'pwa_fixture', value: 'present', url: origin }]);
  const page = await context.newPage();
  await page.goto(origin + secondClubAlias);
  await expect(page).toHaveURL(origin + second.path);
  const cdp = await context.newCDPSession(page);
  const install = await cdp.send('Page.getAppManifest');
  assert.deepEqual(install.errors, []);
  assert.equal(install.url, origin + '/manifest.webmanifest');
  assert.equal(install.manifest.startUrl, origin + '/');
  assert.equal(install.manifest.id, origin + '/');
  assert.equal(install.manifest.scope, origin + '/');
  assert.equal(install.manifest.display, 'kStandalone');
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  const assets = ['/tvclub/v1/offline.css', '/tvclub/v1/offline.html', '/tvclub/v1/pwa.js'];
  assert.ok(pwaRequests.some(({ path, destination, hasCookie }) => path === '/tvclub/v1/pwa.js' && destination === 'script' && hasCookie));
  const precache = pwaRequests.filter(({ path, destination }) => assets.includes(path) && destination === 'empty')
    .sort((a, b) => a.path.localeCompare(b.path));
  assert.deepEqual(precache, assets.map(path => ({ path, destination: 'empty', hasCookie: false })));

  const threadKey = clubPostKey(second.post.uri);
  const discussion = `${origin}${second.path}/episodes/1?thread=${threadKey}&message=${threadKey}#message-${threadKey}`;
  const feedUrl = origin + second.path + '/events.json';
  const calendar = await readFromCalendar(t, browser, feedUrl);
  assert.ok(JSON.parse(calendar.body).events.some(event =>
    event.episodePage === 'https://media.example/shows/neuromancer/episodes/episode-1'));
  for (const privateValue of [second.post.text, second.post.uri, second.post.subject, host.handle, host.did]) {
    assert.equal(calendar.body.includes(privateValue), false, 'Public release feed contains fixture member data');
  }

  async function checkClubResponses(invited) {
    // Use the current browser session's cookies and ask with the external calendar's Origin.
    const options = { headers: { Origin: calendar.origin } };
    const eventFeed = await context.request.get(feedUrl, options);
    assert.equal(eventFeed.status(), 200);
    assert.equal(eventFeed.headers()['access-control-allow-origin'], '*');
    assert.equal(eventFeed.headers()['access-control-allow-credentials'], undefined);
    assert.equal(eventFeed.headers()['set-cookie'], undefined);
    assert.equal(eventFeed.headers()['cache-control'], 'private, no-store');
    assert.equal(await eventFeed.text(), calendar.body, 'Feed varies with club membership');
    const thread = await context.request.get(discussion, options);
    assert.equal(thread.status(), 200);
    assert.equal(thread.headers()['access-control-allow-origin'], undefined);
    assert.equal(thread.headers()['access-control-allow-credentials'], undefined);
    assert.equal(thread.headers()['cache-control'], 'private, no-store');
    assert.equal((await thread.text()).includes(second.post.text), invited, 'Discussion body disagrees with membership');
  }

  await checkClubResponses(false);
  await page.goto(discussion);
  await expect(page.getByText(second.post.text, { exact: true })).toHaveCount(0);
  await page.getByRole('combobox', { name: 'Atmosphere account' }).fill(host.handle);
  await button(page, 'Sign in').click();
  await approve(page, host, 'second:member');
  await expect(page).toHaveURL(discussion);
  await expect(page.getByText(second.post.text, { exact: true })).toBeVisible();
  const dashboard = await page.goto(origin + '/my-clubs');
  assert.equal(dashboard.headers()['cache-control'], 'private, no-store');
  await expect(heading(page, 'My clubs')).toBeVisible();
  await expect(link(page, 'Second Club')).toHaveAttribute('href', second.path);
  const returnShortcut = link(page, 'Return to last club');
  await expect(returnShortcut).toHaveCSS('color', 'rgb(241, 245, 236)');
  await expect(returnShortcut).toHaveCSS('background-color', 'rgb(25, 33, 27)');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));

  const { page: installedPage } = await openBrowser(t, browser, viewports[0], origin);
  await signIn(installedPage, origin, host);
  await expect(link(installedPage, 'Return to last club')).toHaveAttribute('href', second.path);
  await link(installedPage, 'Return to last club').click();
  await expect(installedPage).toHaveURL(origin + second.path);

  await checkClubResponses(true);
  const pwaFeed = await page.evaluate(async url => {
    if (!navigator.serviceWorker.controller) throw new Error('Expected the club worker to control the member page');
    const response = await fetch(url);
    return { status: response.status, cacheControl: response.headers.get('cache-control'), body: await response.text() };
  }, feedUrl);
  assert.deepEqual(pwaFeed, { status: 200, cacheControl: 'private, no-store', body: calendar.body });
  await context.setOffline(true);
  const offlinePage = await context.newPage();
  for (const destination of [origin + '/', origin + pilot.path, origin + '/my-clubs', discussion]) {
    await offlinePage.goto(destination);
    await expect(heading(offlinePage, 'You’re offline')).toBeVisible();
    await expect(offlinePage).toHaveURL(destination);
    await expect(offlinePage.getByText(second.post.text, { exact: true })).toHaveCount(0);
    await expect(link(offlinePage, 'Second Club')).toHaveCount(0);
  }
  const offlineWrite = await offlinePage.evaluate(async () => {
    try { return (await fetch('/account/logout', { method: 'POST' })).status; }
    catch { return 'network error'; }
  });
  assert.equal(offlineWrite, 'network error');
  const cached = await offlinePage.evaluate(async () => {
    const names = await caches.keys();
    const requests = await Promise.all(names.map(async name => (await caches.open(name)).keys()));
    return requests.flat().map(request => request.url).sort();
  });
  assert.deepEqual(cached, assets.map(path => origin + path));

  await context.setOffline(false);
  await button(offlinePage, 'Try again').click();
  await expect(offlinePage).toHaveURL(discussion);
  await expect(offlinePage.getByText(second.post.text, { exact: true })).toBeVisible();

  await context.setOffline(true);
  await offlinePage.reload();
  await expect(heading(offlinePage, 'You’re offline')).toBeVisible();
  assert.equal(second.roster.delete(host.did), true);
  await context.setOffline(false);
  const [firstReturn] = await Promise.all([
    offlinePage.waitForResponse(response => response.request().isNavigationRequest()),
    button(offlinePage, 'Try again').click(),
  ]);
  assert.equal(firstReturn.url(), discussion.split('#')[0]);
  assert.equal(firstReturn.status(), 200);
  const firstBody = await firstReturn.text();
  assert.match(firstBody, /Invitation required/);
  for (const privateValue of [second.post.text, second.post.subject, second.post.uri]) {
    assert.equal(firstBody.includes(privateValue), false, 'First document after reconnect contains private discussion data');
  }
  await expect(heading(offlinePage, 'Invitation required')).toBeVisible();
  await expect(offlinePage.getByText(second.post.text, { exact: true })).toHaveCount(0);
  await checkClubResponses(false);
  await offlinePage.goto(origin);
  await link(offlinePage, 'Return to last club').click();
  await expect(heading(offlinePage, 'Invitation required')).toBeVisible();
});

test('TV Club passive membership journey', {
  skip: process.env.TV_CLUB_PASSIVE_FIXTURE !== '1', timeout: 240_000,
}, async t => {
  let browser;
  t.after(() => browser?.close());
  await markPassiveStage('fixture-initialize');
  const { origin, second, accounts: { host }, authorizations } = await startTvClubFixture(t, { passiveControl: true });
  const observer = await startPassiveObserver(t, origin);
  await markPassiveStage('browser-start');
  try {
    browser = await chromium.launch(observer.launchOptions);
  } catch (error) {
    if (/shared librar|missing dependencies|error while loading/i.test(error.message)) {
      await markPassiveStage('browser-libraries');
    }
    throw error;
  }
  const { page } = await openBrowser(t, browser, viewports[1], origin);
  await markPassiveStage('passive-control');
  assert.equal((await page.goto(origin + '/fixture-passive-control')).status(), 200);
  await observer.witness('signedOut', origin, () => page.goto(origin));
  await expect(link(page, 'Sign in')).toBeVisible();

  await markPassiveStage('invited');
  const threadKey = clubPostKey(second.post.uri);
  const discussion = `${origin}${second.path}/episodes/1?thread=${threadKey}&message=${threadKey}#message-${threadKey}`;
  const post = page.getByText(second.post.text, { exact: true });
  await page.goto(discussion);
  await expect(post).toHaveCount(0);
  await page.getByRole('combobox', { name: 'Atmosphere account' }).fill(host.handle);
  await button(page, 'Sign in').click();
  await approve(page, host, 'second:member');
  await expect(page).toHaveURL(discussion);
  assert.deepEqual(authorizations, [{ scope: 'second:member', did: host.did }]);
  await observer.witness('invited', discussion, () => page.reload());
  await expect(post).toBeVisible();

  await markPassiveStage('revoked');
  assert.equal(second.roster.delete(host.did), true);
  await observer.witness('revoked', discussion, () => page.reload());
  await expect(heading(page, 'Invitation required')).toBeVisible();
  await expect(post).toHaveCount(0);
  await browser.close();
  await observer.finish();
});

test('mobile PDS cover approval publishes the saved artwork and description, then withdraws both', { timeout: 45_000 }, async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const { origin, second, accounts } = await startTvClubFixture(t);
  const covers = installFixtureCovers(second);
  const { page } = await openBrowser(t, browser, viewports[0], origin);
  const { page: guest } = await openBrowser(t, browser, viewports[0], origin);
  await signIn(page, origin, accounts.secondHost);
  await manageClub(page, origin, second, accounts.secondHost, 'second:host');
  await link(page, 'Edit club page').click();
  const publish = button(page, 'Publish saved image and description publicly');
  const withdraw = button(page, 'Withdraw public cover');
  const saved = page.locator('[data-saved-cover]');
  const preview = page.getByRole('region', { name: 'Preview' });
  const description = 'Signal Desk composer alongside the episode The Signal Room';
  const draft = 'Signal Desk feed with recent conversations';
  async function chooseArtwork(name, alt) {
    const buffer = await readFile(new URL('../public/docs/examples/' + name, import.meta.url));
    await page.getByLabel('Upload artwork').setInputFiles({ name, mimeType: 'image/png', buffer });
    await page.getByLabel('Artwork description').fill(alt);
    await expect(preview.getByRole('img', { name: alt })).toHaveAttribute('src', /^blob:/);
  }
  await chooseArtwork('compose.png', description);
  await expect(publish).toHaveCount(0);
  await button(page, 'Publish changes').click();
  await expect(saved).toHaveAccessibleName(description);
  await expect(publish).toBeEnabled();
  const memberUrl = await saved.getAttribute('src');
  await guest.goto(origin + second.path);
  await expect(guest.getByRole('img', { name: description })).toHaveCount(0);

  // A failed download must leave the host unable to approve unseen artwork.
  await page.route(origin + memberUrl, route => route.abort());
  await page.reload();
  await expect(publish).toBeDisabled();
  await page.unroute(origin + memberUrl);
  await page.reload();
  await expect(publish).toBeEnabled();
  await chooseArtwork('feed.png', draft);
  await expect(saved).toHaveAccessibleName(description);
  await expect(saved).toHaveAttribute('src', memberUrl);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'Editor fits mobile width');
  await publish.click();
  await expect(withdraw).toBeEnabled();
  assert.equal(covers.approved.alt, description);
  await guest.reload();
  const publicCover = guest.getByRole('img', { name: description });
  await expect(publicCover).toBeVisible();
  await expect(publicCover).toHaveJSProperty('naturalWidth', 1600);
  const publicUrl = await publicCover.getAttribute('src');
  assert.notEqual(publicUrl, memberUrl);
  await expect(guest.locator('meta[property="og:image:alt"]')).toHaveAttribute('content', description);
  assert.ok(!(await guest.content()).includes(draft));
  await withdraw.click();
  await expect(publish).toBeEnabled();
  assert.equal(covers.approved, undefined);
  await guest.reload();
  await expect(publicCover).toHaveCount(0);
  await expect(guest.locator('meta[property="og:image"]')).toHaveCount(0);
  assert.equal((await guest.request.get(origin + publicUrl)).status(), 404);
});

test('TV Club host waitlist works with a keyboard on mobile and desktop, separate from host approval', async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const { origin, accounts, authorizations, membershipWrites, store, enrollApplicant } = await startTvClubFixture(t, {
    clubHostWaitlist: true, rehearseHosts: true,
  });
  for (const viewport of viewports) {
    const { page } = await openBrowser(t, browser, viewport, origin);
    await page.goto(origin);
    await checkNoHorizontalScroll(page);
    await expect(link(page, 'Start a Neuromancer club')).toBeVisible();
    await expect(link(page, 'Joining guide')).toBeVisible();
    const icon = link(page, 'TV Club').locator('img');
    await expect(icon).toBeVisible();
    await expect(icon).toHaveJSProperty('naturalWidth', 192);
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', origin + '/tvclub/v1/icon-512.png');
    await link(page, 'Join the host waitlist').click();
    const contact = link(page, 'hosts+withdraw@example.org');
    await expect(contact).toHaveAttribute('href', 'mailto:hosts%2Bwithdraw@example.org');
    await expect(contact).toBeVisible();
    await checkNoHorizontalScroll(page);
    const email = page.getByRole('textbox', { name: 'Email address' });
    await expect(email).toHaveAccessibleDescription(/private.*90 days.*no club access/);
    await email.fill('alex@example.org');
    await email.press('Tab');
    await expect(button(page, 'Join the host waitlist')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(heading(page, 'Host request received')).toBeVisible();
    await expect(contact).toBeVisible();
    await expect(page).toHaveURL(origin + '/host-waitlist/received');
    await checkNoHorizontalScroll(page);
  }
  assert.deepEqual(authorizations, []);
  const applicant = nextHostRequest(store);
  assert.equal(applicant.email, 'alex@example.org');
  assert.equal(nextHostRequest(store, [applicant.id]), undefined);
  const { page } = await openBrowser(t, browser, viewports[0], origin);
  await page.goto(origin);
  await link(page, 'Start a Neuromancer club').click();
  await button(page, 'Create an Atmosphere account').click();
  await approve(page, accounts.morgan, 'atproto');
  await expect(page).toHaveURL(origin + '/clubs/start');
  await expect(page.getByText(/Send your handle or DID privately/)).toBeVisible();
  await expect(link(page, 'return to setup')).toHaveAttribute('href', '/clubs/start');
  await expect(button(page, 'Allow Space setup')).toHaveCount(0);
  enrollApplicant();
  await link(page, 'return to setup').click();
  await expect(page).toHaveURL(/\/clubs\/c-[a-f0-9]+\/setup$/);
  await expect(page.getByText(/morgan\.example/).first()).toBeVisible();
  await expect(button(page, 'Allow Space setup')).toBeVisible();
  assert.deepEqual(nextHostRequest(store), applicant);
  assert.deepEqual(membershipWrites, []);
});

test('TV Club signup preserves the exact URL with or without a fragment and copies the new handle', async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const { origin, pilot, accounts } = await startTvClubFixture(t);
  const { page } = await openBrowser(t, browser, viewports[0], origin);
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
  const invitation = `${origin}${pilot.path}#watch-schedule`;
  await page.goto(invitation);
  await link(page, 'Join the club').click();
  await expect(page).toHaveURL(`${origin}${pilot.path}#club-access`);
  await button(page, 'Create an Atmosphere account').click();
  await approve(page, accounts.morgan, 'atproto');
  await expect(page).toHaveURL(invitation);
  await expect(page.getByLabel('Your new Atmosphere handle')).toHaveValue('@morgan.example');
  await button(page, 'Copy handle').click();
  await expect(page.getByText('Copied.', { exact: true })).toBeVisible();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), '@morgan.example');
  await checkNoHorizontalScroll(page);

  const unanchored = (await openBrowser(t, browser, viewports[0], origin)).page;
  const key = clubPostKey(pilot.post.uri);
  const noHash = `${origin}${pilot.path}/episodes/1?thread=${key}&message=${key}`;
  await unanchored.goto(noHash);
  await button(unanchored, 'Create an Atmosphere account').click();
  await approve(unanchored, accounts.morgan, 'atproto');
  await expect(unanchored).toHaveURL(noHash);
});

test('a private reply survives account switching and grant renewal with signup off and host intake open', async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const { origin, second, store, accounts, authorizations, membershipWrites } = await startTvClubFixture(t, {
    clubProviderSignup: false, clubHostWaitlist: true,
  });
  assert.equal(createClubVisibility(store).set(second.path, 'private', '', () => true), 'saved');
  second.episodeReplies.push(second.reply);
  const message = clubPostKey(second.reply.uri);
  const invite = `${origin}${second.path}/episodes/1?message=${message}&sort=oldest&thread=${clubPostKey(second.post.uri)}#message-${message}`;
  const { page } = await openBrowser(t, browser, viewports[0], origin);
  const target = page.locator('article:target.club-thread-post--target');
  const requests = [];
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/host-waitlist') || path === '/account/signup') requests.push(path);
  });
  async function existingAccount(actor) {
    await link(page, 'Sign in to TV Club').click();
    await expect(button(page, 'Create an Atmosphere account')).toHaveCount(0);
    await page.getByRole('combobox', { name: 'Atmosphere account' }).fill(actor.handle);
    await button(page, 'Sign in').click();
    await approve(page, actor, 'atproto');
    await expect(page).toHaveURL(invite);
  }

  await page.goto(invite);
  await expect(heading(page, 'Page unavailable')).toBeVisible();
  await expect(button(page, 'Create an Atmosphere account')).toHaveCount(0);
  await existingAccount(accounts.kai);
  await expect(heading(page, 'Page unavailable')).toBeVisible();
  await expect(page.getByText(second.reply.text)).toHaveCount(0);
  await expect(button(page, 'Allow club access')).toHaveCount(0);
  await page.locator('[data-club-sign-in]').click();
  await button(page, 'Sign out of TV Club').click();
  await expect(page).toHaveURL(invite);
  await existingAccount(accounts.host);
  await button(page, 'Allow club access').click();
  await approve(page, accounts.host, 'second:member');
  await expect(page).toHaveURL(invite);
  await expect(target).toContainText(second.reply.text);
  await expect(link(page, 'Manage club')).toHaveCount(0);

  second.revokedAtProvider.add(accounts.host.did);
  await page.reload();
  await expect(page.getByText(second.reply.text)).toHaveCount(0);
  await button(page, 'Allow club access').click();
  second.revokedAtProvider.clear();
  await approve(page, accounts.host, 'second:member');
  await expect(page).toHaveURL(invite);
  await expect(target).toContainText(second.reply.text);
  await page.reload();
  await expect(target).toContainText(second.reply.text);
  assert.deepEqual(authorizations.map(({ scope }) => scope), ['atproto', 'atproto', 'second:member', 'second:member']);
  assert.deepEqual(membershipWrites, []);
  assert.deepEqual(requests, []);
  assert.equal(nextHostRequest(store), undefined);
});

test('a forwarded private club link stays generic and opens the exact reply for an invitee', async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const { origin, second, accounts } = await startTvClubFixture(t);
  const owner = (await openBrowser(t, browser, viewports[1], origin)).page;
  await signIn(owner, origin, accounts.secondHost);
  await manageClub(owner, origin, second, accounts.secondHost, 'second:host');
  await chooseDesign(owner, origin + second.path, 'iris');
  await link(owner, 'Manage club').click();
  await link(owner, 'Edit club page').click();
  await owner.getByLabel('Who can see this club’s page?').selectOption('private');
  await button(owner, 'Save visibility').click();
  const invite = `${origin}${second.path}/episodes/1?thread=${clubPostKey(second.post.uri)}#club-access`;
  await owner.goto(invite);
  await button(owner, 'Allow Space management').click();
  await approve(owner, accounts.secondHost, 'second:host');
  await expect(owner).toHaveURL(invite);
  await link(owner, 'Manage club').click();
  await expect(heading(owner, 'Manage the Space')).toBeVisible();
  await link(owner, 'Share club link').click();
  await expect(owner.getByLabel('Club link', { exact: true })).toHaveValue(origin + second.path);
  await expect(owner.locator('#share-club')).toContainText('Invited members only');
  await expect(link(owner, 'Back to discussion')).toHaveAttribute('href', invite.slice(origin.length));

  const newcomer = (await openBrowser(t, browser, viewports[0], origin)).page;
  const signup = button(newcomer, 'Create an Atmosphere account');
  second.episodeReplies.push(second.reply);
  const replyKey = clubPostKey(second.reply.uri);
  const noHash = invite.split('#')[0] + '&message=' + replyKey;
  const selected = noHash + '#message-' + replyKey;
  const conflicting = noHash + '#message-' + clubPostKey(second.post.uri);
  for (const url of [noHash.replace(second.path, '/clubs/c-' + 'e'.repeat(32)), noHash]) {
    assert.equal((await newcomer.goto(url)).status(), 404);
    await expect(heading(newcomer, 'Page unavailable')).toBeVisible();
    await expect(signup).toBeVisible();
    const signInLink = await link(newcomer, 'Sign in to TV Club').getAttribute('href');
    assert.equal(new URL(signInLink, origin).searchParams.get('next'), url.slice(origin.length));
    await expect(newcomer.locator('[data-skin], meta[property="og:image"]')).toHaveCount(0);
  }
  await newcomer.goto(origin);
  await newcomer.goto(conflicting);
  await expect(newcomer).toHaveURL(selected);
  await signup.click();
  await approve(newcomer, accounts.morgan, 'atproto');
  await expect(newcomer).toHaveURL(selected);
  await expect(heading(newcomer, 'Page unavailable')).toBeVisible();
  await expect(button(newcomer, 'Copy DID')).toBeVisible();
  const address = await newcomer.getByLabel('Your Atmosphere DID').inputValue();
  assert.equal(address, accounts.morgan.did);
  await expect(newcomer.getByText(second.reply.text)).toHaveCount(0);
  await expect(button(newcomer, 'Allow club access')).toHaveCount(0);
  assert.equal(second.roster.has(accounts.morgan.did), false);
  await checkNoHorizontalScroll(newcomer);
  await owner.getByText('Invite or revoke one account', { exact: true }).click();
  await owner.getByRole('combobox', { name: 'Member account' }).fill(address);
  await button(owner, 'Invite member').click();
  await expect(owner).toHaveURL(origin + second.path + '/manage?notice=invited');
  assert.equal(second.roster.has(accounts.morgan.did), true);
  await newcomer.goto(origin);
  await newcomer.goto(selected);
  await button(newcomer, 'Allow club access').click();
  await approve(newcomer, accounts.morgan, 'second:member');
  await expect(newcomer).toHaveURL(selected);
  await expect(newcomer.locator('article:target')).toContainText(second.reply.text);
  await newcomer.goto(origin);
  await newcomer.goto(conflicting);
  await expect(newcomer).toHaveURL(selected);
  await expect(newcomer.locator('article:target.club-thread-post--target')).toContainText(second.reply.text);
  await expect(newcomer.locator('article:target')).toBeInViewport();
  await link(newcomer.locator('article:target'), 'Share message').click();
  await expect(newcomer.getByLabel('Permanent message link')).toHaveValue(selected);
  await expect(newcomer.locator('#share-message')).toContainText('Invited members only');
  await checkNoHorizontalScroll(newcomer);
  await newcomer.goto(selected);
  await revokeAccount(owner, origin, second, accounts.morgan);
  await link(newcomer.locator('article:target'), 'Share message').click();
  await expect(heading(newcomer, 'Page unavailable')).toBeVisible();
  await expect(newcomer.getByLabel('Permanent message link')).toHaveCount(0);
  await expect(newcomer.getByText(second.reply.text)).toHaveCount(0);

  const guest = (await openBrowser(t, browser, viewports[0], origin)).page;
  await guest.goto(invite);
  await expect(heading(guest, 'Page unavailable')).toBeVisible();
  await expect(guest.locator('[data-skin], [data-preference], [data-control="identity"]')).toHaveCount(0);
  await expect(guest.getByText('Second Club', { exact: true })).toHaveCount(0);
  await link(guest, 'Sign in to TV Club').click();
  await guest.getByRole('combobox', { name: 'Atmosphere account' }).fill(accounts.host.handle);
  await button(guest, 'Sign in').click();
  await approve(guest, accounts.host, 'atproto');
  await expect(guest).toHaveURL(invite);
  const request = guest.waitForResponse(response => response.request().method() === 'POST' && response.url() === origin + second.path + '/login');
  await button(guest, 'Allow club access').click();
  const consentResponse = await request;
  assert.equal(consentResponse.status(), 303, `Club consent received Origin ${await consentResponse.request().headerValue('origin')}`);
  await approve(guest, accounts.host, 'second:member');
  await expect(guest).toHaveURL(invite);
  await expect(guest.locator('html')).toHaveAttribute('data-skin', 'iris');
  await expect(guest.getByText('Welcome to the second fixture discussion.')).toBeVisible();
});

test('a member can renew expired cleanup permission on a phone after leaving without rejoining', async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  let grant, attempts = 0;
  const clubCleanup = {
    async authorize(scope) {
      assert.deepEqual(scope, { space: second.uri, author: accounts.host.did,
        collection: 'com.verylittlegravitas.media.clubpost', actions: ['read_self', 'delete'] });
      if (++attempts === 1) return; // Decline first, then accept on retry.
      grant = 'fixture-' + attempts;
      return grant;
    },
    valid(_scope, value) { return Boolean(grant && grant === value); },
  };
  const { origin, second, accounts, membershipWrites, store } = await startTvClubFixture(t, { clubCleanup });
  const { page } = await openBrowser(t, browser, viewports[0], origin);
  second.episodeReplies.push(second.reply);
  const message = clubPostKey(second.reply.uri);
  const discussion = origin + second.path + '/episodes/1?thread=' + clubPostKey(second.post.uri)
    + '&message=' + message + '#message-' + message;
  await signIn(page, origin, accounts.host);
  await page.goto(discussion);
  await button(page, 'Allow club access').click();
  await approve(page, accounts.host, 'second:member');
  for (const attempt of [1, 2]) {
    await expect(heading(page, 'Review departure terms')).toBeVisible();
    await expect(page.getByText(second.post.text)).toHaveCount(0);
    await page.getByRole('checkbox', { name: /I accept these terms/ }).check();
    await button(page, 'Request separate cleanup permission').click();
    if (attempt === 1) {
      await expect(page.locator('body')).toContainText('Cleanup permission was not confirmed');
      // Reopen with just the old club session. The terms page must bind the
      // confirmation and CSRF tokens to the same newly adopted account.
      await page.context().clearCookies();
      const id = 'c'.repeat(64);
      store.set('hosted-club-browser:' + second.path, id, { id, viewer: accounts.host, csrf: 'd'.repeat(64) });
      await page.context().addCookies([{ url: origin, name: 'media_hosted_club', value: id }]);
      await page.goto(discussion);
    }
  }
  await expect(page).toHaveURL(discussion);
  await expect(page.getByText(second.post.text)).toBeVisible();
  await expect(page.locator('article:target')).toContainText(second.reply.text);
  await page.getByText('Leave club', { exact: true }).click();
  await page.getByRole('checkbox', { name: /I understand permanent removal/ }).check();
  await button(page, 'Leave this club').click();
  await expect(heading(page, 'Private departure status')).toBeVisible();
  await expect(page.getByText('Removed from TV Club, PDS deletion pending')).toBeVisible();
  grant = undefined;
  await page.reload();
  await page.getByRole('checkbox', { name: /I accept these terms/ }).check();
  await button(page, 'Renew cleanup permission').click();
  await expect(page.getByText(/Cleanup permission granted/)).toBeVisible();
  await checkNoHorizontalScroll(page);
  assert.equal(attempts, 3);
  assert.equal(second.roster.has(accounts.host.did), false);
  assert.deepEqual(membershipWrites, [membershipWrite(second, accounts.host, 'revoke')]);
  assert.equal((await page.goto(discussion)).status(), 404);
  await expect(page.getByText(second.post.text)).toHaveCount(0);
});

test('TV Club browser rehearsal', async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  for (const viewport of viewports) {
    const width = viewport.viewport.width + 'px';
    await t.test(`${width} club discussions, replies, exact links, isolation and stale writes`, { timeout: 90_000 },
      t => rehearseDiscussions(t, browser, viewport));
    await t.test(`${width} site sign-in, independent Space grants, discussion return and revocation`, { timeout: 90_000 },
      t => rehearseAccountRoles(t, browser, viewport));
    await t.test(`${width} exact invite recipients across search, Following, list and starter pack`, { timeout: 90_000 },
      t => rehearseInviteSelection(t, browser, viewport));
    await t.test(`${width} lost confirmation response retries after revocation without regranting`, { timeout: 90_000 },
      t => rehearseLostResponse(t, browser, viewport));
  }
});

test('spoiler warning protects direct Reply history, refresh and repeated entry', async t => {
  const fixture = await startProgressFixture(t);
  const { origin } = fixture;
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const { page } = await openBrowser(t, browser, viewports[0], origin);
  await page.context().addCookies([fixture.cookie]);
  const id = 'message-' + clubPostKey(reply.uri);
  const destination = origin + target + '#' + id;
  const enter = button(page, 'Enter discussion');
  async function checkWarning() {
    await expect(enter).toBeVisible();
    assert.doesNotMatch(await page.content(), spoilers);
    await expect(page.locator('img, [property="og:image"]')).toHaveCount(0);
    assert.equal(page.url(), destination);
  }

  await page.goto(destination);
  await checkWarning();
  await page.reload();
  await checkWarning();
  const post = page.waitForRequest(request => request.method() === 'POST');
  await enter.click();
  await expect(page.locator('.club-thread-post--target')).toHaveAttribute('id', id);
  await expect(page.locator('#' + id)).toContainText('Secret reply');
  assert.equal(page.url(), destination);

  // Replay the exact form independently of browser resubmission prompts.
  for (const referer of [origin + target, undefined]) {
    const replay = await page.request.post(origin + target, {
      headers: { origin, 'content-type': 'application/x-www-form-urlencoded', ...(referer && { referer }) },
      data: (await post).postData(),
    });
    assert.equal(replay.status(), 409);
    assert.doesNotMatch(await replay.text(), spoilers);
  }
  await page.goBack();
  await checkWarning();
  await enter.click();
  await expect(page.locator('#' + id)).toContainText('Secret reply');
  const refreshed = await page.reload();
  assert.equal(refreshed.status(), 409);
  assert.doesNotMatch(await page.content(), spoilers);
  // Leave the POST result first. Navigating to the same fragment can be a no-op.
  await page.goto('about:blank');
  const fresh = await page.goto(destination);
  assert.equal(fresh.request().method(), 'GET');
  assert.equal(await fresh.request().headerValue('referer'), null);
  await checkWarning();
  assert.deepEqual(fixture.writes, []);
});
