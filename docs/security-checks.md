# TV Club security checks

The source check answers whether the JavaScript or its locked dependencies have known findings. The browser check exercises what a signed-out visitor, an invited member, and a revoked member can actually see. The CycloneDX inventory describes the full lockfile for a release revision, including development dependencies and optional packages for other platforms. Check the production image before concluding that a listed package shipped.

## GitHub

Open **Actions → TV Club security**. Each run records the full Git revision it examined. Scheduled workflows load from the default branch, `main`. The workflow explicitly checks out `pilot/episode-directory` for the nightly job and for a manual run launched from `main`. Keep both branches’ copies of the workflow in sync while the pilot ships from this branch. [Workflow](../.github/workflows/security.yml)

| Trigger | Evidence |
| --- | --- |
| Pull request targeting the pilot or push to the pilot | JavaScript CodeQL analysis and npm advisories for the locked dependency tree |
| Daily at 09:41 UTC | Fresh npm advisory results even when the lockfile is unchanged |
| Version tag | npm advisory check and downloadable full-lockfile CycloneDX inventory identified by commit |
| **Run workflow** on `main` | Source, dependency, and inventory checks for the current pilot. Select the passive fixture option to rehearse the Mac workload on a GitHub-hosted runner. |

For a manual rehearsal from a checkout, run:

```sh
gh workflow run security.yml --ref main -f passive_fixture=true
```

Read the job summary as well as the conclusion. A completed check with findings stays green during triage. An incomplete check fails. Download the CycloneDX artifact if you need to match an advisory to a particular build. Artifacts expire after 90 days.

## Nightly on the Mac

The signed-in Mac user owns the LaunchAgent. It runs at **03:15 local time**, after the auction’s 02:00 job, with hourly retry opportunities. Both workloads use the auction lock, including after wake. The TV Club runner checks out the remote pilot revision in a disposable directory so a copy-editing branch can stay open in VS Code.

With Docker running on the Mac, a fresh temporary checkout can install the agent and start its first run. The installer requests a first run immediately. If the auction holds the lock or is due to run shortly, the request stays queued. The installer prints aggregate status. Exit 0 means a completed inspection, 1 means incomplete or stale, and 2 means deferred.

```sh
(
  set -e
  checkout=$(mktemp -d)
  trap 'rm -rf "$checkout"' EXIT
  git clone -q --depth 1 --branch pilot/episode-directory https://github.com/danhon/atproto-media.git "$checkout/repo"
  python3 -I "$checkout/repo/scripts/mac-security-passive.py" install
)
```

Read the latest result without running the browser again:

```sh
python3 -I "$HOME/Library/Application Support/atproto-media-passive/mac-security-passive.py" status
```

A completed run has a revision, a scanner version, evidence for all three journeys, and the findings summary. A skipped attempt indicates why work was deferred. Treat an incomplete run or a last completion more than 36 hours old as missing coverage. The Mac keeps its Docker ownership token in the same private application-support directory. Preserve it while the runner has Docker resources. A runner removes only resources bearing its own token. Check the owner before manually removing artifacts left by a pre-ownership test build. The Mac keeps the five most recent inspections, the latest attempt (including a deferred run), and the last completion in its private state directory. [Scheduler](../scripts/mac-security-passive.py)

## Reviewing findings

The browser signs in with fictional accounts against a disposable TV Club. The observer and browser run in disposable containers sharing a loopback-only network. The fixture build uses the committed files and pinned image references. The passive observer inspects ordinary fixture traffic while the browser assertions check membership and revocation. A control response verifies that the scanner really inspects traffic. The shareable output contains journey evidence, rule identifiers and counts. Raw traffic can include cookies, OAuth parameters, and private page contents. Do not attach it to issues or CI artifacts.

For a new finding, record the revision, rule or advisory ID, affected source area or fixture journey, and an owner and follow-up date. Check the relevant code or dependency before deciding whether it affects the deployed app. A failed scanner or missing journey calls for a rerun and investigation of the check itself. [Research and rationale](research/tv-club-owasp-scans.md)

## Verification

On **December 6, 2026 at 8:42:25 p.m. Pacific** (December 7 at 04:42:25 UTC), the Mac completed its first verified passive inspection of `bb639f2972ab8d6cfc745099078f930000679b5e` with ZAP 2.17.0. The local status reported `stale: false`. The latest attempt and latest completion matched.

| Fixture evidence | Mac result |
| --- | --- |
| Signed-out, invited-member and revoked-member journeys | One completed journey each |
| Rule 10031 | Two informational observations |
| Rule 10112 | Three informational observations |

