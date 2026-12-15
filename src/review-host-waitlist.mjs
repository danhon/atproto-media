import { existsSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { pathToFileURL } from 'node:url';
import { isStoreBusy, openStore } from './store.mjs';
import { findHostRequest, nextHostRequest, retireHostRequest } from './host-waitlist.mjs';

export async function reviewHostWaitlist(store, question, find = false) {
  // SQLite can reuse a rowid after expiry. Skip only the requests we actually saw.
  const skippedIds = [];
  while (true) {
    const request = find
      ? findHostRequest(store, await question('Email address to find: '))
      : nextHostRequest(store, skippedIds);
    if (!request) {
      if (find) return 'No pending request for that address.';
      return skippedIds.length ? 'End of queue. Skipping leaves requests unchanged.' : 'No pending host requests.';
    }
    const choices = find ? 'Type REMOVE to remove this address'
      : 'Type SKIP for the next request, FIND to search, REMOVE to remove this address';
    const answer = await question(`${new Date(request.requestedAt).toISOString()}  ${request.email}\n`
      + choices + ', or press Enter to exit. ');
    if (answer === 'REMOVE') {
      return retireHostRequest(store, request) ? 'Address removed.' : 'Request changed since you looked. Reopen the queue.';
    }
    if (find) return 'Request left pending.';
    if (answer === 'FIND') find = true;
    else if (answer === 'SKIP') skippedIds.push(request.id);
    else return 'Request left pending.';
  }
}

async function main() {
  process.umask(0o077);
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 1 || args[0] !== '--find')) {
    console.error('Usage: node src/review-host-waitlist.mjs [--find]. Enter addresses only at the prompt.');
    process.exitCode = 1;
    return;
  }
  if (!process.stdin.isTTY || !process.stdout.isTTY || !process.env.DB_PATH || !existsSync(process.env.DB_PATH)) {
    console.error('Use a private interactive terminal and set DB_PATH to the existing TV Club database.');
    process.exitCode = 1;
    return;
  }
  let store;
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  try {
    store = openStore(process.env.DB_PATH);
    const result = await reviewHostWaitlist(store, message => prompt.question(message), args[0] === '--find');
    process.stdout.write(result + '\n');
  } catch (error) {
    if (!isStoreBusy(error)) throw error;
    console.error('The waitlist is busy. Reopen the queue and check the request before retrying.');
    process.exitCode = 1;
  } finally {
    prompt.close();
    store?.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
