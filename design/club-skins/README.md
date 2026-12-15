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

Both prototypes can import the URL vocabulary and link builder from [contract.mjs](contract.mjs), the reference rendering from [render.mjs](render.mjs) and the local assets. Keep the selection, content, view and access state fixed when comparing approaches. Supply the same [failure samples](checks/samples.mjs) to each prototype’s policy and report any approximation. A passing run against this reference demonstrates the test setup. Each prototype still needs its own isolation evidence.
