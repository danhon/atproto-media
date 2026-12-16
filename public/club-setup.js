(() => {
  const form = document.querySelector('form.club-editor');
  const { title, visibility } = form.elements;
  const prompt = form.querySelector('[data-preview-prompt]');
  const previews = form.querySelectorAll('[data-preview]');
  const titles = form.querySelectorAll('.club-hero-title, [data-link-title]');
  function preview() {
    prompt.hidden = Boolean(visibility.value);
    for (const panel of previews) panel.hidden = panel.dataset.preview !== visibility.value;
    for (const heading of titles) heading.textContent = title.value.trim() || 'Your club name';
  }
  form.addEventListener('input', preview);
  window.addEventListener('pageshow', preview);
  preview();
})();
