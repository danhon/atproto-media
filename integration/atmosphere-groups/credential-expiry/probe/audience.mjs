// atproto-media #141, part 2: who can really read a native Group Space, and can
// a setup check establish that? One Group and two private club Spaces with the
// same role-only policy: `control` and `imported`. An administrator, through
// another client, exports `imported`, adds three individual read grants and
// imports it again (com.atproto.space.importSpaceMeta).
//
//   Rowan  founder / administrator, no club role          Kai   Organizer only (no reading role)
//   Rae    Reader                                          Sam   Contributor (author, PDS B)
//   Mo     plain member, individual grant in `imported`    Uma   plain member, no grant
//   Lee    plain member with an individual grant, who then leaves the Group
//   Oz     NOT a Group member, individual grant in `imported`
//   Pax    NOT a Group member; gets a grant in `control` late, as an outside change
//
// Every row is one direct request (or one browser approval); nothing goes
// through TV Club. Each row names the identity, the route and the client.
// "group token" = org.atgrp.internal.getGroupAuth; "OAuth as the Group" = a
// loopback app the person approves in a browser (probe/group-oauth.mjs).
//   node probe/audience.mjs
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { P256Keypair } from '@atproto/crypto';
import { readSpaceMetaStar, writeSpaceMetaStar } from '@atproto/space';
import { M, admit, credCall, groupToken, login, must, now, outcome, pinnedReader, putAsGroup, readExact, sleep, spaceCredential, spaceUri, versions, world, xrpc } from './lib.mjs';
import { closeBrowser, groupSession } from './group-oauth.mjs';

const run = `audience-${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}`;
const dir = join(process.env.EVIDENCE_DIR ?? 'evidence', run);
mkdirSync(dir, { recursive: true });
const rows = [];
// Only recognized provider decisions may be recorded as access refusals.
// An unexpected response makes this run incomplete, not a privacy success.
const row = (section, identity, route, client, space, result, note) => {
  if (result.startsWith('refused') && !/^refused: (?:authorizeSpaceSync 400 SpaceNotFound|401 NotAuthorized|403 (?:Forbidden|NotAuthorized|ScopeMissing)|400 PolicyMismatch)$/.test(result)) {
    throw new Error(`Inconclusive provider response during ${section}`);
  }
  if ((route.startsWith(ADDR) || route === IDX) && !['exact Post', 'refused: 401 NotAuthorized', 'refused: authorizeSpaceSync 400 SpaceNotFound'].includes(result)) {
    throw new Error(`Inconclusive audience read during ${section}`);
  }
  const r = { at: now(), section, identity, route, client, space, result, ...(note ? { note } : {}) };
  rows.push(r);
  console.log(`${section} | ${identity} | ${route}`);
  return r;
};
const sha = (x) => createHash('sha256').update(x).digest('hex').slice(0, 12);
const collect = async (iter) => { const parts = []; for await (const c of iter) parts.push(Buffer.from(c)); return Buffer.concat(parts); };
const POST = M + 'clubpost';
const TYPE = M + 'clubspace';
const MEMBER = 'com.atproto.memberspace.member';
const STAR = 'application/vnd.dasl.star';

const names = ['Rowan', 'Kai', 'Rae', 'Sam', 'Mo', 'Uma', 'Lee', 'Oz', 'Pax'];
const P = Object.fromEntries(await Promise.all(names.map(async (a) => [a, await login(a)])));
const role = { Rowan: 'administrator, no club role', Kai: 'Organizer only', Rae: 'Reader', Sam: 'Contributor', Mo: 'member, individual grant', Uma: 'member, no grant', Lee: 'member, individual grant', Oz: 'non-member, individual grant', Pax: 'non-member' };
const id = (a) => `${a} (${role[a]})`;
const nameOf = (did) => names.find((n) => P[n].did === did) ?? 'unknown';

