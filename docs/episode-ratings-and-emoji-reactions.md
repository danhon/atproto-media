# Episode ratings and emoji reactions

Design draft. The proposal gives a fan two independent actions on an episode. A **rating** is the fan’s own one-to-five-star assessment. An **emoji reaction** is a public expression about the episode. Each lives in the fan’s AT Protocol account and follows them between compatible apps.

## Episode page

| Control | Behavior | Audience |
| --- | --- | --- |
| **Your rating** | Pick one to five whole stars. Pick a different value to replace it. **Clear rating** removes it. Empty means unrated. | Private to the fan and apps they authorize for ratings. |
| **React publicly** | Choose ❤️ Loved it, 😂 Funny, 😮 Surprised, 😢 Sad, or 😬 Tense. A different choice replaces the previous reaction. Selecting the active choice removes it. | Eligible public reactions count on the episode page. The author’s account publishes the source record. |

Place the controls beside the episode title or watch history. Give the stars a keyboard-accessible radio group and the emoji buttons accessible names, counts, and pressed states. Show the audience beside each control before any action. Confirm the stored value after a save. A pending write, declined permission, provider outage, or uncertain outcome has its own status. A rating and a reaction can coexist. Each leaves watch history, text replies, and the other control alone.

Start with private ratings because a fan may want a personal log without publishing a judgment or giving others evidence of what they watched. Start with public emoji because it gives the release-night discussion a quick social signal. A later **Publish rating** action could create an independent public record by explicit choice. Keep public scorecards and rating averages outside the first release. Any future scorecard should declare its source coverage and include only ratings shared for that purpose.

## Candidate AT Protocol records

