import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { TokenInvalidError, TokenRefreshError, TokenRevokedError } from '@atproto/oauth-client-node';
import { buildBackfillRecords, buildCatalogRecords, catalogBackfillScopes, listEpisodes, isActorDid } from './media.mjs';
import { blueskyAvatarSource, inspectBlueskyPost, searchBlueskyActors } from './bluesky.mjs';
import { inspectStaticDiscussion } from './discussion-visibility.mjs';
import { renderEpisodePage } from './view.mjs';
import { buildAtproto, REPLY_COLLECTION, xrpc } from './atproto.mjs';
import { openStore } from './store.mjs';
import { personalWatch, WatchSpaceUnconfirmedError } from './watch.mjs';
import { isPublicReaction, isPublicReactionText, readPublicReaction } from './public-reaction.mjs';
import { createMappingDirectory } from './mapping-directory.mjs';
import { createEpisodeDiscovery } from './episode-discovery.mjs';
import { createBlueskyMentionDiscovery } from './mention-discovery.mjs';
import { isStringFormat } from '@atproto/lex';
import { catalogBrowserKinds, createCatalogBrowser } from './catalog-browser.mjs';
import { renderCatalogPage, renderCatalogRecord, renderCatalogUnavailable } from './catalog-view.mjs';
import { createFranchiseNavigation, episodeSharePath } from './franchise-navigation.mjs';
import { bbcProgrammeLinks } from './bbc-programmes.mjs';
import { checkPilotWatch, renderWatchCheck } from './watch-check.mjs';
import { resolvePublisher } from './publisher-repo.mjs';
import { documentation, version } from './public-docs.mjs';
import { clubCalendar, clubPath, renderClub, renderClubAppearance, renderClubProfile } from './club.mjs';
import { clubTopic, clubTopicAt, isEpisodeTopic } from './club-topics.mjs';
import { clubPostKey, clubThreadKey, clubThreadLink, clubThreadView } from './club-threads.mjs';
import { readClubAppearance, readClubAppearanceForm, saveClubAppearance } from './club-appearance.mjs';
import { createClubSpace, isClubSubject, isClubText, verifiedClubHandle, verifiedInviteAccount } from './club-space.mjs';
import { clubInviteFormBytes, createClubInvites } from './club-invites.mjs';
import { clubAvatarLimit, createClubProfiles } from './club-profile.mjs';
import { catalogEpisodeEvents, clubEpisodeEvents } from './episode-events.mjs';
import { createEventDirectory } from './event-directory.mjs';
import { projectEpisodeEvents, renderEventCalendar } from './event-view.mjs';
import { patternAccounts } from './pattern-library.mjs';
import { clubStart, hostedClubs, hostedClubRoot, rehearsalClub, renderClubSetup } from './club-onboarding.mjs';
import { clubAlias, clubAliasAt, clubSlug, pilotClubPath } from './club-address.mjs';
import { renderClubHome } from './club-home.mjs';
import { clubAccountLink, clubAccountReturn, renderClubAccount, renderClubAuthRetry } from './club-account.mjs';

const DEFAULT_EPISODE = '73-yards';
const catalogIndexes = new Map([['/catalog/show', 'series'], ['/catalog/season', 'season'], ['/catalog/episode', 'episode']]);
const COOKIE = 'media_pilot';
const mainBrowser = { cookie: COOKIE, path: '/', bucket: 'browser' };
const checkBrowser = { cookie: 'media_watch_check', path: '/watch-check', bucket: 'watch-check-browser' };
const clubBrowser = { cookie: 'media_club', path: clubPath, bucket: 'club-browser' };
const legacyTvClubBrowser = { ...clubBrowser, bucket: 'tvclub-browser' };
const tvClubBrowser = { ...legacyTvClubBrowser, cookie: 'media_tvclub', path: '/clubs' };
const standaloneClubBrowser = { ...tvClubBrowser, bucket: clubBrowser.bucket };
const clubAccountBrowser = { cookie: 'tvclub_account', path: '/', bucket: 'tvclub-account-browser' };
const clubGrantAttempts = 'club-grant-attempts';
const setupDrafts = 'club-setup-drafts';
const clubResumePath = `${clubPath}/resume`;
const BROWSER_TTL = 7 * 24 * 60 * 60 * 1000;
const patternAssets = new Map([
  ['/patterns.css', 'text/css; charset=utf-8'],
  ['/pattern-library.css', 'text/css; charset=utf-8'],
  ['/pattern-library.js', 'text/javascript; charset=utf-8'],
  ['/actor-picker.js', 'text/javascript; charset=utf-8'],
  ['/actor-picker.css', 'text/css; charset=utf-8'],
  ['/club.css', 'text/css; charset=utf-8'],
]);
const assets = new Map([
  ...patternAssets,
  ['/style.css', 'text/css; charset=utf-8'],
  ['/episode.js', 'text/javascript; charset=utf-8'],
  ['/club-appearance.js', 'text/javascript; charset=utf-8'],
  ['/club-avatar.js', 'text/javascript; charset=utf-8'],
  ['/club-resume.js', 'text/javascript; charset=utf-8'],
  ['/club-invites.js', 'text/javascript; charset=utf-8'],
  ['/tvclub-home.css', 'text/css; charset=utf-8'],
  ['/og/73-yards.png', 'image/png'],
  ['/og/episode.png', 'image/png'],
]);
const mutationPaths = new Set(['/login', '/logout', '/episode/reply', '/episode/mention', '/episode/watch', '/episode/moderate']);
const clubActions = new Set(['login', 'logout', 'create', 'member', 'post', 'manage', 'invite-preview', 'invite-members']);
const clubNotices = new Map([
  ['created', 'The invitation-only Space is ready.'], ['invited', 'Member access granted. Share the club link so they can sign in.'],
  ['revoked', 'Member access revoked.'], ['posted', 'Posted in the club Space.'],
  ['appearance-saved', 'The public club page was updated.'],
  ['create-failed', 'Space setup could not be confirmed. Sign out and use Host sign-in to renew your permissions before trying again.'],
  ['member-failed', 'The membership change could not be confirmed. Check the account handle and Space status, then try again.'],
  ['post-failed', 'The Space could not confirm your post. Check the thread before trying again.'],
  ['authorization-declined', 'You can try again when you’re ready to allow access.'],
]);
const messages = {
  'signed-in': 'You’re signed in.',
  'signed-out': 'You’re signed out.',
  'reply-added': 'Your public reaction was posted.',
  'mention-added': 'Your link was submitted for directory review.',
  moderated: 'The directory entry was updated.',
  'moderation-changed': 'The review queue changed. Review it again before continuing.',
  'watch-saved': 'Your private watch history was updated.',
  'watch-unavailable': 'The PDS could not verify the change to your private watch history.',
  'invalid-handle': 'Enter a handle in the form name.example.',
  'invalid-reply': 'Write a reaction of up to 1,000 characters.',
  'invalid-mention': 'Use a publicly visible Bluesky post with a link to this episode.',
  'episode-unavailable': 'The published episode could not be verified. Try again before attaching a Bluesky discussion.',
  'action-failed': 'Your request could not be completed. Please try again.',
};

function headers(res, live, { localImagePreview = false, blueskyAvatars = false, clubAvatars = false } = {}) {
  const loginDestinations = live ? "'self' https:" : "'self'";
  const imageSources = "'self'" + (localImagePreview ? ' blob:' : '') + (blueskyAvatars ? ` ${blueskyAvatarSource}` : '') + (clubAvatars ? ' data:' : '');
  res.setHeader('Content-Security-Policy', `default-src 'none'; style-src 'self'; script-src 'self'; img-src ${imageSources}; connect-src 'self'; form-action ${loginDestinations}; base-uri 'none'; frame-ancestors 'none'`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Cache-Control', 'private, no-store');
}

function send(res, status, body, type = 'text/plain; charset=utf-8', head = false) {
  res.writeHead(status, { 'Content-Type': type });
  res.end(head ? undefined : body);
}

function json(res, status, body, head) {
  send(res, status, JSON.stringify(body), 'application/json; charset=utf-8', head);
}

function publicJson(res, status, body, head) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  json(res, status, body, head);
}

function redirect(res, location) {
  res.writeHead(303, { Location: location });
  res.end();
}

function permanentHostRedirect(res, destination, path, pathname = path.pathname) {
  const url = new URL(destination);
  url.pathname = pathname;
  url.search = path.search;
  res.writeHead(308, { Location: url.href });
  return res.end();
}

function redirectClubUrl(res, destination, path, root, suffix) {
  if (suffix === '/events.json' || suffix.endsWith('/event.json')) res.setHeader('Access-Control-Allow-Origin', '*');
  return permanentHostRedirect(res, destination, path, root + suffix);
}

function browserCookie(id, secure, session) {
  return `${session.cookie}=${id ?? ''}; Path=${session.path}; HttpOnly; SameSite=Lax; Max-Age=${id ? BROWSER_TTL / 1000 : 0}${secure ? '; Secure' : ''}`;
}

function setBrowser(res, id, secure, session = mainBrowser) {
  res.appendHeader('Set-Cookie', browserCookie(id, secure, session));
}

function browserCookieId(req, session) {
  const raw = req.headers.cookie?.split(';').map(value => value.trim()).find(value => value.startsWith(`${session.cookie}=`));
  const id = raw?.slice(session.cookie.length + 1);
  return /^[a-f0-9]{64}$/.test(id ?? '') ? id : undefined;
}

function readBrowser(req, store, session = mainBrowser) {
  const id = browserCookieId(req, session);
  return id ? store.get(session.bucket, id) : undefined;
}

function resumeClubBrowser(req, res, store, secure, previousScope, currentScope, signedInOnly = false) {
  const previous = readBrowser(req, store, previousScope);
  const current = readBrowser(req, store, currentScope);
  if (!previous || (signedInOnly && (!current || !previous.viewer))) return false;
  if (current && (current.viewer || current.hostLogin !== undefined || !previous.viewer)) return false;
  setBrowser(res, previous.id, secure, currentScope);
  return true;
}

function persistBrowser(store, viewer, session, fields) {
  const browser = { ...fields, id: randomBytes(32).toString('hex'), csrf: randomBytes(32).toString('hex'), viewer };
  store.set(session.bucket, browser.id, browser, Date.now() + BROWSER_TTL);
  return browser;
}

function newBrowser(store, res, secure, viewer = null, session = mainBrowser, fields = {}) {
  const browser = persistBrowser(store, viewer, session, fields);
  setBrowser(res, browser.id, secure, session);
  return browser;
}

function validCsrf(value, browser) {
  return Boolean(browser && /^[a-f0-9]{64}$/.test(value ?? '') && timingSafeEqual(Buffer.from(value), Buffer.from(browser.csrf)));
}

async function readForm(req, maxBytes = 12_000) {
  if (req.headers['content-type']?.split(';', 1)[0] !== 'application/x-www-form-urlencoded') return null;
  const parts = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > maxBytes) return null;
    parts.push(chunk);
  }
  return new URLSearchParams(Buffer.concat(parts).toString('utf8'));
}

