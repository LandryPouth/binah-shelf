# Story 11-01 — Demander un livre, une boutique répond, le lecteur est prévenu

## User Value

A signed-in reader asks for a book they cannot find on Binah Shelf: they give a title and a city. The approved shops of that city see the request. When one answers « Je l'ai » with a price, the reader is told on WhatsApp and finds the answer under « Mes demandes ». This is the epic's thin end-to-end path. WhatsApp is simulated until the owner has the account, through the same port the real Meta adapter plugs into.

**Must land first:** nothing of this epic. Epic 07 is not needed.

## Requirements

- Data (migration):
  - `BookRequest`:
    - `id`, `userId` (cascade on account deletion through the hook, see below), `title` (2–120), `city` (`City`), `status` `OPEN | FOUND | CLOSED`, `createdAt`, `expiresAt` (`createdAt` + 60 days);
    - indexes on `(city, status, createdAt)`.
  - `RequestAnswer`:
    - `id`, `requestId`, `storeId`, `priceXaf` (100–500 000), `createdAt`;
    - unique `(requestId, storeId)`: one answer per shop.
  - `Notification` (the outbox):
    - `id`, `userId`, `kind` (`REQUEST_ANSWERED` here), `channel` `WHATSAPP`, `status` `QUEUED | SENDING | SENT | SKIPPED | FAILED`, `skipReason?` (`NO_VERIFIED_NUMBER | NOT_CONFIGURED | REF_GONE` when SKIPPED; `PROVIDER_ERROR | TOO_MANY_ATTEMPTS` when FAILED), `providerMessageId?`, `refType` / `refId` (what it is about), `createdAt`, `sentAt?`, `claimedAt?`, `attempts`;
    - no message text and no phone number stored (they are rebuilt from the ref).
- `common/phone-messages` gains the port `WhatsAppMessageSender.send(phoneE164, template, params) → { providerMessageId }`, with three implementations:
  - `DevWhatsAppMessageSender`: writes `[whatsapp] +237 6•• •• •• 12 · request_answered · Page 237 · 5 500 F` to the terminal and answers a `wamid.dev-…` id; refused in production;
  - `WhatsAppCloudMessageSender`: Meta template message, the same three variables as epic 03 plus one template name per kind;
  - a test double.

  Chosen like `createPhoneCodeSender`: all variables present → Meta; none present in dev/test → dev; partial → refuse to start. Production without them follows owner decision 3 (default here: every send is `SKIPPED · NOT_CONFIGURED`, one log warning at start).
- `notifications/public` `notify(tx?, { userId, kind, ref })`:
  - writes the outbox row;
  - after commit, sends to the reader's number verified through `phone-verification/public` (`PhoneVerifications` / `VerifiedPhones`);
  - no verified number → `SKIPPED · NO_VERIFIED_NUMBER`;
  - a send error → `FAILED · PROVIDER_ERROR`, never thrown back at the shop's answer.
- API `requests` (session guard; writes keyed on the session's user or the caller's `ownApprovedShop`):
  - `POST /v1/requests { title, city }`: 201;
  - `GET /v1/requests/mine`: the reader's requests with their answers (shop name, price, date);
  - `GET /v1/seller/requests`: the caller's approved shop's city, `OPEN` requests newest first, with `answeredByMe`. Never the reader's name or id: only title, city and date (the board's privacy line);
  - `POST /v1/seller/requests/{id}/answer { priceXaf }`:
    - writes the answer and, in the same transaction, the `REQUEST_ANSWERED` notification for the requester;
    - a second answer from the same shop is 409 `ALREADY_ANSWERED`;
    - a request of another city, or not `OPEN`, is 404;
    - a shop not approved is 403.
- Web (bare, boards Demande and Vendeur-demandes; the full screens are 11-04 and 11-05):
  - `/requests`: title « On cherche… », the form (title, city as toggle chips), « Publier ma demande », and « Mes demandes » listing each request with « En recherche » or « Trouvé chez Page 237 · 5 500 F »;
  - signed out, « Publier ma demande » opens the sign-in modal with `next`;
  - `/seller/requests`: « Ce que les lecteurs n'ont pas trouvé. », one row per request, « Je l'ai » opening the price field and « Envoyer ».
- `notifications` registers an `AccountDeletionHooks` hook that deletes the reader's outbox rows. `requests` registers one that closes the reader's open requests and deletes them, answers included (no reader data remains).
- Dependency-cruiser rules `requests-boundaries`, `requests-public-only`, `notifications-boundaries`, `notifications-public-only`, and the loosened `phone-messages-via-verification-only` (index `## Boundaries`).
- Dev seed: Aïcha's request « Le Monde s'effondre » (Yaoundé), and Page 237 (Yaoundé) able to answer.

