# Dispatch and handoff

## Before dispatching an issue

One coordinator sends the assignment. Use a separate [GitHub sub-issue](issue-tracker.md) for each independently dispatched job. The coordinator handles all checkout and chat work for an [independent reference builder](../drafts/tv-club-groups-alpha/README.md). Give that builder only the builder package.

1. Check who is already working on the issue. With fleet chat permission, read recent `atproto-media` messages, including pending offers to dispatch. Resolve any overlap with the original dispatcher first. A quiet room, free Git index or idle build queue does not establish that a worker never started.
2. Run the commands below in the project checkout **on ubuntuplex**, including when coordinating from another machine. Both sessions must use the same fleet account. The script keeps only active claims under `~/.local/state/atproto-media`. If the claim fails, stop and check `list`. Only the coordinator whose claim succeeded may dispatch, once.
3. When authorized, share the issue, coordinator, worker session, worker host and intended output in the room before dispatch. Recheck the room before any retry. Keep the claim pending until the worker acknowledges. Silence never releases it.

```sh
node scripts/issue-claim.mjs list
node scripts/issue-claim.mjs claim 141 rowan reader ubuntuplex "Expiry report and controls"
# Use the id returned by claim. Run only after a confirmed start.
node scripts/issue-claim.mjs ack 141 rowan CLAIM_ID
```

Use the same issue, coordinator and ID for release. These are confirmations by the coordinator. The script cannot see the worker or verify a handoff.

| Command in place of `ack` | When to use it |
|---|---|
| `not-started` | The original dispatcher confirms the pending job never started and cannot start later. |
| `stopped` | A running job was cancelled or failed. Verify it ended and account for partial work before retrying. |
| `finish` | The running job's output has been verified and handed off. |

If a session disappears, reconcile with the dispatcher or Dan before acting on its behalf. Claims have no timeout. Never put credentials or private data in a claim.

## Before calling an experiment complete

Preserve the reproducible code and synthetic evidence in this repository. Exclude sign-in data, temporary output and private configuration. A local-only commit or room message can disappear. Record the following with the evidence.

```md
- Source revision and tested versions
- Evidence paths and exact reproduction commands
- Positive and negative controls, expected and observed results
- Limitations and what remains unverified
- Decision still open and the evidence needed to settle it
```

Verify the preserved copy, push it and check the commit on the remote. Link the project commit and evidence from the main issue when authorized. Otherwise give the coordinator the ready-to-post link and flag the outstanding update. Update the roadmap if a launch decision changes. Report the outcome and blockers in the authorized room before releasing the claim.

## Check archived evidence offline

`node --test test/experiment-evidence.test.mjs` runs in the ordinary `npm test` suite and CI. On ubuntuplex use the fleet test gate. It regenerates the [Groups reports](../../integration/atmosphere-groups/credential-expiry/README.md) in a temporary directory and tests the deletion control against [the TypeScript run](../../integration/two-pds/conditional-delete-source/README.md) and deliberately altered results. Full provider runs remain opt-in. An offline pass establishes no new provider guarantees.
