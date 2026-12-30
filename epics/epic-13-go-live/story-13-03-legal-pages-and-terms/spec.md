# Story 13-03 — Pages légales et conditions acceptées à l'inscription

## User Value

A reader or a shop knows who runs Binah Shelf, what it does with their data and on which terms they buy or sell. They accept the terms when they create an account, whatever the way (email, Google, Facebook), and are asked again when the terms change. The owner has the processing register law 2024/017 expects, ready for the lawyer's review.

**Must land first:** 13-01.

## Requirements

- Pages (public, indexed, in the footer), each in fr and en as next-intl messages or MDX per locale, never machine-translated:
  - `/fr|en/legal/terms` (CGU / CGV marketplace: roles of Binah Shelf, shops and readers; listing rules P1–P5; orders, the two handover modes, the 4-digit code; disputes as in epic 09; « paiement : à venir » until epic 08; suspension and withdrawal of epic 10; liability; applicable law: Cameroon);
  - `/…/legal/privacy` (data collected per feature, purposes, legal bases, retention — sessions, ProductView 90 days, dispute photos 1 year, backups about 31 days —, recipients and processors with their regions, transfers outside Cameroon, rights and how to exercise them, contact);
  - `/…/legal/notice` (publisher identity from `apps/web/lib/publisher.ts`, host details);
  - `/…/legal/cookies` (only necessary cookies today; Sentry and analytics if any).
  - Every page shows its version and date. Text marked « Version provisoire, en cours de relecture » until the owner records the lawyer's review (a flag in `publisher.ts`).
- `apps/web/lib/publisher.ts`: publisher name, address, publication director, contact — **placeholders** in development; production build refuses placeholders (13-01's check).
- `apps/api/src/identity`: migration `User.termsAcceptedAt?`, `User.termsVersion?`; `TERMS_VERSION` in `packages/shared`.
  - Sign-up by email: a required checkbox « J'accepte les conditions d'utilisation et la politique de confidentialité » (links), sent with the form; the API refuses a sign-up without it (400 `TERMS_REQUIRED`).
  - Sign-up by Google or Facebook: a new account is created with `termsAcceptedAt` null; until accepted, every route except the acceptance, sign-out and account deletion (with the read of the account deletion needs) answers 403 `TERMS_NOT_ACCEPTED`, and the web shows a blocking acceptance step (shadcn `Dialog`), never a native confirm.
  - Version bump: an account whose `termsVersion` is older is shown the same step on its next visit (reading public pages stays possible).
  - Shop application (03-xx): accepting the seller terms section is part of the same acceptance (one checkbox, the terms cover both).
- `docs/legal/registre-des-traitements.md` (fr): one row per processing (accounts, phone verification, orders, handover, disputes, requests, notifications, ProductView, photos, translation by DeepL, error reporting, backups), with purpose, data, base, retention, recipients, transfer. `docs/legal/processors.md`: each provider, region, DPA link (to fill by the owner).

## Acceptance Criteria

- [ ] Given a visitor, When they open the four pages in `/fr` and `/en`, Then each renders its version, date and « Version provisoire » banner, with shadcn components only, at 390 px and 1440 px.
- [ ] Given an email sign-up without the box ticked, When posted, Then 400 `TERMS_REQUIRED` and no account; ticked, Then `termsAcceptedAt` and `termsVersion` are stored.
- [ ] Given a first Google (or Facebook) sign-in, When the account is created, Then any API route but acceptance, sign-out and account deletion (`DELETE /v1/me`, with `GET /v1/me` for its proof of identity) answers 403 `TERMS_NOT_ACCEPTED`, the web shows the acceptance step, and accepting stores the version and unlocks the account.
- [ ] Given `TERMS_VERSION` raised, When an existing user opens the app, Then they see the acceptance step once and their new acceptance is stored.
- [ ] Given a production build with publisher placeholders, When built, Then it fails naming the fields.
- [ ] Given the footer, When rendered in both languages, Then it links the four pages.
- [ ] Given the register, When read, Then every table holding personal data in `schema.prisma` appears in a row (a test lists the models marked personal and checks the register names them).

## Edge Cases

- Existing development accounts (no acceptance): they get the acceptance step; the seed accepts the current version for its accounts.
- Backups are kept 30 days, deletion can take a day more (story 13-04, `docs/ops/backups.md`): the privacy page says erased data stays in them, encrypted, about 31 days, and that erasures are redone after a restore.
- A user deleting their account: acceptance dates go with the account (anonymised).
- Admin accounts accept like everyone.

## UX

Footer links; the acceptance step as a `Dialog` (desktop) / full-screen drawer (phone), the checkbox from `packages/ui`. Legal pages in the reading layout of the help page (10-01).

## Out of Scope

Cookie banner (no non-essential cookies), age verification, identity checks (Hors MVP), the lawyer's review itself.
