import { isStringFormat } from '@atproto/lex';
import { resolveEpisodeLink } from './media.mjs';
import { isActorDid, parsePublicRecordUri } from './record-contract.mjs';

const appView = 'https://public.api.bsky.app';
export const blueskyAvatarSource = 'https://cdn.bsky.app/img/avatar/plain/';
const postCollection = 'app.bsky.feed.post';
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
    if (!isPublicProfile(profile, profile?.handle)) continue;
    const handle = profile.handle.toLowerCase();
    if (handle === 'handle.invalid' || matches.has(handle)) continue;
    const displayName = typeof profile.displayName === 'string' ? profile.displayName.trim().slice(0, 128) : '';
    const avatar = publicAvatar(profile.avatar, profile.did);
    matches.set(handle, avatar ? { handle, displayName, avatar } : { handle, displayName });
  }
  return [...matches.values()];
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
