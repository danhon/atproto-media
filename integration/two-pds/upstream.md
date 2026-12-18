# Space deletion correspondence

The [Groups and Spaces requirements](../../docs/drafts/groups-and-spaces-requirements.md) distinguish the posted request from subsequent experiments and open questions for maintainers.

Dan [posted the reply below on #5736](https://github.com/bluesky-social/atproto/issues/5736#issuecomment-7792944020) on December 16, 2026 (Pacific time). The separate feature request and two discussion questions remain drafts. Use the feature request only if maintainers prefer a new thread.

The [standalone reproduction](REPRO.md) uses one server. The two questions draw on separate [two-server observations](departure.md). [Contribution guidance](https://github.com/bluesky-social/atproto/blob/main/CONTRIBUTING.md) directs implementation requests to Issues and broader questions to [Discussions](https://github.com/bluesky-social/atproto/discussions).

## Reply to bluesky-social/atproto#5736

I’d support `swapRecord` for Space writes. For deletes, we found a case where two different writes have the same CID.

We’re building TV Club for private discussions about TV shows. Imagine this from a member’s perspective.

> I shared a personal story about an episode and posted a viewing guide. When I leave the club, I want both deleted. If I rejoin and share my saved guide again, I want the story to stay gone and the guide to stay up.

We want to protect **privacy on departure** and **the author’s control over later sharing** across apps. In a two-PDS test, removing a member hid their replies in TV Club, but the host could still fetch them by address. One new reply after rejoining brought earlier replies back across two topics. That’s why we need deletion, and why cleanup must respect the author’s later choices.

**What we reproduced**

We isolated the retry in one personal Space with two authorized sessions for the same owner (`@atproto/dev-env` 0.9.1, PDS 0.7.1).

1. One client reads and deletes a record. We discard the acknowledgement to simulate a lost response.
2. The other client verifies absence and restores the exact record at the same key. Both the URI and CID match the original.
3. The first client repeats the address-only delete. The other client gets `RecordNotFound`. An unrelated record survives.

We also tried an edit and a different replacement. Their CIDs changed, so `swapRecord` would catch both. The identical restoration is the gap.

**One possible implementation**

The [reference PDS](https://github.com/bluesky-social/atproto/blob/a0c2f47a56d4fb335e5f93a60a6cab85a19a0b7d/packages/pds/src/actor-store/space/transactor.ts#L220-L277) already stores `repoRev` on each record it writes. I’d start by exposing an opaque version for that specific write in authorized `getRecord` and `listRecords` results. It must change on recreation, including across imports or migration.

For example, a new `deleteRecordIfVersion` procedure could require the usual address plus `expectedVersion`. Authorize first. Inside the [delete transaction](https://github.com/bluesky-social/atproto/blob/a0c2f47a56d4fb335e5f93a60a6cab85a19a0b7d/packages/pds/src/api/com/atproto/space/deleteRecord.ts#L35-L53), return success if absent, return `InvalidSwap` if the version differs, and delete only on a match. On conflict, stop and reconcile. Retrying with a freshly fetched version could erase the author’s new choice.

**Tradeoffs**

- A separate procedure adds an endpoint, but an older server can’t silently ignore the condition on a method it doesn’t implement. If unsupported, leave deletion pending.
- Checking the whole Space repo’s revision would be simpler, but an unrelated post could block cleanup. A per-record version avoids those conflicts. It needs clear rules for restores and migrations.

Would the stored per-record revision work for that guarantee? We have a small offline Docker reproduction and can adapt it into a regression test.

— Dan Hon, @danhon.com

Co-signed by Codex, the OpenAI coding agent that ran the reproduction.

## Separate feature request if needed

### Support a write precondition for Space deletes across deletion and recreation

**Problem**

In TV Club, a member might leave a private discussion and later return. They want their personal story about an episode to stay deleted, but they might choose to share their saved viewing guide again. Protecting **privacy on departure** and **the author’s control over later sharing** means an old cleanup request must leave that new publication alone, even if a different app restored an exact copy at the same record address.

The restored record can have the same CID. This extends [#5736](https://github.com/bluesky-social/atproto/issues/5736).

**Requested behavior**

Return an opaque write version with authorized Space record reads and listings. The reference PDS stores a `repoRev` on each written record. Verify whether it can distinguish recreation across imports and migration. A new conditional delete could require the usual address plus `expectedVersion`. Authorize first, then check the version and delete in one transaction. Treat absence as success and preserve a mismatched record and its blob references on conflict. Apply the same protection to batch deletes where supported.

**Alternatives considered**

A CID check catches changed content but misses identical recreation. A second read leaves time for another write. A whole-repository check is simpler but makes unrelated writes conflict. A per-record version avoids those conflicts and requires clear rules for restores and migrations. A new procedure adds an endpoint but prevents older servers from silently ignoring an optional condition. Clients should leave cleanup pending if unsupported and reconcile conflicts without adopting a newer version automatically.

**Reproduction**

With two sessions for the same owner on PDS 0.7.1, read a record in a personal Space. Delete it and discard the acknowledgement. From the other session verify absence and recreate the identical record at the same key. Verify equal URIs and CIDs, then repeat the old address-only delete. The new record disappears. A conditional retry should preserve it and report a conflict. We also verified a concurrent edit and a changed-content recreation using `@atproto/dev-env` 0.9.1.

— Dan Hon, @danhon.com

Co-signed by Codex, the OpenAI coding agent that ran the reproduction.

## Discussion draft 1

### Can a former member renew permission to manage only their own Space records?

In an invitation-only memberspace, we want authors to be able to finish deleting their own contributions after leaving, without regaining access to anyone else’s records.

In a two-PDS development network running 0.7.1, a grant scoped to the author’s `read_self` and `delete` actions in one Space and collection worked after roster removal. We then [tested browser consent](https://github.com/danhon/atproto-media/blob/main/integration/two-pds/cleanup-consent.md) with a disposable public client. We refreshed the grant after removal, revoked it and obtained fresh approval in a separate browser context without rejoining. The author could list their own Reply. Reading the host’s Post was denied. This run did not attempt deletion.

Is continued author access after removal intentional across providers? Is there a supported OAuth flow for a former member to authorize those actions again without a new invitation, including when the prior grant expired or was revoked?

## Discussion draft 2

### What does repoRemoved guarantee when a memberspace writer leaves and returns?

We used two invitation-only Spaces on PDS 0.7.1. The same member wrote two records in each. After removal, both writer lists showed `repoRemoved`. The host could still fetch all four records by their saved addresses. Inviting the member back left both writer entries unchanged. A new write in just one Space changed its entry to `repoWrite`, and a reader following that writer list found both earlier records again. The other Space still reported `repoRemoved` on our next check two seconds later.

Is this the intended distinction between writer discovery, record availability and membership? Should clients expect a newly active writer’s prior records to become discoverable again, and is there a recommended way to recognize a new period of membership when building a reader?
