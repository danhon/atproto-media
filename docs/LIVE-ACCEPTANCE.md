# Live acceptance for ATProto Media and TV Club

[TV Club opening](../ROADMAP.md#neuromancer-alpha-launch) and [Media Discussions](#media-discussions-proof-of-concept) have separate acceptance decisions. The 73 Yards PoC is frozen until the web alpha opens. [Deployment guide](PILOT.md)

## Public preflight

Run from the deployed revision with Node.js 22 and development dependencies installed. All checks use anonymous GETs.

| Command | What must pass |
| --- | --- |
| `make deploy-verified` | Fleet deployment followed by `make verify-live`. |
| `make verify-live` or `make verify-live-tv-club` | Both origins report this Git revision and package version. Check the TV Club account OAuth metadata and public key, club redirects, signed-out enrollment and all ten Neuromancer calendar links. |
| `make verify-live-poc` | Media build, 73 Yards BBC and IMDb resolution, Media Discussions OAuth and Facebook and X crawler responses. Defer during the freeze. |
| `make verify-live-all` | Both groups, reporting each failure. An optional diagnostic after the freeze. |

A healthy deployment can serve reserved pages before catalog publication. The calendar check reports how many episodes have verified addresses. **Before opening**, require all ten bindings to the approved publisher and check that enrolled hosts reach account choice.

```sh
EXPECTED_CATALOG_DID=did:plc:3hadxdhrffrhzzbgki2tqty5 EXPECTED_CLUB_START=account make verify-live
```

The checker compares the event’s original or corrected episode link with its reserved slot. The opening command allows time for a cold catalog refresh before failing on missing bindings. Verify the public pages, resolver and both clubs independently below. A passing preflight alone cannot approve opening.

The signed-out rehearsal accepts the designated setup form or the previously published landing page. Set `EXPECTED_CLUB_STATE=published` after publication to detect a lost club, or `pending` before setup. Override the rehearsal path with `EXPECTED_CLUB_PATH` when needed.

For another installation, use `node scripts/check-live-episode.mjs --tv-club MEDIA_ORIGIN CLUB_ORIGIN`. Supply `EXPECTED_GIT_SHA` to compare with a specific build. Otherwise the two origins must agree. Use `--all` with both origins or `--poc` with just the media origin for the other checks. The original single-origin command still checks the PoC.

## Before opening TV Club

- [Verify the 12 catalog records](launch.md#verify-the-episode-references) and all ten event links. A signed-out visitor should see public release information without any private discussion.
- On narrow and desktop screens, check the [host waitlist](PILOT.md#host-waitlist) with a keyboard and screen reader. On an isolated candidate, submit a fictional address twice without signing in. Verify one private entry, identical receipts and no address in logs or previews. Check that a newly created account returns to host enrollment and that an enrolled host reaches setup. Follow an invitation straight to a reply without visiting the waitlist.
- Check the link to leave the list on both pages and verify the operator receives mail there. In the isolated queue, add a second fictional address. Skip the first, find and remove the second, then reopen review. Only the first should remain pending.
- [Create a club](adr/0008-club-visibility-and-signup.md) in each visibility mode. Check that setup requires a choice, compare the signed-out page and link previews with the published result, and retry after an interrupted save. Inspect the first response, aliases, calendar and image URLs for accidental disclosure.
- Complete the [PDS cover checks](adr/0007-host-uploaded-club-artwork.md#evidence-required-for-alpha) with synthetic artwork. Require explicit consent for a separate public rendition. Record counts of verified migrations, host-approved retirements and unresolved uploads. Opening requires zero unresolved uploads.
- Repeat the [two-club rehearsal](launch.md#rehearse-with-two-clubs) with independent hosts, real Spaces and [physical iPhones](tv-club-pwa.md#device-acceptance). Check sign-in, Home Screen return to a reply, isolation, revocation and recovery. Use no Media Discussions session.
- Give both clubs the same name, welcome message, cover and posts. Choose different trusted fansite skins. Follow a direct reply link into each. Confirm a private club’s invitation and sign-in screens use standard styling until access is confirmed. On first authorized entry, identify the club, read and reply in the host’s design.
- Switch one club to standard appearance. Check the host’s content and reply target survive. Reopen it after the host changes skins. Verify the override persists for this member and club on this device alone. Return to the host’s current skin.
- Test the standard design and every opening skin with enlarged text, reduced motion, expanded labels, right-to-left layout and non-Latin text in fixtures. Confirm Reply remains visible and usable. Keep host-written CSS disabled until its [separate review](https://github.com/danhon/atproto-media/issues/113) passes.

### Create an account from a TV Club invitation

Set `TV_CLUB_PROVIDER_SIGNUP=1` on the deployment used for this rehearsal. Keep the setting unset for general use until a fresh Bluesky account completes these checks.

Run this journey from both a fully private club and an unlisted one. For private links compare the generic account entry, cancellation and return with an unknown and an unpublished club URL. Check that no step discloses whether the private club exists.

1. As a rehearsal host, copy a reply link from your club and share it privately with the tester. The tester opens it in a signed-out browser session and chooses **Create an Atmosphere account**. Cancel at Bluesky and check that TV Club can reopen the same invitation. Retry from that page.
2. Complete registration and consent at Bluesky with a fresh account. Confirm TV Club returns to the original reply URL and asks for an invitation before displaying any messages. Copy the new handle or DID and send it privately to whoever shared the link.
3. The host invites that account from **Manage club**. In the same browser, reopen the original reply link and choose **Allow club access**. Confirm the reply opens after consent. Check that the new account still needs an invitation to open the other rehearsal club’s discussions.
4. Record the provider, browser, app revision, and outcomes in issue #86. Keep the exact invite link, account details, and provider callback URL in the private rehearsal.

## Before the double premiere

TV Club must offer private watch marks by January 22. Test with an invited member of two clubs.

1. Grant TV Club access to the viewer’s Personal Space. Mark Episode 1 in one club. Confirm the other club reflects the same mark. Read and clear it with a separately authorized client. Verify the change on return and confirm leaving a club retains the viewer’s remaining marks.
2. Skip Episode 2 and mark Episode 3. Open a reply covering Episodes 1–3. Check for a warning before any revealing title, preview, image or message. Check the same protection after declining consent or when verification fails. Choose **Enter discussion** and confirm watch history stays unchanged.
3. Mark all covered episodes. TV-only topics can open directly. Book spoilers still require a warning. Confirm the host, other members and anonymous previews cannot see anyone’s marks.

## Media Discussions proof of concept

**Frozen until the TV Club web alpha opens.** After [#57](https://github.com/danhon/atproto-media/issues/57) records opening, review [#2](https://github.com/danhon/atproto-media/issues/2) before resuming. Run `make verify-live-poc` independently of TV Club.

Open [*73 Yards*](https://media.experiments.verylittlegravitas.com/shows/doctor-who-2023/episodes/73-yards) signed out. Check the proof-of-concept label and read-only notice. Follow a newly discovered public conversation to its source. Verify BBC and IMDb identify the same episode. The following checks use the designated tester only.

### Bluesky sign-in and public reaction

1. Open the episode signed out. Expand **Tester sign-in**, enter the configured handle, choose **Sign in** and finish the account’s normal Bluesky sign-in and consent in the browser. Confirm the episode opens with **Your account** showing the designated account. [AT Protocol OAuth](https://atproto.com/guides/about-oauth)
2. Under **Episode thread**, post one spoiler-free test reaction. Give it a distinctive timestamped marker, such as `73 Yards PoC test 2026-12-04T20:00Z` with the current UTC time. In a separate signed-out window, reload the episode and confirm the reaction is visible to a guest when the author is public.
3. Resolve the author’s handle to its DID and find `#atproto_pds` in the current DID document. On that PDS, use `com.atproto.repo.listRecords` for the DID and collection `com.verylittlegravitas.media.reply`. Find the exact marker and use its record key in `com.atproto.repo.getRecord`. Confirm that the reply AT URI belongs to the author and its `value.episode` equals the canonical episode AT URI from the preflight. [List records](https://github.com/bluesky-social/atproto/blob/main/lexicons/com/atproto/repo/listRecords.json) · [Get record](https://github.com/bluesky-social/atproto/blob/main/lexicons/com/atproto/repo/getRecord.json)
4. If the test account can temporarily change its logged-out visibility, enable **Discourage apps from showing my account to logged-out users**, then check the episode in the signed-out window once the source applies the change. Confirm the reaction is absent. Restore the account’s original setting after the check. For the directory check, repeat with a controlled Bluesky root post and reply containing the BBC or IMDb link. Add each via **Add a Bluesky mention**, then list it via a moderator’s review queue before changing visibility. [Bluesky visibility preferences](https://bsky.network/docs/about-bluesky-content/visibility-preferences/)
5. For automatic discovery, share the canonical episode URL or a registered episode alias on Bluesky. Wait for the public backlink index to see it, then open the episode as a moderator. Verify that the link appears in **Review directory** and only becomes visible to guests after listing. Remove it and reopen the queue to verify it stays removed. [Constellation API](https://constellation.microcosm.blue/)

### Bluesky preview

Use **Share on Bluesky** on the episode page and inspect the composer’s website card. Verify that the title names the episode and show, the link opens the canonical episode page, and the card includes its 1200 × 630 thumbnail. The same metadata comes from the canonical URL when a crawler follows a registered episode alias. An API client publishing its own post creates an external card embed using the scraped metadata and uploaded thumbnail. [Creating a Bluesky post with a website card](https://bsky.network/docs/tutorials/creating-a-post/)

### Private watch with a second client

Check that the account’s public DID document includes `#atproto_kem` before testing a Space write. If it is missing, keep the watch check pending while the host adds the key. [AT Protocol DID document requirements](https://atproto.com/specs/did#did-documents) · [Spaces rollout](https://atproto.com/blog/getting-ready-for-the-spaces-public-beta)

1. With the tester signed into the PoC, choose **Mark watched privately** on *73 Yards*. Reload and confirm the control says **Mark unwatched**. Check the signed-out episode and episode API for the absence of the viewer’s watch state.
2. Open [Watch check](https://media.experiments.verylittlegravitas.com/watch-check), the test-only second OAuth client, and authorize it separately as the same tester. Confirm it finds the mark written by the PoC, then clear it there.
3. Reload the main episode while still signed into the PoC. Confirm it now offers **Mark watched privately**. A second client needs its own authorization to the viewer’s `com.verylittlegravitas.media.watchspace/self`. Both clients address the same `com.verylittlegravitas.media.watch` record using the SHA-256 key of the canonical episode AT URI. [Reading and writing Spaces data](https://atproto.com/guides/spaces-data)
4. Track migration separately. Use a dedicated disposable account and two Spaces-capable PDSes. Confirm that the migration tooling transfers private Space data, then mark the episode before migration. After moving the test account, confirm its DID stayed the same and its DID document points to the new PDS. Reauthorize on the new host, read and change the existing mark, and verify both clients still resolve the same episode URI. [Spaces public beta](https://atproto.com/blog/the-spaces-public-beta-is-now-live) · [Account migration](https://atproto.com/guides/account-migration)

### Facebook preview

Open [Facebook Sharing Debugger](https://developers.facebook.com/tools/debug/) and submit the [canonical episode URL](https://media.experiments.verylittlegravitas.com/episodes/73-yards). Select **Scrape Again** if an older scrape is shown. Capture the rendered card and any warnings. Expect *73 Yards · Doctor Who*, a caption identifying the discovery proof of concept, and original episode lettering over an abstract indigo landscape. Inspect the rendered card for spoilers and restricted discussion material. [Meta sharing guidance](https://developers.facebook.com/docs/sharing/webmasters/)

### X preview

Open the [X post composer](https://x.com/compose/post), paste the same canonical episode URL, wait for the card to render, then capture the preview and close the draft. Inspect the title, image, and any caption shown for spoilers and restricted discussion material. Keep the preview check open if X shows only a link or if only cached content appears. [X developer guidance on previewing cards](https://twittercommunity.com/t/card-validator-preview-removal/175006)

### Evidence

- In [issue #4](https://github.com/danhon/atproto-media/issues/4), record the UTC check time, deployed version or SHA, and Facebook and X screenshots or exact observed failures.
- In [issue #6](https://github.com/danhon/atproto-media/issues/6), record the UTC check time, public reaction AT URI and PDS-read result, guest visibility outcome, and the cross-client mark/read/clear/reload results. Keep migration pending until it runs.
- Summarize the results and pending checks in [issue #2](https://github.com/danhon/atproto-media/issues/2). Keep login URLs containing OAuth callback parameters, private watch records and timestamps, session cookies, and credentials out of screenshots and issue comments.
