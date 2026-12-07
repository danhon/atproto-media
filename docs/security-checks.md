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

The first completed hosted rehearsal observed one signed-out homepage visit, one invited member reading a discussion, and one revoked member returning to it. ZAP 2.17.0 reported one medium and nine informational observations. The source run reported two high CodeQL results. npm reported 21 high and four moderate dependency entries across three advisories. The inventory downloaded from GitHub contained 162 components. To verify the installation and first run on a particular Mac, use its local status command and compare the revision and journey counts. [Completed rehearsal](https://github.com/danhon/atproto-media/actions/runs/47747238193) · [First source and dependency run](https://github.com/danhon/atproto-media/actions/runs/47745819258)
