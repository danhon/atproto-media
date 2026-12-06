import { createHash } from 'node:crypto';
import { escapeHtml } from './share-metadata.mjs';

export const clubStart = '/clubs/start';
export const hostedClubs = 'hosted-club';

export function rehearsalClub(tester) {
  // This rehearsal gives the designated account one club. A new attempt for
  // the same account always resumes the same Space, even after a restart.
  const id = createHash('sha256').update(tester.did).digest('hex').slice(0, 32);
  return { path: `/clubs/c-${id}`, key: `club-${id}`, authority: tester.did, handle: tester.handle };
}

export function hostedClubRoot(pathname) {
  return /^\/clubs\/c-[0-9a-f]{32}(?=\/|$)/.exec(pathname)?.[0];
}

export function renderClubSetup({ path, handle, signedIn, csrf, title, error }) {
  const account = escapeHtml(handle);
  const action = signedIn ? 'setup' : 'login';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Start a Neuromancer club | TV Club</title><link rel="stylesheet" href="/catalog.css"><link rel="stylesheet" href="/club.css">
</head><body><a class="skip" href="#main">Skip to content</a>
<header class="site-header"><div class="shell site-bar"><a class="site-name" href="/">TV Club</a></div></header>
<main class="shell catalog-body" id="main" tabindex="-1"><section class="results">
<h1>Start a Neuromancer club</h1>
${error ? `<p class="ui-notice ui-notice--error" role="alert">${escapeHtml(error)}</p>` : ''}
${signedIn ? `<p>You’re hosting with <strong>${account}</strong>. Your club name and schedule will be public. Invited members can read and post.</p>`
    : `<p>Sign in with the rehearsal Atmosphere account <strong>${account}</strong>. TV Club will ask for permission to create and manage your club’s Space.</p>`}
<form class="club-form" method="post" action="${escapeHtml(path)}/${action}">
  <input type="hidden" name="_csrf" value="${escapeHtml(csrf)}">
  ${signedIn ? `<label class="ui-field">Club name <input class="ui-input" name="title" maxlength="80" value="${escapeHtml(title)}" required></label>
  <button class="ui-button" type="submit">Create club</button>`
    : '<button class="ui-button" type="submit" name="as" value="host">Sign in to host</button>'}
</form>
${signedIn ? `<form class="club-form" method="post" action="${escapeHtml(path)}/logout">
  <input type="hidden" name="_csrf" value="${escapeHtml(csrf)}">
  <button class="ui-button ui-button--quiet" type="submit">Sign out</button>
</form>` : ''}
</section></main></body></html>`;
}
