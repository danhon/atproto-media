import { renderActorPicker } from './actor-picker.mjs';

const specialCharacters = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => specialCharacters[character]);
}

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

  return `<li class="source-item">
    <a class="source-link" href="${escapeHtml(href)}" rel="nofollow noreferrer">
      <span class="source-content">
        <span class="source-name">${escapeHtml(link.source || new URL(href).hostname)}</span>
        <span class="source-title">${escapeHtml(link.title || 'Episode discussion')}</span>
        <span class="source-policy">${escapeHtml(link.spoilerPolicy || link.spoilers || 'Spoilers possible')}</span>
      </span>
      <span class="outbound" aria-hidden="true">↗</span>
    </a>
  </li>`;
}

function sourceSection(links, mentions) {
  const groups = phases.map((phase) => {
    const items = links.filter((link) => phaseId(link.phase) === phase.id).map(sourceLink).join('');
    return items ? `<section class="source-group" id="${phase.id}"><h3>${phase.title}</h3><ul class="source-list">${items}</ul></section>` : '';
  }).join('');
  const indexed = mentions.map((mention) => sourceLink({
    url: mention.url,
    title: mention.author ? `Discussion from ${mention.author}` : 'Episode mention',
    source: 'Bluesky',
    spoilerPolicy: 'Spoilers possible',
  })).join('');
  return `${groups}${indexed ? `<section class="source-group"><h3>Bluesky mentions</h3><ul class="source-list">${indexed}</ul></section>` : ''}` ||
    '<p class="panel-note">No outside discussions linked yet.</p>';
}

function contextInputs(slug, token) {
  return `<input type="hidden" name="episode" value="${escapeHtml(slug)}">${token ? `<input type="hidden" name="_csrf" value="${escapeHtml(token)}">` : ''}`;
}

function moderationPanel(queue, listed, fields, automaticReview) {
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

  if (!queue.length && !listed.length) return automaticReview
    ? '<details class="disclosure"><summary>Review directory</summary><p>No public links waiting for review.</p></details>' : '';

  return `<details class="disclosure"><summary>Review directory</summary><ol class="review-list">${queue.map((item) => entry(item, true)).join('')}${listed.map((item) => entry(item, false)).join('')}</ol></details>`;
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

  return `<section class="utility" aria-labelledby="sign-in-title" id="sign-in"><h2 id="sign-in-title">${demo ? 'Sign in to the demo' : 'Join the discussion'}</h2>
    ${demo ? '<p>Use a local demo identity to try the forms.</p>' : '<p>Sign in with your AT Protocol account.</p>'}
    <form method="post" action="/login" class="compact-form">${fields}
      ${demo ? `<label for="handle">Demo handle</label>
      <input id="handle" name="handle" autocomplete="username" placeholder="you.example" required maxlength="253" spellcheck="false" autocapitalize="none">`
    : renderActorPicker({ id: 'handle', name: 'handle', label: 'ATProto account' })}
      <button class="button" type="submit">${demo ? 'Enter demo' : 'Sign in'}</button>
    </form>
  </section>`;
}

export function renderEpisodePage({
  origin, episode, episodes = [], links = [], events = [], replies = [], mentions = [], viewer = null,
  notice = '', error = '', csrfToken = '', watching = false, enableWatch = false,
  enableSignIn = true, enableReplies = true, enableMentions = true, demoMode = false,
  reviewQueue = [], moderationEntries = [], canModerate = false, browseLinks = [], automaticReview = false,
} = {}) {
  const slug = episode.slug || episode.id || '73-yards';
  const canonical = new URL(episode.canonicalPath ?? episodePath(slug), origin).href;
  const fields = contextInputs(slug, csrfToken);
  const title = `${episode.title} · ${episode.seriesTitle}`;
  const metadataDescription = `Find and join discussions about ${episode.title} from ${episode.seriesTitle}.`;
  const imagePath = slug === '73-yards' ? '/og/73-yards.png' : '/og/episode.png';
  const imageUrl = new URL(imagePath, origin).href;
  const imageAlt = slug === '73-yards' ? '73 Yards in pale lettering over an abstract indigo landscape' : 'Episode threads over an abstract indigo landscape';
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
  const discussionHref = viewer ? '#discussion' : enableSignIn ? '#sign-in' : '#discussion';
  const relatedEpisodes = relatedEpisodeList(episodes, episode, slug);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light">
  <title>${escapeHtml(title)} · Episode threads</title>
  <meta name="description" content="${escapeHtml(metadataDescription)}">
  <link rel="canonical" href="${escapeHtml(canonical)}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Media Discussions">
  <meta property="og:locale" content="en_US">
  <meta property="og:url" content="${escapeHtml(canonical)}">
  <meta property="og:title" content="${escapeHtml(title)}">
  <meta property="og:description" content="${escapeHtml(metadataDescription)}">
  <meta property="og:image" content="${escapeHtml(imageUrl)}">
  ${imageUrl.startsWith('https://') ? `<meta property="og:image:secure_url" content="${escapeHtml(imageUrl)}">` : ''}
  <meta property="og:image:type" content="image/png">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="${escapeHtml(imageAlt)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${escapeHtml(title)}">
  <meta name="twitter:description" content="${escapeHtml(metadataDescription)}">
  <meta name="twitter:image" content="${escapeHtml(imageUrl)}">
  <meta name="twitter:image:alt" content="${escapeHtml(imageAlt)}">
  <link rel="stylesheet" href="/style.css">
  <script src="/episode.js" defer></script>
  ${!viewer && enableSignIn && !demoMode ? '<link rel="stylesheet" href="/actor-picker.css"><script src="/actor-picker.js" defer></script>' : ''}
</head>
<body>
  <a href="#main" class="skip-link">Skip to content</a>
  <header class="site-header">
    <div class="header-inner">
      <a class="brand" href="/"><span class="brand-mark" aria-hidden="true"></span><span>Episode threads</span></a>
      <nav class="header-nav" aria-label="Page">${relatedEpisodes ? '<a href="#other-episodes">Episodes</a>' : ''}<a href="#sources">Sources</a><a href="#discussion">Discussion</a><a href="/docs">Docs</a>${viewer ? '<a href="#account">Account</a>' : enableSignIn ? '<a href="#sign-in">Sign in</a>' : ''}</nav>
    </div>
  </header>
  <main class="page" id="main" tabindex="-1">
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
          ${canModerate ? moderationPanel(reviewQueue, moderationEntries, fields, automaticReview) : ''}
        </section>

        <section aria-labelledby="discussion-heading" id="discussion" class="content-section">
          <h2 id="discussion-heading">Episode thread</h2>
          <p class="panel-note">Episode spoilers are welcome here. Keep later episodes under wraps.</p>
          ${replyList(replies, viewer && canModerate, fields)}
          ${viewer && enableReplies ? `<form method="post" action="/episode/reply" class="compact-form reply-form">${fields}
            <label for="reply">Your reply</label>
            <textarea id="reply" name="text" rows="4" maxlength="1000" required></textarea>
            <button class="button" type="submit">Post reply</button>
          </form>` : !viewer && enableSignIn && enableReplies ? `<a class="text-action" href="${discussionHref}">Sign in to reply <span aria-hidden="true">→</span></a>` : ''}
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
