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

The checker compares each event’s original or corrected episode link with its reserved slot. The first calendar request can return ten unbound slots while the catalog refreshes. The deployment and opening checks retry that case up to four times, waiting 15 seconds in total. If any binding is still missing, the opening command fails. Check the publisher’s [existing records](https://github.com/danhon/atproto-media/issues/93) before considering a write. A missing binding alone cannot tell you whether a record is missing from the PDS.

Even a 10/10 result covers only the shared calendar. [Verify the public pages, resolver and both clubs](launch.md#verify-the-episode-references) independently for [#76](https://github.com/danhon/atproto-media/issues/76).

The signed-out rehearsal accepts the designated setup form or the previously published landing page. Set `EXPECTED_CLUB_STATE=published` after publication to detect a lost club, or `pending` before setup. Override the rehearsal path with `EXPECTED_CLUB_PATH` when needed.

For another installation, use `node scripts/check-live-episode.mjs --tv-club MEDIA_ORIGIN CLUB_ORIGIN`. Supply `EXPECTED_GIT_SHA` to compare with a specific build. Otherwise the two origins must agree. Use `--all` with both origins or `--poc` with just the media origin for the other checks. The original single-origin command still checks the PoC.

## Before opening TV Club

Use this checklist for the [December 30 opening decision](https://github.com/danhon/atproto-media/issues/57). Dates are Pacific time. Use two independent hosts, a new invitee, an existing account invited to just one club and separate browser profiles. Leave Media Discussions signed out.

For each check, record the build SHA, device and browser, club visibility, result and any follow-up owner and retest date. Label each result **fixture** or **live**. Keep private links, identities, messages, mail, screenshots and OAuth details out of issues. Record observed difficulties in [#56](https://github.com/danhon/atproto-media/issues/56). Give each opening failure a retest in [#45](https://github.com/danhon/atproto-media/issues/45).

### December 18 · Physical iPhones

- [ ] Compare the [seven concepts and implemented designs](../design/club-skins/README.md) on phones with identical artwork and text. Verify Orbital 9 from the host preview through a direct reply. Choose one to four other fansites alongside Orbital 9 and standard appearance for [#118](https://github.com/danhon/atproto-media/issues/118). Keep this session even if PDS uploads are still in rehearsal.
- [ ] Follow the [device checks](tv-club-pwa.md#device-acceptance) in Safari and from the Home Screen. Record each context separately in [#59](https://github.com/danhon/atproto-media/issues/59). Include a reply opened from Messages, a cold offline launch, reconnect, large text, VoiceOver, keyboard focus and spoiler guidance.
- [ ] Give two same-name clubs replies with identical text. Ask a member invited to both to open each club’s own direct reply link and identify the host before posting. Private invitations must stay generic until access is confirmed.
- [ ] Switch one club to standard appearance, reload after a host redesign, then return to the current host design. The selected reply must stay in view. The other club, account and browser must retain their own choices.

### December 21–23 · Observe first-time hosts and invitees

- [ ] Watch each host [create a club](adr/0008-club-visibility-and-signup.md) without coaching, on phone and desktop. Use the same name, different designs and one club of each visibility. Require an explicit choice and compare signed-out pages and link previews with what was promised. A retry after interruption must preserve the audience. Renaming must preserve the original permanent link.
- [ ] With real Spaces, repeat the [two-club exchange](launch.md#rehearse-with-two-clubs) in Introductions and Episode 1. Have one host join the other club as a member. Verify **Manage club** appears only in their own club. Confirm an invitee to just one club cannot read the other’s posts. Record in [#58](https://github.com/danhon/atproto-media/issues/58).
- [ ] On an isolated rehearsal deployment, open host intake with signup disabled. Follow a private reply with the wrong account, switch to the invitee, decline and retry consent, then renew an expired grant. Return to the exact reply without visiting the waitlist.
- [ ] Reopen with a valid grant without another consent prompt. Follow the [revocation checks](PILOT.md#private-club-rehearsal) and verify **My clubs** drops the revoked club. Record in [#67](https://github.com/danhon/atproto-media/issues/67).

### Verify departure and deletion

Use synthetic contributions and [ADR 0009](adr/0009-club-departure-and-deletion.md). Keep the privacy wording in draft until these checks pass. Record aggregate results without identifiers, private links or content.

**Blocked.** The [two-PDS experiment](../integration/two-pds/departure.md) confirmed author cleanup after removal but reproduced deletion of both a concurrent edit and a later membership’s replacement Post. Require [provider qualification #137](../integration/two-pds/conditional-delete.md) for covers and Posts, including identical recreations, then [departure verification #138](https://github.com/danhon/atproto-media/issues/138).

**Local rehearsal.** The [membership tests](../test/club-rehearsal-hosts.test.mjs) and [phone journey](../scripts/verify-tv-club-browser.mjs) supply a fictional `clubCleanup` adapter. Run `npm test` and `npm run test:browser` under the host’s test rules. The deployed app has no cleanup adapter. The rehearsal stops at pending deletion and never removes a Post from a PDS.

**Provider consent.** In a [separate browser rehearsal](../integration/two-pds/cleanup-consent.md) the disposable reference PDS allowed a removed member to approve cleanup again without rejoining. Their own Reply was listed and the Host Post remained inaccessible with that grant. Repeat through the actual TV Club client on the target provider. No deletion was attempted in the consent check.

Leave without granting cleanup permission, then renew privately from **My clubs**. After an interrupted roster change, checking status must only read the roster. If the account is still listed, the Host can review it again and confirm a fresh removal. Throughout recovery the member’s old contributions must stay hidden and rejoining must stay blocked.

- [ ] On [two disposable PDSes](../integration/two-pds/README.md), test leaving and Host removal. Include another client, multiple Topics, records beyond the reader’s scan limit and control records by another author and in another club. Verify the Host warning, immediate denial, anonymous placeholders and removal of the club profile without a public profile fallback.
- [ ] Inventory and verify deletion from the author’s PDS before and after revocation in separate runs. Test unavailable servers, revoked permission, incomplete scans, a lost response, a concurrent edit and key reuse. Restore identical content both before the first delete and before a retry. Require pending status on uncertainty. Verify that later contributions and all control records survive.
- [ ] Block rejoining while cleanup is pending. After confirmation, compare two clubs over equal intervals. Post again in only one. Check both for earlier contributions, profile details and linked quotations. Repeat the verified writer behavior in the browser fixture.
- [ ] Rehearse real provider consent with synthetic data. Include an existing member who declines the new terms. Verify author-only permission and renewal after departure without restoring Discussion access. Confirm that the former member can check progress and report a concern privately. Escalate any unsupported guarantee to the operator before opening.

### Create an account from a TV Club invitation

Use `TV_CLUB_PROVIDER_SIGNUP=1` only on the isolated rehearsal deployment. Repeat with a fresh Bluesky account for each visibility mode. Keep general signup disabled until both pass.

- [ ] Open a shared reply signed out. Compare the private entry and recovery screens with unknown and unpublished club links. They must reveal no club details. Choose **Create an Atmosphere account**, cancel at Bluesky, then retry the same link.
- [ ] Complete registration. Verify the original reply URL returns without messages or membership. Copy the new handle or DID and share it privately with the host.
- [ ] Have the host invite that account. Reopen the link in the same browser, choose **Allow club access** and verify the exact reply opens after consent. The other club’s discussion stays inaccessible. Record the provider and results in [#86](https://github.com/danhon/atproto-media/issues/86).

### Before host intake opens

- [ ] Verify the operator can receive mail at the contact on both the form and receipt. Keep test intake isolated from real requests. With a keyboard and screen reader, submit a fictional address twice. Expect identical receipts, one private request, no account prompt and no address in previews, application logs or proxy logs.
- [ ] Follow the [operator procedure](PILOT.md#host-waitlist). Add a second request, skip the first, find and remove the second, then reopen review. Only the first should remain. Verify an approved host can create an account or sign in, confirm their DID privately and reach setup after enrollment. Record results in [#94](https://github.com/danhon/atproto-media/issues/94).

### December 28 · Release candidate

- [ ] Name the hosting model under review in [#57](https://github.com/danhon/atproto-media/issues/57). Attach the [Groups recommendation](https://github.com/danhon/atproto-media/issues/139) separately. A personal candidate can qualify independently. A Groups candidate also needs [handover, hosting, privacy and rollback evidence](drafts/neuromancer-groups-migration.md#stop-conditions-and-release-decision) and explicit adoption approval. A successful reference build cannot qualify either deployment.
- [ ] Apply the [Space deletion decision](#if-safe-space-deletion-is-unavailable) to the exact provider build under test. Record the evidence and outcome even if opening is on hold.

- [ ] Run the strict [public preflight](#public-preflight). [Verify the 12 catalog records](launch.md#verify-the-episode-references), all ten topics in both clubs and both signed-out premiere links. A public release must never open a private discussion.
- [ ] Complete the [cover rehearsal](club-cover-rehearsal.md) with synthetic art on a real provider. Verify withdrawal of an explicitly approved public copy and confirm what remains accessible to members. Report verified migrations, host-approved retirements and unresolved uploads in [#131](https://github.com/danhon/atproto-media/issues/131). Require zero unresolved uploads.
- [ ] Record the [browser rehearsal](PILOT.md#browser-rehearsal) and automated [invitation retry](../test/club-invites.test.mjs) and [reader recovery](../test/club-onboarding-audit.test.mjs) results separately. A restart and retry must preserve later revocation. Read-only members see no composer. Partial history keeps verified replies visible. Unsupported providers offer recovery.
- [ ] For each opening design check enlarged text, reduced motion, expanded labels, right-to-left layout and non-Latin text. Reply must remain usable. Host-written CSS has a [separate review](https://github.com/danhon/atproto-media/issues/113).
- [ ] Repeat affected journeys after fixes. Verify the [report and backup contact path](tv-club-reporting-and-hosts.md#report-intake-and-review) and identify a rollback revision that preserves private visibility. Record the release owner, report owner, rollback revision, remaining risks and decision in [#57](https://github.com/danhon/atproto-media/issues/57). Hold opening for unresolved failures to join, post, return to the intended reply or enforce membership.

### If safe Space deletion is unavailable

**Recommendation for Dan on December 28.** Hold new host enrollment if any row below lacks evidence. Keep December 30 as the target and January 1 as the deadline. Neither date overrides the privacy commitments in [ADR 0007](adr/0007-host-uploaded-club-artwork.md) and [ADR 0009](adr/0009-club-departure-and-deletion.md).

| Evidence on the candidate | What to do if missing |
| --- | --- |
| [#137](https://github.com/danhon/atproto-media/issues/137) passes for covers **and** Posts on every supported provider build, with a verified write-time check, independent readback and safe failure on older servers. | Keep automated Space deletion disabled. Re-run the [qualification](../integration/two-pds/conditional-delete.md) when a provider offers a supported operation. An upstream proposal or passing model suite cannot qualify a deployment. |
| [#138](https://github.com/danhon/atproto-media/issues/138) passes for both departure paths, including author-only consent, recovery after departure and safe rejoining. | Keep the deletion promise in draft. Escalate pending cleanup privately. Losing access or disappearing from the writer list leaves records on the PDS. |
| [#131](https://github.com/danhon/atproto-media/issues/131) passes for host consent, member covers, public withdrawal and zero unresolved SQLite uploads. | Keep PDS uploads in isolated rehearsal. Retain existing covers until hosts authorize verified migration or retirement. Bundled art alone cannot satisfy the Post requirement. |

An upstream release is one route to passing #137. A provider-specific operation could also qualify if it meets the same requirements. Check the host’s server for covers and each author’s server for Posts. Recheck on account migration or provider changes. Qualifying one server does not establish support for a whole club.

While on hold, leave general provider signup and PDS cover uploads disabled on the shared deployment. If PDS covers are already in use, follow the [rollback procedure](club-cover-rehearsal.md#rollback-and-evidence) before changing configuration. Verify that an unenrolled account cannot create a club. The host list controls creation only, so ask rehearsal hosts to invite test accounts only. Continue with synthetic contributions, bundled skins, phone checks and catalog verification. Run consent and upload experiments in isolation.

The [email waitlist](PILOT.md#host-waitlist) can operate separately once its own checks pass. Do not promise a start date or enroll applicants. A waitlist or rehearsal does not count as opening.

Record the decision in [#57](https://github.com/danhon/atproto-media/issues/57) with the candidate SHA, provider builds, aggregate results for each row, outstanding evidence, owner and next retest. If still blocked on January 1, record the missed target and set a new review date. Once all rows pass, repeat the affected journeys and complete the rest of the opening checklist. Any proposal to relax a privacy commitment needs Dan’s explicit decision and revised guidance before onboarding.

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
