import assert from 'node:assert/strict';
import { once } from 'node:events';
import { writeFile } from 'node:fs/promises';
import { createServer, request } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';

const zap = 'http://127.0.0.1:8080';
const controlPath = '/fixture-passive-control';
const stages = { signedOut: 'signed-out', invited: 'invited', revoked: 'revoked' };
export const markPassiveStage = name => writeFile('/tmp/passive-stage', name, { mode: 0o600 });
const severities = ['Informational', 'Low', 'Medium', 'High'];

async function view(component, name, params = {}) {
  const url = new URL(`/JSON/${component}/view/${name}/`, zap);
  url.search = new URLSearchParams(params);
  const response = await fetch(url, {
    headers: { 'X-ZAP-API-Key': process.env.ZAP_API_KEY },
    signal: AbortSignal.timeout(5_000),
  });
  assert.equal(response.status, 200, 'Observer API failed');
  const value = (await response.json())[name];
  assert.notEqual(value, undefined, 'Observer returned an unexpected result');
  return value;
}

export async function allRows(component, name, baseurl, readPage = view) {
  const rows = [];
  // The pinned ZAP APIs number records starting at one.
  for (let start = 1; start < 5_000; start += 32) {
    const page = await readPage(component, name, { baseurl, start, count: 32 });
    assert.ok(Array.isArray(page) && page.length <= 32);
    rows.push(...page);
    if (page.length < 32) return rows;
  }
  throw new Error('Fixture exceeded its bounded observation history');
}

// Chromium background and service-worker requests can bypass page routing. This proxy forwards
// only the fixture to ZAP. Both proxies and the fixture share a loopback-only Docker namespace.
async function fixtureOnlyProxy(t, origin) {
  const server = createServer((incoming, outgoing) => {
    if (!URL.canParse(incoming.url) || new URL(incoming.url).origin !== origin ||
        incoming.headers.host !== new URL(origin).host) {
      outgoing.writeHead(403).end();
      return;
    }
    const upstream = request(zap, { method: incoming.method, path: incoming.url, headers: incoming.headers }, response => {
      outgoing.writeHead(response.statusCode, response.headers);
      response.pipe(outgoing);
    });
    upstream.on('error', () => outgoing.destroy());
    incoming.pipe(upstream);
  });
  server.on('connect', (_req, socket) => socket.destroy());
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.closeAllConnections();
    return new Promise(resolve => server.close(resolve));
  });
  return { proxy: { server: `http://127.0.0.1:${server.address().port}`, bypass: '<-loopback>' } };
}

// Use fresh proxy history and match the browser's actual document, including the response body.
// Signed-in and revoked members request the same URL and can both get an HTML response.
export function matchDocuments(messages, response, afterId) {
  return messages.filter(message => {
    const [method, target] = message.requestHeader.split(' ', 3);
    const status = message.responseHeader.split(' ', 3)[1];
    return Number(message.id) > afterId && method === 'GET' && target &&
      new URL(target, response.url).href === response.url && Number(status) === response.status &&
      message.responseBody === response.body;
  });
}

export async function witnessNavigation(expectedUrl, navigate, readMessages, retryDelay = () => delay(200)) {
  const before = await readMessages();
  const afterId = Math.max(0, ...before.map(row => Number(row.id)));
  const document = await navigate();
  const url = new URL(document.url());
  url.hash = '';
  assert.equal(url.href, expectedUrl);
  const response = { url: url.href, status: document.status(), body: await document.text() };
  for (let attempt = 0; attempt < 10; attempt++) {
    const matches = matchDocuments(await readMessages(), response, afterId);
    if (matches.length) return matches.length;
    await retryDelay();
  }
  throw new Error('Browser document missing from passive observer history');
}

