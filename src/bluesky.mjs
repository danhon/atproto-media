import { isStringFormat } from '@atproto/lex';
import { resolveEpisodeLink } from './media.mjs';
import { isActorDid, parsePublicRecordUri } from './record-contract.mjs';

const appView = 'https://public.api.bsky.app';
export const blueskyAvatarSource = 'https://cdn.bsky.app/img/avatar/plain/';
const postCollection = 'app.bsky.feed.post';
const listCollection = 'app.bsky.graph.list';
const starterPackCollection = 'app.bsky.graph.starterpack';
const invitationListPurposes = new Set(['app.bsky.graph.defs#curatelist', 'app.bsky.graph.defs#referencelist']);
const handlePattern = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
const restrictedLabels = new Set(['!no-unauthenticated', '!hide', '!takedown', '!warn', 'porn', 'sexual', 'graphic-media', 'nudity']);

function postIdentifier(input) {
  if (typeof input !== 'string' || input.length > 2048) return null;
  let url;
  try {
    url = new URL(input);
  } catch {
    return null;
  }
  if (url.origin !== 'https://bsky.app' || url.username || url.password) return null;
  const match = /^\/profile\/([^/]+)\/post\/([^/]+)\/?$/.exec(url.pathname);
  if (!match) return null;
  const [, actor, rkey] = match;
  if (!isActorDid(actor) && !handlePattern.test(actor)) return null;
  if (!isStringFormat(rkey, 'record-key')) return null;
  return { actor, rkey };
}

async function readAppView(method, params, fetchImpl, signal) {
  const url = new URL(`/xrpc/${method}`, appView);
  url.search = new URLSearchParams(params);
  const response = await fetchImpl(url, { cache: 'no-store', credentials: 'omit', redirect: 'error', signal });
  return response.ok ? response.json() : null;
}

function hasPublicLabels(labels) {
  return Array.isArray(labels) && labels.every(label => typeof label?.val === 'string'
    && (label.neg === true || !restrictedLabels.has(label.val)));
}

function isPublicProfile(profile, actor) {
  return isActorDid(profile?.did) && typeof profile.handle === 'string' && handlePattern.test(profile.handle)
    && (actor === profile.did || actor.toLowerCase() === profile.handle.toLowerCase())
    && hasPublicLabels(profile.labels);
}

function publicAvatar(source, did) {
  if (typeof source !== 'string' || source.length > 2048 || !source.startsWith(blueskyAvatarSource)) return undefined;
  const parts = /^([^/]+)\/([^/@]+)(?:@(?:jpeg|png|webp|avif))?$/.exec(source.slice(blueskyAvatarSource.length));
  if (parts?.[1] !== did || !isStringFormat(parts[2], 'cid')) return undefined;
  return source;
}

function publicActor(profile) {
  if (!isPublicProfile(profile, profile?.handle) || profile.handle.toLowerCase() === 'handle.invalid') return null;
  const { did } = profile;
  const handle = profile.handle.toLowerCase();
  const displayName = typeof profile.displayName === 'string' ? profile.displayName.trim().slice(0, 128) : '';
  const avatar = publicAvatar(profile.avatar, did);
  return { did, handle, displayName, ...(avatar && { avatar }) };
}

export async function readBlueskyProfile(did, { fetchImpl = fetch, signal = AbortSignal.timeout(2500) } = {}) {
  if (!isActorDid(did)) return null;
  const profile = await readAppView('app.bsky.actor.getProfile', { actor: did }, fetchImpl, signal);
  if (!isPublicProfile(profile, did)) return null;
  return {
    handle: profile.handle,
    displayName: typeof profile.displayName === 'string' ? profile.displayName.trim().slice(0, 96) : '',
    description: typeof profile.description === 'string' ? profile.description.trim().slice(0, 384) : '',
    avatar: publicAvatar(profile.avatar, did),
  };
}

export async function searchBlueskyActors(input, { fetchImpl = fetch, signal = AbortSignal.timeout(3500) } = {}) {
  const q = (input ?? '').trim().replace(/^@/, '').trim();
  if (q.length < 2 || q.length > 253 || /^did:/i.test(q) || /[\p{Cc}]/u.test(q)) return [];
  const result = await readAppView('app.bsky.actor.searchActorsTypeahead', { q, limit: '8' }, fetchImpl, signal);
  if (!Array.isArray(result?.actors)) throw new Error('Bluesky account search is unavailable');
  const matches = new Map();
  for (const profile of result.actors.slice(0, 8)) {
    const actor = publicActor(profile);
    if (!actor || matches.has(actor.handle)) continue;
    const { did, ...suggestion } = actor;
    matches.set(suggestion.handle, suggestion);
  }
  return [...matches.values()];
}

