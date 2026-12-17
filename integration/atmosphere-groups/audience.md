# Can organizers stay outside the discussion?

17 December 2026 · [Repeat the isolated two-PDS trial](../../docs/research/atmosphere-groups-host-trial.md#repeat-on-a-linux-amd64-development-machine) · [Production rehearsal](../../docs/drafts/neuromancer-groups-migration.md#membership-contract-to-test)

On group-host 0.15.0 and two reference PDSes 0.7.1, Sam wrote a synthetic Episode 1 Post from a personal account. Rae read it from another PDS. The founder and the second administrator could manage the Group while both personal read routes refused them.

The [trial](run.mjs) uses an invitation-only Group with private metadata. One control Space grants access to all Group members. A separate unlisted Space grants only `club-reader` and `club-contributor` read access, with write access for the latter. The Group's browse listing and the host's record index are separate. The trial requests indexed records with the Space address already known.

| Person in the restricted Space | Fresh personal read by Post address | Host index under personal identity |
| --- | --- | --- |
| Founder without a club role | Refused | Refused |
| Second administrator without a club role | Refused | Refused |
| Ordinary Group member | Refused | Refused |
| Rae before receiving the Reader role | Refused | Refused |
| Rae as Reader | Exact Post | Exact Post |
| Rae after losing only the Reader role | Refused | Refused |

For a refusal the personal client must get `SpaceNotFound` from `authorizeSpaceSync`. The host must return `NotAuthorized` from `org.atgrp.internal.listSpaceRecords`. An empty list, timeout or unexpected error fails the check. The Reader must retrieve the same URI and record on both routes. Sam still saw the indexed URI after Rae lost the Reader role.

**What remains.** TV Club's current Space adapter rejects native roles. The fixture uses service authorization and seeded personal grants. It does not exercise browser consent, previously issued credentials, imported grants, reading as the Group, concurrent policy changes or departure cleanup. Administrators still have the power to change roles and policy. Keep real enrollment closed pending the [full opening checks](../../docs/LIVE-ACCEPTANCE.md#before-opening-tv-club).
