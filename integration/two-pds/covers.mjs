import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Client, isCidForBytes } from '@atproto/lex';
import { LexiconIterableIndexer, LexiconSchemaBuilder } from '@atproto/lex-document';
import { SpaceClient } from '@atproto/lex-space';
import sharp from 'sharp';
import { createClubSpace } from '../../src/club-space.mjs';
import { coverScopes, publicCoverCollection } from '../../src/club-cover-pds.mjs';
import space from '../../lexicons/clubspace.json' with { type: 'json' };
import post from '../../lexicons/clubpost.json' with { type: 'json' };
import cover from '../../lexicons/clubcover.json' with { type: 'json' };
import asset from './clubasset.json' with { type: 'json' };
import edit from './clubedit.json' with { type: 'json' };

const key = 'covers';
const rkey = 'cover';
const encoding = 'image/jpeg';
const scope = `space:${space.id}?skey=${key}&authority=`;
const posts = `&collection=${post.id}&action=read&action=create`;
const write = [
  `blob:${encoding}`,
  `${scope}self&collection=${asset.id}&action=read_self&action=create&action=update&action=delete`,
  `${scope}self&collection=${edit.id}&action=create`,
].join(' ');

const fails = (method, status, code) => error =>
  (error.method?.nsid ?? error.method) === 'com.atproto.' + method
  && error.status === status && error.error === code;

async function upload(agent, background) {
  const bytes = await sharp({ create: { width: 16, height: 10, channels: 3, background } }).jpeg().toBuffer();
  const { body: { blob } } = await new Client(agent).uploadBlob(bytes, { encoding });
  assert.equal(blob.$type, 'blob');
  assert.equal(blob.mimeType, encoding);
  assert.equal(blob.size, bytes.length);
  assert.ok(await isCidForBytes(blob.ref, bytes));
  const value = { $type: asset.id, image: blob, alt: `A ${background} rectangle`, revision: randomUUID() };
  return { value, bytes, cid: blob.ref.toString() };
}

async function verify(reader, repo, expected) {
  const record = await reader.get(asset.id, { repo, rkey });
  assert.equal(record.uri, `${reader.uri}/${repo}/${asset.id}/${rkey}`);
  assert.equal(record.value.alt, expected.value.alt);
  assert.equal(record.value.revision, expected.value.revision);
  const blob = record.value.image;
  assert.equal(blob.ref.toString(), expected.cid);
  assert.equal(blob.mimeType, encoding);
  const result = await reader.getBlob({ repo, cid: blob.ref });
  assert.equal(result.headers.get('content-type'), encoding);
  assert.equal(result.body.length, blob.size);
  assert.ok(expected.bytes.equals(result.body));
  return record;
}

// Cooperating clients claim the exact previous record CID inside the mutation.
// Every new record gets a nonce so restoring identical art has a fresh CID.
async function change(writer, previous, replacement) {
  return writer.applyWrites(op => [
    op.create({ $type: edit.id, previous }, { rkey: previous }),
    replacement ? op.update(replacement.value, { rkey }) : op.delete(asset.id, { rkey }),
  ]);
}

