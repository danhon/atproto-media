import { renderActorPicker } from './actor-picker.mjs';
import { escapeHtml, shareMetadata } from './share-metadata.mjs';

function webUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
  } catch {
    return '';
  }
}

function episodePath(slug) {
  return `/episodes/${encodeURIComponent(slug)}`;
}

const phases = [
  { id: 'before', title: 'Before the episode' },
  { id: 'release', title: 'Release-night reactions' },
  { id: 'after', title: 'After the episode' },
];

function phaseId(phase) {
  const ids = { before: 'before', pre: 'before', speculation: 'before', 'pre-episode': 'before', release: 'release', live: 'release', 'release-night': 'release' };
  return Object.hasOwn(ids, phase) ? ids[phase] : 'after';
}

function sourceLink(link) {
  const href = webUrl(link.url);
  if (!href) return '';
  const rootUrl = webUrl(link.rootUrl);

  return `<li class="source-item">
    <a class="source-link" href="${escapeHtml(href)}" rel="nofollow noreferrer">
      <span class="source-content">
        <span class="source-name">${escapeHtml(link.source || new URL(href).hostname)}</span>
        <span class="source-title">${escapeHtml(link.title || 'Episode discussion')}</span>
        <span class="source-policy">${escapeHtml(link.spoilerPolicy || link.spoilers || 'Spoilers possible')}</span>
      </span>
      <span class="outbound" aria-hidden="true">↗</span>
    </a>
    ${rootUrl ? `<a class="source-thread" href="${escapeHtml(rootUrl)}" rel="nofollow noreferrer">Open thread root</a>` : ''}
  </li>`;
}

function sourceSection(links, mentions) {
  const groups = phases.map((phase) => {
    const items = links.filter((link) => phaseId(link.phase) === phase.id).map(sourceLink).join('');
    return items ? `<section class="source-group" id="${phase.id}"><h3>${phase.title}</h3><ul class="source-list">${items}</ul></section>` : '';
  }).join('');
  const indexed = mentions.map((mention) => sourceLink({
    ...mention,
    title: mention.author ? `${mention.isReply ? 'Reply' : 'Discussion'} from ${mention.author}` : mention.title,
  })).join('');
  return `${groups}${indexed ? `<section class="source-group"><h3>Bluesky mentions</h3><ul class="source-list">${indexed}</ul></section>` : ''}` ||
    '<p class="panel-note">No outside discussions linked yet.</p>';
}

function contextInputs(slug, token) {
  return `<input type="hidden" name="episode" value="${escapeHtml(slug)}">${token ? `<input type="hidden" name="_csrf" value="${escapeHtml(token)}">` : ''}`;
}

function moderationPanel(queue, listed, fields, { automaticReview, unavailablePending, reviewOpen, canonicalPath }) {
  function entry({ key, url }, pending) {
    const href = webUrl(url);
    return `<li class="review-item"><form method="post" action="/episode/moderate">${fields}
      <input type="hidden" name="key" value="${escapeHtml(key)}">
      <fieldset>
        <legend>${pending ? 'Pending link' : 'Listed link'}</legend>
        ${href ? `<a class="review-source" href="${escapeHtml(href)}" rel="nofollow noreferrer">${escapeHtml(href)}</a>` : ''}
        <div class="review-actions">${pending ? '<button class="button" name="action" value="list" type="submit">List link</button>' : ''}
          <button class="button button-quiet" name="action" value="remove" type="submit">Remove link</button>
        </div>
      </fieldset>
    </form></li>`;
  }

  if (!queue.length && !listed.length && !unavailablePending && !automaticReview && !reviewOpen) return '';

  const links = queue.length || listed.length
    ? `<ol class="review-list">${queue.map((item) => entry(item, true)).join('')}${listed.map((item) => entry(item, false)).join('')}</ol>`
    : '<p>No public links waiting for review.</p>';
  const recheck = unavailablePending ? `<form method="get" action="${escapeHtml(canonicalPath)}#review-directory">
    <p>${unavailablePending} pending ${unavailablePending === 1 ? 'link is' : 'links are'} unavailable.</p>
    <button class="button button-quiet" name="review" value="1" type="submit">Recheck pending links</button>
  </form>` : '';
  return `<details class="disclosure" id="review-directory"${reviewOpen ? ' open' : ''}><summary>Review directory</summary>${links}${recheck}</details>`;
}

