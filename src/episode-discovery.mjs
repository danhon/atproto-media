import { firstPartyMapping, mappingTargets, matchMappingClaims, normalizeEpisodeLink } from './mappings.mjs';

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
    if (!episodeCatalog) return () => true;
    const snapshot = await episodeCatalog.current();
    const records = snapshot && snapshot.did === catalogDid ? snapshot.records : [];
    const episodeUris = new Set(records.filter(record => record.kind === 'episode').map(record => record.uri));
    return episode => episodeUris.has(episode.uri);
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

  function confirm(result, isPublished) {
    return result.status === 'matched' && !isPublished(result.episode) ? targetUnavailable : result;
  }

  return {
    async resolve(input) {
      const candidate = reference(input);
      const result = candidate.external ? matchExternal(candidate.external, await readMappings()) : candidate;
      return result.status === 'matched' ? confirm(result, await readPublication()) : result;
    },
    async forEpisode(base) {
      const [mappings, isPublished] = await Promise.all([readMappings(), readPublication()]);
      const episodeAvailable = isPublished(base.episode);
      const subject = base.episode.uri ?? base.episode.id;
      const claims = episodeAvailable
        ? [...mappings.claims.filter(claim => (claim.episodeUri ?? claim.episodeId) === subject), firstPartyMapping(base.episode, origin)]
        : [];
      return {
        ...base, episodeAvailable, mappings: claims,
        resolveLink(input) {
          const candidate = reference(input);
          const result = confirm(candidate.external ? matchExternal(candidate.external, mappings) : candidate, isPublished);
          if (result.status !== 'matched' || (result.episode.uri ?? result.episode.id) !== subject) return null;
          return { episode: result.episode, mapping: result.mapping };
        },
      };
    },
  };
}
