# Neuromancer TV Club

[Quick guide for alpha testers](/docs/alpha)

TV Club has its own sign-in. If a host invited you, open their link directly. You can skip the host waitlist and the Media Discussions proof of concept.

Want to host? When the waitlist opens, choose **Join the host waitlist** on the [TV Club homepage](https://tvclub.verylittlegravitas.com/). Enter just your email address. TV Club uses it only to contact you about hosting. You’ll see a receipt even if you submit twice. You can request a place without an account. Hosting still requires approval.

To leave the waitlist, email the address on the form or receipt from the address you used to join. When requests are paused, choose **Leave the host waitlist** on the homepage. Once the operator removes your address, repeat submissions are ignored until 90 days after you first joined. Your club memberships stay the same.

The club follows Apple’s announced release calendar. Two episodes are scheduled for January 22, 2027, followed by one each Friday through March 19. Fans watch when it suits them. Each episode has its own availability event and calendar entry. The calendar records release days without prescribing a meeting time. Apple’s show page is the viewing destination. [Club schedule](/clubs/neuromancer) · [Episode event and app guide](/docs/events.md) · [Apple’s release announcement](https://www.apple.com/tv-pr/news/2026/07/apple-tvs-highly-anticipated-cyberpunk-series-neuromancer-hacks-into-san-diego-comic-con-with-first-ever-teaser/)

Share the [public episode page](/docs/episode-urls#public-launch-links) when you want to tell anyone what’s airing. In **My clubs**, check who can see each club page. Discussions in both kinds of club are for members only.

- Hosts can choose **Manage club**, then **Share club link**. Invite people separately before sending the link.
- For a post or reply, choose **Share message**. Check what a signed-out visitor or link preview can show, then copy the permanent link. Even a private link can reveal the topic in its address. Recipients need to sign in with an invited account to read the conversation.

## Joining and catching up

1. Open the link from your host. For an invited-members-only club, sign in with the invited account to see the schedule. For a public schedule, you can see the topics, open Apple TV and download the calendar while signed out.
2. Give the host your Atmosphere account handle so they can invite you to the Space. Use **Sign in** from the invitation with that account. If you already signed in to TV Club, choose **Allow club access** when that club first needs authorization. Your account provider needs to support Spaces. Apple TV access is separate.
3. Pick the discussion for the episode you’ve watched. Episodes 1 and 2 have separate topics even though they arrive together. If you see **Read-only access**, you can follow the conversation and ask the host for permission to post. Otherwise, start a thread or reply to a specific message. Browse by **Recent replies** or **Oldest threads** and use the page links to catch up. The topic and each composer remind you to keep spoilers to that episode and earlier ones, and to keep book spoilers out.

Before the premiere, start with [Introductions](/clubs/neuromancer/kickoff), [Teaser impressions](/clubs/neuromancer/teaser), and [Expectations](/clubs/neuromancer/expectations). Start a thread, reply to someone or share a link to a specific reply. Keep spoilers for the novel and episodes out of all three. You can read older standalone posts under **Earlier messages**. Start a new thread to discuss one. Your host controls who can read and post.

If part of a conversation is missing, TV Club keeps the messages it could verify. Try again later to load more. If TV Club confirms that your provider lacks Spaces support, ask your host about joining with another account.

The club works asynchronously. The main page highlights the current scheduled release and keeps earlier discussions reachable from the calendar. A member can use another compatible client after authorizing it to read the same Space. Spoiler boundaries are an app convention within the membership boundary. Any invited reader with the right scope can access the club's Space records. [Spaces model](https://atproto.com/guides/spaces)

TV Club remembers your Atmosphere account across clubs in the same browser. You can host one club and join another as a member. If you need the account your host invited, open **Account** and sign out, then return to the invitation and sign in with that account. When you open a thread before signing in, TV Club returns you to that thread after authorization.

### Create an Atmosphere account from an invitation

Private links may show **Page unavailable** until you have access. This same screen appears for unknown clubs. You can still sign in or, when enabled, create an account.

When your invitation offers **Create an Atmosphere account**, choose it to sign up with Bluesky. Bluesky handles your email, password, and account recovery. Finish signup in the same browser. TV Club returns you to the club, thread, or reply you opened.

If signup expires after you create an account, choose **Sign in** on the retry page and enter your new handle. The retry keeps your original invitation.

If Ren sent Alex a link to a reply, Alex can create an account and return to that reply’s page. Alex copies the handle or, on a private link, the stable account identifier (**Copy DID**) and sends it to Ren privately. Once Ren invites that account, Alex reopens the same link and chooses **Allow club access**. The host’s invitation and the member’s Space authorization are both required to read the discussion. [Hosted account signup](https://atproto.com/blog/network-account-management)

Open **My clubs** from the top menu to see clubs you host and clubs you’ve opened with current member access. If you have a recent visit, choose **Return to last club**. Use **Manage club** next to a club you host. To add an invited club, open its invitation link and authorize access. My clubs is private to your signed-in account and requires a connection.

### Private club links

Choose **Invited members only** during setup to keep the page private from the start. For an existing hosted rehearsal club, open **Manage club**, then **Edit club page**, and set **Club visibility** to **Invited members only**. Authorize Space management again, invite people, and share the permanent link from **Manage club**. Links and previews shared before a visibility change can persist elsewhere.

A signed-out visitor or an account without a current invitation sees **Page unavailable**. An invited visitor can sign in with the account the host invited, choose **Allow club access**, and return to their original club, episode, or reply. A private landing page, calendar, and cover require club access. The public show release calendar is available separately.

## Add TV Club to your iPhone Home Screen

1. Open TV Club in Safari. [TV Club homepage](https://tvclub.verylittlegravitas.com/)
2. In Safari, choose **Share**, then **Add to Home Screen**. Turn on **Open as Web App** where Safari offers it, then tap **Add**.
3. Tap **TV Club** on your Home Screen to open the homepage. Sign in to return to the last club you visited. Invitation and discussion links go straight to the club or thread. If prompted, sign in with the Atmosphere account your host invited.

Discussions, invitations, and account changes require a connection. If you open TV Club offline, reconnect and retry to continue at the page you opened. [Safari Home Screen instructions](https://support.apple.com/guide/iphone/bookmark-a-website-iph42ab2f3a7/ios)

## Your club profile

Threads and replies show your display name and avatar from your club profile. Before you choose a club profile, the app can display your public Bluesky name and picture. Open **Edit club profile** and choose **Import from Bluesky** to review your name, bio, and avatar. Then save the details you want this club to see. You can keep the imported picture, upload a club-only photo, or use initials. To change your account-wide profile, use **Edit profile on Bluesky**. You can import the updated details later when you want them in a club.

TV Club stores club profile overrides and uploaded photos in the hosted app, keyed by your account and Space. The app checks the invitation-only policy and current read membership before it shows club-only details. If the profile check fails after discussion access is confirmed, a visible post can still show the author's public Bluesky details or their account identifier. Space posts use your AT Protocol identity and remain in your Space repository.

## Host setup

The operator configures `TV_CLUB_AUTHORITY_DID` with the DID of the host account. The original club uses Dan’s personal account, `danhon.com`. Sign in with that account, open **Manage club**, and allow Space management when prompted. Choose **Create or verify Space**. Once the Space is ready, find the guest’s account, choose **Invite member**, and choose **Share club link** to copy the link for them. Guests sign in with the account you invited. Use **Revoke access** on the same form to remove access. [Neuromancer TV Club](/clubs/neuromancer)

If a sign-in expires, return to the club page and start a fresh sign-in. Complete authorization in the browser that started it.

Discussion and club profile access require an active host authorization on each club origin that serves members. Signing out of the TV Club website ends your browser session. Club authorizations remain available to the app. If the host grant expires or is revoked at the account provider, open **Manage club** and authorize the Space again. The app pauses discussion reads and writes whenever it cannot confirm the invitation-only policy or the required access. The public schedule and calendar remain available.

The sign-in and member controls search public Bluesky accounts as you type a name or handle. Exact ATProto handles and DIDs also work. The club verifies a handle before using it to grant or revoke access.

### Invite several people

In **Manage club**, search for people and choose each matching account to add it to **Selected people**. You can also enter a full Atmosphere handle or DID and choose **Add account**. Open **Following** to browse or filter accounts that your signed-in account publicly follows on Bluesky. Choose people there to add them to the same selection. Public follows require no additional authorization.

To choose from a public Bluesky list or starter pack, paste its link under **Import from Bluesky**, preview the accounts, then choose individual accounts or **Select all eligible accounts**. Starter packs bring in recommended accounts. The preview skips restricted accounts and excludes moderation lists.

Review the selected accounts and remove anyone you do not want to invite. Choose **Invite _n_ people** to grant access to those accounts in this club. The review skips the host, duplicate accounts, and accounts with existing membership settings. Accounts whose reading access is disabled are marked so you can review them individually. After confirming, copy the club link and share it with the people you invited. If the Space could not confirm some additions, the remaining selection is available to retry. A list or starter pack is a one-time source for the selection. Later edits to that source leave the club’s access unchanged.

For a single invitation or to remove someone, use **Invite or revoke one account**. [Bluesky lists](https://github.com/bluesky-social/atproto/blob/main/lexicons/app/bsky/graph/getList.json) · [Bluesky starter packs](https://bsky.social/about/blog/06-26-2024-starter-packs)

**During rehearsal**, use fictional contributions. Revoking access does not delete posts from the author’s account server. Old messages can reappear if someone rejoins and posts again.

Check with two accounts on Spaces-capable PDSes. Confirm that the guest and a signed-in uninvited account have no club messages. Invite the second account, have it start a thread in Introductions and reply as the host. Verify that each account can open the other’s message using its direct link. Revoke access and retest from a new request. Keep the original public schedule readable throughout. [Moderating Spaces](https://atproto.com/guides/moderating-spaces)

### Start a rehearsal club

If you’ve been approved and need an account, choose **Start a Neuromancer club**. When **Create an Atmosphere account** is available for rehearsal, finish signup with Bluesky in the same browser. TV Club returns you to host setup. If your account still needs enrollment, send your new handle or DID privately to the TV Club operator who contacted you. Reopen setup once they confirm.

Club creation is open to enrolled rehearsal hosts. Choose **Start a Neuromancer club** on the TV Club site. When multiple hosts are enrolled, sign in with your Atmosphere account to open your setup. Check the account shown, allow Space setup, and enter a club name. If you signed in with the wrong account, open **Your TV Club account** and sign out. Choose the intended account to open its own setup.

Choose **Invited members only** to hide the club page or **Anyone with the link** to share its name, welcome message and schedule. Review the signed-out page and link preview. Private setup requires site sign-in support. Both choices keep the discussions invitation-only.

**Create club** creates and verifies a Space under your account. If creation is interrupted, return to **Start a Neuromancer club**. Once reserved, setup resumes with the same Space, name and visibility. You can edit the page after creation. If publication already succeeded, the link opens your club.

Alex and Ren can each create a club called *Friday Night Neuromancer*. Each invitation opens its host’s club, even after a rename in **Edit club page** or a change of Atmosphere handle. Open **Manage club**, invite the member’s account, and copy your club link. A member invited only by Ren can reply in Ren’s discussions. Opening Alex’s private thread requires a separate invitation. If Ren revokes access, the next request for Ren’s reply link requires an invitation again.

## Edit the club page

Open **Manage club** and select **Edit club page**. Set your **Club name**, **Club design** and **Welcome message**. Preview the changes, then choose **Publish changes**. Try **Orbital 9**, **Night Shift** or **Glass Garden**, or keep **Standard appearance**. The design follows the club from the schedule to individual replies. The link stays the same when you rename or restyle the club.

Anyone with an unlisted club’s link can see its design and public information. Private clubs show a generic page until access is confirmed. A welcome message grants no access. Discussion messages still require an invitation and current Space access.

As a member, choose **Standard appearance** to keep the same post or reply in a simpler layout. **Use club design** restores the host’s current choice. TV Club remembers this for your account and club in this browser when local storage is available. An installed Home Screen app can have a separate setting.

In **Club links**, enter a slug such as `neuromancer-watch` and choose **Add club link**. TV Club checks your current Atmosphere handle and adds a readable link like `/@danhon.com/neuromancer-watch`. If another club already uses the link, pick a different slug. You can add a link under a new handle later, and earlier links still lead to the same club. Keep using the permanent club link from the invitation form when inviting members. [Club addresses](/docs/episode-urls#proposed-club-addresses)

For a cover, upload a wide JPEG, PNG, or WebP up to 4 MB and describe it in the artwork field. Keep the name, welcome message and artwork spoiler-free. Select **Use a solid background** for a text-only preview.

The usual rehearsal stores covers in TV Club’s database. An unlisted club’s welcome message and cover can appear in public link previews. Choose a private club for members-only artwork.

If you see **Saved cover and sharing**, the PDS rehearsal is enabled. New uploads start members-only, even with **Anyone with the link**. You can also move an earlier saved image to your PDS. Only upload images suitable for all members. Replacing a cover stops TV Club serving the previous image, but earlier versions can remain readable to Space members on your PDS.

To share publicly, review the saved image and description below the editor. Publishing makes both available beyond the club link. Changing either requires new approval. Withdrawing or making the club private stops TV Club serving the public version immediately. If the PDS cannot confirm removal, reopen **Edit club page** to retry. People may keep earlier copies. [Neuromancer TV Club](/clubs/neuromancer)

## Candidate contracts

The public club route and calendar are separate from member data. The Space uses the `neuromancer` key in the `com.verylittlegravitas.media.clubspace` type. The configured host’s DID determines the Space address. For `danhon.com` that is `at:space/did:plc:okcllivvkleedwsmroggepzd/com.verylittlegravitas.media.clubspace/neuromancer`. The authority creates it with a `memberspace` policy and disables public reads, public writes, and publishing the member list. Each author writes `com.verylittlegravitas.media.clubpost` to their own repo in that Space. [Space schema](/docs/club/clubspace.json) · [Post schema](/docs/club/clubpost.json) · [Member cover](/docs/club/clubcover.json) · [Public cover](/docs/club/clubpubliccover.json)

Replies stay flat. **In reply to** can take you to an earlier page. If a linked reply is unavailable, **Retry** checks access again and requests the same thread and reply. Share links include both keys. A valid `message` selects the reply even if the page number is stale or a message fragment disagrees. A fragment alone scrolls only within the current page.

The web paths stay the same. For new threads and replies, use `clubpost.topic` values `kickoff-v2` for Introductions, `teaser-v2` for Teaser impressions and `expectations-v2` for Expectations. The web app shows the latest 50 standalone messages on each original key (`kickoff`, `teaser`, `expectations`) as read-only history. Clients reading only those keys miss new threads. Episode keys remain `episode-1` through `episode-10`. Episode topics use threads even when their release date is unknown. A date determines whether the episode appears in the release calendar.

On threaded keys, messages without `root` and `parent` are thread starters, including earlier episode posts. A starter may have a `subject`. A reply uses both fields with full Space record URIs in the same topic and Space. `root` identifies the starter and `parent` identifies the message it answers. The app derives private web link keys from the Space record URIs. [Post schema](/docs/club/clubpost.json)

TV Club pages through up to 150 writer entries and up to 200 records per writer, across all club topics, and retains up to 2,000 matching posts for the selected order or thread. The app keeps a private index of known thread starter addresses so an authorized reader can reopen a thread directly, even when a broad history scan omits it. Inside a thread it can look up a bounded set of missing reply targets. It indicates when a read hits its limits, times out, or cannot reach a writer’s repo. Only clubs with public schedules expose topics and release dates to guests. Thread details require current Space access.

TV Club can authenticate an account with the identity-only `atproto` OAuth scope at `/account/oauth-client-metadata.json`. Each club has its own OAuth client and asks for read and create permissions scoped to that authority, Space key, and post collection. TV Club can complete both steps together when someone follows a club link while signed out. **Manage club** requests create and update management permissions for the configured authority. Other apps can use the same Atmosphere DID and Space address with their own grants. [AT Protocol OAuth](https://atproto.com/specs/oauth#authorization-scopes) · [Spaces read/write API](https://atproto.com/guides/spaces-data) · [OAuth Space permissions](https://atproto.com/guides/permission-requests#space-permissions)

### Native episode replies

A signed-in native client checks its own write access immediately before creating a reply. Send a GET to `/xrpc/com.verylittlegravitas.media.getReplyAccess` on the TV Club host with a short-lived AT Protocol bearer service token for that method and the audience `did:web:tvclub.verylittlegravitas.com#tvclub`. The client also needs a collection-scoped OAuth create grant for this Space at the writer’s PDS. The query checks the host’s roster permission. A successful response identifies the viewer and Space and sets `canReply` to true. A 403 means the host denied access. On any other failure, keep the draft and retry the check. An episode reply carries the opening post URI in `root` and the selected message URI in `parent`.

Request the additional OAuth scope `rpc:com.verylittlegravitas.media.getReplyAccess?aud=did%3Aweb%3Atvclub.verylittlegravitas.com%23tvclub` when contributing. At the actor’s PDS call `com.atproto.server.getServiceAuth` with `aud` set to the audience above, `lxm` set to the query NSID, and `exp` set to 60 seconds from now in Unix seconds. The host accepts a token lifetime of up to 120 seconds. [Query Lexicon](/docs/club/getReplyAccess.json)
