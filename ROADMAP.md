# ATProto Media roadmap

One roadmap tracks [TV Club](#neuromancer-alpha-launch), the [Media Discussions PoC](#media-discussions-proof-of-concept) and [shared infrastructure](#atproto-media-interoperability). Each has its own GitHub milestone and acceptance criteria. [Project aims](public/docs/project-aims.md)

**Current priority is opening the Neuromancer web alpha.** The 73 Yards PoC is frozen until approved hosts can actually create clubs and the opening is recorded in [#57](https://github.com/danhon/atproto-media/issues/57). A shared defect that breaks the host or member journey belongs in the launch tracker. PoC results have no bearing on opening.

## Neuromancer alpha launch

[Working on the launch?](docs/launch.md) Pick a task, trace a request and rehearse with two clubs.

**Target December 30, 2026. Deadline January 1, 2027.** Open club creation at least three weeks before the [January 22 double premiere](https://www.apple.com/tv-pr/originals/neuromancer/). Hosts should be able to start an invitation-only club, invite friends and talk before the show airs. Dates use Pacific time. [Launch tracker](https://github.com/danhon/atproto-media/issues/57) · [Milestone](https://github.com/danhon/atproto-media/milestone/5)

### What we already have

Enrolled rehearsal hosts can create separate clubs with the same name. Each has its own permanent link, Space, roster and discussions. Hosts can restrict the landing page and calendar to members. Every current topic supports [plain-text threads and replies](https://github.com/danhon/atproto-media/issues/121). Rehearse an exchange in Introductions and repeat it in Episode 1. [Club guide](public/docs/club.md) · [Current limitations](docs/tv-club-threaded-discussions.md#alpha-compatibility)

The installable web app offers **My clubs**, returns members to a discussion after sign-in and shows a reconnect screen offline. [Browser tests](scripts/verify-tv-club-browser.mjs) use fictional accounts. The launch still depends on [two independent hosts](https://github.com/danhon/atproto-media/issues/58) creating and testing their clubs on [physical iPhones](https://github.com/danhon/atproto-media/issues/59) with real Spaces.

### Working back from premiere

| Date | What to verify |
| --- | --- |
| **Dec 18** | Install from Safari, sign in from an invitation, post a reply and reopen the thread from the Home Screen. Check offline recovery, expired sessions, keyboard focus, screen reader labels and spoiler guidance. [Device checklist](docs/tv-club-pwa.md#device-acceptance) · [Design work](https://github.com/danhon/atproto-media/issues/61) |
| **Dec 21–23** | Watch two first-time hosts create clubs, invite members and revoke access. Confirm that a rename preserves the link, a member invited only to one club cannot read the other’s posts, and a host can participate in another club without management rights there. Record difficulties, owners and retests in [#56](https://github.com/danhon/atproto-media/issues/56). |
| **Dec 28** | On the deployed candidate, run the [TV Club preflight with catalog checks](docs/LIVE-ACCEPTANCE.md#public-preflight) and [private club rehearsal](docs/PILOT.md#private-club-rehearsal). Verify the 12 catalog records below and check all ten release links and topics across both clubs. Follow each premiere event signed out to its own shared episode page. Record the candidate revision, report owner and rollback revision in #57. |
| **Dec 30** | After the checks pass, let approved hosts start clubs and invite friends. Offer other prospective hosts an email-only waitlist. Share the [alpha guide](public/docs/alpha.md). Use Jan 1 as the latest launch date. |
| **Before Jan 22** | [Verify the double premiere](https://github.com/danhon/atproto-media/issues/95) with [private watch marks](https://github.com/danhon/atproto-media/issues/96) and [spoiler warnings](https://github.com/danhon/atproto-media/issues/97). Recheck both premiere topics, viewing links and release times. [Premiere checks](docs/LIVE-ACCEPTANCE.md#before-the-double-premiere) |

### What must be ready

**Before opening club creation**, repeat the [December 16 live comparison](https://github.com/danhon/atproto-media/issues/76#issuecomment-7780593748) on the release candidate. All ten references matched in each of two independently created clubs. The publisher has [published and read back the 12 catalog records](https://github.com/danhon/atproto-media/issues/93) for *Neuromancer*, Season 1 and ten episodes linked to both parents. For each original release slot, both clubs’ topics and the public episode page must resolve to the same episode AT URI. The two premiere episodes must remain distinct. Preserve episode identities, event record keys, existing links and calendar UIDs when dates, provisional titles or numbering change. [Contributor checks](docs/launch.md#verify-the-episode-references)

**By the January 22 double premiere** TV Club must support private watch marks in the viewer’s Personal Space. Permission is optional for each viewer. Warn before showing spoilers when any covered episode is unwatched or unverified. Allow entry without recording a watch. [Spoiler controls](docs/tv-club-threaded-discussions.md#spoiler-controls)

### Opening dependencies

**December 18 · Opening is blocked.** Personal hosting is the candidate. Safe deletion (#137) blocks both cover cleanup (#133) and departure (#138). Verify migration or retirement (#134) after #133. Keep the [Groups decision](#atmosphere-groups-production-experiment) separate.

| Who can proceed now | Next evidence |
| --- | --- |
| Dan and phone testers | Run the [installed iPhone journey #59](https://github.com/danhon/atproto-media/issues/59), including signup, invitation return and bundled skins. Record device and accessibility results. Recruit two first-time hosts for [#56](https://github.com/danhon/atproto-media/issues/56). |
| Dan as waitlist operator | Use the [local rehearsal](docs/research/host-waitlist-options.md) to practise review and enrollment. Verify the mailbox, screen reader, deployed privacy and provider journey against the [intake checklist](docs/LIVE-ACCEPTANCE.md#before-host-intake-opens) in [#94](https://github.com/danhon/atproto-media/issues/94). Intake can open independently once those checks pass. |
| Provider prototype contributor | [Port the disposable patch to TypeScript #145](https://github.com/danhon/atproto-media/issues/145). Reproduce the baseline, patched build and CID-only control. A source patch alone cannot qualify a provider for #137. |
| Premiere contributors | The [two-club rehearsal](test/club-progress.test.mjs) simulates consent and clearing. Verify real Personal Space consent and safe clearing in [#96](https://github.com/danhon/atproto-media/issues/96). In parallel, test browser history, refresh and phone return to a spoiler-protected Reply in [#97](https://github.com/danhon/atproto-media/issues/97). Both are due for January 22. |

**December 28 decision.** If the provider, departure or cover checks remain unverified, [hold new host enrollment](docs/LIVE-ACCEPTANCE.md#if-safe-space-deletion-is-unavailable) and continue rehearsals. A waitlist can operate independently after its own checks pass. Record the decision and next retest in [#57](https://github.com/danhon/atproto-media/issues/57).

- **[Creation](https://github.com/danhon/atproto-media/issues/129).** Require an explicit choice between **Invited members only** and **Anyone with the link**. Preview the signed-out page and link before publishing. A private club must never appear unlisted, even during retries.
- **[Joining](https://github.com/danhon/atproto-media/issues/130).** Offer the same generic account creation screen for private and unknown links. Verify a fresh account reaches the exact original reply after invitation and Space consent. Rehearse unlisted links too. Signup grants no membership.
- **[Safe Space deletion #137](https://github.com/danhon/atproto-media/issues/137) blocks opening under either hosting model.** The [disposable PDS prototype](integration/two-pds/conditional-delete-pds/README.md) protected covers and Posts in 12 tests. The CID-only control erased identical replacements. Require [documented provider support](integration/two-pds/conditional-delete.md), safe version handling across restores and migrations, and independent readback on the candidate. Keep automatic cleanup disabled until qualified.
- **[Covers #131](https://github.com/danhon/atproto-media/issues/131).** [Editor and cleanup #133](https://github.com/danhon/atproto-media/issues/133) depend on #137. Verify host and member grants in both visibility modes. Check separately approved public renditions through the public repository. Require [verified migration or explicit host retirement](https://github.com/danhon/atproto-media/issues/134) for every existing upload.
- **[Departure #138](https://github.com/danhon/atproto-media/issues/138).** Under [ADR 0009](docs/adr/0009-club-departure-and-deletion.md), leaving or removal must immediately hide contributions and prevent their return. The [two-PDS experiment](integration/two-pds/departure.md) reproduced three unsafe deletes. Require #137 and [real provider checks](docs/LIVE-ACCEPTANCE.md#verify-departure-and-deletion) before opening or publishing the deletion promise.

### Atmosphere Groups production experiment

[Milestone 11](https://github.com/danhon/atproto-media/milestone/11) · [Decision #139](https://github.com/danhon/atproto-media/issues/139) · [Rehearsal and stop conditions](docs/drafts/neuromancer-groups-migration.md)

**Can Kai take over Friday Night while Sam keeps the same Reply link?** Try this in an isolated copy of the existing app. Keep Spaces for discussions and personal PDSes for Posts. Give each new test club a private Group with its own DID and native roles. Keep a personal club as the control. The deployed app stays on personal hosting. The independent reference build tests the written spec separately.

| Order | What to prove |
| --- | --- |
| Start together | [#140 passed in isolation](docs/research/atmosphere-groups-browser.md#organizer-write-rehearsal). [#141 remains on hold](integration/atmosphere-groups/credential-expiry/EVIDENCE.md). Retained credentials read new Posts nearly ten minutes after role loss. Individual grants allowed fresh reads after Group exit and were invisible to an Organizer without reading access. |
| After #141 | [Read and reply in Episode 1 through the current UI #143](https://github.com/danhon/atproto-media/issues/143) using a preconfigured Group. After both #140 and #141, [create the Group and invite people from TV Club #142](https://github.com/danhon/atproto-media/issues/142). |
| After both journeys | [Rehearse handover, removal and rollback #144](https://github.com/danhon/atproto-media/issues/144). Record what a second client can still read and what the provider enforces when TV Club is offline. |

**December 28 review.** Keep Groups experimental and #142 and #143 blocked pending [verifiable audiences and club-specific revocation](docs/drafts/groups-and-spaces-requirements.md). Record the recommendation in #139 and the opening decision in #57. Personal hosting remains the candidate and must pass all opening checks independently. A Groups switch requires full qualification and explicit approval. Hold enrollment if neither qualifies. Do not transfer existing clubs or private history.

**Work that survives either outcome.** Continue [phone and skin checks](https://github.com/danhon/atproto-media/issues/118), [audience comprehension](https://github.com/danhon/atproto-media/issues/136), [waitlist readiness](https://github.com/danhon/atproto-media/issues/94), [private cleanup consent](https://github.com/danhon/atproto-media/issues/138), and [read-only cover inventory](docs/club-cover-rehearsal.md#dry-run). Test the member journey and Reply return under both policies. Keep host-specific migration and new personal-host features on hold during the experiment. Progress on [watch marks](https://github.com/danhon/atproto-media/issues/96) and [spoiler warnings](https://github.com/danhon/atproto-media/issues/97) remains due for the premiere.

### Open launch work

- **Club skins.** Compare the [seven concepts with the implemented designs](design/club-skins/README.md) on phones and [choose one to four more fansites](https://github.com/danhon/atproto-media/issues/118) alongside Orbital 9 and standard appearance. Check that members recognize each club and can read and reply in both. [Opening and host CSS criteria](#club-themes)
- **Host onboarding.** Approved hosts can create an account during [setup](https://github.com/danhon/atproto-media/issues/58). Existing invitations bypass the email-only waitlist.
- **Joining and recovery.** Check [account switching](https://github.com/danhon/atproto-media/issues/67), [unsupported providers](https://github.com/danhon/atproto-media/issues/79), [read-only membership](https://github.com/danhon/atproto-media/issues/74) and [partial history](https://github.com/danhon/atproto-media/issues/78). Retrying a [confirmed invitation after restart](https://github.com/danhon/atproto-media/issues/72) must preserve a later revocation. Keep [provider signup](https://github.com/danhon/atproto-media/issues/86) in rehearsal until verified.
- **Public addresses.** A release points to a shared episode. An invitation or reply points into one club. Rehearse the [event link cutover](https://github.com/danhon/atproto-media/issues/76) with both old and corrected links, preserving event identities. [Address decision](docs/adr/0004-public-launch-links.md)
- **Readiness.** Resolve [launch-critical findings](https://github.com/danhon/atproto-media/issues/45). Check the [homepage](https://github.com/danhon/atproto-media/issues/66), [launch identity](https://github.com/danhon/atproto-media/issues/62), invitations and previews on a narrow screen.

The [native TestFlight beta](https://github.com/danhon/atproto-media/issues/60) is a separate stretch goal. Aim for an internal build by Dec 18 and external review by Dec 21 if signing, account isolation, invitation handling, reading, replies and support are ready. The web launch can proceed independently. [Native milestone](https://github.com/danhon/atproto-media/milestone/6)

## Club themes

**Required to open.** Hosts can choose the standard reading design or one of two to five trusted [fansite designs](https://github.com/danhon/atproto-media/issues/100#issuecomment-7748185269). **Orbital 9 is required for launch.** Choose the other one to four fansites after comparing the seven designs on phones. Night Shift and Glass Garden are also available for rehearsal. Apply each skin across the whole club, including schedules, topics, thread lists, discussions, individual replies and member presentation. The default uses the same [versioned styling interface](docs/adr/0006-club-skins-and-content.md). Hosts can set the club name, welcome message, cover and alt text. Members can switch to standard appearance while keeping the host’s content.

**Host uploads.** Covers must use the [host’s PDS](docs/adr/0007-host-uploaded-club-artwork.md) before opening. Unlisted clubs can offer a separately approved public rendition. Keep background tiles, badges and other decorations in [#110](https://github.com/danhon/atproto-media/issues/110) during alpha.

**During the web alpha.** Add custom section names, badges, signatures and separate background uploads. Prioritize [host-written CSS and the stylesheet editor](https://github.com/danhon/atproto-media/issues/100). Compare the sandboxed and parsed approaches against all seven fansites. Club creation can open with trusted skins while the host CSS review is pending.

**Before enabling custom CSS**, demonstrate that a host’s stylesheet cannot reach account controls, private data outside its authorized view or another club. Keep real club identity, permissions, spoiler gates, posting, moderation and a switch to standard styling under app control. Test the same restrictions in preview and publication, including network access, private artwork and keyboard navigation. [First contribution](docs/launch.md#pick-a-task)

**After alpha.** Sharing, importing, remixing and publishing portable skins are outside alpha scope. [#92](https://github.com/danhon/atproto-media/issues/92) tracks whether an existing theme format can carry the design across clubs and clients. [Skinning research](docs/research/tv-club-skinning.md)

## Copy editing and localization

The web alpha can open in English. Every trusted skin must keep controls and content usable with expanded labels, right-to-left layout and non-Latin text. A clipped Reply control blocks opening. An unfinished translation can wait.

Keep one source catalog for app copy, with stable message keys and English values in `copy/en/messages.json`. Translations use the same keys. The AppView supplies structured episode, resolver, and release data and uses the catalog when it renders TV Club HTML. [Localization tracker](https://github.com/danhon/atproto-media/issues/102)

- **Web server.** Format labels, headings and access messages into the initial HTML with FormatJS.
- **Browser.** Receive ready-to-use labels and the message patterns needed for interactions on that page. The invite button uses the same key on the server and in the browser as the selection changes.
- **iPhone after the web alpha opens or concludes.** Generate a versioned Xcode String Catalog (`.xcstrings`) from the keys the SwiftUI app uses. Keep iPhone-specific wording in the same source catalog.

Start with the invitation copy trial. Edit one label and the confirmation message and refresh the web page. Check zero, one, and several invitees, expired sign-in, revoked access, and English fallback. Use stable IDs, typed arguments, and explicit plural rules so the native export can preserve the same meaning. Then move other screens and guides into the shared workspace, preserving URLs. [Invitation trial](https://github.com/danhon/atproto-media/issues/103) · [Delivery design](docs/research/localization.md#use-the-catalog-across-the-app) · [Library comparison](docs/research/localization.md#edit-to-preview-differential)

<a id="1-episode-pilot"></a>
## Media Discussions proof of concept

**Frozen until the TV Club web alpha opens.** Keep the existing site available and the regression suite running. Pause feature work, curation, participant sessions and PoC acceptance checks. The target date alone does not lift the freeze. After [#57](https://github.com/danhon/atproto-media/issues/57) records the opening, revisit [#2](https://github.com/danhon/atproto-media/issues/2) and re-triage the [paused issues](https://github.com/danhon/atproto-media/issues?q=is%3Aopen+label%3Apaused).

Success means a signed-out visitor finds a conversation they missed, follows it to the source and stops seeing it if the source restricts it. Only the designated tester signs in for live writes. The [PoC milestone](https://github.com/danhon/atproto-media/milestone/2) retains *73 Yards* and *Widow’s Bay* as examples, with checks for [resolution and attachment](https://github.com/danhon/atproto-media/issues/3), [source visibility](https://github.com/danhon/atproto-media/issues/30), [curator decisions](https://github.com/danhon/atproto-media/issues/73), [share previews](https://github.com/danhon/atproto-media/issues/4) and [participation and watch portability](https://github.com/danhon/atproto-media/issues/6).

<a id="2-post-pilot-interoperability"></a>
## ATProto Media interoperability

Use the [interoperability research index](docs/research/README.md) to compare recommendations, supporting evidence and open questions across projects.

The [Atmosphere Lexicon survey](docs/research/atmosphere-lexicon-survey.md) informs three [interoperability trials](https://github.com/danhon/atproto-media/milestone/1) outside the opening criteria. Compare [community video with TitleGraph #146](https://github.com/danhon/atproto-media/issues/146) using a double premiere and conflicting Episode numbers. Try a [private watch party and RSVP #147](https://github.com/danhon/atproto-media/issues/147) in two clients without changing the public schedule. Evaluate [private ratings #148](https://github.com/danhon/atproto-media/issues/148) before choosing an Episode rating format.

An independent developer should be able to publish a catalog, resolve a link and read the same episode and release records without running either app. Keep routine tests local. Run the [optional integration test with two disposable PDSes](integration/two-pds/README.md) to check authorization, private watch portability, cross-server threads and revocation. Keep physical-device and provider checks in the [live rehearsal](docs/LIVE-ACCEPTANCE.md).

**Proposal.** [Help viewers find the right conversation for an episode](docs/tv-club-episode-discussions.md). Try public atmoBB discussion links and Colibri release announcements while keeping each club’s membership, watch history and posts private.

- **Independent clients.** Verify the [read-only TypeScript SDK](https://github.com/danhon/atproto-media/issues/15), a second Spaces client and [Blacksky participation](https://github.com/danhon/atproto-media/issues/13). Test migration separately. Recheck [TitleGraph translation](https://github.com/danhon/atproto-media/issues/19) when schemas change.
- **Personal libraries.** After the alpha opens, try a [read-only Library Lexicon preview](docs/research/library-lexicon.md) in [#149](https://github.com/danhon/atproto-media/issues/149). Match a planned Show from another app, let the viewer choose a Season and verify that a skipped Episode still triggers its spoiler warning. Keep private watch marks independent of library status.
- **Credits.** Test [separate cast and crew records](docs/research/television-credits.md) against broadcast and streaming metadata while preserving existing catalog addresses.
- **Discovery.** Try [public Mastodon links](https://github.com/danhon/atproto-media/issues/7) with visibility and deletion checks. Let readers [switch curators](https://github.com/danhon/atproto-media/issues/9) without losing saved references or threads.
- **Participation.** Test [ratings and reactions](docs/episode-ratings-and-emoji-reactions.md) across clients. Follow the first live exchange with [nested reading](https://github.com/danhon/atproto-media/issues/125). Plan [rich posts](https://github.com/danhon/atproto-media/issues/126), [private drafts](https://github.com/danhon/atproto-media/issues/127) and [reading progress](https://github.com/danhon/atproto-media/issues/128) separately. Explore [co-hosting and reports](docs/tv-club-reporting-and-hosts.md) and [flair](docs/drafts/tv-club/flair-and-watch-log.md).
- **Directories.** Treat [member visibility](https://github.com/danhon/atproto-media/issues/63), [public club listings](https://github.com/danhon/atproto-media/issues/64) and discussion access as separate choices.

## Parked media and companion experiments

After the TV trials, revisit [an album and its deluxe edition](https://github.com/danhon/atproto-media/issues/10) as a schema check and [Mouse Party](https://github.com/danhon/atproto-media/issues/8) as an episode companion.
