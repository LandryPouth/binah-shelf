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

- Obfuscated numbers (« six neuf neuf… », « 6 9 9 1 2 3 4 5 6 » with letters between) are out of reach; the report path (epic 10) covers them.
- The shop name refuses phones and emails only: a domain-like name (« Librairie.cm ») stays (owner, 12/12/2026).
- Book title, author and publisher, and the shop address, get the full guard; the numbers they are written with (years, an author's dates, tomes, house, lot and PO box numbers) pass (owner, 12/12/2026).
- A number split across two fields (tagline « WhatsApp 699 12 », hours « 34 56 ») is not caught: each field is judged alone. Known limit (review 14-02 round 1).
- A missing space after a full stop before a short word that is also a domain (« Fini.Co », « Dr.Me ») reads as a link and is refused: the warning names it and a space fixes it. Kept on purpose: telling it apart from « page237.Me » would open a bypass (review 14-02 round 1).
- Pieces joined by « , » or « ; » read as one number when they reach 8 digits, unless every piece is a round amount, they count tomes (« 1, 2, 3 »), or they are prices round to the fifty followed by their currency (« 3 500, 4 500 F »). A year or a date splits the list, and each stretch between them is judged alone. A list of page numbers such as « 120, 230, 345 », or of prices whose currency comes later (« 3 500, 4 500 et 6 000 F »), is refused as a phone (review 14-02 rounds 1 and 2).
- The pickup note and the pause note are guarded too: the pickup note shows on every book page (review 14-02 round 1).
- The district names of a delivery zone are guarded one by one: they show on every book page (review 14-02 round 2).
- An ISBN-10 shelters its digits only after « ISBN » or written in its four hyphenated groups; 10 bare digits read as a phone (review 14-02 round 2).
- Opening hours pass as one or two ranges in the order of the day (« 08.00-12.00 / 14.00-18.00 »); three times or more read as a phone (review 14-02 round 2).
- A priced amount round to the thousand (« appelez 699 123 000 F ») passes as a price: a phone must end in « 000 » and carry a currency to hide there. Known limit (review 14-02 round 2).
- Social handles are refused as links only after a network's name (« instagram : @page237 », « facebook/page237 »); a bare « @page237 » passes (review 14-02 round 2).
- A text far longer than its field (over twice its limit) is refused by the field's length rule without being read for contact details, so a long body never stalls the API (review 14-02 round 2).

## UX

Seller forms of boards Vendeur-ajout and Vendeur-vitrine: the field's existing error slot, no new component.

## Out of Scope

Reader-written texts (book requests, epic 11 — they reuse this guard there); moderation queue; obfuscated numbers.
