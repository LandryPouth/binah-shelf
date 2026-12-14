# Story 10-01 — Aide et boîte à idées

## User Value

A reader or a seller who is stuck opens « Aide » and finds the answer, or reaches the team on WhatsApp. Someone with an idea writes it in two lines. The owner reads it on the guichet under « Idées ». The help pages the app already links to stop being placeholders, and the epic is alive end to end: page → API → database → admin desk.

**Must land first:** nothing of this epic. Nothing of epic 07.

## Requirements

- `/help` (boards Aide, Aide-mobile) replaces the placeholder. Public, no session needed. It shows:
  - the hero « On vous répond, sans détour. »;
  - the topics « Commander », « Payer », « Recevoir », « Un souci ? », each an anchor to its FAQ group;
  - the FAQ « Les questions qu'on nous pose le plus », as a shadcn `Accordion`;
  - « Toujours bloqué ? » with « Écrire sur WhatsApp » (a `wa.me` link) and « Appeler » with the hours;
  - « Libraires » (anchor `#libraires`): the seller questions about commission (10 %, books only, rule A1), stock and the guichet's review;
  - « Une idée ? ».
- FAQ content: static next-intl messages (`help.faq.*`), written from `docs/product/business-rules.md`, never from the board's figures. Answers that need a later epic (payment, 4-digit code, dispute) say « bientôt » or are left out until that epic.
- Contacts come from `SUPPORT_WHATSAPP`, `SUPPORT_PHONE` and `SUPPORT_HOURS` (web env, server-read). When they are missing, the block reads « Contact bientôt disponible » with no broken link.
- New module `apps/api/src/support`, plus a migration for `Idea`:
  - `id`, `authorId?` (nulled on account deletion), `role` at sending (`READER` / `SELLER`);
  - `text`: 10–1 000 characters, CHECK;
  - `page?`: the path it was sent from, ≤ 200;
  - `readAt?`, `createdAt`.
- Routes:
  - `POST /v1/ideas` (signed-in) → 201. At most 5 a day per account, else 429 `IDEA_LIMIT`. Text trimmed and validated server-side; rule `IDEA_RULES` shared in `packages/shared`.
  - `GET /v1/admin/ideas?state=unread|all` (`@Roles('ADMIN')`) → newest first, with the author's first name and initial and their role; never their email or phone.
  - `POST /v1/admin/ideas/{id}/read` → idempotent. 404 `IDEA_NOT_FOUND`.
- « Une idée ? » on `/help`:
  - a textarea (shadcn `Textarea`) with the count of characters left, and « Envoyer »;
  - signed out, « Envoyer » opens the sign-in modal with `next=/help#idee`;
  - sent, the toast reads « Merci, l'équipe la lira. ».
- Guichet:
  - the admin nav becomes a list of tabs (`À traiter`, `Boutiques`, `Idées`), the current one from the path or `?kind=`;
  - `/admin/ideas` lists the ideas as rows (text, « Aïcha N. · lectrice · il y a 2 h », page) with « Marquer lue »;
  - unread ones first, with their count on the tab;
  - ideas never count in the « À traiter » sentence.
- `AccountDeletionHooks`: on deletion, `Idea.authorId` is set to null and the text stays.
- dependency-cruiser rules `support-boundaries` and `support-public-only`, and a spec that only `support` writes `Idea`.

Owner decision (Landry Pouth, 11/12/2026, Claude Code, questions epic 10): decisions 1–4 confirmed: signed-in accounts only, at most 5 ideas a day; no reply, the owner marks an idea « Lue »; the FAQ is static in `fr.json` and `en.json`, with a « Libraires » section; `/help` offers WhatsApp and a call, hours read from env, no « Être rappelé ».

### Update 13/12/2026

- `/help` lives at `/fr/help` and `/en/help`; the FAQ, the topics, the hero, the contact block, « Une idée ? » and the toast exist in `fr.json` and `en.json` (`help.*`, `ideas.*`), and the 12-07 checks stay green. The FAQ answers that need epic 09 (the 4-digit code, a dispute) say « bientôt » until 09 lands, then 09 updates them.
- The 5-a-day cap is a 14-03 per-account limit (`perUserIdea`, a day, variable `IDEA_ACCOUNT_LIMIT`), answering the shared 429 code of that module; `IDEA_LIMIT` becomes that code's message key.
- The admin nav's tab list includes « Traduction » (12-05) as it is today.
- An idea keeps the author's language (`User.locale` at sending) so the owner sees which language it is in; it is never machine-translated.

## Acceptance Criteria

- [x] Given a visitor signed out on a phone, when they open `/help` and tap « À quoi sert le code à 4 chiffres ? », then its answer opens in place, and « Écrire sur WhatsApp » links to `https://wa.me/<SUPPORT_WHATSAPP>`.
- [x] Given `SUPPORT_WHATSAPP` unset, when `/help` renders, then the contact block reads « Contact bientôt disponible » and has no WhatsApp or call link.
- [x] Given a signed-in reader, when they send « Pouvoir réserver un livre pour samedi » from `/help`, then one `Idea` row exists with their id, role `READER` and page `/help`, and the toast reads « Merci, l'équipe la lira. ».
- [x] Given a text of 9 or 1 001 characters, or a 6th idea the same day, when it is posted, then the API answers 400 `VALIDATION_FAILED` or 429 `RATE_LIMITED` (naming the limit `perUserIdea`; the web says the `IDEA_LIMIT` message) and no row is written.
- [x] Given a signed-out visitor, when they post to `/v1/ideas`, then 401. When they tap « Envoyer », then the sign-in modal opens with `next` back to `/help#idee`.
- [x] Given a reader or a seller, when they call `GET /v1/admin/ideas` or mark one read, then 403 and nothing changes.
- [x] Given 2 unread ideas and 1 read, when the owner opens « Idées », then he sees the 2 unread first with the tab count 2. When he marks one read twice, then the count reads 1. The « À traiter » sentence does not mention ideas.
- [x] Given an author who deletes their account, when the hook runs, then their ideas remain with no author, and the guichet shows « Compte supprimé ».
- [x] Given `/help` and `/admin/ideas` at 390 px and 1440 px, when rendered, then they match boards Aide, Aide-mobile and the guichet's row layout, with shadcn components only.
- [x] Given `/en/help`, when rendered, then every text is English from `en.json` (no French left), and « Envoyer » / « Send » posts the same idea.
- [x] Given the admin nav after this story, when the owner opens « Traduction », then the tab is current and the switch of 12-05 works unchanged.

## Edge Cases

- A link or HTML in an idea is shown as plain text, never as rendered HTML or a clickable link.
- An idea sent twice by a double tap: the button is disabled while sending. Two identical texts within a minute from the same account make one row (answer 201 both times).
- A seller sends from `/seller/*`: in this story only `/help` has the form, and `page` keeps the origin for later.

## UX

Boards: Aide, Aide-mobile, Admin-guichet (row layout, bar). Accordion, Textarea, Button and Toast from `packages/ui`. No card. The hero's background blobs use tokens only.

## Out of Scope

A reply to an idea, a support ticket, a chat; « Être rappelé »; editing the FAQ from the admin; the help's search field (the board's « Chercher » becomes the topic anchors only).
