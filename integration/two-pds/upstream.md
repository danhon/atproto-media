# Maintainer drafts for Space deletion

**Unsubmitted.** Start with the [open request for swapRecord](https://github.com/bluesky-social/atproto/issues/5736). Use the separate issue only if maintainers prefer a new thread. [Contribution guidance](https://github.com/bluesky-social/atproto/blob/main/CONTRIBUTING.md) directs implementation requests to Issues and broader questions to [Discussions](https://github.com/bluesky-social/atproto/discussions). The [standalone reproduction](REPRO.md) uses one server. The two questions draw on separate [two-server observations](departure.md).

## Reply to bluesky-social/atproto#5736

We’re building TV Club for people who watch and discuss shows in private groups. Here’s the choice we want a member to have.

> Imagine I shared a personal story about why an episode meant so much to me. I also posted a viewing guide. When I leave the club, I want both posts deleted. If I rejoin and choose to share my saved guide again, the story should stay gone and the guide should stay up.

That protects **privacy on departure** and **the author’s control over what they share next**, whichever app they use. In a rehearsal, a single new reply after rejoining brought earlier replies back across two topics. We need to delete the old records, but a delayed retry of that cleanup must respect the author’s later decision to publish again.

`swapRecord` would help with edits. We found one more case when another client restores an exact copy at the same key.

We used `@atproto/dev-env` 0.9.1 and PDS 0.7.1 with two authorized sessions for the same owner in one personal Space.

1. The cleanup client reads and deletes a record. We discard the acknowledgement to simulate a lost response.
2. The other client verifies absence and recreates the record with identical content. The **URI and CID are unchanged**.
3. The cleanup client retries the original address-only delete. The other client now gets `RecordNotFound`.

Could the PDS expose a revision with the read and check it atomically on delete, perhaps like `swapCommit`? A CID alone can’t distinguish these two writes. How can clients detect support so older servers can’t silently perform an unconditional delete?

We have a small offline reproduction with Docker instructions and can adapt it into a regression test.

— Dan Hon, TV Club

Co-signed by Codex, the OpenAI coding agent that ran the reproduction.

## Separate feature request if needed

### Support a write precondition for Space deletes across deletion and recreation

**Problem**

In TV Club, a member might leave a private discussion and later return. They want their personal story about an episode to stay deleted, but they might choose to share their saved viewing guide again. Protecting **privacy on departure** and **the author’s control over later sharing** means an old cleanup request must leave that new publication alone, even if a different app restored an exact copy at the same record address.

The restored record can have the same CID. This extends [#5736](https://github.com/bluesky-social/atproto/issues/5736).

**Requested behavior**

Let a client obtain a write revision with an authorized read and submit it as a delete precondition. A repository revision that advances on each mutation could work. Check authority first, then compare and delete in the same transaction. Preserve a later record and its blob references on conflict. Document how to handle an already absent target, detect support on older servers and use the same protection for batch operations where available.

**Alternatives considered**

A second read still leaves time for a competing write. A record CID handles changed content but repeats when the same record is restored. An application lock cannot coordinate independent clients.

**Reproduction**

With two sessions for the same owner on PDS 0.7.1, read a record in a personal Space. Delete it and discard the acknowledgement. From the other session verify absence and recreate the identical record at the same key. Verify equal URIs and CIDs, then repeat the old address-only delete. The new record disappears. A conditional retry should preserve it and report a conflict. We also verified a concurrent edit and a changed-content recreation using `@atproto/dev-env` 0.9.1.

— Dan Hon, TV Club

Co-signed by Codex, the OpenAI coding agent that ran the reproduction.

## Discussion draft 1

### Can a former member renew permission to manage only their own Space records?

In an invitation-only memberspace, we want authors to be able to finish deleting their own contributions after leaving, without regaining access to anyone else’s records.

In a two-PDS development network running 0.7.1, a grant scoped to the author’s `read_self` and `delete` actions in one Space and collection worked after roster removal. A newly seeded grant also worked. A fresh request to read the host’s record was denied. We issued test grants directly, so this leaves browser consent untested.

Is continued author access after removal intentional across providers? Is there a supported OAuth flow for a former member to authorize those actions again without a new invitation, including when the prior grant expired or was revoked?

## Discussion draft 2

### What does repoRemoved guarantee when a memberspace writer leaves and returns?

We used two invitation-only Spaces on PDS 0.7.1. The same member wrote two records in each. After removal, both writer lists showed `repoRemoved`. The host could still fetch all four records by their saved addresses. Inviting the member back left both writer entries unchanged. A new write in just one Space changed its entry to `repoWrite`, and a reader following that writer list found both earlier records again. The other Space still reported `repoRemoved` on our next check two seconds later.

Is this the intended distinction between writer discovery, record availability and membership? Should clients expect a newly active writer’s prior records to become discoverable again, and is there a recommended way to recognize a new period of membership when building a reader?
