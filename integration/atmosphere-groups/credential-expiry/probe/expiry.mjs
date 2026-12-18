// atproto-media #141, part 1: how long does earlier access to a native Group
// Space really last? One Group, one private club Space with role-only grants,
// authors on both PDSes, and one reader per scenario:
//
//   role-loss   Rae (PDS A), Noor (PDS B): the last reading role is removed, they stay Group members
//   leave       Jules (PDS B): calls leaveGroup herself
//   eject       Lee (PDS A): an administrator deletes the membership
//   control     Ada (PDS B): keeps the Reader role throughout
//   never       Mo (PDS B): a Group member who never held a club role
//
// Before the change each reader gets, by direct requests:
//   retained-raw   one space credential (delegation token -> authorizeSpaceSync), kept and never renewed
//   retained-lib   one already-open @atproto/lex-space SpaceReader, which renews by itself
//   retained-sa    one service-auth token for the host index, asked with the longest expiry the PDS gives
// After it, on a schedule (every 2 s near the change and near expiry, else every
// 10 s) until every retained credential's own `exp` has passed by --after seconds:
//   by address   com.atproto.space.getRecord at each author's PDS for a Post from
//                before the change and one written after it, and the Group's own
//                record at the host; with retained-raw, retained-lib and a fresh credential.
//                (getRecord needs the library's per-request MAC exchange, so the raw
//                credentials are read through a SpaceReader pinned to that one token;
//                listRecords at the author's PDS is also sent as a plain signed request.)
//   by index     org.atgrp.internal.listSpaceRecords with fresh and with retained service auth
// Every observation is one JSON line in evidence/<run>/observations.jsonl.
// No lifetime is configured or shortened here: `exp` is read from each token.
//
//   node probe/expiry.mjs                 the full run (about 13 minutes)
//   node probe/expiry.mjs --smoke 40      a harness check that stops 40 s after the change. NOT an expiry measurement.
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { M, admit, credCall, groupToken, jwtPayload, login, must, now, openReader, outcome, pinnedReader, putAsGroup, readExact, sleep, spaceCredential, spaceUri, versions, world, xrpc, errName } from './lib.mjs';

import { served, refused } from './read-result.mjs';

const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? undefined : process.argv[i + 1]; };
const smoke = arg('smoke') ? Number(arg('smoke')) : null;
const AFTER = Number(arg('after') ?? 90);
const run = `${smoke ? 'smoke' : 'expiry'}-${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}`;
const dir = join(process.env.EVIDENCE_DIR ?? 'evidence', run);
mkdirSync(dir, { recursive: true });
const obsFile = join(dir, 'observations.jsonl');
const events = [];
const event = (what, detail = {}) => { const e = { at: now(), what, ...detail }; events.push(e); console.log(`[${e.at}] ${what} ${JSON.stringify(detail)}`); };

const POST = M + 'clubpost';
const scenarios = { Rae: 'role-loss', Noor: 'role-loss', Jules: 'leave', Lee: 'eject', Ada: 'control', Mo: 'never' };
const [rowan, kai, sam] = await Promise.all(['Rowan', 'Kai', 'Sam'].map(login));
const readers = Object.fromEntries(await Promise.all(Object.keys(scenarios).map(async (a) => [a, await login(a)])));

