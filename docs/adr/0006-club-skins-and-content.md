# Club skins share a versioned styling interface

A host can invest hours in a design that spans the whole club. TV Club will document and version the styling hooks for each view, including the hooks used by its default skin. Test those hooks in CI. The UX team can change internal markup freely, but retiring a hook used by a published skin requires a compatibility fix or migration.

Club content survives a change of skin. The member’s language determines app wording. A host’s letter, section names and members’ posts keep their original languages. TV Club owns functional commands and accessible labels. If a host calls Episodes “Transmissions”, show both “Transmissions” and the localized name for Episodes in navigation. Include both visible terms in the accessible name. Editorial headings can stand alone.

Security and trusted controls take priority, followed by member accessibility preferences, the host’s design and the defaults. TV Club retains identity, sign-in, access, spoiler decisions, posting, moderation and the switch to standard appearance. Private club invitations and sign-in use standard styling until the app confirms access.

On first authorized entry, including a direct reply link, show the host’s skin. A member who switches to standard appearance keeps that choice on this device for this club across visits and host redesigns. Returning to the host’s design uses the current skin. Other accounts and clubs keep their own choices. Cross-device synchronization can wait.

The web alpha can open with trusted skins using this interface. Enabling host-written CSS needs a separate [isolation decision](https://github.com/danhon/atproto-media/issues/109) and [acceptance review](https://github.com/danhon/atproto-media/issues/113). This lets hosts choose a distinctive design while the two rendering approaches are evaluated.

[Glossary](../../GLOSSARY.md#discussion) · [Launch criteria](../../ROADMAP.md#club-themes) · [Application copy](../research/localization.md)
