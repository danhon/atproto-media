# Releasing the prototype

Use [Semantic Versioning](https://semver.org/) for the software and documented HTTP API. The package version drives the running version at `/docs`, `/docs/lexicons`, and `/api/healthz`.

1. Set the next version with `npm version <version> --no-git-tag-version` and add a changelog entry. Use increasing prerelease versions such as `0.1.0-alpha.2` during development.
2. Run `npm ci` and `npm test`. Check that both documentation and the schema index report the package version.
3. Tag the approved release commit `v<version>` and publish release notes with that tag. Point a deployment at the tested commit and check the release version in its health response.

Once a Lexicon has been published, preserve backwards compatibility as specified by AT Protocol and use a new NSID for an incompatible schema. Keep the Lexicon format number at `1` while using that format. [Lexicon evolution rules](https://atproto.com/specs/lexicon#lexicon-evolution)
