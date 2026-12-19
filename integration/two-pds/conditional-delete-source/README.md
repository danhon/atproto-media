# Conditional deletion in the reference PDS TypeScript sources

[Task #145](https://github.com/danhon/atproto-media/issues/145) · [Provider requirement #137](https://github.com/danhon/atproto-media/issues/137) · [Dan’s comment on #5736](https://github.com/bluesky-social/atproto/issues/5736#issuecomment-7792944020)

**For review only.** This experiment does not enable TV Club cleanup or qualify a provider. The [original prototype](../conditional-delete-pds/README.md) modifies compiled JavaScript. Apply [conditional-delete.patch](conditional-delete.patch) to [the source for `@atproto/pds@0.7.1`](https://github.com/bluesky-social/atproto/tree/a4a4374562e686b798037b77e615c35379f45e63). The candidate procedures have no assigned protocol status.

## December 18 results

[Build and test inputs](evidence/build.txt) · Source fetched fresh for the run on ubuntuplex. Each variant compiled with generated bindings. The fixture seeded scoped grants and used independent authenticated HTTP clients on two disposable PDSes. Browser consent was outside this run.

| Source build | Expected and observed |
| --- | --- |
| [Unmodified baseline](evidence/baseline.txt) | 4 of 4 passed. Clients detected unsupported operations and retained the records. |
| [Candidate](evidence/patched.txt) | 12 of 12 passed. For each record type, 20 cleanup requests yielded 8 wrong-owner or wrong-Space refusals, 5 conflicts and 7 successes. Independent reads confirmed the outcomes. The 60 concurrent write trials preserved all replacements. A stale entry rolled back the entire batch. |
| [CID-only control](evidence/cid-only.txt) | Both checks failed as expected. An old retry deleted an identical replacement after a lost acknowledgement for both the cover and the Post. |

The saved baseline omits the raw unsupported-error detail. The CID-only extract keeps the two assertion messages, value differences and summary. To check the preserved control without Docker, use `sh ../conditional-delete-pds/check-cid-control.sh 1 evidence/cid-only.txt`. The full run checks the original process exit and log.

## What changes

- `getRecord` and `listRecords` expose an optional `version` from the same row as the returned record. Treat it as opaque and scoped to the full record address within a continuous repository history. A client must keep cleanup pending if the version is missing.
- `com.atproto.space.deleteRecordIfVersion` and `deleteRecordsIfVersion` require `expectedVersion`. A caller may also require a matching `swapRecord` CID. Existing unconditional methods keep their behavior.
- The handler checks the caller, Space, collection and delete authority for every entry before any lookup. It rejects duplicate addresses. An already absent entry is skipped. A successful response still requires independent, authorized verification of absence.
- For present entries the SQL DELETE itself checks the address, stored revision and optional CID. A mismatch raises a fixed `InvalidSwap` without exposing the current record. The actor transaction rolls back the batch. This replaces the prototype’s extra version lookup and keeps the existing commit, blob, notification and operation log paths.
- The patch updates the source Lexicons and the PDS manifest with its resolved CIDs. As in the upstream checkout, generated `packages/pds/src/lexicons` files stay out of Git. The runner generates server bindings for every build. Existing test clients use XRPC directly.

## Reproduce

From this directory on Linux with Git, Node 24, npm, Docker BuildKit and a local Docker daemon, run `./run.sh`. On ubuntuplex use the fleet queue and limits.

```sh
systemd-run --user --scope -q -p MemoryMax=2G -p MemorySwapMax=0 nice -n 19 \
  ~/dev/reverse-proxy/scripts/box-gate -- nice -n 19 ./run.sh
```

The recorded host used Node 22.23.5 and npm 10.9.9. npm warned that the test environment package requires Node 24. It ran only inside the Node 24 fixture.

The runner fetches the source tag, verifies the commit and uses the sibling fixture’s frozen runtime and tests. [Build dependencies](build-deps.patch) extend a temporary copy of its npm lockfile with the CLI, builder, installer and type declarations. Each variant runs `lex install --ci`, `lex build`, template generation and TypeScript compilation. [The build config](tsconfig.experiment.json) inherits the PDS compiler settings and resolves published dependencies instead of rebuilding the whole monorepo. A read-only mount replaces the entire installed PDS `dist` with the freshly compiled directory, including for the baseline. Only setup needs a network. Each suite uses a disposable container with synthetic accounts, no external network and no published ports.

The script prints a unique output directory under `runs/`. Preserve only reviewed synthetic evidence. The negative control removes just the [version predicate](cid-only.patch). The [checker](../conditional-delete-pds/check-cid-control.sh) requires both the cover and Post identical-recreation assertions to fail for the expected reason.

## Boundary of the guarantee

The condition identifies a committed row at its address while that Space repository’s revisions advance. A revision is shared across the writes of a commit. The record MAC still covers the original identity and content, so treat a version as provider metadata. It cannot serve as independently signed history.

The [pinned transactor](https://github.com/bluesky-social/atproto/blob/a4a4374562e686b798037b77e615c35379f45e63/packages/pds/src/actor-store/space/transactor.ts#L326-L413) assigns a local revision on import to changed rows but skips rows whose CIDs already match. A restore can bring back old revision values. A new host may lack the previous revision history. This patch cannot detect every discontinuity. Import, backup restore and host migration remain outside the tested guarantee.

**Stop old retries on any uncertain continuity.** Reconcile with a fresh authorized inventory and determine which writes belong to the departing membership before issuing new conditions. Never substitute a new version from a read automatically. A production provider must document continuity or reliably invalidate old conditions, for example with a repository generation that changes across restores. Keep [#137](https://github.com/danhon/atproto-media/issues/137) open. The [maintainer requirements](../../../docs/drafts/groups-and-spaces-requirements.md) also cover consent and recovery beyond this experiment.
