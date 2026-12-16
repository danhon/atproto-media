import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';
import { href } from '../contract.mjs';
import { messages, renderPage } from '../render.mjs';
import { startFixture as serve } from '../server.mjs';
import { samples as examples } from '../checks/samples.mjs';

const layout = `
body { display:flex; flex-direction:column; min-height:100dvh }
.app-bar { flex:none }
.app-actions { display:flex; flex-wrap:wrap; align-items:baseline; justify-content:center; gap:.5rem 1.4rem; padding:.5rem }
.app-actions > * { margin:0; min-width:0 }
.app-actions a { font-weight:700; display:inline-block; padding:.4rem }
.app-actions summary { display:inline-block }
.app-actions section { flex-basis:100% }
.jump { display:flex; flex-wrap:wrap; justify-content:center; padding:.35rem; gap:.35rem 1rem; background:#142237; color:white; font-size:.875rem }
.jump a { padding:.25rem; text-decoration:none }
.jump [aria-current] { text-decoration:underline; font-weight:bold }
iframe[data-club] { display:block; border:0; width:100%; min-height:44dvh; height:44dvh; flex:1 0 44dvh }
iframe:focus { outline:3px solid #e97d01; outline-offset:-3px }
`;
const digest = createHash('sha256').update(layout).digest('base64');

function policy(origin, skin) {
  // Explicit loopback paths also work from the frame's opaque origin.
  const tile = skin === 'orbit' ? ' ' + origin + '/assets/stars.svg' : '';
  return "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; " +
    `frame-src 'self'; img-src data:${tile}; style-src 'sha256-${digest}' ` +
    ['club', skin].map(name => origin + '/assets/' + name + '.css').join(' ');
}

// The prototype accepts only exact bundles reviewed with this checkout. Raw
// host input never becomes a style element, a URL or a response body.
function approved(input, files, samples) {
  const bundle = files.get('/assets/' + input.skin + '.css');
  const candidate = input.scenario === 'normal' ? bundle : samples[input.scenario];
  return !!bundle && candidate != null && bundle.equals(Buffer.from(candidate));
}

function composer(doc, input, open) {
  const action = doc.querySelector('[data-control=reply]');
  if (!action) return;
  const details = action.parentElement;
  const link = doc.createElement('a');
  link.dataset.control = 'reply';
  link.textContent = open ? 'Close reply' : 'Reply';
  const url = new URL(href(input), 'http://127.0.0.1');
  if (!open) {
    url.searchParams.set('compose', '1');
    url.hash = 'composer';
  }
  link.href = url.pathname + url.search + url.hash;
  details.replaceWith(link);
  const author = doc.createElement('strong');
  author.textContent = input.view === 'reply'
    ? 'Episode 1 · Reply #2 by ' + messages[1][0] : 'Episode 1 · Discussion';
  link.before(author);
  if (open) {
    const panel = doc.createElement('section');
    action.remove();
    panel.append(...details.childNodes);
    const field = panel.querySelector('textarea');
    field.id = 'composer';
    field.autofocus = true;
    link.parentElement.append(panel);
  }
}

function isolate(doc, input, origin) {
  const club = doc.querySelector('[data-club]');
  const frame = doc.createElement('iframe');
  frame.title = 'Club reading pane';
  frame.dataset.club = '';
  frame.setAttribute('sandbox', '');
  frame.setAttribute('referrerpolicy', 'no-referrer');
  frame.tabIndex = 0;
  if (input.state === 'spoiler') {
    // Only the public masthead is available behind the app's spoiler decision.
    doc.body.append(frame);
  } else {
    const menu = club.querySelector('.menu');
    menu.className = 'jump';
    club.replaceWith(menu, frame);
    // The shell identifies the episode independently of the host's typography.
    club.querySelector('#thread .identity')?.remove();
    // A sandbox without scripts has no bridge. Every real link is in the shell.
    for (const a of club.querySelectorAll('a')) {
      if (a.matches('.return, #episode .cta, #member .cta')) a.remove();
      else a.replaceWith(a.textContent);
    }
    if (input.view === 'reply' && input.state === 'member') {
      // srcdoc cannot target the parent's fragment. Start with the requested
      // reply and keep the preceding post available in chronological order.
      club.querySelector('header').remove();
      const first = club.querySelector('#message-1');
      const previous = doc.createElement('details');
      previous.innerHTML = '<summary>Read earlier post</summary>';
      first.before(previous);
      previous.append(first);
      menu.querySelector('[aria-current]').id = 'message-2';
    }
  }
  const skin = input.skin;
  const image = skin === 'orbit' ? ' ' + origin + '/assets/stars.svg' : '';
  const styles = ['club', skin].map(name => origin + '/assets/' + name + '.css');
  const csp = "default-src 'none'; base-uri 'none'; form-action 'none'; img-src data:" + image +
    '; style-src ' + styles.join(' ');
  const header = '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta http-equiv="Content-Security-Policy" content="' + csp + '">' +
    styles.map(src => '<link rel="stylesheet" href="' + src + '">').join('') + '</head>';
  const body = club?.outerHTML ?? '<div data-club><header><h1>TV Club</h1></header></div>';
  frame.setAttribute('srcdoc', header + '<body>' + body + '</body></html>');
  doc.querySelector('link[href="/assets/' + skin + '.css"]').remove();
}

export function startFixture({ samples = examples, canRead = () => true } = {}) {
  return serve({
    prepare: files => (input, origin, url) => {
      // This callback models the app's current access decision on every GET,
      // including a stale composer link. The query state is fictional.
      if (!canRead(input)) input = { ...input, state: 'revoked' };
      const rejected = !approved(input, files, samples);
      // Keep the failure scenario on ordinary links. Only reset clears it.
      const html = renderPage(rejected ? input : { ...input, scenario: 'normal' });
      const dom = new JSDOM(html);
      const doc = dom.window.document;
      try {
        const skin = doc.body.dataset.skin;
        const style = doc.createElement('style');
        style.textContent = layout;
        doc.head.append(style);
        composer(doc, input, url.searchParams.get('compose') === '1');
        // Recovery must retain exactly the same cover as the framed view.
        for (const image of doc.querySelectorAll('[data-club] img')) {
          const artwork = files.get(image.getAttribute('src'));
          image.src = 'data:image/svg+xml;base64,' + artwork.toString('base64');
        }
        if (skin !== 'standard') isolate(doc, input, origin);
        if (rejected && !['unauthorized', 'revoked'].includes(input.state)) {
          const notice = doc.createElement('small');
          notice.textContent = 'Unapproved or missing stylesheet. Showing standard appearance.';
          doc.querySelector('.app-bar').append(notice);
        }
        const rules = policy(origin, skin);
        const failure = ['invalid', 'missing'].includes(input.scenario)
          ? ' ' + origin + '/assets/' + input.scenario + '.css' : '';
        return { html: dom.serialize(), policy: rules + failure };
      } finally {
        dom.window.close();
      }
    }
  });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { origin, close } = await startFixture();
  process.once('SIGINT', close);
  process.once('SIGTERM', close);
  console.log('Sandbox study · fictional accounts only · ' + origin + '/');
}
