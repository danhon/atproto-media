function enableClubInvites(panel) {
  const accountForm = panel.querySelector('[data-invite-search]');
  const search = accountForm.elements.account;
  const sourceForm = panel.querySelector('[data-invite-source]');
  const sourceButton = sourceForm.querySelector('button');
  const sourcePreview = panel.querySelector('[data-invite-preview]');
  const options = panel.querySelector('[data-invite-options]');
  const all = panel.querySelector('[data-invite-all]');
  const sourceLabel = panel.querySelector('[data-invite-source-label]');
  const following = panel.querySelector('[data-invite-following]');
  const followingForm = following.querySelector('[data-invite-following-search]');
  const followingFilter = followingForm.elements.query;
  const followingButton = followingForm.querySelector('button');
  const followingOptions = following.querySelector('[data-invite-following-options]');
  const followingStatus = following.querySelector('[data-invite-following-status]');
  const followingMore = following.querySelector('[data-invite-following-more]');
  const selection = panel.querySelector('[data-invite-selected]');
  const empty = panel.querySelector('[data-invite-empty]');
  const confirmForm = panel.querySelector('[data-invite-confirm]');
  const confirm = confirmForm.querySelector('button');
  const status = panel.querySelector('[data-invite-status]');
  const selected = new Map();
  const pending = new Map();
  const sourceRows = new Map();
  const followingRows = new Map();
  const maxSelection = 500;
  let writing = false;
  let loadingSource = false;
  let loadingFollowing = false;
  let followingQuery;
  let followingCursor = '';
  let confirmation;

  function announce(message, error = false) {
    status.classList.toggle('ui-notice--error', error);
    status.textContent = message;
    status.hidden = !message;
  }

  async function request(form, fields) {
    const body = new URLSearchParams([['_csrf', form.elements._csrf.value], ...fields]);
    const response = await fetch(form.action, { method: 'POST', body, redirect: 'error' });
    if (response.status === 401 || response.status === 403) {
      return { status: 'expired' };
    }
    return response.json();
  }

  function accountName(actor) {
    return actor.displayName || (actor.handle ? '@' + actor.handle : actor.did);
  }

  function accessNote(actor) {
    if (actor.status === 'existing') return 'Already has access';
    if (actor.status === 'restricted') return 'Reading disabled. Change access individually.';
    if (actor.status === 'host') return 'Club host';
    if (actor.status === 'check') return 'Check current access';
    return '';
  }

  function accountRow(actor, note) {
    const row = document.createElement('span');
    row.className = 'club-invite-account';
    const details = document.createElement('span');
    details.className = 'actor-option-details';
    const name = document.createElement('strong');
    name.textContent = accountName(actor);
    details.append(name);
    if (actor.displayName && actor.handle) {
      const handle = document.createElement('span');
      handle.textContent = '@' + actor.handle;
      details.append(handle);
    }
    if (note) {
      const caption = document.createElement('span');
      caption.textContent = note;
      details.append(caption);
    }
    row.append(actorAvatar(actor.handle || actor.did, actor.displayName, actor.avatar), details);
    return row;
  }

  function updateSource() {
    let eligible = 0;
    let checked = 0;
    for (const { actor, checkbox } of [...sourceRows.values(), ...followingRows.values()]) {
      checkbox.checked = selected.has(actor.did);
      checkbox.disabled = writing || actor.status !== 'eligible';
    }
    for (const { actor, checkbox } of sourceRows.values()) {
      if (actor.status === 'eligible') {
        eligible++;
        if (checkbox.checked) checked++;
      }
    }
    all.disabled = writing || eligible === 0;
    all.checked = eligible > 0 && checked === eligible;
    all.indeterminate = checked > 0 && checked < eligible;
    followingButton.disabled = writing || loadingFollowing;
    followingMore.disabled = writing || loadingFollowing;
  }

  function updateSelection() {
    const rows = [...selected.values()].map(actor => {
      const item = document.createElement('li');
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'ui-button ui-button--quiet';
      remove.textContent = 'Remove';
      remove.setAttribute('aria-label', 'Remove ' + accountName(actor));
      remove.disabled = writing;
      remove.addEventListener('click', () => {
        const index = [...selected.keys()].indexOf(actor.did);
        selected.delete(actor.did);
        updateSelection();
        (selection.querySelectorAll('button')[index] ?? search).focus();
        announce(accountName(actor) + ' removed from the selection.');
      });
      item.append(accountRow(actor, actor.unconfirmed ? 'Access not confirmed. You can retry.' : ''), remove);
      return item;
    });
    for (const actor of pending.values()) {
      const item = document.createElement('li');
      item.append(accountRow(actor, 'Checking account…'));
      rows.push(item);
    }
    selection.replaceChildren(...rows);
    empty.hidden = rows.length > 0;
    confirm.disabled = writing || selected.size === 0 || pending.size > 0 || loadingSource;
    confirm.textContent = writing ? 'Granting access…' : selected.size === 1 ? 'Invite 1 person'
      : selected.size > 1 ? 'Invite ' + selected.size + ' people' : 'Invite people';
    updateSource();
  }

  function addActor(actor) {
    if (selected.has(actor.did)) return false;
    if (selected.size >= maxSelection) return false;
    selected.set(actor.did, actor);
    return true;
  }

  async function addAccount(identifier, suggestion) {
    const value = identifier.trim();
    if (!value || writing) return;
    search.value = '';
    search.dispatchEvent(new Event('input'));
    search.focus();
    if (pending.has(value.toLowerCase())) return;
    const key = value.toLowerCase();
    pending.set(key, suggestion ?? { did: value });
    updateSelection();
    try {
      const result = await request(accountForm, [['account', value]]);
      const actor = result.actors?.[0];
      if (actor?.status === 'eligible' && addActor(actor)) announce(accountName(actor) + ' added to the selection.');
      else if (actor?.status === 'eligible' && selected.has(actor.did)) announce(accountName(actor) + ' is already selected.');
      else if (actor?.status === 'eligible') announce('You can select up to ' + maxSelection + ' people at a time.', true);
      else if (actor?.status === 'existing') announce(accountName(actor) + ' already has access.');
      else if (actor?.status === 'restricted') announce(accountName(actor) + ' has reading disabled. Change access individually.');
      else if (actor?.status === 'host') announce('The club host already has access.');
      else if (result.status === 'expired') announce('Club sign-in expired. Reopen Manage club and sign in again.', true);
      else if (result.status === 'unavailable') announce('Could not check club access. Try adding this account again.', true);
      else announce('Enter a complete Atmosphere handle or DID for the account.', true);
    } catch {
      announce('Could not check the account. Try adding it again.', true);
    } finally {
      pending.delete(key);
      updateSelection();
    }
  }

  search.addEventListener('actor-selected', event => addAccount(event.detail.handle, event.detail));
  accountForm.addEventListener('submit', event => {
    event.preventDefault();
    addAccount(search.value);
  });

  function appendCandidates(actors, records, list) {
    for (const actor of actors) {
      if (records.has(actor.did)) continue;
      const item = document.createElement('li');
      const label = document.createElement('label');
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.addEventListener('change', () => {
        if (!checkbox.checked) selected.delete(actor.did);
        else if (!addActor(actor)) announce('You can select up to ' + maxSelection + ' people at a time.', true);
        updateSelection();
      });
      label.append(checkbox, accountRow(actor, accessNote(actor)));
      item.append(label);
      records.set(actor.did, { actor, checkbox, row: label });
      list.append(item);
    }
  }

  async function readFollowing(query, cursor = '') {
    if (writing || loadingFollowing) return;
    loadingFollowing = true;
    updateSource();
    followingStatus.textContent = 'Loading people you follow…';
    try {
      const result = await request(followingForm, [['following', '1'], ['query', query], ['cursor', cursor]]);
      if (result.status === 'expired') {
        followingStatus.textContent = 'Club sign-in expired. Reopen Manage club and sign in again.';
        return;
      }
      if (result.status !== 'ready' || result.source !== 'following') throw new Error('Following is unavailable');
      if (!cursor) {
        followingRows.clear();
        followingOptions.replaceChildren();
      }
      followingQuery = query;
      followingCursor = result.cursor ?? '';
      appendCandidates(result.actors, followingRows, followingOptions);
      followingMore.hidden = !followingCursor;
      if (followingRows.size) {
        followingStatus.textContent = followingRows.size + (followingRows.size === 1 ? ' person shown.' : ' people shown.');
      } else if (followingCursor) {
        followingStatus.textContent = 'No matches yet. Show more people to keep looking.';
      } else {
        followingStatus.textContent = query ? 'No people you follow match that search.' : 'No public follows were found.';
      }
    } catch {
      followingStatus.textContent = 'Could not load Following. Try again or use Search people.';
    } finally {
      loadingFollowing = false;
      updateSource();
    }
  }

  following.addEventListener('toggle', () => {
    if (following.open && followingQuery === undefined) readFollowing('');
  });
  followingForm.addEventListener('submit', event => {
    event.preventDefault();
    readFollowing(followingFilter.value.trim());
  });
  followingMore.addEventListener('click', () => {
    if (followingCursor) readFollowing(followingQuery, followingCursor);
  });

  function renderSource(result) {
    sourceRows.clear();
    const counts = [
      result.label || (result.source === 'list' ? 'Bluesky list' : 'Bluesky starter pack'),
      result.partial ? 'Showing the first 500 entries.' : '',
      result.skipped > 0 ? 'Skipped ' + result.skipped + ' duplicate or unavailable accounts.' : '',
      result.actors.length === 0 ? 'No accounts are available to preview.' : '',
    ];
    sourceLabel.textContent = counts.filter(Boolean).join(' ');
    options.replaceChildren();
    appendCandidates(result.actors, sourceRows, options);
    sourcePreview.hidden = false;
    updateSource();
  }

  sourceForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (writing) return;
    loadingSource = true;
    sourceButton.disabled = true;
    updateSelection();
    announce('Loading accounts from Bluesky…');
    try {
      const result = await request(sourceForm, [['source', sourceForm.elements.source.value]]);
      if (result.status === 'ready') {
        renderSource(result);
        announce('Bluesky preview ready. Choose the accounts you want to invite.');
      } else if (result.status === 'invalid') {
        announce('Enter a Bluesky list or starter pack link.', true);
      } else if (result.status === 'expired') {
        announce('Club sign-in expired. Reopen Manage club and sign in again.', true);
      } else {
        announce('Could not load this source. Check that it is a public Bluesky list or starter pack and try again.', true);
      }
    } catch {
      announce('Could not load this Bluesky source. Try again.', true);
    } finally {
      loadingSource = false;
      sourceButton.disabled = writing;
      updateSelection();
    }
  });

  all.addEventListener('change', () => {
    for (const { actor } of sourceRows.values()) {
      if (actor.status !== 'eligible') continue;
      if (all.checked) addActor(actor);
      else selected.delete(actor.did);
    }
    updateSelection();
    if (all.indeterminate && selected.size === maxSelection) {
      announce('You can select up to ' + maxSelection + ' people at a time.', true);
    }
  });

  confirmForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (confirm.disabled) return;
    writing = true;
    search.disabled = true;
    sourceButton.disabled = true;
    updateSelection();
    announce('Granting access to the selected accounts…');
    try {
      const selection = JSON.stringify([...selected.keys()].sort());
      if (confirmation?.selection !== selection) confirmation = { selection, id: crypto.randomUUID() };
      const entries = [['operation', confirmation.id], ...[...selected.values()].flatMap(({ did, proof }) => [['did', did], ['proof', proof]])];
      const result = await request(confirmForm, entries);
      if (result.status !== 'ready') {
        if (result.status === 'expired' || result.status === 'invalid-selection') {
          announce('This selection expired. Reopen Manage club, then select accounts again.', true);
        } else if (result.status === 'pending') {
          announce('This invitation is still processing. Try again to check its result.');
        } else {
          announce('Could not confirm the original invitation. Reopen Manage club and check who still needs access.', true);
        }
        return;
      }
      confirmation = undefined;
      const restricted = new Set(result.restricted ?? []);
      for (const did of [...result.invited, ...result.existing, ...restricted]) {
        selected.delete(did);
        for (const rows of [sourceRows, followingRows]) {
          const entry = rows.get(did);
          if (entry) {
            entry.actor.status = result.replayed ? 'check' : restricted.has(did) ? 'restricted' : 'existing';
            entry.row.replaceChildren(entry.checkbox, accountRow(entry.actor, accessNote(entry.actor)));
          }
        }
      }
      for (const did of result.unconfirmed) {
        if (selected.has(did)) selected.get(did).unconfirmed = true;
      }
      announce([
        result.replayed ? 'This invitation was already processed. Reopen Manage club to check current access.'
          : result.invited.length ? 'Access granted to ' + result.invited.length + '. Share the club link with them.' : '',
        !result.replayed && result.existing.length ? 'Already had access: ' + result.existing.length + '.' : '',
        !result.replayed && restricted.size ? 'Reading disabled for ' + restricted.size + '. Change access individually.' : '',
        result.unconfirmed.length ? 'Could not confirm access for ' + result.unconfirmed.length + '. Retry the remaining selection.' : '',
      ].filter(Boolean).join(' '), result.unconfirmed.length > 0);
    } catch {
      announce('Could not confirm access. Check the result by retrying this selection.', true);
    } finally {
      writing = false;
      search.disabled = false;
      sourceButton.disabled = false;
      updateSelection();
    }
  });

  panel.hidden = false;
}

for (const panel of document.querySelectorAll('[data-club-invites]')) enableClubInvites(panel);
