import { ClubAccountMismatch, clubSignupIssuer, isClubAccountMismatch } from './atproto.mjs';
import { clubAccountLink, clubAccountReturn, clubInviteReturn, clubSignupReturn } from './club-account.mjs';
import { clubTopic, clubTopicAt, supportsThreads } from './club-topics.mjs';
import { clubThreadKey, clubThreadQuery, clubThreadLink } from '../public/club-destination.mjs';
import { isActorDid } from './media.mjs';

export const clubAccountBrowser = { cookie: 'tvclub_account', path: '/', bucket: 'tvclub-account-browser' };
const grantAttempts = 'club-grant-attempts';

export function clubManageLink(root, next, notice) {
  const query = new URLSearchParams();
  if (next) query.set('next', next);
  if (notice) query.set('notice', notice);
  return root + '/manage' + (query.size ? '?' + query : '');
}

function discussionReturn(value, root) {
  const next = clubAccountReturn(value);
  return clubTopicAt(new URL(next, 'https://tvclub.example').pathname, root) ? next : undefined;
}

function consentReturn(value, landing, { privateClub, hostLogin, signupNext, context }) {
  const next = clubInviteReturn(value);
  if (!next) return;
  const url = new URL(next, 'https://tvclub.example');
  if (url.pathname !== landing) return;
  if (privateClub) return next;
  if (hostLogin) return;
  if (next === signupNext) return next;
  // Ordinary sign-in also needs the browser's fragment. Bind the supplied
  // address to the same Thread and Reply as the submitted discussion form.
  const { thread, message } = clubThreadQuery(url.searchParams);
  if (thread && thread === context.thread && message === context.message) return next;
}

async function resolveDid(oauth, identifier) {
  if (isActorDid(identifier)) return identifier;
  return (await oauth.client.identityResolver.resolve(identifier, { signal: AbortSignal.timeout(5000) })).did;
}

