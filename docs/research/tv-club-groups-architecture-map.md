# TV Club application architecture

17 December 2026 · [Source at 0505be2](https://github.com/danhon/atproto-media/tree/0505be286158d2311ed47d010fab2694dd7ea0cf) · [Implementation choice](tv-club-groups-implementation-choice.md)

**Keep one discussion experience. Separate who owns the Space, who approved an action and who wrote a Post.** Kai can organize a club without joining its discussions. Sam can reply while Kai is offline. A handover changes who manages the club while the Group DID and the Space address stay fixed.

## Today · Personal hosting

The arrows show which module uses which dependency. A personal data server (PDS) can play several roles. A Space controls access to records spread across PDSes. The application assembles the conversation.

```mermaid
flowchart TB
    Web["Phone or browser"] --> Routes["TV Club routes and forms"]
    Routes --> Login["Account sign-in and club consent"]
    Routes --> Access["Access before disclosure"]
    Routes --> View["Pages, skins and Thread selection"]
    Routes --> Setup["Club publication and direct invitations"]
    Login --> Local[("App storage · grants, routes, appearance")]
    Setup --> Local
    Setup --> Space["Club Space module"]
    Routes -->|"Post or Reply"| Space
    Access --> Space
    Space -->|"Host grant"| Host[("Host PDS · memberspace policy and roster")]
    Space -->|"Personal grants"| Authors[("Authors’ PDSes · Posts and Replies")]
    Space --> Topics["Fixed Neuromancer Topics"]
    View --> Topics
    Routes -->|"Bind Episodes"| Catalog[("Public catalog and releases")]
```

The [server](../../src/server.mjs#L641-L692) infers Host from identity equality. The [Space module](../../src/club-space.mjs#L200-L249) uses a Host session to verify the private memberspace and gives its authority posting rights. [Final access checks](../../src/club-access.mjs#L30-L67) also special-case the authority. Replacing its DID with a Group DID would leave those assumptions intact.

## Proposed · One app, two authority models

These are logical responsibilities inside one application. The arrows show dependencies, not a mandatory deployment or sequence of network calls. Protected actions use the access module. Record arrows show which repositories they use after permission checks.

```mermaid
flowchart TB
    UI["Club pages · forms, skins and accessible controls"] --> Flow["Resolve club, destination, person and action"]
    Flow --> Sign["Personal sign-in · separate Group approvals"]
    Flow --> Work["Club actions · set up, manage, read, reply"]
    Work --> Check{"Access for this action"}
    Check --> Sign
    Sign --> State[("Private grants, consent, offers and recovery")]
    Check -->|"Personal club"| Direct["Direct roster adapter"]
    Check -->|"Group club"| Native["Native role adapter"]
    Direct --> HP[("Personal Host PDS · roster")]
    Native --> GH[("Group host · roles and Space policy")]
    Work --> Setup["Creation, offers, appointments and handover"]
    Setup --> State
    Setup -->|"Personal invitations"| Direct
    Setup -->|"Group provisioning and roles"| Native
    Work --> Data["Club identity and ordered Topics"]
    Data -->|"Current clubs"| Fixed["Existing settings and Topic keys"]
    Data -->|"Club profile and Topics"| GH
    Data --> Catalog[("Public catalog · Episode and release IDs")]
    Work --> Discussion["Personal Posts, Thread selection and Reply links"]
    Discussion --> Authors[("Authors’ PDSes · club records")]
    Work --> Spoilers["Viewer consent and spoiler decisions"]
    Spoilers --> Watch[("Viewer PDS · Personal watch Space")]
    Spoilers --> Data
```

**Read a Reply.** Resolve a validated destination and authenticate the viewer. Verify current personal access, check the Topic’s spoiler policy against optional personal progress, then release only permitted content. Recheck after slow reads before disclosing private material. Keep the exact Reply and parent through pagination. If access cannot be confirmed, withhold the content. A landing page visible by link grants no discussion access.

**Edit the welcome.** Verify the organizer’s personal identity and separately approved authority for this Group, Space and action. Recheck at the actual write. The Group writes the welcome in this club’s Space, leaving community metadata alone. A Reply always uses its author’s identity. On policy mismatch, stop. Never try a different adapter after refusal.

**Leave a club.** Require separate author-only cleanup consent before participation. Suppress contributions while removal is pending. Preserve other people’s Replies without attribution to the departed author. Delete only after confirmed departure and verify absence independently. Withhold affected content if the history is uncertain. A role downgrade to Reader or a disconnected organizer session alone does not trigger deletion. The [provider obligations](../../integration/two-pds/conditional-delete.md) still include safe removal across identical record recreation. [Departure](../adr/0009-club-departure-and-deletion.md) needs ordered departure evidence, complete inventory and a provider-enforced re-entry block across clients.

## Audit of the eight areas

| Area | Keep | Change or prove |
| --- | --- | --- |
| Provisioning and membership | [Publication drafts and permanent Space paths](../../src/club-publication.mjs#L1-L48) | Add Group provisioning, separate invitations from Group admission and club role acceptance, and replace [one rehearsal per DID](../../src/club-onboarding.mjs#L16-L31). Rework both [publication transactions](../../src/club-publication.mjs#L98-L125) that equate viewer and authority. Never mirror roles into direct grants. |
| OAuth and storage | [Site sign-in](../../src/atproto.mjs#L152-L175) and [browser binding](../../src/atproto.mjs#L216-L219) | The [installed SDK](atmosphere-groups-architecture.md#split-authority-from-participation) drops the approver. Bind issuer, client, browser, Group, approving person, exact Space and scope. Reject missing or swapped approvers. [Subject-based replacement](../../src/atproto.mjs#L177-L209) can displace another organizer. Test restart, refresh and independent revocation. |
| Access | [Freshness checks](../../test/club-access-freshness.test.mjs) | Separate reading, posting, organizing and reviewing. The [grant parser](../../src/atproto.mjs#L54-L85) requires read and create together. Replace Host shortcuts in routes, [My clubs](../../src/my-clubs.mjs#L142-L150) and [departure](../../src/club-departure.mjs#L62-L104). |
| Topics and schedules | [Canonical Episode binding](../../src/club-topics.mjs#L30-L35) and distinct releases | Replace a fixed release list for Groups with verified Group-authored Topics, including empty ones. Preserve existing keys for personal clubs. |
| Posts and Replies | [Personal record format](../../lexicons/clubpost.json), [Thread selection and parent links](../../src/club-threads.mjs) | Adapt [reads](../../src/club-space.mjs#L345-L366) and [writes](../../src/club-space.mjs#L421-L456). Both use the current Topic lookup and access checks. Keep personal writers distinct from managers. |
| Navigation and permanent links | [Reply destination and fragment handling](../../public/club-destination.mjs) | [Account return](../../src/club-account.mjs#L11-L23), [consent](../../src/club-consent.mjs#L17-L20) and [routes](../../src/server.mjs#L962-L976) know today’s Topics. Validate local path syntax first. Resolve private Topics after access is verified. Moving a personal club to another authority changes identifiers. |
| Presentation, accessibility and localization | [Trusted designs](../../src/club-skins.mjs), [style contract](../adr/0006-club-skins-and-content.md) and test coverage | [Rendering](../../src/club.mjs#L396-L412) still assumes the launch show. [Skin controls](../../src/server.mjs#L1006-L1014) look up the authority as a profile. Supply explicit Group and organizer identity, add localized role and consent copy, and retest accessibility. |
| Catalog and viewing | [Public identifiers](../adr/0001-episode-records-are-portable-identifiers.md) and [personal watch records](../../src/watch.mjs) | The current club displays [spoiler text](../../src/club.mjs#L520-L554). Integrate optional viewer permission and warnings **before** exposing titles, previews or Replies. An unknown mark needs a warning. Reading never marks watched. |

## Keep these responsibilities distinct

| Concern | Proposed production rehearsal | Independent reference alpha |
| --- | --- | --- |
| Scope | [One fresh Group per new club](../drafts/neuromancer-groups-migration.md). Existing personal Spaces keep their own links and policy. | [One Group can run several clubs](../drafts/tv-club-groups-alpha/builder/README.md). Connect an existing Group or create one inside TV Club. |
| Artwork | Personal ownership under [ADR 0007](../adr/0007-host-uploaded-club-artwork.md) pending a replacement decision. The [PDS path](../../src/club-cover-pds.mjs#L48-L72) assumes the Space authority owns the art. Resolve this conflict before enabling uploads on Group clubs. | [Separate Group artwork Space](../drafts/tv-club-groups-alpha/builder/RECORDS.md), approved record URI and CID, separate permission and separate public approval. |
| Moderation | [Proposed private reports](../tv-club-reporting-and-hosts.md). Keep confidential case content away from a Group-wide queue. | A club Moderator handles only assigned cases. App hiding is reversible and leaves the original on the author’s PDS. |
| Product presentation | Keep the distinctive skins and test them against the new flows. | Require clear identity, audience and accessible controls. A client chooses its presentation. |

## Evidence and next test

Offline checks used synthetic data. A full member grant and full Host grant passed the current parser. Read alone and management alone did not. The route lookup recognized Episode 1 and rejected an arbitrary new Topic. The six snapshots for series, season, episode, clubpost, watch and watchspace matched byte for byte. [The 17-Post exercise](tv-club-groups-implementation-choice.md#compare-the-same-product-outcomes) checked already authorized records only.

The [host trial](atmosphere-groups-host-trial.md) verified personal Posts through independent clients with a broad default member role. The [browser trial](atmosphere-groups-browser.md) verified two independent read-only approvals for memberspace policy metadata with the host’s test client. Neither exercised TV Club’s complete Group path.

**Audience test before enrollment.** Check default, assigned and imported rights together. Test nonparticipating founders, administrators and ordinary members against a synthetic Post. In a second client, try a fresh personal read by address and a read through the host index. An authorized Reader must succeed. If a nonparticipant can read by either route, [stop enrollment](../drafts/neuromancer-groups-migration.md#membership-contract-to-test).

**Decision test.** Start with one Episode, two independently authorized organizers and a Reader. Let Kai edit the welcome without reading Posts. Add Contributor rights explicitly and verify Kai’s Reply is personal. Revoke one organizer across restart, change a role during a delayed read, and repeat applicable checks with a personal club. Retain the shared approach only if both models pass through the same discussion code without bypassing permissions.
