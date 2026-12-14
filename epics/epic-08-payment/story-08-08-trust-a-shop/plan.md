# Plan — Story 08-08

## Implementation Context

Likely files:
- migration `ShopTrust`, `TrustSwitch`, `Store.partner` (+ `.down.sql`);
- `apps/api/src/payments/{trust.service,trust.controller}.ts` (+ specs), `escrow-release.service.ts`;
- `shops/public` (approvedAt, partner), `disputes/public` (open / decided against);
- admin settings and shop page; web storefront and order page; fr/en; `apps/api/test/trust.e2e-spec.ts`.

Search anchors: `approvedAt`, `escrow-release`, `DISPUTE_DECIDED`, `ownApprovedShop`.

Execution mode: `STRICT`. Scout pre-step: no.

Avoid: immediate payouts; changing dispute rules.

Validation focus:
- eligibility computed server-side at activation and at release;
- the release reads trust as it was at handover.

## Decisions

- Owner decision 4 as written; the switch starts OFF (the owner turns PARTNERS on at launch).
- Assumption (owner absent 14/12): loss is per pair (this reader, this shop); epic 18 will tie trust to the shop's level.

## Security Questions (for the STRICT review)

- Can a reader or shop enable trust without eligibility, or for another reader?
- Can a shop flag itself partner?

## Test Plan

Unit: eligibility table. e2e: activation, ineligible reasons, release at code, dispute suspension and loss, switch, roles. Web: overlay.

## Acceptance Traceability

(filled by the implementer)

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Rollback

Revert; set the switch OFF first; tables are new.
