# AT Protocol TV discussions roadmap

Help fans find discussions about a TV show or episode and participate wherever they already post. Keep episode references, watch history, and published curation usable by independent apps. The active product scope is TV discussions and clubs.

The next pilot exercise is to host an invited Neuromancer club and see whether people return for a second episode discussion. In parallel, finish the public discovery and private watch acceptance checks. [Pilot retrospective and priorities](docs/reviews/pilot-retro-2026-12-04.md)

The host has verified sign-in as `danhon.com`. The next club acceptance check is to invite a second Spaces-capable account, exchange a message in a pre-premiere discussion, and confirm that a fresh request loses access after revocation. [Host and invitations](https://github.com/danhon/atproto-media/issues/33) · [Pre-premiere discussions](https://github.com/danhon/atproto-media/issues/34)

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
- **Cross-host participation.** Use the verified Bluesky pilot as a baseline for a Blacksky-hosted account. Check participation and private watch reads in a second authorized client, and verify that Blacksky-Only content never appears in public directory output. Test account migration separately. [Blacksky verification](https://github.com/danhon/atproto-media/issues/13) · [Account migration](https://atproto.com/guides/account-migration)
- **Anonymous SDK.** Verify TypeScript catalog reads and link resolution against the published catalog and independent conformance fixtures. [SDK issue](https://github.com/danhon/atproto-media/issues/15)

## Parked media and companion experiments

Revisit these ideas after the TV discussion and club flows have been exercised. [Later milestone](https://github.com/danhon/atproto-media/milestone/3)

- **Albums as a schema check.** Before settling the shared discussion, linking, and curation records, test them against one album and its deluxe edition. Use that exercise to check the model before expanding the product beyond TV. [MusicBrainz release groups](https://musicbrainz.org/doc/Release_Group)
- **Mouse Party.** Revisit how it could work alongside the app after the episode pilot. [Mouse Party](https://ftrain.github.io/mouseparty/)

Re-run the pinned TitleGraph translation checks whenever the upstream catalog schemas or the local catalog contract changes. [Maintenance issue](https://github.com/danhon/atproto-media/issues/19)
