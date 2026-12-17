# TV Club · Atmosphere Groups reference alpha

**Builder brief · Version 2 · 17 December 2026**

Build a TV Club for friends watching the same season on different schedules. An existing community can start a club too. Sam can arrive late, catch up without seeing spoilers and reply to the person they meant to answer. Rowan can hand the club to Kai without moving anyone’s conversation.

This is a test of the specification. Start in a fresh project or rerun your own independent reference build as described in [IMPLEMENT.md](IMPLEMENT.md). Use only this folder, your own reference work, public standards, libraries and provider documentation. Use synthetic identities and content. Log ambiguous requirements, examples, interpretations and consequences. Flag choices affecting audience, identity, data loss or interoperability. Keep other implementations and private evaluation material outside the exercise.

Read [the record contract](RECORDS.md) with this brief. Use [the fixtures](fixtures.json) and [delivery plan and acceptance examples](ACCEPTANCE.md). **Must** and imperative instructions are requirements. Examples illustrate outcomes. Choose your language, framework, storage, URLs and presentation. The reference alpha must work on a phone. It need not reproduce any other client.

## 1 · What belongs where

A **Group** is a durable Atmosphere community with a DID, a roster and roles. A **TV Club** is one activity within that Group, following one season of one series. Even a solo organizer uses a Group. The same Group can start another club with a different audience. A **Space** is the access boundary for a set of records. Each club has its own discussion Space and a separate restricted artwork Space. The discussion Space address identifies the club. Names, staff and release dates can change.

```mermaid
flowchart TB
  P["Person · personal sign-in"] --> UI["TV Club · phone or desktop"]
  UI -->|"Create or connect, approve as an individual"| GH["Group host · Group DID, membership and roles"]
  UI -->|"Private offers, consents, cases and recovery"| S["TV Club private state"]
  GH -->|"Governs"| D["Club A · discussion Space"]
  GH -->|"Governs"| A["Club A · artwork Space"]
  GH -->|"Different key and roles"| B["Club B · separate Spaces"]
  G["Group repository on Group host"] -->|"Club identity and ordered Topics"| D
  G -->|"Approved members’ art"| A
  G -->|"Only with separate approval"| U["Public cover record"]
  R["Author’s personal data server · PDS"] -->|"Personal Posts and Replies"| D
  V["Viewer’s PDS"] --> W["Personal watch Space · viewer only"]
  C["Catalog publisher · public series, seasons, Episodes and releases"] -->|"Referenced by Topics"| D
  C -->|"Same Episode identity"| W
  X["Independent authorized reader"] --> D
  X -->|"Separate artwork permission"| A
```

Arrows show responsibility and access. Authors keep their records on their own PDSes. A Space can span several PDSes. A Group host can index contributions. It cannot erase an author’s original by hiding a record. A public catalog reference reveals nothing about who watches it. Keep applications’ private state out of public records.

**Two ways in.** Rowan starts a new invitation-only Group of friends with private metadata, or connects an existing Group with its administrators’ permission. Both journeys include Group setup or selection, club creation, invitations and role assignment **inside TV Club**. A provider may present its own login and consent. No operator should have to finish a particular club’s setup in another console. Document the one-time prerequisites of one cooperating host. Do not silently fall back to personal hosting.

## 2 · Roles and consent

Use native Group roles distinct to each club. Apply the union of current grants. Every action needs both the necessary authority and the relevant individual authorization. Ordinary Group membership alone grants no club participation. Show the acting person, Group, club and audience when they matter, especially before writing or approving changes.

| Responsibility | What that person may do here | Separate permission needed |
| --- | --- | --- |
| Reader | Read this club’s discussion and approved artwork as a person | Posting |
| Contributor | Read and start Threads or Reply under their own DID | Organizing or moderating |
| Organizer | Set up this club, edit its identity and schedule, manage offers and participant roles, approve art | Personal participation, Group admission, appointing organizers |
| Moderator | Handle assigned cases and reversibly hide or restore individual Posts in TV Club | Reader access for discussion content. No inherent power to eject or administer |
| Authorized Group administrator | Admit or eject Group members and appoint or replace club organizers and moderators | Explicit club participation and case assignment inside TV Club |

A person can hold multiple roles. A Contributor already has reading rights. Personal discussion access requires explicit participation even for the founder. Explain any host administrator powers that extend beyond the app. Do not promise that an administrator capable of changing policy or a server operator can never access records.