function normalizeOrigin(value, requireHttps) {
  const url = new URL(value);
  if (url.href !== `${url.origin}/` || url.username || url.password || (requireHttps && url.protocol !== 'https:')) {
    throw new Error('PUBLIC_URL must be an HTTPS origin with no path, credentials, query or fragment');
  }
  return url.origin;
}

function parseHandle(value) {
  const handle = (value ?? '').trim().replace(/^@/, '').toLowerCase();
  if (handle.length > 253 || !/^(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.)+[a-z][a-z\d-]*$/i.test(handle)) return null;
  return handle;
}

function mentionsFor(episodeId) { return `mentions:${episodeId}`; }
const automaticReviewLifetime = 14 * 24 * 60 * 60 * 1000;
const reviewLimit = 30;
function repliesFor(episodeId) { return `replies:${episodeId}`; }
function watchedBy(viewer) { return `watch:${viewer.did}`; }

function summarizeMedia(view, events) {
  const { episode, series, season, mappings, discussions } = view;
  return { episode, series, season, mappings, discussions, events };
}

async function nativeReply(entry, episode, fetchImpl) {
  if (entry.status === 'removed') return null;
  if (!entry.uri) return entry;
  return readPublicReaction(entry, episode, fetchImpl);
}

async function visibleSelections(entries, check) {
  const checks = await Promise.allSettled(entries.map(check));
  return checks.flatMap(result => result.status === 'fulfilled' && result.value ? [result.value] : []);
}

