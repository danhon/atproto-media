import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';

const publicDirectory = fileURLToPath(new URL('../public/', import.meta.url));
const scripts = readdirSync(publicDirectory, { recursive: true, withFileTypes: true })
  .filter(entry => entry.isFile() && /\.(?:js|mjs)$/.test(entry.name))
  .map(entry => join(entry.parentPath, entry.name))
  .sort();

for (const filename of scripts) {
  if (filename.endsWith('.mjs')) execFileSync(process.execPath, ['--check', filename], { stdio: 'inherit' });
  else new Script(readFileSync(filename, 'utf8'), { filename });
}

console.log(`Checked ${scripts.length} browser scripts.`);
