# Who can run a private TV Club under a group DID?

**Keep both options in rehearsal.** For a new club whose organizers want to hand over the same Space next season, try a dedicated group with only the organizers as group members and a separate, unpublished list of invited viewers. For a film society that wants to share membership across apps, try a TV role only if participants agree that the whole society can see the assignment. Neither option currently meets [TV Club’s opening requirements](../../ROADMAP.md#opening-dependencies).

17 December 2026 · [Original comparison](tv-club-atmosphere-groups-comparison.md) · [Beta specification 6bb0f3a][spec] · [Bluesky group-host 0.15.0 at 538c4f5][release]

The beta defines group Spaces using `org.atgrp.policy`. Supporting a baseline `com.atproto.memberspace.policy` under the same DID is [an additional host feature][baseline]. Check it again before moving hosts. The access and moderation findings below come from reading the host source. The [two-PDS measurements](../../integration/two-pds/departure.md) used personal authorities on PDS 0.7.1. The proposed rehearsals test whether the same problems occur with Groups.

## Who learns that Sam joined?

| Authority and policy | What the choice discloses | Decision for a new club |
| --- | --- | --- |
| Dedicated group, memberspace | Only organizers need to join the group. They can see each other. Viewers receive individual DID grants. A quiet reader need never appear on the group roster. Readers can still recognize writers and see references to other authors. | First choice for testing succession. Disable `publicRead`, `publicWrite` and `publishMembers`. Tell viewers who controls the list. |
| Dedicated group, native roles | With the whole club in the group, even silent readers can see one another’s membership and roles. Joining also reveals the existing roster to the newcomer. | Consider only after a separate, explicit decision to share the roster. Explain this before anyone joins. Require invitation and separate consent to the club’s deletion policy. |
| Society group, memberspace | The wider membership gets no club role list by default. Group administrators can inspect and change the separate roster. A society departure can leave a club grant in place. | Reject if only the club’s Hosts should know the roster or if society removal must automatically end access. Prefer an independent group. |
| Society group, native roles | Anyone in the society can associate a TV role with an account. Even an opaque role can reveal the same eight people moving together. An unlisted Space keeps its entry out of the index. It leaves role assignments visible. | Reject for a private subset. For an openly identified subset, limit discussion reads and writes to explicit club roles. Exclude the default `member` role and check every other grant. |

**Roster evidence.** The [beta][spec] uses `confirmation` for roster presentation. The reference host’s [internal member listing][listing] builds rows from memberships, including roles, without checking confirmation. The [members Space][fixed] itself is readable by all members. Concealing a row in one interface cannot conceal it from another reader. A group invitation goes to a personal inbox and [redemption grants default roles][join]. Joining the society should never enroll someone in the TV Club by accident.

**Other ways to learn about the club.** [Group metadata][public] defaults to public. Set `metaPublicRead: false` and `joinPolicy: invite` at creation for a dedicated group. Use a neutral handle and Space key. Keep the club name, art and schedule out of the society profile. The group DID and handle [can remain visible][discovery]. The [host’s internal reader][index] distinguishes a missing Space from an unreadable one for a signed-in caller with its address. This can confirm existence. It reveals no roster by itself.

**Test the audience before inviting anyone.** Give a fictional Sam read access and no Posts or confirmation. Compare what a stranger, an ordinary society member, a club reader and a society administrator can learn from the host’s group view, both rosters and direct reads. Repeat with a second app after hiding the Space from the index. If any observer sees an unexpected DID, role or Post, stop and resolve the difference before asking people to join.

Preserve [private link and signup parity](../adr/0008-club-visibility-and-signup.md) throughout TV Club. **Anyone with the link** concerns the landing page only. Keep discussion reads private in both modes. Test unknown and private links together through previews, signup, cancellation and return. Keep [watch history](../../public/docs/project-aims.md#how-the-pieces-fit) with each viewer. No group setting authorizes a [public directory entry](../adr/0002-directory-entries-preserve-source-visibility.md).

## What can a co-host do?

Distinguish running an episode, managing invitations, reviewing a complaint and changing the group’s rules. Give each organizer an individually authorized session for the work they accept. With a shared group session the host checks the authorizing person’s roles. A second organizer’s demotion could escape that check. Keep discussion and cleanup grants personal.

- **Memberspace.** The [roster methods][roster] use the same management permission as [changing the Space policy][update]. A session limited to one Space can still have powers beyond inviting someone there. A group session with read scope can list the roster when the organizer can read or manage the Space. Also check access through the host’s index. It [derives baseline read access from group-wide permissions][view], so an organizer with those permissions may see content without a personal invitation. The group host itself [indexes remote contributions][sync].
- **Native roles.** For existing society members, try granting only membership updates with `canAssign` limited to the TV roles. Withhold group ejection, role editing, policy changes and management of unrelated Spaces. The beta describes a union of assignable roles. This host [filters that union by action][assign] for [membership changes][changes]. Keep the action and its allowed roles together. Verify that the organizer cannot give themselves extra powers through another app. The [default admin][admin] can assign every role and manage every Space.
- **Succession.** Have the successor accept on their own DID. Verify a second operator can recover the group before removing the first. Try the outgoing organizer’s open form, old token and renewal in two apps. Reject stale writes, preserve unrelated grants and open the original Reply as an authorized reader. Remove personal discussion access separately if intended. Require version checks inside the authority’s write or coordination covering every writer. [TV Club’s invite receipt](../adr/0003-space-membership-and-invite-writes.md) cannot protect an independent change.

## Sam leaves while TV Club is offline

**A group exit and a club exit can differ.** [Voluntary departure][leave] and [ejection][eject] remove writers and end group sessions. The [OAuth revocation][sessions] deletes tokens. A direct club invitation lives in a [separate table][table]. The [personal access decision][decision] still consults that table on [fresh authorization][fresh], independently of society membership. [Removing a memberspace entry][ungrant] explicitly deletes the grant. The [later 8de8b58 source][later] has the same access rule. The [isolated host trial](atmosphere-groups-host-trial.md) confirmed this for a new read after voluntary departure. Fresh access to the role-based Space ended immediately in the same trial. We did not time expiry of existing credentials.

For native roles, removing one role can leave read or write through another or through a per-account grant imported with the Space. A read-only downgrade can remove a writer from discovery while leaving them in the club. Define **Leave TV Club** separately from leaving the society. Require a confirmed, club-specific departure or an agreed equivalent from the authority. Never infer permission to erase from a missing writer, failed request, expired session, policy edit or lost posting right.

**The decisive test is leaving and returning during one outage.** Use fictional accounts, two independent clients, two author PDSes and a second club as a control. Start with a silent reader and a writer. Compare their results with uninterrupted membership.

1. Stop TV Club. In the other app remove and immediately restore a direct grant, then repeat with the TV role. Separately try a whole-group exit, ejection, role overlap, policy change and an invitation issued before removal. Attempt a new Post before TV Club restarts. Try both personal sync and the host index. Check the saved address as well as the writer list.
2. **Pass only if the authority blocks renewed participation during cleanup**, including through other clients, and TV Club can recover each confirmed departure in order before releasing content. A final roster can be identical in both histories. [Writer notifications][notify] can be missed, silent readers may never write and the [moderation queue][mod] records ejections but misses voluntary exits. Require durable, replayable evidence of which club membership ended and a check inside every grant or restoration, including policy changes. On a gap, withhold affected content and reconcile privately. Neither the beta nor these host paths establishes both guarantees.
3. Repeat online while a private page and cover load. Recheck access, session and visibility before releasing either response. Measure a second app’s retained credential separately from fresh authorization, including when a remote PDS misses revocation. The host [documents ten-minute credentials][credentials]. Record actual expiry and refusal times. Already delivered copies cannot be recalled.

**Deletion still belongs to the author.** In the [two-PDS experiment](../../integration/two-pds/departure.md), removal hid all four Replies from TV Club while all four remained readable at saved addresses. One new write brought back both old Replies in that club. A group takedown can be reversed. The group cannot delete another author’s records.

Under [ADR 0009](../adr/0009-club-departure-and-deletion.md), confirm removal consequences, suppress contributions immediately, clear the club profile and avatar, remove linked quotations and attribution, and preserve others’ Replies with anonymous placeholders. Obtain each author’s separate consent and Space-limited permission to inventory and delete their own Posts, including other apps’ writes. Support private renewal after departure. A partial scan or denial stays pending.

Require [conditional deletes](../../integration/two-pds/conditional-delete.md) that reject a stale request even after identical recreation, then verify absence independently. The host’s [single][single] and [batch][batch] Space delete schemas lack that condition. Qualify each actual storage provider. Test re-entry and a new Post only after cleanup, retaining only club-specific keyed fingerprints for suppression.

## What stays outside group administration?

**Confidential reports.** The host’s [queue][queue] shows counts. Its [subject history][history] constructs events with [report reasons and actor identifiers][events] before separately checking access to the underlying record. A moderator implicated in a complaint may see it. The filtered self-history and former-member appeal route do not prevent that. Use the [proposed private inbox](../tv-club-reporting-and-hosts.md) and an independently controlled outside contact. Keep notes, labels identifying reporters and even queue counts out of the group. Disclose who operates the case store. Transmit only the minimum needed for an access decision.

Report one host to the other, then both to the outside contact. Require no count change or case access for an excluded host, including after a handover. Require reporter agreement and recipient acceptance for reassignment, a second approver for reviewer changes and continued private contact after removal. Verify expiry after backup restore. The [beta migration rules][migration] leave moderation history and OAuth sessions behind. A group move grants no right to transfer private cases.

**Artwork.** Use bundled art for this experiment. [ADR 0007](../adr/0007-host-uploaded-club-artwork.md) calls for the Host’s personal PDS to hold the private cover and any separately approved public rendition. A successor’s group session cannot withdraw either there. Retire and verify both versions with the owner before handover, or leave cleanup pending with a warning. Group ownership would require a new decision on upload rights, audience, editor authority, independent withdrawal and recovery if an organizer disappears.

Test an alt-text-only edit, a switch to private during an outage, a saved URL after revocation and an old removal retry after replacement. Require immediate withdrawal of public URLs and metadata, fresh approval of exact bytes and text, and separate proof of remote removal for each copy. A private cover needs the same safe Space delete as a Post. [Existing cover measurements](../../integration/two-pds/covers.md) also rule out putting drafts in the discussion Space.

**Operator decision.** Proceed with synthetic succession and audience tests. Keep real clubs on their existing authority. If an operator wants roster disclosure, a different departure promise or group-owned uploads, settle each explicitly with members and revisit the corresponding decisions before rollout. None waives the [current opening checks](../LIVE-ACCEPTANCE.md#before-opening-tv-club).

[spec]: https://tangled.org/atmospheregroups.org/spec/blob/6bb0f3a81381722e627432a0d3473cc12e31f0a1/spec.md
[release]: https://github.com/bluesky-social/group-host/tree/538c4f5cf3e0977852679e29f6ca2b3e53e52b13
[baseline]: https://github.com/bluesky-social/group-host/blob/538c4f5cf3e0977852679e29f6ca2b3e53e52b13/docs/design/spaces.md#atprotos-own-policies
[listing]: https://github.com/bluesky-social/group-host/blob/538c4f5cf3e0977852679e29f6ca2b3e53e52b13/crates/group-host/src/group_api.rs#L415-L468
[fixed]: https://github.com/bluesky-social/group-host/blob/538c4f5cf3e0977852679e29f6ca2b3e53e52b13/crates/group-host/src/group_spaces.rs#L413-L424
[join]: https://github.com/bluesky-social/group-host/blob/538c4f5cf3e0977852679e29f6ca2b3e53e52b13/crates/group-host/src/group_join.rs#L51-L107
[public]: https://github.com/bluesky-social/group-host/blob/538c4f5cf3e0977852679e29f6ca2b3e53e52b13/crates/group-host/src/group.rs#L130-L171
[discovery]: https://github.com/bluesky-social/group-host/blob/538c4f5cf3e0977852679e29f6ca2b3e53e52b13/docs/design/groups.md#what-each-person-sees-and-finding-a-group
[index]: https://github.com/bluesky-social/group-host/blob/538c4f5cf3e0977852679e29f6ca2b3e53e52b13/crates/group-host/src/index_api.rs#L38-L66
[roster]: https://github.com/bluesky-social/group-host/blob/538c4f5cf3e0977852679e29f6ca2b3e53e52b13/crates/group-host/src/memberspace.rs#L34-L174
[update]: https://github.com/bluesky-social/group-host/blob/538c4f5cf3e0977852679e29f6ca2b3e53e52b13/crates/group-host/src/group_spaces.rs#L359-L406
[view]: https://github.com/bluesky-social/group-host/blob/538c4f5cf3e0977852679e29f6ca2b3e53e52b13/crates/group-host/src/authority.rs#L402-L435
[sync]: https://github.com/bluesky-social/group-host/blob/538c4f5cf3e0977852679e29f6ca2b3e53e52b13/docs/design/spaces.md#reading-a-space-through-the-host
[assign]: https://github.com/bluesky-social/group-host/blob/538c4f5cf3e0977852679e29f6ca2b3e53e52b13/crates/group-host/src/member_writes.rs#L131-L141
[changes]: https://github.com/bluesky-social/group-host/blob/538c4f5cf3e0977852679e29f6ca2b3e53e52b13/crates/group-host/src/member_writes.rs#L351-L376
[admin]: https://github.com/bluesky-social/group-host/blob/538c4f5cf3e0977852679e29f6ca2b3e53e52b13/crates/group-host/src/group.rs#L267-L299
[leave]: https://github.com/bluesky-social/group-host/blob/538c4f5cf3e0977852679e29f6ca2b3e53e52b13/crates/group-host/src/group_members.rs#L185-L239
[eject]: https://github.com/bluesky-social/group-host/blob/538c4f5cf3e0977852679e29f6ca2b3e53e52b13/crates/group-host/src/member_writes.rs#L436-L469
[sessions]: https://github.com/bluesky-social/group-host/blob/538c4f5cf3e0977852679e29f6ca2b3e53e52b13/crates/group-host/src/oauth_store.rs#L106-L107
[table]: https://github.com/bluesky-social/group-host/blob/538c4f5cf3e0977852679e29f6ca2b3e53e52b13/crates/group-host/src/store.rs#L130-L146
[decision]: https://github.com/bluesky-social/group-host/blob/538c4f5cf3e0977852679e29f6ca2b3e53e52b13/crates/group-host/src/authority.rs#L471-L505
[fresh]: https://github.com/bluesky-social/group-host/blob/538c4f5cf3e0977852679e29f6ca2b3e53e52b13/crates/group-host/src/authority_api.rs#L134-L158
[ungrant]: https://github.com/bluesky-social/group-host/blob/538c4f5cf3e0977852679e29f6ca2b3e53e52b13/crates/group-host/src/memberspace.rs#L114-L136
[later]: https://github.com/bluesky-social/group-host/blob/8de8b58f5ae78416daa6682f910f1e92126ae4b1/crates/group-host/src/authority.rs#L483-L505
[notify]: https://github.com/bluesky-social/group-host/blob/538c4f5cf3e0977852679e29f6ca2b3e53e52b13/docs/design/spaces.md#hearing-of-writes
[mod]: https://github.com/bluesky-social/group-host/blob/538c4f5cf3e0977852679e29f6ca2b3e53e52b13/docs/design/moderation.md#the-queue
[credentials]: https://github.com/bluesky-social/group-host/blob/538c4f5cf3e0977852679e29f6ca2b3e53e52b13/docs/design/spaces.md#giving-out-credentials
[single]: https://github.com/bluesky-social/group-host/blob/538c4f5cf3e0977852679e29f6ca2b3e53e52b13/lexicons/upstream/com/atproto/space/deleteRecord.json
[batch]: https://github.com/bluesky-social/group-host/blob/538c4f5cf3e0977852679e29f6ca2b3e53e52b13/lexicons/upstream/com/atproto/space/applyWrites.json
[queue]: https://github.com/bluesky-social/group-host/blob/538c4f5cf3e0977852679e29f6ca2b3e53e52b13/crates/group-host/src/moderation.rs#L526-L538
[history]: https://github.com/bluesky-social/group-host/blob/538c4f5cf3e0977852679e29f6ca2b3e53e52b13/crates/group-host/src/moderation.rs#L657-L694
[events]: https://github.com/bluesky-social/group-host/blob/538c4f5cf3e0977852679e29f6ca2b3e53e52b13/crates/group-host/src/moderation.rs#L545-L591
[migration]: https://tangled.org/atmospheregroups.org/spec/blob/6bb0f3a81381722e627432a0d3473cc12e31f0a1/spec.md#migration
