# Set up a development environment

1. Run `hostname` and follow the host's resource and test instructions. Check `git status --short --branch` in the repository root. Preserve existing work.
2. Check `node --version` and `npm --version` against the [prerequisites](../../README.md#prerequisites). If a non-interactive shell cannot find nvm, source its installed `nvm.sh` first.
3. Run `npm ci` on a fresh clone or after a lockfile change. It replaces `node_modules`. In a shared checkout with dependencies present, check `npm ls --depth=0` before reinstalling. Include development dependencies.
4. For test-only work, go to [Test a change](../../CONTRIBUTING.md#test-a-change). For interactive sign-in or posting, follow the [fictional club walkthrough](../../CONTRIBUTING.md#try-a-club-with-fictional-accounts).

## Check both sites

Start `npm run dev`. Wait for the [local URLs](../../README.md#run-locally). In another terminal run this check, replacing 3000 with the chosen port. The health endpoint alone also passes in documentation-only mode.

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

Expect three `OK` lines. If both hosts show Media Discussions, check that you ran `npm run dev` and kept the hostnames distinct.

Stop servers you started with Ctrl+C. Compare `git status --short` with the initial state and report failed or skipped checks.
