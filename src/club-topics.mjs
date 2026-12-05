import { clubPath, neuromancerReleases } from './episode-events.mjs';

export const prePremiereTopics = [
  { key: 'kickoff', label: 'Introductions', path: `${clubPath}/kickoff`,
    prompt: 'What brought you to the club? Is the show your first encounter with Neuromancer?' },
  { key: 'teaser', label: 'Teaser impressions', path: `${clubPath}/teaser`,
    prompt: 'Which image, sound, or detail from the teaser stayed with you?' },
  { key: 'expectations', label: 'Expectations', path: `${clubPath}/expectations`,
    prompt: 'What do you hope the series captures about cyberpunk?' },
];

const episodePrompts = [
  'What detail tells you the most about the world we’ve just entered?',
  'Whose choices are you most curious about after this episode?',
  'What did the show make you notice about who has power?',
  'Where did the show let an image or a sound do the work of dialogue?',
  'Which relationship has changed most in your eyes so far?',
  'What technology feels closest to something we already live with?',
  'Which small detail would you look for on a second watch?',
  'What are you still wondering about, based only on what we’ve seen?',
  'Which choice made you reconsider an earlier episode?',
  'What would you say about the season to a friend who hasn’t seen it?',
];

export const clubEpisodeTopics = neuromancerReleases.map(({ date, number, path }) => ({
  key: `episode-${number}`, label: `Episode ${number}`, date, number, path, prompt: episodePrompts[number - 1],
}));
const topics = [...prePremiereTopics, ...clubEpisodeTopics];
export const clubTopic = key => topics.find(topic => topic.key === key);
export const clubTopicAt = path => topics.find(topic => topic.path === path);
