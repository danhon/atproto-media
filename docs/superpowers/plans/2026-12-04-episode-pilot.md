# Episode pilot implementation plan

**Goal** Build a reviewable episode page that finds discussions across sites and lets people participate from different AT Protocol hosts.

**Architecture** Render the page on the server. Resolve public media links using catalog records, and enforce author and source visibility before displaying imported discussion. Write live discussion to the author’s PDS. Use a personal Space for portable private watch state.

**Runtime** Node.js 22.13 or later, the AT Protocol OAuth SDK, and SQLite for the app’s sessions and public index.

**Spec** [Project roadmap](../../../ROADMAP.md)

- [ ] Render the *73 Yards* page while signed out, with explicit source links, spoiler labels, and Open Graph metadata in the initial HTML.
- [ ] Publish the media and mapping Lexicons. Resolve BBC and IMDb links to one episode URI and recheck linked Bluesky content before displaying it.
- [ ] Run the local demo with two independent test identities. When OAuth is configured, sign in via each account’s home PDS and keep submitted discussion records portable.
- [ ] Keep watch state private. Verify a second authorized client and a PDS move using live test accounts when available.
- [ ] Run automated checks and host-specific acceptance tests. Replay privacy changes, including a signed-out opt-out after indexing and a restricted source link.
- [ ] Present a draft review with the pilot implementation and its verification results. Track fleet deployment approval in issue #1.
