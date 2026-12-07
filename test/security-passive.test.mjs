import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { allRows, matchDocuments, summarize, witnessNavigation } from '../scripts/security/passive-observer.mjs';

const origin = 'http://127.0.0.1:9876';
const marker = 'private-fixture-marker';
const url = origin + '/threads/synthetic?state=' + marker;
const counts = { signedOut: 1, invited: 1, revoked: 1 };
const control = { id: '1', pluginId: '10021', risk: 'Low', url: origin + '/fixture-passive-control' };

test('only a fresh proxy record of the returned document witnesses a journey', () => {
  const response = { url, status: 200, body: 'invitation required' };
  const message = { id: '8', requestHeader: 'GET ' + url + ' HTTP/1.1\r\n', responseHeader: 'HTTP/1.1 200 OK\r\n', responseBody: response.body };
  assert.deepEqual(matchDocuments([
    { ...message, id: '5' },
    { ...message, responseBody: marker },
    { ...message, responseHeader: 'HTTP/1.1 302 Found' },
    { ...message, requestHeader: 'GET /different HTTP/1.1' },
    message,
  ], response, 5), [message]);
});

test('a missing control or any missing journey prevents a clean result', () => {
  assert.equal(summarize(counts, [], origin).state, 'incomplete');
  for (const name of Object.keys(counts)) {
    assert.equal(summarize({ ...counts, [name]: 0 }, [control], origin).state, 'incomplete');
  }
  assert.deepEqual(summarize(counts, [control], origin), { state: 'clean', rules: [] });
});

test('only rule counts and severities survive synthetic private data in alerts', () => {
  const finding = { ...control, id: '2', url, evidence: marker, param: marker, description: marker };
  const summary = summarize(counts, [control, finding, finding, { ...finding, id: '3' }], origin);
  assert.deepEqual(summary, { state: 'findings', rules: [{ id: '10021', severity: 'Low', count: 2 }] });
  assert.ok(!JSON.stringify(summary).includes(marker));
  assert.throws(() => summarize(counts, [{ ...finding, pluginId: marker }], origin));
  assert.throws(() => summarize(counts, [{ ...finding, url: 'https://outside.example/' }], origin));
});

test('a cached navigation cannot reuse the immediately preceding OAuth return record', async () => {
  const message = { id: '7', requestHeader: 'GET ' + url + ' HTTP/1.1', responseHeader: 'HTTP/1.1 200 OK', responseBody: marker };
  const document = { url: () => url, status: () => 200, text: async () => marker };
  const rows = [message];
  const readMessages = async () => [...rows];
  await assert.rejects(witnessNavigation(url, async () => document, readMessages, async () => {}), /missing/);
  assert.equal(await witnessNavigation(url, async () => {
    rows.push({ ...message, id: '8' });
    return document;
  }, readMessages), 1);
});

test('one-based ZAP pagination returns each of 65 results once', async () => {
  const records = Array.from({ length: 65 }, (_, id) => ({ id }));
  const starts = [];
  const rows = await allRows('alert', 'alerts', origin, async (_component, _name, { start, count }) => {
    starts.push(start);
    return records.slice(start - 1, start - 1 + count);
  });
  assert.deepEqual(starts, [1, 33, 65]);
  assert.deepEqual(rows, records);
});

test('Docker reconciliation removes only owned resources and surfaces cleanup failure', () => {
  const checks = fileURLToPath(new URL('../scripts/security/passive-resources-test.py', import.meta.url));
  execFileSync('python3', ['-B', checks], { stdio: 'pipe' });
});
