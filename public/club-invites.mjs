import { IntlMessageFormat } from '/assets/intl-messageformat.mjs';

function enableClubInvites(panel) {
  const messages = JSON.parse(panel.dataset.inviteMessages);
  const formatters = new Map();
  function format(id, values) {
    if (!formatters.has(id)) {
      const { locale, pattern } = messages[id];
      formatters.set(id, new IntlMessageFormat(pattern, locale));
    }
    return formatters.get(id).format(values);
  }
  const text = (key, values) => format(`club.invites.interaction.${key}`, values);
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
    if (actor.status === 'existing') return text('alreadyHasAccess');
    if (actor.status === 'restricted') return text('readingDisabled');
    if (actor.status === 'host') return text('host');
    if (actor.status === 'check') return text('checkAccess');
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
      remove.textContent = text('remove');
      remove.setAttribute('aria-label', text('removeAccount', { account: accountName(actor) }));
      remove.disabled = writing;
      remove.addEventListener('click', () => {
        const index = [...selected.keys()].indexOf(actor.did);
        selected.delete(actor.did);
        updateSelection();
        (selection.querySelectorAll('button')[index] ?? search).focus();
        announce(text('accountRemoved', { account: accountName(actor) }));
      });
      item.append(accountRow(actor, actor.unconfirmed ? text('unconfirmedAccount') : ''), remove);
      return item;
    });
    for (const actor of pending.values()) {
      const item = document.createElement('li');
      item.append(accountRow(actor, text('checkingAccount')));
      rows.push(item);
    }
    selection.replaceChildren(...rows);
    empty.hidden = rows.length > 0;
    confirm.disabled = writing || selected.size === 0 || pending.size > 0 || loadingSource;
    confirm.textContent = writing ? text('grantingAccess') : format('club.invites.confirm', { count: selected.size });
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
      const account = actor && accountName(actor);
      if (actor?.status === 'eligible' && addActor(actor)) announce(text('accountAdded', { account }));
      else if (actor?.status === 'eligible' && selected.has(actor.did)) announce(text('accountAlreadySelected', { account }));
      else if (actor?.status === 'eligible') announce(text('selectionLimit', { count: maxSelection }), true);
      else if (actor?.status === 'existing') announce(text('accountAlreadyHasAccess', { account }));
      else if (actor?.status === 'restricted') announce(text('accountReadingDisabled', { account }));
      else if (actor?.status === 'host') announce(text('hostAlreadyHasAccess'));
      else if (result.status === 'expired') announce(text('signInExpired'), true);
      else if (result.status === 'unavailable') announce(text('accessUnavailable'), true);
      else announce(text('completeAccountRequired'), true);
    } catch {
      announce(text('accountCheckFailed'), true);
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
        else if (!addActor(actor)) announce(text('selectionLimit', { count: maxSelection }), true);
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
    followingStatus.textContent = text('loadingFollowing');
    try {
      const result = await request(followingForm, [['following', '1'], ['query', query], ['cursor', cursor]]);
      if (result.status === 'expired') {
        followingStatus.textContent = text('signInExpired');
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
        followingStatus.textContent = text('followingCount', { count: followingRows.size });
      } else if (followingCursor) {
        followingStatus.textContent = text('followingMoreMatches');
      } else {
        followingStatus.textContent = query ? text('followingNoMatches') : text('noPublicFollows');
      }
    } catch {
      followingStatus.textContent = text('followingUnavailable');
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
      result.label || (result.source === 'list' ? text('blueskyList') : text('blueskyStarterPack')),
      result.partial ? text('partialSource') : '',
      result.skipped > 0 ? text('skippedSourceAccounts', { count: result.skipped }) : '',
      result.actors.length === 0 ? text('emptySource') : '',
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
    announce(text('loadingSource'));
    try {
      const result = await request(sourceForm, [['source', sourceForm.elements.source.value]]);
      if (result.status === 'ready') {
        renderSource(result);
        announce(text('previewReady'));
      } else if (result.status === 'invalid') {
        announce(text('sourceLinkRequired'), true);
      } else if (result.status === 'expired') {
        announce(text('signInExpired'), true);
      } else {
        announce(text('sourceUnavailable'), true);
      }
    } catch {
      announce(text('sourceLoadFailed'), true);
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
      announce(text('selectionLimit', { count: maxSelection }), true);
    }
  });

  confirmForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (confirm.disabled) return;
    writing = true;
    search.disabled = true;
    sourceButton.disabled = true;
    updateSelection();
    announce(text('grantingSelection'));
    try {
      const selection = JSON.stringify([...selected.keys()].sort());
      if (confirmation?.selection !== selection) confirmation = { selection, id: crypto.randomUUID() };
      const entries = [['operation', confirmation.id], ...[...selected.values()].flatMap(({ did, proof }) => [['did', did], ['proof', proof]])];
      const result = await request(confirmForm, entries);
      if (result.status !== 'ready') {
        if (result.status === 'expired' || result.status === 'invalid-selection') {
          announce(text('selectionExpired'), true);
        } else if (result.status === 'pending') {
          announce(text('invitePending'));
        } else {
          announce(text('originalInviteUnconfirmed'), true);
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
        result.replayed ? text('inviteAlreadyProcessed')
          : result.invited.length ? text('accessGrantedCount', { count: result.invited.length }) : '',
        !result.replayed && result.existing.length ? text('existingAccessCount', { count: result.existing.length }) : '',
        !result.replayed && restricted.size ? text('restrictedAccessCount', { count: restricted.size }) : '',
        result.unconfirmed.length ? text('unconfirmedAccessCount', { count: result.unconfirmed.length }) : '',
      ].filter(Boolean).join(' '), result.unconfirmed.length > 0);
    } catch {
      announce(text('confirmationFailed'), true);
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
