const resumePath = document.currentScript.dataset.resumePath;
const request = new AbortController();
const timeout = window.setTimeout(() => request.abort(), 3500);
let checked = false;
let queued = false;

// The old path is the only place a browser will send its pre-migration cookie.
const recovery = fetch(resumePath, { cache: 'no-store', credentials: 'same-origin', redirect: 'error', signal: request.signal })
  .then(response => response.status === 200, () => false)
  .then(resumed => {
    window.clearTimeout(timeout);
    if (resumed) window.location.reload();
    else checked = true;
    return resumed;
  });

document.addEventListener('submit', event => {
  if (checked) return;
  event.preventDefault();
  if (queued) return;
  queued = true;
  const { target, submitter } = event;
  void recovery.then(resumed => {
    if (!resumed) target.requestSubmit(submitter ?? undefined);
  });
}, { capture: true });