**Appointment.** Show proposed rights and the visibility of the assignment. Require acceptance from the intended account. Verify that the grantor can assign exactly those roles. The Organizer manages Reader and Contributor rights. Reserve changes to privileged roles for authorized Group administrators. Use the least authority that works. Do not grant broad group moderation, blanket membership management or Group administration to implement a narrower job.

### Invitation and publication

1. Save an unpublished attempt. Resolve the selected Group or provision one. Verify the resulting DID and the person who authorized it. Reconcile a lost response before retrying. Resume safely after interruption or report uncertainty. Never create duplicates or silently remove an existing Group.
2. Choose one season and a unique Space key within the Group. Verify the existing roles, default grants, unrelated Spaces and any wider powers. Create dedicated club roles and invitation-only participation via native Group policy. Never grant discussion access to the default Group member role. Exclude existing overlapping or imported grants that bypass the intended audience. Keep both Spaces out of the browse index. Recheck effective permissions after changes. If isolation cannot be established, stop and identify the obstacle.
3. Supply name and welcome, optionally a cover. Preview the signed-out view and link preview. Require a deliberate visibility choice. Verify the Space policy, complete schedule, profile and audience before making the club available. Keep drafts and sensitive setup details out of readable records. Stage with restricted access. There must never be a temporary public landing page for a private club.
4. Resolve an invitee’s handle to a DID and show the intended person and rights. Deliver a private, account-bound offer. Before acceptance identify the club, Group, proposed rights, departure consequences, and who can see the assignment. Even quiet readers’ identities and roles are visible to fellow Group members. For friends who need privacy from a wider Group, offer a new independent Group with no published link to the original.
5. An outsider needs a separately authorized Group invitation and acceptance. Existing members skip only that step. A Group invitation can give default Group roles. Check these first. A pending or declined offer grants no club role. Record the club’s explicit acceptance before assigning its role. Obtain the personal Space permission needed for use and a separate cleanup grant before participation. If a provider requires a different ordering, keep the user pending and demonstrate that premature access is impossible. Report a provider gap otherwise.
6. Confirm the exact Group, account and club before committing. Recheck authority and the reviewed membership **inside the write** using provider-supported concurrency protection. Preserve unrelated roles. Report changed state for fresh review. Do not overwrite a newer decision. Verify actual rights by reading them back. Distinguish pending, confirmed, refused and unknown outcomes. A stale local offer must never recreate a revoked role.

