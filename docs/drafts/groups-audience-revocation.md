# Can a Group verify a private Space’s audience and revoke access to just that Space?

*Draft for the Atmosphere Groups maintainers · 18 December 2026*

We’re building TV Club for friends who discuss a series as they watch it. Imagine a film society runs two clubs in one Group, each with its own Space. Kai organizes Friday Night without reading the discussion. Sam leaves Friday Night but stays in Sunday Matinee. Before Rae posts something personal, she asks Kai, **“Can Sam still read what I’m about to write?”**

Kai should be able to answer without joining the discussion or downloading a roster. We can stop showing Posts in TV Club immediately. Rae needs to know when other clients can no longer fetch them directly from her PDS. Copies already saved are outside that promise.

## What we observed

We used [group-host 0.15.0 at 538c4f5](https://github.com/bluesky-social/group-host/tree/538c4f5cf3e0977852679e29f6ca2b3e53e52b13), two disposable PDSes from `@atproto/dev-env` `0.0.0-spaces-alpha-20261124235736`, synthetic accounts and private Spaces with `org.atgrp.policy`. The design describes [per-account grants on moves](https://github.com/bluesky-social/group-host/blob/538c4f5cf3e0977852679e29f6ca2b3e53e52b13/docs/design/spaces.md#deciding-who-reads-and-writes) and [when credentials expire](https://github.com/bluesky-social/group-host/blob/538c4f5cf3e0977852679e29f6ca2b3e53e52b13/docs/design/spaces.md#giving-out-credentials). Could a private club opt into stronger guarantees?

**Who can get a fresh credential?** We set up two Spaces with identical role grants. In one, an administrator-approved app imported individual read grants via `importSpaceMeta` on the same host. A nonmember and a grantee who subsequently left the Group could each obtain a fresh credential and read the exact Post via `com.atproto.space.getRecord`. The host’s `org.atgrp.internal.listSpaceRecords` refused them. An outsider without a grant was refused on both routes.

Of the interfaces we tried, only `exportSpaceMeta` revealed the grants. An administrator and a Reader could inspect them. The Organizer without read access could not. Another app added a grant after a clean export of the control Space. Removing individual grants stopped fresh reads for the two grantees we rechecked. We didn’t test their retained credentials after removal.

**Who can keep reading?** In a separate role-only trial, two readers lost their last reading role but stayed in the Group. New `authorizeSpaceSync` requests and index reads failed from the first check. Credentials issued about seven seconds before removal, valid for 600 seconds, still fetched Posts written **22 seconds after removal** on both authors’ PDSes.

The last successful sampling round began 595.7 seconds after removal. The first refusals were `JwtExpired` in rounds starting at 601.4–601.5 seconds. Leaving the Group or being ejected yielded `CredentialRevoked` on the first retained read. A continuing Reader could renew. This was one timed run with password sessions and reachable PDSes. Round timestamps cannot establish exact cutoffs.

## Could we test two changes?

1. **Verify the audience without revealing it.** Could a host confirm that all personal read permissions come from specified roles and flag any outstanding access from older credentials? The Group’s own access is separate. Disallowing extra grants, including imports, would simplify verification but restrict migration. Alternatively, return a version covering all relevant permissions. Could the host and authors’ PDSes reject publication if that version changed since review?
2. **End access to one Space.** Could losing the last effective read permission through a role, policy or individual grant change trigger Space-specific revocation? If a separate grant still applies, can an authorized organizer tell that access continues? Notifications depend on delivery. Shorter lifetimes increase renewals. Checking with the host on every read adds latency and a dependency on its availability.

**What would let us tell Rae it’s safe to post?** In one test, a second client adds a grant after Kai’s check. Rae’s publication should pause for review. In another, Sam loses the last Friday permission while one PDS misses the notice. Sunday should keep working. Test old and new Friday Posts at both PDSes and through the index, with fresh and retained credentials. We’d show removal as pending until Sam can no longer fetch them. Can we establish a reliable deadline, including clock tolerance and failed delivery? Which guarantees belong in Groups and which require Spaces support?

This question concerns future reads. We’re discussing [conditional deletion of an author’s records](https://github.com/bluesky-social/atproto/issues/5736#issuecomment-7792944020) separately.
