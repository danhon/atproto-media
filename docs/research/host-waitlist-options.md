# Does TV Club need a new host waitlist?

14 December 2026 · Proposal for [#94](https://github.com/danhon/atproto-media/issues/94) · [Alpha launch](../../ROADMAP.md#neuromancer-alpha-launch)

**Implementation update.** The [operator guide](../PILOT.md#host-waitlist) now covers skipping, private lookup and configuring the public contact. Verify the mailbox and complete the intake checks before opening.

**Keep the existing form and private SQLite queue for the alpha.** Dan can rehearse them now. There’s no new subscription, service or data transfer to arrange. Spend the remaining effort on reviewing a second request while the first person is deciding, and on letting anyone withdraw.

## What we can reuse

The [form](../../src/club-home.mjs) takes one email address without an account. The [queue](../../src/host-waitlist.mjs) keeps the first request and gives retries the same receipt. Intake sends no mail, writes nothing to a personal data server and grants no hosting or membership rights. Invitations and shared replies keep their own destinations. [Existing tests](../../test/host-waitlist.test.mjs) cover concurrent retries, stale removals, expiry and database contention.

The original [review command](../../src/review-host-waitlist.mjs) assumed Dan could finish each request before seeing the next. If Alex was considering a place and Ren asked to leave, pressing Enter left Alex first on the next run. Removing Alex would discard an active request. The shared service catalog offers an operator digest, but I found no shared waitlist.

## Would an open-source library save work?

The app already uses Node’s built-in SQLite and interactive prompts. The [store](../../src/store.mjs) can look up one unexpired record by key. **Find** reuses the queue’s address validation and case-insensitive hash, returning only pending requests. **Skip** reads the next pending row in insertion order, keeping the position only for this terminal session. Restarting review shows the original oldest request. Neither action changes queue data.

| Candidate | What it offers | Fit for TV Club |
| --- | --- | --- |
| [Better Auth Waitlist](https://github.com/guilhermejansen/better-auth-waitlist) | A Node plugin for controlling registration through Better Auth, with SQLite support. | Would introduce another authentication framework. TV Club accepts interest before account creation and lets invited members bypass the queue. |
| [Inquirer password prompt](https://github.com/SBoudrias/Inquirer.js/blob/main/packages/password/README.md) | An embeddable prompt with masked input. | Useful if we want to hide the lookup text as Dan types. The review screen still displays a matching address, so it still needs a private terminal. Keep the current prompt for now. |
| [listmonk](https://listmonk.app/) | Open-source [double opt-in and unsubscribe](https://listmonk.app/docs/concepts/). | A separate [application and PostgreSQL database](https://listmonk.app/docs/installation/) to operate. Unsubscribing leaves a subscriber record. Consider it if hosts later request a newsletter. |

These comparisons use published documentation. We can do the remaining work with the dependencies we have.

## Rehearse both sides locally

After [development setup](../agents/setup.md), run `node scripts/rehearse-host-waitlist.mjs` on the computer with your browser and screen reader. The [rehearsal](../../scripts/rehearse-host-waitlist.mjs) uses fictional accounts, simulated provider consent and an in-memory queue. Only use made-up addresses. Leave the terminal open.

1. Open the first URL. Using a keyboard and screen reader, join as `alex@example.org` twice. Check the field label, privacy explanation, receipt and contact link. Repeat with `ren@example.org`.
2. In the terminal, type `REVIEW` and then `SKIP` on Alex. Expect Ren next. Press Enter to leave Ren pending. Use `FIND`, type Ren’s address, check the result and type `REMOVE`. Reopen `REVIEW`. Skipping Alex should now reach the end of the queue.
3. Open the printed host signup URL, choose **Create an Atmosphere account** and approve the fixture request. Morgan should see enrollment instructions. In the terminal, type `ENROLL` and enter Morgan’s printed DID. Follow **return to setup** in the same browser. Check that Morgan can now allow Space setup and Alex is still pending in `REVIEW`.
4. Press Enter at the main prompt to discard the rehearsal. Real mailbox delivery, deployed previews and proxy logs, and live provider consent still need [separate checks](../LIVE-ACCEPTANCE.md#before-host-intake-opens).

## How Dan could run it

1. **Before public intake**, verify the contact address on the form and receipt. Test removing Ren while Alex stays first, including after Ren’s original request expires and a new one arrives. Keep addresses out of arguments, logs and exports.
2. **Rehearse the [opening checks](../LIVE-ACCEPTANCE.md#before-opening-tv-club)** with fictional addresses on an isolated deployment. Check narrow and desktop screens, keyboard and screen reader access, identical receipts, logs, previews and a direct invitation to a reply. Enable `TV_CLUB_HOST_WAITLIST=1` only after the intake checks pass. Provider signup has its own [fresh-account rehearsal](../LIVE-ACCEPTANCE.md#create-an-account-from-a-tv-club-invitation).
3. **Review daily while open.** Start with a calendar reminder. If useful, add pending count and oldest age to the existing daily digest. Keep all identifiers out. When a place opens, confirm interest privately, share the plain `/clubs/start` link and follow the [host enrollment procedure](../PILOT.md#host-waitlist). Confirm the account DID separately. Remove handled or declined requests.
4. **Pause or close** by unsetting the flag. The limit of 30 attempts per minute per process is shared across visitors. If repeated busy responses crowd out applicants, pause intake and check aggregate response counts and database contention. Finish existing requests locally, even if a future tool takes new signups. Avoid moving addresses to a second service.

Removal drops the address and retains a private digest to suppress retries until 90 days from first receipt. [Expired rows](../../src/store.mjs) become unreadable through the queue immediately and are pruned on later expiring writes. Schedule a final cleanup if writes stop. Check retention separately for journals, backups and correspondence before promising permanent deletion.

**Dan’s decisions** are which mailbox to publish, how many places to offer at a time and how long to hold a place without a reply. Revisit a private dashboard if review routinely falls behind or another operator needs access without database privileges.
