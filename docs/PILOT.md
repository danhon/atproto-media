# Episode pilot review guide

The pilot uses *Doctor Who: 73 Yards* to test whether a visitor can find conversations from several communities on one episode page. *Widow’s Bay* adds a full staged season with an official Apple TV watch link for each episode. [FanFare discussion](https://fanfare.metafilter.com/24173/Doctor-Who-73-Yards) · [Reddit discussion](https://www.reddit.com/r/doctorwho/comments/1czz9u3/doctor_who_1x04_73_yards_postepisode_discussion/) · [Apple TV catalog](https://tv.apple.com/us/show/widows-bay/umc.cmc.1zzly0vah46bnvnwf0qkrjhh2)

## Local review

Use [local setup](../README.md#run-locally) for the two sites and [the contributor guide](../CONTRIBUTING.md) for editing, testing and a club with fictional accounts. Run the episode checks below on the media origin. Use the [live checklist](LIVE-ACCEPTANCE.md) for actual account hosting, personal data server (PDS) writes and portability.

| Command | What it serves |
| --- | --- |
| `npm run dev` | Both sites in demo mode, with local SQLite storage and automatic server restarts. |
| `npm run dev:club` | An isolated TV Club rehearsal with simulated accounts and Spaces. |
| `npm start` | Builds the guides and runs the server with the shell's environment. Defaults to the media demo. Set `DB_PATH` to choose another database or `TV_CLUB_PUBLIC_URL=http://localhost:3000` to add the club homepage on the default port. |
| `docker compose up --build` | With default settings, only [the documentation](http://127.0.0.1:3000/docs). Compose reads `.env` and defaults to `DOCS_ONLY=1`. Stop any other server on port 3000 first. |

### Episode checks

1. Open *73 Yards* while signed out. When the source verifies anonymous visibility, check that its attribution, spoiler guidance, and original link appear. A source that denies or cannot verify access must be absent from the page and `/api/episodes/73-yards`. FanFare may present a challenge. Reddit verification requires approved API access and is currently unavailable on the pilot.
2. Open `/episodes/widows-bay-s01e01`. Use the season links to check that all ten released episodes have their own pages and each watch link opens the corresponding Apple TV episode page.
3. Check the page source for its canonical URL and Open Graph metadata. Confirm the preview copy and artwork omit spoilers and restricted discussion material.
4. Exercise local discussion and private watch history with two demo identities, such as `pilot-one.example` and `pilot-two.example`. Confirm switching identities changes whose private log is displayed.
5. Resolve `https://www.imdb.com/title/tt28704625/` and the BBC iPlayer link through `/api/resolve?url=…`. Both resolve to `73-yards`. The AT URI is available when a catalog DID is configured.
6. Check `/catalog/franchise/battlestar-galactica`, `/catalog/franchise/power-rangers`, `/catalog/show/detective-conan`, and `/catalog/show/the-simpsons`. Compare what each episode page preserves against the source notes. [Fixture scope and sources](research/television-edge-case-fixtures.md)
7. For published events, use `npm start` with `AT_CATALOG_DID` set to the [pilot catalog publisher](RELEASING.md#first-catalog-publication). Open `/events`. Filter to `doctor-who-2023` to see the BBC broadcast and the separate Disney+ release of *73 Yards*, or to `neuromancer` for Apple’s announced releases labeled with inferred starts. Open **PDS record**, **Smoke Signal**, and **atmo.rsvp** and confirm the title and event key match. [Event AppView guide](../public/docs/events.md)

### Browser rehearsal

After the initial `npm ci`, install Chromium once for the locked Playwright version. Run the second command whenever you want to repeat the rehearsal.

```sh
PLAYWRIGHT_SKIP_BROWSER_GC=1 npx playwright install chromium
npm run test:browser
```

The same command runs in CI on pull requests, pushes to `main`, and manual runs. It starts the real app on loopback with fictional accounts, simulated OAuth and Spaces, and a fresh roster per scenario. It exercises phone and desktop sign-in, invitations, and confirmation recovery. Use [live acceptance](#live-acceptance-checks) for real account consent and PDS behavior. The regular test suite checks public `.js` as classic browser scripts and `.mjs` as modules.

The PWA scenario runs with a service worker and checks the manifest launch address, exact return from OAuth, offline navigation, and membership after reconnect. Use the [device acceptance checks](tv-club-pwa.md#device-acceptance) to verify installation and standalone consent on a physical iPhone.

### Review staged changes

For a “must make zero calls” test, count calls to the provider and assert the count after the operation returns. Production code may catch an assertion thrown inside a provider stub. The [publication replay test](../test/club-publication.test.mjs) exercises both the returned result and the call count.

For the maintainer workflow, use Bash, Git, npm, Python 3 and an authenticated Codex CLI. Stage the files you want to review, then run `npm run review:staged`. It installs dependencies and runs `npm test` and both Python security suites in a private checkout of the Git index. Codex reviews that checkout with the base commit, the tested tree, and the test counts. Rerun after changing the staged files. On ubuntuplex the command runs the test suite through the fleet gate.

### Deployment

Deploy from the clean `main` checkout on ubuntuplex with `make deploy-verified`. The fleet deploy pulls `origin/main` with a fast-forward before building. From the Mac, run `ship` from `main` to start the deploy on ubuntuplex. To repeat the signed-out media and TV Club checks, run `make verify-live` from the deployed revision. [Live acceptance](LIVE-ACCEPTANCE.md)

### Maintaining episode links

`data/episode-routes.json` freezes the legacy aliases, and `data/episode-share-paths.json` binds the show-qualified share paths. Both registries are scoped to the instance’s catalog and keyed by episode record key. Keep their published paths and targets when changing numbering, season membership, or franchise navigation. Reserve paths to unavailable episodes and extend the registry when publishing a new share path. Verify redirects, the `/api/resolve` result, and discussion attachment together.

## Live setup

### Operational logging and security checks

Set `LOG_LEVEL` to `DEBUG`, `INFO`, `WARNING` or `ERROR`. The application defaults to INFO; the pilot explicitly uses DEBUG through launch. Set `LOG_FILE` to an app-writable path on a mounted directory to enable structured file output alongside readable stdout. The fleet operator configures the mount, collector and retention. [Logging specification and release checks](tv-club-logging.md)

For source analysis, dependency advisories, release inventories, and the nightly browser inspection on the Mac, see the [security checks runbook](security-checks.md).

| Setting | Purpose |
| --- | --- |
| `PUBLIC_URL` | `https://media.experiments.verylittlegravitas.com` for the public pilot. |
| `AT_CATALOG_DID` | DID of the account publishing the pilot’s catalog records. |
| `PUBLIC_CATALOG_DID` | Optional publisher DID for the signed-out `/catalog` browser. It fetches published records from the publisher’s PDS and works in documentation-only mode. Episode resolution and Bluesky attachment use the publisher set by `AT_CATALOG_DID`. |
| `AT_OAUTH_PRIVATE_JWK` | Private ES256 signing key for the OAuth client. Keep the key in deployment secrets. |
| `DIRECTORY_MODERATOR_DIDS` | Optional comma-separated list of accounts allowed to moderate the directory. |
| `PILOT_TEST_DID` and `PILOT_TEST_HANDLE` | Designate the test account for OAuth, reactions, the second private watch client, and self-service club rehearsal on the TV Club origin. With TV Club enabled, the tester starts or resumes a separate invitation-only club at `/clubs/start`. The episode pages remain public. |
| `TV_CLUB_AUTHORITY_DID` | Enables dedicated OAuth for the Neuromancer TV Club. Configure the DID of its invitation-only Space authority. The public watch schedule works without this setting. |
| `TV_CLUB_PROVIDER_SIGNUP=1` | Enables Bluesky-hosted account creation from a published club invitation. Leave unset for general use until the [fresh-account rehearsal](LIVE-ACCEPTANCE.md#create-an-account-from-a-tv-club-invitation) passes. |
| `TV_CLUB_REHEARSAL_HOST_DIDS` | Optional comma-separated account DIDs for additional hosts on the TV Club origin. Each can create one rehearsal club. With additional hosts, a signed-out GET to `/clubs/start` redirects to `/account?next=%2Fclubs%2Fstart`. The account form returns the verified account to its own setup. With only the designated tester, the start link goes directly to its existing setup. The watch and reaction pilot still uses `PILOT_TEST_DID`. |
| `TV_CLUB_PUBLIC_URL` and `TV_CLUB_PREVIEW_URL` | Optional dedicated club origin and redirect-only preview origin. Serve both through the proxy and verify both certificates before enabling the club move. The legacy club OAuth client remains available for existing sessions. |
| `MAPPING_PUBLISHER_DIDS` | Up to four trusted publisher DIDs, comma separated. A full live instance defaults to the catalog DID. Its resolver accepts repository snapshots for up to 60 seconds, with up to 1,500 records per publisher. If a selected publisher cannot be checked, the resolver withholds its results and reports unavailable. |
| `EVENT_PUBLISHER_DIDS` | Optional list of up to four comma-separated public event publisher DIDs. Defaults to `AT_CATALOG_DID` for the read-only AppView at `/events`. |
| `EVENT_CATALOG_ORIGIN` | Optional HTTPS origin of Neuromancer episode links published by a custom `AT_CATALOG_DID`. Set this when the catalog’s event links name a different host than this AppView. The Very Little Gravitas pilot catalog uses its registered publishing origin. |
| `MENTION_INDEX_URL` | Optional public HTTPS Constellation origin for automatic Bluesky review intake. Defaults to `https://constellation.microcosm.blue` in full live mode. Use `off` to disable automatic suggestions. |
| `DB_PATH` | Path to the SQLite database used by the app. |
| `PORT` and `BIND_HOST` | Listener settings. Demo mode accepts only a loopback bind. |
| `DOCS_ONLY=1` | Public reference mode. Serves `/docs`, the schema index, `/llms.txt`, and health without OAuth credentials. It also serves `/catalog` when `PUBLIC_CATALOG_DID` is configured. |

Verify the browser can retrieve `/oauth-client-metadata.json` and `/.well-known/jwks.json` at `PUBLIC_URL`. Publish the show, season, episode, and mapping records using the account named by `AT_CATALOG_DID` before recording live interoperability results. [First catalog publication](RELEASING.md#first-catalog-publication)

Verify `/account/oauth-client-metadata.json` on the TV Club origin declares only `atproto` and a callback on that origin. Keep the original per-club client IDs and callbacks. Rehearse with an account that hosts one club and belongs to a second. Check that each club’s grant stays scoped, the host tools appear only for the club they host, and a thread link returns to that thread after consent. Revoke the second club’s invitation and verify the same TV Club session loses discussion access there. [Sign-in and host tools](../public/docs/club.md)

### Bulk club invitations

Use local fictional accounts to add people from three successive searches. Preview a Bluesky list and starter pack, select some of the accounts, remove one from the draft, and confirm the exact remainder. Use a desktop viewport and a narrow phone viewport. Verify that previews and draft changes never write membership, the same DID appears only once, and a confirmation only affects the selected Space. Simulate a failed confirmation and retry the remaining selection. Check the single-account invitation and revocation form separately. [Host invite guide](../public/docs/club.md#invite-several-people)

### Private club rehearsal

Use a separate hosted club to exercise **Invited members only**. Compare its signed-out response with an unknown club URL. Verify sign-in, a forwarded reply link with a query and fragment, a fresh Space grant, and access after revocation. Revoke the app grant at the provider as a separate check and confirm calendar and cover requests fail before reauthorizing. Deploy releases that implement private visibility (`0.1.0-alpha.48` or later) while private clubs exist. Earlier builds treat hosted club landing pages as public. [Private club guide](../public/docs/club.md#private-club-links)

Run `npm run oauth:key --silent` in a trusted environment to generate the OAuth key. Capture its output in a secure deployment secret and keep it out of logs and Git. `npm run catalog:manifest --silent` prints the catalog’s record keys and values for the configured `AT_CATALOG_DID` and `PUBLIC_URL`. The running app exposes the same manifest at `/api/catalog`. The publisher can use those record keys to publish or update the records on their PDS.

The Docker image runs the live app as a non-root user. Provide the live settings and persist `/data` between runs. Publish the Lexicons through a domain and repo under the namespace authority before treating private Spaces and third-party schema resolution as verified. [Lexicon resolution](https://atproto.com/specs/lexicon)

## Live acceptance checks

Use the [live acceptance checklist](LIVE-ACCEPTANCE.md) for the public checker, exact test steps, and what evidence to record. The watch check waits for the test account’s `#atproto_kem` key. If the account signed in before its PDS added that key, sign out and back in to grant Space access once ready.

- In a controlled public Bluesky post, share the episode page. Open its review queue as a moderator after Constellation indexes the backlink. Confirm it appears without a submission and that an anonymous reader can see it after it is listed. Repeat with a reply and with a matching BBC or IMDb URL. The manual link form can cover backlinks the index missed. Change the author’s logged-out visibility and verify that the post disappears for guests after the change is recognized. [Bluesky visibility preferences](https://bsky.network/docs/about-bluesky-content/visibility-preferences/)
- Verify browser OAuth, a public reaction write, and a PDS read with the designated Bluesky-hosted test account. Blacksky-hosted account verification is deferred. Keep restricted content out of all public results. [Blacksky-Only Posts](https://docs.blacksky.community/using-blacksky/posts-and-feed/blacksky-only-posts)
- Verify private watch portability when Personal Space writes are enabled. Use a second authorized client, then migrate a dedicated test account to another PDS and repeat the read and update. Confirm the same episode still resolves. Keep this acceptance check open until the live test runs. [AT Protocol Spaces](https://atproto.com/guides/spaces) · [Account migration](https://atproto.com/guides/account-migration)
- Review the public episode URL in Facebook Sharing Debugger and an X share preview. Confirm the title, caption, and image are spoiler-safe. [Facebook sharing guidance](https://developers.facebook.com/docs/sharing/webmasters/)

Record evidence in the [pilot tracking issue](https://github.com/danhon/atproto-media/issues/2). Public deployment approval is tracked in [issue #1](https://github.com/danhon/atproto-media/issues/1), and DNS setup is tracked in [issue #11](https://github.com/danhon/atproto-media/issues/11). [Episode pilot milestone](https://github.com/danhon/atproto-media/milestone/2) · [Follow-on milestone](https://github.com/danhon/atproto-media/milestone/1)
