import { clubEpisodeEvents, clubPath, neuromancerReleaseAtPilotPath, neuromancerSource, neuromancerWatch } from './episode-events.mjs';
import { renderActorPicker } from './actor-picker.mjs';
import { clubEpisodeTopics as pilotEpisodes, clubTopic, isEpisodeTopic, prePremiereTopics as pilotPrePremiereTopics, supportsThreads } from './club-topics.mjs';
import { audienceLabel, pageAudience, shareField, sharePreview } from './club-audience.mjs';
import { clubCover } from './club-appearance.mjs';
import { clubSkins, isClubSkin } from './club-skins.mjs';
import { clubPostKey, clubThreadLink, clubThreadView } from './club-threads.mjs';
import { clubPwaHead } from './club-pwa.mjs';
import { myClubsPath } from './club-address.mjs';
import { renderClubAccountShare, renderClubSignup, unsupportedSpaces } from './club-account.mjs';
import { englishCopy, inviteBrowserMessageIds } from './copy.mjs';

export { clubPath };
export const clubEpisodeSpoilers = 'Keep spoilers to this episode and earlier episodes. Keep book spoilers out.';
const releaseDays = [...new Set(pilotEpisodes.map(release => release.date).filter(Boolean))];
const dateFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' });
const releaseList = new Intl.ListFormat('en-US');
const dateText = date => dateFormat.format(new Date(`${date}T00:00:00Z`));

function escape(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}

function clubDesign(appearance, clubIdentity, skinPreferenceKey) {
  const skin = isClubSkin(appearance.skin) ? appearance.skin : 'standard';
  const identity = clubIdentity
    ? `<span data-control="identity"><bdi>${escape(appearance.title)}</bdi> · <bdi>${escape(clubIdentity)}</bdi></span>` : '';
  const reset = skinPreferenceKey
    ? '<button class="ui-button ui-button--quiet" data-control="reset" type="button" hidden>Standard appearance</button><span data-skin-status role="status"></span>' : '';
  return {
    attributes: `data-club-ui="1" data-skin="${skin}"`,
    head: '<link rel="stylesheet" href="/club-skins.css">' + (skinPreferenceKey
      ? `<script src="/club-skin.js" data-preference="${escape(skinPreferenceKey)}"></script>` : ''),
    bar: identity || reset ? `<div class="shell club-design-bar">${identity}${reset}</div>` : '',
    identity,
  };
}

export function renderClubHero(appearance, { titleTag = 'h1', release = '', links = '', path = clubPath } = {}) {
  const cover = clubCover(appearance, path);
  return `<div class="club-hero" data-club-part="hero">
    <img class="club-hero-cover" ${cover ? `src="${escape(cover.src)}" alt="${escape(cover.alt)}"` : 'alt="" hidden'} fetchpriority="high">
    <div class="shell club-hero-inner"><div class="club-hero-copy">
      <${titleTag} class="club-hero-title">${escape(appearance.title)}</${titleTag}>
      <p class="club-hero-invitation">${escape(appearance.invitation)}</p>
      ${release}${links}
    </div></div>
  </div>`;
}

function coverNotice(status) {
  if (!status) return '';
  const warning = (state, detail) => state ? `<p role="alert"><strong>${state === 'remote'
    ? 'Removed from TV Club, PDS deletion pending' : 'Removal pending'}.</strong> ${detail}</p>` : '';
  const publicDetail = status.actions?.withdraw
    ? 'An earlier public cover may still be on your PDS. The current public cover still has your approval.'
    : 'A public cover may still be on your PDS.';
  const shared = status.publicRemoval === 'confirmed'
    ? '<p role="status"><strong>Deletion confirmed.</strong> Your PDS confirmed removal of the previous public cover. Saved copies may still exist.</p>'
    : warning(status.publicRemoval, publicDetail);
  const member = warning(status.memberRemoval, 'An earlier members-only image may still be available to Space members.');
  return shared + member;
}

function coverSharing(appearance, status, path, csrf, visibility) {
  if (!status) return '';
  const { actions } = status;
  if (!status.enabled && !actions.withdraw && !status.publicRemoval && !status.memberRemoval) return '';
  const action = (name, label) => `<form method="post" action="${path}/appearance" enctype="multipart/form-data">
    <input type="hidden" name="_csrf" value="${escape(csrf)}">
    <input type="hidden" name="revision" value="${escape(appearance.revision)}">
    <input type="hidden" name="visibilityRevision" value="${escape(visibility?.revision ?? '')}">
    <button class="ui-button" name="coverAction" value="${name}"${name === 'publish' ? ' disabled' : ''}>${label}</button>
  </form>`;
  const cover = clubCover(appearance, path);
  const saved = cover && status.enabled ? `<figure>
    <img data-saved-cover src="${escape(cover.src)}" alt="${escape(cover.alt)}" width="320">
    <figcaption>Saved description — ${escape(cover.alt)}</figcaption></figure>` : '';
  let choice = '';
  if (actions.withdraw) {
    choice = (status.enabled ? '<p>Anyone can see this saved image and description. Changing either withdraws the public copy.</p>'
      : '<p>Your public record may still be on your PDS. Withdraw approval now to queue removal when PDS covers resume.</p>')
      + action('withdraw', 'Withdraw public cover');
  } else if (actions.migrate) {
    choice = '<p>This earlier upload is still stored in TV Club. Moving it to your PDS makes it available to members only.</p>'
      + action('migrate', 'Move saved cover to my PDS');
  } else if (appearance.coverKind === 'pds' && status.enabled) {
    choice = '<p>Only members can see this saved cover through TV Club.</p>';
    if (actions.publish) {
      choice += '<p>Publishing puts this exact saved image and description in a public record on your PDS. They can spread beyond the club link. Copies may persist after you withdraw the cover or make the club private.</p>'
        + action('publish', 'Publish saved image and description publicly');
    }
  }
  return `<section class="results"><h2>Saved cover and sharing</h2>${coverNotice(status)}
    ${actions.retry ? action('retry', 'Retry removal') : ''}
    ${saved}${choice}</section>`;
}

