import { replyAccessMethod, nativeReplyAccess } from './native-reply-access.mjs';
import { OAuthCallbackError } from '@atproto/oauth-client-node';
import { createAppLog } from './app-log.mjs';
import { createRequestObserver, routeFamily } from './runtime-log.mjs';
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { buildBackfillRecords, buildCatalogRecords, catalogBackfillScopes, listEpisodes, isActorDid } from './media.mjs';
import { buildNumberingPreview, lookupNumbering, parseNumberingQuery } from './numbering.mjs';
import { blueskyAvatarSource, searchBlueskyActors } from './bluesky.mjs';
import { createBlueskyDirectory } from './bluesky-directory.mjs';
import { inspectStaticDiscussion } from './discussion-visibility.mjs';
import { renderEpisodePage } from './view.mjs';
import { buildAtproto, PdsRequestError, REPLY_COLLECTION, xrpc } from './atproto.mjs';
import { openStore } from './store.mjs';
import { personalWatch, WatchSpaceUnconfirmedError } from './watch.mjs';
import { isPublicReaction, isPublicReactionText, readPublicReaction } from './public-reaction.mjs';
import { createMappingDirectory } from './mapping-directory.mjs';
import { createEpisodeDiscovery } from './episode-discovery.mjs';
import { createBlueskyMentionDiscovery } from './mention-discovery.mjs';
import { isStringFormat } from '@atproto/lex';
import { catalogBrowserKinds, createCatalogBrowser } from './catalog-browser.mjs';
import { renderCatalogPage, renderCatalogRecord, renderCatalogUnavailable, renderNeuromancerReview } from './catalog-view.mjs';
import { createFranchiseNavigation, episodeSharePath } from './franchise-navigation.mjs';
import { bbcProgrammeLinks } from './bbc-programmes.mjs';
import { checkPilotWatch, renderWatchCheck } from './watch-check.mjs';
import { publicRepoFetch, resolvePublisher } from './publisher-repo.mjs';
import { boundedOAuthFetch } from './oauth-fetch.mjs';
import { documentation, version } from './public-docs.mjs';
import { clubCalendar, clubPath, renderClub, renderClubAppearance, renderClubHero, renderClubProfile } from './club.mjs';
import { bindEpisodeTopic, clubEpisodeTopics, clubTopic, clubTopicAt, isEpisodeTopic, supportsThreads } from './club-topics.mjs';
import { clubEpisodeProgress, consumeWatchIntent } from './club-progress.mjs';
import { clubPostKey, clubThreadView } from './club-threads.mjs';
import { clubDestination, clubThreadQuery, clubThreadLink } from '../public/club-destination.mjs';
import { createCoverPublication } from './club-cover-publication.mjs';
import { readClubAppearance, readClubAppearanceForm, saveClubAppearance } from './club-appearance.mjs';
import { createClubSpace, clubWriteFailure, isClubSubject, isClubText, verifiedClubHandle, verifiedInviteAccount } from './club-space.mjs';
import { clubInviteFormBytes, createClubInvites } from './club-invites.mjs';
import { clubAvatarLimit, createClubProfiles } from './club-profile.mjs';
import { catalogEpisodeEvents, clubEpisodeEvents, configuredEventCatalogOrigin, neuromancerPublicationOrigin, neuromancerReleaseAtPilotPath, neuromancerShowPath } from './episode-events.mjs';
import { isNeuromancerEpisode, verifiedNeuromancerEpisodes } from './neuromancer-catalog.mjs';
import { createEventDirectory } from './event-directory.mjs';
import { projectEpisodeEvents, renderEventCalendar } from './event-view.mjs';
import { patternAccounts } from './pattern-library.mjs';
import { clubStart, hostedClubRoot, rehearsalClub, rehearsalHostDids, renderClubSetup } from './club-onboarding.mjs';
import { createClubPublication } from './club-publication.mjs';
import { clubAlias, clubAliasAt, clubSlug, myClubsPath, pilotClubPath } from './club-address.mjs';
import { renderClubHome, renderHostWaitlist, renderMyClubs } from './club-home.mjs';
import { createHostWaitlist, waitlistContact, waitlistPath, receiptPath } from './host-waitlist.mjs';
import { clubAccountLink, clubAccountReturn, clubInviteReturn, renderClubAccessPage, renderClubAccount, renderClubAuthRetry } from './club-account.mjs';
import { createClubVisibility } from './club-visibility.mjs';
import { clubAccountBrowser, clubManageLink, createClubConsent } from './club-consent.mjs';
import { clubManifest, clubManifestPath, clubPwaAssets } from './club-pwa.mjs';
import { createMyClubs } from './my-clubs.mjs';
import { createClubDepartures, departurePage, leaveControl } from './club-departure.mjs';
import { createClubAccess } from './club-access.mjs';
import { CopyCatalogError, englishCopy } from './copy.mjs';

