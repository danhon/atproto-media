import { appendFile, open, readdir, rename, stat, unlink } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';

const fileMode = 0o640;
const queueLimit = 256;
const retryMs = 60_000;

function localDay(date) {
  return [String(date.getFullYear()), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

export function logTimestamp(date) {
  const offset = -date.getTimezoneOffset();
  const local = new Date(date.getTime() + offset * 60_000).toISOString().slice(0, -1);
  return local + (offset < 0 ? '-' : '+') + String(Math.floor(Math.abs(offset) / 60)).padStart(2, '0') + ':' + String(Math.abs(offset) % 60).padStart(2, '0');
}

// One writer per configured log path. Rotation, pruning and appends share one queue.
export function createFileSink(path, notify, clock) {
  const queue = [];
  const prefix = basename(path) + '.';
  let activeDay;
  let writing;
  let retryAfter = 0;
  let failed = false;
  let dropped = 0;

  async function prepare(day) {
    if (activeDay === day) return;
    const dir = dirname(path);
    if (!activeDay) {
      try { activeDay = localDay((await stat(path)).mtime); }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
    const files = await readdir(dir);
    if (activeDay && activeDay !== day) {
      const target = prefix + activeDay;
      let name = target;
      for (let suffix = 1; files.includes(name); suffix++) name = target + '.' + suffix;
      await rename(path, join(dir, name));
      files.push(name);
    }
    const limit = new Date(day + 'T12:00:00');
    limit.setDate(limit.getDate() - 30);
    const oldest = localDay(limit);
    for (const name of files) {
      if (!name.startsWith(prefix)) continue;
      const suffix = name.slice(prefix.length);
      if (/^\d{4}-\d\d-\d\d(?:\.\d+)?$/.test(suffix) && suffix.slice(0, 10) < oldest) {
        await unlink(join(dir, name));
      }
    }
    // The server's 0077 umask protects its other files. Only this collector input
    // needs to be group-readable, including after every midnight rotation.
    const handle = await open(path, 'a', fileMode);
    try { await handle.chmod(fileMode); }
    finally { await handle.close(); }
    activeDay = day;
  }

  async function drain() {
    while (queue.length) {
      const day = queue[0].day;
      const batch = [];
      while (queue[0]?.day === day) batch.push(queue.shift().line);
      try {
        await prepare(day);
        await appendFile(path, batch.join(''), { mode: fileMode });
      } catch {
        dropped += batch.length + queue.length;
        queue.length = 0;
        activeDay = undefined;
        retryAfter = clock().getTime() + retryMs;
        if (!failed) notify('logging.file_failed', {});
        failed = true;
        return;
      }
      if ((failed || dropped) && queue.length === 0) {
        const count = dropped;
        dropped = 0;
        failed = false;
        notify('logging.file_resumed', { count });
      }
    }
  }

  function schedule() {
    if (writing || !queue.length) return;
    writing = drain().finally(() => {
      writing = undefined;
      schedule();
    });
  }

  return {
    write(record) {
      if (clock().getTime() < retryAfter || queue.length >= queueLimit) { dropped++; return; }
      queue.push({ day: record.ts.slice(0, 10), line: JSON.stringify(record) + '\n' });
      schedule();
    },
    async close() { while (writing) await writing; },
  };
}
