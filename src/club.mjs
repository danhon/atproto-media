import { clubEpisodeEvents, clubPath, neuromancerReleases, neuromancerSource, neuromancerWatch } from './episode-events.mjs';
import { renderActorPicker } from './actor-picker.mjs';

export { clubPath };
const releaseDays = [...new Set(neuromancerReleases.map(release => release.date))];
const dateFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' });
const dateText = date => dateFormat.format(new Date(`${date}T00:00:00Z`));
const episodes = neuromancerReleases.map(({ date, number, path }) => ({ key: `episode-${number}`, label: `Episode ${number}`, date, number, path }));
const kickoff = { key: 'kickoff', label: 'Before the premiere', path: `${clubPath}/kickoff` };
const topics = [kickoff, ...episodes];
const prompts = [
  'What detail tells you the most about the world we’ve just entered?',
  'Whose choices are you most curious about after this episode?',
  'What did the show make you notice about who has power?',
  'Where did the show let an image or a sound do the work of dialogue?',
  'Which relationship has changed most in your eyes so far?',
  'What technology feels closest to something we already live with?',
  'Which small detail would you look for on a second watch?',
  'What are you still wondering about, based only on what we’ve seen?',
  'Which choice made you reconsider an earlier episode?',
  'What would you say about the season to a friend who hasn’t seen it?',
];
export const clubTopic = key => topics.find(topic => topic.key === key);
export const clubTopicAt = path => topics.find(topic => topic.path === path);

function escape(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}

export function clubCalendar(origin, catalogDid) {
  const host = new URL(origin).host;
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Media Discussions//Neuromancer TV Club//EN',
    'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Neuromancer TV Club'];
  const events = clubEpisodeEvents({ origin, catalogDid });
  for (const [index, episode] of episodes.entries()) {
    // Keep the original release UIDs. Episode 2 is the new entry split from the premiere.
    const release = episode.number === 2 ? 'episode-2' : `release-${Math.max(1, index)}`;
    lines.push('BEGIN:VEVENT', `UID:neuromancer-${release}@${host}`, 'DTSTAMP:20261205T010806Z',
      `SEQUENCE:${episode.number === 1 ? 1 : 0}`, `DTSTART;VALUE=DATE:${episode.date.replaceAll('-', '')}`,
      `SUMMARY:Neuromancer - ${episode.label}`, `URL:${origin}${episode.path}`, 'TRANSP:TRANSPARENT',
      ...(events[index].uri ? [`X-ATPROTO-URI:${events[index].uri}`] : []), 'END:VEVENT');
  }
  return [...lines, 'END:VCALENDAR', ''].map(line => line.match(/.{1,74}/g)?.join('\r\n ') ?? '').join('\r\n');
}