export async function exerciseCovers({ begin, net, account, authorize, client, privateOnly, didResolver, denied }) {
  const { pds: host, extraPdses: [guest] } = net;
  begin('disposable cover Lexicons and grants');
  const candidate = structuredClone(space);
  candidate.defs.main.collections.push(asset.id, edit.id);
  const schemas = await LexiconSchemaBuilder.buildAll(new LexiconIterableIndexer([candidate, post, cover, asset, edit]));
  const schema = schemas.get(space.id + '#main');
  const rae = await account(host, 'rae.test');
  const jo = await account(host, 'joanne.test');
  const sam = await account(guest, 'sam.test2');
  assert.equal(new Set([rae, jo, sam]).size, 3);
  const open = (agent, club) => SpaceClient.openSpace(schema, club.uri, { agent, didResolver });
  const member = await authorize(guest, sam, 'sam', scope + encodeURIComponent(rae) + posts);
  async function setup(did, name) {
    const manager = await authorize(host, did, name, scope + 'self' + posts + '&manage=create&manage=update');
    const club = createClubSpace({
      authority: did, key, oauth: { client: client(manager, member) },
      openSpace: (_, ref, { agent }) => SpaceClient.openSpace(schema, ref, { agent, didResolver }),
    });
    assert.equal(await club.create(did), 'created');
    const writer = open(await authorize(host, did, name + '-cover', write), club);
    return { club, writer };
  }
  const { club, writer } = await setup(rae, 'rae');
  const other = await setup(jo, 'jo');
  const reader = await authorize(guest, sam, 'sam-cover',
    scope + encodeURIComponent(rae) + '&collection=' + asset.id + '&action=read');
  const fresh = () => open(reader, club);

  begin('upload and host readback');
  const blue = await upload(writer.agent, 'blue');
  const red = await upload(other.writer.agent, 'red');
  assert.notEqual(blue.cid, red.cid);
  const original = await writer.create(blue.value, { rkey });
  await other.writer.create(red.value, { rkey });
  assert.equal((await verify(writer, rae, blue)).cid, original.cid);
  await verify(other.writer, jo, red);

  begin('signed-out and uninvited cover reads');
  for (const [did, image, uri] of [[rae, blue, club.uri], [jo, red, other.club.uri]]) {
    await privateOnly(host, did, asset.id, rkey);
    const response = await fetch(host.url + '/xrpc/com.atproto.sync.getBlob?' + new URLSearchParams({
      did, cid: image.cid,
    }), { redirect: 'error' });
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error, 'BlobNotFound');
    const anonymous = await fetch(host.url + '/xrpc/com.atproto.space.getBlob?' + new URLSearchParams({
      space: uri, repo: did, cid: image.cid,
    }), { redirect: 'error' });
    assert.equal(anonymous.status, 401);
    await anonymous.body.cancel();
  }
  assert.equal(await club.canReadClubProfiles(undefined), false);
  assert.equal(await club.canReadClubProfiles(sam), false);
  await assert.rejects(fresh().getBlob({ repo: rae, cid: blue.cid }), denied);
  await club.member(rae, sam, true);
  assert.equal(await club.canReadClubProfiles(sam), true);
  const warm = fresh();
  assert.equal((await verify(warm, rae, blue)).cid, original.cid);

  begin('cover grant boundaries and existing posts');
  const topic = 'episode-1';
  const root = await club.post(rae, topic, 'Synthetic opening post with a cover');
  await net.processAll();
  assert.equal((await club.read(sam, topic)).posts[0].uri, root);
  const reply = await club.post(sam, topic, 'Synthetic response', { root, parent: root });
  await net.processAll();
  assert.ok((await club.read(rae, topic)).posts.some(post => post.uri === reply));
  await assert.rejects(upload(reader, 'white'), fails('repo.uploadBlob', 403, 'ScopeMissingError'));
  await verify(open(member, club), rae, blue);

  begin('TV Club versioned Space covers and explicit public copy');
  const grants = coverScopes(space.id, key, rae);
  const hostSession = await authorize(host, rae, 'rae-art', [scope + 'self' + posts + '&manage=create&manage=update', ...grants.host].join(' '));
  const guestSession = await authorize(guest, sam, 'sam-art', [scope + encodeURIComponent(rae) + posts, ...grants.member].join(' '));
  const { covers } = createClubSpace({
    authority: rae, key, pdsCovers: true, oauth: { client: client(hostSession, guestSession) },
    openSpace: (schema, ref, { agent }) => SpaceClient.openSpace(schema, ref, { agent, didResolver }),
    async identityFetch(url) {
      assert.equal(url, 'https://plc.directory/' + rae);
      return Response.json({ id: rae, service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: 'https://host.test' }] });
    },
    coverFetch(url, init) {
      assert.equal(url.origin, 'https://host.test');
      assert.equal(new Headers(init.headers).has('Authorization'), false);
      return fetch(host.url + url.pathname + url.search, init);
    },
  });
  const bytes = await sharp({ create: { width: 16, height: 10, channels: 3, background: 'purple' } }).jpeg().toBuffer();
  const artwork = { bytes, alt: 'A purple rectangle', version: randomUUID(), isCurrent: () => true };
  const saved = await covers.write(artwork);
  await privateOnly(host, rae, cover.id, artwork.version);
  assert.ok((await covers.read(sam, saved)).equals(artwork.bytes));
  await assert.rejects(covers.read(sam, { ...saved, alt: 'Changed description' }));
  await assert.rejects(covers.write(artwork));
  let pending;
  const shared = await covers.publish({ ...artwork, version: randomUUID(), beforeCreate(ref) { pending = { ...ref }; } });
  assert.deepEqual(pending, shared);
  await assert.rejects(covers.withdraw({ version: shared.version, alt: shared.alt }));
  await assert.rejects(covers.withdraw({ ...shared, recordCid: saved.recordCid }));
  assert.ok((await covers.readPublic(shared)).equals(artwork.bytes));
  await covers.withdraw(pending);
  await covers.withdraw(shared);
  await privateOnly(host, rae, publicCoverCollection, shared.version);
  await assert.rejects(covers.readPublic(shared));
  const withdrawnBlob = await fetch(host.url + '/xrpc/com.atproto.sync.getBlob?' + new URLSearchParams({ did: rae, cid: shared.cid }));
  assert.equal(withdrawnBlob.status, 400);
  assert.equal((await withdrawnBlob.json()).error, 'BlobNotFound');
  assert.ok((await covers.read(sam, saved)).equals(artwork.bytes));
  begin('private cover cleanup requires independent owner removal');
  await assert.rejects(covers.remove({ version: saved.version, alt: saved.alt }));
  await assert.rejects(covers.remove(saved), /still present in the Space/);
  assert.ok((await covers.read(sam, saved)).equals(artwork.bytes));
  begin('a separate owner changes the bytes under the same Space key');
  const owner = open(await authorize(host, rae, 'fixture-owner',
    `blob:${encoding} ${scope}self&collection=${cover.id}&action=read_self&action=create&action=update&action=delete`), club);
  const address = { repo: rae, rkey: saved.version };
  const previousCover = await owner.get(cover.id, address);
  assert.equal(previousCover.cid, saved.recordCid);
  const changed = await upload(owner.agent, 'orange');
  await owner.put({ ...previousCover.value, image: changed.value.image }, { rkey: saved.version });
  await assert.rejects(covers.read(sam, saved));
  await assert.rejects(covers.remove(saved));
  const preserved = await owner.get(cover.id, address);
  assert.notEqual(preserved.cid, saved.recordCid);
  assert.equal(preserved.value.version, saved.version);
  assert.equal(preserved.value.alt, saved.alt);
  assert.equal(preserved.value.image.ref.toString(), changed.cid);
  const retained = await owner.getBlob({ repo: rae, cid: changed.cid });
  assert.ok(changed.bytes.equals(retained.body));
  // Only this isolated fixture owner removes their own latest record.
  await owner.delete(cover.id, { rkey: saved.version });
  await covers.remove(saved);
  await assert.rejects(covers.read(sam, saved));

  begin('cross-club cover isolation');
  const missing = fails('space.getRecord', 400, 'RecordNotFound');
  const noBlob = fails('space.getBlob', 400, 'BlobNotFound');
  await assert.rejects(warm.get(asset.id, { repo: jo, rkey }), missing);
  await assert.rejects(warm.getBlob({ repo: jo, cid: red.cid }), noBlob);
  await assert.rejects(warm.getBlob({ repo: rae, cid: red.cid }), noBlob);
  assert.equal(await other.club.canReadClubProfiles(sam), false);
  const uninvited = await authorize(guest, sam, 'sam-other',
    scope + encodeURIComponent(jo) + '&collection=' + asset.id + '&action=read');
  await assert.rejects(open(uninvited, other.club).getBlob({ repo: jo, cid: red.cid }), denied);

  begin('competing cover edits');
  const rival = open(await authorize(host, rae, 'rival', write), club);
  const stale = await verify(rival, rae, blue);
  const green = await upload(writer.agent, 'green');
  // Jo's blob is valid on the same PDS but has never been uploaded as Rae.
  await assert.rejects(change(writer, original.cid, red), fails('space.applyWrites', 400, 'BlobNotFound'));
  assert.equal((await verify(warm, rae, blue)).cid, original.cid);
  await change(writer, original.cid, green);
  const current = await verify(warm, rae, green);
  assert.notEqual(current.cid, original.cid);
  await assert.rejects(warm.getBlob({ repo: rae, cid: blue.cid }), noBlob);
  const conflict = fails('space.applyWrites', 400, 'RecordAlreadyExists');
  await assert.rejects(change(rival, stale.cid, blue), conflict);
  await assert.rejects(change(rival, stale.cid, null), conflict);
  assert.equal((await verify(warm, rae, green)).cid, current.cid);

  begin('revoked cover reads');
  await club.member(rae, sam, false);
  assert.equal(await club.canReadClubProfiles(sam), false);
  await assert.rejects(fresh().get(asset.id, { repo: rae, rkey }), denied);
  await assert.rejects(fresh().getBlob({ repo: rae, cid: green.cid }), denied);
  await verify(warm, rae, green);
  await change(writer, current.cid, null);
  await assert.rejects(warm.get(asset.id, { repo: rae, rkey }), missing);
  await assert.rejects(warm.getBlob({ repo: rae, cid: green.cid }), noBlob);
  await verify(other.writer, jo, red);

  begin('unconditional writes bypass the revision marker');
  const independent = open(await authorize(host, jo, 'independent', write), other.club);
  const previous = await verify(independent, jo, red);
  const white = await upload(independent.agent, 'white');
  const gold = await upload(other.writer.agent, 'gold');
  await change(other.writer, previous.cid, gold);
  await verify(other.writer, jo, gold);
  await independent.put(white.value, { rkey });
  await verify(independent, jo, white);
  await other.writer.delete(asset.id, { rkey });
  await assert.rejects(other.writer.get(asset.id, { rkey }), missing);
}
