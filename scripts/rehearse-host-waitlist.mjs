import { createInterface } from 'node:readline';
import { reviewHostWaitlist } from '../src/review-host-waitlist.mjs';
import { startTvClubFixture } from './tv-club-browser-fixture.mjs';

let stop;
const { origin, store, accounts, enrollApplicant } = await startTvClubFixture({
  after(close) { stop = close; },
}, { rehearseHosts: true, clubHostWaitlist: true });

const terminal = createInterface({ input: process.stdin, output: process.stdout });
const lines = terminal[Symbol.asyncIterator]();
async function ask(message) {
  process.stdout.write(message);
  return (await lines.next()).value ?? '';
}

try {
  console.log(`TV Club waitlist rehearsal   ${origin}/
Use fictional addresses only. Nothing is emailed. Quitting clears all requests.
Host signup   ${origin}/clubs/start
Fictional applicant   ${accounts.morgan.handle}   ${accounts.morgan.did}`);
  while (true) {
    const command = await ask('REVIEW queue, FIND address, ENROLL applicant or Enter to quit. ');
    if (!command) break;
    if (command === 'REVIEW' || command === 'FIND') {
      console.log(await reviewHostWaitlist(store, ask, command === 'FIND'));
    } else if (command === 'ENROLL') {
      if (await ask('Confirm the fictional applicant’s DID. ') !== accounts.morgan.did) {
        console.log('DID did not match. No changes made.');
        continue;
      }
      enrollApplicant();
      console.log('Morgan can now return to setup. The queue is unchanged.');
    }
  }
} finally {
  terminal.close();
  await stop();
}
