# Plan — Story 08-05

## Implementation Context

Likely files:
- migration `PayoutNumber` (+ `.down.sql`);
- `apps/api/src/payments/{payout-number.service,payout-number.controller}.ts` (+ specs), `provider/{mmgate-identity,mask}.ts` (+ `mask.spec.ts`);
- `phone-verification/public` (code send/check reuse), `notifications/public`;
- admin « À traiter » row; `apps/api/test/payout-number.e2e-spec.ts`; web seller settings, fr/en.

Search anchors: `PhoneCodeSender`, `phone-verification`, `INSERIDENTITE`, `VERIFIDENTITE`, `ownApprovedShop`.

Execution mode: `STRICT`. Scout pre-step: no.

Avoid: logging any v1 URL; sending payouts.

Validation focus:
- password never logged or returned;
- 72 h delay enforced server-side by `activeFrom`.

## Model and states (31/12, compared with the code after 08-01, 08-02, 08-11)

What the code already gives: `payments` with its own provider port and `databaseNow`; `operatorOf`
(MTN / Orange, from the prefix); `phone-verification` (codes, limits, sender, kept inside); the
`notifications` outbox (to a reader's consented number only); `shops/public` (`ownApprovedShop`);
09-05's controller-free owner module for an admin decision. No ledger yet (08-04 runs elsewhere).

`PayoutNumber` (`payments` only): `storeId`, `operator`, `msisdn` (9 digits), `status`,
`codeVerifiedAt`, `holderName`, `holderCheckedAt`, `nextHolderCheckAt`, `confirmedByShopAt`,
`reviewReason`, `confirmedAt`, `change`, `replacesId`, `activeFrom`, `replacedAt`, `cancelledAt`,
`decidedAt`, `decidedById`, `decisionReason`, `createdAt`, `updatedAt`.

| State | Meaning | Who moves it, and to what |
|---|---|---|
| `CODE_SENT` | number typed, code on its WhatsApp | shop owner: types the code (`HOLDER_PENDING`), asks it again, cancels |
| `HOLDER_PENDING` | code proven, holder's name not read | server: the check, at once then hourly (`AWAITING_SHOP`); owner: cancels |
| `AWAITING_SHOP` | name read, « c'est bien vous ? » | shop owner: « Oui » (`ACTIVE` / `SCHEDULED`, or `NEEDS_OWNER`), « Non » (`NEEDS_OWNER`), cancels |
| `NEEDS_OWNER` | « Non », a holder that is not the name recorded at the shop's approval, a name changed since or never recorded, or a number this shop already had sent to the admin or refused | admin: confirms (`ACTIVE` / `SCHEDULED`) or refuses (`REFUSED`), with a reason; shop owner: cancels |
| `SCHEDULED` | a change confirmed, waiting 72 h | time: `ACTIVE` at `activeFrom` (database clock); shop owner: cancels before |
| `ACTIVE` | the number paid | a later change taking effect (`REPLACED`) |
| `REPLACED`, `CANCELLED`, `REFUSED` | final | none |

- One shop, in the database: a partial unique index on `ACTIVE`, another on the in-progress states
  (`CODE_SENT` to `SCHEDULED`), and one on the first (non-change) number ever confirmed. CHECKs:
  no `SCHEDULED` / `ACTIVE` / `REPLACED` row without the code, the holder check, the confirmation
  and `activeFrom`; a change's `activeFrom` is at least 72 h after `confirmedAt`.
- A new number cancels an unconfirmed one (its code and holder check are void: they hang on that
  row). While a change waits its 72 h, a new number is refused: cancel first.
- Writes of one shop run one at a time (advisory lock `payout-number:<store>`), with every update
  conditional on the state it leaves. A due `SCHEDULED` is promoted by the next write; reads and
  `payoutNumberReady` compute it from the database clock, so no job is needed for the 72 h.
- Review 2: `SCHEDULED` / `ACTIVE` also move to `REFUSED` when the admin blocks the number, and
  `AWAITING_SHOP` to `CANCELLED` at a « Oui » 7 days after the name was read.
- The code: `phone-verification`'s codes, with a `context` (`payout:<row id>`): same limits (3 an
  hour an account, 5 a number, 60 s), 3 tries, spent once and in the same transaction as the row's
  move; it never counts as the account's verified phone.
