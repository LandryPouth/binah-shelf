# Story 03-06 — « Vendre sur Binah Shelf »

## Status

planned

**Mode:** FAST · **Must land first:** story 03-01 (the `/sell/onboarding` route). Runs beside every other story.

A bookseller who wonders whether to sell on Binah Shelf reads, on `/sell` (boards Vendre, Vendre-mobile), how it works and what it costs, and taps « Ouvrir ma boutique » → `/sell/onboarding` (signed out → sign-in, then back).

- Sections of the board, with true figures only: hero « Votre rayon, ouvert à tout le pays. », the tariff block at **10 %** (rule A1; example « Les Impatientes » 7 500 F → commission 750 F → 6 750 F versés), « Comment ça se passe » (Publiez, Acceptez, Remettez, Encaissez), the table « Ce que Binah Shelf fait, ce que vous gardez », « Prêt à ouvrir ? ».
- The commission and the example are computed from one constant in `packages/shared` (the one the home's « 10 % de commission » uses), never typed twice.
- Board copy that is not yet true is rewritten or left out: « Un SMS à chaque commande » → « Un message à chaque commande »; « prévient par SMS » → « prévient »; « sous 48 h après la remise » only if epic 08 commits to it, otherwise « après la remise ».
- The home's « Vendre » links (`apps/web/components/home/{seller-call,bookshops}.tsx`, today `routes.seller`) and the reader navigation lead to `/sell`.

Assumption (unconfirmed): `/sell` promises « Validation sous 48 h » and shows neither the pilot counter (« 8 boutiques à Yaoundé et Douala · ouverture de 20 places en janvier ») nor the testimonial of « Les Bouquins d'Essos », which are not real yet. Question to the human: keep the 48 h promise, and is there a real quote and a real count to show?

## Acceptance Criteria

- [ ] Given `/sell` at 390 px and 1440 px, when rendered, then it matches boards Vendre and Vendre-mobile with 10 %, the example 7 500 F → 750 F → 6 750 F, and no pilot counter or testimonial.
- [ ] Given a signed-out visitor, when they tap « Ouvrir ma boutique », then they sign in and land on `/sell/onboarding`.
- [ ] Given the home, when « Vendre sur Binah Shelf » is tapped, then `/sell` opens.
- [ ] Given the commission constant changed in a test, when `/sell` renders, then the rate and the example follow.

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Result
