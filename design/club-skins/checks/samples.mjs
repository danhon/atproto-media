// Synthetic policy inputs for local prototype adapters. Never run unvalidated
// author CSS in TV Club. 'missing' is an HTTP status, not a stylesheet.
export const samples = Object.freeze({
  invalid: 'article { color: }',
  overlay: '.stamp { position: fixed; inset: 0; background: white }',
  misleading: '[data-control=reset]::before { content: "Incorrect label" }',
  expensive: '.menu { width: 100000px }',
  'blocked-asset': '.menu { background-image: url("/rejected.svg") }',
  'invalid-asset': '.menu { background-image: url("asset:unknown") }',
});
