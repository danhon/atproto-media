# Neuromancer club skin studies

Run `npm run dev:skins` from the repository root. Open the printed address and choose a design. Try the club menu, open **Reply #2**, switch to **Standard appearance**, then return to the club design. All names, editorial copy and posts are fictional. Sign-in and spoiler links simulate another state. The composer sends nothing.

## What changes

Each [original study](https://github.com/danhon/atproto-media/issues/100#issuecomment-7748185269) combines a stylesheet, local artwork and an entry in [render.mjs](render.mjs). The home page leads to separate reading views. Compare the layouts with the same text and image using **Two clubs called Friday Night**. Rae and Jo use the same Night Shift cover, letter, navigation, members and posts. Only the stylesheet changes the presentation. The trusted host indicator and fixture URLs distinguish the clubs independently.

| Design | CSS | Artwork and host content |
| --- | --- | --- |
| [Night Shift](assets/dialup.css) | Terminal grid, scan lines, text shadows and numbered menu links | [Skyline](assets/dialup.svg), connection stamp and message of the day |
| [Dead Channel](assets/cutup.css) | Halftone dots, rotated panels and clipped paper edges | [Eye print](assets/cutup.svg), issue stamp and editorial |
| [Orbital 9](assets/orbit.css) | Tiled sky, rainbow rules, glow and bevels | [Planet](assets/orbit.svg), [repeating stars](assets/stars.svg), updates and mock hit count |
| [ClubWare](assets/desk.css) | Raised window frames, inset panes and shortcut icons | [Desktop](assets/desk.svg), Readme and status text |
| [Phase 01](assets/liquid.css) | Layered gradients, curved panels and decorative equalizer | [Headphones](assets/liquid.svg), track caption and liner notes |
| [Portside](assets/block.css) | Three columns, offset shadows and outlined type | [City](assets/block.svg), map caption and town notice |
| [Glass Garden](assets/iris.css) | Cropped banner, overlapping title, flowers and drop cap | [Portrait](assets/iris.svg), art credit, mood and diary |
| [Standard](assets/standard.css) | Reading layout with restrained type and borders | Keeps the selected club’s material. The standalone example uses Night Shift content. |

The decorative counters, music player and desktop are static. Real counters, playback, movable windows and clickable map locations would need application features.

## Styling hooks for the fixture

Both prototypes should take the [same selections](contract.mjs) and use the same semantic markup for each view. Apply the selected stylesheet alongside [club.css](assets/club.css). Compare the result with the reference renderer for the same input. Keep the [styling interface decision](../../docs/adr/0006-club-skins-and-content.md) in mind when proposing production hooks.

| Within `[data-club]` | Purpose |
| --- | --- |
| `main.home`, `main.reading` | Landing grid or single reading column |
| `header`, `.stamp`, `h1` | Masthead with optional strapline and club name |
| `.menu`, `[aria-current]` | Navigation with app-provided destinations and current view |
| `figure`, `figcaption` | Optional host artwork, description and caption |
| `.letter`, `.signed`, `.badges`, `footer` | Welcome message, byline, badges and signature |
| `#schedule`, `#episode`, `#threads` | Season dates, episode topic and thread list |
| `#thread`, `article`, `.author`, `article:target` | Discussion, posts, displayed author and linked reply |
| `#member` | In-club member profile |

The fixture populates all editorial slots on home. In the other views only the masthead, navigation, selected content and footer remain. The reply URL targets `#message-2` in the same conversation.

The app owns `[data-control]` elements outside the presentation, including identity, access, sign-in, spoiler decisions, recovery, reply and reporting. The server omits protected posts from guest and gated views. The reference renderer loads only bundled, trusted styles and simulates access with URL selections. This separation documents the intended boundary. Both prototypes still need independent isolation tests before accepting host styles.