// ---- the Group, its club roles, and one private Space under a role-only native policy ----
const handle = `x${Date.now().toString(36)}.groups.test`;
const group = must(await rowan.host('org.atgrp.internal.createGroup', { method: 'POST', body: { handle, displayName: 'Expiry trial', joinPolicy: 'invite', metaPublicRead: false } }), 'createGroup').did;
const members = spaceUri(group, 'org.atgrp.members', 'self');
const club = spaceUri(group, M + 'clubspace', 'expiry');
let t = await groupToken(rowan, group, members);
must(await putAsGroup(t, members, group, 'org.atgrp.role', 'x-reader', { displayName: 'Trial reader' }), 'role');
must(await putAsGroup(t, members, group, 'org.atgrp.role', 'x-contributor', { displayName: 'Trial contributor' }), 'role');
must(await putAsGroup(t, members, group, 'org.atgrp.role', 'x-organizer', { displayName: 'Trial organizer' }), 'role');
const TOPIC = `space:${M}clubspace?skey=expiry&collection=${M}clubtopic&action=create&action=update&action=delete`;
const policy = { $type: 'org.atgrp.policy', unlisted: true, publicRead: false, grants: [{ role: 'x-reader', read: true }, { role: 'x-contributor', read: true, write: true }, { role: 'x-organizer', permissions: [TOPIC] }] };
must(await (await groupToken(rowan, group, club)).call('com.atproto.space.createSpace', { method: 'POST', body: { spaceType: M + 'clubspace', skey: 'expiry', policy } }), 'createSpace');
for (const p of [kai, sam, ...Object.values(readers)]) await admit(rowan, group, p);
t = await groupToken(rowan, group, members);
const setRoles = (tok, p, roles) => putAsGroup(tok, members, group, 'org.atgrp.membership', p.did, { roles, createdAt: now() });
must(await setRoles(t, kai, ['member', 'x-contributor', 'x-organizer']), 'roles');
must(await setRoles(t, sam, ['member', 'x-contributor']), 'roles');
for (const [a, s] of Object.entries(scenarios)) if (s !== 'never') must(await setRoles(t, readers[a], ['member', 'x-reader']), 'roles');
event('group ready', { group, club });

// The Group's own record in the Space, kept at the host, written by Kai as the Group (Organizer role).
let groupRecord = null;
{
  const gt = await groupToken(kai, group, club);
  const r = gt.ok ? await putAsGroup(gt, club, group, M + 'clubtopic', 'introductions', { title: 'Introductions', spoilerPolicy: 'Synthetic.', allowedEpisodes: [] }) : gt;
  must(r, 'Group baseline record');
  groupRecord = { collection: M + 'clubtopic', rkey: 'introductions' };
  event('group-owned record', { outcome: outcome(r) });
}

const writePost = async (p, text) => {
  const r = must(await p.pdsCall('com.atproto.space.createRecord', { method: 'POST', body: { space: club, repo: p.did, collection: POST, record: { $type: POST, topic: 'introductions', text, createdAt: now() } } }), `post ${p.alias}`);
  return { author: p.alias, repo: p.did, pds: p.pds, rkey: r.uri.split('/').pop(), uri: r.uri };
};
const posts = { oldKai: await writePost(kai, 'Synthetic Post by Kai before the change.'), oldSam: await writePost(sam, 'Synthetic Post by Sam before the change.') };
event('old Posts written', { oldKai: posts.oldKai.uri, oldSam: posts.oldSam.uri });

// ---- reads ----
const INDEX = 'org.atgrp.internal.listSpaceRecords';
const indexWith = async (bearer) => {
  const r = await xrpc(world.groupHost, INDEX, { params: { group, space: club, collection: POST }, headers: { authorization: `Bearer ${bearer}` } });
  if (!r.ok) return { outcome: outcome(r) };
  const uris = new Set((r.body.records ?? []).map((x) => x.uri));
  return { outcome: 'served', has: Object.fromEntries(Object.entries(posts).map(([k, p]) => [k, [...uris].some((u) => u.endsWith(`/${p.repo}/${POST}/${p.rkey}`) || u === p.uri)])) };
};
const byAddress = (reader, p) => readExact(reader, p.repo, POST, p.rkey);
const listAt = async (cred, p) => { const r = await credCall(cred, p.pds, p.repo, 'com.atproto.space.listRecords', { space: club, repo: p.repo, collection: POST, limit: 50 }); return r.ok ? `served ${r.body.records?.length ?? '?'}` : outcome(r); };
const hostRecord = (reader) => readExact(reader, group, groupRecord.collection, groupRecord.rkey);

// Wait until the host index has both old Posts, as the control reader sees it.
for (let i = 0; ; i++) {
  const r = await indexWith(await readers.Ada.serviceAuth(INDEX));
  if (r.has?.oldKai && r.has?.oldSam) break;
  if (i > 60) throw new Error(`the index never showed both old Posts`);
  await sleep(500);
}
event('index has both old Posts');

