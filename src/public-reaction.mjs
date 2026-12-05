import { createSafeFetch } from '@atproto-labs/fetch-node';
import { isStringFormat, l } from '@atproto/lex';
import replyLexicon from '../lexicons/reply.json' with { type: 'json' };
import { REPLY_COLLECTION } from './atproto.mjs';
import { mediaCollections, parsePublicRecordUri } from './record-contract.mjs';

const resolveUrl = 'https://slingshot.microcosm.blue/xrpc/com.bad-example.identity.resolveMiniDoc';
const permittedPublicFetch = createSafeFetch({
  allowHttp: false, allowIpHost: false, allowPrivateIps: false, allowCustomPort: false,
  timeout: 2500, responseMaxSize: 100_000,
});
const profileCollection = 'app.bsky.actor.profile';
const hiddenLabels = new Set(['!no-unauthenticated', '!hide', '!takedown', '!warn', 'porn', 'sexual', 'graphic-media', 'nudity']);
const replyDefinition = replyLexicon.defs.main;
const replyProperties = replyDefinition.record.properties;
const reactionText = l.string(replyProperties.text);
const reactionRecord = l.record(replyDefinition.key, REPLY_COLLECTION, l.object({
  episode: l.string(replyProperties.episode),
  text: reactionText,
  createdAt: l.string(replyProperties.createdAt),
}));

export function isPublicReactionText(text) {
  return reactionText.matches(text) && text.trim() !== '';
}

export function isPublicReaction(record, expectedEpisodeUri) {
  return reactionRecord.matches(record) && record.text.trim() !== ''
    && record.episode === expectedEpisodeUri
    && Boolean(parsePublicRecordUri(record.episode, mediaCollections.episode));
}

async function readPublicJson(fetchImpl, url, signal) {
  const response = await fetchImpl(url, { cache: 'no-store', credentials: 'omit', redirect: 'error', signal });
  if (!response.ok) return null;
  return response.json();
}

async function readPdsRecord(fetchImpl, origin, repo, collection, rkey, signal) {
  const params = new URLSearchParams({ repo, collection, rkey });
  const record = await readPublicJson(fetchImpl, `${origin}/xrpc/com.atproto.repo.getRecord?${params}`, signal);
  return record?.uri === `at://${repo}/${collection}/${rkey}` ? record.value : null;
}

function isPublicProfile(profile) {
  if (profile?.$type !== profileCollection) return false;
  const labels = profile.labels;
  if (labels === undefined) return true;
  return labels?.$type === 'com.atproto.label.defs#selfLabels' && Array.isArray(labels.values)
    && labels.values.every(label => typeof label?.val === 'string' && !hiddenLabels.has(label.val));
}

export async function readPublicReaction(entry, episode, publicFetch = fetch, pdsFetch = permittedPublicFetch) {
  const reference = parsePublicRecordUri(entry?.uri, REPLY_COLLECTION);
  if (!reference || reference.did !== entry.did || !parsePublicRecordUri(episode?.uri, mediaCollections.episode)) return null;
  const { did, rkey } = reference;
  const signal = AbortSignal.timeout(2500);

  try {
    const id = new URLSearchParams({ identifier: did });
    const identity = await readPublicJson(publicFetch, `${resolveUrl}?${id}`, signal);
    if (identity?.did !== did || typeof identity.pds !== 'string') return null;
    const pds = URL.parse(identity.pds);
    if (!pds || pds.protocol !== 'https:' || pds.port || pds.href !== `${pds.origin}/`) return null;

    const repo = new URLSearchParams({ did });
    const [status, profile, reaction] = await Promise.all([
      readPublicJson(pdsFetch, `${pds.origin}/xrpc/com.atproto.sync.getRepoStatus?${repo}`, signal),
      readPdsRecord(pdsFetch, pds.origin, did, profileCollection, 'self', signal),
      readPdsRecord(pdsFetch, pds.origin, did, REPLY_COLLECTION, rkey, signal),
    ]);
    if (status?.did !== did || status.active !== true || !isPublicProfile(profile) || !isPublicReaction(reaction, episode.uri)) return null;
    const author = isStringFormat(identity.handle, 'handle') ? identity.handle : did;
    return { key: entry.key, author, text: reaction.text, createdAt: reaction.createdAt };
  } catch {
    return null;
  }
}
