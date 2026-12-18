# Native Group access through credential expiry

Fable experiment · 18 December 2026 UTC · Original local commit `64f6ee17200a55d0cff22a2ef0c15828719fcbb2`

Direct measurements of a native Group Space on two disposable PDSes, for
[danhon/atproto-media#141](https://github.com/danhon/atproto-media/issues/141).
The probes contact the providers directly. Read [the findings](EVIDENCE.md) for the tested versions, controls and limits. The [provider Lexicons](lexicons/provider) come from [group-host](https://github.com/bluesky-social/group-host/tree/538c4f5cf3e0977852679e29f6ca2b3e53e52b13/lexicons/org/atgrp) under the [MIT license](LICENSE-provider). The media Lexicons are fixtures for this experiment only.

## What runs

One Compose project, `atproto-141`, with **no published ports**. Every
service shares one network namespace and probes run inside it.

| Service | What |
| --- | --- |
| `net` | PLC directory and two reference PDSes from `@atproto/dev-env` `0.0.0-spaces-alpha-20261124235736`, synthetic accounts ([env/network.mjs](env/network.mjs)) |
| `grouphost`, `console` | `ghcr.io/bluesky-social/group-host` 0.15.0, pinned by digest in [compose.yml](compose.yml) |
| `probe` | the same Node image plus headless Chromium, run on demand |

All accounts are fictional and exist only in the project's volumes.

## Repeat it

From this directory, use Docker Compose v2, Make and a fresh project. The default project name is `atproto-141`. Use a unique `COMPOSE_PROJECT_NAME` if it is in use. Run `make down` after the test even if a probe fails. Builds and probes use the fleet gate when available.

```sh
make build        # two images, through the fleet gate
make up           # an empty world
make probe S=expiry.mjs                      # about 11.5 minutes: waits for each credential's own exp
make probe S=summarize.mjs ARGS="/evidence/$(basename "$(ls -dt runs/expiry-* | head -1)")"
make probe S=audience.mjs                    # about 2 minutes, drives a browser for Group approvals
make down         # stop everything and delete the volumes
```

`make probe S=expiry.mjs ARGS="--smoke 30"` is a harness check that stops 30
seconds after the change. Its directory is named `smoke-…` and it is not an
expiry measurement.

## Files

- [probe/lib.mjs](probe/lib.mjs): sessions, service auth, Group tokens, space
  credentials, signed reads.
- [probe/expiry.mjs](probe/expiry.mjs): retained and fresh reads through real
  credential expiry, after last role loss, leaving and ejection.
- [probe/audience.mjs](probe/audience.mjs): effective audience with imported
  individual grants, what reveals them, and outside changes.
- [probe/group-oauth.mjs](probe/group-oauth.mjs): the browser approval that
  lets an app act as the Group.
- [probe/summarize.mjs](probe/summarize.mjs): reduces a run's observations.
- `evidence/` contains the two full runs. New probes write to ignored `runs/`. The archive omits the short smoke run, duplicate console logs and redundant Post keys from the event metadata. The probe still records the full synthetic Post URIs. Diagnostics omit browser pages, callback URLs and raw error bodies.

Archived observations use one `t` per reader per round. New observations record `t` and `completedAt` for each client operation, which may include a renewal. The regenerated summaries identify which clock the run used and mark a missing credential explicitly. The original observation rows are unchanged.

Treat a failed probe as incomplete. The timing reducer requires a completed full run, checks coverage through expiry and stops on inconclusive results such as transport failures or missing records. The audience probe requires the initial administrator import and subsequent grant changes to succeed before measuring their effects. Neither probe certifies a deployment.

## Check the archived times offline

The reducer needs only Node. These commands regenerate the summary from 6,116 observations in a temporary directory.

```sh
recorded=evidence/expiry-20261218T015130
work=$(mktemp -d)
cp "$recorded/observations.jsonl" "$recorded/run.json" "$work/"
node probe/summarize.mjs "$work" >/dev/null
cmp "$work/summary.json" "$recorded/summary.json"
cmp "$work/summary.md" "$recorded/summary.md"
```
