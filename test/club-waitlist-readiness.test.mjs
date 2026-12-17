import assert from 'node:assert/strict';
import test from 'node:test';
import { startTvClubFixture } from '../scripts/tv-club-browser-fixture.mjs';
import { nextHostRequest, receiptPath, waitlistPath } from '../src/host-waitlist.mjs';

test('first and repeat waitlist receipts are identical and app events omit both query and form data', async t => {
  const events = [];
  const { origin, store } = await startTvClubFixture(t, {
    clubHostWaitlist: true, clubProviderSignup: false,
    log: { emit(...fields) { events.push(fields); } },
  });
  async function submit(email) {
    const receipt = await fetch(origin + waitlistPath, {
      method: 'POST', headers: { origin }, body: new URLSearchParams({ email }),
    });
    assert.equal(receipt.url, origin + receiptPath);
    assert.equal(receipt.status, 200);
    return receipt.text();
  }
  const rejected = await fetch(origin + waitlistPath + '?source=fictional-query-marker');
  assert.equal(rejected.status, 404);
  const first = await submit('Fictional-Form-Marker@example.org');
  assert.match(first, /Host request received/);
  assert.equal(await submit('fictional-form-marker@example.org'), first);
  const request = nextHostRequest(store);
  assert.equal(request.email, 'Fictional-Form-Marker@example.org');
  assert.equal(nextHostRequest(store, [request.id]), undefined);
  const statuses = events.filter(([kind, data]) => kind === 'http.completed' && data.route === 'waitlist')
    .map(([, data]) => data.status);
  assert.ok(statuses.includes(404) && statuses.includes(303));
  assert.doesNotMatch(first + JSON.stringify(events), /fictional-(query|form)-marker/i);
});
