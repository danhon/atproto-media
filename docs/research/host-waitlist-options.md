# Does TV Club need a new host waitlist?

14 December 2026 · Proposal for [#94](https://github.com/danhon/atproto-media/issues/94) · [Alpha launch](../../ROADMAP.md#neuromancer-alpha-launch)

**Keep the existing form and private SQLite queue for the alpha.** Dan can rehearse them now. There’s no new subscription, service or data transfer to arrange. Spend the remaining effort on reviewing a second request while the first person is deciding, and on letting anyone withdraw.

## What we can reuse

The [form](../../src/club-home.mjs) takes one email address without an account. The [queue](../../src/host-waitlist.mjs) keeps the first request and gives retries the same receipt. Intake sends no mail, writes nothing to a personal data server and grants no hosting or membership rights. Invitations and shared replies keep their own destinations. [Existing tests](../../test/host-waitlist.test.mjs) cover concurrent retries, stale removals, expiry and database contention.

The [review command](../../src/review-host-waitlist.mjs) assumes Dan can finish each request before seeing the next. If Alex is considering a place and Ren asks to withdraw, pressing Enter leaves Alex first on the next run. Removing Alex discards an active request. The shared service catalog offers an operator digest, but I found no shared waitlist.

## Would an open-source library save work?

The missing feature is choosing which pending request to review. The app already uses Node’s built-in SQLite and interactive prompts. The [store](../../src/store.mjs) can look up one unexpired record by key. Reuse the queue’s address validation and case-insensitive hash for that lookup, returning only pending requests. For **Skip**, read the next pending row in insertion order, keeping the position only for this terminal session. Restarting review should show the original oldest request. Neither action needs to change queue data.

| Candidate | What it offers | Fit for TV Club |
| --- | --- | --- |
| [Better Auth Waitlist](https://github.com/guilhermejansen/better-auth-waitlist) | A Node plugin for controlling registration through Better Auth, with SQLite support. | Would introduce another authentication framework. TV Club accepts interest before account creation and lets invited members bypass the queue. |
| [Inquirer password prompt](https://github.com/SBoudrias/Inquirer.js/blob/main/packages/password/README.md) | An embeddable prompt with masked input. | Useful if we want to hide the lookup text as Dan types. The review screen still displays a matching address, so it still needs a private terminal. Keep the current prompt for now. |
| [listmonk](https://listmonk.app/) | Open-source [double opt-in and unsubscribe](https://listmonk.app/docs/concepts/). | A separate [application and PostgreSQL database](https://listmonk.app/docs/installation/) to operate. Unsubscribing leaves a subscriber record. Consider it if hosts later request a newsletter. |

These comparisons use published documentation. We can do the remaining work with the dependencies we have.

## How Dan could run it

1. **Before public intake**, add a private way to skip a request for this review session and find a specific address through a terminal prompt. Keep addresses out of arguments, logs and exports. Publish a withdrawal contact on the form and receipt. Confirm control of the mailbox privately, then use the existing removal transaction, which checks the request ID and pending status again. Test withdrawing Ren while Alex stays first, including after Ren’s original request expires and a new one arrives.
2. **Rehearse the [opening checks](../LIVE-ACCEPTANCE.md#before-opening-tv-club)** with fictional addresses on an isolated deployment. Check narrow and desktop screens, keyboard and screen reader access, identical receipts, logs, previews and a direct invitation to a reply. Enable `TV_CLUB_HOST_WAITLIST=1` only after the intake checks pass. Provider signup has its own [fresh-account rehearsal](../LIVE-ACCEPTANCE.md#create-an-account-from-a-tv-club-invitation).
3. **Review daily while open.** Start with a calendar reminder. If useful, add pending count and oldest age to the existing daily digest. Keep all identifiers out. When a place opens, confirm interest privately, share the plain `/clubs/start` link and follow the [host enrollment procedure](../PILOT.md#host-waitlist). Confirm the account DID separately. Remove handled or declined requests.
4. **Pause or close** by unsetting the flag. The limit of 30 attempts per minute per process is shared across visitors. If repeated busy responses crowd out applicants, pause intake and check aggregate response counts and database contention. Finish existing requests locally, even if a future tool takes new signups. Avoid moving addresses to a second service.

Removal drops the address and retains a private digest to suppress retries until 90 days from first receipt. [Expired rows](../../src/store.mjs) become unreadable through the queue immediately and are pruned on later expiring writes. Schedule a final cleanup if writes stop. Check retention separately for journals, backups and correspondence before promising permanent deletion.

**Dan’s decisions** are which mailbox to publish, how many places to offer at a time and how long to hold a place without a reply. Revisit a private dashboard if review routinely falls behind or another operator needs access without database privileges.
