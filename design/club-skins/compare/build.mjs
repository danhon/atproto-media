import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';
import { clubSkins } from '../../../src/club-skins.mjs';
import { clubPostKey } from '../../../src/club-threads.mjs';
import { clubTopic } from '../../../src/club-topics.mjs';
import { renderClub } from '../../../src/club.mjs';
import { skins, parseInput } from '../contract.mjs';
import { messages, renderPage } from '../render.mjs';
import { designs } from '../server.mjs';

const studies = skins.filter(skin => skin !== 'standard');
const invitation = 'Watch at your own pace. Join us on Friday to compare notes on the first episode.';
const cover = { version: 'shared', alt: 'An elevated train passing the pixel towers of Chiba.' };
const authors = messages.map(([name]) => 'did:web:' + name + '.example');
const posts = messages.map(([, , text], i) => ({
  uri: 'at:space/post/' + (i + 1), author: authors[i], text,
  createdAt: '2027-01-23T05:' + ['04', '11', '23'][i] + ':00Z',
  ...(i === 0 ? { subject: 'That hum in the opening' } : { root: 'at:space/post/1', parent: 'at:space/post/' + i }),
}));
const message = clubPostKey(posts[1].uri);

function application(skin, view, same) {
  return renderClub({
    origin: 'https://tv.example', viewer: authors[0], accountMode: true, accountLink: '/account',
    clubIdentity: 'Hosted by @rae.example · Club ae77', skinPreferenceKey: 'demo',
    appearance: { title: 'Neuromancer TV Club', invitation, skin, ...(same && { coverKind: 'upload', cover }) },
    access: { state: 'ready', canPost: true, posts }, today: '2027-01-22',
    profiles: new Map(messages.map(([displayName], i) => [authors[i], { displayName }])),
    topic: view !== 'home' ? clubTopic('episode-1') : undefined,
    threadQuery: { thread: clubPostKey(posts[0].uri), message: view === 'reply' ? message : undefined },
  });
}

function snapshot(kind, skin, view, same) {
  const concept = kind === 'concept';
  const input = parseInput(new URLSearchParams({ skin, view: view === 'thread' ? 'discussion' : view }));
  const dom = new JSDOM(concept ? renderPage(input) : application(skin, view, same));
  const doc = dom.window.document;
  if (concept && view === 'home') {
    doc.querySelector('.letter p').textContent = invitation;
    if (same) {
      const image = doc.querySelector('figure img');
      image.src = '/assets/block.svg';
      image.alt = cover.alt;
      doc.querySelector('figcaption').textContent = cover.alt;
    }
  }

  // A snapshot can be opened outside its sandbox. Keep all navigation and
  // writes inert there too, including form submission via the Enter key.
  doc.querySelectorAll('script, link:not([rel="stylesheet"]), meta[property], input[type="hidden"]').forEach(node => node.remove());
  doc.querySelectorAll('a').forEach(link => {
    link.removeAttribute('href');
    link.setAttribute('aria-disabled', 'true');
  });
  doc.querySelectorAll('form').forEach(form => form.removeAttribute('action'));
  // A direct link scrolls the sandbox to its post without taking keyboard
  // focus away from the comparison controls.
  doc.querySelectorAll('article[tabindex]').forEach(post => post.removeAttribute('tabindex'));
  doc.querySelectorAll('button, input, textarea').forEach(control => { control.disabled = true; });
  doc.querySelectorAll('[data-control="reset"]').forEach(node => { node.hidden = skin === 'standard'; });
  doc.querySelectorAll('link').forEach(link => { link.href = link.getAttribute('href').slice(1); });
  doc.querySelectorAll('img[src]').forEach(image => {
    image.src = concept ? image.getAttribute('src').slice(1) : 'assets/block.svg';
  });
  const policy = doc.createElement('meta');
  policy.httpEquiv = 'Content-Security-Policy';
  policy.content = "default-src 'none'; style-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'";
  doc.head.prepend(policy);
  const html = dom.serialize();
  dom.window.close();
  return html;
}

function choices(selected) {
  const group = (kind, label, ids) => `<optgroup label="${label}">${ids.map(skin => {
    const id = kind + '-' + skin;
    const name = kind === 'app' ? clubSkins[skin] : designs[skin][0];
    return `<option value="${id}"${id === selected ? ' selected' : ''}>${label} · ${name}</option>`;
  }).join('')}</optgroup>`;
  return group('concept', 'Concept', studies) + group('app', 'App', Object.keys(clubSkins));
}

export async function build(output) {
  // Refuse to overwrite an earlier review or publish anything from a checkout
  // other than the files explicitly listed here.
  await mkdir(output);
  await mkdir(join(output, 'assets'));
  const write = (file, data) => writeFile(join(output, file), data);
  const read = file => readFile(new URL(file, import.meta.url), 'utf8');
  const copy = (file, target) => copyFile(new URL(file, import.meta.url), join(output, target));
  for (const file of ['review.css', 'review.js']) await copy(file, file);
  for (const file of ['club.css', 'stars.svg', ...studies.flatMap(id => [id + '.svg', id + '.css'])]) {
    await copy('../assets/' + file, 'assets/' + file);
  }
  for (const file of ['club-dialup.svg', 'club-iris.svg', 'club-orbit.svg', 'club-stars.svg']) {
    await copy('../../../public/' + file, file);
  }
  for (const file of ['catalog.css', 'patterns.css', 'club.css', 'club-skins.css']) {
    await write(file, (await read('../../../public/' + file)).replaceAll("url('/", "url('"));
  }
  for (const [kind, ids] of [['app', Object.keys(clubSkins)], ['concept', studies]]) {
    for (const skin of ids) {
      for (const view of ['home', 'thread', 'reply']) {
        const name = `${kind}-${skin}-${view}`;
        await write(name + '.html', snapshot(kind, skin, view, false));
        if (view === 'home') await write(name + '-same.html', snapshot(kind, skin, view, true));
      }
    }
  }
  const index = (await read('index.html'))
    .replace('<!--LEFT-->', choices('concept-dialup'))
    .replace('<!--RIGHT-->', choices('app-dialup'))
    .replace('<!--MESSAGE-->', message);
  await write('index.html', index);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  if (process.argv.length !== 3) throw new Error('Pass a new directory for the static review');
  await build(process.argv[2]);
}
