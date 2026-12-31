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
| `NEEDS_OWNER` | « Non », another name, or a number refused before | admin: confirms (`ACTIVE` / `SCHEDULED`) or refuses (`REFUSED`), with a reason; shop owner: cancels |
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
- The code: `phone-verification`'s codes, with a `context` (`payout:<row id>`): same limits (3 an
  hour an account, 5 a number, 60 s), 3 tries, spent once and in the same transaction as the row's
  move; it never counts as the account's verified phone.
- `payoutNumberReady(db, storeId)` (`payments/public`): `{ payoutNumberId, operator, msisdn }` or
  null. It says nothing of the shop's status (suspended or not): 08-06 decides that. It takes the
  shop's advisory lock, so a cancel still being written is waited for; 08-06 passes the short
  transaction that records the payout.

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

- v1 identity accepted by the owner (decision 7) with a dedicated server user; switch to a v2 route when MMGate offers one.
- Name comparison is a help, not a gate: the shop's explicit « Oui » plus the owner's decision on a mismatch.

## Security Questions (for the STRICT review)

- Can the v1 password leak through logs, Sentry, errors or tests' snapshots?
- Can a session thief redirect payouts instantly (72 h delay, notice to the old number)?

## Test Plan

Unit: masking, operator from prefix, activeFrom. e2e: set, mismatch, change and cancel, roles. Web: settings flow. Browser: 390/1440 fr/en.

## Acceptance Traceability

Paths from the repo's root.

1. First number active, one `PAYOUT_NUMBER_SET`: `apps/api/test/payout-number.e2e-spec.ts::AC1: the first number` ; `apps/web/__tests__/payout-settings.test.tsx::the first number: the number, then the code`
2. « Non » → `NEEDS_OWNER`, nobody paid, on « À traiter »: `apps/api/test/payout-number.e2e-spec.ts::AC2: « Non » → NEEDS_OWNER` ; `apps/web/__tests__/admin-desk-payouts.test.tsx::the row`
3. 72 h, notice to the old number, cancel: `apps/api/test/payout-number.e2e-spec.ts::AC3: a change waits 72 h` and `::AC3: a cancel before the 72 h` ; `apps/api/test/migrations/payout-number.e2e-spec.ts::the database refuses an unverified payable number`
4. No URL, user or password in logs or Sentry: `apps/api/src/payments/provider/holder-names.sentry.spec.ts::records an ordinary call, and nothing of the identity one` ; `apps/api/src/payments/provider/holder-names.spec.ts::does not follow the redirect` and `::masks the password itself`
5. Production with mmgate and no v1 account refuses to start: `apps/api/src/payments/payments.boot.spec.ts::production with mmgate and no v1 account refuses to build`
6. Another shop or a reader 403/404: `apps/api/test/payout-number.e2e-spec.ts::AC6: anonymous 401`
7. « Versements » 390/1440 fr/en, shadcn only: `apps/web/__tests__/payout-settings.test.tsx` (behaviour, fr) and `scripts/check-native-elements.mjs` ; the look at both widths and in `/en` is the browser check, not done yet

## Commands

```
pnpm run typecheck
pnpm run lint
pnpm run test
```

## Rollback

Revert the merge, then, right before the reverted code starts, run in this order
`prisma/rollbacks/20261231140100_payout_number_notification.down.sql` and
`prisma/rollbacks/20261231140000_payout_number.down.sql` (each one `DO` block). Lossy: every payout
number goes; export `"PayoutNumber"` first once money was paid to one. Nothing else reads the table
until 08-06.

## Review findings

### Round 1 — FAIL (Opus, theft and money)

- [ ] P1-1 `payout-numbers.service.ts:118-121`, `:63-75`, `identity/account.service.ts:76-80` — a stolen seller session renames the account to its own SIM holder's name, then its number is payable at once (first number); or it submits again a number waiting for the admin, whose row is cancelled and never decided — fix: (a) a number with any earlier row of this shop carrying a `reviewReason` or a refusal goes to the admin, whatever the name now; (b) the holder is compared with the owner's name frozen at the shop's approval, never with a name the session can edit; no frozen name, or a name changed since: `NEEDS_OWNER`; (c) submitting a number asks for the password through `proveIdentity`; (d) e2e for both scenarios, seen failing first.
- [ ] P2-1 `payout-numbers.service.ts:45` — a suspended shop may cancel a change but cannot see it — fix: `read` uses `ownShop`; the tab shows, with « Annuler » only.
- [ ] P2-2 `payout-number.ts` — deadlock with a caller that locks `Store` first — fix: write the order (advisory lock, then `Store`), align account deletion, a test with two transactions held open.
- [ ] P2-3 `payout-number-notices.ts:52` — the only warning of a first number can be lost by a restart or a mail outage — fix: a durable sending (the existing outbox if it fits, else a notice « numéro enregistré le … » on the seller's home and « Versements » for 7 days). Same for a change.
- [ ] P2-4 `provider/holder-names.ts:47` — with no MMGate contract, the page promises a retry that never succeeds, and the API boots green — fix: an honest sentence, a warning at startup and in Sentry in production.
- [ ] P2-5 `soon.payouts.lead` fr/en — « Rien à faire pour l'instant » is false — fix: point to « Réglages › Versements » after approval.
- [ ] P3-1 plain SQL can change the number or the dates of an `ACTIVE` row — fix: a trigger freezing `msisdn`, `operator`, `storeId`, `confirmedAt`, `activeFrom` once set; masking at account deletion stays allowed.
- [ ] P3-2 `payoutNumberReady` under `REPEATABLE READ` answers an outdated number — fix: refuse it, or write « READ COMMITTED only ».
- [ ] P3-3 no test proves the seller-side lock — fix: one for `cancel`.
- [ ] P3-4 the job may last 10 min against a 6 min lock — fix: a smaller batch or a time limit for a run.
- [ ] P3-5 the check may take 60 s while the web proxy cuts at 45 s — fix: leave it to the job after 10 s.
- [ ] P3-6 « STOP » on the old number silences its warning while the texts promise it — fix: say it in the admin's view and make the text true.
- [ ] P3-7 two first names match any holder who has them — with (b) this is a known limit: write it.
- [ ] P3-8 « Répondez à cet email » needs a mailbox someone reads — fix: a Human to-do line.
- [ ] P3-9 an old instance ignores `context` during a rolling deploy — write it in Rollback.
