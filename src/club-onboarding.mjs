import { createHash } from 'node:crypto';
import { escapeHtml } from './share-metadata.mjs';
import { clubPwaHead } from './club-pwa.mjs';
import { clubSpaceRef } from './club-space.mjs';
import { isActorDid } from './record-contract.mjs';

export const clubStart = '/clubs/start';

export function rehearsalHostDids(setting = '') {
  const dids = setting.split(',').map(value => value.trim()).filter(Boolean);
  if (!dids.every(isActorDid)) throw new Error('TV_CLUB_REHEARSAL_HOST_DIDS must contain valid account DIDs');
  return [...new Set(dids)];
}

export function rehearsalClub(tester) {
  // This rehearsal gives the designated account one club. A new attempt for
  // the same account always resumes the same Space, even after a restart.
  const id = createHash('sha256').update(tester.did).digest('hex').slice(0, 32);
  return { path: `/clubs/c-${id}`, key: `club-${id}`, authority: tester.did, handle: tester.handle };
}

export function hostedClubRoot(pathname) {
  return /^\/clubs\/c-[0-9a-f]{32}(?=\/|$)/.exec(pathname)?.[0];
}

export function clubForSpace(authority, key) {
  const spaceUri = clubSpaceRef(authority, key).toString();
  const id = createHash('sha256').update(spaceUri).digest('hex').slice(0, 32);
  return { authority, key, spaceUri, path: `/clubs/c-${id}` };
}

export function renderClubSetup({ path, handle, signedIn, csrf, title, error, accountMode, hasViewer, canCreate = signedIn, accountLink, installable }) {
  const account = escapeHtml(handle);
  const action = canCreate ? 'setup' : 'login';
  const changeAccount = accountMode && hasViewer;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${installable ? clubPwaHead() : ''}
<title>Start a Neuromancer club | TV Club</title><link rel="stylesheet" href="/catalog.css"><link rel="stylesheet" href="/club.css">
</head><body><a class="skip" href="#main">Skip to content</a>
<header class="site-header"><div class="shell site-bar"><a class="site-name" href="/">TV Club</a></div></header>
<main class="shell catalog-body" id="main" tabindex="-1"><section class="results">
<h1>Start a Neuromancer club</h1>
${error ? `<p class="ui-notice ui-notice--error" role="alert">${escapeHtml(error)}</p>` : ''}
${canCreate ? `<p>You’re hosting with <strong>${account}</strong>. Your club name and schedule will be public. Invited members can read and post.</p>`
    : accountMode && signedIn ? `<p>You’re signed in as <strong>${account}</strong>. Allow TV Club to create this Space so you can start the club.</p>`
    : accountMode && hasViewer ? `<p>Switch to <strong>${account}</strong> to host the rehearsal club.</p>`
    : `<p>Sign in with the rehearsal Atmosphere account <strong>${account}</strong>. TV Club will ask for permission to create and manage your club’s Space.</p>`}
${accountMode && hasViewer && !signedIn ? '' : `<form class="club-form" method="post" action="${escapeHtml(path)}/${action}">
  <input type="hidden" name="_csrf" value="${escapeHtml(csrf)}">
  ${canCreate ? `<label class="ui-field">Club name <input class="ui-input" name="title" maxlength="80" value="${escapeHtml(title)}" required></label>
  <button class="ui-button" type="submit">Create club</button>`
    : accountMode ? `<button class="ui-button" type="submit">${signedIn ? 'Allow Space setup' : 'Sign in'}</button>`
    : '<button class="ui-button" type="submit" name="as" value="host">Sign in to host</button>'}
</form>`}
${changeAccount ? `<p><a href="${escapeHtml(accountLink)}">${signedIn ? 'Your TV Club account' : 'Switch account'}</a></p>` : ''}
${signedIn && !accountMode ? `<form class="club-form" method="post" action="${escapeHtml(path)}/logout">
  <input type="hidden" name="_csrf" value="${escapeHtml(csrf)}">
  <button class="ui-button ui-button--quiet" type="submit">Sign out</button>
</form>` : ''}
</section></main></body></html>`;
}
