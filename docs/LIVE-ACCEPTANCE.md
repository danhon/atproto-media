# Media pilot and TV Club live acceptance

Use the [public 73 Yards page](https://media.experiments.verylittlegravitas.com/episodes/73-yards) once the full pilot is serving it. The [pilot guide](PILOT.md) covers deployment settings and the rest of the episode review.

## Public preflight

From the deployed checkout with Node.js 22 and development dependencies installed (`npm ci`), run

```sh
make verify-live
```

`make deploy-verified` runs the fleet deploy followed by this check. Both public origins must serve the checkout’s Git revision and package version. The checker follows the original Neuromancer club link and the designated rehearsal link signed out. The latter must return that club’s setup document with its POST login form, or its own landing page if setup already succeeded. This GET check establishes where a visitor lands. Use the [designated-host rehearsal](https://github.com/danhon/atproto-media/issues/58) for live setup submission, consent and publication. The [browser rehearsal](PILOT.md#browser-rehearsal) covers sign-in and discussion return for published clubs.

For the two-host rehearsal, run `EXPECTED_CLUB_START=account make verify-live` to require the site account sign-in page and its exact return to `/clubs/start`. For another installation, run `EXPECTED_GIT_SHA=$(git rev-parse HEAD) node scripts/check-live-episode.mjs MEDIA_ORIGIN [CLUB_ORIGIN]` from the revision you deployed. Without an expected revision, the command compares the two reported builds to each other. Set `EXPECTED_CLUB_PATH` to the independently assigned permanent path for that installation’s rehearsal club. The default is the public pilot’s designated club. Set `EXPECTED_CLUB_STATE=published` once a host has completed setup to catch loss of that club across deployment. An unset state permits either pending setup or a published club. Passing only the media origin checks the episode service. The checker uses anonymous HTTP GETs, compares BBC and IMDb resolver results, checks the OAuth metadata and signing key, and fetches the canonical initial HTML and PNG as the Facebook and X crawlers. Record real-account consent, invite and revocation separately in [the host rehearsal](https://github.com/danhon/atproto-media/issues/58) and Home Screen installation in [the iPhone rehearsal](https://github.com/danhon/atproto-media/issues/59).

## Create an account from a TV Club invitation

Set `TV_CLUB_PROVIDER_SIGNUP=1` on the deployment used for this rehearsal. Keep the setting unset for general use until a fresh Bluesky account completes these checks.

1. As a rehearsal host, copy a reply link from your club and share it privately with the tester. The tester opens it in a signed-out browser session and chooses **Create an Atmosphere account**. Cancel at Bluesky and check that TV Club can reopen the same invitation. Retry from that page.
2. Complete registration and consent at Bluesky with a fresh account. Confirm TV Club returns to the original reply URL and asks for an invitation before displaying any messages. Copy the new handle and send it to the host.
3. The host invites that handle from **Manage club**. In the same browser, reopen the original reply link and choose **Allow club access**. Confirm the reply opens after consent. Check that the new account still needs an invitation to open the other rehearsal club’s discussions.
4. Record the provider, browser, app revision, and outcomes in issue #86. Keep the exact invite link, account details, and provider callback URL in the private rehearsal.

## Bluesky sign-in and public reaction

1. Open the episode signed out. Choose **Sign in**, enter `dev.danhon.com`, and finish the account’s normal Bluesky sign-in and consent in the browser. Confirm the episode opens with **Your account** showing the designated account. [AT Protocol OAuth](https://atproto.com/guides/about-oauth)
2. Under **Episode thread**, post one spoiler-free test reaction. Give it a distinctive timestamped marker, such as `73 Yards pilot test 2026-12-04T20:00Z` with the current UTC time. In a separate signed-out window, reload the episode and confirm the reaction is visible to a guest when the author is public.
3. Resolve the author’s handle to its DID and find `#atproto_pds` in the current DID document. On that PDS, use `com.atproto.repo.listRecords` for the DID and collection `com.verylittlegravitas.media.reply`. Find the exact marker and use its record key in `com.atproto.repo.getRecord`. Confirm that the reply AT URI belongs to the author and its `value.episode` equals the canonical episode AT URI from the preflight. [List records](https://github.com/bluesky-social/atproto/blob/main/lexicons/com/atproto/repo/listRecords.json) · [Get record](https://github.com/bluesky-social/atproto/blob/main/lexicons/com/atproto/repo/getRecord.json)
4. If the test account can temporarily change its logged-out visibility, enable **Discourage apps from showing my account to logged-out users**, then check the episode in the signed-out window once the source applies the change. Confirm the reaction is absent. Restore the account’s original setting after the check. For the directory check, repeat with a controlled Bluesky root post and reply containing the BBC or IMDb link. Add each via **Add a Bluesky mention**, then list it via a moderator’s review queue before changing visibility. [Bluesky visibility preferences](https://bsky.network/docs/about-bluesky-content/visibility-preferences/)
5. For automatic discovery, share the canonical episode URL or a registered episode alias on Bluesky. Wait for the public backlink index to see it, then open the episode as a moderator. Verify that the link appears in **Review directory** and only becomes visible to guests after listing. Remove it and reopen the queue to verify it stays removed. [Constellation API](https://constellation.microcosm.blue/)

## Bluesky preview

Use **Share on Bluesky** on the episode page and inspect the composer’s website card. Verify that the title names the episode and show, the link opens the canonical episode page, and the card includes its 1200 × 630 thumbnail. The same metadata comes from the canonical URL when a crawler follows a registered episode alias. An API client publishing its own post creates an external card embed using the scraped metadata and uploaded thumbnail. [Creating a Bluesky post with a website card](https://bsky.network/docs/tutorials/creating-a-post/)

## Private watch with a second client

Check that the account’s public DID document includes `#atproto_kem` before testing a Space write. If it is missing, keep the watch check pending while the host adds the key. [AT Protocol DID document requirements](https://atproto.com/specs/did#did-documents) · [Spaces rollout](https://atproto.com/blog/getting-ready-for-the-spaces-public-beta)

1. With `dev.danhon.com` signed into the pilot, choose **Mark watched privately** on *73 Yards*. Reload and confirm the control says **Mark unwatched**. Check the signed-out episode and episode API for the absence of the viewer’s watch state.
2. Open [Watch check](https://media.experiments.verylittlegravitas.com/watch-check), the test-only second OAuth client, and authorize it separately as `dev.danhon.com`. Confirm it finds the mark written by the pilot, then clear it there.
3. Reload the main episode while still signed into the pilot. Confirm it now offers **Mark watched privately**. A second client needs its own authorization to the viewer’s `com.verylittlegravitas.media.watchspace/self`. Both clients address the same `com.verylittlegravitas.media.watch` record using the SHA-256 key of the canonical episode AT URI. [Reading and writing Spaces data](https://atproto.com/guides/spaces-data)
4. Track migration separately. Use a dedicated disposable account and two Spaces-capable PDSes. Confirm that the migration tooling transfers private Space data, then mark the episode before migration. After moving the test account, confirm its DID stayed the same and its DID document points to the new PDS. Reauthorize on the new host, read and change the existing mark, and verify both clients still resolve the same episode URI. [Spaces public beta](https://atproto.com/blog/the-spaces-public-beta-is-now-live) · [Account migration](https://atproto.com/guides/account-migration)

## Facebook preview

Open [Facebook Sharing Debugger](https://developers.facebook.com/tools/debug/) and submit the [canonical episode URL](https://media.experiments.verylittlegravitas.com/episodes/73-yards). Select **Scrape Again** if an older scrape is shown. Capture the rendered card and any warnings. Expect *73 Yards · Doctor Who*, a caption about finding and joining discussions, and original episode lettering over an abstract indigo landscape. Inspect the rendered card for spoilers and restricted discussion material. [Meta sharing guidance](https://developers.facebook.com/docs/sharing/webmasters/)

## X preview

Open the [X post composer](https://x.com/compose/post), paste the same canonical episode URL, wait for the card to render, then capture the preview and close the draft. Inspect the title, image, and any caption shown for spoilers and restricted discussion material. Keep the preview check open if X shows only a link or if only cached content appears. [X developer guidance on previewing cards](https://twittercommunity.com/t/card-validator-preview-removal/175006)

## Evidence

- In [issue #4](https://github.com/danhon/atproto-media/issues/4), record the UTC check time, deployed version or SHA, and Facebook and X screenshots or exact observed failures.
- In [issue #6](https://github.com/danhon/atproto-media/issues/6), record the UTC check time, public reaction AT URI and PDS-read result, guest visibility outcome, and the cross-client mark/read/clear/reload results. Keep migration pending until it runs.
- Summarize the results and pending checks in [issue #2](https://github.com/danhon/atproto-media/issues/2). Keep login URLs containing OAuth callback parameters, private watch records and timestamps, session cookies, and credentials out of screenshots and issue comments.
