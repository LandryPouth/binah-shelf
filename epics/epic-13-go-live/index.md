# Epic 13 — Mise en ligne

## Intent

- Problem: Binah Shelf runs only on the owner's machine. Nothing describes how to deploy it, which variables each service needs, how a migration reaches production, or how to restore the database. The API and the web send no security headers, there are no terms or privacy pages, and no one accepts terms at sign-up. Sentry is wired (14-01) but has no DSN. Cameroon's data-protection law (n° 2024/017, in force since 23/06/2026) applies to a platform that holds readers' and shops' names, numbers and addresses. *(repo-observed: no `render.yaml`, no `vercel.json`, no `docs/deployment.md`; `.github/workflows/ci.yml` only; no `/legal` route; `apps/api/src/instrument.ts` without DSN; user-stated: `docs/roadmap.md` row 13, memory « Epic 14 Socle MVP » (13 receives the launch checklist, deployment and security guides, encrypted backup, security headers, legal pages with terms accepted at sign-up, economical health check if free Neon); `docs/product/dossier-technique.md` §16)*
- Actors: the owner, alone, who creates the accounts and presses « deploy » for production; the autonomous run, which prepares everything up to a working preview; readers and shops, who accept the terms.
- Success signal:
  1. A preview of `develop` runs on Vercel (web) and Render (API) against its own database, seeded, reachable on HTTPS with the security headers, and 14-07's browser journeys pass against it (s7, once the owner's accounts exist).
  2. `docs/launch-checklist.md` lists every remaining human action, production ones first, each with its story.
  3. A new account accepts the terms (version recorded) on sign-up by email, Google or Facebook; `/fr/legal/…` and `/en/legal/…` exist.
  4. A nightly encrypted backup lands in storage, and a monthly restore test proves it opens.
  5. On the owner's go only: production is deployed by following the guide, Sentry receives errors from both apps, UptimeRobot watches both.
- Appetite: 7 stories.
- No-gos:
  - **no production action by the run** (rule `wf-prod-needs-go`): creating accounts, setting production secrets, pointing the domain, running a production migration, deploying production. Each is a `## Human to-do (before: deploy)` line, done by the owner or by the run only on his explicit go;
  - no payment provider setup (epic 08);
  - no company creation or legal advice: the run writes provisional texts from the rules and the law's public text; a Cameroonian lawyer reviews them (owner's to-do, not blocking the preview);
  - no native app, no CDN beyond what Vercel gives.
- Must not change: 14-01's rule « without a DSN nothing is sent »; the CI's existing jobs; the app's behaviour in development.
- Assumptions:
  - (feasibility, riskiest) the monorepo builds and runs on Render (Nest API, Node 24, pnpm) and Vercel (Next) with only configuration files and env variables, no code change beyond config validation. Tested by 13-01 on the preview.
  - (value) a written checklist and guides let the owner deploy alone in one sitting. Tested by 13-06 (the guide checked against the code) and 13-07 (dry run on the preview).

## Backbone

Backbone: the app can be deployed → it is safe to expose → users accept the terms → the data can be restored → errors and downtime are seen → the owner launches from one checklist → a preview proves it end to end

```text
s1
├── s2
├── s3
├── s4
└── s5
    └── s6
        └── s7
```

- s1 (deployable) is the skeleton: config validation, `render.yaml`, Vercel settings, migrations on release, the guide, a preview environment.
- s2 (security), s3 (legal and terms), s4 (backups), s5 (monitoring) run in parallel after s1.
- s6 gathers everything: the launch checklist, the guide checked against the code, a local rehearsal; it starts once s2–s5 have landed.
- s7 is the preview end to end, with 14-07's journeys against it; it starts after s6 and waits for the owner's accounts.
- Migrations: s3 only (`User.termsAcceptedAt`, `User.termsVersion`).

## Boundaries

No new API module. s3 adds a `legal` area in `identity` (terms acceptance on the account), and static pages in the web. Config validation lives in `apps/api/src/common/config` (new folder) and is imported by `app.module` only.

approved by: Assumption (owner absent 13/12): approved as planned — no new API module (plan question 17).

## Stories