export async function readBlueskyFollowing(did, { query = '', cursor = '', fetchImpl = fetch, signal = AbortSignal.timeout(6500) } = {}) {
  const actors = new Map();
  const q = query.trim().replace(/^@/, '').toLowerCase();
  if (!isActorDid(did) || q.length > 253 || /[\p{Cc}]/u.test(q) || cursor.length > 2048) return { status: 'invalid' };
  const seen = new Set([cursor]);
  for (let page = 0; page < (q ? 3 : 1); page++) {
    const response = await readAppView('app.bsky.graph.getFollows', { actor: did, limit: '50', ...(cursor && { cursor }) }, fetchImpl, signal);
    if (!isPublicProfile(response?.subject, did) || !Array.isArray(response.follows) || response.follows.length > 50) {
      return { status: 'unavailable' };
    }
    for (const profile of response.follows) {
      const actor = publicActor(profile);
      if (actor && (actor.handle.includes(q) || actor.displayName.toLowerCase().includes(q))) actors.set(actor.did, actor);
    }
    cursor = response.cursor;
    if (!cursor) break;
    if (typeof cursor !== 'string' || cursor.length > 2048 || seen.has(cursor)) return { status: 'unavailable' };
    seen.add(cursor);
    if (actors.size >= 20) break;
  }
  return { status: 'ready', source: 'following', actors: [...actors.values()], ...(cursor && { cursor }) };
}

function inviteSourceAddress(input) {
  if (typeof input !== 'string' || input.length > 2048 || /[\\\p{Cc}]/u.test(input)) return null;
  let url;
  try { url = new URL(input); } catch { return null; }
  if (url.username || url.password) return null;
  if (url.origin === 'https://go.bsky.app') {
    const code = /^\/([a-zA-Z0-9]{1,32})\/?$/.exec(url.pathname);
    return code ? { code: code[1] } : null;
  }
  if (url.origin !== 'https://bsky.app') return null;
  const short = /^\/starter-pack-short\/([a-zA-Z0-9]{1,32})\/?$/.exec(url.pathname);
  if (short) return { code: short[1] };
  const list = /^\/profile\/([^/]+)\/lists\/([^/]+)\/?$/.exec(url.pathname);
  const pack = /^\/(?:starter-pack|start)\/([^/]+)\/([^/]+)\/?$/.exec(url.pathname);
  if (!list && !pack) return null;
  const [, actor, key] = list ?? pack;
  if ((!isActorDid(actor) && !handlePattern.test(actor)) || !isStringFormat(key, 'record-key')) return null;
  return { actor: isActorDid(actor) ? actor : actor.toLowerCase(), key, kind: list ? 'list' : 'starter-pack' };
}

export async function readBlueskyInviteSource(input, { resolveDid, fetchImpl = fetch, signal = AbortSignal.timeout(9000) }) {
  let address = inviteSourceAddress(input);
  if (!address) return { status: 'invalid' };
  if (address.code) {
    const shortUrl = new URL('/' + address.code, 'https://go.bsky.app');
    const response = await fetchImpl(shortUrl, { cache: 'no-store', credentials: 'omit', redirect: 'error', signal,
      headers: { Accept: 'application/json' } });
    address = response.ok && inviteSourceAddress((await response.json()).url);
    if (address?.kind !== 'starter-pack') return { status: 'unavailable' };
  }
  const { actor, key, kind } = address;
  const did = isActorDid(actor) ? actor : await resolveDid(actor, signal);
  if (!isActorDid(did)) return { status: 'unavailable' };
  let listUri = `at://${did}/${listCollection}/${key}`;
  let packName;
  if (kind === 'starter-pack') {
    const uri = `at://${did}/${starterPackCollection}/${key}`;
    const pack = (await readAppView('app.bsky.graph.getStarterPack', { starterPack: uri }, fetchImpl, signal))?.starterPack;
    if (pack?.uri !== uri || parsePublicRecordUri(pack.record?.list, listCollection)?.did !== did
      || !isPublicProfile(pack.creator, did) || !hasPublicLabels(pack.labels ?? [])) return { status: 'unavailable' };
    listUri = pack.record.list;
    packName = pack.record.name;
  }
  const actors = new Map();
  const cursors = new Set();
  let cursor;
  let count = 0;
  let listName;
  for (let page = 0; page < 5; page++) {
    const response = await readAppView('app.bsky.graph.getList',
      { list: listUri, limit: '100', ...(cursor && { cursor }) }, fetchImpl, signal);
    const list = response?.list;
    // Moderation lists describe accounts to mute or block. Starter packs may use reference lists.
    if (list?.uri !== listUri || !isPublicProfile(list.creator, did) || !hasPublicLabels(list.labels ?? []) || !invitationListPurposes.has(list.purpose)
      || !Array.isArray(response.items) || response.items.length > 100) return { status: 'unavailable' };
    listName ??= list.name;
    for (const item of response.items) {
      const profile = publicActor(item?.subject);
      count++;
      if (profile) actors.set(profile.did, profile);
    }
    cursor = response.cursor;
    if (!cursor) break;
    if (typeof cursor !== 'string' || cursor.length > 2048 || cursors.has(cursor)) return { status: 'unavailable' };
    cursors.add(cursor);
  }
  const label = packName ?? listName;
  return { status: 'ready', source: kind, label: typeof label === 'string' ? label.trim().slice(0, 128) : '',
    actors: [...actors.values()], skipped: count - actors.size, partial: Boolean(cursor) };
}