// ---- setup ----
const handle = `a${Date.now().toString(36)}.groups.test`;
const group = must(await P.Rowan.host('org.atgrp.internal.createGroup', { method: 'POST', body: { handle, displayName: 'Audience trial', joinPolicy: 'invite', metaPublicRead: false } }), 'createGroup').did;
const members = spaceUri(group, 'org.atgrp.members', 'self');
const S = { control: spaceUri(group, TYPE, 'control'), imported: spaceUri(group, TYPE, 'imported') };
let t = await groupToken(P.Rowan, group, members);
for (const [rid, rec] of Object.entries({ 'x-reader': { displayName: 'Trial reader' }, 'x-contributor': { displayName: 'Trial contributor' },
  'x-organizer': { displayName: 'Trial organizer', canAssign: ['x-reader', 'x-contributor'], permissions: ['space:org.atgrp.members?skey=self&collection=org.atgrp.membership&action=update'] } }))
  must(await putAsGroup(t, members, group, 'org.atgrp.role', rid, rec), `role ${rid}`);
const mkPolicy = (skey, extra = []) => ({ $type: 'org.atgrp.policy', unlisted: true, publicRead: false, grants: [{ role: 'x-reader', read: true }, { role: 'x-contributor', read: true, write: true },
  { role: 'x-organizer', permissions: [`space:${TYPE}?skey=${skey}&collection=${M}clubtopic&action=create&action=update&action=delete`] }, ...extra] });
for (const skey of ['control', 'imported']) must(await (await groupToken(P.Rowan, group, S[skey])).call('com.atproto.space.createSpace', { method: 'POST', body: { spaceType: TYPE, skey, policy: mkPolicy(skey) } }), 'createSpace');
for (const a of ['Kai', 'Rae', 'Sam', 'Mo', 'Uma', 'Lee']) await admit(P.Rowan, group, P[a]);
const setRoles = async (a, roles) => putAsGroup(await groupToken(P.Rowan, group, members), members, group, 'org.atgrp.membership', P[a].did, { roles, createdAt: now() });
must(await setRoles('Kai', ['member', 'x-organizer']), 'roles'); must(await setRoles('Rae', ['member', 'x-reader']), 'roles'); must(await setRoles('Sam', ['member', 'x-contributor']), 'roles');
const posts = {};
for (const skey of ['control', 'imported']) {
  const r = must(await P.Sam.pdsCall('com.atproto.space.createRecord', { method: 'POST', body: { space: S[skey], repo: P.Sam.did, collection: POST, record: { $type: POST, topic: 'introductions', text: `Synthetic Post in ${skey}.`, createdAt: now() } } }), 'post');
  posts[skey] = { rkey: r.uri.split('/').pop(), uri: r.uri };
}
const INDEX = 'org.atgrp.internal.listSpaceRecords';
const indexAs = async (a, skey) => {
  const r = await P[a].host(INDEX, { params: { group, space: S[skey], collection: POST } });
  return r.ok ? ((r.body.records ?? []).some((x) => x.uri === posts[skey].uri || x.uri.endsWith(`/${P.Sam.did}/${POST}/${posts[skey].rkey}`)) ? 'exact Post' : 'served, Post absent') : `refused: ${outcome(r)}`;
};
for (const skey of ['control', 'imported']) for (let i = 0; i < 60 && (await indexAs('Rae', skey)) !== 'exact Post'; i++) await sleep(500);
const addressAs = async (a, skey) => {
  const c = await spaceCredential(P[a], S[skey]);
  if (!c.ok) return `refused: ${c.step} ${c.status} ${c.error}`;
  const r = await readExact(pinnedReader(c, S[skey]), P.Sam.did, POST, posts[skey].rkey);
  return r === 'served' ? 'exact Post' : `credential issued, read ${r}`;
};
const ADDR = 'address: getRecord at the author\'s PDS'; const IDX = 'index: listSpaceRecords at the host';
const FRESH = 'fresh credential (delegation token, authorizeSpaceSync)'; const SA = 'fresh service auth';
async function audience(section, who = names, spaces = ['control', 'imported']) {
  for (const skey of spaces) for (const a of who) { row(section, id(a), ADDR, FRESH, skey, await addressAs(a, skey)); row(section, id(a), IDX, SA, skey, await indexAs(a, skey)); }
}