export function renderClub({ origin, topic, canSignIn, csrf, viewer, host, posts, spaceUri, event, status = '', today = new Date().toISOString().slice(0, 10) }) {
  const canonical = origin + (topic?.path ?? clubPath);
  const title = topic ? `${topic.label} · Neuromancer TV Club` : 'Neuromancer TV Club';
  const inputs = `<input type="hidden" name="_csrf" value="${escape(csrf)}"><input type="hidden" name="topic" value="${escape(topic?.key)}">`;
  const form = (action, contents) => `<form class="club-form" method="post" action="${clubPath}/${action}">${inputs}${contents}</form>`;
  const button = label => `<button type="submit">${label}</button>`;
  let account = '<p>Member discussion setup is pending.</p>';
  if (viewer) account = form('logout', button('Sign out'));
  else if (canSignIn) {
    account = form('login', renderActorPicker({ id: 'club-account', name: 'handle', label: 'ATProto account', allowDid: true })
      + button('Sign in to open the club discussion'));
    if (!topic) account += form('login', '<button name="as" value="host">Host sign-in</button>');
  }
  const hostTools = host ? `<section class="results"><h2>Manage the Space</h2>
    ${form('create', button('Create or verify Space'))}
    ${form('member', `${renderActorPicker({ id: 'club-member', name: 'member', label: 'Member account', allowDid: true })}
      <button name="action" value="invite">Invite member</button><button name="action" value="revoke">Revoke access</button>`)}
    </section>` : '';
  const discussion = posts ? `<section class="results"><h2>Club discussion</h2>
    ${posts.length ? `<ol class="club-posts">${posts.map(post => `<li><b>${escape(post.author)}</b> <time datetime="${escape(post.createdAt)}">${escape(post.createdAt.slice(0, 10))}</time><p>${escape(post.text)}</p></li>`).join('')}</ol>` : '<p>No posts in this discussion yet.</p>'}
    ${form('post', `<label>Your message <textarea name="text" rows="4" maxlength="4000" required></textarea></label>${button('Post to the Space')}`)}
    ${spaceUri ? `<details><summary>ATProto Space address</summary><code>${escape(spaceUri)}</code></details>` : ''}
    </section>` : '';
  const schedule = `<section class="results"><h2>Watch schedule</h2><ol class="record-list">${releaseDays.map(date =>
    `<li class="club-release"><time datetime="${date}">${dateText(date)}</time><div>${episodes.filter(episode => episode.date === date).map(episode => `<span><a href="${episode.path}">${episode.label}</a> <a class="club-event-link" href="${episode.path}/event.json" aria-label="ATProto event for ${episode.label}">Event</a></span>`).join('')}</div></li>`).join('')}</ol><p><a href="${neuromancerSource}">Apple’s release announcement</a></p></section>`;
  const current = releaseDays.findLast(date => date <= today);
  const currentEpisodes = episodes.filter(episode => episode.date === current);
  const startingPoint = current
    ? `<section class="results"><h2>${today > releaseDays.at(-1) ? 'Final scheduled release' : 'This week'}</h2><div class="club-links">${currentEpisodes.map(episode => `<a href="${episode.path}">Open ${episode.label}</a>`).join('')}</div></section>`
    : `<section class="results"><h2><a href="${kickoff.path}">${kickoff.label}</a></h2><p>Meet the club and talk about the teaser without book spoilers.</p></section>`;
  const prompt = topic?.date
    ? prompts[topic.number - 1]
    : 'What do you hope the series captures about cyberpunk? Keep the novel’s plot under wraps.';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title><link rel="canonical" href="${escape(canonical)}"><link rel="stylesheet" href="/catalog.css">
${(canSignIn && !viewer) || host ? '<link rel="stylesheet" href="/actor-picker.css"><script src="/actor-picker.js" defer></script>' : ''}
<meta property="og:type" content="website"><meta property="og:title" content="${escape(title)}"><meta property="og:url" content="${escape(canonical)}">
<meta property="og:description" content="The Neuromancer TV Club watch schedule and episode discussions."><meta property="og:image" content="${escape(origin)}/og/episode.png"><meta property="og:image:alt" content="Episode threads over an abstract indigo landscape">
<meta name="twitter:card" content="summary_large_image"></head><body>
<a class="skip" href="#main">Skip to content</a><header class="site-header"><div class="shell site-bar"><a class="site-name" href="/">Media Discussions</a></div></header>
<main id="main" tabindex="-1"><div class="intro"><div class="shell">
${topic ? `<nav class="breadcrumbs" aria-label="Breadcrumb"><a href="${clubPath}">Neuromancer TV Club</a></nav>` : ''}
<h1>${escape(topic?.label ?? title)}</h1>
${topic?.date ? `<p>Apple TV release <time datetime="${topic.date}">${dateText(topic.date)}</time></p>` : topic ? '' : '<p>Watch on your own time and discuss one episode at a time. Apple TV premieres with two episodes on January 22, 2027.</p>'}
<div class="club-links"><a href="${neuromancerWatch}">Open on Apple TV</a>${!topic ? `<a href="${clubPath}/releases.ics">Download calendar</a><a href="${clubPath}/events.json">ATProto events</a>` : topic.date ? `<a href="${topic.path}/event.json">ATProto event</a>${event?.smokeSignalUrl ? `<a href="${escape(event.smokeSignalUrl)}">Open in Smoke Signal</a>` : ''}` : ''}</div>
</div></div><div class="shell catalog-body">
${status ? `<p role="status">${escape(status)}</p>` : ''}
${topic ? `<section class="results"><h2>Discussion prompt</h2><p>${prompt}</p>${topic.date ? '<p>Keep spoilers to this episode and earlier episodes.</p>' : ''}</section>${discussion}` : `${startingPoint}${schedule}<p>Club discussion is invitation-only. Ask your host to invite your ATProto handle.</p>`}
${account}${hostTools}</div></main></body></html>`;
}
