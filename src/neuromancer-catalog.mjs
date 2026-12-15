import { neuromancerReleases, neuromancerSource, neuromancerWatch } from './episode-events.mjs';
import { mediaCollections } from './record-contract.mjs';

const seriesKey = 'neuromancer';
const seasonKey = 'neuromancer-season-1';
const episodeKeys = new Set(neuromancerReleases.map(release => release.episodeKey));
export const isNeuromancerEpisode = episode => episodeKeys.has(episode?.key);

export function publishedNeuromancerEpisode(episode, verified) {
  const record = verified.get(episode.key);
  if (!record || record.uri !== episode.uri) return null;
  const { title, episodeNumber, airDate } = record.value;
  return { ...episode, title, episodeNumber, airDate };
}

// The share-path registry binds each original slot to an opaque record key.
// The calendar supplies provisional metadata only.
export const neuromancerCatalog = {
  series: [{ key: seriesKey, title: 'Neuromancer', sourceUrl: neuromancerSource, officialUrl: neuromancerWatch }],
  seasons: [{ key: seasonKey, seriesKey, title: 'Season 1', number: 1 }],
  episodes: neuromancerReleases.map(({ episodeKey, number, date }) => ({
    key: episodeKey, seriesKey, seasonKey, kind: 'episode', title: `Episode ${number}`, number,
    firstAired: date, sourceUrl: neuromancerSource,
  })),
};

// A candidate manifest is never evidence of publication. Check the exact
// publisher and both parents in the same public catalog snapshot.
export function verifiedNeuromancerEpisodes(did, snapshot) {
  const verified = new Map();
  if (!did || snapshot?.did !== did) return verified;
  const seriesUri = `at://${did}/${mediaCollections.series}/${seriesKey}`;
  const seasonUri = `at://${did}/${mediaCollections.season}/${seasonKey}`;
  const records = new Map(snapshot.records.map(record => [record.uri, record]));
  const season = records.get(seasonUri);
  if (records.get(seriesUri)?.kind !== 'series' || season?.kind !== 'season'
    || season.value?.seriesUri !== seriesUri || season.value.number !== 1) return verified;
  for (const { episodeKey } of neuromancerReleases) {
    const record = records.get(`at://${did}/${mediaCollections.episode}/${episodeKey}`);
    if (record?.kind === 'episode' && record.value?.seriesUri === seriesUri && record.value.seasonUri === seasonUri) {
      verified.set(episodeKey, record);
    }
  }
  return verified;
}