export function renderClubAppearance({ appearance, coverStatus, csrf, error, draft, path = clubPath, aliases = [], aliasError, aliasSlug, aliasSaved, installable, visibility, canSetVisibility, copy = englishCopy.current() }) {
  const text = id => escape(copy.format(id));
  const field = (name, value, max) => {
    const input = draft?.get(name);
    return typeof input === 'string' ? input.slice(0, max) : value;
  };
  const title = field('title', appearance.title, 80);
  const invitation = field('invitation', appearance.invitation, 240);
  const choice = field('skin', appearance.skin, 32);
  const skin = isClubSkin(choice) ? choice : 'standard';
  const alt = field('alt', appearance.cover?.alt ?? '', 160);
  const mode = field('coverMode', 'keep', 8);
  const privateClub = visibility?.visibility === 'private';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
${installable ? clubPwaHead() : ''}
<title>Edit club page | TV Club</title><link rel="stylesheet" href="/catalog.css"><link rel="stylesheet" href="/club.css">
<link rel="stylesheet" href="/club-skins.css">
<script src="/club-appearance.js" defer></script></head><body>
<a class="skip" href="#main">Skip to content</a><header class="site-header"><div class="shell site-bar"><a class="site-name" href="/">TV Club</a></div></header>
<main class="shell club-editor" id="main" tabindex="-1">
  <nav class="breadcrumbs" aria-label="Breadcrumb"><a href="${path}">Back to the club</a></nav>
  <h1>Edit club page</h1>
  ${error ? `<p class="club-editor-error ui-notice ui-notice--error" role="alert">${escape(error)}</p>` : ''}
  <form class="club-form club-editor-form" method="post" action="${path}/appearance" enctype="multipart/form-data">
    <input type="hidden" name="_csrf" value="${escape(csrf)}">
    <input type="hidden" name="revision" value="${escape(appearance.revision)}">
    <input type="hidden" name="coverStorage" value="${coverStatus?.enabled ? 'pds' : 'local'}">
    <input type="hidden" name="visibilityRevision" value="${escape(visibility?.revision ?? '')}">
    <label>Club name <input class="ui-input" name="title" maxlength="80" value="${escape(title)}" aria-describedby="club-name-help" required></label>
    <p id="club-name-help">${privateClub ? 'Invited members can see your club name after authorizing access.' : 'Your club name appears on the public club page and in link previews.'}</p>
    <label>Club design
      <select class="ui-input" name="skin">
        ${Object.entries(clubSkins).map(([value, label]) => `<option value="${value}"${skin === value ? ' selected' : ''}>${label}</option>`).join('')}
      </select>
    </label>
    <label>Welcome message <textarea class="ui-input" name="invitation" rows="3" maxlength="240" required>${escape(invitation)}</textarea></label>
    ${coverStatus?.enabled ? '<p>New covers and descriptions are saved for members on your PDS. Save first, then review public sharing below. Members may keep copies after losing access.</p>' : ''}
    <label>Cover
      <select class="ui-input" name="coverMode">
        ${[['keep', 'Keep current cover or upload a new one'], ['none', 'Use a solid background']].map(([value, label]) => `<option value="${value}"${mode === value ? ' selected' : ''}>${label}</option>`).join('')}
      </select>
    </label>
    <label>Upload artwork <input class="ui-input" type="file" name="image" accept="image/jpeg,image/png,image/webp" aria-describedby="club-image-help"></label>
    <p id="club-image-help">Use a wide JPEG, PNG, or WebP up to 4 MB. The page crops the edges on narrow screens.</p>
    <label>Artwork description <input class="ui-input" name="alt" maxlength="160" value="${escape(alt)}" aria-describedby="club-alt-help"></label>
    <p id="club-alt-help">Describe uploaded artwork for people who can’t see it. Keep the artwork and welcome message free of spoilers.</p>
    <div class="club-editor-actions"><button class="ui-button" type="submit">Publish changes</button><a href="${path}">Cancel</a></div>
  </form>
  <section class="club-editor-preview" data-club-ui="1" data-skin="${skin}" aria-labelledby="club-preview-heading">
    <h2 id="club-preview-heading">Preview</h2>
    ${renderClubHero({ ...appearance, title, invitation }, { titleTag: 'h3', path })}
  </section>
  ${coverSharing(appearance, coverStatus, path, csrf, visibility)}
  ${visibility && canSetVisibility ? `<section class="results"><h2>Club visibility</h2>
    <form class="club-form" action="${path}/visibility" method="post">
      <input type="hidden" name="_csrf" value="${escape(csrf)}">
      <input type="hidden" name="visibilityRevision" value="${escape(visibility.revision)}">
      <div id="visibility-current"><strong>${text('club.access.currentAudience')}</strong>
        ${pageAudience(copy, privateClub)}${audienceLabel(copy, 'club.access.discussion')}</div>
      <label>${text('club.access.visibilityQuestion')} <select class="ui-input" name="visibility" aria-describedby="visibility-current visibility-help">
        <option value="unlisted"${!privateClub ? ' selected' : ''}>${text('club.access.unlistedChoice')}</option>
        <option value="private"${privateClub ? ' selected' : ''}>${text('club.access.privateChoice')}</option>
      </select></label>
      <div id="visibility-help">
        <p><strong>${text('club.access.privateChoice')}</strong> · ${sharePreview(copy, true)}</p>
        <p><strong>${text('club.access.unlistedChoice')}</strong> · ${sharePreview(copy, false)}</p>
        <p>${text('club.access.visibilityWarning')}</p>
      </div>
      <p>When you make your club private, authorize Space management again. Invited members will also authorize access again.</p>
      <button class="ui-button" type="submit">Save visibility</button>
    </form></section>` : ''}
  ${privateClub ? '' : `<section class="results" aria-labelledby="club-links-heading">
    <h2 id="club-links-heading">Club links</h2>
    ${pageAudience(copy, false)}${audienceLabel(copy, 'club.access.discussion')}
    <p>${sharePreview(copy, false)}</p>
    <p>Add a readable link under your current Atmosphere handle. It stays tied to this club. Your permanent invitation link still works.</p>
    ${aliasSaved ? '<p class="ui-notice" role="status">Club link saved.</p>' : ''}
    ${aliasError ? `<p class="ui-notice ui-notice--error" role="alert">${escape(aliasError)}</p>` : ''}
    ${aliases.length ? `<ul>${aliases.map(alias => `<li><a href="${escape(alias)}">${escape(alias)}</a></li>`).join('')}</ul>` : ''}
    <form class="club-form" method="post" action="${path}/alias">
      <input type="hidden" name="_csrf" value="${escape(csrf)}">
      <label>Club slug <input class="ui-input" name="slug" maxlength="64" value="${escape(aliasSlug)}" placeholder="neuromancer-watch" aria-describedby="club-slug-help" required></label>
      <p id="club-slug-help">Use letters, numbers, and single hyphens. Choose a different slug if the link is already reserved.</p>
      <button class="ui-button" type="submit">Add club link</button>
    </form>
  </section>`}
</main></body></html>`;
}

export function clubCalendar(origin, catalogDid) {
  const host = new URL(origin).host;
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Media Discussions//Neuromancer TV Club//EN',
    'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Neuromancer TV Club'];
  const events = new Map(clubEpisodeEvents({ origin, catalogDid }).map(event => [event.episodePage, event]));
  for (const episode of pilotEpisodes) {
    if (!episode.date) continue;
    // Keep the original release UIDs. Episode 2 is the new entry split from the premiere.
    const { slot, sharePath } = neuromancerReleaseAtPilotPath(episode.path);
    const release = slot === 2 ? 'episode-2' : `release-${Math.max(1, slot - 1)}`;
    const episodePage = new URL(sharePath, origin).href;
    const eventUri = events.get(episodePage)?.uri;
    lines.push('BEGIN:VEVENT', `UID:neuromancer-${release}@${host}`, 'DTSTAMP:20261207T080000Z',
      `SEQUENCE:${slot === 1 ? 2 : 1}`, `DTSTART;VALUE=DATE:${episode.date.replaceAll('-', '')}`,
      `SUMMARY:Neuromancer - ${episode.label}`, `URL:${episodePage}`, 'TRANSP:TRANSPARENT',
      ...(eventUri ? [`X-ATPROTO-URI:${eventUri}`] : []), 'END:VEVENT');
  }
  return [...lines, 'END:VCALENDAR', ''].map(line => line.match(/.{1,74}/g)?.join('\r\n ') ?? '').join('\r\n');
}

function accessPanel({ form, button, access, canSignIn, canEditProfile, viewer, host, topic, path, accountMode, signupReturn, csrf, newAccount, signupMissingKem, text }) {
  let heading;
  let message;
  let controls = '';
  if (!canSignIn) {
    heading = 'Club access';
    message = 'Member discussion setup is pending.';
  } else if (!viewer) {
    heading = 'Join the discussion';
    message = 'Ask the host to invite your Atmosphere account, then sign in with that account.';
    controls = form('login', renderActorPicker({ id: 'club-account', name: 'handle', label: 'Atmosphere account', allowDid: true })
      + button(accountMode ? 'Sign in' : 'Sign in to open the club discussion'));
    if (signupReturn) controls += renderClubSignup({ csrf, next: signupReturn, fromClub: true });
    if (!topic && !accountMode) controls += form('login', '<button class="ui-button ui-button--quiet" name="as" value="host">Host sign-in</button>');
  } else {
    const labels = {
      setup: ['Set up the club Space', 'Create the invitation-only Space before you invite members.'],
      authorize: host ? ['Club access', 'Open Manage club to set up access to your Space.']
        : ['Allow club access', 'Let TV Club read and post in this Space with your signed-in account. The club still checks your invitation.'],
      ready: host ? ['Space ready', 'Your invitation-only Space is ready to use.']
        : access?.canPost ? ['Club access confirmed', 'Choose a discussion to read and post.']
          : ['Read-only access', 'You can read discussions. Ask the host for permission to post or reply.'],
      invitation: [text('club.access.invitationRequired'), text('club.access.invitationRequiredHelp')],
      reauthorize: ['Renew club permissions', accountMode ? 'Your provider needs to renew this club’s permissions.'
        : 'Sign out and sign back in to grant the club permission to access the Space.'],
      unsupported: unsupportedSpaces,
      unavailable: ['Club access unavailable', 'The app could not verify your Space access. Try again in a moment.'],
    };
    [heading, message] = labels[access?.state ?? 'unavailable'];
    if (newAccount) {
      const invitation = access.state === 'invitation'
        ? 'Send this account address to your host so they can invite you.'
        : 'If the host hasn’t invited this account yet, send them this account address.';
      controls += renderClubAccountShare(newAccount, invitation);
      if (signupMissingKem) controls += '<p>Spaces access isn’t ready or supported for this account. Check with your account provider before trying again.</p>';
    }
    if (accountMode && !host && (access?.state === 'authorize' || access?.state === 'reauthorize')) {
      controls += form('login', button(access.state === 'authorize' ? 'Allow club access' : 'Renew club access'));
    }
    if (host && topic && !accountMode && access?.state !== 'ready') controls += `<a href="${path}#club-access">Go to host setup</a>`;
    if (canEditProfile) controls += `<a href="${path}/profile">Edit club profile</a>`;
    if (!accountMode) controls += form('logout', button('Sign out'));
  }
  return `<section class="results club-access" id="club-access"><h2>${heading}</h2><p>${message}</p>${controls}</section>`;
}

function memberName(did, profile) {
  return profile?.displayName || profile?.handle || did;
}

function renderClubIdentity(did, profile, link = false, path = clubPath) {
  const name = memberName(did, profile);
  const initials = (profile?.displayName || profile?.handle || did.split(':').at(-1)).split(/\s+/u).slice(0, 2)
    .map(word => [...word][0]).join('').toUpperCase();
  const avatar = `<span class="ui-avatar club-avatar" aria-hidden="true">${escape(initials)}${profile?.avatar
    ? `<img src="${escape(profile.avatar)}" alt="" width="40" height="40" loading="lazy" referrerpolicy="no-referrer" data-club-avatar>` : ''}</span>`;
  const label = `<strong>${escape(name)}</strong>`;
  return link && profile?.clubProfile ? `<a class="club-person" data-club-part="member" href="${path}/people/${encodeURIComponent(did)}">${avatar}${label}</a>`
    : `<span class="club-person" data-club-part="member">${avatar}${label}</span>`;
}

export function renderClubProfile({ viewer, member, profile, appearance, clubIdentity, skinPreferenceKey, csrf, edit, importedAvatar = false, status = '', error = '', path = clubPath, installable }) {
  const design = clubDesign(appearance, clubIdentity, skinPreferenceKey);
  const name = memberName(member, profile);
  const title = edit ? 'Edit club profile' : name;
  const back = `<a href="${path}">${escape(appearance.title)}</a>`;
  const bluesky = `https://bsky.app/profile/${encodeURIComponent(member)}`;
  const identity = renderClubIdentity(member, profile);
  const avatarMode = profile.avatarMode ?? (importedAvatar ? 'bluesky' : 'keep');
  const selected = value => avatarMode === value ? ' selected' : '';
  return `<!doctype html><html lang="en" ${design.attributes}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
${installable ? clubPwaHead() : ''}
<title>${escape(title)} · ${escape(appearance.title)}</title><link rel="stylesheet" href="/catalog.css"><link rel="stylesheet" href="/club.css">
${design.head}<script src="/club-avatar.js" defer></script></head><body><a class="skip" href="#main">Skip to content</a>
<header class="site-header"><div class="shell site-bar"><a class="site-name" href="/">TV Club</a></div></header>
${design.bar}<main class="shell catalog-body" data-club-part="profile" id="main" tabindex="-1"><nav class="breadcrumbs" aria-label="Breadcrumb">${back}</nav><h1>${escape(title)}</h1>
<section class="results club-profile">
${identity}
${error ? `<p class="ui-notice ui-notice--error" role="alert">${escape(error)}</p>` : ''}
${status ? `<p class="ui-notice" role="status">${escape(status)}</p>` : ''}
${edit ? `<p>People in this club can see these details. Use your Bluesky profile to change what people see there.</p>
<div class="ui-actions"><a href="${path}/profile?import=bluesky">Import from Bluesky</a><a href="${escape(bluesky)}">Edit profile on Bluesky</a></div>
<form class="club-profile-form" method="post" action="${path}/profile" enctype="multipart/form-data">
  <input type="hidden" name="_csrf" value="${escape(csrf)}"><input type="hidden" name="revision" value="${escape(profile.revision)}">
  <label class="ui-field">Display name <input class="ui-input" name="displayName" value="${escape(profile.displayName || profile.handle || '')}" maxlength="96" required></label>
  <label class="ui-field">Bio <textarea class="ui-input" name="description" rows="3" maxlength="384">${escape(profile.description)}</textarea></label>
  <label class="ui-field">Avatar <select class="ui-input" name="avatarMode">
    <option value="keep"${selected('keep')}>Keep current avatar</option><option value="bluesky"${selected('bluesky')}>Use Bluesky avatar</option>
    <option value="upload"${selected('upload')}>Use a club-only photo</option><option value="initials"${selected('initials')}>Show initials</option>
  </select></label>
  <label class="ui-field">Upload a club-only photo <input class="ui-input" type="file" name="image" accept="image/jpeg,image/png,image/webp" aria-describedby="avatar-help"></label>
  <p class="ui-help" id="avatar-help">Choose an image up to 1 MB and select “Use a club-only photo” as your avatar.</p>
  <div><button class="ui-button" type="submit">Save club profile</button></div>
</form>` : `<p class="club-thread-text">${escape(profile.description)}</p><div class="ui-actions">
  ${viewer === member ? `<a href="${path}/profile">Edit club profile</a>` : ''}<a href="${escape(bluesky)}">View on Bluesky</a>
</div>`}
</section></main></body></html>`;
}

