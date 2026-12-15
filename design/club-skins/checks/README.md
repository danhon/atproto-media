# Compare club skin renderers

Run from the repository root after installing development dependencies. Only use synthetic accounts and trusted local test modules. The suite launches its own loopback fixture and shuts it down on exit. It never needs a live account, a PDS or a deployment URL.

```sh
npx playwright install chromium webkit
npm run test:skins
npm run test:skins -- --engine webkit --skin orbit
npm run test:skins -- --smoke
npm run --silent test:skins -- --json
```

Each engine visits 1280 × 840 and 360 × 780 viewports with reduced motion. By default all seven fansites and the standard design run through all seven published views and a preview reply. The reply checks follow the fragment, compare real Tab traversal to control order, double the app and club font sizes, verify that the post text doubled and check for obscured controls and horizontal overflow.

The two “Friday Night” clubs keep their cover, title and posts constant. The checks open both reply links and toggle standard appearance and back. Both preview and published modes also run a representative design through guest, unauthorized, member, spoiler and revoked states, reload the revoked view, and exercise every failure scenario plus recovery. By default this uses Orbital 9 to include the star tile. `--skin` selects both the design to visit and the one used for these additional cases. `--smoke` limits the multi-view comparison to standard and Orbital 9. Both options retain the two-club checks.

Failures exit nonzero and identify the engine, width, skin, view, state, mode, scenario and failure category. `--json` emits one JSON object per visit, with an empty `problems` array on success. To reproduce a failure, use the reported `--engine` and `--skin` and the same adapter. For a two-club failure use the default run.

## Add an adapter

Point the runner at the [reference server](../server.mjs) or substitute another local module for the sandbox, parsed stylesheet or production-equivalent fixture.

```sh
npm run test:skins -- --adapter ./design/club-skins/server.mjs
```

1. Export an async `startFixture({ samples })` returning `{ origin, close }`. Bind only to `127.0.0.1` on an ephemeral port. Return a plain HTTP origin and an awaitable shutdown function. Adapters run as local Node code.
2. Use [the shared URL inputs](../contract.mjs) and [fictional content](../render.mjs). Preserve the view and effective skin attributes, trusted `data-control` markers and `#message-2` destination. The reset link toggles the reader override, clears the failure scenario and preserves the club, view and target. Keep controls in the outer page. Use `[data-club]` for the presentation, either directly or on one `<iframe data-club sandbox srcdoc="…">` with no sandbox permissions. A frame adapter must land the inner reply in view and preserve the outer URL fragment. Playwright inspects each document separately.
3. For a failure case, feed the matching [synthetic sample](samples.mjs) through the renderer's actual policy. Use the CSS of that case as a substitute for the requested skin. The safety expectation in these cases is standard appearance with working controls. Serve a 404 for `missing.css` and the malformed rule for `invalid.css`. The bundled reference server has no host CSS processing. It selects the safe fallback in advance and exercises those two HTTP responses. That demonstrates the expected result, without testing CSS sanitization.
4. Serve the same local assets at the paths in [the request checks](network.mjs). The suite observes browser requests and rejects unknown URLs, redirects, non-GET methods and WebSockets. Service workers are disabled. A negative control intentionally obscures and relabels a synthetic reset button, creates an oversized layout, requests a disallowed local image and exposes a synthetic reply to a guest inside a sandboxed frame. Each engine must report those failures internally before the comparison proceeds.

The runner looks for text from each fictional post and protected discussion details in the response and rendered pages. A second control places a reply inside a partially visible frame, then moves the frame onscreen. The reply must be visible through the outer viewport before the check passes.

## Remaining acceptance work

These observations cover the synthetic routes. Revocation is modeled by changing state and reloading. The oversized panel is a layout check. Verify real membership and cache invalidation, private-asset authorization and rendering budgets independently. Review visual fidelity and misleading UI by eye. WebKit at a phone width cannot establish Safari or Home Screen behavior on hardware. Repeat with a physical iPhone for pinch zoom, touch targets, scrolling, sign-in return, standard appearance persistence and VoiceOver reading order. Also check a desktop screen reader and native browser zoom.
