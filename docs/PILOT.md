# Local review and deployment

## Local review

[Run the demo](../README.md#run-locally) and use the media hostname for PoC checks. The demos need no PDS. Use the [optional two-PDS integration test](../integration/two-pds/README.md) to check Space authorization and private records across servers. For invitations and threads, use the [fictional club](../CONTRIBUTING.md#try-a-club-with-fictional-accounts).

- **Custom settings.** `npm start` builds the guides and reads exported variables. It defaults to the media demo. Set `DB_PATH` for a separate database or `TV_CLUB_PUBLIC_URL=http://localhost:3000` to add the club homepage on the default port.
- **Documentation only.** With port 3000 free, run `docker compose up --build` and open [the reference](http://127.0.0.1:3000/docs). Compose reads `.env` and defaults to `DOCS_ONLY=1`.

### Episode checks

1. Open [*Doctor Who: 73 Yards*](http://127.0.0.1:3000/episodes/73-yards) signed out. Check attribution, spoiler guidance and original links. Check that sources without verified anonymous access are absent from both the page and `/api/episodes/73-yards`. FanFare may challenge requests. The PoC lacks approved Reddit API access.
2. Follow the season links from [*Widow’s Bay*](http://127.0.0.1:3000/episodes/widows-bay-s01e01). Each of the ten episodes should link to its own Apple TV page. Check canonical URLs and spoiler-safe preview metadata in the initial HTML.
3. On *73 Yards*, enter the demo as `pilot-one.example`, post a reaction and choose **Mark watched privately**. Sign out and enter as `pilot-two.example`. Expect the reaction to remain visible and the second viewer to see **Mark watched privately**. Use fresh handles to repeat this check. The demo persists in `.data/demo.sqlite` across restarts.
4. Resolve `https://www.imdb.com/title/tt28704625/` and the BBC iPlayer link through `/api/resolve?url=…`. Both should resolve to `73-yards`. The AT URI requires a catalog DID.
5. Compare [Battlestar Galactica](http://127.0.0.1:3000/catalog/franchise/battlestar-galactica), [Power Rangers](http://127.0.0.1:3000/catalog/franchise/power-rangers), [Detective Conan](http://127.0.0.1:3000/catalog/show/detective-conan) and [The Simpsons](http://127.0.0.1:3000/catalog/show/the-simpsons) with the [fixture sources](research/television-edge-case-fixtures.md).
6. For published events, stop the demo and run `npm start` with `AT_CATALOG_DID` set to the [catalog publisher](RELEASING.md#first-catalog-publication). Filter `/events` by `doctor-who-2023` for the separate BBC and Disney+ releases, or `neuromancer` for inferred starts. Compare titles and event keys across the PDS record, Smoke Signal and atmo.rsvp. [Event guide](../public/docs/events.md)

### Browser rehearsal

After the initial `npm ci`, install Chromium once for the locked Playwright version. Run the second command whenever you want to repeat the rehearsal.

```sh
PLAYWRIGHT_SKIP_BROWSER_GC=1 npx playwright install chromium
npm run test:browser
```

On Linux, add `--with-deps` to the install command if system libraries are missing.

The [browser suite](../scripts/verify-tv-club-browser.mjs) starts its own fixtures. It covers phone and desktop sign-in, invitations, recovery, private links and offline navigation. Verify Home Screen installation and standalone consent separately on a [physical iPhone](tv-club-pwa.md#device-acceptance).

### Check provider numbering

On a full instance with a catalog DID, open `/api/catalog/numbering?series=saturday-night-live&season=50&episode=13`. Expect HTTP 409 and two candidates. Append `&provider=peacock` for the anniversary or `&provider=tvmaze` for Shane Gillis and Tate McRae. Both lookups must return HTTP 200 with different episode addresses. Check the backing mapping URLs through `/api/resolve`. The preview requires no publication credentials. [Compatibility checks](research/provider-numbering.md)

### Review staged changes

For a “must make zero calls” test, count calls to the provider and assert the count after the operation returns. Production code may catch an assertion thrown inside a provider stub. The [publication replay test](../test/club-publication.test.mjs) exercises both the returned result and the call count.

For the maintainer workflow, use Bash, Git, npm, Python 3 and an authenticated Codex CLI. Stage the files you want to review, then run `npm run review:staged`. It installs dependencies and runs `npm test` and both Python security suites in a private checkout of the Git index. Codex reviews that checkout with the base commit, the tested tree, and the test counts. Rerun after changing the staged files. On ubuntuplex the command runs the test suite through the fleet gate.

### Maintaining episode links

`data/episode-routes.json` freezes the legacy aliases, and `data/episode-share-paths.json` binds the show-qualified share paths. Both registries are scoped to the instance’s catalog and keyed by episode record key. Keep their published paths and targets when changing numbering, season membership, or franchise navigation. Reserve paths to unavailable episodes and extend the registry when publishing a new share path. Verify redirects, the `/api/resolve` result, and discussion attachment together.

## Live setup

### Settings

| Setting | Purpose |
| --- | --- |
| `PUBLIC_URL` | `https://media.experiments.verylittlegravitas.com` for the media host. |
| `AT_CATALOG_DID` | DID of the account publishing the catalog records. |
| `PUBLIC_CATALOG_DID` | Optional publisher DID for the signed-out `/catalog` browser. It fetches published records from the publisher’s PDS and works in documentation-only mode. Episode resolution and Bluesky attachment use the publisher set by `AT_CATALOG_DID`. |
| `AT_OAUTH_PRIVATE_JWK` | Private ES256 signing key for the OAuth client. Keep the key in deployment secrets. |
| `DIRECTORY_MODERATOR_DIDS` | Optional comma-separated list of directory moderators. Only a listed DID that is also the designated tester can moderate on the live PoC. |
| `PILOT_TEST_DID` and `PILOT_TEST_HANDLE` | Set both to enable real Media Discussions sign-in and the second watch client for one tester. The handle starts OAuth and the DID must match on return and on later requests. Without a tester the live PoC stays read-only. The same DID can host a rehearsal at `/clubs/start`. TV Club has separate sign-in and consent. |
| `TV_CLUB_AUTHORITY_DID` | Enables dedicated OAuth for the Neuromancer TV Club. Configure the DID of its invitation-only Space authority. The public watch schedule works without this setting. |
| `TV_CLUB_WAITLIST_CONTACT` | Public email address for leaving the waitlist. Verify delivery first. Setting this alone publishes instructions on both pages and a link from home. Keep it set while intake is paused. |
| `TV_CLUB_HOST_WAITLIST=1` | Opens the email-only [host waitlist](#host-waitlist) on the TV Club origin. Off by default. Enabling it requires a valid contact address at startup. Unset it to stop intake while preserving the private queue. |
| `TV_CLUB_PDS_COVERS=1` | Enables the [PDS cover rehearsal](#pds-cover-rehearsal) for all TV Club Spaces on this instance. Off by default. Requires fresh Space consent. |
| `TV_CLUB_PROVIDER_SIGNUP=1` | Enables Bluesky-hosted account creation from unlisted invitations, the identical generic entry for private, unknown and unpublished club links, and the host account selection page at `/clubs/start`. Leave unset for general use until the [fresh-account rehearsal](LIVE-ACCEPTANCE.md#create-an-account-from-a-tv-club-invitation) and host return pass. |
| `TV_CLUB_REHEARSAL_HOST_DIDS` | Optional comma-separated account DIDs for additional hosts on the TV Club origin. Each can create one rehearsal club. With additional hosts or provider signup enabled, a signed-out GET to `/clubs/start` redirects to `/account?next=%2Fclubs%2Fstart`. Only enrolled accounts reach setup. With only the designated tester and signup disabled, the start link goes directly to that tester’s existing setup. In this mode hosts must explicitly choose **Anyone with the link**. Private creation requires site account support. Additional hosts get no PoC sign-in rights. |
| `TV_CLUB_PUBLIC_URL` and `TV_CLUB_PREVIEW_URL` | Optional dedicated club origin and redirect-only preview origin. Serve both through the proxy and verify both certificates before enabling the club move. The legacy club OAuth client remains available for existing sessions. |
| `MAPPING_PUBLISHER_DIDS` | Up to four trusted publisher DIDs, comma separated. A full live instance defaults to the catalog DID. Its resolver accepts repository snapshots for up to 60 seconds, with up to 3,000 records per publisher. If a selected publisher cannot be checked, the resolver withholds its results and reports unavailable. |
| `EVENT_PUBLISHER_DIDS` | Optional list of up to four comma-separated public event publisher DIDs. Defaults to `AT_CATALOG_DID` for the read-only AppView at `/events`. |
| `EVENT_CATALOG_ORIGIN` | Optional HTTPS origin of Neuromancer episode links published by a custom `AT_CATALOG_DID`. Set this when the catalog’s event links name a different host than this AppView. The Very Little Gravitas catalog uses its registered publishing origin. |
| `MENTION_INDEX_URL` | Optional public HTTPS Constellation origin for automatic Bluesky review intake. Defaults to `https://constellation.microcosm.blue` in full live mode. Use `off` to disable automatic suggestions. |
| `DB_PATH` | Path to the SQLite database used by the app. |
| `PORT` and `BIND_HOST` | Listener settings. Demo mode accepts only a loopback bind. |
| `DOCS_ONLY=1` | Public reference mode. Serves `/docs`, the schema index, `/llms.txt`, and health without OAuth credentials. It also serves `/catalog` when `PUBLIC_CATALOG_DID` is configured. |

Run `npm run oauth:key --silent` in a trusted environment to generate the OAuth key. Capture its output in a secure deployment secret and keep it out of logs and Git. `npm run catalog:manifest --silent` prints the catalog’s record keys and values for the configured `AT_CATALOG_DID` and `PUBLIC_URL`. The running app exposes the same manifest at `/api/catalog`. The publisher can use those record keys to publish or update the records on their PDS.

The Docker image runs the live app as a non-root user. Provide the live settings and persist `/data` between runs. Publish the Lexicons through a domain and repo under the namespace authority before treating private Spaces and third-party schema resolution as verified. [Lexicon resolution](https://atproto.com/specs/lexicon)

### Check the configuration

Verify the browser can retrieve `/oauth-client-metadata.json` and `/.well-known/jwks.json` at `PUBLIC_URL`. Publish the show, season, episode, and mapping records using the account named by `AT_CATALOG_DID` before recording live interoperability results. [First catalog publication](RELEASING.md#first-catalog-publication)

Verify `/account/oauth-client-metadata.json` on the TV Club origin declares only `atproto` and a callback on that origin. Keep the original per-club client IDs and callbacks. Rehearse with an account that hosts one club and belongs to a second. Check that each club’s grant stays scoped, the host tools appear only for the club they host, and a thread link returns to that thread after consent. Revoke the second club’s invitation and verify the same TV Club session loses discussion access there. [Sign-in and host tools](../public/docs/club.md)

### Host waitlist

Before opening the waitlist, designate one operator with private database access. Verify the public contact mailbox can receive mail and that the form and receipt link to it. Confirm that the app and proxy omit request bodies and queries from logs. Exercise the form with fictional addresses on an isolated deployment. Check that a second submission gets the same receipt and leaves one pending request. The app sends no mail and provides no HTTP interface to read entries.

Use a private, unrecorded interactive terminal on the app host with the service account’s permissions. Set `DB_PATH` to the existing SQLite file. Keep addresses out of shell arguments, files, screenshots, issue reports and logs.

- **Someone wants to leave.** Confirm privately that they control the mailbox. Run `node src/review-host-waitlist.mjs --find` to see only their request. Type their address at the prompt, check the match and date, then type `REMOVE`. Matching ignores case and keeps plus tags. If the request changed, review it again before deciding.
- **Review in order.** Run `node src/review-host-waitlist.mjs`. Type `SKIP` for the next pending request, `FIND` to look up an address or press Enter to exit. Skipping leaves the order intact. Each new session begins with the oldest pending request.

When a place opens, follow these steps.

1. Treat each submission as unverified. For an approved candidate, confirm interest privately with the address owner before proceeding. Give them the TV Club origin’s `/clubs/start` link without personalized parameters. If they need an account, offer hosted signup during the operator-controlled rehearsal. A new account returns to the enrollment instructions.
2. Confirm the account DID privately with the host, checking any handle against that DID. Add the DID to `TV_CLUB_REHEARSAL_HOST_DIDS` in private configuration and redeploy. Keep the existing enrollments. Have the host reopen `/clubs/start`, confirm their account and allow Space setup. The waitlist does not change membership or Media Discussions access.
3. After handling or declining a request, check the displayed address and type `REMOVE` to discard it. A stale removal leaves a newer submission intact. Repeat for the next request.

The private database stores the submitted address until removal or expiry. A case-insensitive address digest suppresses retries for 90 days from first receipt, even after handling. Expired requests disappear from the queue and are pruned on subsequent expiring writes. Protect the SQLite journal and backups on the same basis. Each server process limits submissions to 30 per minute across the site, including retries. If intake is disrupted, disable the switch and review aggregate request status counts.

### Bulk club invitations

Use local fictional accounts to add people from three successive searches. Preview a Bluesky list and starter pack, select some of the accounts, remove one from the draft, and confirm the exact remainder. Use a desktop viewport and a narrow phone viewport. Verify that previews and draft changes never write membership, the same DID appears only once, and a confirmation only affects the selected Space. Simulate a failed confirmation and retry the remaining selection. Check the single-account invitation and revocation form separately. [Host invite guide](../public/docs/club.md#invite-several-people)

### Private club rehearsal

Use a separate hosted club to exercise **Invited members only**. Compare its signed-out response with an unknown club URL. Verify sign-in, a forwarded reply link with a query and fragment, a fresh Space grant, and access after revocation. Revoke the app grant at the provider as a separate check and confirm calendar and cover requests fail before reauthorizing. Deploy releases that implement private visibility (`0.1.0-alpha.48` or later) while private clubs exist. Earlier builds treat hosted club landing pages as public. [Private club guide](../public/docs/club.md#private-club-links)

### PDS cover rehearsal

Use an isolated instance with synthetic art and separate host and reader accounts. Run the [offline two-PDS check](../integration/two-pds/covers.md) first. Enable `TV_CLUB_PDS_COVERS=1` and renew Space consent. The host needs JPEG upload permission, Space cover access and permission to create and delete public cover records. A reader needs cover read access. Site sign-in stays independent. The pinned Space API lacks conditional deletion. Check for the host warning when earlier member records remain on the PDS. Keep [#133](https://github.com/danhon/atproto-media/issues/133) open until safe cleanup is verified.

1. Test both visibility settings and two clubs. Upload and describe a cover in **Edit club page**. Check the landing page, a direct reply and saved image URLs before and after revocation. Repeat with standard appearance and each trusted design.
2. In an unlisted club, compare the signed-out page and share metadata before and after approving the saved image and description. Edit only the description and verify that the old public URL stops working. Simulate a failed removal while changing to private. Restore access, reopen the editor and check confirmation. Switching back must leave the cover members-only.
3. With the flag on, old SQLite images are restricted to members. The host can move the saved image to the PDS or explicitly select **Use a solid background** to retire it. Inventory and back up existing entries privately before rollout. Disabling the flag hides PDS images and suspends remote cleanup. It can expose an unmigrated unlisted SQLite cover again. Resolve pending withdrawals before rollback. Never infer public approval from old visibility.

Record aggregate results under [#131](https://github.com/danhon/atproto-media/issues/131). A provider rehearsal and [zero unresolved existing covers](adr/0007-host-uploaded-club-artwork.md#evidence-required-for-alpha) remain opening requirements.

### Logging and security

Set `LOG_LEVEL` to `DEBUG`, `INFO`, `WARNING` or `ERROR`. The application defaults to INFO. The live deployment explicitly uses DEBUG through launch. Set `LOG_FILE` to an app-writable path on a mounted directory to enable structured file output alongside readable stdout. The fleet operator configures the mount, collector and retention. [Logging specification and release checks](tv-club-logging.md)

For source analysis, dependency advisories, release inventories, and the nightly browser inspection on the Mac, see the [security checks runbook](security-checks.md).

### Deployment

Deploy from the clean `main` checkout on ubuntuplex with `make deploy-verified`. From the Mac, run `ship` from `main` to start the deploy on ubuntuplex. Repeat the shared and TV Club checks with `make verify-live` from the deployed revision. [Preflight and opening checks](LIVE-ACCEPTANCE.md#public-preflight)

## Live acceptance checks

Follow the [TV Club opening checklist](LIVE-ACCEPTANCE.md#before-opening-tv-club). Defer [PoC acceptance](LIVE-ACCEPTANCE.md#media-discussions-proof-of-concept) until the web alpha opens.
