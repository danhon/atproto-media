# AT Protocol interoperability research

Start with the question you need to answer. The recommendations below reflect the evidence available on 18 December 2026. The [roadmap](../../ROADMAP.md#atproto-media-interoperability) tracks planned work, [decisions](../adr/) record commitments and [live acceptance](../LIVE-ACCEPTANCE.md) defines what must pass before opening.

The [December 18 Atmosphere Lexicon survey](atmosphere-lexicon-survey.md) covers video metadata, private calendars, personal libraries, ratings, links, themes, access changes and audio.

## Catalog and releases

| Question | Recommendation and evidence | Next check |
| --- | --- | --- |
| Can we read community video records? | The [video draft](atmosphere-lexicon-survey.md#video-metadata) embeds Show metadata and requires Episode coordinates. | Compare a double premiere and a renumbered special with TitleGraph and our catalog. |
| Can guests RSVP in another calendar app? | The [private calendar Space](atmosphere-lexicon-survey.md#private-calendars) includes events and RSVPs. | Test a private screening across clients without exposing attendance on the public release calendar. |
| Can two catalogs identify the same Episode? | Keep stable [Episode addresses](../adr/0001-episode-records-are-portable-identifiers.md). The [TitleGraph reader](titlegraph-compatibility.md) translated eight sampled Filmograph episodes. | Recheck the two failing examples on schema changes. Use [numbering claims](provider-numbering.md) and [ambiguous examples](episode-disambiguation.md) to test conflicting sources. |
| How do other apps know when to watch? | Use [calendar events](episode-event-interoperability.md) for releases. Preserve the Episode when a date changes. | Check that two simultaneous premieres resolve to different Episodes in both clients. |
| What else should be portable? | Review proposed [credits](television-credits.md), [franchises](franchise-collections.md) and [broadcast imports](broadcast-imports.md) separately. | Test against [television edge cases](television-edge-case-fixtures.md) before changing identifiers. |

## Personal libraries and progress

| Question | Recommendation and evidence | Next check |
| --- | --- | --- |
| What does a viewer want to watch? | Try [Library Lexicon](library-lexicon.md) for Show status. Local validation of the draft accepts a catalog AT URI and also accepts ambiguous records. | Preview a matched Show from another client with no writes. Let the viewer choose a Season separately. |
| Which Episodes has someone seen? | Keep exact marks in the [private watch log](../drafts/tv-club/flair-and-watch-log.md). [Popfeed records](popfeed-interoperability.md) can identify some Episodes. Library counts cannot establish which ones. | Check a skipped Episode across two clubs and a [second authorized client](../../integration/two-pds/README.md). Never infer spoiler clearance from a count. |
| Can we reuse reviews or ratings? | Evaluate [public Popfeed reviews and private club features](tv-club-popfeed-comparison.md) separately. Keep [private Episode ratings and public reactions](../episode-ratings-and-emoji-reactions.md) distinct. | Verify subject, scale, provenance and audience before offering an import. |

## Communities and discussions

| Question | Recommendation and evidence | Next check |
| --- | --- | --- |
| Can viewers bring a theme from another app? | [Skin research](tv-club-skinning.md) recommends trying Mode before defining a new record. | Compare DesignTXT tokens and verify that members can return to Standard appearance. |
| Can organizers share authority? | [Atmosphere Groups](tv-club-atmosphere-groups-comparison.md) worked in a [disposable host trial](atmosphere-groups-host-trial.md) and a [browser rehearsal](atmosphere-groups-browser.md) with a test client. Review [privacy](atmosphere-groups-privacy.md) and [provider requirements](../drafts/groups-and-spaces-requirements.md) before enrollment. | Follow the [Neuromancer migration proposal](../drafts/neuromancer-groups-migration.md). Prove independent organizer grants in TV Club and verify departure from another app. |
| Does removal end access everywhere? | Hold native Groups enrollment. The [audience experiment](../../integration/atmosphere-groups/audience.md) found continued reads after role loss and an imported grant outside the role list. [Departure and deletion](../adr/0009-club-departure-and-deletion.md) also require action on the author’s PDS. | Compare fresh and existing clients after removal. Verify [conditional deletion](../../integration/two-pds/conditional-delete.md) and block re-entry until cleanup completes. |
| Where would Groups fit in TV Club? | Start with the [architecture map](tv-club-groups-architecture-map.md), [implementation recommendation](tv-club-groups-implementation-choice.md) and [effort estimates](atmosphere-groups-architecture.md). | Compare the [independent reference exercise](../drafts/tv-club-groups-alpha/README.md) with actual provider capabilities. |
| Where can fans discuss an Episode? | Try [atmoBB](tv-club-atmobb-comparison.md) for public threads and [Colibri](tv-club-colibri-comparison.md) for announcements. See [forum patterns](tv-club-forum-prior-art.md) and [rich posts](tv-club-rich-posts.md) for client design. | Follow an [Episode discussion link](../tv-club-episode-discussions.md) to the intended conversation. Recheck [source visibility](../adr/0002-directory-entries-preserve-source-visibility.md) before showing previews or counts. |
| How does Media Discussions find public conversations? | Use [Constellation backlinks](prior-art.md#backlinks-and-private-watch-history) for discovery and test [Semble collections](prior-art.md#discussions-groups-and-curation) for curator selections. | After the [PoC freeze](../../ROADMAP.md#media-discussions-proof-of-concept), remove a selection and restrict a source independently. Check that each disappears from the appropriate directory. |

The [original survey](prior-art.md) covers additional candidates including Constellation, Semble, Frontpage, Margin, BookHive and Teal. Use the focused reports above for later findings. Check [namespace changes](lexicon-namespace-lifecycle.md) before depending on a draft identifier.

When adding a comparison, link it from the relevant question, cite the source revision or observation date, say what was actually tested and name the next check that could change the recommendation.