export function renderClubMessages(posts, partial = false, profiles = new Map(), linkProfiles = false, path = clubPath) {
  return `${partial ? '<p class="ui-notice" role="status">Some club history may be missing.</p>' : ''}
    ${posts.length ? `<ol class="club-posts">${posts.map(post => `<li>${renderClubIdentity(post.author, profiles.get(post.author), linkProfiles, path)} <time datetime="${escape(post.createdAt)}">${escape(post.createdAt.slice(0, 10))}</time><p>${escape(post.text)}</p></li>`).join('')}</ol>`
      : partial ? '' : '<p>No posts in this discussion yet.</p>'}`;
}

function spoilerRule(topic) {
  if (!topic || isEpisodeTopic(topic)) return clubEpisodeSpoilers;
  if (topic.key === 'teaser') return 'Discuss the released teaser here. Keep episode and book spoilers out.';
  return 'Keep episode and book spoilers out of this discussion.';
}

function renderClubMessageField(descriptionId, topic, audience) {
  return `<p class="ui-help" id="${escape(descriptionId)}">${spoilerRule(topic)}</p><label class="ui-field">Your message ${audience}<textarea class="ui-input" name="text" rows="4" maxlength="4000" aria-describedby="${escape(descriptionId)}" required></textarea></label>`;
}