export function createEpisodeServer({ origin, store, at = null, catalogDid, docsOnly = false, moderators = [], fetchImpl = fetch,
  inspector = inspectBlueskyPost, staticInspector = inspectStaticDiscussion, mappingDirectory, mappingPublisherDids = [], catalogBrowser, pilotTester, watchCheck,
  pilotKem = resolvePublisher, clubSpace, tvClubSpace, clubOrigin, clubPreviewOrigin, hostedClubSpace, clubHandleFor = verifiedClubHandle, clubAccountOAuth,
  episodeCatalog, eventDirectory, mentionDiscovery, clubInviteAccount = verifiedInviteAccount }) {
  const live = Boolean(at);
  const clubProfiles = createClubProfiles(store, fetchImpl);
  const clubInvites = createClubInvites({ store, fetchImpl, resolveAccount: clubInviteAccount });
  const allMedia = docsOnly ? [] : listEpisodes({ catalogDid, publicOrigin: origin });
  const byId = new Map(allMedia.map(view => [view.episode.id, view]));
  const bySubject = new Map(allMedia.map(view => [view.episode.uri ?? view.episode.id, view]));
  const tvClubHost = clubOrigin && new URL(clubOrigin).host;
  const tvClubPreviewHost = clubPreviewOrigin && new URL(clubPreviewOrigin).host;
  const rehearsal = !docsOnly && hostedClubSpace && pilotTester ? rehearsalClub(pilotTester) : null;
  function episodePath(id, notice) {
    const item = byId.get(id)?.episode;
    return `${item ? episodeSharePath(item) : `/episodes/${id}`}${notice ? `?notice=${notice}` : ''}`;
  }
  function withShareUrl(episode) {
    const canonicalPath = episodeSharePath(episode);
    return { ...episode, canonicalPath, canonicalUrl: new URL(canonicalPath, origin).href };
  }
  const navigation = createFranchiseNavigation(allMedia, { origin, showCatalog: Boolean(catalogBrowser), catalogDid,
    clubUrl: clubOrigin && new URL(pilotClubPath, clubOrigin).href });
  const clubEvents = docsOnly ? [] : clubEpisodeEvents({ origin, catalogDid });
  const clubEventsByPath = new Map(clubEvents.map(event => [new URL(event.episodePage).pathname, event]));
  const usesPublishedCatalog = catalogBrowser && catalogBrowser.did === catalogDid;
  const publishedEpisodeCatalog = episodeCatalog ?? (usesPublishedCatalog ? catalogBrowser : undefined);
  const eventHints = new Map(eventDirectory ? [
    ...clubEvents, ...allMedia.flatMap(media => catalogEpisodeEvents(media, { origin, catalogDid })),
  ].map(event => [event.uri, event]) : []);
  async function readEpisodeEvents() {
    const [snapshot, catalog] = await Promise.all([
      eventDirectory?.current() ?? { publishers: 0, unavailable: 0, records: [] },
      publishedEpisodeCatalog?.current(),
    ]);
    const events = projectEpisodeEvents(snapshot.records, { catalog, catalogDid, bySubject, navigation, hints: eventHints, clubOrigin });
    return { snapshot, catalog, events };
  }
  const discussionPaths = new Map([
    ...navigation.catalogPaths,
    ...allMedia.filter(({ episode }) => episode.uri).map(({ episode }) => [episode.uri, episodeSharePath(episode)]),
  ]);
  const resolveFirstParty = input => navigation.resolveFirstParty(input, origin);
  const discovery = createEpisodeDiscovery({
    origin, catalogDid, bySubject, resolveFirstParty, mappingDirectory, mappingPublisherDids,
    episodeCatalog: publishedEpisodeCatalog,
  });
  async function reviewQueueFor(media) {
    if (!media.episodeAvailable) return null;
    const bucket = mentionsFor(media.episode.id);
    const pending = store.list(bucket, 2 * reviewLimit, 'pending');
    const verified = await visibleSelections(pending, async entry => {
      const result = await inspector(entry.url, { media, fetchImpl });
      return result.status === 'eligible' && result.post.uri === entry.key ? entry : null;
    });
    const unavailable = pending.length - verified.length;
    const existing = verified.filter(entry => store.get(bucket, entry.key)?.status === 'pending');
    if (!mentionDiscovery || existing.length >= reviewLimit) {
      return { entries: existing.slice(0, reviewLimit), unavailable };
    }
    const targets = [
      ...navigation.episodeSharePaths(media.episode).map(path => new URL(path, origin).href),
      ...media.mappings.filter(({ url }) => media.resolveLink(url)).map(({ url }) => url),
    ];
    const candidates = await mentionDiscovery(targets).catch(() => []);
    const fresh = await visibleSelections(candidates.filter(({ uri }) => !store.get(bucket, uri)).slice(0, 12), async candidate => {
      const result = await inspector(candidate.url, { media, fetchImpl });
      return result.status === 'eligible' && result.post.uri === candidate.uri
        ? { key: candidate.uri, url: result.post.url, status: 'pending' } : null;
    });
    const slots = reviewLimit - existing.length;
    const added = fresh.slice(0, slots).filter(entry => store.insert(bucket, entry.key, entry, Date.now() + automaticReviewLifetime));
    return { entries: [...added, ...existing].filter(entry => store.get(bucket, entry.key)?.status === 'pending'), unavailable };
  }
  async function listedMentionsFor(media) {
    if (!media.episodeAvailable) return [];
    const bucket = mentionsFor(media.episode.id);
    return visibleSelections(store.list(bucket, reviewLimit, 'listed'), async entry => {
      const result = await inspector(entry.url, { media, fetchImpl });
      if (result.status !== 'eligible' || result.post.uri !== entry.key || store.get(bucket, entry.key)?.status !== 'listed') return null;
      const { uri, url, author, createdAt, rootUri, rootUrl } = result.post;
      const isReply = result.post.isReply === true;
      return {
        source: 'Bluesky', title: isReply ? 'Bluesky reply' : 'Bluesky discussion', phase: 'unclassified', spoilers: 'Spoilers possible',
        uri, url, author, createdAt, isReply, ...(isReply && rootUri ? { rootUri, rootUrl } : {}),
      };
    });
  }
  const episodeNavigation = allMedia.map(({ episode, series }) => ({
    slug: episode.id, title: episode.title, canonicalPath: episodeSharePath(episode), seriesKey: series.key,
    seriesTitle: series.title, seasonNumber: episode.seasonNumber,
  }));
  const modAccounts = new Set(moderators);
  const mediaOptions = { catalogDid, publicOrigin: origin };
  let kem;
  async function pilotCanWatch() {
    if (!pilotTester) return true;
    if (!kem || kem.until <= Date.now()) {
      kem = { until: Date.now() + 60_000, available: pilotKem(pilotTester.did).then(result => result.hasKem === true).catch(() => false) };
    }
    return kem.available;
  }

  async function serveWatchCheck(req, res, path, head) {
    if (!watchCheck || !pilotTester) return send(res, 404, 'Not found', undefined, head);
    const pathname = path.pathname;
    const browser = readBrowser(req, store, checkBrowser);
    const subject = byId.get(DEFAULT_EPISODE)?.episode.uri;
    if (req.method === 'GET' || head) {
      if (pathname === '/watch-check/oauth-client-metadata.json') return json(res, 200, watchCheck.clientMetadata, head);
      if (!head && pathname === '/watch-check/oauth/callback') {
        if (!browser || !await watchCheck.matchesBrowserState(path.searchParams.get('state'), browser.id)) {
          return send(res, 400, 'Watch check sign-in expired.');
        }
        const result = await watchCheck.client.callback(path.searchParams);
        if (result.state !== browser.id || result.session.did !== pilotTester.did) return send(res, 403, 'The pilot test account is required.');
        store.delete(checkBrowser.bucket, browser.id);
        newBrowser(store, res, true, { did: result.session.did }, checkBrowser);
        return redirect(res, '/watch-check');
      }
      if (pathname !== '/watch-check') return send(res, 404, 'Not found', undefined, head);
      if (head) return send(res, 200, '', 'text/html; charset=utf-8', head);
      if (!await pilotCanWatch()) return send(res, 200, renderWatchCheck({ accountReady: false }), 'text/html; charset=utf-8');
      const state = browser ?? newBrowser(store, res, true, null, checkBrowser);
      const signedIn = state.viewer?.did === pilotTester.did;
      const watched = signedIn ? await checkPilotWatch(watchCheck.client, pilotTester.did, subject).catch(() => null) : null;
      return send(res, 200, renderWatchCheck({ csrf: state.csrf, signedIn, watched, cleared: state.cleared }), 'text/html; charset=utf-8');
    }
    if (req.method !== 'POST' || !['/watch-check/login', '/watch-check/clear'].includes(pathname)) return send(res, 404, 'Not found');
    if (req.headers.origin !== origin || !validCsrf((await readForm(req))?.get('_csrf'), browser)) return send(res, 403, 'Form expired.');
    if (!await pilotCanWatch()) return send(res, 503, 'The pilot account’s Spaces key is unavailable.');
    if (pathname === '/watch-check/login') {
      store.delete(checkBrowser.bucket, browser.id);
      const attempt = newBrowser(store, res, true, null, checkBrowser);
      const url = await watchCheck.client.authorize(pilotTester.handle, { state: attempt.id, scope: watchCheck.scope });
      return redirect(res, url.href);
    }
    if (browser.viewer?.did !== pilotTester.did) return send(res, 403, 'The pilot test account is required.');
    await checkPilotWatch(watchCheck.client, pilotTester.did, subject, { clear: true });
    store.set(checkBrowser.bucket, browser.id, { ...browser, cleared: true }, Date.now() + BROWSER_TTL);
    return redirect(res, '/watch-check');
  }

  function persistClubAccount(req, viewer, fields = {}) {
    const current = readBrowser(req, store, clubAccountBrowser);
    if (current) store.delete(clubAccountBrowser.bucket, current.id);
    return persistBrowser(store, viewer, clubAccountBrowser, fields);
  }

  function replaceClubAccount(req, res, viewer = null, fields = {}) {
    const next = persistClubAccount(req, viewer, fields);
    setBrowser(res, next.id, live, clubAccountBrowser);
    return next;
  }

  function newClubAccountBrowser(req, res) {
    // An expired or replaced site cookie cannot reactivate a legacy club session.
    return newBrowser(store, res, live, null, clubAccountBrowser, { signedOut: Boolean(browserCookieId(req, clubAccountBrowser)) });
  }

  async function clubAccountViewer(did) {
    let handle;
    try { handle = await clubHandleFor(did, AbortSignal.timeout(2000)); }
    catch { /* A verified DID can still sign in when the public handle lookup is unavailable. */ }
    return { did, handle };
  }

  async function beginClubAccountLogin(req, res, identifier, next) {
    const browser = readBrowser(req, store, clubAccountBrowser);
    let attempt;
    let url;
    try {
      const did = isActorDid(identifier) ? identifier
        : (await clubAccountOAuth.client.identityResolver.resolve(identifier, { signal: AbortSignal.timeout(5000) })).did;
      if (!isActorDid(did)) throw new Error('Invalid account DID');
      attempt = persistBrowser(store, null, clubAccountBrowser, { pendingLogin: true, next, expectedDid: did });
      url = await clubAccountOAuth.client.authorize(did, { state: attempt.id, scope: 'atproto' });
    } catch {
      if (attempt) store.delete(clubAccountBrowser.bucket, attempt.id);
      return send(res, 400, renderClubAuthRetry('TV Club could not start sign-in. Check your Atmosphere account and try again.', clubAccountLink(next)), 'text/html; charset=utf-8');
    }
    const started = store.transaction(() => {
      if (browser && !readBrowser(req, store, clubAccountBrowser)) return false;
      if (browser) store.delete(clubAccountBrowser.bucket, browser.id);
      return true;
    });
    if (!started) {
      store.delete(clubAccountBrowser.bucket, attempt.id);
      return send(res, 400, renderClubAuthRetry('TV Club sign-in changed. Start again to continue.', clubAccountLink(next)), 'text/html; charset=utf-8');
    }
    setBrowser(res, attempt.id, live, clubAccountBrowser);
    return redirect(res, url.href);
  }

  async function serveClubAccount(req, res, path, head) {
    const { pathname, searchParams } = path;
    const browser = readBrowser(req, store, clubAccountBrowser);
    if (req.method === 'GET' || head) {
      if (pathname === '/account/oauth-client-metadata.json') return json(res, 200, clubAccountOAuth.clientMetadata, head);
      if (pathname === '/account/oauth/callback' && !head) {
        const current = () => readBrowser(req, store, clubAccountBrowser)?.id === browser?.id;
        if (!browser?.pendingLogin || !await clubAccountOAuth.matchesBrowserState(searchParams.get('state'), browser.id)) {
          return send(res, 400, 'TV Club sign-in expired. Start sign-in again.');
        }
        const retry = message => send(res, 400, renderClubAuthRetry(message, clubAccountLink(clubAccountReturn(browser.next))), 'text/html; charset=utf-8');
        try {
          const result = clubAccountOAuth.completeAccountCallback ? await clubAccountOAuth.completeAccountCallback(searchParams)
            : await clubAccountOAuth.client.callback(searchParams);
          const did = result.did ?? result.session?.did;
          if (result.state !== browser.id || !isActorDid(did) || (browser.expectedDid && did !== browser.expectedDid)) {
            return retry('Use the Atmosphere account that started sign-in.');
          }
          const viewer = await clubAccountViewer(did);
          if (!current()) return retry('TV Club sign-in expired. Start sign-in again.');
          replaceClubAccount(req, res, viewer);
          return redirect(res, clubAccountReturn(browser.next));
        } catch {
          if (searchParams.get('error') === 'access_denied' && current()) {
            replaceClubAccount(req, res, null, { signedOut: true });
            return redirect(res, '/account?' + new URLSearchParams({ next: clubAccountReturn(browser.next), declined: '1' }));
          }
          return retry('Your account provider could not finish TV Club sign-in.');
        }
      }
      if (pathname !== '/account') return send(res, 404, 'Not found', undefined, head);
      if (head) return send(res, 200, '', 'text/html; charset=utf-8', true);
      const state = browser ?? newClubAccountBrowser(req, res);
      headers(res, live, { blueskyAvatars: !state.viewer });
      return send(res, 200, renderClubAccount({ ...state, next: clubAccountReturn(searchParams.get('next')),
        error: searchParams.get('declined') === '1' ? 'You can try signing in again.' : undefined }), 'text/html; charset=utf-8');
    }
    if (req.method !== 'POST' || !['/account/login', '/account/logout'].includes(pathname)) return send(res, 404, 'Not found');
    const form = await readForm(req);
    if (req.headers.origin !== (clubOrigin ?? origin) || !validCsrf(form?.get('_csrf'), browser)
      || readBrowser(req, store, clubAccountBrowser)?.id !== browser.id) return send(res, 403, 'TV Club account form expired.');
    const next = clubAccountReturn(form.get('next'));
    if (pathname === '/account/logout') {
      // Ending this browser's site session leaves the independently authorized Space grants intact.
      replaceClubAccount(req, res, null, { signedOut: true });
      return redirect(res, next);
    }
    if (browser.viewer) return redirect(res, next);
    const input = form.get('handle')?.trim();
    const account = isActorDid(input) ? input : parseHandle(input);
    if (!account) {
      headers(res, live, { blueskyAvatars: true });
      return send(res, 400, renderClubAccount({ ...browser, next, error: 'Enter your Atmosphere handle or DID.' }), 'text/html; charset=utf-8');
    }
    return beginClubAccountLogin(req, res, account, next);
  }

  async function serveClub(req, res, path, head, { separateHost = false, hosted, root = hosted?.path ?? clubPath } = {}) {
    const appOrigin = separateHost ? clubOrigin : origin;
    const permanentPath = hosted?.path ?? pilotClubPath;
    const appearanceKey = hosted?.path ?? clubPath;
    const space = hosted ? await hostedClubSpace(hosted) : separateHost ? tvClubSpace : clubSpace;
    const browserScope = hosted ? { cookie: 'media_hosted_club', path: root, bucket: `hosted-club-browser:${root}` }
      : separateHost ? tvClubBrowser : standaloneClubBrowser;
    const legacyScope = browserScope === tvClubBrowser ? legacyTvClubBrowser
      : browserScope === standaloneClubBrowser ? clubBrowser : undefined;
    const readLegacyBrowser = () => legacyScope && root === clubPath ? readBrowser(req, store, legacyScope) : undefined;
    const readClubBrowser = () => {
      const current = readBrowser(req, store, browserScope);
      if (current?.viewer || current?.hostLogin !== undefined) return current;
      const previous = readLegacyBrowser();
      return previous?.viewer ? previous : current ?? previous;
    };
    const expireLegacyCookie = () => {
      if (legacyScope) res.appendHeader('Set-Cookie', browserCookie(null, live, legacyScope));
    };
    const pathname = path.pathname;
    const action = pathname.slice(root.length + 1);
    const clubEvent = event => !event ? event : {
      ...event, episodePage: (clubOrigin ?? appOrigin) + permanentPath + new URL(event.episodePage).pathname.slice(clubPath.length),
    };
    const oauth = space?.oauth;
    const browser = readClubBrowser();
    const accountMode = Boolean(clubAccountOAuth && (separateHost || !clubOrigin));
    const readAccount = () => accountMode ? readBrowser(req, store, clubAccountBrowser) : undefined;
    const account = readAccount();
    const grantKey = account && `${account.id}:${permanentPath}`;
    const replacedAccount = accountMode && !account && browserCookieId(req, clubAccountBrowser);
    const mayAdoptLegacy = !replacedAccount && !account?.signedOut && !account?.pendingLogin;
    const accountViewer = account?.viewer ?? (mayAdoptLegacy ? browser?.viewer : undefined);
    const viewer = accountViewer?.did;
    const host = Boolean(viewer && viewer === space?.authority);
    const grant = accountMode && viewer ? await oauth?.clubGrant?.(viewer) : undefined;
    const canDiscuss = Boolean(viewer && (!accountMode || grant));
    const canManage = host && (!accountMode || grant === 'host');
    const canBulkInvite = canManage && Boolean(space.inviteRoster && space.inviteMembers);
    const formBrowser = account ?? (replacedAccount ? undefined : browser);
    const pageSession = () => {
      if (!accountMode) return browser ?? (oauth && newBrowser(store, res, live, null, browserScope));
      if (viewer && !account?.viewer) return replaceClubAccount(req, res, accountViewer);
      return account ?? newClubAccountBrowser(req, res);
    };
    const threadAddressKey = (topic, key) => `${space?.uri ?? ''}/${topic}/${key}`;
    const profileScope = space?.uri;
    const browserIsCurrent = () => {
      if (accountMode) {
        const current = readAccount();
        if (account || current) return current?.id === account?.id;
      }
      const current = readClubBrowser();
      return current?.id === browser?.id && current?.viewer?.did === browser?.viewer?.did;
    };
    const canUseClubProfiles = async () => {
      if (!canDiscuss || !profileScope || !space.canReadClubProfiles) return false;
      try { return await space.canReadClubProfiles(viewer) && browserIsCurrent(); }
      catch { return false; }
    };
    const unpublished = hosted && hosted.status !== 'ready';
    const draftKey = account?.viewer && `${account.id}:${root}`;
    if (hosted && action === 'setup') {
      const draft = draftKey && store.get(setupDrafts, draftKey);
      const display = (code, state, error = '', title = draft?.title ?? hosted.title, renew = draft?.renew) => send(res, code,
        renderClubSetup({ path: root, handle: hosted.handle, signedIn: host, csrf: state?.csrf, title, error,
          accountMode, hasViewer: Boolean(viewer), canCreate: canManage && !renew, accountLink: clubAccountLink(root + '/setup') }),
        'text/html; charset=utf-8', head);
      if (req.method === 'GET' || head) {
        if (!unpublished) return redirect(res, root);
        return display(200, head ? formBrowser : pageSession(),
          path.searchParams.get('notice') === 'authorization-declined' ? clubNotices.get('authorization-declined') : undefined);
      }
      if (req.method !== 'POST') return send(res, 405, 'Use GET or POST.');
      if (!canManage || draft?.renew) return send(res, 401, 'Authorize Space setup before creating a club.');
      const form = await readForm(req);
      if (req.headers.origin !== appOrigin || !validCsrf(form?.get('_csrf'), formBrowser) || !browserIsCurrent()) return send(res, 403, 'Club form expired.');
      const title = form.get('title')?.trim();
      if (!title || title.length > 80) return display(400, formBrowser, 'Enter a club name of up to 80 characters.', title?.slice(0, 80));
      const resumePublished = () => {
        const current = store.get(hostedClubs, root);
        if (current?.status === 'ready' && current.title === title) return redirect(res, root);
        return display(409, formBrowser, 'Club setup changed since you opened this page. Open your club to review its current name.');
      };
      if (!unpublished) return resumePublished();
      store.insert(hostedClubs, root, { ...hosted, title, status: 'pending' });
      try { await space.create(viewer); }
      catch (error) {
        const denied = [401, 403].includes(error?.status) || ['AppNotAuthorized', 'NotAuthorized', 'AccountNotAuthorized', 'InsufficientScope'].includes(error?.error)
          || error instanceof TokenInvalidError || error instanceof TokenRevokedError || error instanceof TokenRefreshError;
        if (draftKey && denied) {
          const saved = store.transaction(() => {
            if (!browserIsCurrent()) return false;
            store.set(setupDrafts, draftKey, { title, renew: true }, Date.now() + BROWSER_TTL);
            return true;
          });
          if (!saved) return send(res, 403, 'Club sign-in expired. Return to setup and sign in again.');
          return display(403, formBrowser, 'Allow Space setup again to continue with this club name.', title, true);
        }
        return display(503, formBrowser, 'Club creation could not be confirmed. Try again to resume setup.', title);
      }
      if (!browserIsCurrent()) return send(res, 403, 'Club sign-in expired. Return to setup and sign in again.');
      const published = store.setIfStatus(hostedClubs, root, 'pending', { ...hosted, title, status: 'ready' });
      if (!published) return resumePublished();
      if (draftKey) store.delete(setupDrafts, draftKey);
      return redirect(res, root);
    }
    if (unpublished && !['login', 'logout', 'oauth-client-metadata.json', 'oauth/callback'].includes(action)) {
      return send(res, 404, 'Club page not found.', undefined, head);
    }
    const managing = accountMode && action === 'manage';
    const manageLink = next => root + '/manage' + (next ? '?' + new URLSearchParams({ next }) : '');
    const discussionReturn = value => {
      const next = clubAccountReturn(value);
      return clubTopicAt(new URL(next, appOrigin).pathname, root) ? next : undefined;
    };
    if (managing && !host) {
      if (!viewer && (req.method === 'GET' || head)) return redirect(res, clubAccountLink(manageLink(discussionReturn(path.searchParams.get('next')))));
      return send(res, 403, 'Only the club host can manage this club.', undefined, head);
    }
    if (action === 'profile' || action.startsWith('people/')) {
      const edit = action === 'profile';
      const denied = () => send(res, edit ? 403 : 404, edit ? 'Club membership is required to edit your profile.' : 'Not found', undefined, head);
      if (!viewer) return denied();
      if (!edit && req.method !== 'GET' && !head) return send(res, 405, 'Use GET.');
      let member;
      try { member = edit ? viewer : decodeURIComponent(action.slice('people/'.length)); } catch { /* Invalid profile route. */ }
      if (!isActorDid(member)) return send(res, 404, 'Profile not found', undefined, head);
      async function profilePage(code, error = '', draft) {
        const imported = edit && req.method === 'GET' && path.searchParams.get('import') === 'bluesky';
        const source = head ? null : await clubProfiles.bluesky(member, imported, AbortSignal.timeout(2000));
        if (!await canUseClubProfiles()) return denied();
        headers(res, live, { blueskyAvatars: true, clubAvatars: true });
        if (head) return send(res, code, '', 'text/html; charset=utf-8', true);
        const profile = clubProfiles.clubView(profileScope, member, source);
        const current = imported && source ? { ...profile, ...source, avatar: source.avatar ?? profile.avatar } : { ...profile, ...draft };
        const status = imported && source ? 'Bluesky details loaded. Review them and save when you’re ready.'
          : edit && path.searchParams.get('saved') === '1' ? 'Club profile saved.' : '';
        return send(res, code, renderClubProfile({ viewer, member, profile: current, appearance: readClubAppearance(store, appearanceKey, hosted?.title),
          path: root, csrf: formBrowser.csrf, edit, importedAvatar: Boolean(imported && source?.avatar), status,
          error: error || (imported && !source ? 'No public Bluesky profile was available to import.' : ''),
        }), 'text/html; charset=utf-8');
      }
      if (req.method === 'GET' || head) return profilePage(200);
      if (req.method !== 'POST') return send(res, 405, 'Use GET or POST.');
      if (!await canUseClubProfiles()) return denied();
      if (req.headers.origin !== appOrigin) return send(res, 403, 'Club form expired.');
      const form = await readClubAppearanceForm(req, clubAvatarLimit);
      if (!form) return profilePage(400, 'Choose an avatar image up to 1 MB and submit again.');
      if (!validCsrf(form.get('_csrf'), formBrowser) || !browserIsCurrent()) return send(res, 403, 'Club form expired.');
      const result = await clubProfiles.save(profileScope, viewer, form, canUseClubProfiles);
      if (result.code === 403) return send(res, 403, result.error);
      if (result.error) return profilePage(result.code, result.error, result.code === 400 ? {
        displayName: String(form.get('displayName') ?? '').slice(0, 96), description: String(form.get('description') ?? '').slice(0, 384),
        avatarMode: form.get('avatarMode'),
      } : undefined);
      return redirect(res, `${root}/profile?saved=1`);
    }
    if (action === 'appearance' || action === 'alias') {
      if (!host) return send(res, 403, 'Only the club host can edit the page.', undefined, head);
      if (!canManage) return req.method === 'GET' || head ? redirect(res, root + '/manage')
        : send(res, 403, 'Authorize club management first.');
      const edit = (code, { error, draft, aliasError, aliasSlug } = {}) => {
        headers(res, live, { localImagePreview: true });
        const appearance = readClubAppearance(store, appearanceKey, hosted?.title);
        return send(res, code, renderClubAppearance({ appearance, path: root, csrf: formBrowser.csrf, error, draft, aliasError, aliasSlug,
          aliasSaved: path.searchParams.get('alias') === 'saved', aliases: store.clubAliases(permanentPath),
        }), 'text/html; charset=utf-8', head);
      };
      if (action === 'appearance' && (req.method === 'GET' || head)) return edit(200);
      if (req.method !== 'POST') return send(res, 405, 'Use GET or POST.');
      if (req.headers.origin !== appOrigin) return send(res, 403, 'Club form expired.');
      if (action === 'alias') {
        const form = await readForm(req);
        if (!validCsrf(form?.get('_csrf'), formBrowser) || !browserIsCurrent()) return send(res, 403, 'Club form expired.');
        const slug = clubSlug(form.get('slug'));
        if (!slug) return edit(400, { aliasError: 'Enter a slug of up to 64 letters, numbers, and single hyphens.' });
        let handle;
        try { handle = await clubHandleFor(viewer, AbortSignal.timeout(5000)); }
        catch { /* Return the same message as an unverified handle. */ }
        const alias = clubAlias(handle, slug);
        if (!alias) return edit(503, { aliasError: 'Your current Atmosphere handle could not be verified. Try again.', aliasSlug: slug });
        const current = hosted && store.get(hostedClubs, root);
        if (!browserIsCurrent() || (hosted && (current?.status !== 'ready' || current.authority !== viewer))) {
          return send(res, 403, 'Club access changed. Reopen the club and try again.');
        }
        if (!store.claimClubAlias(permanentPath, alias)) {
          return edit(409, { aliasError: 'That link is reserved for another club. Choose a different slug.', aliasSlug: slug });
        }
        return redirect(res, `${root}/appearance?alias=saved`);
      }
      const form = await readClubAppearanceForm(req);
      if (!form) return edit(400, { error: 'Choose a cover up to 4 MB and submit the form again.' });
      if (!validCsrf(form.get('_csrf'), formBrowser) || !browserIsCurrent()) return send(res, 403, 'Club form expired.');
      const result = await saveClubAppearance(store, form, appearanceKey, browserIsCurrent);
      if (result.code === 403) return send(res, 403, result.error);
      if (result.error) return edit(result.code, { error: result.error, draft: result.code === 400 ? form : undefined });
      return redirect(res, `${root}?notice=appearance-saved`);
    }
    if (req.method === 'GET' || head) {
      if (action === 'cover.jpg' && pathname === `${root}/cover.jpg`) {
        const appearance = readClubAppearance(store, appearanceKey, hosted?.title);
        if (appearance.coverKind !== 'upload' || path.searchParams.get('v') !== appearance.cover.version) {
          return send(res, 404, 'Cover not found.', undefined, head);
        }
        res.setHeader('Cache-Control', 'public, max-age=300');
        return send(res, 200, head ? '' : Buffer.from(appearance.cover.bytes, 'base64'), 'image/jpeg', head);
      }
      if (action === 'releases.ics') {
        res.setHeader('Content-Disposition', 'attachment; filename="neuromancer-tv-club.ics"');
        return send(res, 200, clubCalendar(clubOrigin ?? appOrigin, catalogDid, origin, permanentPath), 'text/calendar; charset=utf-8', head);
      }
      if (action === 'events.json') {
        return publicJson(res, 200, { events: clubEvents.map(clubEvent) }, head);
      }
      if (action.endsWith('/event.json')) {
        const event = clubEvent(clubEventsByPath.get(clubPath + pathname.slice(root.length, -'/event.json'.length)));
        return event ? publicJson(res, 200, event, head) : publicJson(res, 404, { status: 'unknown-episode-event' }, head);
      }
      if (oauth && (hosted || root === clubPath) && action === 'oauth-client-metadata.json') return json(res, 200, oauth.clientMetadata, head);
      if (oauth && (hosted || root === clubPath) && action === 'oauth/callback' && !head) {
        const nonce = path.searchParams.get('state');
        const legacy = readLegacyBrowser();
        const attempt = browser && await oauth.matchesBrowserState(nonce, browser.id) ? browser
          : legacy && legacy.id !== browser?.id && await oauth.matchesBrowserState(nonce, legacy.id) ? legacy : undefined;
        if (!attempt) return send(res, 400, 'Club sign-in expired.');
        const expectedAccount = attempt.accountId ?? account?.id;
        const accountMatches = () => !expectedAccount || readAccount()?.id === expectedAccount;
        const returnRoot = separateHost || attempt.permanent ? permanentPath : root;
        const next = (notice, retry = false) => {
          if (unpublished) return root + '/setup' + (notice ? `?notice=${notice}` : '');
          if (attempt.manage) {
            if (!retry && attempt.returnTo) return attempt.returnTo;
            const query = new URLSearchParams();
            if (attempt.returnTo) query.set('next', attempt.returnTo);
            if (notice) query.set('notice', notice);
            return returnRoot + '/manage' + (query.size ? '?' + query : '');
          }
          return clubThreadLink(clubTopic(attempt.topic, returnRoot)?.path ?? returnRoot, { ...attempt, notice });
        };
        const retry = message => accountMode
          ? send(res, 400, renderClubAuthRetry(message, next(undefined, true)), 'text/html; charset=utf-8') : send(res, 400, message);
        const attemptIsCurrent = () => {
          if (replacedAccount || !accountMatches() || !store.get(browserScope.bucket, attempt.id)) return false;
          const current = grantKey && store.get(clubGrantAttempts, grantKey);
          return attempt.tracked ? current === attempt.id : !current;
        };
        const clearAttempt = () => {
          store.delete(browserScope.bucket, attempt.id);
          if (attempt.tracked) store.delete(clubGrantAttempts, grantKey);
        };
        if (!attemptIsCurrent()) return retry('Club sign-in expired.');
        try {
          const expected = attempt.expectedDid ?? account?.viewer?.did ?? (attempt.hostLogin ? space.authority : undefined);
          const promote = accountMode && !account?.viewer && (attempt.accountId || mayAdoptLegacy);
          const profile = promote && expected ? await clubAccountViewer(expected) : undefined;
          let signedIn;
          const commit = (result, install) => store.transaction(() => {
            const did = result.session.did;
            if (result.state !== attempt.id || !isActorDid(did) || (expected && did !== expected)) {
              throw new Error('Club authorization returned a different account');
            }
            if (!attemptIsCurrent() || (promote && readAccount()?.id !== account?.id)) return undefined;
            const previous = install?.();
            if (promote) signedIn = persistClubAccount(req, profile ?? { did });
            const draft = unpublished && draftKey ? store.get(setupDrafts, draftKey) : undefined;
            if (draft) store.set(setupDrafts, draftKey, { title: draft.title, renew: false }, Date.now() + BROWSER_TTL);
            clearAttempt();
            return { previous };
          });
          const guarded = oauth.completeClubCallback;
          const result = guarded ? await oauth.completeClubCallback(path.searchParams, {
            expectedDid: expected, intent: attempt.hostLogin ? 'host' : 'member', commit,
          }) : await oauth.client.callback(path.searchParams);
          if (!result || (!guarded && !commit(result))) {
            return retry('Club sign-in expired.');
          }
          if (accountMode) {
            setBrowser(res, null, live, browserScope);
            if (signedIn) setBrowser(res, signedIn.id, live, clubAccountBrowser);
          } else {
            newBrowser(store, res, live, { did: result.session.did }, browserScope);
          }
          expireLegacyCookie();
          return redirect(res, next());
        } catch {
          if (accountMode && path.searchParams.get('error') === 'access_denied') {
            const declined = store.transaction(() => {
              if (!attemptIsCurrent()) return false;
              clearAttempt();
              return true;
            });
            if (declined) {
              setBrowser(res, null, live, browserScope);
              return redirect(res, next('authorization-declined', true));
            }
          }
          return retry('Your account provider could not finish club authorization.');
        }
      }
      const topic = clubTopicAt(pathname, root);
      if (!topic && !managing && pathname !== root) return send(res, 404, 'Club page not found', undefined, head);
      if (head) return send(res, 200, '', 'text/html; charset=utf-8', true);
      const episodeTopic = isEpisodeTopic(topic);
      const threadQuery = episodeTopic ? {
        thread: clubThreadKey(path.searchParams.get('thread')), message: clubThreadKey(path.searchParams.get('message')),
        sort: path.searchParams.get('sort'), page: path.searchParams.get('page'),
      } : {};
      let access = viewer && !grant && accountMode ? { state: 'authorize' } : undefined;
      if (canDiscuss && (!managing || canManage)) {
        const rootHint = threadQuery.thread && store.get('club-thread-link', threadAddressKey(topic.key, threadQuery.thread))?.uri;
        try { access = await space.read(viewer, topic?.key, { ...threadQuery, rootHint }); }
        catch { access = { state: 'unavailable' }; }
        const readRoot = threadQuery.thread && access?.posts?.find(post => post.uri && !post.root && clubPostKey(post.uri) === threadQuery.thread);
        if (readRoot) store.insert('club-thread-link', threadAddressKey(topic.key, threadQuery.thread), { uri: readRoot.uri });
      }
      const notice = path.searchParams.get('notice');
      const status = (notice === 'authorization-declined' || (viewer && (notice !== 'appearance-saved' || host))) ? clubNotices.get(notice) : '';
      const appearance = readClubAppearance(store, appearanceKey, hosted?.title);
      const posts = access?.state === 'ready' ? access.posts : undefined;
      const threadView = posts && episodeTopic ? clubThreadView(posts, threadQuery) : undefined;
      const shown = !threadView ? posts : threadQuery.thread
        ? [threadView.selected?.root, ...threadView.current.items] : threadView.current.items.map(thread => thread.root);
      const authors = new Set((shown ?? []).filter(Boolean).map(post => post.author));
      if (threadView?.selected) {
        const parents = new Map(threadView.selected.posts.map(post => [post.uri, post.author]));
        for (const post of threadView.current.items) if (parents.has(post.parent)) authors.add(parents.get(post.parent));
      }
      const profiles = await clubProfiles.publicViews(authors);
      const canEditProfile = access?.state === 'ready' && await canUseClubProfiles();
      if (canEditProfile) {
        for (const [did, profile] of profiles) profiles.set(did, clubProfiles.clubView(profileScope, did, profile));
      }
      if ((oauth && !viewer) || (host && !topic && access?.state === 'ready') || posts) {
        headers(res, live, { blueskyAvatars: true, clubAvatars: canEditProfile });
      }
      if (viewer && !browserIsCurrent()) return redirect(res, pathname + path.search);
      const state = pageSession();
      const discussionLink = topic && clubThreadLink(topic.path, threadQuery);
      const returnToDiscussion = managing ? discussionReturn(path.searchParams.get('next')) : undefined;
      const accountLink = accountMode && viewer ? clubAccountLink(managing ? manageLink(returnToDiscussion) : discussionLink ?? root) : undefined;
      return send(res, 200, renderClub({ origin: appOrigin, shareOrigin: clubOrigin ?? appOrigin, topic, appearance,
        path: root, sharePath: permanentPath, startClub: !hosted && rehearsal ? new URL(clubStart, clubOrigin ?? origin).href : undefined,
        resumePath: !hosted && root === pilotClubPath && oauth && !viewer && mayAdoptLegacy
            && browser?.hostLogin === undefined ? clubResumePath : undefined,
        canSignIn: Boolean(oauth), canEditProfile, csrf: state?.csrf, viewer, host, access, accountMode, managing, canManage, canBulkInvite, accountLink,
        manageLink: manageLink(discussionLink), returnToDiscussion,
        spaceUri: posts && space.uri, event: clubEventsByPath.get(clubPath + pathname.slice(root.length)), status, threadQuery, threadView, profiles }), 'text/html; charset=utf-8');
    }
    if (!oauth || req.method !== 'POST' || !clubActions.has(action) || (action === 'manage' && !accountMode)) return send(res, 404, 'Not found');
    const limit = action === 'invite-members' ? clubInviteFormBytes : action === 'post' ? 64_000 : undefined;
    const form = await readForm(req, limit);
    if (req.headers.origin !== appOrigin || !validCsrf(form?.get('_csrf'), formBrowser) || !browserIsCurrent()) return send(res, 403, 'Club form expired.');
    const topic = clubTopic(form.get('topic'), root);
    const episodeTopic = isEpisodeTopic(topic);
    const landing = unpublished ? root + '/setup' : accountMode && (action === 'create' || action === 'member') ? root + '/manage' : topic?.path ?? root;
    const back = notice => redirect(res, `${landing}${notice ? `?notice=${notice}` : ''}`);
    if (action === 'login' || managing) {
      const input = form.get('handle')?.trim();
      const entered = isActorDid(input) ? input : parseHandle(input);
      let identifier = accountMode ? (unpublished ? space.authority : viewer ?? entered)
        : form.get('as') === 'host' ? space.authority : entered;
      if (!identifier) return send(res, 400, 'Enter your Atmosphere handle or DID.');
      const hostLogin = accountMode ? (unpublished || managing) : identifier === space.authority;
      if (unpublished && (!hostLogin || (viewer && !host))) return send(res, 403, 'Use the rehearsal account to host this club.');
      const context = {
        thread: clubThreadKey(form.get('thread')), message: clubThreadKey(form.get('message')),
        sort: form.get('sort') === 'oldest' ? 'oldest' : undefined,
        page: /^[1-9]\d{0,5}$/.test(form.get('page') ?? '') ? form.get('page') : undefined,
      };
      if (accountMode && !hostLogin) {
        if (!isActorDid(identifier)) {
          try { identifier = (await oauth.client.identityResolver.resolve(identifier, { signal: AbortSignal.timeout(5000) })).did; }
          catch {
            return send(res, 400, renderClubAuthRetry('We could not verify that Atmosphere handle. Check it and try again.',
              clubThreadLink(landing, context)), 'text/html; charset=utf-8');
          }
          if (!isActorDid(identifier) || !browserIsCurrent()) return send(res, 403, 'Club form expired.');
        }
        if (identifier === space.authority) {
          const next = clubThreadLink(topic?.path ?? root, context);
          if (!viewer) return beginClubAccountLogin(req, res, identifier, next);
          return redirect(res, grant === 'host' ? next : manageLink(topic && next));
        }
      }
      const attempt = persistBrowser(store, null, browserScope, { topic: topic?.key, hostLogin: hostLogin && (accountMode || Boolean(hosted)),
        permanent: root === permanentPath, manage: managing, accountId: account?.id, tracked: Boolean(grantKey),
        returnTo: managing ? discussionReturn(form.get('next')) : undefined,
        expectedDid: accountMode && isActorDid(identifier) ? identifier : undefined,
        ...(episodeTopic ? context : {}),
      });
      let url;
      try { url = await oauth.client.authorize(identifier, { state: attempt.id, scope: hostLogin ? oauth.hostScope : oauth.memberScope }); }
      catch {
        store.delete(browserScope.bucket, attempt.id);
        const next = managing ? manageLink(attempt.returnTo) : clubThreadLink(landing, context);
        return send(res, 400, renderClubAuthRetry('TV Club could not start authorization. Check your Atmosphere account and try again.', next), 'text/html; charset=utf-8');
      }
      const started = store.transaction(() => {
        if (!browserIsCurrent()) return false;
        if (browser) store.delete(browserScope.bucket, browser.id);
        if (grantKey) {
          const previous = store.get(clubGrantAttempts, grantKey);
          if (previous) store.delete(browserScope.bucket, previous);
          store.set(clubGrantAttempts, grantKey, attempt.id, Date.now() + BROWSER_TTL);
        }
        return true;
      });
      if (!started) {
        store.delete(browserScope.bucket, attempt.id);
        return send(res, 403, 'Club sign-in changed. Reopen the club and try again.');
      }
      setBrowser(res, attempt.id, live, browserScope);
      return redirect(res, url.href);
    }
    if (!viewer) return send(res, 401, 'Sign in to join the discussion.');
    if (action === 'logout') {
      if (accountMode) {
        replaceClubAccount(req, res, null, { signedOut: true });
        return back();
      }
      store.delete(browserScope.bucket, browser.id);
      try { await (await oauth.client.restore(viewer)).signOut(); } catch { /* Clear the local session as well. */ }
      setBrowser(res, null, live, browserScope);
      expireLegacyCookie();
      return back();
    }
    if (action === 'post' && !canDiscuss) return send(res, 403, 'Authorize access to this club before posting.');
    if (action !== 'post' && !canManage) return send(res, 403, 'Host permissions are required to manage this Space.');
    if (action === 'invite-preview' || action === 'invite-members') {
      if (!canBulkInvite) return json(res, 503, { status: 'unavailable' });
      const scope = [formBrowser.id, appOrigin, permanentPath];
      try {
        if (action === 'invite-preview') {
          const result = await clubInvites.preview({ scope, authority: space.authority, viewer, space,
            account: form.get('account'), source: form.get('source'), following: form.get('following') === '1'
              ? { query: form.get('query') ?? '', cursor: form.get('cursor') ?? '' } : undefined });
          if (!browserIsCurrent()) return json(res, 403, { status: 'expired' });
          return json(res, result.status === 'ready' ? 200 : 400, result);
        }
        const result = await clubInvites.confirm(form, scope, dids => space.inviteMembers(viewer, dids, browserIsCurrent));
        if (!browserIsCurrent()) return json(res, 403, { status: 'expired' });
        const status = { ready: 200, 'invalid-selection': 400, pending: 409, uncertain: 503 }[result.status];
        return json(res, status, result);
      } catch {
        return json(res, 503, { status: 'unavailable' });
      }
    }
    let replyThread;
    try {
      if (action === 'post') {
        const text = form.get('text');
        if (!topic || !isClubText(text)) return send(res, 400, 'Enter a message of up to 1,000 characters.');
        const subject = form.get('subject')?.trim() || undefined;
        const root = form.get('root') ?? undefined;
        const parent = form.get('parent') ?? undefined;
        if (subject && !isClubSubject(subject)) return send(res, 400, 'Use a shorter thread title.');
        if ((root !== undefined && root.length > 2048) || (parent !== undefined && parent.length > 2048)) {
          return send(res, 400, 'Check the reply target.');
        }
        if (episodeTopic && root && parent) replyThread = clubPostKey(root);
        const uri = await space.post(viewer, topic.key, text, { subject, root, parent });
        if (episodeTopic && uri) {
          const thread = replyThread ?? clubPostKey(uri);
          if (!root) store.insert('club-thread-link', threadAddressKey(topic.key, thread), { uri });
          return redirect(res, clubThreadLink(topic.path, { thread, message: root ? clubPostKey(uri) : undefined, notice: 'posted' }));
        }
        return back('posted');
      }
      if (action === 'create') {
        await space.create(viewer);
        return back('created');
      }
      const change = form.get('action');
      if (!['invite', 'revoke'].includes(change)) return send(res, 400, 'Choose an access change.');
      await space.member(viewer, form.get('member')?.trim().replace(/^@/, '').toLowerCase(), change === 'invite', browserIsCurrent);
      return back(change === 'invite' ? 'invited' : 'revoked');
    } catch {
      if (replyThread) return redirect(res, clubThreadLink(topic.path, { thread: replyThread, notice: 'post-failed' }));
      return back(`${action}-failed`);
    }
  }

  function catalogRecordPage(snapshot, record, paths) {
    const episode = bySubject.get(record.uri)?.episode;
    const programmeLinks = snapshot.did === catalogDid
      ? episode?.bbcProgrammes ?? bbcProgrammeLinks(record.kind, record.rkey) : [];
    return renderCatalogRecord({ snapshot, record, episodeUrl: episode && episodeSharePath(episode), programmeLinks, paths });
  }

  return createServer(async (req, res) => {
    headers(res, live);
    const head = req.method === 'HEAD';
    try {
      const path = new URL(req.url, origin);
      if (path.origin !== origin) return send(res, 400, 'Invalid request', undefined, head);
      const safeRead = req.method === 'GET' || head;
      const clubRoute = path.pathname === clubPath || path.pathname.startsWith(`${clubPath}/`);
      const permanentPilotRoute = hostedClubRoot(path.pathname) === pilotClubPath;
      const legacyOAuth = path.pathname === `${clubPath}/oauth-client-metadata.json` || path.pathname === `${clubPath}/oauth/callback`;
      const requestHost = req.headers.host?.toLowerCase();
      const onClubHost = tvClubHost && requestHost === tvClubHost;
      const onPreviewHost = tvClubPreviewHost && requestHost === tvClubPreviewHost;
      if (!docsOnly && clubAccountOAuth && (onClubHost || !clubOrigin)
        && (path.pathname === '/account' || path.pathname.startsWith('/account/'))) {
        return await serveClubAccount(req, res, path, head);
      }
      if (!docsOnly && safeRead && path.pathname === clubResumePath && (onClubHost || !clubOrigin)) {
        const legacyScope = onClubHost ? legacyTvClubBrowser : clubBrowser;
        let resumed = false;
        if (!head && clubAccountOAuth) {
          const account = readBrowser(req, store, clubAccountBrowser);
          const legacy = readBrowser(req, store, legacyScope);
          if (account && !account.viewer && !account.signedOut && !account.pendingLogin && legacy?.viewer) {
            replaceClubAccount(req, res, legacy.viewer);
            resumed = true;
          }
        } else if (!head) {
          resumed = resumeClubBrowser(req, res, store, live, legacyScope, onClubHost ? tvClubBrowser : standaloneClubBrowser, true);
        }
        res.writeHead(resumed ? 200 : 204);
        return res.end();
      }
      if (!docsOnly && path.pathname.startsWith('/@')) {
        const target = clubAliasAt(path.pathname);
        const root = safeRead && target && store.clubForAlias(target.alias);
        const available = root === pilotClubPath || (hostedClubSpace && root && store.get(hostedClubs, root)?.status === 'ready');
        const suffix = target?.suffix === '/' ? '' : target?.suffix;
        if (!available || /^\/oauth(?:\/|-)/.test(suffix)) return send(res, 404, 'Club page not found.', undefined, head);
        return redirectClubUrl(res, clubOrigin ?? origin, path, root, suffix);
      }
      if (!docsOnly && (!clubOrigin || onClubHost)) {
        if (safeRead && path.pathname === clubStart && rehearsal) return redirect(res, rehearsal.path + '/setup');
        const root = hostedClubRoot(path.pathname);
        if (root === pilotClubPath) return await serveClub(req, res, path, head, { separateHost: onClubHost, root });
        if (root) {
          if (!hostedClubSpace) return send(res, 404, 'Club page not found.', undefined, head);
          const candidate = rehearsal?.path === root ? rehearsal : undefined;
          const club = store.get(hostedClubs, root) ?? candidate;
          if (!club || (club.status !== 'ready' && !candidate)) return send(res, 404, 'Club page not found.', undefined, head);
          return await serveClub(req, res, path, head, { separateHost: onClubHost, hosted: club });
        }
      }
      if (!docsOnly && (onClubHost || onPreviewHost) && path.pathname !== '/api/healthz') {
        if (onClubHost && clubRoute) {
          if (!safeRead || legacyOAuth) return await serveClub(req, res, path, head, { separateHost: true });
          resumeClubBrowser(req, res, store, live, legacyTvClubBrowser, tvClubBrowser);
          return redirectClubUrl(res, clubOrigin, path, pilotClubPath, path.pathname.slice(clubPath.length));
        }
        if (onClubHost && path.pathname === '/' && safeRead) {
          return send(res, 200, renderClubHome({ origin: clubOrigin, mediaOrigin: origin, pilotPath: pilotClubPath,
            startPath: rehearsal && clubStart, accountMode: Boolean(clubAccountOAuth),
            signedIn: Boolean(clubAccountOAuth && readBrowser(req, store, clubAccountBrowser)?.viewer) }), 'text/html; charset=utf-8', head);
        }
        if (!safeRead) return send(res, 404, 'Not found');
        const clubEndpoint = ['/api/actors/typeahead', '/.well-known/jwks.json', '/catalog.css'].includes(path.pathname)
          || assets.has(path.pathname);
        if (onPreviewHost && (path.pathname.endsWith('/oauth/callback') || path.pathname.endsWith('/oauth-client-metadata.json'))) {
          return send(res, 404, 'Not found', undefined, head);
        }
        if (onPreviewHost) {
          const root = clubRoute ? clubPath : hostedClubRoot(path.pathname);
          return root ? redirectClubUrl(res, clubOrigin, path, clubRoute ? pilotClubPath : root, path.pathname.slice(root.length))
            : permanentHostRedirect(res, clubOrigin, path);
        }
        if (!clubEndpoint) return permanentHostRedirect(res, origin, path);
      }
      if (!docsOnly && (path.pathname === '/watch-check' || path.pathname.startsWith('/watch-check/'))) {
        return await serveWatchCheck(req, res, path, head);
      }
      if (!docsOnly && (clubRoute || permanentPilotRoute)) {
        const root = permanentPilotRoute ? pilotClubPath : clubPath;
        const signedIn = readBrowser(req, store, standaloneClubBrowser)?.viewer || readBrowser(req, store, clubBrowser)?.viewer;
        if (clubOrigin && safeRead && !legacyOAuth && !signedIn) {
          return redirectClubUrl(res, clubOrigin, path, pilotClubPath, path.pathname.slice(root.length));
        }
        return await serveClub(req, res, path, head, { root });
      }
      if (req.method === 'GET' || head) {
        if (docsOnly && path.pathname === '/') return redirect(res, '/docs');
        if (path.pathname === '/api/healthz') return json(res, 200, { status: 'ok', sha: process.env.GIT_SHA ?? 'dev', version }, head);
        if (path.pathname === '/docs/') {
          res.writeHead(308, { Location: '/docs' });
          return res.end();
        }
        if (path.pathname === '/docs/patterns/accounts') {
          const actors = patternAccounts(path.searchParams.get('q'));
          return actors ? json(res, 200, { actors }, head) : json(res, 503, { status: 'unavailable' }, head);
        }
        if (path.pathname === '/llms.txt' || path.pathname === '/docs' || path.pathname.startsWith('/docs/')) {
          const doc = await documentation(path.pathname, origin, { catalogBrowser: Boolean(catalogBrowser), searchParams: path.searchParams });
          if (!doc) return send(res, 404, 'Documentation not found', undefined, head);
          res.setHeader('Cache-Control', 'public, max-age=300');
          res.setHeader('Access-Control-Allow-Origin', '*');
          return send(res, 200, doc.body, doc.type, head);
        }
        if (path.pathname === '/catalog.css') {
          const css = await readFile(new URL('../public/catalog.css', import.meta.url));
          res.setHeader('Cache-Control', 'public, max-age=300');
          return send(res, 200, css, 'text/css; charset=utf-8', head);
        }
        const assetType = (docsOnly ? patternAssets : assets).get(path.pathname);
        if (assetType) {
          res.setHeader('Cache-Control', 'public, max-age=300');
          const asset = await readFile(new URL(`../public${path.pathname}`, import.meta.url));
          return send(res, 200, asset, assetType, head);
        }
        if (!docsOnly && path.pathname === '/events/') {
          res.writeHead(308, { Location: '/events' + path.search });
          return res.end();
        }
        if (!docsOnly && path.pathname === '/events') {
          const show = path.searchParams.get('show') || '';
          if (show && !/^[a-z0-9-]{1,96}$/.test(show)) return send(res, 400, 'Invalid show filter', undefined, head);
          const { snapshot, catalog, events } = await readEpisodeEvents();
          const status = snapshot.unavailable && snapshot.unavailable === snapshot.publishers ? 503 : 200;
          res.setHeader('Cache-Control', snapshot.unavailable || !catalog ? 'no-store' : 'public, max-age=30');
          return send(res, status, renderEventCalendar({ events, show, snapshot, catalogAvailable: Boolean(catalog) }),
            'text/html; charset=utf-8', head);
        }
        if (path.pathname.startsWith('/catalog/') && path.pathname.endsWith('/')) {
          const canonical = path.pathname.slice(0, -1);
          if ((catalogBrowser && catalogIndexes.has(canonical)) || (!docsOnly && navigation.get(canonical))) {
            res.writeHead(308, { Location: canonical + path.search });
            return res.end();
          }
        }
        if (/^\/(?:shows|franchises)(?:\/.*)?\/$/.test(path.pathname)) {
          const clean = path.pathname.slice(0, -1);
          const route = navigation.get(clean);
          if (route?.html || route?.episodePath) {
            res.writeHead(308, { Location: (route.episodePath ?? clean) + path.search });
            return res.end();
          }
        }
        const browsePage = !docsOnly && navigation.get(path.pathname);
        if (browsePage?.retiredEpisode) return send(res, 404, 'Episode not found', undefined, head);
        if (browsePage?.episodePath) {
          res.writeHead(308, { Location: browsePage.episodePath + path.search });
          return res.end();
        }
        if (browsePage?.html) {
          const html = 'text/html; charset=utf-8';
          if (usesPublishedCatalog && browsePage.recordUri) {
            const snapshot = await catalogBrowser.current();
            if (!snapshot) return send(res, 503, renderCatalogUnavailable(), html, head);
            const record = snapshot.records.find(item => item.uri === browsePage.recordUri);
            if (record) return send(res, 200, path.pathname.startsWith('/shows/') ? browsePage.html
              : catalogRecordPage(snapshot, record, discussionPaths), html, head);
            return send(res, 404, 'Catalog record not found', undefined, head);
          }
          return send(res, 200, browsePage.html, html, head);
        }
        if (catalogBrowser && (path.pathname === '/catalog' || path.pathname.startsWith('/catalog/'))) {
          const html = 'text/html; charset=utf-8';
          const detail = /^\/catalog\/([a-z]+)\/([^/]+)$/.exec(path.pathname);
          const browse = path.pathname === '/catalog' || catalogIndexes.has(path.pathname);
          if (path.pathname === '/catalog/') {
            res.writeHead(308, { Location: `/catalog${path.search}` });
            return res.end();
          }
          let rkey;
          if (!browse) {
            if (!detail || !catalogBrowserKinds.includes(detail[1])) return send(res, 404, 'Catalog record not found', undefined, head);
            try { rkey = decodeURIComponent(detail[2]); } catch { return send(res, 400, 'Invalid record key', undefined, head); }
            if (!isStringFormat(rkey, 'record-key')) return send(res, 400, 'Invalid record key', undefined, head);
          }
          const snapshot = await catalogBrowser.current();
          if (!snapshot) return send(res, 503, renderCatalogUnavailable(), html, head);
          if (browse) {
            const requested = catalogIndexes.get(path.pathname) ?? path.searchParams.get('kind');
            const kind = catalogBrowserKinds.includes(requested) ? requested : '';
            const query = path.searchParams.get('q')?.trim().slice(0, 160) ?? '';
            const page = Number(path.searchParams.get('page') || 1);
            return send(res, 200, renderCatalogPage({
              snapshot, kind, query, page, showNavigation: !docsOnly, paths: navigation.catalogPaths,
            }), html, head);
          }
          const record = snapshot.records.find(record => record.kind === detail[1] && record.rkey === rkey);
          return record ? send(res, 200, catalogRecordPage(snapshot, record), html, head)
            : send(res, 404, 'Catalog record not found', undefined, head);
        }
        if (docsOnly) return send(res, 404, 'Not found', undefined, head);
        if (path.pathname === '/oauth-client-metadata.json' && at) {
          res.setHeader('Cache-Control', 'public, max-age=300');
          return json(res, 200, at.clientMetadata, head);
        }
        if (path.pathname === '/.well-known/jwks.json' && at) {
          res.setHeader('Cache-Control', 'public, max-age=300');
          return json(res, 200, at.jwks, head);
        }
        if (path.pathname === '/oauth/callback' && at && !head) {
          const browser = readBrowser(req, store);
          if (!browser) return send(res, 400, 'OAuth session expired. Please sign in again.');
          try {
            const result = await at.client.callback(path.searchParams);
            if (result.state !== browser.id || result.session.did === undefined) return send(res, 400, 'OAuth session mismatch.');
            if (pilotTester && result.session.did !== pilotTester.did) return send(res, 403, 'The pilot test account is required.');
            store.delete('browser', browser.id);
            newBrowser(store, res, live, { did: result.session.did });
            return redirect(res, episodePath(browser.episodeId ?? DEFAULT_EPISODE, 'signed-in'));
          } catch {
            return send(res, 400, 'The PDS could not finish sign-in. Return to the episode and try again.');
          }
        }
        if (path.pathname === '/api/actors/typeahead' && (at || clubSpace?.oauth)) {
          if (head) return json(res, 200, {}, true);
          try {
            const actors = await searchBlueskyActors(path.searchParams.get('q'), { fetchImpl });
            return json(res, 200, { actors });
          } catch {
            return json(res, 503, { status: 'unavailable' });
          }
        }
        if (path.pathname === '/api/resolve') {
          const supplied = path.searchParams.get('url');
          const input = supplied && supplied.length <= 2000 ? supplied : null;
          const { status, mapping, episode } = await discovery.resolve(input);
          if (status === 'matched') return publicJson(res, 200, { mapping, episode: withShareUrl(episode) }, head);
          const code = status === 'unresolved' ? 404 : status === 'ambiguous' ? 409 : 503;
          return publicJson(res, code, { status }, head);
        }
        if (path.pathname === '/api/catalog') {
          const scope = path.searchParams.get('scope');
          if (scope !== null && !catalogBackfillScopes.includes(scope)) return publicJson(res, 404, { status: 'unknown-catalog-scope' }, head);
          if (!catalogDid) return publicJson(res, 503, { status: 'catalog-identity-unconfigured' }, head);
          const records = scope ? buildBackfillRecords(scope, mediaOptions) : buildCatalogRecords(mediaOptions);
          return publicJson(res, 200, { records }, head);
        }
        const api = /^\/api\/episodes\/([a-z\d-]+)\/?$/.exec(path.pathname);
        const episodePage = resolveFirstParty(origin + (api ? `/episodes/${api[1]}` : path.pathname));
        if (!episodePage) return send(res, 404, 'Episode not found', undefined, head);
        const canonicalPath = api ? `/api${episodePage.path}` : episodeSharePath(episodePage);
        if (path.pathname !== canonicalPath) {
          res.writeHead(308, { Location: canonicalPath + path.search });
          return res.end();
        }
        if (head && api) return publicJson(res, 200, null, true);
        if (head) return send(res, 200, '', 'text/html; charset=utf-8', true);
        const base = byId.get(episodePage.id);
        const [media, discussions, publishedEvents] = await Promise.all([
          discovery.forEpisode(base),
          visibleSelections(base.discussions, async entry => (await staticInspector(entry)) === true ? entry : null),
          !api && eventDirectory ? readEpisodeEvents() : undefined,
        ]);
        const { episode, series } = media;
        const listedMentions = listedMentionsFor(media);
        if (api) return publicJson(res, 200, summarizeMedia({ ...media, episode: withShareUrl(episode), discussions: [...discussions, ...await listedMentions] },
          catalogEpisodeEvents(media, { origin, catalogDid })));
        const events = publishedEvents ? publishedEvents.events.filter(event => event.episode.path === canonicalPath)
          : catalogEpisodeEvents(media, { origin, catalogDid }).map(event => ({
            name: event.record.name, date: event.date, startsAt: event.record.startsAt, inferred: event.startTimeBasis === 'inferred',
            source: event.sourceUrl, smoke: event.smokeSignalUrl, atmo: event.atmoRsvpUrl,
          }));
        const browser = readBrowser(req, store) ?? newBrowser(store, res, live);
        const viewer = browser.viewer;
        const moderator = viewer && (!live || modAccounts.has(viewer.did));
        const watchAvailable = !live || Boolean(viewer && at.watchSupport && await pilotCanWatch());
        const [replies, mentions, watching, reviewQueue] = await Promise.all([
          visibleSelections(store.list(repliesFor(episode.id), 25, 'listed'), entry => nativeReply(entry, episode, fetchImpl)),
          listedMentions,
          viewer && (live && watchAvailable ? at.watchSupport.get(viewer, media, at.client)
            .catch(error => error instanceof WatchSpaceUnconfirmedError ? 'unconfirmed' : null)
            : !live && Boolean(store.get(watchedBy(viewer), episode.id)?.watched)),
          moderator ? reviewQueueFor(media) : null,
        ]);
        const notice = path.searchParams.get('notice');
        if (live && !viewer) headers(res, live, { blueskyAvatars: true });
        return send(res, 200, renderEpisodePage({
          origin,
          episode: { ...withShareUrl(episode), slug: episode.id, atUri: episode.uri, seriesKey: series.key,
            seriesTitle: series.title, seriesReferences: series.referenceSources },
          showDescription: series.description,
          episodes: episodeNavigation,
          browseLinks: navigation.episodeLinks(episode.id),
          links: discussions.map(link => ({ ...link, spoilerPolicy: link.spoilers })),
          events,
          replies, mentions, viewer, watching: watching === true, enableWatch: watchAvailable && watching !== null,
          csrfToken: browser.csrf, notice: Object.hasOwn(messages, notice) ? messages[notice] : '', demoMode: !live,
          error: viewer && live && (!watchAvailable || watching === null || watching === 'unconfirmed') ? 'Private watch history is unavailable.' : '',
          canModerate: Boolean(moderator),
          reviewQueue: reviewQueue?.entries, unavailablePending: reviewQueue?.unavailable,
          automaticReview: Boolean(moderator && mentionDiscovery), reviewOpen: path.searchParams.get('review') === '1',
          moderationEntries: moderator ? store.list(mentionsFor(episode.id), 30, 'listed') : [],
        }), 'text/html; charset=utf-8');
      }

      if (docsOnly || req.method !== 'POST' || !mutationPaths.has(path.pathname)) return send(res, 404, 'Not found');
      if (req.headers.origin && req.headers.origin !== origin) return send(res, 403, 'Invalid origin');
      const form = await readForm(req);
      const browser = readBrowser(req, store);
      if (!form || !validCsrf(form.get('_csrf'), browser)) return send(res, 403, 'Form expired. Reload the episode and try again.');
      const id = form.get('episode') || DEFAULT_EPISODE;
      const media = byId.get(id);
      if (!media) return send(res, 404, 'Episode not found');
      const { episode } = media;
      const back = notice => redirect(res, episodePath(id, notice));
      const viewer = browser.viewer;
      if (path.pathname === '/login') {
        const handle = parseHandle(form.get('handle'));
        if (!handle) return back('invalid-handle');
        if (at) {
          if (pilotTester && handle !== pilotTester.handle) return send(res, 403, 'The pilot test account is required.');
          store.delete('browser', browser.id);
          const attempt = newBrowser(store, res, live);
          store.set('browser', attempt.id, { ...attempt, episodeId: id }, Date.now() + BROWSER_TTL);
          const scope = await pilotCanWatch() ? at.scope : at.scope.split(' ').filter(permission => !permission.startsWith('space:')).join(' ');
          return redirect(res, (await at.client.authorize(handle, { state: attempt.id, scope })).href);
        }
        store.delete('browser', browser.id);
        newBrowser(store, res, false, { handle, did: `demo:${handle}` });
        return back('signed-in');
      }
      if (path.pathname === '/logout') {
        store.delete('browser', browser.id);
        if (at && viewer) {
          try { await (await at.client.restore(viewer.did)).signOut(); } catch { /* Clear the browser session either way. */ }
        }
        setBrowser(res, null, live);
        return back('signed-out');
      }
      if (!viewer) return send(res, 401, 'Sign in to continue.');
      if (path.pathname === '/episode/reply') {
        const text = form.get('text')?.trim();
        if (!isPublicReactionText(text)) return back('invalid-reply');
        const createdAt = new Date().toISOString();
        const key = randomUUID();
        const entry = { key, author: viewer.handle ?? viewer.did, createdAt, status: 'listed' };
        if (at) {
          const record = { $type: REPLY_COLLECTION, episode: episode.uri, text, createdAt };
          if (!isPublicReaction(record, episode.uri)) return back('invalid-reply');
          const session = await at.client.restore(viewer.did);
          const result = await xrpc(session, 'com.atproto.repo.putRecord', {
            repo: viewer.did, collection: REPLY_COLLECTION, rkey: key, record,
          });
          const expectedUri = `at://${viewer.did}/${REPLY_COLLECTION}/${key}`;
          if (result.uri !== expectedUri) return back('action-failed');
          Object.assign(entry, { uri: expectedUri, did: viewer.did });
        } else entry.text = text;
        store.set(repliesFor(id), key, entry);
        return back('reply-added');
      }
      if (path.pathname === '/episode/mention') {
        const link = form.get('url');
        if (!link || link.length > 2048) return back('invalid-mention');
        const current = await discovery.forEpisode(media);
        if (!current.episodeAvailable) return back('episode-unavailable');
        const result = await inspector(link, { media: current, fetchImpl });
        if (result.status !== 'eligible') return back('invalid-mention');
        const key = result.post.uri;
        const bucket = mentionsFor(id);
        if (!store.get(bucket, key)) store.insert(bucket, key, { key, url: result.post.url, status: 'pending' });
        return back('mention-added');
      }
      if (path.pathname === '/episode/moderate') {
        if (live && !modAccounts.has(viewer.did)) return send(res, 403, 'Directory moderator access required.');
        const key = form.get('key');
        const action = form.get('action');
        const native = form.get('target') === 'reply';
        const bucket = native ? repliesFor(id) : mentionsFor(id);
        const entry = key && store.get(bucket, key);
        if (!entry || !(native ? action === 'remove' : ['list', 'remove'].includes(action))) return send(res, 400, 'Unknown directory entry or decision.');
        if (action === 'list') {
          const current = await discovery.forEpisode(media);
          if (!current.episodeAvailable) return back('episode-unavailable');
          const result = await inspector(entry.url, { media: current, fetchImpl });
          if (result.status !== 'eligible' || result.post.uri !== entry.key) return back('invalid-mention');
        }
        const updated = { ...entry, status: action === 'list' ? 'listed' : 'removed' };
        if (native) store.set(bucket, key, updated);
        else if (!store.setIfStatus(bucket, key, entry.status, updated)) return back('moderation-changed');
        return back('moderated');
      }
      if (path.pathname === '/episode/watch') {
        const watched = form.get('watched') === 'true';
        if (at) {
          if (!at.watchSupport || !await pilotCanWatch()) return send(res, 503, 'Private Spaces are unavailable.');
          try { await at.watchSupport.set(viewer, media, watched, at.client); } catch { return back('watch-unavailable'); }
        } else store.set(watchedBy(viewer), id, { watched });
        return back('watch-saved');
      }
    } catch (err) {
      console.error('Request failed:', err.name);
      if (!res.headersSent) return send(res, 502, 'This request could not be completed. Please try again.', undefined, head);
      res.end();
    }
  });
}

