# Star Trek catalog data

The 4 December 2026 snapshot contains **1,004 television and web installments across 16 series and 54 numbered seasons**, **14 feature films**, and **nine episodes of the scripted audio series *Star Trek: Khan***. The film and audio entries and the boundaries for adjacent productions are documented separately. [Film and adjacent release scope](../../docs/research/star-trek-screen-scope.md)

| Television or web series | Seasons | Installments |
| --- | ---: | ---: |
| The Original Series | 3 | 80 |
| The Animated Series | 2 | 22 |
| The Next Generation | 7 | 178 |
| Deep Space Nine | 7 | 176 |
| Voyager | 7 | 172 |
| Enterprise | 4 | 98 |
| Fables and Folklore | — | 1 |
| Discovery | 5 | 65 |
| Short Treks | 2 | 10 |
| Picard | 3 | 30 |
| Lower Decks | 5 | 50 |
| Prodigy | 2 | 39 |
| Strange New Worlds | 4 | 40 |
| very Short Treks | — | 5 |
| Scouts | 2 | 28 |
| Starfleet Academy | 1 | 10 |

## Provenance and release conventions

TVmaze supplied the structured television data under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The catalog retains factual titles, dates, numbering, IDs, and episode links. StarTrek.com and the rights holders supply release evidence for the supplemental entries. Memory Alpha serves as a coverage cross-check and a reader reference. [TVmaze API and attribution terms](https://www.tvmaze.com/api) · [StarTrek.com series and movies index](https://www.startrek.com/series-and-movies) · [Memory Alpha coverage policy](https://memory-alpha.fandom.com/wiki/Memory_Alpha:Content_policy)

The TVmaze installments and their season positions follow its numbering. It gives separately indexed parts of *Encounter at Farpoint* and *Broken Bow* their own IDs, while the feature-length *Lost and Found* premiere occupies one position and gives *Prodigy* 19 entries in Season 1. *The Cage* has its own seasonless record with the 1988 U.S. broadcast date. Its earlier VHS edition combined color and black-and-white footage. [TVmaze’s The Next Generation listing](https://www.tvmaze.com/shows/491/star-trek-the-next-generation/episodes) · [TVmaze’s Enterprise listing](https://www.tvmaze.com/shows/714/star-trek-enterprise/episodes) · [TVmaze’s Prodigy listing](https://www.tvmaze.com/shows/49333/star-trek-prodigy/episodes) · [Memory Alpha’s history of The Cage](https://memory-alpha.fandom.com/wiki/The_Cage_(episode))

`firstAired` generally follows the U.S. TVmaze dates. The NBC premiere of *The Man Trap* was on 8 September 1966, two days after the CTV premiere. *Prodigy* Season 2 retains its 1 July 2024 Netflix date. France.tv carried all twenty episodes on 22 March 2024. Local syndicated dates can vary. The inventory dates *Improbable Cause* and *The Die is Cast* to their respective April 24 and May 1 syndication weeks. [StarTrek.com on the CTV premiere](https://www.startrek.com/news/the-star-trek-canadian-connections-you-may-have-missed) · [Mikros Animation on Prodigy’s regional release](https://www.mikrosanimation.com/en/project/star-trek-prodigy-season-2/) · [Improbable Cause](https://reactormag.com/star-trek-deep-space-nine-rewatch-improbable-cause/) · [The Die is Cast](https://memory-alpha.fandom.com/wiki/The_Die_is_Cast_(episode))

The official *very Short Treks* release schedule supplies five seasonless shorts. The sole released *Fables and Folklore* short, *The Young Hunter*, has a 2003 original release date and a 2014 StarTrek.com republication. *Scouts* includes the November 2026 *Holodeck Rescues* installments #17 and #18, whose Nick Jr. uploads supply the release dates. The cited November schedule also lists #19. It awaits a confirmed release. The inventory covers released installments and omits undated seasons, announced episodes, panels, compilations, aftershows, and trailers. [StarTrek.com’s very Short Treks schedule](https://www.startrek.com/news/star-trek-very-short-treks-announce) · [StarTrek.com’s Fables short](https://www.startrek.com/videos/klingon-fable-the-legend-of-gorath) · [The Young Hunter release date](https://www.imdb.com/title/tt21087378/releaseinfo/) · [Nick Jr.’s Scouts playlist](https://www.youtube.com/playlist?list=PLQq7IVO7-BloFsCeWVHTyy7XYfaHHd_Ne) · [Reported November schedule](https://www.nickalive.net/2026/10/november-2026-on-nickelodeon-usa.html)

## Regenerate the television snapshot

Run the importer to fetch the TVmaze inputs and apply the curated dates, identity links, and extra shorts in [television-supplement.json](television-supplement.json). Review the proposed snapshot before replacing [television.json](television.json).

```sh
node scripts/import-star-trek.mjs > /tmp/star-trek-television.json
diff -u data/star-trek/television.json /tmp/star-trek-television.json
node --test test/star-trek-data.test.mjs
```

For offline regeneration, run `node scripts/import-star-trek.mjs --source-dir DIRECTORY` with the saved TVmaze responses for each numerical `tvmaze` series ID. Name the responses `ID-show.json` for `/shows/ID`, `ID-seasons.json` for `/shows/ID/seasons`, and `ID-episodes.json` for `/shows/ID/episodes?specials=1`. Both commands write the normalized snapshot to stdout.
