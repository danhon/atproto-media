# Doctor Who catalog data

The 4 December 2026 snapshot contains **1,046 installments across 41 numbered seasons**. It covers the 892-installment main television run through 2025, plus 154 individually cataloged shorts, editions, and other one-offs. [Episode baseline and research](../../docs/research/doctor-who-backfill.md)

| Era | Numbered installments | Main television specials and film | Additional releases |
| --- | ---: | ---: | ---: |
| 1963–1989 | 694 | 2 | 54 |
| 2005–2022 | 153 | 22 | 98 |
| From 2023 | 16 | 5 | 2 |
| Total | 863 | 29 | 154 |

The main television baseline includes the original broadcasts of missing classic parts, *The Five Doctors*, the 1996 television film, both separately aired parts of *The End of Time*, the 2009 and 2022 Easter specials, all New Year and Christmas specials, and all three 2023 anniversary specials. *The Feast of Steven* aired on Christmas Day 1965 as a numbered part of *The Daleks’ Master Plan*. Two parts of that serial recovered in 2026 retain their November 1965 first-run dates. The announced 2026 Christmas special was canceled. [BBC transmission record](https://downloads.bbc.co.uk/tv/isite-downloads/doctorwho/classic/pasb/daleksmasterplan.pdf) · [BBC Studios archive discovery](https://www.doctorwho.tv/news-and-features/two-missing-doctor-who-episodes-coming-to-bbc-iplayer-this-easter) · [BBC Studios production update](https://www.doctorwho.tv/news-and-features/an-update-on-the-future-of-doctor-who)

## Provenance and licensing

The TVmaze-derived data is attributed to TVmaze and licensed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The importer uses the `specials=1` episode listings for [Classic Doctor Who](https://www.tvmaze.com/shows/766/doctor-who/episodes), the [2005 revival](https://www.tvmaze.com/shows/210/doctor-who/episodes), and the [2023 era](https://www.tvmaze.com/shows/72724/doctor-who/episodes). The supplement uses exact TVmaze references for individual *Scream of the Shalka*, *The Return to Shada*, and *Dreamland* webcast installments. The catalog retains titles, dates, numbering, identifiers, and source links. [TVmaze API and attribution terms](https://www.tvmaze.com/api)

BBC Studios’ official story index supplies classic serial groupings and supports the UK 2024 release dates. All numbered installments carry an official story link alongside a TVmaze episode link. A classic serial URL and its `doctorWhoStory` UUID can identify several installments. Use them as source evidence for the group. The TVmaze episode link identifies an individual installment. [Official classic example](https://www.doctorwho.tv/stories/an-unearthly-child) · [Official modern example](https://www.doctorwho.tv/stories/73-yards)

The `firstAired` field generally uses the UK original transmission or release date. The movie uses its 12 May 1996 Canadian premiere, ahead of the 27 May UK transmission, and *The Five Doctors* uses the UK date of 25 November 1983, two days after the US broadcast. For the 2024 season, the importer uses the next UK calendar day when the official story date or premiere table corroborates the date change from TVmaze's US listing. Titles and dates for difficult supplemental releases carry individual evidence in `supplement.json`. [TV movie release history](https://www.doctorwho.tv/news-and-features/20-amazing-facts-about-the-1996-doctor-who-tv-movie) · [The Five Doctors broadcast history](https://www.doctorwho.tv/news-and-features/everything-you-need-to-know-about-the-five-doctors)

Keep individual date corrections in `supplement.json` so BBC matching and the published episode use the same date. The two explicit `firstAired` overrides are:

- *Arc of Infinity, Part One* (TVmaze 324291) premiered on 3 January 1983. The imported listing gave 4 January. The [official premiere table](https://www.doctorwho.tv/stories/arc-of-infinity) confirms 3 January for the [BBC programme p00v9dcz](https://www.bbc.co.uk/programmes/p00v9dcz). Parts Two through Four retain 5, 11 and 12 January.
- *The Naked Truth* (TVmaze 13984) uses the Children in Need transmission on 18 November 2011. See the [BBC clip](https://www.youtube.com/watch?v=xwy-_jbACFM) and [supplementary episode chronology](https://en.wikipedia.org/wiki/List_of_supplementary_Doctor_Who_episodes).

### Correct an existing Arc of Infinity record

The [backfill publisher](../../docs/RELEASING.md#doctor-who-catalog-backfill) only creates records. For [#29](https://github.com/danhon/atproto-media/issues/29), use a separate one-record correction on the catalog publisher's PDS.

1. Verify the publisher DID, handle, PDS and DNS authority as for publication. At a stable active repository head, read `com.verylittlegravitas.media.episode/doctor-who-1963-tvmaze-324291` and its BBC mapping for `p00v9dcz`. Confirm the mapping matches the BBC manifest and save its CID.
2. Compare the full episode with the Doctor Who manifest at that AT URI. If identical, stop. Proceed only if replacing `1983-01-04` with `1983-01-03` in `airDate` makes the values identical. Review this dry run and retain the head CID.
3. Submit one `com.atproto.repo.applyWrites#update` at the same collection and key with the manifest value and the reviewed head CID as `swapCommit` on the transaction. If the repository changed, stop and repeat the comparison.
4. At the returned commit, reread both public addresses. Verify the entire episode, unchanged mapping CID and target, and stable head. Repeat both the Doctor Who and BBC publication dry runs and check for zero missing records.

## Additional releases

- The separate 1963 pilot has its own TVmaze ID and 1991 transmission date. The two parts of *Dimensions in Time* and four parts of *The Curse of Fatal Death* have separate catalog records. [BBC account of the pilot](https://www.bbc.co.uk/articles/cx8rvvrej7zo) · [BBC Studios charity special history](https://www.doctorwho.tv/news-and-features/happy-whoday-54-things-you-need-to-know-about-doctor-who) · [Fatal Death transmission and segmentation](https://en.wikipedia.org/wiki/The_Curse_of_Fatal_Death)
- The original *Shada* production left six unaired parts. The catalog records the 1992 VHS reconstruction, six parts of the independent 2003 webcast adaptation, the 2017 completed feature cut, and six parts of the 2021 home-video edition under their release dates. [Official story and unaired status](https://www.doctorwho.tv/stories/shada) · [BBC Studios edition history](https://www.doctorwho.tv/news-and-features/the-whographica-guide-to-classic-doctor-who-story-shada) · [2021 edition and segmentation](https://www.doctorwho.tv/news-and-features/season-17-announced-as-the-next-instalment-in-the-collection-blu-ray-range)
- *The Infinite Quest* has twelve originally transmitted segments and a completed omnibus that premiered the concluding segment. *Dreamland* has six individually released segments and a later omnibus. *Death Comes to Time* follows the original BBCi release sequence of thirteen web installments. The five longer groups used by some catalogs were subdivided for the webcast. [BBC Studios animation retrospective](https://www.doctorwho.tv/news-and-features/the-doctor-in-2d-more-of-doctor-whos-animated-adventures) · [Infinite Quest broadcast chronology](https://tardis.fandom.com/wiki/The_Infinite_Quest_(TV_story)) · [Death Comes to Time webcast chronology](https://www.clivebanks.co.uk/Deathcomestotime.htm)
- The supplement includes all thirteen 2006 *Tardisodes*, the two 2011 Comic Relief shorts, *Destination: Skaro*, five creator-led *Doctor Who: Lockdown!* releases, the 2019 recreation of *Mission to the Unknown*, and the 2025 special edit of *The Sea Devils*. [Tardisode release list](https://thedoctorwhosite.co.uk/tardisode/episodes/) · [BBC Comic Relief release](https://www.youtube.com/watch?v=51JtuEa_OPc) · [BBC Children in Need release](https://www.doctorwho.tv/news-and-features/the-tardis-lands-during-bbc-children-in-need) · [BBC Studios recreation announcement](https://www.doctorwho.tv/news-and-features/mission-to-the-unknown-recreation-gets-youtube-premiere) · [BBC Studios Sea Devils announcement](https://www.doctorwho.tv/news-and-features/classic-adventure-the-sea-devils-returns-to-screens-in-december)

The catalog includes selected standalone anniversary companion productions and the main show’s original releases. The supplemental appendix remains open for further release-by-release verification, including additional *Lockdown!* fiction, in-character promos, DVD extras, and theatrical or interactive material. Distinct franchise series such as *Torchwood*, *The Sarah Jane Adventures*, *Class*, *Tales of the TARDIS*, *Daleks!*, and *The War Between the Land and the Sea* belong to their own series inventories. Routine reruns, alternate cuts of existing parts, reconstructions, and commentary releases can carry separate version evidence. The curated standalone re-edits already included here have independently documented releases. [Supplementary episode research](../../docs/research/doctor-who-backfill.md#one-offs-shorts-and-adjacent-programmes)

## Regenerate the snapshot

`catalog.json` is the app's offline input. `supplement.json` records curated additions, corrections, and exclusions. The TVmaze exclusions cover selected recap shows, watch-party streams, interviews, deleted scenes, and other promotional material. The importer omits undated source rows such as the projected six-part 1980 run of *Shada*.

```sh
node scripts/import-doctor-who.mjs > /tmp/doctor-who-catalog.json
diff -u data/doctor-who/catalog.json /tmp/doctor-who-catalog.json
```

The command requests public metadata and writes the proposed snapshot to stdout. After reviewing the diff, copy the snapshot into `data/doctor-who/catalog.json` and run `node --test test/doctor-who-data.test.mjs`. To run the normalization against saved inputs, pass `--source-dir DIRECTORY` with the six TVmaze JSON responses named `766-episodes.json`, `766-seasons.json`, `210-episodes.json`, `210-seasons.json`, `72724-episodes.json`, and `72724-seasons.json`. Include `bbc-stories.json` containing official story rows with `id`, `title`, `path`, `date`, `series` names, and `parts` as pairs of title and day/month/year.

Episode keys follow the TVmaze episode identifiers or explicit keys in the supplement. The existing `doctor-who-2024-73-yards` episode and `doctor-who-2024` series keys are retained. Additional installments can share a title or release date. Seasonless releases have neither a season key nor an episode number.
