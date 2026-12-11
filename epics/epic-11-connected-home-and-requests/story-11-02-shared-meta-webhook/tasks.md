# Tasks — Story 11-02

## Status: planned

## Pre-Implementation

- [ ] Story 11-01 landed on `develop`; otherwise stop
- [ ] Scout: `phone-verification/whatsapp-webhook/*`, its e2e, `whatsapp-event.ts`
- [ ] Read this story's `spec.md` and `plan.md`

## Implementation

- [ ] Move the webhook and its tests to `meta-webhook` with no behaviour change; suite green
- [ ] Failing e2e: dispatch, forward statuses, STOP / START, codes unaffected, logs
- [ ] Handlers registry; `notifications` status and opt-out handlers; migration and rollback file; `whatsapp:event inbound`
- [ ] `/dev/whatsapp` and its dev route; dependency-cruiser rules

## Validation

- [ ] Commands of `plan.md` green, via `flock ~/.cache/binah-test-db.lock heavy`
- [ ] `cdt` on `/dev/whatsapp`

## Human to-do

- [ ] (before: deploy) Compte WhatsApp Business (Meta) : dans l'app Meta, abonner le webhook `/webhooks/whatsapp` aux champs `messages` (statuts **et** messages reçus), avec le même jeton de vérification qu'à l'epic 03. Les réponses « STOP » ne sont lues qu'avec ce compte ; d'ici là, tout passe par `/dev/whatsapp`.

## Result

### Rollback Notes
