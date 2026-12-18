// Binds the shared qualification checks (conditional-delete.mjs, copied
// unmodified from atproto-media 6ce9151) to real HTTP requests.
//
//   post:  club = author's repo in the host's club Space (author on the other PDS)
//          otherSpace = same author, the host's second club
//          otherOwner = another author's repo in the same club
//   cover: club = host's own repo in their club Space
//          otherSpace = same host, their second club
//          otherOwner = another host's club with the same Space key
//
// Per location: one writer grant and one separate read-only grant, both held
// by that location's owner. One cleanup grant, held by the target owner and
// limited to read_self + delete in the target Space and collection. `remove`
// always uses the cleanup grant.
import assert from 'node:assert/strict';
import { account, address, collections, createClub, getRecord, grant, removeIfVersion, scope } from './world.mjs';

export class Unsupported extends Error {}
let serial = 0;

export async function bind(world, kind) {
  const n = ++serial;
  const collection = collections[kind];
  const rkey = kind === 'cover' ? 'cover' : '3lcleanup2222';
  const host = await account(world.one, `host${n}.test`);
  let owners, clubs;
  if (kind === 'post') {
    const author = await account(world.two, `author${n}.test2`);
    const other = await account(world.two, `other${n}.test2`);
    const club = await createClub(host, 'club', [author, other]);
    const second = await createClub(host, 'second', [author]);
    owners = { club: author, otherSpace: author, otherOwner: other };
    clubs = { club, otherSpace: second, otherOwner: club };
  } else {
    const rival = await account(world.one, `rival${n}.test`);
    owners = { club: host, otherSpace: host, otherOwner: rival };
    clubs = { club: await createClub(host, 'club'), otherSpace: await createClub(host, 'second'), otherOwner: await createClub(rival, 'club') };
  }
  const at = Object.fromEntries(Object.keys(owners).map(l => [l, address(clubs[l], owners[l], collection, rkey)]));
  const writers = {}, readers = {};
  for (const l of Object.keys(owners)) {
    const write = scope(clubs[l], owners[l], collection, ['read_self', 'create', 'update', 'delete']);
    writers[l] = await grant(owners[l], kind === 'cover' ? 'blob:image/jpeg ' + write : write);
    readers[l] = await grant(owners[l], scope(clubs[l], owners[l], collection, ['read_self']));
  }
  const cleanup = await grant(owners.club, scope(clubs.club, owners.club, collection, ['read_self', 'delete']));
  const requests = [];

  async function put(location, value) {
    let record = { $type: collection, ...value };
    if (kind === 'cover') {
      const { blob } = await writers[location].upload('com.atproto.repo.uploadBlob', value.bytes, 'image/jpeg');
      record = { $type: collection, image: blob, alt: value.alt, version: value.version };
    }
    await writers[location].post('com.atproto.space.putRecord', { ...at[location], record, validate: false });
  }

  async function read(location) {
    const found = await getRecord(readers[location], at[location]);
    if (!found) return null;
    if (typeof found.version !== 'string') throw new Unsupported('Reads carry no version');
    const { $type, image, ...rest } = found.value;
    assert.equal($type, collection);
    let value = rest;
    if (kind === 'cover') {
      const bytes = await readers[location].get('com.atproto.space.getBlob', {
        space: at[location].space, repo: at[location].repo, cid: image.ref.$link,
      });
      value = { bytes, alt: rest.alt, version: rest.version };
    }
    return { recordCid: found.cid, revision: found.version, value };
  }

  async function remove(location, { recordCid, revision }) {
    const request = { location, sent: { expectedVersion: revision, swapRecord: recordCid } };
    requests.push(request);
    return request.result = await send(location, revision, recordCid);
  }
  async function send(location, revision, recordCid) {
    try {
      await removeIfVersion(cleanup, at[location], revision, recordCid);
      return 'ok';
    } catch (error) {
      if (error.status === 403) return 'denied';
      if (error.status === 400 && error.error === 'InvalidSwap') return 'conflict';
      if (error.status === 501) throw new Unsupported('Conditional delete is not implemented');
      throw error;
    }
  }

  const eraseAsWriter = location => writers[location].post('com.atproto.space.deleteRecord', at[location]);
  return { adapter: { put, read, remove, eraseAsWriter }, at, owners, clubs, writers, readers, cleanup, collection, rkey, requests, host };
}
