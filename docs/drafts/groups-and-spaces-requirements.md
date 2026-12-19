# Private clubs across Groups and Spaces

TV Club · Requirements for maintainer discussion · 18 December 2026 · Draft

**Can an independent reader tell the difference between someone who stopped posting, someone who left, and someone who came back?** We need to preserve earlier contributions in the first case, remove them in the second and protect the author's new work in the third.

Sam posts a viewing guide in a private club. When Sam becomes a Reader, friends should still see it. When Sam leaves that club, TV Club should hide it and finish deleting Sam's contributions with Sam's permission. Sam stays in the wider Group and another club. If Sam later rejoins and shares the identical guide again, an old cleanup request must spare it.

An Atmosphere Group can run several clubs. Each has its own Space. The Group host decides who can participate and stores shared records such as the schedule. Each author writes Posts to their own personal data server (PDS). A second reader may know only the Space address and have its own authorization.

### Decisions we need, in order

| Owner | Question | What depends on it |
| --- | --- | --- |
| Spaces and Group host | Can both enforce the version reviewed when changing a record? | Assigning the first organizer, editing shared records and safely retrying deletion. |
| Groups | Can a client verify the effective audience, leave one club and know when access ends? | Admitting people to a private discussion and explaining removal accurately. |
| Groups and Spaces | Can a reader verify which writes the authority accepted during one continuous period of access? | Keeping earlier Posts after a downgrade and excluding them after departure, even across an outage. |
| Spaces and author PDS | Can a former member renew narrow cleanup permission and verify the result? | Completing departure without rejoining or endangering later work. |

