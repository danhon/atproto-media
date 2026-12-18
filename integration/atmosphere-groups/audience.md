# Can organizers stay outside the discussion?

**18 December follow-up.** The [timed and imported-grant experiments](credential-expiry/EVIDENCE.md) measured continuing access through credential expiry and fresh reads after Group exit with an individual grant. Keep #141 on hold. The earlier checks below provide the same-name club and write controls.

17 December 2026 · [#141](https://github.com/danhon/atproto-media/issues/141) · [Repeat the isolated two-PDS trial](../../docs/research/atmosphere-groups-host-trial.md#repeat-on-a-linux-amd64-development-machine) · [Production rehearsal](../../docs/drafts/neuromancer-groups-migration.md#membership-contract-to-test)

**Hold qualification.** In fresh Spaces, new personal reads respected the club roles. A Reader's already-open client still read the original Post immediately after losing the role. In a separate Space, an individual permission imported with the Space gave a member read access beyond the role list. TV Club must check fresh access before disclosure and verify who else can read through other clients.

The [trial](run.mjs) runs group-host 0.15.0 with two reference PDSes 0.7.1. It uses fictional accounts, service authorization for Group operations and seeded personal read/create grants. The [audience checks](audience.mjs) use two invitation-only Groups with private metadata, distinct DIDs, identical display names, and the same Space key and role names. Each restricted discussion uses an unlisted native policy granting only Reader and Contributor personal reading rights. Contributor also gets writing rights. A separate broad-member Space is a positive control.

## What could each person see?

Sam posted in the first club. Lee, a member with permission to assign club roles, gave Rae Reader access through the Group host outside TV Club. Rae read Sam’s Post from another PDS. All six members of this Group could see Rae’s role via `listMembers`. Only Rae and Sam saw the unlisted Space in their `getGroup` results. All saw the broad-member Space.

| Person in the first club | Fresh personal read by Post address | Host index under personal identity |
| --- | --- | --- |
| Founder or second administrator without a club role | Refused | Refused |
| Lee as Organizer only | Refused | Refused |
| Lee with both Organizer and Reader | Exact Post | Exact Post |
| Lee after dropping only Reader | Refused | Refused |
| Ordinary Group member | Refused | Refused |
| Rae before receiving Reader | Refused | Refused |
| Rae as Reader | Exact Post | Exact Post |
| Rae after losing only Reader | Refused | Refused |

For a refusal the personal client must get `SpaceNotFound` from `authorizeSpaceSync`. The host must return `NotAuthorized` from `org.atgrp.internal.listSpaceRecords`. An empty list, timeout or unexpected error fails the check. The Reader must retrieve the same URI and record on both routes.

The [host combines the powers of all roles](https://github.com/bluesky-social/group-host/blob/538c4f5cf3e0977852679e29f6ca2b3e53e52b13/docs/design/membership.md#roles-and-what-they-grant). Every member retains the default member role. Founders and stewards also receive admin rights, including the power to change policy. This rehearsal tests personal actions under the existing policy. It does not measure what someone acting as the Group can retrieve.

**Same name, different audience.** Before admission to the second Group, Rae could see neither its Spaces nor its roles and received `Forbidden` from its roster. After joining as an ordinary member, Rae still could not read its Contributor’s Post by either route. Sam, outside that Group, was refused too. Rae retained access in the first club.

## Writes and changes during a read

**A personal write receipt cannot confirm publication.** Each Contributor's control Post reached its own club’s index. In seven additional submissions, accounts without club write rights received successful create responses from their own PDSes. The Group writer lists and Post indexes showed only the intended personal Contributor in each club across five checks over at least three seconds after each batch. These observations do not establish deletion, later synchronization behavior or invisibility by a known author address. Require current Contributor rights before sending any TV Club write.

**Role loss during delivery.** The fixture buffers an authorized result, then Lee removes Rae’s Reader role. A test-only native adapter exercises the existing [TV Club release check](../../src/club-access.mjs). It permitted the result before the change and withheld it afterwards. Rae’s fresh reads failed on both routes and the Space disappeared from Rae’s Group view. The retained personal client still read the Post. The [host documents credential renewal](https://github.com/bluesky-social/group-host/blob/538c4f5cf3e0977852679e29f6ca2b3e53e52b13/docs/design/spaces.md). This run measured immediate behavior only.

## Imported permissions

The [separate import trial](imported.mjs) used group-host 0.15.0, one disposable PDS 0.7.1 and Chromium. A synthetic founder approved migration separately for two empty Spaces. Both imported the same policy and an empty writer list. Only the second archive included an individual read-only grant for Kai. Both this Space and the control had the same private policy granting personal access only to admins. Kai held just the default member role. Personal reads used fresh test grants.

| Check | Empty grant list | With individual read grant |
| --- | --- | --- |
| Rowan as admin, by address and index | Exact Post | Exact Post |
| Kai, host index | Refused | Refused |
| Kai, personal read by exact address | Refused | Exact Post |

This is a metadata import into an empty Space on the same disposable host. It does not move a real account. Kai had an explicit grant in the archive. A role list or a refused index request alone would miss that permission.

To reproduce, use the [browser runner instructions](../../docs/research/atmosphere-groups-browser.md#repeat-on-linux-amd64) with `imported` as the last argument to `browser.sh`. Keep this migration approval separate from organizer approval. The test ends with `Hold qualification` when it reproduces the documented difference. A zero exit status means the observations matched.

## Before enabling a Group club

Keep [#141](https://github.com/danhon/atproto-media/issues/141) open. Verify that TV Club can establish the complete effective audience, including individual grants, or refuse a Space whose history cannot be established. Recheck after changes outside the app. Require current rights before sending or releasing content. Measure the end of access for previously authorized clients and resolve the period of continuing access before enrollment. Never fall back to personal invitations after a Group refusal. The deployed adapter still rejects native roles. Complete departure and deletion remain separate [opening checks](../../docs/LIVE-ACCEPTANCE.md#before-opening-tv-club).
