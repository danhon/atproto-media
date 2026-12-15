import { mediaCollections, parsePublicRecordUri } from './record-contract.mjs';

export function firstPartyMapping(episode, origin) {
  return {
    source: 'episode-page', externalId: episode.id, url: new URL(episode.path, origin).href,
    episodeId: episode.id, episodeUri: episode.uri,
    publisherDid: parsePublicRecordUri(episode.uri, mediaCollections.episode)?.did ?? null,
  };
}

export function normalizeEpisodeLink(input, loopbackOrigin) {
  if (typeof input !== 'string' || input.length > 2048) return null;
  let url;
  try { url = new URL(input); } catch { return null; }
  if (url.username || url.password) return null;
  const loopback = url.protocol === 'http:' && url.origin === loopbackOrigin && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !loopback) return null;

  const slug = /^\/episodes\/([a-z0-9-]+)\/?$/.exec(url.pathname)?.[1];
  if (slug && (!url.port || loopback)) return { source: 'episode-page', externalId: slug, key: `episode-page:${url.origin}/episodes/${slug}` };
  if (url.port) return null;

  let source;
  let externalId;
  if (['bbc.co.uk', 'www.bbc.co.uk', 'bbc.com', 'www.bbc.com'].includes(url.hostname)) {
    source = 'bbc';
    externalId = /^\/programmes\/([a-z0-9]{8})\/?$/.exec(url.pathname)?.[1]
      ?? /^\/iplayer\/episode\/([a-z0-9]{8})(?:\/[a-z0-9-]+)?\/?$/.exec(url.pathname)?.[1];
  } else if (['imdb.com', 'www.imdb.com'].includes(url.hostname)) {
    source = 'imdb';
    externalId = /^\/title\/(tt\d{7,})\/?$/.exec(url.pathname)?.[1];
  } else if (url.hostname === 'www.pbs.org') {
    source = 'pbs';
    externalId = /^\/video\/([a-z0-9-]+)\/?$/.exec(url.pathname)?.[1];
  } else if (url.hostname === 'thetvdb.com') {
    source = 'tvdb';
    externalId = /^\/series\/[a-z0-9-]+\/episodes\/([1-9]\d*)\/?$/.exec(url.pathname)?.[1];
  } else if (url.hostname === 'www.tvmaze.com') {
    source = 'tvmaze';
    externalId = /^\/episodes\/([1-9]\d*)\/[a-z0-9-]+\/?$/.exec(url.pathname)?.[1];
  } else if (url.hostname === 'www.peacocktv.com') {
    source = 'peacock';
    externalId = /^\/watch-online\/tv\/[a-z0-9-]+\/\d+\/seasons\/\d+\/episodes\/[a-z0-9-]+\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\/?$/.exec(url.pathname)?.[1];
  } else if (url.hostname === 'tv.apple.com') {
    source = 'apple-tv';
    externalId = /^\/[a-z]{2}\/episode\/[a-z0-9-]+\/(umc\.cmc\.[a-z0-9]+)\/?$/.exec(url.pathname)?.[1];
  }
  return externalId ? { source, externalId, key: `${source}:${externalId}` } : null;
}

export function normalizeMappingClaim(claim, loopbackOrigin) {
  const identity = normalizeEpisodeLink(claim?.url, loopbackOrigin);
  return identity && identity.source === claim.source && identity.externalId === claim.externalId ? identity : null;
}

export function matchMappingClaims(input, { claims, trustedPublishers, loopbackOrigin }) {
  const identity = normalizeEpisodeLink(input, loopbackOrigin);
  if (!identity) return [];
  return claims.filter(claim => trustedPublishers.includes(claim.publisherDid)
    && normalizeMappingClaim(claim, loopbackOrigin)?.key === identity.key);
}

export function mappingTargets(claims) {
  return new Set(claims.map(claim => claim.episodeUri ?? claim.episodeId));
}

export function verifiedMappingClaim({ uri, cid, value }, publisherDid) {
  const address = parsePublicRecordUri(uri, mediaCollections.mapping);
  if (address?.did !== publisherDid || !normalizeMappingClaim(value)
    || value.$type !== mediaCollections.mapping || !parsePublicRecordUri(value.episodeUri, mediaCollections.episode)) return null;
  const { source, externalId, url, episodeUri } = value;
  return { uri, cid, publisherDid, source, externalId, url, episodeUri };
}
