import { readFile } from 'node:fs/promises';

export const version = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')).version;

const nsidPrefix = 'com.danhon.atprotomedia.';
const schemas = new Map(['series', 'season', 'episode', 'mapping', 'reply', 'watch', 'watchspace']
  .map(name => [`${nsidPrefix}${name}`, name]));
const staticDocs = new Map([
  ['/docs', ['docs/index.html', 'text/html; charset=utf-8']],
  ['/docs/style.css', ['docs/style.css', 'text/css; charset=utf-8']],
  ['/docs/agents.md', ['docs/agents.md', 'text/markdown; charset=utf-8']],
  ['/llms.txt', ['llms.txt', 'text/plain; charset=utf-8']],
]);

function escapeHtml(value) {
  const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return value.replace(/[&<>"']/g, character => entities[character]);
}

export async function documentation(path, origin) {
  const staticDoc = staticDocs.get(path);
  if (staticDoc) {
    const [file, type] = staticDoc;
    const body = await readFile(new URL(`../public/${file}`, import.meta.url), 'utf8');
    return { body: body.replaceAll('{{VERSION}}', escapeHtml(version)).replaceAll('{{ORIGIN}}', escapeHtml(origin)), type };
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