// What one session, acting as the Group, is shown of a Space's state.
const fingerprint = (archive) => sha(JSON.stringify({ policy: archive.policy, individuals: archive.policyState.map((e) => [e.key, e.value.read, e.value.write]).sort() }));
async function inspect(section, a, skey, session, client) {
  const gs = await session.call('com.atproto.space.getSpace', { params: { space: S[skey] } });
  row(section, id(a), 'getSpace as the Group', client, skey, gs.ok ? `policy roles ${JSON.stringify(gs.body.policy?.grants?.map((g) => `${g.role}${g.read ? ':read' : ''}${g.write ? ':write' : ''}`))}; fields besides the policy: ${JSON.stringify(Object.keys(gs.body).filter((k) => !['space', 'policy'].includes(k)))}; names any individual: ${/did:plc:[a-z0-9]+/.test(JSON.stringify(gs.body.policy))}` : `refused: ${outcome(gs)}`);
  const ex = await session.call('com.atproto.space.exportSpaceMeta', { params: { space: S[skey] } });
  if (!ex.ok || !ex.body?.bytes) { row(section, id(a), 'exportSpaceMeta as the Group', client, skey, ex.ok ? 'served, not an archive' : `refused: ${outcome(ex)}`); return null; }
  const archive = await readSpaceMetaStar([ex.body.bytes]);
  row(section, id(a), 'exportSpaceMeta as the Group', client, skey, `fingerprint ${fingerprint(archive)}; individual entries: [${archive.policyState.map((e) => `${nameOf(e.key.split('/').pop())} read=${e.value.read} write=${e.value.write}`).join(', ')}]; writers: [${archive.writers.map((w) => (w.did === group ? 'Group' : nameOf(w.did))).join(', ')}]`);
  return archive;
}
const viaToken = async (section, a, skey) => {
  const gt = await groupToken(P[a], group, S[skey]);
  if (!gt.ok) { row(section, id(a), 'getGroupAuth for the Space', 'group token', skey, `refused: ${outcome(gt)}`); return null; }
  return inspect(section, a, skey, gt, 'group token');
};
const oauth = async (section, a, skey, scopeTail, what) => {
  const scope = `atproto space:${TYPE}?skey=${skey}&${scopeTail}`;
  const s = await groupSession(a, group, scope);
  if (!s.ok && !(s.stage === 'approval' && s.error === 'access_denied')) {
    await closeBrowser();
    throw new Error(`Incomplete OAuth measurement during ${section} at ${s.stage}`);
  }
  const result = s.ok
    ? `approved; token scope: ${String(s.scope).replace(/authority=[^&]+&/g, '')}; bound to ${nameOf(s.member)}`
    : 'OAuth approval declined (access_denied)';
  row(section, id(a), `approve a new app to act as the Group (${what}; scope ${scopeTail})`, 'browser approval at the Group host', skey, result);
  return s.ok ? s : null;
};
const importWith = async (section, a, session, client, skey, archive, what) => {
  const r = await session.call('com.atproto.space.importSpaceMeta', { method: 'POST', body: await collect(writeSpaceMetaStar(archive)), raw: true, headers: { 'content-type': STAR } });
  row(section, id(a), `importSpaceMeta as the Group (${what})`, client, skey, r.ok ? 'accepted' : `refused: ${outcome(r)}`);
  return r.ok;
};
const grant = (a) => ({ key: `${MEMBER}/${P[a].did}`, value: { $type: MEMBER, read: true, write: false } });

// If a required transition fails, downstream reads would test the old state.
const requireStep = async (ok, step) => {
  if (ok) return;
  await closeBrowser();
  throw new Error('Incomplete audience experiment at ' + step);
};

// ---- 1. the audience before any import ----
await audience('1 audience before import');

