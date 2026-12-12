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

- [x] Given a new delivery order, When it is created, Then it stores its zone's delay and, for a « rest of the city » zone, that city, besides the frozen text.
- [x] Given a new pickup order, When it is created, Then it stores the half-day's day, start and end.
- [x] Given an order (new or backfilled) read on `/en/orders/<ref>`, When its handover shows, Then the zone, the delay and the slot read in English (« Rest of Yaoundé · Delivery within 48 hours », « Bastos · Next-day delivery », « Saturday 12 Dec · 09:00 – 12:00 », the clock format of 12-03), and in French on `/fr` (« Reste de Yaoundé · Livraison sous 48 heures »).
- [x] Given existing orders with the French texts of 07-04, When the migration runs, Then their delay, rest-of-city and pickup half-day are filled from the text; Given a text it cannot read, Then the columns stay null and the page shows the frozen text.
- [x] Given `DELETE /v1/me` with `confirmation` « SUPPRIMER » or « DELETE », When the rest is right, Then the account is deleted; Given any other word, an empty one or a lower-case one, Then 400 `VALIDATION_FAILED` on `confirmation`.
- [x] Given `/en/account`, When the reader opens « Delete my account », Then the screen asks to type « DELETE », and on `/fr` « SUPPRIMER »; a word typed for the other language is refused on the page.

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Decisions

- **Facts beside the labels, not instead.** The French labels of 07-04 stay written and untouched: API clients read them, and they are the fallback when a fact is null. New orders write both.
- **The deletion word: either is accepted by the API.** `DELETE /v1/me` takes « SUPPRIMER » or « DELETE » whatever the language: the word proves intent, it is not a secret, and a reader who switches language with the dialog open is not refused. The page asks for its own word only and refuses the other (`deleteAccount(confirmation, word, …)`). Exact, upper-case, trimmed on the page; empty, lower-case or other words are 400 `VALIDATION_FAILED` on `confirmation`.
- **No « today » on an order.** The checkout says « Aujourd’hui » for today's half-day; an order is read later, so it always names the weekday (the facts keep the day, not « today »).
- **A city's rest reads as it was sold** (« Reste de Yaoundé » / « Rest of Yaoundé »), not the checkout's « Partout à » (review round 1, P3): a rest-of-city zone excludes the districts other zones name, so « Partout » would claim more than was bought.
- **An order's delay says what was bought** (« Livraison le lendemain » / « Next-day delivery », `orders.delays`), never « Demain » / « Tomorrow »: an order is read days later (review round 1, P3).
- **The deletion word is written once per language** (`delete.word`); the field label and the error interpolate `{word}` (review round 1, P3).
- **Backfill year.** A label has no year: the order's year in Douala, plus one when the slot's month is before the order's (a January slot of a December order). Impossible dates (« 31 févr. »), reversed hours and other wordings stay null.
- **The order words are copied into `orders`** (`restOf`, `cities`, `weekdays`, `slot`, from `checkout`), so the order page's client namespaces (`cart`: cart, book, orders) need not carry the whole checkout catalogue. Delays reuse `book.receive.delays`.
- **Meeting point with other branches.** 07-06 (seller parcels) and 14-05 / 12-02 (emails) build texts from the order's handover: when they land after 12-08 they should read `delay`, `restOfCity` and `pickupDay/From/To` in the recipient's language (`formatCalendarDay`, `formatClockRange`), the labels only as fallback. Nothing on this branch writes such a text today.
- **Tests were written before the code** for the API rule (account e2e red on « DELETE », then green) and the snapshot (unit red, then green); the migration test and the order-page tests were written with their code.

## Human to-do

- [ ] (before: deploy) `prisma migrate deploy` in production applies `20261212210000_order_handover_facts` (adds columns, backfills existing orders from their labels; reverse: `prisma/rollbacks/20261212210000_order_handover_facts.down.sql`). Deploy after 12-03.

## Acceptance Traceability

