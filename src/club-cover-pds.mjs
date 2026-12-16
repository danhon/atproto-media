import { createSafeFetch } from '@atproto-labs/fetch-node';
import { Client, cidForLex, isCidForBytes, l, parseCid, XrpcResponseError } from '@atproto/lex';
import memberCover from '../lexicons/clubcover.json' with { type: 'json' };
import publicCover from '../lexicons/clubpubliccover.json' with { type: 'json' };
import { publicRepoFetch, resolvePublisher } from './publisher-repo.mjs';

export const publicCoverCollection = publicCover.id;
const { image, alt, version } = memberCover.defs.main.record.properties;
const [encoding] = image.accept;
export function coverScopes(spaceType, key, authority) {
  const scope = `space:${spaceType}?skey=${key}&collection=${memberCover.id}&authority=`;
  return {
    host: [`${scope}self&action=read_self&action=create`, `blob:${encoding}`,
      `repo:${publicCover.id}?action=create&action=delete`],
    member: [`${scope}${encodeURIComponent(authority)}&action=read`],
  };
}

export const coverRecord = l.record(memberCover.defs.main.key, memberCover.id, l.object({
  version: l.string(version), image: l.blob(image), alt: l.string(alt),
}));

const blobFetch = createSafeFetch({
  allowHttp: false, allowIpHost: false, allowPrivateIps: false, allowCustomPort: false,
  timeout: 5000, responseMaxSize: image.maxSize,
});

function verify(condition) {
  if (!condition) throw new Error('Could not verify club cover');
}

function verifyVersion(ref) {
  verify(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(ref.version));
  verify(typeof ref.alt === 'string' && ref.alt.trim() && ref.alt.length <= 160);
}

export function verifyReference(ref) {
  verifyVersion(ref);
  parseCid(ref.cid, { flavor: 'raw' });
  parseCid(ref.recordCid, { flavor: 'cbor' });
}

async function verifyImage(blob, bytes) {
  verify(blob.$type === 'blob' && blob.mimeType === encoding && blob.size === bytes.length && bytes.length <= image.maxSize
    && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff && await isCidForBytes(blob.ref, bytes));
}

export function createClubCoverPds({ authority, uri, open, checkClubAccess, identityFetch, coverFetch = spaceCoverFetch }) {
  async function authorized(viewer) {
    const check = await checkClubAccess(viewer);
    verify(check.state === 'ready');
    const session = check.host ?? await open(viewer);
    verify(session.agent.did === viewer && session.space.uri === uri);
    return session;
  }

  async function anonymous(signal) {
    const { origin } = await resolvePublisher(authority, identityFetch, signal);
    return new Client({ service: origin, fetch: (url, init) => coverFetch(url, {
      ...init, cache: 'no-store', credentials: 'omit', redirect: 'error',
    }) });
  }

  function address(shared, key) {
    return shared ? `at://${authority}/${publicCover.id}/${key}` : `${uri}/${authority}/${memberCover.id}/${key}`;
  }

  async function record(source, shared, ref, signal) {
    const options = { repo: authority, signal };
    const result = shared ? (await source.getRecord(publicCover.id, ref.version, options)).body
      : await source.get(memberCover.id, { ...options, rkey: ref.version });
    const { value, cid } = result;
    verify(result.uri === address(shared, ref.version) && value.$type === (shared ? publicCover.id : memberCover.id)
      && value.version === ref.version && value.alt === ref.alt && value.image?.$type === 'blob'
      && value.image.mimeType === encoding && value.image.size > 0 && value.image.size <= image.maxSize
      && cid === (await cidForLex(value)).toString());
    verify(cid === ref.recordCid && value.image.ref.toString() === ref.cid);
    return result;
  }

  async function read(viewer, ref, shared) {
    verifyReference(ref);
    const signal = AbortSignal.timeout(12000);
    const source = shared ? await anonymous(signal) : (await authorized(viewer)).space;
    const { value } = await record(source, shared, ref, signal);
    const result = shared ? await source.getBlob(authority, ref.cid, { signal })
      : await source.getBlob({ repo: authority, cid: ref.cid, signal });
    verify(result.headers.get('content-type') === encoding);
    await verifyImage(value.image, result.body);
    return Buffer.from(result.body);
  }

  async function write({ bytes, alt, version, isCurrent, beforeCreate }, shared) {
    verifyVersion({ version, alt });
    verify(Buffer.isBuffer(bytes) && bytes.length <= image.maxSize && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff);
    const { agent, space, signal } = await authorized(authority);
    const client = new Client(agent);
    verify(isCurrent());
    const { body: { blob } } = await client.uploadBlob(bytes, { encoding, signal });
    await verifyImage(blob, bytes);
    const value = { $type: shared ? publicCover.id : memberCover.id, image: blob, version, alt };
    const ref = { version, alt, cid: blob.ref.toString(), recordCid: (await cidForLex(value)).toString() };
    // Recovery needs the intended record even if the PDS commits and the response is lost.
    beforeCreate?.(ref);
    verify(isCurrent());
    const saved = shared ? (await client.createRecord(value, version, { signal })).body
      : await space.create(value, { rkey: version, signal });
    verify(saved.uri === address(shared, version) && saved.cid === ref.recordCid);
    verify((await read(authority, ref, shared)).equals(bytes));
    return ref;
  }

  async function remove(ref, shared) {
    verifyReference(ref);
    const { agent, space, signal } = await open(authority);
    verify(agent.did === authority && space.uri === uri);
    const source = shared ? await anonymous(signal) : space;
    // Only an explicit missing record confirms removal. Denial and timeout cannot.
    async function existing() {
      try { return await record(source, shared, ref, signal); }
      catch (error) {
        if (error instanceof XrpcResponseError && error.error === 'RecordNotFound' && [400, 404].includes(error.status)) return;
        throw error;
      }
    }
    const saved = await existing();
    if (!saved) return;
    // Space deletion has no swapRecord. Another client could replace the record
    // after this read, so only confirm absence until a conditional delete exists.
    if (!shared) throw new Error('The private cover is still present in the Space');
    await new Client(agent).deleteRecord(publicCover.id, ref.version, { swapRecord: saved.cid, signal });
    verify(!await existing());
  }

  return {
    write: input => write(input, false),
    publish: input => write(input, true),
    read: (viewer, ref) => read(viewer, ref, false),
    readPublic: ref => read(undefined, ref, true),
    remove: ref => remove(ref, false),
    withdraw: ref => remove(ref, true),
  };
}

export function spaceCoverFetch(url, init) {
  const endpoint = new URL(url.url ?? url).pathname;
  const fetcher = ['/xrpc/com.atproto.space.getBlob', '/xrpc/com.atproto.sync.getBlob'].includes(endpoint) ? blobFetch : publicRepoFetch;
  return fetcher(url, { ...init, redirect: 'error' });
}