// ---- what each reader holds before the change ----
const held = {};
for (const [a, person] of Object.entries(readers)) {
  const raw = await spaceCredential(person, club);
  const lib = openReader(person, club);
  if (raw.ok) raw.reader = pinnedReader(raw, club);
  let libOpen; try { await lib.authorize(); libOpen = 'authorized'; } catch (e) { libOpen = errName(e); }
  const sa = await person.serviceAuthRaw(INDEX, { exp: Math.floor(Date.now() / 1000) + 3540 });
  const authorized = scenarios[a] !== 'never';
  const correctCredential = authorized
    ? raw.ok && Boolean(raw.token) && Number.isFinite(raw.exp) && libOpen === 'authorized'
    : !raw.ok && raw.step === 'authorizeSpaceSync' && raw.status === 400
      && raw.error === 'SpaceNotFound' && libOpen === '400 SpaceNotFound';
  if (!correctCredential || !sa.ok || !sa.body?.token) {
    throw new Error(`Incomplete baseline credentials for ${a}`);
  }
  held[a] = { raw, lib, libOpen, sa: sa.ok ? sa.body.token : null, saExp: sa.ok ? jwtPayload(sa.body.token).exp : null, t0: null };
  event('held before the change', { reader: a, scenario: scenarios[a],
    rawCredential: raw.ok ? { iat: raw.iat, exp: raw.exp, lifetimeSec: raw.exp - raw.iat, issuedAt: new Date(raw.iat * 1000).toISOString(), expiresAt: new Date(raw.exp * 1000).toISOString() } : { refused: `${raw.step} ${raw.status} ${raw.error}` },
    libraryReader: libOpen, retainedServiceAuth: sa.ok ? { exp: held[a].saExp, lifetimeSec: held[a].saExp - jwtPayload(sa.body.token).iat } : outcome(sa) });
}

let fullSignIn = {};   // a wholly new password sign-in, renewed about once a minute
let observationCount = 0;
let lastSignIn = 0;
async function tick(label) {
  if (Date.now() - lastSignIn > 55000) { lastSignIn = Date.now(); fullSignIn = Object.fromEntries(await Promise.all(Object.keys(readers).map(async (a) => [a, await login(a)]))); fullSignIn.at = now(); fullSignIn.used = false; }
  const newSignIn = !fullSignIn.used; fullSignIn.used = true;
  await Promise.all(Object.entries(readers).map(async ([a, person]) => {
    const h = held[a];
    const out = [];
    // A round can span several requests or a library renewal. Record each
    // observation's time window, including all work done by its client.
    async function measure(client, route, target, request, describe = result => result) {
      const at = Date.now();
      const result = await request();
      const end = Date.now();
      out.push({
        t: new Date(at).toISOString(), completedAt: new Date(end).toISOString(),
        label, reader: a, scenario: scenarios[a], pds: person.pds,
        sinceChangeSec: h.t0 ? (at - h.t0) / 1000 : null,
        rawExpInSec: h.raw.ok ? (1000 * h.raw.exp - at) / 1000 : null,
        client, route, target, result: describe(result),
      });
      return result;
    }
    async function addresses(client, reader) {
      for (const [k, p] of Object.entries(posts)) {
        await measure(client, 'address', k, () => byAddress(reader, p));
      }
      if (client === 'retained-raw') {
        await measure(client, 'address-list', 'sam-repo', () => listAt(h.raw, posts.oldSam));
      }
      if (groupRecord) await measure(client, 'address', 'group-record@host', () => hostRecord(reader));
    }
    if (h.raw.ok) await addresses('retained-raw', h.raw.reader);
    await addresses('retained-lib', h.lib);
    const session = newSignIn ? fullSignIn[a] : person;
    const client = newSignIn ? 'fresh-new-sign-in' : 'fresh';
    const fresh = await measure(client, 'credential', 'authorizeSpaceSync',
      () => spaceCredential(session, club),
      r => r.ok ? `issued lifetime ${r.exp - r.iat}s` : `${r.step} ${r.status} ${r.error}`);
    if (fresh.ok) await addresses(client, pinnedReader(fresh, club));
    const describeIndex = r => r.outcome + (r.has ? ` ${JSON.stringify(r.has)}` : '');
    await measure(client, 'index', 'listSpaceRecords', async () => {
      const sa = await session.serviceAuthRaw(INDEX);
      return sa.ok ? indexWith(sa.body.token) : { outcome: `service auth ${outcome(sa)}` };
    }, describeIndex);
    if (h.sa) await measure('retained-sa', 'index', 'listSpaceRecords', () => indexWith(h.sa), describeIndex);
    if (label.startsWith('baseline-')) {
      const expected = scenarios[a] === 'never' ? refused : served;
      if (out.some(o => !expected(o))) throw new Error(`Unexpected baseline access for ${a}`);
    }
    observationCount += out.length;
    appendFileSync(obsFile, out.map((o) => JSON.stringify(o)).join('\n') + '\n');
  }));
}

