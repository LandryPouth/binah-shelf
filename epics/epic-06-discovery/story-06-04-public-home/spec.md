# Story 06-04 — L'accueil public

## User Value

A visitor lands on Binah Shelf, understands in one screen what it is (« Les livres de vos libraires, sur une seule étagère », title chosen by the human on 30/11/2026), searches straight from the hero, and sees real copies just put on the shelves and the real bookshops that sell them.

## Requirements

- `/` signed out (and signed in until epic 11 builds the connected home), from boards Main (desktop) and Accueil-mobile, top to bottom:
  1. **Hero**: the eyebrow « Livres neufs & d'occasion · Yaoundé et Douala », the title, the sentence, the hero search field (`data-hero-search`, submits `q` to `/search`; the bar's search waits until it has scrolled under the bar, as built in epic 01), the suggestion chips of the board (« Programme de 3e », « Littérature camerounaise », « Développement personnel », « BD & mangas », « En anglais »), each a link to `/search` with its query or filter (a rayon or `language=en` once 06-02 has landed; until then a plain `q`).
     The hero moves as board Main does (human's request of 30/11/2026, « le hero n'est pas statique »): the lamp behind it wanders (16 s) and follows the mouse; the eyebrow, title and search column rise in (0 / 80 / 180 ms); the outlined « Binah » writes itself letter by letter; each book falls onto the shelf in turn and settles; the fifth book's ribbon sways; a spine comes out with the board's spring. With reduced motion, none of it: the final state at once. The title is « Les livres de vos libraires, *sur une seule étagère.* » (chosen by the human on 30/11/2026, no country named).
  2. **The hero shelf**: up to 6 real books in stock as spines on a shelf. Hover or focus brings one out with its title and « Voir le livre → » to its default copy; « Passez sur l'étagère : chaque livre sort du rayon. » Keyboard reachable; reduced motion: no animation. Which books: the day's varied mix (human's choice, 30/11/2026) — at most 2 books per bookshop, titles in stock at several bookshops first, then copies with a photo the reader may see, the rest in a rotation that changes each Douala calendar day. Fewer than 6 books (none included) → the shelf is still drawn, six places: the books, a spine inviting bookshops (« Ouvrir ma boutique → »), the empty places outlined; the hero keeps its height. (Replaces « fewer than 3 books → not drawn », after the human's request of 30/11/2026.)
  3. **« Arrivés cette semaine »**: a `Rail` of the most recently published in-stock copies (one per book, newest first, at most 12), each the listing card of 06-01 naming its shop; « Tout le catalogue → » links to `/search` with no filter set to « newest » once 06-02 has landed. Fewer than 4 copies this week → the rail takes the most recent ones regardless of the week and the title becomes « Derniers arrivés ». The rail stays sorted by date. Fewer than 6 copies → the row ends with a tile inviting bookshops, stretched to the row's end. No copy at all → the section is replaced by the empty state inviting bookshops (« Ouvrir ma boutique »).
  4. **« Le principe »**: the board's explanation (« Vous voyez l'exemplaire, pas seulement le titre. ») with a real in-stock used copy as the example (its condition, shop, price, « Voir ce livre »). The « Les photos » line appears only when the copy has photos (epic 04). No used copy in stock → the explanation alone, at the same height.
  5. **« Comment ça marche »**: the three steps of the board, static copy.
  6. **« Les libraires »**: real shops with at least one copy in stock (initials, name, district · city, number of books in stock), at most 6, in a rotation that changes each Douala calendar day (not always the biggest; human's choice, 30/11/2026), « Toutes les boutiques → » to `/stores`. The « Suivre » button is not shown (Phase 2). When the shops do not fill the last row (2 to a row on a phone, 4 on desktop), the row ends with a tile « Votre boutique ici. » (« Ouvrir ma boutique »). No shop yet → the section is left out.
  7. **Phase 2 teaser**: the board's block « Bientôt : les libraires en vidéo, les sorties, la carte. », static, marked « Phase 2 ».
  8. **Seller block**: « Ouvrez votre boutique en une après-midi. », its three lines and « Ouvrir ma boutique » → `/sell`.
  9. The footer of epic 01, unchanged.
- One API call for the home's data: `GET /v1/home` (catalog module, public, cached for 60 s): `shelf` (books), `arrivals` (copies + whether they are from this week), `example` (a used copy or null), `stores` (shops with in-stock counts). No user data.
- Everything renders server-side; the page is usable without JavaScript apart from the shelf's animation. The data sections stream in: while `GET /v1/home` runs, each shows its placeholders (vault rule *ui-never-empty*: a loading state, a failure state, and a drawn rendering for 0, 1, 2… items).

Decision (confirmed by the human on 30/11/2026: « 10% »): the seller block's commission line follows rule A1 (decided on 27/11/2026): « 10 % de commission, seulement sur les livres remis. » The board says « 5 % de commission pendant le pilote », from the brief's pilot rate (§3.1), which rule A1 replaced. Question to the human: 10 %, or keep a pilot rate of 5 % (then rule A1 changes first)?

## Acceptance Criteria

- [x] Given the seed, when `/` renders at 1440 px and 390 px, then its sections follow boards Main and Accueil-mobile in order, with real copies and shops from the API and no figure, name or price written in a component.
- [x] Given the hero search, when « oyono » is submitted, then `/search?q=oyono` opens; given a chip, then its search opens.
- [x] Given the page scrolled until the hero search is under the bar, when the bar is looked at, then its search field appears; above, it stays hidden (epic 01 behaviour kept).
- [x] Given 2 copies published this week and 10 older ones, when the home renders, then the rail's eyebrow reads « Derniers arrivés » (its title stays « Fraîchement posés sur les étagères ») and it shows the most recent copies; given 5 this week, the eyebrow is « Arrivés cette semaine » with those 5.
- [x] Given a catalogue with no copy in stock, when the home renders, then the arrivals section is the bookshop invitation, the shelf holds only the spine inviting bookshops and its empty places (changed on 30/11/2026, human's request: it was left out), « Les libraires » is left out, and no section is an empty box.
- [x] Given the hero shelf, when a spine is focused with the keyboard, then it comes out with its title and « Voir le livre → », which opens that book's default copy; with `prefers-reduced-motion`, nothing moves.
- [x] Given `GET /v1/home`, when called, then it answers without a session, its stores have `inStock ≥ 1`, and its arrivals are in stock and one per book.

Added on 30/11/2026 (human's request: « un état vide de la page… très peu… énormément », then the choice « un mélange varié avec rotation quotidienne »):

- [x] Given several bookshops in stock, when the home is computed, then the hero shelf holds at most 2 books of one bookshop, titles in stock at several bookshops come first, then copies whose photo the reader may see (`allowedPhotoUrl`); given a single bookshop, its books fill the shelf.
- [x] Given a fixed clock, when the home is computed at any time of one Douala calendar day, then the shelf and « Les libraires » are the same; the next Douala day they change; over a week the shops shown are not always the six biggest; and the 60 s memo never serves one day's home after midnight in Douala.
- [x] Given 20 000 copies in 50 bookshops, when the home is computed, then it answers within its 2 s limit with bounded lists (shelf 6, arrivals ≤ 12, shops 6) and keeps the same mix all day.
- [x] Given the home's data still on its way, when `/` renders, then the shelf, the arrivals, the principle's example and the shops show placeholders (« Chargement… » for screen readers) while the static sections are already there.
- [x] Given 0, 1, 2 or 5 books for the shelf, when the hero renders, then it shows six places: the books, a spine inviting bookshops (« Ouvrir ma boutique → », `/seller`), the empty places outlined; given 1 to 5 copies, the arrivals' row ends with the bookshops' tile stretched to its end; given 1, 2, 3, 5 or 6 shops, the shops' last row ends with the « Votre boutique ici. » tile at both widths; a full shelf, row or grid has no tile.
- [x] Given `/` without reduced motion, when the hero renders, then it moves as board Main does — the lamp drifts (`bs-drift`, 16 s) and follows the mouse (not a finger), the eyebrow, title and search column rise (`bs-rise`, 0 / 80 / 180 ms), « Binah » writes itself letter by letter (`bs-letter`, 50–750 ms), the books fall in turn (`bs-drop`, 1.1–2.1 s), the fifth book's ribbon sways (`bs-ribbon`) and a spine lifts with the board's spring; given `prefers-reduced-motion: reduce`, then no animation runs and the hero shows its final state, the lamp still at 70 % / 40 %.
- [x] Given the outlined « Binah » at 1440 px (device pixel ratio 1, 2), when it is drawn, then its outline is a crisp 2 px stroke at every scale (`vector-effect: non-scaling-stroke`), not a grey hairline.
- [x] Given a 390 × 844 phone, when `/` opens, then the hero fills the first screen exactly (`min-h` of the small viewport less the top bar: 84 → 844 px, the next section under the fold; a shorter phone grows it instead of squeezing it), its tall spines (260–340 px, book proportions; a free reading of the board on mobile, chosen by the human) rise behind the search and the chips, which stay in front and readable (touch targets kept at 44 px, one row that scrolls sideways), the shelf's line and « Faites défiler » end above the floating dock (its top at 760 px), a spine hovered or focused with the keyboard comes in front with its title and « Voir le livre → », and the title reads « Les livres de vos libraires, sur une seule étagère. » in three balanced lines.
- [x] Given the test database at each level (empty catalogue; 1 copy in 1 shop; 3 copies in 2 shops; the seed plus 20 000 copies in 50 shops), when `/` is seen at 390 and 1440 px, then no section is an empty box or a half-empty row, and the hero keeps its full height.

## Edge Cases

- A shop whose copies all sold out since the cache → may appear for up to 60 s; its count is never negative.
- Midnight in Douala → the in-process memo is keyed by the Douala day, so the new day's mix is read at the first call after midnight; shared caches may keep the old one for up to 60 s more.
- Very long titles on spines → truncated with an ellipsis, full title on focus.
- The API down → the static sections (hero, principle text, steps, Phase 2, seller block) still render, the data sections show the error state in their place.

## UX

Boards: Main, Accueil-mobile, Etats (empty and error states). Rail, BookCover and the listing card are reused; the shelf is a new component in `apps/web/components/home/`.

## Out of Scope

- The connected home (bento, suggestions, « en route », requests: epic 11).
- « Suivre » a bookshop, clips, events, map (Phase 2).
- Live results under the hero search (06-05).
