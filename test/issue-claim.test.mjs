import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { dispatch } from '../scripts/issue-claim.mjs';

test('dispatch ownership survives a second session and a delayed acknowledgement', t => {
  const dir = mkdtempSync(join(tmpdir(), 'dispatch-'));
  const file = join(dir, 'dispatch.sqlite');
  const a = new DatabaseSync(file);
  const b = new DatabaseSync(file);
  t.after(() => {
    a.close();
    b.close();
    rmSync(dir, { recursive: true, force: true });
  });

  const claim = ['claim', '141', 'rowan', 'reader', 'server', 'expiry report'];
  const pending = dispatch(a, claim);
  assert.equal(pending.state, 'pending');
  assert.throws(() => dispatch(b, ['claim', '141', 'kai', ...claim.slice(3)]), /already claimed/);
  assert.deepEqual(dispatch(b, ['list']), [pending]);
  assert.throws(() => dispatch(b, ['not-started', '141', 'kai', pending.id]), /another coordinator/);
  assert.throws(() => dispatch(a, ['finish', '141', 'rowan', pending.id]), /changed/);
  dispatch(a, ['not-started', '141', 'rowan', pending.id]);

  const next = dispatch(b, claim);
  assert.throws(() => dispatch(a, ['ack', '141', 'rowan', pending.id]), /changed/);
  const ref = ['141', 'rowan', next.id];
  assert.equal(dispatch(b, ['ack', ...ref]).state, 'running');
  assert.throws(() => dispatch(a, ['not-started', ...ref]), /changed/);
  assert.throws(() => dispatch(a, claim), /already claimed/);
  const other = dispatch(a, ['claim', '137', ...claim.slice(2)]);
  dispatch(b, ['finish', ...ref]);
  assert.deepEqual(dispatch(a, ['list']), [other]);
  dispatch(a, ['ack', '137', 'rowan', other.id]);
  dispatch(a, ['stopped', '137', 'rowan', other.id]);
  assert.deepEqual(dispatch(b, ['list']), []);
});

test('reject ambiguous issue numbers and missing output before claiming', () => {
  const db = new DatabaseSync(':memory:');
  try {
    for (const number of ['0', '0141', '1.5', '9007199254740992']) {
      assert.throws(() => dispatch(db, ['claim', number, 'rae', 'sam', 'server', 'report']), /Usage/);
    }
    assert.throws(() => dispatch(db, ['claim', '1', 'rae', 'sam', 'server', ' ']), /Usage/);
    assert.deepEqual(dispatch(db, ['list']), []);
  } finally {
    db.close();
  }
});
