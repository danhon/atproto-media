# Compare TV Club skins locally

Use Node 22 and the project’s development dependencies. From the repository root, run `npm ci` once, then

```sh
npm run dev:skins
```

Open the printed loopback address. The gallery serves seven [fansite designs](designs.md) and standard appearance from the same templates. All content and artwork are bundled. There is no live account, PDS, remote image service or production configuration involved. Stop with Ctrl+C. Restart after changing files.

## A five-minute review

1. Open **Two clubs called Friday Night** and follow Rae’s and Jo’s reply links. Compare the two layouts and the app’s host indicator. Use **Home** to compare the same cover, welcome message and schedule.
2. Follow **Reply #2**. Switch to **Standard appearance** and back. Check that the post, author, host and target stay the same. This local demonstration keeps the override in the URL. It does not implement account preferences.
3. Go back to **All skins**. Under **Choose a view**, select a design, **reply** and **spoiler**. Choose **Continue to Reply #2**. Repeat with **guest**, **unauthorized** and **revoked**. These are simulated responses selected by URL. Changing state does not grant real access.
4. Compare **preview** with **published**. Pick a missing stylesheet and check that the page remains readable. The reference server deliberately selects standard appearance for every failure scenario. Only the missing and malformed sheet examples also load a test resource.

The seven studies are inputs to [both CSS prototypes](https://github.com/danhon/atproto-media/issues/100). For [opening](https://github.com/danhon/atproto-media/issues/118), compare on phones and select two to five trusted fansites in addition to standard appearance. This gallery never accepts CSS from a visitor.

## Reproduce a comparison

```sh
npx playwright install chromium webkit
npm run test:skins
npm run test:skins -- --screenshots
```

The optional capture run writes one PNG per published member view, design, engine and width to a fresh temporary directory printed at startup. Compare matching filenames across runs. Use synthetic fixtures only. The [browser check guide](checks/README.md) explains the controls, failure cases, renderer adapters and manual checks.

## Compare the two CSS prototypes

Run one server per terminal. Each prints a separate loopback URL. Stop each with Ctrl+C.

| Study | Command | What to compare |
| --- | --- | --- |
| Reference | `npm run dev:skins` | Original layout, links and reading order |
| [Sandbox](sandbox/README.md) | `node design/club-skins/sandbox/server.mjs` | Navigation and reply handoff between the app and the isolated reading pane |
| [Parsed CSS](parsed/README.md) | `node design/club-skins/parsed/server.mjs` | Which layout and decoration survive CSS validation and scoping |

Open **Portside** on all three. Follow the same direct reply, open the composer, switch to standard appearance and check which post and club you see. Repeat with the other six fansites. The servers share [URL inputs](contract.mjs), so you can copy the path, query and fragment between them. The trusted controls can differ between prototypes.

To repeat the browser checks, run each command separately. Add `--screenshots` to compare the same member views against the reference.

```sh
npm run test:skins -- --adapter ./design/club-skins/sandbox/server.mjs
npm run test:skins -- --adapter ./design/club-skins/parsed/server.mjs
```

Both use the [fictional content](render.mjs) and [failure samples](checks/samples.mjs). The studies document their own limits. A passing run cannot establish safety for arbitrary host CSS. The [architecture decision](https://github.com/danhon/atproto-media/issues/109) remains open. Neither prototype runs in live clubs.
