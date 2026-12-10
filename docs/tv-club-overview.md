# TV Club

## In the Neuromancer pilot

- **Watch on your own time.** TV Club works like a book club for a small, invited group of people who know one another. The calendar follows the show's release dates, and members come back to talk after watching. Even episodes released on the same day get separate discussions. [Club guide](../public/docs/club.md)
- **Catch up without jumping ahead.** An episode topic can spoil that episode and earlier ones. Keep novel spoilers out, and keep the pre-premiere topics spoiler-free. The club marks these boundaries and members follow them. Every authorized reader can open every topic in the Space. [Club guide](../public/docs/club.md)
- **Start a thread or reply to a message.** Members can browse an episode by recent replies or oldest threads. Earlier posts remain reachable within the same episode topic. [Club guide](../public/docs/club.md)
- **Share the schedule, talk with the group.** Anyone with the club link can browse the release calendar, topic titles, and viewing links. Invited members can sign in to read and post messages. The public episode catalog and its links to public Bluesky discussions are separate from the private club conversations. [Club guide](../public/docs/club.md) · [Episode directory guide](PILOT.md)

## What AT Protocol Spaces adds

- **Bring an account you already use.** Sign in with an AT Protocol account, such as your Bluesky account, if its account server supports Spaces. The invitation is tied to your portable account identity, which you can keep if you move to another provider. [Club guide](../public/docs/club.md) · [Account migration guide](https://atproto.com/guides/account-migration)
- **Your posts live with your account.** Each message is stored in your own private repository for the club Space, on your account server. The club app assembles the conversation from the members' repositories. Space records stay off the public AT Protocol feed. [Spaces data guide](https://atproto.com/guides/spaces-data) · [Space sync guide](https://atproto.com/guides/space-sync)
- **The host controls who gets in.** The host's account server decides who can read the Space and whose posts count as part of it. Authors write through their own account servers. You can authorize another compatible app to read the same Space, or to post as you if you have write access. Each app decides how to display the conversation and apply its own rules. [Spaces guide](https://atproto.com/guides/spaces) · [Spaces data guide](https://atproto.com/guides/spaces-data#app-permissions)
- **The host can remove access.** A departing member can ask the host to remove them. The TV Club app rechecks membership on each request. Another app may still have a valid short-lived credential, and readers can keep copies they already received. Messages use access controls and are stored without end-to-end encryption. [Invite and revoke test](https://github.com/danhon/atproto-media/issues/33#issuecomment-7445276888) · [Credential expiry](https://github.com/bluesky-social/proposals/blob/main/0016-permissioned-data/README.md#credential-expiration-and-revocation) · [Spaces guide](https://atproto.com/guides/spaces)

## In development

- **Co-hosting, private reports, voting, and opt-in flair** are planned. The design stores reports and individual ballots in the club app with their own access controls. A named reviewer would see who reported a post. The voting sketch explores a shared helpfulness badge while keeping individual ballots out of the discussion. Flair is an optional label a member chooses, such as “First-time viewer.” [Co-host and reporting design](tv-club-reporting-and-hosts.md) · [Discussion design](tv-club-threaded-discussions.md) · [Flair proposal](https://github.com/danhon/atproto-media/issues/43)