function replyList(replies, canModerate, fields) {
  if (!replies.length) return '<p class="panel-note">No replies yet.</p>';

  return `<ol class="reply-list">${replies.map((reply) => {
    const date = new Date(reply.createdAt);
    const timestamp = Number.isFinite(date.valueOf())
      ? `<time datetime="${date.toISOString()}">${new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' }).format(date)}</time>`
      : '';
    const hide = canModerate && reply.key ? `<form method="post" action="/episode/moderate">${fields}
      <input type="hidden" name="key" value="${escapeHtml(reply.key)}">
      <input type="hidden" name="target" value="reply">
      <button class="copy-button" type="submit" name="action" value="remove">Hide reply</button>
    </form>` : '';
    return `<li><article class="reply"><header><span>${escapeHtml(reply.author || 'Participant')}</span>${timestamp}</header><p>${escapeHtml(reply.text)}</p>${hide}</article></li>`;
  }).join('')}</ol>`;
}

function relatedEpisodeList(episodes, episode, slug) {
  const siblings = episodes.filter((item) => item.slug && item.slug !== slug &&
    (item.seriesKey && episode.seriesKey ? item.seriesKey === episode.seriesKey
      : !item.seriesTitle || item.seriesTitle === episode.seriesTitle));
  if (!siblings.length) return '';
  const nearby = siblings.length <= 24 ? siblings : siblings
    .filter(item => item.seasonNumber === episode.seasonNumber).slice(0, 24);

  return `<section class="utility" aria-labelledby="other-episodes">
    <h2 id="other-episodes">More ${escapeHtml(episode.seriesTitle)}</h2>
    <ul class="episode-list">${nearby.map((item) => `<li><a href="${escapeHtml(item.canonicalPath ?? episodePath(item.slug))}">${escapeHtml(item.title)}</a></li>`).join('')}</ul>
    ${siblings.length > nearby.length ? '<a href="/catalog">Browse the full catalog</a>' : ''}
  </section>`;
}

function showNavigation(episodes, currentShow) {
  const firstEpisodes = new Map();
  for (const { slug, seriesTitle, canonicalPath } of episodes) {
    if (slug && seriesTitle && !firstEpisodes.has(seriesTitle)) firstEpisodes.set(seriesTitle, canonicalPath ?? episodePath(slug));
  }
  if (firstEpisodes.size < 2) return '';
  if (firstEpisodes.size > 8) return '<nav class="show-nav" aria-label="Shows"><a href="/shows">Browse all shows</a></nav>';

  const links = Array.from(firstEpisodes, ([title, path]) =>
    `<a href="${escapeHtml(path)}"${title === currentShow ? ' aria-current="true"' : ''}>${escapeHtml(title)}</a>`).join('');
  return `<nav class="show-nav" aria-label="Shows">${links}</nav>`;
}

function signInForm({ enabled, demo, fields }) {
  if (!enabled) return '';

  const form = `<form method="post" action="/login" class="compact-form">${fields}
      ${demo ? `<label for="handle">Demo handle</label>
      <input id="handle" name="handle" autocomplete="username" placeholder="you.example" required maxlength="253" spellcheck="false" autocapitalize="none">`
    : renderActorPicker({ id: 'handle', name: 'handle', label: 'Atmosphere account' })}
      <button class="button" type="submit">${demo ? 'Enter demo' : 'Sign in'}</button>
    </form>`;
  if (demo) return `<section class="utility" aria-labelledby="sign-in-title" id="sign-in">
    <h2 id="sign-in-title">Sign in to the demo</h2>
    <p>Use a fictional handle. Replies and watch marks stay in this local demo.</p>${form}</section>`;
  return `<details class="utility disclosure" id="sign-in"><summary>Tester sign-in</summary>
    <p>Only the designated test account can sign in. Replies publish to its public repository. Watch marks go to its private Personal Space.</p>
    ${form}</details>`;
}

export function renderEpisodePage({
  origin, clubOrigin, episode, episodes = [], links = [], events = [], replies = [], mentions = [], viewer = null,
  notice = '', error = '', csrfToken = '', watching = false, enableWatch = false,
  enableSignIn = true, enableReplies = true, enableMentions = true, demoMode = false,
  reviewQueue = [], moderationEntries = [], canModerate = false, browseLinks = [], automaticReview = false, unavailablePending = 0,
  reviewOpen = false,
} = {}) {
  const slug = episode.slug || episode.id || '73-yards';
  const canonicalPath = episode.canonicalPath ?? episodePath(slug);
  const canonical = new URL(canonicalPath, origin).href;
  const fields = contextInputs(slug, csrfToken);
  const title = `${episode.title} · ${episode.seriesTitle}`;
  const metadataDescription = `Media Discussions proof of concept. Explore conversations about ${episode.title} from ${episode.seriesTitle} across communities.`;
  const image = slug === '73-yards' ? { path: '/og/73-yards.png', alt: '73 Yards in pale lettering over an abstract indigo landscape' } : undefined;
  const blueskyShare = `https://bsky.app/intent/compose?${new URLSearchParams({ text: `${title}\n\n${canonical}` })}`;
  const episodeNumber = episode.episodeNumber == null ? '' : [
    episode.seasonNumber == null ? '' : `Season ${escapeHtml(episode.seasonNumber)}`,
    `Episode ${escapeHtml(episode.episodeNumber)}`,
  ].filter(Boolean).join(' <span aria-hidden="true">·</span> ');
  const kindLabel = { special: 'Special', movie: 'Television film', short: 'Short', webisode: 'Web installment' }[episode.kind];
  const catalogSources = [...(episode.bbcProgrammes ?? []), ...(episode.referenceSources ?? [])].filter(source => webUrl(source.url));
  const seriesReferences = (episode.seriesReferences ?? []).filter(source =>
    webUrl(source.url) && !catalogSources.some(({ url }) => url === source.url));
  const appleSource = episode.sources?.find((source) => source.source === 'apple-tv');
  const watchUrl = webUrl(episode.watchUrl || appleSource?.url);
  const watchHost = watchUrl && new URL(watchUrl).hostname;
  const watchLabel = watchHost === 'tv.apple.com' ? 'Watch on Apple TV'
    : ['primevideo.com', 'www.primevideo.com'].includes(watchHost) ? 'Watch on Prime Video' : 'Watch episode';
  const relatedEpisodes = relatedEpisodeList(episodes, episode, slug);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light">
  <title>${escapeHtml(title)} · Media Discussions proof of concept</title>
  ${shareMetadata({ canonical, title, description: metadataDescription, siteName: 'Media Discussions', image })}
  <link rel="stylesheet" href="/style.css">
  <script src="/episode.js" defer></script>
  ${!viewer && enableSignIn && !demoMode ? '<link rel="stylesheet" href="/actor-picker.css"><script src="/actor-picker.js" defer></script>' : ''}
