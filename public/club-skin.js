// Run in the head so the browser applies the member's choice before painting.
(() => {
  const page = document.documentElement;
  let hostSkin = page.dataset.skin;
  const preference = document.currentScript.dataset.preference;
  const key = 'tv-club:standard:' + preference;
  let standard = false;
  let button;

  function apply() {
    page.dataset.skin = standard ? 'standard' : hostSkin;
    if (button) {
      button.textContent = standard ? 'Use club design' : 'Standard appearance';
      button.hidden = !standard && hostSkin === 'standard';
    }
  }

  let generation = 0;
  function savedChoice() {
    try {
      return localStorage.getItem(key) === '1';
    } catch {
      return standard;
    }
  }

  // A redesign may have been published while this reply and its draft stayed open.
  async function selectDesign(useStandard, fromButton = false) {
    if (!button) return;
    const request = ++generation;
    const status = document.querySelector('[data-skin-status]');
    // Standard appearance is local and can supersede a pending refresh.
    button.disabled = standard && !useStandard;
    status.textContent = '';
    if (!useStandard) {
      if (fromButton) status.textContent = 'Checking the club design…';
      try {
        const response = await fetch(location.href, {
          headers: { 'X-TV-Club-Design': 'refresh' },
          cache: 'no-store', redirect: 'error', mode: 'same-origin', signal: AbortSignal.timeout(15000),
        });
        if (!response.ok) throw new Error();
        const current = new DOMParser().parseFromString(await response.text(), 'text/html');
        if (request !== generation) return;
        if (current.querySelector('script[data-preference]')?.dataset.preference !== preference
          || !current.documentElement.dataset.skin) throw new Error();
        hostSkin = current.documentElement.dataset.skin;
      } catch {
        if (request === generation) {
          status.textContent = 'Could not confirm the club design. Check your connection and club access, then try again.';
        }
        return;
      } finally {
        if (request === generation) button.disabled = false;
      }
    }
    standard = useStandard;
    apply();
    // A storage event must not write the preference back or steal keyboard focus.
    if (!fromButton) return;
    try {
      if (standard) localStorage.setItem(key, '1');
      else localStorage.removeItem(key);
      status.textContent = standard ? 'Using standard appearance.' : 'Using the club design.';
    } catch {
      status.textContent = 'Appearance changed for this page only. Browser storage is unavailable.';
    }
    // A deep link may be many screens below the appearance control.
    const post = document.querySelector('article:target') || document.querySelector('.club-thread-post--target');
    if (post) {
      post.tabIndex = -1;
      post.focus({ preventScroll: true });
      post.scrollIntoView?.({ block: 'start', behavior: 'instant' });
    }
  }

  standard = savedChoice();
  apply();
  document.addEventListener('DOMContentLoaded', () => {
    button = document.querySelector('button[data-control="reset"]');
    if (!button) return;
    standard = savedChoice();
    apply();
    button.addEventListener('click', () => selectDesign(!standard, true));
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) selectDesign(savedChoice());
  });
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) selectDesign(savedChoice());
  });
})();
