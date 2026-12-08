const signup = document.querySelector('[data-club-signup]');
if (signup) {
  signup.elements.next.value = location.pathname + location.search + location.hash;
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
