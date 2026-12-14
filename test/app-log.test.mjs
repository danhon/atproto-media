import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, readdir, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EventEmitter } from 'node:events';
import { Writable } from 'node:stream';
import { createAppLog } from '../src/app-log.mjs';
import { createRequestObserver } from '../src/runtime-log.mjs';

async function setup(t) {
  const dir = await mkdtemp(join(tmpdir(), 'tvclub-log-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'app.log');
  let text = '';
  const stdout = Object.assign(new EventEmitter(), { write(line) { text += line; return true; } });
  const lines = async () => (await readFile(file, 'utf8')).trim().split('\n');
  const rows = async () => (await lines()).map(line => JSON.parse(line));
  return { dir, file, stdout, text: () => text, lines, rows };
}

test('both outputs are built from the allowed event schema and trusted revision', async t => {
  const { file, stdout, text, lines, rows } = await setup(t);
  const log = createAppLog({ level: 'DEBUG', file, stdout, build: 'abcd123' });
  const sentinel = 'secret_fixture\nforged entry';
  log.emit('invite.confirm', { outcome: 'replayed', source: sentinel, msg: sentinel, ts: sentinel, token: sentinel });
  log.emit('oauth.transition', { stage: 'callback', flow: 'site', outcome: sentinel });
  log.emit(sentinel, {});
  log.emit('http.completed', { duration_ms: Infinity });
  log.emit('club.operation', { operation: 'read', get outcome() { throw new Error(sentinel); } });
  await log.close();
  const [row] = await rows();
  assert.deepEqual(Object.keys(row), ['ts', 'level', 'logger', 'build', 'msg', 'event', 'outcome']);
  assert.match(row.ts, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}[+-]\d\d:\d\d$/);
  assert.deepEqual(await lines(), [JSON.stringify(row)]);
  assert.equal(row.outcome, 'replayed');
  assert.equal(row.build, 'abcd123');
  assert.equal(text(), `${row.ts} abcd123 DEBUG tvclub.invite: ${row.msg}\n`);
  assert.doesNotMatch(JSON.stringify(row) + text(), /secret_fixture|forged entry/);
});

test('filtering and bounded repetition preserve meaningful level changes', async t => {
  const { file, stdout, rows, text } = await setup(t);
  let time = new Date();
  const log = createAppLog({ level: 'bad_fixture', build: 'unsafe_fixture', clock: () => time, file, stdout });
  assert.equal(log.level, 'INFO');
  const refresh = outcome => log.emit('catalog.refresh', { reader: 'events', outcome });
  refresh('ready');
  refresh('partial');
  refresh('partial');
  refresh('recovered');
  time = new Date(time.getTime() + 61_000);
  refresh('partial');
  await log.close();
  assert.deepEqual((await rows()).map(row => [row.level, row.outcome ?? row.event]), [
    ['WARNING', 'logging.invalid_level'], ['WARNING', 'partial'], ['INFO', 'recovered'],
    ['INFO', 'logging.suppressed'], ['WARNING', 'partial'],
  ]);
  assert.doesNotMatch(text(), /bad_fixture|unsafe_fixture/);
});

test('a busy debug stream is capped and the file survives console backpressure', async t => {
  const { file, stdout, rows } = await setup(t);
  stdout.writableNeedDrain = true;
  const log = createAppLog({ level: 'DEBUG', stdout, file });
  for (let i = 0; i < 900; i++) log.emit('invite.preview', { outcome: 'ready' });
  stdout.writableNeedDrain = false;
  await log.close();
  const written = await rows();
  assert.ok(written.length < 605);
  const resumed = written.filter(r => r.event === 'logging.file_resumed');
  assert.equal(resumed.length, 1);
  // 600 eligible DEBUG rows and a final suppression summary targeted the file.
  assert.equal(written.length - 1 + resumed[0].count, 601);
  assert.ok(written.some(r => r.event === 'invite.preview'));
});

test('repeated responses count once and quiet probes still record a recovery', async t => {
  const { file, stdout, rows } = await setup(t);
  const log = createAppLog({ file, stdout });
  const observer = createRequestObserver(log);
  function visit(status) {
    const res = Object.assign(new EventEmitter(), { headersSent: true, writableFinished: true, statusCode: status });
    observer.observe({ method: 'GET' }, res)('health');
    if (status === 503) log.emit('service.failed', { reason: 'request' });
    res.emit('finish');
  }
  for (let i = 0; i < 10; i++) visit(503);
  visit(200);
  visit(200);
  observer.close();
  await log.close();
  assert.deepEqual((await rows()).map(r => [r.event, r.kind ?? null, r.status ?? r.count]), [
    ['service.failed', null, undefined], ['http.completed', null, 503], ['http.recovered', null, 200],
    ['logging.errors_suppressed', 'response', 9], ['logging.errors_suppressed', 'service', 9],
  ]);
});

test('a late stdout failure after shutdown cannot become an unhandled error', async () => {
  let fail;
  const stdout = new Writable({ write(_chunk, _encoding, done) { fail = done; } });
  const closed = new Promise(resolve => stdout.once('close', resolve));
  const log = createAppLog({ stdout });
  log.emit('service.stopped');
  await log.close();
  fail(new Error('synthetic output failure'));
  await closed;
});

test('a writer restart rotates yesterday, preserves other files and expires old rotations', async t => {
  const { dir, file, stdout, rows } = await setup(t);
  await writeFile(file, 'yesterday\n');
  const yesterday = new Date(2026, 11, 4, 23, 59);
  await utimes(file, yesterday, yesterday);
  await writeFile(file + '.2025-12-03', 'expired\n');
  await writeFile(file + '.notes', 'leave alone\n');
  const log = createAppLog({ stdout, file, clock: () => new Date(2026, 11, 5, 0, 1) });
  const oldMask = process.umask(0o077);
  try {
    log.emit('service.started', { mode: 'demo', threshold: log.level });
    await log.close();
  } finally { process.umask(oldMask); }
  assert.deepEqual((await readdir(dir)).sort(), ['app.log', 'app.log.2026-12-04', 'app.log.notes']);
  assert.equal(await readFile(file + '.2026-12-04', 'utf8'), 'yesterday\n');
  assert.equal((await rows())[0].event, 'service.started');
  assert.equal((await stat(file)).mode & 0o777, 0o640);
});

test('an unavailable directory produces bounded safe diagnostics and later recovers', async t => {
  const { dir, stdout, text } = await setup(t);
  const missing = join(dir, 'sentinel_private_directory');
  const file = join(missing, 'app.log');
  let now = Date.now();
  const log = createAppLog({ level: 'DEBUG', stdout, file, clock: () => new Date(now) });
  log.emit('service.started', { mode: 'demo', threshold: 'DEBUG' });
  for (let n = 0; n < 100 && !text().includes('Structured log file unavailable'); n++) {
    await new Promise(resolve => setTimeout(resolve, 5));
  }
  assert.match(text(), /Structured log file unavailable/);
  log.emit('club.publish', { outcome: 'conflict' });
  await mkdir(missing);
  now += 61_000;
  log.emit('club.publish', { outcome: 'published' });
  await log.close();
  const recovered = (await readFile(file, 'utf8')).trim().split('\n').map(line => JSON.parse(line));
  assert.ok(recovered.some(row => row.event === 'logging.file_resumed' && row.count === 2));
  assert.equal(text().match(/Structured log file unavailable/g).length, 1);
  assert.doesNotMatch(text() + JSON.stringify(recovered), /sentinel_private_directory|ENOENT/);
});