// ---- 2. who is shown the Space's state, and how ----
for (const a of ['Rowan', 'Kai', 'Rae', 'Uma']) await viaToken('2 state shown before import', a, 'imported');
for (const a of ['Rae', 'Kai']) { const s = await oauth('2 state shown before import', a, 'imported', 'action=read', 'read only'); if (s) await inspect('2 state shown before import', a, 'imported', s, 'OAuth as the Group'); }

// ---- 3. the import ----
const base = await viaToken('3 import', 'Rowan', 'imported');
if (!base) throw new Error('the administrator could not export the Space');
const withGrants = { ...base, policyState: [...base.policyState, grant('Mo'), grant('Oz'), grant('Lee')] };
const WHAT = 'adds individual read for Mo, Oz, Lee';
for (const a of ['Kai', 'Rowan']) { const gt = await groupToken(P[a], group, S.imported); if (gt.ok) await importWith('3 import', a, gt, 'group token', 'imported', withGrants, WHAT); }
{ const s = await oauth('3 import', 'Kai', 'imported', 'manage=create&manage=update', 'manage the Space'); if (s) await importWith('3 import', 'Kai', s, 'OAuth as the Group', 'imported', withGrants, WHAT); }
let imported = false;
{ const s = await oauth('3 import', 'Rowan', 'imported', 'manage=create&manage=update', 'manage the Space'); if (s) imported = await importWith('3 import', 'Rowan', s, 'OAuth as the Group', 'imported', withGrants, WHAT); }
await requireStep(imported, 'administrator import');
await sleep(1500);

// ---- 4. the audience after the import ----
await audience('4 audience after import');

// ---- 5. what reveals the individual grants, and to whom ----
for (const a of ['Rowan', 'Kai', 'Rae', 'Uma']) await viaToken('5 state shown after import', a, 'imported');
await viaToken('5 state shown after import', 'Rowan', 'control');
{ const s = await oauth('5 state shown after import', 'Rae', 'imported', 'action=read', 'read only'); if (s) await inspect('5 state shown after import', 'Rae', 'imported', s, 'OAuth as the Group'); }
{
  const gt = await groupToken(P.Rowan, group, S.imported);
  const ml = await gt.call('com.atproto.memberspace.listMembers', { params: { space: S.imported } });
  row('5 state shown after import', id('Rowan'), 'memberspace.listMembers as the Group', 'group token', 'imported', ml.ok ? `served: ${JSON.stringify(ml.body).slice(0, 200)}` : `refused: ${outcome(ml)}`);
  const roster = await P.Kai.host('org.atgrp.internal.listMembers', { params: { group, limit: 100 } });
  row('5 state shown after import', id('Kai'), 'internal.listMembers (roster with roles)', SA, null, roster.ok ? roster.body.members.map((m) => `${nameOf(m.actor.did)}:${m.roles.map((x) => x.role).join('+')}`).join(', ') : `refused: ${outcome(roster)}`);
  for (const a of ['Kai', 'Rae']) {
    const gg = await P[a].host('org.atgrp.internal.getGroup', { params: { group } });
    row('5 state shown after import', id(a), 'internal.getGroup (the Group\'s spaces as shown to the caller)', SA, 'imported', gg.ok ? `lists the Space: ${JSON.stringify(gg.body.spaces ?? []).includes('/imported')}; names any grantee: ${[P.Mo.did, P.Oz.did, P.Lee.did].some((d) => JSON.stringify(gg.body).includes(d))}` : `refused: ${outcome(gg)}`);
  }
  const c = await spaceCredential(P.Rae, S.imported);
  if (c.ok) for (const collection of ['com.atproto.space.policy', MEMBER]) {
    const r = await credCall(c, world.groupHost, group, 'com.atproto.space.listRecords', { space: S.imported, repo: group, collection, limit: 100 });
    row('5 state shown after import', id('Rae'), `listRecords ${collection} in the Group's own repo in the Space`, 'fresh credential', 'imported', r.ok ? `${r.body.records?.length ?? 0} record(s); names any grantee: ${[P.Mo.did, P.Oz.did, P.Lee.did].some((d) => JSON.stringify(r.body).includes(d))}` : `refused: ${outcome(r)}`);
  }
}

