# Can an independent agent build TV Club from a spec?

**Experiment · 17 December 2026 · Draft 1**

Give a fresh builder only the [builder folder](builder/README.md) and point it to [IMPLEMENT.md](builder/IMPLEMENT.md). Keep this checkout, existing app, tests, private notes and earlier conversations out of its workspace. Use a separate evaluator for the [held-out checklist](EVALUATOR.md). Both can consult public protocols. Log clarifications as findings against the brief. Do not let the evaluator coach the builder through hidden cases.

This draft tests the precision of the alpha product spec. It changes no production contracts, launch requirements or deployment plans. There is no migration or implementation in this change. The candidate Lexicons live inside the exercise only.

## Which decisions carry over?

| Source | Reference alpha interpretation |
| --- | --- |
| [Project aims](../../../public/docs/project-aims.md) · [Glossary](../../../GLOSSARY.md) | Every club uses an Atmosphere Group. A Group can outlive a season and run multiple clubs. A film society is just an example of a Group. |
| [Discussion spec](../../tv-club-threaded-discussions.md) · [Thread decision](../../adr/0005-every-club-topic-supports-threads.md) | One spoiler-free Introductions Topic plus one per Episode. Plain text, exact parent, flat chronological reading and personal watch protection. Omit Expectations and Teaser impressions. |
| [Membership](../../adr/0003-space-membership-and-invite-writes.md) · [Visibility](../../adr/0008-club-visibility-and-signup.md) | Preserve account-bound acceptance and private entry. Replace the personal authority model with native club-specific roles. Disclose that fellow Group members can see assignments. |
| [Browser experiment](../../research/atmosphere-groups-browser.md) · [Architecture](../../research/atmosphere-groups-architecture.md) | Require independent, durable organizer grants and setup inside TV Club. The issuer rehearsal verified read-only policy access. It did not verify this app integration. Earlier estimates covered smaller experiments. |
| [Artwork](../../adr/0007-host-uploaded-club-artwork.md) · [Skins](../../adr/0006-club-skins-and-content.md) | A separate Group-owned artwork Space preserves approved art across handover. Distinctive skins including Orbital9 remain choices for our product. A client can satisfy the exercise without any skin system. |
| [Moderation proposal](../../tv-club-reporting-and-hosts.md) · [Departure](../../adr/0009-club-departure-and-deletion.md) | Native Moderator role, private assigned cases, reversible hiding within TV Club. Keep verified deletion, safe re-entry and independent provider evidence. |

## Future enhancement · Sharing moderation decisions across clubs

Explore opt-in, issuer-attributed labels or a registry of moderation decisions associated with a person’s DID. A receiving club could choose which issuers and decision types to consider, then make its own decision. Keep this separate from a possible Space-wide takedown of a specific Post. Neither is required for the reference alpha.

Before prototyping, settle what may be disclosed without exposing a reporter, a private membership or a sensitive allegation. Define provenance, expiry, correction and appeal, how a reversal reaches every relying club, and what happens after a DID or account change. Evaluate abuse, false positives, due process and consent before sharing. Do not export private cases or infer permission to build a denylist.

## Reproduce the builder handoff

From this repository root, archive only the committed builder subtree into a new file outside the checkout. Inspect its listing before delivery. Keep this page and the evaluator checklist out.

```bash
git archive --format=zip --prefix=tv-club-alpha/ -o /tmp/tv-club-alpha.zip HEAD:docs/drafts/tv-club-groups-alpha/builder
unzip -Z1 /tmp/tv-club-alpha.zip
```
