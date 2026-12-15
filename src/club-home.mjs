import { clubEpisodeTopics } from './club-topics.mjs';
import { clubPwaHead } from './club-pwa.mjs';
import { myClubsPath } from './club-address.mjs';
import { escapeHtml as escape } from './share-metadata.mjs';

const opening = clubEpisodeTopics[0].date;
const openingDay = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(opening));
const description = 'Start a TV club with your friends. Watch on your own time and catch up in episode-by-episode discussions.';

export function renderClubHome({ origin, mediaOrigin, pilotPath, startPath, accountMode, signedIn, lastClubPath }) {
  const guide = escape(new URL('/docs/club', mediaOrigin).href);
  const canonical = escape(new URL('/', origin).href);
  const returningToPilot = lastClubPath === pilotPath;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>TV Club</title><meta name="description" content="${description}"><link rel="canonical" href="${canonical}">
<meta property="og:type" content="website"><meta property="og:title" content="TV Club"><meta property="og:url" content="${canonical}">
<meta property="og:description" content="${description}"><meta name="twitter:card" content="summary">
${clubPwaHead()}<link rel="stylesheet" href="/catalog.css"><link rel="stylesheet" href="/tvclub-home.css">
</head><body class="tv-home">
<a class="skip" href="#main">Skip to content</a>
<header class="site-header"><div class="site-bar shell"><a class="site-name" href="/">TV Club</a>
<nav aria-label="Site">${signedIn ? `<a href="${myClubsPath}">My clubs</a>` : ''}<a href="${escape(new URL('/shows', mediaOrigin).href)}">Shows</a><a href="${guide}">How it works</a>${accountMode ? `<a href="/account">${signedIn ? 'Account' : 'Sign in'}</a>` : ''}</nav></div></header>
<main id="main" class="shell" tabindex="-1">
  <div class="tv-home-layout">
    <section class="tv-home-intro" aria-labelledby="tv-home-heading">
      <h1 id="tv-home-heading">Watch together.<br><span>Talk after.</span></h1>
      <p>A club for the show you can’t stop talking about. Bring your people, watch on your own time, and pick up the conversation one episode at a time.</p>
      ${lastClubPath && !returningToPilot ? `<p class="tv-home-recent"><a class="ui-button ui-button--quiet" href="${escape(lastClubPath)}">Return to last club</a></p>` : ''}
      ${startPath ? `<a class="ui-button tv-home-start" href="${escape(startPath)}">Start a Neuromancer club</a><p class="tv-home-test">Club creation is currently in rehearsal.</p>` : ''}
    </section>
    <section class="ui-card tv-home-feature" aria-labelledby="tv-home-feature">
      <p class="tv-home-date">Apple TV <span aria-hidden="true">·</span> <time datetime="${opening}">${openingDay}</time></p>
      <h2 id="tv-home-feature">Neuromancer</h2>
      <p>Explore the first TV Club. See the release schedule and the conversations planned for before the premiere.</p>
      <a class="ui-button ui-button--quiet" href="${escape(pilotPath)}">${returningToPilot ? 'Return to last club' : 'Open the Neuromancer club'}</a>
    </section>
  </div>
  <section class="tv-home-join" aria-labelledby="tv-home-join">
    <h2 id="tv-home-join">Already invited?</h2>
    <p>Open the link from your host and sign in with the Atmosphere account they invited. <a href="${guide}#joining-and-catching-up">Joining guide</a></p>
  </section>
</main>
</body></html>`;
}

export function renderMyClubs({ hostClubs, memberClubs, lastClub, unavailable, startPath, accountLink, guide, installable }) {
  function renderName({ title, detail }) {
    return `${escape(title)}${detail ? `<span class="my-clubs-detail"> ${escape(detail)}</span>` : ''}`;
  }

  function renderList(heading, clubs, host = false) {
    if (!clubs.length) return '';
    return `<section class="results"><h2>${heading}</h2>
<ul class="record-list">${clubs.map(({ path, title, detail }) =>
    `<li class="my-clubs-row"><a href="${escape(path)}">${renderName({ title, detail })}</a>${host
      ? `<a href="${escape(path)}/manage" aria-label="Manage club ${escape(title)}${detail ? ' · ' + escape(detail) : ''}">Manage club</a>` : ''}</li>`).join('')}</ul></section>`;
  }
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>My clubs · TV Club</title>
${installable ? clubPwaHead() : ''}
<link rel="stylesheet" href="/catalog.css"><link rel="stylesheet" href="/tvclub-home.css"></head>
<body class="tv-home"><a class="skip" href="#main">Skip to content</a>
<header class="site-header"><div class="site-bar shell"><a class="site-name" href="/">TV Club</a>
<nav aria-label="Site"><a href="${myClubsPath}" aria-current="page">My clubs</a><a href="${escape(accountLink)}">Account</a></nav></div></header>
<main class="shell catalog-body" id="main" tabindex="-1">
<h1>My clubs</h1>
${lastClub ? `<div class="results"><p>Last visited: ${renderName(lastClub)}</p>
<div><a class="ui-button ui-button--quiet" href="${escape(lastClub.path)}">Return to last club</a></div></div>` : ''}
${renderList('Clubs I host', hostClubs, true)}
${renderList('Clubs I’ve joined', memberClubs)}
${unavailable ? `<div class="results"><p role="status">Some clubs could not be checked. <a href="${myClubsPath}">Try again</a></p></div>` : ''}
${memberClubs.length || unavailable ? '' : `<div class="results"><p>To join a club, open the invitation link from your host. <a href="${escape(guide)}">Joining guide</a></p></div>`}
${startPath ? `<div class="results"><div><a class="ui-button ui-button--quiet" href="${escape(startPath)}">Start a Neuromancer club</a></div></div>` : ''}
</main></body></html>`;
}
