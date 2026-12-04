import { createHash } from 'node:crypto';
import { l } from '@atproto/lex';
import { personalspace, SpaceClient } from '@atproto/lex-space';
import { WATCH_COLLECTION, WATCH_SPACE } from './atproto.mjs';

const watchRecord = l.record('any', WATCH_COLLECTION, l.object({
  episode: l.string({ format: 'at-uri' }),
  watchedAt: l.string({ format: 'datetime' }),
}));
const watchSpace = l.space('literal:self', WATCH_SPACE, [watchRecord]);

async function openWatchSpace(viewer, media, client) {
  if (!media.episode.uri) throw new Error('An AT URI is required for portable watch state');
  const agent = await client.restore(viewer.did);
  const space = SpaceClient.openSpace(watchSpace, { authority: viewer.did }, { agent });
  const rkey = createHash('sha256').update(media.episode.uri).digest('hex');
  return { space, agent, rkey };
}

function missing(err) { return ['SpaceNotFound', 'RecordNotFound'].includes(err.error); }

export const personalWatch = {
  async get(viewer, media, client) {
    const { space, rkey } = await openWatchSpace(viewer, media, client);
    try {
      const record = await space.get(WATCH_COLLECTION, { rkey, signal: AbortSignal.timeout(5000) });
      return record.value.episode === media.episode.uri;
    } catch (err) {
      if (missing(err)) return false;
      throw err;
    }
  },

  async set(viewer, media, watched, client) {
    const { space, agent, rkey } = await openWatchSpace(viewer, media, client);
    if (!watched) {
      try { await space.delete(WATCH_COLLECTION, { rkey }); } catch (err) {
        if (!missing(err)) throw err;
      }
      return;
    }
    const record = watchRecord.build({ episode: media.episode.uri, watchedAt: new Date().toISOString() });
    try {
      await space.put(record, { rkey, validate: false });
    } catch (err) {
      if (err.error !== 'SpaceNotFound') throw err;
      try {
        await SpaceClient.createSpace(agent, watchSpace, { policy: personalspace.policy.$build({}) });
      } catch (creationError) {
        if (creationError.error !== 'SpaceAlreadyExists') throw creationError;
      }
      await space.put(record, { rkey, validate: false });
    }
  },
};
