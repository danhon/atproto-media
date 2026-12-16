# Opaque reading pane study

[Issue #107](https://github.com/danhon/atproto-media/issues/107) tests a split between the club’s reading surface and TV Club’s controls. This is a local demonstration using fictional data. It has no host editor, production routes or live accounts.

From the repo root, install the [gallery prerequisites](../README.md), then run

```sh
node design/club-skins/sandbox/server.mjs
```

Open the printed address and choose Portside’s **Open reply** link. Try **Read earlier post**, then **Reply**, Back, Forward and **Standard appearance**. Use the top menu to browse all seven views. Compare the two Friday Night clubs and try the guest, spoiler and revoked states in both preview and published modes. Stop the server with Ctrl+C.

Run both checks independently of that server.

```sh
npm run test:skins -- --adapter ./design/club-skins/sandbox/server.mjs --screenshots
node design/club-skins/sandbox/journey.mjs
```

## What crosses the boundary

1. A loopback-only server selects a fictional visit from the [shared contract](../contract.mjs). On each request it checks the current access decision before rendering. The journey test changes that decision after the reader opens the thread and before the reply request. Guest and spoiler views withhold private posts. Revoked readers receive no frame or cover. Query parameters simulate roles, so this server cannot protect real content.
2. The app renders the shared template. For an authorized skin, it moves navigation into the trusted page and gives an **empty-permission sandbox** a serialized reading fragment through `srcdoc`. The frame has an opaque origin, no same-origin access, scripts, forms, top navigation, application cookies supplied in markup, message bridge or live links. The gallery never accepts host HTML. Authorized readers can inspect all material sent to them, including collapsed posts.
3. A header CSP denies resources by default, permits the app’s hashed layout and explicit loopback stylesheet paths, and allows same-site frames. A second policy inside the frame permits only the base and selected sheets, embedded image data and Orbital 9’s exact star tile path when needed. Artwork comes from bundled SVGs embedded in the authorized response. This duplicates bytes but avoids handing the pane a reusable private cover URL. The bundled originals are public test assets. Production still needs private asset authorization and credential-free delivery on an isolated asset origin. Opaque origin alone does not guarantee cookie-free network requests.
4. No frame script can ask the parent to scroll or post. Direct entry keeps `#message-2` on the parent and starts the pane with the earlier post collapsed. Opening the trusted composer makes a fresh app request and focuses the textarea. The trusted strip identifies the selected author independently of the frame. Sending is disabled. Standard appearance uses the ordinary page, removing the extra scrolling surface.
5. The server accepts only the reviewed local bundles, comparing candidate bytes with the chosen bundle. Other CSS samples fall back to standard, with the missing and invalid resource requests exercised separately. The journey check independently substitutes a new local stylesheet in the browser. It changes the reading pane, attempts to style the app controls and requests an unrelated local image. The check requires visible controls, working recovery and no such image request. This distinguishes bundle approval from containment.

## What changes by design

The [shared suite](../checks/README.md) passed 440 cases in Chromium and WebKit at 360 and 1280 pixels. An earlier run lost the standard cover in all four combinations because the image policy excluded its path. The app now embeds the same authorized cover in both views. The fixture also has a regression test for retaining the chosen failure when following links before reset.

All seven lose the styled navigation links. The menu is always TV Club’s, and inline destinations become text. This makes the buttons reliable but introduces two scrolling contexts and an extra keyboard stop. Test touch scrolling, rotation, VoiceOver, switch control and focus restoration on devices before relying on this split.

The journey passed across all seven designs in both engines, including the separate Portside revocation and CSS substitution checks. The table gives the home HTML size in bytes including the embedded cover, and one cold-page navigation time in milliseconds at 360 px per engine (Chromium / WebKit). These are local observations with request interception and server-side JSDOM serialization. They include browser startup effects on the first page. Repeat on real hardware before setting budgets.

| Design | Bytes | Load ms | Visual tradeoff | Accessibility, safety and upkeep |
| --- | ---: | ---: | --- | --- |
| Night Shift | 7,829 | 445 / 140 | Neon terminal, skyline and scan lines stay inside the pane. The numbered menu moves out. | Check small monospaced text and scan-line contrast after changes. |
| Dead Channel | 7,119 | 304 / 166 | Paper edges and tilted panels stop at the pane boundary. | Recheck clipping and reading order when the paper layout changes. |
| Orbital 9 | 13,397 | 66 / 149 | Rainbow rules, neon and tiled stars survive. The menu loses its rainbow trim. | Keep the star resource separately allowed. Test text legibility over the tile. |
| ClubWare | 7,419 | 231 / 46 | Raised panes and desktop artwork survive inside the app frame. | Window-like decorations can resemble real controls. Keep the app menu visually distinct. |
| Phase 01 | 7,942 | 189 / 139 | The translucent player and curved panels stay. The pill navigation is gone. | Check that decorative player controls do not look actionable. |
| Portside | 8,637 | 173 / 116 | Pixel city and columns stay, with a gap where sidebar links once sat. | Revisit grid areas when removing navigation and check columns at narrow widths. |
| Glass Garden | 9,709 | 163 / 116 | Banner, flower artwork and editorial lettering stay inside the pane. | Check heading overlap at high zoom and the first visible line after resizing. |

## Decision limits

The pane can still misrepresent content and authors inside its rectangle. An empty sandbox does not limit CSS rendering cost or guarantee availability. The reader override is URL-local. Real revocation, back/forward cache eviction, durable preferences, posting checks, physical devices and assistive technology need separate tests. The app must recheck membership on every real write. Any move to support arbitrary styles would need resource budgets and independent policy review under [#109](https://github.com/danhon/atproto-media/issues/109).
