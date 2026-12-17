import { clubEpisodeTopics, prePremiereTopics } from './club-topics.mjs';
import { isActorDid, mediaCollections, parsePublicRecordUri } from './record-contract.mjs';
import { personalWatch } from './watch.mjs';

// The current app permits spoilers through this release slot. Keep an unresolved
// slot in the scope even when the catalog is cold or partially available.
export function neuromancerSpoilerRules(topicKey, verifiedEpisodes) {
  if (prePremiereTopics.some(topic => topic.key === topicKey)) {
    return { allowedEpisodes: [], allowedOtherMedia: [] };
  }
  const end = clubEpisodeTopics.findIndex(topic => topic.key === topicKey);
  if (end < 0) return undefined;
  return {
    allowedEpisodes: clubEpisodeTopics.slice(0, end + 1)
      .map(topic => verifiedEpisodes?.get(topic.episodeKey)?.uri ?? null),
    allowedOtherMedia: [],
  };
}

// Use the same check before rendering a Topic, preview or direct Reply. Rules
// come from the verified Topic, never from the link. Supply a watch client only
// under separate personal consent. Warning details are private to this reader.
export async function checkClubSpoilers({ viewer, canRead, rules, watchClient }) {
  const blocked = { state: 'blocked' };
  async function authorized() {
    try { return await canRead() === true; }
    catch { return false; }
  }
  if (!isActorDid(viewer) || !await authorized()) return blocked;

  const { allowedEpisodes, allowedOtherMedia } = rules ?? {};
  if (!Array.isArray(allowedEpisodes) || !Array.isArray(allowedOtherMedia)) {
    return { state: 'warn', unresolved: true };
  }
  const episodes = [...new Set(allowedEpisodes)];
  const resolved = episodes.filter(uri => parsePublicRecordUri(uri, mediaCollections.episode));
  const unresolved = resolved.length !== episodes.length;
  const marks = await Promise.all(resolved.map(async uri => {
    if (!watchClient) return undefined;
    try {
      return await personalWatch.get({ did: viewer }, { episode: { uri } }, watchClient);
    } catch {
      // Only a confirmed missing mark counts as unwatched.
      return undefined;
    }
  }));

  // Account, consent to participate or membership can change during a PDS read.
  if (watchClient && resolved.length && !await authorized()) return blocked;
  const unwatched = resolved.filter((uri, index) => marks[index] === false);
  const unknown = resolved.filter((uri, index) => typeof marks[index] !== 'boolean');
  if (unresolved || unwatched.length || unknown.length || allowedOtherMedia.length) {
    return { state: 'warn', unresolved, unwatched, unknown, otherMedia: allowedOtherMedia };
  }
  return { state: 'open' };
}
