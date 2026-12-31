# Story 08-12 — Régler les taux dans le guichet

## User Value

Since 08-03 each order carries its « Frais de service », at rates only a redeploy can change. The owner reads MMGate's real fees after the tests and must be able to set them alone: in « Réglages », he sees the commission, the provider's fee and the reader's share, what they give on 10 000 F of books, who changed them and why. He changes them with a reason; the next orders follow, those already placed never move. What shops read about their money follows too.

**Must land first:** 08-03. Numbered last, run right after it, before readers can pay. Takes over 10-06.

## Requirements

- `PricingSetting`, append-only, owned by `pricing`: `id` (uuid), `position` (integer, unique), `commissionRateBps` (0–3 000, step 50), `providerFeeBps` (0–1 500, step 10), `buyerShareBps` (0–10 000, step 500), `reason` (10–300 characters), `createdById`, `createdAt`. Bounds and steps are CHECKs too. No code updates or deletes a row.
- **The current rates are the row with the highest `position`; with no row, the env values of 08-03**, marked « Par défaut ». Nothing is seeded. A bad env value still stops the API, even when a row exists. `Pricing.current(db)` keeps its signature: its callers do not change.
- `GET /v1/admin/settings/pricing`: the current rates, `id` (null by default), `source` (`SETTING` or `DEFAULT`), `changedAt`; the example on 10 000 F of books without delivery (reader pays, shop receives, our commission, provider's fee expected), computed by 08-03's `serviceFees`; the last 20 changes, newest first (rates, reason, « Vous » or the name, date).
- `PUT /v1/admin/settings/pricing` `{ commissionRateBps, providerFeeBps, buyerShareBps, reason, basedOnId }`, `basedOnId` being the `id` read by the form (null by default). In one transaction, under one advisory lock: read the current rates; if their id is not `basedOnId`, 409 `PRICING_STALE` with the current ones in `details`; if the three values are the same, 409 `PRICING_UNCHANGED`; else insert the row (`position` + 1) and the journal line `PRICING_CHANGED` (the three values before and after, the reason). The answer is that of the GET.
- Both routes are `@Roles('ADMIN')`: 404 for anyone else, and the guichet's second factor, as every admin route.
- The journal shows these rates in percent. `COMMISSION_RATE_CHANGED`, which nothing ever wrote, is replaced by `PRICING_CHANGED`.
- `GET /v1/pricing`, public: `{ shopRateBps }`, the shop's part of the total rate (`round((commission + provider) × (10 000 − reader's share) / 10 000)`), nothing else. `/sell`, the listing studio's preview and the sellers' help follow it, at every visit: 0, the texts of 08-03, worded to stay true when there is no fee at all (« S’il y a des frais de service, le lecteur les paie en plus »); above 0, the rate the shop pays; not readable, a sentence that promises nothing.

## Numbers

| Rates (commission + provider, reader's share) | 10 000 F of books: reader pays | Shop receives | Commission | Provider's fee expected | `shopRateBps` |
|---|---|---|---|---|---|
| 10 % + 3 %, 100 % | 11 300 | 10 000 | 1 000 | 300 | 0 |
| 10 % + 3 %, 50 % | 10 650 | 9 350 | 1 000 | 300 | 650 |
| 8 % + 3 %, 50 % | 10 550 | 9 450 | 800 | 300 | 550 |
| 10 % + 0 %, 100 % | 11 000 | 10 000 | 1 000 | 0 | 0 |

## Acceptance Criteria

- [x] 1. Given no change saved, When the owner opens « Réglages », Then he reads the env values, « Par défaut », and the example of the table.
- [x] 2. Given he saves 8 %, 3 % and 50 % with « tarif pilote », Then one row and one `PRICING_CHANGED` line (before, after, reason) exist, the page shows them with the date and « Vous », and the next order of 13 000 F has a reader's fee of 715 F and a shop's fee of 715 F; an order placed before keeps its own.
- [x] 3. Given 30.5 %, 7.3 %, a provider's fee of 15.1 % or 2.55 %, a share of 52 %, a reason of 9 characters, or the same three values, When saved, Then 400 or 409 `PRICING_UNCHANGED`, no row and no line; and the database refuses the same values written directly.
- [x] 4. Given two forms opened on the same rates, When both are saved, one after the other or at the same time, Then one succeeds and the other gets 409 `PRICING_STALE`: her form shows the rates of now, and nothing is overwritten.
- [x] 5. Given a change saved while an order is being placed, When both end, Then the order has the three old rates or the three new ones, never a mix; and a reader who saw the old fee gets 409 `SERVICE_FEE_CHANGED` (08-03) if hers is no longer the same.
- [x] 6. Given a reader, a seller or someone signed out, When they call the admin routes, Then 404; Given an admin without the second factor, Then 403 `SECOND_FACTOR_REQUIRED`.
- [x] 7. Given a reader's share of 100 %, then 50 % (10 % + 3 %), When a seller opens `/sell`, the listing studio and the help, Then they read that they receive their whole price, then that 6,5 % of the books is theirs to pay; and no page promises the whole price when the rates cannot be read.
- [x] 8. Given a bad env value and a saved change, When the API starts, Then it refuses.
- [x] 9. Given « Réglages », its form, its confirmation and the seller texts at 390 px and 1440 px in `/fr` and `/en`, When rendered, Then each shows what plan.md lists, with shadcn components only and no horizontal overflow; the tab is reachable on a phone's strip; every field has a label and its own error, and « 8,5 » and « 8.5 » are both read.

## Edge Cases

- The answer to a save is lost and he saves again: 409 `PRICING_STALE`, whose « rates of now » are the ones he wanted.
- Commission and provider's fee at 0: no fee for anyone. Allowed; the confirmation shows it.
- The admin's account is deleted later: the row and the line stay, the name reads « Compte supprimé ».
- A seller page already open when the rates change shows the old split until it is loaded again; the order and the parcel are always exact.

## UX

No board draws « Réglages »: plan.md lists what it shows. Layout of « Traduction » (guichet); `AlertOverlay` with a reason, as « Confirmer la remise ».

## Out of Scope

A rate per shop or per period, a change planned ahead, a minimum fee; MMGate's fees actually paid (08-09 compares them); the other settings (hold, answer time) stay env values.