function threadTitle(thread) {
  if (!thread.root) return 'Earlier message unavailable';
  const { subject, text } = thread.root;
  const line = text.trim().split('\n', 1)[0];
  return subject || (line.length > 90 ? `${line.slice(0, 89)}…` : line);
}

function discussionPages(page, link) {
  if (page.last === 1) return '';
  return `<nav class="ui-actions" aria-label="Discussion pages">
    ${page.current > 1 ? `<a href="${escape(link(page.current - 1))}">Previous page</a>` : ''}
    <span>Page ${page.current} of ${page.last}</span>
    ${page.current < page.last ? `<a href="${escape(link(page.current + 1))}">Next page</a>` : ''}
  </nav>`;
}

function renderClubDiscussion({ topic, identity = '', composerAudience = '', partial, form, button, query, view, profiles, linkTo, renderShare, heading = 'h2', spoilerIdPrefix = '', path = clubPath }) {
  const { sort, thread: key, message } = query;
  const link = options => escape(linkTo(options));
  const { current, selected: thread } = view;
  const history = partial ? '<p class="ui-notice" role="status">Some club history may be missing.</p>' : '';
  if (!key) {
    const messageField = renderClubMessageField(`${spoilerIdPrefix}start-thread-spoilers`, topic, composerAudience);
    const start = form?.('post', `<label>Thread title (optional) <input class="ui-input" name="subject"></label>${messageField}${button('Post thread')}`);
    return `<section class="results" data-club-part="thread-list"><${heading}>Threads</${heading}>${history}
      ${start ? `<details><summary>Start a thread</summary>${start}</details>` : ''}
      <nav class="ui-actions" aria-label="Thread order">
        <a href="${link({})}"${sort !== 'oldest' ? ' aria-current="true"' : ''}>Recent replies</a>
        <a href="${link({ sort: 'oldest' })}"${sort === 'oldest' ? ' aria-current="true"' : ''}>Oldest threads</a>
      </nav>
      ${current.items.length ? `<ul class="record-list club-thread-list">${current.items.map(thread => {
        const { replies, latest } = thread;
        return `<li><a href="${link({ thread: thread.key, sort })}">${escape(threadTitle(thread))}</a>
          ${thread.root ? renderClubIdentity(thread.root.author, profiles.get(thread.root.author), true, path) : ''}
          <p class="ui-help">${replies} ${replies === 1 ? 'reply' : 'replies'} · <time datetime="${escape(latest)}">${escape(latest.slice(0, 10))}</time></p></li>`;
      }).join('')}</ul>` : partial ? '' : '<p>No threads yet.</p>'}
      ${discussionPages(current, next => linkTo({ sort, page: next }))}
    </section>`;
  }
  const back = `<a href="${link({ sort })}">${!topic || isEpisodeTopic(topic) ? 'All episode threads' : 'All threads'}</a>`;
  // Omit the fragment so Retry always requests the page and checks access again.
  const missing = view.missingMessage ? `<p class="ui-notice" role="status">We couldn’t load the linked reply.
    <a href="${escape(linkTo(query).split('#')[0])}">Retry</a></p>` : '';
  if (!thread) return `<section class="results"><${heading}>Thread unavailable</${heading}>${history}${missing}${back}</section>`;
  const showPost = post => {
    const id = clubPostKey(post.uri);
    const parent = view.parents.get(post.uri);
    const parentKey = parent && clubPostKey(parent.uri);
    const messageOptions = { thread: key, message: id, sort };
    const localLink = linkTo(messageOptions);
    const reply = thread.root && form?.('post', `<input type="hidden" name="root" value="${escape(thread.root.uri)}"><input type="hidden" name="parent" value="${escape(post.uri)}">${renderClubMessageField(`${spoilerIdPrefix}reply-${id}-spoilers`, topic, composerAudience)}${button('Post reply')}`);
    return `<article id="message-${id}" class="club-thread-post${message === id ? ' club-thread-post--target' : ''}" data-club-part="post">
      ${message === id ? identity : ''}
      <header class="ui-actions">${renderClubIdentity(post.author, profiles.get(post.author), true, path)} <time datetime="${escape(post.createdAt)}">${escape(post.createdAt.slice(0, 10))}</time></header>
      ${parent ? `<p class="ui-help">In reply to <a href="${link({ thread: key, message: parentKey, sort })}">${escape(memberName(parent.author, profiles.get(parent.author)))}</a></p>`
      : post.parent ? '<p class="ui-help">Earlier message unavailable.</p>' : ''}
      <p class="club-thread-text">${escape(post.text)}</p>
      <p><a href="${escape(localLink)}">Link to this message</a></p>
      ${renderShare?.(messageOptions, localLink) ?? ''}
      ${reply ? `<details><summary>Reply</summary>${reply}</details>` : ''}
    </article>`;
  };
  return `<section class="results" data-club-part="discussion">${back}<${heading}>${escape(threadTitle(thread))}</${heading}>${history}${missing}
    ${thread.root ? showPost(thread.root) : '<p>The opening message is unavailable.</p>'}
    ${current.items.map(showPost).join('')}
    ${discussionPages(current, next => linkTo({ thread: key, sort, page: next }))}
  </section>`;
}