export function createClubConsent({ store, accountOAuth, handleFor, persistBrowser, browserTtl, publication, signupAllowed }) {
  const read = (scope, id) => id ? store.get(scope.bucket, id) : undefined;
  const remove = (scope, id) => store.delete(scope.bucket, id);
  const expires = () => Date.now() + browserTtl;

  async function profileFor(did) {
    let handle;
    try { handle = await handleFor(did, AbortSignal.timeout(2000)); }
    catch { /* A verified DID can still sign in when the public handle lookup is unavailable. */ }
    return { did, handle };
  }

  async function begin({ authorize, browserScope, fields, accept }) {
    const attempt = persistBrowser(null, browserScope, fields);
    let url;
    try { url = await authorize(attempt.id); }
    catch {
      remove(browserScope, attempt.id);
      return { status: 'failed' };
    }
    if (!store.transaction(() => read(browserScope, attempt.id) && accept(attempt))) {
      remove(browserScope, attempt.id);
      return { status: 'changed' };
    }
    return { status: 'started', location: url.href, browser: attempt };
  }

  function site(cookieId) {
    const scope = clubAccountBrowser;
    const browser = read(scope, cookieId);
    const signupInvite = browser?.signupIssuer ? clubSignupReturn(browser.next) : browser?.recoveryInvite;
    const current = () => read(scope, cookieId);
    const isCurrent = () => current()?.id === browser?.id;
    const replaced = Boolean(cookieId && !browser);
    // Rotating the site cookie through another sign-in must not revive an unbound legacy grant.
    const legacyBlocked = replaced || browser?.signedOut || browser?.legacyBlocked;
    const mayAdoptLegacy = !legacyBlocked && !browser?.pendingLogin;
    const sessionFields = fields => legacyBlocked ? { ...fields, legacyBlocked: true } : fields;
    function replace(viewer, fields = {}) {
      if (browser) remove(scope, browser.id);
      return persistBrowser(viewer, scope, sessionFields(fields));
    }
    function replaceCurrent(viewer, fields, accept = () => true) {
      return store.transaction(() => isCurrent() && accept() ? replace(viewer, fields) : undefined);
    }
    async function startSite(next, fields, authorize) {
      const result = await begin({ authorize, browserScope: scope, fields: sessionFields({ pendingLogin: true, next, ...fields }),
        accept() {
          if (!isCurrent() || (fields.signupIssuer && !signupAllowed(next))) return false;
          if (browser) remove(scope, browser.id);
          return true;
        },
      });
      return { ...result, retry: clubAccountLink(next) };
    }

    return {
      browser, current, isCurrent, replaced, mayAdoptLegacy, replace,
      open(legacyViewer) {
        if (legacyViewer && !browser?.viewer && mayAdoptLegacy) return replaceCurrent(legacyViewer);
        if (!browser) return replaceCurrent(null, { signedOut: replaced });
      },
      adopt(legacyViewer) {
        if (browser && !browser.viewer && mayAdoptLegacy && legacyViewer) return replaceCurrent(legacyViewer);
      },
      signOut() {
        // Site sign-out leaves each independently authorized Space grant intact.
        return replaceCurrent(null, { signedOut: true });
      },
      async start(identifier, returnTo) {
        const next = clubAccountReturn(returnTo);
        let did;
        try { did = await resolveDid(accountOAuth, identifier); }
        catch { return { status: 'failed', retry: clubAccountLink(next) }; }
        if (!isActorDid(did)) return { status: 'failed', retry: clubAccountLink(next) };
        const recoveryInvite = signupInvite === next ? next : undefined;
        return startSite(next, { expectedDid: did, recoveryInvite }, state => accountOAuth.client.authorize(did, { state, scope: 'atproto' }));
      },
      async startSignup(returnTo) {
        const next = clubSignupReturn(returnTo);
        if (!next || browser?.viewer || !signupAllowed(next)) return { status: 'failed', retry: clubAccountLink(next) };
        return startSite(next, { signupIssuer: clubSignupIssuer }, state => accountOAuth.startAccountSignup(state));
      },
      async complete(params) {
        const issuer = browser?.signupIssuer;
        const next = clubAccountReturn(browser?.next);
        const retry = clubAccountLink(next);
        const signupCanFinish = () => !issuer || signupAllowed(next);
        const invalid = () => ({ status: 'invalid-state', retry: signupInvite && isCurrent() ? retry : undefined });
        if (!browser?.pendingLogin || (issuer && (params.getAll('iss').length !== 1 || params.get('iss') !== issuer))
          || !await accountOAuth.matchesBrowserState(params.get('state'), browser.id, issuer)) {
          return invalid();
        }
        // Claim registration before any asynchronous exchange. An interrupted exchange can be restarted from the invite.
        if (issuer && !store.transaction(() => {
          const active = current();
          if (active?.id !== browser.id || active.completing || !signupCanFinish()) return false;
          store.set(scope.bucket, active.id, { ...active, completing: true }, expires());
          return true;
        })) return invalid();
        try {
          const result = accountOAuth.completeAccountCallback ? await accountOAuth.completeAccountCallback(params)
            : await accountOAuth.client.callback(params);
          const did = result.did ?? result.session?.did;
          if (result.state !== browser.id || !isActorDid(did) || (browser.expectedDid && did !== browser.expectedDid)) {
            return { status: 'wrong-account', retry };
          }
          const signedIn = replaceCurrent(await profileFor(did), signupInvite ? { signupNext: signupInvite } : undefined, signupCanFinish);
          return signedIn ? { status: 'accepted', location: next, browser: signedIn } : { status: 'changed', retry };
        } catch {
          if (params.get('error') === 'access_denied') {
            const signedOut = replaceCurrent(null, { signedOut: true, recoveryInvite: signupInvite });
            if (signedOut) return { status: 'declined', browser: signedOut,
              location: '/account?' + new URLSearchParams({ next, declined: issuer ? 'signup' : '1' }) };
          }
          return { status: 'failed', retry };
        }
      },
    };
  }

  function club({ accountMode, accountCookieId, browserScope, browserCookieId, legacyCookieId,
    oauth, authority, root, permanentPath, separateHost, hosted, unpublished, privateClub,
    visibilityRevision = '', visibilityIsCurrent = () => true }) {
    const accountSession = accountMode ? site(accountCookieId) : undefined;
    const account = accountSession?.browser;
    const grantKeyFor = accountId => `${accountId}:${permanentPath}`;
    const grantKey = account && grantKeyFor(account.id);
    const accountId = account?.viewer && account.id;
    const readClubBrowser = () => {
      const active = read(browserScope, browserCookieId);
      if (active?.viewer || active?.hostLogin !== undefined) return active;
      const legacy = read(browserScope, legacyCookieId);
      return legacy?.viewer ? legacy : active ?? legacy;
    };
    const browser = readClubBrowser();
    const mayAdoptLegacy = accountSession?.mayAdoptLegacy ?? true;
    const accountViewer = account?.viewer ?? (mayAdoptLegacy ? browser?.viewer : undefined);
    const viewer = accountViewer?.did;
    const sessionIsCurrent = () => {
      const currentAccount = accountSession?.current();
      if (account || currentAccount) return currentAccount?.id === account?.id;
      const currentBrowser = readClubBrowser();
      return currentBrowser?.id === browser?.id && currentBrowser?.viewer?.did === browser?.viewer?.did;
    };
    const isCurrent = () => visibilityIsCurrent() && sessionIsCurrent();

    function callbackReturn(attempt, notice, retry = false) {
      if (unpublished) return root + '/setup' + (notice ? `?notice=${notice}` : '');
      if (!notice && attempt.inviteReturn) return attempt.inviteReturn;
      const returnRoot = separateHost || attempt.permanent ? permanentPath : root;
      if (attempt.manage) {
        if (!retry && attempt.returnTo) return attempt.returnTo;
        return clubManageLink(returnRoot, attempt.returnTo, notice);
      }
      const topic = clubTopic(attempt.topic, returnRoot);
      return clubThreadLink(topic?.path ?? returnRoot, { ...attempt, notice });
    }

    return {
      browser, viewer, signupNext: account?.signupNext, accountId, mayAdoptLegacy, isCurrent, sessionIsCurrent,
      formBrowser: account ?? (accountSession?.replaced ? undefined : browser),
      discussionReturn: value => discussionReturn(value, root),
      open() {
        if (accountMode) {
          const opened = accountSession.open(accountViewer);
          return opened ? { browser: opened, cookie: clubAccountBrowser } : { browser: account };
        }
        if (browser || !oauth) return { browser };
        return { browser: persistBrowser(null, browserScope), cookie: browserScope };
      },
      signOut: () => accountSession.signOut(),
      async start({ entered, as, managing, topic, returnTo, inviteReturn, thread, message, sort, page, grant }) {
        let identifier = accountMode ? (unpublished ? authority : viewer ?? entered) : as === 'host' ? authority : entered;
        if (!identifier) return { status: 'missing-account' };
        const hostLogin = accountMode ? (unpublished || managing) : identifier === authority;
        if (unpublished && (!hostLogin || (viewer && viewer !== authority))) return { status: 'wrong-host' };
        const context = {
          thread: clubThreadKey(thread), message: clubThreadKey(message),
          sort: sort === 'oldest' ? 'oldest' : undefined,
          page: /^[1-9]\d{0,5}$/.test(page ?? '') ? page : undefined,
        };
        const landing = unpublished ? root + '/setup' : topic?.path ?? root;
        const destination = accountMode ? consentReturn(inviteReturn, landing,
          { privateClub, hostLogin, signupNext: account?.signupNext, context }) : undefined;
        const next = destination ?? clubThreadLink(landing, context);
        if (accountMode && !hostLogin) {
          if (!isActorDid(identifier)) {
            try { identifier = await resolveDid(oauth, identifier); }
            catch { return { status: 'unverified', retry: next }; }
            if (!isActorDid(identifier) || !isCurrent()) return { status: 'expired' };
          }
          if (identifier === authority) {
            if (!viewer) return { status: 'account', result: await accountSession.start(identifier, next) };
            return { status: 'redirect', location: grant === 'host' ? next : clubManageLink(root, topic && next) };
          }
        }
        const fields = { topic: topic?.key, hostLogin: hostLogin && (accountMode || hosted), visibilityRevision,
          permanent: root === permanentPath, manage: managing, accountId: account?.id, tracked: Boolean(grantKey),
          returnTo: managing ? discussionReturn(returnTo, root) : undefined,
          expectedDid: accountMode && isActorDid(identifier) ? identifier : undefined,
          inviteReturn: destination,
          ...(supportsThreads(topic) ? context : {}),
        };
        const scope = hostLogin ? oauth.hostScope : oauth.memberScope;
        const result = await begin({ authorize: state => oauth.client.authorize(identifier, { state, scope }), browserScope, fields,
          accept(attempt) {
            if (!isCurrent()) return false;
            if (browser) remove(browserScope, browser.id);
            if (grantKey) {
              const previous = store.get(grantAttempts, grantKey);
              if (previous) remove(browserScope, previous);
              store.set(grantAttempts, grantKey, attempt.id, expires());
            }
            return true;
          },
        });
        return { ...result, retry: managing && !destination ? clubManageLink(root, fields.returnTo) : next };
      },
      async complete(params) {
        const nonce = params.get('state');
        const legacy = read(browserScope, legacyCookieId);
        const attempt = browser && await oauth.matchesBrowserState(nonce, browser.id) ? browser
          : legacy && legacy.id !== browser?.id && await oauth.matchesBrowserState(nonce, legacy.id) ? legacy : undefined;
        if (!attempt) return { status: 'invalid-state' };
        const expectedAccount = attempt.accountId ?? account?.id;
        const retry = callbackReturn(attempt, undefined, true);
        const attemptIsCurrent = () => {
          if (!visibilityIsCurrent() || (attempt.visibilityRevision ?? '') !== visibilityRevision) return false;
          const currentAccount = accountSession?.current();
          const legacyBlocked = !attempt.accountId && (currentAccount?.pendingLogin || currentAccount?.signedOut || currentAccount?.legacyBlocked);
          if (accountSession?.replaced || legacyBlocked
            || (expectedAccount && currentAccount?.id !== expectedAccount) || !read(browserScope, attempt.id)) return false;
          // Keep the last tracked ID through expiry so completion cannot make an older unbound attempt current again.
          const current = grantKey && store.get(grantAttempts, grantKey);
          return attempt.tracked ? current === attempt.id : !current;
        };
        if (!attemptIsCurrent()) return { status: 'changed', retry };
        try {
          const expected = attempt.expectedDid ?? account?.viewer?.did ?? (attempt.hostLogin ? authority : undefined);
          const promote = accountMode && !account?.viewer && (attempt.accountId || mayAdoptLegacy);
          const profile = promote && expected ? await profileFor(expected) : undefined;
          let signedIn;
          const commit = (result, install) => store.transaction(() => {
            const did = result.session.did;
            if (result.state !== attempt.id) throw new Error('Club authorization state changed');
            if (!isActorDid(did) || (expected && did !== expected)) throw new ClubAccountMismatch('Club authorization returned a different account');
            if (!attemptIsCurrent() || (promote && !accountSession.isCurrent())) return undefined;
            const previous = install?.();
            if (promote) {
              signedIn = accountSession.replace(profile ?? { did });
              if (attempt.tracked) store.set(grantAttempts, grantKeyFor(signedIn.id), attempt.id, expires());
            }
            if (!accountMode) signedIn = persistBrowser({ did }, browserScope);
            if (unpublished && attempt.hostLogin && did === authority) publication.hostGrantRenewed(root, accountId);
            remove(browserScope, attempt.id);
            return { previous };
          });
          const guarded = oauth.completeClubCallback;
          const result = guarded ? await oauth.completeClubCallback(params, {
            expectedDid: expected, intent: attempt.hostLogin ? 'host' : 'member', commit,
          }) : await oauth.client.callback(params);
          if (!result || (!guarded && !commit(result))) return { status: 'changed', retry };
          return { status: 'accepted', location: callbackReturn(attempt), browser: signedIn };
        } catch (error) {
          if (isClubAccountMismatch(error)) return { status: 'wrong-account', retry };
          if (accountMode && params.get('error') === 'access_denied') {
            const declined = store.transaction(() => {
              if (!attemptIsCurrent()) return false;
              remove(browserScope, attempt.id);
              return true;
            });
            if (declined) {
              if (attempt.inviteReturn) return { status: 'declined', retry };
              return { status: 'declined', location: callbackReturn(attempt, 'authorization-declined', true) };
            }
          }
          return { status: 'failed', retry };
        }
      },
    };
  }

  return { site, club };
}