export function summarize(journeys, alerts, origin) {
  let controlObserved = false;
  const rules = new Map();
  const seenAlerts = new Set();
  for (const alert of alerts) {
    const alertId = String(alert.id);
    assert.match(alertId, /^\d+$/);
    if (seenAlerts.has(alertId)) continue;
    seenAlerts.add(alertId);
    const url = new URL(alert.url);
    assert.equal(url.origin, origin, 'Unexpected alert origin');
    const id = String(alert.pluginId);
    assert.match(id, /^\d+$/);
    assert.ok(severities.includes(alert.risk));
    if (url.pathname === controlPath) {
      if (id === '10021') controlObserved = true;
      continue;
    }
    if (/^\/fixture-consent\/\d+$/.test(url.pathname)) continue;
    const key = id + '-' + alert.risk;
    const rule = rules.get(key) || { id, severity: alert.risk, count: 0 };
    rule.count++;
    rules.set(key, rule);
  }
  const complete = controlObserved && ['signedOut', 'invited', 'revoked'].every(name => journeys[name] > 0);
  const state = complete ? (rules.size ? 'findings' : 'clean') : 'incomplete';
  return { state, rules: [...rules.values()].sort((a, b) => Number(a.id) - Number(b.id) || a.severity.localeCompare(b.severity)) };
}

export async function startPassiveObserver(t, origin) {
  assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
  const revision = process.env.FIXTURE_REVISION;
  assert.match(revision, /^[0-9a-f]{40}$/);
  await markPassiveStage('observer-connect');
  let versionResponse;
  for (let attempt = 0; attempt < 120; attempt++) {
    try {
      versionResponse = await fetch(new URL('/JSON/core/view/version/', zap), {
        headers: { 'X-ZAP-API-Key': process.env.ZAP_API_KEY },
        signal: AbortSignal.timeout(5_000),
      });
      break;
    } catch {
      await delay(500);
    }
  }
  assert.ok(versionResponse, 'Observer did not accept a loopback connection');
  await markPassiveStage('observer-version');
  assert.equal(versionResponse.status, 200);
  const { version: scannerVersion } = await versionResponse.json();
  assert.equal(scannerVersion, '2.17.0', 'Unexpected observer version');
  await markPassiveStage('observer-mode');
  assert.equal(await view('core', 'mode'), 'safe');
  const journeys = { signedOut: 0, invited: 0, revoked: 0 };
  let result = { state: 'incomplete', rules: [] };
  // Keep partial counts even when an assertion interrupts the browser journey.
  t.after(() => writeFile('/tmp/passive-summary.json', JSON.stringify({ revision, scannerVersion, journeys, ...result }),
    { mode: 0o600 }));
  await markPassiveStage('journey');
  return {
    launchOptions: await fixtureOnlyProxy(t, origin),
    async witness(name, expectedUrl, navigate) {
      await markPassiveStage(stages[name]);
      const target = new URL(expectedUrl);
      target.hash = '';
      assert.equal(target.origin, origin);
      const readMessages = () => allRows('core', 'messages', origin + target.pathname);
      journeys[name] = await witnessNavigation(target.href, navigate, readMessages);
      await markPassiveStage('journey');
    },
    async finish() {
      // The caller has closed Chromium. Allow an in-flight worker to finish dequeuing.
      await markPassiveStage('passive-drain');
      let idleSamples = 0;
      for (let i = 0; i < 120 && idleSamples < 2; i++) {
        await delay(500);
        const pending = await view('pscan', 'recordsToScan');
        const current = await view('pscan', 'currentTasks');
        assert.ok(Array.isArray(current));
        idleSamples = pending === '0' && !current.length ? idleSamples + 1 : 0;
      }
      assert.equal(idleSamples, 2, 'Passive inspection timed out');
      const sites = await view('core', 'sites');
      assert.deepEqual(sites, [origin], 'Proxy observed unexpected traffic');
      await markPassiveStage('passive-control');
      result = summarize(journeys, await allRows('alert', 'alerts', origin), origin);
      assert.notEqual(result.state, 'incomplete', 'Missing journey or passive control');
      await markPassiveStage('report');
    },
  };
}
