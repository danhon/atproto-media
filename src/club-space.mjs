import { isStringFormat, l, XrpcResponseError } from '@atproto/lex';
import { MemberspacePolicyManager, memberspace, SpaceClient, SpaceManager } from '@atproto/lex-space';
import postLexicon from '../lexicons/clubpost.json' with { type: 'json' };
import spaceLexicon from '../lexicons/clubspace.json' with { type: 'json' };
import { clubTopic } from './club-topics.mjs';
import { isActorDid } from './record-contract.mjs';
import { publicRepoFetch, repoRequest, resolvePublisher } from './publisher-repo.mjs';

export const clubSpaceKey = 'neuromancer';
export const clubSpaceType = spaceLexicon.id;
export const clubPostCollection = postLexicon.id;
const postDef = postLexicon.defs.main;
const fields = postDef.record.properties;
const textSchema = l.string(fields.text);
const record = l.record(postDef.key, clubPostCollection, l.object({
  topic: l.string(fields.topic), text: textSchema, createdAt: l.string(fields.createdAt),
}));
const schema = l.space(spaceLexicon.defs.main.key, clubSpaceType, [record]);
const unavailableRepositories = new Set(['RepoNotFound', 'RepoDeactivated', 'RepoSuspended', 'RepoTakendown']);

export function isClubText(text) {
  return textSchema.matches(text) && text.trim() !== '';
}

async function memberDid(identifier, signal) {
  if (isActorDid(identifier)) return identifier;
  if (!isStringFormat(identifier, 'handle')) throw new Error('A member handle or DID is required');
  const { did } = await repoRequest(publicRepoFetch, 'https://public.api.bsky.app', 'com.atproto.identity.resolveHandle', {
    query: { handle: identifier }, signal,
  });
  const { aliases } = await resolvePublisher(did, publicRepoFetch, signal);
  if (!aliases?.includes(`at://${identifier}`)) throw new Error('Club member handle does not match its DID');
  return did;
}

export function createClubSpace({ authority, oauth, openSpace = SpaceClient.openSpace }) {
  if (!isActorDid(authority)) throw new Error('TV_CLUB_AUTHORITY_DID must be an ATProto DID');
  const ref = schema.spaceRefFor(authority, clubSpaceKey);
  async function open(viewer) {
    if (!isActorDid(viewer)) throw new Error('Club account required');
    const session = await oauth.client.restore(viewer);
    if (session.did !== viewer) throw new Error('Club session owner changed');
    const agent = { did: viewer, fetchHandler: (path, init) => session.fetchHandler(path, { ...init, redirect: 'error' }) };
    const space = openSpace(schema, ref, { agent, fetch: publicRepoFetch });
    return { agent, space, signal: AbortSignal.timeout(6000) };
  }

  async function manager(viewer) {
    if (viewer !== authority) throw new Error('Club authority required');
    const { agent, signal } = await open(viewer);
    return { agent, manager: new SpaceManager(agent, ref), signal };
  }

  async function verifyPolicy(manager, signal) {
    const current = await manager.getSpace({ signal });
    if (current.space !== ref.toString() || !memberspace.policy.$matches(current.policy)
      || current.policy.publicRead || current.policy.publicWrite || current.policy.publishMembers) {
      throw new Error('The club requires an invitation-only memberspace');
    }
  }

  return {
    authority, oauth, uri: ref.toString(),
    async create(viewer) {
      const host = await manager(viewer);
      try {
        await verifyPolicy(host.manager, host.signal);
      } catch (error) {
        if (!(error instanceof XrpcResponseError) || error.error !== 'SpaceNotFound') throw error;
        try {
          const space = await SpaceClient.createSpace(host.agent, schema, {
            skey: clubSpaceKey, policy: memberspace.policy.$build({ publicRead: false, publicWrite: false, publishMembers: false }),
          }, { signal: host.signal, fetch: publicRepoFetch });
          if (space.uri !== ref.toString()) throw new Error('Space created at an unexpected address');
        } catch (createError) {
          if (!(createError instanceof XrpcResponseError) || createError.error !== 'SpaceAlreadyExists') throw createError;
        }
        await verifyPolicy(host.manager, host.signal);
      }
    },
    async member(viewer, identifier, invite) {
      const host = await manager(viewer);
      const did = await memberDid(identifier, host.signal);
      if (did === authority) throw new Error('The host is already the authority');
      await verifyPolicy(host.manager, host.signal);
      const members = await host.manager.managePolicy({ policies: [MemberspacePolicyManager], signal: host.signal });
      if (invite) await members.putMembers([memberspace.defs.member.$build({ did, read: true, write: true })], { signal: host.signal });
      else await members.removeMembers([did], { signal: host.signal });
    },
    async read(viewer, topic) {
      let access;
      try {
        if (viewer === authority && !topic) {
          const host = await manager(viewer);
          await verifyPolicy(host.manager, host.signal);
          return { state: 'ready' };
        }
        const { space, signal } = await open(viewer);
        // Each request uses a fresh Space client so the authority rechecks membership.
        const { body } = await space.listWriters({ limit: topic ? 25 : 1, signal });
        access = { space, signal, body };
      } catch (error) {
        if (error instanceof XrpcResponseError && error.error === 'SpaceNotFound') {
          return { state: viewer === authority ? 'setup' : 'invitation' };
        }
        if (error instanceof XrpcResponseError
          && (error.error === 'AppNotAuthorized' || (viewer === authority && error.error === 'NotAuthorized'))) {
          return { state: 'reauthorize' };
        }
        return { state: 'unavailable' };
      }
      if (!topic) return { state: 'ready' };
      const { space, signal, body } = access;
      const authors = new Set(body.repos.filter(entry => entry.$type === 'com.atproto.space.defs#repoWrite'
        && isActorDid(entry.repo)).map(entry => entry.repo));
      const batches = await Promise.all([...authors].map(async author => {
        try {
          const { records, cursor } = await space.list(clubPostCollection, { repo: author, limit: 50, signal });
          const posts = records.filter(row => row.valid && row.collection === clubPostCollection && isStringFormat(row.rkey, 'tid')
            && row.value.topic === topic && isClubText(row.value.text)).map(row => ({ ...row.value, author }));
          return { posts, partial: Boolean(cursor) };
        } catch (error) {
          if (!(error instanceof XrpcResponseError) || !unavailableRepositories.has(error.error)) throw error;
          return { posts: [], partial: true };
        }
      }));
      const posts = batches.flatMap(batch => batch.posts);
      const partial = Boolean(body.cursor) || posts.length > 50 || batches.some(batch => batch.partial);
      return { state: 'ready', posts: posts.sort((left, right) => left.createdAt.localeCompare(right.createdAt)).slice(-50), partial };
    },
    async post(viewer, topic, text) {
      if (!clubTopic(topic) || !isClubText(text)) throw new Error('Invalid club post');
      const { space, signal } = await open(viewer);
      await space.listWriters({ limit: 1, signal });
      const created = await space.create(record.build({ topic, text: text.trim(), createdAt: new Date().toISOString() }), { signal });
      const prefix = `${space.uri}/${viewer}/${clubPostCollection}/`;
      if (!created.uri.startsWith(prefix)) throw new Error('Club post returned an unexpected address');
    },
  };
}
