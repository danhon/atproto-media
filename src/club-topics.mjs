import { clubPath, neuromancerReleases } from './episode-events.mjs';

export const prePremiereTopics = [
  { kind: 'pre-premiere', key: 'kickoff', label: 'Introductions', path: `${clubPath}/kickoff` },
  { kind: 'pre-premiere', key: 'teaser', label: 'Teaser impressions', path: `${clubPath}/teaser` },
  { kind: 'pre-premiere', key: 'expectations', label: 'Expectations', path: `${clubPath}/expectations` },
];

export const clubEpisodeTopics = neuromancerReleases.map(({ date, number, slot, path }) => ({
  kind: 'episode', key: `episode-${slot}`, label: `Episode ${number}`, date, number, path,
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