export async function start(env = process.env) {
  process.umask(0o077);
  const port = Number(env.PORT || 3000);
  const live = Boolean(env.PUBLIC_URL);
  const docsOnly = env.DOCS_ONLY === '1';
  const origin = normalizeOrigin(env.PUBLIC_URL || `http://127.0.0.1:${port}`, live);
  const host = env.BIND_HOST || (live ? '0.0.0.0' : '127.0.0.1');
  if (!live && !docsOnly && !['127.0.0.1', 'localhost', '::1'].includes(host)) throw new Error('Demo mode must listen on loopback');
  if (live && !docsOnly && (!isActorDid(env.AT_CATALOG_DID) || !env.AT_OAUTH_PRIVATE_JWK)) {
    throw new Error('Live mode needs AT_CATALOG_DID and AT_OAUTH_PRIVATE_JWK');
  }
  const store = docsOnly ? null : openStore(env.DB_PATH || `.data/${live ? 'live' : 'demo'}.sqlite`);
  const at = live && !docsOnly ? await buildAtproto({ origin, privateJwk: env.AT_OAUTH_PRIVATE_JWK, store, watchSupport: personalWatch }) : null;
  const pilotTester = at && env.PILOT_TEST_DID ? { did: env.PILOT_TEST_DID, handle: parseHandle(env.PILOT_TEST_HANDLE) } : undefined;
  if (pilotTester && (!isActorDid(pilotTester.did) || !pilotTester.handle)) throw new Error('Pilot tester must have a DID and a valid handle');
  const watchCheck = pilotTester ? await buildAtproto({ origin, privateJwk: env.AT_OAUTH_PRIVATE_JWK, store, watchCheck: true }) : undefined;
  const clubAuthority = at && env.TV_CLUB_AUTHORITY_DID;
  const clubSpace = clubAuthority ? createClubSpace({ authority: clubAuthority,
    oauth: await buildAtproto({ origin, privateJwk: env.AT_OAUTH_PRIVATE_JWK, store, clubAuthority }),
  }) : undefined;
  const clubOrigin = !docsOnly && env.TV_CLUB_PUBLIC_URL ? normalizeOrigin(env.TV_CLUB_PUBLIC_URL, live) : undefined;
  const clubPreviewOrigin = !docsOnly && env.TV_CLUB_PREVIEW_URL ? normalizeOrigin(env.TV_CLUB_PREVIEW_URL, live) : undefined;
  if (clubOrigin === origin || (clubPreviewOrigin && (!clubOrigin || [origin, clubOrigin].includes(clubPreviewOrigin)))) {
    throw new Error('TV Club origins must be distinct from the Media Discussions origin and each other');
  }
  const clubAccountOAuth = at && (clubOrigin || clubSpace) ? await buildAtproto({ origin: clubOrigin ?? origin,
    privateJwk: env.AT_OAUTH_PRIVATE_JWK, store, clubAccount: true }) : undefined;
  const tvClubSpace = clubAuthority && clubOrigin ? createClubSpace({ authority: clubAuthority,
    oauth: await buildAtproto({ origin: clubOrigin, privateJwk: env.AT_OAUTH_PRIVATE_JWK, store, clubAuthority, separateClubOrigin: true }),
  }) : undefined;
  const hostedClubSpace = tvClubSpace && (async ({ authority, key, path }) => createClubSpace({ authority, key,
    oauth: await buildAtproto({ origin: clubOrigin, privateJwk: env.AT_OAUTH_PRIVATE_JWK, store,
      clubAuthority: authority, hostedClub: { key, path } }),
  }));
  const mappingPublisherDids = live && !docsOnly
    ? (env.MAPPING_PUBLISHER_DIDS ?? env.AT_CATALOG_DID).split(',').map(did => did.trim()).filter(Boolean) : [];
  const mappingDirectory = mappingPublisherDids.length ? createMappingDirectory(mappingPublisherDids) : undefined;
  const publicCatalogDid = env.PUBLIC_CATALOG_DID || (!docsOnly ? env.AT_CATALOG_DID : undefined);
  const catalogBrowser = publicCatalogDid ? createCatalogBrowser(publicCatalogDid) : undefined;
  const episodeCatalog = !docsOnly && env.AT_CATALOG_DID && publicCatalogDid !== env.AT_CATALOG_DID
    ? createCatalogBrowser(env.AT_CATALOG_DID) : undefined;
  const eventDids = docsOnly ? [] : (env.EVENT_PUBLISHER_DIDS || env.AT_CATALOG_DID || '')
    .split(',').map(did => did.trim()).filter(Boolean);
  const eventDirectory = eventDids.length ? createEventDirectory(eventDids) : undefined;
  const mentionDiscovery = live && !docsOnly && env.MENTION_INDEX_URL !== 'off'
    ? createBlueskyMentionDiscovery(env.MENTION_INDEX_URL || undefined) : undefined;
  const server = createEpisodeServer({ origin, store, at, docsOnly, catalogDid: env.AT_CATALOG_DID || undefined,
    moderators: env.DIRECTORY_MODERATOR_DIDS?.split(',').map(did => did.trim()), mappingDirectory, mappingPublisherDids, catalogBrowser,
    pilotTester, watchCheck, clubSpace, tvClubSpace, clubOrigin, clubPreviewOrigin, hostedClubSpace, clubAccountOAuth,
    episodeCatalog, eventDirectory, mentionDiscovery });
  server.on('close', () => store?.close());
  const mode = docsOnly ? 'docs' : live ? 'live' : 'demo';
  server.listen(port, host, () => console.log(`Media Discussions ${version} ${mode} listening at ${origin}`));
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await start();
}
