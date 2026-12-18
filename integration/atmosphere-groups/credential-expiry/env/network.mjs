// The disposable test network for atproto-media #141: a PLC directory, two
// reference PDSes on the spaces alpha, synthetic accounts, and the lexicons the
// PDSes resolve. Fixed ports inside one network namespace; nothing is published
// to the machine and nothing is kept between starts.
import { execFileSync } from 'node:child_process';
import dns from 'node:dns';
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync, rmSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import tls from 'node:tls';
import { randomBytes } from 'node:crypto';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TestPds, TestPlc, mockNetworkUtilities } from '@atproto/dev-env';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const STATE = process.env.STATE_DIR ?? join(root, 'state');
const PORTS = { plc: 7481, pdsA: 7482, pdsB: 7483, host: 7484, console: 7485, consoleTls: 7486 };
const CONSOLE_HOST = 'console.x141.localtest.me';
mkdirSync(STATE, { recursive: true });
rmSync(join(STATE, 'ready'), { force: true });

// The Group host's console signs people in as an OAuth client of their PDS,
// and a PDS reads a client's metadata only over https at a name. This process
// holds both PDSes, so it trusts a certificate made here and resolves the
// console's name to itself. No public DNS, nothing leaves the namespace.
const certDir = join(STATE, 'tls');
mkdirSync(certDir, { recursive: true });
const cert = join(certDir, 'cert.pem'); const key = join(certDir, 'key.pem');
execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-keyout', key, '-out', cert,
  '-days', '30', '-subj', `/CN=${CONSOLE_HOST}`, '-addext', `subjectAltName=DNS:${CONSOLE_HOST}`], { stdio: 'ignore' });
tls.setDefaultCACertificates([...tls.getCACertificates('default'), readFileSync(cert, 'utf8')]);
const lookup = dns.lookup;
dns.lookup = (hostname, options, callback) => {
  if (typeof options === 'function') [callback, options] = [options, {}];
  if (hostname !== CONSOLE_HOST) return lookup(hostname, options, callback);
  return options?.all ? callback(null, [{ address: '127.0.0.1', family: 4 }]) : callback(null, '127.0.0.1', 4);
};
https.createServer({ cert: readFileSync(cert), key: readFileSync(key) }, (req, res) => {
  const up = http.request({ host: '127.0.0.1', port: PORTS.console, path: req.url, method: req.method,
    headers: { ...req.headers, 'x-forwarded-proto': 'https', 'x-forwarded-host': req.headers.host } }, (r) => { res.writeHead(r.statusCode ?? 502, r.headers); r.pipe(res); });
  up.on('error', () => { res.writeHead(502); res.end('console not up'); });
  req.pipe(up);
}).listen(PORTS.consoleTls, '127.0.0.1');

const plc = await TestPlc.create({ port: PORTS.plc });
const pdsA = await TestPds.create({ didPlcUrl: plc.url, port: PORTS.pdsA, hostname: 'localhost' });
const pdsB = await TestPds.create({ didPlcUrl: plc.url, port: PORTS.pdsB, hostname: 'localhost', serviceHandleDomains: ['.test2'] });
mockNetworkUtilities([pdsA, pdsB]);

const post = async (url, body, token) => {
  for (let tries = 1; ; tries++) {
    const res = await fetch(url, { method: 'POST',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body) });
    if (res.ok) return res.json();
    const text = await res.text();
    if (tries === 5 || !text.includes('UpstreamFailure')) throw new Error(`synthetic network setup failed (HTTP ${res.status})`);
    await new Promise((r) => setTimeout(r, 500 * tries));
  }
};
// Fictional people. A = first PDS, B = second. Roles are assigned by the probes.
const people = { Rowan: 'A', Kai: 'A', Rae: 'A', Lee: 'A', Oz: 'A', Uma: 'A',
  Sam: 'B', Noor: 'B', Jules: 'B', Ada: 'B', Mo: 'B', Pax: 'B' };
const accounts = [];
const account = async (pds, alias, handle) => {
  const password = randomBytes(12).toString('base64url');
  const made = await post(`${pds.url}/xrpc/com.atproto.server.createAccount`, { email: `${alias.toLowerCase()}@example.invalid`, handle, password });
  return { alias, handle: made.handle, did: made.did, pds: pds.url, password, accessJwt: made.accessJwt };
};
for (const [alias, where] of Object.entries(people)) {
  const pds = where === 'A' ? pdsA : pdsB;
  accounts.push(await account(pds, alias, `${alias.toLowerCase()}-x141${where === 'A' ? '.test' : '.test2'}`));
}
const lexicons = await account(pdsA, 'Lexicons', 'lexicons-x141.test');

const all = (dir) => readdirSync(dir).flatMap((f) => {
  const path = join(dir, f);
  return statSync(path).isDirectory() ? all(path) : f.endsWith('.json') ? [path] : [];
});
for (const file of all(join(root, 'lexicons'))) {
  const doc = JSON.parse(readFileSync(file, 'utf8'));
  await post(`${pdsA.url}/xrpc/com.atproto.repo.createRecord`, { repo: lexicons.did, collection: 'com.atproto.lexicon.schema',
    rkey: doc.id, validate: false, record: { $type: 'com.atproto.lexicon.schema', ...doc } }, lexicons.accessJwt);
}
pdsA.ctx.cfg.lexicon.didAuthority = lexicons.did;
pdsB.ctx.cfg.lexicon.didAuthority = lexicons.did;

const strip = ({ accessJwt, password, ...rest }) => rest;
writeFileSync(join(STATE, 'network.json'), JSON.stringify({
  plc: plc.url, pds: [pdsA.url, pdsB.url], groupHost: `http://localhost:${PORTS.host}`,
  groupHostDid: `did:web:localhost%3A${PORTS.host}`, console: `https://${CONSOLE_HOST}:${PORTS.consoleTls}`, lexiconAuthority: lexicons.did,
  identities: accounts.map(strip),
}, null, 2));
// Sign-in secrets of the synthetic accounts. They exist only in this world's volume.
writeFileSync(join(STATE, 'accounts.private.json'), JSON.stringify(Object.fromEntries(accounts.map((a) => [a.alias, { handle: a.handle, password: a.password }])), null, 2));
writeFileSync(join(STATE, 'ready'), new Date().toISOString());
console.log('network ready');

const stop = async () => { await Promise.allSettled([pdsA.close(), pdsB.close()]); await plc.close(); process.exit(0); };
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
