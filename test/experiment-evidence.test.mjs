import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

function scratch(t) {
  const dir = mkdtempSync(join(tmpdir(), 'experiment-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('Groups expiry evidence reproduces both reports and distinguishes a missing credential', t => {
  const root = join(import.meta.dirname, '../integration/atmosphere-groups/credential-expiry');
  const archive = join(root, 'evidence/expiry-20261218T015130');
  const dir = scratch(t);
  for (const file of ['run.json', 'observations.jsonl']) {
    copyFileSync(join(archive, file), join(dir, file));
  }
  const args = [join(root, 'probe/summarize.mjs'), dir];
  execFileSync(process.execPath, args);
  for (const report of ['summary.json', 'summary.md']) {
    assert.ok(readFileSync(join(dir, report)).equals(readFileSync(join(archive, report))),
      `Generated ${report} differs from the archive`);
  }
  const rows = JSON.parse(readFileSync(join(dir, 'summary.json'), 'utf8'));
  const never = rows.filter(row => row.scenario === 'never');
  assert.ok(never.length);
  for (const row of never) {
    assert.equal(row.servedCount, 0);
    assert.match(row.firstRefusalAfterLastServed, /\(round start, no retained credential\)$/);
  }

  const run = JSON.parse(readFileSync(join(dir, 'run.json'), 'utf8'));
  run.events = run.events.filter(event => event.what !== 'observation ended');
  writeFileSync(join(dir, 'run.json'), JSON.stringify(run));
  const incomplete = spawnSync(process.execPath, args, { encoding: 'utf8' });
  assert.equal(incomplete.status, 1);
  assert.match(incomplete.stderr, /Incomplete observation window/);
});

test('CID-only control requires both specific replacement failures', t => {
  const script = join(import.meta.dirname, '../integration/two-pds/conditional-delete-pds/check-cid-control.sh');
  const log = join(scratch(t), 'mutant.log');
  function check(code, output) {
    writeFileSync(log, output);
    return spawnSync('sh', [script, String(code), log]).status;
  }
  // Synthetic extract from the labelled runner. Original archived logs predate the labels.
  const output = `ℹ fail 2
  AssertionError [ERR_ASSERTION]: cover: identical recreation after lost acknowledgement

  'ok' !== 'conflict'

  AssertionError [ERR_ASSERTION]: post: identical recreation after lost acknowledgement

  'ok' !== 'conflict'
`;
  assert.equal(check(1, output), 0);
  for (const code of [0, 125]) assert.equal(check(code, output), 1);
  for (const invalid of [
    output.replace('fail 2', 'fail 3'),
    output.replace('cover:', 'post:'),
    output.replace('post: identical recreation after lost acknowledgement', 'post: earlier failure'),
    output.replace("'ok'", "'timeout'") + "'ok' !== 'conflict'\n",
  ]) assert.equal(check(1, invalid), 1);
});
