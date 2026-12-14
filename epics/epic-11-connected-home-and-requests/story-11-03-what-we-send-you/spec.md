# Story 11-03 — « Ce qu'on vous envoie »

## User Value

In « Mon compte », the reader sees what Binah Shelf may send them on WhatsApp and to which number. They confirm their number once with a 6-digit code, then turn each kind of message on or off. Nothing reaches a reader who did not say yes.

**Must land first:** stories 11-01 and 11-02 (the outbox, opt-out).

## Requirements

- Data (migration): `NotificationPreference`:
  - `userId`, `kind` (`ORDER_TRACKING | SHELF_PRICE_DROP | SHELF_BACK_IN_STOCK | REQUEST_ANSWERED`), `enabled`, `updatedAt`, unique `(userId, kind)`;
  - `NotificationConsent(userId, phoneE164, consentedAt)`: when and for which number the reader said yes.
- API (`notifications`, session guard):
  - `GET /v1/me/notifications` → the verified number (masked), the consent, the four kinds with `enabled`, and whether the number opted out by « STOP »;
  - `PUT /v1/me/notifications { kind, enabled }`;
  - `POST /v1/me/notifications/consent`: requires a number verified by epic 03 within 30 days (`phone-verification/public`); records consent and turns the four kinds on (the board's defaults);
  - `DELETE …/consent` stops everything.
- Every `notify()`:
  - with no consent, or the kind off, it is `SKIPPED · NO_CONSENT` / `KIND_OFF`;
  - `ORDER_TRACKING` is stored for epic 09 and sent by nobody here.
- A reader who changes their verified number must consent again for the new one.
- Web, « Mon compte » (boards Compte, Compte-notifs-mobile):
  - the section « Ce qu'on vous envoie » replaces the « À venir, avec les alertes » placeholder;
  - the number with « Changer » (epic 03's code step, boards Code-whatsapp*);
  - the rows « Suivi de commande sur WhatsApp · Acceptée, en route, code prêt », « Prix en baisse sur mon étagère · Une fois par semaine au maximum », « Livre de retour en stock · Dès qu'un libraire le remet en rayon », « Réponses à mes demandes · Quand un libraire a le livre que vous cherchez »: shadcn `Switch`;
  - the two Phase 2 rows, shown off and disabled;
  - on a phone, the drawer « Ce qu'on vous envoie ».
- `/requests` (11-01's form) gains « Me prévenir sur WhatsApp au 6 77 •• •• 12 », checked when consent exists, otherwise « Confirmer mon numéro » (the code step).
- `fr.json` `account.soon.notifications` is replaced, and the SMS wording removed (WhatsApp only).

### Update 13/12/2026 (see the epic's Revision)

- « Ce qu'on vous envoie » lives in « Mon compte » at `/fr|/en/account`; each kind's label and explanation exist in fr and en.
- The list includes « Suivi de commande sur WhatsApp » (stored here, sent by epic 09) and « Contact de la boutique après confirmation » is **not** a preference: 11-08's link is shown, not sent.

## Acceptance Criteria

- [x] Given Aïcha with no verified number, when she opens « Ce qu'on vous envoie », then she is offered the code step; after a verified code and consent, all four kinds are on.
- [x] Given Aïcha turns « Réponses à mes demandes » off, when Page 237 answers her request, then the notification is `SKIPPED · KIND_OFF`; given she turns it back on, then the next is `SENT`.
- [x] Given a reader who never consented but verified a number for a shop application, when a shop answers their request, then `SKIPPED · NO_CONSENT`.
- [x] Given Aïcha's consent for number A, when she verifies number B, then nothing is sent until she consents for B.
- [x] Given reader B, when calling `PUT /v1/me/notifications`, then only B's preferences change.
- [x] Given « Mon compte » at 390 px (drawer) and 1440 px, when rendered, then it matches boards Compte and Compte-notifs-mobile, and the Phase 2 rows are disabled.

## Edge Cases

- An opted-out number (« STOP », 11-02) shows « Vous avez répondu STOP sur WhatsApp » with « Réactiver », which explains that sending « START » is the only way. The opt-out belongs to the number, which Meta's rules make the reader's choice.
- Consent withdrawn mid-send: the send checks at send time, not at queue time.
- Account deletion: preferences and consent go with the `notifications` hook of 11-01.

## UX

Boards Compte, Compte-notifs-mobile, Code-whatsapp, Code-whatsapp-mobile. shadcn `Switch`, `Overlay` (drawer on mobile), `TapRow`.

## Out of Scope

Sending order tracking (epic 09); email notifications; quiet hours.
