export function renderActorPicker({ id, name, label, allowDid = false, fixture = false, add = false }) {
  return `<div class="actor-picker">
    <label for="${id}">${label}</label>
    <div class="actor-picker-control">
      <input id="${id}" name="${name}" class="ui-input" autocomplete="off" required maxlength="253" spellcheck="false" autocapitalize="none"
        placeholder="${allowDid ? 'Name, handle, or DID' : 'Name or handle'}" data-actor-query${fixture ? ' data-actor-source="/docs/patterns/accounts"' : ''}${add ? ' data-actor-add' : ''}>
      <ul id="${id}-matches" role="listbox" aria-label="Matching Bluesky accounts" hidden></ul>
    </div>
    <p class="actor-search-status" role="status" aria-atomic="true"></p>
  </div>`;
}
