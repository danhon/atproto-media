import { readFileSync } from 'node:fs';

const inventory = JSON.parse(readFileSync(new URL('../data/doctor-who/bbc-pids.json', import.meta.url), 'utf8'));
const labels = {
  brand: 'BBC programme',
  series: 'BBC series',
  season: 'BBC season',
  story: 'BBC story',
  episode: 'BBC episode',
  clip: 'BBC short',
};
const collections = { series: 'series', season: 'seasons', story: 'stories', episode: 'episodes' };

export function bbcProgrammeLinks(kind, key) {
  const records = inventory[collections[kind]];
  if (!records || !Object.hasOwn(records, key)) return [];
  return records[key].map(({ pid, kind, sourceUrl }) => {
    const evidence = URL.parse(sourceUrl);
    if (!/^[a-z0-9]{8}$/.test(pid) || !Object.hasOwn(labels, kind)
      || evidence?.protocol !== 'https:' || evidence.username || evidence.password) {
      throw new TypeError(`Invalid BBC programme evidence for ${key}`);
    }
    return { pid, kind, sourceUrl, label: `${labels[kind]} (${pid})`, url: `https://www.bbc.co.uk/programmes/${pid}` };
  });
}

export const bbcEpisodeKeys = Object.freeze(Object.keys(inventory.episodes));
