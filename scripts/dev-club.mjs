import { startTvClubFixture } from './tv-club-browser-fixture.mjs';

// The browser tests register teardown on the test context. Here the terminal owns the fixture.
const { origin, accounts } = await startTvClubFixture({
  after(close) {
    process.once('SIGINT', close);
    process.once('SIGTERM', close);
  },
}, { rehearseHosts: true });

console.log(`TV Club rehearsal   ${origin}/clubs/start
Create a club as    ${accounts.kai.handle} or ${accounts.rowan.handle}
Invite              ${accounts.sam.handle}
Use fictional accounts only. Ctrl+C clears all rehearsal data.`);
