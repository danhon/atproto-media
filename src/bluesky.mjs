import { isActorDid, resolveEpisodeLink } from './media.mjs';

const appView = 'https://public.api.bsky.app';
const handlePattern = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
const recordKeyPattern = /^[a-zA-Z0-9_~.:-]{1,512}$/;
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
  if (!recordKeyPattern.test(rkey) || rkey === '.' || rkey === '..') return null;
  return { actor, rkey };
}

function isPostUri(uri) {
  if (typeof uri !== 'string') return false;
  const match = /^at:\/\/([^/]+)\/app\.bsky\.feed\.post\/([^/]+)$/.exec(uri);
  return Boolean(match && isActorDid(match[1]) && recordKeyPattern.test(match[2]) && !['.', '..'].includes(match[2]));
}

async function readAppView(method, params, fetchImpl, signal) {
  const url = new URL(`/xrpc/${method}`, appView);
  url.search = new URLSearchParams(params);
  const response = await fetchImpl(url, { cache: 'no-store', credentials: 'omit', redirect: 'error', signal });
  return response.ok ? response.json() : null;
}

function hasRestrictedLabel(labels) {
  return Array.isArray(labels) && labels.some((label) => !label?.neg && restrictedLabels.has(label?.val));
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
    if (!profile || !isActorDid(profile.did) || typeof profile.handle !== 'string' || !handlePattern.test(profile.handle)) {
      return { status: 'unavailable' };
    }
    if (actor !== profile.did && actor.toLowerCase() !== profile.handle.toLowerCase()) return { status: 'unavailable' };
    if (!Array.isArray(profile.labels) || hasRestrictedLabel(profile.labels)) return { status: 'unavailable' };

    const uri = `at://${profile.did}/app.bsky.feed.post/${rkey}`;
    const response = await readAppView('app.bsky.feed.getPosts', { uris: uri }, fetchImpl, signal);
    const post = Array.isArray(response?.posts) ? response.posts.find((entry) => entry?.uri === uri) : null;
    if (!post || post.author?.did !== profile.did || hasRestrictedLabel(post.author.labels) || hasRestrictedLabel(post.labels)) {
      return { status: 'unavailable' };
    }

    const record = post.record;
    if (record?.$type !== 'app.bsky.feed.post' || typeof record.text !== 'string' || !Number.isFinite(Date.parse(record.createdAt))) {
      return { status: 'unavailable' };
    }
    const isReply = record.reply !== undefined;
    const rootUri = isReply ? record.reply?.root?.uri : uri;
    if (!isPostUri(rootUri) || (isReply && !isPostUri(record.reply?.parent?.uri))) return { status: 'unavailable' };

    const matchedLinks = episodeLinks(record, media);
    if (matchedLinks.length === 0) return { status: 'unrelated' };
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
        rootUri,
        isReply,
        matchedLinks,
      },
    };
  } catch {
    return { status: 'unavailable' };
  }
}
