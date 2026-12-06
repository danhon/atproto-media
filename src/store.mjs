import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export function openStore(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS kv (
      namespace TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL,
      expires INTEGER, PRIMARY KEY(namespace, key)
    );
  `);
  const read = db.prepare('SELECT value FROM kv WHERE namespace = ? AND key = ? AND (expires IS NULL OR expires > ?)');
  const write = db.prepare(`INSERT INTO kv VALUES (?, ?, ?, ?) ON CONFLICT(namespace, key)
    DO UPDATE SET value = excluded.value, expires = excluded.expires`);
  const insert = db.prepare('INSERT INTO kv VALUES (?, ?, ?, ?) ON CONFLICT(namespace, key) DO NOTHING');
  const updateRevision = db.prepare(`UPDATE kv SET value = ? WHERE namespace = ? AND key = ? AND expires IS NULL
    AND COALESCE(json_extract(value, '$.revision'), '') = ?`);
  const updateStatus = db.prepare(`UPDATE kv SET value = ?, expires = NULL WHERE namespace = ? AND key = ?
    AND (expires IS NULL OR expires > ?) AND json_extract(value, '$.status') = ?`);
  const remove = db.prepare('DELETE FROM kv WHERE namespace = ? AND key = ?');
  const prune = db.prepare('DELETE FROM kv WHERE expires <= ?');
  const list = db.prepare(`SELECT value FROM kv WHERE namespace = ?
    AND (expires IS NULL OR expires > ?) AND (? IS NULL OR json_extract(value, '$.status') = ?) ORDER BY rowid DESC LIMIT ?`);
  return {
    get(namespace, key) {
      const row = read.get(namespace, key, Date.now());
      return row ? JSON.parse(row.value) : undefined;
    },
    set(namespace, key, value, expires = null) {
      if (expires !== null) prune.run(Date.now());
      write.run(namespace, key, JSON.stringify(value), expires);
    },
    insert(namespace, key, value, expires = null) {
      if (expires !== null) prune.run(Date.now());
      return insert.run(namespace, key, JSON.stringify(value), expires).changes === 1;
    },
    setIfRevision(namespace, key, revision, value) {
      const encoded = JSON.stringify(value);
      if (revision === undefined) return insert.run(namespace, key, encoded, null).changes === 1;
      return updateRevision.run(encoded, namespace, key, revision).changes === 1;
    },
    setIfStatus(namespace, key, status, value) {
      return updateStatus.run(JSON.stringify(value), namespace, key, Date.now(), status).changes === 1;
    },
    delete(namespace, key) { remove.run(namespace, key); },
    list(namespace, limit = 50, status = null) { return list.all(namespace, Date.now(), status, status, limit).map(row => JSON.parse(row.value)); },
    close() { db.close(); },
  };
}
