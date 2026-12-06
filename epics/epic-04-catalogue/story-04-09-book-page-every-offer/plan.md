# Plan — Story 04-09

## Implementation Context

Likely files:
- API: `apps/api/src/catalog/{book-page,book-page.dto,books.service,books.controller,in-stock-copies}.ts` (offers read through the seam: `copyDetails` and the in-stock rule, never a second copy query), `catalog/edition-label.dto.ts`, `catalog/book-page.spec.ts`;
- web: `apps/web/app/(reader)/books/[slug]/{page,copy-details,copy-photos,book-sheets}.tsx`, `other-copies.tsx` removed (`trash`), a new `offers.tsx` (« Où l'acheter », the rows and the `GlassBar` line), `apps/web/lib/books.ts`, `components/catalog/keep-heart.tsx` (one heart per offer row), `messages/fr.json` (book page keys);
- tests: `apps/api/test/books.e2e-spec.ts` (rewritten from 06-03's P5 cases), `apps/web/__tests__/{book-page.test.tsx,books-client.test.ts}`, `apps/api/test/shelf.e2e-spec.ts` (unchanged, must stay green);
- generated: `apps/api/openapi.json`, `packages/openapi-client/src/schema.ts`;
- docs: `docs/product/business-rules.md` (P5), `RULES.md` (the book page line), `docs/roadmap.md` row 06 « (règle P5) » wording, boards `docs/design/maquette/Livre*.dc.html` (and the online canvas).

Search anchors: `lastCopy`, `otherShopsCount`, `otherCopies`, `sameShopCopy`, `OTHER_COPIES_MAX`, `router.replace` of the canonical listing, `rule P5`, `KeepHeart`, `Livre-exemplaire-mobile`.

Execution mode: `STANDARD`. A public read endpoint and page are reshaped, with no migration, auth change or money. The public-copy rule is reused, not rewritten. Scout pre-step: `no`.

Avoid: `search.service.ts` and the search, home and live-search cards (04-10); the selling form (04-07); `in-stock-copies.ts`'s public rule itself (04-08 simplifies it, epic 05-02 changes `IN_STOCK`). Only call it here.

Validation focus: only public, in-stock copies are listed (draft, withdrawn, 0, pending shop); order cheapest then oldest; photo URLs through `allowedPhotoUrl`; description rendered as text; both widths.

## Decisions

- **Décidé par le propriétaire le 05/12/2026:** one book page, same format for every book, listing each shop's offer with its own photos, condition and description. This replaces rule P5 (06-03).
- Offers are rows, not cards. `RULES.md` « No cards » and `ui-rules.md` still hold. The owner's « card » means the search result (04-10).
- Only in-stock offers are listed; a sold-out or withdrawn copy is not. Reason: « customers just want to find the book »; a dead offer is noise.
- `?listing=` is kept as an anchor, not a canonical address. Reason: shelves, the store page, home and old links point to copies.
- No paging of offers. Reason: pilot scale (a few bookshops, `docs/project-context.md`). Assumption to revisit past 50 shops for one book.
- **Boards approved by the owner on 05/12/2026** (Livre, Livre-mobile, Livre-exemplaire-mobile, commit f5de76a). Confirmed with them: the header photo is the cheapest offer's main photo, the generated cover when it has none (the same rule as 04-10's card); the marked row says « Celui que vous avez ouvert ».
- Computer: two columns (the cover and the edition's details on the left, sticky; header, « Résumé » and « Où l'acheter » on the right) and no `GlassBar`: the offers are in view. Phone: « Résumé » and « Le livre » are rows opening a drawer (minimal first), the `GlassBar` leads to « Où l'acheter ».
- No « Ajouter au panier »: epic 07 adds it per offer; nothing is drawn or coded for it here (the boards' `panier` prop is off by default).
- The edition's details stay flat fields of the page (`isbn`, `publisher`, `publishedYear`, `format`, `pages`) rather than a new `editions` object: one shape fewer for the client, the same meaning. They are null when the offers are of several editions; then each offer carries its label. Offers are labelled only when *they* span several editions, not merely when the work has several: a work whose every offer is one edition shows that edition's details. The language is a header tag, no longer a details row.
- The API no longer reads `?listing=`; the web marks the offer through `markedOffer` (`apps/web/lib/books.ts`), only when it is one of the offers. Nothing about a gone copy is shown, and the address is never rewritten (the old redirect to the canonical copy is removed).
- An offer has no `photoUrl`: `photos[0]` is the main photo (a legacy `photoUrl` is folded in by the API when the copy has no `ListingPhoto`).
- The hearts' first state: one `GET /shelf` for the page (`readKeptIds`) instead of one call per offer; signed out, nothing is read.
- Review round 1: `GET /v1/shelf/{listingId}` is removed (its only caller was the one-copy page's heart; no web, mobile or doc caller is left; `PUT`/`DELETE` on the same path stay). « Dernier exemplaire » keeps its per-shop meaning: quantity 1 and no other offer of that shop on the page. The description clamps to three lines at both widths and « Lire la suite » shows only when the text really overflows (measured, not guessed from its length).
- `rayon` and `language` stay non-null in the DTO until 04-07 lands (it makes them nullable and the reads null-safe).

## Test Plan

- TDD e2e criteria 1–4 on the API, Vitest for the page (offer rows, empty state, drawer, anchor), `cdt` at 390 and 1440 px on a seeded book with three shops and on one with none.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | every offer, cheapest first, P5 fields gone | `apps/api/test/books.e2e-spec.ts::lists every shop's offer cheapest first` |
| 2 | only public in-stock copies | `apps/api/test/books.e2e-spec.ts::drafts, withdrawn, sold-out and pending shops are not offers` |
| 3 | edition labels | `apps/api/test/books.e2e-spec.ts::two editions label each offer` |
| 4 | `?listing=` anchor | `apps/web/__tests__/book-page.test.tsx::the listing in the address is marked`; e2e: another book's id is ignored |
| 5 | none in stock | `apps/web/__tests__/book-page.test.tsx::no offer shows the empty state`; `cdt` |
| 6 | mobile drawer | `apps/web/__tests__/book-page.test.tsx::an offer's drawer`; `cdt` at 390 px |
| 7 | heart per offer | `apps/api/test/shelf.e2e-spec.ts` (green); `apps/web/__tests__/book-page.test.tsx::one heart per offer` |
| 8 | P5 rewritten | review of `docs/product/business-rules.md` and `RULES.md` in the diff |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge. The API and page go back to one copy per page (06-03), and no data changes.
