function actorAvatar(handle, displayName, avatar) {
  const badge = document.createElement('span');
  badge.className = 'ui-avatar actor-avatar';
  badge.setAttribute('aria-hidden', 'true');
  const words = displayName ? displayName.split(/\s+/u).slice(0, 2) : [handle];
  badge.textContent = words.map(word => [...word][0]).join('').toUpperCase();
  if (avatar) {
    const image = document.createElement('img');
    image.alt = '';
    image.referrerPolicy = 'no-referrer';
    image.decoding = 'async';
    image.addEventListener('error', () => image.remove(), { once: true });
    image.src = avatar;
    badge.append(image);
  }
  return badge;
}

for (const input of document.querySelectorAll('[data-actor-query]')) {
  const picker = input.closest('.actor-picker');
  const list = picker.querySelector('[role="listbox"]');
  const status = picker.querySelector('[role="status"]');
  const source = input.dataset.actorSource ?? '/api/actors/typeahead';
  const optionsByActor = new WeakMap();
  let timer;
  let pending;
  let selected = -1;

  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-controls', list.id);
  input.setAttribute('aria-expanded', 'false');

  function announce(message, quiet = false) {
    status.classList.toggle('actor-search-status--quiet', quiet);
    status.textContent = message;
  }

  function dismiss() {
    clearTimeout(timer);
    pending?.abort();
    pending = null;
    list.hidden = true;
    list.replaceChildren();
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    announce('');
    selected = -1;
  }

  function choose(option) {
    input.value = option.dataset.handle;
    dismiss();
    input.focus();
    input.dispatchEvent(new CustomEvent('actor-selected', { detail: optionsByActor.get(option) }));
  }

  function showMatches(actors) {
    if (!actors.length) {
      announce('No matching Bluesky accounts. You can enter the full account identifier.');
      return;
    }
    const options = actors.map(({ handle, displayName, avatar }, index) => {
      const option = document.createElement('li');
      option.id = `${list.id}-${index}`;
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', 'false');
      option.dataset.handle = handle;
      optionsByActor.set(option, { handle, displayName, avatar });
      const details = document.createElement('div');
      details.className = 'actor-option-details';
      const primary = document.createElement('strong');
      primary.textContent = displayName || '@' + handle;
      details.append(primary);
      if (displayName) {
        const identifier = document.createElement('span');
        identifier.textContent = '@' + handle;
        details.append(identifier);
      }
      option.append(actorAvatar(handle, displayName, avatar), details);
      if (input.hasAttribute('data-actor-add')) {
        const add = document.createElement('span');
        add.className = 'actor-option-add';
        add.textContent = 'Add';
        option.append(add);
      }
      return option;
    });
    list.replaceChildren(...options);
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    announce(`${actors.length} matching ${actors.length === 1 ? 'account' : 'accounts'}. Use the arrow keys to choose.`, true);
  }

  function search(event) {
    if (event.isComposing) return;
    dismiss();
    const q = input.value.trim().replace(/^@/, '').trim();
    if (q.length < 2 || /^did:/i.test(q)) return;
    timer = setTimeout(async () => {
      const request = new AbortController();
      pending = request;
      announce('Searching Bluesky…');
      try {
        const params = new URLSearchParams({ q });
        const response = await fetch(source + '?' + params, { signal: request.signal });
        if (!response.ok) throw new Error('Lookup failed');
        const { actors } = await response.json();
        if (pending === request) showMatches(actors);
      } catch {
        if (pending === request) announce('Bluesky search is unavailable. Enter the full account identifier.');
      } finally {
        if (pending === request) pending = null;
      }
    }, 220);
  }

  input.addEventListener('input', search);
  input.addEventListener('compositionend', search);
  input.addEventListener('blur', dismiss);
  list.addEventListener('mousedown', event => event.preventDefault());
  list.addEventListener('click', event => {
    const option = event.target.closest('[role="option"]');
    if (option) choose(option);
  });
  input.addEventListener('keydown', event => {
    if (event.isComposing) return;
    if (event.key === 'Escape' && (!list.hidden || pending || status.textContent)) {
      event.preventDefault();
      dismiss();
    }
    if (list.hidden) return;
    if (event.key === 'Enter' && selected >= 0) {
      event.preventDefault();
      choose(list.children[selected]);
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const count = list.children.length;
      if (selected >= 0) list.children[selected].setAttribute('aria-selected', 'false');
      selected = event.key === 'ArrowDown' ? (selected + 1) % count : selected <= 0 ? count - 1 : selected - 1;
      const option = list.children[selected];
      option.setAttribute('aria-selected', 'true');
      input.setAttribute('aria-activedescendant', option.id);
      option.scrollIntoView({ block: 'nearest' });
    }
  });
}
