# Broadcasts, provider numbering and anthology films

The three [episode identity tests](episode-disambiguation.md) add 31 episodes and 53 exact mappings. Each mapping targets an episode AT URI. A provider’s page can identify that episode even when we cannot verify which cut it streams.

## Publication and verification

Use the [catalog publisher settings](../RELEASING.md#first-catalog-publication). Deploy the reader first. Run `npm run catalog:publish -- --saturday-night-live` and inspect its 69 records. Apply with `--apply` and repeat the dry run. Expect zero missing records. Repeat with `--bbc-election-2024` (11) and `--independent-lens` (10). Publish `--episode-events` after the episode targets exist. The seven new broadcasts extend the 14 existing events. Check the corresponding `/api/catalog?scope=` manifests and resolve the exact URLs below.

## What the Lexicons can express

- **Episode and mapping.** A publisher can choose one ordinal and retain multiple exact links. To exchange alternate orderings as data, a claim needs a numbering scheme, season and ordinal scoped to its source. Keep the existing episode key through a renumbering.
- **Calendar event.** The record supports a separate start and address for each transmission. The provider, service region and repeat label live in text or local metadata. A machine-readable repeat relationship and broadcaster guide day would let other clients recover those distinctions.
- **Work and edition.** The current mapping targets an episode. A version PID needs an edition target. A standalone film needs its own work identity and a relationship to its anthology placement. The source URLs below remain evidence for later contracts.

## Saturday Night Live

The 15 December 2026 snapshot covers all 21 installments on [Peacock’s Season 50 list](https://www.peacocktv.com/watch-online/tv/saturday-night-live/8885992813767211112/seasons/50/episodes/snl50-the-anniversary-special-episode-13/912dc1df-b191-3a99-ad54-8759800c92a0) and [Season 1’s George Carlin premiere](https://www.peacocktv.com/watch-online/tv/saturday-night-live/8885992813767211112/seasons/1/episodes/george-carlin-october-11-1975-episode-1/40c0fe8e-bb62-3e54-af22-31fd7ab5ab76). Match each installment by host and original date, or by title for the anniversary show. Retain both the TVmaze episode ID and Peacock video UUID. TVmaze-derived data is adapted from the [episode list with specials](https://api.tvmaze.com/shows/361/episodes?specials=1) under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).

### Which episode is S50E13?

| Installment | TVmaze and catalog | Peacock |
| --- | --- | --- |
| 16 February 2025, SNL50 anniversary | [Unnumbered Season 50 special](https://www.tvmaze.com/episodes/3076855/saturday-night-live-s50-special-snl50-the-anniversary-special) | [13](https://www.peacocktv.com/watch-online/tv/saturday-night-live/8885992813767211112/seasons/50/episodes/snl50-the-anniversary-special-episode-13/912dc1df-b191-3a99-ad54-8759800c92a0) |
| 1 March 2025, Shane Gillis and Tate McRae | [13](https://www.tvmaze.com/episodes/3079460/saturday-night-live-50x13-shane-gillis-tate-mcrae) | [14](https://www.peacocktv.com/watch-online/tv/saturday-night-live/8885992813767211112/seasons/50/episodes/shane-gillis-march-1-2025-episode-14/d5768cf3-fd37-37df-822f-1b39f4e8b68d) |

The first twelve ordinals agree. Peacock counts the anniversary, so its remaining eight ordinals run one higher. The episode Lexicon has a single optional episode number. The fixture keeps `peacockNumber` alongside the source IDs because a mapping to an episode does not communicate a provider’s numbering convention. A lookup using both conventions needs the provider or a choice of results for conflicting ordinals.

### One premiere, two NBC broadcasts

[TVmaze’s premiere record](https://api.tvmaze.com/episodes/33128) places the first broadcast at 11:30 p.m. Eastern on 11 October 1975. [Peacock’s announcement](https://www.peacocktv.com/blog/snl50-anniversary-special-guest-list) schedules the same episode for 11:30 p.m. Eastern on 15 February 2025. Converting each in `America/New_York` yields 03:30 UTC on 12 October 1975 and 04:30 UTC on 16 February 2025. The local dates and daylight-saving offsets differ. Keep one Season 1 episode and two events. These sources establish the shared installment and scheduled times. Whether the two cuts were identical remains open.

Season 50 entries retain original US air dates. TVmaze gives 23:29 for the regular episodes while Peacock advertises a general 23:30 Eastern slot. The snapshot leaves those individual broadcast instants open.

### Season boundary

[TVmaze’s Season 50](https://www.tvmaze.com/seasons/171348/saturday-night-live-season-50) has 20 regular episodes and the anniversary special. Its extended feed also groups eight items under the season as `insignificant_special`. Peacock omits these from the 21-installment season. Keep them for separate review before assigning any episode identities.

- [Election special](https://www.tvmaze.com/episodes/3009864/saturday-night-live-s50-special-the-2024-snl-election-special), [Thanksgiving](https://www.tvmaze.com/episodes/3044352/saturday-night-live-s50-special-a-saturday-night-live-thanksgiving-2024) and [Christmas](https://www.tvmaze.com/episodes/3044357/saturday-night-live-s50-special-a-saturday-night-live-christmas-2024)
- [50 Years of SNL Music](https://www.tvmaze.com/episodes/3087285/saturday-night-live-s50-special-ladies-and-gentlemen-50-years-of-snl-music), [SNL 50 Rewind](https://www.tvmaze.com/episodes/3251156/saturday-night-live-s50-special-snl-50-rewind-the-early-years-of-saturday-night-live) and [Homecoming Concert](https://www.tvmaze.com/episodes/3129257/saturday-night-live-s50-special-snl50-the-homecoming-concert)
- [Red Carpet](https://www.tvmaze.com/episodes/3143106/saturday-night-live-s50-special-snl50-the-red-carpet) and [Red Carpet Livestream](https://www.tvmaze.com/episodes/3146751/saturday-night-live-s50-special-snl50-the-red-carpet-livestream)

## BBC Election 2024

The [BBC brand](https://www.bbc.co.uk/programmes/m001zzb0) covers the wider election campaign. This sample follows the five named parts of the BBC One London results coverage. The [4 July schedule](https://www.bbc.co.uk/schedules/p00fzl6p/2024/07/04) lists Parts 1 and 2. The [5 July schedule](https://www.bbc.co.uk/schedules/p00fzl6p/2024/07/05) includes Parts 3 and 4 and a fifth part after the lunchtime news. Each programme has its own episode PID. The BBC leaves the episode number empty, so the part labels stay in the titles.

| Part | Episode PID | London start (BST) | UTC start |
| --- | --- | --- | --- |
| 1 | [m0020rwf](https://www.bbc.co.uk/programmes/m0020rwf.json) | 4 July 21:55 | 4 July 20:55 |
| 2 | [m0020rwh](https://www.bbc.co.uk/programmes/m0020rwh.json) | 5 July 02:00 | 5 July 01:00 |
| 3 | [m0020rsz](https://www.bbc.co.uk/programmes/m0020rsz.json) | 5 July 06:00 | 5 July 05:00 |
| 4 | [m0020rt1](https://www.bbc.co.uk/programmes/m0020rt1.json) | 5 July 08:00 | 5 July 07:00 |
| 5 | [m0020rt7](https://www.bbc.co.uk/programmes/m0020rt7.json) | 5 July 14:00 | 5 July 13:00 |

Part 2 tests a guide day crossing midnight. Its schedule reports `datePublished` as 4 July. Its programme record gives `first_broadcast_date` as 5 July at 02:00 BST. The catalog uses that local broadcast date and retains the earlier schedule URL as evidence.

The [Part 2 metadata](https://www.bbc.co.uk/programmes/m0020rwh.json) labels version `m0020vkw` as shortened and `m0020rwg` as original, both at 1,800 seconds. Duration cannot distinguish them. The BBC also lists shortened versions for [Part 4](https://www.bbc.co.uk/programmes/m0020rt1.json) and [Part 5](https://www.bbc.co.uk/programmes/m0020rt7.json). An episode mapping can identify the parent programme. A version-specific link needs an edition target and evidence connecting that edition to a particular transmission. Keep the version PIDs separate from exact episode claims.

## Independent Lens

These four [Season 19](https://www.pbs.org/video/new-season-independent-lens-trailer-wdc03d/) episodes test how the catalog handles films presented within an anthology. Each episode key identifies the PBS placement. Its date is the Independent Lens premiere. The full PBS video slug identifies the listing even after streaming expires. The season trailer supplies evidence about the season only.

| PBS placement | PBS premiere | Standalone film evidence |
| --- | --- | --- |
| [E1 · Chasing Trane: The John Coltrane Documentary](https://www.pbs.org/video/chasing-trane-the-john-coltrane-documentary-qdjjnd/) | [6 November 2017](https://www.pbs.org/independentlens/documentaries/chasing-trane/) | [UMe announcement of DVD and Blu-ray editions](https://www.prnewswire.com/news-releases/john-coltranes-music-and-life-explored-and-honored-in-chasing-trane-the-john-coltrane-documentary-300531619.html) |
| [E6 · I Am Not Your Negro](https://www.pbs.org/video/i-am-not-your-negro-8mh6zo/) | [15 January 2018](https://www.pbs.org/independentlens/documentaries/i-am-not-your-negro/) | [Magnolia Pictures](https://www.magpictures.com/iamnotyournegro/share/watch-at-home/) |
| [E7 · The Force](https://www.pbs.org/video/the-force-lpunqb/) | [22 January 2018](https://www.pbs.org/independentlens/documentaries/the-force/) | [Kino Lorber](https://kinolorber.com/film/theforce) |
| [E12 · Dolores](https://www.pbs.org/video/dolores-jhnajm/) | [27 March 2018](https://www.pbs.org/independentlens/documentaries/dolores-huerta/) | [roco films](https://rocofilms.com/films/dolores/) and [PBS theatrical distribution](https://www.pbs.org/about/about-pbs/blogs/news/pbs-acquires-sundance-doc-dolores/) |

A viewer opening the PBS link for *I Am Not Your Negro* can identify the Season 19 episode. The Magnolia listing establishes the film’s separate distribution. Keep each distributor link as film evidence until a work record and a typed anthology placement can connect the two. A film could appear in several series without gaining multiple film identities.

The edition question remains open for all four. For *The Force*, PBS reports 86 minutes 17 seconds and Kino Lorber lists 93 minutes. Presentation material or different edits could account for that gap. Runtime alone cannot establish which cut aired. An exact edition claim needs evidence identifying the specific version on both sides.