// ---- 6. acting as the Group: can someone with no reading role read members' Posts through a Group session? ----
async function groupRead(section, a, session, client, skey) {
  const d = await session.call('com.atproto.space.getDelegationToken', { params: { space: S[skey] } });
  if (!d.ok) { row(section, id(a), 'getDelegationToken as the Group', client, skey, `refused: ${outcome(d)}`); return; }
  const key = await P256Keypair.create();
  const au = await xrpc(world.groupHost, 'com.atproto.space.authorizeSpaceSync', { method: 'POST', body: { space: S[skey], credentialKey: key.did(), delegationToken: d.body.token } });
  if (!au.ok) { row(section, id(a), 'authorizeSpaceSync with the Group\'s delegation token', client, skey, `refused: ${outcome(au)}`); return; }
  const r = await readExact(pinnedReader({ token: au.body.credential, key }, S[skey]), P.Sam.did, POST, posts[skey].rkey);
  row(section, id(a), `${ADDR} with a credential issued to the Group itself`, client, skey, r === 'served' ? 'exact Post' : r);
}
for (const a of ['Rowan', 'Kai']) { const gt = await groupToken(P[a], group, S.control); if (gt.ok) await groupRead('6 acting as the Group', a, gt, 'group token', 'control'); else row('6 acting as the Group', id(a), 'getGroupAuth for the Space', 'group token', 'control', `refused: ${outcome(gt)}`); }
for (const a of ['Rowan', 'Kai', 'Rae']) { const s = await oauth('6 acting as the Group', a, 'control', 'action=read', 'read only'); if (s) await groupRead('6 acting as the Group', a, s, 'OAuth as the Group', 'control'); }

