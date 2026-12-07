// The container suppresses raw browser errors, including module paths and page contents.
// Persist a finite startup reason before importing any fixture dependencies.
import { writeFile } from 'node:fs/promises';

const mark = reason => writeFile('/tmp/passive-stage', reason, { mode: 0o600 });
await mark('fixture-import');
try {
  await import('../verify-tv-club-browser.mjs');
} catch (error) {
  const reasons = {
    ERR_MODULE_NOT_FOUND: 'fixture-module-missing', MODULE_NOT_FOUND: 'fixture-module-missing',
    ERR_DLOPEN_FAILED: 'fixture-native-library', ENOENT: 'fixture-data-missing',
    EACCES: 'fixture-permissions',
  };
  await mark(reasons[error.code] || 'fixture-import');
  throw error;
}
