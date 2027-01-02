# Story 18-06 — Anti-abus, et fermeture pour arnaque

## User Value

Points are worth nothing if they can be faked: orders between one's own accounts, fake ratings, serial abusive disputes, a closed shop coming back under a new name. Signals without content open a case for the owner when thresholds are crossed, never a sanction by themselves (bethl 66-06). Permanent closure is separate from the ladder: the owner's decision, for a scam only, with a reason and one appeal; the shop's phone and payout number are banned by their hash, so it cannot simply reopen.

**Must land first:** 18-01, 18-05.

## Requirements

- Signals (`ReputationSignal`, no content): reader and shop sharing a phone, payout number or IP /64; a pair with ≥ 3 orders in 7 days; ≥ 3 disputes opened by one reader in 30 days; ratings from accounts < 7 days old; a new shop whose phone, payout number or owner's phone hash matches a closed shop.
- Thresholds open an owner case (« À traiter »); facts from flagged orders do not count in 18-01 until the owner clears them.
- Closure (`StoreStatus.CLOSED_FOR_FRAUD`, owner only, reason from `FAKE_BOOKS | PAID_NOT_DELIVERED_REPEATED | IDENTITY_FRAUD | OTHER` + text): the shop leaves every list, open orders are refunded (08-07), held money stays held until the owner decides each order, one appeal within 14 days; `BannedIdentifier` (HMAC of phone and payout number, key `BAN_HASH_KEY`, as bethl 66-03) refuses a new shop or payout number reusing them.

## Acceptance Criteria

- [ ] Given a reader and a shop sharing a payout number, When an order between them is handed over, Then it does not count for either and a signal is recorded.
- [ ] Given a closed shop's owner opening a new shop with the same phone, When the application is sent, Then it is refused neutrally and a signal opens a case.
- [ ] Given the owner closing a shop for « PAID_NOT_DELIVERED_REPEATED », When confirmed, Then the shop is hidden, its open orders are refunded, the journal holds the reason, and the shop sees « Faire appel » for 14 days.

## Edge Cases

- A false positive (family sharing a phone): the owner clears the signal; facts count again.

## Out of Scope

Identity verification of shops (not planned).

## Notes from earlier stories

From 18-04's review, set aside there:

- An abusive shop reply can only be removed by hiding the reader's comment with it.
- The public signature of a rating lets through a number spelled in words, and a variant of the email's local part (a dot turned into a space).
