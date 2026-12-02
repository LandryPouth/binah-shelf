# Plan — Story 04-04

## Implementation Context

Likely files:
- migration `<ts>_reference_moderation` (statuses, proposer and review columns, duplicate columns, indexes `(status, submittedAt)`);
- `apps/api/src/catalog/{edition-proposals.service,isbn,similar-references}.ts`, `catalog/public/index.ts` (propose, patch pending, similar, seller search including own pending), `in-stock-copies.ts` (approved edition and work);
- `apps/api/src/listings/seller-editions.controller.ts` (seller routes, guards; calls `catalog/public`);
- `apps/api/src/catalog/books.service.ts` (404 for a pending or refused work);
- tests: `apps/api/src/catalog/isbn.spec.ts` (checksums, 10 → 13), `apps/api/test/edition-proposals.e2e-spec.ts`;
- web: `apps/web/components/seller/edition-picker*.tsx`, `apps/web/components/seller/edition-proposal.tsx`, `fr.json` (`editionProposal`), `apps/web/__tests__/edition-proposal.test.tsx`.

Search anchors: `pg_trgm`, `similarity(`, `binah_normalise`, `search-query.ts`, `shops/slug.ts` (slug generation), `IN_STOCK`.

Execution mode: `STRICT` (data model and statuses on the seam, ownership rules, duplicate rules). Scout pre-step: `no`.

Avoid: `apps/web/components/seller/listing-photos*.tsx` (04-03), the admin desk (04-05).

Validation focus: no pending or refused reference in any reader answer or other shop's search; ISBN arithmetic; ownership of pending edits; the copy goes live on approval with no extra write.

## Security Questions (for the STRICT review)

- Who may act: SELLER of an approved shop; edits only by the proposing shop while pending.
- Hostile input: free text bounded and rendered as text; ISBN digits only; language ISO 639-1; rayon from the enum.
- Leak: other shops' pending titles must not leak through suggestions, search, ISBN answers (a pending ISBN reveals only « en cours de vérification », decided by the human on 02/12) or counts.

## Decisions

- Décidé par l'humain le 02/12: a seller proposes, the admin owns (creator edits only while pending); pre-moderation (copy waits, goes live on approval); ISBN optional and checked, normalised to 13; title, author, language and rayon required; up to 5 similar references, pick or « ce n'est pas celui-ci »; a known ISBN forces its edition; pending references hidden from other sellers.
- « En attente de vérification » is derived (copy `PUBLISHED`, edition pending), not a listing status: approval needs no write on listings.
- Moderation lives on the edition; a new work carries the status of its first edition (both approved or refused together); « autre édition » proposals leave the approved work untouched.
- Décidé par l'humain le 02/12: a known ISBN forces its edition even when another shop's edition is pending; the copy attaches and waits; nothing about the proposer or the pending fields is revealed; no duplicate.

## Test Plan

- TDD unit: ISBN checksums (10 and 13, X), conversion; similarity threshold on fixed pairs.
- e2e criteria 1–8; Vitest for the proposal UI; `cdt` at 390 and 1440 px.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | proposal, copy waits | `apps/api/test/edition-proposals.e2e-spec.ts::a proposal waits and its copy is hidden` |
| 2 | ISBN checksum and 10 → 13 | `apps/api/src/catalog/isbn.spec.ts`; e2e `ISBN-10 stored as 13, bad checksum refused` |
| 3 | known ISBN | `apps/api/test/edition-proposals.e2e-spec.ts::a known ISBN forces its edition` |
| 4 | pending ISBN of another shop | `apps/api/test/edition-proposals.e2e-spec.ts::a pending ISBN attaches the copy and reveals nothing` |
| 5 | similar first | `apps/api/test/edition-proposals.e2e-spec.ts::similar works must be dismissed` |
| 6 | hidden from others | `apps/api/test/edition-proposals.e2e-spec.ts::pending is visible to its shop only` |
| 7 | ownership | `apps/api/test/edition-proposals.e2e-spec.ts::only the proposer edits, only while pending` |
| 8 | live on approval | `apps/api/test/edition-proposals.e2e-spec.ts::approval publishes waiting copies` |
| 9 | form | `apps/web/__tests__/edition-proposal.test.tsx`; `cdt` |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge; pending references and their copies stay hidden (the statuses remain); approve or delete them by script before reverting the seam rule.
