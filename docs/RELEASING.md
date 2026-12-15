# Releasing the prototype

Use [Semantic Versioning](https://semver.org/) for the software and documented HTTP API. The package version drives the running version at `/docs`, `/docs/lexicons`, and `/api/healthz`.

Both sites ship in one image from `main`. Use [short-lived contributor branches](../CONTRIBUTING.md) targeting `main` and one release tag per approved build. Record the exact tested Git revision and last verified rollback revision alongside the version. A deployment can share a package version with earlier builds.

Use the [TV Club deployment checks](LIVE-ACCEPTANCE.md#public-preflight). Record the opening decision in [#57](https://github.com/danhon/atproto-media/issues/57) and premiere readiness in [#95](https://github.com/danhon/atproto-media/issues/95). The [73 Yards PoC](../ROADMAP.md#media-discussions-proof-of-concept) stays frozen until the web alpha opens. Its results belong to [#2](https://github.com/danhon/atproto-media/issues/2).

Use the [periodic conformance review](../public/docs/conformance/periodic-review.md) for monthly checks and releases that change a Lexicon, record address, OAuth grant, privacy boundary, or interoperability contract.

1. Set the next version with `npm version <version> --no-git-tag-version` and move the [unreleased entries](../CHANGELOG.md#unreleased) under the new version heading. Keep the Unreleased heading for the next change.
2. Run `npm ci` and `npm test`. Check that both documentation and the schema index report the package version.
3. Tag the approved release commit `v<version>` and publish release notes with that tag. Point a deployment at the tested commit and check the release version in its health response.

Once a Lexicon has been published, preserve backwards compatibility as specified by AT Protocol and use a new NSID for an incompatible schema. Keep the Lexicon format number at `1` while using that format. [Lexicon evolution rules](https://atproto.com/specs/lexicon#lexicon-evolution)

For each schema change, archive the prior and target schema profiles, test both reader generations, and record supported exports and any lossy or unsupported cases. Use a reviewed migration plan for crosswalks and new writes. Keep the existing namespace records available through the transition. [Evolution, migration, and export specification](../public/docs/evolution.md)

Use the existing catalog publisher for create-only plans. It refuses to replace a different value at an existing key. A correction or migration that updates records needs an explicit plan for the owning repository, guarded writes, and a reread of the affected addresses. Rehearse the smallest representative batch and rerun its dry run after verification. [Choosing a migration for a change](../public/docs/evolution.md#choosing-a-migration-for-a-change)

## First catalog publication

The catalog account is `media.verylittlegravitas.com` (`did:plc:3hadxdhrffrhzzbgki2tqty5`). Its current PDS is `https://cordyceps.us-west.host.bsky.network`. The account can change handles or PDS without changing its DID-based record addresses. The Lexicon authority is `_lexicon.media.verylittlegravitas.com`, with TXT value `did=did:plc:3hadxdhrffrhzzbgki2tqty5`. The publisher checks the current DID document, handle, DNS authority, expected PDS, and active repository before use.

On a verified checkout, run the credential-free preflight. The public origin names the intended full pilot instance for episode-page mapping URLs.

```sh
export AT_CATALOG_HANDLE=media.verylittlegravitas.com
export AT_CATALOG_DID=did:plc:3hadxdhrffrhzzbgki2tqty5
export AT_CATALOG_PDS=https://cordyceps.us-west.host.bsky.network
export PUBLIC_URL=https://media.experiments.verylittlegravitas.com
npm run catalog:publish
```

Review the publisher, manifest hash, and planned count. The initial manifest has four `com.atproto.lexicon.schema` records (`series`, `season`, `episode`, `mapping`) and 38 catalog records. The reaction and watch schemas remain candidates pending separate live checks. Keep the app password in `~/.config/atproto-media/catalog-app-password`, a regular file owned by the operator with mode `0600` and one password on one line. The CLI reads that file only with `npm run catalog:publish -- --apply`. It creates missing records in one repository transaction, guarded by the previously verified commit, and refuses differing records. After the write it reads every record from the public PDS at a stable repository head. A repeat dry run should report zero missing records. Inspect conflicting records or a changed repository before retrying. [AT Protocol Lexicon publication](https://atproto.com/guides/publishing-lexicons)

After the write, resolve a published schema through its DNS authority with an independent client and link the first read-only release to its verification. [Pilot review](PILOT.md) · [TitleGraph compatibility](research/titlegraph-compatibility.md)

## Doctor Who catalog backfill

Use the same public publisher settings as above. Deploy a version with the expanded catalog reader before applying the backfill. The dry run compares the exact manifest with the live repository. The first snapshot adds 1,087 records across the series, season, and episode collections. Existing pilot records, including the address for *73 Yards*, keep their existing values.

```sh
npm run catalog:publish -- --doctor-who
npm run catalog:publish -- --doctor-who --apply
npm run catalog:publish -- --doctor-who
```

The write uses create-only batches and verifies their values at a stable public repository head. If interrupted, review the new dry run and resume. An existing differing value stops publication. The final dry run should report zero missing records. The CLI can also read a mode-`0600` `~/.config/atproto-media/catalog-app-password.env` with a single `CATALOG_ACCOUNT_PASSWORD` assignment when the plain password file is absent. [Doctor Who scope and sources](../data/doctor-who/README.md)

## Star Trek catalog backfill

```sh
npm run catalog:publish -- --star-trek
npm run catalog:publish -- --star-trek --apply
npm run catalog:publish -- --star-trek
```

Use the same publisher settings and check the PDS write budget before applying. A backfill can use `--max-creates=N` with `--apply` to verify a limited first pass and report the remaining count. Resume after capacity returns and confirm the final dry run reports zero. The television and web episodes use the existing television collections. The films and scripted audio inventories ship on the website and in the source release. [Bluesky PDS rate limits](https://bsky.network/docs/rate-limits/) · [Star Trek film and audio scope](research/star-trek-screen-scope.md)

## BBC episode PID claims

Use `npm run catalog:publish -- --bbc` to verify the additive manifest. Deploy the corresponding catalog and resolver, then apply with `--bbc --apply` and confirm a new dry run reports zero missing. The manifest includes exact episode claims. The show, season, and serial links remain typed catalogue provenance. Existing episode addresses and pilot mapping records remain available. [BBC PID coverage](research/bbc-pid-coverage.md)

## Television compatibility fixtures

Use the existing catalog publisher settings. `npm run catalog:publish -- --television-fixtures` verifies the additive episode, season, and series manifest. Apply with `--television-fixtures --apply`, then confirm the dry run reports zero missing records. Verify that the public catalog can open the franchise and show pages and that the episode aliases and resolver agree. [Fixture scope and sources](research/television-edge-case-fixtures.md)

## Neuromancer launch catalog

Use the public publisher settings from [First catalog publication](#first-catalog-publication). Run the credential-free preflight twice.

```sh
npm run catalog:publish -- --neuromancer
```

Expect the same manifest hash and 12 candidate records on both runs. The publisher checks those exact public addresses at a stable repository head. It stops on a different value. Open `/catalog/review/neuromancer` on the instance configured for your publisher. [Review the launch publisher’s proposal](https://media.experiments.verylittlegravitas.com/catalog/review/neuromancer). Compare the SHA-256 at the bottom with the dry run. Expand a row to inspect its parent links and exact JSON. Compare the records with the [share-path registry](../data/episode-share-paths.json) and the [original releases](../data/episode-events.json). The keys are `neuromancer` in the series collection, `neuromancer-season-1` in the season collection and ten distinct keys in the episode collection. Titles and numbers are provisional. The reserved URLs identify the original slots.

Publication requires separate approval. The scoped create-only publisher uses the reviewed repository head as a write precondition. After publication, read back all twelve public records independently, check the parent URIs and repeat the dry run. Expect zero missing. A changed value requires a separate guarded correction plan. Keep the same keys and share paths. Complete the [two-club checks](launch.md#verify-the-episode-references) before opening. This catalog scope leaves every event record untouched.

## Episode release events

Use the existing catalog publisher settings. `npm run catalog:publish -- --episode-events` verifies the additive `community.lexicon.calendar.event` manifest and any existing episode record referenced by the events. Apply with `--episode-events --apply` and confirm a repeat dry run reports zero missing. Compare the repository records with `/api/catalog?scope=episode-events`. A custom catalog with event links on a separate host must use the same `EVENT_CATALOG_ORIGIN` in the CLI and AppView. Check the club’s public event links and iCalendar dates independently of external indexing. Neuromancer’s original event records keep their published episode links. The media host redirects those exact links to the shared release slots. Keep the manifest’s published values when deploying the redirects. Verify all ten destinations, event AT URIs and iCalendar UIDs before publishing any future link corrections. For each corrected record, append the owning publisher’s DID to `publishSharedLinkFor` in its [release data](../data/episode-events.json) after confirming the PDS write. [Episode event guide](../public/docs/events.md)