The hosted rehearsal for the same revision reported the same journey and rule counts. This verifies the installed Mac runner after its initial Docker-unavailable attempt. The first unattended 03:15 run still needs a separate completion timestamp. [Matching hosted rehearsal](https://github.com/danhon/atproto-media/actions/runs/47750181382)

An earlier, broader hosted browser rehearsal reported one medium and nine informational observations. The first source check reported two high CodeQL results and 21 high and four moderate npm dependency entries across three advisories. The full-lockfile inventory contained 162 components. [Earlier browser rehearsal](https://github.com/danhon/atproto-media/actions/runs/47747238193) · [First source and dependency run](https://github.com/danhon/atproto-media/actions/runs/47745819258)

## Neuromancer launch triage

### Release follow-up for 0.1.0-alpha.43

The release addresses the two production findings from the December 6 review. TV Club sign-in caps each identity and OAuth provider response at 64 KiB as bytes arrive, including the response to a pushed authorization request. Authenticated PDS operations and ordinary catalogue queries retain their existing response policies. The media pilot’s separate watch-eligibility check reads the configured test account’s Spaces key using the existing repository transport. Invites by handle require the first valid claimed handle and exact forward DID to agree. A directly entered DID remains usable without a claimed handle. [Release revision](https://github.com/danhon/atproto-media/tree/v0.1.0-alpha.43) · [Launch evidence](https://github.com/danhon/atproto-media/issues/80)

| Regression | Release-candidate verification |
| --- | --- |
| OAuth discovery | The SDK reaches the consent URL with ordinary DID, protected-resource and authorization-server documents. All three document types are rejected on an over-limit declaration or an over-limit stream. A subsequent response exactly at the limit succeeds. [SDK fixtures](../test/oauth-discovery.test.mjs) |
| Invitation identity | A mixed-case match selects the intended DID. Missing or malformed aliases and a match found only after the claimed handle cannot grant access by handle. An explicit DID can still be invited. [Space tests](../test/club-space.test.mjs) |
| Discussion privacy | In Chromium, the public event feed has the same body across three membership states. Only the invited member gets the private post. The PWA can reconnect while invited. If membership ends while offline, its first discussion response after reconnect denies access. [Browser rehearsal](../scripts/verify-tv-club-browser.mjs) |

The release-candidate fixtures passed all ten SDK over-limit cases (three discovery documents, pushed authorization and token exchange, each with and without a declared length), the invitation identity cases, and the three-state discussion and calendar checks. The worker-controlled member page also read the public feed and retained only the three public offline assets. These checks use fictional accounts. Physical iPhone installation and real-provider consent have their own acceptance checks. The Mac run and December 6 triage describe the earlier revision. [Device and live acceptance](LIVE-ACCEPTANCE.md)

### December 6 assessment

Decisions below apply to the December 6 pilot revision above. The release owner should revisit them before the December 30 launch target, or sooner if sign-in, account resolution, rendering, cross-origin access, or the dependency tree changes. GitHub’s evidence here comes from the Actions jobs. Dependabot alerts were disabled and the workflow retained only the CodeQL summary. [Launch security acceptance checks](https://github.com/danhon/atproto-media/issues/80) · [Launch tracker](https://github.com/danhon/atproto-media/issues/57)

### Dependency findings

Full-lockfile and production-only npm audits each reported 21 high and four moderate dependency entries, zero critical, and **three distinct advisories**. npm counts packages that inherit an affected dependency. Inspection of the deployed image at `ebf8eaa` found both affected packages installed. Its Dockerfile, dependency manifests and application source matched the inspected revision.

| Advisory | Exposure in TV Club | Decision and owner |
| --- | --- | --- |
| Zod 3.25.76, oversized collections | A signed-out visitor can start Atmosphere sign-in. The OAuth SDK reads remote provider metadata as JSON and validates array fields with Zod. Those metadata arrays have no declared maximum. The advisory concerns oversized constrained collections, so its exact failure mode is unconfirmed here. The separate, reachable risk is reading the entire remote response before validation. The handle lookup’s size limit covers a different request. | **Fix before opening self-service sign-in to a wider audience.** The OAuth maintainer should cap remote discovery responses as bytes arrive, before JSON parsing. Cover DID documents (including `did:web`), protected-resource metadata and authorization-server metadata. For each, verify ordinary sign-in and clean refusal of over-limit responses with and without a declared length using small synthetic fixtures. The SDK requires Zod 3. The 4.6.6 fix applies to schemas with explicit upper bounds. [Advisory](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5) · [Upstream fix](https://github.com/colinhacks/zod/pull/6652) |
| minimatch 10.2.6, escaping | The package ships through the Lexicon CLI builder. Its immediate consumer uses ordinary pattern matching. The reviewed code has no caller of the affected `escape()` API. | **Defer the upgrade.** The dependency maintainer should take a compatible builder update that resolves minimatch to 11.0.8 or later. [Escaping advisory](https://github.com/advisories/GHSA-c859-jr93-m5j4) |
| minimatch 10.2.6, pattern optimization | The same consumer uses optimization level 1. The advisory requires level 2 or above. No visitor-controlled glob reached this tooling in the reviewed app. | **Defer with the same upgrade.** Reassess both findings if the builder moves into a request handler, external patterns become supported, or its options change. [Optimization advisory](https://github.com/advisories/GHSA-g3hv-75wg-m249) |

### Source findings

The GitHub job recorded two high CodeQL alerts. A CodeQL 2.27.6 replay pinned to the Mac's exact revision confirmed both source locations. Both are command-line scripts excluded from the application image. [Pinned source replay](https://github.com/danhon/atproto-media/actions/runs/47752731784/job/146409072155) · [Image inputs](../Dockerfile)

- **Incomplete multi-character sanitization** occurs in the Doctor Who importer while stripping tags from a story-part title. Every consumer of these rows reads the date and discards the part title. There is no path from this value to the website’s HTML in this revision. The catalogue maintainer can remove the unused title extraction during importer maintenance. Reassess before exposing that field. [Importer](../scripts/import-doctor-who.mjs)
- **Incomplete URL substring sanitization** occurs in the Doctor Who migration rehearsal’s publisher-handle assertion. The rehearsal is read-only against the network. Tighten the assertion with the shared identity fix below and rerun the rehearsal with an exact claimed handle. [Migration rehearsal](../scripts/rehearse-doctor-who-migration.mjs)

Review of account lookup also identified a production change for **the club membership maintainer to make before launch**. When a host invites someone by handle, apply the AT Protocol rule at the shared DID-document reader. The first syntactically valid handle URI in the ordered alias list is the claimed handle. Compare the two whole handles after lowercasing, and require forward resolution to the exact DID. Test a mixed-case valid match, a match only in a later alias, and missing or malformed metadata. Failed handle verification must leave the roster untouched. Preserve invitations explicitly addressed by DID. No unauthorized invitation or access was observed. [AT Protocol DID documents](https://atproto.com/specs/did#did-documents)

### Browser findings

The Mac summary retains rule counts and journey completion. It does not identify the response or attribute for an individual alert. A separate synthetic check at the same revision compared signed-out, invited and revoked responses, including their bodies, cache and cross-origin headers. The separate Chromium PWA check exercised the service worker, which the passive job disables.

| ZAP rule | What the checks establish | Launch decision |
| --- | --- | --- |
| 10031, user-controllable HTML attribute (two informational) | A club deep link carries two validated discussion identifiers into hidden sign-in fields. The renderer quotes and escapes the fields. Those reflections are consistent with the count. ZAP did not establish script execution or identify these as the exact two fields. | Keep the alert visible. The web maintainer should check new reflections against the actual attribute context when templates or counts change. The observed behavior can ship. [Rule 10031](https://www.zaproxy.org/docs/alerts/10031/) |
| 10112, session management response identified (three informational) | Sign-in and sessions are expected in the fixture. The invited member saw the private post. The signed-out and revoked visitors could not read it. All three discussion responses and the successful callback used `private, no-store` and omitted cross-origin read permission. | No change required for this detection. Keep membership and revocation checks as release gates. This loopback fixture uses a synthetic provider. [Rule 10112](https://www.zaproxy.org/docs/alerts/10112/) |
| 10098, cross-domain misconfiguration (one medium, earlier rehearsal) | The broader run also fetched the public release-event feed. That feed returned identical bytes for all three visitors, wildcard origin permission and no credential allowance. Private discussion responses omitted that permission. The older aggregate does not identify the flagged URL. | Preserve public event interoperability. The web maintainer should verify this boundary on the release candidate and investigate any new wildcard response on a private route before launch. The narrower Mac result alone cannot clear the earlier alert. [Rule 10098](https://www.zaproxy.org/docs/alerts/10098/) |
| 10109, modern web application (one informational, earlier rehearsal) | ZAP recommends browser coverage for pages that use JavaScript. The separate PWA regression confirmed three public cache entries, a generic offline screen, successful reconnect while invited, and denial on the next online reload after revocation. Revocation while offline remains a separate release-candidate check. | Keep the browser regression in release verification. No product change required for this detection. [Rule 10109](https://www.zaproxy.org/docs/alerts/10109/) |
