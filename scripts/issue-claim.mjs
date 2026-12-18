// A shared dispatch lock. GitHub holds the issue and the durable handoff.
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { homedir, hostname } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';

const usage = `Usage: node scripts/issue-claim.mjs
  list
  claim ISSUE COORDINATOR WORKER HOST "intended output"
  ack|not-started|finish|stopped ISSUE COORDINATOR CLAIM_ID`;

export function dispatch(db, [action, number, coordinator, ...args]) {
  db.exec(`PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS claims (
      issue INTEGER PRIMARY KEY, coordinator TEXT NOT NULL, worker TEXT NOT NULL,
      host TEXT NOT NULL, output TEXT NOT NULL, id TEXT UNIQUE NOT NULL,
      state TEXT DEFAULT 'pending', created TEXT DEFAULT CURRENT_TIMESTAMP
    ) STRICT`);
  if (action === 'list' && number === undefined) {
    return db.prepare('SELECT * FROM claims ORDER BY issue').all();
  }
  const issue = Number(number);
  const name = value => typeof value === 'string' && /^[\w.@:/-]{1,100}$/.test(value);
  if (!/^[1-9]\d*$/.test(number) || !Number.isSafeInteger(issue) || !name(coordinator)) {
    throw new Error(usage);
  }
  if (action === 'claim') {
    const [worker, host, output] = args;
    if (args.length !== 3 || !name(worker) || !name(host) || !output.trim() ||
        output.length > 240 || /[\r\n]/.test(output)) throw new Error(usage);
    const row = db.prepare(`INSERT INTO claims (issue, coordinator, worker, host, output, id)
      VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(issue) DO NOTHING RETURNING *`)
      .get(issue, coordinator, worker, host, output, randomUUID());
    if (!row) throw new Error(`#${issue} already claimed. Run list and contact the coordinator.`);
    return row;
  }

  if (!['ack', 'not-started', 'finish', 'stopped'].includes(action) || args.length !== 1) {
    throw new Error(usage);
  }
  const state = action === 'ack' || action === 'not-started' ? 'pending' : 'running';
  const change = action === 'ack' ? "UPDATE claims SET state = 'running'" : 'DELETE FROM claims';
  const row = db.prepare(`${change}
    WHERE issue = ? AND coordinator = ? AND id = ? AND state = ? RETURNING *`)
    .get(issue, coordinator, args[0], state);
  if (!row) throw new Error(`#${issue} claim changed or belongs to another coordinator. Run list.`);
  return action === 'ack' ? row : { issue, released: action };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let db;
  try {
    if (hostname().split('.')[0] !== 'ubuntuplex') {
      throw new Error('Run on ubuntuplex so both machines see the same claims.');
    }
    const dir = join(homedir(), '.local/state/atproto-media');
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    db = new DatabaseSync(join(dir, 'dispatch.sqlite'));
    console.log(JSON.stringify(dispatch(db, process.argv.slice(2)), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    db?.close();
  }
}