- `payoutNumberReady(db, storeId)` (`payments/public`): `{ payoutNumberId, operator, msisdn }` or
  null, also null for a shop that is not `APPROVED` (review 2; its row is locked `FOR SHARE`, so a
  suspension waits for the payout's transaction). It takes the shop's advisory lock, so a cancel
  still being written is waited for; 08-06 passes the short transaction that records the payout.

## Screens' texts

« Réglages » › « Versements » / « Settings » › « Payouts » (`/seller/settings?tab=payout`), admin
« À traiter » chip « Versements » / « Payouts »:

| Where | fr | en |
|---|---|---|
| section title | Où recevoir votre argent | Where your money goes |
| field | Numéro Mobile Money (MTN ou Orange) | Mobile Money number (MTN or Orange) |
| send | Recevoir le code sur WhatsApp | Get the code on WhatsApp |
| code | Saisissez le code envoyé au {number} | Enter the code sent to {number} |
| holder pending | Vérification du titulaire en cours | Checking the account holder |
| question | Titulaire : {name} — c'est bien vous ? | Account holder: {name}. Is that you? |
| answers | Oui, c'est mon compte / Non | Yes, this is my account / No |
| review | Binah Shelf vérifie ce numéro | Binah Shelf is checking this number |
| waiting | Nouveau numéro actif le {date} | New number active on {date} |
| cancel | Annuler le changement | Cancel the change |

Every other string is in `fr.json` / `en.json` (`sellerSettings.payout`, `adminDesk.payout`).

## Differences with the spec (31/12)

- Assumption (owner absent 31/12): the holder check is its own port (`provider/holder-names.ts`),
  not a method of `MmgateProvider`: the payment provider stays untouched.
- Assumption (owner absent 31/12): **MMGate v1's paths and answers are not recorded anywhere in
  this repo** (study §4.3 names the routes and where the password goes, nothing else). The real
  adapter has the safe transport and no contract: it sends nothing and answers « unavailable », so
  in production no number is checked and nobody is paid until the contract is filled in
  (`MMGATE_IDENTITY_CONTRACT`). Nothing was guessed, MMGate was not called.
- Assumption (owner absent 31/12): more states than the spec names, one row per attempt; `storeId`
  keeps several rows (history), one active.
- Assumption (owner absent 31/12): a new number while a change waits its 72 h is refused
  (`PAYOUT_NUMBER_CHANGE_PENDING`), never a silent cancel.
- Assumption (owner absent 31/12): names match when every word of the shorter (at least two) is in
  the longer, accents, case and order aside; one word only must be equal.
- Assumption (owner absent 31/12): a number the admin refused for this shop goes to the admin again,
  whatever the name.
- Assumption (owner absent 31/12): the 72 h run from the confirmation (the admin's, for a
  `NEEDS_OWNER` change).
- Assumption (owner absent 31/12): an email also goes to the account when the first number is set
  (the first is paid at once: nothing else would tell the owner of a stolen session).
- Assumption (owner absent 31/12): journal codes add `PAYOUT_NUMBER_CANCELLED` (a waiting change
  cancelled); lines hold the masked number only, never the holder's name.
- Assumption (owner absent 31/12): cancelling is open to the shop's owner even when the shop is
  suspended or no longer approved (it only keeps the old number); every other write needs an
  approved shop. An admin who owns the shop cannot decide it (`OWN_SHOP`).
- Assumption (owner absent 31/12): a deleted owner's numbers are cancelled, masked and unnamed:
  `payoutNumberReady` answers null, and money still owed to that shop is the admin's to settle
  (08-06 / 08-09).
- Assumption (owner absent 31/12): the WhatsApp notice to the old number is a security message: it
  ignores the reader's switches and consent, and still obeys « STOP » (the email goes anyway).
- Not on board Vendeur-reglages: its « suspendus 48 h » and « code au numéro actuel » are older
  than the epic (72 h, old number stays paid, code on the new number): the spec wins.

## Decisions

Review round 1 (31/12, theft and money):

- A new number, the first as a change, asks the password (`IdentityProof`, the rule of account
  deletion: without a password, a Google or Facebook sign-in of less than 10 minutes). The other
  writes do not: none can bring a number in (a code goes to the number typed with the password).
- The holder is compared with `Store.ownerNameAtApproval`, written by the approval and, for the
  shops already approved or suspended, by migration 20261231211200 with that day's name. The
  account's name must still be that one (words, case and accents aside); else, or with none
  recorded, the admin decides and sees both names.
- The recorded name never moves when the admin confirms a number: they approve a number, not a new
  identity. Today no path leads from `APPROVED` back to review; should one be added, the new
  approval records the name of that day (the same code). Limit: an owner who rightly renamed their
  account goes to the admin at every new number, and nothing changes the recorded name.
- A number with an earlier row of this shop carrying a `reviewReason` goes to the admin again,
  whatever the names, even after the admin confirmed it once.
- Lock order: the shop's advisory lock, then any row. The account deletion takes it first
  (`AccountDeletionHooks.registerLock`), the code step before the code's row is spent. 08-06 calls
  `payoutNumberReady` before it locks the shop's row, in READ COMMITTED (else it throws).
- A confirmed number is said for 7 days on the seller's home and « Versements », read from the
  database: the existing outbox sends WhatsApp only, so the emails stay best effort.
- Known limits: two first names match any holder who has both; a session stolen less than 10
  minutes after a social sign-in passes for an account without a password, as for its deletion; a
  thief who has the password and a SIM in the owner's recorded name is paid at once on a first
  number (a 72 h wait on the first is the owner's question, not added).

Review round 2 (31/12):

- « Bloquer le numéro » (admin, under a shop's row in « Toutes les boutiques »): the number paid or
  about to be becomes `REFUSED`, an existing state, so no migration: nothing reads it as payable,
  and typed again it goes to the admin (`REFUSED_BEFORE`) after a new code. A blocked row is a
  `REFUSED` one with a `confirmedAt`. Journal `PAYOUT_NUMBER_BLOCKED`; the reason is read by the
  shop; an email to the account and the 7-day notice tell it; no WhatsApp goes to the blocked
  number. Asked again it answers the same. An admin may block a number of their own shop (it only
  stops money). Blocking one number leaves the shop's other one, paid or due.
- After a block of the only number, the next one is a change (the shop had a number before): it
  waits 72 h and no number is paid meanwhile.
- The cancel has its own limit (30 an hour, `PayoutCancelLimit`), counted only when there is a
  number to drop: the other writes, unknown ids and stale ones use none of it.
- A holder's name left unanswered 7 days is void, checked at « Oui » (`PAYOUT_NUMBER_EXPIRED`).
  « Non » after 7 days still goes to the admin.
- « No name recorded at approval » is its own reason on the desk (`NAME_UNRECORDED`), derived from
  the stored `NAME_MISMATCH`: no new enum value.
- The approval takes `ownerName`, the name the desk showed, and answers 409 `OWNER_NAME_CHANGED`
  if it moved. Optional in the API, so a web server of the previous version still approves during a
  deploy; the desk always sends it.

- v1 identity accepted by the owner (decision 7) with a dedicated server user; switch to a v2 route when MMGate offers one.
- Name comparison is a help, not a gate: the shop's explicit « Oui » plus the owner's decision on a mismatch.

Review round 4 (01/01/2027):

- Which blocks the shop reads (`blockedNumbers`): every block of the last 30 days, plus the latest
  older one while no number is paid (« paid » is the active number the page shows); a number
  confirmed again since its block is left out; latest first, at most 20. It replaces « since the
  last number confirmed and kept ». « Confirmed again » is any later confirmation of that number,
  even of a change the shop cancelled since.
- Past the ceiling of cancel misses, 429 answers only an id that names no number of this shop; a
  number of the shop with nothing left to drop answers its 409, from one read, with no lock.
- A shop not approved is told nothing is paid: no sentence of « Versements », of the cancel's
  question or of the notice (the seller's home too) says a number is paid or from when.

## Security Questions (for the STRICT review)

- Can the v1 password leak through logs, Sentry, errors or tests' snapshots?
- Can a session thief redirect payouts instantly (72 h delay, notice to the old number)?

## Test Plan

Unit: masking, operator from prefix, activeFrom. e2e: set, mismatch, change and cancel, roles. Web: settings flow. Browser: 390/1440 fr/en.

## Acceptance Traceability

Paths from the repo's root.

0. Review round 1, theft: `apps/api/test/payout-number.e2e-spec.ts::P1-1c: a stolen session alone sets no number`, `::P1-1b: the account renamed`, `::P1-1a: a number once sent to the admin` ; `apps/api/test/shop-review.e2e-spec.ts::the approval note` (the name recorded) ; `apps/api/test/migrations/payout-number.e2e-spec.ts` (backfill, guard, rollbacks)
1. First number active, one `PAYOUT_NUMBER_SET`: `apps/api/test/payout-number.e2e-spec.ts::AC1: the first number` ; `apps/web/__tests__/payout-settings.test.tsx::the first number: the number, then the code`
2. « Non » → `NEEDS_OWNER`, nobody paid, on « À traiter »: `apps/api/test/payout-number.e2e-spec.ts::AC2: « Non » → NEEDS_OWNER` ; `apps/web/__tests__/admin-desk-payouts.test.tsx::the row`
3. 72 h, notice to the old number, cancel: `apps/api/test/payout-number.e2e-spec.ts::AC3: a change waits 72 h` and `::AC3: a cancel before the 72 h` ; `apps/api/test/migrations/payout-number.e2e-spec.ts::the database refuses an unverified payable number`
4. No URL, user or password in logs or Sentry: `apps/api/src/payments/provider/holder-names.sentry.spec.ts::records an ordinary call, and nothing of the identity one` ; `apps/api/src/payments/provider/holder-names.spec.ts::does not follow the redirect` and `::masks the password itself`
5. Production with mmgate and no v1 account refuses to start: `apps/api/src/payments/payments.boot.spec.ts::production with mmgate and no v1 account refuses to build`
6. Another shop or a reader 403/404: `apps/api/test/payout-number.e2e-spec.ts::AC6: anonymous 401`
7. « Versements » 390/1440 fr/en, shadcn only: `apps/web/__tests__/payout-settings.test.tsx` (behaviour, fr) and `scripts/check-native-elements.mjs` ; looked at in a browser on 31/12 (review 2): « Versements » at 390 px in `/fr` and `/en`, the admin row and dialog at 390 and 1440 px; « Versements » at 1440 px not looked at
8. Review round 2: `apps/api/test/payout-number.e2e-spec.ts::R2 P2-1` (block, access, lock, shop not approved), `::R2 P2-2`, `::R2 P3-1`, `::R2 P3-2` (five), `::R2 P3-3`, `::R2 P3-5` ; `apps/api/test/shop-review.e2e-spec.ts::the approval records only the name the admin saw` ; web `admin-shops.test.tsx::« Bloquer ce numéro »`, `payout-settings.test.tsx::a blocked number`, `admin-desk.test.tsx::the applicant renamed`

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Rollback

Revert the merge, then, right before the reverted code starts, run in this order
`prisma/rollbacks/20261231211200_payout_number_review.down.sql`,
`prisma/rollbacks/20261231211100_payout_number_notification.down.sql` and
`prisma/rollbacks/20261231211000_payout_number.down.sql` (each one `DO` block). Lossy: every payout
number and every name recorded at approval goes; export `"PayoutNumber"` first once money was paid
to one. Nothing else reads the table until 08-06.

Rolling deploy (P3-9): an instance still on the old code ignores `PhoneVerification.context`, so
while both run it can take a live payout code for the account's own phone code (that number then
shows as the account's verified phone; its holder did receive the code, and no payout number moves).
It lasts the overlap of the deploy only. A shop approved by an old instance records no name: its
numbers go to the admin.

While both run, an old instance also cannot send the `PAYOUT_NUMBER_CHANGING` warning (review 2):
its sweep finds no switch for that kind, so for an owner who consented to messages the send throws
and the row goes back to the queue, ending `FAILED` after 5 claims (`SKIPPED` for one who did not).
A new instance's sweep sends it only if it claims the row first. The email and the 7-day notice on
the seller's pages do not depend on it.

## Review findings

### Round 1 — FAIL (Opus, theft and money)

- [x] P1-1 `payout-numbers.service.ts:118-121`, `:63-75`, `identity/account.service.ts:76-80` — a stolen seller session renames the account to its own SIM holder's name, then its number is payable at once (first number); or it submits again a number waiting for the admin, whose row is cancelled and never decided — fix: (a) a number with any earlier row of this shop carrying a `reviewReason` or a refusal goes to the admin, whatever the name now; (b) the holder is compared with the owner's name frozen at the shop's approval, never with a name the session can edit; no frozen name, or a name changed since: `NEEDS_OWNER`; (c) submitting a number asks for the password through `proveIdentity`; (d) e2e for both scenarios, seen failing first.
  Fixed: password on every new number (`IdentityProof`), holder compared with `Store.ownerNameAtApproval`, a number once flagged goes back to the admin, who sees both names. Tests: `test/payout-number.e2e-spec.ts::P1-1a|b|c` (seen failing first).
- [x] P2-1 `payout-numbers.service.ts:45` — a suspended shop may cancel a change but cannot see it — fix: `read` uses `ownShop`; the tab shows, with « Annuler » only.
  Fixed: `read` uses `ownShop`, `canEdit` false leaves only the drop or cancel. Tests: `test/payout-number.e2e-spec.ts::P2-1`; web `seller-suspended.test.tsx`, `payout-settings.test.tsx::a shop that may not write`.
- [x] P2-2 `payout-number.ts` — deadlock with a caller that locks `Store` first — fix: write the order (advisory lock, then `Store`), align account deletion, a test with two transactions held open.
  Fixed: order written (advisory lock, then any row); deletion takes it first (`registerLock`), the code step before the code row. Test: `test/payout-number.e2e-spec.ts::P2-2` (500 before, two transactions).
- [x] P2-3 `payout-number-notices.ts:52` — the only warning of a first number can be lost by a restart or a mail outage — fix: a durable sending (the existing outbox if it fits, else a notice « numéro enregistré le … » on the seller's home and « Versements » for 7 days). Same for a change.
  Fixed: the outbox sends WhatsApp only: a 7-day notice read from the database on the seller home and « Versements ». Tests: `test/payout-number.e2e-spec.ts::P2-3`; web `seller-suspended.test.tsx`, `payout-settings.test.tsx::a number approved lately`.
- [x] P2-4 `provider/holder-names.ts:47` — with no MMGate contract, the page promises a retry that never succeeds, and the API boots green — fix: an honest sentence, a warning at startup and in Sentry in production.
  Fixed: `holderCheckOpen` false changes the sentence; a warning and a Sentry report at start. Tests: `test/payout-number.e2e-spec.ts::P2-4`, `src/payments/payout-holder-closed.spec.ts`, web `payout-settings.test.tsx::while no operator can be asked`.
- [x] P2-5 `soon.payouts.lead` fr/en — « Rien à faire pour l'instant » is false — fix: point to « Réglages › Versements » after approval.
  Fixed: the step points to « Réglages › Versements » after approval, badge « Après validation ». Test: web `onboarding.test.tsx`.
- [x] P3-1 plain SQL can change the number or the dates of an `ACTIVE` row — fix: a trigger freezing `msisdn`, `operator`, `storeId`, `confirmedAt`, `activeFrom` once set; masking at account deletion stays allowed.
  Fixed: trigger `PayoutNumber_frozen` (migration 20261231211200), masking allowed. Tests: `test/payout-number.e2e-spec.ts::P3-1`, migration e2e.
- [x] P3-2 `payoutNumberReady` under `REPEATABLE READ` answers an outdated number — fix: refuse it, or write « READ COMMITTED only ».
  Fixed: `payoutNumberReady` throws outside READ COMMITTED. Test: `test/payout-number.e2e-spec.ts::P3-2`.
- [x] P3-3 no test proves the seller-side lock — fix: one for `cancel`.
  Fixed: test added: `test/payout-number.e2e-spec.ts::P3-3` (seen failing with the lock removed from `cancel`).
- [x] P3-4 the job may last 10 min against a 6 min lock — fix: a smaller batch or a time limit for a run.
  Fixed: a run stops asking after 4 min. Test: `test/payout-number.e2e-spec.ts::P3-4`.
- [x] P3-5 the check may take 60 s while the web proxy cuts at 45 s — fix: leave it to the job after 10 s.
  Fixed: the code step waits 10 s, a later answer is still written. Test: `test/payout-number.e2e-spec.ts::P3-5`.
- [x] P3-6 « STOP » on the old number silences its warning while the texts promise it — fix: say it in the admin's view and make the text true.
  Fixed: the admin view and the change dialog say a « STOP » number is not warned. Tests: web `admin-desk-payouts.test.tsx`, `payout-settings.test.tsx::« Changer » asks first`.
- [x] P3-7 two first names match any holder who has them — with (b) this is a known limit: write it.
  Fixed: known limit written in Decisions.
- [x] P3-8 « Répondez à cet email » needs a mailbox someone reads — fix: a Human to-do line.
  Fixed: Human to-do line (a mailbox behind `EMAIL_FROM`).
- [x] P3-9 an old instance ignores `context` during a rolling deploy — write it in Rollback.
  Fixed: written in Rollback.

### Round 2 — PASS (Opus, full diff: money, access, races, screens; HEAD bb4fb5b4)

- [x] P2-1 `owner-payout-numbers.service.ts` `decide`, `admin/payout-numbers.controller.ts` — the team cannot stop a SCHEDULED or ACTIVE number, yet every warning says "contact us" — fix: a journaled admin "block this number" (SCHEDULED to CANCELLED, ACTIVE to REPLACED), under the shop lock; and `payoutNumberReady` answers "not ready" for a shop that is not APPROVED
  - « Bloquer le numéro » under the shop’s row in « Toutes les boutiques » (dialog with a reason): `SCHEDULED`/`ACTIVE` → `REFUSED` (not the proposed `CANCELLED`/`REPLACED`, which read as harmless history; `REFUSED` sends a re-entry to the admin), journaled, idempotent, under the shop’s lock; email and 7-day notice; `payoutNumberReady` null for a shop not `APPROVED`.
- [x] P2-2 `payout-numbers.controller.ts` `:id/cancel` — the safety cancel shares its 30-an-hour budget with every other write: a stolen session can use it up — fix: cancel gets its own limit, and an unknown id does not use it up
  - the cancel has its own 30 an hour (`PayoutCancelLimit`, `PAYOUT_CANCEL_ACCOUNT_LIMIT`), counted only when there is a number to drop.
- [x] P2-3 `plan.md` Known limits, `tasks.md` Left open — "should a first number wait 72 h" sits in prose — fix: one `## Human to-do` line
  - `## Human to-do` line `(before: next-story)` in `tasks.md`; launch checklist regenerated.
- [x] P3-1 `submit` — racing the account deletion leaves a CODE_SENT row with its full number — fix: refuse a deleted account inside the transaction
  - `submit` takes `lockActiveAccount` in its transaction: a deleted account gets 401 and no row.
- [x] P3-2 five rules no test protects: shop lock in `submit`; lock before the code row in `verify`; `allowed()` under the lock in `submit`; approved-shop check inside `verify`'s transaction; `store: APPROVED` in the hourly job — fix: one test each, seen red
  - five `R2 P3-2` tests, each seen red with its rule removed (the lock before the code row also with the lock moved after it). The tests wait until the request is queued in `pg_locks`: a fixed delay let two of them pass without their rule.
- [x] P3-3 `payout-name.ts` `nameReview` — "differs from the name at approval" beside "no name recorded" — fix: a separate reason
  - the desk says `NAME_UNRECORDED` when the stored mismatch has no approved name (derived, no migration).
- [x] P3-4 `shop-review.service.ts:365` — the approval may record a name the admin never saw — fix: send the displayed name, 409 if it moved
  - the approval takes the shown `ownerName`, 409 `OWNER_NAME_CHANGED` if it moved; the desk says so and reads the file again.
- [x] P3-5 an AWAITING_SHOP row never expires — fix: void it after 7 days, checked at "Oui"
  - a « Oui » 7 days after the name was read cancels the row and answers `PAYOUT_NUMBER_EXPIRED`.
- [x] P3-6 no `## Test Exemption` for the renamed test, `onboarding.test.tsx:408`
  - `## Test Exemption` in `tasks.md`.
- [x] P3-7 the AC6 test title is now false
  - the title says « reads but writes nothing, except cancelling its change ».
- [x] P3-8 rolling deploy note: an old instance fails its outbox sweep on a PAYOUT_NUMBER_CHANGING row
  - written under `## Rollback`, from develop’s sweep code (not run against an old instance).
- [x] P3-9 typography: no-break space before "?", masked and full numbers never break across lines
  - no-break space before « ? » in the French payout texts and mail; numbers inserted through `unbroken()`.

### Round 3 — PASS (Opus, full diff at a0c3b86e, 31/12/2026)

- [x] P2-1 `settings/page.tsx`, `payout-settings.tsx`, `payout-numbers.service.ts` `view` — a blocked shop often cannot read the reason (blocked then suspended; blocked while a change waits; both blocked), although the dialog, the email and the notice promise it — fix: the reason of every blocked number is read in the three cases, next to its masked number; one web test per case
  Fixed: The API answers `blockedNumbers` (every block since the last number confirmed and kept, each with its masked number and reason), « Versements » lists them whatever waits, and a shop not approved still sees « Versements » when it has one or a refusal. Tests: `test/payout-number.e2e-spec.ts::R3 P2-1`; web `seller-suspended.test.tsx::blocked, then suspended`, `payout-settings.test.tsx::the paid number blocked while a change waits`, `::both numbers blocked` (seen failing first).
- [x] P2-2 `payout-number.ts` `payoutNumberReady` — no test protects `FOR SHARE OF s` — fix: the reviewer's tests R3 a (a suspension waits for the reader) and R3 b (a read crossing a suspension answers null) in the e2e file
  Fixed: Tests added: `test/payout-number.e2e-spec.ts::R3 P2-2` (two). Both seen failing with `FOR SHARE OF s` removed.
- [x] P3-1 `owner-payout-numbers.service.ts` `block` — `promoteDue` has no test — fix: age a change by 73 h, block it, expect nothing payable and the old row `REPLACED`
  Fixed: Test added: `test/payout-number.e2e-spec.ts::R3 P3-1`, seen failing with `promoteDue` removed from `block`.
- [x] P3-2 `payout-number.ts` `isBlocked` — a refused number read as blocked stays green — fix: assert `refused.blocked === false` in AC2
  Fixed: AC2 asserts `refused.blocked === false`: `test/payout-number.e2e-spec.ts::AC2`, seen failing with every refused number read as blocked.
- [x] P3-3 block dialog, email, notice — a block holds for one shop only, the words do not say it — fix: words only, « pour cette boutique » / "for this shop"; the behaviour across shops does not change
  Fixed: The dialog, the email, the notice and the seller’s line say « pour cette boutique » / "for this shop"; a `## Human to-do` line in `tasks.md`. Tests: web `payout-settings.test.tsx::a block is for this shop`, `admin-shops.test.tsx` (dialog), `test/payout-number.e2e-spec.ts::R3 P3-3, P3-7` (email).
- [x] P3-4 `payout-numbers.service.ts` `view` — the reason disappears when the blocked number is older than 20 attempts — fix: the latest refused row through its own query
  Fixed: The latest refused row and the blocks are read by their own queries. Test: `test/payout-number.e2e-spec.ts::R3 P3-4` (seen failing first).
- [x] P3-5 `payout-number.ts` `payoutNumberReady` — the caller contract is incomplete and the bare client is accepted — fix: the full contract in the comment and in 08-06's notes; a call outside a transaction refused
  Fixed: Full contract in the comment and in 08-06’s `spec.md`; the bare client is refused by the type (`$connect?: never`) and at run time (a widened type passes the check). Test: `test/payout-number.e2e-spec.ts::R3 P3-5` (seen failing first). `::08-06’s read waits for a write` now reads inside a transaction.
- [x] P3-6 journal messages — no label for `ACTIVE` and `SCHEDULED` — fix: two labels in fr and en
  Fixed: « Actif » / « Prévu », "Active" / "Scheduled". Test: web `admin-journal.test.tsx::a payout number’s states read as words` (seen failing first).
- [x] P3-7 `payout-number-notices.ts` — the masked number breaks across two lines in the email — fix: no-break spaces in the emails
  Fixed: No-break spaces in the three payout emails. Test: `test/payout-number.e2e-spec.ts::R3 P3-3, P3-7`, seen failing with plain spaces.
- [x] P3-8 `all-shops.tsx` — a suspended shop's number still reads « Numéro payé » — fix: another label
  Fixed: A suspended shop’s paid number reads « Numéro non payé tant que la boutique est suspendue ». Test: web `admin-shops.test.tsx::a suspended shop’s number is not said paid` (seen failing first).
- [x] P3-9 `payout-numbers.controller.ts` `:id/cancel` — ids that do not count have no per-account limit — fix: a high ceiling of their own, which never stops a cancel that has a number to drop
  Fixed: 300 an hour for ids with nothing to drop (`PAYOUT_CANCEL_MISS_LIMIT`): past it such an id costs one read, no transaction, no lock; a number with something to drop is always dropped (within its own 30). Test: `test/payout-number.e2e-spec.ts::R3 P3-9` (seen failing first).

### Round 4 — PASS (Opus, changes since a0c3b86e at 7eca148d, 01/01/2027)

- [x] P2-1 `payout-numbers.service.ts` `view`, `payout-settings.tsx` — block A then confirm C: nothing says why A was blocked; and a block stays for good once a change that waited at the block is paid — fix: the blocks of the last 30 days, plus the latest older one while no number is paid; e2e for both
  Fixed: the rule under « Decisions », written once more on `blocks()`. Tests: `test/payout-number.e2e-spec.ts::R4 P2-1` (four: confirmed at the desk after the block, read 30 days, the latest older one while nothing is paid and suspended, confirmed again), seen failing first; `::R3 P2-1` now expects both blocks to stay after another number is confirmed.
- [x] P3-1 `payout-settings.tsx` — a shop that is not approved is told its payouts still go to a number — fix: say nothing is paid while the shop is not approved
  Fixed: `canEdit` false: « Versements » says nothing is paid while the shop is not approved, drops « still go to the old number », and the cancel’s question and the confirmed-change notice (home too) say the same, fr and en. Tests: web `payout-settings.test.tsx::a shop not approved is never told payouts go to a number (review 4, P3-1)` (fr, en), `seller-suspended.test.tsx::a number approved lately is said on the home of a suspended shop`, seen failing first.
- [x] P3-2 `payout-numbers.service.ts` `cancel` — past the miss ceiling, cancelling a change already paid answers 429 — fix: 429 for unknown ids only, else the true 409 from a plain read
  Fixed: `pastCeiling` reads the shop’s row (and its scheduled one) with no transaction nor lock: 409 for one that can no longer be cancelled, 429 for an id of no number of this shop. Test: `test/payout-number.e2e-spec.ts::R4 P3-2`, seen failing first; `::R3 P3-9` now expects 409 for the shop’s own dropped number.
- [x] P3-3 `payout-numbers.service.ts` `view` — the block list has no limit — fix: `take: 20`
  Fixed: at most 20, latest first. Test: `test/payout-number.e2e-spec.ts::R4 P3-3`, seen failing first (21 read).
- [x] P3-4 `tasks.md` — AC4's masking check and AC7's board comparison are only in prose — fix: Human to-do lines, launch checklist
  Fixed: the masking check joined to the contract line (before: deploy), a line for the board (later), `docs/launch-checklist.md` regenerated. Check: `node scripts/launch-checklist.mjs --check`.