async function readPublicPost(uri, did, fetchImpl, signal) {
  const response = await readAppView('app.bsky.feed.getPosts', { uris: uri }, fetchImpl, signal);
  const post = Array.isArray(response?.posts) ? response.posts.find(entry => entry?.uri === uri) : null;
  if (post?.author?.did !== did || !hasPublicLabels(post.author.labels === undefined ? [] : post.author.labels)
    || !hasPublicLabels(post.labels === undefined ? [] : post.labels)) return null;
  const record = post.record;
  if (record?.$type !== postCollection || typeof record.text !== 'string'
    || typeof record.createdAt !== 'string' || !Number.isFinite(Date.parse(record.createdAt))) return null;
  return record;
}

async function isPublicThreadRoot(uri, did, author, fetchImpl, signal) {
  const [profile, record] = await Promise.all([
    author.did === did ? author : readAppView('app.bsky.actor.getProfile', { actor: did }, fetchImpl, signal),
    readPublicPost(uri, did, fetchImpl, signal),
  ]);
  return isPublicProfile(profile, did) && record !== null && record.reply === undefined;
}

function episodeLinks(record, media) {
  const candidates = [];
  for (const facet of Array.isArray(record.facets) ? record.facets : []) {
    for (const feature of Array.isArray(facet?.features) ? facet.features : []) {
      if (feature?.$type === 'app.bsky.richtext.facet#link') candidates.push(feature.uri);
    }
  }

  const embed = record.embed?.$type === 'app.bsky.embed.recordWithMedia' ? record.embed.media : record.embed;
  if (embed?.$type === 'app.bsky.embed.external') candidates.push(embed.external?.uri);

  return [...new Set(candidates.filter((url) => resolveEpisodeLink(url, media)))];
}

export async function inspectBlueskyPost(input, { media, fetchImpl = fetch, signal = AbortSignal.timeout(6000) } = {}) {
  const identifier = postIdentifier(input);
  if (!identifier) return { status: 'invalid' };
  if (!media) return { status: 'unavailable' };

  // The fixed public AppView never receives the visitor's session. Recheck the profile and post on each lookup.
  try {
    const { actor, rkey } = identifier;
    const profile = await readAppView('app.bsky.actor.getProfile', { actor }, fetchImpl, signal);
    if (!isPublicProfile(profile, actor)) return { status: 'unavailable' };
    const uri = `at://${profile.did}/${postCollection}/${rkey}`;
    const record = await readPublicPost(uri, profile.did, fetchImpl, signal);
    if (!record) return { status: 'unavailable' };

    const isReply = record.reply !== undefined;
    const rootUri = isReply ? record.reply?.root?.uri : uri;
    const root = parsePublicRecordUri(rootUri, postCollection);
    if (!root || (isReply && !parsePublicRecordUri(record.reply?.parent?.uri, postCollection))) return { status: 'unavailable' };

    const matchedLinks = episodeLinks(record, media);
    if (matchedLinks.length === 0) return { status: 'unrelated' };
    const showRoot = !isReply || await isPublicThreadRoot(rootUri, root.did, profile, fetchImpl, signal).catch(() => false);
    return {
      status: 'eligible',
      post: {
        uri,
        url: `https://bsky.app/profile/${profile.did}/post/${rkey}`,
        text: record.text,
        author: `@${profile.handle}`,
        authorDid: profile.did,
        authorHandle: profile.handle,
        createdAt: record.createdAt,
        ...(showRoot ? { rootUri, rootUrl: `https://bsky.app/profile/${root.did}/post/${root.rkey}` } : {}),
        isReply,
        matchedLinks,
      },
    };
  } catch {
    return { status: 'unavailable' };
  }
}
