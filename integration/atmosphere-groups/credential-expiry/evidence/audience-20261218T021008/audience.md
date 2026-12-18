| Section | Identity | Route | Client | Space | Result |
|---|---|---|---|---|---|
| 1 audience before import | Rowan (administrator, no club role) | address: getRecord at the author's PDS | fresh credential (delegation token, authorizeSpaceSync) | control | refused: authorizeSpaceSync 400 SpaceNotFound |
| 1 audience before import | Rowan (administrator, no club role) | index: listSpaceRecords at the host | fresh service auth | control | refused: 401 NotAuthorized |
| 1 audience before import | Kai (Organizer only) | address: getRecord at the author's PDS | fresh credential (delegation token, authorizeSpaceSync) | control | refused: authorizeSpaceSync 400 SpaceNotFound |
| 1 audience before import | Kai (Organizer only) | index: listSpaceRecords at the host | fresh service auth | control | refused: 401 NotAuthorized |
| 1 audience before import | Rae (Reader) | address: getRecord at the author's PDS | fresh credential (delegation token, authorizeSpaceSync) | control | exact Post |
| 1 audience before import | Rae (Reader) | index: listSpaceRecords at the host | fresh service auth | control | exact Post |
| 1 audience before import | Sam (Contributor) | address: getRecord at the author's PDS | fresh credential (delegation token, authorizeSpaceSync) | control | exact Post |
| 1 audience before import | Sam (Contributor) | index: listSpaceRecords at the host | fresh service auth | control | exact Post |
| 1 audience before import | Mo (member, individual grant) | address: getRecord at the author's PDS | fresh credential (delegation token, authorizeSpaceSync) | control | refused: authorizeSpaceSync 400 SpaceNotFound |
| 1 audience before import | Mo (member, individual grant) | index: listSpaceRecords at the host | fresh service auth | control | refused: 401 NotAuthorized |
| 1 audience before import | Uma (member, no grant) | address: getRecord at the author's PDS | fresh credential (delegation token, authorizeSpaceSync) | control | refused: authorizeSpaceSync 400 SpaceNotFound |
| 1 audience before import | Uma (member, no grant) | index: listSpaceRecords at the host | fresh service auth | control | refused: 401 NotAuthorized |
| 1 audience before import | Lee (member, individual grant) | address: getRecord at the author's PDS | fresh credential (delegation token, authorizeSpaceSync) | control | refused: authorizeSpaceSync 400 SpaceNotFound |
| 1 audience before import | Lee (member, individual grant) | index: listSpaceRecords at the host | fresh service auth | control | refused: 401 NotAuthorized |
| 1 audience before import | Oz (non-member, individual grant) | address: getRecord at the author's PDS | fresh credential (delegation token, authorizeSpaceSync) | control | refused: authorizeSpaceSync 400 SpaceNotFound |
| 1 audience before import | Oz (non-member, individual grant) | index: listSpaceRecords at the host | fresh service auth | control | refused: 401 NotAuthorized |
| 1 audience before import | Pax (non-member) | address: getRecord at the author's PDS | fresh credential (delegation token, authorizeSpaceSync) | control | refused: authorizeSpaceSync 400 SpaceNotFound |
| 1 audience before import | Pax (non-member) | index: listSpaceRecords at the host | fresh service auth | control | refused: 401 NotAuthorized |
| 1 audience before import | Rowan (administrator, no club role) | address: getRecord at the author's PDS | fresh credential (delegation token, authorizeSpaceSync) | imported | refused: authorizeSpaceSync 400 SpaceNotFound |
| 1 audience before import | Rowan (administrator, no club role) | index: listSpaceRecords at the host | fresh service auth | imported | refused: 401 NotAuthorized |
| 1 audience before import | Kai (Organizer only) | address: getRecord at the author's PDS | fresh credential (delegation token, authorizeSpaceSync) | imported | refused: authorizeSpaceSync 400 SpaceNotFound |
| 1 audience before import | Kai (Organizer only) | index: listSpaceRecords at the host | fresh service auth | imported | refused: 401 NotAuthorized |
| 1 audience before import | Rae (Reader) | address: getRecord at the author's PDS | fresh credential (delegation token, authorizeSpaceSync) | imported | exact Post |
| 1 audience before import | Rae (Reader) | index: listSpaceRecords at the host | fresh service auth | imported | exact Post |
| 1 audience before import | Sam (Contributor) | address: getRecord at the author's PDS | fresh credential (delegation token, authorizeSpaceSync) | imported | exact Post |
| 1 audience before import | Sam (Contributor) | index: listSpaceRecords at the host | fresh service auth | imported | exact Post |
| 1 audience before import | Mo (member, individual grant) | address: getRecord at the author's PDS | fresh credential (delegation token, authorizeSpaceSync) | imported | refused: authorizeSpaceSync 400 SpaceNotFound |
| 1 audience before import | Mo (member, individual grant) | index: listSpaceRecords at the host | fresh service auth | imported | refused: 401 NotAuthorized |
| 1 audience before import | Uma (member, no grant) | address: getRecord at the author's PDS | fresh credential (delegation token, authorizeSpaceSync) | imported | refused: authorizeSpaceSync 400 SpaceNotFound |
| 1 audience before import | Uma (member, no grant) | index: listSpaceRecords at the host | fresh service auth | imported | refused: 401 NotAuthorized |
| 1 audience before import | Lee (member, individual grant) | address: getRecord at the author's PDS | fresh credential (delegation token, authorizeSpaceSync) | imported | refused: authorizeSpaceSync 400 SpaceNotFound |
| 1 audience before import | Lee (member, individual grant) | index: listSpaceRecords at the host | fresh service auth | imported | refused: 401 NotAuthorized |
| 1 audience before import | Oz (non-member, individual grant) | address: getRecord at the author's PDS | fresh credential (delegation token, authorizeSpaceSync) | imported | refused: authorizeSpaceSync 400 SpaceNotFound |
| 1 audience before import | Oz (non-member, individual grant) | index: listSpaceRecords at the host | fresh service auth | imported | refused: 401 NotAuthorized |
| 1 audience before import | Pax (non-member) | address: getRecord at the author's PDS | fresh credential (delegation token, authorizeSpaceSync) | imported | refused: authorizeSpaceSync 400 SpaceNotFound |
| 1 audience before import | Pax (non-member) | index: listSpaceRecords at the host | fresh service auth | imported | refused: 401 NotAuthorized |
| 2 state shown before import | Rowan (administrator, no club role) | getSpace as the Group | group token | imported | policy roles ["x-reader:read","x-contributor:read:write","x-organizer"]; fields besides the policy: []; names any individual: false |
| 2 state shown before import | Rowan (administrator, no club role) | exportSpaceMeta as the Group | group token | imported | fingerprint 390f5b9923e0; individual entries: []; writers: [Group, Sam] |
| 2 state shown before import | Kai (Organizer only) | getSpace as the Group | group token | imported | refused: 403 NotAuthorized |
| 2 state shown before import | Kai (Organizer only) | exportSpaceMeta as the Group | group token | imported | refused: 403 NotAuthorized |
| 2 state shown before import | Rae (Reader) | getGroupAuth for the Space | group token | imported | refused: 403 Forbidden |
| 2 state shown before import | Uma (member, no grant) | getGroupAuth for the Space | group token | imported | refused: 403 Forbidden |
| 2 state shown before import | Rae (Reader) | approve a new app to act as the Group (read only; scope action=read) | browser approval at the Group host | imported | approved; token scope: atproto space:com.verylittlegravitas.media.clubspace?skey=imported&action=read; bound to Rae |
| 2 state shown before import | Rae (Reader) | getSpace as the Group | OAuth as the Group | imported | policy roles ["x-reader:read","x-contributor:read:write","x-organizer"]; fields besides the policy: []; names any individual: false |
| 2 state shown before import | Rae (Reader) | exportSpaceMeta as the Group | OAuth as the Group | imported | fingerprint 390f5b9923e0; individual entries: []; writers: [Group, Sam] |
| 2 state shown before import | Kai (Organizer only) | approve a new app to act as the Group (read only; scope action=read) | browser approval at the Group host | imported | approved; token scope: atproto; bound to Kai |
| 2 state shown before import | Kai (Organizer only) | getSpace as the Group | OAuth as the Group | imported | refused: 403 ScopeMissing |
| 2 state shown before import | Kai (Organizer only) | exportSpaceMeta as the Group | OAuth as the Group | imported | refused: 403 ScopeMissing |
| 3 import | Rowan (administrator, no club role) | getSpace as the Group | group token | imported | policy roles ["x-reader:read","x-contributor:read:write","x-organizer"]; fields besides the policy: []; names any individual: false |
| 3 import | Rowan (administrator, no club role) | exportSpaceMeta as the Group | group token | imported | fingerprint 390f5b9923e0; individual entries: []; writers: [Group, Sam] |
| 3 import | Kai (Organizer only) | importSpaceMeta as the Group (adds individual read for Mo, Oz, Lee) | group token | imported | refused: 403 ScopeMissing |
| 3 import | Rowan (administrator, no club role) | importSpaceMeta as the Group (adds individual read for Mo, Oz, Lee) | group token | imported | refused: 403 ScopeMissing |
| 3 import | Kai (Organizer only) | approve a new app to act as the Group (manage the Space; scope manage=create&manage=update) | browser approval at the Group host | imported | approved; token scope: atproto; bound to Kai |
| 3 import | Kai (Organizer only) | importSpaceMeta as the Group (adds individual read for Mo, Oz, Lee) | OAuth as the Group | imported | refused: 403 ScopeMissing |
| 3 import | Rowan (administrator, no club role) | approve a new app to act as the Group (manage the Space; scope manage=create&manage=update) | browser approval at the Group host | imported | approved; token scope: atproto space:com.verylittlegravitas.media.clubspace?skey=imported&manage=create&manage=update; bound to Rowan |
| 3 import | Rowan (administrator, no club role) | importSpaceMeta as the Group (adds individual read for Mo, Oz, Lee) | OAuth as the Group | imported | accepted |
| 4 audience after import | Rowan (administrator, no club role) | address: getRecord at the author's PDS | fresh credential (delegation token, authorizeSpaceSync) | control | refused: authorizeSpaceSync 400 SpaceNotFound |
| 4 audience after import | Rowan (administrator, no club role) | index: listSpaceRecords at the host | fresh service auth | control | refused: 401 NotAuthorized |
| 4 audience after import | Kai (Organizer only) | address: getRecord at the author's PDS | fresh credential (delegation token, authorizeSpaceSync) | control | refused: authorizeSpaceSync 400 SpaceNotFound |
| 4 audience after import | Kai (Organizer only) | index: listSpaceRecords at the host | fresh service auth | control | refused: 401 NotAuthorized |
| 4 audience after import | Rae (Reader) | address: getRecord at the author's PDS | fresh credential (delegation token, authorizeSpaceSync) | control | exact Post |
| 4 audience after import | Rae (Reader) | index: listSpaceRecords at the host | fresh service auth | control | exact Post |
| 4 audience after import | Sam (Contributor) | address: getRecord at the author's PDS | fresh credential (delegation token, authorizeSpaceSync) | control | exact Post |
| 4 audience after import | Sam (Contributor) | index: listSpaceRecords at the host | fresh service auth | control | exact Post |
| 4 audience after import | Mo (member, individual grant) | address: getRecord at the author's PDS | fresh credential (delegation token, authorizeSpaceSync) | control | refused: authorizeSpaceSync 400 SpaceNotFound |
| 4 audience after import | Mo (member, individual grant) | index: listSpaceRecords at the host | fresh service auth | control | refused: 401 NotAuthorized |
| 4 audience after import | Uma (member, no grant) | address: getRecord at the author's PDS | fresh credential (delegation token, authorizeSpaceSync) | control | refused: authorizeSpaceSync 400 SpaceNotFound |
| 4 audience after import | Uma (member, no grant) | index: listSpaceRecords at the host | fresh service auth | control | refused: 401 NotAuthorized |
| 4 audience after import | Lee (member, individual grant) | address: getRecord at the author's PDS | fresh credential (delegation token, authorizeSpaceSync) | control | refused: authorizeSpaceSync 400 SpaceNotFound |
| 4 audience after import | Lee (member, individual grant) | index: listSpaceRecords at the host | fresh service auth | control | refused: 401 NotAuthorized |
| 4 audience after import | Oz (non-member, individual grant) | address: getRecord at the author's PDS | fresh credential (delegation token, authorizeSpaceSync) | control | refused: authorizeSpaceSync 400 SpaceNotFound |
| 4 audience after import | Oz (non-member, individual grant) | index: listSpaceRecords at the host | fresh service auth | control | refused: 401 NotAuthorized |
| 4 audience after import | Pax (non-member) | address: getRecord at the author's PDS | fresh credential (delegation token, authorizeSpaceSync) | control | refused: authorizeSpaceSync 400 SpaceNotFound |
| 4 audience after import | Pax (non-member) | index: listSpaceRecords at the host | fresh service auth | control | refused: 401 NotAuthorized |
| 4 audience after import | Rowan (administrator, no club role) | address: getRecord at the author's PDS | fresh credential (delegation token, authorizeSpaceSync) | imported | refused: authorizeSpaceSync 400 SpaceNotFound |
| 4 audience after import | Rowan (administrator, no club role) | index: listSpaceRecords at the host | fresh service auth | imported | refused: 401 NotAuthorized |
| 4 audience after import | Kai (Organizer only) | address: getRecord at the author's PDS | fresh credential (delegation token, authorizeSpaceSync) | imported | refused: authorizeSpaceSync 400 SpaceNotFound |
| 4 audience after import | Kai (Organizer only) | index: listSpaceRecords at the host | fresh service auth | imported | refused: 401 NotAuthorized |
| 4 audience after import | Rae (Reader) | address: getRecord at the author's PDS | fresh credential (delegation token, authorizeSpaceSync) | imported | exact Post |
| 4 audience after import | Rae (Reader) | index: listSpaceRecords at the host | fresh service auth | imported | exact Post |
| 4 audience after import | Sam (Contributor) | address: getRecord at the author's PDS | fresh credential (delegation token, authorizeSpaceSync) | imported | exact Post |
| 4 audience after import | Sam (Contributor) | index: listSpaceRecords at the host | fresh service auth | imported | exact Post |
| 4 audience after import | Mo (member, individual grant) | address: getRecord at the author's PDS | fresh credential (delegation token, authorizeSpaceSync) | imported | exact Post |
| 4 audience after import | Mo (member, individual grant) | index: listSpaceRecords at the host | fresh service auth | imported | refused: 401 NotAuthorized |
| 4 audience after import | Uma (member, no grant) | address: getRecord at the author's PDS | fresh credential (delegation token, authorizeSpaceSync) | imported | refused: authorizeSpaceSync 400 SpaceNotFound |
| 4 audience after import | Uma (member, no grant) | index: listSpaceRecords at the host | fresh service auth | imported | refused: 401 NotAuthorized |
| 4 audience after import | Lee (member, individual grant) | address: getRecord at the author's PDS | fresh credential (delegation token, authorizeSpaceSync) | imported | exact Post |
| 4 audience after import | Lee (member, individual grant) | index: listSpaceRecords at the host | fresh service auth | imported | refused: 401 NotAuthorized |
| 4 audience after import | Oz (non-member, individual grant) | address: getRecord at the author's PDS | fresh credential (delegation token, authorizeSpaceSync) | imported | exact Post |
| 4 audience after import | Oz (non-member, individual grant) | index: listSpaceRecords at the host | fresh service auth | imported | refused: 401 NotAuthorized |
| 4 audience after import | Pax (non-member) | address: getRecord at the author's PDS | fresh credential (delegation token, authorizeSpaceSync) | imported | refused: authorizeSpaceSync 400 SpaceNotFound |
| 4 audience after import | Pax (non-member) | index: listSpaceRecords at the host | fresh service auth | imported | refused: 401 NotAuthorized |
| 5 state shown after import | Rowan (administrator, no club role) | getSpace as the Group | group token | imported | policy roles ["x-reader:read","x-contributor:read:write","x-organizer"]; fields besides the policy: []; names any individual: false |
| 5 state shown after import | Rowan (administrator, no club role) | exportSpaceMeta as the Group | group token | imported | fingerprint 65575189d84a; individual entries: [Mo read=true write=false, Lee read=true write=false, Oz read=true write=false]; writers: [Group, Sam] |
| 5 state shown after import | Kai (Organizer only) | getSpace as the Group | group token | imported | refused: 403 NotAuthorized |
| 5 state shown after import | Kai (Organizer only) | exportSpaceMeta as the Group | group token | imported | refused: 403 NotAuthorized |
| 5 state shown after import | Rae (Reader) | getGroupAuth for the Space | group token | imported | refused: 403 Forbidden |
| 5 state shown after import | Uma (member, no grant) | getGroupAuth for the Space | group token | imported | refused: 403 Forbidden |
| 5 state shown after import | Rowan (administrator, no club role) | getSpace as the Group | group token | control | policy roles ["x-reader:read","x-contributor:read:write","x-organizer"]; fields besides the policy: []; names any individual: false |
| 5 state shown after import | Rowan (administrator, no club role) | exportSpaceMeta as the Group | group token | control | fingerprint bd29e953aefc; individual entries: []; writers: [Group, Sam] |
| 5 state shown after import | Rae (Reader) | approve a new app to act as the Group (read only; scope action=read) | browser approval at the Group host | imported | approved; token scope: atproto space:com.verylittlegravitas.media.clubspace?skey=imported&action=read; bound to Rae |
| 5 state shown after import | Rae (Reader) | getSpace as the Group | OAuth as the Group | imported | policy roles ["x-reader:read","x-contributor:read:write","x-organizer"]; fields besides the policy: []; names any individual: false |
| 5 state shown after import | Rae (Reader) | exportSpaceMeta as the Group | OAuth as the Group | imported | fingerprint 65575189d84a; individual entries: [Mo read=true write=false, Lee read=true write=false, Oz read=true write=false]; writers: [Group, Sam] |
| 5 state shown after import | Rowan (administrator, no club role) | memberspace.listMembers as the Group | group token | imported | refused: 400 PolicyMismatch |
| 5 state shown after import | Kai (Organizer only) | internal.listMembers (roster with roles) | fresh service auth | - | Rowan:admin+member, Mo:member, Kai:member+x-organizer, Lee:member, Rae:member+x-reader, Uma:member, Sam:member+x-contributor |
| 5 state shown after import | Kai (Organizer only) | internal.getGroup (the Group's spaces as shown to the caller) | fresh service auth | imported | lists the Space: false; names any grantee: false |
| 5 state shown after import | Rae (Reader) | internal.getGroup (the Group's spaces as shown to the caller) | fresh service auth | imported | lists the Space: true; names any grantee: false |
| 5 state shown after import | Rae (Reader) | listRecords com.atproto.space.policy in the Group's own repo in the Space | fresh credential | imported | 1 record(s); names any grantee: false |
| 5 state shown after import | Rae (Reader) | listRecords com.atproto.memberspace.member in the Group's own repo in the Space | fresh credential | imported | 0 record(s); names any grantee: false |
| 6 acting as the Group | Rowan (administrator, no club role) | getDelegationToken as the Group | group token | control | refused: 403 NotAuthorized |
| 6 acting as the Group | Kai (Organizer only) | getDelegationToken as the Group | group token | control | refused: 403 NotAuthorized |
| 6 acting as the Group | Rowan (administrator, no club role) | approve a new app to act as the Group (read only; scope action=read) | browser approval at the Group host | control | approved; token scope: atproto; bound to Rowan |
| 6 acting as the Group | Rowan (administrator, no club role) | getDelegationToken as the Group | OAuth as the Group | control | refused: 403 ScopeMissing |
| 6 acting as the Group | Kai (Organizer only) | approve a new app to act as the Group (read only; scope action=read) | browser approval at the Group host | control | approved; token scope: atproto; bound to Kai |
| 6 acting as the Group | Kai (Organizer only) | getDelegationToken as the Group | OAuth as the Group | control | refused: 403 ScopeMissing |
| 6 acting as the Group | Rae (Reader) | approve a new app to act as the Group (read only; scope action=read) | browser approval at the Group host | control | approved; token scope: atproto space:com.verylittlegravitas.media.clubspace?skey=control&action=read; bound to Rae |
| 6 acting as the Group | Rae (Reader) | address: getRecord at the author's PDS with a credential issued to the Group itself | OAuth as the Group | control | exact Post |
| 7a a grantee leaves the Group | Lee (member, individual grant) | leaveGroup | fresh service auth | - | served |
| 7a a grantee leaves the Group | Lee (member, individual grant) | address: getRecord at the author's PDS | fresh credential (delegation token, authorizeSpaceSync), asked after leaving | imported | exact Post |
| 7a a grantee leaves the Group | Lee (member, individual grant) | index: listSpaceRecords at the host | fresh service auth | imported | refused: 401 NotAuthorized |
| 7a a grantee leaves the Group | Rowan (administrator, no club role) | getSpace as the Group | group token | imported | policy roles ["x-reader:read","x-contributor:read:write","x-organizer"]; fields besides the policy: []; names any individual: false |
| 7a a grantee leaves the Group | Rowan (administrator, no club role) | exportSpaceMeta as the Group | group token | imported | fingerprint 65575189d84a; individual entries: [Mo read=true write=false, Lee read=true write=false, Oz read=true write=false]; writers: [Group, Sam] |
| 7b updateSpace with the same policy | Rowan (administrator, no club role) | updateSpace as the Group | group token | imported | served |
| 7b updateSpace with the same policy | Mo (member, individual grant) | address: getRecord at the author's PDS | fresh credential (delegation token, authorizeSpaceSync) | imported | exact Post |
| 7b updateSpace with the same policy | Oz (non-member, individual grant) | address: getRecord at the author's PDS | fresh credential (delegation token, authorizeSpaceSync) | imported | exact Post |
| 7b updateSpace with the same policy | Rowan (administrator, no club role) | getSpace as the Group | group token | imported | policy roles ["x-reader:read","x-contributor:read:write","x-organizer"]; fields besides the policy: []; names any individual: false |
| 7b updateSpace with the same policy | Rowan (administrator, no club role) | exportSpaceMeta as the Group | group token | imported | fingerprint 65575189d84a; individual entries: [Mo read=true write=false, Lee read=true write=false, Oz read=true write=false]; writers: [Group, Sam] |
| 7c policy widened to every member | Rae (Reader) | published policy record in the Space, before | fresh credential | imported | policy record 862ff820b152, roles with read: ["x-reader","x-contributor"] |
| 7c policy widened to every member | Rowan (administrator, no club role) | updateSpace as the Group (adds member: read), holding no reading role | group token | imported | refused: 403 NotAuthorized |
| 7c policy widened to every member | Rowan (administrator, no club role) | gives himself the Reader role (putRecord membership) | group token | - | accepted |
| 7c policy widened to every member | Rowan (administrator, no club role) | updateSpace as the Group (adds member: read), now holding Reader | group token | imported | accepted |
| 7c policy widened to every member | Uma (member, no grant) | address: getRecord at the author's PDS | fresh credential (delegation token, authorizeSpaceSync) | imported | exact Post |
| 7c policy widened to every member | Uma (member, no grant) | index: listSpaceRecords at the host | fresh service auth | imported | exact Post |
| 7c policy widened to every member | Rae (Reader) | published policy record in the Space, after | fresh credential | imported | policy record 8b9a2ec16e08, roles with read: ["x-reader","x-contributor","member"] |
| 7c policy widened to every member | Kai (Organizer only) | getSpace as the Group | group token | imported | served |
| 7c policy widened to every member | Rowan (administrator, no club role) | updateSpace back to the role-only policy | group token | imported | served |
| 7c policy widened to every member | Rowan (administrator, no club role) | gives the Reader role up again | group token | - | served |
| 7c policy widened to every member | Uma (member, no grant) | address: getRecord at the author's PDS | fresh credential (delegation token, authorizeSpaceSync), after the policy was narrowed again | imported | refused: authorizeSpaceSync 400 SpaceNotFound |
| 7c policy widened to every member | Mo (member, individual grant) | address: getRecord at the author's PDS | fresh credential (delegation token, authorizeSpaceSync), after two more policy writes | imported | exact Post |
| 7c policy widened to every member | Oz (non-member, individual grant) | address: getRecord at the author's PDS | fresh credential (delegation token, authorizeSpaceSync), after two more policy writes | imported | exact Post |
| 7d a grant is added to the control Space | Rowan (administrator, no club role) | getSpace as the Group | group token | control | policy roles ["x-reader:read","x-contributor:read:write","x-organizer"]; fields besides the policy: []; names any individual: false |
| 7d a grant is added to the control Space | Rowan (administrator, no club role) | exportSpaceMeta as the Group | group token | control | fingerprint bd29e953aefc; individual entries: []; writers: [Group, Sam] |
| 7d a grant is added to the control Space | Rowan (administrator, no club role) | approve a new app to act as the Group (manage the Space; scope manage=create&manage=update) | browser approval at the Group host | control | approved; token scope: atproto space:com.verylittlegravitas.media.clubspace?skey=control&manage=create&manage=update; bound to Rowan |
| 7d a grant is added to the control Space | Rowan (administrator, no club role) | importSpaceMeta as the Group (adds individual read for Pax) | OAuth as the Group | control | accepted |
| 7d a grant is added to the control Space | Pax (non-member) | address: getRecord at the author's PDS | fresh credential (delegation token, authorizeSpaceSync) | control | exact Post |
| 7d a grant is added to the control Space | Pax (non-member) | index: listSpaceRecords at the host | fresh service auth | control | refused: 401 NotAuthorized |
| 7d a grant is added to the control Space | Rae (Reader) | index: listSpaceRecords at the host | fresh service auth | control | exact Post (the existing Post and writer are still indexed after the import) |
| 7d a grant is added to the control Space | Rowan (administrator, no club role) | getSpace as the Group | group token | control | policy roles ["x-reader:read","x-contributor:read:write","x-organizer"]; fields besides the policy: []; names any individual: false |
| 7d a grant is added to the control Space | Rowan (administrator, no club role) | exportSpaceMeta as the Group | group token | control | fingerprint 3a21b3871be9; individual entries: [Pax read=true write=false]; writers: [Group, Sam] |
| 7d a grant is added to the control Space | Kai (Organizer only) | getSpace as the Group | group token | control | refused: 403 NotAuthorized |
| 7d a grant is added to the control Space | Kai (Organizer only) | exportSpaceMeta as the Group | group token | control | refused: 403 NotAuthorized |
| 8a remove by switching policy type | Rowan (administrator, no club role) | updateSpace to com.atproto.personalspace.policy | group token | control | refused: 403 NotAuthorized |
| 8a remove by switching policy type | Rowan (administrator, no club role) | updateSpace back to the role-only org.atgrp.policy | group token | control | accepted |
| 8a remove by switching policy type | Pax (non-member) | address: getRecord at the author's PDS | fresh credential (delegation token, authorizeSpaceSync) | control | exact Post |
| 8a remove by switching policy type | Rae (Reader) | address: getRecord at the author's PDS | fresh credential (delegation token, authorizeSpaceSync) | control | exact Post |
| 8a remove by switching policy type | Rae (Reader) | index: listSpaceRecords at the host | fresh service auth | control | exact Post |
| 8a remove by switching policy type | Rowan (administrator, no club role) | getSpace as the Group | group token | control | policy roles ["x-reader:read","x-contributor:read:write","x-organizer"]; fields besides the policy: []; names any individual: false |
| 8a remove by switching policy type | Rowan (administrator, no club role) | exportSpaceMeta as the Group | group token | control | fingerprint 3a21b3871be9; individual entries: [Pax read=true write=false]; writers: [Group, Sam] |
| 8b remove by importing an empty list | Rowan (administrator, no club role) | getSpace as the Group | group token | imported | policy roles ["x-reader:read","x-contributor:read:write","x-organizer"]; fields besides the policy: []; names any individual: false |
| 8b remove by importing an empty list | Rowan (administrator, no club role) | exportSpaceMeta as the Group | group token | imported | fingerprint 65575189d84a; individual entries: [Mo read=true write=false, Lee read=true write=false, Oz read=true write=false]; writers: [Group, Sam] |
| 8b remove by importing an empty list | Rowan (administrator, no club role) | approve a new app to act as the Group (manage the Space; scope manage=create&manage=update) | browser approval at the Group host | imported | approved; token scope: atproto space:com.verylittlegravitas.media.clubspace?skey=imported&manage=create&manage=update; bound to Rowan |
| 8b remove by importing an empty list | Rowan (administrator, no club role) | importSpaceMeta as the Group (empty individual list) | OAuth as the Group | imported | accepted |
| 8b remove by importing an empty list | Mo (member, individual grant) | address: getRecord at the author's PDS | fresh credential (delegation token, authorizeSpaceSync) | imported | refused: authorizeSpaceSync 400 SpaceNotFound |
| 8b remove by importing an empty list | Oz (non-member, individual grant) | address: getRecord at the author's PDS | fresh credential (delegation token, authorizeSpaceSync) | imported | refused: authorizeSpaceSync 400 SpaceNotFound |
| 8b remove by importing an empty list | Rae (Reader) | address: getRecord at the author's PDS | fresh credential (delegation token, authorizeSpaceSync) | imported | exact Post |
| 8b remove by importing an empty list | Rowan (administrator, no club role) | getSpace as the Group | group token | imported | policy roles ["x-reader:read","x-contributor:read:write","x-organizer"]; fields besides the policy: []; names any individual: false |
| 8b remove by importing an empty list | Rowan (administrator, no club role) | exportSpaceMeta as the Group | group token | imported | fingerprint 390f5b9923e0; individual entries: []; writers: [Group, Sam] |
