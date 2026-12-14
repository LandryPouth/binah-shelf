# Epic 18 — Réputation : points et sanctions

## Status: planned — just after the MVP

Planned on 14/12/2026 at the owner's request, to run just after the MVP is live. Its facts come from epics 08 (payment, refunds, trust option), 09 (handover, disputes), 10 (moderation, reports) and 17 (returns, when it lands).

## Intent

- Problem: today nothing tells a reader which shop keeps its promises, nothing tells a shop which reader comes to collect, and nothing slows down someone who abuses the system; the trust option of epic 08 counts only one pair's history. *(user-stated: owner, 14/12/2026; repo-observed: no `Review` or rating model in `apps/api/prisma/schema.prisma`)*
- Actors: a reader on a phone in Yaoundé; a shop; the owner (decisions, appeals, closures).
- Success signal: a reader sees « Très fiable · 120 commandes remises » on Page 237's storefront and its offers; that shop comes a little higher among equally relevant results without hiding Feuillets, opened 3 weeks ago; a reader and a shop who each lose two disputes in 90 days get the same notice, and it ends.
- Appetite: 7 stories.
- No-gos: paid promotion; a public « bad » label; a sanction decided by a machine alone (suspension and closure are confirmed by the owner); stars melted into the reliability level; a reader's level shown to the public. Must not change: price order of offers on the book page (P5) — reliability is a tie-break only; the sorts « Prix » and « Nouveautés ».
- Assumptions: (value, riskiest) a visible level changes which shop readers choose without starving new shops — tested by 18-02 and 18-03 (orders to shops < 90 days old before / after); (feasibility) bethl's facts-only level transfers to both sides — tested by 18-01; (usability) a sanctioned person understands why and until when — tested by 18-05.

## Owner's principles (14/12/2026, they take precedence)

1. The best are rewarded.
2. Nobody games the system: fake reviews, fictitious orders between accounts, abusive disputes, shops that recreate themselves.
3. No monopoly: everyone gets a chance, new shops included.
4. Anyone can be sanctioned, readers and shops **at the same pace** (one scale, same thresholds and durations), never devastatingly: graduated, temporary, with points recovered.
5. Closing a shop is a separate option, for scams only: the owner's decision, with appeal.

## What exists

**In bethl (read-only, `~/dev/saas/bethl`)** — reused, adapted:

| bethl | What | Reused here |
|---|---|---|
| epic 40, 40-03 `apps/api/src/reviews/reliability-rules.ts` | level from facts only: `(done + 2.7) / (done + faults + 3)`, « Nouveau » under 3 facts, Très fiable ≥ 0.95, Fiable ≥ 0.85, faults expire after 12 months, « Nouveau » never negative | the formula, levels and expiry (18-01), extended to **both** sides with one table |
| 40-03 | the other side reads your level only during the request + 30 days, each read journaled | the shop reads the reader's level from payment to 30 days after handover (18-02) |
| 40-01 / 40-02 | blind two-way ratings with tags, stars only from 3 distinct raters | 18-04 |
| 66-07 | one rating counted per pair | 18-04, and the pair rule for facts (18-01) |
| 66-03 | warn / suspend, one appeal in 14 days decided by another admin, banned identifier hashes | 18-05 (appeal), 18-06 (hashes) |
| 66-06 | fraud signals open a case, never an automatic block (serial disputes, same device, account pairs) | 18-06 |

