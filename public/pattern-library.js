const dialog = document.querySelector('#revoke-demo');
let result;

for (const button of document.querySelectorAll('[data-pattern-dialog]')) {
  button.addEventListener('click', () => {
    result = document.getElementById(button.dataset.patternResult ?? 'removal-result');
    result.textContent = '';
    dialog.returnValue = '';
    dialog.showModal();
  });
}

dialog.addEventListener('close', () => {
  if (dialog.returnValue !== 'revoke') return;
  result.textContent = 'Preview confirmed. No club access changed.';
});
