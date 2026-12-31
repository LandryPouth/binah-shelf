# Tasks — Story 11-01

## Status: done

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
- [x] (before: deploy) Ne pas mettre 11-01 en production sans 11-04 : le plafond de 10 demandes ouvertes par lecteur arrive avec 11-04 ; d'ici là, seule la limite de 10 demandes par minute protège la liste d'une ville (une ville affiche au plus 100 demandes). — obsolete (30/12/2026) : 11-04 est faite : plafond `TOO_MANY_OPEN_REQUESTS` dans `reader-requests.service.ts`.
- [ ] (later) Seed de dev : la demande d'Aïcha « Le Monde s'effondre » (spec ligne 47) n'est pas semée, faute de comptes dans le seed (on n'en crée pas) ; à ajouter quand le seed aura un compte lecteur de démo, ou à tester via un compte existant.
- [ ] (later) Supprimer la base jetable `binah9_browser` (copie de la base de dev avec la migration de 11-01, servie seulement à la vérif navigateur ; le garde-fou refuse `DROP DATABASE` depuis le run).
- [ ] (before: deploy) Render : `REQUEST_ACCOUNT_LIMIT` est facultatif (10 par minute par défaut). `REQUEST_ANSWER_ACCOUNT_LIMIT` n'existe plus depuis 11-09 (la réponse passe par la publication d'un exemplaire) : ne pas le renseigner.

## Result

- API: tables `BookRequest`, `RequestAnswer`, `Notification` (migration `20261213170000_book_requests_and_notifications`, CHECKs on the title, the price, the expiry and the outbox states; rollback file). Modules `requests` (reader routes `POST /v1/requests`, `GET /v1/requests/mine`; seller routes `GET /v1/seller/requests`, `POST /v1/seller/requests/{id}/answer`) and `notifications` (outbox written in the answer's transaction, sent after commit, sweep every minute under its cron lock). Port `WhatsAppMessageSender` in `common/phone-messages` (dev, Cloud API, not configured) with its factory. Error codes `ALREADY_ANSWERED`, `REQUEST_NOT_FOUND`; per-account limits `perUserRequest`, `perUserRequestAnswer`; account-deletion hooks in both modules.
- Boundaries: `requests-boundaries`, `requests-public-only`, `notifications-boundaries`, `notifications-public-only`, `phone-messages-via-verification-only` loosened for `notifications`; fixtures in `scripts/lint-deps.test.mjs`; table-ownership specs `request-writes.spec.ts`, `notification-writes.spec.ts`.
- Web: `/requests` (« On cherche… », form, « Mes demandes ») and `/seller/requests` (rows, « Je l'ai », price, « Envoyer »), seller navigation « Demandes », fr and en.
- Tests: `requests.e2e-spec.ts` (7), `notifications.e2e-spec.ts` (12) on the private DB `binah9_test`; `test/migrations/book-requests-and-notifications.e2e-spec.ts` (2); `whatsapp-messages.spec.ts`; `__tests__/requests.test.tsx` (7).
- Review round 1 (13/12): delivery rebuilt as a claim (`QUEUED → SENDING`, `claimedAt`, `attempts`), send outside any transaction, settle of its own claim only; stale claims retaken after 10 min; `FAILED · TOO_MANY_ATTEMPTS` after 5 claims. Four new e2e tests failed on the old code (the burst stalled the pool: « Unable to start a transaction in the given time ») and pass now. `latestOf` ignores a number another account verified since; the renderer skips a shop no longer approved (two tests, red before, green after). The new migration e2e found a NULL hole in `Notification_reason_with_status` (SKIPPED/FAILED with no reason passed), closed with `skipReason IS NOT NULL`. `binah9_test` got the new statements by hand and its `_prisma_migrations` checksum updated.
- Browser check (13/12, criterion 8, `cdt`, agents' browser, hosts `e1101.localhost` / `e1101s.localhost` to keep the two sessions' cookies apart). Servers via `binah-heavy binah-serve`, stopped right after; the API pointed at `binah9_browser`, a private copy of the dev DB migrated with this branch (the dev DB was not migrated). Existing accounts only: `test.reader.0701@binah.local` and `test.seller.0703@binah.local` (L’Escale, Douala, approved), with a scratch password set in that copy only. No account created.
  - Reader, 1440 px fr: « On cherche… », title + city chips, « Publier ma demande » → toast « Demande publiée. Les boutiques de Douala la voient. », « Mes demandes 1 » lists « Le Monde s'effondre · Douala · En recherche ». No console error.
  - Seller, 1440 px fr then en: « Ce que les lecteurs n’ont pas trouvé. » / « What readers couldn’t find. », the row without the reader's name; « Je l’ai » opens « Votre prix · FCFA · Envoyer · Annuler »; 5 500 → « Vous avez répondu · 5 500 F ». Outbox row `SKIPPED · NO_VERIFIED_NUMBER`, attempts 1 (the copied reader has no verified number). No horizontal overflow (scrollWidth 1440).
  - Reader again: « Trouvé chez L’Escale · 5 500 F »; 390 px en: « Wanted… », « Found at L’Escale · 5,500 FCFA ».
  - Seller, 390 px fr: the 6-item tab bar (Vitrine, Livres, Colis, Demandes, Argent, Réglages) fits, « Demandes » marked current.
  - Seen, then settled in review round 2: the title « staying in the field » was a `cdt fill` artefact (re-checked typing key by key: the field empties, the list grows); the seller's row now keeps its price after a reload (`myPriceXaf`).

### Rollback Notes

See plan.md `## Rollback`: revert the merge, then run `apps/api/prisma/rollbacks/20261213170000_book_requests_and_notifications.down.sql` in one transaction (`psql -1`); requests, answers and notifications are lost, nothing else references them.
