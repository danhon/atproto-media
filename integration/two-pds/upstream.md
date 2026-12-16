# Maintainer drafts for Space deletion

**Unsubmitted.** Start with the [open request for swapRecord](https://github.com/bluesky-social/atproto/issues/5736). Use the separate issue only if maintainers prefer a new thread. [Contribution guidance](https://github.com/bluesky-social/atproto/blob/main/CONTRIBUTING.md) directs implementation requests to Issues and broader questions to [Discussions](https://github.com/bluesky-social/atproto/discussions). The [standalone reproduction](REPRO.md) uses one server. The two questions draw on separate [two-server observations](departure.md).

## Reply to bluesky-social/atproto#5736

I’d find `swapRecord` useful for Space deletes. We reproduced an additional case where the record CID stays the same across two distinct writes. Could the PDS also support a precondition tied to the write itself, such as an equivalent of `swapCommit`?

We used `@atproto/dev-env` 0.9.1 and PDS 0.7.1 with two authorized sessions for the same owner in one personal Space.

1. A cleanup client reads a record and deletes it. Discard the acknowledgement to simulate a lost response.
2. A second client confirms the record is absent, then recreates it at the same key with exactly the original content.
3. The cleanup client retries its original delete. The second client gets `RecordNotFound`. The recreated record had the **same URI and CID** as the first one.

A concurrent edit and a recreation with different content also disappeared. An unrelated control survived. These are ordinary address-only deletes. A CID check would catch the two changed-content cases, but it cannot distinguish the identical recreation.

Can a client obtain a revision tied to the observed record and have the PDS check it atomically on delete? How should clients detect support so an older server can’t silently perform an unconditional delete? I have a small offline reproduction and would be happy to adapt it into a regression test.

## Separate feature request if needed

### Support a write precondition for Space deletes across deletion and recreation

**Problem**

A cleanup job can delete a later write at the same Space record address. This matters when somebody restores a record after an earlier delete succeeded but its response was lost. The restored record may even have the same CID. This extends [#5736](https://github.com/bluesky-social/atproto/issues/5736).

**Requested behavior**

Let a client obtain a write revision with an authorized read and submit it as a delete precondition. A repository revision that advances on each mutation could work. Check authority first, then compare and delete in the same transaction. Preserve a later record and its blob references on conflict. Document how to handle an already absent target, detect support on older servers and use the same protection for batch operations where available.

**Alternatives considered**

A second read still leaves time for a competing write. A record CID handles changed content but repeats when the same record is restored. An application lock cannot coordinate independent clients.

**Reproduction**

With two sessions for the same owner on PDS 0.7.1, read a record in a personal Space. Delete it and discard the acknowledgement. From the other session verify absence and recreate the identical record at the same key. Verify equal URIs and CIDs, then repeat the old address-only delete. The new record disappears. A conditional retry should preserve it and report a conflict. We also verified a concurrent edit and a changed-content recreation using `@atproto/dev-env` 0.9.1.

## Discussion draft 1

### Can a former member renew permission to manage only their own Space records?

In an invitation-only memberspace, we want authors to be able to finish deleting their own contributions after leaving, without regaining access to anyone else’s records.

In a two-PDS development network running 0.7.1, a grant scoped to the author’s `read_self` and `delete` actions in one Space and collection worked after roster removal. A newly seeded grant also worked. A fresh request to read the host’s record was denied. We issued test grants directly, so this leaves browser consent untested.

Is continued author access after removal intentional across providers? Is there a supported OAuth flow for a former member to authorize those actions again without a new invitation, including when the prior grant expired or was revoked?

## Discussion draft 2

### What does repoRemoved guarantee when a memberspace writer leaves and returns?

We used two invitation-only Spaces on PDS 0.7.1. The same member wrote two records in each. After removal, both writer lists showed `repoRemoved`. The host could still fetch all four records by their saved addresses. Inviting the member back left both writer entries unchanged. A new write in just one Space changed its entry to `repoWrite`, and a reader following that writer list found both earlier records again. The other Space still reported `repoRemoved` on our next check two seconds later.

Is this the intended distinction between writer discovery, record availability and membership? Should clients expect a newly active writer’s prior records to become discoverable again, and is there a recommended way to recognize a new period of membership when building a reader?
