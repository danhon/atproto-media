import assert from 'node:assert/strict';
import test from 'node:test';
import { clubDestination, clubThreadLink, clubThreadQuery } from '../public/club-destination.mjs';
import { clubAccountReturn, clubInviteReturn, clubSignupReturn } from '../src/club-account.mjs';
import { pilotClubPath } from '../src/club-address.mjs';

const topic = pilotClubPath + '/episodes/1';
const thread = 'a'.repeat(32);
const message = 'b'.repeat(32);
const query = `?message=${message}&source=a%20b&page=2&sort=oldest&thread=${thread}`;
const address = topic + query;
const target = '#message-' + message;
const url = input => new URL(input, 'https://tvclub.example');

test('the browser, sign-in and signup correct only conflicting Reply anchors', () => {
  for (const [hash, expected] of [
    ['', ''], ['#club-access', '#club-access'], [target, target],
    ['#message-' + thread, target], ['#%6dessage-' + thread, target], ['#%ff', '#%ff'],
  ]) {
    const input = address + hash;
    assert.equal(clubDestination(url(input)), address + expected);
    assert.equal(clubAccountReturn(input), address + expected);
    assert.equal(clubSignupReturn(input), address + expected);
  }
});

test('only an unambiguous Thread and Reply can select another page', () => {
  const local = topic + '?thread=' + thread + target;
  assert.equal(clubInviteReturn(local), local);
  assert.equal(clubThreadQuery(url(local).searchParams).message, undefined);
  for (const invalid of [topic + '?message=' + message, address + '&thread=' + thread, address + '&message=' + thread]) {
    const input = invalid + '#message-' + thread;
    assert.equal(clubThreadQuery(url(input).searchParams).message, undefined);
    assert.equal(clubDestination(url(input)), input);
    assert.equal(clubInviteReturn(input), undefined);
  }
  assert.equal(clubAccountReturn('//elsewhere.example' + address), '/');
  assert.equal(clubSignupReturn(pilotClubPath + '/manage' + query), undefined);
});

test('new Reply links include a scroll target and both keys without a saved page number', () => {
  assert.equal(clubThreadLink(topic, { thread, message }), `${topic}?thread=${thread}&message=${message}${target}`);
  assert.equal(clubDestination(url(address), { suggestAnchor: true }), address + target);
});
