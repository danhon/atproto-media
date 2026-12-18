# Conditional Space deletion on a disposable reference PDS

Fable experiment · 17 December 2026 · Original local commit `657e6ae950e052e75f762b58a04994f2d923cea4`

The [patch](patches/pds-0.7.1-conditional-space-delete.patch) is unchanged. The archived runner labels the two replacement assertions in the [shared checks](tests/conditional-delete.mjs) so the negative control must fail specifically on identical recreation for both types. The two container entry points use `.case.mjs` to keep Docker-only tests out of `npm test`. Original logs retain the original filenames.

For [danhon/atproto-media#137](https://github.com/danhon/atproto-media/issues/137), at atproto-media `6ce9151`.
It implements the operation Dan described in his reply on
[bluesky-social/atproto#5736](https://github.com/bluesky-social/atproto/issues/5736#issuecomment-7792944020)
as a patch to the pinned reference PDS, and runs the project's own qualification checks against it.

**This is a prototype for evidence. It is not an upstream change, is not deployed anywhere,
and qualifies no provider.** Nothing was posted upstream. Synthetic accounts and data only.

## Result

| Run | PDS | Result |
|---|---|---|
| `patched` | `@atproto/pds` 0.7.1 + the patch | 12 of 12 tests pass |
| `baseline` | `@atproto/pds` 0.7.1 as published | 4 of 4 pass: unsupported is detected, nothing deleted |
| `mutant-cid-only` | patch weakened to check only the record CID | fails, as required, at identical recreation after a lost acknowledgement |

Run on ubuntuplex, 2026-12-17. The logs in `evidence/` are from the final run; the run before it (without the Space recreation test) had the same outcomes.

## What the patch does

`patches/pds-0.7.1-conditional-space-delete.patch` (13 files, against the `dist/` of the npm package
`@atproto/pds` 0.7.1 pinned by `package-lock.json`, the same lockfile as `integration/two-pds` at `6ce9151`).

1. **A version on reads.** `getRecord` and `listRecords` return `version`: the Space repo revision of the
   write that produced the record. The PDS already stores it per record (`space_record.repoRev`). No schema change.
2. **`com.atproto.space.deleteRecordIfVersion`** `{space, repo, collection, rkey, expectedVersion, swapRecord?}`.
   Authorization is identical to `deleteRecord` and happens before any storage read. Then, in the actor
   store transaction: absent returns success; a different version (or CID, if given) returns
   `400 InvalidSwap` with a fixed message and nothing about the current record; a match deletes.
   The `DELETE` statement itself carries `repoRev = expectedVersion`.
3. **`com.atproto.space.deleteRecordsIfVersion`**, the batch form: all or nothing in one transaction.
4. `deleteRecord` and `applyWrites` are unchanged and remain unconditional.

`lexicons/` documents the two procedures.

## Run it

From this directory, use Docker with BuildKit. The build needs network for the locked `npm ci`. The tests run with `--network none`.

```sh
./run.sh                                                         # local development
~/dev/reverse-proxy/scripts/box-gate -- nice -n 19 ./run.sh      # on ubuntuplex
```

It builds three images, runs each suite in a read-only container limited to 1 GB and one CPU,
writes ignored `runs/*.log`, and exits non-zero if a suite fails or the CID-only control gives an unexpected result. The saved [baseline](evidence/baseline.log), [patched run](evidence/patched.log) and [CID-only control](evidence/mutant-cid-only.log) stay intact. Containers are
removed on exit. The images (`atproto-137:*`) stay; remove them with `docker image rm`.

## What was measured directly

Every item is a real HTTP request to a disposable PDS, with DPoP-bound OAuth tokens that the PDS verifies.
Two PDSes with an in-memory PLC directory: hosts on one, Post authors on the other.

| Case in the request | Test | Outcome |
|---|---|---|
| Covers and Posts | `tests/conditional-delete.mjs`, copied unmodified from `6ce9151` (sha256 `aed2af4b…`), once per kind | pass. 20 cleanup requests each: 7 ok, 5 conflict, 8 denied |
| Stale edit (text, title, description only, changed image bytes) | shared checks; "a refused stale delete changes nothing in storage" | conflict, edit survives |
| Identical recreation before the first delete | shared checks (`eraseAsWriter`) | conflict, same CID, new version, record survives |
| Identical and different recreation after a lost acknowledgement | shared checks; batch test | conflict, record survives |
| Wrong scope | "wrong scope…": no credentials, grant for another Space, another collection, no `delete` action, another owner | 401 or 403. Each caller gets a byte-identical answer across five record states (never existed, matching, changed, identically recreated, deleted), for single and batch |
| Absent | "absent…" | success, repeatable, neighbour untouched |
| Unsupported | `baseline` suite | reads have no `version`; the shared checks stop as unsupported before sending any delete |
| Batch | "batch…" | one stale entry of three refuses all; storage identical before and after |
| Atomicity | "a refused stale delete changes nothing in storage" | every row of `space_record`, `space_record_oplog`, `space_repo`, `space_record_blob` and `blob` is identical after a conflict, for covers and Posts. A matching delete does change them and removes the cover's blob reference |
| Concurrency | "race…", 60 rounds | writer and cleanup sent together. Cleanup answered ok 34 times and conflict 26 times in the last run; the writer's record was present with a new version every time |
| Version reuse | "inventory…", "Space deleted and recreated…" | six identical writes: one CID, six increasing versions. After `deleteSpace` and `createSpace` with the same key, the old version conflicts |

Three things found on the way:

- **An unsupported server does not answer 501.** The unpatched PDS forwards unknown methods. A Space-scoped
  grant gets `403 ScopeMissingError` (it lacks an `rpc:` scope for the AppView); a full session gets
  `502 UpstreamFailure` here only because the test network has no AppView. So a client cannot tell
  "unsupported" from "denied" by status, and on a real PDS a full-session probe would send the private
  record's address to the AppView. The adapter stops when an authorized read lacks `version`.
  Require documented support before dispatch. A version field alone cannot establish enforcement.
- **Adding the condition to the existing `deleteRecord` is unsafe.** The unpatched PDS ignores unknown
  input fields and deletes (measured in both suites). This is the reason for a new method name.
- **The PDS already has a dormant CID swap** in `SpaceTransactor.applyWrites`. A CID alone is not enough:
  see the mutant.

## What is simulated or inspected, not measured

- **Lost acknowledgement.** The client discards a successful response. No network fault is injected.
- **Consent.** Grants are seeded at each PDS's token manager, as `integration/two-pds/run.mjs` does. No browser consent screen.
- **Membership.** Clubs are member Spaces created through the API, but these tests only write and delete
  in the owner's own repo on the owner's PDS. Reads by other members and Space credentials are not exercised.
- **Transaction.** Inspected: one Kysely transaction per request, deferred `BEGIN`, SQLite WAL, whole-transaction
  retry on busy (`dist/db/db.js`, `dist/actor-store/actor-store.js`). Measured only through the storage comparison and the race test above.
- **Concurrency** is requests interleaved inside one Node process per PDS, not separate machines.

## Open, and blockers

1. **No production provider was qualified.** The patch lives only in these images. #137's first box stays unchecked until
   a provider ships and documents an operation. This is the blocker.
2. **The version is not proven non-repeating across hosts.** Within one Space repo it strictly increases
   (`TID.nextStr(previous)`). After account migration, `importRepo` on a new host or a Space recreated
   after deletion, revisions restart from that host's clock. A repeat would need a clock running behind an
   earlier write. Not tested: migration, `importRepo`, `clearRecords`. A real implementation should say
   whether versions survive migration (they do not here, so pending cleanup would conflict and need reconciling).
3. **The source patch is against built JavaScript**, not the TypeScript in `bluesky-social/atproto`
   (branch `permissioned-data`). The lexicon modules are hand-written in the generated style. Porting is mechanical but not done.
4. **Not covered:** the application paths in #133 and #138, public renditions, browser consent, live providers,
   the group host (group-host 0.15.0 was measured separately to ignore `swapRecord` and `swapCommit` on Space deletes).
5. Whether success for an absent record should distinguish "deleted now" from "was already absent" is left
   as upstream has it for `deleteRecord`: it does not. Readback is the confirmation.