**Concurrent changes.** Bind a role change to the version of the complete membership reviewed for that person, including unrelated roles. This applies to admission, assignment, downgrade, removal and handover. For shared profiles, schedules and covers, bind each edit to the reviewed version of the affected record. Creation requires an absent target. The authority must check the precondition and the actor’s current powers as part of the mutation. A mismatch stops the write and prompts fresh review. An unsupported precondition blocks a protected edit. Reading back your own final value cannot detect an intervening decision you already overwrote. See [isolated rehearsals](ACCEPTANCE.md#isolated-rehearsals) for how to exercise unaffected behavior.

Keep private consent and retry evidence separate from the authoritative role records. Another client may change those records. Require current effective rights **and** current club consent in TV Club. Never claim a local check can prevent access in another client. Where the guarantee needs the host, prove it there or identify an unmet requirement.

## 3 · Identity, sessions and continuity

Authenticate a person at their provider. Keep personal actions separate from approvals to act as a Group. Verify the issuer, intended application, browser request, Group DID, approving person, scope and target before installing or renewing any grant. A Group subject alone cannot identify which organizer approved. Require authenticated evidence of the approver. Reject missing or mismatched evidence without damaging any working grant.

A renewal means the issuer actually issued a replacement for that person’s authorization. On every renewal, require authenticated evidence linking the result to the same approving person. Missing evidence suspends the affected operation and requires new consent if proof cannot be restored. Never substitute a saved approver or another organizer's approval. A page reload or a restored session with time remaining proves persistence only.

Keep approvals independent by client, Group and person with the appropriate Space and action limits. Preserve that distinction across restart, account switching, refresh, cancellation and disconnect. Never authorize Kai’s work with Rowan’s grant. Use fresh authority checks for every protected operation, including when a form stays open during demotion or a reader loses access during a slow load. Withhold a private response when access is uncertain. Prevent stale browser caches from exposing another account’s content.

An organizer’s absence must not prevent authorized people reading and contributing. Use their own grants and current Group policy. Pause only work requiring renewed organizer approval. For voluntary succession, Kai accepts on their own account and demonstrates a real organizer action, such as a verified welcome edit. Only then may the last outgoing organizer step down. Keep the Group DID, Space, Topics and existing links. Never strand the club voluntarily. Surface an unexpected loss of all organizers to authorized Group administrators for recovery. Disconnecting an app, losing a staff role and leaving a club are three different events.

## 4 · Visibility, entry and sharing

| A signed-out visitor follows a link | What is visible |
| --- | --- |
| Invited members only | Same generic entry as an unknown or unpublished address of the same valid form, including metadata, preview, status and signup behavior |
| Anyone with the link | Club identity, welcome, schedule, safe Topic labels and separately approved public artwork only |
| Either choice | No discussion, authors, previews of Posts, activity counts, role list, private artwork or watch history |

Reachable by link does not imply directory listing. Explain the difference between the app’s landing page and what Group members can infer from roles. Group handles or identities may be discoverable. Never claim to hide their existence on the network.

The publishing app alone owns the landing-page choice and the exact approved public snapshot. Keep both out of the shared profile. A second app given a Space address has no permission to publish a landing page. A public artwork record may be discoverable even after withdrawal is requested. It grants no right to publish a club's name, schedule or discussion. Explain this before approval.

Offer provider signup and sign-in in both modes. A new account, possession of a link or Group membership alone never confers club rights. Someone without an offer can privately give their DID to an organizer and return after invitation. Only an intended, authenticated recipient can inspect an offer. Cancellation, wrong-account returns or expired attempts reveal no private club content.

Carry the validated in-app destination through signup, invitation, consent, cancellation and retry. Recheck access before displaying it. A shared Reply link identifies the club, Topic, Thread and exact Reply independently of page number. If a fragment contradicts the explicit Reply, use the validated Reply. A fragment alone is a local scroll hint. Preserve unrelated anchors. Never redirect to an arbitrary external return address. Apply spoiler checks before showing any discussion detail.

Keep the club name and Group identity visible in authorized views, including direct Replies. Add a stable distinguishing identifier when names collide. Use words as well as icons to show audience. Ensure keyboard access, readable focus, meaningful controls and image descriptions. Preserve usable controls at phone width, with long labels, right-to-left text and non-Latin names. Client styling and extra reading views are open design choices. No required skins, CSS system, specific layouts, native installation or URL spelling.

## 5 · Conversation and viewing

Each club has **Introductions** and exactly one Topic per selected Episode, including those released together. Introductions is spoiler-free. Follow release events asynchronously. A release correction cannot split a conversation or reset a watch mark. A different season starts a new club in this alpha. Use safe labels independent of catalog titles. Follow the [reader rules](RECORDS.md#what-readers-can-verify) for a corrected date, a missing release or incomplete history.

- Every plain-text Post without a parent opens a Thread immediately, with an optional subject. A Reply names both the Thread opener and the particular Post it answers, even when replying to a Reply. Reject new links across clubs, Topics or Threads. Validate target and rights again on submission. Show which account is posting. Prevent duplicate submissions on a retry and preserve unsent text privately for its author during recoverable errors.
- Offer flat chronological reading with stable ordering for ties. A parent outside the current view gets a direct link with verified author context, without duplicating the Post. When the parent cannot be verified, preserve the independently verified Reply without guessing attribution. A missing opener disables composing. Missing material or a partial history must not masquerade as an empty discussion.
- A missing linked Reply gets an explicit notice and Retry for the same destination. Keep available Posts readable where authorized. Never highlight a substitute or claim deletion without evidence.
- Before exposing a Thread title, text, quotation, media, accessible description, search result or notification that could spoil an Episode, compare the Topic’s complete allowed Episode set with the viewer’s positive private watch marks. A gap, missing permission, unverified mapping or unknown progress requires a warning. Safe Topic labels remain visible. Offer entry and back. Acknowledge the warning only for this viewer, club, Topic, policy and visit. Ask again next visit or if coverage broadens.
- Watching is an explicit, optional action. Never infer it from entering, reading or posting. A mark is shared across the viewer’s clubs for that Episode and stays private to that viewer. No organizer, club member or public feed gets access through club membership.

## 6 · Moderation

Sam can report a Post or person, including an organizer, without exposing the report to its subject. Identify the recipient before submission. Keep reports, evidence, assignment and receipts private in TV Club. No automatic forwarding to a Group queue, role-based access to every report, or case counts for excluded people. Only Sam and the assigned unconflicted reviewer can inspect the private case. Show Sam the receipt and outcome. Require Sam’s agreement and the replacement’s acceptance for reassignment.

A currently assigned Moderator can acknowledge, request a correction, close a case, recommend removal or hide and restore the particular Post. Recheck eligibility and reading rights. Loss of eligibility ends access. Hide the Post and its app-generated excerpts everywhere in TV Club, leaving a neutral placeholder and other authors’ Replies. Notify the author of the action and appeal route without identifying the reporter. Hiding leaves the record on the author’s PDS and another client may show it. Never edit another person’s words.

A small club may start with one organizer doubling as Moderator. Always provide an independent operator route for conflicts, appeals and former members. Disclose what the reviewer receives. Minimize evidence, avoid copying bodies into logs or shared records and remove departed authors’ content from app-held evidence. A case must never become an alternative discussion archive.

## 7 · Artwork and departure

**Covers.** Keep drafts out of member-readable records. The Group owns the approved members’ version in the restricted artwork Space. Read it with a distinct permission after current access checks. A successor can retain it. For a link-visible club, show the exact processed current image and alt text before optional public approval. Only that approval permits a separate public record. A change to either invalidates approval. A replaced or withdrawn version stops appearing immediately in TV Club, including at old image URLs and in link previews. Never silently republish after a visibility change. Discussion and artwork require distinct permissions. They may appear on one consent screen. A reader with discussion access alone must still be able to read Posts with a neutral artwork fallback.

Going private succeeds even when remote removal cannot be confirmed. Invalidate app links and approval immediately. Request remote removal, retry safely and disclose what may still be available on the Group host or in earlier copies. Verify removal of each version independently. Never let a delayed cleanup remove a replacement. During an outage the publishing app may immediately hide its own public snapshot on a request from a signed-in, previously verified organizer for that club, unless revocation is known. This narrowly scoped action grants no access to private content and cannot change Group policy, publish, or perform a remote write without current authority.

**Departure.** Voluntary exit or confirmed removal of the last personal reading right ends participation. A confirmed Group exit applies independently to every affected club. Contributor becoming Reader, staff changes, an outage, missing writer, expired grant or disconnect alone are insufficient. A departing organizer must arrange succession or keep management separate from personal participation. Show permanent consequences and confirm the target account before an intentional removal. Group ejection is a separate, wider action. Use the [history rules](RECORDS.md#what-readers-can-verify) to distinguish downgrade from departure. A skipped author never proves that the provider refused a read.

1. Immediately suppress the departing person’s contributions, attribution, quotations and related local lookups in that club. Preserve other authors’ records and Replies with anonymous placeholders. Explain that other clients may still retain references. Stop any moderation access that depended on reading.
2. Inventory contributions from **one continuous period of participation** in this club. It begins with the accepted grant of reading rights and ends at departure. A later admission starts a new period. Include contributions made in other clients. Use separate, author-only permission limited to this club. Allow private renewal without rejoining. A page of Posts or a disappearing writer cannot prove completeness.
3. Follow the [cleanup rules](RECORDS.md#cleanup-across-retries) through every retry. Show pending, access removed with deletion pending, and confirmed as distinct outcomes. Never infer confirmation from a denial, timeout or partial list.
4. While pending, protect only the membership and departure references, record identifiers and versions, operation status and authorization references needed for recovery. After confirmation discard working data and retain only club-specific keyed fingerprints of removed addresses to prevent reappearance. Never keep a copy of the discussion for this purpose.
5. Block renewed participation until cleanup completes. Require durable, ordered departure evidence and enforcement across clients, including removal and immediate return during an outage. A final roster alone cannot prove continuity. Withhold affected material while reconciling gaps. A provider unable to meet these guarantees must be reported as blocked, even if TV Club handles the failure correctly.

## Boundaries of this draft

No personal-host fallback, production migration, launch calendar, waitlist, rewatch schedules, extra Topics, rich Posts, voting, mandatory skins, cross-client takedowns or shared moderation reputation. Use the acceptance examples to distinguish working features, safe refusals and unproven provider behavior. The goal is a reproducible reference implementation on synthetic data.
