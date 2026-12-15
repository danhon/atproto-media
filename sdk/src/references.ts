import { l } from '@atproto/lex-schema';

export type SubjectRef = Readonly<{
  uri: string;
  did: l.DidString;
  collection: l.NsidString;
  rkey: string;
}>;

// The pilot accepts PLC and domain-only did:web authorities.
export function actorDid(did: string): did is l.DidString {
  return l.isDidString(did) && (/^did:plc:[a-z2-7]{24}$/.test(did)
    || (did.startsWith('did:web:') && did === did.toLowerCase() && l.isStringFormat(did.slice(8), 'handle')));
}

export function parseSubjectUri(uri: string): { status: 'valid'; ref: SubjectRef } | { status: 'invalid' } {
  const parts = typeof uri === 'string' && uri.length <= 8192 && /^at:\/\/([^/?#]+)\/([^/?#]+)\/([^/?#]+)$/.exec(uri);
  if (parts) {
    const [, did, collection, rkey] = parts;
    if (actorDid(did) && l.isNsidString(collection) && l.isRecordKeyString(rkey)) {
      return { status: 'valid', ref: { uri, did, collection, rkey } };
    }
  }
  return { status: 'invalid' };
}

export function address(uri: string, collection: string) {
  const parsed = parseSubjectUri(uri);
  return parsed.status === 'valid' && parsed.ref.collection === collection ? parsed.ref : null;
}

export function httpsOrigin(input: string): string {
  const endpoint = new URL(input);
  if (endpoint.protocol !== 'https:' || endpoint.port || endpoint.username || endpoint.password
    || endpoint.href !== endpoint.origin + '/') throw new TypeError('Expected an HTTPS origin');
  return endpoint.origin;
}

export type SourceKey = Readonly<{ source: string; externalId: string; key: string }>;

export const maxClaims = 400;

export function episodeOriginsFor(key: SourceKey) {
  return key.source === 'episode-page' ? [new URL(key.key.slice('episode-page:'.length)).origin] : [];
}

export function normalizeUrl(input: string, episodeOrigins: readonly string[] = [], appViewOrigin?: string): SourceKey | null {
  if (typeof input !== 'string' || input.length > 2048 || !/^https:\/\/[^/]/i.test(input)
    || /[\u0000-\u0020\\]/.test(input) || /^https:\/\/[^/?#]*@/i.test(input)) return null;
  // Reject path traversal before URL canonicalization erases it.
  if (/\/(?:\.|%2e){1,2}(?:\/|$)/i.test(input.split(/[?#]/, 1)[0])) return null;
  let url: URL;
  try { url = new URL(input); } catch { return null; }
  if (url.port || url.username || url.password) return null;
  const page = /^(?:\/shows\/([a-z0-9-]+))?\/episodes\/([a-z0-9-]+)\/?$/.exec(url.pathname);
  if (page && episodeOrigins.includes(url.origin)) {
    const [, production, slug] = page;
    // Only an AppView can resolve its own permanent production bindings.
    // These routes are never valid as published mapping claims.
    if (production && url.origin !== appViewOrigin) return null;
    return { source: 'episode-page', externalId: slug,
      key: 'episode-page:' + url.origin + url.pathname.replace(/\/$/, '') };
  }
  // Historical hierarchy paths are server lookup hints only. The AppView
  // owns these bindings, including specials and franchise aliases.
  if (url.origin === appViewOrigin && episodeOrigins.includes(url.origin)) {
    const path = url.pathname.replace(/\/$/, '');
    const legacy = /^(?:(?:\/franchises\/[a-z0-9-]+)?\/series|\/shows)\/[a-z0-9-]+\/(?:seasons\/(?:0|[1-9]\d*)\/episodes|specials)\/[a-z0-9-]+$/;
    const catalog = /^\/catalog\/(?:franchise\/[a-z0-9-]+\/)?show\/[a-z0-9-]+\/(?:season\/(?:0|[1-9]\d*)\/episode|special)\/[a-z0-9-]+$/;
    if (legacy.test(path) || catalog.test(path)) {
      return { source: 'appview-route', externalId: path, key: 'appview-route:' + url.origin + path };
    }
  }

  let source: string;
  let externalId: string | undefined;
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
  } else return null;
  return externalId ? { source, externalId, key: source + ':' + externalId } : null;
}
