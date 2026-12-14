---
name: atproto-media
description: Use when integrating or testing Media Discussions, resolving episode links, consuming its catalog or Lexicons, or implementing discussion and private watch interoperability.
---

# Media Discussions

Use the deployment named in the task. The public reference offers the prototype’s schemas and verification resources. A docs-only deployment serves documentation, the Lexicon index, and health. Use a full deployment or local demo for episodes and URL resolution. Use a DID-configured app for the catalog manifest and portable episode URIs. [Public reference](https://media.experiments.verylittlegravitas.com/docs)

- **Read.** Load the OpenAPI contract and set its base URL to the selected deployment if your tool requires an absolute origin. Fetch `/docs/lexicons` and validate each schema against the corresponding index ID. Treat the index version as the software version and `lexicon: 1` as the schema format. [Read-only OpenAPI contract](https://media.experiments.verylittlegravitas.com/docs/tools/openapi.json)
- **Resolve.** Pass the original URL as the encoded `url` query parameter to `/api/resolve`. Preserve its source link and publisher DID. Use trusted, unambiguous mapping claims and the DID-based episode AT URI. Surface `409` for human review. Treat `uri: null` as a local fixture without portable identity.
- **Verify a publication.** Treat `/api/catalog` as a candidate repository manifest. Verify the resulting records on the publisher’s PDS. Check network Lexicon discovery separately through the namespace authority’s DNS and schema records. [Lexicon publication](https://atproto.com/guides/publishing-lexicons)
- **Implement.** Follow the implementation guide for the public HTTP surface, native reactions, moderation, and private watch state. Recheck source visibility before every public display. Keep private watch data in the viewer’s Personal Space. Use local fixtures for mutations until a human authorizes the specific live write and provides a controlled account. [Independent implementation guide](https://media.experiments.verylittlegravitas.com/docs/conformance/agents.md)
- **Test.** Run conformance with `--profile docs` for a reference host. For a full app, use `--profile app --catalog demo` without a catalog DID or `--profile app --catalog live` with one. Report the selected profile and results. Verify authenticated OAuth, PDS publication, moderation, and account portability through the guide’s separate acceptance checks. [Conformance runner](https://media.experiments.verylittlegravitas.com/docs/conformance/run.py)
