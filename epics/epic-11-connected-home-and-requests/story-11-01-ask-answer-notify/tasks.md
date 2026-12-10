# Tasks — Story 11-01

## Status: planned

## Pre-Implementation

- [ ] The owner answered the decisions of the epic index and approved `## Boundaries`; otherwise stop
- [ ] Scout: `common/phone-messages`, `phone-verification/public`, `shelf` module, `ownApprovedShop`, `AccountDeletionHooks`
- [ ] Read this story's `spec.md` and `plan.md`, boards Demande, Vendeur-demandes

## Implementation

- [ ] Failing e2e: request, city scoping, anonymity, roles, one answer, notification states, deletion hooks
- [ ] Migration and rollback file; `WhatsAppMessageSender` and its factory; `notifications` with outbox and sweep; `requests` routes
- [ ] Dependency-cruiser rules; write-ownership specs; OpenAPI regenerated
- [ ] `/requests` and `/seller/requests` (bare), seller navigation item; French copy; dev seed

## Validation

- [ ] Commands of `plan.md` green, via `flock ~/.cache/binah-test-db.lock heavy`
- [ ] `cdt` at 390 px and 1440 px with existing test accounts

## Human to-do

- [ ] (before: deploy) Compte WhatsApp Business (Meta) : faire approuver le modèle `request_answered`, puis renseigner `WHATSAPP_TEMPLATE_REQUEST_ANSWERED` sur Render. Sans compte, la production n'envoie rien (décision 3 de l'epic).

## Result

### Rollback Notes