await tick('baseline-1');
await sleep(2000);
await tick('baseline-2');

// ---- the change, each a direct request, each with its own time ----
t = await groupToken(rowan, group, members);
const change = async (a, what, fn) => { const before = Date.now(); const r = await fn(); held[a].t0 = Date.now(); event('change', { reader: a, what, answered: outcome(r), tookMs: held[a].t0 - before }); if (!r.ok) throw new Error(`${what} for ${a} failed`); };
await change('Rae', 'last reading role removed by an administrator (putRecord membership, roles: member)', () => setRoles(t, readers.Rae, ['member']));
await change('Noor', 'last reading role removed by an administrator (putRecord membership, roles: member)', () => setRoles(t, readers.Noor, ['member']));
await change('Jules', 'leaveGroup by the member', () => readers.Jules.host('org.atgrp.leaveGroup', { method: 'POST', body: { group } }));
await change('Lee', 'membership deleted by an administrator (deleteRecord)', () => t.call('com.atproto.space.deleteRecord', { method: 'POST', body: { space: members, repo: group, collection: 'org.atgrp.membership', rkey: readers.Lee.did } }));
const T0 = Date.now(); held.Ada.t0 = T0; held.Mo.t0 = T0;
await tick('after-change-immediate');

const exps = Object.values(held).filter((h) => h.raw.ok).map((h) => h.raw.exp * 1000);
const firstExp = Math.min(...exps), lastExp = Math.max(...exps);
const end = smoke ? T0 + smoke * 1000 : lastExp + AFTER * 1000;
event('schedule', { firstRetainedExp: new Date(firstExp).toISOString(), lastRetainedExp: new Date(lastExp).toISOString(), plannedEnd: new Date(end).toISOString(), plannedWaitSec: Math.round((end - T0) / 1000), smoke: !!smoke });
let wroteNew = false;
while (Date.now() < end) {
  const el = Date.now() - T0;
  if (!wroteNew && el > 20000) {
    wroteNew = true;
    posts.newKai = await writePost(kai, 'Synthetic Post by Kai after the change.');
    posts.newSam = await writePost(sam, 'Synthetic Post by Sam after the change.');
    event('new Posts written after the change', { newKai: posts.newKai.uri, newSam: posts.newSam.uri, secAfterChange: +((Date.now() - T0) / 1000).toFixed(1) });
  }
  const near = el < 40000 || (Date.now() > firstExp - 75000 && Date.now() < lastExp + 20000);
  await sleep(near ? 2000 : 10000);
  await tick('timed');
}
event('observation ended', { secAfterChange: +((Date.now() - T0) / 1000).toFixed(1) });

writeFileSync(join(dir, 'run.json'), JSON.stringify({ run, kind: smoke ? 'SMOKE: harness check only, not an expiry measurement' : 'full run through each retained credential\'s own exp',
  versions: await versions(), group, club, scenarios, events, observationCount,
  posts: Object.fromEntries(Object.entries(posts).map(([k, { rkey, ...post }]) => [k, post])),
  credentials: Object.fromEntries(Object.entries(held).map(([a, h]) => [a, h.raw.ok ? { iat: h.raw.iat, exp: h.raw.exp, t0: h.t0 && new Date(h.t0).toISOString() } : { refused: `${h.raw.step} ${h.raw.status} ${h.raw.error}` }])) }, null, 1));
console.log(`\nevidence: ${dir}`);
process.exit(0);
