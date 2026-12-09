const signup = document.querySelector('[data-club-signup]');
if (signup) {
  signup.elements.next.value = location.pathname + location.search + location.hash;
}

const accessReturn = document.querySelector('[data-club-return]');
if (accessReturn) accessReturn.elements.inviteReturn.value = location.pathname + location.search + location.hash;
const clubSignIn = document.querySelector('[data-club-sign-in]');
if (clubSignIn && location.hash) {
  const signInURL = new URL(clubSignIn.href);
  signInURL.searchParams.set('next', location.pathname + location.search + location.hash);
  clubSignIn.href = signInURL.href;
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