// ---- 7. changes made outside the app after a check ----
// 7a. Lee, who holds an individual grant, leaves the Group.
{
  const l = await P.Lee.host('org.atgrp.leaveGroup', { method: 'POST', body: { group } });
  row('7a a grantee leaves the Group', id('Lee'), 'leaveGroup', SA, null, outcome(l));
  await requireStep(l.ok, '7a a grantee leaves the Group');
  await sleep(1000);
  row('7a a grantee leaves the Group', id('Lee'), ADDR, `${FRESH}, asked after leaving`, 'imported', await addressAs('Lee', 'imported'));
  row('7a a grantee leaves the Group', id('Lee'), IDX, SA, 'imported', await indexAs('Lee', 'imported'));
  await viaToken('7a a grantee leaves the Group', 'Rowan', 'imported');
}
// 7b. updateSpace with the unchanged policy: do individual grants survive an ordinary policy write?
{
  const u = await (await groupToken(P.Rowan, group, S.imported)).call('com.atproto.space.updateSpace', { method: 'POST', body: { space: S.imported, policy: mkPolicy('imported') } });
  row('7b updateSpace with the same policy', id('Rowan'), 'updateSpace as the Group', 'group token', 'imported', outcome(u));
  await requireStep(u.ok, '7b updateSpace with the same policy');
  await sleep(1000);
  for (const a of ['Mo', 'Oz']) row('7b updateSpace with the same policy', id(a), ADDR, FRESH, 'imported', await addressAs(a, 'imported'));
  await viaToken('7b updateSpace with the same policy', 'Rowan', 'imported');
}
// 7c. another client widens the policy to every member.
{
  const readerSees = async () => { const c = await spaceCredential(P.Rae, S.imported); if (!c.ok) return `refused: ${c.error}`; const r = await credCall(c, world.groupHost, group, 'com.atproto.space.listRecords', { space: S.imported, repo: group, collection: 'com.atproto.space.policy', limit: 10 }); return r.ok ? `policy record ${sha(JSON.stringify(r.body.records.map((x) => x.value)))}, roles with read: ${JSON.stringify(r.body.records[0]?.value?.policy?.grants?.filter((g) => g.read).map((g) => g.role))}` : `refused: ${outcome(r)}`; };
  row('7c policy widened to every member', id('Rae'), 'published policy record in the Space, before', 'fresh credential', 'imported', await readerSees());
  const wide = mkPolicy('imported', [{ role: 'member', read: true }]);
  const u1 = await (await groupToken(P.Rowan, group, S.imported)).call('com.atproto.space.updateSpace', { method: 'POST', body: { space: S.imported, policy: wide } });
  row('7c policy widened to every member', id('Rowan'), 'updateSpace as the Group (adds member: read), holding no reading role', 'group token', 'imported', u1.ok ? 'accepted' : `refused: ${outcome(u1)}`);
  if (!u1.ok) {
    const sa = await setRoles('Rowan', ['member', 'admin', 'x-reader']);
    row('7c policy widened to every member', id('Rowan'), 'gives himself the Reader role (putRecord membership)', 'group token', null, sa.ok ? 'accepted' : `refused: ${outcome(sa)}`);
    await requireStep(sa.ok, '7c policy widened to every member');
    const u2 = await (await groupToken(P.Rowan, group, S.imported)).call('com.atproto.space.updateSpace', { method: 'POST', body: { space: S.imported, policy: wide } });
    row('7c policy widened to every member', id('Rowan'), 'updateSpace as the Group (adds member: read), now holding Reader', 'group token', 'imported', u2.ok ? 'accepted' : `refused: ${outcome(u2)}`);
    await requireStep(u2.ok, '7c policy widened to every member');
  }
  await sleep(1000);
  row('7c policy widened to every member', id('Uma'), ADDR, FRESH, 'imported', await addressAs('Uma', 'imported'));
  row('7c policy widened to every member', id('Uma'), IDX, SA, 'imported', await indexAs('Uma', 'imported'));
  row('7c policy widened to every member', id('Rae'), 'published policy record in the Space, after', 'fresh credential', 'imported', await readerSees());
  row('7c policy widened to every member', id('Kai'), 'getSpace as the Group', 'group token', 'imported', await (async () => { const gt = await groupToken(P.Kai, group, S.imported); const gs = gt.ok ? await gt.call('com.atproto.space.getSpace', { params: { space: S.imported } }) : gt; return gs.ok ? 'served' : `refused: ${outcome(gs)}`; })());
  const back = await (await groupToken(P.Rowan, group, S.imported)).call('com.atproto.space.updateSpace', { method: 'POST', body: { space: S.imported, policy: mkPolicy('imported') } });
  row('7c policy widened to every member', id('Rowan'), 'updateSpace back to the role-only policy', 'group token', 'imported', outcome(back));
  await requireStep(back.ok, '7c restore role-only policy');
  const un = await setRoles('Rowan', ['member', 'admin']);
  row('7c policy widened to every member', id('Rowan'), 'gives the Reader role up again', 'group token', null, outcome(un));
  await requireStep(un.ok, '7c policy widened to every member');
  await sleep(1000);
  row('7c policy widened to every member', id('Uma'), ADDR, `${FRESH}, after the policy was narrowed again`, 'imported', await addressAs('Uma', 'imported'));
  for (const a of ['Mo', 'Oz']) row('7c policy widened to every member', id(a), ADDR, `${FRESH}, after two more policy writes`, 'imported', await addressAs(a, 'imported'));
}
// 7d. an individual grant for a non-member is added to the never-imported Space, after it was checked clean.
{
  const before = await viaToken('7d a grant is added to the control Space', 'Rowan', 'control');
  const s = await oauth('7d a grant is added to the control Space', 'Rowan', 'control', 'manage=create&manage=update', 'manage the Space');
  await requireStep(before && s, 'export and approval for grant change');
  {
    await requireStep(await importWith('7d a grant is added to the control Space', 'Rowan', s, 'OAuth as the Group', 'control', { ...before, policyState: [...before.policyState, grant('Pax')] }, 'adds individual read for Pax'), 'grant import 7d');
    await sleep(1000);
    row('7d a grant is added to the control Space', id('Pax'), ADDR, FRESH, 'control', await addressAs('Pax', 'control'));
    row('7d a grant is added to the control Space', id('Pax'), IDX, SA, 'control', await indexAs('Pax', 'control'));
    row('7d a grant is added to the control Space', id('Rae'), IDX, SA, 'control', await indexAs('Rae', 'control'), 'the existing Post and writer are still indexed after the import');
    await viaToken('7d a grant is added to the control Space', 'Rowan', 'control');
    await viaToken('7d a grant is added to the control Space', 'Kai', 'control');
  }
}
// ---- 8. can individual grants be removed again? ----
{
  // 8a. in `control`: switch the policy type away and back with updateSpace (the host says this drops a member list).
  const gt = await groupToken(P.Rowan, group, S.control);
  const away = await gt.call('com.atproto.space.updateSpace', { method: 'POST', body: { space: S.control, policy: { $type: 'com.atproto.personalspace.policy' } } });
  row('8a remove by switching policy type', id('Rowan'), 'updateSpace to com.atproto.personalspace.policy', 'group token', 'control', away.ok ? 'accepted' : `refused: ${outcome(away)}`);
  const home = await (await groupToken(P.Rowan, group, S.control)).call('com.atproto.space.updateSpace', { method: 'POST', body: { space: S.control, policy: mkPolicy('control') } });
  row('8a remove by switching policy type', id('Rowan'), 'updateSpace back to the role-only org.atgrp.policy', 'group token', 'control', home.ok ? 'accepted' : `refused: ${outcome(home)}`);
  await sleep(1000);
  await requireStep(home.ok, '8a restore control policy');
  row('8a remove by switching policy type', id('Pax'), ADDR, FRESH, 'control', await addressAs('Pax', 'control'));
  row('8a remove by switching policy type', id('Rae'), ADDR, FRESH, 'control', await addressAs('Rae', 'control'));
  row('8a remove by switching policy type', id('Rae'), IDX, SA, 'control', await indexAs('Rae', 'control'));
  await viaToken('8a remove by switching policy type', 'Rowan', 'control');
  // 8b. in `imported`: import the Space again with an empty individual list.
  const cur = await viaToken('8b remove by importing an empty list', 'Rowan', 'imported');
  const s = await oauth('8b remove by importing an empty list', 'Rowan', 'imported', 'manage=create&manage=update', 'manage the Space');
  await requireStep(cur && s, 'export and approval for grant change');
  {
    await requireStep(await importWith('8b remove by importing an empty list', 'Rowan', s, 'OAuth as the Group', 'imported', { ...cur, policyState: [] }, 'empty individual list'), 'grant import 8b');
    await sleep(1000);
    for (const a of ['Mo', 'Oz', 'Rae']) row('8b remove by importing an empty list', id(a), ADDR, FRESH, 'imported', await addressAs(a, 'imported'));
    await viaToken('8b remove by importing an empty list', 'Rowan', 'imported');
  }
}

await closeBrowser();
writeFileSync(join(dir, 'audience.json'), JSON.stringify({ run, versions: await versions(), group, spaces: S, imported, rows }, null, 1));
const esc = (x) => String(x ?? '-').replace(/\|/g, '\\|');
writeFileSync(join(dir, 'audience.md'), ['| Section | Identity | Route | Client | Space | Result |', '|---|---|---|---|---|---|', ...rows.map((r) => `| ${esc(r.section)} | ${esc(r.identity)} | ${esc(r.route)} | ${esc(r.client)} | ${esc(r.space)} | ${esc(r.result)}${r.note ? ` (${esc(r.note)})` : ''} |`)].join('\n') + '\n');
console.log(`\nevidence: ${dir}`);
process.exit(0);
