# Epic 03 — Boutiques

## Intent

- Problem: a bookseller cannot open a shop. Shops exist only as seed rows with no owner, `/stores` is an « à venir » placeholder, `/stores/[slug]` is a 404, and the SELLER role is granted only by the `seller:grant` script. *(repo-observed: `apps/api/prisma/schema.prisma` `Store`, `apps/web/app/(reader)/stores/`, `epics/epic-02-accounts/story-02-03-roles/spec.md`)*
- Actors:
  - a bookseller, signed in as a reader, often on a phone, who applies for a shop;
  - an admin, who validates or refuses the application on the guichet;
  - a visitor, who finds approved shops on `/stores` and opens one;
  - WhatsApp (Meta Cloud API), a new external service that carries the 6-digit code.
- Success signal: a reader opens « Ouvrir ma boutique », fills in the shop, receives a 6-digit code on WhatsApp (in dev, in the API terminal), types it, submits. The admin sees the application on `/admin`, validates it; the reader becomes a seller, and the shop appears on `/stores` and at `/stores/<slug>`. At 390 px and 1440 px, with the boards. *(user-stated: `docs/roadmap.md` epic 03)*
- Appetite: 7 stories.
- No-gos:
  - no listings, photos or catalogue moderation (epic 04); no stock (epic 05);
  - no delivery modes, zones or fees (epic 07): onboarding step 3 « Remise des colis » is shown « à venir »;
  - no payout number or Mobile Money (epics 08–09): onboarding step 4 « Versements » is « à venir »;
  - no reviews, followers, clips, map (Phase 2 or later); no suspension of an approved shop (epic 10);
  - no SMS provider (decision of 28/11/2026, `docs/roadmap.md`).
