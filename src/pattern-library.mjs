import { renderActorPicker } from './actor-picker.mjs';
import { clubEpisodeSpoilers, renderClubEpisodeDiscussion, renderClubHero, renderClubMessages, renderClubRelease } from './club.mjs';
import { clubThreadKey, clubThreadLink, clubThreadView } from './club-threads.mjs';

const previewAccounts = [
  { handle: 'morgan.example', displayName: 'Morgan Lee', avatar: '/docs/patterns/earth.jpg' },
  { handle: 'morgan-fan.example', displayName: 'Morgan Lee', avatar: '/docs/patterns/unavailable.jpg' },
  { handle: 'avery.example', displayName: 'Avery Chen' },
  { handle: 'night-watch.example', displayName: '' },
];

export function patternAccounts(input) {
  const query = (input ?? '').trim().toLowerCase();
  if (query === 'offline') return null;
  if (query.length < 2 || query.length > 253) return [];
  return previewAccounts.filter(({ handle, displayName }) => `${displayName} ${handle}`.toLowerCase().includes(query));
}

const opening = { uri: 'at:space/fixture/episode-1-opening', author: 'morgan.example', createdAt: '2027-01-22T12:00:00Z',
  subject: 'Opening scene', text: 'What did everyone think of the opening?' };
const episodeOnePosts = [opening, {
  uri: 'at:space/fixture/episode-1-reply', root: opening.uri, parent: opening.uri, author: 'avery.example',
  createdAt: '2027-01-23T12:00:00Z', text: 'The opening made me want to keep watching.',
}];
const partialPosts = [{
  uri: 'at:space/fixture/missing-root-reply', root: 'at:space/fixture/missing-root', parent: 'at:space/fixture/missing-root',
  author: 'avery.example', createdAt: '2027-01-22T18:00:00Z', text: 'I noticed that too.',
}];
const exampleProfiles = new Map(previewAccounts.filter(account => account.displayName).map(account => [account.handle, account]));

function discussionExample(id, title, posts, searchParams, partial = false) {
  const example = searchParams.get('example') ?? 'discussion-example';
  const query = example === id ? { thread: clubThreadKey(searchParams.get('thread')), message: clubThreadKey(searchParams.get('message')),
    sort: searchParams.get('sort'), page: searchParams.get('page'),
  } : {};
  const linkTo = options => {
    const path = clubThreadLink('/docs/patterns', options);
    const url = new URL(path, 'https://fixture.example');
    if (id !== 'discussion-example') url.searchParams.set('example', id);
    return url.pathname + url.search + (url.hash || `#${id}`);
  };
  const discussion = renderClubEpisodeDiscussion({ partial, query, view: clubThreadView(posts, query), profiles: exampleProfiles, linkTo,
    heading: 'h4', spoilerIdPrefix: `${id}-`, form: (_action, content) => `<div class="club-form">${content}</div>`,
    button: label => `<button class="ui-button" type="button" disabled>${label}</button>`,
  });
  return `<div class="ui-card pattern-stack" id="${id}"><h3>${title}</h3><p class="ui-notice">${clubEpisodeSpoilers}</p>${discussion}</div>`;
}

