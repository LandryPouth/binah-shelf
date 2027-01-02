# Epic 18 — order and collisions for 18-01 and 18-04

Written on 01/01/2027 on develop `4e4f9842`. Nothing was run or committed.

## Spec corrections

Both specs are replaced: `18-01-spec.md` and `18-04-spec.md` here are the full files to copy over the repository's.

**18-01**
1. « Later » rows named and left out: paid order abandoned, cancelled by the shop or never handed over (08-20), pickup missed (no story), abusive report (18-06).
2. Bad faith: no field exists; the story adds the column and the owner's tick.
3. Misleading listing: only a removal made from « Signalement » with that reason; « Catalogue » has a free text only.
4. Payout number and network address comparisons leave for 18-06: the first would make an import cycle with 18-07 and needs locks, the second has no data (`Session` keeps no address).
5. Added: own-shop orders never count; a whole refund gives no point; the 1 000 F is on the books kept; night deadlines are judged at 10:00.
6. The formula lives in the API only, no longer in `packages/shared`.
7. The launch date is a constant in the code, set to the merge day.
8. AC 1 says « commandes comptées » (not « remises »): one per shop and 30 days counts, so the two numbers differ.
9. AC 6 says 404 or 400: no route takes an id.

**18-04**
1. « 18-01 first » removed: nothing of it is used.
2. « One per pair over 90 days » becomes « the reader's latest per shop ».
3. « Commande remboursée » becomes « Remboursement accordé »: the decision exists, the money leaves with 08-07.
4. No scheduled job: the publication date is written with the rating.
5. Added: the owner can hide a comment, stars stay; the signature « Aïcha N. » is announced on the form; a shop's owner cannot rate their own order.

## Order

Either first, or both at once. Neither reads a table, a file or a route of the other, nor anything unmerged. If only one person codes, 18-04 first: readers see something from it, 18-01 is seen by its owner only until 18-02.

## Who takes what

| | 18-01 | 18-04 |
|---|---|---|
| Folder | `reputation/reliability/` | `reputation/ratings/` |
| Tables | `ReliabilityFact`, `ReliabilityFault`, `Dispute.badFaith`, one index on `Order` | `Rating` |
| Cron key | 23 | none (24 stays free) |
| Lock class | 821 | 822 |
| Error codes | none | `RATING_*` (5) |
| Journal | `badFaith` in an existing line | `RATING_HIDDEN` |
| Limit per account | none | `perUserRating` |
| Message namespace | `reliability` | `ratings` |
| Web pages | `/account/reliability`, `/seller/reliability` | `/seller/ratings`, blocks on the order, the parcel, the shop page, the account |

## Collisions between the two

The second to merge takes the first's version and adds its own lines.

| File | What to do |
|---|---|
| `schema.prisma` | each its own block at the end; relation lines on `User`, `Store`, `Order` |
| migrations | renamed at closure, after the last merged one |
| `openapi.json`, the generated client | regenerate, never merge by hand |
| `fr.json`, `en.json` | separate namespaces; same neighbourhood in `legal` |
| `app.module.ts`, `reputation/public/index.ts`, `disputes/public/index.ts` | one line each |
| `.dependency-cruiser.cjs` | both write the same text, so the second has nothing to add: `reputation-boundaries` (from `^apps/api/src/reputation/`, allowed: the `public/` of orders, disputes, moderation, listings, shops, identity, audit, phone-verification, plus `prisma/`, `common/`, the generated client and enums) and `reputation-public-only` (also for `test/`) |
| `account-view.tsx`, `seller/page.tsx`, `lib/navigation.ts` | one entry each |
| register, `architecture.md`, `business-rules.md` | one row or rule each |

## Collisions with epic 08's open branches

| Branch | Files in common |
|---|---|
| 08-07 | `schema.prisma`, `cron-lock.ts`, `owner-dispute.tsx` (18-01), `order-view.tsx`, `journal-kinds.ts` (18-04), `disputes/public`, `orders/public`, messages, OpenAPI |
| 08-09 | `schema.prisma`, `cron-lock.ts`, `journal-kinds.ts`, `error-codes.ts`, `navigation.ts`, `client-messages.ts`, messages, OpenAPI |
| 08-10 | `disputes/public`, `orders/public`, `client-messages.ts`, messages, OpenAPI |
| 08-19 | `journal-kinds.ts`, `error-codes.ts`, `navigation.ts`, `client-messages.ts`, messages, OpenAPI |

All are added lines. Two need eyes: `owner-dispute.tsx` (08-07 and 18-01 both change the decision form) and `order-view.tsx` (08-07 changes the header, 18-04 adds a slot under it). 08-07 is the nearest to merging: let it go first if it is a matter of hours, but do not wait for it.

## Left for later stories

- **08-20**: its cancellations and refunds become faults (a step in `ReliabilityJob.run()`), never twice for an order that already has a dispute fault; its refunds without a dispute join `fullRefundsAmong`.
- **18-05**: « Contester », and the pickup-missed declaration.
- **18-06**: several accounts of one person, payout numbers, network addresses if the owner wants them kept, abusive reports, friends' ratings after a whole refund, an account deleted and opened again, an account deleted before its order is judged (its verified number is erased, so a number shared with the shop goes unseen and the shop gets the point).

## Questions for the owner

1. **Do the rows with a source count now, though a shop has more of them than a reader?** Recommended: yes. Nothing uses the level before 18-02; by then 08-20 should be merged.
2. **Is a deadline that ends at night judged at 10:00?** Recommended: yes. Otherwise each evening order costs the shop a fault.
3. **Who adds « pickup missed »?** Recommended: a small story after 18-05.
4. **Ratings signed « Aïcha N. »?** Recommended: yes, as the mockup, said before sending.
5. **Hidden comment: do the stars stay?** Recommended: yes, so that a mean cannot be negotiated.
6. **The privacy page gains two sentences. Ask every account to accept again?** Recommended: no while the site is not open; raise the version once, at opening.
