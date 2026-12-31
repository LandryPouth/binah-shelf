# Project Context

Durable state map of Binah Shelf. Current reality only; decisions live in story
`plan.md`, history in `## Result`.

## Product Summary

Binah Shelf is a multi-vendor marketplace for physical books, new and used, starting
in Cameroon (launch cities: Douala, Yaoundé, Kribi, Limbe, Buea, Bafang, Bafoussam). Bookshops list their own copies with real photos, manage
stock, and sell; readers search, order from one shop at a time, pay online (Mobile
Money), and confirm receipt with a 4-digit code. The platform holds no stock and
takes a 10 % commission on books; with the payment provider's fees it forms one
service fee, paid by the reader at launch (owner, 14/12/2026). Source: `docs/product/dossier-technique.md`.

## Current State

- Implemented: nothing yet — planning, rules and design target only (27/11/2026).
- Design: high-fidelity mockup, desktop + mobile, in `docs/design/` and online.
- Next: epic 01 (foundations) — see `docs/roadmap.md`.

## Target Direction

- Product: MVP in 1–2 months (user-stated), pilot with a few bookshops in the launch cities
  (Douala, Yaoundé, Kribi, Limbe, Buea, Bafang, Bafoussam; 01/12/2026).
- Architecture: modular monolith in a pnpm/turbo monorepo — `apps/web` (Next.js,
  shadcn/ui, Tailwind 4, next-intl), `apps/api` (NestJS, Prisma, PostgreSQL),
  `packages/ui`, `packages/shared`, `packages/openapi-client`. Same stack and
  tooling as BeThl (`~/dev/saas/bethl`), reused where it fits.
- Stable: the business rules in `docs/product/business-rules.md`; the design tokens.
- Expected to change: payment provider (not chosen), delivery partners, Phase 2.

## Core Domains

API modules (from §13.3): identity, users, stores, catalog, listings, inventory,
search, carts, checkout, orders, payments, ledger, commissions, payouts, delivery,
refunds, disputes, notifications, analytics, admin/audit. Modules talk through
application services or explicit events, never another module's tables.

## User Roles

Reader (buyer), seller (store owner), admin/support. Server-side permission checks.
A reader becomes a seller only when an admin approves their shop application (story
03-01: `shops` asks `identity/public`'s `RoleGrants`, never lowering a role); the
operator scripts `admin:grant` / `seller:grant` remain for the team.

## Shops

A shop is a `Store` row with an owner (one per account) and a status (`DRAFT`,
`PENDING`, `APPROVED`, `REFUSED`, `CHANGES_REQUESTED`). Only an `APPROVED` shop exists
for a visitor: `/v1/stores/{slug}`, and every catalogue read through
`catalog/in-stock-copies.ts` (`approvedShop()` of `shops/public`). The seed shops are
approved and have no owner. Admin decisions are journaled in `AuditEntry` (module
`audit`, rule D1) in the same transaction.

An application carries the shop's contact number (`Store.phone`, E.164, never public),
which its owner must have verified by a 6-digit WhatsApp code within 30 days (story
03-02, module `phone-verification`, table `PhoneVerification`: peppered hash only, 10
minutes, 3 tries, 3 codes an hour). Codes leave only through `common/phone-messages`
(`PhoneCodeSender`: WhatsApp Cloud API when `WHATSAPP_*` is set, the terminal in
development, refused in production without it). Meta's signed webhook (story 03-06,
`POST /webhooks/whatsapp`, the first root route outside `/v1`: HMAC over the raw body,
replay guard `WhatsAppEvent`) moves a code's `deliveryStatus` forward only; the code step
polls `GET /v1/phone-verifications/current` for a minute after a send.

## Cross-cutting needs

| Need | Decision | Check |
|---|---|---|
| Security & auth | yes — email/password + Google/Facebook, JWT + refresh (BeThl model); roles server-side | auth/guard tests |
| Data sensitivity | yes — names, phones, addresses, payout numbers (Cameroon law 2024/017) | review; no PII in logs test |
| Logs & traces | yes — structured logs, Sentry (web + api) | review only until deploy epic |
| Config & secrets | yes — `.env` per app, `.env.example` committed, never secrets | secret scan in hooks |
| i18n | yes — bilingual fr/en via next-intl, French default (owner decision 11/12/2026, epic 12); user content machine-translated, labelled, original kept | key and ICU parity, API-code ↔ catalogue parity, hard-coded French detector (12-07) |
| Accessibility | yes — WCAG AA, overlays trap focus | token contrast check + a11y unit tests |
| Performance | yes — mobile on 3G is the target user; budgets set once the skeleton measures | deferred |
| Reliability | yes — stock and money paths are transactional and idempotent | concurrency + webhook tests |
| Packaging & delivery | Vercel (web) + Render (api) + managed Postgres, in a separate deploy epic | needs explicit go |
| Test layers | Vitest/Jest unit, Supertest integration on a real Postgres, Playwright E2E for critical flows | `validation.commands` |
