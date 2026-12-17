import { isStringFormat, isXrpcErrorPayload, l, XrpcResponseError } from '@atproto/lex';
import { MemberspacePolicyManager, memberspace, SpaceClient, SpaceManager } from '@atproto/lex-space';
import postLexicon from '../lexicons/clubpost.json' with { type: 'json' };
import spaceLexicon from '../lexicons/clubspace.json' with { type: 'json' };
import { clubTopic, supportsThreads } from './club-topics.mjs';
import { clubPostKey, compareClubPosts } from './club-threads.mjs';
import { isActorDid } from './record-contract.mjs';
import { publicRepoFetch, resolveHandleDid, resolvePublisher } from './publisher-repo.mjs';
import { coverRecord, createClubCoverPds, spaceCoverFetch } from './club-cover-pds.mjs';

export const clubSpaceKey = 'neuromancer';
export const clubSpaceType = spaceLexicon.id;
export const clubPostCollection = postLexicon.id;
const postDef = postLexicon.defs.main;
const fields = postDef.record.properties;
const textSchema = l.string(fields.text);
const subjectSchema = l.string(fields.subject);
const record = l.record(postDef.key, clubPostCollection, l.object({
  topic: l.string(fields.topic), text: textSchema, createdAt: l.string(fields.createdAt),
  subject: l.optional(subjectSchema), root: l.optional(l.string(fields.root)), parent: l.optional(l.string(fields.parent)),
}));
const schema = l.space(spaceLexicon.defs.main.key, clubSpaceType, [record, coverRecord]);
const unavailableRepositories = new Set(['RepoNotFound', 'RepoDeactivated', 'RepoSuspended', 'RepoTakendown']);
const maxTopicPosts = 2000;
const maxLegacyPosts = 50;
const writerRecord = 'com.atproto.space.defs#repoWrite';
const rosterChanges = new Map();
const maxMemberWrite = 100;

// The same Space can be served from either origin and reopened for each request.
function changeRoster(uri, change) {
  const previous = rosterChanges.get(uri) ?? Promise.resolve();
  const current = previous.catch(() => {}).then(change);
  rosterChanges.set(uri, current);
  return current.finally(() => {
    if (rosterChanges.get(uri) === current) rosterChanges.delete(uri);
  });
}

export function isClubText(text) {
  return textSchema.matches(text) && text.trim() !== '';
}

export function isClubSubject(subject) {
  return subjectSchema.matches(subject) && subject.trim() !== '';
}

function postAddress(space, uri) {
  if (typeof uri !== 'string' || !uri.startsWith(`${space}/`)) return null;
  const [repo, collection, rkey, extra] = uri.slice(space.length + 1).split('/');
  if (extra !== undefined || !isActorDid(repo) || collection !== clubPostCollection || !isStringFormat(rkey, 'tid')) return null;
  return { repo, rkey };
}

function topicPost(space, author, rkey, topic, value) {
  const { root, parent, subject, text, createdAt } = value;
  if (value.topic !== topic || !isClubText(text) || !isStringFormat(rkey, 'tid') || !isStringFormat(createdAt, 'datetime')) return null;
  const uri = `${space}/${author}/${clubPostCollection}/${rkey}`;
  if ((root !== undefined || parent !== undefined) && (!postAddress(space, root) || !postAddress(space, parent)
    || uri === root || uri === parent || subject !== undefined)) return null;
  return { uri, author, topic, text, createdAt,
    ...(subject === undefined ? {} : { subject }), ...(root === undefined ? {} : { root, parent }),
  };
}

function readTimedOut(error, signal) {
  return !(error instanceof XrpcResponseError) && (signal.aborted || error?.name === 'TimeoutError');
}

function repoReadUnavailable(error, signal) {
  return readTimedOut(error, signal) || (error instanceof XrpcResponseError
    && (unavailableRepositories.has(error.error) || error.status === 429 || error.status >= 500));
}

export function unsupportedSpaceMethod(error) {
  if (!(error instanceof XrpcResponseError)) return false;
  // Lex also synthesizes these codes from bare HTTP responses. Require the provider's own XRPC error.
  const method = error.method?.nsid ?? error.method;
  return /^com\.atproto\.(?:space|memberspace)\./.test(method) && isXrpcErrorPayload(error.payload)
    && ((error.status === 501 && error.error === 'MethodNotImplemented')
      || (error.status === 404 && error.error === 'XRPCNotSupported'));
}

