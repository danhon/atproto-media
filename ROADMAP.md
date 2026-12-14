# AT Protocol TV discussions roadmap

Help fans find discussions about a TV show or episode and participate wherever they already post. Keep episode references, watch history, and published curation usable by independent apps. The active product scope is TV discussions and clubs.

## Neuromancer alpha launch

**Launch target Wednesday, December 30, 2026. Deadline Friday, January 1, 2027.** Apple lists Friday, January 22 for the two-episode premiere. January 1 is three calendar weeks before it. Launch an installable TV Club web app where people can start their own Neuromancer club, invite members, and open spoiler-free pre-premiere discussions. An iPhone beta in TestFlight is a stretch goal with its own distribution schedule. Dates use Pacific time. [Launch tracker](https://github.com/danhon/atproto-media/issues/57) · [Launch milestone](https://github.com/danhon/atproto-media/milestone/5) · [Apple’s premiere announcement](https://www.apple.com/tv-pr/news/2026/07/apple-tvs-highly-anticipated-cyberpunk-series-neuromancer-hacks-into-san-diego-comic-con-with-first-ever-teaser/)

Each host names their club, gets a shareable link, and controls invitations to its Space. The name is public at launch and appears on the club page and in link previews. Clubs can use the same public Neuromancer schedule and episode references. Each has its own membership, threads, and replies. Two hosts should be able to create clubs independently, and an invitation to one club grants access to that club alone. [Alpha tester guide](public/docs/alpha.md) · [Native iPhone and TestFlight setup](https://github.com/danhon/atproto-media/milestone/6)

### Selected work for the December 11 milestone

| Order | Work | Evidence to collect |
| --- | --- | --- |
| First | Use the club address decision in [#76](https://github.com/danhon/atproto-media/issues/76) to widen creation beyond the designated account in [#58](https://github.com/danhon/atproto-media/issues/58). [#75](https://github.com/danhon/atproto-media/issues/75) shipped retry-safe publication. | Two independent hosts each create *Friday Night Neuromancer*. Their links and Spaces differ. A rename keeps the original link. A member invited to just one can read and reply only there. |
| In parallel | Deliver [#76’s shared episode destinations](https://github.com/danhon/atproto-media/issues/76) and rehearse the event correction. | Follow each premiere event signed out to its own episode. Compare the ten releases across two clubs before updating published records. |
| Before wider invitation testing | Recover a confirmed invitation after restart under [#72](https://github.com/danhon/atproto-media/issues/72). Exercise [unsupported providers](https://github.com/danhon/atproto-media/issues/79), [read-only members](https://github.com/danhon/atproto-media/issues/74) and [partial history](https://github.com/danhon/atproto-media/issues/78) in the join and discussion flow. | Retrying after revocation makes zero additional roster writes. Members see actions they can take and retain verified history during a partial read. The [invitation draft refactor](https://github.com/danhon/atproto-media/issues/77) follows the two-host proof. |

The [physical iPhone rehearsal](https://github.com/danhon/atproto-media/issues/59) can begin on the designated club now. Use the two independent clubs for final cross-club acceptance.

### Critical path

```mermaid
flowchart LR
    identity["Create and address a club"] --> access["Invite and verify Space access"]
    access --> discussions["Read, start, and reply in an episode topic"]
    discussions --> rehearsal["Rehearse two independent clubs on iPhone"]
    install["Install the PWA and return from OAuth"] --> rehearsal
    launchchecks["Verify schedule, sharing, and support"] --> rehearsal
    rehearsal --> recover["Fix blockers and rehearse recovery"]
    recover --> production["Verify the deployed release with test accounts"]
    production --> launch["Open club creation on Dec 30"]
```

1. **Create a club and get a durable link.** A signed-in host can start a Neuromancer club under their own DID. Ask for the club name during setup and show where it will be public before the host publishes. Let the host rename the club from its settings. Bind the share link to the full Space identity and preserve it across renames and creation retries. Public release events link to shared episode pages. Invitations and discussion links identify one club. Public launch starts the durable web address contract. [Launch address decision](https://github.com/danhon/atproto-media/issues/76) Share the public schedule across clubs, with separate topics for both premiere episodes. Keep the episode slot links stable as Apple confirms titles and the catalog publishes the records. The first engineering proof is two different hosts creating distinct Spaces.
2. **Remember the account and join the right club.** Offer one **Sign in** action for TV Club. When someone opens an invitation, use their current Atmosphere account or let them change it. Ask for the selected Space’s permissions as needed and return them to the exact discussion. Offer **Manage club** where the account is the host and request management permission when they use those controls. Verify that one person can host one club and participate as a regular member in another. Check current access before serving each club’s discussions, posts, and profiles. A signed-out, uninvited, or revoked viewer can still use the public schedule. [Sign-in flow](https://github.com/danhon/atproto-media/issues/67) · [Access review](https://github.com/danhon/atproto-media/issues/46) · [Concurrent edit review](https://github.com/danhon/atproto-media/issues/47)
3. **Make installation and the first conversation work together.** Give hosts a clear **Start a Neuromancer club** action and give invitees one obvious next action. Install from an iPhone, reopen the right club from the Home Screen, and return to the intended discussion after consent. Show a connection state offline and keep private responses out of offline storage. In the discussion, show display names and avatars, distinct episode and book spoiler boundaries, a clear way to start or reply, and an older-thread link. Use the existing patterns and check narrow-screen layout, focus, and screen reader announcements. [Spoiler guidance review](https://github.com/danhon/atproto-media/issues/52) · [Pattern library](https://media.experiments.verylittlegravitas.com/docs/patterns)
4. **Rehearse as a small group before opening creation.** Watch first-time hosts and invitees complete both paths on real phones. Include a member using two clubs, a revoked member, a repeated or interrupted create request, and an OAuth expiry. Check public previews and Apple TV links, share the short host and member instructions, and walk through a spoiler or conduct report using the named host or backup contact. Record what people struggled with and the fixes needed for launch. [First-time host and invitee observations](https://github.com/danhon/atproto-media/issues/56)
5. **Release and verify in production.** Confirm the deployed version, exercise club creation, invite, install, post, and revocation with designated test accounts, and follow a published release event to its shared episode page while signed out. Have a named person cover launch support and know how to restore the previous verified release if needed. Open pre-premiere conversations as clubs are created. Recheck both premiere topics and release links before Jan 22.

PWA work can start while the club access model is being proved. The TestFlight track can start once native signing and one authorized Space read are viable. The native beta joins an existing club. Curator switching, broader public discovery, and expanded moderation tooling can continue on their own tracks.

### Working back from premiere

| By | Required web launch | iPhone TestFlight stretch |
| --- | --- | --- |
| **Dec 11** | Use the [PWA spec](docs/tv-club-pwa.md) to start the installable web app. Prove that a second host can create a separate club Space. Review the site sign-in and club authorization flow on two independently addressed club links. Continue the launch-critical review fixes. | Confirm Apple Developer access, signing, and a physical test device. Decide whether a separately authorized Space read and the native sign-in path are feasible on this schedule. Start the native repo when work begins. |
| **Dec 18** | Have self-serve club creation, invitations, and an installable PWA on iPhone ready for a rehearsal. Preserve the intended club or episode across sign-in. Show a clear connection state offline. | Aim for an internal build with sign-in, schedule, threads, and replies in an existing club. Prepare reviewer access and reporting, blocking, and contact details for the external beta. |
| **Dec 21–23** | Rehearse with two hosts and their invitees. Create separate clubs, install from Safari, post and reply, reopen an older thread, and check that one club’s invitation and discussions remain private to it. Verify revocation and walk both January 22 episode paths separately. | Submit by Dec 21 if the build and review materials are ready. Apple reviews the first build submitted for external testers. [External TestFlight process](https://developer.apple.com/help/app-store-connect/test-a-beta-version/invite-external-testers/) |
| **Dec 28** | Resolve rehearsal blockers. With designated accounts, verify club creation, invitations, posting and revocation across two clubs on the deployed release. Recheck share links and previews, the two-episode schedule, and signed-out and cross-club privacy. Confirm who will handle host and member support. | Verify install and participation with the invited beta group if Apple has approved distribution. |
| **Dec 30** | After the production checks pass, open Neuromancer club creation and invitations. Hosts can start their own spoiler-free pre-premiere conversations. Use Jan 1 as the latest launch date. | Offer TestFlight to the cohort if ready. |

[Self-serve club creation](https://github.com/danhon/atproto-media/issues/58) · [PWA launch work](https://github.com/danhon/atproto-media/issues/59) · [TestFlight stretch](https://github.com/danhon/atproto-media/issues/60) · [Review fixes](https://github.com/danhon/atproto-media/issues/45) · [First-time host and invitee observations](https://github.com/danhon/atproto-media/issues/56)

Hosts can assemble an invite batch from account search, people they follow, a Bluesky list, or a starter pack. Use the self-serve rehearsal to verify the basic invite and revoke flow on a second host's Space. The broader invite picker is part of the launch milestone, and Bluesky DM delivery is a separate follow-up. [Host invite picker](https://github.com/danhon/atproto-media/issues/68)

### Design sprints and milestones

Design around one complete journey. A host starts a Neuromancer club, an invitee joins the right Space, and both can find the conversation again for the next episode. Use the existing patterns and test each design against the version people will use. [Launch design track](https://github.com/danhon/atproto-media/issues/61) · [TV Club UX sprint](https://github.com/danhon/atproto-media/issues/35) · [Pattern library](https://media.experiments.verylittlegravitas.com/docs/patterns)

| Sprint | Design work | Milestone and evidence |
| --- | --- | --- |
| **Dec 7–11 · Start and join a club** | Prototype club creation, sharing, and invitation sign-in with two clubs. Make the current club, account, and next action clear in the host, invited, uninvited, wrong-account, and revoked states. | **Dec 11 · Flows ready to build.** A clickable or runnable prototype and a role-and-state map cover both journeys. Record the interaction and copy decisions for self-serve creation and the PWA. |
| **Dec 7–11 · Brand identity** | Define the TV Club wordmark, app icon, accessible color and type, and voice for landing pages, invitations, and access messages. Show how those elements sit alongside the show title, club name, and host-supplied artwork or solid background. Run this alongside the start-and-join sprint. | **Dec 11 · Launch identity ready.** A one-page guide and examples cover the club landing page, invite preview, and app icon. Check wordmark legibility on a narrow phone and icon recognition at Home Screen size. Apply the identity to the Dec 18 PWA candidate and recheck it on Dec 28. [Brand sprint](https://github.com/danhon/atproto-media/issues/62) |
| **Dec 7–11 · TV Club homepage** | Design the signed-out homepage at `tvclub.verylittlegravitas.com/`. Introduce TV Club across shows, feature the Neuromancer launch, and give first-time hosts and returning invitees clear paths. | **Dec 11 · Mobile and desktop concepts ready.** Include the chosen design in the Dec 18 PWA rehearsal and verify the deployed homepage, direct invitation links, and public share preview on Dec 28. [Site homepage](https://github.com/danhon/atproto-media/issues/66) |
| **Dec 14–18 · Install, post, and return** | Walk the working iPhone PWA from shared link to Home Screen, sign-in, first reply, and return to an older thread. Test offline and expired-session recovery. Check spoiler wording, the two premiere entries, narrow-screen layout, keyboard focus, and screen reader labels. | **Dec 18 · Candidate ready to rehearse.** Show the complete Safari and installed-app paths with test accounts. Capture the states and help text that still need work. |
| **Dec 21–23 · Rehearse with first-time users** | Observe two hosts and their invitees creating and joining separate clubs on phones. Check that members return to the right conversation, understand what other people can see, and know whom to contact about a spoiler or conduct issue. | **Dec 23 · Launch fixes chosen.** Record where people struggled. Give each launch fix an owner and a retest. Keep participant evidence in [the existing usability issue](https://github.com/danhon/atproto-media/issues/56). |
| **Dec 28 · Check the production experience** | Retest the rehearsal fixes on an iPhone. Walk club creation, invite links, public previews, the public schedule, discussion access, and host and member help on the deployed release. | **Dec 28 · Production UX verified.** Pass the [production launch checks](#working-back-from-premiere), including fresh revocation, cross-club isolation, and signed-out navigation from an event app to the shared episode. Record any open blockers and verify the fixes before opening club creation. |

Use the same launch identity, invitation flow, and episode journey in the optional TestFlight client. During the pre-premiere weeks, observe whether hosts can run their own clubs and whether members come back to the right topic. [TestFlight stretch](https://github.com/danhon/atproto-media/issues/60)

### Club themes

The design concept is **skinning**. A skin changes how the same club looks while its content, navigation, and controls stay familiar.

Explore skins as something people can share and reuse. Could a host share a club skin that another host applies to a different club or to their own showcase? Which parts work on a landing page, in a discussion, or in a link preview? Decide what travels with the skin, such as colors, type, and background tiles, and what stays with the club, such as its name and show artwork.

TV Club is a TV discussion app with a fansite aesthetic. Carry that identity through the default theme, the patterns, and the host’s customization options.

Use Letterboxd as a reference for a quiet default. Lead with the show, watch schedule, and recent discussions. Use clear sans-serif type and include a low-glare dark theme for watching with the lights off.

Give hosts a few ready-to-use themes, then explore deeper customization in the spirit of GeoCities and MySpace. A host can start from a theme and make it their own with text and link colors, heading type, cover art, and tiled backgrounds. In the design sprint, show the same club in its quiet default and in a full fansite treatment. Preview both on the landing page, in a discussion, and in a shared link.

Use the pattern library to test how far a theme can go while keeping links, focus indicators, and access and spoiler notices readable. Give members a way to use the standard TV Club theme when reading. Keep each club’s appearance separate from its Space address, member access, and posts.

### What we already have

| Layer | Working now | Specified or still to prove |
| --- | --- | --- |
| **Catalog and resolver** | Published series, season, episode, and mapping records. Public search and franchise browsing, exact episode URL resolution, and durable episode links. | Evolution and migration rules, complex TV fixtures, and an independent SDK draft. Show that another client can use the same episode reference. [Catalog reference](public/docs/index.html) · [Evolution](public/docs/evolution.md) · [SDK](public/docs/sdk/spec-and-roadmap.md) |
| **Club and Spaces** | A single hosted Neuromancer club has a landing page, schedule, pre-premiere topics, member-started episode threads and replies, and club profiles. A two-account web rehearsal recorded invitations, posting, and fresh revocation behavior. | Self-serve creation for multiple hosts and access isolation across their clubs are launch work. Private reporting and co-hosting are designed. An independent Spaces client still needs evidence. [Club guide](public/docs/club.md) · [Two-account rehearsal](https://github.com/danhon/atproto-media/issues/33#issuecomment-7445276888) · [Reporting and co-hosting design](docs/tv-club-reporting-and-hosts.md) |
| **Web and iPhone clients** | The browser club runs on the public TV Club hostname. The [PWA spec](docs/tv-club-pwa.md) is in this repo. | Build and rehearse the installable web app. Keep the native spec with the iPhone project when it starts. |
| **Interoperability and curator choice** | Published release events have been read in independent event apps. The episode directory reviews public Bluesky links. | Documented curator choices include a runnable reference curator and separate host and member preferences. Demonstrate switching curators while preserving saved episode references and existing club threads. [Event interoperability](public/docs/events.md) · [Curator design](public/docs/project-aims.md#choosing-curators) |

Use the three pre-premiere weeks to watch hosts create clubs and see how invited members join and return. Look for members finding the right conversation and coming back for the next one. Reuse the catalog, resolver, Space records, and public schedule already in the pilot. Keep curator switching and broader cross-app experiments on the post-pilot track. [Project aims](public/docs/project-aims.md) · [Pilot retrospective](docs/reviews/pilot-retro-2026-12-04.md)

## Copy editing and localization

**Proposal.** Give TV Club and Media Discussions one copy workspace under `copy/`. Put all English interface messages in `copy/en/messages.json` and authored help and public guide pages in `copy/en/pages/`. Give each message a stable name based on the feature and what the message does. Give each page a stable ID and keep its public URL. Copy edits should be confined to `copy/` and visible in a local preview as soon as the page is refreshed.

Inventory server-rendered pages, browser scripts, and static or generated pages across both sites. Include headings, labels, help, errors, empty states, and live announcements. Include accessibility labels, page titles, link previews, app manifest and offline text, and any words embedded in product artwork. Treat club names, posts, catalog titles, and provider text as content supplied by their authors. Keep route names, protocol identifiers, and machine-readable status codes in code.

Use the same message keys in server templates, browser code, and generated pages. Share a key where the meaning and editing intent are shared. Keep context-specific labels separate even when they start with the same wording. Give editors a searchable index of keys and current text, with a preview of the screen and state where each appears. Use whole messages with named placeholders and plural forms. Keep markup and link targets in the renderer, and give translators named slots for links they need to move. Format dates and numbers with the selected locale. [ICU message formatting](https://unicode-org.github.io/icu/userguide/format_parse/messages/)

Trial FormatJS’s `intl-messageformat` for the first journey. Use a single message lookup in the server and static build. Send the browser already formatted text where the page knows the values. Give interactive code the formatter and the messages it needs when values change after the page loads. Keep preview and fallback behavior in the app’s lookup so other code depends on message names and values. [Library comparison and patterns](docs/research/localization.md)

```json
{
  "club.invites.confirm": "{count, plural, =0 {Invite people} one {Invite # person} other {Invite # people}}",
  "club.invites.removeAccount": "Remove {name}"
}
```

1. **Prove the editing workflow on invitations.** Move the host’s invite picker and the member’s access messages into the catalog with the current English wording. Preview zero, one, and many selected accounts, sign-in expiry, and revoked access. Edit one label and one message with a placeholder, then verify both in the local preview without changing templates or scripts.
2. **Extract the rest by journey.** Cover TV Club sign-in, club setup, discussions, and PWA recovery, then Media Discussions browsing, sharing, and watch history. Move public help and guide copy into the same workspace. Track each surface in the inventory until its source is in `copy/`.
3. **Prove the localization path.** Add a test locale with expanded text and different plural cases. Verify accessible names, narrow layouts, browser announcements, and language metadata on both hosts. Fall back to English when a translation is missing. Check duplicate keys, missing English messages, and mismatched placeholders in CI. Keep extraction complete by checking for new UI literals in each migrated surface.

The first deliverable is editable English copy and a tested localization path. Choose the first translated locale and how people select it after the extraction is usable.

## 1. Episode pilot

Use *Doctor Who: 73 Yards* for the discussion pilot. Backfill all ten *Widow’s Bay* episodes during the same stage, with an official Apple TV watch link on every episode page. The public TV catalog and its four Lexicons were verified in `0.1.0-alpha.2`. [Milestone](https://github.com/danhon/atproto-media/milestone/2) · [Catalog release](https://github.com/danhon/atproto-media/releases/tag/v0.1.0-alpha.2) · [Apple TV catalog](https://tv.apple.com/us/show/widows-bay/umc.cmc.1zzly0vah46bnvnwf0qkrjhh2)

- Publish an episode page that guests can read, with a stable HTTPS URL for sharing and a stable AT URI for the media record. Give the show, season, and episode separate records linked by AT URI. Keep broadcast dates and episode numbering in metadata. A fan catalog can publish these records, and a show can optionally have its own account. [AT URI specification](https://atproto.com/specs/at-uri-scheme) · [BBC episode and season example](https://www.bbc.co.uk/programmes/b01n70f3)
- Host a release-night reaction thread that guests can read. Give pre-episode, release-night, and post-episode discussions their own threads when available. Seed the directory with a FanFare or Reddit thread and a Bluesky post that links to the episode. Keep the source visible and link back to the original discussion. A subreddit linking back to the episode page is an adoption signal, as is a fan finding a discussion they would have missed. [FanFare archive](https://fanfare.metafilter.com/archive.mefi)
- Resolve known BBC, IMDb, and episode-page URLs to episode AT URIs using public mapping records that identify who published each claim. Preserve the source link. Let readers choose trusted mapping publishers, and send ambiguous matches to a person for confirmation. A link in a reply can surface that reply in context. The opening post or an explicit curator decision can attach the thread. [IMDb identifier docs](https://data.imdb.com/documentation/key-concepts)
- Require review or a trusted source for inclusion in the default directory. Give moderators a way to remove a thread or suppress a source, apply spoiler rules per discussion, and honor source visibility across public pages, previews, and search. [Spaces guide](https://atproto.com/guides/spaces) · [Bluesky visibility preferences](https://bsky.network/docs/about-bluesky-content/visibility-preferences/)
- Verify sign-in and posting on a Bluesky-hosted account, and read and update private watch history in a second authorized client. Record evidence from the signed-out catalog browser and public Lexicon reference alongside the discussion checks. [Bluesky pilot check](https://github.com/danhon/atproto-media/issues/6) · [Catalog browser](https://github.com/danhon/atproto-media/issues/21) · [Readable Lexicon reference](https://github.com/danhon/atproto-media/issues/20)

### Required share previews

Render Open Graph tags in the initial HTML for public show, episode, and discussion pages. Include `og:title`, `og:type`, `og:url`, `og:description`, `og:image`, and `og:image:alt`. Use canonical HTTPS page URLs, publicly fetchable images, and spoiler-safe copy and artwork. Include `twitter:card` metadata for X. Verify the deployed episode link with Facebook’s Sharing Debugger and an X share preview, then check that restricted discussion content never appears in the card. [Open Graph protocol](https://ogp.me/) · [Facebook sharing guidance](https://developers.facebook.com/docs/sharing/webmasters/)

## 2. Post-pilot interoperability

Exercise the published catalog with an independent TypeScript client, and test discussion discovery and participation across services. [Milestone](https://github.com/danhon/atproto-media/milestone/1)

- **Mastodon and ActivityPub interoperability.** Start by exploring whether public Mastodon posts that explicitly link to an episode can appear in its directory with attribution and a link to the original. Preserve Mastodon visibility settings and test edits and deletions. Scope cross-network posting and two-way replies as separate decisions. [Mastodon ActivityPub docs](https://docs.joinmastodon.org/spec/activitypub/) · [Mastodon post visibility](https://docs.joinmastodon.org/user/posting/#privacy)
- **Portable show curation.** Design a shareable, followable show page that selects sources and discussions. Provide a reference curator others can run. Let hosts set the club’s shared curators and let members choose catalog, resolver, and directory curators for personal browsing. Preserve saved episode references and existing club topics when curators change. [Curator choice design](public/docs/project-aims.md#choosing-curators) · [Curation issue](https://github.com/danhon/atproto-media/issues/9)
- **Episode ratings and emoji reactions.** Test an account-owned star rating and a public emoji reaction against the same stable episode reference. Verify that an independent client can read and edit each with the appropriate permissions. [Design draft](docs/episode-ratings-and-emoji-reactions.md)
- **TV clubs.** Trial the Neuromancer schedule and an invitation-only ATProto Space. Test the host invitation flow, two-client discussion, and separate spoiler boundaries for the premiere episodes. [Club guide](public/docs/club.md)
- **Club access and member directories.** Keep the Neuromancer launch discussions invitation-only. For future clubs, Spaces can support public reading with invited writers, or public reading and posting by eligible AT Protocol accounts. Publishing the member list is a separate choice. Start with a members-only directory and consider public listings separately from discussion access and the host’s management roster. [AT Protocol membership policy](https://github.com/bluesky-social/atproto/blob/main/lexicons/com/atproto/memberspace/policy.json) · [Member directory design](https://github.com/danhon/atproto-media/issues/63)
- **Public club discovery.** Let hosts showcase the public clubs they run and let members choose which public clubs to show on their own pages. Add a directory of public clubs that hosts choose to list, browsable by show. Sharing a club link, listing the club, and showing a person’s affiliation are separate choices. [Public discovery design](https://github.com/danhon/atproto-media/issues/64)
- **Private club names.** Explore a member-only name after launch. Use a generic label on public pages and previews, and only serve a private name after checking membership. Keep the club link independent of the name from the start. Account for earlier public link previews when designing a visibility change.
- **Cross-host participation.** Use the verified Bluesky pilot as a baseline for a Blacksky-hosted account. Check participation and private watch reads in a second authorized client, and verify that Blacksky-Only content never appears in public directory output. Test account migration separately. [Blacksky verification](https://github.com/danhon/atproto-media/issues/13) · [Account migration](https://atproto.com/guides/account-migration)
- **Anonymous SDK.** Verify TypeScript catalog reads and link resolution against the published catalog and independent conformance fixtures. [SDK issue](https://github.com/danhon/atproto-media/issues/15)

## Parked media and companion experiments

Revisit these ideas after the TV discussion and club flows have been exercised. [Later milestone](https://github.com/danhon/atproto-media/milestone/3)

- **Albums as a schema check.** Before settling the shared discussion, linking, and curation records, test them against one album and its deluxe edition. Use that exercise to check the model before expanding the product beyond TV. [MusicBrainz release groups](https://musicbrainz.org/doc/Release_Group)
- **Mouse Party.** Revisit how it could work alongside the app after the episode pilot. [Mouse Party](https://ftrain.github.io/mouseparty/)

Re-run the pinned TitleGraph translation checks whenever the upstream catalog schemas or the local catalog contract changes. [Maintenance issue](https://github.com/danhon/atproto-media/issues/19)