What bethl does not have, and this epic adds: one **symmetric** scale (bethl's faults differ per side), graduated temporary steps with early recovery, a bounded ranking boost with diversity and a slot for new shops, advantages tied to the level (trust option, proof waived).

**In binah** — sources of facts: 09-04/09-05 disputes with `decidedAgainst` (changed 14/12), 08-07 refunds, 08-08 trust option (pair history), 10-04 listing withdrawals, 10-05 reports, 07 acceptance deadline and cancellations, 14-02 text guard, 14-03 per-account limits. Search: `apps/api/src/catalog/search.service.ts` (relevance tiers), `discover-rank.ts` (badges and named constants, 16-03), 16-01 price range.

## Research (14/12/2026)

| Place de marché | Ce qui est mesuré | Effet | Nouveaux |
|---|---|---|---|
| eBay seller levels | défauts (≤ 2 %), retards, litiges sur 3 ou 12 mois ; « Below Standard » seulement si les défauts viennent de plus de 4 acheteurs | visibilité, frais, badge Top Rated | évalués seulement au-delà d'un volume minimum |
| Airbnb Superhost | note ≥ 4,8, réponse ≥ 90 %, annulations < 1 %, ≥ 10 séjours, revu chaque trimestre sur 12 mois | badge, filtre | pas de pénalité sans volume |
| Etsy | « customer and market experience score » parmi les critères de classement | remontée bornée | **score neutre** pour une nouvelle boutique, jamais pénalisée |
| Vinted | pertinence par défaut : attrait de l'annonce, requête, historique ; mise en avant payante (« boost ») | pas de rang par fiabilité publié | — |
| Jumia | Seller Score sur 5 (expédition, retours, notes) affiché sur la page produit | sous 3 : trafic restreint et frais majorés ; ≥ 3,5 pour les produits sponsorisés | — |
| Google Shopping | notes vendeur affichées seulement avec assez d'avis sur 12 mois | étoiles, signal de qualité | rien n'est affiché avant le seuil |

Ce qu'on en retient : des **faits**, pas des impressions ; un **minimum de volume** avant tout jugement ; le nouveau est **neutre** ; l'effet sur le classement est **borné** ; les pénalités lourdes (Jumia : frais majorés) sont ce qu'on évite (principe 4). Sources : ebay.com/help (seller performance standards), airbnb.com/help (Superhost), etsy.com/seller-handbook (search ranking), vinted.com/help/409, vendor.jumia.com/?p=523 et ?p=433, vendorhub.jumia.com.ng/?p=28642, support.google.com/google-ads (seller ratings), consultées le 14/12/2026.

## The scale (both sides, one table — 18-01, 18-05)

| Fact | Weight | Reader | Shop |
|---|---|---|---|
| Order handed over without a dispute lost | +1 handed over | ✓ | ✓ |
| Dispute decided against | 1 | ✓ | ✓ |
| Bad faith ticked by the owner (false claim / false refusal) | 2 | ✓ | ✓ |
| Paid order abandoned (reader) / cancelled or never handed over (shop) | 1 | ✓ | ✓ |
| Pickup slot missed without notice (reader) / acceptance deadline missed (shop) | 0.5 | ✓ | ✓ |
| Report found abusive (reader) / listing withdrawn as misleading (shop) | 1 | ✓ | ✓ |

- Level (12 months): Nouveau (< 3 facts, neutral) · Très fiable (≥ 0.95) · Fiable (≥ 0.85) · À surveiller (below; never shown publicly).
- Steps (90 days): ≥ 2 points avertissement · ≥ 4 limites 14 jours · ≥ 6 suspension 30 jours confirmée par le propriétaire. Same for both. Early recovery: 5 orders without fault lower a step.
- Appeal: one per fault or step, within 14 days. Closure for a scam: off the scale (18-06).

## Search and visibility (18-02, 18-03 — owner's request of 14/12)

- **Seen**: storefront header « Très fiable · 120 commandes remises · 0 litige perdu sur 12 mois »; a compact badge on offers (book page) and on result cards (06, 16-01); « Nouvelle boutique » for a shop without history — never blank, never a warning.
- **Bounded boost**: in the default « Pertinence » sort only, inside a relevance tier of `search.service.ts` (Très fiable +1, Fiable 0, Nouveau 0, À surveiller −1, as a secondary key). Never a filter; a tier is never crossed, so a more relevant book always stays above. « Prix » and « Nouveautés » unchanged.
- **Book page (P5)**: offers stay by price; reliability only breaks ties at the same price. 16-01's « N boutiques · min – max » is unchanged.
- **Diversity**: at most 2 consecutive results led by the same shop; at most 30 % of a first page from one shop when others are relevant.
- **New shops' chance**: a shop approved < 90 days with a relevant result gets one of the first 10 places, rotating by a daily seed among eligible new shops.
- Weights are named constants in `discover-rank.ts`, changed by a story, never a hidden knob.

## Propositions (my own ideas, for the owner)

1. **Rattrapage** — 5 orders handed over without fault lower a sanction step early. *Why:* principle 4 « récupération des points » by doing well, not only by waiting; it rewards the behaviour we want. → 18-05.
2. **Neutral « Nouveau » plus a reserved place** — a new shop is never below « Fiable » in any effect and gets one of the first 10 places. *Why:* principle 3; Etsy's neutral score shows it works; without it the boost would freeze the market on the first shops. → 18-01, 18-03.
3. **« À surveiller » never public** — the public sees no badge rather than a bad one; only the person and the owner see it. *Why:* never devastating (principle 4); a public mark kills a small shop for one bad month. → 18-02.
4. **A fact needs a pair-diverse history** — one handed over counts per (reader, shop) per 30 days, ≥ 1 000 F, never between accounts sharing a phone, payout number or network. *Why:* principle 2: fictitious orders between one's own accounts cost fees and still give nothing. → 18-01, 18-06.
5. **Stars kept apart from reliability** — ratings are shown, never melted into the level nor used for ranking. *Why:* facts cannot be faked by friends; stars can (bethl made the same choice). → 18-04.
6. **The level opens concrete advantages** — trust option by level (not only per pair), a « Très fiable » reader's small claims need no photo, « partenaire » suggested after 6 months « Très fiable ». *Why:* principle 1, the best are rewarded in what they feel (money sooner, being believed). → 18-07.
7. **Suspension never cuts current money** — a suspended shop's open orders continue to handover and payout. *Why:* never devastating, and readers who already paid are not hurt. → 18-05.
8. **Closed shops cannot come back unseen** — hashes of phone and payout number of a shop closed for a scam refuse a new shop and open a case. *Why:* principle 2 « boutiques qui se recréent ». → 18-06.
9. **Public ladder** — the scale and steps are in the FAQ, for both sides. *Why:* a rule people know prevents more than a rule they discover when punished. → 18-05.

## Backbone

Backbone: facts are collected → each person sees their level → others see it → it ranks, fairly → ratings → sanctions and appeal → anti-abuse and closure → advantages

```text
s1
├── s2
├── s3
├── s4
└── s5
    ├── s6
    └── s7
```

- s1 is the walking skeleton: events → facts → level → « Ma fiabilité » page, for both sides.
- s2, s3, s4 each read s1's level and touch disjoint areas (storefront/offers, ranking, ratings). s6 and s7 need s5's steps.

## Boundaries

- allowed: `apps/api/src/reputation` (new) → `orders/public`, `disputes/public`, `moderation/public`, `payments/public`, `shops/public`, `notifications/public`, `audit/public`, `common`, `prisma`, `packages/shared`; `catalog` → `reputation/public` (the level read for ranking, 18-03); `payments` → `reputation/public` (trust eligibility, 18-07).
- writes: `ReliabilityFault`, `ReliabilityFact`, `Rating`, `SanctionStep`, `Appeal`, `ReputationSignal`, `BannedIdentifier` only from `reputation`.
- forbidden: `reputation` → `catalog` internals; any module writing reputation tables; `apps/web` computing a level, a step or a boost.

approved by: Assumption (owner absent 14/12): same pattern as `disputes` and `payments`; to be confirmed when the epic starts.

## Stories

1. [story-18-01-reliability-facts-both-sides](story-18-01-reliability-facts-both-sides/spec.md) — walking skeleton: facts from orders, disputes and moderation give one symmetric level; each person sees theirs with its reasons *(STRICT)*
2. [story-18-02-reliability-you-can-see](story-18-02-reliability-you-can-see/spec.md) — badge on the storefront, offers and result cards; « Nouvelle boutique »; the shop sees the reader's level for the order's life *(STANDARD)*
3. [story-18-03-rise-without-monopoly](story-18-03-rise-without-monopoly/spec.md) — bounded boost inside relevance, diversity, a place for new shops; price order kept on the book page *(STANDARD)*
4. [story-18-04-blind-ratings-after-handover](story-18-04-blind-ratings-after-handover/spec.md) — blind two-way ratings, stars from 3 raters, kept apart from the level *(STANDARD)*
5. [story-18-05-graduated-sanctions-and-appeal](story-18-05-graduated-sanctions-and-appeal/spec.md) — warning, limits, suspension, same thresholds both sides, early recovery, one appeal *(STRICT)*
6. [story-18-06-anti-abuse-and-scam-closure](story-18-06-anti-abuse-and-scam-closure/spec.md) — signals open owner cases; closure for scam with reason, refunds and appeal; banned hashes *(STRICT)*
7. [story-18-07-reliability-opens-advantages](story-18-07-reliability-opens-advantages/spec.md) — trust option by level, proof waived for reliable readers, « partenaire » suggested *(STANDARD)*

## Links with other epics

- Epic 06 / 16: ranking in `search.service.ts` and `discover-rank.ts` (18-03); 16-01's price range unchanged; 16-03's shelves use the same boost and diversity.
- Epic 08: 08-08's trust option gains level eligibility and suspension during a step (18-07); closure refunds through 08-07.
- Epic 09: `decidedAgainst` and the owner's « mauvaise foi » tick on 09-05's decision (added by 18-01 as a field read through `disputes/public`).
- Epic 10: 10-04 withdrawals, 10-05 reports as facts; the owner's case queue.
- Epic 17: returns give facts (a condition claim decided in bad faith).

## Decisions

- Facts only for the level, ratings apart (bethl 40-03's choice, Proposition 5).
- Assumption (owner absent 14/12): weights, thresholds (2 / 4 / 6 points in 90 days) and durations (14 / 30 days) as in the scale; to be tuned with real data after one month.
- Assumption (owner absent 14/12): the boost is ±1 inside a relevance tier, diversity 2 in a row, new-shop place in the first 10 for 90 days.
- Assumption (owner absent 14/12): appeals decided by the owner alone until there is a second admin.

## Readiness

ready as a plan — just after the MVP; plan.md/tasks.md of s2–s7 are written when the epic starts. Boundaries and the scale's numbers to confirm then.