### Update 13/12/2026 (see the epic's Revision)

- `WhatsAppMessageSender.send(phoneE164, template, language, params)`: `language` is the recipient's `User.locale` (French when unset); the Meta adapter sends the template of that language; the dev line shows it (`· en ·`).
- `POST /v1/requests`: `title` goes through 14-02's guard (`@PlainText`, contact details refused with the guard's codes); the route counts in 14-03's `perUserRequest`; `POST …/answer` in `perUserRequestAnswer`.
- Pages at `/fr|/en/requests` and `/fr|/en/seller/requests`; texts in `fr.json` and `en.json`.
- A send failure is reported to Sentry (14-01) without the number or the parameters.

## Acceptance Criteria

- [x] Given Aïcha signed in, when she posts « Le Monde s'effondre » for Yaoundé, then `GET /v1/requests/mine` lists it `OPEN` with no answer, expiring 60 days later.
- [x] Given Page 237 (Yaoundé, approved) and Feuillets (Douala, approved), when each calls `GET /v1/seller/requests`, then Page 237 sees Aïcha's request without her name or id, and Feuillets does not see it; given a reader account or a shop awaiting approval, then 403.
- [x] Given Page 237 answers 5 500 F, when Aïcha reads `GET /v1/requests/mine`, then the answer shows « Page 237 · 5 500 F »; given Page 237 answers again, then 409 `ALREADY_ANSWERED`; given Feuillets answers it by id, then 404.
- [x] Given Aïcha verified +237 6 77 … 12 with epic 03's code, when Page 237 answers, then one `Notification` `REQUEST_ANSWERED` is `SENT` with a `wamid.dev-…` id, and the dev sender's terminal line shows the masked number, the template and the shop; given a reader with no verified number, then the row is `SKIPPED · NO_VERIFIED_NUMBER` and the answer is still saved.
- [x] Given the sender throws, when Page 237 answers, then the answer is saved, and the row is `FAILED · PROVIDER_ERROR`.
- [x] Given the WhatsApp variables half set, when the API starts, then it refuses, naming the missing variables (never their values). Given `NODE_ENV=production` and none set, then the dev sender is never chosen.
- [x] Given `pnpm run lint:deps`, when `notifications` imports a domain module, or `requests` imports another module's internals, then it fails.
- [x] Given `/requests` and `/seller/requests` at 390 px and 1440 px, when Aïcha publishes and Page 237 answers, then « Mes demandes » shows « Trouvé chez Page 237 · 5 500 F ».
- [x] Given Aïcha's account in English, when Page 237 answers, then the outbox row is `SENT` and the dev sender's line names the English template.
- [x] Given a request titled « Appelez le 6 77 12 34 56 » or holding a link, when posted, then the 14-02 guard refuses it with its code and no row is written.

## Edge Cases

- Two shops answering at once: two rows and two notifications. One shop answering twice in parallel: the unique key, one 409.
- A request whose reader deleted their account disappears from the shops' list at once (the hook).
- A notification sent after the transaction commits: a crash in between leaves a `QUEUED` row. A sweep every minute sends `QUEUED` rows older than 1 minute, so a send is never lost and never made twice: a delivery claims its row (conditional update `QUEUED → SENDING`), sends outside any transaction, then settles only its own claim. A claim left by a crash, or a sent row whose outcome could not be recorded for a few seconds, is taken again after 10 minutes (at least once in those cases); a row whose sending keeps throwing ends `FAILED · TOO_MANY_ATTEMPTS` after 5 claims (review 11-01 P1). What it was about gone, or its shop no longer approved, before the send: `SKIPPED · REF_GONE`. A number another account verified since: `SKIPPED · NO_VERIFIED_NUMBER`.
- Title with only spaces, or over 120 characters → 400 `VALIDATION_FAILED`.

## UX

Boards Demande, Demande-mobile, Vendeur-demandes, Vendeur-demandes-mobile, reduced to the fields above. shadcn `Input`, toggle chips, `Button`, `EmptyState`. Rows, not cards.

## Out of Scope

Author, edition, condition, budget, photo, « moi aussi », tabs, expiry sweep (11-04); the answer's condition and availability, the green dot, « Mes réponses » (11-05); delivery statuses and « STOP » (11-02); preferences (11-03).