- Must not change: the epic 01 API conventions, epic 02's identity (only through `identity/public`), the search, home and book page of epic 06 (except that they now show approved shops only).
- Assumptions:
  - (feasibility) a phone-code adapter can run in dev with no Meta account (dev transport, like 02-04's `DevMailSender`) and switch to WhatsApp Cloud API by env, with Meta's test number first. Tested by story 03-02. *(assumption)*
  - (viability) Meta's authentication-template messages are affordable for the pilot's volume and approved for a French template with a copy-code button. Tested by story 03-02, which records Meta's current rules and prices with their URL and date. *(assumption)*
  - (usability) a bookseller completes the application on a phone in one sitting, the code included. Tested by stories 03-02 and 03-03 on the Android emulator. *(assumption)*

## Backbone

Backbone: discover « Vendre » → apply for a shop → verify the number on WhatsApp → the admin validates → the shop is public → the seller tends their storefront

```text
s1
├── s2
│   ├── s3
│   │   └── s4
│   └── s6
└── s5

s7
```

- Story 01 is the walking skeleton: a signed-in reader applies with a name, city and district; an admin approves it on `/admin`; the reader becomes SELLER; the shop answers at `/stores/<slug>` and its copies appear in search. It lands the whole `Store` application schema, the `shops` and `audit` modules, and the « approved shops only » rule in the catalogue seam (`apps/api/src/catalog/in-stock-copies.ts`).
- Chain A (s2 → s3 → s4) is the seller's application and the admin's review. They share the onboarding pages (`apps/web/app/(onboarding)/sell/onboarding/**`) and `apps/api/src/shops/shop-application.service.ts`, so they run in order. s4 needs s3's fields to show the application in full, and s2's verified number.
- s6 (the signed Meta webhook) is a child of s2, sibling of s3. It owns `apps/api/src/phone-verification/whatsapp-webhook.*`, the delivery columns and `WhatsAppEvent` (its migration), the root route `/webhooks/whatsapp`, the dev script `whatsapp:event`, and the code step component `apps/web/components/onboarding/phone-code-step.tsx`. s3 owns the stepper and the onboarding page, which only mounts that component. Shared: `fr.json` (`phoneCode` belongs to s6 after s2) and the generated OpenAPI files.
- s5 (public `/stores`, `/stores/[slug]` and `/sell`) owns `apps/web/app/(reader)/stores/**`, `apps/web/components/stores/**`, `apps/web/lib/stores.ts`, `apps/web/app/(reader)/sell/**`, `apps/web/components/sell/**`, the home's two « Vendre » links, and new files `apps/api/src/shops/public-stores.{controller,service,dto}.ts`. It shares with chain A only `shops.module.ts` (one registration line), `apps/web/messages/fr.json` and the generated OpenAPI files. It adds no migration.
- **s7 (« Ma vitrine » and change requests) is drawn as a root because it has three parents: it starts only once s3 (the profile fields and their rules), s4 (the guichet, where change requests are reviewed) and s5 (the public shop header it previews) have landed on the epic branch.**
- **s4 also needs story 02-06 merged on `develop`** (its session check refuses a revoked admin session; s4 only proves it).
- Shared generated files: `apps/api/openapi.json` and `packages/openapi-client/src/schema.ts`. On a conflict, never hand-merge: take either side, then `pnpm run generate:api`. `apps/web/messages/fr.json`: each story adds its own top-level keys (`onboarding`, `phoneCode`, `adminDesk`, `stores`, `sell`, `storefront`).
- Migrations: s1, s2, s6 and s7. s6 starts after s2, and its siblings (s3, s5) add none, so two migrations never race. One heavy operation at a time on the machine (test suite, verify, build, dev servers): the parallel worktrees code side by side and take the slot in turn.
- **Before s1 starts:** epic 06 has ended and landed on `develop` (story 06-02 adds `Store.city`, which s1 builds on).

## Boundaries

- allowed: `apps/api/src/shops` (new) → `apps/api/src/identity/public` (guards, `@CurrentUser`, `SessionUser`, and a new `RoleGrants` service to promote the owner to SELLER), `apps/api/src/phone-verification/public`, `apps/api/src/audit/public`, `apps/api/src/prisma`, `apps/api/src/common`, `packages/shared`
- allowed: `apps/api/src/phone-verification` (new) → `apps/api/src/identity/public`, `apps/api/src/audit/public`, `apps/api/src/common` (including `common/phone-messages`), `apps/api/src/prisma`
- allowed: `apps/api/src/common/phone-messages` (new: the code-sending adapter, WhatsApp Cloud API and dev transports, SMS later) → nothing of the domain
- allowed: `apps/api/src/audit` (new) → `apps/api/src/prisma`, `apps/api/src/common`
- allowed: `apps/api/src/admin` and `apps/api/src/seller` → `apps/api/src/shops/public`
- allowed: `apps/api/src/catalog` → `apps/api/src/shops/public` (the « approved shop » SQL predicate, used only in `in-stock-copies.ts`)
- forbidden: `shops` → `catalog` (the shop page reads its copies through the existing search API with its shop filter); `shops` → `identity` or `phone-verification` internals
- forbidden: `phone-verification` → `shops`, `catalog`; `audit` → any domain module
- forbidden: any module other than `phone-verification` → `common/phone-messages` (a code is sent only through the verification flow)
- forbidden: `apps/web` receiving a code, a code hash or the Meta token; the dev transport in production (it refuses to start there, like `DevMailSender`)

approved by: Landry (01/12/2026)

## Stories

1. [story-03-01-apply-approve-publish](story-03-01-apply-approve-publish/spec.md) — a reader applies with a name, city and district, an admin approves it, the reader becomes a seller and the shop is public *(STRICT)*
2. [story-03-02-whatsapp-code](story-03-02-whatsapp-code/spec.md) — the shop's number is verified by a 6-digit code sent on WhatsApp, behind an adapter with a dev transport; the application cannot be sent without it *(STRICT)*
3. [story-03-03-open-my-shop-form](story-03-03-open-my-shop-form/spec.md) — « Ouvrir ma boutique » as on the boards: steps, every shop field, live preview, saved draft, status after sending *(STANDARD)*
4. [story-03-04-admin-desk](story-03-04-admin-desk/spec.md) — the guichet lists shops awaiting review; the admin validates, refuses or asks for a change, with a reason, journaled, and the seller is told *(STRICT)*
5. [story-03-05-bookshops-pages](story-03-05-bookshops-pages/spec.md) — `/stores` lists approved shops with filters; `/stores/<slug>` shows one shop and its copies in stock; `/sell` leads to « Ouvrir ma boutique » *(STANDARD)*
6. [story-03-06-whatsapp-webhook](story-03-06-whatsapp-webhook/spec.md) — Meta's signed webhook reports delivery and « pas de WhatsApp » on the code step; verified signature, replay-safe, idempotent, playable in dev *(STRICT)*
7. [story-03-07-my-storefront](story-03-07-my-storefront/spec.md) — on `/seller`, the seller sees their shop as clients do and sends changes with a reason; the admin validates them in the guichet before they go live *(STRICT)* — reversed by 04-11 (05/12/2026): changes go live at once

## Context Strategy

- Default execution mode: `STRICT` (roles, a new external trust boundary, admin validation, migrations). Stories 03 and 05 are `STANDARD`.
- Scout pre-step: none. The patterns are in the repo:
  - adapter with a dev transport: `apps/api/src/common/mail/{mail-sender,dev-mail-sender,resend-mail-sender,mail.module}.ts`;
  - hashed, expiring, single-use secrets and per-account limits: `apps/api/src/identity/{one-time-tokens,mail-request-limits,login-failures}.ts`;
  - role checks: `apps/api/src/identity/public/{roles,index}.ts`, `apps/api/src/roles-coverage.spec.ts`, `apps/api/src/identity/scripts/grant-role.ts` (no downgrade);
  - the catalogue seam: `apps/api/src/catalog/in-stock-copies.ts`;
  - e2e on the real test database: `apps/api/test/identity/*.e2e-spec.ts`, `apps/api/test/global-setup.ts`;
  - web: `apps/web/components/auth/role-section.tsx`, `apps/web/app/(seller)/seller/layout.tsx`, `apps/web/components/shell/placeholder-page.tsx`, `apps/web/lib/navigation.ts`.
- Boards (`docs/design/maquette/`): Vendre*, Vendeur-inscription*, Code-whatsapp, Code-whatsapp-mobile, Code-whatsapp-etats-mobile, Admin-guichet*, Libraires*, Boutique*, Vendeur-vitrine*, Etats*. The Code-whatsapp boards were copied from the online mockup on 01/12/2026 (they were missing from the repo). The online artifact is the rendered reference.
- Mockup copy that is not true yet is left out (vault rule *ui-no-fake-data*): ratings, reviews, followers, « 412 livres » when there are none, « 5 % » (the rate is **10 %**, rule A1, confirmed 30/11/2026), « 8 boutiques du pilote ».
- Test database: each worktree runs its e2e on its own database through `TEST_DATABASE_URL` (a name ending in `_test`, e.g. `binah_e03_s2_test`), set in the worktree's ignored `apps/api/.env` (lesson of epic 06).
- Areas to avoid: identity internals (only `identity/public` grows, by `RoleGrants`); epic 06's search, home and book page beyond the approved-shop filter in `in-stock-copies.ts`.

## Human prerequisites

- **Before story 03-02 is switched on for real** (the story itself runs on the dev transport):
  - a Meta Business portfolio, a WhatsApp Business Account and a Meta developer app with the WhatsApp product;
  - Meta's test number to start: it can send only to the few recipient numbers added in the app dashboard (the developers' own phones);
  - for the pilot: a dedicated phone number not already used by the WhatsApp app, a display name approved by Meta, business verification, a payment method on the WhatsApp account;
  - an approved **authentication template** in French with a copy-code button (its name goes in the env);
  - a permanent system-user access token, the phone number ID → `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_TEMPLATE_NAME` in the API's `.env` (never committed).
