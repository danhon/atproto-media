# Delivery and acceptance

Use [the product brief](README.md) and [record contract](RECORDS.md). These are observable examples. Automated checks may use any stack. A human evaluator must be able to repeat them without inspecting your code. Supply setup and teardown instructions, pinned versions, a synthetic data loader, a runnable test command and a short evidence report.

## Inputs

[fixtures.json](fixtures.json) is a manifest, not a list of live accounts. Provision the six people as distinct test accounts. Give each a separate browser context. Use at least two personal PDSes for cross-author discussion checks. Add an independent operator contact. Replace the fictional publisher DID consistently with the disposable publisher’s DID, including inside every URI and watch key input. Keep an identity map for the evaluator. Do not contact example domains.

`seasons` contains catalog records as URI and value pairs in intended order. Each Episode also has an `event` projection with public event URI, referenced Episode and authoritative day. It is sufficient to provide a synthetic public catalog and event resolver for these inputs. Publishing calendar events and building a catalog editor are outside scope. A reader must be able to resolve the projected public data without the TV Club service. `clubs[].season` is a zero-based index into `seasons`. The proposed keys are stable test aliases. If the host generates keys, return the mapping and full Space addresses.

Use new friends Group Lantern for the first club and an existing Group Harbor with ordinary members for the second. Give Sam access only to Lantern’s first club initially. One person can participate in both clubs to test watch marks. Start Lantern’s second club with a distinct audience. Invite participants using the product. Do not preload acceptance or privileged sessions for the observed journeys.

## Work in this order

| Assignment | Needs | Evidence to return |
| --- | --- | --- |
| A · Test environment and identities | Brief and fixtures | Cooperating host, real sign-in, test PDSes, public catalog resolver, capability report and reset procedure |
| B · Group connection and independent grants | A | New and existing Group flows, proof of separate organizers through refresh, restart and disconnect |
| C · Club publication and membership | B | Verified policies, both landing choices, offers, roles, access, safe retry and handover |
| D · Topics, Posts and return links | C | Cross-PDS Thread, exact return on phone and independent reader comparison |
| E · Watch marks and warnings | A for data, D for user journeys | One mark across clubs, gaps and unknown history, no preview leaks |
| F · Artwork and moderation | C for permissions, D for cases | Cover approval and withdrawal, confidential report, hide, appeal and restore |
| G · Departure and recovery | A for provider experiments, C, D and F for integration | Evidence of suppression, safe cleanup and separate provider limits |
| H · Rehearsal | All above | Reproducible black-box results for both Groups and all affected roles |

After A, develop the catalog, personal watch and provider capability checks in parallel with B. After C, artwork and case assignment can proceed alongside discussion work. Rehearse with synthetic data only. A blocked provider guarantee does not prevent testing independent behavior on a clearly identified simulation.

## Observable examples

| ID | Action | Required result |
| --- | --- | --- |
| A1 | Rowan creates Lantern and connects its first club. Connect Harbor separately. Interrupt each setup and resume. | One intended Group and one discussion Space per club, no temporary disclosure, no duplicate roles. An unsupported provider leaves a recoverable draft. |
| A2 | Rowan and Kai separately approve the same app and Group. Refresh each and restart. Disconnect Rowan. | Each approval names its own person. Kai can still perform a verified organizer edit. Sam can post through personal access while both organizers are away. |
| A3 | Sign out, open each Friday Night club and a valid unknown address on a phone. Try signup, cancel and retry. | Private and unknown are indistinguishable. The link-visible page discloses only its approved public material. Account creation alone reveals no Posts. |
| A4 | Offer Rae reading and Sam contributing. Forward an offer to Jules. Inspect the Group before and after acceptance. | No premature club role. Wrong account refused. Rae can read only. Sam can post in the intended club only. Noor’s ordinary Group role is insufficient. |
| A5 | Independently fetch both Lantern Spaces’ discussion schedules using their full addresses. | The first club has eleven Topics, the second four. Each has one Introductions. Both simultaneous Episodes appear distinctly even before anyone posts. No private TV Club endpoint is required. |
| A6 | In Introductions, Sam opens a Thread. Two people Reply. Sam responds to the earlier Reply. Follow its shared link after sign-in. | One chronological Thread. The last Reply names its immediate parent and the original opener. A second reader agrees. An unavailable parent never results in invented attribution. |
| A7 | Mark Episode 1, follow an Episode 2 Reply link, enter anyway, then return in another visit. | Warning before any spoiler, exact destination after entry, no implicit mark, renewed warning. With access to both clubs the same mark works in each. |
| A8 | Approve an exact public cover. Change just the alt text. Go private during a remote outage. | Changed text never publishes automatically. Previous public links stop working in the app. Remote withdrawal stays pending with an explanation until verified. |
| A9 | Sam reports Rowan to Kai. Hide the Post, appeal and restore it. | No case disclosure to Rowan. Replies survive. The underlying record remains. The author sees a reason and independent appeal route. |
| A10 | Kai accepts organizing duties and verifies a change. Rowan steps down. | The original Reply link still works. Rowan’s management stops, and personal participation continues if held separately. |
| A11 | Downgrade Sam to Reader, then confirm departure. Try re-entry before completion. | Downgrade preserves history. Departure suppresses Sam’s contributions only here. No unsafe deletion or re-entry. Track pending status and verify absence before confirmation. |
| A12 | Open the second series, then change a premiere title and date in the first series. | No hard-coded season or fixed number of Topics. The original Episode and release identifiers, watch mark, Thread and links survive corrections. |

## Reporting

For every example record environment, preconditions, action and observed result. Grade **implementation behavior** and **provider guarantee** independently as passed, failed, blocked or untested, with evidence for each. Mark simulation explicitly. A safe refusal can pass the failure scenario while the successful end-to-end journey remains blocked. Never call an untested or simulated provider guarantee verified.

Include the private-access checks as well as successful cases. Use synthetic aliases and non-sensitive observations. Keep secrets, cookies, callback parameters, message bodies and report details out of logs and evidence. Document unresolved requirements, implementation choices and every clarification you needed. State what a second app could independently observe and which promises exist only inside TV Club.
