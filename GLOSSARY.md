# ATProto Media

**ATProto Media** provides the shared media records and services. **Media Discussions** is a proof of concept for finding public conversations across communities. **TV Club** is the app for watching and discussing a show with an invited group. [Project aims](public/docs/project-aims.md)

## Media

**Show**
A television work whose episodes can be grouped into seasons.

**Season**
A group of **Episodes** within a **Show**.

**Episode**
An individually referenceable installment of a **Show**. A release or airing is an event associated with the episode.

**Release event**
An occasion when an **Episode** becomes available to watch. A broadcast and a streaming premiere can be separate events for the same **Episode**.

**Catalog**
A publisher’s collection of media records and the relationships between them.

**Collection**
A curator’s grouping of media subjects or other collections, optionally in a defined order.

**Franchise**
A **Collection** for works released as part of a shared media property.

**Edition**
A distinguishable version of a work or installment, such as a restored cut or a deluxe album.

**Mapping claim**
A **Catalog** publisher’s assertion that an external identifier or URL refers to a particular media record.

**Numbering claim**
A **Catalog** publisher’s assertion about how a provider lists an **Episode** within a particular numbering scheme. The provider can list a special in a season without assigning an episode number.

**Credit**
A separate record in which a **Catalog** publisher attributes one job on a **Show**, **Season** or **Episode** to a person, group or organization.

## Discussion

**Atmosphere account**
An account on the AT Protocol network, such as a Bluesky account.

**Discussion**
A conversation about one or more media subjects. It may be hosted in this app or in another community.

**TV Club**
A group that watches a show together and discusses its episodes over time.

**Space**
An access-controlled place for sharing records. Each **TV Club** has its own **Space** for discussion, even when several clubs watch the same **Show**.

**Host**
The person who controls membership of a **TV Club** through its **Space**.

**Club skin**
The visual design of a **TV Club**, from its home page to an individual **Reply**. A club can change skins while keeping the same content.

**Club content**
The material a **Host** supplies to give a **TV Club** its identity, including its name, welcome message, artwork, badges and optional section names.

**Public rendition**
A copy of an unlisted **TV Club**’s current cover that the **Host** has explicitly approved for public sharing, including its exact image and alt text.

**Welcome message**
The **Host**’s introduction to a **TV Club**. Reading it grants no access to the club’s **Space**.
_Avoid_ — Invitation for this text.

**Standard appearance**
The default **Club skin** a member can choose for their own reading experience. It preserves the **Club content** and discussion.

**Invitation**
A **Host**’s grant of access to a particular **Atmosphere account**. Forwarding the club link leaves the invitation with the original account.

**Departure**
The end of a member’s participation in one **TV Club**, whether the member leaves or the **Host** removes them. A member’s **Departure** and confirmation that their contributions have been deleted are separate events.

**Private club access**
An **Atmosphere account**’s current permission to read private material in one **TV Club**, independent of permission to post. A member needs both a current **Invitation** and authorization for TV Club to read that **Space** on their behalf.

**Topic**
A place within one **TV Club** for **Threads** that share a purpose and a **Spoiler policy**. General and Episode 2 are examples.

**Post**
One contribution to a **Topic**, either an **Opening post** or a **Reply**.

**Opening post**
A standalone **Post** that starts a **Thread**, with or without a title.

**Thread**
An **Opening post** and all the **Replies** that follow from it within the same **Topic**. A thread can consist of the opening post alone.

**Reply**
A **Post** that answers one specific earlier **Post** in the same **Thread**. The post it answers is its parent, which can itself be a reply.

**Thread page**
The portion of a **Topic**’s thread list or an open **Thread** shown at one time. A **Reply** can link to a parent on a different page.

**Reply destination**
The particular **Reply** a reader wants to reach within a **Thread** in one **TV Club**. It stays the same when the reply moves to a different page.

**Branch**
A **Reply** and all the **Replies** descended from it within a **Thread**.

**Draft**
A member’s private, unpublished work on an **Opening post** or **Reply**.

**Linked quotation**
An attributed passage from another **Post** that retains a connection to its source. A **Post** can quote several sources while answering a single parent.

**Reading progress**
A member’s private record of which **Posts** they have read in a **Thread**. It is independent of their **Watch history**.

**Latest**
A member’s view of recent activity across the **Topics** of one **TV Club**, subject to their spoiler preferences.

**Directory entry**
A reference from a media page to a **Discussion** or to a specific contribution within it.

**Curator**
A person or community that selects which sources and **Directory entries** readers see in its view of a **Show**.

**Spoiler policy**
The parts of a work that a **Discussion** may reveal. In a **TV Club**, the host sets one policy for a **Topic** and all its **Posts**.

**Watch history**
A person’s private record of the media they have watched. A watch mark refers to an episode’s canonical AT URI and belongs to the viewer across clubs and apps.

**Episode rating**
A fan’s assessment of an episode on a star scale.

**Emoji reaction**
A fan’s expression about an episode using one emoji.
