# Build the TV Club reference alpha · Version 2

You are the implementing agent. Build a working, independently testable TV Club from the specification below in a **fresh project**. Deliver running software, reproducible setup, tests and an evidence report.

**Returning reference builder.** Use an isolated revision of your own v1 build with the v2 package as the complete current brief. Preserve v1 inputs and results. Keep the independent reader separate from application code and state. Follow the [v2 rerun](ACCEPTANCE.md#version-2-rerun) and report changed conclusions, including any unsupported guarantee. A rerun measures conformance after feedback. Label it separately from a fresh build.

## Start here

Treat the folder containing this file as your complete product brief. Keep it read-only and work in a separate directory. If you were given only a link, obtain the sibling files listed here from the same revision, or use the extracted builder package. If anything is unavailable, identify the missing input. Do not clone or browse the parent project to fill gaps.

Read these in order before designing your implementation.

1. [Product and architecture requirements](README.md) define the user journeys, rights, privacy promises and scope.
2. [Record contract](RECORDS.md) defines ownership, addresses, interoperability and the public protocol references. Use the supplied [Lexicons](lexicons/) for wire shapes. They are experimental snapshots for a disposable environment.
3. [Synthetic fixture manifest](fixtures.json) and [v2 variations](variations.json) supply identities, seasons, releases, clubs and repeatable test cases. Read the input conventions in [Delivery and acceptance](ACCEPTANCE.md#inputs) before loading them.
4. [Work order and acceptance examples](ACCEPTANCE.md) specify assignments A–H, examples A1–A12 and how to report results. Use them as your definition of done.

The complete schema set is [series](lexicons/series.json), [season](lexicons/season.json), [episode](lexicons/episode.json), [clubspace](lexicons/clubspace.json), [clubprofile](lexicons/clubprofile.json), [clubtopic](lexicons/clubtopic.json), [clubpost](lexicons/clubpost.json), [clubart](lexicons/clubart.json), [clubcover](lexicons/clubcover.json), [clubpubliccover](lexicons/clubpubliccover.json), [watchspace](lexicons/watchspace.json) and [watch](lexicons/watch.json).

## Keep the experiment independent

Use public standards, provider documentation and libraries. Do not consult other TV Club implementations, their source or tests, internal design notes, evaluator materials or earlier conversations to fill gaps. Work only from this package and, on an authorized rerun, your own independent build. Keep an ambiguity log. Record every question, competing interpretation, choice and consequence. Make routine engineering choices yourself. Flag conflicts affecting privacy, identity, data loss or interoperability before relying on an interpretation. Continue unaffected work.

## Build and demonstrate

- Start with a short plan mapping A–H to observable outcomes. Then implement and run it. Choose your own stack, data model, wording, navigation and visual design. The application must be usable on a phone.
- Use one cooperating Atmosphere Groups host, actual personal sign-in and consent, and at least two personal PDSes for cross-author checks. Use only synthetic accounts and disposable infrastructure. Keep credentials and private content out of logs and reports. Do not deploy publicly, use production data or register the candidate schemas publicly.
- Exercise the hard path early. Two people independently approve the same Group. Restart, refresh and disconnect one. Verify that the other can still perform an authorized organizer action. An organizer needs separate personal participation to read or post. Never share one organizer’s approval with another.
- Follow both journeys through TV Club, including creating a Group and connecting an existing one. Confirm roles and authority at the point of action. Show that the same Group can run clubs with different audiences. Keep personal Posts, viewer watch marks and confidential moderation cases in their specified places.
- Check the complete specification, including requirements without a dedicated example. Use an independent authorized reader to reconstruct the club from its Space address and public catalog, without TV Club’s private state. Run A1–A12 against the delivered interface. Test both success and refusal paths.
- If a provider cannot meet a requirement, preserve the requirement, implement the safe response, and record the missing capability and evidence. Continue independent scenarios. Clearly identify simulations and keep them separate from real provider results. Never claim safe deletion, re-entry control or interoperability based on a simulation alone.

## Return to the person evaluating the build

Provide the project location and revision, pinned dependencies and provider versions, exact setup, run, test, reset and teardown commands, and any one-time host prerequisites. Supply a synthetic alias-to-identifier map and the Space addresses needed for independent verification. Include an acceptance report with expected and observed outcomes, separate application and provider verdicts, remaining blockers and the ambiguity log. Explain which requirements could not be implemented from the written brief alone.
