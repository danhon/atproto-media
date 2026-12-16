import { pathToFileURL } from 'node:url';
import { skins } from '../contract.mjs';
import { renderPage } from '../render.mjs';
import { startFixture as serve } from '../server.mjs';
import { samples as examples } from '../checks/samples.mjs';
import { compile } from './policy.mjs';

// The wrapper is outside the selector vocabulary and clips even transformed
// descendants. The app bar and all authority-bearing controls are siblings.
const boundary = `
.parsed-boundary { contain:layout paint style; isolation:isolate; overflow:clip }
.parsed-notice { margin:1rem auto; padding:1em; max-width:42rem }
`;

export function startFixture({ samples = examples } = {}) {
  return serve({ prepare(files) {
    files.set('/assets/club.css', files.get('/assets/club.css') + boundary);
    const errors = new Map();
    for (const skin of skins.filter(name => name !== 'standard')) {
      const path = '/assets/' + skin + '.css';
      const { css, error } = compile(files.get(path).toString(), skin);
      if (error) {
        files.delete(path);
        errors.set(skin, error);
      } else files.set(path, css);
    }
    return input => {
      // Apply access and the reader override before looking up any host input.
      if (input.standard || ['revoked', 'unauthorized'].includes(input.state)) {
        return { html: renderPage(input) };
      }
      const { skin, scenario } = input;
      let error = errors.get(skin);
      if (scenario === 'missing') error = 'Stylesheet unavailable.';
      else if (scenario !== 'normal') {
        error = compile(samples[scenario], skin).error;
        // A changed or incorrectly accepted negative control must fail the
        // comparison, without installing test input in the document.
        if (!error) {
          return { html: renderPage({ ...input, scenario: 'normal' })
            .replace('data-skin="' + skin + '"', 'data-skin="unexpected-acceptance"') };
        }
      }
      // A failed selection and an explicit standard override differ. Reset
      // must still take a reader to the working standard version of the URL.
      let html = renderPage(error && scenario === 'normal' ? { ...input, scenario: 'invalid' } : input);
      if (error) {
        const explanation = input.mode === 'preview' ? ' ' + error : '';
        const notice = '<p class="parsed-notice" role="status">Showing standard appearance.' + explanation + '</p>';
        html = html.replace('</div>', '</div>' + notice);
      }
      html = html.replace('<div data-club>', '<div class="parsed-boundary"><div data-club data-edition="' + skin + '">')
        .replace('</footer>', '</footer></div>');
      return { html };
    };
  } });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { origin, close } = await startFixture();
  process.once('SIGINT', close);
  process.once('SIGTERM', close);
  console.log(`Parsed CSS study  ${origin}/\nFictional accounts only. Ctrl+C stops the server.`);
}