These names and fields are for review before Lexicon registration. Both records point to the full DID-based AT URI of an exact `com.verylittlegravitas.media.episode` record. Resolve a share link through the instance’s normal resolver before writing. Use the catalog URI without a content CID so a corrected title or air date keeps the same target. A remake, a separate cut, or another publisher’s record keeps its own address. [Episode identity decision](adr/0001-episode-records-are-portable-identifiers.md) · [AT URI specification](https://atproto.com/specs/at-uri-scheme)

| Candidate | Required fields | Storage |
| --- | --- | --- |
| `com.verylittlegravitas.media.rating` | `episode` is the episode AT URI. `stars` is an integer from 1 through 5. `updatedAt` is the time of the explicit rating action. | The fan’s own Personal Space of type `com.verylittlegravitas.media.ratingspace`, with key `self`. Give this Space its own permission scope. |
| `com.verylittlegravitas.media.reaction` | `episode` is the episode AT URI. `emoji` is one fully qualified Unicode emoji. `updatedAt` is the time of the explicit reaction action. | The fan’s public repository. Request create, update, and delete permission for this collection on first use. |

Both candidates use `key: "any"` with a specified application key of lowercase hexadecimal `SHA-256(UTF-8(episode))`. The author’s DID, the storage boundary, and the collection scope the key. The same episode and author therefore have one current record of each type. The emoji is content, so replacing it updates the record at the same key. Validate the address and recompute the key from the episode at read time. The rating contract is supported only inside the verified Personal Space. A public repo record claiming that type is outside the contract and is ineligible for import or display. [AT record keys](https://atproto.com/specs/record-key) · [Spaces data and permissions](https://atproto.com/guides/spaces-data)

For *73 Yards*, both candidate records use key `07705d0c30f64ddcc6166761086a1011ca1e1b855f4361a366428cdf1b2fcd18`. Example values for an illustrative four-star rating and a surprised reaction follow.

```json
{
  "$type": "com.verylittlegravitas.media.rating",
  "episode": "at://did:plc:3hadxdhrffrhzzbgki2tqty5/com.verylittlegravitas.media.episode/doctor-who-2024-73-yards",
  "stars": 4,
  "updatedAt": "2026-12-04T22:00:00Z"
}
```

```json
{
  "$type": "com.verylittlegravitas.media.reaction",
  "episode": "at://did:plc:3hadxdhrffrhzzbgki2tqty5/com.verylittlegravitas.media.episode/doctor-who-2024-73-yards",
  "emoji": "😮",
  "updatedAt": "2026-12-04T22:01:00Z"
}
```

Store the exact Unicode sequences carried by the palette. In particular, the heart is `U+2764 U+FE0F`. Writers use the configured palette. Readers can retain a valid unrecognized emoji without grouping it with a different one or showing it in the default picker. Validate emoji identity in addition to length. A single grapheme can also be an ordinary letter. Keep the initial picker free of custom blobs and shortcodes. [Unicode Emoji](https://unicode.org/reports/tr51/) · [Lexicon grapheme constraints](https://atproto.com/specs/lexicon)

## Writes, visibility, and portability

- **Create, replace, and clear.** Send the desired value or an explicit clear command, so a network retry cannot invert a toggle. For public edits and clears, use the record CID as a compare-and-swap guard. If a create races with another client, reload the record and let the user resolve any different value. In the Personal Space, use the same stable key with `create`, `put`, and `delete`. The latest accepted Space mutation supplies the value when the host lacks a conditional write. Verify the outcome from the provider before retrying an uncertain write. Preserve unknown compatible fields on replacements. [Repository update](https://github.com/bluesky-social/atproto/blob/main/lexicons/com/atproto/repo/putRecord.json) · [Repository deletion](https://github.com/bluesky-social/atproto/blob/main/lexicons/com/atproto/repo/deleteRecord.json) · [Spaces writes](https://atproto.com/guides/spaces-data#writing-records)
- **Private read and export.** Fetch ratings only with an authorized user session and a verified Personal Space policy. Start the Space on the first explicit save. A host without Spaces support or the necessary account key leaves ratings unavailable. Show the fan’s rating on the authenticated page and offer export through an authorized client. Keep ratings, rating counts, and timestamps out of public APIs, HTML shown to guests, link previews, shared caches, and telemetry. A second app with consent can read the same record and edit or clear it. If the catalog withdraws the episode, preserve the original reference in the owner’s export and still allow the owner to clear the record. Test a PDS move separately with the same DID and transferred private data. [Spaces data](https://atproto.com/guides/spaces-data) · [Account migration](https://atproto.com/guides/account-migration)
- **Public read and counts.** Start with eligible reactions from the pilot’s verified set of authors and label the counts accordingly. Include one current valid reaction per author per exact episode URI. Recheck source availability, account state, and applicable visibility before serving even the count. Apply the app’s suppression rules before counting. Omit entries whose visibility is unknown and distinguish unavailable totals from zero. Show counts without a roster of reactors in the first release. An optional index can use Jetstream to discover updates and use verified repo state for ordering, updates, deletes, and availability. [Directory visibility decision](adr/0002-directory-entries-preserve-source-visibility.md) · [AT Protocol sync](https://atproto.com/specs/sync)
- **Evolution.** Keep existing text `reply` records readable and keep ratings and emoji reactions independent. A cross-catalog import keeps the original episode reference and provenance when an exact match is unavailable. An incompatible change to the rating scale, key rule, or accepted subject kinds needs a new candidate contract and a migration plan. Shared emoji contracts should be adopted where their subject and lifecycle rules match. [Evolution policy](../public/docs/evolution.md)

Popfeed’s public review record supports TV episodes and requires a 0–10 integer rating. The record also requires an identifiers object, whose individual provider fields are optional. Use this format as the first public rating or review interoperability target. Require an exact episode crosswalk and permission to publish before translating a private score into a public record. BookHive also keeps ratings on account-owned records for books. [Popfeed interoperability check](research/popfeed-interoperability.md) · [BookHive schema](https://github.com/nperez0111/bookhive/blob/main/lexicons/book.json)

The Atmosphere community’s emoji reaction discussion proposes a generic, CID-bearing target and explores custom emoji support. Test interoperability before registering an episode reaction Lexicon. The pilot requires reactions to remain attached across catalog metadata edits. [Atmosphere reaction proposal](https://discourse.atmosphere.community/t/reaction-lexicon/1467)

## Pilot acceptance

Use *73 Yards* and two clients. Save four stars privately, read it from the second authorized client, change it to three, then clear it. Check the signed-out page, API, and preview after each step. Publish 😮, change it to 😬, then remove it. The public count should move from one bucket to the other and then disappear. Test concurrent edits, a lost save response, author restriction or deletion, an unavailable source, and the same episode after a catalog metadata correction. Test a second account so the key and permissions cannot cross authors. Keep the private portion pending until a Spaces-capable test account can complete the live round trip.
