# Rehearse moving TV Club covers

Use [ADR 0007](adr/0007-host-uploaded-club-artwork.md) for the audience rules. A real-provider rehearsal with synthetic artwork belongs to [#133](https://github.com/danhon/atproto-media/issues/133). Moving existing uploads is separate work under [#134](https://github.com/danhon/atproto-media/issues/134). Keep live settings unchanged during rehearsal.

## Dry run

Use a consistent, private SQLite backup made with the SQLite backup API. Keep the backup and any sidecars outside the checkout in a directory accessible only to its owner. Copying the database file alone while the app is running can miss recent writes. Identify the source database and backup time privately.

From the project root with Node 22.19 or later in the 22.x line, supply the backup path explicitly.

```sh
node scripts/club-cover-inventory.mjs "$PRIVATE_BACKUP"
```

The [inventory](../scripts/club-cover-inventory.mjs) opens SQLite read-only without contacting a PDS. It counts the original TV Club once under its storage key, all ready hosted clubs, and any unassociated saved appearance as an exception. A pending setup without artwork adds no club. The counts describe one snapshot.

| Counts | Meaning |
| --- | --- |
| `clubs`, `noUpload` | Published clubs examined and clubs without an active upload. An empty slot alone cannot establish that its host approved retirement. |
| `privateUploads`, `unlistedUploads` | Active SQLite uploads with a saved page revision, artwork version, description and encoded image, grouped by club visibility. Both require host decisions. |
| `incomplete` | Needs private review. Examples include an orphaned appearance, missing revision or description, inconsistent visibility or an unexpected public rendition. |
| `pdsReferences`, `publicRenditions` | Local references with expected fields. The second count is a subset of the first. Verify actual bytes and access separately. |
| `pendingMemberChecks`, `pendingPublicRemovals` | Outstanding record checks, including writes in progress. Retry after they settle. |

Exit **2** means the inventory failed. Exit **1** means local uploads, exceptions or outstanding checks remain. Exit **0** means no such rows appeared in this snapshot. A clean inventory alone cannot prove migration, approval, deletion or readiness to open.

## Provider rehearsal

Use an isolated TV Club instance and disposable clubs on a Spaces-capable provider. Use two host accounts, an invited reader and a signed-out browser. Keep the original and the hosted club distinct. Run the [offline check](../integration/two-pds/covers.md) first.

1. With local storage enabled, save distinct synthetic covers and descriptions in a private club and an unlisted club. Save a backup and run the inventory. Keep a second editor tab open with the old form.
2. [Enable PDS covers](PILOT.md#pds-cover-rehearsal) on the rehearsal instance. Renew the host and reader grants. The old upload form must reject edits until refreshed. Guests must see neither image nor description. Confirm a private link looks like an unknown club to a guest.
3. As the host, choose **Move saved cover to my PDS**. Interrupt readback in a controlled fixture and confirm the old member image, description and revision remain usable. Retry after restoring access. Verify the JPEG byte digest and exact description match the saved original privately. Resubmitting the old revision must leave the verified version unchanged.
4. In each trusted skin and standard appearance, open a direct Reply as the reader. Test GET and HEAD with the saved URL. Revoke the reader and repeat after a warm read. Check the other club and the guest view. None should receive the member image. Check that the discussion stays readable when the image is unavailable.
5. For the unlisted club only, approve the exact saved image and description. Verify anonymous page, Open Graph and public image delivery. Change only the description. Check that both the old public URL and public metadata disappear. Approve again, interrupt public deletion and switch to private. Check the warning, restore access and retry. Verify confirmation and ensure changing back leaves the cover members-only.
6. Check the [Space deletion limit](adr/0007-host-uploaded-club-artwork.md#limits-observed-on-the-test-pds). Removing or replacing the member cover must immediately stop TV Club serving the old URL. Record any outstanding Space records. A second editor changing a record under the same key must never lose that edit. The pinned provider cannot guarantee conditional member deletion.
7. On a fresh disposable copy, rehearse retirement through **Use a solid background** with host approval. Leave another upload untouched. The inventory must still flag that upload. Repeat after the outstanding host authorizes migration or retirement.

## Rollback and evidence

Before cutover, a failed verification leaves the previous reference active. After cutover, rehearse recovery on an isolated copy with traffic and outbound writes disabled. Compare the saved revision with the latest host edits. Verify the backup restores the original image and description without undoing a newer decision or revealing a private cover. Reconcile any remote records and pending withdrawals separately. Turning the feature off hides PDS covers and can expose an older unlisted SQLite upload. Never treat the switch as a restore operation.

For the real migration, reconcile every baseline upload privately with its host’s decision, current revision and readback or retirement result. Refresh the inventory after any intervening edit. An unreachable host remains unresolved. Record aggregate totals, exceptions, rollback result, candidate revision and provider outcome in [#131](https://github.com/danhon/atproto-media/issues/131). Keep account identifiers, URLs, CIDs, descriptions, image bytes and backups out of that report. Opening requires zero unresolved uploads and the provider checks above.
