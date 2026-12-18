| Reader | Scenario | Client | Route | Target | Before | Obs after | Served | Last served | First refusal after that | Refusal | Served again after a refusal |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Mo | never | retained-lib | address | oldSam | 400 SpaceNotFound | 74 | 0 | - | 0s after change (round start, no retained credential) | 400 SpaceNotFound | no |
| Mo | never | retained-lib | address | oldKai | 400 SpaceNotFound | 74 | 0 | - | 0s after change (round start, no retained credential) | 400 SpaceNotFound | no |
| Mo | never | retained-lib | address | group-record@host | 400 SpaceNotFound | 74 | 0 | - | 0s after change (round start, no retained credential) | 400 SpaceNotFound | no |
| Mo | never | fresh | credential | authorizeSpaceSync | authorizeSpaceSync 400 SpaceNotFound | 74 | 0 | - | 0s after change (round start, no retained credential) | authorizeSpaceSync 400 SpaceNotFound | no |
| Mo | never | fresh | index | listSpaceRecords | 401 NotAuthorized | 74 | 0 | - | 0s after change (round start, no retained credential) | 401 NotAuthorized | no |
| Mo | never | retained-sa | index | listSpaceRecords | 401 NotAuthorized | 74 | 0 | - | 0s after change (round start, no retained credential) | 401 NotAuthorized | no |
| Rae | role-loss | retained-raw | address | oldKai | served | 74 | 65 | 595.7s after change (round start, exp passed 2.9s) | 601.5s after change (round start, exp passed 8.6s) | 401 JwtExpired | no |
| Rae | role-loss | retained-raw | address | oldSam | served | 74 | 65 | 595.7s after change (round start, exp passed 2.9s) | 601.5s after change (round start, exp passed 8.6s) | 401 JwtExpired | no |
| Rae | role-loss | retained-raw | address-list | sam-repo | served 1 | 74 | 65 | 595.7s after change (round start, exp passed 2.9s) | 601.5s after change (round start, exp passed 8.6s) | 401 JwtExpired | no |
| Rae | role-loss | retained-raw | address | group-record@host | served | 74 | 64 | 591.3s after change (round start, exp in 1.6s) | 595.7s after change (round start, exp passed 2.9s) | 401 JwtExpired | no |
| Rae | role-loss | retained-lib | address | oldSam | served | 74 | 49 | 529s after change (round start, exp in 63.8s) | 533.1s after change (round start, exp in 59.7s) | 400 SpaceNotFound | no |
| Rae | role-loss | retained-lib | address | oldKai | served | 74 | 49 | 529s after change (round start, exp in 63.8s) | 533.1s after change (round start, exp in 59.7s) | 400 SpaceNotFound | no |
| Rae | role-loss | retained-lib | address | group-record@host | served | 74 | 49 | 529s after change (round start, exp in 63.8s) | 533.1s after change (round start, exp in 59.7s) | 400 SpaceNotFound | no |
| Rae | role-loss | fresh | credential | authorizeSpaceSync | issued lifetime 600s | 74 | 0 | - | 0.2s after change (round start, exp in 592.7s) | authorizeSpaceSync 400 SpaceNotFound | no |
| Rae | role-loss | fresh | address | oldKai | served | 0 | 0 | - | - | - | no |
| Rae | role-loss | fresh | address | oldSam | served | 0 | 0 | - | - | - | no |
| Rae | role-loss | fresh | address | group-record@host | served | 0 | 0 | - | - | - | no |
| Rae | role-loss | fresh | index | listSpaceRecords | served | 74 | 0 | - | 0.2s after change (round start, exp in 592.7s) | 401 NotAuthorized | no |
| Rae | role-loss | retained-sa | index | listSpaceRecords | served | 74 | 0 | - | 0.2s after change (round start, exp in 592.7s) | 401 NotAuthorized | no |
| Noor | role-loss | retained-raw | address | oldKai | served | 74 | 65 | 595.7s after change (round start, exp passed 2.9s) | 601.4s after change (round start, exp passed 8.6s) | 401 JwtExpired | no |
| Noor | role-loss | retained-raw | address | oldSam | served | 74 | 65 | 595.7s after change (round start, exp passed 2.9s) | 601.4s after change (round start, exp passed 8.6s) | 401 JwtExpired | no |
| Noor | role-loss | retained-raw | address-list | sam-repo | served 1 | 74 | 65 | 595.7s after change (round start, exp passed 2.9s) | 601.4s after change (round start, exp passed 8.6s) | 401 JwtExpired | no |
| Noor | role-loss | retained-raw | address | group-record@host | served | 74 | 64 | 591.2s after change (round start, exp in 1.6s) | 595.7s after change (round start, exp passed 2.9s) | 401 JwtExpired | no |
| Noor | role-loss | retained-lib | address | oldSam | served | 74 | 49 | 529s after change (round start, exp in 63.8s) | 533.1s after change (round start, exp in 59.7s) | 400 SpaceNotFound | no |
| Noor | role-loss | retained-lib | address | oldKai | served | 74 | 49 | 529s after change (round start, exp in 63.8s) | 533.1s after change (round start, exp in 59.7s) | 400 SpaceNotFound | no |
| Noor | role-loss | retained-lib | address | group-record@host | served | 74 | 49 | 529s after change (round start, exp in 63.8s) | 533.1s after change (round start, exp in 59.7s) | 400 SpaceNotFound | no |
| Noor | role-loss | fresh | credential | authorizeSpaceSync | issued lifetime 600s | 74 | 0 | - | 0.2s after change (round start, exp in 592.7s) | authorizeSpaceSync 400 SpaceNotFound | no |
| Noor | role-loss | fresh | address | oldKai | served | 0 | 0 | - | - | - | no |
| Noor | role-loss | fresh | address | oldSam | served | 0 | 0 | - | - | - | no |
| Noor | role-loss | fresh | address | group-record@host | served | 0 | 0 | - | - | - | no |
| Noor | role-loss | fresh | index | listSpaceRecords | served | 74 | 0 | - | 0.2s after change (round start, exp in 592.7s) | 401 NotAuthorized | no |
| Noor | role-loss | retained-sa | index | listSpaceRecords | served | 74 | 0 | - | 0.2s after change (round start, exp in 592.7s) | 401 NotAuthorized | no |
| Jules | leave | retained-raw | address | oldKai | served | 74 | 0 | - | 0.1s after change (round start, exp in 592.7s) | 401 CredentialRevoked / 401 JwtExpired | no |
| Jules | leave | retained-raw | address | oldSam | served | 74 | 0 | - | 0.1s after change (round start, exp in 592.7s) | 401 CredentialRevoked / 401 JwtExpired | no |
| Jules | leave | retained-raw | address-list | sam-repo | served 1 | 74 | 0 | - | 0.1s after change (round start, exp in 592.7s) | 401 CredentialRevoked / 401 JwtExpired | no |
| Jules | leave | retained-raw | address | group-record@host | served | 74 | 0 | - | 0.1s after change (round start, exp in 592.7s) | 401 CredentialRevoked / 401 JwtExpired | no |
| Jules | leave | retained-lib | address | oldSam | served | 74 | 0 | - | 0.1s after change (round start, exp in 592.7s) | 400 SpaceNotFound | no |
| Jules | leave | retained-lib | address | oldKai | served | 74 | 0 | - | 0.1s after change (round start, exp in 592.7s) | 400 SpaceNotFound | no |
| Jules | leave | retained-lib | address | group-record@host | served | 74 | 0 | - | 0.1s after change (round start, exp in 592.7s) | 400 SpaceNotFound | no |
| Jules | leave | fresh | credential | authorizeSpaceSync | issued lifetime 600s | 74 | 0 | - | 0.1s after change (round start, exp in 592.7s) | authorizeSpaceSync 400 SpaceNotFound | no |
| Jules | leave | fresh | address | oldKai | served | 0 | 0 | - | - | - | no |
| Jules | leave | fresh | address | oldSam | served | 0 | 0 | - | - | - | no |
| Jules | leave | fresh | address | group-record@host | served | 0 | 0 | - | - | - | no |
| Jules | leave | fresh | index | listSpaceRecords | served | 74 | 0 | - | 0.1s after change (round start, exp in 592.7s) | 401 NotAuthorized | no |
| Jules | leave | retained-sa | index | listSpaceRecords | served | 74 | 0 | - | 0.1s after change (round start, exp in 592.7s) | 401 NotAuthorized | no |
| Lee | eject | retained-raw | address | oldKai | served | 74 | 0 | - | 0s after change (round start, exp in 592.7s) | 401 CredentialRevoked / 401 JwtExpired | no |
| Lee | eject | retained-raw | address | oldSam | served | 74 | 0 | - | 0s after change (round start, exp in 592.7s) | 401 CredentialRevoked / 401 JwtExpired | no |
| Lee | eject | retained-raw | address-list | sam-repo | served 1 | 74 | 0 | - | 0s after change (round start, exp in 592.7s) | 401 CredentialRevoked / 401 JwtExpired | no |
| Lee | eject | retained-raw | address | group-record@host | served | 74 | 0 | - | 0s after change (round start, exp in 592.7s) | 401 CredentialRevoked / 401 JwtExpired | no |
| Lee | eject | retained-lib | address | oldSam | served | 74 | 0 | - | 0s after change (round start, exp in 592.7s) | 400 SpaceNotFound | no |
| Lee | eject | retained-lib | address | oldKai | served | 74 | 0 | - | 0s after change (round start, exp in 592.7s) | 400 SpaceNotFound | no |
| Lee | eject | retained-lib | address | group-record@host | served | 74 | 0 | - | 0s after change (round start, exp in 592.7s) | 400 SpaceNotFound | no |
| Lee | eject | fresh | credential | authorizeSpaceSync | issued lifetime 600s | 74 | 0 | - | 0s after change (round start, exp in 592.7s) | authorizeSpaceSync 400 SpaceNotFound | no |
| Lee | eject | fresh | address | oldKai | served | 0 | 0 | - | - | - | no |
| Lee | eject | fresh | address | oldSam | served | 0 | 0 | - | - | - | no |
| Lee | eject | fresh | address | group-record@host | served | 0 | 0 | - | - | - | no |
| Lee | eject | fresh | index | listSpaceRecords | served | 74 | 0 | - | 0s after change (round start, exp in 592.7s) | 401 NotAuthorized | no |
| Lee | eject | retained-sa | index | listSpaceRecords | served | 74 | 0 | - | 0s after change (round start, exp in 592.7s) | 401 NotAuthorized | no |
| Ada | control | retained-raw | address | oldKai | served | 74 | 65 | 595.5s after change (round start, exp passed 2.9s) | 601.3s after change (round start, exp passed 8.6s) | 401 JwtExpired | no |
| Ada | control | retained-raw | address | oldSam | served | 74 | 65 | 595.5s after change (round start, exp passed 2.9s) | 601.3s after change (round start, exp passed 8.6s) | 401 JwtExpired | no |
| Ada | control | retained-raw | address-list | sam-repo | served 1 | 74 | 65 | 595.5s after change (round start, exp passed 2.9s) | 601.3s after change (round start, exp passed 8.6s) | 401 JwtExpired | no |
| Ada | control | retained-raw | address | group-record@host | served | 74 | 64 | 591s after change (round start, exp in 1.6s) | 595.5s after change (round start, exp passed 2.9s) | 401 JwtExpired | no |
| Ada | control | retained-lib | address | oldSam | served | 74 | 74 | 688s after change (round start, exp passed 95.3s) | - | - | no |
| Ada | control | retained-lib | address | oldKai | served | 74 | 74 | 688s after change (round start, exp passed 95.3s) | - | - | no |
| Ada | control | retained-lib | address | group-record@host | served | 74 | 74 | 688s after change (round start, exp passed 95.3s) | - | - | no |
| Ada | control | fresh | credential | authorizeSpaceSync | issued lifetime 600s | 74 | 74 | 688s after change (round start, exp passed 95.3s) | - | - | no |
| Ada | control | fresh | address | oldKai | served | 74 | 74 | 688s after change (round start, exp passed 95.3s) | - | - | no |
| Ada | control | fresh | address | oldSam | served | 74 | 74 | 688s after change (round start, exp passed 95.3s) | - | - | no |
| Ada | control | fresh | address | group-record@host | served | 74 | 74 | 688s after change (round start, exp passed 95.3s) | - | - | no |
| Ada | control | fresh | index | listSpaceRecords | served | 74 | 74 | 688s after change (round start, exp passed 95.3s) | - | - | no |
| Ada | control | retained-sa | index | listSpaceRecords | served | 74 | 74 | 688s after change (round start, exp passed 95.3s) | - | - | no |
| Mo | never | retained-lib | address | newSam | - | 67 | 0 | - | 24.2s after change (round start, no retained credential) | 400 SpaceNotFound | no |
| Mo | never | retained-lib | address | newKai | - | 67 | 0 | - | 24.2s after change (round start, no retained credential) | 400 SpaceNotFound | no |
| Rae | role-loss | retained-raw | address | newKai | - | 67 | 58 | 595.7s after change (round start, exp passed 2.9s) | 601.5s after change (round start, exp passed 8.6s) | 401 JwtExpired | no |
| Rae | role-loss | retained-raw | address | newSam | - | 67 | 58 | 595.7s after change (round start, exp passed 2.9s) | 601.5s after change (round start, exp passed 8.6s) | 401 JwtExpired | no |
| Rae | role-loss | retained-lib | address | newSam | - | 67 | 42 | 529s after change (round start, exp in 63.8s) | 533.1s after change (round start, exp in 59.7s) | 400 SpaceNotFound | no |
| Rae | role-loss | retained-lib | address | newKai | - | 67 | 42 | 529s after change (round start, exp in 63.8s) | 533.1s after change (round start, exp in 59.7s) | 400 SpaceNotFound | no |
| Noor | role-loss | retained-raw | address | newKai | - | 67 | 58 | 595.7s after change (round start, exp passed 2.9s) | 601.4s after change (round start, exp passed 8.6s) | 401 JwtExpired | no |
| Noor | role-loss | retained-raw | address | newSam | - | 67 | 58 | 595.7s after change (round start, exp passed 2.9s) | 601.4s after change (round start, exp passed 8.6s) | 401 JwtExpired | no |
| Noor | role-loss | retained-lib | address | newSam | - | 67 | 42 | 529s after change (round start, exp in 63.8s) | 533.1s after change (round start, exp in 59.7s) | 400 SpaceNotFound | no |
| Noor | role-loss | retained-lib | address | newKai | - | 67 | 42 | 529s after change (round start, exp in 63.8s) | 533.1s after change (round start, exp in 59.7s) | 400 SpaceNotFound | no |
| Jules | leave | retained-raw | address | newKai | - | 67 | 0 | - | 24.4s after change (round start, exp in 568.4s) | 401 CredentialRevoked / 401 JwtExpired | no |
| Jules | leave | retained-raw | address | newSam | - | 67 | 0 | - | 24.4s after change (round start, exp in 568.4s) | 401 CredentialRevoked / 401 JwtExpired | no |
| Jules | leave | retained-lib | address | newSam | - | 67 | 0 | - | 24.4s after change (round start, exp in 568.4s) | 400 SpaceNotFound | no |
| Jules | leave | retained-lib | address | newKai | - | 67 | 0 | - | 24.4s after change (round start, exp in 568.4s) | 400 SpaceNotFound | no |
| Ada | control | retained-raw | address | newKai | - | 67 | 58 | 595.5s after change (round start, exp passed 2.9s) | 601.3s after change (round start, exp passed 8.6s) | 401 JwtExpired | no |
| Ada | control | retained-raw | address | newSam | - | 67 | 58 | 595.5s after change (round start, exp passed 2.9s) | 601.3s after change (round start, exp passed 8.6s) | 401 JwtExpired | no |
| Ada | control | retained-lib | address | newSam | - | 67 | 67 | 688s after change (round start, exp passed 95.3s) | - | - | no |
| Ada | control | retained-lib | address | newKai | - | 67 | 67 | 688s after change (round start, exp passed 95.3s) | - | - | no |
| Ada | control | fresh | address | newKai | - | 67 | 67 | 688s after change (round start, exp passed 95.3s) | - | - | no |
| Ada | control | fresh | address | newSam | - | 67 | 67 | 688s after change (round start, exp passed 95.3s) | - | - | no |
| Lee | eject | retained-raw | address | newKai | - | 67 | 0 | - | 24.2s after change (round start, exp in 568.4s) | 401 CredentialRevoked / 401 JwtExpired | no |
| Lee | eject | retained-raw | address | newSam | - | 67 | 0 | - | 24.2s after change (round start, exp in 568.4s) | 401 CredentialRevoked / 401 JwtExpired | no |
| Lee | eject | retained-lib | address | newSam | - | 67 | 0 | - | 24.2s after change (round start, exp in 568.4s) | 400 SpaceNotFound | no |
| Lee | eject | retained-lib | address | newKai | - | 67 | 0 | - | 24.2s after change (round start, exp in 568.4s) | 400 SpaceNotFound | no |
