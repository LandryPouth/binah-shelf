# Story 12-08 — An order's handover and the deletion word read in the reader's language

## Status: in-progress

Mode: **STANDARD** (one migration with a backfill, one API rule). Scout: no. Built on **12-03** (its branch): lands after it.

Owner decision (2026-12-12, on 12-03's Human to-do): « passe tout en anglais, la plateforme doit être bilingue ». Two French leftovers on `/en`:

1. An order keeps its handover as French text frozen at the checkout (story 07-04): the zone (« Reste de Yaoundé »), the delay (« Demain ») and the pickup slot (« Samedi 12 déc. · 9 h – 12 h »). `/en/orders/<ref>` shows them in French.
2. Deleting an account asks to type « SUPPRIMER », the exact word the API checks, on `/en` too.

After this story the order keeps the handover's facts as data next to the frozen text: the delay (`DeliveryDelay`), the city whose rest the zone covered (`City`, null for a zone of named districts: district names are proper nouns), the pickup half-day (day, from, to in minutes). The web writes them in the page's language with the words the checkout already uses (`book.receive.delays`, `checkout.restOf`, `checkout.weekdays`, `checkout.slotLabel`). The migration fills these columns for existing orders by reading their French text; a row it cannot read keeps showing its frozen text. The deletion word follows the page: « SUPPRIMER » on `/fr`, « DELETE » on `/en`.

Files: `apps/api/prisma/schema.prisma` + a migration (`down.sql` beside it), `apps/api/src/orders/{handover-choice,orders.service,orders.dto,checkout.service}.ts`, `apps/api/src/identity/{me.dto,me.controller}.ts`, the regenerated OpenAPI client, `apps/web/components/cart/order-view.tsx`, `apps/web/lib/account-client.ts`, `apps/web/components/account/my-account/account-forms.tsx`, `apps/web/messages/{fr,en}.json`.
Avoid: dropping the frozen text columns (the API clients and the fallback read them); the seller-side and email texts of 07-06 / 14-05 (other branches: they read the new columns when they land, see Decisions).

## Acceptance Criteria

- [ ] Given a new delivery order, When it is created, Then it stores its zone's delay and, for a « rest of the city » zone, that city, besides the frozen text.
- [ ] Given a new pickup order, When it is created, Then it stores the half-day's day, start and end.
- [ ] Given an order (new or backfilled) read on `/en/orders/<ref>`, When its handover shows, Then the zone, the delay and the slot read in English (« Rest of Yaoundé · Tomorrow », « Saturday 12 Dec · 9:00 – 12:00 »), and in French on `/fr`.
- [ ] Given existing orders with the French texts of 07-04, When the migration runs, Then their delay, rest-of-city and pickup half-day are filled from the text; Given a text it cannot read, Then the columns stay null and the page shows the frozen text.
- [ ] Given `DELETE /v1/me` with `confirmation` « SUPPRIMER » or « DELETE », When the rest is right, Then the account is deleted; Given any other word, an empty one or a lower-case one, Then 400 `VALIDATION_FAILED` on `confirmation`.
- [ ] Given `/en/account`, When the reader opens « Delete my account », Then the screen asks to type « DELETE », and on `/fr` « SUPPRIMER »; a word typed for the other language is refused on the page.

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Decisions

## Human to-do

## Result

### Rollback Notes

- `down.sql` drops the new columns; the frozen texts were never changed, so the old code reads every order as before.
