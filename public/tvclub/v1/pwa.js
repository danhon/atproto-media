const retryConnection = document.querySelector('[data-retry-connection]');
if (retryConnection) {
  retryConnection.addEventListener('click', () => location.reload());
  retryConnection.hidden = false;
} else if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/tvclub-worker.js').catch(() => {
    // The existing pages and forms work without a service worker.
  });
}
