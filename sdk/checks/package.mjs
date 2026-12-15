import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const cwd = await mkdtemp(join(tmpdir(), 'media-reader-'));
const run = (cmd, args, dir = cwd) => execFileSync(cmd, args, { cwd: dir, encoding: 'utf8', timeout: 90000 });
async function snapshot() {
  const dir = 'src/lexicons';
  const files = (await readdir(dir, { recursive: true })).filter(path => path.endsWith('.ts')).sort();
  return Promise.all(files.map(async path => [path, await readFile(join(dir, path), 'utf8')]));
}

try {
  run('npm', ['run', 'generate'], process.cwd());
  const before = await snapshot();
  await mkdir('dist', { recursive: true });
  await writeFile('dist/obsolete.js', '');
  await writeFile('schema/obsolete.json', '{}');
  const name = run('npm', ['pack', '--silent', '--pack-destination', cwd], process.cwd()).trim().split('\n').at(-1);
  assert.deepEqual(await snapshot(), before);
  assert.ok(!(await readdir('dist')).includes('obsolete.js'));
  assert.ok(!(await readdir('schema')).includes('obsolete.json'));
  await writeFile(join(cwd, 'package.json'), '{"private":true,"type":"module"}');
  run('npm', ['install', '--no-audit', '--no-fund', '--ignore-scripts', './' + name]);
  const imports = `
    import { createCatalogReader, createAppViewProvider, parseSubjectUri } from 'atproto-media-reader';
    import { episode } from 'atproto-media-reader/lexicons';
    const result = parseSubjectUri('at://did:web:catalog.example/' + episode.$nsid + '/KEY');
    if (result.status !== 'valid' || result.ref.rkey !== 'KEY') throw Error('Invalid parser');
    const reader = createCatalogReader({provider: createAppViewProvider({origin: 'https://app.example'})});
  `;
  await writeFile(join(cwd, 'consumer.ts'), imports);
  run(resolve('node_modules/.bin/tsc'), ['--module', 'NodeNext', '--target', 'ES2023', '--strict', '--skipLibCheck', 'consumer.ts']);
  run(process.execPath, ['consumer.js']);
  console.log('Repeatable generation, clean package install, TypeScript and Node import passed');
  const { outputFiles } = await build({
    stdin: { contents: imports + `
      globalThis.outcome = reader.resolveUrl('https://www.bbc.com/programmes/m001zpzs');
    `, resolveDir: cwd },
    platform: 'browser', bundle: true, write: false,
  });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const requests = [];
    await page.context().addCookies([{ name: 'fixture', value: 'test', url: 'https://app.example' }]);
    await page.route('**/*', async route => {
      const request = route.request();
      if (request.url() === 'https://app.example/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html>' });
      requests.push({ url: request.url(), headers: await request.allHeaders() });
      await route.fulfill({ status: 404, json: { status: 'unresolved' } });
    });
    await page.goto('https://app.example/');
    await page.addScriptTag({ content: outputFiles[0].text });
    const result = await page.evaluate(() => globalThis.outcome);
    assert.equal(result.status, 'unresolved');
    assert.equal(requests.length, 1);
    assert.equal(new URL(requests[0].url).pathname, '/api/resolve');
    assert.equal(requests[0].headers.cookie, undefined);
    assert.equal(requests[0].headers.authorization, undefined);
    console.log('Chromium import and anonymous AppView read passed');
  } finally { await browser.close(); }
} finally {
  await rm(cwd, { recursive: true, force: true });
}
