# Tasks — Story 11-01

## Status: in-progress

## Pre-Implementation

- [x] The owner answered the decisions of the epic index and approved `## Boundaries`; otherwise stop
- [x] Scout: `common/phone-messages`, `phone-verification/public`, `shelf` module, `ownApprovedShop`, `AccountDeletionHooks`
- [x] Read this story's `spec.md` and `plan.md`, boards Demande, Vendeur-demandes

## Implementation

- [x] Failing e2e: request, city scoping, anonymity, roles, one answer, notification states, deletion hooks
- [x] Migration and rollback file; `WhatsAppMessageSender` and its factory; `notifications` with outbox and sweep; `requests` routes
- [x] Dependency-cruiser rules; write-ownership specs; OpenAPI regenerated
- [x] `/requests` and `/seller/requests` (bare), seller navigation item; French and English copy; dev seed: none (see plan `## Decisions`)

## Validation

- [ ] Commands of `plan.md` green, via `flock ~/.cache/binah-test-db.lock heavy`
- [ ] `cdt` at 390 px and 1440 px with existing test accounts

## Human to-do

- [ ] (before: deploy) Compte WhatsApp Business (Meta) : faire approuver le modèle `request_answered` en français et en anglais (mêmes 3 paramètres, dans l'ordre : nom de la boutique, prix, titre), puis renseigner `WHATSAPP_TEMPLATE_REQUEST_ANSWERED` (nom du modèle) sur Render, avec `WHATSAPP_ACCESS_TOKEN` et `WHATSAPP_PHONE_NUMBER_ID`. Sans modèle, la production n'envoie rien (`SKIPPED · NOT_CONFIGURED`, un avertissement au démarrage) ; un réglage à moitié fait empêche l'API de démarrer.
- [ ] (before: deploy) Ne pas mettre 11-01 en production sans 11-04 : le plafond de 10 demandes ouvertes par lecteur arrive avec 11-04 ; d'ici là, seule la limite de 10 demandes par minute protège la liste d'une ville (une ville affiche au plus 100 demandes).
- [ ] (later) Seed de dev : la demande d'Aïcha « Le Monde s'effondre » (spec ligne 47) n'est pas semée, faute de comptes dans le seed (on n'en crée pas) ; à ajouter quand le seed aura un compte lecteur de démo, ou à tester via un compte existant.
- [ ] (before: deploy) Render : `REQUEST_ACCOUNT_LIMIT` et `REQUEST_ANSWER_ACCOUNT_LIMIT` sont facultatifs (10 et 30 par minute par défaut).

## Result

- API: tables `BookRequest`, `RequestAnswer`, `Notification` (migration `20261213170000_book_requests_and_notifications`, CHECKs on the title, the price, the expiry and the outbox states; rollback file). Modules `requests` (reader routes `POST /v1/requests`, `GET /v1/requests/mine`; seller routes `GET /v1/seller/requests`, `POST /v1/seller/requests/{id}/answer`) and `notifications` (outbox written in the answer's transaction, sent after commit, sweep every minute under its cron lock). Port `WhatsAppMessageSender` in `common/phone-messages` (dev, Cloud API, not configured) with its factory. Error codes `ALREADY_ANSWERED`, `REQUEST_NOT_FOUND`; per-account limits `perUserRequest`, `perUserRequestAnswer`; account-deletion hooks in both modules.
- Boundaries: `requests-boundaries`, `requests-public-only`, `notifications-boundaries`, `notifications-public-only`, `phone-messages-via-verification-only` loosened for `notifications`; fixtures in `scripts/lint-deps.test.mjs`; table-ownership specs `request-writes.spec.ts`, `notification-writes.spec.ts`.
- Web: `/requests` (« On cherche… », form, « Mes demandes ») and `/seller/requests` (rows, « Je l'ai », price, « Envoyer »), seller navigation « Demandes », fr and en.
- Tests: `requests.e2e-spec.ts` (7), `notifications.e2e-spec.ts` (6) on the private DB `binah9_test`; `whatsapp-messages.spec.ts`; `__tests__/requests.test.tsx` (7).

### Rollback Notes
