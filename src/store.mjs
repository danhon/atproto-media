import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export function isStoreBusy(error) {
  return error?.code === 'ERR_SQLITE_ERROR' && (error.errcode & 255) === 5; // SQLITE_BUSY
}

export function openStore(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA busy_timeout = 250;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS kv (
      namespace TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL,
      expires INTEGER, PRIMARY KEY(namespace, key)
    );
    CREATE INDEX IF NOT EXISTS kv_by_expiry ON kv (expires) WHERE expires IS NOT NULL;
    CREATE TABLE IF NOT EXISTS club_alias (
      alias TEXT PRIMARY KEY NOT NULL, club TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS club_alias_by_club ON club_alias (club, alias);
  `);
  const read = db.prepare('SELECT value, expires FROM kv WHERE namespace = ? AND key = ? AND (expires IS NULL OR expires > ?)');
  const readTextField = db.prepare(`SELECT json_extract(value, ?) AS field FROM kv
    WHERE namespace = ? AND key = ? AND (expires IS NULL OR expires > ?) AND json_type(value, ?) = 'text'`);
  const write = db.prepare(`INSERT INTO kv VALUES (?, ?, ?, ?) ON CONFLICT(namespace, key)
    DO UPDATE SET value = excluded.value, expires = excluded.expires`);
  const insert = db.prepare('INSERT INTO kv VALUES (?, ?, ?, ?) ON CONFLICT(namespace, key) DO NOTHING');
  // Expiration makes a row absent to readers. Reinsert it at the end of the queue
  // while atomically retaining every live row, including a moderator's removal.
  const insertLive = db.prepare(`INSERT OR REPLACE INTO kv(namespace,key,value,expires)
    SELECT ?, ?, ?, ? WHERE NOT EXISTS (
      SELECT 1 FROM kv WHERE namespace = ? AND key = ? AND (expires IS NULL OR expires > ?)
    )`);
  const updateRevision = db.prepare(`UPDATE kv SET value = ? WHERE namespace = ? AND key = ? AND expires IS NULL
    AND COALESCE(json_extract(value, '$.revision'), '') = ?`);
  const updateStatus = db.prepare(`UPDATE kv SET value = ?, expires = NULL WHERE namespace = ? AND key = ?
    AND (expires IS NULL OR expires > ?) AND json_extract(value, '$.status') = ?`);
  const remove = db.prepare('DELETE FROM kv WHERE namespace = ? AND key = ?');
  const removeThreadLinks = db.prepare(`DELETE FROM kv WHERE namespace = 'club-thread-link'
    AND instr(json_extract(value, '$.uri'), ?) = 1`);
  const clearNamespace = db.prepare('DELETE FROM kv WHERE namespace = ?');
  const prune = db.prepare('DELETE FROM kv WHERE expires <= ?');
  const list = db.prepare(`SELECT value FROM kv WHERE namespace = ?
    AND (expires IS NULL OR expires > ?) AND (? IS NULL OR json_extract(value, '$.status') = ?) ORDER BY rowid DESC LIMIT ?`);
  const oldest = db.prepare(`SELECT value FROM kv WHERE namespace = ?
    AND (expires IS NULL OR expires > ?) AND json_extract(value, '$.status') = ?
    AND json_extract(value, '$.id') NOT IN (SELECT value FROM json_each(?))
    ORDER BY rowid LIMIT 1`);
  const owned = db.prepare(`SELECT value FROM kv WHERE namespace = ?
    AND (expires IS NULL OR expires > ?) AND json_extract(value, '$.status') = ?
    AND json_extract(value, '$.authority') = ? ORDER BY rowid DESC LIMIT ?`);
  const readAlias = db.prepare('SELECT club FROM club_alias WHERE alias = ?');
  const insertAlias = db.prepare('INSERT INTO club_alias VALUES (?, ?) ON CONFLICT(alias) DO NOTHING');
  const aliasesFor = db.prepare('SELECT alias FROM club_alias WHERE club = ? ORDER BY alias');
  return {
    get(namespace, key) {
      const row = read.get(namespace, key, Date.now());
      return row ? JSON.parse(row.value) : undefined;
    },
    getWithExpiry(namespace, key) {
      const row = read.get(namespace, key, Date.now());
      return row ? { value: JSON.parse(row.value), expires: row.expires } : undefined;
    },
    getTextField(namespace, key, field) {
      const jsonPath = `$.${field}`;
      return readTextField.get(jsonPath, namespace, key, Date.now(), jsonPath)?.field;
    },
    set(namespace, key, value, expires = null) {
      if (expires !== null) prune.run(Date.now());
      write.run(namespace, key, JSON.stringify(value), expires);
    },
    insert(namespace, key, value, expires = null) {
      if (expires !== null) prune.run(Date.now());
      return insertLive.run(namespace, key, JSON.stringify(value), expires, namespace, key, Date.now()).changes === 1;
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
    deleteClubThreadLinks(space, author) { removeThreadLinks.run(`${space}/${author}/`); },
    clearNamespace(namespace) { clearNamespace.run(namespace); },
    list(namespace, limit = 50, status = null) { return list.all(namespace, Date.now(), status, status, limit).map(row => JSON.parse(row.value)); },
    oldest(namespace, status, skippedIds = []) {
      const row = oldest.get(namespace, Date.now(), status, JSON.stringify(skippedIds));
      return row && JSON.parse(row.value);
    },
    listOwned(namespace, authority, status, limit) {
      return owned.all(namespace, Date.now(), status, authority, limit).map(row => JSON.parse(row.value));
    },
    clubForAlias(alias) { return readAlias.get(alias)?.club; },
    claimClubAlias(club, alias) {
      return insertAlias.run(alias, club).changes === 1 || readAlias.get(alias)?.club === club;
    },
    clubAliases(club) { return aliasesFor.all(club).map(row => row.alias); },
    transaction(write) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const result = write();
        db.exec('COMMIT');
        return result;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    close() { db.close(); },
  };
}
