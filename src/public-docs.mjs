import { readFile } from 'node:fs/promises';
import { mediaCollections } from './record-contract.mjs';
import { renderLexiconReference } from './lexicon-reference.mjs';

export const version = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')).version;

const schemas = new Map(Object.entries(mediaCollections).map(([name, id]) => [id, name]));
const staticDocs = new Map([
  ['/docs', ['docs/index.html', 'text/html; charset=utf-8', true]],
  ['/docs/style.css', ['docs/style.css', 'text/css; charset=utf-8']],
  ['/docs/reference.css', ['docs/reference.css', 'text/css; charset=utf-8']],
  ['/docs/agents.md', ['docs/agents.md', 'text/markdown; charset=utf-8', true]],
  ['/docs/evolution.md', ['docs/evolution.md', 'text/markdown; charset=utf-8']],
  ['/docs/club.md', ['docs/club.md', 'text/markdown; charset=utf-8']],
  ['/docs/events.md', ['docs/events.md', 'text/markdown; charset=utf-8']],
  ['/docs/conformance/run.py', ['docs/conformance/run.py', 'text/x-python; charset=utf-8']],
  ['/docs/conformance/agents.md', ['docs/conformance/agents.md', 'text/markdown; charset=utf-8', true]],
  ['/docs/conformance/research.md', ['docs/conformance/research.md', 'text/markdown; charset=utf-8', true]],
  ['/docs/examples', ['docs/examples/index.html', 'text/html; charset=utf-8']],
  ['/docs/examples/compose.png', ['docs/examples/compose.png', 'image/png']],
  ['/docs/examples/feed.png', ['docs/examples/feed.png', 'image/png']],
  ['/docs/examples/mock.css', ['docs/examples/mock.css', 'text/css; charset=utf-8']],
  ['/docs/examples/mock.html', ['docs/examples/mock.html', 'text/html; charset=utf-8']],
  ['/docs/sdk/spec-and-roadmap.md', ['docs/sdk/spec-and-roadmap.md', 'text/markdown; charset=utf-8']],
  ['/docs/skills/atproto-media/SKILL.md', ['docs/skills/atproto-media/SKILL.md', 'text/markdown; charset=utf-8']],
  ['/docs/tools/openapi.json', ['docs/tools/openapi.json', 'application/json; charset=utf-8']],
  ['/llms.txt', ['llms.txt', 'text/plain; charset=utf-8', true]],
]);

function escapeHtml(value) {
  const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return value.replace(/[&<>"']/g, character => entities[character]);
}

export async function documentation(path, origin, { catalogBrowser = false } = {}) {
  const staticDoc = staticDocs.get(path);
  if (staticDoc) {
    const [file, type, template] = staticDoc;
    const body = await readFile(new URL(`../public/${file}`, import.meta.url));
    return {
      body: template ? body.toString('utf8').replaceAll('{{VERSION}}', escapeHtml(version)).replaceAll('{{ORIGIN}}', escapeHtml(origin))
        .replaceAll('{{CATALOG_NAV}}', catalogBrowser ? '<a href="/catalog">Browse catalog</a>' : '') : body,
      type,
    };
  }
  const clubSchema = /^\/docs\/club\/(clubpost|clubspace)\.json$/.exec(path)?.[1];
  if (clubSchema) return {
    body: await readFile(new URL(`../lexicons/${clubSchema}.json`, import.meta.url)),
    type: 'application/json; charset=utf-8',
  };
  const reference = /^\/docs\/reference(?:\/([a-z]+))?\/?$/.exec(path);
  if (reference) {
    const body = await renderLexiconReference({ kind: reference[1] ?? null, version });
    return body ? { body, type: 'text/html; charset=utf-8' } : null;
  }
  if (path === '/docs/lexicons') {
    return {
      body: JSON.stringify({ version, lexicons: Array.from(schemas.keys(), id => ({ id, href: `/docs/lexicons/${id}.json` })) }),
      type: 'application/json; charset=utf-8',
    };
  }
  const match = /^\/docs\/lexicons\/([a-z.]+)\.json$/.exec(path);
  const schema = match && schemas.get(match[1]);
  if (!schema) return null;
  const body = await readFile(new URL(`../lexicons/${schema}.json`, import.meta.url), 'utf8');
  return { body, type: 'application/json; charset=utf-8' };
}
