import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { generate, parse, walk } from 'css-tree';
import { href, skins } from '../contract.mjs';
import { samples } from '../checks/samples.mjs';
import { compile } from './policy.mjs';
import { startFixture } from './server.mjs';

test('all original studies compile and every selector is scoped, including media queries', () => {
  for (const skin of skins.slice(1)) {
    const source = readFileSync(new URL('../assets/' + skin + '.css', import.meta.url), 'utf8');
    const { css, error } = compile(source, skin);
    assert.equal(error, undefined, skin + ' ' + error);
    assert.doesNotMatch(css, /var\(/);
    walk(parse(css), { visit: 'Rule', enter(node) {
      for (const selector of node.prelude.children) {
        assert.ok(generate(selector).startsWith(':where([data-club][data-edition="' + skin + '"])')
          || generate(selector).startsWith('[data-club]:where([data-club][data-edition="' + skin + '"])'));
      }
    } });
    assert.equal(css.includes('/assets/stars.svg'), skin === 'orbit');
  }
});

test('unsupported selectors, nested values, declarations and budgets fail the entire sheet', () => {
  for (const sample of [
    ...Object.values(samples),
    'body, .letter { color:red }',
    '[data-club] + footer { margin:0 }',
    '.menu:has(a) { color:blue }',
    '.menu { color:blue!important }',
    'article { top:0; position:absolute }',
    '.letter::after { content:"Vote" }',
    '@media(print){article{color:red}}',
    '@media(max-width:730px){.letter{background: url(other.svg)}}',
    '.menu { background: radial-gradient(var(--unknown), red) }',
    '[data-club] { --ink:var(--ink) }',
    '[data-club] { --ink:red } .menu { color:var(--ink, blue) }',
    '[data-club] { --panel:url(other.svg) }',
    '[data-club] { --alloy:url(stars.svg) } .menu { border-image:var(--alloy) }',
    'article { grid-template-columns:repeat(10000,1fr) }',
    'article { transform:rotate(180deg) }',
    'article { color:red }'.repeat(500),
  ]) {
    const result = compile('.menu { color:red }\n' + sample, 'orbit');
    assert.equal(result.css, undefined, sample.slice(0, 60));
    assert.match(result.error, /^Line \d+\./);
  }
  assert.ok(compile('.menu { background:url(stars.svg) }', 'desk').error);
});

test('preview explains rejection and published fallback keeps its direct reply', async t => {
  const { origin, close } = await startFixture();
  t.after(close);
  for (const mode of ['preview', 'published']) {
    const response = await fetch(origin + href({ skin: 'desk', view: 'reply', scenario: 'overlay', mode }));
    const html = await response.text();
    assert.match(html, /data-skin="standard"/);
    assert.match(html, /Showing standard appearance/);
    assert.equal(html.includes('Line 1.'), mode === 'preview');
    assert.match(html, /data-control="reset" href="[^"]*standard=1#message-2"/);
    assert.doesNotMatch(html, /position: fixed|assets\/desk.css/);
  }
  const revoked = await fetch(origin + href({ skin: 'desk', state: 'revoked', view: 'reply' }));
  assert.doesNotMatch(await revoked.text(), /softserve|data-edition|assets\/desk/);
});

test('an accepted negative control is a visible test failure and the server stays up', async t => {
  const { origin, close } = await startFixture({ samples: { overlay: '.menu { color:red }' } });
  t.after(close);
  const response = await fetch(origin + href({ skin: 'desk', scenario: 'overlay' }));
  assert.match(await response.text(), /data-skin="unexpected-acceptance"/);
  assert.ok((await fetch(origin)).ok);
});
