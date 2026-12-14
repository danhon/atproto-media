import { createHash } from 'node:crypto';
import { l, XrpcResponseError } from '@atproto/lex';
import { personalspace, SpaceClient, SpaceManager } from '@atproto/lex-space';
import { WATCH_COLLECTION, WATCH_SPACE } from './atproto.mjs';
import { isActorDid, mediaCollections, parsePublicRecordUri } from './record-contract.mjs';

const watchRecord = l.record('any', WATCH_COLLECTION, l.object({
  episode: l.string({ format: 'at-uri' }),
  watchedAt: l.string({ format: 'datetime' }),
}));
const watchSpace = l.space('literal:self', WATCH_SPACE, [watchRecord]);

export class WatchSpaceUnconfirmedError extends Error {
  constructor() {
    super('Private watch history is unavailable.');
    this.name = 'WatchSpaceUnconfirmedError';
  }
}

async function openWatchSpace(viewer, media, client) {
  const episode = media?.episode?.uri;
  if (!parsePublicRecordUri(episode, mediaCollections.episode)) {
    throw new Error('A canonical episode AT URI is required for watch history');
  }
  if (!isActorDid(viewer?.did)) throw new Error('An account DID is required for watch history');
  const session = await client.restore(viewer.did);
  if (session?.did !== viewer.did) throw new Error('Watch history session owner does not match the viewer');
  const agent = {
    did: session.did,
    fetchHandler: (path, init) => session.fetchHandler(path, { ...init, redirect: 'error' }),
  };
  const space = SpaceClient.openSpace(watchSpace, { authority: viewer.did }, { agent });
  const rkey = createHash('sha256').update(episode, 'utf8').digest('hex');
  const recordUri = `${space.uri}/${viewer.did}/${WATCH_COLLECTION}/${rkey}`;
  return { episode, space, agent, rkey, recordUri, signal: AbortSignal.timeout(5000) };
}

function hasProviderError(err, error) {
  return err instanceof XrpcResponseError && [400, 404, 409].includes(err.status) && err.error === error;
}

async function confirmWatchSpace({ space, agent, signal }) {
  const manager = new SpaceManager(agent, space.uri);
  try {
    const current = await manager.getSpace({ signal });
    if (current.space !== space.uri || !personalspace.policy.$matches(current.policy)) {
      throw new Error('Watch history requires the account’s Personal Space policy and address');
    }
  } catch (err) {
    if (hasProviderError(err, 'SpaceNotFound')) throw new WatchSpaceUnconfirmedError();
    throw err;
  }
}

async function confirmOrInitializeWatchSpace(watch, watched, onWrite) {
  try {
    await confirmWatchSpace(watch);
  } catch (err) {
    if (!watched || !(err instanceof WatchSpaceUnconfirmedError)) throw err;
    try {
      onWrite?.(true);
      const created = await SpaceClient.createSpace(watch.agent, watchSpace, {
        policy: personalspace.policy.$build({}),
      }, { signal: watch.signal });
      if (created.uri !== watch.space.uri) throw new Error('Watch history Space address did not match the request');
    } catch (creationError) {
      if (!hasProviderError(creationError, 'SpaceAlreadyExists')) throw creationError;
    }
    onWrite?.(false);
    await confirmWatchSpace(watch);
  }
}

async function readWatchRecord({ space, rkey, recordUri, episode, signal }) {
  try {
    const record = await space.get(WATCH_COLLECTION, { rkey, signal });
    if (record.uri !== recordUri || record.value.episode !== episode) {
      throw new Error('Watch history record did not match the requested episode and address');
    }
    return true;
  } catch (err) {
    if (hasProviderError(err, 'RecordNotFound')) return false;
    throw err;
  }
}

export const personalWatch = {
  async get(viewer, media, client) {
    const watch = await openWatchSpace(viewer, media, client);
    await confirmWatchSpace(watch);
    return readWatchRecord(watch);
  },

  async set(viewer, media, watched, client, onWrite) {
    const watch = await openWatchSpace(viewer, media, client);
    await confirmOrInitializeWatchSpace(watch, watched, onWrite);
    const { space, rkey, recordUri, episode, signal } = watch;
    if (!watched) {
      await readWatchRecord(watch);
      onWrite?.(true);
      await space.delete(WATCH_COLLECTION, { rkey, signal });
      return;
    }
    const record = watchRecord.build({ episode, watchedAt: new Date().toISOString() });
    try {
      onWrite?.(true);
      const created = await space.create(record, { rkey, signal });
      if (created.uri !== recordUri) throw new Error('Watch history record address did not match the request');
    } catch (err) {
      if (!hasProviderError(err, 'RecordAlreadyExists')) throw err;
      onWrite?.(false);
      await confirmWatchSpace(watch);
      if (!await readWatchRecord(watch)) throw new Error('Watch history changed while marking the episode');
    }
  },
};
