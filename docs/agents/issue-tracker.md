# GitHub Issues

Track issues and specs in [`danhon/atproto-media`](https://github.com/danhon/atproto-media/issues). Confirm the target from `git remote -v` or use `--repo danhon/atproto-media` explicitly. Use the authenticated GitHub connector when the CLI identity only has read access.

- **Read.** Use `gh issue view NUMBER --json number,title,body,labels,comments` and `gh issue list --state open`, or the equivalent connector operations.
- **Create.** Check for an existing issue. Use `gh issue create --title TITLE --body-file FILE`. Describe the outcome and verifiable acceptance criteria.
- **Group.** Use GitHub milestones for releases and native sub-issues for a feature’s tasks. The [episode pilot](https://github.com/danhon/atproto-media/issues/2) is the first example. Fall back to `Part of #NUMBER` in each child and a checklist in the parent when sub-issues are unavailable.
- **Record blockers.** Use native issue dependencies where available. Otherwise start the issue body with `Blocked by #NUMBER` and link each blocker.
- **Resolve.** Record evidence before closing an issue. Keep separate live checks open when a local test passes.

**PRs as a request surface: no.** Review pull requests in their existing threads. Use issues for incoming work and triage.
