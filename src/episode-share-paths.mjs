import { readFileSync } from 'node:fs';

const sharePaths = new Map(Object.entries(JSON.parse(readFileSync(new URL('../data/episode-share-paths.json', import.meta.url), 'utf8'))));
const shareKeys = new Map([...sharePaths].map(([key, path]) => [path, key]));
if (shareKeys.size !== sharePaths.size || [...shareKeys.keys()].some(path => !/^\/shows\/[a-z0-9-]+\/episodes\/[a-z0-9-]+$/.test(path))) {
  throw new Error('Duplicate or invalid canonical episode share path');
}

export const episodeKeyAt = path => shareKeys.get(path);
export const episodeSharePath = episode => sharePaths.get(episode.key) ?? episode.path;