**Scope.** [Issue #5736](https://github.com/bluesky-social/atproto/issues/5736) already covers conditional Space writes. [Dan Hon's reply](https://github.com/bluesky-social/atproto/issues/5736#issuecomment-7792944020) adds identical recreation. Keep that discussion focused on write conditions. We would welcome pointers to existing guarantees for the other questions before proposing new interfaces. Deletion on departure and a pause on rejoining are TV Club policies that a community could choose.

## 1. Apply only the change someone reviewed

**For Spaces and Group host maintainers.** Can the same conditional write contract cover a membership in the Group's members Space, a Group-authored Topic or cover in a discussion Space, and a Post at its author's PDS?

### Already raised on #5736

The issue proposes `swapRecord` on `com.atproto.space.putRecord` and `deleteRecord`. Comparing the content identifier (CID) catches changed content. Dan's [posted reproduction and proposal](https://github.com/bluesky-social/atproto/issues/5736#issuecomment-7792944020) also covers a lost delete response followed by an identical restoration. The key and CID repeat. A delayed retry can erase the new write.

### What we tested after the reply

In a [disposable patch to PDS 0.7.1](../../integration/two-pds/conditional-delete-pds/README.md), authorized reads and listings return an opaque version based on the record's stored `repoRev`. The prototype requires `expectedVersion` on a separate `deleteRecordIfVersion` procedure and checks it inside the delete transaction. The batch form rejects the whole batch on a conflict. Checking a whole repository revision instead would also conflict on unrelated Posts.

All 12 patched tests passed for covers and Posts. The replacement survived all 60 concurrent trials. A deliberately weakened CID-only implementation failed both identical-recreation checks after a discarded acknowledgement. The four baseline checks passed on the unmodified PDS, including the client's refusal to attempt cleanup without a version.

The [TypeScript port and reproduction steps](../../integration/two-pds/conditional-delete-source/README.md) target the source for the same PDS release. The port checks the version in the delete statement itself. Its guarantee depends on continuous repository history.

**How should a provider advertise support?** The older server could forward an unknown method to an AppView. An error status cannot identify support reliably. A client should learn the contract before sending private addresses. A read version alone cannot prove that the server will enforce it.

**How should versions survive migration?** In-place writes were distinguishable. We have no guarantee against reuse after import, restore or a move between hosts. Could the provider preserve an identity for each write or reliably invalidate old conditions across those transitions? The patch exercises deletion only. Conditional updates and production qualification remain open.

### What the Groups run adds

The reference app stopped at the first organizer assignment. Two organizers could read the same membership and overwrite one another's role changes. Reading back the second write would still show exactly what its sender intended.

Checking the actor already worked in a [separate browser trial](../research/atmosphere-groups-browser.md). Two approvals identified different people via the host's [`member` field](https://github.com/bluesky-social/group-host/blob/538c4f5cf3e0977852679e29f6ca2b3e53e52b13/crates/group-host/src/oauth.rs#L491-L504). Kai could still edit after Rowan disconnected. Demotion before dispatch stopped the next edit. Can clients rely on that identity through renewal as well as current authority at commit?

On the tested builds, we supplied a deliberately wrong `swapRecord`. Membership and personal Space updates succeeded, as did Group Topic updates and deletes. Personal Space deletes also succeeded with mismatched `swapRecord` or `swapCommit`. These were undeclared inputs. A successful response cannot establish support. The PDS operation log distinguished two identical writes by revision. We could not enforce that distinction during deletion.

### Regression cases

1. **Concurrent organizers.** Two clients read one membership. One adds an unrelated role. Reject the stale second update atomically, retain the first change and require renewed review. Also reject an actor demoted before commit. For creation, preserve the observed `RecordAlreadyExists` refusal on occupied role and Topic keys.
2. **Delayed delete.** Authorize before revealing existence or conflict. Match the Space, owner, collection, key and original version in the write transaction. Delete a match. Preserve a replacement and its blob references on conflict. Repeat with identical bytes, before the first attempt and after a lost response.
3. **Compatibility.** Require the same protection for batches. If unsupported, send no unconditional fallback. An absent target may return idempotent success. That alone cannot confirm the outcome of an earlier attempt.

## 2. Determine who can still read a club

**For Groups maintainers.** Which authorized check covers every route to personal access, and what can the host guarantee to a club after a role change? See the [draft discussion on audience verification and revocation](groups-audience-revocation.md).

### Effective audience

The [two-PDS audience trial](../../integration/atmosphere-groups/credential-expiry/EVIDENCE.md#who-reads-after-the-import) confirmed that an explicit individual grant can authorize a direct read even when the host index refuses it. This included a person who never joined the Group and one who obtained a fresh credential after leaving. People without grants remained excluded. An administrator approved the import. These were valid permissions beyond the intended club roles.

Of the interfaces tested, only `exportSpaceMeta` revealed the individual grants. An administrator and an authorized Reader could inspect them. An Organizer outside the discussion could not. Another app added a grant after a clean check. Reimporting an empty list stopped fresh reads by the tested grantees. Previously issued credentials after that reimport remain untested.

Could the host attest that a specified policy accounts for all effective permissions without granting the Organizer access to Posts or exporting the roster? Can it reject a sensitive operation if that answer changed since review? Until TV Club can verify the audience, it must refuse setup or disclosure. A clean export is a snapshot.

### Ending access

The reference reader still had access after 20 seconds. A [separate timed trial](../../integration/atmosphere-groups/credential-expiry/EVIDENCE.md#part-1-credential-expiry) followed two people who lost their final reading role but stayed in the Group. The host issued 600-second credentials roughly seven seconds before the change. Both PDSes stayed reachable.

The archived times are **sampling round starts** after the change. Each round made several requests in sequence. They establish continued access to new Posts for nearly ten minutes, with no precise cutoff.

| Route after role loss | Last successful round | First round with refusal |
| --- | --- | --- |
| New credential or host index | Before removal | First check after removal |
| Already-open library reader | 529 s | 533.1 s at renewal |
| Retained credential at either author's PDS | 595.7 s, including Posts written after removal | 601.4–601.5 s with an expiry error |

In the role-only control, leaving the whole Group or being ejected stopped even retained reads by the first check. This would also remove Sam from unrelated clubs. The [host design](https://github.com/bluesky-social/group-host/blob/538c4f5cf3e0977852679e29f6ca2b3e53e52b13/docs/design/spaces.md#giving-out-credentials) describes best-effort notices to remote writers. These timings describe one run with synthetic password sessions.

Can loss of the last effective club permission trigger Space-specific revocation? Please specify bounds for role, policy and individual grant changes, including clock allowance and failed notifications. Shorter credentials cost more renewals. Revocation messages depend on delivery. Previously saved copies remain outside either guarantee.

### Leaving one club

Sam's attempt to rewrite their own membership returned 403. An organizer could remove the role. With TV Club offline, another client restored it during cleanup and Sam could read again.

Can a member relinquish just this club's participation without general role-edit powers? Could a club opt into a temporary hold on all paths that restore access? Test direct grants and role changes from a second client, preserve unrelated memberships, and allow a fresh invitation after verified completion. Specify who can resolve a stuck hold when the author or PDS is unavailable. A local block protects only TV Club.

## 3. Connect an accepted Post to a period of access

**For Groups and Spaces together.** A safe delete identifies a particular write. We also need evidence that the write belongs to the membership being closed. A client may have been offline throughout the change.

### Two histories with the same final roles

We kept both people in the Group, changed their club roles twice and restored each to Reader. An observer checked the intervening roles and tried fresh reads.

| During the change | By address and host index | Later administrator view |
| --- | --- | --- |
| Reader plus Organizer | Both served | Two updates, intermediate roles absent |
| Organizer only | Both refused | Two updates, intermediate roles absent |

We followed every `listRepoOps` cursor at a stable head. The operations had distinct identifiers and linked CIDs. The [host's own test](https://github.com/bluesky-social/group-host/blob/538c4f5cf3e0977852679e29f6ca2b3e53e52b13/crates/group-host/tests/spaces.rs#L567-L582) illustrates why superseded values can be absent. In the separate reference run, the administrator received role values for one of five non-delete versions. An ordinary member's request was refused. Ordering alone did not reveal the interruption.

### Storage, discovery and acceptance

- Seven submissions outside Contributor rights received personal PDS success responses. Only the intended Contributors appeared in the host lists and indexes over five checks spanning at least three seconds per batch. Later synchronization remains unmeasured.
- After Contributor became Reader, the writer listing marked Sam removed. An authorized direct read still returned all five Posts. Our first reader had skipped Sam. We withdraw the earlier claim that the provider lost the Posts.
- In a separate invitation-only memberspace, `repoRemoved` coexisted with direct reads. One new Post after rejoining made earlier Replies discoverable again across two Topics. What may clients infer from this signal?

### A minimal proof to test

Could an authorized reader ask whether this Space accepted this author's **exact write** while they could contribute, and whether their reading rights have continued ever since? One option is a host receipt binding the write version to an opaque participation period, plus a current validity check. End the period on loss of the last effective reading right, including policy changes. A downgrade to Reader keeps it. A departing author's cleanup client also needs to identify writes from the closed period without reading anyone else's Posts.

Test delayed delivery across departure, restoration while the reader is offline and an identical repost. A fresh reader should distinguish accepted, ineligible and unknown without seeing private role history. Author timestamps cannot establish acceptance. A receipt adds coordination and retention costs. Missing proof leaves the affected history incomplete.

## 4. Finish cleanup without restoring discussion access

**For Spaces and PDS maintainers.** Is author-only inventory and deletion after removal a supported contract? Can a former member renew it after expiry or revocation without another invitation?

### What worked

In a separate two-PDS memberspace test, browser consent covered one author, Space and Post collection with `read_self` and `delete`. After removal, refresh worked. After revocation, refresh failed and fresh consent worked without rejoining. The author listed their own Reply and could not read the host's Post. The browser test exercised consent only. A separate seeded-grant test inventoried and deleted 202 Posts per club, without concurrent edits.

### What would qualify

1. **Separate authority.** Repeat with native Group roles on two PDSes. Revoke midway through pagination, renew and verify a complete inventory. Deny contributions, another author's records and a second club. Keep permission for Group artwork separate from an author's Posts.
2. **Reconcile uncertainty.** Drop a delete response and restart the client. What durable operation result or equivalent evidence distinguishes a completed request from an unexplained disappearance? Retry only a verified original. Never adopt a replacement version from a new inventory. Leave conflicts, partial listings and unresolved outcomes pending.
3. **Verify completion.** Confirm the intended writes are gone by authorized independent readback, reconcile every outcome and check that unrelated records survived. Rejoin, repost and verify only the new work returns. An organizer resolving a lost shared write needs similarly narrow evidence. An administrator acting as the Group without reading rights received 403 on listing. Keep that separation intact.

### What TV Club owns

TV Club must collect consent, check current rights before disclosure, suppress departing authors' content locally and report incomplete history or pending deletion. It must minimize protected retry data and avoid promising removal of other people's copies. Public cover copies use ordinary public repositories. Their conditional deletion probe stopped at `ScopeMissing` and remains unverified.

### Test boundary and supporting material

The independent [reference brief](tv-club-groups-alpha/builder/README.md) rerun and the later [provider measurements](../../integration/atmosphere-groups/credential-expiry/README.md) used synthetic data, [group-host 0.15.0](https://github.com/bluesky-social/group-host/tree/538c4f5cf3e0977852679e29f6ca2b3e53e52b13) and two PDSes from `@atproto/dev-env` build `0.0.0-spaces-alpha-20261124235736`. Of 232 reference observations, 196 used a single writer after ordinary setup stopped. The reference app sent zero deletes. The separate PDS patch used seeded grants and did not test TV Club's end-to-end departure flow.

Separate PDS 0.7.1 trials cover [organizer approvals](../research/atmosphere-groups-browser.md), [audience and imports](../../integration/atmosphere-groups/audience.md), [departure](../../integration/two-pds/departure.md), [browser consent](../../integration/two-pds/cleanup-consent.md) and the [standalone delete reproduction](../../integration/two-pds/REPRO.md).
