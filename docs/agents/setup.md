# Set up a development environment

Run from the repository root. Follow the host's instructions for resource limits and test runners. Use the existing checkout when one is provided. For a new clone, see [Run locally](../../README.md#run-locally).

## Prepare the checkout

1. Run `hostname`, `git status --short --branch`, `node --version` and `npm --version`. Preserve existing changes. Use the Node.js line in [`.nvmrc`](../../.nvmrc), currently 22, with at least 22.19 for the locked dependencies. With nvm, run `nvm install` in the checkout. If a non-interactive shell cannot find nvm, source its installed `nvm.sh` first.
2. On a fresh checkout or after a lockfile change, run `npm ci` with development dependencies enabled. It replaces `node_modules`. In a shared checkout with dependencies already installed, check `npm ls --depth=0` before reinstalling. Resolve missing or invalid dependencies before continuing.
3. Run `npm run docs:build`, then `node --test test/view.test.mjs`. Expect a successful build and zero failures. This is enough setup for a focused test. The full suite and the dev server each build the guides automatically.

Use npm directly. Node supplies SQLite. Leave `.env` and deployment credentials alone. The optional [Makefile](../../Makefile) maps `make test` to `npm test` and `make run` to Docker Compose, which defaults to documentation only.

## Check both sites

Start `npm run dev` in a terminal you control. Wait for the URLs. If port 3000 is busy, stop your attempt and run `npm run dev -- 3100`. Use the chosen port in the check below. A SQLite experimental warning on Node 22 is expected.

In a second terminal, check the two homepages and a generated guide. Health alone can also succeed in documentation-only mode.

```sh
node --input-type=module - 3000 <<'JS'
import assert from 'node:assert/strict';
const port = process.argv[2];
const media = 'http://127.0.0.1:' + port;
const club = 'http://localhost:' + port;
for (const [url, marker] of [
  [media + '/', 'Media Discussions'],
  [club + '/', '<title>TV Club</title>'],
  [media + '/docs/club', 'Neuromancer TV Club'],
]) {
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(5000) });
  assert.equal(response.status, 200, url);
  assert.ok((await response.text()).includes(marker), url);
  console.log('OK', url);
}
JS
```

Expect three `OK` lines. Keep the two hostnames distinct because the server routes by hostname. If both show Media Discussions, check that you started `npm run dev`. The demo keeps state in `.data/demo.sqlite`. Use fresh fictional handles for repeat checks. See [editing and refreshing changes](../../CONTRIBUTING.md#make-a-local-change).

## Rehearse club membership

Run `npm run dev:club` independently. Open its printed `/clubs/start` URL and follow the [two-account walkthrough](../../CONTRIBUTING.md#try-a-club-with-fictional-accounts). Success means Sam can reply to Kai's thread and Kai sees the reply after refreshing. This uses simulated OAuth and Spaces. Restarting clears the rehearsal and assigns a new port.

## Verify and finish

- **Full checks.** Use Python 3 on macOS or Linux and run the [Node and Python suites](../../CONTRIBUTING.md#test-a-change). Missing `python3` skips conformance checks. The suites start their own servers.
- **Club UI or sign-in.** Install the project's Chromium build and run the [browser rehearsal](../PILOT.md#browser-rehearsal).
- **Staged review.** The [maintainer review command](../PILOT.md#review-staged-changes) also requires Bash and an authenticated Codex CLI.
- **Cleanup.** Stop servers you started with Ctrl+C. Run `git status --short` and compare with the initial state. Report the commands run, failures and skipped checks. Keep local databases, credentials and generated HTML out of commits.