- **Before story 03-06 is switched on for real** (the story itself runs on signed fixtures and a dev script): the app secret → `WHATSAPP_APP_SECRET`, a chosen verify token → `WHATSAPP_VERIFY_TOKEN`; in the Meta app, the callback URL `https://<api>/webhooks/whatsapp` with that verify token and the `messages` subscription. Meta must reach the API over public HTTPS: the deploy of epic 12, or a tunnel for a test with Meta's test number.
- Before the pilot: a privacy notice that names WhatsApp (Meta) as a processor of the seller's number (Cameroon law 2024/017, `docs/product/dossier-technique.md` §16.2), and Meta's own business terms accepted.
- An admin account exists (`pnpm --filter api run admin:grant`, story 02-03) to validate the first shops.

## Decisions / notes

- **Epic number 03, not `nextEpicNumber` 07** (01/12/2026). `ai-flow status --json` proposes 07, but this project numbers epics by `docs/roadmap.md` (epic 06 « Découverte » kept its number while 03–05 did not exist yet). `epic-03-shops` keeps the roadmap, the Trello board and the epics in step. Checked before writing: no `epics/epic-03*` on any local or remote branch.
- Code rules come from the Code-whatsapp boards, not invented: 6 digits, valid 10 minutes, checked at the 6th digit, 3 wrong tries kill the code, 3 codes per hour per account, « Renvoyer » after a countdown, « Changer de numéro », the « Pas de WhatsApp sur ce numéro » state with « Être rappelé par l'équipe ». *(repo-observed: `docs/design/maquette/Code-whatsapp*.dc.html`)*
- Onboarding route `/sell/onboarding`, not the `/seller/onboarding` of the old design map: every `/seller/*` page is gated to SELLER/ADMIN by `apps/web/app/(seller)/seller/layout.tsx`, and an applicant is still a reader. `docs/design/README.md` is updated with this plan.

