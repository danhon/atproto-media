# What removal means for TV Club

**Removal blocked the next TV Club read. Another client retained read access for about 10 minutes and 4 seconds, including access to a post written after removal.** Those were new reads from the host's PDS. Clearing a browser cache would not stop them.

## Implications for the alpha

Keep the [per-request membership check](../../src/club-space.mjs) on discussion reads and writes, including when someone submits a form opened earlier. Treat an unavailable roster as a reason to withhold private data. Keep private responses [out of shared caches](../../src/server.mjs) and the [offline page](../../public/tvclub-worker.js). A signed-in browser session alone cannot vouch for current membership.

Before opening the alpha, explain the limit in the [host guide](../../public/docs/club.md#host-setup) and the [removal confirmation](../../copy/en/messages.json). Suggested wording follows.

> Removed from the club. TV Club checks membership on each new request. Other apps may still see new posts for a short time. Anything already saved can remain.

Check the removed member's next page load and attempt to reply in the [two-club rehearsal](../../docs/launch.md#rehearse-with-two-clubs), then repeat with [live providers](../../docs/LIVE-ACCEPTANCE.md). For a safety-sensitive removal, pause sensitive discussion in that Space. Use a separate channel or a new invitation-only Space with a verified roster if the conversation cannot wait. Do not promise a universal countdown, immediate erasure or cancellation of requests already under way.

## What was measured

On December 15, 2026, the [wall-clock run](README.md#measure-how-long-a-removed-member-can-still-read) used synthetic accounts on two isolated instances of `@atproto/pds` 0.7.1. The club authority hosted the private post. The member's other PDS supplied the delegation. The test reused the member's OAuth session, with two Space credentials issued 15 seconds apart. No clocks were advanced.

Time zero is the successful response to `removeMembers`. By **+115 ms**, the authority's roster omitted the member, TV Club's `club.read` returned `invitation` without posts, and a fresh credential exchange returned `SpaceNotFound`. This measures the app's Space service and provider, excluding browser rendering and network travel to a live provider.

The authority then wrote another private post. Both credentials read both posts by **+590 ms**. The harness supplied the new post's record key from the successful write. That establishes access by known address. The test did not attempt to discover the new post through listing, notifications or indexing. A separate quick run confirmed that anonymous public repository reads and listings did not expose a post created after removal.

All times below are seconds after removal except the credential age. The age uses the credential's whole-second issuance timestamp, so it includes rounding down to that second. The ranges start when the last successful request began and end when the first failed read finished, including any SDK retry.

| Age at removal | SDK renewal denied | Signed expiry | Predicted cutoff with clock allowance | PDS rejected original credential |
| ---: | ---: | ---: | ---: | ---: |
| 0.634 | 538.867–539.510 | 599.366 | 604.366 | **604.208–604.499** |
| 15.634 | 523.867–524.490 | 584.366 | 589.366 | **589.286–589.553** |

The cutoff moved with issuance time. Both windows include the predicted instant and are under 300 ms wide. The younger credential had nearly its entire lifetime left. Removal did not start a new ten-minute period.

The [probe](timing.mjs) checked the same root before removal, immediately afterward, after the SDK refused renewal and around expiry. Each successful read required a network request to the host, the same credential, a new challenge and a [verified response](https://github.com/bluesky-social/atproto/blob/@atproto/lex-space@0.1.0/packages/lex/lex-space/src/space-reader.ts#L650-L658). The probe also read the later post near expiry. Both credentials eventually received HTTP 401 `JwtExpired` on both records. The authority could still read both, while TV Club and a fresh exchange continued to deny the removed member. This rules out a stale cached page, record deletion or a server outage as explanations for the observed timing.

## Why the checks differ

1. **TV Club** uses the authority's roster to decide whether to serve a request. A fresh delegation also needs the [authority's approval](https://github.com/bluesky-social/atproto/blob/@atproto/pds@0.7.1/packages/pds/src/space-policy/manager.ts#L240-L249). The authority hides an inaccessible Space behind `SpaceNotFound`.
2. **A reused SDK client** tries to [renew one minute early](https://github.com/bluesky-social/atproto/blob/@atproto/lex-space@0.1.0/packages/lex/lex-space/src/space-credential.ts#L43-L53). A denied renewal tells us when that client stopped reading. The test separately presents the original credential to measure when the server stops accepting it.
3. **The repository PDS** verifies the [credential, signature and explicit revocation status](https://github.com/bluesky-social/atproto/blob/@atproto/pds@0.7.1/packages/pds/src/auth-verifier.ts#L421-L461). This issuer uses a [600-second lifetime](https://github.com/bluesky-social/atproto/blob/@atproto/space@0.1.1/packages/space/src/credential.ts#L32-L42) and the verifier [allows five seconds for clock skew](https://github.com/bluesky-social/atproto/blob/@atproto/space@0.1.1/packages/space/src/credential.ts#L287-L300). The [Spaces proposal](https://github.com/bluesky-social/proposals/blob/main/0016-permissioned-data/README.md#credential-expiration-and-revocation) also describes optional early revocation notices. This [roster removal](https://github.com/bluesky-social/atproto/blob/@atproto/pds@0.7.1/packages/pds/src/api/com/atproto/memberspace/removeMembers.ts#L34-L52) did not cause an early cutoff here.

These observations cover reads of the authority's records. Repeat with the actual providers, a second independent client, another author's repository and a warm session. Check fresh reads, replies, open tabs and already delivered content separately. Provider lifetimes, clock differences, revocation notices, indexing delays and client behavior can change what a removed member sees. The test makes no claim about writes through a different app.
