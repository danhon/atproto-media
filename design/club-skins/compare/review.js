// Every frame path is assembled from options in this document. The query
// string selects from those options, never an arbitrary page or stylesheet.
const params = new URLSearchParams(location.search);
const views = Array.from(document.querySelectorAll('[data-view]'));
const panes = Array.from(document.querySelectorAll('.panes > section'));
const same = document.querySelector('#same');
const phone = matchMedia('(max-width: 799px)');
let active = params.get('panel') === 'right' ? 'right' : 'left';
let view = views.find(button => button.dataset.view === params.get('view'))?.dataset.view ?? 'home';
same.checked = params.get('same') === '1';

function render() {
  const search = new URLSearchParams();
  for (const button of views) button.setAttribute('aria-pressed', button.dataset.view === view);
  same.disabled = view !== 'home';
  for (const pane of panes) {
    const select = pane.querySelector('select');
    const id = select.value;
    const frame = pane.querySelector('iframe');
    const show = pane.querySelector('button');
    show.setAttribute('aria-pressed', active === pane.id);
    show.disabled = !phone.matches;
    frame.hidden = phone.matches && pane.id !== active;
    const cover = view === 'home' && same.checked ? '-same' : '';
    const target = view !== 'reply' ? '' : '#message-' + (id.startsWith('app-') ? document.body.dataset.message : '2');
    const file = id + '-' + view + cover + '.html' + target;
    frame.title = show.textContent + ' · ' + select.selectedOptions[0].textContent;
    pane.querySelector('a').href = file;
    // A navigation in an existing frame would add an independent Back step
    // that changes the preview without changing the selected design.
    // A hidden phone panel has no viewport for scrolling to a reply fragment.
    // Let it navigate on first display, including after a shared link reload.
    const current = frame.getAttribute('src');
    if (current !== file && (!frame.hidden || current)) {
      const next = frame.cloneNode(false);
      if (frame.hidden) next.removeAttribute('src');
      else next.src = file;
      frame.replaceWith(next);
    }
    search.set(pane.id, id);
  }
  search.set('view', view);
  if (active === 'right') search.set('panel', active);
  if (same.checked) search.set('same', '1');
  if (location.protocol !== 'file:') history.replaceState(null, '', '?' + search);
}

for (const pane of panes) {
  const select = pane.querySelector('select');
  const initial = params.get(pane.id);
  if (Array.from(select.options).some(option => option.value === initial)) select.value = initial;
  function activate() {
    active = pane.id;
    render();
  }
  select.addEventListener('change', activate);
  pane.querySelector('button').addEventListener('click', activate);
}
for (const button of views) button.addEventListener('click', () => {
  view = button.dataset.view;
  render();
});
same.addEventListener('change', render);
phone.addEventListener('change', render);
render();
