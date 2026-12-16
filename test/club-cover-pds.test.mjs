import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { cidForLex, cidForRawBytes, lexToJson, XrpcResponseError } from '@atproto/lex';
import sharp from 'sharp';
import { createClubCoverPds } from '../src/club-cover-pds.mjs';
import { createClubSpace } from '../src/club-space.mjs';

const authority = 'did:plc:' + 'a'.repeat(24);
const member = 'did:plc:' + 'b'.repeat(24);
const uri = createClubSpace({ authority }).uri;

async function fixture() {
  const bytes = await sharp({ create: { width: 8, height: 8, channels: 3, background: 'blue' } }).jpeg().toBuffer();
  const input = { version: randomUUID(), alt: 'Blue square', bytes, isCurrent: () => true };
  const blob = { $type: 'blob', ref: await cidForRawBytes(bytes), mimeType: 'image/jpeg', size: bytes.length };
  const state = { active: true, uploads: 0, creates: 0, deletes: 0, reads: [], body: bytes, type: blob.mimeType, blob };
  async function open(did) {
    const agent = { did, async fetchHandler(path) {
      assert.equal(did, authority);
      assert.equal(path, '/xrpc/com.atproto.repo.uploadBlob');
      state.uploads++;
      return Response.json(lexToJson({ blob: state.blob }));
    } };
    return { agent, space: {
      uri,
      async create(value, { rkey }) {
        state.creates++;
        state.record = { uri: `${uri}/${did}/${value.$type}/${rkey}`, cid: (await cidForLex(value)).toString(), value };
        if (state.lostResponse) throw new Error('Lost response');
        return state.record;
      },
      async get(collection, { repo, rkey }) {
        assert.equal(collection, 'com.verylittlegravitas.media.clubcover');
        assert.equal(repo, authority);
        assert.equal(rkey, input.version);
        state.reads.push(did);
        if (state.readError) throw state.readError;
        return state.record;
      },
      async getBlob({ repo, cid }) {
        assert.equal(repo, authority);
        assert.equal(cid, blob.ref.toString());
        return { body: state.body, headers: new Headers({ 'content-type': state.type }) };
      },
      async delete() { state.deletes++; },
    } };
  }
  const covers = createClubCoverPds({ authority, uri, open,
    checkClubAccess: async () => ({ state: state.active ? 'ready' : 'invitation' }) });
  return { state, input, covers };
}

test('only the current host can upload and create a verified cover version', async () => {
  assert.equal(createClubSpace({ authority }).covers, undefined);
  const { state, input, covers } = await fixture();
  state.active = false;
  await assert.rejects(covers.write(input));
  state.active = true;
  await assert.rejects(covers.write({ ...input, isCurrent: () => false }));
  assert.equal(state.uploads, 0);
  await assert.rejects(covers.write({ ...input, isCurrent: () => !state.uploads }));
  assert.equal(state.uploads, 1);
  state.blob.size++;
  await assert.rejects(covers.write(input));
  assert.equal(state.creates, 0);
});

test('journal the exact intended cover before create and check the edit again after journaling', async () => {
  const { state, input, covers } = await fixture();
  let current = true;
  await assert.rejects(covers.write({ ...input, beforeCreate() { current = false; }, isCurrent: () => current }));
  await assert.rejects(covers.publish({ ...input, beforeCreate() { throw new Error('Journal unavailable'); } }), /Journal unavailable/);
  assert.equal(state.creates, 0);

  let pending;
  state.lostResponse = true;
  await assert.rejects(covers.write({ ...input, beforeCreate(ref) {
    assert.equal(state.creates, 0);
    pending = { ...ref };
  } }), /Lost response/);
  assert.deepEqual(pending, { version: input.version, alt: input.alt, cid: state.blob.ref.toString(), recordCid: state.record.cid });
  for (const ref of [{ ...pending, cid: undefined }, { ...pending, recordCid: undefined }]) {
    await assert.rejects(covers.remove(ref));
    await assert.rejects(covers.read(member, ref));
  }
  assert.deepEqual(state.reads, []);
  await assert.rejects(covers.remove(pending), /still present in the Space/);
  assert.equal(state.deletes, 0);
  assert.deepEqual(await covers.read(member, pending), input.bytes);
});

test('member cleanup only confirms an explicit missing record, without issuing a Space delete', async () => {
  const { state, input, covers } = await fixture();
  const ref = await covers.write(input);
  const method = 'com.atproto.space.getRecord';
  const failure = (status, error) => new XrpcResponseError(method, new Response(null, { status }),
    error && { encoding: 'application/json', body: { error, message: 'Fixture' } });
  for (state.readError of [
    new DOMException('Timed out', 'TimeoutError'), failure(404), failure(404, 'SpaceNotFound'),
    failure(403, 'AccessDenied'), failure(503, 'RecordNotFound'),
  ]) {
    await assert.rejects(covers.remove(ref), error => error === state.readError);
  }
  state.readError = undefined;
  await assert.rejects(covers.remove(ref), /still present in the Space/);
  for (const status of [400, 404]) {
    state.readError = failure(status, 'RecordNotFound');
    await covers.remove(ref);
  }
  assert.equal(state.deletes, 0);
  assert.ok(state.reads.every(did => did === authority));
});

test('member reads use the viewer’s grant and verify record address, description, size, type and bytes', async () => {
  const { state, input, covers } = await fixture();
  const ref = await covers.write(input);
  assert.deepEqual(await covers.read(member, ref), input.bytes);
  state.active = false;
  await assert.rejects(covers.read(member, ref));
  assert.deepEqual(state.reads, [authority, member]);
  state.active = true;
  await assert.rejects(covers.read(member, { ...ref, alt: 'A new description' }));
  await assert.rejects(covers.read(member, { ...ref, cid: 'another' }));
  await assert.rejects(covers.read(member, { ...ref, recordCid: 'another' }));
  state.type = 'text/html';
  await assert.rejects(covers.read(member, ref));
  state.type = 'image/jpeg';
  state.body = input.bytes.subarray(0, -1);
  await assert.rejects(covers.read(member, ref));
  state.body = Buffer.from(input.bytes);
  state.body[10] ^= 1;
  await assert.rejects(covers.read(member, ref));
  state.record.uri = state.record.uri.replace(authority, member);
  await assert.rejects(covers.read(member, ref));
  await assert.rejects(covers.remove(ref));
  assert.equal(state.deletes, 0);
});
