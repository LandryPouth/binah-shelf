# Story 18-02 — La fiabilité se voit

## User Value

A reader choosing between two shops sees at a glance which one keeps its promises: « Très fiable · 120 commandes remises » on its storefront, and a small badge on its offers and on result cards. A shop handing over a parcel sees the level of that reader — only while the order is alive and 30 days after, as in bethl. A new shop reads « Nouvelle boutique », never a blank or a warning.

**Must land first:** 18-01.

## Requirements

- Storefront header: level badge + counters (« Très fiable · 120 commandes remises · 0 litige perdu sur 12 mois »); « Nouvelle boutique » for « Nouveau »; « À surveiller » is **not** shown publicly (only to the shop itself and the owner) — the public sees no badge then (principle: never devastating).
- Book page offers (P5) and search/result cards (06, 16-01): a compact badge « Très fiable » or « Nouvelle boutique » on the offer's shop line; nothing else.
- Shop side: the reader's level and counters on the parcel page, from payment to 30 days after handover; each read journaled (as bethl 40-03); the reader sees how many shops read it on 90 days.

## Acceptance Criteria

- [ ] Given Page 237 « Très fiable », When a reader opens its storefront and a book page offering its copy, Then both show the badge and the counters on the storefront.
- [ ] Given a shop « À surveiller », When the public views it, Then no badge is shown, while the shop and the owner see the level.
- [ ] Given an order handed over 31 days ago, When the shop opens it, Then the reader's level is no longer shown.
- [ ] Given the storefront, offers and cards at 390 px and 1440 px in `/fr` and `/en`, When rendered, Then badges use shadcn `Badge` and the design tokens only.

## Edge Cases

- A shop that is both partner (08-08) and « Très fiable »: one badge, « Très fiable »; partner is not a public label.

## Out of Scope

Ranking (18-03).