</head>
<body>
  <a href="#main" class="skip-link">Skip to content</a>
  <header class="site-header">
    <div class="header-inner">
      <a class="brand" href="/"><span class="brand-mark" aria-hidden="true"></span><span>Media Discussions</span></a>
      <nav class="header-nav" aria-label="Page">${relatedEpisodes ? '<a href="#other-episodes">Episodes</a>' : ''}<a href="#sources">Sources</a><a href="#discussion">Discussion</a><a href="/docs">Docs</a>${viewer ? '<a href="#account">Account</a>' : demoMode && enableSignIn ? '<a href="#sign-in">Demo sign-in</a>' : ''}</nav>
    </div>
  </header>
  <main class="page" id="main" tabindex="-1">
    <aside class="poc-note" aria-label="About this experiment">
      <strong>${demoMode ? 'Local demo · ' : ''}Proof of concept</strong>
      <p>Can one episode link help you find conversations across communities? Explore the sources below.
        ${demoMode ? 'Use fictional accounts here.' : viewer ? 'You’re testing with a real account. Replies are public.' : 'Visitors have read-only access.'}</p>
      <a href="/docs/project-aims">What we’re testing</a>${clubOrigin ? `<a href="${escapeHtml(clubOrigin)}">Visit TV Club</a>` : ''}
    </aside>
    ${showNavigation(episodes, episode.seriesTitle)}
    ${browseLinks.length ? `<nav class="show-nav" aria-label="Episode hierarchy">${browseLinks.map(({ label, url }) =>
      `<a href="${escapeHtml(url)}">${escapeHtml(label)}</a>`).join('')}</nav>` : ''}
    <section class="hero" aria-labelledby="episode-title">
      <div class="hero-content">
        <p class="series">${escapeHtml(episode.seriesTitle)}</p>
        <h1 id="episode-title">${escapeHtml(episode.title)}</h1>
        ${episodeNumber ? `<p class="episode-number">${episodeNumber}</p>` : ''}
        ${kindLabel ? `<p class="episode-number">${kindLabel}</p>` : ''}
        ${episode.description ? `<p class="hero-description">${escapeHtml(episode.description)}</p>` : ''}
        <div class="hero-links"><a class="button button-light" href="#sources">Find discussions</a>${watchUrl ? `<a class="button button-secondary" href="${escapeHtml(watchUrl)}" rel="noreferrer">${watchLabel} <span aria-hidden="true">↗</span></a>` : ''}</div>
      </div>
      <div class="hero-art" aria-hidden="true"><span></span><span></span><span></span></div>
    </section>

    ${notice ? `<p class="feedback" role="status">${escapeHtml(notice)}</p>` : ''}
    ${error ? `<p class="feedback feedback-error" role="alert">${escapeHtml(error)}</p>` : ''}

    <div class="page-columns">
      <div class="main-column">
        ${events.length ? `<section aria-labelledby="broadcasts-heading" class="content-section">
          <h2 id="broadcasts-heading">Broadcast and streaming releases</h2>
          <p><a href="/events">Browse the episode release calendar</a></p>
          <ul>${events.map(({ name, date, startsAt, inferred, status, source, smoke, atmo }) => {
            const time = inferred ? ' · Midnight Eastern (inferred)'
              : startsAt ? ` · ${startsAt.slice(11, 16)} UTC${startsAt.endsWith('Z') ? '' : startsAt.slice(-6)}` : '';
            return `<li><b>${escapeHtml(name)}</b>${status ? ` · ${escapeHtml(status)}` : ''}${date ? ` · <time datetime="${escapeHtml(startsAt ?? date)}">${escapeHtml(date + time)}</time>` : ''}${source ? ` · <a href="${escapeHtml(source)}">Source</a>` : ''}${smoke ? ` · <a href="${escapeHtml(smoke)}">Smoke Signal</a>` : ''}${atmo ? ` · <a href="${escapeHtml(atmo)}">atmo.rsvp</a>` : ''}</li>`;
          }).join('')}</ul></section>` : ''}
        <section aria-labelledby="sources-heading" id="sources" class="content-section">
          <h2 id="sources-heading">Discussion directory</h2>
          ${sourceSection(links, mentions)}
          ${viewer && enableMentions ? `<details class="disclosure"><summary>Add a Bluesky mention</summary>
            <form method="post" action="/episode/mention" class="compact-form">${fields}
              <label for="mention-url">Link to a Bluesky post about this episode</label>
              <input id="mention-url" type="url" name="url" inputmode="url" placeholder="https://bsky.app/profile/…/post/…" required maxlength="2048">
              <button class="button" type="submit">Add link</button>
            </form></details>` : ''}
          ${canModerate ? moderationPanel(reviewQueue, moderationEntries, fields, { automaticReview, unavailablePending, reviewOpen, canonicalPath }) : ''}
        </section>

        <section aria-labelledby="discussion-heading" id="discussion" class="content-section">
          <h2 id="discussion-heading">Episode thread</h2>
          <p class="panel-note">Episode spoilers are welcome here. Keep later episodes under wraps.</p>
          ${replyList(replies, viewer && canModerate, fields)}
          ${viewer && enableReplies ? `<form method="post" action="/episode/reply" class="compact-form reply-form">${fields}
            <label for="reply">Your reply</label>
            <textarea id="reply" name="text" rows="4" maxlength="1000" required></textarea>
            <button class="button" type="submit">Post reply</button>
          </form>` : ''}
        </section>
      </div>

      <aside class="utilities" aria-label="Episode tools">
        <section class="utility" aria-labelledby="share-title">
          <h2 id="share-title">Share episode</h2>
          <a href="${escapeHtml(canonical)}" class="share-url" id="episode-url">${escapeHtml(canonical)}</a>
          <button type="button" class="copy-button" id="copy-episode" hidden>Copy link</button>
          <a class="text-action" href="${escapeHtml(blueskyShare)}">Share on Bluesky</a>
          <p class="copy-status" id="copy-status" role="status"></p>
        </section>
        ${viewer ? `<section id="account" class="utility" aria-labelledby="account-title">
          <h2 id="account-title">${demoMode ? 'Your demo account' : 'Your account'}</h2><p class="viewer">${escapeHtml(viewer.handle || viewer.did)}</p>
          ${enableWatch ? `<form action="/episode/watch" method="post" class="compact-form">${fields}
            <input type="hidden" name="watched" value="${!watching}">
            <button type="submit" class="button">${watching ? 'Mark unwatched' : 'Mark watched privately'}</button>
          </form>` : ''}
          <form action="/logout" method="post">${fields}<button type="submit" class="copy-button">Sign out</button></form>
        </section>` : signInForm({ enabled: enableSignIn, demo: demoMode, fields })}
        ${relatedEpisodes}
        ${catalogSources.length ? `<section class="utility" aria-labelledby="metadata-title">
          <h2 id="metadata-title">Episode information</h2>
          <p><time datetime="${escapeHtml(episode.airDate)}">${escapeHtml(episode.airDate)}</time></p>
          <ul class="episode-list">${catalogSources.map(({ label, url }) =>
            `<li><a href="${escapeHtml(url)}" rel="noreferrer">${escapeHtml(label)}</a></li>`).join('')}</ul>
          ${seriesReferences.length ? `<ul class="episode-list">${seriesReferences.map(({ label, url }) =>
            `<li><a href="${escapeHtml(url)}" rel="noreferrer">${escapeHtml(label)} series guide</a></li>`).join('')}</ul>` : ''}
          ${catalogSources.some(({ label }) => label === 'TVmaze') ? '<p>TVmaze data under <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>.</p>' : ''}
        </section>` : ''}
      </aside>
    </div>
  </main>
</body>
</html>`;
}
