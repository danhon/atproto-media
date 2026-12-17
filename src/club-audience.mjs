import { escapeHtml as escape } from './share-metadata.mjs';

export function audienceLabel(copy, id, linked = false) {
  const icon = linked
    ? '<path d="m9 15 6-6m-4-2 2-2a4.25 4.25 0 0 1 6 6l-2 2m-4 4-2 2a4.25 4.25 0 0 1-6-6l2-2"/>'
    : '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>';
  return `<span class="club-audience"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">${icon}</svg>${escape(copy.format(id))}</span>`;
}

export function pageAudience(copy, privateClub) {
  return audienceLabel(copy, privateClub ? 'club.access.pagePrivate' : 'club.access.pageUnlisted', !privateClub);
}

export function sharePreview(copy, privateClub) {
  return escape(copy.format(privateClub ? 'club.access.previewPrivate' : 'club.access.previewUnlisted'));
}

// Only render after a fresh, authorized page read. The address alone conveys no access.
export function shareField({ copy, privateClub, url, message = false }) {
  const id = message ? 'share-message' : 'share-club';
  return `<div class="club-share" id="${id}" tabindex="-1">
    ${pageAudience(copy, privateClub)}
    ${audienceLabel(copy, 'club.access.discussion')}
    <p id="${id}-help">${sharePreview(copy, privateClub)} ${escape(copy.format('club.access.shareHelp'))}</p>
    <label class="ui-field">${escape(copy.format(message ? 'club.access.messageLink' : 'club.invites.shareLink'))}
      <input class="ui-input" type="url" dir="ltr" value="${escape(url)}" readonly aria-describedby="${id}-help">
    </label>
  </div>`;
}
