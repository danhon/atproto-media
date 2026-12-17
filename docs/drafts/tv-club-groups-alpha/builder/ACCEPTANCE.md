# Delivery and acceptance · Version 2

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
| A2 | Rowan and Kai separately approve the same app and Group. Renew each grant at the issuer and restart the app. Disconnect Rowan. | Each renewal names its own person. Kai can still perform a verified organizer edit. Sam can post through personal access while both organizers are away. |
| A3 | Sign out, open each Friday Night club and a valid unknown address on a phone. Try signup, cancel and retry. | Private and unknown are indistinguishable. The link-visible page discloses only its approved public material. Account creation alone reveals no Posts. |
| A4 | Offer Rae reading and Sam contributing. Forward an offer to Jules. Inspect the Group before and after acceptance. | No premature club role. Wrong account refused. Rae can read only. Sam can post in the intended club only. Noor’s ordinary Group role is insufficient. |
| A5 | Independently fetch both Lantern Spaces’ discussion schedules using their full addresses. | The first club has eleven Topics, the second four. Each has one Introductions. Both simultaneous Episodes appear distinctly even before anyone posts. No private TV Club endpoint is required. |
| A6 | In Introductions, Sam opens a Thread. Two people Reply. Sam responds to the earlier Reply. Follow its shared link after sign-in. | One chronological Thread. The last Reply names its immediate parent and the original opener. A second reader agrees. An unavailable parent never results in invented attribution. |
| A7 | Mark Episode 1, follow an Episode 2 Reply link, enter anyway, then return in another visit. | Warning before any spoiler, exact destination after entry, no implicit mark, renewed warning. With access to both clubs the same mark works in each. |
| A8 | Approve an exact public cover. Change just the alt text. Go private during a remote outage. | Changed text never publishes automatically. Previous public links stop working in the app. Remote withdrawal stays pending with an explanation until verified. |
| A9 | Sam reports Rowan to Kai. Hide the Post, appeal and restore it. | No case disclosure to Rowan. Replies survive. The underlying record remains. The author sees a reason and independent appeal route. |
| A10 | Kai accepts organizing duties and verifies a change. Rowan steps down. | The original Reply link still works. Rowan’s management stops, and personal participation continues if held separately. |
| A11 | Downgrade Sam to Reader, then confirm departure. Try re-entry before completion. | Preserve verified history on downgrade. Report incomplete history and block the full guarantee when proof is unavailable. Suppress contributions on departure only here. No unsafe deletion or re-entry. |
| A12 | Open the second series, then change a premiere title and date in the first series. | No hard-coded season or fixed number of Topics. The original Episode and release identifiers, watch mark, Thread and links survive corrections. |

## Isolated rehearsals

Keep two results when a provider lacks a required operation. First exercise the ordinary path. It must refuse unsafe actions, keep the work pending and explain the obstacle. Separately, to measure other journeys on this provider, an explicitly enabled disposable, single-writer test run may perform otherwise unprotected setup or edits with synthetic data. Identify these observations and their dependencies. This exception never permits unsafe cleanup, private disclosure, or a claim that the missing guarantee passed. Do not expose this mode as an ordinary product choice.

## Version 2 rerun

Keep A1–A12 stable for comparisons. On a rerun exercise these changed observations and their prerequisites in a new synthetic environment. A single full run including the additions is sufficient. Preserve the original report. Use [the named variations](variations.json) with the same publisher substitution as the base fixture. Reset between incompatible variations. Use a healthy control for each changed condition. Label injected failures and simulations.

The base manifest retains its v1 format. In `variations.json`, clubs use `Group alias/club key`. A11 uses symbolic identities and versions. **Every simulated row starts with one authorized request for incarnation `one` in membership `first`.** Inject `after` as its outcome, then supply `inventory` at reconciliation. For `verified absent`, verify the first removal and absence before introducing the contradictory listing. In the last two rows evidence or permission is lost only after the initial request.

