# Working in atproto-media

- **Develop locally.** Follow [setup](README.md#run-locally) and the [code and test guide](CONTRIBUTING.md#make-a-local-change). For sign-in, invitations or threads, use the [fictional club](CONTRIBUTING.md#try-a-club-with-fictional-accounts).
- **Configure or verify the pilot.** Read [the pilot guide](docs/PILOT.md) for environment and acceptance checks.
- **Review staged changes.** Run [`npm run review:staged`](docs/PILOT.md#review-staged-changes) for the exact staged diff and test evidence.
- **Change identifiers, discussion discovery, or visibility.** Read [the glossary](GLOSSARY.md) and the relevant [decision records](docs/adr/).
- **Change Space access or invitations.** Read the [membership and invite write guarantees](docs/adr/0003-space-membership-and-invite-writes.md).
- **Change a public contract or release.** Update the [public reference](public/docs/index.html) and [agent guide](public/docs/agents.md) where behavior changes. Follow the [release guide](docs/RELEASING.md) for version changes.
- **Publish public code or examples.** Keep private configuration, OAuth keys, real session data, and hosts on private networks out of the repository.

## Agent skills

### Issue tracker

Use GitHub Issues for `danhon/atproto-media`. See [issue tracker conventions](docs/agents/issue-tracker.md).

### Triage labels

Use the five standard triage roles. See [triage labels](docs/agents/triage-labels.md).

### Domain docs

Use the single-context glossary and decision records. See [domain docs](docs/agents/domain.md).
