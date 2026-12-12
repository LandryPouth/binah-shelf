# Story 14-02 — Pas de numéro ni de lien dans les textes des libraires

## User Value

A seller cannot put a phone number, a WhatsApp link, a website or an email in a copy's description or in the storefront texts, so readers buy on Binah (where the order, the hold and later the payment protect them) and the commission is kept. The form warns while typing, before the seller hits « Enregistrer », and the API always decides.

**Must land first:** nothing.

## Requirements

- API, ported from bethl `apps/api/src/common/text-guard/{text-guard.ts,text-guard.cases.ts,text-guard.spec.ts}` into `apps/api/src/common/text-guard/`:
  - `checkPlainText(value, { max, multiline })` → `{ ok, value }` or `{ ok: false, reason: 'html' | 'email' | 'link' | 'phone' | 'tooLong' }`;
  - phone: 8+ digits joined by usual separators, or a `+237` / `00237` prefix; amounts (`12 000 F`, `450 000 FCFA`), thousand groups, year ranges are not phones;
  - links: schemes, `www.`, bare domains of bethl's list (`.cm`, `wa.me`, `.com`…);
  - binah additions: an **ISBN** (10 or 13 digits, with or without hyphens, optionally after « ISBN ») and a page count or edition year are not phones.
- A class-validator decorator `@PlainText(max, { multiline })` wrapping it, used on:
  - `listings/seller-listings.dto.ts`: the description (`@ListingText(DESCRIPTION_MAX)` gains the guard) on create and update;
  - `shops/storefront.dto.ts`: `tagline`, `about` (multiline), `hours`. `address` and `district` are left free: a street address holds numbers (see Decisions).
- Error: 400 `VALIDATION_FAILED` with the field and a code `TEXT_CONTAINS_PHONE` / `TEXT_CONTAINS_LINK` / `TEXT_CONTAINS_EMAIL` / `TEXT_CONTAINS_HTML`, mapped to fr and en messages (« Retirez le numéro de téléphone : les lecteurs commandent sur Binah. »).
- Web, ported from bethl `apps/web/lib/plain-text-guard.ts`: the same rules run on the description and storefront fields and show the message under the field while typing (debounced), with the same cases (`text-guard.cases.ts` imported by both, or copied to `packages/shared` — Decision).
- Existing data is not rewritten; a text already saved with a number is refused only when edited.

## Acceptance Criteria

- [x] Given a description « Très bon état, appelez le 6 99 12 34 56 », when a seller creates or updates the listing, then 400 with `TEXT_CONTAINS_PHONE` on `description` and nothing is saved.
- [x] Given « wa.me/237699123456 », « www.page237.cm », « page237@gmail.com », « <b>promo</b> » in `about`, when the storefront is saved, then each is refused with its own code.
- [x] Given « ISBN 978-2-07-036822-8, 2e édition 2019, 352 pages, 12 000 F », when saved, then it is accepted.
- [x] Given the shared cases file, when the API spec and the web test run, then both give the same verdict on every case.
- [x] Given the listing form on `/fr` and `/en`, when the seller types a phone number in the description, then the warning appears under the field in that language before sending, and « Enregistrer » still sends (the API decides).

## Edge Cases

- Obfuscated numbers (« six neuf neuf… », « 6 9 9 1 2 3 4 5 6 » with letters between, lookalike letters « б99 I2 З4 5б ») are out of reach; the report path (epic 10) covers them (review 14-02 round 3).
- The shop name refuses phones and emails only: a domain-like name (« Librairie.cm ») stays (owner, 12/12/2026).
- Book title, author and publisher, and the shop address, get the full guard; the numbers they are written with (years, an author's dates, tomes, house, lot and PO box numbers) pass (owner, 12/12/2026).
- A number split across two fields (tagline « WhatsApp 699 12 », hours « 34 56 ») is not caught: each field is judged alone. Known limit (review 14-02 round 1).
- A missing space after a full stop before a short word that is also a domain (« Fini.Co », « Dr.Me ») reads as a link and is refused: the warning names it and a space fixes it. Kept on purpose: telling it apart from « page237.Me » would open a bypass (review 14-02 round 1).
- Digits joined by up to 8 characters that are neither letters nor digits (spaces, punctuation, brackets, emoji, modifier letters) read as one run (review 14-02 round 3). Years, dates, opening hours, counted tomes, valid ISBNs and priced amounts (« 15000-20000 F », « 2500, 3500, 4500 FCFA ») in it are exempt. The run is a phone when 9 digits or more follow one another with none exempt (any country), or when 9 digits in a row form a Cameroonian number (62–69, 222–244) and at least 5 of them are not exempt (« 6, 2019, 3456 »). A code of 8 digits (« Réf. 20231215 ») passes; a row of 9 or more page numbers or unpriced amounts (« 120, 230, 345 ») is refused as a phone.
- The pickup note and the pause note are guarded too: the pickup note shows on every book page (review 14-02 round 1).
- The district names of a delivery zone are guarded one by one: they show on every book page (review 14-02 round 2).
- An ISBN-10 shelters its digits only right after « ISBN » (whole, or in its four groups); an ISBN-13 anywhere. No ISBN shelters a Cameroonian mobile (62–69) among its digits after 978/979, check digit or not (review 14-02 round 3): a rare real ISBN of that shape (Brazil, 978-65) is refused.
- Opening hours pass as one or two ranges in the order of the day (« 08.00-12.00 / 14.00-18.00 »); three times or more read as a phone (review 14-02 round 2).
- A priced amount round to the thousand (« appelez 699 123 000 F ») passes as a price: a phone must end in « 000 » and carry a currency to hide there. Known limit (review 14-02 round 2).
- Social handles are refused as links only after a network's name (« instagram : @page237 », « facebook/page237 », « Instagram : page237 » when the handle holds a digit or « _ »); a bare « @page237 » passes (review 14-02 rounds 2 and 3).
- Emails written in words (« page237 arobase gmail point com », « [at] », « at gmail ») and dots hidden in a link (« monsite . cm », « monsite[.]cm », « monsite dot cm ») are refused (review 14-02 round 3).
- The shop's district gets the full guard: it shows on every book card and in the shops list (review 14-02 round 3).
- A text far longer than its field (over twice its limit) is refused by the field's length rule without being read for contact details, so a long body never stalls the API (review 14-02 round 2).

## UX

Seller forms of boards Vendeur-ajout and Vendeur-vitrine: the field's existing error slot, no new component.

## Out of Scope

Reader-written texts (book requests, epic 11 — they reuse this guard there); moderation queue; obfuscated numbers.