function accessState(error, host, authorityCheck = false) {
  if (!(error instanceof XrpcResponseError)) return 'unavailable';
  if (unsupportedSpaceMethod(error)) return 'unsupported';
  if (error.error === 'SpaceNotFound') return host ? 'setup' : 'invitation';
  if (!authorityCheck && error.error === 'AccountNotAuthorized') return host ? 'unavailable' : 'invitation';
  if ((error.error === 'AppNotAuthorized' && (!authorityCheck || host)) || (host && error.error === 'NotAuthorized')) {
    return 'reauthorize';
  }
  return 'unavailable';
}

async function readPages(fetchPage, maxPages, signal, { keepRateLimitedPages = false } = {}) {
  const items = [];
  const seen = new Set();
  let cursor;
  for (let index = 0; index < maxPages && !signal.aborted; index++) {
    let page;
    try { page = await fetchPage(cursor); }
    catch (error) {
      const interrupted = readTimedOut(error, signal) || (error instanceof XrpcResponseError
        && (error.status >= 500 || (keepRateLimitedPages && error.status === 429)));
      if (cursor && interrupted) return { items, partial: true };
      throw error;
    }
    items.push(...page.items);
    cursor = page.cursor;
    if (!cursor) return { items, partial: false };
    if (seen.has(cursor)) break;
    seen.add(cursor);
  }
  return { items, partial: true };
}

async function resolveThreadReferences(space, signal, writers, posts, topic, thread, rootHint, excludeWriter) {
  const roots = new Set();
  const parents = new Set();
  if (rootHint && clubPostKey(rootHint) === thread && !posts.has(rootHint)) roots.add(rootHint);
  for (const post of posts.values()) {
    if (!post.root || clubPostKey(post.root) !== thread) continue;
    if (!posts.has(post.root)) roots.add(post.root);
    if (!posts.has(post.parent)) parents.add(post.parent);
  }
  const references = [...new Set([...roots, ...parents])].filter(uri => {
    const address = postAddress(space.uri, uri);
    return !address || !excludeWriter?.(address.repo);
  });
  for (const uri of references.slice(0, 8)) {
    if (signal.aborted) return true;
    const address = postAddress(space.uri, uri);
    if (!address || writers.get(address.repo) !== writerRecord) continue;
    try {
      const result = await space.get(clubPostCollection, { ...address, signal });
      if (result.uri && result.uri !== uri) throw new Error('Unexpected reply reference');
      const post = topicPost(space.uri, address.repo, address.rkey, topic, result.value);
      if (post && clubPostKey(post.root ?? post.uri) === thread) posts.set(uri, post);
    } catch (error) {
      if (repoReadUnavailable(error, signal) || (error instanceof XrpcResponseError && error.error === 'RecordNotFound')) continue;
      throw error;
    }
  }
  return references.some(uri => !posts.has(uri));
}

async function memberDid(identifier, signal, fetcher) {
  if (isActorDid(identifier)) return identifier;
  if (!isStringFormat(identifier, 'handle')) throw new ClubOperationRefusal('rejected', 'A member handle or DID is required');
  const did = await resolveHandleDid(identifier, fetcher, signal);
  const { claimedHandle } = await resolvePublisher(did, fetcher, signal);
  if (claimedHandle !== identifier.toLowerCase()) throw new ClubOperationRefusal('rejected', 'Club member handle does not match its DID');
  return did;
}

export async function verifiedInviteAccount(identifier, signal, fetcher = publicRepoFetch) {
  if (isActorDid(identifier)) {
    await resolvePublisher(identifier, fetcher, signal);
    return identifier;
  }
  return memberDid(identifier, signal, fetcher);
}

export async function verifiedClubHandle(did, signal, fetcher = publicRepoFetch) {
  const { claimedHandle } = await resolvePublisher(did, fetcher, signal);
  if (claimedHandle && await resolveHandleDid(claimedHandle, fetcher, signal) === did) return claimedHandle;
}

class ClubOperationRefusal extends Error {
  constructor(outcome, message) {
    super(message);
    this.outcome = outcome;
  }
}

export function clubWriteFailure(error, attempted) {
  if (error instanceof ClubOperationRefusal) return error.outcome;
  if (error instanceof XrpcResponseError && [401, 403].includes(error.status)) return 'denied';
  if (error instanceof XrpcResponseError && [400, 404, 422].includes(error.status)) return 'rejected';
  return attempted ? 'unconfirmed' : 'unavailable';
}

