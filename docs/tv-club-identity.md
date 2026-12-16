# TV Club identity for the web rehearsal

Use **TV Club** for the app, **Friday Night** for the host’s club and *Neuromancer* for the show. A member can belong to two clubs called Friday Night. Keep the host or short identifier visible in the discussion even in standard appearance.

| Surface | What the visitor sees |
| --- | --- |
| [Homepage](https://tvclub.verylittlegravitas.com/) | The lime television and the words **TV Club** link home. “Watch together. Talk after.” introduces the app. The premiere card names the show. |
| Shared link | The site preview uses **TV Club** and the app icon. An unlisted invitation leads with the club name and welcome message. Treat the preview as public and potentially permanent. Private links show a generic page without club details. |
| Home Screen | Use the [television icon](../public/tvclub/v1/icon-192.png) with the **TV Club** label. The icon stays the same across shows and host designs. Keep its [attribution](../public/tvclub/v1/icon-license.txt). |

## Reading and interaction

Use the [shared system type](../public/patterns.css) and [homepage colors](../public/tvclub-home.css). Use off-white text `#f1f5ec` on dark green `#111512`, lime `#c4ef96` for emphasis and dark text on lime buttons. Preserve the visible focus ring. Let navigation wrap at narrow widths. The wordmark is live text, so the adjacent icon has empty alt text.

Use an action and explain the result. **Join the host waitlist** needs only an email. **Start a Neuromancer club** leads to host setup. For an invitation, tell people which account to use and how to contact their host. Keep **Page unavailable** neutral. Never confirm a private club exists to someone without access.

At the [phone rehearsal](https://github.com/danhon/atproto-media/issues/59), check the icon among other apps, the name at large text sizes and a shared link in Messages. Follow that link with VoiceOver. Repeat on the [production walkthrough](https://github.com/danhon/atproto-media/issues/61).