const DEFAULT_EPISODE = '73-yards';
const catalogIndexes = new Map([['/catalog/show', 'series'], ['/catalog/season', 'season'], ['/catalog/episode', 'episode']]);
const COOKIE = 'media_pilot';
const mainBrowser = { cookie: COOKIE, path: '/', bucket: 'browser' };
const checkBrowser = { cookie: 'media_watch_check', path: '/watch-check', bucket: 'watch-check-browser' };
const clubBrowser = { cookie: 'media_club', path: clubPath, bucket: 'club-browser' };
const legacyTvClubBrowser = { ...clubBrowser, bucket: 'tvclub-browser' };
const tvClubBrowser = { ...legacyTvClubBrowser, cookie: 'media_tvclub', path: '/clubs' };
const standaloneClubBrowser = { ...tvClubBrowser, bucket: clubBrowser.bucket };
const clubResumePath = `${clubPath}/resume`;
const BROWSER_TTL = 7 * 24 * 60 * 60 * 1000;
const messageFormatPath = '/assets/intl-messageformat.mjs';
const messageFormatAsset = new URL('./intl-messageformat.iife.js', import.meta.resolve('intl-messageformat'));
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
  ['/club-setup.js', 'text/javascript; charset=utf-8'],
  ['/club-skin.js', 'text/javascript; charset=utf-8'],
  ['/club-skins.css', 'text/css; charset=utf-8'],
  ['/club-dialup.svg', 'image/svg+xml'],
  ['/club-iris.svg', 'image/svg+xml'],
  ['/club-orbit.svg', 'image/svg+xml'],
  ['/club-stars.svg', 'image/svg+xml'],
  ['/club-account.mjs', 'text/javascript; charset=utf-8'],
  ['/club-destination.mjs', 'text/javascript; charset=utf-8'],
  ['/club-avatar.js', 'text/javascript; charset=utf-8'],
  ['/club-resume.js', 'text/javascript; charset=utf-8'],
  ['/club-invites.mjs', 'text/javascript; charset=utf-8'],
  [messageFormatPath, 'text/javascript; charset=utf-8'],
  ['/tvclub-home.css', 'text/css; charset=utf-8'],
  ['/og/73-yards.png', 'image/png'],
  ['/og/episode.png', 'image/png'],
]);
const mutationPaths = new Set(['/login', '/logout', '/episode/reply', '/episode/mention', '/episode/watch', '/episode/moderate']);
const clubActions = new Set(['participation', 'login', 'logout', 'create', 'member', 'post', 'manage', 'invite-preview', 'invite-members']);
const clubNotices = new Map([
  ['created', 'The invitation-only Space is ready.'], ['posted', 'Posted in the club Space.'],
  ['appearance-saved', 'The public club page was updated.'],
  ['create-failed', 'Space setup could not be confirmed. Sign out and use Host sign-in to renew your permissions before trying again.'],
  ['post-failed', 'The Space could not confirm your post. Check the thread before trying again.'],
  ['authorization-declined', 'You can try again when you’re ready to allow access.'],
]);
const clubMembershipNotices = new Map([
  ['invited', 'club.access.granted'],
  ['revoked', 'club.access.revoked'],
  ['member-failed', 'club.access.membershipUnconfirmed'],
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

function headers(res, live, { localImagePreview = false, blueskyAvatars = false, clubAvatars = false, installable = false } = {}) {
  const loginDestinations = live ? "'self' https:" : "'self'";
  const imageSources = "'self'" + (localImagePreview ? ' blob:' : '') + (blueskyAvatars ? ` ${blueskyAvatarSource}` : '') + (clubAvatars ? ' data:' : '');
  const pwa = installable ? "; manifest-src 'self'; worker-src 'self'" : '';
  res.setHeader('Content-Security-Policy', `default-src 'none'; style-src 'self'; script-src 'self'; img-src ${imageSources}; connect-src 'self'; form-action ${loginDestinations}; base-uri 'none'; frame-ancestors 'none'${pwa}`);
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

function sendClubManifest(res, path, head) {
  if (path.search) return send(res, 404, 'Not found', undefined, head);
  res.setHeader('Cache-Control', 'public, max-age=300');
  return send(res, 200, JSON.stringify(clubManifest), 'application/manifest+json; charset=utf-8', head);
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

export function createEpisodeServer({ origin, store, log, at = null, catalogDid, docsOnly = false, moderators = [], fetchImpl = fetch,
  inspector, staticInspector = inspectStaticDiscussion, mappingDirectory, mappingPublisherDids = [], catalogBrowser, pilotTester, watchCheck,
  pilotKem = resolvePublisher, clubSpace, tvClubSpace, clubOrigin, clubPreviewOrigin, hostedClubSpace, clubHandleFor = verifiedClubHandle, clubAccountOAuth,
  clubCleanup, clubWatchClientFor, clubProviderSignup = false, clubSignupKem = resolvePublisher, clubHostWaitlist = false, clubWaitlistContact,
  clubIdentityFetch = publicRepoFetch, clubRehearsalHostDids = [],
  episodeCatalog, eventDirectory, eventCatalogOrigin, mentionDiscovery, clubInviteAccount = verifiedInviteAccount, clubCopy = englishCopy }) {
  const live = Boolean(at);
  // A saved media session can outlive a change to the designated test account.
  function mediaViewer(viewer) {
    if (!live) return viewer;
    return pilotTester && viewer?.did === pilotTester.did ? viewer : null;
  }
  const testerRequired = 'Only the designated Media Discussions test account can sign in.';
  function oauthResult(flow, stage, outcome) {
    log?.emit('oauth.transition', { flow, stage, outcome });
  }
  function clubResult(operation, outcome) {
    log?.emit('club.operation', { operation, outcome });
  }
  async function providerCall(flow, stage, run) {
    try { return await run(); }
    catch (error) {
      oauthResult(flow, stage, 'unavailable');
      throw error;
    }
  }
  function consentResult(flow, stage, status) {
    const outcome = { started: 'started', accepted: 'accepted', declined: 'declined', 'invalid-state': 'expired',
      expired: 'expired', changed: 'superseded', 'wrong-account': 'wrong-account', 'wrong-host': 'wrong-account',
      failed: 'unavailable', unverified: 'unavailable', redirect: 'reused' }[status] ?? 'rejected';
    oauthResult(flow, stage, outcome);
  }
  const clubProfiles = createClubProfiles(store, fetchImpl);
  const departures = createClubDepartures({ store, cleanup: clubCleanup, profiles: clubProfiles });
  const signupEnabled = clubProviderSignup && Boolean(clubAccountOAuth?.startAccountSignup);
  const withdrawalEmail = !docsOnly && clubOrigin && (clubHostWaitlist || clubWaitlistContact)
    ? waitlistContact(clubWaitlistContact) : null;
  const submitHostRequest = withdrawalEmail && clubHostWaitlist && createHostWaitlist(store);
  const rehearsal = !docsOnly && hostedClubSpace && pilotTester ? rehearsalClub(pilotTester) : null;
  const publication = createClubPublication({ store, hosting: !docsOnly && Boolean(hostedClubSpace), log, rehearsal, requireAccount: signupEnabled,
    hostDids: clubAccountOAuth ? clubRehearsalHostDids : [], draftTtl: BROWSER_TTL });
  const visibility = createClubVisibility(store);
  const myClubs = createMyClubs({ store, publication,
    mayVisit: (space, viewer) => !departures.pending(space.uri, viewer), pilotSpace: clubOrigin ? tvClubSpace : clubSpace,
    hostedClubSpace: club => hostedClubSpace(visibility.withOAuthRoute(club)), visibilityFor: path => visibility.read(path).revision });
  const profileFetch = boundedOAuthFetch(clubIdentityFetch);
  const handleFor = (did, signal) => clubHandleFor(did, signal, profileFetch);
  function canSignUpFor(next) {
    if (!signupEnabled) return false;
    if (next === clubStart) return publication.start().kind === 'sign-in';
    if (!clubInviteReturn(next)) return false;
    const root = hostedClubRoot(new URL(next, origin).pathname) ?? pilotClubPath;
    // Site signup must reveal nothing about a hosted club's existence or audience.
    return root !== pilotClubPath || Boolean((clubOrigin ? tvClubSpace : clubSpace)?.oauth);
  }
  const clubConsent = createClubConsent({ store, publication, accountOAuth: clubAccountOAuth,
    handleFor, signupAllowed: canSignUpFor,
    persistBrowser: (viewer, scope, fields) => persistBrowser(store, viewer, scope, fields), browserTtl: BROWSER_TTL });
  const clubInvites = createClubInvites({ store, log, fetchImpl, resolveAccount: clubInviteAccount });
  const allMedia = docsOnly ? [] : listEpisodes({ catalogDid, publicOrigin: origin });
  const byId = new Map(allMedia.map(view => [view.episode.id, view]));
  const bySubject = new Map(allMedia.map(view => [view.episode.uri ?? view.episode.id, view]));
  const tvClubHost = clubOrigin && new URL(clubOrigin).host;
  const tvClubPreviewHost = clubPreviewOrigin && new URL(clubPreviewOrigin).host;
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
  const clubEvents = docsOnly ? [] : clubEpisodeEvents({ origin, catalogDid, eventCatalogOrigin });
  const publishesNeuromancerEventsHere = Boolean(catalogDid && origin === neuromancerPublicationOrigin(catalogDid, origin, eventCatalogOrigin));
  const clubEventsByPath = new Map(clubEvents.map(event => [event.episodePage, event]));
  function clubEventAt(suffix) {
    const release = neuromancerReleaseAtPilotPath(clubPath + suffix);
    return release && clubEventsByPath.get(new URL(release.sharePath, origin).href);
  }
  const usesPublishedCatalog = catalogBrowser && catalogBrowser.did === catalogDid;
  const publishedEpisodeCatalog = episodeCatalog ?? (usesPublishedCatalog ? catalogBrowser : undefined);
  async function readNeuromancerEpisodes() {
    // Club and announcement pages remain usable during a cold catalog refresh.
    // Leave the coalesced refresh running so a later request can use its result.
    if (!publishedEpisodeCatalog) return new Map();
    let timer;
    try {
      const snapshot = await Promise.race([
        publishedEpisodeCatalog.current(),
        new Promise(resolve => { timer = setTimeout(resolve, 1000, null); }),
      ]);
      return verifiedNeuromancerEpisodes(catalogDid, snapshot);
    } catch {
      return new Map();
    } finally {
      clearTimeout(timer);
    }
  }
  const eventHints = new Map(eventDirectory ? [
    ...clubEvents, ...allMedia.flatMap(media => catalogEpisodeEvents(media, { origin, catalogDid })),
  ].map(event => [event.uri, event]) : []);
  async function readEpisodeEvents() {
    const [snapshot, catalog] = await Promise.all([
      eventDirectory?.current() ?? { publishers: 0, unavailable: 0, records: [] },
      publishedEpisodeCatalog?.current(),
    ]);
    const events = projectEpisodeEvents(snapshot.records, { catalog, catalogDid, bySubject, navigation, hints: eventHints, origin, eventCatalogOrigin });
    return { snapshot, catalog, events };
  }
  const discussionPaths = new Map([
    ...navigation.catalogPaths,
    ...allMedia.filter(({ episode }) => episode.uri && !isNeuromancerEpisode(episode))
      .map(({ episode }) => [episode.uri, episodeSharePath(episode)]),
  ]);
  const resolveFirstParty = input => navigation.resolveFirstParty(input, origin);
  const discovery = createEpisodeDiscovery({
    origin, catalogDid, bySubject, resolveFirstParty, mappingDirectory, mappingPublisherDids,
    episodeCatalog: publishedEpisodeCatalog,
  });
  const blueskyDirectory = createBlueskyDirectory({
    origin, store, log, discovery, episodeSharePaths: navigation.episodeSharePaths, mentionDiscovery, fetchImpl, inspector,
  });
  const episodeNavigation = allMedia.filter(({ episode }) => !isNeuromancerEpisode(episode)).map(({ episode, series }) => ({
    slug: episode.id, title: episode.title, canonicalPath: episodeSharePath(episode), seriesKey: series.key,
    seriesTitle: series.title, seasonNumber: episode.seasonNumber,
  }));
  const modAccounts = new Set(moderators);
  const mediaOptions = { catalogDid, publicOrigin: origin, eventCatalogOrigin };
  const numberingPreviews = new Map();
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
          oauthResult('watch', 'callback', 'expired');
          return send(res, 400, 'Watch check sign-in expired.');
        }
        let result;
        try { result = await watchCheck.client.callback(path.searchParams); }
        catch (error) {
          if (error instanceof OAuthCallbackError && error.state === browser.id && error.params === path.searchParams
            && error.params.get('error') === 'access_denied') {
            oauthResult('watch', 'callback', 'declined');
            return redirect(res, '/watch-check');
          }
          oauthResult('watch', 'callback', 'unavailable');
          throw error;
        }
        if (result.state !== browser.id || result.session.did !== pilotTester.did) {
          oauthResult('watch', 'callback', result.state !== browser.id ? 'expired' : 'wrong-account');
          return send(res, 403, testerRequired);
        }
        store.delete(checkBrowser.bucket, browser.id);
        newBrowser(store, res, true, { did: result.session.did }, checkBrowser);
        oauthResult('watch', 'callback', 'accepted');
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
    if (!await pilotCanWatch()) return send(res, 503, 'The test account’s Spaces key is unavailable.');
    if (pathname === '/watch-check/login') {
      store.delete(checkBrowser.bucket, browser.id);
      const attempt = newBrowser(store, res, true, null, checkBrowser);
      const url = await providerCall('watch', 'start', () => watchCheck.client.authorize(pilotTester.handle, { state: attempt.id, scope: watchCheck.scope }));
      oauthResult('watch', 'start', 'started');
      return redirect(res, url.href);
    }
    if (browser.viewer?.did !== pilotTester.did) return send(res, 403, testerRequired);
    await checkPilotWatch(watchCheck.client, pilotTester.did, subject, { clear: true });
    store.set(checkBrowser.bucket, browser.id, { ...browser, cleared: true }, Date.now() + BROWSER_TTL);
    return redirect(res, '/watch-check');
  }

  function sendConsentRetry(res, message, next, installable) {
    res.setHeader('Referrer-Policy', 'no-referrer');
    return send(res, 400, renderClubAuthRetry(message, installable ? next : permanentClubDiscussionPath(next), installable),
      'text/html; charset=utf-8');
  }

  function sendClubAccountStart(res, result, installable, signup = false) {
    consentResult('site', 'start', result.status);
    if (result.status === 'started') {
      setBrowser(res, result.browser.id, live, clubAccountBrowser);
      return redirect(res, result.location);
    }
    const message = result.status === 'changed' ? 'TV Club sign-in changed. Start again to continue.'
      : signup ? 'TV Club could not start account signup with Bluesky. Try again or sign in with an existing account.'
        : 'TV Club could not start sign-in. Check your Atmosphere account and try again.';
    return sendConsentRetry(res, message, result.retry, installable);
  }

  function permanentClubDiscussionPath(destination) {
    if (!catalogDid || !destination) return destination;
    const permanentTopic = url => pilotClubPath + url.pathname.slice(clubPath.length) + url.search + url.hash;
    const path = new URL(destination, origin);
    if (path.origin !== origin) return destination;
    if (clubTopicAt(path.pathname, clubPath)) return permanentTopic(path);
    if (path.pathname === clubPath + '/manage' || path.pathname === pilotClubPath + '/manage') {
      const next = new URL(clubAccountReturn(path.searchParams.get('next')), origin);
      if (clubTopicAt(next.pathname, clubPath)) path.searchParams.set('next', permanentTopic(next));
      return pilotClubPath + '/manage' + path.search + path.hash;
    }
    return destination;
  }

  function redirectPilotClub(res, destination, path, root = clubPath) {
    const next = new URL(permanentClubDiscussionPath(path.pathname + path.search), origin);
    return redirectClubUrl(res, destination, next, pilotClubPath, path.pathname.slice(root.length));
  }

  function unavailableClub(req, res, path, head, installable, site) {
    const next = clubInviteReturn(clubDestination(path, { suggestAnchor: true })) ?? '/';
    let account;
    if (req.method === 'GET' && canSignUpFor(next) && (!site || site.isCurrent())) {
      site ??= clubConsent.site(browserCookieId(req, clubAccountBrowser));
      const opened = site.open();
      if (opened) setBrowser(res, opened.id, live, clubAccountBrowser);
      account = opened ?? site.browser;
    }
    // The signup form needs Origin on its same-site POST.
    res.setHeader('Referrer-Policy', account && !account.viewer ? 'same-origin' : 'no-referrer');
    return send(res, 404, renderClubAccessPage({ next, account, installable }),
      'text/html; charset=utf-8', head);
  }

  function canonicalSignupReturn(next) {
    if (!clubOrigin && !catalogDid) return next;
    const url = new URL(next, origin);
    if (url.pathname === clubPath || clubTopicAt(url.pathname, clubPath)) {
      return pilotClubPath + url.pathname.slice(clubPath.length) + url.search + url.hash;
    }
    return next;
  }

  async function serveClubAccount(req, res, path, head, installable) {
    const { pathname, searchParams } = path;
    const account = clubConsent.site(browserCookieId(req, clubAccountBrowser));
    const { browser } = account;
    if (req.method === 'GET' || head) {
      if (pathname === '/account/oauth-client-metadata.json') return json(res, 200, clubAccountOAuth.clientMetadata, head);
      if (pathname === '/account/oauth/callback' && !head) {
        const result = await account.complete(searchParams);
        consentResult('site', 'callback', result.status);
        const expired = 'TV Club sign-in expired. Start sign-in again.';
        if (result.status === 'invalid-state') {
          return result.retry ? sendConsentRetry(res, expired, result.retry, installable) : send(res, 400, expired);
        }
        if (result.browser) {
          setBrowser(res, result.browser.id, live, clubAccountBrowser);
          return redirect(res, installable ? result.location : permanentClubDiscussionPath(result.location));
        }
        const message = result.status === 'wrong-account' ? 'Use the Atmosphere account that started sign-in.'
          : result.status === 'changed' ? expired : 'Your account provider could not finish TV Club sign-in.';
        return sendConsentRetry(res, message, result.retry, installable);
      }
      if (pathname !== '/account') return send(res, 404, 'Not found', undefined, head);
      if (head) return send(res, 200, '', 'text/html; charset=utf-8', true);
      const opened = account.open();
      if (opened) setBrowser(res, opened.id, live, clubAccountBrowser);
      const state = opened ?? browser;
      const next = clubAccountReturn(searchParams.get('next'));
      const declined = searchParams.get('declined');
      headers(res, live, { blueskyAvatars: !state.viewer, installable });
      return send(res, 200, renderClubAccount({ ...state, installable, canSignUp: canSignUpFor(next), next: installable ? next : permanentClubDiscussionPath(next),
        error: declined === 'signup' ? 'Account signup was canceled. You can try again or sign in with an existing account.'
          : declined === '1' ? 'You can try signing in again.' : undefined }), 'text/html; charset=utf-8');
    }
    if (req.method !== 'POST' || !['/account/login', '/account/logout', '/account/signup'].includes(pathname)) return send(res, 404, 'Not found');
    if (pathname === '/account/signup' && !signupEnabled) return send(res, 404, 'Not found');
    const form = await readForm(req);
    if (req.headers.origin !== (clubOrigin ?? origin) || !validCsrf(form?.get('_csrf'), browser)
      || !account.isCurrent()) return send(res, 403, 'TV Club account form expired.');
    const submitted = clubAccountReturn(form.get('next'));
    const next = installable ? submitted : permanentClubDiscussionPath(submitted);
    if (pathname === '/account/logout') {
      const signedOut = account.signOut();
      if (!signedOut) return send(res, 403, 'TV Club account form expired.');
      setBrowser(res, signedOut.id, live, clubAccountBrowser);
      return redirect(res, next);
    }
    if (browser.viewer) return redirect(res, next);
    if (pathname === '/account/signup') {
      if (!canSignUpFor(next)) return send(res, 400, 'Open your club invitation or host setup before creating an account.');
      return sendClubAccountStart(res, await account.startSignup(canonicalSignupReturn(next)), installable, true);
    }
    const input = form.get('handle')?.trim();
    const identifier = isActorDid(input) ? input : parseHandle(input);
    if (!identifier) {
      headers(res, live, { blueskyAvatars: true, installable });
      return send(res, 400, renderClubAccount({ ...browser, next, installable, canSignUp: canSignUpFor(next), error: 'Enter your Atmosphere handle or DID.' }), 'text/html; charset=utf-8');
    }
    return sendClubAccountStart(res, await account.start(identifier, next), installable);
  }

  async function serveMyClubs(req, res, head, installable) {
    const account = clubConsent.site(browserCookieId(req, clubAccountBrowser));
    const signIn = clubAccountLink(myClubsPath);
    const viewer = account.browser?.viewer;
    if (!viewer) return redirect(res, signIn);
    if (head) return send(res, 200, '', 'text/html; charset=utf-8', true);
    if (req.method === 'POST') {
      const form = await readForm(req);
      if (req.headers.origin !== (clubOrigin ?? origin) || !validCsrf(form?.get('_csrf'), account.browser)
        || !account.isCurrent()) return send(res, 403, 'TV Club account form expired.');
      try {
        const recovered = await departures.recover(viewer.did, form, account.isCurrent, path => {
          const target = publication.lookup(path);
          if (target?.kind === 'pilot') return clubOrigin ? tvClubSpace : clubSpace;
          if (target?.club) return hostedClubSpace(visibility.withOAuthRoute(target.club));
        });
        if (recovered) return redirect(res, myClubsPath);
      } catch { /* The provider may be offline. Preserve the pending state. */ }
      return send(res, 409, 'Could not confirm this request. Return to My clubs to check progress.');
    }
    const dashboard = await myClubs.forAccount(viewer.did, () => !res.destroyed && account.isCurrent());
    if (res.destroyed) return;
    if (!account.isCurrent()) return redirect(res, signIn);
    if (dashboard.unavailable) clubResult('read', 'unavailable');
    return send(res, 200, renderMyClubs({ ...dashboard,
      departures: departures.status(viewer.did), csrf: account.browser.csrf, accountLink: signIn, installable,
      copy: clubCopy.current(), privateClubFor: path => visibility.read(path).visibility === 'private',
      startPath: dashboard.canStart && clubStart, guide: new URL('/docs/club#joining-and-catching-up', origin).href }),
    'text/html; charset=utf-8');
  }

  async function serveClub(req, res, path, head, { separateHost = false, hosted, unpublished = false,
    root = hosted?.path ?? clubPath, oauthRoute } = {}) {
    const visitStartedAt = performance.timeOrigin + performance.now();
    const appOrigin = separateHost ? clubOrigin : origin;
    const permanentPath = hosted?.path ?? pilotClubPath;
    const appearanceKey = hosted?.path ?? clubPath;
    const settings = hosted && visibility.read(root);
    const visibilityIsCurrent = () => !hosted || visibility.read(root).revision === settings.revision;
    const oauthPath = settings?.oauthPath;
    const privateClub = Boolean(oauthPath);
    const pathname = path.pathname;
    const action = pathname.slice(root.length + 1);
    const accountMode = Boolean(clubAccountOAuth && (separateHost || !clubOrigin));
    const accountCookieId = browserCookieId(req, clubAccountBrowser);
    // A delayed roster read must not start a new session over a newer sign-in.
    const site = privateClub ? clubConsent.site(accountCookieId) : undefined;
    const unavailable = () => unavailableClub(req, res, path, head, separateHost, site);
    const oauthMetadata = action === 'oauth-client-metadata.json';
    const oauthCallback = action === 'oauth/callback';
    if (privateClub) {
      if (oauthRoute !== undefined && oauthRoute !== oauthPath) return unavailable();
      if ((oauthMetadata || oauthCallback) && !oauthRoute) return unavailable();
      if (!oauthMetadata && !site.browser?.viewer) return unavailable();
    }
    const space = hosted ? await hostedClubSpace(oauthPath ? { ...hosted, oauthPath } : hosted) : separateHost ? tvClubSpace : clubSpace;
    const browserScope = hosted ? { cookie: privateClub ? 'tvclub_private_oauth' : 'media_hosted_club',
      path: oauthPath ?? root, bucket: `hosted-club-browser:${oauthPath ?? root}` }
      : separateHost ? tvClubBrowser : standaloneClubBrowser;
    const legacyScope = browserScope === tvClubBrowser ? legacyTvClubBrowser
      : browserScope === standaloneClubBrowser ? clubBrowser : undefined;
    const expireLegacyCookie = () => {
      if (legacyScope) res.appendHeader('Set-Cookie', browserCookie(null, live, legacyScope));
    };
    const clubReturn = destination => !separateHost && root === clubPath ? permanentClubDiscussionPath(destination) : destination;
    const oauth = space?.oauth;
    const consent = clubConsent.club({ accountMode, accountCookieId, privateClub, visibilityRevision: settings?.revision, visibilityIsCurrent,
      browserScope, browserCookieId: browserCookieId(req, browserScope),
      legacyCookieId: legacyScope && root === clubPath ? browserCookieId(req, legacyScope) : undefined,
      oauth, authority: space?.authority, root, permanentPath, separateHost, hosted: Boolean(hosted), unpublished });
    const { browser, viewer, signupNext, accountId, formBrowser, mayAdoptLegacy, discussionReturn } = consent;
    const departure = space?.uri && departures.forClub(space, permanentPath);
    // A previously rehearsed Space retains removal reviews and suppression
    // even if the author-grant adapter is offline after a restart.
    const reviewEnabled = Boolean(departure && accountMode);
    const browserIsCurrent = () => consent.isCurrent() && (!departure || departure.current());
    // Rehearsal only until TV Club has its own Personal Space consent flow.
    const progressEnabled = accountMode && Boolean(clubWatchClientFor);
    const selected = clubTopicAt(pathname, root);
    const progressPost = progressEnabled && req.method === 'POST' && isEpisodeTopic(selected);
    const progressForm = progressPost ? await readForm(req) : undefined;
    if (progressPost && (req.headers.origin !== appOrigin || !validCsrf(progressForm?.get('_csrf'), formBrowser)
      || !viewer || !browserIsCurrent())) return send(res, 403, 'Club form expired.');
    const intent = progressPost && consumeWatchIntent(store, progressForm);
    const signingOut = req.method === 'POST' && action === 'logout';
    if (!oauthMetadata && !signingOut && departure?.hidden(viewer)) {
      // The separate TV Club account cannot clear a legacy media cookie.
      if (!accountMode && !hosted && req.method === 'GET' && formBrowser && browserIsCurrent()) {
        res.setHeader('Referrer-Policy', 'same-origin');
        return send(res, 404, renderClubAccessPage({ legacySignOut: { path: root, csrf: formBrowser.csrf } }),
          'text/html; charset=utf-8');
      }
      return unavailable();
    }
    function allowClubView(spaceAccessVerified) {
      if (res.destroyed) return false;
      if (!visibilityIsCurrent()) {
        unavailable();
        return false;
      }
      if (!viewer) return true;
      // A preference change can refresh several background tabs at once.
      const visit = req.method === 'GET' && req.headers['x-tv-club-design'] !== 'refresh';
      const current = accountMode && spaceAccessVerified && visit
        ? store.transaction(() => {
          if (!browserIsCurrent()) return false;
          myClubs.recordVisit(viewer, permanentPath, visitStartedAt);
          return true;
        })
        : browserIsCurrent();
      if (!current) redirect(res, pathname + path.search);
      return current;
    }
    const host = Boolean(viewer && viewer === space?.authority);
    const clubAccess = createClubAccess({ space, viewer, accountMode, privateClub,
      legacyClub: Boolean(clubOrigin && !separateHost), isCurrent: browserIsCurrent });
    if (privateClub && !oauthMetadata && !await clubAccess.canOfferConsent()) return unavailable();
    const { needsGrant } = clubAccess;
    const grant = await clubAccess.grant();
    // The publication transaction resolves an overlapping host submission against
    // the saved audience. Its first successful write changes the visibility revision.
    const publishing = unpublished && host && action === 'setup' && req.method === 'POST';
    if (!publishing && (!visibilityIsCurrent() || (privateClub && !oauthMetadata && !browserIsCurrent()))) return unavailable();
    const canDiscuss = Boolean(viewer && (!needsGrant || grant));
    const canManage = host && (!needsGrant || grant === 'host');
    async function canManageCovers() {
      if (!canManage || !await clubAccess.canReadMembersOnly()) return false;
      try { return (!needsGrant || await clubAccess.grant() === 'host') && browserIsCurrent(); }
      catch { return false; }
    }
    const participates = () => !departure || departure.accepted(viewer);
    const canReadResource = async () => participates() && await clubAccess.canReadMembersOnly()
      && browserIsCurrent() && participates();
    const covers = createCoverPublication({ store, path: appearanceKey, pds: space?.covers, viewer, privateClub,
      visibilityRevision: settings?.revision, isCurrent: browserIsCurrent,
      canRead: canReadResource, canManage: canManageCovers });
    const canBulkInvite = canManage && Boolean(space.inviteRoster && space.inviteMembers);
    const pageSession = () => {
      const session = consent.open();
      if (session.cookie) setBrowser(res, session.browser.id, live, session.cookie);
      return session.browser;
    };
    const threadAddressKey = (topic, key) => `${space?.uri ?? ''}/${topic}/${key}`;
    const rememberThread = (address, uri) => departure ? departure.rememberThread(address, uri)
      : store.insert('club-thread-link', address, { uri });
    const profileScope = space?.uri;
    // Only expose the host and the local preference key on authorized pages.
    // Permanent paths keep the same choice across aliases and club renames.
    function skinControls(hostProfile) {
      if (!viewer || !space?.authority) return {};
      const handle = hostProfile?.handle;
      const hostName = handle && handle.toLowerCase() !== 'handle.invalid' ? '@' + handle : space.authority;
      return {
        clubIdentity: `Hosted by ${hostName} · Club ${permanentPath.slice(-8)}`,
        skinPreferenceKey: createHash('sha256').update(JSON.stringify([permanentPath, viewer])).digest('base64url'),
      };
    }
    const canUseClubProfiles = async () => canDiscuss && participates() && await clubAccess.canUseProfiles()
      && browserIsCurrent() && participates();
    function privateConsent(topic, setup = false) {
      const next = clubDestination(path, { suggestAnchor: Boolean(topic) });
      const manageReturn = host && action === 'manage' ? discussionReturn(path.searchParams.get('next')) : undefined;
      res.setHeader('Referrer-Policy', 'same-origin');
      return send(res, 200, renderClubAccessPage({ next, installable: separateHost,
        consent: { path: root, topic: topic?.key, csrf: formBrowser?.csrf, host, manageReturn, setup, pendingPublic: host && covers.status().pendingPublic } }), 'text/html; charset=utf-8', head);
    }
    if (privateClub && !oauthMetadata && !oauthCallback && !grant && (req.method === 'GET' || head)) {
      if (host && action === 'setup' && !unpublished) return redirect(res, root);
      const topic = clubTopicAt(pathname, root);
      if (pathname === root || topic) return privateConsent(topic);
      if (!host || action !== 'manage') return unavailable();
    }
    if (hosted && action === 'setup') {
      const draft = unpublished ? publication.draft(root, accountId) : undefined;
      function display(code, state, error, input = {}) {
        const saved = publication.lookup(root, 'setup')?.club;
        const reserved = Boolean(saved?.initialVisibility);
        const title = reserved ? saved.title : input.title ?? draft?.title ?? saved?.title;
        const choice = saved?.initialVisibility ?? input.visibility ?? draft?.visibility;
        const canCreate = canManage && !draft?.renew && !input.renew;
        const appearance = canCreate && readClubAppearance(store, root, title || 'Your club name');
        return send(res, code, renderClubSetup({ path: root, handle: (host && state?.viewer?.handle) || hosted.handle || hosted.authority,
          signedIn: host, csrf: state?.csrf, title, error, visibility: choice, reserved, signupEnabled, url: appOrigin + root,
          hero: appearance && renderClubHero(appearance, { titleTag: 'h4', path: root }), invitation: appearance?.invitation,
          accountMode, hasViewer: Boolean(viewer), canCreate,
          accountLink: clubAccountLink(publication.start().kind === 'sign-in' ? clubStart : root + '/setup'), installable: separateHost }),
          'text/html; charset=utf-8', head);
      }
      if (req.method === 'GET' || head) {
        if (!unpublished) return redirect(res, root);
        return display(200, head ? formBrowser : pageSession(),
          path.searchParams.get('notice') === 'authorization-declined' ? clubNotices.get('authorization-declined') : undefined);
      }
      if (req.method !== 'POST') return send(res, 405, 'Use GET or POST.');
      if (!host || (unpublished && (!canManage || draft?.renew))) return send(res, 401, 'Authorize Space setup before creating a club.');
      const form = await readForm(req);
      if (req.headers.origin !== appOrigin || !validCsrf(form?.get('_csrf'), formBrowser) || !consent.sessionIsCurrent()) return send(res, 403, 'Club form expired.');
      const title = form.get('title')?.trim();
      const choices = form.getAll('visibility');
      const choice = choices.length === 1 && (accountMode || choices[0] === 'unlisted') ? choices[0] : undefined;
      const result = await publication.publish({ path: root, title, visibility: choice, viewer, space, accountId, isCurrent: consent.sessionIsCurrent });
      switch (result) {
        case 'ready': return redirect(res, root);
        case 'invalid-title': return display(400, formBrowser, 'Enter a club name of up to 80 characters.', { title: title?.slice(0, 80), visibility: choice });
        case 'invalid-visibility': return display(400, formBrowser, 'Choose who can see the club page.', { title });
        case 'unauthorized': return send(res, 401, 'Authorize Space setup before creating a club.');
        case 'expired': return send(res, 403, 'Club sign-in expired. Return to setup and sign in again.');
        case 'unsupported':
          res.setHeader('Referrer-Policy', 'no-referrer');
          return send(res, 422, renderClubAccessPage({ next: root + '/setup', installable: separateHost, unsupported: true }),
            'text/html; charset=utf-8');
        case 'renew': return display(403, formBrowser, 'Allow Space setup again to continue with your saved name and visibility.', { renew: true });
        case 'conflict': return send(res, 409, 'Club setup changed since you opened this page. Reopen setup to review your club.');
        default: return display(503, formBrowser, 'Club creation could not be confirmed. Try again to resume setup.');
      }
    }
    const managing = accountMode && action === 'manage';
    const manageLink = next => clubManageLink(root, next);
    if (managing && !host) {
      if (!viewer && (req.method === 'GET' || head)) return redirect(res, clubAccountLink(manageLink(discussionReturn(path.searchParams.get('next')))));
      return send(res, 403, 'Only the club host can manage this club.', undefined, head);
    }
    if (action === 'profile' || action.startsWith('people/')) {
      const edit = action === 'profile';
      const denied = () => privateClub ? unavailable()
        : send(res, edit ? 403 : 404, edit ? 'Club membership is required to edit your profile.' : 'Not found', undefined, head);
      if (!viewer || !space?.authority) return denied();
      if (!edit && req.method !== 'GET' && !head) return send(res, 405, 'Use GET.');
      let member;
      try { member = edit ? viewer : decodeURIComponent(action.slice('people/'.length)); } catch { /* Invalid profile route. */ }
      if (departure?.hidden(member) || !participates()) return denied();
      if (!isActorDid(member)) return send(res, 404, 'Profile not found', undefined, head);
      async function profilePage(code, error = '', draft) {
        const imported = edit && req.method === 'GET' && path.searchParams.get('import') === 'bluesky';
        const [source, hostProfile] = head ? [] : await Promise.all([
          clubProfiles.bluesky(member, imported, AbortSignal.timeout(2000)),
          member === space.authority ? null : clubProfiles.bluesky(space.authority, false, AbortSignal.timeout(2000)),
        ]);
        if (!await canUseClubProfiles()) return denied();
        headers(res, live, { blueskyAvatars: true, clubAvatars: true, installable: separateHost });
        if (head) return send(res, code, '', 'text/html; charset=utf-8', true);
        const profile = clubProfiles.clubView(profileScope, member, source);
        const current = imported && source ? { ...profile, ...source, avatar: source.avatar ?? profile.avatar } : { ...profile, ...draft };
        const status = imported && source ? 'Bluesky details loaded. Review them and save when you’re ready.'
          : edit && path.searchParams.get('saved') === '1' ? 'Club profile saved.' : '';
        if (req.method === 'GET' && !allowClubView(true)) return;
        return send(res, code, renderClubProfile({ viewer, member, profile: current, appearance: readClubAppearance(store, appearanceKey, hosted?.title),
          ...skinControls(member === space.authority ? source : hostProfile),
          path: root, csrf: formBrowser.csrf, edit, importedAvatar: Boolean(imported && source?.avatar), status,
          installable: separateHost,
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
      const result = await clubProfiles.save(profileScope, viewer, form, canUseClubProfiles, departure?.current);
      clubResult('profile', !result.error ? 'saved' : result.code === 409 ? 'conflict' : result.code === 403 ? 'denied' : 'rejected');
      if (result.code === 403) return send(res, 403, result.error);
      if (result.error) return profilePage(result.code, result.error, result.code === 400 ? {
        displayName: String(form.get('displayName') ?? '').slice(0, 96), description: String(form.get('description') ?? '').slice(0, 384),
        avatarMode: form.get('avatarMode'),
      } : undefined);
      return redirect(res, `${root}/profile?saved=1`);
    }
    if (action === 'appearance' || action === 'alias' || (action === 'visibility' && hosted && accountMode)) {
      if (!host) return send(res, 403, 'Only the club host can edit the page.', undefined, head);
      if (!canManage) return req.method === 'GET' || head ? redirect(res, accountMode ? root + '/manage' : root)
        : send(res, 403, 'Authorize club management first.');
      const edit = async (code, { error, draft, aliasError, aliasSlug } = {}) => {
        if (space.covers) {
          if (!await canManageCovers()) return unavailable();
          if (req.method === 'GET' && await covers.retry() && !await canManageCovers()) return unavailable();
        }
        if (req.method === 'GET' && !allowClubView(false)) return;
        headers(res, live, { localImagePreview: true, installable: separateHost });
        const appearance = readClubAppearance(store, appearanceKey, hosted?.title);
        return send(res, code, renderClubAppearance({ appearance, path: root, csrf: formBrowser.csrf, error, draft, aliasError, aliasSlug,
          visibility: settings, canSetVisibility: accountMode, coverStatus: covers.status(), copy: clubCopy.current(),
          aliasSaved: path.searchParams.get('alias') === 'saved', aliases: store.clubAliases(permanentPath), installable: separateHost,
        }), 'text/html; charset=utf-8', head);
      };
      if (action === 'appearance' && (req.method === 'GET' || head)) return edit(200);
      if (req.method !== 'POST') return send(res, 405, 'Use GET or POST.');
      if (req.headers.origin !== appOrigin) return send(res, 403, 'Club form expired.');
      if (action === 'visibility') {
        const form = await readForm(req);
        if (!validCsrf(form?.get('_csrf'), formBrowser)) return send(res, 403, 'Club form expired.');
        if (!await canManageCovers()) return send(res, 403, 'Renew Space management before changing club visibility.');
        const result = visibility.set(root, form.get('visibility'), form.get('visibilityRevision'), browserIsCurrent);
        if (result === 'denied') return send(res, 403, 'Club access changed. Reopen the club and try again.');
        if (result === 'changed') return edit(409, { error: 'Club visibility changed. Review the current setting and try again.' });
        if (result === 'invalid') return edit(400, { error: 'Choose a club visibility.' });
        if (form.get('visibility') === 'private') await covers.retry();
        return redirect(res, root + '/manage');
      }
      if (action === 'alias') {
        if (privateClub) return unavailable();
        const form = await readForm(req);
        if (!validCsrf(form?.get('_csrf'), formBrowser) || !browserIsCurrent()) return send(res, 403, 'Club form expired.');
        const slug = clubSlug(form.get('slug'));
        if (!slug) return edit(400, { aliasError: 'Enter a slug of up to 64 letters, numbers, and single hyphens.' });
        let handle;
        try { handle = await clubHandleFor(viewer, AbortSignal.timeout(5000), clubIdentityFetch); }
        catch { /* Return the same message as an unverified handle. */ }
        const alias = clubAlias(handle, slug);
        if (!alias) return edit(503, { aliasError: 'Your current Atmosphere handle could not be verified. Try again.', aliasSlug: slug });
        const claimed = store.transaction(() => {
          if (!browserIsCurrent() || (hosted && publication.lookup(root)?.club?.authority !== viewer)) return 'changed';
          return store.claimClubAlias(permanentPath, alias) ? 'saved' : 'conflict';
        });
        if (claimed === 'changed') return send(res, 403, 'Club access changed. Reopen the club and try again.');
        if (claimed === 'conflict') {
          return edit(409, { aliasError: 'That link is reserved for another club. Choose a different slug.', aliasSlug: slug });
        }
        return redirect(res, `${root}/appearance?alias=saved`);
      }
      const form = await readClubAppearanceForm(req);
      if (!form) return edit(400, { error: 'Choose a cover up to 4 MB and submit the form again.' });
      if (!validCsrf(form.get('_csrf'), formBrowser) || !browserIsCurrent()) return send(res, 403, 'Club form expired.');
      if (form.has('visibilityRevision') && form.get('visibilityRevision') !== (settings?.revision ?? '')) {
        return edit(409, { error: 'Club visibility changed. Review the current setting and try again.' });
      }
      const result = form.has('coverAction') ? await covers.decide(form)
        : await saveClubAppearance(store, form, appearanceKey, browserIsCurrent, space.covers && covers);
      clubResult('appearance', !result.error ? 'saved' : result.code === 409 ? 'conflict' : result.code === 403 ? 'denied' : 'rejected');
      if (result.code === 403) return send(res, 403, result.error);
      if (result.error) return edit(result.code, { error: result.error, draft: result.code === 400 ? form : undefined });
      return redirect(res, space.covers ? root + '/appearance' : `${root}?notice=appearance-saved`);
    }
    if (req.method === 'GET' || head || progressPost) {
      const eventRequest = action === 'events.json' || action.endsWith('/event.json');
      const verifiedEpisodes = eventRequest ? await readNeuromancerEpisodes() : undefined;
      if (privateClub && (action === 'cover.jpg' || action === 'releases.ics' || eventRequest)) {
        if (!await canReadResource()) return unavailable();
      }
      if (action === 'cover.jpg' && pathname === `${root}/cover.jpg`) {
        const bytes = await covers.image(path.searchParams.get('v'));
        if (!visibilityIsCurrent() || (privateClub && (!browserIsCurrent() || !participates()))) return unavailable();
        if (!bytes) return send(res, 404, 'Cover not found.', undefined, head);
        res.setHeader('Cache-Control', !hosted && !space?.covers ? 'public, max-age=300' : 'private, no-store');
        return send(res, 200, head ? '' : bytes, 'image/jpeg', head);
      }
      if (action === 'releases.ics') {
        res.setHeader('Content-Disposition', 'attachment; filename="neuromancer-tv-club.ics"');
        return send(res, 200, clubCalendar(origin, catalogDid), 'text/calendar; charset=utf-8', head);
      }
      if (eventRequest) {
        if (!visibilityIsCurrent()) return unavailable();
        const events = clubEpisodeEvents({ origin, catalogDid, eventCatalogOrigin, verifiedEpisodes });
        const sendEvent = privateClub ? json : publicJson;
        if (action === 'events.json') return sendEvent(res, 200, { events }, head);
        const page = clubEventAt(pathname.slice(root.length, -'/event.json'.length))?.episodePage;
        const event = events.find(item => item.episodePage === page);
        return event ? sendEvent(res, 200, event, head) : sendEvent(res, 404, { status: 'unknown-episode-event' }, head);
      }
      if (oauth && (hosted || root === clubPath) && action === 'oauth-client-metadata.json') return json(res, 200, oauth.clientMetadata, head);
      if (oauth && (hosted || root === clubPath) && action === 'oauth/callback' && !head) {
        const result = await consent.complete(path.searchParams);
        consentResult('club', 'callback', result.status);
        if (result.status === 'invalid-state') return send(res, 400, clubCopy.current().format('club.access.signInExpired'));
        if (result.status === 'accepted') {
          if (accountMode) {
            setBrowser(res, null, live, browserScope);
            if (result.browser) setBrowser(res, result.browser.id, live, clubAccountBrowser);
          } else {
            setBrowser(res, result.browser.id, live, browserScope);
          }
          expireLegacyCookie();
          return redirect(res, clubReturn(result.location));
        }
        if (result.status === 'declined') {
          setBrowser(res, null, live, browserScope);
          if (result.retry) return sendConsentRetry(res, clubNotices.get('authorization-declined'), result.retry, separateHost);
          return redirect(res, clubReturn(result.location));
        }
        const message = result.status === 'changed' ? clubCopy.current().format('club.access.signInExpired')
          : 'Your account provider could not finish club authorization.';
        return accountMode ? sendConsentRetry(res, message, result.retry, separateHost) : send(res, 400, message);
      }
      if (!selected && !managing && pathname !== root) return send(res, 404, 'Club page not found', undefined, head);
      if (head) return send(res, 200, '', 'text/html; charset=utf-8', true);
      const episodeTopic = isEpisodeTopic(selected);
      const landing = !managing && !selected;
      const verified = episodeTopic || landing ? await readNeuromancerEpisodes() : undefined;
      const bind = item => {
        const bound = bindEpisodeTopic(item, verified, origin);
        return progressEnabled ? { ...bound, label: item.label } : bound;
      };
      const topic = episodeTopic ? bind(selected) : selected;
      const episodes = landing ? clubEpisodeTopics.map(({ key }) => bind(clubTopic(key, root))) : undefined;
      const threaded = supportsThreads(topic);
      const threadQuery = threaded ? clubThreadQuery(path.searchParams) : {};
      let access = viewer && !grant && needsGrant ? { state: accountMode ? 'authorize' : 'reauthorize' } : undefined;
      if (canDiscuss && (!managing || canManage)) {
        const rootHint = threadQuery.thread && store.get('club-thread-link', threadAddressKey(topic.key, threadQuery.thread))?.uri;
        const needsTerms = reviewEnabled && !host && !participates();
        if (needsTerms) access = { state: await clubAccess.membershipState() };
        if (needsTerms && access.state === 'ready') {
          if (!browserIsCurrent()) return unavailable();
          const state = pageSession();
          return send(res, 200, departurePage({ path: root, author: viewer, csrf: state.csrf,
            next: clubDestination(path, { suggestAnchor: threaded }), leaveToken: departure.tokenFor(state.id, viewer, 'leave'),
            acceptanceToken: clubCleanup?.authorize && departure.tokenFor(state.id, viewer, 'accept') }), 'text/html; charset=utf-8');
        }
        if (!needsTerms) access = participates() ? await clubAccess.readDiscussion(topic?.key, {
          ...threadQuery, rootHint, ...(departure && { excludeWriter: departure.hidden }),
        }) : { state: 'invitation' };
        if (departure) {
          if (!departure.current()) return unavailable();
          access = departure.filter(access);
        }
        const readRoot = threadQuery.thread && access?.posts?.find(post => post.uri && !post.root && clubPostKey(post.uri) === threadQuery.thread);
        if (readRoot) rememberThread(threadAddressKey(topic.key, threadQuery.thread), readRoot.uri);
      }
      if (privateClub && access?.state !== 'ready') {
        if (!browserIsCurrent() || !visibilityIsCurrent()) return unavailable();
        if (access?.state === 'unsupported') {
          res.setHeader('Referrer-Policy', 'no-referrer');
          return send(res, 200, renderClubAccessPage({ installable: separateHost, unsupported: true,
            next: clubAccountReturn(path.pathname + path.search) }), 'text/html; charset=utf-8', head);
        }
        if (!host && access?.state !== 'reauthorize') return unavailable();
        return privateConsent(topic, host && canManage && access?.state === 'setup');
      }
      let progress;
      if (progressPost && access?.state !== 'ready') {
        return send(res, access?.state === 'unavailable' ? 503 : 403,
          'We could not verify club access. No watch change was sent. Reopen the club to try again.');
      }
      if (progressEnabled && episodeTopic && access?.state === 'ready') {
        const destination = clubDestination(path, { suggestAnchor: true });
        // Adopt a legacy club cookie before issuing session-bound choices.
        if (!accountId) {
          if (!await canReadResource() || !pageSession()?.viewer) return unavailable();
          return redirect(res, destination);
        }
        progress = await clubEpisodeProgress({ store, viewer, accountId, clientFor: clubWatchClientFor,
          canRead: canReadResource, isCurrent: browserIsCurrent, topic, verified, origin: appOrigin, root,
          referrer: req.headers.referer, destination, form: progressForm, intent, csrf: formBrowser?.csrf });
        if (progress.state === 'blocked' || !browserIsCurrent()) return unavailable();
        if (progress.state === 'saved') return redirect(res, destination);
        if (progress.state === 'changed') return send(res, 409, 'The discussion or your progress changed. Reopen it and try again.');
        if (progress.state === 'unconfirmed') return send(res, 503, 'We could not verify the change. Reopen the discussion to check.');
        if (progress.state === 'warn') {
          if (!allowClubView(true)) return;
          return send(res, 200, progress.html, 'text/html; charset=utf-8');
        }
      }
      const notice = path.searchParams.get('notice');
      const posts = access?.state === 'ready' ? access.posts : undefined;
      const threadView = posts && threaded ? clubThreadView(posts, threadQuery, episodeTopic ? undefined : access.legacyPosts) : undefined;
      const authors = new Set(threadView?.authors ?? posts?.map(post => post.author));
      const showSkinControls = viewer && access?.state === 'ready' && !managing;
      if (showSkinControls && space?.authority) authors.add(space.authority);
      const profiles = await clubProfiles.publicViews(authors);
      const memberControls = showSkinControls ? skinControls(profiles.get(space.authority)) : {};
      const { allowed, canEditProfile } = await clubAccess.releaseDiscussion(access);
      if (departure && (!departure.current() || (access?.state === 'ready' && !participates()))) return unavailable();
      if (!allowed) {
        if (!privateClub && !allowClubView(false)) return;
        return unavailable();
      }
      if (canEditProfile) {
        for (const [did, profile] of profiles) profiles.set(did, clubProfiles.clubView(profileScope, did, profile));
      }
      const signupAddress = signupNext && new URL(signupNext, appOrigin);
      const signupHere = signupAddress && (signupAddress.pathname === root || clubTopicAt(signupAddress.pathname, root));
      let newAccount;
      let signupMissingKem = false;
      if (signupHere && !host && ['authorize', 'invitation'].includes(access?.state)) {
        const signal = AbortSignal.timeout(2000);
        const [handle, publisher] = await Promise.allSettled([
          handleFor(viewer, signal), access.state === 'authorize' && clubSignupKem(viewer, profileFetch, signal),
        ]);
        newAccount = { did: viewer, handle: handle.status === 'fulfilled' ? handle.value : undefined };
        signupMissingKem = publisher.status === 'fulfilled' && publisher.value?.hasKem === false;
      }
      if (!allowClubView(access?.state === 'ready')) {
        if (access && !res.destroyed) clubResult('read', 'expired');
        return;
      }
      if (access) {
        const outcome = access.state === 'ready' ? (access.partial ? 'partial' : 'ready')
          : access.state === 'unavailable' || access.state === 'unsupported' ? 'unavailable' : 'denied';
        clubResult('read', outcome);
      }
      if ((oauth && !viewer) || (host && !topic && access?.state === 'ready') || posts) {
        headers(res, live, { blueskyAvatars: true, clubAvatars: canEditProfile, installable: separateHost });
      }
      const state = pageSession();
      const currentLink = pathname + path.search;
      const destination = clubDestination(path, { suggestAnchor: threaded });
      const discussionLink = topic && (discussionReturn(destination) ?? clubThreadLink(topic.path, threadQuery));
      const signupReturn = accountMode && oauth && !viewer && canSignUpFor(currentLink) ? destination : undefined;
      const consentReturn = signupHere && signupAddress.pathname + signupAddress.search === currentLink ? signupNext
        : accountMode && threadQuery.thread ? clubInviteReturn(destination) : undefined;
      const returnToDiscussion = managing ? discussionReturn(path.searchParams.get('next')) : undefined;
      const accountLink = accountMode && viewer ? clubAccountLink(managing ? manageLink(returnToDiscussion) : discussionLink ?? root) : undefined;
      const copy = clubCopy.current();
      const membershipNotice = clubMembershipNotices.get(notice);
      const status = (notice === 'authorization-declined' || (viewer && (notice !== 'appearance-saved' || host)))
        ? membershipNotice ? copy.format(membershipNotice) : clubNotices.get(notice) : '';
      const appearance = covers.page(readClubAppearance(store, appearanceKey, hosted?.title),
        Boolean(viewer && access?.state === 'ready'));
      return send(res, 200, renderClub({ origin: appOrigin, shareOrigin: clubOrigin ?? appOrigin, topic, episodes, appearance,
        watchControl: progress?.watchControl,
        sharing: path.searchParams.get('share') === '1',
        departureControl: reviewEnabled && !host && access?.state === 'ready' && leaveControl(viewer, departure.tokenFor(state.id, viewer, 'leave')),
        ...memberControls, coverStatus: managing && host && covers.status(),
        path: root, sharePath: permanentPath, startClub: !hosted && publication.hasRehearsals ? new URL(clubStart, clubOrigin ?? origin).href : undefined,
        resumePath: !hosted && root === pilotClubPath && oauth && !viewer && mayAdoptLegacy
            && browser?.hostLogin === undefined ? clubResumePath : undefined,
        canSignIn: Boolean(oauth), canEditProfile, csrf: state?.csrf, viewer, host, access, accountMode, installable: separateHost, managing, canManage, canBulkInvite, accountLink,
        manageLink: manageLink(discussionLink), returnToDiscussion, signupReturn, consentReturn, newAccount, signupMissingKem, privateClub,
        spaceUri: posts && space.uri, event: clubEventAt(pathname.slice(root.length)), status, threadQuery, threadView, profiles, copy }), 'text/html; charset=utf-8');
    }
    if (!oauth || req.method !== 'POST' || !clubActions.has(action) || (action === 'manage' && !accountMode)) return send(res, 404, 'Not found');
    const limit = action === 'invite-members' ? clubInviteFormBytes : action === 'post' ? 64_000 : undefined;
    const form = await readForm(req, limit);
    if (req.headers.origin !== appOrigin || !validCsrf(form?.get('_csrf'), formBrowser) || !browserIsCurrent()) return send(res, 403, 'Club form expired.');
    const topic = clubTopic(form.get('topic'), root);
    const threaded = supportsThreads(topic);
    const landing = unpublished ? root + '/setup' : accountMode && (action === 'create' || action === 'member') ? root + '/manage' : topic?.path ?? root;
    function redirectAfterClubForm(destination) {
      const target = clubReturn(destination);
      if (target !== destination && action !== 'logout' && !accountMode && viewer && browserIsCurrent()) {
        resumeClubBrowser(req, res, store, live, clubBrowser, standaloneClubBrowser);
      }
      return redirect(res, target);
    }
    const back = notice => redirectAfterClubForm(`${landing}${notice ? `?notice=${notice}` : ''}`);
    if (action === 'login' || managing) {
      const input = form.get('handle')?.trim();
      const entered = isActorDid(input) ? input : parseHandle(input);
      const result = await consent.start({ entered, as: form.get('as'), managing, topic, returnTo: form.get('next'), inviteReturn: form.get('inviteReturn'),
        thread: form.get('thread'), message: form.get('message'), sort: form.get('sort'), page: form.get('page'), grant });
      if (result.status === 'account') return sendClubAccountStart(res, result.result, separateHost);
      consentResult('club', 'start', result.status);
      if (result.status === 'redirect') return redirectAfterClubForm(result.location);
      if (result.status === 'missing-account') return send(res, 400, 'Enter your Atmosphere handle or DID.');
      if (result.status === 'wrong-host') return send(res, 403, 'Use the rehearsal account to host this club.');
      if (result.status === 'unverified') return sendConsentRetry(res, 'We could not verify that Atmosphere handle. Check it and try again.', result.retry, separateHost);
      if (result.status === 'expired') return send(res, 403, 'Club form expired.');
      if (result.status === 'failed') return sendConsentRetry(res, 'TV Club could not start authorization. Check your Atmosphere account and try again.', result.retry, separateHost);
      if (result.status === 'changed') return send(res, 403, 'Club sign-in changed. Reopen the club and try again.');
      setBrowser(res, result.browser.id, live, browserScope);
      return redirect(res, result.location);
    }
    if (!viewer) return send(res, 401, 'Sign in to join the discussion.');
    if (action === 'logout') {
      if (accountMode) {
        const signedOut = consent.signOut();
        if (!signedOut) return send(res, 403, 'Club form expired.');
        setBrowser(res, signedOut.id, live, clubAccountBrowser);
        return back();
      }
      store.delete(browserScope.bucket, browser.id);
      try { await (await oauth.client.restore(viewer)).signOut(); } catch { /* Clear the local session as well. */ }
      setBrowser(res, null, live, browserScope);
      expireLegacyCookie();
      return back();
    }
    if (action === 'participation') {
      if (!reviewEnabled || host || viewer !== form.get('member') || !canDiscuss
        || !await clubAccess.canReadMembersOnly() || !browserIsCurrent()) return unavailable();
      if (!departure.reviewed(formBrowser.id, viewer, form.get('action'), form.get('review'))) {
        return send(res, 409, 'Review this account again.');
      }
      if (form.get('action') === 'accept' && form.get('accept') === 'yes') {
        try {
          const outcome = await departures.authorize(space.uri, viewer, browserIsCurrent);
          if (outcome === 'conflict') return send(res, 409, 'Cleanup permission changed. Review your account again.');
          if (outcome) {
            const next = clubInviteReturn(form.get('inviteReturn'));
            const destination = next && new URL(next, appOrigin).pathname;
            return redirect(res, destination === root || destination?.startsWith(root + '/') ? next : root);
          }
        } catch { /* No new grant means no participation. */ }
        return send(res, 403, 'Cleanup permission was not confirmed. Return to the club to try again.');
      }
      if (form.get('action') === 'leave' && form.get('confirm') === 'yes') {
        const result = await departure.remove(viewer, consent.isCurrent, { session: formBrowser.id, token: form.get('review') });
        return result ? redirect(res, myClubsPath) : send(res, 409, 'Membership changed. Reopen the club.');
      }
      return send(res, 400, 'Review and confirm your choice.');
    }
    if (action === 'post' && (!canDiscuss || !participates())) return send(res, 403, 'Authorize access to this club before posting.');
    if (action !== 'post' && !canManage) return send(res, 403, 'Host permissions are required to manage this Space.');
    if (action === 'invite-preview' || action === 'invite-members') {
      const event = action === 'invite-preview' ? 'invite.preview' : 'invite.confirm';
      if (!canBulkInvite) {
        log?.emit(event, { outcome: 'unavailable' });
        return json(res, 503, { status: 'unavailable' });
      }
      try {
        const invites = clubInvites.forClub({ browserId: formBrowser.id, origin: appOrigin, clubPath: permanentPath,
          viewer, space, isCurrent: browserIsCurrent, restricted: departure?.hidden });
        const result = action === 'invite-preview'
          ? await invites.preview({ account: form.get('account'), source: form.get('source'), following: form.get('following') === '1'
            ? { query: form.get('query') ?? '', cursor: form.get('cursor') ?? '' } : undefined })
          : await invites.confirm({ operation: form.get('operation'), dids: form.getAll('did'), proofs: form.getAll('proof') });
        if (!browserIsCurrent()) {
          if (result.status !== 'expired' || action === 'invite-preview') log?.emit(event, { outcome: 'expired' });
          return json(res, 403, { status: 'expired' });
        }
        if (action === 'invite-preview') {
          const outcome = ['ready', 'expired', 'unavailable'].includes(result.status) ? result.status : 'rejected';
          log?.emit(event, { outcome });
        }
        const status = { ready: 200, expired: 403, pending: 409, uncertain: 503 }[result.status] ?? 400;
        return json(res, status, result);
      } catch {
        log?.emit(event, { outcome: 'unavailable' });
        return json(res, 503, { status: 'unavailable' });
      }
    }
    let replyThread;
    let attempted = false;
    const onWrite = (pending = true) => { attempted = pending; };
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
        if (threaded && root && parent) replyThread = clubPostKey(root);
        if (departure && (!departure.visibleTarget(root) || !departure.visibleTarget(parent))) return send(res, 409, 'Reply target unavailable.');
        const uri = await space.post(viewer, topic.key, text, { subject, root, parent }, () => {
          if (!browserIsCurrent() || !participates()) throw new Error('Membership changed');
          onWrite();
        });
        // The write was acknowledged. Another author's departure invalidates
        // earlier reads but does not invalidate this author's successful Post.
        if (!consent.isCurrent() || !participates()) return unavailable();
        clubResult('post', 'saved');
        if (threaded && uri) {
          const thread = replyThread ?? clubPostKey(uri);
          if (!root) rememberThread(threadAddressKey(topic.key, thread), uri);
          return redirectAfterClubForm(clubThreadLink(topic.path, { thread, message: root ? clubPostKey(uri) : undefined, notice: 'posted' }));
        }
        return back('posted');
      }
      if (action === 'create') {
        const result = await space.create(viewer, onWrite);
        clubResult('setup', result === 'created' ? 'saved' : 'verified');
        return back('created');
      }
      const change = form.get('action');
      if ((clubCleanup || departure) && !reviewEnabled && change === 'revoke') {
        return send(res, 403, 'Open Manage club on TV Club to review member removal.');
      }
      if (reviewEnabled && change === 'confirm-removal') {
        if (form.get('confirm') !== 'yes') return send(res, 400, 'Confirm the account and permanent consequences.');
        const result = await departure.confirm({ author: form.get('member'), session: formBrowser.id,
          token: form.get('review'), isCurrent: consent.isCurrent });
        if (!result) return send(res, 409, 'Membership changed. Review this account again.');
        return result === 'pending' ? back('revoked') : send(res, 503, 'Removal pending. Contributions are hidden. Space access could not be verified.');
      }
      if (!['invite', 'revoke'].includes(change)) return send(res, 400, 'Choose an access change.');
      const identifier = form.get('member')?.trim().replace(/^@/, '');
      let member = identifier;
      if (departure) {
        if (change === 'invite' && isActorDid(identifier) && departure.hidden(identifier)) {
          return send(res, 409, 'Membership cannot be restored while cleanup is pending.');
        }
        // A roster DID remains removable even if its identity service is offline.
        member = change === 'revoke' && isActorDid(identifier) ? identifier
          : await clubInviteAccount(identifier, AbortSignal.timeout(5500));
        if (!isActorDid(member) || !browserIsCurrent()) return send(res, 409, 'Check the account and try again.');
        if (change === 'invite' && departure.hidden(member)) return send(res, 409, 'Membership cannot be restored while cleanup is pending.');
        if (reviewEnabled && change === 'revoke') {
          const token = await departure.review({ author: member, session: formBrowser.id, isCurrent: browserIsCurrent });
          if (!token) return send(res, 409, 'Check the account and try again.');
          return send(res, 200, departurePage({ path: root, author: member, token, csrf: formBrowser.csrf }), 'text/html; charset=utf-8');
        }
      }
      await space.member(viewer, member, change === 'invite', browserIsCurrent, onWrite);
      clubResult('member-change', change === 'invite' ? 'invited' : 'revoked');
      return back(change === 'invite' ? 'invited' : 'revoked');
    } catch (error) {
      clubResult(action === 'post' ? 'post' : action === 'create' ? 'setup' : 'member-change', clubWriteFailure(error, attempted));
      if (replyThread) return redirectAfterClubForm(clubThreadLink(topic.path, { thread: replyThread, notice: 'post-failed' }));
      return back(`${action}-failed`);
    }
  }

  function catalogRecordPage(snapshot, record, paths) {
    const episode = bySubject.get(record.uri)?.episode;
    const programmeLinks = snapshot.did === catalogDid
      ? episode?.bbcProgrammes ?? bbcProgrammeLinks(record.kind, record.rkey) : [];
    const release = isNeuromancerEpisode(episode);
    const linked = episode && (!release || verifiedNeuromancerEpisodes(catalogDid, snapshot).get(episode.key)?.uri === record.uri);
    return renderCatalogRecord({ snapshot, record, episodeUrl: linked && episodeSharePath(episode),
      episodeLabel: release ? 'Shared episode page' : undefined, programmeLinks, paths });
  }

  const requests = createRequestObserver(log);
  const server = createServer(async (req, res) => {
    const setRoute = requests.observe(req, res);
    const requestHost = req.headers.host?.toLowerCase();
    const onClubHost = tvClubHost && requestHost === tvClubHost;
    headers(res, live, { installable: !docsOnly && onClubHost });
    const head = req.method === 'HEAD';
    try {
      const path = new URL(req.url, origin);
      setRoute?.(routeFamily(path.pathname, assets.has(path.pathname) || path.pathname === '/catalog.css' || clubPwaAssets.has(path.pathname) || path.pathname === clubManifestPath));
      if (path.origin !== origin) return send(res, 400, 'Invalid request', undefined, head);
      if (!docsOnly && onClubHost && path.pathname === '/xrpc/' + replyAccessMethod) {
        res.setHeader('Cache-Control', 'no-store');
        if (req.method !== 'GET' || path.search) return send(res, 400, 'Invalid request', undefined, head);
        const result = await nativeReplyAccess(req.headers.authorization, tvClubSpace, 'did:web:' + tvClubHost + '#tvclub', {
          departure: tvClubSpace?.uri && departures.forClub(tvClubSpace, pilotClubPath),
        });
        return json(res, result.status, result.body);
      }
      const safeRead = req.method === 'GET' || head;
      if (path.pathname === waitlistPath || path.pathname === receiptPath) {
        if (docsOnly || !onClubHost || !withdrawalEmail || path.search) return send(res, 404, 'Not found', undefined, head);
        res.setHeader('Referrer-Policy', 'strict-origin');
        const html = 'text/html; charset=utf-8';
        if (!submitHostRequest) {
          if (!safeRead) return send(res, 405, 'The host waitlist is paused.');
          return send(res, 200, renderHostWaitlist('paused', withdrawalEmail), html, head);
        }
        if (safeRead) return send(res, 200, renderHostWaitlist(path.pathname === receiptPath ? 'received' : 'open', withdrawalEmail), html, head);
        if (req.method !== 'POST' || path.pathname !== waitlistPath) return send(res, 405, 'Method not allowed');
        if (req.headers.origin !== clubOrigin) return send(res, 403, 'Open the waitlist on TV Club.');
        const result = submitHostRequest(await readForm(req, 1024));
        if (result === 'received') return redirect(res, receiptPath);
        if (result === 'busy') res.setHeader('Retry-After', '60');
        return send(res, result === 'busy' ? 429 : 400, renderHostWaitlist(result, withdrawalEmail), html);
      }
      const clubRoute = path.pathname === clubPath || path.pathname.startsWith(`${clubPath}/`);
      const permanentPilotRoute = hostedClubRoot(path.pathname) === pilotClubPath;
      const legacyOAuth = path.pathname === `${clubPath}/oauth-client-metadata.json` || path.pathname === `${clubPath}/oauth/callback`;
      const onPreviewHost = tvClubPreviewHost && requestHost === tvClubPreviewHost;
      if (!docsOnly && onClubHost && safeRead) {
        if (path.pathname === clubManifestPath) return sendClubManifest(res, path, head);
        const assetType = clubPwaAssets.get(path.pathname);
        if (assetType) {
          if (path.search) return send(res, 404, 'Not found', undefined, head);
          const asset = await readFile(new URL(`../public${path.pathname}`, import.meta.url));
          res.setHeader('Cache-Control', path.pathname === '/tvclub-worker.js' ? 'no-cache' : 'public, max-age=300');
          res.setHeader('Referrer-Policy', 'no-referrer');
          return send(res, 200, asset, assetType, head);
        }
      }
      if (!docsOnly && clubAccountOAuth && (onClubHost || !clubOrigin)) {
        if (path.pathname === myClubsPath) {
          return safeRead || req.method === 'POST' ? await serveMyClubs(req, res, head, onClubHost) : send(res, 405, 'Use GET, HEAD or POST.');
        }
        if (path.pathname === '/account' || path.pathname.startsWith('/account/')) {
          return await serveClubAccount(req, res, path, head, onClubHost);
        }
      }
      if (!docsOnly && safeRead && path.pathname === clubResumePath && (onClubHost || !clubOrigin)) {
        const legacyScope = onClubHost ? legacyTvClubBrowser : clubBrowser;
        let resumed = false;
        if (!head && clubAccountOAuth) {
          const legacy = readBrowser(req, store, legacyScope);
          const adopted = clubConsent.site(browserCookieId(req, clubAccountBrowser)).adopt(legacy?.viewer);
          if (adopted) {
            setBrowser(res, adopted.id, live, clubAccountBrowser);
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
        const available = publication.lookup(root);
        const suffix = target?.suffix === '/' ? '' : target?.suffix;
        if (!available || visibility.read(root).visibility === 'private' || /^\/oauth(?:\/|-)/.test(suffix)) {
          return send(res, 404, 'Club page not found.', undefined, head);
        }
        return redirectClubUrl(res, clubOrigin ?? origin, path, root, suffix);
      }
      if (!docsOnly && path.pathname.startsWith('/club-oauth/')) {
        const route = safeRead && (onClubHost || !clubOrigin) && visibility.oauthRoute(path.pathname);
        const target = route && publication.lookup(route.club);
        if (target?.kind !== 'ready') return unavailableClub(req, res, path, head, onClubHost);
        const currentPath = new URL(route.club + route.action + path.search, origin);
        return await serveClub(req, res, currentPath, head, { separateHost: onClubHost, root: route.club,
          hosted: target.club, oauthRoute: path.pathname.slice(0, -route.action.length) });
      }
      if (!docsOnly && (!clubOrigin || onClubHost)) {
        if (safeRead && path.pathname === clubStart && publication.enrollmentOpen) {
          const account = clubAccountOAuth && clubConsent.site(browserCookieId(req, clubAccountBrowser)).browser;
          const destination = publication.start(account?.viewer?.did);
          if (destination.kind === 'setup') {
            const root = hostedClubRoot(destination.path);
            if (visibility.read(root).visibility !== 'private') return redirect(res, destination.path);
            if (publication.lookup(root)?.club?.authority === account?.viewer?.did) return redirect(res, root);
            if (!account?.viewer) return redirect(res, clubAccountLink(clubStart));
          }
          if (destination.kind === 'sign-in') return redirect(res, clubAccountLink(clubStart));
          return send(res, 403, renderClubAccount({ ...account, next: clubStart, returnLink: '/', installable: onClubHost,
            hostEnrollment: true, waitlist: onClubHost && clubHostWaitlist,
            error: 'Club creation is limited to enrolled rehearsal accounts. Sign out to switch accounts.' }), 'text/html; charset=utf-8', head);
        }
        const root = hostedClubRoot(path.pathname);
        if (root) {
          const target = publication.lookup(root, path.pathname.slice(root.length + 1));
          if (!target) return unavailableClub(req, res, path, head, onClubHost);
          return await serveClub(req, res, path, head, { separateHost: onClubHost, root,
            hosted: target.club, unpublished: target.kind === 'setup' });
        }
      }
      if (!docsOnly && (onClubHost || onPreviewHost) && path.pathname !== '/api/healthz') {
        if (onClubHost && clubRoute) {
          if (!safeRead || legacyOAuth) return await serveClub(req, res, path, head, { separateHost: true });
          resumeClubBrowser(req, res, store, live, legacyTvClubBrowser, tvClubBrowser);
          return redirectPilotClub(res, clubOrigin, path);
        }
        if (onClubHost && path.pathname === '/' && safeRead) {
          const viewer = clubAccountOAuth && clubConsent.site(browserCookieId(req, clubAccountBrowser)).browser?.viewer;
          const lastClub = viewer && myClubs.lastVisit(viewer.did);
          const lastClubAvailable = publication.lookup(lastClub);
          return send(res, 200, renderClubHome({ origin: clubOrigin, mediaOrigin: origin, pilotPath: pilotClubPath,
            waitlist: clubHostWaitlist, waitlistPaused: !clubHostWaitlist && Boolean(withdrawalEmail),
            startPath: publication.enrollmentOpen && clubStart, accountMode: Boolean(clubAccountOAuth), signedIn: Boolean(viewer),
            lastClubPath: lastClubAvailable && visibility.read(lastClub).visibility !== 'private' ? lastClub : undefined }),
          'text/html; charset=utf-8', head);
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
      // Published event records contain the exact, bare media-host URL for each original release.
      const legacyRelease = !docsOnly && publishesNeuromancerEventsHere && safeRead && !path.search
        && neuromancerReleaseAtPilotPath(path.pathname);
      if (legacyRelease) return permanentHostRedirect(res, origin, path, legacyRelease.sharePath);
      if (!docsOnly && (clubRoute || permanentPilotRoute)) {
        const root = permanentPilotRoute ? pilotClubPath : clubPath;
        const suffix = path.pathname.slice(root.length);
        const standaloneFeed = !clubOrigin
          && (suffix === '/events.json' || suffix === '/releases.ics' || suffix.endsWith('/event.json'));
        const signedIn = readBrowser(req, store, standaloneClubBrowser)?.viewer || readBrowser(req, store, clubBrowser)?.viewer;
        if (clubOrigin && safeRead && !legacyOAuth && !signedIn) {
          return redirectPilotClub(res, clubOrigin, path, root);
        }
        if (catalogDid && clubRoute && safeRead && !legacyOAuth && !standaloneFeed) {
          resumeClubBrowser(req, res, store, live, clubBrowser, standaloneClubBrowser);
          return redirectPilotClub(res, origin, path, root);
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
          const file = path.pathname === messageFormatPath ? messageFormatAsset : new URL(`../public${path.pathname}`, import.meta.url);
          const asset = await readFile(file);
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
        if (!docsOnly && path.pathname === '/catalog/review/neuromancer') {
          res.setHeader('X-Robots-Tag', 'noindex');
          if (!catalogDid) return send(res, 503, 'Configure the catalog publisher DID to review the proposed records.', undefined, head);
          const records = buildBackfillRecords('neuromancer', mediaOptions);
          return send(res, 200, renderNeuromancerReview(records, catalogDid), 'text/html; charset=utf-8', head);
        }
        if (path.pathname.startsWith('/catalog/') && path.pathname.endsWith('/')) {
          const canonical = path.pathname.slice(0, -1);
          if ((catalogBrowser && catalogIndexes.has(canonical)) || (!docsOnly && navigation.get(canonical))) {
            res.writeHead(308, { Location: canonical + path.search });
            return res.end();
          }
        }
        if (!docsOnly && /^\/(?:shows|franchises)(?:\/.*)?\/$/.test(path.pathname)) {
          const clean = path.pathname.slice(0, -1);
          const route = navigation.get(clean);
          if (route?.html || route?.episodePath) {
            res.writeHead(308, { Location: (route.episodePath ?? clean) + path.search });
            return res.end();
          }
        }
        const releasePage = path.pathname === neuromancerShowPath || path.pathname.startsWith(neuromancerShowPath + '/episodes/');
        const seasonPage = path.pathname.startsWith(neuromancerShowPath + '/seasons/')
          || path.pathname.startsWith('/series/neuromancer/seasons/') || path.pathname.startsWith('/catalog/show/neuromancer/season/');
        const browsePage = !docsOnly && navigation.get(path.pathname,
          releasePage || (seasonPage && !usesPublishedCatalog) ? await readNeuromancerEpisodes() : undefined);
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
            if (!record) return send(res, 404, 'Catalog record not found', undefined, head);
            if (!path.pathname.startsWith('/shows/')) {
              return send(res, 200, catalogRecordPage(snapshot, record, discussionPaths), html, head);
            }
            const page = seasonPage ? navigation.get(path.pathname, verifiedNeuromancerEpisodes(catalogDid, snapshot)) : browsePage;
            return send(res, 200, page.html, html, head);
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
              showReview: !docsOnly && catalogDid === snapshot.did && path.pathname === '/catalog',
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
          if (!pilotTester) return send(res, 403, testerRequired);
          const browser = readBrowser(req, store);
          if (!browser) {
            oauthResult('media', 'callback', 'expired');
            return send(res, 400, 'OAuth session expired. Please sign in again.');
          }
          try {
            const result = await at.client.callback(path.searchParams);
            if (result.state !== browser.id || result.session.did === undefined) {
              oauthResult('media', 'callback', 'expired');
              return send(res, 400, 'OAuth session mismatch.');
            }
            if (!mediaViewer(result.session)) {
              oauthResult('media', 'callback', 'wrong-account');
              return send(res, 403, testerRequired);
            }
            store.delete('browser', browser.id);
            newBrowser(store, res, live, { did: result.session.did });
            oauthResult('media', 'callback', 'accepted');
            return redirect(res, episodePath(browser.episodeId ?? DEFAULT_EPISODE, 'signed-in'));
          } catch {
            oauthResult('media', 'callback', path.searchParams.get('error') === 'access_denied' ? 'declined' : 'unavailable');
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
          const outcome = ['matched', 'unresolved', 'ambiguous'].includes(status) ? status : 'unavailable';
          log?.emit('catalog.resolve', { outcome });
          if (status === 'matched') return publicJson(res, 200, { mapping, episode: withShareUrl(episode) }, head);
          const code = status === 'unresolved' ? 404 : status === 'ambiguous' ? 409 : 503;
          return publicJson(res, code, { status }, head);
        }
        if (path.pathname === '/api/catalog/numbering') {
          const query = parseNumberingQuery(path.searchParams);
          if (!query) return publicJson(res, 400, { status: 'invalid-numbering-query' }, head);
          if (!catalogDid) return publicJson(res, 503, { status: 'catalog-identity-unconfigured' }, head);
          const snapshot = await publishedEpisodeCatalog?.current();
          if (publishedEpisodeCatalog && snapshot?.did !== catalogDid) {
            return publicJson(res, 503, { status: 'evidence-unavailable' }, head);
          }
          if (!numberingPreviews.has(query.series)) {
            numberingPreviews.set(query.series, buildNumberingPreview(mediaOptions, query.series));
          }
          const result = lookupNumbering(numberingPreviews.get(query.series), query, snapshot);
          const code = { ambiguous: 409, unresolved: 404, 'evidence-unavailable': 503 }[result.status] ?? 200;
          return publicJson(res, code, result, head);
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
        if (api && isNeuromancerEpisode(episodePage)) {
          const media = await discovery.forEpisode(byId.get(episodePage.id));
          if (!media.episodeAvailable) return publicJson(res, 503, { status: 'mapping-target-unavailable' }, head);
          const episode = withShareUrl(media.episode);
          const event = clubEventsByPath.get(episode.canonicalUrl);
          const events = event ? [{ ...event, episodeUri: episode.uri }] : [];
          return publicJson(res, 200, summarizeMedia({ ...media, episode }, events), head);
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
        if (api) {
          const listing = await blueskyDirectory.prepareListing(media);
          return publicJson(res, 200, summarizeMedia({ ...media, episode: withShareUrl(episode), discussions: [...discussions, ...listing.current({ checked: base.discussions.length, shown: discussions.length })] },
            catalogEpisodeEvents(media, { origin, catalogDid })));
        }
        const events = publishedEvents ? publishedEvents.events.filter(event => event.episode.path === canonicalPath)
          : catalogEpisodeEvents(media, { origin, catalogDid }).map(event => ({
            name: event.record.name, date: event.date, startsAt: event.record.startsAt, inferred: event.startTimeBasis === 'inferred',
            source: event.sourceUrl, smoke: event.smokeSignalUrl, atmo: event.atmoRsvpUrl,
          }));
        const browser = readBrowser(req, store) ?? newBrowser(store, res, live);
        const viewer = mediaViewer(browser.viewer);
        const moderator = viewer && (!live || modAccounts.has(viewer.did));
        const nativeCandidates = store.list(repliesFor(episode.id), 25, 'listed');
        const [listing, { replies: verifiedReplies, watching, watchAvailable, review }] = await Promise.all([
          blueskyDirectory.prepareListing(media),
          (async () => {
            const watchAvailable = !live || Boolean(viewer && at.watchSupport && await pilotCanWatch());
            const [replies, watching, queue] = await Promise.all([
              visibleSelections(nativeCandidates, entry => nativeReply(entry, episode, fetchImpl)),
              viewer && (live && watchAvailable ? at.watchSupport.get(viewer, media, at.client)
                .catch(error => error instanceof WatchSpaceUnconfirmedError ? 'unconfirmed' : null)
                : !live && Boolean(store.get(watchedBy(viewer), episode.id)?.watched)),
              moderator ? blueskyDirectory.prepareReview(media) : null,
            ]);
            return { replies, watching, watchAvailable, review: queue };
          })(),
        ]);
        const replies = verifiedReplies.filter(reply => store.get(repliesFor(episode.id), reply.key)?.status === 'listed');
        const mentions = listing.current({ checked: base.discussions.length + nativeCandidates.length, shown: discussions.length + replies.length });
        const queue = review?.current();
        const notice = path.searchParams.get('notice');
        if (live && !viewer) headers(res, live, { blueskyAvatars: true });
        return send(res, 200, renderEpisodePage({
          origin,
          episode: { ...withShareUrl(episode), slug: episode.id, atUri: episode.uri, seriesKey: series.key,
            seriesTitle: series.title, seriesReferences: series.referenceSources },
          showDescription: series.description,
          clubOrigin, enableSignIn: !live || Boolean(pilotTester),
          episodes: episodeNavigation,
          browseLinks: navigation.episodeLinks(episode.id),
          links: discussions.map(link => ({ ...link, spoilerPolicy: link.spoilers })),
          events,
          replies, mentions, viewer, watching: watching === true, enableWatch: watchAvailable && watching !== null,
          csrfToken: browser.csrf, notice: Object.hasOwn(messages, notice) ? messages[notice] : '', demoMode: !live,
          error: viewer && live && (!watchAvailable || watching === null || watching === 'unconfirmed') ? 'Private watch history is unavailable.' : '',
          canModerate: Boolean(moderator),
          reviewQueue: queue?.entries, unavailablePending: queue?.unavailable,
          automaticReview: queue?.automatic, reviewOpen: path.searchParams.get('review') === '1',
          moderationEntries: queue?.listed,
        }), 'text/html; charset=utf-8');
      }

      if (docsOnly || req.method !== 'POST' || !mutationPaths.has(path.pathname)) return send(res, 404, 'Not found');
      if (req.headers.origin && req.headers.origin !== origin) return send(res, 403, 'Invalid origin');
      const form = await readForm(req);
      const browser = readBrowser(req, store);
      if (!form || !validCsrf(form.get('_csrf'), browser)) return send(res, 403, 'Form expired. Reload the episode and try again.');
      const id = form.get('episode') || DEFAULT_EPISODE;
      const media = byId.get(id);
      if (!media || isNeuromancerEpisode(media.episode)) return send(res, 404, 'Episode not found');
      const { episode } = media;
      const back = notice => redirect(res, episodePath(id, notice));
      const viewer = mediaViewer(browser.viewer);
      if (path.pathname === '/login') {
        const handle = parseHandle(form.get('handle'));
        if (!handle) return back('invalid-handle');
        if (at) {
          if (!pilotTester || handle !== pilotTester.handle) return send(res, 403, testerRequired);
          store.delete('browser', browser.id);
          const attempt = newBrowser(store, res, live);
          store.set('browser', attempt.id, { ...attempt, episodeId: id }, Date.now() + BROWSER_TTL);
          const scope = await pilotCanWatch() ? at.scope : at.scope.split(' ').filter(permission => !permission.startsWith('space:')).join(' ');
          const location = await providerCall('media', 'start', () => at.client.authorize(handle, { state: attempt.id, scope }));
          oauthResult('media', 'start', 'started');
          return redirect(res, location.href);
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
          const session = await at.client.restore(viewer.did).catch(error => {
            clubResult('reaction', 'unavailable');
            throw error;
          });
          const result = await xrpc(session, 'com.atproto.repo.putRecord', {
            repo: viewer.did, collection: REPLY_COLLECTION, rkey: key, record,
          }).catch(error => {
            const status = error instanceof PdsRequestError ? error.status : 0;
            const outcome = status === 401 || status === 403 ? 'denied' : status === 429 ? 'unavailable'
              : status >= 400 && status < 500 && status !== 408 ? 'rejected' : 'unconfirmed';
            clubResult('reaction', outcome);
            throw error;
          });
          const expectedUri = `at://${viewer.did}/${REPLY_COLLECTION}/${key}`;
          if (result.uri !== expectedUri) {
            clubResult('reaction', 'unconfirmed');
            return back('action-failed');
          }
          Object.assign(entry, { uri: expectedUri, did: viewer.did });
        } else entry.text = text;
        store.set(repliesFor(id), key, entry);
        clubResult('reaction', 'saved');
        return back('reply-added');
      }
      if (path.pathname === '/episode/mention') {
        return back(await blueskyDirectory.submit(media, form.get('url')));
      }
      if (path.pathname === '/episode/moderate') {
        if (live && !modAccounts.has(viewer.did)) return send(res, 403, 'Directory moderator access required.');
        const key = form.get('key');
        const action = form.get('action');
        if (form.get('target') === 'reply') {
          const bucket = repliesFor(id);
          const reply = key && store.get(bucket, key);
          if (reply && action === 'remove') {
            store.set(bucket, key, { ...reply, status: 'removed' });
            log?.emit('directory.review', { operation: 'moderate', outcome: 'saved' });
            return back('moderated');
          }
        } else {
          const decision = await blueskyDirectory.moderate(media, key, action);
          if (decision !== 'unknown-decision') {
            const outcome = { moderated: 'saved', 'moderation-changed': 'conflict', 'episode-unavailable': 'unavailable' }[decision] ?? 'rejected';
            log?.emit('directory.review', { operation: 'moderate', outcome });
            return back(decision);
          }
        }
        log?.emit('directory.review', { operation: 'moderate', outcome: 'rejected' });
        return send(res, 400, 'Unknown directory entry or decision.');
      }
      if (path.pathname === '/episode/watch') {
        const watched = form.get('watched') === 'true';
        if (at) {
          if (!at.watchSupport || !await pilotCanWatch()) {
            clubResult('watch', 'unavailable');
            return send(res, 503, 'Private Spaces are unavailable.');
          }
          let writePending = false;
          try { await at.watchSupport.set(viewer, media, watched, at.client, pending => { writePending = pending; }); }
          catch (error) {
            clubResult('watch', clubWriteFailure(error, writePending));
            return back('watch-unavailable');
          }
        } else store.set(watchedBy(viewer), id, { watched });
        clubResult('watch', 'saved');
        return back('watch-saved');
      }
    } catch (error) {
      if (clubCopy.diagnostics && error instanceof CopyCatalogError && !res.headersSent) {
        return send(res, 500, error.message, undefined, head);
      }
      log?.emit('service.failed', { reason: 'request' });
      if (!res.headersSent) return send(res, 502, 'This request could not be completed. Please try again.', undefined, head);
      res.end();
    }
  });
  server.once('close', () => requests.close());
  return server;
}

export async function start(env = process.env) {
  process.umask(0o077);
  const log = createAppLog({ level: env.LOG_LEVEL, file: env.LOG_FILE, build: process.env.GIT_SHA ?? 'dev' });
  try {
    englishCopy.current();
    return await startServer(env, log);
  } catch (error) {
    log.emit('service.failed', { reason: error?.syscall === 'listen' ? 'listen' : 'startup' });
    await log.close();
    throw error;
  }
}

async function startServer(env, log) {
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
  if (pilotTester && (!isActorDid(pilotTester.did) || !pilotTester.handle)) throw new Error('The PoC tester must have a DID and a valid handle');
  const watchCheck = pilotTester ? await buildAtproto({ origin, privateJwk: env.AT_OAUTH_PRIVATE_JWK, store, watchCheck: true }) : undefined;
  const clubAuthority = at && env.TV_CLUB_AUTHORITY_DID;
  const pdsCovers = env.TV_CLUB_PDS_COVERS === '1';
  const clubSpace = clubAuthority ? createClubSpace({ pdsCovers, authority: clubAuthority,
    oauth: await buildAtproto({ origin, privateJwk: env.AT_OAUTH_PRIVATE_JWK, store, clubAuthority, pdsCovers }),
  }) : undefined;
  const clubOrigin = !docsOnly && env.TV_CLUB_PUBLIC_URL ? normalizeOrigin(env.TV_CLUB_PUBLIC_URL, live) : undefined;
  const clubPreviewOrigin = !docsOnly && env.TV_CLUB_PREVIEW_URL ? normalizeOrigin(env.TV_CLUB_PREVIEW_URL, live) : undefined;
  if (clubOrigin === origin || (clubPreviewOrigin && (!clubOrigin || [origin, clubOrigin].includes(clubPreviewOrigin)))) {
    throw new Error('TV Club origins must be distinct from the Media Discussions origin and each other');
  }
  const clubAccountOAuth = at && (clubOrigin || clubSpace) ? await buildAtproto({ origin: clubOrigin ?? origin,
    privateJwk: env.AT_OAUTH_PRIVATE_JWK, store, clubAccount: true }) : undefined;
  const tvClubSpace = clubAuthority && clubOrigin ? createClubSpace({ pdsCovers, authority: clubAuthority,
    oauth: await buildAtproto({ origin: clubOrigin, privateJwk: env.AT_OAUTH_PRIVATE_JWK, store, clubAuthority, pdsCovers, separateClubOrigin: true }),
  }) : undefined;
  const hostedClubSpace = tvClubSpace && (async hostedClub => createClubSpace({ pdsCovers, authority: hostedClub.authority, key: hostedClub.key,
    oauth: await buildAtproto({ origin: clubOrigin, privateJwk: env.AT_OAUTH_PRIVATE_JWK, store,
      clubAuthority: hostedClub.authority, hostedClub, pdsCovers }),
  }));
  const mappingPublisherDids = live && !docsOnly
    ? (env.MAPPING_PUBLISHER_DIDS ?? env.AT_CATALOG_DID).split(',').map(did => did.trim()).filter(Boolean) : [];
  const mappingDirectory = mappingPublisherDids.length ? createMappingDirectory(mappingPublisherDids, { log }) : undefined;
  const publicCatalogDid = env.PUBLIC_CATALOG_DID || (!docsOnly ? env.AT_CATALOG_DID : undefined);
  const catalogBrowser = publicCatalogDid ? createCatalogBrowser(publicCatalogDid, { log }) : undefined;
  const episodeCatalog = !docsOnly && env.AT_CATALOG_DID && publicCatalogDid !== env.AT_CATALOG_DID
    ? createCatalogBrowser(env.AT_CATALOG_DID, { log }) : undefined;
  const eventDids = docsOnly ? [] : (env.EVENT_PUBLISHER_DIDS || env.AT_CATALOG_DID || '')
    .split(',').map(did => did.trim()).filter(Boolean);
  const eventDirectory = eventDids.length ? createEventDirectory(eventDids, { log }) : undefined;
  const eventCatalogOrigin = docsOnly ? undefined : configuredEventCatalogOrigin(env.EVENT_CATALOG_ORIGIN);
  const mentionDiscovery = live && !docsOnly && env.MENTION_INDEX_URL !== 'off'
    ? createBlueskyMentionDiscovery(env.MENTION_INDEX_URL || undefined, { log }) : undefined;
  const server = createEpisodeServer({ origin, store, log, at, docsOnly, catalogDid: env.AT_CATALOG_DID || undefined,
    moderators: env.DIRECTORY_MODERATOR_DIDS?.split(',').map(did => did.trim()), mappingDirectory, mappingPublisherDids, catalogBrowser,
    pilotTester, watchCheck, clubSpace, tvClubSpace, clubOrigin, clubPreviewOrigin, hostedClubSpace, clubAccountOAuth,
    clubProviderSignup: env.TV_CLUB_PROVIDER_SIGNUP === '1',
    clubHostWaitlist: env.TV_CLUB_HOST_WAITLIST === '1',
    clubWaitlistContact: env.TV_CLUB_WAITLIST_CONTACT,
    clubRehearsalHostDids: hostedClubSpace ? rehearsalHostDids(env.TV_CLUB_REHEARSAL_HOST_DIDS) : [],
    episodeCatalog, eventDirectory, eventCatalogOrigin, mentionDiscovery });
  server.once('close', () => {
    store?.close();
    log.emit('service.stopped', {});
    void log.close();
  });
  const mode = docsOnly ? 'docs' : live ? 'live' : 'demo';
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.off('error', reject);
      resolve();
    });
  }).catch(error => {
    store?.close();
    throw error;
  });
  log.emit('service.started', { mode, threshold: log.level });
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const server = await start();
    function stop() {
      server.close();
      const deadline = setTimeout(() => server.closeAllConnections(), 5_000).unref();
      server.once('close', () => clearTimeout(deadline));
    }
    process.once('SIGTERM', stop);
    process.once('SIGINT', stop);
  } catch {
    // Startup logged a finite reason. Raw provider errors may contain credentials.
    process.exitCode = 1;
  }
}