export function clubSpaceRef(authority, key) {
  if (!isActorDid(authority)) throw new Error('TV_CLUB_AUTHORITY_DID must be an ATProto DID');
  return schema.spaceRefFor(authority, key);
}

export function createClubSpace({ authority, oauth, key = clubSpaceKey, openSpace = SpaceClient.openSpace,
  identityFetch = publicRepoFetch, pdsCovers = false, coverFetch }) {
  const ref = clubSpaceRef(authority, key);
  async function open(viewer) {
    if (!isActorDid(viewer)) throw new ClubOperationRefusal('denied', 'Club account required');
    const session = await oauth.client.restore(viewer);
    if (session.did !== viewer) throw new ClubOperationRefusal('denied', 'Club session owner changed');
    const agent = { did: viewer, fetchHandler: (path, init) => session.fetchHandler(path, { ...init, redirect: 'error' }) };
    const space = openSpace(schema, ref, { agent, fetch: pdsCovers ? spaceCoverFetch : publicRepoFetch });
    return { agent, space, signal: AbortSignal.timeout(12000) };
  }

  async function manager(viewer) {
    if (viewer !== authority) throw new ClubOperationRefusal('denied', 'Club authority required');
    const host = await open(viewer);
    return { ...host, manager: new SpaceManager(host.agent, ref) };
  }

  async function verifyPolicy(manager, signal) {
    const current = await manager.getSpace({ signal });
    if (current.space !== ref.toString() || !memberspace.policy.$matches(current.policy)
      || current.policy.publicRead || current.policy.publicWrite || current.policy.publishMembers) {
      throw new Error('The club requires an invitation-only memberspace');
    }
    return current.policy;
  }

  async function readRoster(roster, signal) {
    return readPages(async cursor => {
      const page = await roster.listMembers({ limit: 200, cursor, signal });
      return { items: page.members, cursor: page.cursor };
    }, Infinity, signal);
  }

  async function membership(viewer) {
    const host = await manager(viewer);
    const policy = await verifyPolicy(host.manager, host.signal);
    return { roster: new MemberspacePolicyManager(host.agent, ref, policy), signal: host.signal };
  }

  async function verifiedRoster(roster, signal) {
    const { items, partial } = await readRoster(roster, signal);
    if (partial) throw new Error('The current member list could not be verified');
    return new Map(items.map(member => [member.did, member]));
  }

  async function checkClubAccess(viewer, write = false) {
    if (!isActorDid(viewer)) return { state: 'invitation' };
    try {
      const host = await manager(authority);
      const policy = await verifyPolicy(host.manager, host.signal);
      if (viewer === authority) return { state: 'ready', canPost: true, host };
      const roster = new MemberspacePolicyManager(host.agent, ref, policy);
      const { items, partial } = await readRoster(roster, host.signal);
      const member = items.find(member => member.did === viewer);
      if (member) return member.read && (!write || member.write)
        ? { state: 'ready', canPost: member.write } : { state: 'invitation' };
      return { state: partial ? 'unavailable' : 'invitation' };
    } catch (error) {
      return { state: accessState(error, viewer === authority, true) };
    }
  }

  return {
    authority, oauth, uri: ref.toString(),
    covers: pdsCovers ? createClubCoverPds({ authority, uri: ref.toString(), open, checkClubAccess, identityFetch, coverFetch }) : undefined,
    async create(viewer, onWrite) {
      const host = await manager(viewer);
      try {
        await verifyPolicy(host.manager, host.signal);
        return 'verified';
      } catch (error) {
        if (!(error instanceof XrpcResponseError) || error.error !== 'SpaceNotFound') throw error;
        let created = false;
        try {
          onWrite?.();
          const space = await SpaceClient.createSpace(host.agent, schema, {
            skey: key, policy: memberspace.policy.$build({ publicRead: false, publicWrite: false, publishMembers: false }),
          }, { signal: host.signal, fetch: publicRepoFetch });
          if (space.uri !== ref.toString()) throw new Error('Space created at an unexpected address');
          created = true;
        } catch (createError) {
          if (!(createError instanceof XrpcResponseError) || createError.error !== 'SpaceAlreadyExists') throw createError;
        }
        onWrite?.(false);
        await verifyPolicy(host.manager, host.signal);
        return created ? 'created' : 'verified';
      }
    },
    member(viewer, identifier, invite, isCurrent = () => true, onWrite) {
      return changeRoster(ref.toString(), async () => {
        const did = await memberDid(identifier, AbortSignal.timeout(5000), identityFetch);
        if (did === authority) throw new ClubOperationRefusal('rejected', 'The host is already the authority');
        const { roster, signal } = await membership(viewer);
        if (!isCurrent()) throw new ClubOperationRefusal('expired', 'Club sign-in changed');
        onWrite?.();
        if (invite) await roster.putMembers([memberspace.defs.member.$build({ did, read: true, write: true })], { signal });
        else await roster.removeMembers([did], { signal });
      });
    },
    async inviteRoster(viewer) {
      const { roster, signal } = await membership(viewer);
      return verifiedRoster(roster, signal);
    },
    inviteMembers(viewer, dids, isCurrent) {
      return changeRoster(ref.toString(), async () => {
        if (viewer !== authority || !dids.every(isActorDid)) throw new Error('Invalid Space invitation');
        const selected = [...new Set(dids)].filter(did => did !== authority);
        const invited = [];
        const existing = [];
        const restricted = [];
        const unconfirmed = [];
        for (let index = 0; index < selected.length; index += maxMemberWrite) {
          const batch = selected.slice(index, index + maxMemberWrite);
          try {
            // Check current policy and rights for each write so an invite never intentionally upgrades a member.
            const { roster, signal } = await membership(viewer);
            const current = await verifiedRoster(roster, signal);
            const candidates = batch.filter(did => !current.has(did));
            for (const did of batch) {
              const entry = current.get(did);
              if (entry) (entry.read ? existing : restricted).push(did);
            }
            if (!isCurrent()) {
              unconfirmed.push(...candidates, ...selected.slice(index + maxMemberWrite));
              break;
            }
            if (!candidates.length) continue;
            try {
              await roster.putMembers(candidates.map(did => memberspace.defs.member.$build({ did, read: true, write: true })), { signal });
              invited.push(...candidates);
            } catch {
              // A lost response can follow a committed update. Confirm actual rights before offering a retry.
              const { roster, signal } = await membership(viewer);
              const { items, partial } = await readRoster(roster, signal);
              const confirmed = new Set(partial ? [] : items.filter(member => member.read && member.write).map(member => member.did));
              invited.push(...candidates.filter(did => confirmed.has(did)));
              unconfirmed.push(...candidates.filter(did => !confirmed.has(did)), ...selected.slice(index + maxMemberWrite));
              break;
            }
          } catch {
            unconfirmed.push(...batch.filter(did => !existing.includes(did) && !restricted.includes(did)), ...selected.slice(index + maxMemberWrite));
            break;
          }
        }
        return { invited, existing, restricted, unconfirmed };
      });
    },
    async replyAccess(viewer) {
      return (await checkClubAccess(viewer, true)).state;
    },
    async rosterState(viewer) {
      return (await checkClubAccess(viewer)).state;
    },
    async canReadClubProfiles(viewer) {
      return (await checkClubAccess(viewer)).state === 'ready';
    },
    async read(viewer, topicKey, { thread, sort, rootHint, excludeWriter } = {}) {
      const discussion = clubTopic(topicKey);
      if (topicKey && !discussion) return { state: 'unavailable' };
      const topic = discussion?.threadedKey ?? topicKey;
      const check = await checkClubAccess(viewer);
      if (check.state !== 'ready') return check;
      const rights = { state: 'ready', canPost: check.canPost };
      if (check.host && !topic) return rights;
      let access;
      try {
        const { space } = check.host ?? await open(viewer);
        const signal = AbortSignal.timeout(5000);
        // Each request uses a fresh Space client so the authority rechecks membership.
        const writers = await readPages(async cursor => {
          const { body } = await space.listWriters({ limit: topic ? 25 : 1, cursor, signal });
          return { items: body.repos, cursor: body.cursor };
        }, topic ? 6 : 1, signal, { keepRateLimitedPages: true });
        access = { space, writers };
      } catch (error) {
        return { state: accessState(error, viewer === authority) };
      }
      if (!topic) return rights;
      const { space, writers } = access;
      const signal = AbortSignal.timeout(8000);
      const currentWriters = new Map(writers.items.filter(entry => isActorDid(entry.repo) && !excludeWriter?.(entry.repo))
        .map(entry => [entry.repo, entry.$type]));
      const authors = [...currentWriters.keys()].filter(author => currentWriters.get(author) === writerRecord);
      let partial = writers.partial;
      let posts = new Map();
      let legacy = discussion.threadedKey && !thread ? new Map() : undefined;
      if (thread && rootHint) partial = await resolveThreadReferences(space, signal, currentWriters, posts, topic, thread, rootHint, excludeWriter) || partial;
      const oldest = sort === 'oldest' && !thread;
      for (let index = 0; index < authors.length; index += 6) {
        if (signal.aborted) { partial = true; break; }
        const batch = await Promise.all(authors.slice(index, index + 6).map(async author => {
          try {
            const page = await readPages(async cursor => {
              const result = await space.list(clubPostCollection, { repo: author, limit: 50, cursor, signal });
              return { items: result.records, cursor: result.cursor };
            }, 4, signal, { keepRateLimitedPages: true });
            return { ...page, author };
          } catch (error) {
            if (!repoReadUnavailable(error, signal)) throw error;
            return { items: [], partial: true, author };
          }
        }));
        for (const page of batch) {
          partial ||= page.partial;
          for (const row of page.items) {
            if (!row.valid || row.collection !== clubPostCollection) continue;
            if (legacy && row.value.topic === topicKey) {
              const post = topicPost(space.uri, page.author, row.rkey, topicKey, row.value);
              if (post && !post.root && post.subject === undefined) legacy.set(post.uri, post);
              continue;
            }
            const post = topicPost(space.uri, page.author, row.rkey, topic, row.value);
            if (!post || (thread && clubPostKey(post.root ?? post.uri) !== thread)) continue;
            posts.set(post.uri, post);
          }
        }
        if (legacy?.size > maxLegacyPosts) {
          partial = true;
          const kept = [...legacy.values()].sort(compareClubPosts).slice(-maxLegacyPosts);
          legacy = new Map(kept.map(post => [post.uri, post]));
        }
        if (posts.size > maxTopicPosts) {
          partial = true;
          const ordered = [...posts.values()].sort(compareClubPosts);
          const kept = oldest ? ordered.slice(0, maxTopicPosts) : ordered.slice(-maxTopicPosts);
          posts = new Map(kept.map(post => [post.uri, post]));
        }
      }
      if (thread) partial = await resolveThreadReferences(space, signal, currentWriters, posts, topic, thread, rootHint, excludeWriter) || partial;
      const history = [...posts.values()].sort(compareClubPosts);
      return { ...rights, posts: history, partial, ...(legacy && { legacyPosts: [...legacy.values()].sort(compareClubPosts) }) };
    },
    async post(viewer, topicKey, text, { root, parent, subject } = {}, onWrite) {
      const discussion = clubTopic(topicKey);
      if (!supportsThreads(discussion) || !isClubText(text)) throw new ClubOperationRefusal('rejected', 'Invalid club post');
      const topic = discussion.threadedKey ?? topicKey;
      if (subject !== undefined && !isClubSubject(subject)) throw new ClubOperationRefusal('rejected', 'Invalid thread subject');
      const check = await checkClubAccess(viewer, true);
      if (check.state === 'invitation' || check.state === 'reauthorize') throw new ClubOperationRefusal('denied', 'Club invitation with read and write access required');
      if (check.state !== 'ready') throw new Error('Club discussion access could not be verified');
      const { space, signal } = check.host ?? await open(viewer);
      await space.listWriters({ limit: 1, signal });
      if (root !== undefined || parent !== undefined) {
        const rootAddress = postAddress(space.uri, root);
        const parentAddress = postAddress(space.uri, parent);
        if (!rootAddress || !parentAddress || subject !== undefined) throw new ClubOperationRefusal('rejected', 'Invalid reply target');
        const read = async address => {
          const result = await space.get(clubPostCollection, { ...address, signal });
          const post = topicPost(space.uri, address.repo, address.rkey, topic, result.value);
          return result.uri && result.uri !== post?.uri ? null : post;
        };
        const rootRecord = await read(rootAddress);
        if (!rootRecord || rootRecord.root) throw new ClubOperationRefusal('rejected', 'Reply root does not belong to this thread');
        if (parent !== root) {
          const target = await read(parentAddress);
          if (target?.root !== root) throw new ClubOperationRefusal('rejected', 'Reply target does not belong to this thread');
        }
      }
      const value = record.build({ topic, text: text.trim(), createdAt: new Date().toISOString(),
        ...(subject === undefined ? {} : { subject: subject.trim() }), ...(root === undefined ? {} : { root, parent }),
      });
      onWrite?.();
      const created = await space.create(value, { signal });
      if (postAddress(space.uri, created.uri)?.repo !== viewer) throw new Error('Club post returned an unexpected address');
      return created.uri;
    },
  };
}
