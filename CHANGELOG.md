# Changelog

## Unreleased

- Revise the [independent TV Club brief](docs/drafts/tv-club-groups-alpha/README.md) after the first build. Version 2 tests whether readers agree on history and whether cleanup retries preserve later contributions.

- Verify [two organizer approvals](docs/research/atmosphere-groups-browser.md#organizer-write-rehearsal) across restart, disconnect and demotion. Keep Groups adoption on hold after [testing access](integration/atmosphere-groups/audience.md) with existing clients and imported permissions.

- Start the [Atmosphere Groups production experiment](docs/drafts/neuromancer-groups-migration.md). Test two organizers in the current sign-in client and verify a dedicated Reader role across two disposable PDSes. Deployed clubs still use personal hosting.
- Verify [author-only consent after removal](integration/two-pds/cleanup-consent.md) in a disposable browser rehearsal. Safe deletion and production authorization remain unverified.
- Test [private spoiler decisions](test/club-spoilers.test.mjs) for skipped episodes, missing progress and book spoilers. Browser integration and viewer consent remain open.

- Check the audience in **My clubs** and the visibility editor. **Share club link** and **Share message** recheck access before showing a permanent address and what a signed-out visitor may see.
- [Compare two private cover inventories](docs/club-cover-rehearsal.md#dry-run) against host decisions. An empty slot alone cannot confirm retirement.
- Rehearse member departure, immediate hiding and private recovery with fictional accounts. The [deletion checks](docs/LIVE-ACCEPTANCE.md#if-safe-space-deletion-is-unavailable) now cover an identical replacement before the first delete. Real Space deletion and club opening remain blocked.

- Show who can see the club page and discussion, including before posting or replying. Recheck membership after delayed viewer authorization and before showing clubs in My clubs.
- Keep cover removal controls consistent with current publication status and reject stale retries. [Safe deletion of Space covers and Posts](integration/two-pds/conditional-delete.md) still requires provider support.

- Retry a complete but initially unbound Neuromancer calendar while the catalog refreshes. The [opening check](docs/LIVE-ACCEPTANCE.md#public-preflight) still requires ten verified bindings to the expected publisher.

- Keep a newer cover cleanup check pending when an older retry finishes late. A previous public withdrawal can no longer confirm removal of a newly published cover. [Automatic removal of members-only records](integration/two-pds/covers.md#provider-requirement-for-safe-member-removal) still requires provider support.

- Compare the [seven fansite concepts and TV Club designs](design/club-skins/README.md) with the same fictional content. Use the [launch checklist](docs/LIVE-ACCEPTANCE.md#before-opening-tv-club) for the account and device rehearsals.
- Recheck membership before showing private club pages, posts, artwork and My clubs entries. Keep flat replies linked across pages and offer Retry when a linked reply is missing.
- Preserve the selected reply through sign-in, signup and Space consent. A valid message key wins over a conflicting reply fragment.
- Add an [opt-in cover rehearsal](docs/PILOT.md#pds-cover-rehearsal) with members-only PDS uploads, separate approval of a public image and description, and withdrawal retries. The [read-only inventory](docs/club-cover-rehearsal.md#dry-run) reports counts for migration planning. Existing uploads require an explicit host decision.

- Require [visibility previews and signup from private links](docs/adr/0008-club-visibility-and-signup.md) and [host PDS covers](docs/adr/0007-host-uploaded-club-artwork.md) for opening. Each existing upload needs verified migration or explicit retirement by its host.

- Choose Orbital 9, Night Shift or Glass Garden in [Edit club page](public/docs/club.md#edit-the-club-page). Members can switch to standard appearance without losing their place in a discussion. [The opening selection](https://github.com/danhon/atproto-media/issues/118) includes Orbital 9.
- Return to account selection when switching accounts before creating a club. The new host lands on their own setup.

- [Start a thread or reply before the premiere](https://github.com/danhon/atproto-media/issues/121) in Introductions, Teaser impressions and Expectations. Existing messages stay readable at the same links under **Earlier messages**.

- Document the [web alpha decision for host-uploaded club artwork](docs/adr/0007-host-uploaded-club-artwork.md), including proposed Space access checks and separate consent for public artwork.
- [Check TitleGraph schema changes](docs/research/titlegraph-compatibility.md#reviewing-a-schema-change) against the read-only 0.1.16 adapter. The comparison flags changed fields and tests episode addresses, parent links and provider claims with archived Lexicons.
- Separate TV Club deployment checks from 73 Yards discovery checks. Pause PoC work until the Neuromancer web alpha opens.
- [Review the proposed Neuromancer catalog](https://media.experiments.verylittlegravitas.com/catalog/review/neuromancer) in a browser. Expand any record to check its address, parent links and JSON.
- Prepare the *Neuromancer* series, Season 1 and ten episode records for publication. Show the verified episode AT URI across clubs while preserving release links and calendar identities.
- Add an opt-in, email-only host waitlist to TV Club. The form and receipt show how to leave. Operators can skip pending requests and find a specific address privately. Approved hosts can create an account during the signup rehearsal. Existing invitations bypass the list.
- Preserve invitation results across restarts without replaying membership changes. Show read-only members their rights before they compose, retain verified posts when a later page is rate-limited and explain confirmed provider limitations.
- Label *73 Yards* as a Media Discussions proof of concept. Live sign-in requires the configured tester. Without one the PoC stays read-only. TV Club keeps its own sign-in.
- Separate [project aims](public/docs/project-aims.md) and [TV Club launch requirements](ROADMAP.md#neuromancer-alpha-launch), including canonical episodes before opening and private watch marks by premiere.
- Return **Page unavailable** if a member loses access while a private club discussion is loading.
- Run [both sites locally](README.md#run-locally) with `npm run dev`. Use [`npm run dev:club`](CONTRIBUTING.md#try-a-club-with-fictional-accounts) to rehearse sign-in, invitations, private clubs and replies with fictional accounts.
- Use `main` for development, deployment and scheduled security checks.

## 0.1.0-alpha.48

- Let hosts of rehearsal clubs restrict their landing page and schedule to invited members. Use a generic unavailable page for guests and preserve the original invitation through sign-in and Space consent.

## 0.1.0-alpha.47

- Let a native pilot member verify their current permission to reply from an iPhone.

## 0.1.0-alpha.46

- Add a rehearsal for creating an Atmosphere account with Bluesky from a TV Club invitation. After signup, guests return to the same club, thread, or reply. Hosts still decide who has Space access.

## 0.1.0-alpha.45

- Add **My clubs** to signed-in navigation so hosts and members can reopen their clubs in one place.

## 0.1.0-alpha.44

- Enable the two-host Neuromancer rehearsal. Each enrolled host can create and name a separate invitation-only club.
- Give Neuromancer releases shared episode pages. Existing published event links redirect there while club invitations and threads keep their own destinations.
- Add a quick guide for Neuromancer alpha testers.

## 0.1.0-alpha.43

- Limit the size of identity documents and OAuth provider responses read when signing in to TV Club with an Atmosphere account. Visitors can retry when their provider returns an oversized document.
- Verify a member’s claimed handle and DID before accepting an invite by handle. Hosts can still use a DID directly.

## 0.1.0-alpha.42

- Add level-filtered operational events for the media catalog and TV Club. The pilot selects DEBUG through launch. Operators can inspect safe outcomes in VictoriaLogs without collecting club identities, private links, OAuth material, or post contents in the application logs.

## 0.1.0-alpha.41

- Give hosted club setup, publication and recovery one set of rules. A host can retry an interrupted setup with the same Space and choose its initial name until publication succeeds.

## 0.1.0-alpha.40

- Add TV Club to the Home Screen once for all your clubs. Shared links open their club or discussion, and offline visits show a reconnect screen.
- Let signed-in members return to their last club from the TV Club homepage.
- Give site sign-in, Space grants, and reviewed invitations dedicated modules. Reject stale consent callbacks and preserve the result of a confirmed invitation when it is retried.
- Recheck Bluesky Directory entries against current Curator decisions before serving episode pages and JSON.

## 0.1.0-alpha.39

- Let hosts review and invite several accounts from search, their public Bluesky follows, a list, or a starter pack.
- Keep the invite draft scoped to the current host session and club, and show which accounts gained access or need a retry.

## 0.1.0-alpha.38

- Remember one Atmosphere account across TV Club and ask for Space access as each club needs it.
- Put host authorization behind **Manage club** and keep discussion links and existing club OAuth callbacks working.

## 0.1.0-alpha.37

- Give the Neuromancer pilot a permanent club address and let hosts add readable links under their verified Atmosphere handles.
- Keep earlier club links, OAuth clients, and release calendar identities working.
- Add a draft TV Club homepage and track its launch design sprint.
- Document episode and broadcast disambiguation with SNL, BBC, and PBS cases.

## 0.1.0-alpha.36

- Test and document the draft franchise collections with Battlestar Galactica, Detective Conan, Power Rangers, and The Simpsons.
- Document the proposed permanent club addresses and host-scoped aliases.

## 0.1.0-alpha.35

- Let the designated test account create, name, and share a separate invitation-only Neuromancer club.

## 0.1.0-alpha.34

- Use “Atmosphere account” in sign-in, invitations, and the TV Club style guide.

## 0.1.0-alpha.33

- Label the host’s club name field and show where the public name appears.

## 0.1.0-alpha.32

- Check invitation-only Space access on club discussions and guard profile and appearance saves against concurrent edits.
- Recover discussion discovery when pending links become unavailable and include approved visible Bluesky discussions in the episode API.
- Add show share cards and align spoiler guidance, threaded patterns, and OpenAPI with the pilot.
- Share thread ordering and model episode and pre-premiere topics explicitly.

## 0.1.0-alpha.31

- Document how people can choose independent catalog, resolver, and discussion curators while keeping saved episode references.

## 0.1.0-alpha.30

- Publish the project aims and architecture diagram for the media catalog, TV Club, and interoperability.

## 0.1.0-alpha.29

- Show names and avatars on TV Club threads and posts.
- Import a public Bluesky profile into a club profile, or set a club-specific name, bio, and avatar. Link to Bluesky for account-wide profile edits.
- Publish the recurring Lexicon and AT Protocol conformance review.

## 0.1.0-alpha.28

- Let invited TV Club members start threads and reply to individual messages within an episode. Keep earlier episode messages reachable as thread starters.
- Browse threads by recent replies or oldest first, with paged history and links to individual replies.
- Add a Spaces overview and a design for private reporting and co-hosting.

## 0.1.0-alpha.27

- Remove scripted questions from TV Club discussions. Keep the topic titles, spoiler guidance, and episode links.

## 0.1.0-alpha.26

- Publish the TV Club style guide and interactive pattern library at `/docs/patterns`.
- Share typography, spacing, focus, buttons, form fields, and notices across the pattern examples and the club and episode pages.
- Show public Bluesky avatars, display names, and handles in the shared account picker, with initials when a photo is unavailable.

## 0.1.0-alpha.25

- Focus the homepage and public navigation on TV discussions, shows, and clubs.
- Share episodes at durable show-qualified URLs. Preserve legacy aliases, API routes, existing discussion links, and AT URIs.
- Serve TV Club on a dedicated public origin with a preview redirect. Keep existing invitations, calendar UIDs, and active club sessions usable.

## 0.1.0-alpha.24

- Discover public Bluesky links automatically when a moderator opens an episode. Keep curator approval and anonymous visibility checks.
- Add Share on Bluesky and complete the episode preview metadata with the public thumbnail.
- Document a proposal for episode share URLs, browse paths, and a separate TV Club hostname.

## 0.1.0-alpha.23

- Link episode pages directly to their published events in Smoke Signal and atmo.rsvp. The calendar and episode pages read the same configured event publishers.
- Publish separate BBC One and Disney+ release records for the Doctor Who special *Joy to the World*.

## 0.1.0-alpha.22

- Infer midnight US Eastern for a streaming episode premiere with an announced day and no reported start time. Label the inference in shared events and keep the announced day in the club calendar download.
- Use the reported Disney+ start time for *73 Yards* and preserve the existing event addresses.

## 0.1.0-alpha.21

- Add a signed-out episode release calendar that reads shared AT Protocol event records from configured publishers. Filter by show, distinguish scheduled broadcasts from release days, and open the same records in external event apps.
- Include the show title in standalone Doctor Who event names and preserve both existing event addresses.
- Rehearse a breaking catalog migration for the current Doctor Who production and its Christmas special *Joy to the World*. Verify the old record addresses and links and a repeat plan with zero writes.
- Document the television cases most likely to require catalog changes, including regional splits, alternative numbering, editions, and release dates without a time.

## 0.1.0-alpha.20

- Verify the published episode consistently across URL resolution, episode mappings, and Bluesky submission, approval, and display, even when the app browses a different catalog.

## 0.1.0-alpha.19

- Give the club a full-width landing page and a host editor for its title, invitation, and optional uploaded cover. Use a solid background by default and include uploaded artwork in share previews.

## 0.1.0-alpha.18

- Guide club hosts through Space setup, member invitations, and link sharing. Tell signed-in viewers when an invitation or renewed authorization is required.
- Add separate pre-premiere discussions for introductions, teaser impressions, and expectations. Flag discussion history that may be incomplete.

## 0.1.0-alpha.17

- Add public Bluesky account typeahead to episode sign-in, club sign-in, and club membership controls. Accept exact identifiers alongside suggestions.

## 0.1.0-alpha.16

- Fix club and second-client watch sign-in by validating the SDK’s callback nonce against its stored browser binding before exchanging the authorization code.

## 0.1.0-alpha.15

- Publish the Markdown guides as static HTML with shared navigation, section links, and access to the original Markdown.
- Document hosting the Neuromancer club Space from the operator’s personal ATProto account.

## 0.1.0-alpha.14

- Add individual episode broadcast and streaming release events using the community calendar Lexicon. Expose every Neuromancer episode’s event on the club page and retain Apple’s release-day precision in iCalendar.

## 0.1.0-alpha.13

- Add the Neuromancer TV Club with Apple’s release calendar, separate episode discussions, and invitation-only ATProto Space support.

## 0.1.0-alpha.12

- Backfill the television compatibility fixtures for Battlestar Galactica, Detective Conan, Power Rangers and The Simpsons. Browse productions independently and preserve absolute episode numbers, specials, and web installments in the episode catalog.

## 0.1.0-alpha.11

- Keep published episode paths and ordinal aliases bound to their original records through numbering and season changes. Use season record keys for browse paths when display numbers are absent or repeated.
- Recheck static discussion sources before listing them in HTML or JSON. Omit the source link and its metadata when anonymous visibility cannot be verified.

## 0.1.0-alpha.10

- Keep published catalog browse pages and URL resolution tied to a verified repository snapshot when the catalog is available. Report missing or temporarily unavailable records without falling back to stale published claims.

## 0.1.0-alpha.9

- Link verified BBC Programme Identifiers from the catalogue and programme guides. Publish exact episode PID claims through an additive manifest and preserve the existing record addresses.
- Keep the full app homepage at `/` and group catalog season and episode browsing by show. Add catalog routes for franchises and show seasons.
- Add all eight *Blade Runner 2099* episodes with their official Prime Video episode links.

## 0.1.0-alpha.8

- Include the documented local episode identifier in HTTP mapping results backed by a public PDS.
- Define additional compatibility fixtures for reboots, remakes, adaptations, standalone specials, and alternate cuts.

## 0.1.0-alpha.7

- Document Lexicon evolution, forward migration, and export compatibility. Link the policy from the public reference, SDK and conformance guides, and agent discovery.
- Record the franchise schema review and the follow-up work on stable alias bindings.

## 0.1.0-alpha.6

- Add franchise, series, and season browsing for the Whoniverse, Star Trek, and Widow’s Bay. Recognized episode aliases resolve to existing episode addresses and share pages.
- Backfill Star Trek television and web installments, including both Short Treks series, and add separately sourced film and audio inventories.

## 0.1.0-alpha.5

- Backfill 1,046 Doctor Who releases, including the complete main television run through 2025 and 154 supplemental releases. Add browseable season groups, paginated record results, episode discussions, and source attribution.
- Add a scoped, create-only backfill manifest and publisher. The original pilot manifest and all published identifiers are preserved.

## 0.1.0-alpha.4

- Enable the public episode pilot with a designated test account, a separate OAuth client for private watch verification, and a public health and share-preview checker.

## 0.1.0-alpha.3

- Add a searchable, signed-out browser for the published catalog, with hierarchy, mapping details, and links to the publisher’s records.
- Add readable Lexicon pages with field requirements, examples, and publication status alongside the raw JSON.

## 0.1.0-alpha.2

- Move the unpublished candidate Lexicons to `com.verylittlegravitas.media` and prepare a create-only, verified publication of four television catalog schemas and 38 records.
- Validate DID record references, hierarchy and calendar dates. Reconcile bounded mapping snapshots from configured publishers and stop showing links when current claims are unavailable or conflict.
- Validate native public reactions on read and write, recheck eligible Bluesky reply context, and verify the owner and policy of private watch Spaces before use.
- Add a strict read-only TitleGraph adapter and record the incompatibilities found in two publicly readable episode hierarchies.

## 0.1.0-alpha.1

- Start the episode pilot with *Doctor Who: 73 Yards* and all ten *Widow’s Bay* episodes, each with an official Apple TV link.
- Document the public HTTP endpoints, DID-based references, mapping trust, discussion visibility, and personal watch Space at `/docs`.
- Expose a versioned index of Lexicon JSON files and an implementation guide discoverable through `/llms.txt`.
- Publish a Python conformance runner, an independent implementation guide, an agent skill, read-only OpenAPI definitions, client screenshots, and a draft SDK roadmap.