## Decisions of the human (01/12/2026)

Asked in one round by the coordinator; recorded in the stories as `Decision (human, 01/12/2026)`.

1. Boundaries approved (`approved by: Landry (01/12/2026)`).
2. One shop per account (03-01).
3. Nothing public before approval: `/stores/<slug>` 404, in no list or search (03-01).
4. A confirmed email is required to apply (03-01).
5. No document upload: the team checks the ID and RCCM by call or visit and ticks them in the guichet (03-03, 03-04).
6. The code goes to the shop's contact number, never public; the payout number comes later (03-02).
7. **Changed from the recommendation:** the signed Meta webhook is built now, for the asynchronous « pas de WhatsApp » failure and the delivery statuses, shown to the seller. Placed in its own STRICT story 03-06, child of 03-02: inside 03-02 it would have broken Small (adapter, limits, UI and a second trust boundary in one pass). To keep the epic at 7 stories, the former story 03-06 (`/sell`, FAST) is merged into 03-05, which already owns the public shop pages.
8. Meta's Cloud API directly, no intermediary (03-02).
9. Code rules as on the boards; « sous 24 h » for the callback and 60 s before « Renvoyer » confirmed (03-02).
10. Admin decisions: validate, refuse, ask for a change; a reason required to refuse or ask for a change; the seller told by email and on the onboarding page (03-04).
11. 02-03's accepted admin-token risk is closed by story 02-06 (session `sid` check on the access-token guard, every route). 03-04 only proves a revoked admin session gets 401 on a desk route, and waits for 02-06 on `develop`.
12. `/sell`: 10 % from the shared constant, « Validation sous 48 h », no counter, no testimonial (03-05).
13. **Changed from the recommendation:** every change after approval goes back to admin review, as a change request with a required reason; the live shop keeps the approved values until validated; the guichet shows the diff and the reason; the seller sees the status; hours stay one line of text. Story 03-07 is STRICT and now also depends on 03-04.
    - **Reversed on 05/12/2026** (décidé par le propriétaire): storefront changes go online at once, with no review and no reason; the shop itself is still approved once at signup. Done by story 04-11 ([epic 04](../epic-04-catalogue/story-04-11-storefront-changes-live/spec.md)), which applies the pending requests and drops the change-request table.

## Readiness

ready — every question is answered and recorded, boundaries approved. Outside dependencies, not questions: epic 06 landed on `develop` before story 03-01 starts; story 02-06 merged on `develop` before story 03-04 starts. Story 03-01 is the first to run.
