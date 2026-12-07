import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import MarkdownIt from 'markdown-it';
import { docsNavigation, markdownPages } from '../src/docs-pages.mjs';

const markdown = new MarkdownIt({ html: false });
const escape = markdown.utils.escapeHtml;
const rawToPage = new Map(markdownPages.map(({ raw, path }) => [raw, path]));
const publicOrigin = 'https://media.experiments.verylittlegravitas.com';

function docsLink(href, raw) {
  if (href.startsWith('#')) return href;
  const target = new URL(href, publicOrigin + raw);
  if (target.origin !== publicOrigin) return href;
  if (href.startsWith(publicOrigin + '/') && !/^\/docs(?:\/|$)/.test(target.pathname)) return href;
  return (rawToPage.get(target.pathname) ?? target.pathname) + target.search + target.hash;
}

function headingId(title, used) {
  const base = title.toLowerCase().replace(/[^\p{Letter}\p{Number}]+/gu, '-').replace(/^-|-$/g, '') || 'section';
  let id = base;
  for (let index = 2; used.has(id); index++) id = `${base}-${index}`;
  used.add(id);
  return id;
}

function renderPage(page, source) {
  const body = source.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '').replaceAll(']({{ORIGIN}}/', '](/');
  const tokens = markdown.parse(body, {});
  const headings = new Set();
  const outline = [];
  let title = page.label;
  for (const [index, token] of tokens.entries()) {
    if (token.type === 'heading_open') {
      const heading = tokens[index + 1].children.map(child => child.content).join('');
      const id = headingId(heading, headings);
      token.attrSet('id', id);
      if (token.tag === 'h1') title = heading;
      if (token.tag === 'h2' || token.tag === 'h3') outline.push({ id, heading, level: token.tag });
    }
    for (const child of token.children ?? []) {
      if (child.type === 'link_open') child.attrSet('href', docsLink(child.attrGet('href'), page.raw));
    }
  }

  const contents = outline.length ? `<nav class="docs-outline" aria-label="On this page">
    <p>On this page</p>
    <ul>${outline.map(({ id, heading, level }) => `<li class="${level}"><a href="#${escape(id)}">${escape(heading)}</a></li>`).join('')}</ul>
  </nav>` : '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <link rel="canonical" href="{{ORIGIN}}${page.path}">
  <link rel="alternate" type="text/markdown" href="${page.raw}">
  <link rel="stylesheet" href="/docs/style.css">
  <title>${escape(title)} | Media Discussions</title>
</head>
<body class="docs-site">
  <a class="docs-skip" href="#main">Skip to content</a>
  <header class="docs-top">
    <div><a class="docs-wordmark" href="/docs">Media Discussions</a><span class="docs-version">{{VERSION}}</span>
      <a class="docs-source" href="https://github.com/danhon/atproto-media">GitHub</a></div>
  </header>
  <div class="docs-layout">
    ${docsNavigation(page.path)}
    ${contents}
    <main id="main" class="docs-content">
      <div class="docs-breadcrumb"><a href="/docs">Docs</a><span aria-hidden="true">/</span>${page.group}</div>
      <article class="docs-article">
        ${markdown.renderer.render(tokens, markdown.options, {})}
      </article>
      <footer class="docs-article-footer"><a href="${page.raw}">Raw Markdown</a><a href="https://github.com/danhon/atproto-media/edit/pilot/episode-directory/public${page.raw}">Edit on GitHub</a></footer>
    </main>
  </div>
</body>
</html>
`;
}

await Promise.all(markdownPages.map(async page => {
  const source = await readFile(new URL(`../public${page.raw}`, import.meta.url), 'utf8');
  const output = new URL(`../public/docs/.generated/${page.path.slice('/docs/'.length)}.html`, import.meta.url);
  await mkdir(dirname(fileURLToPath(output)), { recursive: true });
  await writeFile(output, renderPage(page, source));
}));
