import { clubPath, neuromancerReleases } from './episode-events.mjs';
import { episodeSharePath } from './episode-share-paths.mjs';

// URLs and forms keep their original keys. Older clients can still write flat
// messages on those keys, so new threads use a distinct clubpost.topic value.
export const prePremiereTopics = [
  { kind: 'pre-premiere', key: 'kickoff', threadedKey: 'kickoff-v2', label: 'Introductions', path: `${clubPath}/kickoff` },
  { kind: 'pre-premiere', key: 'teaser', threadedKey: 'teaser-v2', label: 'Teaser impressions', path: `${clubPath}/teaser` },
  { kind: 'pre-premiere', key: 'expectations', threadedKey: 'expectations-v2', label: 'Expectations', path: `${clubPath}/expectations` },
];

export const clubEpisodeTopics = neuromancerReleases.map(({ date, number, slot, path, episodeKey }) => ({
  kind: 'episode', key: `episode-${slot}`, label: `Episode ${number}`, date, number, path, episodeKey,
}));
const topics = [...prePremiereTopics, ...clubEpisodeTopics];

function atClub(topic, root) {
  if (!topic || root === clubPath) return topic;
  return { ...topic, path: root + topic.path.slice(clubPath.length) };
}

export const clubTopic = (key, root = clubPath) => atClub(topics.find(topic => topic.key === key), root);
export function clubTopicAt(path, root = clubPath) {
  if (!path.startsWith(root + '/')) return undefined;
  return atClub(topics.find(topic => topic.path === clubPath + path.slice(root.length)), root);
}
export const isEpisodeTopic = topic => topic?.kind === 'episode';
export const supportsThreads = topic => isEpisodeTopic(topic) || Boolean(topic?.threadedKey);

export function bindEpisodeTopic(topic, verifiedEpisodes, mediaOrigin) {
  const episode = verifiedEpisodes.get(topic.episodeKey);
  if (!episode) return { ...topic, episodeUri: null };
  const episodePage = new URL(episodeSharePath({ key: topic.episodeKey }), mediaOrigin).href;
  return { ...topic, episodeUri: episode.uri, episodePage, label: episode.value.title, number: episode.value.episodeNumber ?? topic.number };
}
