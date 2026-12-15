import { firstPartyMapping, mappingTargets, matchMappingClaims, normalizeEpisodeLink } from './mappings.mjs';
import { isNeuromancerEpisode, publishedNeuromancerEpisode, verifiedNeuromancerEpisodes } from './neuromancer-catalog.mjs';

const targetUnavailable = { status: 'mapping-target-unavailable' };

export function createEpisodeDiscovery({ origin, catalogDid, bySubject, resolveFirstParty, episodeCatalog,
  mappingDirectory, mappingPublisherDids }) {
  const fixtureClaims = [...bySubject.values()].flatMap(({ episode, mappings }) =>
    !mappingPublisherDids.includes(catalogDid) || episode.kind ? mappings : []);
  const trustedPublishers = [catalogDid ?? null, ...mappingPublisherDids];

  async function readMappings() {
    const snapshot = mappingDirectory ? await mappingDirectory.current() : { available: true, claims: [] };
    const claims = snapshot.available ? [...fixtureClaims, ...snapshot.claims].flatMap(claim => {
      if (URL.parse(claim.url)?.origin === origin) return [];
      const episode = bySubject.get(claim.episodeUri)?.episode;
      return [episode ? { ...claim, episodeId: episode.id } : claim];
    }) : [];
    return { available: snapshot.available, claims, trustedPublishers, loopbackOrigin: origin };
  }

  async function readPublication() {
    if (!episodeCatalog) return episode => isNeuromancerEpisode(episode) ? null : episode;
    const snapshot = await episodeCatalog.current();
    const records = snapshot && snapshot.did === catalogDid ? snapshot.records : [];
    const verified = verifiedNeuromancerEpisodes(catalogDid, snapshot);
    const episodeUris = new Set(records.filter(record => record.kind === 'episode').map(record => record.uri));
    return episode => {
      if (!episodeUris.has(episode.uri)) return null;
      if (!isNeuromancerEpisode(episode)) return episode;
      return publishedNeuromancerEpisode(episode, verified);
    };
  }

  function reference(input) {
    if (typeof input !== 'string' || !input) return { status: 'unresolved' };
    const episode = resolveFirstParty(input);
    if (episode) return { status: 'matched', episode, mapping: firstPartyMapping(episode, origin) };
    if (URL.parse(input)?.origin === origin || !normalizeEpisodeLink(input, origin)) return { status: 'unresolved' };
    return { external: input };
  }

  function matchExternal(input, snapshot) {
    if (!snapshot.available) return { status: 'mapping-evidence-unavailable' };
    const claims = matchMappingClaims(input, snapshot);
    if (mappingTargets(claims).size > 1) return { status: 'ambiguous' };
    const [mapping] = claims;
    if (!mapping) return { status: 'unresolved' };
    const episode = bySubject.get(mapping.episodeUri ?? mapping.episodeId)?.episode;
    return episode ? { status: 'matched', mapping, episode } : targetUnavailable;
  }

  function confirm(result, publishedEpisode) {
    if (result.status !== 'matched') return result;
    const episode = publishedEpisode(result.episode);
    return episode ? { ...result, episode } : targetUnavailable;
  }

  return {
    async resolve(input) {
      const candidate = reference(input);
      const result = candidate.external ? matchExternal(candidate.external, await readMappings()) : candidate;
      return result.status === 'matched' ? confirm(result, await readPublication()) : result;
    },
    async forEpisode(base) {
      const [mappings, publishedEpisode] = await Promise.all([readMappings(), readPublication()]);
      const current = publishedEpisode(base.episode);
      const episodeAvailable = Boolean(current);
      const subject = base.episode.uri ?? base.episode.id;
      const claims = episodeAvailable
        ? [...mappings.claims.filter(claim => (claim.episodeUri ?? claim.episodeId) === subject), firstPartyMapping(base.episode, origin)]
        : [];
      return {
        ...base, episode: current ?? base.episode, episodeAvailable, mappings: claims,
        resolveLink(input) {
          const candidate = reference(input);
          const result = confirm(candidate.external ? matchExternal(candidate.external, mappings) : candidate, publishedEpisode);
          if (result.status !== 'matched' || (result.episode.uri ?? result.episode.id) !== subject) return null;
          return { episode: result.episode, mapping: result.mapping };
        },
      };
    },
  };
}
