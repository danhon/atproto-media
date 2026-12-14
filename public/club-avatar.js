for (const avatar of document.querySelectorAll('[data-club-avatar]')) {
  if (avatar.complete && !avatar.naturalWidth) avatar.remove();
  else avatar.addEventListener('error', () => avatar.remove(), { once: true });
}