1. [story-13-01-deployable](story-13-01-deployable/story.md) — every variable listed and checked at start; `render.yaml` for the API, Vercel settings for the web, migrations on release, `docs/deployment.md`, a preview environment with its own database *(STANDARD)*
2. [story-13-02-platform-security](story-13-02-platform-security/spec.md) — security headers on the API and the web (CSP, HSTS, frame, referrer, permissions), strict CORS, cookie flags checked, `security.txt`, Dependabot and pinned actions, `docs/security/*` *(STRICT)*
3. [story-13-03-legal-pages-and-terms](story-13-03-legal-pages-and-terms/spec.md) — terms, privacy, legal notice and cookies pages in fr and en; terms accepted at sign-up (email, Google, Facebook) with their version, asked again when it changes; the processing register for law 2024/017 *(STRICT)*
4. [story-13-04-encrypted-backups](story-13-04-encrypted-backups/story.md) — a nightly encrypted dump to storage kept 30 days, a monthly automatic restore test, the restore runbook *(STANDARD)*
5. [story-13-05-production-monitoring](story-13-05-production-monitoring/story.md) — Sentry DSN per environment with releases and source maps, alert rules, health endpoints for both apps, UptimeRobot monitors, the economical health check if the database sleeps *(STANDARD)*
6. [story-13-06-preview-and-launch-checklist](story-13-06-preview-and-launch-checklist/story.md) — `docs/launch-checklist.md` with every human action (production first), the guide checked against the code, 14-07's journeys and a `cdt` walk rehearsed locally *(STANDARD)*
7. [story-13-07-preview-deployment](story-13-07-preview-deployment/story.md) — the preview deployed and seeded, 14-07's journeys passing against it (remote mode), the `cdt` walk, the guide dry run, the preview monitors; blocked on the owner's accounts *(STRICT)*

## Context Strategy

- Default execution mode: `STANDARD`; s2, s3 and s7 `STRICT` (headers and CORS guard every route; terms touch sign-up for three providers and add personal data; s7's journeys write to a hosted database).
- Scout pre-step: s1 (every `process.env` read in `apps/api` and `apps/web`, and every `.env.example`).
- Patterns in the repo: `payment.config.ts` and `common/phone-messages` (variables refused when partial or missing in production), `apps/api/src/instrument.ts` (14-01), `common/cron-lock` (14-04), `.github/workflows/ci.yml`, 14-07's browser journeys, 14-06's SEO (robots, sitemap, noindex of private pages).
- Bilingual: the legal pages, the terms checkbox and every new text in `fr.json` and `en.json`; 12-07 checks green.
- Never in the repo: a secret, a production URL with credentials, a backup.
- Test database: unchanged (`binah_test` under `binah-heavy`); the preview uses its own database, never `binah_test` nor the dev database.

## Human prerequisites

All `before: deploy`, gathered by s6 in `docs/launch-checklist.md`: the accounts (Vercel, Render, the database provider, the backup storage, Sentry EU, UptimeRobot, Resend's sending domain, Meta), the domain, every production secret (including `HANDOVER_CODE_SECRET` of 09-01 and `DEEPL_API_KEY`), the publisher's identity for the legal notice, story 09-03 landed before production (09-01's code lock alone only slides a 15-minute window), `HANDOVER_CODE_SECRET` set in every non-production environment that runs more than one API instance (otherwise each instance makes its own random key and the codes differ), the lawyer's review, and the go for each production step.

## Dependencies on other epics

- Epic 14 (landed but 14-07): 14-01's Sentry code, 14-06's SEO, 14-07's browser journeys (13-06 runs them locally, 13-07 against the preview; 14-07 must have landed).
- Epics 09, 10, 11, 15: their human to-dos are gathered by s6. Epic 13 runs last, before 15-04.
- Epic 08 (Monday): the payment provider's variables and webhooks join the guide when 08 lands; s6's checklist keeps a « Paiement » section open until then.

## Decisions

The owner was away on 13/12/2026; each open question took the recommendation, to be reviewed on return (plan questions of 13/12, numbers in brackets). Every production step stays the owner's whatever the choice.

- Assumption (owner absent 13/12): database Neon, EU (Frankfurt); free plan for the preview, paid « Launch » at go-live — branches for previews, restore history, tooling already here (q10).
- Assumption (owner absent 13/12): API on Render (Frankfurt), paid « Starter » in production (no sleep), free for the preview; web on Vercel with functions in Frankfurt — a sleeping API would miss WhatsApp's inbound webhooks (q11). The economical health check of 13-05 then applies to the preview only.
- Assumption (owner absent 13/12): backups to Cloudflare R2 (EU jurisdiction), kept 30 days, encrypted with `age` — no egress fees, native lifecycle, bucket-scoped token (q12).
- Assumption (owner absent 13/12): no domain chosen by the run; the preview uses the providers' URLs — a purchase and the owner's choice (q13).
- Assumption (owner absent 13/12): the run writes provisional legal texts (« Version provisoire » banner); the lawyer reviews later, before production — as the owner said for epic 15 (q14).
- Assumption (owner absent 13/12): an account created through Google or Facebook must accept the terms in a blocking step before acting, and again on each new version — otherwise no acceptance is proven (q15).
- Assumption (owner absent 13/12): the run deploys the **preview** itself once the owner's accounts exist, never production (q16).

## Readiness

ready — questions of 13/12/2026 taken as assumptions while the owner is away (see Decisions). The preview proofs are s7's and wait for the owner's accounts (13-01's human to-do); everything else, s6 included, runs without him.