export { renderClubDiscussion as renderClubEpisodeDiscussion };

export function renderClubRelease(date, releases) {
  return `<li class="club-release"><time datetime="${escape(date)}">${dateText(date)}</time><div>${releases.map(({ path, label, eventPath = `${path}/event.json` }) =>
    `<span><a href="${escape(path)}">${escape(label)}</a> <a class="club-event-link" href="${escape(eventPath)}" aria-label="ATProto event for ${escape(label)}">Event</a></span>`).join('')}</div></li>`;
}

export function renderClub({ departureControl, watchControl = '', coverStatus, origin, shareOrigin = origin, topic, episodes, appearance, clubIdentity, skinPreferenceKey, canSignIn, canEditProfile, csrf, viewer, host, access, spaceUri, event, status = '', threadQuery = {}, threadView, profiles = new Map(), path = clubPath, sharePath = path, startClub, resumePath, accountMode, installable, managing, canManage = host, canBulkInvite, accountLink, manageLink, returnToDiscussion, signupReturn, consentReturn, newAccount, signupMissingKem, privateClub, sharing, copy = englishCopy.current(), today = new Date().toISOString().slice(0, 10) }) {
  episodes ??= pilotEpisodes.map(episode => clubTopic(episode.key, path));
  const prePremiereTopics = pilotPrePremiereTopics.map(item => clubTopic(item.key, path));
  const canonical = shareOrigin + sharePath + (topic?.path.slice(path.length) ?? '');
  const title = managing ? `Manage ${appearance.title}` : topic ? `${topic.label} · ${appearance.title}` : appearance.title;
  const inputs = `<input type="hidden" name="_csrf" value="${escape(csrf)}"><input type="hidden" name="topic" value="${escape(topic?.key)}">`;
  const threadInputs = Object.entries(threadQuery).filter(([, value]) => value !== undefined)
    .map(([key, value]) => `<input type="hidden" name="${escape(key)}" value="${escape(value)}">`).join('');
  const consentInput = consentReturn ? `<input type="hidden" name="inviteReturn" value="${escape(consentReturn)}">` : '';
  const form = (action, contents, attribute = '') => `<form class="club-form" method="post" action="${path}/${action}" ${attribute}${action === 'login' && consentInput ? ' data-club-return' : ''}>${inputs}${action === 'login' ? threadInputs + consentInput : ''}${contents}</form>`;
  const button = label => `<button class="ui-button" type="submit">${label}</button>`;
  const text = (id, values) => escape(copy.format(id, values));
  const account = accessPanel({ form, button, access, canSignIn, canEditProfile, viewer, host, topic, path, accountMode, signupReturn, csrf, newAccount, signupMissingKem, text })
    + (departureControl ? form('participation', departureControl) : '');
  const unsupported = access?.state === 'unsupported';
  const showHostTools = canManage && !topic && (!accountMode || managing) && access?.state !== 'reauthorize' && !unsupported;
  const readyToInvite = showHostTools && access?.state === 'ready';
  const shareQuery = new URLSearchParams({ share: '1' });
  if (managing && returnToDiscussion) shareQuery.set('next', returnToDiscussion);
  const singleInvite = () => form('member', `${renderActorPicker({ id: 'club-member', name: 'member', label: text('club.invites.memberAccount'), allowDid: true })}
    <button class="ui-button" name="action" value="invite">${text('club.invites.inviteMember')}</button><button class="ui-button ui-button--quiet" name="action" value="revoke">${text('club.invites.revokeAccess')}</button>`);
  const bulkInvite = () => `<div class="club-invites" data-club-invites data-invite-messages="${escape(JSON.stringify(copy.forBrowser(inviteBrowserMessageIds)))}" hidden>
    ${form('invite-preview', `${renderActorPicker({ id: 'club-invite-account', name: 'account', label: text('club.invites.searchPeople'), allowDid: true, add: true })}
      <button class="ui-button ui-button--quiet" type="submit">${text('club.invites.addAccount')}</button>`, 'data-invite-search')}
    <details class="club-invite-import" data-invite-following><summary>${text('club.invites.following')}</summary>
      ${form('invite-preview', `<label>${text('club.invites.filterFollowing')}
        <input class="ui-input" name="query" type="search" maxlength="253" placeholder="${text('club.invites.nameOrHandle')}"></label>
        <button class="ui-button ui-button--quiet" type="submit">${text('club.invites.filter')}</button>`, 'data-invite-following-search')}
      <p data-invite-following-status aria-live="polite"></p>
      <ul class="club-invite-people club-invite-source-people" data-invite-following-options aria-label="${text('club.invites.followingList')}"></ul>
      <button class="ui-button ui-button--quiet" type="button" data-invite-following-more hidden>${text('club.invites.showMorePeople')}</button>
    </details>
    <details class="club-invite-import"><summary>${text('club.invites.importFromBluesky')}</summary>
      ${form('invite-preview', `<label>${text('club.invites.sourceLink')}
        <input class="ui-input" name="source" type="url" required maxlength="2048" placeholder="${text('club.invites.sourceExample')}"></label>
        <button class="ui-button ui-button--quiet" type="submit">${text('club.invites.previewPeople')}</button>`, 'data-invite-source')}
      <div data-invite-preview hidden>
        <p data-invite-source-label></p>
        <label class="club-invite-all"><input type="checkbox" data-invite-all> ${text('club.invites.selectAllEligible')}</label>
        <ul class="club-invite-people club-invite-source-people" data-invite-options aria-label="${text('club.invites.sourceList')}"></ul>
      </div>
    </details>
    <section aria-labelledby="club-invite-selection">
      <h4 id="club-invite-selection">${text('club.invites.selectionHeading')}</h4>
      <p data-invite-empty>${text('club.invites.emptySelection')}</p>
      <ul class="club-invite-people" data-invite-selected></ul>
      ${form('invite-members', `<button class="ui-button" type="submit" disabled>${text('club.invites.confirm', { count: 0 })}</button>`, 'data-invite-confirm')}
    </section>
    <p class="ui-notice" role="status" aria-atomic="true" data-invite-status hidden></p>
  </div>`;
  const hostTools = showHostTools ? `<section class="results"><h2>Manage the Space</h2>
    ${form('create', button('Create or verify Space'))}
    ${readyToInvite ? `<h3>${text('club.invites.heading')}</h3><p>${text('club.invites.instructions')}</p>
      ${canBulkInvite ? `${bulkInvite()}<details><summary>${text('club.invites.singleAccount')}</summary>${singleInvite()}</details>` : singleInvite()}
      ${sharing ? shareField({ copy, privateClub, url: shareOrigin + sharePath })
        : `${pageAudience(copy, privateClub)}${audienceLabel(copy, 'club.access.discussion')}
          <a href="${escape(path)}${managing ? '/manage' : ''}?${escape(shareQuery)}#share-club">${text('club.access.shareClub')}</a>`}` : ''}
    </section>` : '';
  const management = managing ? `<div class="shell catalog-body"><a href="${escape(returnToDiscussion ?? path)}">${returnToDiscussion ? 'Back to discussion' : 'Back to the club'}</a><h1>${escape(title)}</h1>
    ${status ? `<p class="ui-notice" role="status">${escape(status)}</p>` : ''}
    ${coverNotice(coverStatus)}
    ${unsupported ? account : showHostTools ? `<p><a href="${path}/appearance">Edit club page</a></p>${hostTools}` : `<section class="results"><h2>Allow Space management</h2>
    <p>Authorize TV Club to set up this Space and manage its invitations with your Atmosphere account.</p>
    ${form('manage', `<input type="hidden" name="next" value="${escape(returnToDiscussion)}">${button('Allow Space management')}`)}</section>`}</div>` : '';
  const membership = viewer && access?.state === 'ready';
  const design = managing || (privateClub && !membership) ? null
    : clubDesign(appearance, membership && clubIdentity, membership && skinPreferenceKey);
  const posts = access?.state === 'ready' && supportsThreads(topic) ? access.posts : undefined;
  const episodeTopic = isEpisodeTopic(topic);
  const spaceAddress = spaceUri ? `<details><summary>ATProto Space address</summary><code>${escape(spaceUri)}</code></details>` : '';
  const postForm = access?.canPost ? form : undefined;
  const view = posts && (threadView ?? clubThreadView(posts, threadQuery, episodeTopic ? undefined : access.legacyPosts));
  const earlier = view?.legacyPosts?.length
    ? `<section class="results" data-club-part="history"><h2>Earlier messages</h2>
      <p>Messages from the original discussion are read-only.${postForm ? ' Start a thread above to continue the conversation.' : ''}</p>
      ${renderClubMessages(view.legacyPosts, false, profiles, true, path)}
    </section>` : '';
  const discussionAudience = audienceLabel(copy, 'club.access.discussion');
  const audience = design ? `<div class="shell club-audiences">
    ${pageAudience(copy, privateClub)}
    ${discussionAudience}
  </div>` : '';
  const discussion = posts ? renderClubDiscussion({ topic, identity: (design?.identity ?? '') + discussionAudience,
    composerAudience: audienceLabel(copy, threadQuery.thread ? 'club.access.replyAudience' : 'club.access.postAudience'),
    partial: access.partial, form: postForm, button, query: threadQuery,
    path, view, profiles, linkTo: options => clubThreadLink(topic.path, options),
    renderShare(options, localLink) {
      const target = threadQuery.message === options.message;
      if (sharing && target) {
        return shareField({ copy, privateClub, message: true, url: clubThreadLink(canonical, options) });
      }
      // A new GET checks the current roster, selected Post and page audience before offering a URL.
      const share = localLink.split('#')[0] + '&share=1#share-message';
      return `<div class="ui-actions">${target ? '' : discussionAudience}
        <a href="${escape(share)}">${text('club.access.shareMessage')}</a></div>`;
    },
  }) + earlier + spaceAddress : '';
  const schedule = `<section class="results" id="watch-schedule" data-club-part="schedule"><h2>Watch schedule</h2><ol class="record-list">${releaseDays.map(date =>
    renderClubRelease(date, episodes.filter(episode => episode.date === date))).join('')}</ol><p><a href="${neuromancerSource}">Apple’s release announcement</a></p></section>`;
  const current = releaseDays.findLast(date => date <= today);
  const currentEpisodes = episodes.filter(episode => episode.date === current);
  const firstRelease = releaseDays[0];
  const firstEpisodes = firstRelease ? episodes.filter(episode => episode.date === firstRelease) : [];
  const premiereNumbers = firstEpisodes.map(episode => String(episode.number));
  const premiere = new Set(premiereNumbers).size < premiereNumbers.length ? 'Multiple episodes premiere'
    : firstEpisodes.length > 1 ? `Episodes ${releaseList.format(premiereNumbers)} premiere`
    : `${firstEpisodes[0]?.label ?? ''} releases`;
  const hero = renderClubHero(appearance, {
    path,
    release: current ? `<p class="club-hero-release">Latest scheduled release <strong>${dateText(current)}</strong></p>`
      : firstRelease ? `<p class="club-hero-release">${escape(premiere)} <strong>${dateText(firstRelease)}</strong></p>` : '',
    links: `<div class="club-hero-actions">
      ${membership && current ? `<a class="club-hero-primary ui-button" href="${currentEpisodes[0].path}">Open ${escape(currentEpisodes[0].label)}</a>`
        : membership ? '<a class="club-hero-primary ui-button" href="#before-premiere">Join the kickoff</a>'
          : '<a class="club-hero-primary ui-button" href="#club-access">Join the club</a>'}
      ${current ? '<a href="#watch-schedule">Watch schedule</a>' : '<a href="#before-premiere">Pre-premiere discussions</a>'}
    </div>`,
  });
  const shareCover = clubCover(appearance, sharePath, true);
  const topicCover = topic && appearance.coverKind === 'pds' && clubCover(appearance, path);
  const kickoff = `<section class="results" id="before-premiere" data-club-part="topics"><h2>Before the premiere</h2>
    <p>Keep episode and book spoilers out of these discussions.</p>
    <ul class="club-topics">${prePremiereTopics.map(({ path, label }) => `<li><a href="${path}"><strong>${escape(label)}</strong></a></li>`).join('')}</ul>
    </section>`;
  const startingPoint = current ? `<section class="results"><h2>${today > releaseDays.at(-1) ? 'Final scheduled release' : 'This week'}</h2><div class="club-links">${currentEpisodes.map(episode => `<a href="${episode.path}">Open ${escape(episode.label)}</a>`).join('')}</div></section>` : kickoff;
  const spoilers = topic ? `<p class="ui-notice">${spoilerRule(topic)}</p>${watchControl}` : '';
  const eventLinks = topic?.date ? `<a href="${topic.path}/event.json">ATProto event</a>${event?.smokeSignalUrl ? `<a href="${escape(event.smokeSignalUrl)}">Open in Smoke Signal</a>` : ''}${event?.atmoRsvpUrl ? `<a href="${escape(event.atmoRsvpUrl)}">Open in atmo.rsvp</a>` : ''}` : '';
  return `<!doctype html>
<html lang="en"${design ? ' ' + design.attributes : ''}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>${privateClub ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${escape(canonical)}">`}<link rel="stylesheet" href="/catalog.css"><link rel="stylesheet" href="/club.css">
${design?.head ?? ''}${installable ? clubPwaHead() : ''}
${(canSignIn && !viewer) || readyToInvite ? '<link rel="stylesheet" href="/actor-picker.css"><script src="/actor-picker.js" defer></script>' : ''}
${signupReturn || consentReturn || newAccount || threadQuery.thread ? '<script src="/club-account.mjs" type="module"></script>' : ''}
${readyToInvite && canBulkInvite ? '<script src="/club-invites.mjs" type="module"></script>' : ''}
${resumePath ? `<script src="/club-resume.js" data-resume-path="${escape(resumePath)}"></script>` : ''}
${posts ? '<script src="/club-avatar.js" defer></script>' : ''}
${privateClub ? '' : `<meta property="og:type" content="website"><meta property="og:title" content="${escape(title)}"><meta property="og:url" content="${escape(canonical)}">
<meta property="og:description" content="${escape(appearance.invitation)}">
${shareCover ? `<meta property="og:image" content="${escape(shareOrigin + shareCover.src)}"><meta property="og:image:alt" content="${escape(shareCover.alt)}">
<meta property="og:image:type" content="image/jpeg"><meta property="og:image:width" content="1600"><meta property="og:image:height" content="900">` : ''}
<meta name="twitter:card" content="${shareCover ? 'summary_large_image' : 'summary'}">`}</head><body${topic ? '' : ' class="club-landing"'}>
<a class="skip" href="#main">Skip to content</a><header class="site-header"><div class="shell site-bar"><a class="site-name" href="/">TV Club</a>
${accountMode && viewer ? `<nav aria-label="Club"><a href="${myClubsPath}">My clubs</a><a href="${escape(accountLink)}"${threadQuery.thread ? ' data-club-sign-in' : ''}>Account</a>${host && !managing ? `<a${threadQuery.thread ? ' data-club-manage' : ''} href="${escape(manageLink)}">Manage club</a>` : ''}</nav>` : ''}</div></header>
${design?.bar ?? ''}<main id="main" tabindex="-1">${audience}
${managing ? management : `${topic ? `<div class="intro" data-club-part="topic"><div class="shell">
  <nav class="breadcrumbs" aria-label="Breadcrumb">${topicCover ? `<img width="80" height="45" src="${escape(topicCover.src)}" alt="${escape(topicCover.alt)}"> ` : ''}<a href="${path}">${escape(appearance.title)}</a></nav>
  <h1>${escape(topic.label)}</h1>
  ${topic.date ? `<p>Apple TV release <time datetime="${topic.date}">${dateText(topic.date)}</time></p>` : ''}
  ${topic.episodeUri ? `<p><a href="${escape(topic.episodePage)}" data-episode-uri="${escape(topic.episodeUri)}" referrerpolicy="no-referrer">${text('club.access.publicEpisode')}</a></p>` : ''}
  <div class="club-links"><a href="${neuromancerWatch}">Open on Apple TV</a>${episodeTopic ? eventLinks : `<a href="${path}#before-premiere">All pre-premiere discussions</a>`}</div>
</div></div>` : hero}
<div class="shell catalog-body">
${status ? `<p class="ui-notice" role="status">${escape(status)}</p>` : ''}
${!topic ? `<nav class="club-links club-page-links" aria-label="Club resources" data-club-part="resources"><a href="${neuromancerWatch}">Open on Apple TV</a><a href="/events?show=neuromancer">Release calendar</a><a href="${path}/releases.ics">Download calendar</a><a href="${path}/events.json">ATProto events</a>${startClub ? `<a href="${startClub}">Start a Neuromancer club</a>` : ''}${host && !accountMode ? `<a href="${path}/appearance">Edit club page</a>` : ''}</nav>` : ''}
${topic ? spoilers + (posts && !postForm ? account + discussion : discussion + account) : `${startingPoint}${account}${hostTools}${schedule}${current ? kickoff : ''}`}</div>`}</main></body></html>`;
}
