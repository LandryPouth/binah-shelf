# Epic 17 — Retours

## Status: planned — after the MVP

Planned on 14/12/2026 at the owner's request, after epic 08's decision 9 (« remboursement partiel simple au MVP ; le système de retours complet = epic à part »). Not run before the MVP is live. Research: `docs/plans/payment-mmgate.md` §10 (refund reasons) and Sources below.

## Intent

- Problem: at the MVP (epic 08), a reader refunded for a wrong or damaged book keeps it, the shop loses the copy, and no shop can offer returns for a change of mind. *(user-stated: owner, 14/12/2026; repo-observed after epic 08: `Refund` has no link to a returned copy)*
- Actors: a reader on a phone in Yaoundé; a shop that delivers itself (07-08) or serves at its counter; the owner, last resort.
- Success signal: Aïcha brings back the damaged « Ville cruelle » to Page 237's counter, says her return code, the copy goes back into stock and her refund leaves at once; another reader returns a duplicate gift within Feuillets' 7-day policy and is refunded on reception, minus the pickup he chose.
- Appetite: 5 stories.
- No-gos: a delivery network or courier accounts (07-08); return labels or parcel carriers; restocking fees; returns of anything but books bought on Binah Shelf. Must not change: 09-01's handover code; 08-07's refund amounts for shop-fault reasons; rule R4's closed list (convenience returns are the shop's own offer, never a dispute reason).
- Assumptions: (value, riskiest) some shops will offer convenience returns as a selling point — tested by 17-02 (share of shops choosing a policy in the first month); (feasibility) a return code mirrors the handover code safely — tested by 17-01; (usability) a reader understands who pays the trip before confirming — tested by 17-04.

## Research (14/12/2026)

| Place de marché | Retour pour défaut | Changement d'avis | Qui paie le retour | Remboursement |
|---|---|---|---|---|
| Vinted | après accord du vendeur ou de Vinted | non (sauf vendeurs pro, 14 jours) | l'acheteur, le plus souvent ; 5 jours ouvrés pour l'envoyer | à réception |
| eBay | oui (30 jours) | selon la politique du vendeur | le vendeur si non conforme | 2 jours ouvrés après réception |
| Back Market | oui | oui, 30 jours, gratuit | la plateforme / le vendeur | 3 jours ouvrés après réception |
| Jumia (autres pays) | 7 jours (mauvais article, endommagé, défectueux, contrefait) | non | — | après contrôle |

Ce qu'on en retient : le remboursement suit la **réception** ; le changement d'avis est **une politique du vendeur**, affichée avant l'achat ; le vendeur paie le retour **quand c'est sa faute** ; l'état est **constaté à réception**, contestable. Sources : vinted.com/help/272, vinted.com/help/465, ebay.com/help/policies/ebay-money-back-guarantee-policy (id 4210), help.backmarket.com (360026820453, 4409695847698), vendor.jumia.com (?p=405), consultées le 14/12/2026.

## Backbone

Backbone: the shop asks for the book back → the reader brings it → the shop checks it in with a code → the copy is back in stock → the refund leaves → shops offer change-of-mind returns → pickups and who pays → condition disputes

```text
s1
├── s2
│   └── s3
│       └── s4
└── s5
```

- s1 is the walking skeleton: a dispute agreed with « Je reprends le livre » → return code on the reader's page → the shop types it → stock movement `RETURN` → 08-07's refund leaves.
- s2 (policy) → s3 (convenience return) → s4 (pickup, who pays). s5 (condition at reception) builds on s1 and needs s3 for the 50 % cap.

## Boundaries

- allowed: `apps/api/src/returns` (new) → `orders/public`, `disputes/public`, `payments/public` (refund states), `inventory/public` (stock movement), `shops/public` (policy, zones), `notifications/public`, `audit/public`, `common`, `prisma`, `packages/shared`.
- writes: `ReturnRequest`, `ReturnCodeAttempt` only from `returns`; stock only through `inventory/public`; refunds only through `payments/public`.
- forbidden: `returns` → `ledger`; `payments` → `returns` (it reads `AWAITING_RETURN` refunds by their own state); `apps/web` deciding a window, a payer or an amount.

approved by: Assumption (owner absent 14/12): same split as `disputes` and `payments`; to be confirmed when the epic starts.

## Stories

1. [story-17-01-bring-a-book-back](story-17-01-bring-a-book-back/spec.md) — walking skeleton: a shop that wants its book back gets it at the counter with a return code; stock back; refund on reception *(STRICT)*
2. [story-17-02-shop-return-policy](story-17-02-shop-return-policy/spec.md) — each shop's change-of-mind policy (none, 3, 7, 14 days), shown before paying and copied on the order *(STANDARD)*
3. [story-17-03-change-of-mind-return](story-17-03-change-of-mind-return/spec.md) — the reader returns a book within the shop's policy, no justification; escrow held or debt after release *(STRICT)*
4. [story-17-04-pickup-and-who-pays](story-17-04-pickup-and-who-pays/spec.md) — the shop fetches the book at its district price; the shop pays when at fault, the reader otherwise, shown before confirming *(STRICT)*
5. [story-17-05-condition-at-reception](story-17-05-condition-at-reception/spec.md) — « Conforme » or « Pas dans l'état rendu » with photos, a capped reduction, the reader's disagreement as a return dispute *(STRICT)*

## Links with other epics

- Epic 08: refunds (08-07) gain `AWAITING_RETURN`; a return after release uses the shop's debt (decision 5); the escrow keeps a returned book's share held until reception when not yet released (08-04).
- Epic 09: the shop's « Rembourser » (09-04) gains « Je reprends le livre »; `RETURN` disputes use 09-05's owner queue.
- Epic 05: stock movement reason `RETURN`.
- Epic 18: returns produce facts (bad-faith condition claims decided by the owner, returns never brought on a shop-fault reason do not count against the reader).

## Decisions

- Assumption (owner absent 14/12): on a convenience return the service fees are not refunded (the service was used), delivery never; on a shop-fault return everything is refunded as in 08-07.
- Assumption (owner absent 14/12): a reduction for condition at reception is capped at 50 % and only on convenience returns.

## Readiness

ready as a plan — after the MVP; plan.md/tasks.md of s2–s5 are written when the epic starts. Boundaries to confirm then.
