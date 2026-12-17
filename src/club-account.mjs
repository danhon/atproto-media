import { renderActorPicker } from './actor-picker.mjs';
import { escapeHtml as escape } from './share-metadata.mjs';
import { clubStart, hostedClubRoot } from './club-onboarding.mjs';
import { clubPath } from './episode-events.mjs';
import { clubTopicAt } from './club-topics.mjs';
import { clubDestination, clubThreadQuery } from '../public/club-destination.mjs';
import { clubPwaHead } from './club-pwa.mjs';
import { myClubsPath } from './club-address.mjs';
import { waitlistPath } from './host-waitlist.mjs';

export function clubAccountReturn(input) {
  if (!input?.startsWith('/') || input.startsWith('//') || /[\\\u0000-\u0020\u007f]/.test(input)) return '/';
  const base = 'https://tvclub.example';
  const url = URL.parse(input, base);
  if (!url || url.origin !== base) return '/';
  const { pathname, search, hash } = url;
  const root = hostedClubRoot(pathname) ?? clubPath;
  if (pathname === clubStart || pathname === myClubsPath) return pathname;
  if (clubTopicAt(pathname, root)) return clubDestination(url);
  if (pathname === '/' || pathname === root || pathname === root + '/setup' || pathname === root + '/manage') {
    return pathname + search + hash;
  }
  return '/';
}

export function clubAccountLink(next = '/') {
  return next === '/' ? '/account' : '/account?' + new URLSearchParams({ next });
}

export const unsupportedSpaces = [
  'This provider doesn’t support a required Spaces feature',
  'Ask your account provider or the club host about Spaces support.',
];

export function renderClubAccountShare({ handle, did }, invitation) {
  return `<div data-club-account-share>
    <p>${escape(invitation)}</p>
    <label class="ui-field" for="club-new-identity">${handle ? 'Your new Atmosphere handle' : 'Your Atmosphere DID'}</label>
    <input class="ui-input" id="club-new-identity" value="${escape(handle ? '@' + handle : did)}" readonly>
    <button class="ui-button ui-button--quiet" type="button" hidden>${handle ? 'Copy handle' : 'Copy DID'}</button>
    <p role="status"></p>
  </div>`;
}

function unavailableAccount(next, account) {
  const link = escape(clubAccountLink(next));
  if (account?.viewer) {
    const invitation = 'Creating an account doesn’t grant club access. To ask for an invitation, send this address privately to whoever shared the link. Once invited, refresh this page or reopen the same link.';
    // A handle cached at sign-in can now belong to someone else. Share the stable account ID.
    return `${renderClubAccountShare({ did: account.viewer.did }, invitation)}
<a href="${link}" data-club-sign-in>Account</a>`;
  }
  return `<p>This page is unavailable. You can sign in to TV Club with your Atmosphere account.</p>
<a class="ui-button" href="${link}"${next !== '/' ? ' data-club-sign-in' : ''}>Sign in to TV Club</a>
${account ? renderClubSignup({ csrf: account.csrf, next, fromClub: true }) : ''}`;
}

