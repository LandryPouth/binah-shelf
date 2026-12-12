# Tasks — Story 11-08

## Status: planned

## Pre-Implementation

- [ ] Stories 07-05, 07-06 and 07-07 landed on `develop` (check with `ai-flow status`); otherwise stop
- [ ] Read this story's `spec.md` and `plan.md`, board Vendeur-commande(-mobile) (buyer block), 07-05's order page, 07-07's parcel page, Trello card GkguzaAw
- [ ] Targeted discovery: `rg -n "wa\.me|recipientPhone|tel:" apps packages --glob '!**/generated/**'`; how an external link is rendered with a shadcn `Button` under `check-native-elements`
- [ ] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [ ] Failing tests first: `contact-open.spec.ts`, `whatsapp-link` test, `order-contact.e2e-spec.ts`
- [ ] `contactOpen`; `shops/public` `shopWhatsApp`; reader order DTO `contact`; seller parcel `phone` gated; OpenAPI regenerated (`heavy pnpm run generate:api`)
- [ ] `whatsAppLink` in `packages/shared`; `whatsapp-contact.tsx` on the reader's order page and in the seller's buyer block; fr + en `orderContact` messages

## Validation

- [ ] Commands of `plan.md` green, via `heavy` (one verify at close)
- [ ] Browser at 390 px and 1440 px, `/fr` and `/en`, via `binah-heavy binah-serve` and `cdt`: a paid order (no link either side), then accepted (both links, message filled in)

## Result

### Rollback Notes
