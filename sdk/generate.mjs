import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { cidForLex } from '@atproto/lex-cbor';
import assert from 'node:assert/strict';

const manifest = {};
assert.equal(process.cwd(), import.meta.dirname, 'Run generation from the SDK directory');
for (const dir of ['schema', 'dist']) await rm(dir, { recursive: true, force: true });
await mkdir('schema', { recursive: true });
await copyFile('../LICENSE', 'LICENSE');
for (const name of ['series', 'season', 'episode', 'mapping']) {
  const input = await readFile(`../lexicons/${name}.json`, 'utf8');
  const schema = JSON.parse(input);
  assert.equal(schema.id, 'com.verylittlegravitas.media.' + name);
  manifest[schema.id] = { file: `schema/${name}.json`, cid: String(await cidForLex(schema)) };
  await writeFile(manifest[schema.id].file, input);
}
if (process.argv.includes('--update')) {
  await writeFile('lexicons.json', JSON.stringify(manifest, null, 2) + '\n');
} else {
  assert.deepEqual(manifest, JSON.parse(await readFile('lexicons.json', 'utf8')),
    'Review the Lexicon changes before running node generate.mjs --update');
}
