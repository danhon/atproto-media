# Provider numbering rehearsal

The [SNL import](broadcast-imports.md) has 22 episodes and 44 mappings. On 15 December 2026 each TVmaze ID, season, episode number and date matched the imported listing. All 22 Peacock video pages matched their UUID, season and episode number. TVmaze explicitly reports a null ordinal for the anniversary. The import records this observation separately so missing data cannot silently become an unnumbered claim.

| Lookup | Expected result |
| --- | --- |
| S1E1 | Two claims, one episode, two independent NBC broadcast events |
| S50E1 through S50E12 | Two claims per slot with one shared target |
| S50E13 | Peacock identifies the anniversary. TVmaze identifies Shane Gillis and Tate McRae. |
| S50E14 through S50E20 | Two different targets at each ordinal |
| S50E21 | Peacock alone identifies Scarlett Johansson and Bad Bunny |
| S50E22 | No evidence in this import |

## Compatibility and publication

The [prior profile at acb7911](https://github.com/danhon/atproto-media/tree/acb7911532be2b4a9b5a42167b245757053c50e1/lexicons) uses series, season, episode and mapping. The target adds [numbering](../../lexicons/numbering.json) with SHA-256 `79984b6c70ece5782d6f9ebe78123177348b32b5c227af39d04dbd07809bbcd3`. Git preserves both inputs. [Tests](../../test/numbering.test.mjs) pin the original SNL manifest digest and validate the old catalog graph independently of the new claims.

A legacy export preserves the catalog ordinal, episode addresses and exact URLs. It loses structured alternative ordinals, their schemes and the distinction between missing evidence and an explicitly unnumbered listing. Clients can omit the new collection without rewriting existing records. A numbering correction keeps the mapping and scheme key. The provider URL is a citation for the episode. Confirm numbering against the provider listing before changing the import.

The preview compares the matching claims with a public catalog snapshot where available. A changed or missing backing record suppresses the result until rechecked. It does not fetch provider sites at request time. The preview uses the local catalog owner’s mappings. [The Simpsons](simpsons.md) adds TheTVDB official order as its default and a separate TVmaze `specials` scheme for companion show 56220.

Network publication remains a separate decision. Before registration, review the candidate with another reader and check namespace ownership. Rehearse an additive write against the reviewed repository commit, verify the backing mapping and target at that head, reread both alongside the new claim and confirm a repeat plan is empty. Leave the four existing schemas and all share, discussion and watch addresses intact.
