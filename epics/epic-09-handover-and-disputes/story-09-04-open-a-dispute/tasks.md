# Tasks — Story 09-04

## Status: done

## Pre-Implementation

- [x] 09-01 landed; epic 11's `notifications/public` on `develop`; read spec.md, plan.md, boards Litige(-mobile)
- [ ] `ai-flow harness preflight --story` (STRICT)

## Implementation

- [x] Failing tests first (window, parties, guard)
- [x] Module, migration, routes, notifications, boundaries, web, fr + en; OpenAPI regenerated

## Validation

- [ ] Commands green via `heavy` (one verify at close)
- [x] Browser 390/1440 fr/en (see Result)

## Human to-do

- [ ] (before: deploy) Meta templates `dispute_opened`, `dispute_answered` in French and English (texts in `apps/api/src/common/phone-messages/meta-constants.ts`), approved, and their env vars set with the seven others (`.env.example`: « nine or none »). Once this lands, an environment that sets only the seven older templates makes the API refuse to start: set the nine, or none.
- [ ] (before: deploy) Dispute photos: switch Cloudinary delivery to authenticated or signed URLs before production (a parcel photo may show an address label); today they are public URLs whose only protection is the UUID in the public id (plan.md, review round 1).
- [ ] (before: deploy) Confirm the assumptions of plan.md: the 24 h window, `ORDER_TRACKING` as the dispute messages' preference, the hourly escalation sweep, no WhatsApp reopening during a dispute, a refund or a decision closing the order to new disputes, no settlement nor refund by the parties once escalated, and the photo picker offering the gallery as well as the camera (the spec said « camera first »).
- [ ] (later) Cloudinary dev: no test asset left by this story (the e2e uses DB rows only; the browser check sent no photo upload).

## Result

Built: the `disputes` module (reader and shop routes, the hourly escalation sweep, `outcomeOf` for 08-07), two migrations with their rollbacks, the dispute photos through `listings/public`, the « Litige » chip of the parcels list, the reader's page `/orders/{ref}/dispute` and the shop's « Litige » on the parcel page, fr/en, the 10-01 FAQ without « bientôt ». No money moves: a refund is only recorded (`outcome`, `refundItemIds`, journal `DISPUTE_REFUND_AGREED`).

Tests run (targeted, not the full suite; verify left to the close):
- `binah-heavy … vitest run -c vitest.config.e2e.ts test/disputes.e2e-spec.ts`: 10/10, 1 file (private DB `binah_s0904_test`).
- `binah-heavy … test/migrations/disputes.e2e-spec.ts`: 1/1 (migration, constraints, both rollbacks, re-apply).
- API unit: `dispute-window.spec.ts` (16), `dispute-rules.spec.ts`, `dispute-writes.spec.ts`, `user-throttler.guard.spec.ts`, `whatsapp-messages.spec.ts`, `preference-kind.spec.ts`, `cron-lock-coverage.spec.ts` (pre-commit `vitest related`).
- Web: `__tests__/disputes.test.tsx` (5) + `__tests__/seller-parcels.test.tsx` (10): 15/15, 2 files.
- Typecheck api, web, openapi-client; lint (web oxlint, `check-messages`, `lint:native`); `pnpm lint:deps`: no violation.

Browser check (`binah-heavy` + `binah-serve`, private clone `binah_s0904_browse` of the dev DB, dropped on exit; demo accounts, none created; no photo uploaded):
- Reader, 1440 fr: order BNH-0512-0014 shows « Un souci avec cette commande ? »; the form (5 reasons, text, footnote with the FAQ link, « Comment ça se passe ») sends « Il manque un livre »; the thread, the « Aide possible à partir du … » date and the toast show. 390 fr: form readable, radios and photo tile fit.
- Shop (vendeur Bastos), 1440 fr: « Litige » chip on the parcels list; the parcel page shows the banner (reason, 48 h deadline), the ticked book, the thread, Rembourser / Je ne suis pas d'accord / Marquer comme résolu; a reply and « proposer de clore » work. 390: Rembourser opens as a bottom drawer (Toute la commande / Les livres cochés).
- Reader, 390 en: the thread shows the shop's reply and offer; confirming closes it (POST 200). No console error.
- Fixed from the check (commit f81826d1): a settled dispute vanished behind a fresh form, it now stays shown with « Signaler un autre souci »; the empty « annoncé / reçu » photo columns showed for a missing book, now only when the reader sent photos; legend spacing of the reason list.
- Note: at 390 the floating bottom bar covers the « Envoyer » button while scrolling; a cdt click by uid landed on the bar once (tool artefact, a finger scrolls first), the send worked at 1440.

Browser grid, review round 2 (`binah-heavy` + `binah-serve`, private clone `binah_s0904_browse` of the dev DB, dropped on exit; demo accounts, none created; no photo uploaded; servers stopped and tab closed after):
- Reader, 1440 fr: the form (5 reasons, text, footnote, « Comment ça se passe »). 390 fr: « Envoyer » scrolled to with the tab bar shown ends at 700 px, bar from 760 px: above it, tapped, POST 201, the thread opens with « Marquer comme résolu », the help date and « Répondre » (also above the bar). 390 en and 1440 en/fr: the thread, « Reply » above the bar at 390, no horizontal overflow.
- Shop (vendeur Bastos), 1440 fr: « Litige » chip on the parcels list; the banner « Il manque un livre », the ticked book, the thread; a reply sent (POST 200, toast). 1440 en, 390 en and fr: Refund / I do not agree / Mark as resolved / Reply, « Répondre »/« Reply » above the tab bar at 390; « Rembourser » opens a bottom drawer at 390.
- Escalated (status set in the clone): the shop page at 390 fr/en and 1440 en shows « L’équipe Binah Shelf regarde avec vous deux. » and only « Je ne suis pas d’accord » and « Répondre »: no Rembourser nor Marquer comme résolu.
- No console error. Nothing fixed from this check.

Closure (review round 2): verify green on the branch's private test DB (`binah-heavy ai-flow verify --story …`, 19 min 29 s): typecheck, test (api unit + e2e, web), lint, lint:deps. Two earlier runs went red: through plain `heavy` on the shared `binah_test` (session-store null under a concurrent suite), then two real pins this story moved: the parcels row now carries `disputeOpen` (5ab73f3e) and the help FAQ's dispute answer no longer says « Bientôt » (aaee1ea6).

### Rollback Notes

Review round 1 fixes (18/12, targeted, no verify): `binah-heavy … test/disputes.e2e-spec.ts` 13/13 (4 new tests red first: settled order, hourly notice and proposal, simultaneous openings, suspended shop); API unit `src/disputes src/notifications src/common/errors` 59/59; web `disputes.test.tsx` + `seller-parcels.test.tsx` 17/17; typecheck api, web, openapi-client; oxlint on touched files; check-messages, native, tokens; `lint:deps` clean. OpenAPI and client regenerated (`DISPUTE_ALREADY_SETTLED`).
