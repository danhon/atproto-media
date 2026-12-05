export function renderActorPicker({ id, name, label, allowDid = false }) {
  return `<div class="actor-picker">
    <label for="${id}">${label}</label>
    <input id="${id}" name="${name}" autocomplete="off" required maxlength="253" spellcheck="false" autocapitalize="none"
      placeholder="${allowDid ? 'Name, handle, or DID' : 'Name or handle'}" data-actor-query>
    <ul id="${id}-matches" role="listbox" aria-label="Matching Bluesky accounts" hidden></ul>
    <p class="actor-search-status" role="status"></p>
  </div>`;
}