export function renderPatternLibrary(searchParams = new URLSearchParams()) {
  const exampleHero = renderClubHero({ title: 'Friday TV Club', invitation: 'Watch at your own pace. Meet here after the credits.' }, {
    titleTag: 'h3',
    release: '<p class="club-hero-release">Episodes 1 and 2 premiere <strong>January 22</strong></p>',
    links: '<div class="club-hero-actions"><a class="club-hero-primary ui-button" href="#access-example">Join the club</a><a href="#release-example">Watch schedule</a></div>',
  });

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>TV Club pattern library</title><link rel="stylesheet" href="/catalog.css"><link rel="stylesheet" href="/club.css">
<link rel="stylesheet" href="/actor-picker.css"><link rel="stylesheet" href="/pattern-library.css">
<script src="/actor-picker.js" defer></script><script src="/pattern-library.js" defer></script></head><body>
<a class="skip" href="#main">Skip to content</a>
<header class="site-header"><div class="shell site-bar"><a class="site-name" href="/">Media Discussions</a>
<nav aria-label="Site"><a href="/docs">Documentation</a><a href="/docs/club">TV Club guide</a></nav></div></header>
<main id="main" tabindex="-1">
<div class="intro"><div class="shell">
  <h1>TV Club pattern library</h1>
  <p>Style guide and working examples for the club and episode pages. The examples use fixture accounts and never change the live club.</p>
  <nav class="ui-actions pattern-index" aria-label="On this page"><a href="#foundations">Foundations</a><a href="#controls">Controls and forms</a><a href="#feedback">Feedback</a><a href="#club">TV Club</a><a href="#contributing">Contributing</a></nav>
</div></div>
<div class="shell pattern-page">
<section class="pattern-section" id="foundations"><h2>Foundations</h2>
  <div class="pattern-grid">
    <div class="ui-card pattern-stack"><h3>Typography</h3><p>Use system sans for text and controls, Georgia for display headings, and monospace for identifiers.</p>
      <p class="pattern-display">After the credits</p><p>Use one page heading. Keep labels short and size detail text for comfortable reading.</p><code>morgan.example</code></div>
    <div class="ui-card pattern-stack"><h3>Color</h3><ul class="pattern-palette">
      <li class="pattern-paper">Paper</li><li class="pattern-surface">Surface</li><li class="pattern-green">Primary action</li><li class="pattern-tint">Tint</li></ul>
      <p>Use ink for body text and muted ink for secondary text. Keep text at WCAG AA contrast, and use a visible outline for keyboard focus. Pair color changes with text or an icon.</p></div>
    <div class="ui-card pattern-stack"><h3>Layout and spacing</h3><p>Use the page shell and its responsive gutters. Stack cards and wrap actions as space gets tight. Start with the quarter-rem spacing scale and give touch controls at least 44 pixels.</p></div>
    <div class="ui-card pattern-stack"><h3>Icons and artwork</h3><p>Keep a text label for unfamiliar icons. Give meaningful images a short description and use empty alt text when the same information already appears next to them. Club covers use host-uploaded artwork or a solid background. Check text contrast over every crop.</p></div>
  </div>
</section>
<section class="pattern-section" id="controls"><h2>Controls and forms</h2>
  <div class="pattern-grid">
    <div class="ui-card pattern-stack"><h3>Buttons and links</h3><div class="ui-actions">
      <a class="ui-button" href="#club">Explore club examples</a><a class="ui-button ui-button--quiet" href="#feedback">See feedback states</a><button class="ui-button" type="button" disabled>Unavailable</button>
    </div><a href="#forms">Jump to form fields</a></div>
    <div class="ui-card pattern-stack" id="forms"><h3>Form fields</h3>
      <div class="ui-field"><label for="example-title">Club name</label><input class="ui-input" id="example-title" value="Friday TV Club" aria-describedby="title-help"><p class="ui-help" id="title-help">Your club name appears on the public club page and in link previews.</p></div>
      <div class="ui-field"><label for="example-link">Club link</label><input class="ui-input" id="example-link" type="url" value="tv-club.example" aria-invalid="true" aria-describedby="link-error"><p class="ui-error" id="link-error">Enter a complete URL starting with https://.</p></div>
    </div>
    <div class="ui-card pattern-stack"><h3>Account autocomplete</h3>
      <p>Use “Atmosphere account” in sign-in and invitation copy. Name Bluesky when describing its search results.</p>
      <p>Try <strong>Morgan</strong> for matching display names with a loaded photo and a failed photo. Try <strong>night</strong> for a handle-only account, <strong>missing</strong> for no matches, or <strong>offline</strong> for an unavailable search.</p>
      ${renderActorPicker({ id: 'pattern-account', name: 'member', label: 'Member account', allowDid: true, fixture: true })}
      <p class="ui-help">Example avatar photo by the Apollo 17 crew. <a href="https://images.nasa.gov/details/as17-148-22727">NASA image archive</a></p>
    </div>
    <div class="ui-card pattern-stack"><h3>Cards, lists, badges, and avatars</h3><ul class="pattern-members">
      <li><span class="ui-avatar" aria-hidden="true">ML</span><span><strong>Morgan Lee</strong><br><span class="ui-help">@morgan.example</span></span><span class="ui-badge">Member</span></li>
      <li><span class="ui-avatar" aria-hidden="true">AC</span><span><strong>Avery Chen</strong><br><span class="ui-help">@avery.example</span></span><span class="ui-badge">Host</span></li>
    </ul></div>
    <div class="ui-card pattern-stack"><h3>Tables</h3><table class="ui-table"><caption>Example permissions</caption><thead><tr><th scope="col">Role</th><th scope="col">Read</th><th scope="col">Post</th></tr></thead><tbody><tr><th scope="row">Guest</th><td>Titles and spoiler guidance</td><td>No</td></tr><tr><th scope="row">Member</th><td>Discussion</td><td>Yes</td></tr></tbody></table></div>
  </div>
</section>
<section class="pattern-section" id="feedback"><h2>Feedback</h2>
  <div class="pattern-grid">
    <div class="ui-card pattern-stack"><h3>Notices</h3><p class="ui-notice">${clubEpisodeSpoilers}</p><p class="ui-notice ui-notice--success">Member access granted.</p><p class="ui-notice ui-notice--error">The change couldn’t be confirmed. Check member access before retrying.</p></div>
    <div class="ui-card pattern-stack"><h3>Loading and empty states</h3><p class="ui-notice">Checking Space access…</p>${renderClubMessages([])}</div>
    <div class="ui-card pattern-stack"><h3>Destructive confirmation</h3><p>Name the affected account, explain the consequence, and keep cancel easy to reach.</p>
      <div><button class="ui-button ui-button--danger" type="button" data-pattern-dialog="revoke-demo" data-pattern-result="removal-result">Review removal</button></div><p role="status" id="removal-result"></p>
      <dialog class="ui-dialog" id="revoke-demo" aria-labelledby="revoke-title" aria-describedby="revoke-details">
        <h3 id="revoke-title">Revoke Morgan’s access?</h3><p id="revoke-details">@morgan.example will lose access to the club discussion and can no longer post.</p>
        <form class="ui-actions" method="dialog"><button class="ui-button ui-button--quiet" value="cancel" autofocus>Cancel</button><button class="ui-button ui-button--danger" value="revoke">Revoke access</button></form>
      </dialog>
    </div>
  </div>
</section>
<section class="pattern-section" id="club"><h2>TV Club</h2>
  ${exampleHero}
  <div class="pattern-grid">
    <div class="ui-card pattern-stack" id="release-example"><h3>Release row</h3><ol class="record-list">${renderClubRelease('2027-01-22', [
      { path: '#discussion-example', eventPath: '#event-example', label: 'Episode 1' },
      { path: '#episode-two-discussion', eventPath: '#episode-two-event', label: 'Episode 2' },
    ])}</ol><ul>
      <li id="event-example">Episode 1 availability begins January 22, 2027.</li>
      <li id="episode-two-event">Episode 2 availability begins January 22, 2027.</li>
    </ul></div>
    <div class="ui-card pattern-stack" id="access-example"><h3>Club access</h3><p><span class="ui-badge">Invitation required</span> Ask the host to invite the account you used to sign in.</p><p><span class="ui-badge">Club access confirmed</span> Choose a discussion to read and post.</p><p><span class="ui-badge">Space ready</span> Invite people by account.</p></div>
    <div class="ui-card pattern-stack"><h3>Membership controls</h3><p>Grant access before sharing the club link.</p><div class="ui-actions">
      <a class="ui-button" href="#pattern-account">Find a member</a><button class="ui-button ui-button--quiet" type="button" data-pattern-dialog="revoke-demo" data-pattern-result="member-removal-result">Review removal</button></div><p role="status" id="member-removal-result"></p></div>
    ${discussionExample('discussion-example', 'Episode 1 discussion', episodeOnePosts, searchParams)}
    ${discussionExample('episode-two-discussion', 'Episode 2 discussion', [], searchParams)}
    ${discussionExample('partial-history-example', 'Partial episode history', partialPosts, searchParams, true)}
  </div>
</section>
<section class="pattern-section pattern-stack" id="contributing"><h2>Contributing</h2>
  <p>Start with the shared styles in <code>public/patterns.css</code>. The catalog, episode, and club pages import those styles. The account picker also uses <code>public/actor-picker.css</code> and <code>public/actor-picker.js</code>. Club layouts belong in <code>public/club.css</code>. This reference uses the same styles and calls the club’s renderers for its header, releases, and threads.</p>
  <p>When adding a pattern, reuse the shared tokens and native elements first. Add its common states and fixture data here, then use the same pattern in a real screen. Check it at narrow and wide widths, at 200% zoom, and with the keyboard. Review contrast, visible focus and accessible names. Test any changes to screen reader announcements.</p>
</section>
</div></main></body></html>`;
}