1. New delivery order stores delay and rest-of-city — `apps/api/src/orders/handover-choice.spec.ts::delivery to Bastos: the zone’s fee and the full snapshot` + `::« Reste de Yaoundé » covers a district no other zone names, by the partner`; `apps/api/test/checkout.e2e-spec.ts` (delivery case, `delay: 'NEXT_DAY'`).
2. New pickup order stores the half-day — `apps/api/src/orders/handover-choice.spec.ts::pickup on a slot offered…` + `::a slot on another day reads its weekday`; `apps/api/test/checkout.e2e-spec.ts::pickup « Samedi · 9 h – 12 h »-like slot…` (POST and GET `pickupWindow`).
3. Order page in the page's language — `apps/web/__tests__/checkout.test.tsx::/en: the pickup half-day, a city's rest and its delay in English`, `::/fr: the same facts in French`, `::the order page: the status from the catalogue…` (« Tomorrow »); browser check (Result).
4. Backfill and fallback — `apps/api/test/migrations/order-handover-facts.e2e-spec.ts::backfills what the labels of 07-04 say…`; `apps/web/__tests__/checkout.test.tsx::an old order whose label the migration could not read shows that label…`; dev database rows backfilled (Result).
5. API deletion word — `apps/api/test/identity/account.e2e-spec.ts::the word is « SUPPRIMER » or « DELETE »…`.
6. Page deletion word — `apps/web/__tests__/account.test.tsx::on /en the word is « DELETE »…`, `::deletion asks for « SUPPRIMER »…`, `::sends nothing for an invalid name, password or confirmation`; browser check (Result).

## Result

Implemented on `story-12-08-orders-and-confirm-word-bilingual`, branched from 12-03's `b6d0435` (commits 366861d story, 8b14b0a deletion word, e1e14b6 order handover facts, then this file).

Targeted checks (no full suite and no verify before the review, per the run's rule):
- API unit `src/orders/handover-choice.spec.ts`: 16 passed (4 red before the snapshot change).
- API e2e (binah-heavy): `test/identity/account.e2e-spec.ts` deletion block 4 passed (the new case red on « DELETE » before the DTO change); `test/checkout.e2e-spec.ts` 10 passed; `test/migrations/order-handover-facts.e2e-spec.ts` 1 passed.
- Web: `__tests__/checkout.test.tsx` 21 passed, `__tests__/account.test.tsx` + `__tests__/client-messages.test.ts` 47 passed.
- Typecheck api and web; `check-messages`, `check-native-elements`, `check-project-name`, `check-tokens` clean; commit hooks (typecheck with dependents, related tests, lint) passed.

Dev database: `prisma migrate deploy` applied the migration (deploy, never reset). The backfill read every existing order with a snapshot: « Demain » → `NEXT_DAY`, « Lundi 14 déc. · 9 h – 12 h » → 2026-12-14 540–720, « Aujourd’hui 11 déc. · 17 h 15 – 19 h » → 2026-12-11 1035–1140.

Browser check (`binah-serve`, new tab, servers released):
- `/en/orders/BNH-1112-0003` (delivery): « Bastos, Nlongkak, Etoa-Meki, Omnisport · Tomorrow », « Landmark: … »; `/fr`: « … · Demain ».
- `/en/orders/BNH-1212-0009` (pickup): « Monday 14 Dec · 9:00 – 12:00 · Bonapriso … »; `/fr`: « Lundi 14 déc. · 9 h – 12 h ». `/en/orders/BNH-1112-0005`, backfilled from « Aujourd’hui 11 déc. »: « Friday 11 Dec · 17:15 – 19:00 », at 390 and 1440 px, no horizontal overflow, no console error.
- `/en/account` « Delete my account » at 1440 px (dialog) and 390 px (inside « Data & security »): the field reads « Type DELETE to confirm », no « SUPPRIMER » on the screen; typing « SUPPRIMER » shows « Type DELETE, in capital letters. » and sends nothing. The account was not deleted.
- Dev accounts: `test.reader@binah.local` got a fresh password (kept outside the repository), its language set to `en` for the check and back to `fr`; the browser's dev session of `test.seller.0703@binah.local` was signed out to sign in as the reader.

### Rollback Notes

- `down.sql` drops the new columns; the frozen texts were never changed, so the old code reads every order as before.

## Review findings

### Round 1 — PASS (migration / data) — P1: 0
- [x] P3 apps/web/components/cart/order-view.tsx + messages `orders.restOf` — old « Reste de Yaoundé » orders now read « Partout à Yaoundé », which claims more than was sold — fix: « Reste de {city} » / « Rest of {city} » on the order page (`book.receive.restOf` wording).
- [x] P3 story AC 3 text vs implementation — align with the wording above.
- [x] P3 delays « Tomorrow »/« Today » shown on an order read days later — fix: order-specific delay words in `orders.delays` (« Livraison le lendemain » / « Next-day delivery », « Livraison le jour même » / « Same-day delivery »).
- [x] P3 migration test case 0008 claims a Douala time-zone check it does not discriminate — fix: relabel the comment (or make it discriminate); add a web fallback test for delivery (`delay: null`, `restOfCity: null`).
- [x] P3 messages `account.delete.field` / `errors.confirmation` hard-code the word — fix: `{word}` interpolated from `t("word")`, fr and en.
- [~] P3 `orders.cities` / `weekdays` / `restOf` duplicate `checkout.*` — accepted (client namespace size, RULES « duplication over wrong abstraction »).
