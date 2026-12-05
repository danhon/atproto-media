import { clubEpisodeEvents, clubPath, neuromancerSource, neuromancerWatch } from './episode-events.mjs';
import { renderActorPicker } from './actor-picker.mjs';
import { clubEpisodeTopics as episodes, prePremiereTopics } from './club-topics.mjs';

export { clubPath };
const releaseDays = [...new Set(episodes.map(release => release.date))];
const dateFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' });
const dateText = date => dateFormat.format(new Date(`${date}T00:00:00Z`));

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

function accessPanel({ form, button, access, canSignIn, viewer, host, topic }) {
  let heading;
  let message;
  let controls = '';
  if (!canSignIn) {
    heading = 'Club access';
    message = 'Member discussion setup is pending.';
  } else if (!viewer) {
    heading = 'Join the discussion';
    message = 'Ask the host to invite your ATProto account, then sign in with that account.';
    controls = form('login', renderActorPicker({ id: 'club-account', name: 'handle', label: 'ATProto account', allowDid: true })
      + button('Sign in to open the club discussion'));
    if (!topic) controls += form('login', '<button name="as" value="host">Host sign-in</button>');
  } else {
    const labels = {
      setup: ['Set up the club Space', 'Create the invitation-only Space before you invite members.'],
      ready: host ? ['Space ready', 'Your invitation-only Space is ready to use.']
        : ['Club access confirmed', 'Choose a discussion to read and post.'],
      invitation: ['Invitation required', 'Ask the host to invite the same account you used to sign in. Refresh this page after they grant access.'],
      reauthorize: ['Renew club permissions', 'Sign out and sign back in to grant the club permission to access the Space.'],
      unavailable: ['Club access unavailable', 'The app could not verify your Space access. Try again in a moment.'],
    };
    [heading, message] = labels[access?.state ?? 'unavailable'];
    if (host && topic && access?.state !== 'ready') controls += `<a href="${clubPath}#club-access">Go to host setup</a>`;
    controls += form('logout', button('Sign out'));
  }
  return `<section class="results club-access" id="club-access"><h2>${heading}</h2><p>${message}</p>${controls}</section>`;
}

export function renderClub({ origin, topic, canSignIn, csrf, viewer, host, access, spaceUri, event, status = '', today = new Date().toISOString().slice(0, 10) }) {
  const canonical = origin + (topic?.path ?? clubPath);
  const title = topic ? `${topic.label} · Neuromancer TV Club` : 'Neuromancer TV Club';
  const inputs = `<input type="hidden" name="_csrf" value="${escape(csrf)}"><input type="hidden" name="topic" value="${escape(topic?.key)}">`;
  const form = (action, contents) => `<form class="club-form" method="post" action="${clubPath}/${action}">${inputs}${contents}</form>`;
  const button = label => `<button type="submit">${label}</button>`;
  const account = accessPanel({ form, button, access, canSignIn, viewer, host, topic });
  const readyToInvite = host && !topic && access?.state === 'ready';
  const hostTools = host && !topic && access?.state !== 'reauthorize' ? `<section class="results"><h2>Manage the Space</h2>
    ${form('create', button('Create or verify Space'))}
    ${readyToInvite ? `<h3>Invite people</h3><p>Grant access first, then send them the club link.</p>
      ${form('member', `${renderActorPicker({ id: 'club-member', name: 'member', label: 'Member account', allowDid: true })}
        <button name="action" value="invite">Invite member</button><button name="action" value="revoke">Revoke access</button>`)}
      <label class="club-share">Club link <input type="url" value="${escape(origin + clubPath)}" readonly></label>` : ''}
    </section>` : '';
  const posts = access?.posts;
  const discussion = posts ? `<section class="results"><h2>Club discussion</h2>
    ${access.partial ? '<p role="status">Some club history may be missing.</p>' : ''}
    ${posts.length ? `<ol class="club-posts">${posts.map(post => `<li><b>${escape(post.author)}</b> <time datetime="${escape(post.createdAt)}">${escape(post.createdAt.slice(0, 10))}</time><p>${escape(post.text)}</p></li>`).join('')}</ol>`
      : access.partial ? '' : '<p>No posts in this discussion yet.</p>'}
    ${form('post', `<label>Your message <textarea name="text" rows="4" maxlength="4000" required></textarea></label>${button('Post to the Space')}`)}
    ${spaceUri ? `<details><summary>ATProto Space address</summary><code>${escape(spaceUri)}</code></details>` : ''}
    </section>` : '';
  const schedule = `<section class="results"><h2>Watch schedule</h2><ol class="record-list">${releaseDays.map(date =>
    `<li class="club-release"><time datetime="${date}">${dateText(date)}</time><div>${episodes.filter(episode => episode.date === date).map(episode => `<span><a href="${episode.path}">${episode.label}</a> <a class="club-event-link" href="${episode.path}/event.json" aria-label="ATProto event for ${episode.label}">Event</a></span>`).join('')}</div></li>`).join('')}</ol><p><a href="${neuromancerSource}">Apple’s release announcement</a></p></section>`;
  const current = releaseDays.findLast(date => date <= today);
  const currentEpisodes = episodes.filter(episode => episode.date === current);
  const kickoff = `<section class="results" id="before-premiere"><h2>Before the premiere</h2>
    <p>Meet the club and talk about the teaser. Keep episode and book spoilers out.</p>
    <ul class="club-topics">${prePremiereTopics.map(({ path, label, prompt }) => `<li><a href="${path}"><strong>${escape(label)}</strong><span>${escape(prompt)}</span></a></li>`).join('')}</ul>
    </section>`;
  const startingPoint = current ? `<section class="results"><h2>${today > releaseDays.at(-1) ? 'Final scheduled release' : 'This week'}</h2><div class="club-links">${currentEpisodes.map(episode => `<a href="${episode.path}">Open ${episode.label}</a>`).join('')}</div></section>` : kickoff;
  const prompt = topic ? `<section class="results"><h2>Discussion prompt</h2><p>${escape(topic.prompt)}</p>
    <p>${topic.date ? 'Keep spoilers to this episode and earlier episodes.' : 'Keep episode and book spoilers out of this discussion.'}</p>
    ${topic.date ? '' : `<a href="${clubPath}#before-premiere">All pre-premiere discussions</a>`}</section>` : '';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title><link rel="canonical" href="${escape(canonical)}"><link rel="stylesheet" href="/catalog.css">
${(canSignIn && !viewer) || readyToInvite ? '<link rel="stylesheet" href="/actor-picker.css"><script src="/actor-picker.js" defer></script>' : ''}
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
${topic ? `${prompt}${discussion}${account}` : `${startingPoint}${account}${hostTools}${schedule}${current ? kickoff : ''}`}</div></main></body></html>`;
}