export function renderClubAccessPage({ next, installable, consent, account, legacySignOut, unsupported = false }) {
  const title = unsupported ? unsupportedSpaces[0] : consent?.setup ? 'Set up the club Space'
    : consent?.host ? 'Allow Space management' : consent ? 'Allow club access' : 'Page unavailable';
  const action = consent?.setup ? 'create' : consent?.host ? 'manage' : 'login';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>${title} | TV Club</title><link rel="stylesheet" href="/catalog.css"><link rel="stylesheet" href="/club.css">
${installable ? clubPwaHead() : ''}<script src="/club-account.mjs" type="module"></script></head><body>
<header class="site-header"><div class="shell site-bar"><a class="site-name" href="/">TV Club</a></div></header>
<main class="shell catalog-body"><section class="results"><h1>${title}</h1>${unsupported
    ? `<p>${unsupportedSpaces[1]}</p><a href="${escape(clubAccountLink(next))}" data-club-sign-in>Account</a>` : consent
    ? `${consent.host && consent.pendingPublic ? '<p role="alert">A public cover may still be on your PDS. Allow Space management to retry removal in Edit club page.</p>' : ''}
<p>${consent.setup ? 'Verify the invitation-only Space before opening the club.' : `Allow TV Club to ${consent.host ? 'manage your Space' : 'open the discussion in your Space'}.`}</p>
<form class="club-form" method="post" action="${escape(consent.path)}/${action}"${!consent.manageReturn && !consent.setup ? ' data-club-return' : ''}>
<input type="hidden" name="_csrf" value="${escape(consent.csrf)}"><input type="hidden" name="topic" value="${escape(consent.topic)}">
${consent.manageReturn ? `<input type="hidden" name="next" value="${escape(consent.manageReturn)}">` : `<input type="hidden" name="inviteReturn" value="${escape(next)}">`}
<button class="ui-button" type="submit">${consent.setup ? 'Create or verify Space' : title}</button></form>`
    : legacySignOut ? `<form method="post" action="${escape(legacySignOut.path)}/logout">
<input type="hidden" name="_csrf" value="${escape(legacySignOut.csrf)}">
<button class="ui-button" type="submit">Sign out</button></form>` : unavailableAccount(next, account)}
</section></main></body></html>`;
}

export function clubInviteReturn(input) {
  const next = clubAccountReturn(input);
  const { pathname, searchParams } = new URL(next, 'https://tvclub.example');
  const root = hostedClubRoot(pathname) ?? clubPath;
  if (pathname !== root && !clubTopicAt(pathname, root)) return;
  if (searchParams.has('thread') || searchParams.has('message')) {
    const { thread, message } = clubThreadQuery(searchParams);
    if (pathname === root || !thread || (searchParams.has('message') && !message)) return;
  }
  return next;
}

export function clubSignupReturn(input) {
  return input === clubStart ? clubStart : clubInviteReturn(input);
}

export function renderClubSignup({ csrf, next, fromClub = false }) {
  return `<form class="club-form" method="post" action="/account/signup"${fromClub ? ' data-club-signup' : ''}>
  <input type="hidden" name="_csrf" value="${escape(csrf)}"><input type="hidden" name="next" value="${escape(next)}">
  <p>New to the Atmosphere? Bluesky hosts account creation.</p>
  <button class="ui-button ui-button--quiet" type="submit">Create an Atmosphere account</button>
</form>`;
}

export function renderClubAuthRetry(message, next, installable) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Return to TV Club</title>
${installable ? clubPwaHead() : ''}
<link rel="stylesheet" href="/catalog.css"></head><body><main class="shell catalog-body">
<h1>Authorization incomplete</h1><p>${escape(message)}</p><p><a href="${escape(next)}">Return to TV Club</a></p>
</main></body></html>`;
}

export function renderClubAccount({ viewer, next, returnLink = next, csrf, error, installable, canSignUp, hostEnrollment, waitlist }) {
  const title = viewer ? 'Your TV Club account' : 'Sign in to TV Club';
  const inputs = `<input type="hidden" name="_csrf" value="${escape(csrf)}"><input type="hidden" name="next" value="${escape(next)}">`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title>
${installable ? clubPwaHead() : ''}
<link rel="stylesheet" href="/catalog.css"><link rel="stylesheet" href="/club.css">
${viewer ? '' : '<link rel="stylesheet" href="/actor-picker.css"><script src="/actor-picker.js" defer></script>'}
</head><body><a class="skip" href="#main">Skip to content</a>
<header class="site-header"><div class="shell site-bar"><a class="site-name" href="/">TV Club</a>${viewer
    ? `<nav aria-label="Site"><a href="${myClubsPath}">My clubs</a><a href="/account" aria-current="page">Account</a></nav>` : ''}</div></header>
<main class="shell catalog-body" id="main" tabindex="-1"><section class="results">
<h1>${title}</h1>
${error ? `<p class="ui-notice ui-notice--error" role="alert">${escape(error)}</p>` : ''}
${hostEnrollment ? `<p>Already approved? Send your handle or DID privately to the TV Club operator who contacted you. Once they confirm enrollment, <a href="${clubStart}">return to setup</a>.</p>
${waitlist ? `<p><a href="${waitlistPath}">Join the host waitlist</a> if you haven’t requested a place.</p>` : ''}` : ''}
${viewer ? `<p>Signed in as <strong>${escape(viewer.handle ? '@' + viewer.handle : viewer.did)}</strong>.</p>
<div class="ui-actions"><a href="${escape(returnLink)}">${returnLink === '/' ? 'Back to TV Club' : returnLink === myClubsPath ? 'Return to My clubs' : 'Return to your club'}</a>
<form method="post" action="/account/logout">${inputs}<button class="ui-button ui-button--quiet" type="submit">Sign out of TV Club</button></form></div>`
  : `<p>${next === clubStart ? 'Hosting is limited to approved rehearsal accounts. Sign in to continue to club setup.' : 'Use your Atmosphere account across TV Club. You can authorize individual clubs when you visit them.'}</p>
<form class="club-form" method="post" action="/account/login">${inputs}
${renderActorPicker({ id: 'tvclub-account', name: 'handle', label: 'Atmosphere account', allowDid: true })}
<button class="ui-button" type="submit">Sign in</button></form>
${canSignUp && clubSignupReturn(next) ? renderClubSignup({ csrf, next }) : ''}`}
</section></main></body></html>`;
}