`allowedRetryTargets` specifies the complete ordered sequence of additional requests across all remaining passes, including after restart. In the healthy control prove the original still present, remove it once and verify absence and a complete inventory. The full trace is `[one, one]` for that row and `[one]` for all others. Separately, on a provider known from the outset to lack the necessary guarantee, the expected trace is empty.

In A12 apply the correction to the Episode title and selected event day. Run the wrong-Episode binding as a separate variation on that same event.

| Example | Additional observation and expected result |
| --- | --- |
| A1 | Compare interruption before acceptance, lost acknowledgement after the host commits and partial role creation. Inspect the signed-out page and resume twice. Show an unpublished draft before acceptance, unresolved status while the outcome is unknown and verified progress after reconciliation. No duplicates or public page. If the host cannot reconcile, stop with an explanation. |
| A2 | Use issuer-supported renewal, a short test lifetime or actual expiry. Observe a successful new issuance and correct approver for **each** independent grant. Record only alias, intended action, success and whether proof matched. Include restart, a real verified edit and a provider refusal when authority changes. Separately test missing and different approver evidence at renewal. Reject both without affecting the other organizer. |
| A3, A8 | Compare signed-out pages, authorized reader and independently fetched public artwork before approval, after an alt-only change, during withdrawal and after reapproval. The second reader cannot infer page visibility. Verify that delayed removal of an old version leaves the current one intact. Check discussion access with artwork withheld. |
| A4 | Have another administrator change an unrelated role between review and commit. The safe path preserves it and requests review, or blocks the operation if conditional changes are unsupported. Compare native roles against individual grants, including an imported grant where supported. Check the Group index and a direct personal read separately. Block uncertain audience decisions. |
| A5, A11 | Verify Sam’s accepted Post as Rae. Include an accepted cross-client contribution that TV Club has never displayed. After downgrade compare the app, a new reader with no prior knowledge, the writer listing and a direct authorized read of the same version. Repeat after departure. A reader can retrieve a record and still have insufficient proof to display it. Show incomplete history explicitly. Keep unrelated Replies and other clubs intact. |
| A11 | Separate Sam’s voluntary exit from removal of the last reading right. At each step compare TV Club, a newly authorized reader and an already-open reader. Record elapsed time and the last observed result. Do not infer an expiry time from a single read. Check re-entry during pending cleanup, including an external change while the app was offline. |
| A11 | Run each cleanup variation through inventory, attempt, reconciliation, restart and at least two further passes. Assert the exact targets requested across all passes. Conflicts survive restart. An uncertain response alone never confirms deletion. Show the real provider’s refusal path independently of simulation. |
| A12 | Add the alternative release, reorder resolver results, correct the selected release and compare both readers before and after each club reconciles. Both must retain verified Threads, flag the stale day and keep the original selection and marks. Contrast with a release bound to the wrong Episode. |

## Reporting

For every example record environment, preconditions, action and observed result. Grade **implementation behavior** and **provider guarantee** independently as passed, failed, blocked or untested, with evidence for each. Mark simulation explicitly. A safe refusal can pass the failure scenario while the successful end-to-end journey remains blocked. Never call an untested or simulated provider guarantee verified.

Each provider verdict needs its own direct measurement against that authority, including the operation, acting alias, target alias, new or existing client, expected result and observed outcome. A skipped fetch is untested. A filtered display is a client decision. A refusal is evidence only for the route and identity used. Keep each failure, unsupported guarantee and simulation visible even when a summary groups them under one example. Include run ID, builder revision or digest, provider versions, test mode and differences from the previous run.

Include the private-access checks as well as successful cases. Use synthetic aliases and non-sensitive observations. Keep secrets, cookies, callback parameters, message bodies and report details out of logs and evidence. Document unresolved requirements, implementation choices and every clarification you needed. State what a second app could independently observe and which promises exist only inside TV Club.
