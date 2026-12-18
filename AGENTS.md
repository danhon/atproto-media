# Working in atproto-media

- **Set up or troubleshoot local development.** Follow [agent setup](docs/agents/setup.md). For sign-in and invitations, use the [fictional club](CONTRIBUTING.md#try-a-club-with-fictional-accounts).
- **Configure or verify a deployment.** Use the [deployment guide](docs/PILOT.md).
- **Review staged changes.** Run [`npm run review:staged`](docs/PILOT.md#review-staged-changes) for the exact staged diff and test evidence.
- **Change identifiers, discovery or visibility.** Read the [glossary](GLOSSARY.md) and relevant [decisions](docs/adr/) per the [domain guide](docs/agents/domain.md). For Space access and invitations, read the [membership guarantees](docs/adr/0003-space-membership-and-invite-writes.md).
- **Change a public contract.** Update the [reference](public/docs/index.html) and [client guide](public/docs/agents.md). Follow [release instructions](docs/RELEASING.md) for version changes.
- **Scope launch work.** Check [project aims](public/docs/project-aims.md) and the [TV Club launch criteria](ROADMAP.md#neuromancer-alpha-launch). Keep the Media Discussions PoC separate from shared services and club access.
- **Track work.** Use [GitHub Issues](docs/agents/issue-tracker.md) and the [triage labels](docs/agents/triage-labels.md).
- **Dispatch an issue or hand off an experiment.** [Claim the issue before dispatch and preserve the evidence](docs/agents/experiments.md).
- **Publish code or examples.** Use synthetic data. Keep private configuration, keys, session data and private network hosts out of the repository.
