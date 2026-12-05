import { clubPath, neuromancerReleases } from './episode-events.mjs';

export const prePremiereTopics = [
  { key: 'kickoff', label: 'Introductions', path: `${clubPath}/kickoff` },
  { key: 'teaser', label: 'Teaser impressions', path: `${clubPath}/teaser` },
  { key: 'expectations', label: 'Expectations', path: `${clubPath}/expectations` },
];

export const clubEpisodeTopics = neuromancerReleases.map(({ date, number, path }) => ({
  key: `episode-${number}`, label: `Episode ${number}`, date, number, path,
}));
const topics = [...prePremiereTopics, ...clubEpisodeTopics];
export const clubTopic = key => topics.find(topic => topic.key === key);
export const clubTopicAt = path => topics.find(topic => topic.path === path);
