# Contributing to AT Protocol Media

Use the [Lexicon feedback thread](https://github.com/danhon/atproto-media/issues/24) for general feedback and [GitHub Issues](https://github.com/danhon/atproto-media/issues) for specific design questions or reports from other implementations. Add evidence to an existing issue when it covers the same question. Use an inline comment for a specific edit in an open pull request. Small editorial fixes can go straight to a pull request. Start substantive changes in an issue, then link it from the pull request. While the pilot is under review, target `pilot/episode-directory` for Lexicon pull requests. Maintainers record the decision, rationale, and any resulting change in the issue. [Project issue conventions](docs/agents/issue-tracker.md) · [IETF GitHub guidance](https://www.rfc-editor.org/rfc/rfc8874.html#section-4)

## Schemas for review

Use the [v0.1.0-alpha.3 source snapshot](https://github.com/danhon/atproto-media/tree/v0.1.0-alpha.3/lexicons) to cite a specific version of the JSON. The NSID prefix for all seven files is `com.verylittlegravitas.media`. The [public reference](public/docs/index.html) describes the application contract and the [agent guide](public/docs/agents.md) explains how clients use it.

| Status | Lexicons |
| --- | --- |
| Published on the AT Protocol network | [series](https://github.com/danhon/atproto-media/blob/v0.1.0-alpha.3/lexicons/series.json), [season](https://github.com/danhon/atproto-media/blob/v0.1.0-alpha.3/lexicons/season.json), [episode](https://github.com/danhon/atproto-media/blob/v0.1.0-alpha.3/lexicons/episode.json), [mapping](https://github.com/danhon/atproto-media/blob/v0.1.0-alpha.3/lexicons/mapping.json) |
| Candidates for review | [reply](https://github.com/danhon/atproto-media/blob/v0.1.0-alpha.3/lexicons/reply.json), [watch](https://github.com/danhon/atproto-media/blob/v0.1.0-alpha.3/lexicons/watch.json), [watchspace](https://github.com/danhon/atproto-media/blob/v0.1.0-alpha.3/lexicons/watchspace.json) |

Resolve published NSIDs via the TXT record at `_lexicon.media.verylittlegravitas.com` and the catalog publisher’s DID, `did:plc:3hadxdhrffrhzzbgki2tqty5`. Its schema records use `at://did:plc:3hadxdhrffrhzzbgki2tqty5/com.atproto.lexicon.schema/<NSID>`, such as `at://did:plc:3hadxdhrffrhzzbgki2tqty5/com.atproto.lexicon.schema/com.verylittlegravitas.media.episode`. An independent client can retrieve and inspect that schema with `goat lex pull com.verylittlegravitas.media.episode` from a scratch directory. The public source snapshot gives reviewers a fixed revision. DNS and the publisher’s repository determine the on-network schema. [Publishing Lexicons](https://atproto.com/guides/publishing-lexicons)

## What to put in a review

- Name the NSID, field or rule, and the tag, commit, or pull request you reviewed. For an on-network discrepancy, include the public schema AT URI and its CID if known.
- Describe what you’re building, what you expected, and what blocks it. Include a minimal public or synthetic JSON example and the expected result where it helps. Use synthetic data for private watch examples. Keep credentials, OAuth material, and private session or account data out of public issues.
- For a proposed change, describe its effect on current records and independent readers and writers. Link relevant existing schemas or alternatives, and explain where their semantics fit your use case. Adjacent work includes [TitleGraph](https://github.com/titlegraph/standard) and [Lexicon Community’s media schemas](https://lexicon.community/lexicons/#community-lexicon-media).
- For an implementation report, name the client or SDK and revision, the roles it exercised, and whether it used fixtures or live AT Protocol data. A public catalog test can resolve the schema and read an episode plus its parent records using a second client. A write test can use one client to publish a synthetic record and another to read it. Record where their validation, identity, or visibility expectations differ. [Independent implementation guide](public/docs/conformance/agents.md) · [W3C guidance on implementation experience](https://www.w3.org/policies/process/#implementation-experience)

## Changes to a Lexicon

Preserve the meaning of each published NSID and validate both directions. Existing data must still validate against the revised definition, and new data must remain usable by existing readers. Add compatible fields as optional. A change to a published field’s type, requirements, or constraints needs a new NSID. Describe how existing records and AT URI references remain usable during any transition. Git release versions describe the software and its source snapshots. The JSON `lexicon: 1` denotes the Lexicon language version. [AT Protocol Lexicon evolution](https://atproto.com/specs/lexicon#lexicon-evolution) · [Lexicon Style Guide](https://atproto.com/guides/lexicon-style-guide)

For a contract change, update the relevant JSON under `lexicons/`, its public reference and examples, and the checks for existing and proposed records. Run `npm ci` and `npm test`, and include results or any live checks still pending in the pull request. Keep the change linked to its issue and record it in the next release notes. [Release guide](docs/RELEASING.md)
