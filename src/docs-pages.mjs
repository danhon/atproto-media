const navigation = [
  ['Start here', [
    ['/docs', 'Overview'],
    ['/docs/project-aims', 'Project aims'],
    ['/docs/reference', 'Lexicon reference'],
    ['/docs/examples', 'Client design examples'],
  ]],
  ['Media and discussion', [
    ['/docs/evolution', 'Evolution and migration'],
    ['/docs/television-evolution', 'Television evolution forecast'],
    ['/docs/episode-urls', 'Episode and TV club URLs'],
    ['/docs/events', 'Episode release events'],
    ['/docs/club', 'TV club and Spaces'],
    ['/docs/alpha', 'TV Club alpha guide'],
    ['/docs/patterns', 'TV Club pattern library'],
  ]],
  ['Implementation', [
    ['/docs/conformance/agents', 'Independent implementation'],
    ['/docs/conformance/research', 'Conformance coverage'],
    ['/docs/conformance/periodic-review', 'Periodic conformance review'],
    ['/docs/sdk/spec-and-roadmap', 'SDK specification and roadmap'],
    ['/docs/agents', 'Agent implementation guide'],
    ['/docs/skills/atproto-media/SKILL', 'Agent skill'],
  ]],
];

const existingPages = new Set(['/docs', '/docs/reference', '/docs/examples', '/docs/patterns']);
export const markdownPages = navigation.flatMap(([group, links]) => links
  .filter(([path]) => !existingPages.has(path))
  .map(([path, label]) => ({ path, raw: path + '.md', group, label })));

export function docsNavigation(current) {
  const groups = navigation.map(([group, links]) => `<div class="docs-nav-group">
    <p>${group}</p>
    <ul>${links.map(([path, label]) => `<li><a href="${path}"${current === path ? ' aria-current="page"' : ''}>${label}</a></li>`).join('')}</ul>
  </div>`).join('\n');
  return `<nav class="docs-sidebar" aria-label="Documentation">${groups}</nav>
<details class="docs-mobile-menu">
  <summary>Browse documentation</summary>
  <nav aria-label="Documentation">${groups}</nav>
</details>`;
}
