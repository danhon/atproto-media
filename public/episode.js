const copyButton = document.getElementById('copy-episode');
const episodeLink = document.getElementById('episode-url');
const status = document.getElementById('copy-status');

if (copyButton && episodeLink && status && navigator.clipboard?.writeText) {
  copyButton.hidden = false;
  copyButton.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(episodeLink.href);
      status.textContent = 'Link copied.';
    } catch {
      status.textContent = 'Copy the episode URL above.';
    }
  });
}
