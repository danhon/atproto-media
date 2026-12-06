import { readFileSync } from 'node:fs';
import { isStringFormat, l } from '@atproto/lex';
import { isCalendarDate, mediaCollections, parsePublicRecordUri } from './record-contract.mjs';

export const eventCollection = 'community.lexicon.calendar.event';
export const clubPath = '/clubs/neuromancer';
const { createdAt, neuromancer, catalog } = JSON.parse(readFileSync(new URL('../data/episode-events.json', import.meta.url), 'utf8'));
export const neuromancerSource = neuromancer.sourceUrl;
export const neuromancerWatch = neuromancer.watchUrl;
export const neuromancerReleases = neuromancer.releases.map(({ number, ...release }) => ({
  ...release, number, path: `${clubPath}/episodes/${number}`, kind: 'availability', premiere: true, name: `Neuromancer — Episode ${number}`,
  provider: neuromancer.provider, sourceUrl: neuromancerSource, watchUrl: neuromancerWatch, region: 'global',
}));

// The fields this publisher emits from the community calendar.event schema.
const link = l.object({ uri: l.string({ format: 'uri' }), name: l.string() });
const timed = l.string({ format: 'datetime' });
const easternOffset = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', timeZoneName: 'longOffset' });
const calendarEvent = l.record('tid', eventCollection, l.object({
  createdAt: timed, name: l.string(), description: l.string(), startsAt: l.optional(timed), endsAt: l.optional(timed),
  status: l.string(), mode: l.optional(l.string()), uris: l.array(link), rsvpExpected: l.boolean(),
}));

function eventView(release, { origin, catalogDid, episode, series }) {
  const { rkey, kind, date, endsAt, provider, region, sourceUrl, watchUrl, timeSourceUrl } = release;
  const episodePage = new URL(episode?.path ?? release.path, origin).href;
  const episodeUri = parsePublicRecordUri(episode?.uri, mediaCollections.episode) ? episode.uri : null;
  const location = { GB: 'United Kingdom', US: 'United States', global: 'global release' }[region];
  const inferred = kind === 'availability' && release.premiere === true && !release.startsAt;
  if (inferred && !isCalendarDate(date)) throw new Error(`A streaming premiere needs a release day at ${rkey}`);
  // In New York, 04:00 UTC is at or just before midnight, before the 02:00 clock change.
  const offset = inferred ? easternOffset.formatToParts(new Date(`${date}T04:00:00Z`))
    .find(part => part.type === 'timeZoneName').value.slice(3) : null;
  const startsAt = release.startsAt ?? (inferred ? `${date}T00:00:00${offset}` : undefined);
  if (!isCalendarDate(date) || !isStringFormat(rkey, 'tid') || !location || !['availability', 'broadcast'].includes(kind)
    || (startsAt && !startsAt.startsWith(date)) || (startsAt && endsAt && Date.parse(endsAt) < Date.parse(startsAt))) {
    throw new Error(`Invalid calendar source at ${rkey}`);
  }
  const subjectName = release.name ?? `${series.title} — ${episode.title}`;
  const timingNote = inferred ? ' Inferred start for calendar apps: midnight US Eastern time. The provider announced a date only.'
    : startsAt ? '' : ' Release time unspecified.';
  const record = calendarEvent.build({
    createdAt: release.createdAt ?? createdAt,
    name: `${subjectName} · ${provider} ${kind === 'broadcast' ? 'broadcast' : 'release'}`,
    description: kind === 'broadcast' ? `Scheduled television broadcast on ${provider} in the ${location}.`
      : `Announced ${provider} streaming release on ${date} (${location}).${timingNote}`,
    ...(startsAt ? { startsAt } : {}),
    ...(endsAt ? { endsAt } : {}),
    ...(kind === 'availability' ? { mode: `${eventCollection}#virtual` } : {}),
    status: `${eventCollection}#scheduled`,
    rsvpExpected: false,
    uris: [
      { name: 'Episode page', uri: episodePage },
      ...(episodeUri ? [{ name: 'Catalog episode', uri: episodeUri }] : []),
      { name: 'Release source', uri: sourceUrl },
      ...(timeSourceUrl ? [{ name: 'Start time source', uri: timeSourceUrl }] : []),
      ...(watchUrl ? [{ name: `${provider} show page`, uri: watchUrl }] : []),
    ],
  });
  if (!calendarEvent.matches(record)) throw new Error(`Invalid calendar record at ${rkey}`);
  return {
    uri: catalogDid ? `at://${catalogDid}/${eventCollection}/${rkey}` : null,
    ...(catalogDid ? { smokeSignalUrl: `https://smokesignal.events/${catalogDid}/${rkey}` } : {}),
    ...(catalogDid && startsAt ? { atmoRsvpUrl: `https://atmo.rsvp/p/${catalogDid}/e/${rkey}` } : {}),
    episodeUri, episodePage, kind, provider, region, date, sourceUrl,
    startTimeBasis: inferred ? 'inferred' : startsAt ? 'reported' : 'unknown',
    record,
  };
}

export function clubEpisodeEvents(options) {
  return neuromancerReleases.filter(release => release.date != null).map(release => eventView(release, options));
}

export function catalogEpisodeEvents({ episode, series }, options) {
  return catalog.filter(event => event.episodeId === episode.id).map(event => eventView(event, { ...options, episode, series }));
}

export function buildEpisodeEventRecords({ origin, catalogDid, mediaByEpisodeId }) {
  const eventRows = catalog.map(row => {
    const media = mediaByEpisodeId(row.episodeId);
    if (!media?.episode.uri) throw new Error(`Missing catalog episode for event ${row.rkey}`);
    return eventView(row, { origin, catalogDid, episode: media.episode, series: media.series });
  });
  return [...eventRows, ...clubEpisodeEvents({ origin, catalogDid })].map(({ uri, record }) => ({
    collection: eventCollection, rkey: parsePublicRecordUri(uri, eventCollection).rkey, record,
  }));
}
