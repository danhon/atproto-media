const dialog = document.querySelector('#revoke-demo');
const result = document.querySelector('#removal-result');

for (const button of document.querySelectorAll('[data-pattern-dialog]')) {
  button.addEventListener('click', () => {
    result.textContent = '';
    dialog.returnValue = '';
    dialog.showModal();
  });
}

dialog.addEventListener('close', () => {
  if (dialog.returnValue !== 'revoke') return;
  result.textContent = 'Preview confirmed. No club access changed.';
});
