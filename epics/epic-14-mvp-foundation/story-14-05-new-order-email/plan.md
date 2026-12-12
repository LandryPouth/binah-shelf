# Plan — Story 14-05

## Implementation Context

No bethl source (binah's own mail module). Binah targets: `apps/api/src/orders/*` (the `PAID` transition's after-commit hook, 07-06's `markPaid`), `apps/api/src/common/mail/templates.ts` (new template, fr/en), `apps/api/test/new-order-email.e2e-spec.ts`; if a flag column is needed, a migration on `Order` (`sellerNotifiedAt`) — prefer the existing status history row as the idempotency key.

Execution mode: `STANDARD` (no money moves; one email). Scout pre-step: no.

Search anchors: `deliver-later.ts` (how password-reset sends after commit), `webLink`, 07-06's `markPaid`.

## Decisions

- **The owner through shops (review 1, P2)**: `orders` never reads the `Store` → `User` models; the owner's email and language come from `shopContacts` (`shops/public`), null for a deleted owner or an ownerless seed shop (docs/architecture.md: no module reads another's models).
- **A retried send may email twice (review 1, accepted risk)**: `deliverLater` retries a send that failed or timed out (10 s); if the provider accepted it but answered late, the owner gets the email twice. `MailMessage` carries no idempotency key and the epic forbids changing the `MailSender` contract: accepted for the pilot (a duplicate is harmless, a missing email is not).
- **English email punctuation and `<html lang>` (review 1, known gap)**: `composeMail` writes `lang="fr"` and « bouton : lien » for every email until story 12-02 lands its locale-aware `composeMail(to, locale, request)`; whichever of 12-02 and 14-05 lands second moves `newOrderMail` onto it.

- **After commit, never inside**: the order's state never depends on the mail provider.
- **No buyer phone or address in the email**: personal data stays behind the seller's session. The email's facts (`NewOrderFacts`) have no field for them: `tellShop` never reads the buyer's name, phone, address or landmark; only a delivery's district shows, as « Vos colis » does.
- **Idempotency without a column (spec: « no new table unless needed »)**: the email goes only from the `markPaid` call that moved the order `PENDING_PAYMENT → PAID`. That move happens under the order row's `FOR UPDATE` lock, so of two concurrent or repeated calls exactly one moves it; the others find it paid and send nothing. Trade-off: an API crash between the commit and the send loses that email (no outbox); accepted for the pilot, the order still shows in « Vos colis ». Epic 11's outbox is the durable path.
- **Built on 07-06 before it landed**: the story merges branch `story-07-06-seller-parcels` (e423d7d) for `markPaid`; its PR lands after 07-06's.
- **Detached send, read after commit**: `tellShop` reads the order's facts after the transaction and hands the email to `deliverLater` (two tries, then logged as « New order email not delivered » with `orderRef` and the provider's code, never the address). `markPaid` never waits for it. `OrderPayments.settled()` lets the dev script `order:mark-paid` wait for the hand-over before it closes the database (the dev mail sink prints the email).
- **No owner to write to**: a seed shop (no owner) or an owner account deleted (anonymised) gets no email, logged as a warning « New order email not sent: the shop has no owner to write to ».
- **Template in `orders`, not `common/mail/templates.ts`**: like `shops/shop-decision-mail.ts`, the domain owns its email (`orders/new-order-mail.ts`), built with `composeMail` and `webLink`. Language: the owner's `User.locale`, French when unset; the parcel link is `/<locale>/seller/orders/<ref>`, the page story 07-07 builds.
- **Deadline wording**: Douala time (UTC+1, no daylight saving): « à accepter avant 16 h 30 », « avant demain 9 h 15 » when it falls on the next day, a date beyond; English « to accept by 16:30 », "by 9:15 tomorrow". Totals grouped by language (« 14 000 F », "14,000 F").

## Test Plan

- TDD e2e with a spy `MailSender`: one email per paid order, none on retry, none on expiry/cancel, English for `en`, failure does not roll back.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | one email per paid order | `apps/api/test/new-order-email.e2e-spec.ts::one email, idempotent: ref, titles, mode, total, deadline and the parcel link; a second markPaid sends nothing` |
| 2 | mail failure keeps PAID | `apps/api/test/new-order-email.e2e-spec.ts::sender fails: the order is still PAID and the failure is logged, without the address` |
| 3 | owner's language | `apps/api/test/new-order-email.e2e-spec.ts::english owner: subject and body in English, link under /en; no locale: French` + `apps/api/src/orders/new-order-mail.spec.ts::one book: singular, totals grouped per language, the hour in Douala` |
| 4 | no personal data | `apps/api/test/new-order-email.e2e-spec.ts::the email holds neither the buyer’s phone, name nor address` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge (and its migration's rollback file if a column was added).

## Review findings

### Round 1 — PASS (security / spec) — P1: 0
- [x] P2 apps/api/src/orders/mark-paid.ts:118 — `orders` selects `store.owner` (User) Prisma models directly, forbidden by docs/architecture.md:37 — fix: read the owner's email/locale through `shops/public` (extend `shopContacts` with `ownerLocale`, or a small `shopOwnerContact(db, storeId)`); orders selects only order columns; note in Decisions. — done: `shopContacts` (shops/public) now carries `ownerLocale`; `tellShop` selects only order columns (`storeId`) and asks shops for the owner; e2e « the owner’s address and language come from shops ».
- [x] P3 apps/api/test/new-order-email.e2e-spec.ts:77-80 — the "twice at once" case runs on an already-PAID order — fix: two concurrent `markPaid` on a fresh PENDING order, exactly one email, both ok. — done: e2e « two first payments at once (two webhooks) ».
- [~] P3 common/mail/deliver-later.ts + resend 10 s timeout — a retry after a slow accepted send emails twice — fix: idempotency key `new-order/<orderId>` if MailMessage can carry it without changing the MailSender contract, else accepted risk in Decisions. — `MailMessage` has no idempotency field and the epic forbids changing the `MailSender` contract: accepted risk, in Decisions.
- [x] P3 mark-paid.ts:125,131 — dead `paidAt ?? new Date()` and `acceptBy ??` recompute — fix: narrow the types (return/throw on null), no second copy of the rule. — done: a null `paidAt`/`acceptBy` after the move is a broken invariant, thrown and logged; the `acceptHours` recompute is gone.
- [~] P3 common/mail/templates.ts:25-26 — English email has `<html lang="fr">` and "See the parcel : link" — fix: optional locale for composeMail (lang + punctuation), or a known gap. — story 12-02 (in review) rewrites `composeMail(to, locale, request)` with `<html lang>` and the English « : » already; changing it here too would only collide. Known gap until 12-02 lands; whichever lands second moves `newOrderMail` onto the new signature (Decisions).
- [x] P3 mark-paid.ts:134-136 — a failed order read logs MAIL_UNEXPECTED — fix: distinct code (NEW_ORDER_READ_FAILED), no PII. — done: `NEW_ORDER_READ_FAILED` (orderRef only); e2e « the order cannot be read after the commit ».
