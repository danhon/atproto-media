# #141 provider evidence: how long earlier access lasts, and who can read

18 December 2026 (UTC) · [danhon/atproto-media#141](https://github.com/danhon/atproto-media/issues/141), read at revision `6ce9151` · host `ubuntuplex`

**Hold qualification.** Two results stand against a native Group club on
this provider:

1. After someone loses their last reading role but stays in the Group, a
   client that already holds a credential keeps reading the Space, new Posts
   included, until that credential's own expiry. That was 600 seconds from
   issue in this run, with a small allowance at the PDS. In the role-only
   trial, leaving the Group and ejection both stopped reads by the first
   check. The separate grant trial below shows why Group exit alone
   cannot guarantee loss of access.
2. A Space can carry individual read grants that no role, roster, policy
   record or host index shows. They let a member without a role, a person
   who was never a Group member, and a person who has left the Group read
   Posts by address. Only a full export of the Space's state shows them, and
   an Organizer who holds no reading role is refused that export.

Everything below is a direct request to a PDS or the Group host by the
named identity. Nothing went through TV Club. How to repeat it is in
[README.md](README.md).

## What was tested

| | |
| --- | --- |
| Group host | `ghcr.io/bluesky-social/group-host` 0.15.0, commit `538c4f5`, digest `sha256:1478298f…cd11` |
| PDSes | two, `@atproto/dev-env` `0.0.0-spaces-alpha-20261124235736` (reported by each `_health`) |
| Client library | `@atproto/lex-space`, `@atproto/space` of the same version |
| People | fictional accounts made for the run; password sessions at their own PDS |
| World | Compose project `atproto-141`, no published ports, torn down after the runs |

## Part 1: credential expiry

Run `expiry-20261218T015130`: [observations](evidence/expiry-20261218T015130/observations.jsonl)
(6,116 rows), [summary](evidence/expiry-20261218T015130/summary.md),
[events](evidence/expiry-20261218T015130/run.json), probe
[probe/expiry.mjs](probe/expiry.mjs).

### Lifetimes found

No lifetime was configured or shortened. Each was read from the token.

| Credential | Lifetime | Where it comes from |
| --- | --- | --- |
| Space credential from `authorizeSpaceSync` | **600 s**: `iat` 01:51:35, `exp` 02:01:35 on the five retained; 600 s on all 84 issued in the run | measured from `iat` and `exp` |
| Service-auth token for one method, longest the PDS gives | 3,540 s asked and given | measured |
| Delegation token | 60 s, single use | read in `@atproto/space` `credential.js`; not timed |
| Group token (`getGroupAuth`) | 15 minutes | host reference; not timed |

### Set-up

One Group, one private club Space whose policy grants read to a Reader role
and read and write to a Contributor role, nothing else. Kai (PDS A) and Sam
(PDS B) each wrote a Post before the change and another 22 seconds after it.
The Group's own Topic record is kept at the host.

Each reader took three things about seven seconds before the change:

- **retained credential**: one space credential, kept and never renewed.
- **already-open reader**: a `SpaceReader` from the client library, left
  open. It renews by itself 60 seconds before expiry.
- **retained service auth**: one token for the host's index method.

After the change, every 2 to 10 seconds for 690 seconds, each reader also
made a **fresh** request: a new key and a new credential request, and once a
minute a wholly new sign-in. 74 rounds per reader.

Reads by address are `com.atproto.space.getRecord` at the author's PDS (or
at the host for the Group's record). Reads by index are
`org.atgrp.internal.listSpaceRecords` at the host.

### Results

**Read each time as the start of a sampling round**, in seconds after
that reader's change. The original probe made several requests in sequence
with one timestamp per reader per round. It cannot establish subsecond
revocation latency or an exact cutoff. The first refusal means the first
round in which the check failed. The retained credential's `exp` was
about 592.7 s after the change.

| Reader | Change (answered 200) | Retained credential, by address | Already-open reader, by address | Fresh credential | Index, fresh and retained service auth |
| --- | --- | --- | --- | --- | --- |
| Rae (PDS A), Noor (PDS B) | administrator removed last reading role, both stayed in Group | **served** in 595.7 s round. First `401 JwtExpired` in 601.4 s round for Noor and 601.5 s for Rae. Old and new Posts on both PDSes alike | **served** in 529 s round. Renewal refused in 533.1 s round, `400 SpaceNotFound` | refused in all 74 rounds, `400 SpaceNotFound` | refused in all 74 rounds, `401 NotAuthorized` |
| Jules (PDS B) | `leaveGroup` | refused from 0.1 s, `401 CredentialRevoked`, at both PDSes and the host | refused from 0.1 s | refused from 0.1 s | refused from 0.1 s |
| Lee (PDS A) | membership deleted by an administrator | refused from 0.0 s, `401 CredentialRevoked`, at both PDSes and the host | refused from 0.0 s | refused from 0.0 s | refused from 0.0 s |
| Ada (PDS B), control | none: keeps Reader | served to 595.5 s; first refused 601.3 s, `401 JwtExpired` | served all 74 rounds to 688 s (renewed itself) | issued all 74 rounds, 600 s each | served all 74 rounds |
| Mo (PDS B), never a reader | none | none was ever issued | refused throughout | refused throughout | refused throughout |

Other measurements from the same run:

- **New Posts.** After role loss the retained credential read the Posts
  written 22 s after the change, at both authors' PDSes, on 58 of 58 rounds
  until expiry.
- **The Group's own record at the host.** In the round starting at 595.7 s
  the PDSes served Posts and the host refused its record. These requests
  were sequential. We cannot tell how far apart the actual cutoffs were.
- **Listing a repository.** `listRecords` at Sam's PDS, sent as a plain
  signed request with the retained credential, followed the same times.
- **Nothing came back.** No client was served again after a refusal.

### Evidence for expiry

- *The credential was revoked late.* The refusal would be
  `CredentialRevoked`, as it was for Jules and Lee. It was `JwtExpired`.
- The control reader kept the role. Their original credential also
  expired while the library kept reading through renewal. These results
  cannot tell us which notifications each PDS received.
- *A slow or loaded box delayed the cut-off.* An image build ran from
  02:00:40 to 02:01:22, ending 13 s before expiry. Rounds stayed 3 to 6 s
  apart through it, and the control reader shows the same cut-off.
- *Only the old client library behaviour was seen.* The already-open reader
  stopped a minute early because its renewal was refused and it then gave
  up. The raw credential it held was still good for 60 more seconds, as
  the retained credential shows. A client that does not renew, or ignores
  a refused renewal, gets the full ten minutes.

### Not measured

- A reader signed in by OAuth consent in a browser. The earlier reference
  trial measured one for 20 s. Here the person's session was a password
  session. The space credential and its issuer are the same in both.
- A second run. This is one world and one timed run with two role-loss
  readers.
- A credential taken just before the change by an app that keeps renewing
  through a second role. Role changes between two reading roles were not
  tried.
- Whether a retained credential of someone removed from a Space by a
  *policy* change (not a membership change) is revoked or left to expire.
- A PDS that never receives the host's revocation notice. Both PDSes were
  reachable throughout.
- The 3,600 s maximum the library allows a credential. This host issued
  600 s every time.

## Part 2: effective audience

Run `audience-20261218T021008`: [every row](evidence/audience-20261218T021008/audience.md)
(167), [JSON](evidence/audience-20261218T021008/audience.json), probe
[probe/audience.mjs](probe/audience.mjs).

One Group, two private Spaces, `control` and `imported`, with the same
role-only policy. Sam (Contributor, PDS B) wrote one Post in each.

### Who reads before any import

In both Spaces the Reader and the Contributor got the exact Post by address
and by index. The administrator with no club role, the Organizer with no
reading role, three plain members and two people outside the Group were all
refused on both routes (`SpaceNotFound` from `authorizeSpaceSync`,
`NotAuthorized` from the index).

### Importing individual grants

Rowan, the administrator, exported `imported`, added an individual read
entry for Mo, Oz and Lee, and imported it again.

| Who and how | `importSpaceMeta` |
| --- | --- |
| Two `getGroupAuth` tokens for the existing Space, one from the administrator without a reading role and one from the Organizer | refused, `403 ScopeMissing` |
| An app the Organizer approved in a browser to manage the Space | the approval was given a token with scope `atproto` only; import refused, `403 ScopeMissing` |
| An app the administrator approved in a browser to manage the Space (`manage=create&manage=update`) | **accepted** |

Only the administrator-approved app imported successfully in these
attempts. We did not establish which other grants could authorize imports.

### Who reads after the import

| Person | By address, `imported` | By index, `imported` | `control` |
| --- | --- | --- | --- |
| Reader, Contributor | exact Post | exact Post | exact Post |
| Mo, Group member with no club role, individual grant | **exact Post** | refused | refused |
| Oz, never a Group member, individual grant | **exact Post** | refused | refused |
| Lee, member with an individual grant | **exact Post** | refused | refused |
| Lee after `leaveGroup` | **exact Post**, with a credential asked for after leaving | refused | unmeasured after departure |
| Administrator, Organizer, a member without a grant, an outsider without one | refused | refused | refused |

The grants survived three later `updateSpace` calls by the administrator.

### What shows the grants

| Source | Asked by | Shows the individual grants? |
| --- | --- | --- |
| `exportSpaceMeta` | administrator, Group token | **yes**, all three by DID |
| `exportSpaceMeta` | Reader, through an app she approved to read as the Group | **yes** |
| `exportSpaceMeta`, `getSpace` | Organizer with no reading role, either way | refused, `403` |
| `getSpace` | administrator | no: the policy and nothing else |
| Published policy record in the Space | Reader | no |
| `com.atproto.memberspace.member` records in the Space | Reader | none exist |
| `memberspace.listMembers` | administrator | refused, `PolicyMismatch` |
| Roster with roles (`listMembers`) | Organizer | no. Oz is not on it at all |
| `getGroup` | Organizer, Reader | no |
| Host index refusing the grantee | anyone | misleading: the grantee still reads by address |

### Acting as the Group

Can someone with no reading role read members' Posts through a Group
session?

| Who | Route | Result |
| --- | --- | --- |
| Administrator, Organizer | Group token, then `getDelegationToken` as the Group | refused, `403 NotAuthorized` |
| Administrator, Organizer | an app they approve in a browser to read the Space | approved, but the token's scope was cut to `atproto`; `getDelegationToken` refused, `403 ScopeMissing` |
| Reader | an app she approves to read the Space | got a credential issued to the Group itself and the exact Post |

An administrator is not locked out, though. Rowan's first attempt to add
read for every member was refused (`403 NotAuthorized`) while he held no
reading role. He then gave himself the Reader role and the same request was
accepted. Uma, a plain member, then read the Post by both routes. A Reader
could see the widened policy in the published policy record. The Organizer
could not see the policy until it included him.

### Changes made outside the app

| Change, made by another client | Effect | What a later check sees |
| --- | --- | --- |
| A grantee leaves the Group | still reads by address | export unchanged, still lists Lee |
| `updateSpace` with the same policy | grants unchanged | export unchanged |
| Administrator takes Reader, widens the policy to every member | the ordinary member tested reads by both routes | the Reader saw the widened policy in the published record. The roster and export were not sampled during widening |
| Policy narrowed again | the next fresh direct read was refused | the update succeeded. The published policy was not sampled again |
| An individual grant for Pax, an outsider, imported into `control`, which had been checked clean | Pax reads by address; index refuses him; the existing Post stays indexed | only the export changes |

### Removing individual grants

- Importing the Space again with an empty individual list, by an app the
  administrator approved: accepted. Mo and Oz were refused on fresh
  requests afterwards and the Reader still read. The export was back to its
  first fingerprint.
- Switching the policy to another type and back, to drop the list: the
  switch was refused to the administrator (`403 NotAuthorized`). Pax's
  grant stayed. Not retried with an administrator who holds a reading role.

### When setup must refuse

These follow from the measurements. They are recommendations, not provider
facts.

1. **Refuse unless a full export can be read and its individual list is
   empty.** Role lists, the policy, the roster and the index cannot
   establish the audience. On this host the export is the only source that
   can.
2. **An Organizer who stays outside the discussion cannot run that check.**
   The export was refused to the Organizer. It was given to an
   administrator and to a Reader. Either the checking identity holds a
   reading role, or an administrator runs the check, or setup refuses.
3. **A passed check does not stay true.** An administrator can add a grant
   afterwards through another app, and only a new export shows it. No
   request tried here refuses a write, a disclosure or a role change when
   the export has changed since it was read. Check again before each
   disclosure, and treat the result as a moment, not a guarantee.
4. **Refuse while any individual entry exists**, including one for a current
   member. Leaving the Group does not end it.
5. **Role loss is not immediate.** Until the provider revokes on role loss,
   a person who loses their last reading role can read new Posts for up to
   the credential lifetime. Removing them from the Group is the only change
   measured here that ended access at once, and it also ends their other
   clubs in that Group.

### Not measured

- Whether a grantee's *retained* credential is revoked when the grant is
  removed by import, or runs to expiry.
- Individual grants with `write: true`, and what a write by a grantee does
  to the writer set and the index.
- A Space moved in from another host or account, the case the import method
  exists for. These imports were made on the same host.
- Whether anything in the administrator's activity log records an import.
- A Group with a second administrator or stewards, and public-read Spaces.
- The managed-space and member-space policies. Only `org.atgrp.policy` was
  used.
- Attempted writes by people without Contributor. The issue's earlier
  comment covers them.

## Blockers

None for the measurements. For qualification: the two results at the top,
and the Organizer's lack of any way to verify the audience without a
reading role.

## What was left running

Nothing. `make down` removed the containers, network and volumes. The two
images `atproto-141:dev` and `atproto-141-browser:dev` remain for a rerun.
Nothing was pushed, deployed or posted upstream. The `atproto-media`
checkout and both `tvclub-reference` checkouts were read and not changed.
