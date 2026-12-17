# Can two organizers run an episode discussion under a group DID?

17 December 2026 · [Comparison](tv-club-atmosphere-groups-comparison.md) · [Reference host 0.15.0](https://github.com/bluesky-social/group-host/tree/538c4f5cf3e0977852679e29f6ca2b3e53e52b13) · [Executable trial](../../integration/atmosphere-groups/run.mjs)

**The group can own the Space while each participant owns their Posts.** Both policies worked for a Post and Reply across two PDSes. Today TV Club can read the whole discussion through its existing Space adapter only with direct grants. The experiment supplied the administrator session and local identity resolver. A person still needs a way to connect a group in the product.

The [follow-up trial](../../integration/atmosphere-groups/audience.md) adds a third Space with dedicated Reader and Contributor roles. Both personal read routes refused the nonparticipating administrators and ordinary member. The [organizer callback checks](../../integration/atmosphere-groups/organizers.md) separately test whether the existing app can preserve two approvals.

## What we tried

Rowan founded an invitation-only society with private metadata and Kai as steward. Each used a different personal PDS. Under the same group DID, Rowan created a private TV Club Space with direct grants. Kai created another using the group's default member role. Granting every member access is a positive control for two synthetic accounts. A private subset of a society would require a narrower role and a [roster disclosure decision](atmosphere-groups-privacy.md).

| Check | Private memberspace | Native group roles |
| --- | --- | --- |
| Create a Space with TV Club’s type | Accepted | Accepted |
| TV Club checks Kai’s access | Invitation required, then ready after an explicit grant | Unavailable even while Kai could write |
| Rowan opens a Thread and Kai replies, each as themselves | TV Club wrote both records | Space clients wrote both records directly |
| Each reads the other’s record by exact address and both writers are discoverable | Passed | Passed |
| TV Club loads Episode 1 | Two authors, correct root and parent, complete history | Stopped at the policy check |
| Kai leaves the society and requests fresh access to Rowan’s Post | Still listed and able to read | Fresh sync refused |
| Rowan then removes Kai’s direct grant | Fresh sync refused | No further change requested |

Both refusals were `SpaceNotFound` from `com.atproto.space.authorizeSpaceSync`. Rowan could still read the same opening Posts. The test used a new personal grant and Space client for each of these reads. **Leaving the society did not end the direct invitation.** If a society expects automatic removal across its apps, keeping an independent invitation list would break that expectation.

An initial run advertised the host as `127.0.0.1`. Both PDSes failed to deliver writer notifications with an invalid-host error. Individual records were readable while the direct history was empty. Advertising `localhost` allowed notifications through and the history appeared. The fixture checks writer discovery and exact reads independently. These are local development endpoints.

## What this establishes

The [test network](../../integration/two-pds/package.json) runs a local PLC directory, two reference PDSes (0.7.1) and one group host in an isolated container. The host allows synthetic founders. Each organizer used their PDS’s service authorization with the host’s internal group API. The test issuer supplied personal Space grants directly. TV Club’s [Space module](../../src/club-space.mjs) used a group session for management and individual sessions for Posts.

A [separate browser experiment](atmosphere-groups-browser.md) checked consent, refresh and organizer identity with the reference host’s test client. [TV Club’s callback](atmosphere-groups-architecture.md) still needs its own rehearsal. We did not test a handover, already issued credentials, a silent reader outside the group, a second application, missed departures, deletion, cover ownership or a production provider. Refused sync says nothing about deletion. [The launch conditions still apply](../../ROADMAP.md#opening-dependencies).

## Repeat on a Linux amd64 development machine

Use Docker from the repository root. The [release instructions](https://github.com/bluesky-social/group-host/blob/538c4f5cf3e0977852679e29f6ca2b3e53e52b13/docs/deploying.md#pulling-the-image) list two registries. The commands below extract the binary without starting the release image. The [runner](../../integration/atmosphere-groups/run.sh) checks its SHA-256 before starting it. It runs the current checkout’s module with the two-PDS image’s dependencies, no external network, no mounted host folders and disposable storage.

```bash
(
  set -eu
  docker build -f integration/two-pds/Dockerfile -t atproto-media-two-pds:local .
  image=ghcr.io/bluesky-social/group-host@sha256:1478298fcb0614a7a98805a3eb3b9a4e3aa1c42bf127dcef65b2d0c11c24cd11
  dir=$(mktemp -d)
  container=$(docker create "$image")
  trap 'docker rm "$container" >/dev/null; rm -f "$dir/group-host"; rmdir "$dir"' EXIT
  docker cp "$container:/usr/local/bin/group-host" "$dir/group-host"
  bash integration/atmosphere-groups/run.sh "$dir/group-host"
)
```

Use the fleet’s resource limits and build/test gate on a shared server. The measured run used the binary extracted from the release layer and an existing two-PDS image with Node 24.22.3. The fixture exits unsuccessfully if a check fails or the run exceeds 95 seconds.
