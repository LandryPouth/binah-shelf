# Plan — Story 11-03

## Implementation Context

Likely files:
- a migration (`NotificationPreference`, `NotificationConsent`) and its rollback file;
- `apps/api/src/notifications/{preferences.controller,preferences.service,notifications.service}.ts`;
- `apps/api/test/notification-preferences.e2e-spec.ts`;
- `apps/web/components/account/my-account/*` (the « notifications » section leaves `SOON_SECTIONS`), `apps/web/components/account/notifications/*`, the epic 03 code step component reused (`apps/web/components/onboarding/*`; find its name);
- `apps/web/components/requests/*` (the WhatsApp line);
- `apps/web/messages/fr.json` (`notifications`, `account.soon.notifications` removed);
- regenerated OpenAPI files.

Search anchors: `SOON_SECTIONS`, `soon.notifications`, `PhoneVerifications`, `MyPhoneDto`, the code step's `Code-whatsapp` component.

Execution mode: `STANDARD` (consent and personal data, on 11-01's module, no new boundary). Scout pre-step: `no`.

Avoid: `apps/api/src/requests/*` (11-04, 11-05 in parallel), except reading consent through `notifications/public`.

Validation focus: nothing is sent without consent for the current number; per-user writes.

## Decisions

- **Owner decision (Landry Pouth, 11/12/2026, Claude Code, questions epic 11)**: decision 2: a verified number and consent per kind. The code step is epic 03's, on WhatsApp (simulated until the Meta account exists); no SMS channel is added. SMS alongside WhatsApp comes after the proof of concept.
- **Owner decision (Landry Pouth, 11/12/2026, Claude Code, questions epic 11)**: Every new text exists in French and English (`fr.json` and `en.json`): the owner wants the app bilingual.
- **Merge with 11-04 (CI of PR #126, 14/12)**: the 11-04 test « a request the owner hid … SKIPPED · REF_GONE » came from develop with a reader who only has a verified number. Under 11-03, a verified number without consent stops at NO_CONSENT before the request is read, so the test ended NO_CONSENT. Its fixture now uses `consentedNumber`, like every sibling test 11-03 moved. Its intent is unchanged: a consenting reader whose request was hidden still ends SKIPPED · REF_GONE with nothing sent. Consent is checked before the reference, so a reader without consent is never told anything about the request.
- **Consent is per number**, not per account: the person who says yes is the holder of that number at that time.
- **The four kinds default to on at consent**, as on board Compte. Before consent, nothing is sent at all.
- **A new yes turns the four kinds back on, deliberately** *(review round 2, owner absent)*: a yes is given again only after a new number or « Ne plus rien recevoir », and the board shows the defaults on at each yes. The product risk (a kind the reader had turned off comes back) is accepted for the MVP; keeping earlier switches is a later idea.
- **One current number per account, a shop's included** *(review round 2)*: verifying a shop's number through epic 03 ends the reader's yes for their own number, as any other new number does; the prompt already says the number may be a shop's. Fixed by `notification-preferences.e2e-spec.ts::verifying a shop’s number ends the yes for the reader’s own number`.
- **Opt-out by « STOP » wins over the switches.** Only the reader, from their phone, can undo it (Meta's opt-out rules).
- **Stacked base (run of 13/12).** The orchestrator started this branch from `story-11-02-shared-meta-webhook` (bf665e7a), with 11-01 and 11-02 closed but not yet on `develop` (#115 landing): the « landed on develop » pre-check is met by the stack, not by `develop`. Merge after #115.
- **Where a message goes: the consented number, not the latest verification.** Verifications are purged after 30 days (`purgeCutoffs`), so `VerifiedPhones.latestOf` (11-01) would go null a month after a yes and stop every message. The outbox now sends to `NotificationConsent.phoneE164`, checked at each send by `VerifiedPhones.holdingSince(user, phone, consentedAt)`: CHANGED (the reader verified another number since) → `SKIPPED · NO_CONSENT`; TAKEN (another account verified it since, 11-01's recycled-number rule) → `SKIPPED · NO_VERIFIED_NUMBER`, as 11-01 said it. `latestOf` had no other caller and is removed. Review round 1 (P1): `holdingSince` alone held only while the verification rows that showed the change existed, and the purge deletes them after 30 days, so the old yes came back. The change is now made durable when it happens: `PhoneVerificationService.check` runs `PhoneVerifiedHooks` inside the verification's transaction, and `notifications` registers `NotificationPreferences.supersede`, which deletes the account's yes for any other number and every other account's yes for this number. `holdingSince` stays as a second check within the window. Review round 2: a yes written at the same moment as a verification could still slip past the hook, so the two are serialised: `lockNumberFacts` (phone-verification/public) takes transaction-scoped advisory locks, the account's then the number's; `check()` takes both before the row turns verified and runs the hooks, `consent()` takes the account's, reads the number, takes the number's, reads it again and writes the yes in the same transaction. A verification either commits before the yes reads (and is seen: refused) or waits for it (and its hook ends it). With that, a consent row only ever names a number nobody verified since, whatever the purge removed; `NotificationConsent` has an index on `phoneE164` for the hook's lookup.
- **Check order at send:** consent → number still held → kind's switch → « STOP » (on the consented number) → sender configured → renderer. A switch read at send time, never cached: turning a kind off stops what is still queued.
- **`PREFERENCE_KIND_OF` here vs 11-04.** Same name and place (`notifications.service.ts`, exported from `notifications/public`), typed `Record<NotificationKind, NotificationPreferenceKind>` since the switches are their own enum here. 11-04 typed it `Record<NotificationKind, NotificationKind>` with `REQUEST_FOUND: 'REQUEST_ANSWERED'`: at the merge, keep this type and add its line; its `preference-kind.spec.ts` passes unchanged. Not written here to avoid an add/add conflict.
- **One consent row per reader** (`userId` primary key), replaced by a new yes: « a changed number needs a new consent » is the row's number differing from the one now held. `DELETE …/consent` drops the row and leaves the switches as they were (a new yes turns the four on again, as the board's defaults).
- **11-01 and 11-02 tests changed with the rule, not weakened.** Their readers who must receive a message now say yes first (`requestWorld.consentedNumber`); the reader without a number now ends `NO_CONSENT` instead of `NO_VERIFIED_NUMBER` (no number, so no yes: the first check). The recycled-number test keeps `NO_VERIFIED_NUMBER`.
- **Web: no nested overlay.** On a phone « Ce qu'on vous envoie » is already a drawer; « Réactiver » unfolds its explanation in place and « Ne plus rien recevoir » acts at once (reversible by a new yes, with a toast) instead of opening a second overlay. The code step opens in place of the number row, with « Annuler ». The number's « Changer » is named « Changer le numéro WhatsApp » for screen readers (the password row already has a « Changer »).
- **`.dependency-cruiser.cjs`: `test/notification-preferences.e2e-spec.ts` joins the notifications e2e allowed to import the dev WhatsApp sender** (rule `phone-messages-via-verification-only`), for the same reason as 11-01's and 11-02's: it records which number a message went to. No `src` file gained access.
- **The masked number is `maskPhone`'s** (`+237 6•• •• •• 12`), the one format of epic 03, not the mockup's `6 77 •• •• 12`: one implementation per rule.
- **`/requests` line**: ticked while the yes holds and « Réponses à mes demandes » is on; unticking turns that kind off only. Without a yes for the current number it is a link « Confirmer mon numéro » to `/account#notifications` (consent is given there, with its explanation, never by a tick on another page).
- `REQUEST_FOUND` (story 11-04) has no preference of its own: it obeys `REQUEST_ANSWERED`'s « Réponses à mes demandes ». Key the preference check on `PREFERENCE_KIND_OF[kind]` (`notifications/public`), never on the kind (11-04 review round 2).

## Test Plan

- TDD: e2e for consent, kind off, no consent, number change, ownership.
- Web Vitest: the section, the switches, the disabled Phase 2 rows, the request form line.
- Browser: `cdt` at 390 and 1440 px with an existing test account and the dev code.

## Acceptance Traceability

| # | Criterion | Proof |
|---|---|---|
| 1 | consent after code | `apps/api/test/notification-preferences.e2e-spec.ts::consent turns the four kinds on` |
| 2 | kind off | `apps/api/test/notification-preferences.e2e-spec.ts::kind off skips` |
| 3 | no consent | `apps/api/test/notification-preferences.e2e-spec.ts::verified for a shop is not consent` |
| 4 | new number | `apps/api/test/notification-preferences.e2e-spec.ts::new number needs new consent`, `…::new number needs new consent, after the purge too`, `…::a number another account verified never goes back to the old reader, after the purge too`, `…::a yes written while another account verifies the number waits for it, then is refused`, `…::verifying a shop’s number ends the yes for the reader’s own number` |
| 5 | ownership | `apps/api/test/notification-preferences.e2e-spec.ts::own preferences only` |
| 6 | boards | `apps/web/__tests__/account-notifications.test.tsx::section and switches`; `cdt` at 390 and 1440 px |

## Commands

```bash
pnpm run typecheck
pnpm run lint
pnpm run lint:deps
pnpm run test
```

## Rollback

Revert the merge, then run the rollback file in one transaction. It drops both tables, maps `NO_CONSENT`/`KIND_OFF` rows to `NO_VERIFIED_NUMBER`, rebuilds the reason enum and deletes the migration's `_prisma_migrations` row (proved by `test/migrations/notification-preferences.e2e-spec.ts`). Beware the reverted window: the code of 11-02 sends to any verified number, consent or not; pause the sweep or keep the window short.

## Review findings

### Round 1 — FAIL (security / consent)
- [x] P1 apps/api/src/phone-verification/verified-phones.ts:47-57 + phone-verification-cleanup.service.ts:33 — `holdingSince` decides CHANGED/TAKEN only from verification rows newer than the consent; the 30-day purge deletes them and the old consent comes back (A: reader moved to B, B purged → sends to A again; B: another account took A, purged → sends to the stranger). Regression from 11-01; AC4 holds only 30 days — fix: durable invalidation at verification time via a « number verified » hook exposed by phone-verification/public and registered by notifications (like AccountDeletionHooks): on verify(userId, phone) delete userId's consent if phoneE164 differs and every other user's consent on that phone (or a `supersededAt`); e2e: consent A, verify B, delete B's verification row → `SKIPPED · NO_CONSENT`; same for the other-account case (→ no send); correct plan.md:30 risk note.
- [x] P2 apps/api/test/notification-preferences.e2e-spec.ts — no test purges/backdates verification rows; « new number needs new consent » only proves the 30-day window — fix: the purge tests above in the AC4 traceability line.
- [x] P3 apps/api/src/notifications/preferences.service.ts:55-68 — consent goes to the server's current number, not the one shown (another tab may have verified another number) — fix: send the displayed number reference (verifiedAt or masked number) and 409 on mismatch.
- [x] P3 apps/web/components/account/notifications/notification-settings.tsx — row reads « Confirmer mon numéro » beside an active consent once the reader's own verification is purged — fix: « Changer » when the consent holds.
- [x] P3 « Ne plus rien recevoir » sits right under the switches in the 390 px drawer, easy mis-tap — fix: separate it visually (spacing/destructive styling) or a light confirm.
- [x] P3 reader consent prompt offers a number verified only for a shop application without saying so — fix: say where the number was confirmed (or a neutral line that it is the last confirmed number).
- [~] P3 drawer rows may sit under the fixed bottom bar at 390 px — fix: bottom padding + safe-area in the drawer, checked in the browser. — no change: checked at 390 px on binah17_browser (round 1 fix): the drawer is a modal above the tab bar with `pb-[calc(28px+safe-area)]`, « Ne plus rien recevoir » is hit-tested clear at its bottom; on the page, the tab bar covers only what is scrolled under it and the page end leaves room (`heldRoom`), so every row is reachable by scrolling. The implementer's mis-click was cdt clicking a row lying under the bar before scrolling.

### Round 2 — PASS (full diff, round 1 re-check) — 0 P1

- [x] P2 apps/api/src/notifications/preferences.service.ts:55-69 — consent() reads currentOf / PHONE_CHANGED outside a transaction then upserts; a verification of the same number by another account between read and upsert leaves a consent that supersede missed, back to HELD after the purge — fix: one transaction with pg_advisory_xact_lock(hashtext(phoneE164)) taken in both check() and consent(), re-read currentOf/holdingSince inside the lock; test interleaving (or stale read stub); correct plan's "No residual risk" sentence — fixed: `lockNumberFacts` in `check()` and `consent()`, re-read under the lock, one transaction; test « a yes written while another account verifies the number waits for it, then is refused » (red before the fix: the yes landed at once)
- [x] P2 tasks.md Result/Risks — "purge window of the residual consent" contradicts plan.md — fix: update once P2-1 is closed — fixed: the Risks line names the closed race
- [x] P3 apps/api/src/phone-verification/phone-verified-hooks.ts:9-12 — hook failure rollback untested — fix: e2e with a throwing hook: check fails, verifiedAt stays null, consent untouched — fixed: « a hook that fails rolls the verification back: nothing verified, no yes ended »
- [x] P3 NotificationConsent has no index on phoneE164 (supersede deleteMany per verification) — fix: @@index([phoneE164]) in the story's migration — fixed: `NotificationConsent_phoneE164_idx` in 20261213210000 (unmerged migration) and the schema; the migration test checks it after the rollback and re-apply
- [x] P3 no queued-then-withdrawn sweep test — fix: queue a row, withdraw consent / turn the kind off, sweep → skipped — fixed: « checked at send time: … skipped by the sweep » (KIND_OFF, then NO_CONSENT)
- [x] P3 a shop-number verification ends the reader's consent silently — fix: one-line decision in plan.md plus a test fixing the behaviour — fixed: Decision « One current number per account » and its test
- [x] P3 a new yes turns all four kinds back on (board defaults, decided) — fix: keep, restate as deliberate in Decisions (product risk, owner absent) — kept: Decision « A new yes turns the four kinds back on, deliberately »
