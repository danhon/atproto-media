import { clubDestination, clubThreadQuery } from './club-destination.mjs';

function captureDestination() {
  const url = new URL(location.href);
  const next = clubDestination(url);
  // A same-document navigation updates both scrolling and CSS :target.
  if (next !== url.pathname + url.search + url.hash) location.replace(next.slice(next.indexOf('#')));
  const signup = document.querySelector('[data-club-signup]');
  if (signup) signup.elements.next.value = next;
  const consent = document.querySelector('[data-club-return]');
  if (consent) consent.elements.inviteReturn.value = next;
  for (const link of document.querySelectorAll('[data-club-sign-in], [data-club-manage]')) {
    const target = new URL(link.href);
    target.searchParams.set('next', next);
    link.setAttribute('href', target.pathname + target.search + target.hash);
  }
}

captureDestination();
// On the landing page, Join the club scrolls to the form. Preserve the
// invitation's original anchor (for example, the schedule) through signup.
if (clubThreadQuery(new URL(location.href).searchParams).thread) {
  window.addEventListener('hashchange', captureDestination);
}

const share = document.querySelector('[data-club-account-share]');
if (share && navigator.clipboard?.writeText) {
  const input = share.querySelector('input');
  const copy = share.querySelector('button');
  const status = share.querySelector('[role="status"]');
  copy.hidden = false;
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(input.value);
      status.textContent = 'Copied.';
    } catch {
      input.focus();
      input.select();
      status.textContent = 'Select and copy your account address.';
    }
  });
}
