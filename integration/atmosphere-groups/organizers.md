# Can TV Club keep two organizers connected?

**Yes in the isolated organizer experiment.** The deployed [personal-host client](../../src/atproto.mjs) still expects one identity per authorization and stores one session per subject within each club. Its grant cannot represent two organizers who approve the same Group.

## Separate organizer approval

The [organizer module](../../src/club-organizer.mjs) accepts a trusted personal session and an independently configured client for a specific Group and Space. Its sole purpose is to authorize an update to that club’s `clubprofile/self`. It supplies no reader or contributor rights.

1. Begin with the signed-in person and their browser session. Store a single-use attempt for ten minutes. Check the callback, issuer, state and current account before exchanging a code.
2. Check the raw response on exchange and every renewal. The subject must match the Group and the host’s `member` must match the person. Require the precise update permission. Store each approval and its proof key separately by issuer, client, callback, person, browser, Group, Space and requested scope.
3. Reserve a renewal in SQLite before asking the issuer. Accept its result only if the same approval is still current. A failed renewal requires fresh approval. A disconnect removes only that binding. If the issuer finishes an exchange or rotation after disconnect, request revocation of that late grant and keep the binding disconnected. The fixture tests simulate both races. Production recovery after a failed revocation still needs a durable retry mechanism.
4. Recheck the local session and revision at dispatch. The host also has to enforce the person’s authority when writing. An organizer can lose a role without disconnecting from TV Club.

Run `node --test test/club-organizer.test.mjs` for the [isolated checks](../../test/club-organizer.test.mjs) and the [browser rehearsal](../../docs/research/atmosphere-groups-browser.md#repeat-on-linux-amd64) for two separately approved grants, a new process, an actual welcome edit and a rejected edit after demotion. A published client would also need trusted discovery, protected key storage, production sign-in and recovery, and a way to resolve concurrent changes to the same club profile.

## Baseline with the personal client

Run `node --test integration/atmosphere-groups/organizer-callback.mjs` after `npm ci`, following the host’s test rules. The [four checks](organizer-callback.mjs) characterize the personal client at `076baa2`. A pass means the baseline was reproduced. Keep them separate from acceptance tests for a Groups client.

| Question | Observation |
| --- | --- |
| Can Rowan approve as an organizer through the existing personal path? | A Group subject fails the person check. Management alone also fails the Host permission check. No session persists. |
| What if TV Club expected the Group DID and requested the full personal Host scope? | Rowan’s session survives reopening SQLite and can renew. Kai’s approval replaces it and requests revocation of Rowan’s renewed access token. Only Kai’s session survives another reopen. Disconnect by Rowan’s DID finds nothing. Disconnect by Group removes Kai’s session. |
| Would that substitution detect a missing or different approver? | Neither exchange nor renewal detects it. The SDK drops the provider’s `member` field even for a matching approver. |

The fixture supplies synthetic discovery, pending authorization state, issuer responses and a browser commit function. It runs the actual TV Club callback helper, confidential SDK client and file-backed SQLite store. Reopening creates a new store and client within one process. No browser, network, real revocation, role change or organizer edit is exercised here.

Keep existing personal clubs on that client. [New Group clubs](../../docs/drafts/neuromancer-groups-migration.md) require separate decisions about the audience, provisioning and continuity after handover.
