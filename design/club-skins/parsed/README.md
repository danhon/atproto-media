# Parsed CSS study

Can seven distinct fansites share TV Club's document while the app retains control of access, identity and posting? In this [local prototype](https://github.com/danhon/atproto-media/issues/108), all seven original stylesheets compile without hand edits. The policy is deliberately small and tuned to those examples. This is an experiment with fictional content. Keep custom CSS disabled on live clubs.

## Try it

Use Node 22. Run `npm ci` once in the repository root. Then run

```sh
node design/club-skins/parsed/server.mjs
```

Open the printed loopback URL. Choose Portside, reply and spoiler. Continue to reply #2. Open **Reply**, press Tab and check that focus enters the message box. The link still points at the same post. The composer is inert. Switch to standard appearance or try the two Friday Night clubs. In preview mode, select the overlay example to see a rejection reason. Stop with Ctrl+C.

To reproduce the comparison, run

```sh
npx playwright install chromium webkit
node --test design/club-skins/parsed/policy.test.mjs
npm run test:skins -- --adapter ./design/club-skins/parsed/server.mjs --screenshots
node design/club-skins/parsed/compare.mjs
```

## What the compiler permits

1. [The server](server.mjs) reads the seven bundled designs at startup. Only generated CSS replaces those asset responses. If compilation fails, the server removes that asset and selects standard appearance. Preview shows a line number and a fixed explanation. Each synthetic failure sample goes through the same compiler. The shared server supplies the missing and malformed HTTP examples separately. The reference standard stylesheet stays app-owned.
2. [The compiler](policy.mjs) parses up to 8 KiB with CSS Tree and rejects the whole sheet on unsupported syntax. It rebuilds selector lists from known elements, IDs, classes, child and descendant combinators and a handful of pseudo-selectors. Each branch gets a scope on the app-rendered club root and edition. One document presents one club. There are no sibling combinators, arbitrary attributes, relational selectors, imports, nested rules or custom fonts. A single level of width media queries is allowed.
3. Values must pass a node and function allowlist and the parser's property grammar. The compiler bounds dimensions, repetitions and length, rejects escapes and limits the sheet to 300 declarations. The app consumes pixel width and gap variables on main. The compiler inlines previously declared color, shadow and gradient tokens and validates the resulting value. It rejects unknown variables, fallback chains and cycles. The only author-selected image is Orbital 9's approved local tile. The renderer supplies the actual cover.
4. The menu counter and a short list of decorative symbols can generate content. The compiler limits clipping to the host letter and decorative badge, rotation to single digits, translation to ClubWare's offset and absolute positioning to the art caption. An unstyled outer boundary contains layout, painting and counters. Host rules cannot select that boundary or the app bar, permission controls, spoiler gate, sign-in, composer or report controls. The document uses the reference script-free CSP. All links, text, attributes and destinations come from the app.

## Evidence

The [shared checks](../checks/README.md) passed 440 cases across Chromium and WebKit at 360 and 1280 pixels, including deliberate negative controls. Every design ran through all seven published member views and a preview reply. Orbital 9 also exercised preview and published access transitions and policy failures. The same-name control pair kept its content while switching styles. An accepted synthetic negative control produces an explicit comparison failure.

The table records the cost and tradeoffs of each design. Bytes are uncompressed source and generated CSS. Timing is a local observation. [The comparison](compare.mjs) measures Chromium navigation through two animation frames on fictional home and reply pages. Each width and renderer uses the median of six samples on the shared host. It also compares rounded descendant bounds with a one-pixel tolerance and tests the spoiler, composer focus and navigation journey. Scheduling, loading and layout all contribute to elapsed time.

All 14 journeys passed. Of 1,302 element boxes, none differed by more than one pixel. This comparison cannot detect paint differences such as shadows or contrast. The timing columns show reference → parsed milliseconds at each width. These six-sample medians are too noisy to rank the designs.

| Design | CSS bytes | 360 px | 1280 px | Preserved | Restrictions and review work |
| --- | --- | --- | --- | --- | --- |
| Night Shift | 1472 → 2154 | 78 → 110 | 55 → 63 | Scan lines, glow, grid and numbered links | One menu counter and decorative block. Check how screen readers announce generated numbering. |
| Dead Channel | 2051 → 2812 | 89 → 112 | 74 → 83 | Halftone, rotated panels and clipped paper | Limited rotation and clip targets. Inspect long text and focus outlines near clipped edges. |
| Orbital 9 | 1682 → 2455 | 86 → 76 | 91 → 98 | Star tile, gradient rule, typography and schedule grid | One fixture-approved tile. Private images would require authorization and revocation. Check contrast over art. |
| ClubWare | 2379 → 3945 | 62 → 63 | 69 → 80 | Bevels, offsets and decorative icons | Expanding shadow variables adds bytes. The simulated windows are static. Check keyboard order against the visual order. |
| Phase 01 | 2675 → 3543 | 79 → 75 | 63 → 84 | Gradient panels, wrapping flex navigation and clipped equalizer | A static decoration replaces any playback. Check button contrast and target sizes on phones. |
| Portside | 2238 → 3228 | 62 → 68 | 73 → 86 | Named grid, responsive columns, outlined type and badges | The compiler knows these grid areas and stroke property. New modules need a policy decision. Verify reading order across the columns. |
| Glass Garden | 2576 → 3579 | 53 → 63 | 63 → 85 | Caption, overlapping heading, flowers and drop cap | The caption has narrow positioning allowances. Check contact between long titles, artwork and captions at large type sizes. |

## Limits before considering host input

The fixture accepts no uploads or free-form input. URL states simulate permissions and revocation. Denied views withhold club content, but every fictional thumbnail is a public gallery resource. An actual app would need server-side checks for every private resource and action, cache invalidation and independent testing with two accounts. Edition scopes assume one presentation per document. Do not concatenate club sheets in a shared document.

Selector isolation and paint containment protect the app shell. They cannot guarantee readable or honest content inside the club. Color, grid order, overlap and clipping can still mislead, obscure attribution or hide a link. Verify contrast, actual zoom, assistive technology and physical phone behavior. The static size limits also cannot bound rendering time or memory for combinations of individually valid rules. Revisit parser and browser changes, recompile stored source on each policy change, and test both newly permitted and newly forbidden syntax before any broader use.
