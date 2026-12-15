import { existsSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { isStoreBusy, openStore } from './store.mjs';
import { nextHostRequest, retireHostRequest } from './host-waitlist.mjs';

process.umask(0o077);
if (!process.stdin.isTTY || !process.stdout.isTTY || !process.env.DB_PATH || !existsSync(process.env.DB_PATH)) {
  console.error('Use a private interactive terminal and set DB_PATH to the existing TV Club database.');
  process.exitCode = 1;
} else {
  let store;
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  try {
    store = openStore(process.env.DB_PATH);
    const request = nextHostRequest(store);
    if (request) {
      const answer = await prompt.question(`${new Date(request.requestedAt).toISOString()}  ${request.email}\n`
        + 'Type REMOVE to remove this address after handling it, or press Enter to leave it pending. ');
      if (answer === 'REMOVE') {
        process.stdout.write(retireHostRequest(store, request) ? 'Address removed.\n' : 'Request changed since you looked. Reopen the queue.\n');
      }
    } else {
      process.stdout.write('No pending host requests.\n');
    }
  } catch (error) {
    if (!isStoreBusy(error)) throw error;
    console.error('The waitlist is busy. Reopen the queue and check the request before retrying.');
    process.exitCode = 1;
  } finally {
    prompt.close();
    store?.close();
  }
}
