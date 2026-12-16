const form = document.querySelector('.club-editor-form');
const preview = document.querySelector('.club-editor-preview');
const image = preview.querySelector('.club-hero-cover');
const title = preview.querySelector('.club-hero-title');
const invitation = preview.querySelector('.club-hero-invitation');
const savedSrc = image.getAttribute('src');
const savedAlt = image.alt;
let fileUrl;

function showDraftImage() {
  const showCover = form.elements.coverMode.value === 'keep';
  const src = showCover && (fileUrl ?? savedSrc);
  image.hidden = !src;
  if (src && image.getAttribute('src') !== src) image.src = src;
  if (!src) image.removeAttribute('src');
  image.alt = showCover ? form.elements.alt.value.trim() || savedAlt : '';
}

form.addEventListener('input', () => {
  preview.dataset.skin = form.elements.skin.value;
  title.textContent = form.elements.title.value.trim() || 'Club name';
  invitation.textContent = form.elements.invitation.value.trim();
  showDraftImage();
});
form.elements.image.addEventListener('change', () => {
  const file = form.elements.image.files[0];
  if (fileUrl) URL.revokeObjectURL(fileUrl);
  fileUrl = file?.size > 0 && file.size <= 4 * 1024 * 1024 ? URL.createObjectURL(file) : null;
  if (file) form.elements.coverMode.value = 'keep';
  showDraftImage();
});
image.addEventListener('error', () => { image.hidden = true; });
showDraftImage();

// Approval always refers to the saved rendition, independent of the draft.
const savedCover = document.querySelector('[data-saved-cover]');
const publish = document.querySelector('button[name="coverAction"][value="publish"]');
if (savedCover && publish) {
  const ready = () => { publish.disabled = !savedCover.naturalWidth; };
  savedCover.addEventListener('load', ready);
  savedCover.addEventListener('error', ready);
  ready();
}
