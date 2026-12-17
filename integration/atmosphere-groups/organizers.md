# Can the current TV Club client keep two organizers connected?

**Blocked at the application boundary.** The [disposable host trial](../../docs/research/atmosphere-groups-browser.md) showed that two people can approve the same Group. The existing [personal-host client](../../src/atproto.mjs) expects one identity per authorization and stores one session per subject within each club.

Run `node --test integration/atmosphere-groups/organizer-callback.mjs` after `npm ci`, following the host’s test rules. The [four checks](organizer-callback.mjs) characterize the personal client at `076baa2`. A pass means the baseline was reproduced. Keep them separate from acceptance tests for a Groups client.

| Question | Observation |
| --- | --- |
| Can Rowan approve as an organizer through the existing personal path? | A Group subject fails the person check. Management alone also fails the Host permission check. No session persists. |
| What if TV Club expected the Group DID and requested the full personal Host scope? | Rowan’s session survives reopening SQLite and can renew. Kai’s approval replaces it and requests revocation of Rowan’s renewed access token. Only Kai’s session survives another reopen. Disconnect by Rowan’s DID finds nothing. Disconnect by Group removes Kai’s session. |
| Would that substitution detect a missing or different approver? | Neither exchange nor renewal detects it. The SDK drops the provider’s `member` field even for a matching approver. |

The fixture supplies synthetic discovery, pending authorization state, issuer responses and a browser commit function. It runs the actual TV Club callback helper, confidential SDK client and file-backed SQLite store. Reopening creates a new store and client within one process. No browser, network, real revocation, role change or organizer edit is exercised here.

**Next proof.** Use the [isolated production rehearsal](../../docs/drafts/neuromancer-groups-migration.md) to verify the approver on both exchange and renewal, bind the exact issuer, client, Group, person, Space and scope, and keep personal participation separate. After a process restart and Rowan’s disconnect, Kai must still be able to renew and edit the welcome. Decline missing or swapped approvers before changing any grant.
