# Epic 14 — Socle MVP

## Intent

- Problem: binah-shelf is about to take real orders from pilot shops, but a crash in the order, stock or WhatsApp paths is invisible (no error reporting: only `# SENTRY_DSN=` commented in `apps/{api,web}/.env.example`, no `global-error.tsx`). A seller can write « appelez le 6 99… » or « wa.me/… » in a copy's description or the storefront and sell off the platform (the 10 % commission of epic 08 is lost). A bot changing IP can hold every « dernier exemplaire » 15 minutes in a loop (only the global per-IP `ThrottlerGuard`, 120/min, in `apps/api/src/app.module.ts`). The 4 `@Cron` jobs run twice when two Render instances overlap during a deploy. The seller learns of a new order only by opening « Vos colis ». Search engines know no book or shop page. No browser test proves a whole journey. *(repo-observed)*
- Source: the sister product **bethl** (`~/dev/saas/bethl`) already ships each of these, with tests. This epic ports them; it does not invent new product behaviour. *(user-stated: owner, 11/12/2026, « ok, fais tout ce que tu recommandes » after the bethl survey)*
- Actors: the owner (sees errors, keeps the commission), sellers (warned while typing, emailed on a new order), readers (protected stock, pages found on Google), the CI (nightly journeys).
- Success signal: a thrown error in `POST /v1/orders` reaches Sentry with no email, phone, cookie or token in it (and nothing is sent when `SENTRY_DSN` is unset); a description containing `6 99 12 34 56` is refused with a clear message in the reader's language, and the form warns before sending; the 31st cart write in a minute from one account is refused even across IPs; each cron runs once with two API instances; a paid order sends the shop owner an email; `/sitemap.xml` lists the public books and shops and `/account` is `noindex`; a nightly Playwright run orders a book, accepts it as the seller and approves a shop.
- Appetite: 7 small stories, each a port.
- No-gos: no new product feature beyond the seller's new-order email; no WhatsApp notification (epic 11's outbox); no Sentry account or DSN creation (human, epic 13); no performance tracing dashboards, no admin metrics, no Lighthouse CI; no legal pages, backups or security headers (epic 13, see `docs/roadmap.md`).
- Must not change: the API error envelope of `apps/api/src/common/errors/all-exceptions.filter.ts`; the log redaction of `common/logging`; existing throttling limits; the order status machine (`orders/order-transitions.ts`); the mail module's `MailSender` contract.

## Porting rules (every story)

bethl is CommonJS, Nest 11 on Express, Prisma 6; binah is ESM (`"type": "module"`, relative imports end in `.js`), Nest 12 on `@nestjs/platform-node`, Prisma 7, Next 16. A port therefore:

- copies the bethl file **and its spec**, then rewrites imports to `.js`, replaces Express types (`Request`, `Response` from `express`) with the platform-node ones binah already uses (see `apps/api/src/common/client-ip.ts`, `common/http`);
- keeps bethl's test cases (they are the proof), adds binah's own (+237 numbers, XAF, fr/en);
- never copies bethl product words (agents, listings of houses, visits) into binah copy;
- records in the story's `## Decisions` each place where binah differs from bethl, and why.

## Backbone

```text
s1  s2  s3  s4  s5        (independent, any order, up to the agent budget)
            s6            (after 12-01: hreflang needs /fr and /en)
s7                        (last: its journeys walk through s1–s5)
```

- s1 Sentry · s2 contact-details guard · s3 per-account throttling · s4 cron lock · s5 seller's new-order email · s6 SEO · s7 browser E2E.
- Migrations: none expected (s3 and s4 use no table; s5 uses the existing order and shop rows).
- Shared files: `apps/web/messages/{fr,en}.json` (each story adds its own top-level key: `contactGuard`, `orderMail`, `seo`); `apps/api/src/app.module.ts` (s1, s3: the second to land merges `develop` first); generated OpenAPI files (s2 adds error codes): on conflict take either side, then `pnpm run generate:api`.

## Context Strategy

- Default execution mode: `STANDARD`. s2 and s3 are `STRICT` (they refuse user input and requests: a wrong rule blocks honest sellers or lets a bot through); s1 is `STRICT` for its scrubbing (personal data must never leave).
- Scout pre-step: no; each story names its bethl sources.
- Patterns in binah: the error filter `apps/api/src/common/errors/all-exceptions.filter.ts`; the client IP `common/client-ip.ts`; the mail module `common/mail/{mail-sender,templates,dev-mail-sender,resend-mail-sender,deliver-later}.ts`; the crons `inventory/stock-hold-sweep.service.ts`, `identity/session-cleanup.service.ts`, `listings/photo-cleanup.service.ts`, `phone-verification/phone-verification-cleanup.service.ts`; listing texts `listings/seller-listings.dto.ts` (`@ListingText(DESCRIPTION_MAX)`), storefront texts `shops/storefront.dto.ts` (`tagline`, `about`, `hours`, `address`).
- Heavy operations (suites, verify, build, push, dev servers, commits whose hook runs the tests) go through `flock ~/.cache/binah-test-db.lock heavy …`.

## Human prerequisites

- s1: a Sentry organisation, two projects (api, web) and their DSNs — **not needed to land**: without `SENTRY_DSN` the reporter is a no-op. Listed under epic 13.
- s5: none (Resend is configured since epic 02; the dev adapter writes mails to the console).
- s7: none locally; the nightly workflow needs no secret (it builds its own Postgres service).

## Dependencies on other epics

- Epic 07 landed (orders, `markPaid` dev script, « Vos colis »): s3 protects its routes, s5 hooks its `PAID` transition, s7 walks it.
- Story 12-01 (`/fr` and `/en`) for s6's `hreflang` and locale-aware sitemap; s2 and s5 write fr and en copy (`en.json` exists since 12-01).
- Epic 13 (Mise en ligne) receives the DSNs and the launch checklist; nothing here deploys.

## Decisions of the owner (11/12/2026)

1. Port from bethl what is done and tested, before epic 11, to make the MVP solid: Sentry, contact-details guard, per-account throttling, cron lock, seller's new-order email, then SEO and browser E2E.
2. Launch checklist and deploy/security guides, daily encrypted backup, security headers and `security.txt`, legal pages with terms accepted at sign-up, economical health check (only on Neon free): epic 13.

## Readiness

ready — sources verified in bethl on 11/12/2026; no open product question. s1–s5 can start as soon as epic 07 has landed.
