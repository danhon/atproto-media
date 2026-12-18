# Library Lexicon and TV Club

18 December 2026 · [Research index](README.md) · [Upstream proposal at 6ca7f6e][proposal] · [Author’s forum discussion](https://discourse.atmosphere.community/t/a-shared-library-record-for-games-books-movies-and-more/1617)

**Try a read-only “Want to watch” view after the alpha opens.** Someone who saved a Show in another app could select it in TV Club, choose a Season and preview a new club. Keep creation a separate, deliberate action. The draft is worth testing before we design a personal library format. It adds no dependency to the Neuromancer opening or Groups migration.

## What can travel between apps?

The [item schema][item] describes one person's relationship with one work. Its required fields are `subject`, `status` and `createdAt`. The draft covers planned, in-progress, paused, finished and abandoned works, a wishlist, optional ratings and earlier runs. Lists, reviews and membership are separate concerns. The author is seeking feedback. Adoption and a live exchange between independent TV clients remain unverified.

| Input | TV Club interpretation |
| --- | --- |
| [Subject][defs] with type `tvShow` and a catalog `uri` | Resolve the URI and verify the trusted publisher, [series record](../../lexicons/series.json) and subject type. A Show can have several Seasons. Ask which one to use. |
| External identifiers such as `tmdbTv`, IMDb or TVDB | Treat as matching evidence. Our [mapping record](../../lexicons/mapping.json) targets Episodes. A Show ID needs independent verification at Show level. Keep title-only, conflicting and ambiguous matches unresolved. |
| Planned or in progress | Display the viewer’s stated status. Offer no automatic invitation, membership, publication or progress update. Keep unknown statuses neutral. |
| Episode count, percentage or finished status | Show as a summary only. Continue checking each [private watch mark](../../lexicons/watch.json) for spoiler guidance. A record creation or progress update time says nothing about when a particular Episode was watched. |
| Rating or earlier run | Keep the original subject and scale. A 1–10 Show rating cannot populate a [private one-to-five-star Episode rating](../episode-ratings-and-emoji-reactions.md). |

## What the schema accepts

I loaded the pinned [definitions][defs] and [item][item] into `@atproto/lexicon` 0.7.24 and ran `Lexicons.validate` on four fictional inputs locally. This is the first input.

```json
{
  "$type": "community.lexicon.library.item",
  "subject": {
    "type": "tvShow",
    "title": "Signal House",
    "uri": "at://did:web:catalog.example/com.verylittlegravitas.media.series/signal"
  },
  "status": "community.lexicon.library.item#inProgress",
  "createdAt": "2026-12-18T12:00:00Z",
  "progress": {
    "unit": "episode",
    "current": 3,
    "total": 10,
    "updatedAt": "2026-12-18T12:00:00Z"
  }
}
```

| Change from example | Validator | Reader consequence |
| --- | --- | --- |
| None | Accepted | Resolve the catalog address separately. |
| Remove only `subject.uri` | Accepted | Type and title alone cannot establish identity. |
| Set `current` to 11 | Accepted | Withhold the inconsistent 11 of 10 summary and ask for clarification. |
| Set `current` to −1 | Rejected | Skip the invalid item. |

No live account, catalog lookup or provider write was involved. The results establish the shape a reader can encounter. They do not demonstrate private storage or successful synchronization.

## Feedback for the proposal

Upstream [question 8][questions] asks whether TV progress needs more than an episode count. Alex marked Episodes 1, 2 and 3 as watched. Sam marked 1, 2 and 5. Both summaries would show 3 of 10. Only Alex has marked Episode 3. Even a last-seen coordinate loses gaps, and [numbering can vary](provider-numbering.md).

Keep counts as summaries. Document whether each count covers a Show, Season or viewing run. For exact history, let authorized clients resolve individual Episode AT URIs separately. [Popfeed](popfeed-interoperability.md) offers a useful comparison because some items carry individual coordinates or identifiers even when viewing dates are missing.

Ask how clients should discover private library data without publishing their viewing history. The existing [Personal Space declaration](../../lexicons/watchspace.json) lists only the watch collection. A private library trial needs a separately verified storage contract and authorization. Keep library data out of club rosters, public previews and automatic exports.

## When to proceed

1. Load synthetic items from a second client. Verify one known series, two same-title Shows, a conflicting URI and external ID, and a missing record. Only an unambiguous match should offer Season selection. Cancel and verify zero writes.
2. Test duplicate records. The [draft key rules][rules] propose `tmdbTv` for shows and a TID fallback. Prefer the latest `statusChangedAt` for a confirmed duplicate. If timestamps are missing or tied and statuses disagree, surface the conflict. Preserve the original records.
3. Repeat the skipped-Episode example in two clubs. Neither status changes nor library removal may alter watch marks, spoiler warnings or club access. Check account switching and revoked access with a second client.
4. Consider writes only after verifying namespace ownership, an interoperable audience model and explicit consent. For public repo edits, test the proposal’s `swapRecord` conflict handling and preservation of unfamiliar fields. Verify equivalent protection separately for private storage. Stop on a stale edit and show the changed record for review.

[proposal]: https://github.com/mkdvd/library-lexicon/tree/6ca7f6ea5d6464db3a4d54d7a85e7d4389f17f6b
[item]: https://github.com/mkdvd/library-lexicon/blob/6ca7f6ea5d6464db3a4d54d7a85e7d4389f17f6b/community/lexicon/library/item.json
[defs]: https://github.com/mkdvd/library-lexicon/blob/6ca7f6ea5d6464db3a4d54d7a85e7d4389f17f6b/community/lexicon/library/defs.json
[questions]: https://github.com/mkdvd/library-lexicon/blob/6ca7f6ea5d6464db3a4d54d7a85e7d4389f17f6b/README.md#open-questions
[rules]: https://github.com/mkdvd/library-lexicon/blob/6ca7f6ea5d6464db3a4d54d7a85e7d4389f17f6b/README.md#rules-for-apps
