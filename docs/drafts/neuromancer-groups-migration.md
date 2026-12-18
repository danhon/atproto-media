# Should new Neuromancer clubs use Atmosphere Groups?

Production experiment in progress · 17 December 2026 · [Tracker #139](https://github.com/danhon/atproto-media/issues/139) · [Milestone 11](https://github.com/danhon/atproto-media/milestone/11) · [Baseline 076baa2](https://github.com/danhon/atproto-media/commit/076baa2)

**Can Kai take over Friday Night while Sam keeps the same Episode 1 Reply link?** Run the existing app in isolation with one disposable Group host, two personal PDSes and fictional accounts. Compare the same actions in a personal club. Keep the new code out of live routes and use only fresh test storage, identities and grants. Neither deployment nor a switch in ownership is authorized by this experiment.

The [current plan](../../ROADMAP.md#neuromancer-alpha-launch) targets December 30, with January 1 the latest opening before the January 22 double premiere. The December 28 review can recommend further experiments. The launch does not require Groups.

The [existing estimate](../research/atmosphere-groups-architecture.md#next-browser-rehearsal-and-cost) is 10–19 engineer-days for a narrower native rehearsal with external administration, plus 3–6 for in-app provisioning. Neither estimate covers running the host, the complete invitation and role UI, provider fixes, production artwork, departure or device acceptance. Re-estimate those separately with measured results before committing to a date.

## What moves

| Item | Decision |
| --- | --- |
| New test clubs | Use two fresh invitation-only Groups with the same club name, a different DID each, one season and one native-role discussion Space per Group. Keep the Space address as club identity. Defer existing communities and multiple clubs per Group. |
| Existing personal Spaces | Inventory privately before cutover. Keep their URLs, readers, support, cleanup and recovery on the existing path. Offer a fresh invitation only with host agreement. Never transfer an account, copy private history, replay grants or redirect private links into a new audience. A new authority changes Post addresses and thread references. Historical migration would need a separate decision and author consent. |
| Shared media | Retain the catalog publisher, resolver, 12 catalog records, ten public episode identities, calendar UIDs and release links. Keep watch marks personal. No service split or Media Discussions changes required. |
| Club experience | Reuse skins, schedule and thread UI. Map Group-authored identity and ordered Topics to the same episode references. Validate draft records with an independent reader before adopting a versioned contract. Publish no draft Lexicons during rehearsal. |

The broader [Groups reference alpha](tv-club-groups-alpha/README.md) tests whether an independent builder can implement the written requirements. Keep its workspace, implementation, evaluator and feedback separate. No experiment assignment waits for that build.

The [requirements for Groups and Spaces maintainers](groups-and-spaces-requirements.md) combine evidence from both experiments and identify which guarantees still need confirmation.

## Experiment assignments

| Issue | Starts when | Evidence needed |
| --- | --- | --- |
| [#140 · Organizer approvals](https://github.com/danhon/atproto-media/issues/140) | Immediately | [Isolated trial passed](../research/atmosphere-groups-browser.md#organizer-write-rehearsal). Kai edited the welcome after restart and Rowan’s disconnect. Demotion stopped a second edit. |
| [#141 · Effective audience](https://github.com/danhon/atproto-media/issues/141) | Alongside #140 | [Hold qualification](../../integration/atmosphere-groups/credential-expiry/EVIDENCE.md). Require club-specific revocation and a way to verify all grants when acting. An earlier clean export cannot rule out a subsequent import. |
| [#143 · Episode 1](https://github.com/danhon/atproto-media/issues/143) | #141 qualifies the audience | Start with a preconfigured Group. Use the existing discussion UI, two personal writers and an independent reader. |
| [#142 · Creation and invitations](https://github.com/danhon/atproto-media/issues/142) | #140 and #141 qualify | An enrolled founder can repeat setup and acceptance from TV Club without administrative help. |
| [#144 · Handover and recovery](https://github.com/danhon/atproto-media/issues/144) | #142 and #143 work together | Repeat the same Reply journey after a verified handover, loss of the founder session, departure and recovery. |

Record revision, host and PDS versions, client, action, expected and observed result, and outstanding work on each issue. Keep only aggregate evidence. Distinguish simulated grants, disposable provider results, TV Club browser behavior and physical phone checks. A successful test that reproduces a limitation leaves that requirement open.

## Rehearsal checks

### Verify authorization and access independently

**Application engineer and provider owners**

The [isolated organizer module](../../integration/atmosphere-groups/organizers.md) checks issuer, client, Group, person, browser, Space and scope on exchange and renewal. Repeat the [browser trial](../research/atmosphere-groups-browser.md) through production sign-in and a confidential client before launch. Reject missing or swapped approvers. Restart, refresh and disconnect one organizer while the other still edits. In parallel run the departure test below. Record unsupported provider operations immediately. Keep further tests synthetic while blocked.

### Qualify the shared host before any live switch

**Fleet operator, after a separate hosting decision.** The isolated experiment needs no public service or DNS changes.

Pin a tested [host and console release](https://github.com/bluesky-social/group-host/blob/main/docs/deploying.md). Register the service, restrict founding and provisioning to approved accounts and TV Club, configure public HTTPS and wildcard handles, proxy routes, persistent storage, log redaction and health alerts. Verify discovery and Space type resolution from two independent PDSes. Rehearse a single-instance upgrade and isolated restore of database, identity keys and configuration. Verify the same DIDs, membership and revocations before serving traffic. Never run two live signers or revert a roster to a stale backup.

### Read and write one episode

**Application engineer**

Start with a console-created Group and private discussion Space omitted from the Group index. Index listing, discussion permissions and landing-page visibility are independent. Test both page settings with the Space omitted. Add an explicit native policy path alongside personal Spaces. The [host experiment](../research/atmosphere-groups-host-trial.md) passed cross-PDS writes while TV Club rejected the policy. Require current effective rights and consent for each protected action. Have two people post and reply from their own PDSes, reopen the exact Reply in another client and keep reading while both organizers are signed out. Demote an organizer during an edit and revoke a reader during a slow response. Reject stale saves and withhold uncertain private responses.

### Replace console steps

**Product and application owners**

An enrolled founder creates a Group inside TV Club using a pre-registered provisioning client. Save an unpublished attempt, reconcile lost responses by durable identity and resume without duplicate Groups. Require private metadata, neutral handles and keys, explicit page visibility, restricted staging and verified policy, Topics and audience before publication.

Prove a second accepted organizer can edit and take over without changing a Reply link. Test the membership flow below in both clubs.

### Qualify a candidate

**Launch lead**

Run [live acceptance](../LIVE-ACCEPTANCE.md) on the deployed candidate with two independent hosts, identical club names, a member of both and a member of only one. Test Safari and installed iPhone use, invitation return to a Reply, accessibility, skins, spoilers, offline account switching, private versus unknown links, public schedule visibility, all ten episode bindings in each club and distinct premiere discussions. Repeat affected journeys with real provider consent under controlled test accounts before inviting participants.

## Membership contract to test

- The group host is the sole source of roles. Use dedicated Reader and Contributor roles. Require explicit participation even for a founder, administrator, organizer or moderator. Check the union of all grants, including imported permissions. Disclose wider administrator powers. Keep both public reading and writing off.
- **Before granting any participation**, test the founder and another administrator against a fictional contributor's Post. Try a fresh personal read by address and a read through the host index from a second client. Repeat for an ordinary Group member and confirm a Reader succeeds as a control. If either route exposes content to a nonparticipant, stop enrollment. Fix the provider permissions or obtain a new explicit audience decision and repeat consent and tests before proceeding.
- Show an account-bound offer with the intended club, rights, departure terms and roster audience **before Group admission**. Even silent readers and their roles are visible to fellow Group members on the reference host. Private metadata cannot hide that. If that disclosure is unacceptable, stop. Obtain Group acceptance, separate club acceptance, personal Space authorization and cleanup consent before granting participation. Prove no early access from a second client.
- In Manage club, distinguish pending offers, Group members and effective club readers and contributors. Never infer participation from sign-in or posting. Organizers manage participant roles. Group administrators handle admission and staff appointments with individual acceptance. Require provider-side version checks inside writes, preserve unrelated roles, report conflicts for review and verify results. A stale offer cannot restore revoked access.
- Keep confidential reports outside the Group queue with an independent contact.
- Keep personal cover ownership under [ADR 0007](../adr/0007-host-uploaded-club-artwork.md) until a replacement decision addresses Group-owned artwork, restricted drafts, public approval and successor withdrawal. Have the successor switch the club to private with the outgoing uploader offline. Verify immediate withdrawal from app URLs, metadata and previews. Name a recovery operator to track outstanding remote copies, obtain the uploader’s renewed permission and verify removal from their PDS. Keep cleanup pending if the uploader cannot be reached. Verify migration or explicit retirement of existing uploads. Bundled art alone does not clear the current opening criteria.

## Stop conditions and release decision

**Test departure while TV Club is offline.** From another client try club removal, whole-Group exit, ejection and immediate re-entry for a silent reader and a writer. Use the second club as a control. A role downgrade, expired token or organizer handover must never trigger deletion. Require durable ordered evidence of actual departures and authority-enforced prevention of re-entry through any client until cleanup completes. Comparing two roster snapshots cannot detect a leave and return. Measure retained credentials separately from fresh reads.

Apply [ADR 0009](../adr/0009-club-departure-and-deletion.md) to every confirmed departure. Suppress contributions immediately, clear club profile data and linked quotations, preserve others' replies, inventory all author records across clients and verify deletion independently. Keep failures pending with private renewal. Require [conditional deletion](../../integration/two-pds/conditional-delete.md) safe against identical recreation. Verify a new Post after permitted re-entry cannot resurrect history. Neither group ownership nor revocation establishes these guarantees. Track [#137](https://github.com/danhon/atproto-media/issues/137) and [#138](https://github.com/danhon/atproto-media/issues/138). A missing guarantee blocks real enrollment under the current decisions.

**December 28 review, Pacific time.** Record measured engineering effort, operational cost, unresolved provider guarantees and the recommendation in [#139](https://github.com/danhon/atproto-media/issues/139). The launch lead records Dan’s decision, candidate and rollback revisions, host version, named operators, test evidence, outstanding gaps and retests in [#57](https://github.com/danhon/atproto-media/issues/57) without private identifiers. Require explicit approval of roster disclosure and the revised hosting model, all existing opening checks and the tests above. If approved, enable only the two enrolled founders first. Verify isolation and recovery before widening enrollment.

If Groups fails, keep personal hosting only if it independently passes every applicable launch check. Otherwise postpone opening.

**Rollback drill.** Disable new provisioning and invitations, freeze affected writes and withhold protected content on uncertain access. Keep the host, identity keys, departure processing and private support available. Reconcile interrupted operations and any changes made from other clients. After the first Group exists, roll back only to a tested Group-aware build or keep affected clubs closed during recovery. Never silently convert them to personal Spaces. Verify existing personal links and both Groups' access boundaries before reopening.
